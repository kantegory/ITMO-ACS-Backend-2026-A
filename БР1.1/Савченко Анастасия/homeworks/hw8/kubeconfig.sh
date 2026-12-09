#!/bin/bash
set -e
NS=restaurant-booking
SERVER=$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')
CA=$(kubectl -n $NS get secret ci-deployer-token -o jsonpath='{.data.ca\.crt}')
TOKEN=$(kubectl -n $NS get secret ci-deployer-token -o jsonpath='{.data.token}' | base64 -d)
cat <<CFG
apiVersion: v1
kind: Config
clusters:
  - name: yc
    cluster:
      server: $SERVER
      certificate-authority-data: $CA
users:
  - name: ci-deployer
    user:
      token: $TOKEN
contexts:
  - name: ci
    context:
      cluster: yc
      user: ci-deployer
      namespace: $NS
current-context: ci
CFG
