// Обёртки над API сервиса аренды (через api-gateway). Каждый запрос помечается тегами:
//   kind — read / write / auth (для SLO), name — шаблон маршрута (для группировки метрик).
import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL } from './config.js';

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const auth = (token) => ({ ...JSON_HEADERS, Authorization: `Bearer ${token}` });
const api = (path) => `${BASE_URL}/api/v1${path}`;

// бронирование создаётся с ответом 200 (grpc-gateway); 409 = даты уже заняты —
// для сервиса это корректный ответ, а не ошибка
const bookingStatuses = http.expectedStatuses(200, 201, 409);

export function register(email, password, fullName) {
  const res = http.post(api('/auth/register'), JSON.stringify({ email, password, full_name: fullName }),
    { headers: JSON_HEADERS, tags: { kind: 'auth', name: 'POST /auth/register' },
      responseCallback: http.expectedStatuses(201, 409) });
  check(res, { 'register: 201/409': (r) => r.status === 201 || r.status === 409 });
  return res;
}

export function login(email, password) {
  const res = http.post(api('/auth/login'), JSON.stringify({ email, password }),
    { headers: JSON_HEADERS, tags: { kind: 'auth', name: 'POST /auth/login' } });
  check(res, { 'login: 200 + token': (r) => r.status === 200 && !!r.json('access_token') });
  return res.status === 200 ? res.json('access_token') : null;
}

export function createProperty(token, p) {
  const res = http.post(api('/properties'), JSON.stringify(p),
    { headers: auth(token), tags: { kind: 'write', name: 'POST /properties' } });
  check(res, { 'create property: 200/201': (r) => r.status === 200 || r.status === 201 });
  return res.status < 300 ? res.json('id') : null;
}

export function listProperties(query) {
  const qs = Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const res = http.get(api(`/properties?${qs}`), { tags: { kind: 'read', name: 'GET /properties' } });
  check(res, { 'list properties: 200': (r) => r.status === 200 });
  return res;
}

export function getProperty(id) {
  const res = http.get(api(`/properties/${id}`), { tags: { kind: 'read', name: 'GET /properties/{id}' } });
  check(res, { 'get property: 200': (r) => r.status === 200 });
  return res;
}

export function myBookings(token) {
  const res = http.get(api('/bookings?limit=10'), { headers: auth(token), tags: { kind: 'read', name: 'GET /bookings' } });
  check(res, { 'my bookings: 200': (r) => r.status === 200 });
  return res;
}

export function createBooking(token, propertyId, startDate, endDate) {
  const res = http.post(api('/bookings'),
    JSON.stringify({ property_id: propertyId, start_date: startDate, end_date: endDate, guests_count: 2 }),
    { headers: auth(token), tags: { kind: 'write', name: 'POST /bookings' }, responseCallback: bookingStatuses });
  check(res, { 'booking: 2xx/409': (r) => r.status < 300 || r.status === 409 });
  return res;
}

export function addFavorite(token, propertyId) {
  const res = http.post(api(`/favorites/${propertyId}`), '{}',
    { headers: auth(token), tags: { kind: 'write', name: 'POST /favorites/{id}' },
      responseCallback: http.expectedStatuses(200, 201, 409) });
  check(res, { 'favorite: 2xx/409': (r) => r.status < 300 || r.status === 409 });
  return res;
}
