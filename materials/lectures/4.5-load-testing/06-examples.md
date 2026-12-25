# 06. Готовые примеры и конфиги

Адаптируйте URL, маршруты, тестовые учётные данные и пороги SLO под ваш проект.

## Сценарий для Grafana k6 (`load-test.js`)

Включает авторизацию один раз в `setup()`, два профиля нагрузки (основное чтение + запись), проверки и пороги SLO:

```javascript
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "https://api.example.com";

export const options = {
  scenarios: {
    // Плавный выход на нагрузку, удержание, спад (Load-профиль)
    browse_catalog: {
      executor: "ramping-vus",
      exec: "browseCatalog",
      startVUs: 0,
      stages: [
        { duration: "1m", target: 30 },
        { duration: "3m", target: 30 },
        { duration: "1m", target: 60 },
        { duration: "2m", target: 60 },
        { duration: "1m", target: 0 },
      ],
    },
    // Открытая модель: фиксированный RPS на создание записей
    create_booking: {
      executor: "ramping-arrival-rate",
      exec: "createBooking",
      startRate: 2,
      timeUnit: "1s",
      preAllocatedVUs: 20,
      maxVUs: 50,
      stages: [
        { duration: "1m", target: 10 },
        { duration: "3m", target: 10 },
        { duration: "1m", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{endpoint:catalog}": ["p(95)<250", "p(99)<600"],
    "http_req_duration{endpoint:booking}": ["p(95)<400", "p(99)<800"],
  },
};

export function setup() {
  const res = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({
      email: __ENV.TEST_EMAIL || "loadtest@example.com",
      password: __ENV.TEST_PASSWORD || "StrongPass123!",
    }),
    { headers: { "Content-Type": "application/json" } }
  );

  check(res, { "login status 200": (r) => r.status === 200 });
  return { token: res.json("accessToken") };
}

export function browseCatalog() {
  const res = http.get(`${BASE_URL}/api/items?limit=20`, {
    tags: { endpoint: "catalog" },
  });

  check(res, {
    "catalog status 200": (r) => r.status === 200,
    "catalog has items": (r) => Array.isArray(r.json()),
  });

  sleep(1);
}

export function createBooking(data) {
  const payload = JSON.stringify({
    itemId: 1,
    date: "2026-12-20T18:00:00Z",
  });

  const res = http.post(`${BASE_URL}/api/bookings`, payload, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.token}`,
    },
    tags: { endpoint: "booking" },
  });

  check(res, {
    "booking created": (r) => r.status === 201 || r.status === 200,
  });
}
```

Запуск с веб-дашбордом `k6` и экспортом метрик в Prometheus:

```bash
# Локальный веб-отчёт k6 (откроется на http://127.0.0.1:5665) с сохранением HTML-отчёта
K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=report.html \
BASE_URL=https://api.example.com k6 run load-test.js

# Выгрузка метрик в Prometheus (требуется --web.enable-remote-write-receiver)
K6_PROMETHEUS_RW_SERVER_URL=http://<prometheus-host>:9090/api/v1/write \
K6_PROMETHEUS_RW_TREND_STATS="p(95),p(99),avg,max" \
BASE_URL=https://api.example.com \
k6 run -o experimental-prometheus-rw load-test.js
```

## Сценарий для Locust (`locustfile.py`)

```python
import os
from locust import HttpUser, task, between


class ApiUser(HttpUser):
    wait_time = between(0.5, 1.5)
    token = None

    def on_start(self):
        resp = self.client.post(
            "/api/auth/login",
            json={
                "email": os.getenv("TEST_EMAIL", "loadtest@example.com"),
                "password": os.getenv("TEST_PASSWORD", "StrongPass123!"),
            },
        )
        if resp.status_code == 200:
            self.token = resp.json().get("accessToken")

    @task(4)
    def browse_catalog(self):
        self.client.get("/api/items?limit=20", name="/api/items")

    @task(1)
    def create_booking(self):
        headers = {"Authorization": f"Bearer {self.token}"} if self.token else {}
        self.client.post(
            "/api/bookings",
            json={"itemId": 1, "date": "2026-12-20T18:00:00Z"},
            headers=headers,
            name="/api/bookings",
        )
```

Запуск:

```bash
# С веб-интерфейсом на http://localhost:8089
locust -f locustfile.py --host=https://api.example.com

# Без UI (headless) на 5 минут, 50 пользователей, рост 5/сек
locust -f locustfile.py --host=https://api.example.com \
  --headless -u 50 -r 5 -t 5m
```

## Сценарий для Artillery (`load-test.yml`)

```yaml
config:
  target: "https://api.example.com"
  phases:
    - name: Warm up
      duration: 60
      arrivalRate: 5
    - name: Load
      duration: 180
      arrivalRate: 20
      rampTo: 50
    - name: Cool down
      duration: 60
      arrivalRate: 5
  plugins:
    expect: {}
    ensure:
      thresholds:
        - "http.response_time.p95": 250
        - "http.response_time.p99": 600
      conditions:
        - expression: "vusers.failed == 0"

scenarios:
  - name: Browse catalog
    weight: 4
    flow:
      - get:
          url: "/api/items?limit=20"
          expect:
            - statusCode: 200

  - name: Auth and read profile
    weight: 1
    flow:
      - post:
          url: "/api/auth/login"
          json:
            email: "loadtest@example.com"
            password: "StrongPass123!"
          capture:
            - json: "$.accessToken"
              as: "token"
      - get:
          url: "/api/auth/me"
          headers:
            Authorization: "Bearer {{ token }}"
          expect:
            - statusCode: 200
```

Запуск (в Artillery 2.0.22+ команда `artillery report` удалена — результаты сохраняются в JSON через `--output` или отправляются в Prometheus/OpenTelemetry):

```bash
npx artillery run load-test.yml --output report.json
```

## Манифест `Deployment` (ресурсы и пробы) + `HorizontalPodAutoscaler`

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: catalog-service
  namespace: app
spec:
  replicas: 2
  selector:
    matchLabels:
      app: catalog-service
  template:
    metadata:
      labels:
        app: catalog-service
    spec:
      containers:
        - name: catalog-service
          image: cr.yandex/<registry-id>/catalog-service:v1.0.0
          ports:
            - containerPort: 3000
          resources:
            requests:
              cpu: "200m"
              memory: "256Mi"
            limits:
              cpu: "600m"
              memory: "512Mi"
          readinessProbe:
            httpGet:
              path: /health
              port: 3000
            initialDelaySeconds: 5
            periodSeconds: 5
          livenessProbe:
            httpGet:
              path: /health
              port: 3000
            initialDelaySeconds: 15
            periodSeconds: 10
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: catalog-service-hpa
  namespace: app
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: catalog-service
  minReplicas: 2
  maxReplicas: 8
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 0
      policies:
        - type: Percent
          value: 100
          periodSeconds: 30
        - type: Pods
          value: 2
          periodSeconds: 30
      selectPolicy: Max
    scaleDown:
      stabilizationWindowSeconds: 180
      policies:
        - type: Percent
          value: 50
          periodSeconds: 60
```
