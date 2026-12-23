# ЛР8. Нагрузочное тестирование в облаке и автоскейлинг

Приложение из ЛР7 развёрнуто в Yandex Managed Kubernetes. Нагрузка подаётся сценариями k6 из ДЗ10, графики смотрятся в Grafana (kube-prometheus-stack).

## Что здесь

- `k8s/` — kustomize-оверлей поверх `../lab7/k8s`: новые requests/limits, HPA для всех четырёх сервисов с `behavior`
- `helm/ingress-nginx.yaml` — ingress с метриками для Prometheus
- `monitoring/autoscaling.json` — дашборд Grafana: реплики HPA, CPU относительно requests, троттлинг, RPS и задержка на ingress
- `k6/hpa.js` — две ступени нагрузки (30 и 60 итераций в секунду) для проверки автоскейлинга
- `k6/soak.js` — 30 минут постоянной нагрузки
- `results/` — вывод k6, HTML-отчёты и состояние HPA по времени для прогонов до и после тюнинга

## Запуск

Инфраструктура и мониторинг поднимаются так же, как в ЛР7. Затем:

```bash
helm upgrade ingress-nginx ingress-nginx/ingress-nginx --version 4.15.1 -n ingress-nginx -f helm/ingress-nginx.yaml --set controller.service.loadBalancerIP=<ingress_ip>
kubectl -n monitoring create configmap lab8-dashboard --from-file=monitoring/autoscaling.json
kubectl -n monitoring label configmap lab8-dashboard grafana_dashboard=1
kubectl kustomize k8s | sed "s/REGISTRY_ID/<id реестра>/g" | kubectl apply -f -
```

Нагрузка:

```bash
cd k6
k6 run -e BASE_URL=http://<ingress_ip> hpa.js
k6 run -e BASE_URL=http://<ingress_ip> soak.js
```

Состояние HPA во время теста:

```bash
kubectl -n restaurant-booking get hpa -w
kubectl -n restaurant-booking top pods
```
