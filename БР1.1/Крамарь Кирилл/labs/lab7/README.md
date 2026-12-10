# ЛР7. Сервис рецептов в Kubernetes

## Локальная репетиция

На Mac с Apple Silicon проверен одноузловой K3s в k3d, Kubernetes v1.35.5+k3s1. Приложение соответствует версии ДЗ6 747c0c3. В namespace recipes работают Gateway, Auth, Recipe и Interaction, три PostgreSQL 16 и RabbitMQ. Для первого запуска нужны Docker Desktop, k3d, kubectl, OpenSSL с поддержкой -addext и Python 3.

Из папки ЛР7 запустите:

```bash
./deploy-local.sh
export KUBECONFIG="$PWD/.local/kubeconfig"
export CURL_CA_BUNDLE="$PWD/.local/tls.crt"
kubectl -n recipes get deploy,sts,pvc
curl --noproxy '*' https://localhost:18443/health
python3 check_public.py https://localhost:18443 --local-recovery
```

Скрипт собирает четыре образа, импортирует их в containerd, создаёт секреты, ждёт готовности хранилищ и применяет манифесты. При повторном запуске использует прежние пароли. В .local находятся локальные реквизиты доступа и сертификат. Git исключает этот каталог. Публичный Swagger расположен на https://localhost:18443/docs/public/. Для curl доверие к учебному сертификату задаёт CURL_CA_BUNDLE.

Публичный сквозной тест использует временного пользователя. Флаг --local-recovery дополнительно проверяет очередь и число строк в таблице лайков, затем пересоздаёт под recipe-db и под Gateway. После восстановления тест читает сохранённый рецепт с исходным ID. Результаты реального запуска и снимок потребления ресурсов приведены в verification-local.txt. В конфигурации с одной репликой при её замене возможен перерыв.

После показа выполните `k3d cluster stop itmo-lr7`. Диск и учебные данные сохраняются. Для продолжения можно снова вызвать ./deploy-local.sh.

## Облачное развёртывание в VK Cloud

На ВМ 90.156.214.237 работают два учебных стенда. HTTP на порту 80 направляется в Nginx и Compose ДЗ6. HTTPS на 443 направляется в Traefik отдельного одноузлового кластера recipes-vk. Его Docker-сеть, учётные данные и четыре PVC принадлежат ЛР7. Порт 16443 Kubernetes API привязан к loopback ВМ.

Для демонстрации с Mac из каталога ЛР7:

```bash
export CURL_CA_BUNDLE="$PWD/cloud/public-cert.pem"
curl --cacert "$CURL_CA_BUNDLE" https://90.156.214.237/health
python3 check_public.py https://90.156.214.237
```

При маршрутизации через VPN на этом Mac используется переменная LAB_INTERFACE=en0 для скрипта и параметр --interface en0 для curl. Сертификат учебный, содержит публичный IP в SAN. Файл public-cert.pem содержит его открытую часть. Для Swagger в браузере нужно доверие к этому сертификату.

### Воспроизведение выкладки

1. Собрать четыре образа из app/docker на Mac с параметрами --platform linux/amd64 и тегами itmo/ИМЯ:747c0c3-amd64. Передать docker save через SSH и импортировать образы в containerd узла. PostgreSQL 16 и RabbitMQ 3.13-management можно импортировать из кэша Docker этой ВМ.
2. Для нового стенда создать кластер k3d 5.9.0 командой ниже. Проброс порта 443 относится к балансировщику кластера. Узел также сохраняет локальные тома при пересоздании прикладных подов.

   ```bash
   sudo ~/itmo-lr7/k3d cluster create recipes-vk --image rancher/k3s:v1.35.5-k3s1 \
     --api-port 127.0.0.1:16443 --port '443:443@loadbalancer' \
     --kubeconfig-update-default=false --kubeconfig-switch-context=false --wait
   ```

3. На Mac открыть SSH-туннель к API с -L 127.0.0.1:16443:127.0.0.1:16443. Сохранить результат sudo ~/itmo-lr7/k3d kubeconfig get recipes-vk через SSH в приватный локальный файл, выставить ему права 600 и указать его путь в KUBECONFIG. Проверить текущий контекст k3d-recipes-vk. Выполнить ./init-local.sh. Скрипт выбирает сертификат и Secret по контексту.
4. В namespace recipes применить k8s/config.yaml, k8s/services.yaml и k8s/storage.yaml. После готовности трёх баз и RabbitMQ выполнить kubectl apply -k cloud. Проверить rollout четырёх Deployment и статус PVC. Открытая копия сертификата для клиента создаётся в .local/cloud/tls.crt.
5. Для полного сценария на учебном стенде запустить check_public.py с HTTPS-адресом и флагом --cloud-recovery. Команда проверяет контекст, создаёт тестовые данные и пересоздаёт под recipe-db и Gateway. Во время замены единственной реплики возможен краткий перерыв. Результаты выкладки и контроля ДЗ6 приведены в verification-cloud.txt.
