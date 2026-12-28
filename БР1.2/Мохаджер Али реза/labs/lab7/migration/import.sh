#!/usr/bin/env bash
set -eo pipefail
for n in db rabbitmq identity-service catalog-service cart-service order-service review-service api-gateway; do
 id=$(docker inspect -f '{{.Image}}' carpetshop-$n-1)
 docker tag "$id" docker.io/lr7/$n:lab7
done
docker save $(docker images --format '{{.Repository}}:{{.Tag}}' |grep '^lr7/.*:lab7$') | sudo k3s ctr -n k8s.io images import -
sudo k3s crictl images |grep lr7
