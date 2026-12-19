// Сценарии нагрузочного тестирования Restaurant Booking (ДЗ10).
//
// Инструмент: Grafana k6 2.x. Точка входа — userFlow().
//
// Микс трафика (~80% чтение / ~20% запись и авторизация):
//   чтение:
//     GET /api/restaurants?city=...        (список с фильтром)   25%
//     GET /api/restaurants/:id             (карточка)             10%
//     GET /api/restaurants/:id/menu        (меню)                 10%
//     GET /api/restaurants/:id/tables      (столы)                15%
//     GET /api/reviews/restaurant/:id      (отзывы + рейтинг)     20%
//   запись / авторизация:
//     POST /api/auth/login                 (логин, bcrypt)         5%
//     DELETE /api/reservations/:id         (отменить бронь)        5%
//     POST /api/reservations               (создать бронь)        10%
//
// Зачем две доли на брони: стол может держать только одну подтверждённую
// бронь (валидация на занятость в ТЗ; сейчас в коде TODO, но контракт
// закладываем такой). Поэтому каждая отмена сопровождается новой бронью:
// число подтверждённых броней не растёт, нагрузка на запись и RabbitMQ
// постоянна. Пул id для отмены создаётся в setup() (MAX_ACTIVE_RESERVATIONS).
//
// Защищённые маршруты gateway (/api/reservations*, /api/reviews, /api/users/*)
// требуют Authorization: Bearer <JWT>. Токен получается один раз в setup()
// через POST /api/auth/login и используется всеми VU.
//
// Бизнес-ошибки сервисов: HTTP 200 + { message, error: CODE } (например
// TABLE_BUSY, TABLE_NOT_FOUND, REVIEW_ALREADY_EXISTS, USER_NOT_FOUND).
// Они учитываются отдельной метрикой business_errors (Rate), чтобы не путать
// их с HTTP-ошибками.
//
// Сценарий записи отзыва (POST /api/reviews) вынесен в отдельный файл
// reviews.js: отзыв один на пару (user, restaurant), поэтому его включают
// разово на свежих тестовых данных.

import http from "k6/http";
import { check, sleep } from "k6";
import { Rate } from "k6/metrics";
import {
  BASE_URL,
  PROFILE,
  RESTAURANT_ID,
  TABLE_ID,
  TEST_EMAIL,
  TEST_PASSWORD,
  scenarioConfig,
  thresholds,
} from "./config.js";

// Кастомная метрика: HTTP 200, но в теле { error: CODE } (бизнес-ошибка сервиса).
export const businessErrors = new Rate("business_errors");

export const options = {
  scenarios: scenarioConfig(PROFILE),
  thresholds: thresholds(PROFILE),
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
};

// ---------------------------------------------------------------------------
// Вспомогательные функции
// ---------------------------------------------------------------------------

function jsonHeaders(extra = {}) {
  return Object.assign(
    {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    extra,
  );
}

function authHeaders(token) {
  return jsonHeaders({ Authorization: `Bearer ${token}` });
}

// Проверяет HTTP 200 и отсутствие бизнес-ошибки error: CODE в теле.
function checkBusiness(res, label) {
  let hasBusinessError = false;
  let body = null;
  try {
    body = res.json();
    hasBusinessError = body !== null && typeof body === "object" && body.error !== undefined;
  } catch (_) {
    hasBusinessError = false;
  }

  if (hasBusinessError) {
    console.error(
      `${label}: бизнес-ошибка ${body.error}${body.message ? ` (${body.message})` : ""}`,
    );
  }
  businessErrors.add(hasBusinessError ? 1 : 0);

  return check(res, {
    [`${label}: HTTP 200`]: (r) => r.status === 200,
    [`${label}: нет бизнес-ошибки`]: () => !hasBusinessError,
  });
}

function todayPlus(days) {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

function reservationPayload(userId, tableId, date) {
  return JSON.stringify({
    userId: userId,
    tableId: tableId,
    reservationDate: date,
    startTime: "18:00",
    endTime: "20:00",
    guestsCount: 2,
  });
}

// ---------------------------------------------------------------------------
// setup(): логин один раз, проверка стенда, создание пула броней для отмены.
// ---------------------------------------------------------------------------

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
    { headers: jsonHeaders(), tags: { endpoint: "login", phase: "setup" } },
  );

  let loginBody = {};
  try {
    loginBody = loginRes.json() || {};
  } catch (_) {
    loginBody = {};
  }

  if (loginRes.status !== 200 || !loginBody.accessToken) {
    throw new Error(
      `setup(): не удалось залогиниться под ${TEST_EMAIL} (HTTP ${loginRes.status}): ` +
        `${JSON.stringify(loginBody).slice(0, 200)}. ` +
        `Проверьте BASE_URL=${BASE_URL} и выполните scripts/seed-loadtest.sh.`,
    );
  }

  const token = loginBody.accessToken;

  // Ресторан должен существовать; берём его город для фильтра списка.
  const restaurantRes = http.get(`${BASE_URL}/api/restaurants/${RESTAURANT_ID}`, {
    headers: jsonHeaders(),
    tags: { endpoint: "read", phase: "setup" },
  });

  let city = "";
  try {
    const restaurant = restaurantRes.json();
    city = restaurant && restaurant.city ? String(restaurant.city) : "";
  } catch (_) {
    city = "";
  }

  if (restaurantRes.status !== 200 || !city) {
    throw new Error(
      `setup(): ресторан RESTAURANT_ID=${RESTAURANT_ID} не найден ` +
        `(GET /api/restaurants/${RESTAURANT_ID} → HTTP ${restaurantRes.status}, city="${city}"). ` +
        `Проверьте RESTAURANT_ID или выполните scripts/seed-loadtest.sh.`,
    );
  }

  // Стол должен существовать (используется в POST /api/reservations).
  const tablesRes = http.get(`${BASE_URL}/api/restaurants/${RESTAURANT_ID}/tables`, {
    headers: jsonHeaders(),
    tags: { endpoint: "list", phase: "setup" },
  });

  let tableCapacity = 0;
  try {
    const tables = tablesRes.json();
    const table = Array.isArray(tables) ? tables.find((t) => t.id === TABLE_ID) : null;
    tableCapacity = table ? Number(table.capacity) : 0;
  } catch (_) {
    tableCapacity = 0;
  }

  if (!tableCapacity) {
    throw new Error(
      `setup(): стол TABLE_ID=${TABLE_ID} не найден в ресторане ${RESTAURANT_ID}. ` +
        `Проверьте TABLE_ID или выполните scripts/seed-loadtest.sh.`,
    );
  }
  if (tableCapacity < 2) {
    throw new Error(
      `setup(): стол TABLE_ID=${TABLE_ID} вмещает ${tableCapacity} гостей, нужно >= 2.`,
    );
  }

  // userId нужен телу записей (резерв/отзыв); берём из /api/users/me по токену.
  const meRes = http.get(`${BASE_URL}/api/users/me`, {
    headers: authHeaders(token),
    tags: { endpoint: "me", phase: "setup" },
  });

  let userId = 0;
  try {
    userId = Number((meRes.json() || {}).id) || 0;
  } catch (_) {
    userId = 0;
  }

  if (!userId) {
    throw new Error(
      `setup(): GET /api/users/me не вернул id (HTTP ${meRes.status}). ` +
        `Проверьте loadtest-пользователя.`,
    );
  }

  // Пул броней для сценария отмены: создаём MAX_ACTIVE_RESERVATIONS броней
  // тем же loadtest-пользователем. Дальше пользователь их отменяет и бронирует
  // стол заново — набор таблиц reservation-service не растёт.
  const maxActive = Number(__ENV.MAX_ACTIVE_RESERVATIONS || 20);
  const reservationIds = [];
  const baseDate = todayPlus(2);

  for (let i = 0; i < maxActive; i++) {
    const createRes = http.post(
      `${BASE_URL}/api/reservations`,
      reservationPayload(userId, TABLE_ID, baseDate),
      { headers: authHeaders(token), tags: { endpoint: "reservation_write", phase: "setup" } },
    );
    let created = null;
    try {
      created = createRes.json();
    } catch (_) {
      created = null;
    }
    if (created && created.reservation && created.reservation.id) {
      reservationIds.push(created.reservation.id);
    } else {
      console.warn(
        `setup(): не удалось создать бронь #${i}: HTTP ${createRes.status} ` +
          `${JSON.stringify(created).slice(0, 200)}`,
      );
    }
  }

  if (reservationIds.length === 0) {
    throw new Error(
      `setup(): не создано ни одной брони для сценария отмены. ` +
        `Проверьте TABLE_ID=${TABLE_ID} (должен существовать и вмещать >=2 гостей).`,
    );
  }

  console.log(
    `setup(): BASE_URL=${BASE_URL}, PROFILE=${PROFILE}, userId=${userId}, ` +
      `ресторан=${RESTAURANT_ID} (city="${city}"), стол=${TABLE_ID}, ` +
      `пул броней=${reservationIds.length} шт.`,
  );

  return {
    token,
    userId,
    city,
    restaurantId: RESTAURANT_ID,
    tableId: TABLE_ID,
    reservationIds: reservationIds,
  };
}

// ---------------------------------------------------------------------------
// userFlow(): одна итерация = один «клик» пользователя из микса.
// ---------------------------------------------------------------------------

export function userFlow(data) {
  const token = data.token;
  const restaurantId = data.restaurantId;
  const tableId = data.tableId;
  const userId = data.userId;

  // Кумулятивные веса (сумма = 100):
  //   0..25   список ресторанов             25%
  //  25..35   карточка ресторана            10%
  //  35..45   меню                          10%
  //  45..60   столы                         15%
  //  60..80   отзывы ресторана              20%
  //  80..85   логин                          5%
  //  85..90   отменить бронь                 5%
  //  90..100  создать бронь                 10%
  const roll = Math.random() * 100;

  if (roll < 25) {
    // --- Чтение: список ресторанов с фильтром по городу ---
    const res = http.get(
      `${BASE_URL}/api/restaurants?city=${encodeURIComponent(data.city)}`,
      { headers: jsonHeaders(), tags: { endpoint: "list" } },
    );
    check(res, {
      "list: HTTP 200": (r) => r.status === 200,
      "list: массив": (r) => {
        try {
          return Array.isArray(r.json());
        } catch (_) {
          return false;
        }
      },
    });
  } else if (roll < 35) {
    // --- Чтение: карточка ресторана ---
    const res = http.get(`${BASE_URL}/api/restaurants/${restaurantId}`, {
      headers: jsonHeaders(),
      tags: { endpoint: "read" },
    });
    check(res, {
      "restaurant: HTTP 200": (r) => r.status === 200,
      "restaurant: id совпадает": (r) => {
        try {
          return r.json().id === restaurantId;
        } catch (_) {
          return false;
        }
      },
    });
  } else if (roll < 45) {
    // --- Чтение: меню ---
    const res = http.get(`${BASE_URL}/api/restaurants/${restaurantId}/menu`, {
      headers: jsonHeaders(),
      tags: { endpoint: "menu" },
    });
    check(res, {
      "menu: HTTP 200": (r) => r.status === 200,
      "menu: массив": (r) => {
        try {
          return Array.isArray(r.json());
        } catch (_) {
          return false;
        }
      },
    });
  } else if (roll < 60) {
    // --- Чтение: столы ресторана ---
    const res = http.get(`${BASE_URL}/api/restaurants/${restaurantId}/tables`, {
      headers: jsonHeaders(),
      tags: { endpoint: "list" },
    });
    check(res, {
      "tables: HTTP 200": (r) => r.status === 200,
      "tables: массив": (r) => {
        try {
          return Array.isArray(r.json());
        } catch (_) {
          return false;
        }
      },
    });
  } else if (roll < 80) {
    // --- Чтение: отзывы ресторана (агрегация рейтинга + сортировка) ---
    const res = http.get(`${BASE_URL}/api/reviews/restaurant/${restaurantId}`, {
      headers: jsonHeaders(),
      tags: { endpoint: "reviews" },
    });
    check(res, {
      "reviews: HTTP 200": (r) => r.status === 200,
      "reviews: есть totalReviews": (r) => {
        try {
          return typeof r.json().totalReviews === "number";
        } catch (_) {
          return false;
        }
      },
    });
  } else if (roll < 85) {
    // --- Авторизация: логин (bcrypt на CPU) ---
    const res = http.post(
      `${BASE_URL}/api/auth/login`,
      JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
      { headers: jsonHeaders(), tags: { endpoint: "login" } },
    );
    check(res, {
      "login: HTTP 200": (r) => r.status === 200,
      "login: есть accessToken": (r) => {
        try {
          return typeof r.json().accessToken === "string";
        } catch (_) {
          return false;
        }
      },
    });
  } else if (roll < 90) {
    // --- Запись: отменить бронь из пула (DELETE /api/reservations/:id) ---
    const pool = data && data.reservationIds;
    if (pool && pool.length > 0) {
      const id = pool[Math.floor(Math.random() * pool.length)];
      const res = http.del(`${BASE_URL}/api/reservations/${id}`, null, {
        headers: authHeaders(token),
        tags: { endpoint: "reservation_write" },
      });
      checkBusiness(res, "reservation_cancel");
    } else {
      // Пул пуст (setup не смог создать брони) — читаем профиль, без шума.
      const meRes = http.get(`${BASE_URL}/api/users/me`, {
        headers: authHeaders(token),
        tags: { endpoint: "me" },
      });
      check(meRes, { "me: HTTP 200": (r) => r.status === 200 });
    }
  } else {
    // --- Запись: создать бронь (POST /api/reservations, резервация + событие) ---
    const res = http.post(
      `${BASE_URL}/api/reservations`,
      reservationPayload(userId, tableId, todayPlus(2)),
      { headers: authHeaders(token), tags: { endpoint: "reservation_write" } },
    );

    // Новый id кладём в пул, чтобы его можно было отменить.
    let created = null;
    try {
      created = res.json();
    } catch (_) {
      created = null;
    }
    if (created && created.reservation && created.reservation.id) {
      if (data && Array.isArray(data.reservationIds)) {
        data.reservationIds.push(created.reservation.id);
      }
    }
    checkBusiness(res, "reservation_create");
  }

  // В закрытой модели (smoke, VU) think time имитирует паузу пользователя.
  // В открытой (load/stress/spike, arrival-rate) RPS задан снаружи, пауза не нужна.
  if (PROFILE === "smoke") {
    sleep(0.5 + Math.random());
  }
}

// ---------------------------------------------------------------------------
// teardown(): итог прогона (данные не удаляем).
// ---------------------------------------------------------------------------

export function teardown() {
  console.log(`teardown(): прогон завершён (BASE_URL=${BASE_URL}, PROFILE=${PROFILE})`);
}
