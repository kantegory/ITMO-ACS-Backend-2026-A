// ДЗ10: сценарий нагрузки сервиса аренды недвижимости.
//   k6 run -e PROFILE=smoke  -e BASE_URL=https://rental.localtest.me rental.js
//   k6 run -e PROFILE=load   ...   (stress, spike)
//
// Распределение трафика (одна итерация = одно действие пользователя):
//   75% чтение: поиск объектов с фильтрами 40%, карточка объекта 25%, мои бронирования 10%
//   20% запись: бронирование 12%, добавление в избранное 8%
//    5% аутентификация: вход
import { sleep } from 'k6';
import exec from 'k6/execution';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';
import { options as cfg, PROFILE, BASE_URL } from './lib/config.js';
import * as api from './lib/api.js';

export const options = cfg;

const CITIES = ['Санкт-Петербург', 'Москва', 'Казань', 'Сочи', 'Калининград'];
const TYPES = ['apartment', 'house', 'room'];
const PASSWORD = 'loadtest123';
const PROPERTIES = Number(__ENV.PROPERTIES || 30);
const USERS = Number(__ENV.USERS || 20);

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const isoDate = (d) => d.toISOString().slice(0, 10);

// тестовые данные: владелец с объектами и пул арендаторов с токенами
export function setup() {
  const run = Date.now();
  const ownerEmail = `owner-${run}@load.test`;
  api.register(ownerEmail, PASSWORD, 'Load Owner');
  const ownerToken = api.login(ownerEmail, PASSWORD);
  if (!ownerToken) throw new Error(`не удалось войти владельцем: ${BASE_URL}`);

  const propertyIds = [];
  for (let i = 0; i < PROPERTIES; i++) {
    const id = api.createProperty(ownerToken, {
      title: `Объект нагрузочного теста ${i}`,
      description: 'создан сценарием k6',
      property_type: TYPES[i % TYPES.length],
      price_per_night: 2000 + (i % 10) * 500,
      city: CITIES[i % CITIES.length],
      max_guests: 2 + (i % 4),
    });
    if (id) propertyIds.push(id);
  }

  const tokens = [];
  for (let i = 0; i < USERS; i++) {
    const email = `renter-${run}-${i}@load.test`;
    api.register(email, PASSWORD, `Renter ${i}`);
    const t = api.login(email, PASSWORD);
    if (t) tokens.push({ email, token: t });
  }
  return { propertyIds, tokens };
}

export default function (data) {
  const user = data.tokens[exec.scenario.iterationInTest % data.tokens.length];
  const r = Math.random() * 100;

  if (r < 40) {
    api.listProperties({ city: pick(CITIES), propertyType: pick(TYPES), limit: 20 });
  } else if (r < 65) {
    api.getProperty(pick(data.propertyIds));
  } else if (r < 75) {
    api.myBookings(user.token);
  } else if (r < 87) {
    // случайные даты с завтрашнего дня на 3 года вперёд — пересечения редки, 409 допустим
    const start = new Date(Date.now() + (1 + Math.floor(Math.random() * 1095)) * 86400000);
    const end = new Date(start.getTime() + (1 + Math.floor(Math.random() * 5)) * 86400000);
    api.createBooking(user.token, pick(data.propertyIds), isoDate(start), isoDate(end));
  } else if (r < 95) {
    api.addFavorite(user.token, pick(data.propertyIds));
  } else {
    api.login(user.email, PASSWORD);
  }

  // в smoke (закрытая модель) — пауза «на подумать»; в arrival-rate профилях темп задаёт k6
  if (PROFILE === 'smoke') sleep(1);
}

export function handleSummary(data) {
  const out = __ENV.SUMMARY_DIR || '../results';
  return {
    stdout: textSummary(data, { indent: ' ', enableColors: false }),
    [`${out}/${PROFILE}-summary.json`]: JSON.stringify(data, null, 2),
  };
}
