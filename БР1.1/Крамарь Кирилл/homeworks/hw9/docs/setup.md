# Запуск и проверка доступности

## На стенде VK Cloud

Шлюз развёрнут в Kubernetes и доступен по адресу `https://90.156.214.237`. Скачайте [публичный сертификат стенда](files/public-cert.pem) и выполните команду из каталога с файлом.

```sh
curl --cacert public-cert.pem https://90.156.214.237/health
```

Ответ содержит `service: api-gateway`, `status: ok` и поле `revision` с версией приложения. Доступность шлюза проверяет первый запрос коллекции. Остальные запросы обращаются к прикладным сервисам.

## На своём компьютере

Нужны Docker с Compose, Git и OpenSSL. В общей локальной ветке main перейдите из папки ДЗ9 в исходники ДЗ8. При первом запуске создайте отдельный файл настроек. Сохраните его для повторных запусков с теми же базами.

```sh
cd ../hw8/app
if [ ! -e .env ]; then
  (
    umask 077
    {
      echo DEPLOY_REVISION=local
      for key in JWT_SECRET_KEY SERVICE_JWT_SECRET AUTH_DB_PASSWORD RECIPE_DB_PASSWORD INTERACTION_DB_PASSWORD RABBIT_PASSWORD; do
        echo "$key=$(openssl rand -hex 32)"
      done
    } > .env
  )
fi
docker compose -p hw9-recipes up -d --build --wait
curl -fsS http://127.0.0.1:8000/health
```

Для локальных запросов задайте `baseUrl` равным `http://127.0.0.1:8000`. Порт 8000 должен быть свободен. Для остановки выполните `docker compose -p hw9-recipes stop`. Файл `.env` содержит пароли локальных сервисов, храните его вне Git.
