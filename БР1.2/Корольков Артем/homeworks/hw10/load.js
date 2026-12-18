import { check } from "k6";
import http from "k6/http";
import { Counter, Rate, Trend } from "k6/metrics";
import { operations, profiles, buildOptions } from "./profiles.js";

const profile = __ENV.PROFILE || "smoke";
if (!Object.hasOwn(profiles, profile)) {
  throw new Error("PROFILE must be smoke, load or stress");
}

const baseUrl = (__ENV.BASE_URL || "").trim().replace(/\/+$/, "");
const catalogPath = "/restaurants?page=1&pageSize=10&sortBy=name&sortOrder=asc";
const historyPath = "/users/me/reservations?page=1&pageSize=10";
const requests = new Counter("op_requests");
const errors = new Rate("op_errors");
const latency = new Trend("op_latency", true);

export const options = buildOptions(profile);

function params(name, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { headers, tags: { name }, timeout: "6s" };
}

function body(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}

function collect(operation, response, status, hasPayload) {
  const tags = { operation };
  const passed = check(response, {
    [`${operation} has expected status and payload`]:
      (result) => result.status === status && hasPayload(body(result)),
  }, tags);
  requests.add(1, tags);
  errors.add(!passed, tags);
  latency.add(response.timings.duration, tags);
}

export function setup() {
  if (!/^https?:\/\/[^/\s?#]+(?:\/[^\s?#]*)?$/.test(baseUrl)) {
    throw new Error("Set BASE_URL to the HTTP or HTTPS address of the test API Gateway");
  }

  const health = http.get(`${baseUrl}/health`, params("GET /health"));
  if (health.status !== 200) throw new Error(`Setup: /health returned HTTP ${health.status}`);

  const catalog = http.get(baseUrl + catalogPath, params("GET /restaurants"));
  const restaurantId = Number(body(catalog)?.items?.[0]?.id);
  if (catalog.status !== 200 || !Number.isInteger(restaurantId) || restaurantId <= 0) {
    throw new Error(`Setup: expected a populated restaurant catalog. HTTP ${catalog.status}`);
  }

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const credentials = { email: `hw10-${suffix}@example.test`, password: `Hw10-local-${suffix}` };
  const registration = http.post(`${baseUrl}/auth/register`,
    JSON.stringify({ ...credentials, name: "HW10 k6" }), params("POST /auth/register"));
  const token = body(registration)?.token;
  if (registration.status !== 201 || typeof token !== "string" || !token) {
    throw new Error(`Setup: registration failed. HTTP ${registration.status}`);
  }

  return { restaurantId, credentials, token };
}

export function catalog() {
  const response = http.get(baseUrl + catalogPath, params("GET /restaurants"));
  collect("catalog", response, 200, (data) => Array.isArray(data?.items));
}

export function history(data) {
  const response = http.get(baseUrl + historyPath, params("GET /users/me/reservations", data.token));
  collect("history", response, 200, (result) => Array.isArray(result?.items));
}

export function login(data) {
  const response = http.post(`${baseUrl}/auth/login`, JSON.stringify(data.credentials),
    params("POST /auth/login"));
  collect("login", response, 200, (result) => typeof result?.token === "string" && result.token.length > 0);
}

export function booking(data) {
  const payload = {
    guests_count: 2,
    reservation_datetime: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  };
  const response = http.post(`${baseUrl}/restaurants/${data.restaurantId}/reservations`,
    JSON.stringify(payload), params("POST /restaurants/:id/reservations", data.token));
  collect("booking", response, 201, (result) => Number(result?.id) > 0);
}

export function handleSummary(data) {
  const metrics = data.metrics;
  const seconds = profiles[profile].seconds;
  const rows = Object.keys(operations).map((operation) => {
    const tag = `{operation:${operation}}`;
    const count = metrics[`op_requests${tag}`]?.values.count ?? 0;
    const timings = metrics[`op_latency${tag}`]?.values;
    return {
      operation,
      count,
      rps: count / seconds,
      p95Ms: timings?.["p(95)"] ?? null,
      p99Ms: timings?.["p(99)"] ?? null,
      errorRate: metrics[`op_errors${tag}`]?.values.rate ?? null,
    };
  });

  const thresholds = Object.fromEntries(Object.entries(metrics)
    .filter(([, metric]) => metric.thresholds)
    .map(([name, metric]) => [name, metric.thresholds]));
  const summary = {
    profile,
    seconds,
    total: metrics.op_requests?.values.count ?? 0,
    errorRate: metrics.op_errors?.values.rate ?? null,
    dropped: metrics.dropped_iterations?.values.count ?? 0,
    rows,
    thresholds,
  };
  const failed = Object.values(thresholds).flatMap(Object.values).filter((value) => !value.ok);
  const number = (value) => value === null ? "-" : value.toFixed(2);
  const percent = (rate) => rate === null ? "-" : `${number(rate * 100)}%`;
  const lines = [
    `Restaurant Booking API | ${profile} | ${seconds}s`,
    "operation | requests | RPS    | p95 ms  | p99 ms  | errors",
    ...rows.map((row) => [
      row.operation.padEnd(9),
      String(row.count).padStart(8),
      number(row.rps).padStart(6),
      number(row.p95Ms).padStart(7),
      number(row.p99Ms).padStart(7),
      percent(row.errorRate),
    ].join(" | ")),
    `Total: ${summary.total} requests | ${number(summary.total / seconds)} RPS | errors: ${percent(summary.errorRate)} | dropped: ${summary.dropped}`,
    `Thresholds failed: ${failed.length} of ${Object.values(thresholds).flatMap(Object.values).length}`,
  ];

  return {
    stdout: lines.join("\n") + "\n",
    [__ENV.SUMMARY_PATH || `${profile}-summary.json`]: JSON.stringify(summary, null, 2) + "\n",
  };
}
