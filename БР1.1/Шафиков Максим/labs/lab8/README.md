# ЛР8. Нагрузочное тестирование и HPA

Испытания Job Search API выполняются в локальном K3s ЛР7. Пространство `jobsearch-perf` содержит отдельный экземпляр API и тестовый PostgreSQL. Генератор k6 работает как Kubernetes Job в том же кластере и обращается к внутреннему Service. Prometheus собирает cAdvisor и kube-state-metrics и принимает метрики k6 через remote write. Grafana загружает панель ЛР8 при запуске.

## Что лежит в каталоге

| Файл | Назначение |
| --- | --- |
| `prepare.sh` | Создаёт секреты тестового пространства, возвращает одну реплику и исходные ресурсы, запускает стенд и мониторинг. |
| `workload/kustomization.yaml` | Повторно использует ресурсы ЛР7 в отдельном namespace, удаляя правило Ingress из испытательного профиля. |
| `tuned-resources.yaml` | Патч ресурсов контейнера API. Запрос CPU увеличен со 100 до 250 mCPU, лимит с 500 до 1000 mCPU. |
| `hpa.yaml` | Масштабирует API от 1 до 3 реплик по CPU контейнера `api`. Цель составляет 65% от запроса CPU. Для уменьшения числа реплик предусмотрено окно 45 секунд. |
| `monitoring/` | Манифесты и конфигурация Prometheus, kube-state-metrics и Grafana. Метрики Docker-контейнеров сопоставляются с подами по ID контейнера. |
| `run-load.sh` | Запускает профиль Load из ДЗ10 с указанной длительностью и интенсивностью и сохраняет сводку в `results/`. |

## На локальном устройстве

Нужны локальный K3s ЛР7 и образ `jobsearch-api:lab7`. Если этого профиля ещё нет, из каталога ЛР8 выполнить `../lab7/start-local.sh`. Чтобы включить существующий профиль, выполнить `colima start itmo-lab7 --activate=false`.

Из каталога ЛР8:

```bash
./prepare.sh
k() { kubectl --context colima-itmo-lab7 -n jobsearch-perf "$@"; }
k top pods
./run-load.sh before-12 1 60
./run-load.sh before-36 3 120
```

Числа после имени теста — множитель частоты и длительность в секундах. При множителе 1 подаётся 12 запросов/с, при 3 — 36 запросов/с. На каждом уровне сохраняются пропорции поиска, записи и входа 10:1:1. При нарушении порогов k6 завершает Job с ошибкой и сохраняет сводку. Для нового прогона используй новое имя теста.

Во втором терминале открыть Grafana.

```bash
kubectl --context colima-itmo-lab7 -n jobsearch-perf get secret grafana-secrets \
  -o jsonpath='{.data.ADMIN_PASSWORD}' | openssl base64 -d -A
kubectl --context colima-itmo-lab7 -n jobsearch-perf \
  port-forward svc/perf-grafana 13008:3000
```

Открыть [панель ЛР8](http://127.0.0.1:13008/d/jobsearch-lr8), войти как `admin`. На панели есть CPU, память, throttling, готовые реплики, p95, RPS, ошибки и пропуски.

Для повторного прогона применить новые ресурсы и HPA:

```bash
k patch deployment/jobsearch-api --type=strategic --patch-file tuned-resources.yaml
k rollout status deployment/jobsearch-api --timeout=150s
k apply -f hpa.yaml
k wait --for=condition=ScalingActive hpa/jobsearch-api --timeout=90s
```

Дождаться одной готовой реплики и свежих метрик CPU. В отдельном терминале запустить `kubectl --context colima-itmo-lab7 -n jobsearch-perf get hpa -w`. Выполнить `./run-load.sh after-36 3 120` и наблюдать за масштабированием после завершения нагрузки. После возвращения к одной реплике можно отдельно повторить уровень 12 запросов/с командой `./run-load.sh after-12 1 60`.

Для проверки 48 запросов/с с одной стартовой реплики использовать `./run-load.sh after-48 4 90`. Параметр `K6_NO_VU_CONNECTION_REUSE=true` перед командой запускает отдельный опыт с новым TCP-соединением на итерацию. В этом опыте вновь созданные поды начинают получать часть запросов через Service. Для сравнения разных режимов соединения использовать разные имена прогона и ждать возврата HPA к одной реплике между запусками.

Для возврата к исходному профилю снова выполнить `./prepare.sh`. Данные тестового PostgreSQL и Prometheus сохраняются на PVC. Остановить всю виртуальную машину вместе с ЛР7 и ЛР8 можно командой `colima stop itmo-lab7`.

[Принцип работы HPA](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/) · [Вывод k6 в Prometheus](https://grafana.com/docs/k6/latest/results-output/real-time/prometheus-remote-write/)
