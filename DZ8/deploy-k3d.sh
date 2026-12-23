#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 3 ]]; then
  echo 'Usage: sudo bash deploy-k3d.sh ghcr.io/owner/repo commit-sha fitness.template.json' >&2
  exit 2
fi

registry=$1
tag=$2
template=$3
namespace=fitness-cloud
kube=(docker exec -i k3d-fitness-server-0 kubectl -n "$namespace")

if [[ ! $registry =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+$ || ! $tag =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Use the registry and full commit SHA printed by Fitness cloud images.' >&2
  exit 2
fi

apps_manifest=$(python3 - "$registry" "$tag" "$template" <<'PY'
import json
import sys

registry, tag, path = sys.argv[1:]
with open(path, encoding="utf-8") as template:
    manifest = json.load(template)
for item in manifest["items"]:
    if item["kind"] != "Deployment":
        continue
    name = item["metadata"]["name"]
    item["spec"]["replicas"] = 1
    item["spec"]["strategy"] = {"type": "Recreate"}
    pod = item["spec"]["template"]["spec"]
    pod.pop("volumes", None)
    pod.pop("topologySpreadConstraints", None)
    pod["imagePullSecrets"] = [{"name": "ghcr-pull"}]
    container = pod["containers"][0]
    container.pop("volumeMounts", None)
    container["env"] = [var for var in container["env"] if var["name"] != "DB_SSL_CA_FILE"]
    container["image"] = f"{registry}/{name}:{tag}"
    container["imagePullPolicy"] = "IfNotPresent"
print(json.dumps(manifest))
PY
)

"${kube[@]}" create namespace "$namespace" --dry-run=client -o yaml | "${kube[@]}" apply -f -
if [[ -z $("${kube[@]}" get secret ghcr-pull --ignore-not-found -o name) ]]; then
  echo 'Create the ghcr-pull registry secret in fitness-cloud before deploying.' >&2
  exit 1
fi

# Reuse the same JWT across both services and preserve database passwords on redeploy.
jwt=
for service in auth user; do
  encoded=$("${kube[@]}" get secret "$service-service-env" --ignore-not-found -o 'jsonpath={.data.JWT_SECRET_KEY}')
  if [[ -n $encoded ]]; then
    existing_jwt=$(printf '%s' "$encoded" | base64 --decode)
    if [[ -n $jwt && $jwt != "$existing_jwt" ]]; then
      echo 'Existing service secrets have different JWT keys.' >&2
      exit 1
    fi
    jwt=$existing_jwt
  fi
done
jwt=${jwt:-$(openssl rand -hex 32)}

for service in auth user; do
  secret="$service-service-env"
  if [[ -z $("${kube[@]}" get secret "$secret" --ignore-not-found -o name) ]]; then
    password=$(openssl rand -hex 32)
    printf 'DB_HOST=%s-db\nDB_USER=fitness\nDB_PASSWORD=%s\nJWT_SECRET_KEY=%s\n' \
      "$service" "$password" "$jwt" |
      "${kube[@]}" create secret generic "$secret" --from-env-file=/dev/stdin
  fi

  "${kube[@]}" apply -f - <<YAML
apiVersion: v1
kind: Service
metadata:
  name: ${service}-db
spec:
  clusterIP: None
  selector:
    app: ${service}-db
  ports:
    - port: 5432
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: ${service}-db
spec:
  serviceName: ${service}-db
  replicas: 1
  selector:
    matchLabels:
      app: ${service}-db
  template:
    metadata:
      labels:
        app: ${service}-db
    spec:
      containers:
        - name: postgres
          image: postgres:16-alpine
          ports:
            - containerPort: 5432
          env:
            - name: POSTGRES_DB
              value: ${service}_db
            - name: POSTGRES_USER
              value: fitness
            - name: POSTGRES_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: ${secret}
                  key: DB_PASSWORD
            - name: PGDATA
              value: /var/lib/postgresql/data/pgdata
          readinessProbe:
            exec:
              command: [pg_isready, -h, '127.0.0.1', -U, fitness, -d, ${service}_db]
            periodSeconds: 5
          volumeMounts:
            - name: data
              mountPath: /var/lib/postgresql/data
  volumeClaimTemplates:
    - metadata:
        name: data
      spec:
        accessModes: [ReadWriteOnce]
        resources:
          requests:
            storage: 1Gi
YAML
done

for service in auth user; do
  "${kube[@]}" rollout status "statefulset/$service-db" --timeout=300s
done
printf '%s\n' "$apps_manifest" | "${kube[@]}" apply -f -
for service in user-service auth-service api-gateway; do
  "${kube[@]}" rollout status "deployment/$service" --timeout=300s
done

"${kube[@]}" get pods,services,pvc
health=$("${kube[@]}" exec deploy/api-gateway -- wget -qO- http://api-gateway:8080/health)
printf '%s\n' "$health" | python3 -c 'import json, sys; data=json.load(sys.stdin); sys.exit(0 if data.get("status") == "ok" and data.get("service") == "api-gateway" else 1)'
printf '%s\n' "$health"
