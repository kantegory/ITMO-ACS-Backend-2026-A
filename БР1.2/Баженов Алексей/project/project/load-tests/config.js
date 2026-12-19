// Общая конфигурация нагрузочных тестов Restaurant Booking (ДЗ10).
//
// Профиль (smoke/load/stress/spike), база URL, тестовые учётные данные и
// пороги SLO. Значения переопределяются через -e VAR=value или окружение.

export const BASE_URL = (__ENV.BASE_URL || "http://82.179.250.71:82").replace(/\/+$/, "");

// Отдельный loadtest-пользователь (создаётся scripts/seed-loadtest.sh).
export const TEST_EMAIL = __ENV.TEST_EMAIL || "loadtest@example.com";
export const TEST_PASSWORD = __ENV.TEST_PASSWORD || "loadtest123";

// Ресторан и стол для сценариев (создаются/находятся scripts/seed-loadtest.sh).
export const RESTAURANT_ID = Number(__ENV.RESTAURANT_ID || 1);
export const TABLE_ID = Number(__ENV.TABLE_ID || 1);

// Профиль: smoke | load | stress | spike
export const PROFILE = (__ENV.PROFILE || "smoke").toLowerCase();

// ---------------------------------------------------------------------------
// Профили нагрузки (сценарий user_flow = userFlow из load-test.js)
// ---------------------------------------------------------------------------
// Smoke   — закрытая модель (constant-vus): 2 VU, 30 сек, think time 0.5–1.5 с.
//           Цель: сценарий валиден, авторизация и проверки проходят.
// Load    — открытая модель (ramping-arrival-rate): выход на 50 RPS за 1 мин,
//           удержание 5 мин, спад. 50 RPS выбраны как рабочий трафик
//           учебного стенда: 80% чтение (~40 RPS) + 20% запись/логин (~10 RPS).
// Stress  — открытая модель, ступени 50 → 100 → 150 → 200 → 300 RPS по 2 мин;
//           ищем точку деградации (breakpoint).
// Spike   — открытая модель: 20 RPS → резкий скачок до 250 RPS на 20 сек →
//           возврат к 20 RPS; проверяем переживает ли кластер пик.

const PROFILES = {
  smoke: {
    executor: "constant-vus",
    exec: "userFlow",
    vus: 2,
    duration: "30s",
    gracefulStop: "10s",
  },

  load: {
    executor: "ramping-arrival-rate",
    exec: "userFlow",
    startRate: 20,
    timeUnit: "1s",
    preAllocatedVUs: 50,
    maxVUs: 150,
    stages: [
      { duration: "1m", target: 50 },
      { duration: "5m", target: 50 },
      { duration: "1m", target: 20 },
      { duration: "1m", target: 0 },
    ],
    gracefulStop: "30s",
  },

  stress: {
    executor: "ramping-arrival-rate",
    exec: "userFlow",
    startRate: 20,
    timeUnit: "1s",
    preAllocatedVUs: 100,
    maxVUs: 400,
    stages: [
      { duration: "1m", target: 50 },
      { duration: "2m", target: 100 },
      { duration: "2m", target: 150 },
      { duration: "2m", target: 200 },
      { duration: "2m", target: 300 },
      { duration: "1m", target: 0 },
    ],
    gracefulStop: "30s",
  },

  spike: {
    executor: "ramping-arrival-rate",
    exec: "userFlow",
    startRate: 20,
    timeUnit: "1s",
    preAllocatedVUs: 100,
    maxVUs: 400,
    stages: [
      { duration: "1m", target: 20 },
      { duration: "20s", target: 250 },
      { duration: "20s", target: 20 },
      { duration: "1m", target: 20 },
    ],
    gracefulStop: "30s",
  },
};

export function scenarioConfig(profile = PROFILE) {
  if (!PROFILES[profile]) {
    throw new Error(
      `Неизвестный PROFILE="${profile}". Допустимо: ${Object.keys(PROFILES).join(", ")}`,
    );
  }
  return { user_flow: PROFILES[profile] };
}

// ---------------------------------------------------------------------------
// Пороги SLO (таблица SLI/SLO/SLA в отчёте ДЗ10)
//   http_req_failed — k6: 4xx/5xx и сетевые ошибки;
//   business_errors — HTTP 200, но в теле { error: CODE };
//   http_req_duration{endpoint:*} — перцентили по группам эндпоинтов.
//
// В Stress-профиле SLO по latency не применяются: цель — найти точку
// деградации, поэтому проверяется только отсутствие шторма 5xx (> 5%).
// ---------------------------------------------------------------------------
export function thresholds(profile = PROFILE) {
  if (profile === "stress") {
    return {
      http_req_failed: ["rate<0.05"],
    };
  }

  return {
    // Общий error rate: < 1%.
    http_req_failed: ["rate<0.01"],
    business_errors: ["rate<0.01"],

    // Чтение (GET): p95 < 300 мс, p99 < 800 мс.
    "http_req_duration{endpoint:read}": ["p(95)<300", "p(99)<800"],
    "http_req_duration{endpoint:list}": ["p(95)<300", "p(99)<800"],
    "http_req_duration{endpoint:menu}": ["p(95)<300", "p(99)<800"],
    "http_req_duration{endpoint:reviews}": ["p(95)<300", "p(99)<800"],

    // Запись (POST/DELETE брони): p95 < 500 мс, p99 < 1200 мс.
    "http_req_duration{endpoint:reservation_write}": ["p(95)<500", "p(99)<1200"],

    // Логин (bcrypt на CPU): p95 < 600 мс, p99 < 1500 мс.
    "http_req_duration{endpoint:login}": ["p(95)<600", "p(99)<1500"],
  };
}
