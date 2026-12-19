set -euo pipefail

IMAGE_PREFIX="${IMAGE_PREFIX:-ghcr.io/nillkiga/restaurant-booking}"
NAMESPACE="${NAMESPACE:-restaurant}"
CLUSTER="${K3D_CLUSTER:-restaurant-booking}"
OVERLAY="k8s/overlays/prod"
# Приложения (Deployment) и данные (StatefulSet) обновляются по-разному:
# у StatefulSet rollout идёт по одному поду (podManagementPolicy: OrderedReady).
DEPLOYMENTS="gateway auth-user-service restaurant-service reservation-service review-service"
STATEFULSETS="auth-db restaurant-db reservation-db review-db rabbitmq"

TAG="${1:-${TAG:-}}"
if [ -z "$TAG" ]; then
    TAG="sha-$(git rev-parse --short=12 HEAD)"
fi

echo "== image prefix: $IMAGE_PREFIX"
echo "== tag:          $TAG"

export PATH="$HOME/.local/bin:/usr/local/bin:$PATH"

for bin in kubectl kustomize k3d docker; do
    command -v "$bin" >/dev/null 2>&1 || { echo "$bin не найден в PATH ($PATH)" >&2; exit 1; }
done

if ! kubectl -n "$NAMESPACE" get secret ghcr-pull >/dev/null 2>&1; then
    echo "В namespace $NAMESPACE нет Secret ghcr-pull." >&2
    echo "Создать:" >&2
    echo "  kubectl -n $NAMESPACE create secret docker-registry ghcr-pull \\" >&2
    echo "    --docker-server=ghcr.io --docker-username=<логин> --docker-password=<PAT read:packages>" >&2
    exit 1
fi

echo "== 1. set image"
(cd "$OVERLAY" && for svc in $DEPLOYMENTS; do
    kustomize edit set image "$IMAGE_PREFIX/$svc=$IMAGE_PREFIX/$svc:$TAG"
done)

echo "== 2. docker pull (только недостающие)"
for svc in $DEPLOYMENTS; do
    if docker image inspect "$IMAGE_PREFIX/$svc:$TAG" >/dev/null 2>&1; then
        echo "   $svc — уже есть"
    else
        docker pull "$IMAGE_PREFIX/$svc:$TAG"
    fi
done

echo "== 3. k3d image import"
images=""
for svc in $DEPLOYMENTS; do
    images="$images $IMAGE_PREFIX/$svc:$TAG"
done
k3d image import $images -c "$CLUSTER"

echo "== 4. apply (приложения + базы + RabbitMQ)"
kubectl apply -k "$OVERLAY"

echo "== 5a. rollout Deployment приложений"
ROLLED_DEPLOY=""
ROLLOUT_OK=1
for svc in $DEPLOYMENTS; do
    if kubectl -n "$NAMESPACE" rollout status "deploy/$svc" --timeout=180s; then
        ROLLED_DEPLOY="$ROLLED_DEPLOY $svc"
    else
        ROLLOUT_OK=0
        break
    fi
done

if [ "$ROLLOUT_OK" -ne 1 ]; then
    echo "rollout Deployment failed, откатываем:$ROLLED_DEPLOY" >&2
    for svc in $ROLLED_DEPLOY; do
        kubectl -n "$NAMESPACE" rollout undo "deploy/$svc" || true
    done
    kubectl -n "$NAMESPACE" get pods -o wide
    exit 1
fi

echo "== 5b. rollout StatefulSet (базы и RabbitMQ)"
for svc in $STATEFULSETS; do
    kubectl -n "$NAMESPACE" rollout status "statefulset/$svc" --timeout=180s
done

echo "== 6. итог"
kubectl -n "$NAMESPACE" get deploy -o wide
kubectl -n "$NAMESPACE" get statefulset
kubectl -n "$NAMESPACE" get pods -o wide
