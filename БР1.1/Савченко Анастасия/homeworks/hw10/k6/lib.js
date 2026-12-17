import http from "k6/http";
import { check, group, sleep } from "k6";

export const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";
export const API = `${BASE_URL}/api/v1`;

const JSON_HEADERS = { "Content-Type": "application/json" };
const CITIES = ["Санкт-Петербург", "Москва"];
const CUISINES = ["итальянская", "японская", "грузинская"];
const PRICE_TIERS = ["low", "mid", "high"];
const TABLES = { 1: [1, 2, 3], 2: [4], 3: [5] };

export const SLO = {
  catalog: ["p(95)<300", "p(99)<800"],
  booking: ["p(95)<500", "p(99)<1000"],
  auth: ["p(95)<800", "p(99)<1500"],
  errors: ["rate<0.01"],
  checks: ["rate>0.99"],
};

export const sloThresholds = {
  http_req_failed: SLO.errors,
  checks: SLO.checks,
  "http_req_duration{type:catalog}": SLO.catalog,
  "http_req_duration{type:booking}": SLO.booking,
  "http_req_duration{type:auth}": SLO.auth,
};

const bookingStatuses = http.expectedStatuses(201, 409);

const pick = (items) => items[Math.floor(Math.random() * items.length)];

const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

const futureDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + randomInt(1, 365));
  return date.toISOString().slice(0, 10);
};

export function createUsers(count, password) {
  const prefix = `k6_${Date.now()}`;
  const users = [];

  for (let i = 0; i < count; i++) {
    const email = `${prefix}_${i}@test.ru`;
    const res = http.post(
      `${API}/auth/register`,
      JSON.stringify({ email, password, name: `Нагрузка ${i}`, phone_num: "+79990000000" }),
      { headers: JSON_HEADERS, tags: { type: "setup" } }
    );
    check(res, { "register 201": (r) => r.status === 201 });

    users.push({ email, password, token: login(email, password, "setup") });
  }

  return users;
}

export function login(email, password, type = "auth") {
  const res = http.post(`${API}/auth/login`, JSON.stringify({ email, password }), {
    headers: JSON_HEADERS,
    tags: { type, name: "POST /auth/login" },
  });
  check(res, { "login 200": (r) => r.status === 200 });

  return res.json("access_token");
}

export function browseCatalog() {
  group("каталог", () => {
    const params = [
      `city_name=${encodeURIComponent(pick(CITIES))}`,
      `cuisine_name=${encodeURIComponent(pick(CUISINES))}`,
      `price_tier=${pick(PRICE_TIERS)}`,
      "search=a",
    ];
    const query = Math.random() < 0.5 ? `?${pick(params)}` : "";

    const list = http.get(`${API}/restaurants${query}`, {
      tags: { type: "catalog", name: "GET /restaurants" },
    });
    check(list, { "restaurants 200": (r) => r.status === 200 });

    const id = randomInt(1, 3);
    const restaurant = http.get(`${API}/restaurants/${id}`, {
      tags: { type: "catalog", name: "GET /restaurants/{id}" },
    });
    check(restaurant, { "restaurant 200": (r) => r.status === 200 });

    const responses = http.batch([
      ["GET", `${API}/restaurants/${id}/dishes`, null, { tags: { type: "catalog", name: "GET /restaurants/{id}/dishes" } }],
      ["GET", `${API}/restaurants/${id}/reviews`, null, { tags: { type: "catalog", name: "GET /restaurants/{id}/reviews" } }],
      ["GET", `${API}/restaurants/${id}/tables/available?party_size=2`, null, { tags: { type: "catalog", name: "GET /restaurants/{id}/tables/available" } }],
    ]);
    check(responses, { "restaurant details 200": (r) => r.every((item) => item.status === 200) });
  });
}

export function makeReservation(user) {
  group("бронирование", () => {
    const headers = { ...JSON_HEADERS, Authorization: `Bearer ${user.token}` };
    const restaurantId = randomInt(1, 3);
    const start = randomInt(12, 21);

    const created = http.post(
      `${API}/reservations`,
      JSON.stringify({
        restaurant_id: restaurantId,
        table_id: pick(TABLES[restaurantId]),
        reservation_date: futureDate(),
        reservation_start: `${start}:00`,
        reservation_end: `${start + 2}:00`,
        guest_count: 2,
        notes: "k6",
      }),
      { headers, responseCallback: bookingStatuses, tags: { type: "booking", name: "POST /reservations" } }
    );
    check(created, { "reservation 201 or 409": (r) => r.status === 201 || r.status === 409 });

    const list = http.get(`${API}/reservations`, {
      headers,
      tags: { type: "booking", name: "GET /reservations" },
    });
    check(list, { "reservations 200": (r) => r.status === 200 });

    if (created.status === 201 && Math.random() < 0.3) {
      const cancelled = http.patch(`${API}/reservations/${created.json("reservation_id")}/cancel`, null, {
        headers,
        tags: { type: "booking", name: "PATCH /reservations/{id}/cancel" },
      });
      check(cancelled, { "cancel 200": (r) => r.status === 200 });
    }
  });
}

export function thinkTime(min = 1, max = 3) {
  sleep(min + Math.random() * (max - min));
}
