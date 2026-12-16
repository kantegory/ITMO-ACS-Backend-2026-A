# Деплой и мониторинг

## Деплой

В облаке RecipeHub работает в кластере K3s. Приложение устанавливается через Helm. Ingress направляет внешние запросы в Gateway.

Для установки на подготовленный кластер ЛР7 нужны контекст kubectl и загруженные образы приложения с общим тегом. Запуск выполняется из каталога `БР1.2/Гайдук Алина`.

```bash
bash labs/lab7/deploy.sh "$KUBE_CONTEXT" "$IMAGE_TAG"
kubectl --context "$KUBE_CONTEXT" -n recipehub-lab7 get pods
```

В ДЗ8 обновления автоматизированы через GitHub Actions. После тестов образы публикуются в Yandex Container Registry, а Helm обновляет сервисы. После деплоя проверяются `/healthz` и `/api/v1/dish-types`.

## Мониторинг

- Prometheus собирает метрики. Blackbox Exporter проверяет `/healthz` каждые 15 секунд.
- Alloy отправляет логи в Loki.
- Grafana показывает метрики и логи.

Чтобы проверить доступность сервисов, в Grafana откройте **Explore**, выберите Prometheus и выполните запрос.

```promql
recipehub_service_availability
```

Значение `1` означает, что сервис отвечает, `0` — проверка не прошла, `-1` — нет результата проверки.
