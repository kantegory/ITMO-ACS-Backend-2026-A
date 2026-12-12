// Общие помощники и пороги для всех сценариев нагрузки.
// Базовый адрес задаётся переменной окружения: k6 run -e BASE=http://...
import http from 'k6/http';
import { check, fail } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';

export const BASE = __ENV.BASE || 'http://192.168.1.184';
export const API = `${BASE}/api/v1`;
export const PASSWORD = 'Passw0rd!';

// Отдельные метрики по операциям: общий http_req_duration смешивает
// дешёвый поиск и дорогое бронирование, по нему нельзя судить ни о том, ни о другом
export const searchTime = new Trend('op_search_duration', true);
export const propertyTime = new Trend('op_property_duration', true);
export const loginTime = new Trend('op_login_duration', true);
export const bookingTime = new Trend('op_booking_duration', true);
export const bizErrors = new Rate('business_errors');
export const bookingsCreated = new Counter('bookings_created');

// Пороги = целевые SLO из технического дизайна (ДЗ7):
// доступность 99.5 %, p95 чтения каталога < 300 мс.
export const SLO = {
  'http_req_failed': ['rate<0.01'],
  'checks': ['rate>0.99'],
  'op_search_duration': ['p(95)<300', 'p(99)<800'],
  'op_property_duration': ['p(95)<300'],
  'op_login_duration': ['p(95)<700'],          // bcrypt заведомо дороже чтения
  'op_booking_duration': ['p(95)<1000'],       // цепочка из трёх сервисов
  'business_errors': ['rate<0.01'],
};

export function jsonHeaders(token) {
  const h = { 'Content-Type': 'application/json' };
  if (token) h['Authorization'] = `Bearer ${token}`;
  return { headers: h };
}

export function register(role, tag) {
  const email = `k6-${role}-${tag}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const res = http.post(`${API}/auth/register`, JSON.stringify({
    email,
    password: PASSWORD,
    full_name: `k6 ${role}`,
    role,
  }), Object.assign({ tags: { op: 'register' } }, jsonHeaders()));

  if (res.status !== 201) {
    fail(`регистрация ${role} вернула ${res.status}: ${res.body}`);
  }
  const body = res.json();
  return { email, token: body.access_token, id: body.user.id };
}

export function login(email) {
  const res = http.post(`${API}/auth/login`, JSON.stringify({ email, password: PASSWORD }),
    Object.assign({ tags: { op: 'login' } }, jsonHeaders()));
  loginTime.add(res.timings.duration);
  const ok = check(res, { 'вход: 200': (r) => r.status === 200 });
  bizErrors.add(!ok);
  return ok ? res.json().access_token : null;
}

// Витрина: владелец публикует объекты, по которым потом идёт поиск
export function seedCatalog(count) {
  const owner = register('owner', 'seed');
  const types = http.get(`${API}/property-types`, jsonHeaders(owner.token));
  if (types.status !== 200) fail(`справочник типов вернул ${types.status}`);
  const typeId = types.json()[0].id;

  const cities = ['Санкт-Петербург', 'Москва', 'Казань'];
  const ids = [];
  for (let i = 0; i < count; i++) {
    // путь с завершающим слэшем: без него шлюз отвечает 307 (описано в ДЗ9)
    const res = http.post(`${API}/properties/`, JSON.stringify({
      type_id: typeId,
      title: `Нагрузочный объект ${i}`,
      description: 'Создан сценарием k6',
      price_per_day: 1500 + i * 250,
      city: cities[i % cities.length],
      address: `Тестовая улица, ${i + 1}`,
    }), jsonHeaders(owner.token));
    if (res.status === 201) ids.push(res.json().id);
  }
  if (ids.length === 0) fail('не удалось создать ни одного объекта для витрины');
  return { owner, typeId, propertyIds: ids, cities };
}

export function searchProperties(token, city) {
  const url = city
    ? `${API}/properties?city=${encodeURIComponent(city)}&limit=20`
    : `${API}/properties?limit=20`;
  const res = http.get(url, Object.assign({ tags: { op: 'search' } }, jsonHeaders(token)));
  searchTime.add(res.timings.duration);
  const ok = check(res, {
    'поиск: 200': (r) => r.status === 200,
    'поиск: вернулся список': (r) => {
      try { return Array.isArray(r.json().items); } catch (e) { return false; }
    },
  });
  bizErrors.add(!ok);
  return ok;
}

export function openProperty(token, id) {
  const res = http.get(`${API}/properties/${id}`,
    Object.assign({ tags: { op: 'property' } }, jsonHeaders(token)));
  propertyTime.add(res.timings.duration);
  const ok = check(res, { 'карточка: 200': (r) => r.status === 200 });
  bizErrors.add(!ok);
  return ok;
}

// Полная цепочка брони: три сервиса и запись в две базы
export function bookAndPay(tenantToken, propertyId) {
  const start = new Date(Date.now() + (30 + Math.floor(Math.random() * 300)) * 86400000);
  const end = new Date(start.getTime() + 2 * 86400000);

  const created = http.post(`${API}/rentals`, JSON.stringify({
    property_id: propertyId,
    start_date: start.toISOString(),
    end_date: end.toISOString(),
  }), Object.assign({ tags: { op: 'booking' } }, jsonHeaders(tenantToken)));

  bookingTime.add(created.timings.duration);
  // 409 — честный бизнес-ответ: даты пересеклись с чужой бронью, это не ошибка сервиса
  const ok = check(created, {
    'бронь: 201 или 409': (r) => r.status === 201 || r.status === 409,
  });
  bizErrors.add(!ok);
  if (created.status === 201) bookingsCreated.add(1);
  return created.status === 201 ? created.json().id : null;
}

export function health() {
  const res = http.get(`${BASE}/health`, { tags: { op: 'health' } });
  return check(res, { 'health: 200': (r) => r.status === 200 });
}
