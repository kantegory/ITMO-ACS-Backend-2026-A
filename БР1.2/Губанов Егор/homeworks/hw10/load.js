import http from "k6/http";
import { check, sleep } from "k6";
import exec from "k6/execution";
import { Counter, Rate, Trend } from "k6/metrics";
import { loadSeconds, operations, phaseAt, scenarioFor } from "./profiles.js";

const endpoint = (__ENV.BASE_URL || "http://127.0.0.1:13000/api/v1").replace(/\/+$/, "");
const profile = __ENV.PROFILE || "smoke";
const names = Object.keys(operations);
const propertyCount = 24;
const loginAccountCount = 16;

if (!["smoke", "load", "stress"].includes(profile)) {
  throw new Error("PROFILE должен быть smoke, load или stress.");
}

const rentRequests = new Counter("rent_requests");
const rentErrors = new Rate("rent_errors");

const measuredPhases = {
  smoke: ["smoke"],
  load: ["steady"],
  stress: ["step10", "step20", "step30"],
};

function metricKey(metric, name, phase) {
  return `rent_${name}_${phase}_${metric}`;
}

const measurements = {};
const thresholds = {};
for (const phase of measuredPhases[profile]) {
  measurements[phase] = {};
  for (const name of names) {
    const target = operations[name];
    const keys = {
      requests: metricKey("requests", name, phase),
      errors: metricKey("errors", name, phase),
      duration: metricKey("duration", name, phase),
    };
    measurements[phase][name] = {
      requests: new Counter(keys.requests),
      errors: new Rate(keys.errors),
      duration: new Trend(keys.duration, true),
    };
    if (profile === "smoke") {
      thresholds[keys.requests] = ["count==25"];
      thresholds[keys.errors] = ["rate==0"];
    }
    if (profile === "load") {
      thresholds[keys.requests] = [`count>=${Math.ceil(0.98 * target.rate * loadSeconds)}`];
      thresholds[keys.errors] = ["rate<0.01"];
      thresholds[keys.duration] = [`p(95)<${target.p95}`, `p(99)<${target.p99}`];
    }
  }
}

if (profile === "load") thresholds.dropped_iterations = ["count==0"];

export const options = {
  scenarios: Object.fromEntries(names.map((name) => [name, scenarioFor(name, profile)])),
  thresholds,
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
  setupTimeout: "2m",
};

function jsonOrNull(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}

function params(tags, token) {
  const headers = { Accept: "application/json", "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { headers, tags, redirects: 0, timeout: "5s", responseCallback: http.expectedStatuses(200) };
}

function prepare(method, route, payload, token) {
  const res = http.request(
    method, endpoint + route, payload === null ? null : JSON.stringify(payload),
    params({ phase: "setup" }, token),
  );
  const data = jsonOrNull(res);
  if (res.status !== 200 || data === null) {
    throw new Error(`Подготовка ${method} ${route} завершилась HTTP ${res.status} или ответом без JSON.`);
  }
  return data;
}

function register(email, role, password) {
  return prepare("POST", "/auth/register/", {
    email, password, first_name: "Тест", last_name: "ДЗ10", role,
  });
}

function hasSession(body, email) {
  return typeof body?.access_token === "string" && body.access_token.length > 0
    && body.user?.email === email && typeof body.user?.id === "string";
}

export function setup() {
  const types = prepare("GET", "/property-types/", null);
  const type = Array.isArray(types) && types.find((item) => item.is_published && item.id);
  if (!type) throw new Error("В стенде нет опубликованного типа жилья.");

  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const password = `Rent-Load-${suffix}-test`;
  const email = (label) => `hw10-${label}-${suffix}@example.test`;
  register(email("owner"), "OWNER", password);
  register(email("tenant"), "TENANT", password);

  const owner = prepare("POST", "/auth/login/", { email: email("owner"), password });
  const tenant = prepare("POST", "/auth/login/", { email: email("tenant"), password });
  if (!hasSession(owner, email("owner")) || !hasSession(tenant, email("tenant"))) {
    throw new Error("Rent не вернул токены или профили тестовых пользователей.");
  }

  const loginEmails = [];
  for (let i = 0; i < loginAccountCount; i++) {
    const address = email(`login-${i}`);
    register(address, "TENANT", password);
    loginEmails.push(address);
  }

  const city = `Санкт-Петербург HW10 ${suffix}`;
  const ids = [];
  for (let i = 0; i < propertyCount; i++) {
    const property = prepare("POST", "/properties/", {
      type_id: type.id,
      title: `Учебная квартира ${i + 1}`,
      city,
      address: `Учебная улица, ${i + 1}`,
      description: "Данные локального нагрузочного теста Rent",
      price: 2500 + 100 * i,
      is_published: true,
    }, owner.access_token);
    if (!property.id || property.owner_id !== owner.user.id || !property.is_published) {
      throw new Error("Rent не подтвердил публикацию тестового объявления.");
    }
    ids.push(property.id);
  }

  const catalogPath = `/properties/?page=1&page_size=20&city=${encodeURIComponent(city)}&min_price=2500&max_price=5000`;
  const list = prepare("GET", catalogPath, null);
  if (!Array.isArray(list.items) || list.items.length !== 20 || list.total !== propertyCount) {
    throw new Error("Проверка тестового набора каталога не прошла.");
  }
  console.info(`Подготовлено объявлений: ${propertyCount}, аккаунтов для входа: ${loginAccountCount}.`);
  return {
    catalogPath, password, loginEmails, ids, ownerId: owner.user.id,
    tenantId: tenant.user.id, tenantToken: tenant.access_token,
  };
}

function measure(name, method, route, valid, payload = null, token) {
  const seconds = (Date.now() - exec.scenario.startTime) / 1000;
  const tags = { endpoint: name, name, phase: phaseAt(profile, seconds) };
  const response = http.request(
    method, endpoint + route, payload === null ? null : JSON.stringify(payload), params(tags, token),
  );
  const passed = check(response, {
    [`${name}: HTTP 200 и ожидаемый JSON`]: (r) => r.status === 200 && valid(jsonOrNull(r)),
  }, tags);
  rentRequests.add(1, tags);
  rentErrors.add(!passed, tags);
  const observed = measurements[tags.phase]?.[name];
  if (observed) {
    observed.requests.add(1, tags);
    observed.errors.add(!passed, tags);
    observed.duration.add(response.timings.duration, tags);
  }
  if (profile === "smoke") sleep(1);
}

export function catalog(data) {
  measure("catalog", "GET", data.catalogPath, (body) =>
    Array.isArray(body?.items) && body.items.length === 20 && body.total === propertyCount);
}

export function login(data) {
  const email = data.loginEmails[exec.scenario.iterationInTest % data.loginEmails.length];
  measure("login", "POST", "/auth/login/", (body) => hasSession(body, email), {
    email, password: data.password,
  });
}

export function message(data) {
  const propertyId = data.ids[exec.scenario.iterationInTest % data.ids.length];
  const content = `ДЗ10: можно уточнить время заселения? (${exec.scenario.iterationInTest})`;
  measure("message", "POST", "/messages/", (body) =>
    typeof body?.id === "string" && body.receiver_id === data.ownerId
    && body.sender_id === data.tenantId && body.property_id === propertyId
    && body.is_read === false, {
    receiver_id: data.ownerId, property_id: propertyId, content,
  }, data.tenantToken);
}

function outputValues({ metrics, state }) {
  const rows = [];
  for (const phase of measuredPhases[profile]) {
    for (const name of names) {
      const latency = metrics[metricKey("duration", name, phase)]?.values;
      const errors = metrics[metricKey("errors", name, phase)]?.values;
      const count = metrics[metricKey("requests", name, phase)]?.values.count;
      if (count === undefined) continue;
      const seconds = { load: loadSeconds, stress: 40, smoke: state.testRunDurationMs / 1000 }[profile];
      rows.push({
        operation: name, phase, count, rps: seconds ? count / seconds : null,
        p95Ms: latency?.["p(95)"] ?? null, p99Ms: latency?.["p(99)"] ?? null,
        errorRate: errors?.rate ?? null,
      });
    }
  }
  return rows;
}

export function handleSummary(data) {
  const rows = outputValues(data);
  const metrics = data.metrics;
  const dropped = metrics.dropped_iterations?.values.count ?? 0;
  const total = metrics.rent_requests?.values.count ?? 0;
  const errorRate = metrics.rent_errors?.values.rate ?? null;
  const thresholdResults = Object.fromEntries(Object.entries(metrics)
    .filter(([, metric]) => metric.thresholds)
    .map(([key, metric]) => [key, metric.thresholds]));
  const stats = { profile, rows, total, errorRate, dropped, thresholds: thresholdResults };
  const lines = [
    `Rent | ${profile} | HTTP-вызовов сценариев: ${total} | пропущено итераций: ${dropped}`,
    "Операция | фаза | запросы | запросов/с | p95, мс | p99, мс | ошибки",
  ];
  for (const row of rows) {
    const f = (value) => value === null ? "—" : value.toFixed(2);
    lines.push(`${row.operation} | ${row.phase} | ${row.count} | ${f(row.rps)} | ${f(row.p95Ms)} | ${f(row.p99Ms)} | ${f(row.errorRate === null ? null : row.errorRate * 100)}%`);
  }
  lines.push(`Ошибки сценариев: ${errorRate === null ? "—" : (100 * errorRate).toFixed(2) + "%"}`);
  if (Object.keys(thresholdResults).length) {
    const violations = Object.values(thresholdResults)
      .flatMap(Object.values).filter((threshold) => !threshold.ok);
    lines.push(violations.length ? `Порогов нарушено: ${violations.length}` : "Все заданные пороги пройдены.");
  }
  return {
    stdout: lines.join("\n") + "\n",
    [__ENV.SUMMARY_PATH || `${profile}-summary.json`]: JSON.stringify(stats, null, 2) + "\n",
  };
}
