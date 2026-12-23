# ЛР7. Облачное развёртывание в Kubernetes

Приложение из ЛР4 развёрнуто в Yandex Cloud по дизайну из ДЗ7: Managed Kubernetes, Managed PostgreSQL, Container Registry, Object Storage, балансировщик через ingress-nginx.

## Состав

| Каталог | Назначение |
|---|---|
| `terraform` | облачная инфраструктура: сеть, NAT, кластер Kubernetes, группа узлов, PostgreSQL, реестр, бакет, сервисные аккаунты |
| `k8s` | манифесты приложения: namespace, Deployment, Service, PDB, Ingress, HPA, kustomization |
| `helm` | значения для ingress-nginx, kube-prometheus-stack, Loki и Alloy |
| `monitoring` | дашборд Grafana для кластера |

## Версии

| Компонент | Версия |
|---|---|
| Kubernetes | 1.33 |
| PostgreSQL | 17 |
| Terraform provider yandex | 0.261.0 |
| ingress-nginx chart | 4.15.1 |
| kube-prometheus-stack chart | 94.6.0 |
| loki chart | 7.7.0 |
| alloy chart | 1.16.0 |
| prometheus-blackbox-exporter chart | 12.1.1 |

## Развёртывание

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform apply

yc managed-kubernetes cluster get-credentials restaurant-booking --external

kubectl apply -f ../k8s/namespace.yaml
kubectl -n restaurant-booking create secret generic db --from-literal=host=<db_host> --from-literal=password=<пароль>
kubectl -n restaurant-booking create secret generic jwt --from-literal=secret=<секрет>
kubectl -n restaurant-booking create configmap yandex-ca --from-file=CA.pem

helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx --version 4.15.1 -n ingress-nginx --create-namespace -f ../helm/ingress-nginx.yaml --set controller.service.loadBalancerIP=<ingress_ip>

kubectl kustomize ../k8s | sed "s/REGISTRY_ID/<id реестра>/g" | kubectl apply -f -
```

Образы собираются из `labs/lab4` и загружаются в `cr.yandex/<id реестра>/{gateway,auth,restaurant,booking}:1.2.0`.

## Удаление

Сначала удаляются ресурсы, которые создал сам Kubernetes (балансировщик и диски), затем инфраструктура:

```bash
helm uninstall ingress-nginx -n ingress-nginx
kubectl delete pvc --all -n monitoring
terraform destroy
```

## Отчёт

[ЛР7_Савченко Анастасия_БР1.1.pdf](ЛР7_Савченко%20Анастасия_БР1.1.pdf)
