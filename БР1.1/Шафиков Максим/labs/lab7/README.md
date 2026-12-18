# ЛР7. Развёртывание Job Search API в K3s

Один узел K3s запускает API, PostgreSQL и мониторинг. Traefik принимает HTTP-запросы и передаёт их сервису API. PostgreSQL хранит данные на PVC, а API выполняет миграции при старте. Метрики и журналы доступны через Grafana внутри кластера.

## Первый запуск на MacBook

Из каталога ЛР7 запустить скрипт. Нужны Docker CLI, kubectl, colima и OpenSSL.

```bash
./start-local.sh
```

Скрипт запускает выделенный профиль Colima `itmo-lab7` с K3s и Traefik, собирает образ API при его отсутствии, создаёт секреты приложения и Grafana и ждёт запуска приложения и мониторинга. Повторный запуск использует существующие образ и секреты.

## Остановка и повторный запуск

Закрыть запущенные команды `port-forward` через Ctrl+C. Остановка профиля выключает всю виртуальную машину вместе с приложением, PostgreSQL и мониторингом. Данные PostgreSQL остаются на диске профиля.

```bash
colima stop itmo-lab7
colima start itmo-lab7 --activate=false
```

Открыть доступ к Ingress после запуска.

```bash
k() { kubectl --context colima-itmo-lab7 "$@"; }
k -n jobsearch rollout status deployment/jobsearch-api --timeout=180s
k -n kube-system port-forward svc/traefik 18080:80
```

В другом терминале проверить `curl -fsS http://127.0.0.1:18080/v1/skills`. Swagger UI доступен по адресу [http://127.0.0.1:18080/docs/](http://127.0.0.1:18080/docs/).

Если на свежей VM Docker выдаёт `lookup registry-1.docker.io on [::1]:53`, проверить внутри гостя `ls -l /etc/resolv.conf`. На этой версии образа Colima встречается ссылка на отсутствующий файл systemd-resolved. Для профиля ЛР7 её можно заменить файлом с DNS из DHCP.

```bash
colima ssh --profile itmo-lab7 -- sudo sh -c '
  set -e
  test -L /etc/resolv.conf && test ! -e /etc/resolv.conf || exit 1
  dns=$(sed -n "s/^DNS=//p" /run/systemd/netif/leases/* | head -1)
  test -n "$dns"
  rm /etc/resolv.conf
  printf "nameserver %s\n" "$dns" > /etc/resolv.conf
'
```

Если Colima унаследовала HTTP-прокси и `kubectl logs` возвращает `EOF` при обращении к kubelet, исключи из прокси адрес узла и внутренние сети. Ниже указаны подсети стенда ЛР7. Адрес узла можно сверить командой `k get nodes -o wide`.

```bash
colima ssh --profile itmo-lab7 -- sudo sh -ec '
  mkdir -p /etc/systemd/system/k3s.service.d
  printf "[Service]\nEnvironment=NO_PROXY=127.0.0.1,localhost,192.168.5.0/24,10.42.0.0/16,10.43.0.0/16,.svc,.cluster.local\n" > /etc/systemd/system/k3s.service.d/90-itmo-lab7-no-proxy.conf
  systemctl daemon-reload
  systemctl restart k3s
'
```

## Ubuntu с K3s

На выделенной Ubuntu ВМ потребуются Docker для сборки образа, OpenSSL, K3s с Traefik и хранилищем `local-path`. Использовать [официальную инструкцию установки K3s](https://docs.k3s.io/quick-start). Для API, БД и мониторинга стоит выделить от 2 vCPU и 4 ГиБ RAM. На чистом K3s Docker и containerd хранят образы раздельно, поэтому образ после сборки нужно импортировать в K3s.

```bash
sudo k3s kubectl get nodes
sudo docker build -t jobsearch-api:lab7 ../lab1
sudo docker save jobsearch-api:lab7 | sudo k3s ctr images import -
sudo bash ./create-secret.sh
k() { sudo k3s kubectl "$@"; }
k apply -k manifests
k -n jobsearch rollout status statefulset/postgres --timeout=180s
k -n jobsearch rollout status deployment/jobsearch-api --timeout=180s
k -n kube-system port-forward svc/traefik 18080:80
```

## Мониторинг и проверка

На сервере доп выполнить создание секрета и `k apply -k monitoring` с функцией `k` из предыдущего раздела. Последние две команды показывают пароль и открывают доступ к Grafana.

```bash
if [ -z "$(k -n jobsearch get secret grafana-secrets --ignore-not-found -o name)" ]; then
  { printf 'ADMIN_PASSWORD='; openssl rand -hex 24; } |
    k -n jobsearch create secret generic grafana-secrets --from-env-file=/dev/stdin
fi
k apply -k monitoring
k -n jobsearch rollout status deployment/grafana --timeout=180s
k -n jobsearch get secret grafana-secrets -o jsonpath='{.data.ADMIN_PASSWORD}' | openssl base64 -d -A
k -n jobsearch port-forward svc/grafana 13000:3000
```

В [Grafana](http://127.0.0.1:13000/) войди как `admin`. В Explore доступны `probe_success{job="jobsearch-http"}` и `probe_duration_seconds{job="jobsearch-http"}` в Prometheus, а также `{namespace="jobsearch", container="api"}` в Loki. Ресурсы подов показывает `k -n jobsearch top pods` после первого сбора Metrics Server. Метрики и логи мониторинга хранятся во временных томах подов.

Проверка восстановления и отката на учебном стенде:

```bash
k -n jobsearch get pods,pvc,ingress
k -n jobsearch get pods -l app=jobsearch-api
k -n jobsearch delete pod -l app=jobsearch-api
k -n jobsearch rollout status deployment/jobsearch-api --timeout=120s
k -n jobsearch get pods -l app=jobsearch-api
curl --retry 10 --retry-delay 1 -fsS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:18080/v1/skills

k -n jobsearch set image deployment/jobsearch-api api=jobsearch-api:missing-lab7
k -n jobsearch rollout status deployment/jobsearch-api --timeout=20s  # ожидается тайм-аут
k -n jobsearch rollout undo deployment/jobsearch-api
k -n jobsearch rollout status deployment/jobsearch-api --timeout=120s
```

Временный тег имитирует сбой выкладки. После отката снова проверь `/v1/skills` через Traefik. При обновлении рабочего образа используй новый тег, чтобы K3s не переиспользовал предыдущий образ с тем же тегом.
