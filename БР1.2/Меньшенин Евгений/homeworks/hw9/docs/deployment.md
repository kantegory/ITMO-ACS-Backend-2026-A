# Развёртывание

Команды выполняются из директории `БР1.2/Меньшенин Евгений`, если не указан другой каталог. Нужны Linux или WSL, Python 3.12–3.14, ansible-core 2.20.1, Terraform 1.11, Helm 3.17 и kubectl 1.37.3.

## ВМ и ОС

1. Установить переменные окружения YC_TOKEN, YC_CLOUD_ID, YC_FOLDER_ID с доступом к выбранному каталогу облака.
2. Скопировать `homeworks/hw7/terraform/terraform.tfvars.example` в `terraform.tfvars`, указать свой публичный SSH-ключ и доверенный admin_cidr.

```bash
cd homeworks/hw7/terraform
terraform init
terraform plan -out=restaurant.tfplan
# Проверить ресурсы и стоимость перед применением.
terraform apply restaurant.tfplan
terraform output -raw ansible_inventory > ../../../labs/lab5/ansible/inventory/hosts.yml
cd ../../../labs/lab5/ansible
# Сверить SSH fingerprint по консоли ВМ и добавить хост в known_hosts.
ansible-playbook -i inventory/hosts.yml site.yml --syntax-check
ansible-playbook -i inventory/hosts.yml site.yml --check --diff
ansible-playbook -i inventory/hosts.yml site.yml
ansible-playbook -i inventory/hosts.yml site.yml
```

Последний запуск проверяет идемпотентность: для настроенного хоста ожидается changed=0. На пустой ВМ check mode не заменяет реальный запуск, поскольку пакет k3s ещё отсутствует. Kubeconfig `/etc/rancher/k3s/k3s.yaml` доступен root; получить его по SSH, заменить адрес 127.0.0.1 на public_ip и хранить с правами 0600. Не добавлять kubeconfig в Git. Проверить `kubectl get nodes` и `kubectl top nodes` (в K3s включён metrics-server).

## Образы и приложение

Новый workflow собирает все шесть Dockerfile и публикует GHCR-теги с SHA. Для ручной сборки:

```bash
cd labs/lab2
for service in identity-service restaurant-service availability-service booking-service feedback-service api-gateway; do
  docker build -f "$service/Dockerfile" -t "ghcr.io/mezhendosina/lab2-$service:$IMAGE_TAG" .
  docker push "ghcr.io/mezhendosina/lab2-$service:$IMAGE_TAG"
done
```

Из директории студента, после выбора правильного kubectl context:

```bash
export KUBE_CONTEXT=your-context
kubectl config use-context "$KUBE_CONTEXT"
bash labs/lab7/scripts/create-secrets.sh
# Для приватного GHCR создать docker-registry Secret ghcr-pull в namespace restaurant,
# затем задать IMAGE_PULL_SECRET=ghcr-pull для deploy.sh и одноимённую GitHub variable.
export IMAGE_TAG=FULL_PUBLISHED_COMMIT_SHA
bash labs/lab7/scripts/deploy.sh
bash labs/lab7/monitoring/install.sh
kubectl -n restaurant get pods,pvc,hpa
kubectl -n restaurant port-forward svc/api-gateway 8080:8080
curl --fail http://127.0.0.1:8080/health
```

Default image.tag в values.yaml — пример; для запуска обязателен полный опубликованный SHA. Пробы `/health` показывают работоспособность процесса; они не проверяют восстановление внешних БД и Kafka после старта. Ошибки зависимостей нужно отслеживать отдельно по логам, HTTP-ошибкам и метрикам.

## HTTPS и CI/CD

Создать DNS A-запись на публичный IP. Выпустить сертификат для домена и создать TLS Secret `restaurant-tls` в namespace restaurant. Включить Ingress:

```bash
bash labs/lab7/scripts/deploy.sh --set ingress.enabled=true --set-string ingress.host=api.your-domain.example
```

Настроить GitHub environment `restaurant-cloud`. Secret: KUBE_CONFIG_B64 (base64 kubeconfig). Variables: KUBE_CONTEXT, CLOUD_HOST; repository variable CLOUD_RUNNER задаёт метку runner с сетевым доступом к API (по умолчанию ubuntu-latest). На уровне repository задать CLOUD_DEPLOY_ENABLED=true только после ручного bootstrap, TLS и доступа runner к 6443 (доверенный runner/VPN, без открытия API всем).

Пайплайн: проверка контрактов, Ansible, Helm, Terraform, k6, MkDocs → параллельная сборка шести образов → deploy только для main → Helm atomic rollout → k6 smoke. Pull request не публикует образы и не получает доступ к кластеру. При включённом cloud deploy старый workflow Lab2 не запускает сборку и SSH-деплой. Временный kubeconfig runner удаляется в конце.

Администратор применяет `kubectl apply -f labs/lab7/bootstrap/ci-rbac.yaml` и выдаёт kubeconfig с подходящими краткоживущими credentials для service account restaurant-deployer.

Не использовать root kubeconfig для постоянного CI. Создать отдельного пользователя или service account с Role на workloads/services/configmaps/PVC/HPA/Ingress/NetworkPolicy и доступом к Helm release secrets только в restaurant. Bootstrap секретов, namespace и monitoring выполняет администратор. Нужные разрешения проверить `kubectl auth can-i`.

`helm --atomic` откатывает неуспешный rollout. Провал smoke после успешного rollout делает pipeline красным; для отката выполнить `helm -n restaurant history restaurant` и `helm -n restaurant rollback restaurant REVISION --wait`. Автоматический откат данных не предусмотрен: перед изменением схемы нужен backup и совместимая миграция.

## Проверенный ограниченный target

Target: `root@2.56.123.58`, Ubuntu 26.04, Python 3.14.4, 1 vCPU и около 2 GB RAM. Caddy использует 80/443. Inventory `labs/lab5/ansible/inventory/cloud.yml` отключает Traefik/ServiceLB для возможного будущего развёртывания на этом хосте.

Пользователь выбрал сохранить размер ВМ и выполнить только доступные проверки. В изолированной среде `/opt/restaurant-validation/venv` установлен ansible-core 2.20.1. Syntax-check успешен; check mode завершился на защитной проверке минимальной ёмкости K3s: требуется 2 vCPU до учёта приложения, обнаружен 1. Итог changed=0 означает отсутствие изменений playbook, а не успешную настройку или идемпотентность. K3s не установлен; Caddy активен с прежним PID.

```bash
cd /opt/restaurant-validation/ansible
../venv/bin/ansible-playbook -i inventory/cloud.yml --syntax-check site.yml
../venv/bin/ansible-playbook -i inventory/cloud.yml -c local --check site.yml
# Второй вызов ожидаемо останавливается на capacity preflight.
```
