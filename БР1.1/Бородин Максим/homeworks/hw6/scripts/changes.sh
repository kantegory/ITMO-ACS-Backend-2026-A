#!/usr/bin/env bash
set -euo pipefail

vm=false
k8s=false
while IFS= read -r -d '' path; do
    case "$path" in
        *.md|*.docx|*.pdf|*_test.go) continue ;;
        labs/lab2/*/*.go|labs/lab2/*/go.mod|labs/lab2/*/go.sum|labs/lab2/*/Dockerfile*|\
        labs/lab2/.dockerignore|labs/lab2/*/migrations/*.sql|labs/lab2/api-gateway/docs/*|homeworks/hw9/docs/openapi.yaml)
            vm=true
            k8s=true ;;
        labs/lab2/docker-compose.yaml|labs/lab2/init/*.sql|labs/lab4/docker-compose.yaml|labs/lab6/*)
            vm=true ;;
        labs/lab7/k8s/*|labs/lab7/migrate.*|labs/lab7/deploy.sh)
            k8s=true ;;
    esac
done
echo "vm=$vm"
echo "k8s=$k8s"
