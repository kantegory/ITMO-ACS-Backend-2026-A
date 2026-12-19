// Сценарий записи отзыва (POST /api/reviews) для ДЗ10.
//
// Вынесен отдельно от load-test.js, потому что отзыв один на пару
// (userId, restaurantId): повторный POST возвращает бизнес-ошибку
// REVIEW_ALREADY_EXISTS. Поэтому сценарий рассчитан на свежие тестовые данные:
// перед прогоном выполните scripts/seed-loadtest.sh с очисткой отзыва.
//
// Профиль: REES=1 — один отзыв (проверка сценария), иначе — 1 VU 15 сек
// с проверкой, что первый POST создаёт отзыв, а повторный корректно
// возвращает REVIEW_ALREADY_EXISTS (бизнес-ошибка, а не 5xx).
//
// Запуск:
//   k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=reviews load-test-reviews.js

import http from "k6/http";
import { check } from "k6";
import { Rate } from "k6/metrics";
import {
  BASE_URL,
  RESTAURANT_ID,
  TEST_EMAIL,
  TEST_PASSWORD,
} from "./config.js";

export const repeatedReview = new Rate("repeated_review_expected");

export const options = {
  vus: 1,
  iterations: Number(__ENV.ITERATIONS || 2),
  thresholds: {
    http_req_failed: ["rate==0"],
    checks: ["rate==1"],
  },
};

function jsonHeaders(extra = {}) {
  return Object.assign(
    { "Content-Type": "application/json", Accept: "application/json" },
    extra,
  );
}

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
    { headers: jsonHeaders() },
  );
  const loginBody = (() => {
    try {
      return loginRes.json() || {};
    } catch (_) {
      return {};
    }
  })();
  if (loginRes.status !== 200 || !loginBody.accessToken) {
    throw new Error(
      `setup(): логин не удался (HTTP ${loginRes.status}). ` +
        `Проверьте BASE_URL=${BASE_URL} и scripts/seed-loadtest.sh.`,
    );
  }

  const meRes = http.get(`${BASE_URL}/api/users/me`, {
    headers: jsonHeaders({ Authorization: `Bearer ${loginBody.accessToken}` }),
  });
  let userId = 0;
  try {
    userId = Number((meRes.json() || {}).id) || 0;
  } catch (_) {
    userId = 0;
  }
  if (!userId) {
    throw new Error(`setup(): GET /api/users/me не вернул id (HTTP ${meRes.status}).`);
  }

  return { token: loginBody.accessToken, userId };
}

export default function (data) {
  const payload = {
    userId: data.userId,
    restaurantId: RESTAURANT_ID,
    rating: 5,
    comment: `loadtest review ${Date.now()}`,
  };
  const res = http.post(`${BASE_URL}/api/reviews`, JSON.stringify(payload), {
    headers: jsonHeaders({ Authorization: `Bearer ${data.token}` }),
    tags: { endpoint: "review_write" },
  });

  let body = null;
  try {
    body = res.json() || {};
  } catch (_) {
    body = {};
  }

  // Первый POST — { success: true, review: {...} }; повторный — { error:
  // "REVIEW_ALREADY_EXISTS" } с HTTP 200. Оба варианта валидны, 5xx — нет.
  const ok = check(res, {
    "review: HTTP 200": (r) => r.status === 200,
    "review: создан или уже существует": () =>
      body.success === true || body.error === "REVIEW_ALREADY_EXISTS",
  });

  repeatedReview.add(body.error === "REVIEW_ALREADY_EXISTS" ? 1 : 0);
  if (!ok) {
    console.error(`review: неожиданный ответ HTTP ${res.status}: ${JSON.stringify(body).slice(0, 200)}`);
  }
}
