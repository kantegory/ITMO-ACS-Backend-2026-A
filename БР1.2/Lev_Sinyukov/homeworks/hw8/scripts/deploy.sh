#!/usr/bin/env bash
set -Eeuo pipefail

read -r SHA

if [[ ! "$SHA" =~ ^[a-f0-9]{40}$ ]]; then
    echo "Invalid commit SHA"
    exit 1
fi

K8S=(k3s kubectl -n reserva)

SERVICES=(
    identity-service
    catalog-service
    reservation-service
    review-service
    api-gateway
)

UPDATED=()
declare -A REVISIONS

rollback() {
    local rc=$?
    trap - ERR
    set +e

    echo "Deployment failed. Starting rollback..."

    for ((i=${#UPDATED[@]}-1; i>=0; i--)); do
        service="${UPDATED[i]}"

        "${K8S[@]}" rollout undo "deployment/$service" \
            --to-revision="${REVISIONS[$service]}"

        "${K8S[@]}" rollout status "deployment/$service" \
            --timeout=180s
    done

    exit "$rc"
}

trap rollback ERR

for service in "${SERVICES[@]}"; do
    IMAGE="ghcr.io/mrl013/reserva-${service}:${SHA}"

    CURRENT=$("${K8S[@]}" get deployment "$service" \
        -o jsonpath='{.spec.template.spec.containers[0].image}')

    if [[ "$CURRENT" == "$IMAGE" ]]; then
        echo "$service is already up to date"
        continue
    fi

    REVISIONS[$service]=$(
        "${K8S[@]}" get deployment "$service" \
        -o jsonpath='{.metadata.annotations.deployment\.kubernetes\.io/revision}'
    )

    echo "Deploying $service: $IMAGE"

    "${K8S[@]}" patch deployment "$service" \
        --type=strategic \
        -p "{
          \"spec\": {
            \"template\": {
              \"spec\": {
                \"imagePullSecrets\": [
                  {\"name\": \"ghcr-pull\"}
                ],
                \"containers\": [
                  {
                    \"name\": \"$service\",
                    \"image\": \"$IMAGE\",
                    \"imagePullPolicy\": \"IfNotPresent\"
                  }
                ]
              }
            }
          }
        }"

    UPDATED+=("$service")

    "${K8S[@]}" rollout status "deployment/$service" \
        --timeout=180s
done

GATEWAY_IP=$("${K8S[@]}" get service api-gateway \
    -o jsonpath='{.spec.clusterIP}')

curl -fsS --retry 4 --retry-delay 2 --max-time 10 \
    "http://${GATEWAY_IP}:8080/api/v1/restaurants" > /dev/null

echo "Deployment and smoke test completed successfully"

"${K8S[@]}" get deployments
"${K8S[@]}" get pods