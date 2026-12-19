// Дополнительный сценарий для ЛР8: чтение с фильтрами (узкие места на БД).
//
// Почему отдельно: основной userFlow (ДЗ10) содержит ~40% запросов, которые
// возвращают все строки без фильтров (GET /api/restaurants?city=… — при пустом
// городе, меню, столы, отзывы) и лишь 25% идут через фильтр по городу.
// Этот сценарий шлёт только «тяжёлые» для БД выборки: список с фильтром
// city/district/cuisineType и сортировкой price_asc/price_desc.
//
// Профиль — открытая модель ramping-arrival-rate, ступени как у Load:
//   LOAD_RPS (50) итераций/сек, удержание LOAD_DURATION (5m), спад.
// Порог SLO — только по http_req_duration{endpoint:filter}:
//   p95 < 300 мс, p99 < 800 мс, error rate < 1%.
//
// Запуск:
//   k6 run -e BASE_URL=http://82.179.250.71:82 project/load-tests/load-test-filter.js

import http from "k6/http";
import { check } from "k6";
import { BASE_URL } from "./config.js";

const RPS = Number(__ENV.LOAD_RPS || 50);
const HOLD = __ENV.LOAD_DURATION || "5m";

export const options = {
  scenarios: {
    filtered_list: {
      executor: "ramping-arrival-rate",
      exec: "filteredList",
      startRate: Math.max(1, Math.round(RPS / 2.5)),
      timeUnit: "1s",
      preAllocatedVUs: 50,
      maxVUs: 300,
      stages: [
        { duration: "1m", target: RPS },
        { duration: HOLD, target: RPS },
        { duration: "1m", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{endpoint:filter}": ["p(95)<300", "p(99)<800"],
  },
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
};

const QUERIES = [
  "city=%D0%A1%D0%B0%D0%BD%D0%BA%D1%82-%D0%9F%D0%B5%D1%82%D0%B5%D1%80%D0%B1%D1%83%D1%80%D0%B3", // Санкт-Петербург
  "city=%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0&sort=price_asc", // Москва, sort=price_asc
  "city=%D0%A1%D0%B0%D0%BD%D0%BA%D1%82-%D0%9F%D0%B5%D1%82%D0%B5%D1%80%D0%B1%D1%83%D1%80%D0%B3&district=%D0%A6%D0%B5%D0%BD%D1%82%D1%80%D0%B0%D0%BB%D1%8C%D0%BD%D1%8B%D0%B9", // СПб, Центральный
  "cuisineType=Italian&priceCategory=medium",
  "city=%D0%9A%D0%B0%D0%B7%D0%B0%D0%BD%D1%8C&sort=price_desc", // Казань, sort=price_desc
  "district=%D0%9F%D1%80%D0%B8%D0%BC%D0%BE%D1%80%D1%81%D0%BA%D0%B8%D0%B9&cuisineType=Russian",
];

export default function filteredList() {
  const q = QUERIES[Math.floor(Math.random() * QUERIES.length)];
  const res = http.get(`${BASE_URL}/api/restaurants?${q}`, {
    headers: { Accept: "application/json" },
    tags: { endpoint: "filter" },
  });

  check(res, {
    "filter: HTTP 200": (r) => r.status === 200,
    "filter: массив": (r) => {
      try {
        return Array.isArray(r.json());
      } catch (_) {
        return false;
      }
    },
  });
}
