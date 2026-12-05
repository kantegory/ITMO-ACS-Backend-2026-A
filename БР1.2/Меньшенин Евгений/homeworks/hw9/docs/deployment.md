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

Для managed-cluster варианта задать `DEPLOY_TARGET=managed-kubernetes` и настроить GitHub environment `restaurant-cloud`. Secret: KUBE_CONFIG_B64 (base64 kubeconfig). Variables: KUBE_CONTEXT, CLOUD_HOST; repository variable CLOUD_RUNNER задаёт метку runner с сетевым доступом к API (по умолчанию ubuntu-latest). На уровне repository задать CLOUD_DEPLOY_ENABLED=true только после ручного bootstrap, TLS и доступа runner к 6443 (доверенный runner/VPN, без открытия API всем).

Пайплайн: проверка контрактов, Ansible, Helm, Terraform, k6, MkDocs → параллельная сборка шести образов → deploy только для main → Helm atomic rollout → k6 smoke. Pull request не публикует образы и не получает доступ к кластеру. При включённом cloud deploy старый workflow Lab2 не запускает сборку и SSH-деплой. Временный kubeconfig runner удаляется в конце.

Администратор применяет `kubectl apply -f labs/lab7/bootstrap/ci-rbac.yaml` и выдаёт kubeconfig с подходящими краткоживущими credentials для service account restaurant-deployer.

Не использовать root kubeconfig для постоянного CI. Создать отдельного пользователя или service account с Role на workloads/services/configmaps/PVC/HPA/Ingress/NetworkPolicy и доступом к Helm release secrets только в restaurant. Bootstrap секретов, namespace и monitoring выполняет администратор. Нужные разрешения проверить `kubectl auth can-i`.

`helm --atomic` откатывает неуспешный rollout. Провал smoke после успешного rollout делает pipeline красным; для отката выполнить `helm -n restaurant history restaurant` и `helm -n restaurant rollback restaurant REVISION --wait`. Автоматический откат данных не предусмотрен: перед изменением схемы нужен backup и совместимая миграция.

## Полный стек на предоставленной малой ВМ через GitHub Actions

Target: `root@2.56.123.58`, Ubuntu 26.04, 1 vCPU / 2 GB. Публичный API: `http://2.56.123.58:30080`, Swagger: `/swagger`. Этот профиль использует HTTP на отдельном порту; TLS через существующий Caddy не настраивается. Административные monitoring endpoints остаются внутри кластера.

Repository variables: `CLOUD_DEPLOY_ENABLED=true`, `DEPLOY_TARGET=ssh-kubernetes`, `VM_HOST=2.56.123.58`. Secrets: `VM_SSH_PRIVATE_KEY`, `VM_KNOWN_HOSTS`. Секреты загружаются через GitHub encrypted secrets, значения в Git отсутствуют. На main изменение кода, инфраструктуры или тестов запускает `.github/workflows/backend-cloud.yml`; изменения только отчётов и документации не перезапускают стек. `workflow_dispatch` позволяет повторить доставку вручную.

Пайплайн проверяет исходники и конфигурацию, собирает шесть образов на GitHub-hosted runners, публикует GHCR SHA tags, затем передаёт ограниченный release archive по SSH. Ключ CI в authorized_keys использует `restrict` и forced command `/usr/local/sbin/restaurant-ci`; произвольная SSH-команда этим ключом не выполняется. Forced command принимает только `release <40-character SHA>`, проверяет архив, блокирует параллельную доставку и выполняет Ansible, Helm и установку monitoring. Provisioning требует root, поэтому этот ключ является привилегированным каналом доставки, несмотря на ограничение команд. Доступ на запись в main и изменение workflow должны быть доверенными.

Ansible использует `ansible/small-vm.yml`: явно разрешает этот размер ВМ, настраивает 3 GiB swap, LimitedSwap, zswap и K3s без Traefik/ServiceLB. Для Ubuntu 26.04 включена одобренная пользователем совместимость AppArmor из containerd upstream: дополнительные signal/ptrace правила только для того же stacked peer. Остальные запреты профиля и kernel restriction сохраняются. Изменение профиля затрагивает все containerd containers на ВМ. Источник и Apache license лежат рядом с файлом профиля.

Helm устанавливает `chart/values-small-vm.yaml` с NodePort 30080 и полным набором БД/Kafka. Пароли БД, JWT и внутренний service token создаются один раз и сохраняются в Kubernetes Secrets. Краткоживущий registry token используется только для загрузки образов; временный registry.json удаляется. После rollout устанавливаются Prometheus, Grafana, Loki, Alloy, node-exporter, kube-state-metrics и blackbox-exporter. Пайплайн ждёт readiness, затем запускает Newman и k6 smoke против публичного адреса. Только безопасный k6 summary без setup credentials публикуется как artifact.

Small-vm задаёт `INTERNAL_HTTP_TIMEOUT_MS=15000` и `GATEWAY_HTTP_TIMEOUT_MS=120000`, чтобы прогрев на ограниченном CPU не обрывал межсервисные операции через исходные 3 секунды. Default профиль сохраняет прежние 3/30 секунд. Dependency timeout или ответ 5xx при lookup возвращается как 503, а не как ложный 404. Более длинный timeout не означает выполнение latency SLO: k6 по-прежнему проверяет исходные p95/p99 пороги.

```bash
ssh root@2.56.123.58
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
kubectl -n restaurant get deployments,statefulsets,pods,hpa,pvc
kubectl -n monitoring get deployments,daemonsets,pods
cat /var/lib/restaurant/last-release.json
systemctl is-active k3s caddy
```

Для Grafana использовать SSH-туннель и kubectl port-forward:

```bash
# На ВМ:
kubectl -n monitoring port-forward --address 127.0.0.1 svc/grafana 3000:3000
# Локально, во втором терминале:
ssh -L 3000:127.0.0.1:3000 root@2.56.123.58
```

Открыть `http://127.0.0.1:3000`. Пользователь admin; пароль получить администратору из Secret monitoring-secrets, не публикуя его в отчётах. Dashboard содержит ресурсы ВМ, health сервисов, latency/RPS, HPA и логи.

Доставка small-vm не использует `--atomic`: при ошибке остаётся диагностируемое состояние с сохранением PVC. Проверить `helm -n restaurant history restaurant` и при необходимости выполнить явный rollback совместимой версии. Перед миграцией данных нужен backup; rollback приложения не откатывает содержимое БД.
