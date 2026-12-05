# Проверка стенда

Начните со справочника типов жилья. Этот запрос проходит через Nginx, gateway и catalog.

```bash
curl -i "http://84.201.171.85/api/v1/property-types/"
```

Рабочий ответ содержит HTTP 200 и массив типов. X-Rent-Release показывает SHA gateway. Если публичный IP ВМ изменился, обновите адрес в облачном окружении Postman.

На ВМ:

```bash
sudo k3s kubectl -n rent get gitrepository,kustomization
sudo k3s kubectl -n rent get deployments,pods
sudo k3s kubectl -n rent logs deployment/gateway --tail=80
sudo k3s kubectl -n rent logs deployment/catalog --tail=80
sudo k3s kubectl -n monitoring get pods
```

При 502 проверьте готовность gateway. Если под остался в ImagePullBackOff, посмотрите события пода, тег образа и ссылку на rent-ghcr. Если заявка создана, но сообщения нет, ищите ошибку публикации в deals и ошибку обработки в messaging.

В ЛР7 Prometheus собирает метрики, Blackbox Exporter проверяет HTTP-доступность, а Alloy отправляет логи в Loki. Результаты видны в Grafana на дашборде «ЛР7 · Мониторинг микросервисов».