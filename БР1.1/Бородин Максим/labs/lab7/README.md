# ЛР7 — Развёртывание в Kubernetes
**Бородин Максим, БР1.1**

Схема, стоимость и ограничения стенда описаны в [ДЗ7](../../homeworks/hw7). Облако пока не запускал. Ниже команды для развёртывания из `labs/lab7`.

## Создание инфраструктуры

Нужны Bash, Terraform от 1.11, настроенный `yc`, Docker Buildx, kubectl, Helm 3, jq, curl и OpenSSL. В каталоге нужны права на создание ресурсов и назначение ролей сервисным аккаунтам. До запуска проверяю тарифы и квоты, в том числе доступность классов БД и трёх зон.

Первый этап создаёт сеть и ВМ для [ЛР4](../lab4). Подставляю IP администратора и исполнителя CI. Если ВМ уже создана этим способом, сохраняю её состояние и перехожу ко второму этапу.

```bash
export YC_TOKEN="$(yc iam create-token)"
export TF_VAR_folder_id="$(yc config get folder-id)"
export TF_VAR_ssh_public_key="$(cat ~/.ssh/id_ed25519.pub)"
export TF_VAR_ssh_cidrs='["<IP администратора>/32","<IP runner>/32"]'
terraform -chdir=infra/base init
terraform -chdir=infra/base apply
terraform -chdir=infra/base output -raw vm_ip
```

Второй этап читает `infra/base/terraform.tfstate`. [Terraform](infra/cluster) создаёт приватные подсети, NAT, группы безопасности, сервисные аккаунты, реестр, PostgreSQL, Kafka и кластер с тремя группами узлов по одной ВМ.

```bash
export TF_VAR_admin_cidr='<IP администратора>/32'
export TF_VAR_passwords="$(for i in 1 2 3 4 5; do
  printf 'Az9%s\n' "$(openssl rand -hex 20)"
done | jq -Rn '[inputs] | {auth:.[0], restaurant:.[1], booking:.[2], producer:.[3], consumer:.[4]}')"
export JWT_SECRET="$(openssl rand -hex 32)"
terraform -chdir=infra/cluster init
terraform -chdir=infra/cluster apply
export REGISTRY="$(terraform -chdir=infra/cluster output -raw registry)"
cluster="$(terraform -chdir=infra/cluster output -raw cluster_id)"
yc managed-kubernetes cluster get-credentials --id "$cluster" --external
kubectl get nodes -o wide
```

Пароли генерирую один раз и сохраняю вместе с `JWT_SECRET` в менеджере паролей. Terraform передаёт их как `ephemeral` в `password_wo`. При смене паролей увеличиваю `TF_VAR_password_version`, повторяю `apply`, настройку секретов и перезапускаю поды. Файлы состояния остаются локально.

## Публикация и запуск

```bash
export TAG="$(git rev-parse HEAD)"
yc cloud-registry configure-docker
bash ../../homeworks/hw8/scripts/publish.sh
bash configure.sh
helm repo add traefik https://traefik.github.io/charts
helm upgrade --install traefik traefik/traefik -n edge --create-namespace \
  --version 43.3.1 -f traefik.yaml --wait --timeout 10m
bash deploy.sh
bash monitoring/install.sh
```

Для [публикации](../../homeworks/hw8/scripts/publish.sh) нужна роль `cloud-registry.artifacts.pusher`. Узлы [скачивают образы](https://yandex.cloud/ru/docs/managed-kubernetes/tutorials/new-kubernetes-project) с ролью `cloud-registry.artifacts.puller` на реестр. Для CI на ВМ нужен kubectl с доступом к внутреннему API мастера и правами на развёртывание в `booking` по [ДЗ8](../../homeworks/hw8).

| Файлы | Назначение |
|---|---|
| [configure.sh](configure.sh) | Создаёт namespace `booking`, ConfigMap с адресами и корневыми сертификатами, Secret для JWT, каждой БД и двух пользователей Kafka. Можно передать `SENTRY_DSN` |
| [migrate.Dockerfile](migrate.Dockerfile), [migrate.yaml](migrate.yaml) | Образ с SQL из [ЛР2](../lab2). Для каждой БД запускается отдельный Job с ключом своего владельца |
| [deploy.sh](deploy.sh) | Ждёт успешных миграций, применяет манифесты одного релиза, проверяет rollout всех сервисов |
| [k8s](k8s) | Пять Deployment, Service и PDB. По две реплики, мягкое распределение по узлам, при обновлении `maxUnavailable: 0`. Проверки процесса по `/live`, зависимостей по `/health` |
| [Ingress](k8s/ingress.yaml), [NetworkPolicy](k8s/network.yaml) | Вход через [Traefik](traefik.yaml) только в API Gateway. Ограничения межсервисных запросов применяет Calico |
| [monitoring](monitoring) | Prometheus собирает метрики подов, узлов и всех пяти сервисов. Alloy читает логи контейнеров через Kubernetes API и отправляет их в Loki с [настройками ЛР6](../lab6/loki.yml) |

## Проверка стенда

```bash
kubectl -n booking get all,ingress,pdb
ip=$(kubectl -n edge get svc traefik -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
curl -f "http://$ip/restaurants"
curl -I "http://$ip/metrics"
kubectl -n booking top pods
kubectl -n monitoring port-forward svc/monitor-grafana 3000:80
```

Ожидаю HTTP 200 для каталога и 404 для метрик. На HTTP использую только тестовые данные. При наличии домена направляю A-запись на IP балансировщика, создаю `kubectl -n booking create secret tls booking-tls --cert=fullchain.pem --key=privkey.pem`. В [Ingress](k8s/ingress.yaml) указываю `host` правила, `spec.tls` с именем домена и `secretName: booking-tls` и оставляю только точку входа `websecure`. Применяю обновлённый Ingress и проверяю HTTPS.

Grafana доступна на `http://127.0.0.1:3000`. Логин `admin`, пароль выдаёт `kubectl -n monitoring get secret monitor-grafana -o jsonpath='{.data.admin-password}' | openssl base64 -d -A`. Открываю дашборд «Бронирование · нагрузка и HPA». В Explore выбираю Loki и запрос `{namespace="booking"}`. Метрики и логи временные, перед удалением сохраняю графики и вывод команд.

Для проверки восстановления на тестовом стенде удаляю один под и сравниваю его имя и число доступных реплик. Откат проверяю при наличии двух совместимых релизов. SQL-миграции при откате образа остаются в БД.

```bash
kubectl -n booking get pods -l app.kubernetes.io/name=api-gateway -o wide
pod=$(kubectl -n booking get pods -l app.kubernetes.io/name=api-gateway -o name | head -1)
kubectl -n booking delete "$pod"
kubectl -n booking rollout status deployment/api-gateway --timeout=180s
kubectl -n booking get pods -l app.kubernetes.io/name=api-gateway -o wide
kubectl -n booking rollout history deployment/api-gateway
kubectl -n booking rollout undo deployment/api-gateway
kubectl -n booking rollout status deployment/api-gateway --timeout=180s
kubectl -n booking get deployment/api-gateway -o wide
bash deploy.sh
```

## Удаление

После [ЛР8](../lab8) сохраняю нужные данные и результаты, удаляю Traefik через `helm uninstall traefik -n edge` и проверяю исчезновение балансировщика в консоли. Удаляю тестовые образы из реестра. Затем выполняю `terraform -chdir=infra/cluster destroy`. Команда удалит и базы данных. Когда ВМ больше не нужна, выполняю `terraform -chdir=infra/base destroy`. Проверяю оставшиеся диски, IP и резервные копии.

## Локальная проверка

Обе конфигурации прошли `terraform validate` с провайдером Yandex 0.268.0. Проверил `bash deploy.sh --render` с тестовыми `REGISTRY` и `TAG`. Kubeconform в строгом режиме для Kubernetes 1.34 принял 24 объекта, включая три Job. Helm собрал чарты Traefik, kube-prometheus-stack и Alloy с указанными параметрами. Проверка в работающем кластере, восстановление подов и откат пока не проводились.
