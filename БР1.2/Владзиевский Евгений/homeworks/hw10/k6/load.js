// Базовый профиль: целевая нагрузка из ДЗ7 — 100 запросов в секунду.
//
// Исполнитель constant-arrival-rate, а не ramping-vus: нагрузка задаётся
// частотой запросов, а не числом пользователей. С ramping-vus каждый VU
// спит между итерациями, и фактический RPS получается в три раза ниже
// заявленного — профиль мерил бы не то, что задумано.
//
// Смесь операций 70/20/10 — поиск, карточка, бронирование.
import { SLO, seedCatalog, register, login, searchProperties, openProperty, bookAndPay } from './lib/api.js';

const RATE = Number(__ENV.RATE || 100);      // суммарно запросов в секунду
const HOLD = __ENV.HOLD || '5m';

export const options = {
  scenarios: {
    search: {
      executor: 'constant-arrival-rate',
      exec: 'searchFlow',
      rate: Math.round(RATE * 0.7),
      timeUnit: '1s',
      duration: HOLD,
      preAllocatedVUs: 20,
      maxVUs: 150,
    },
    browse: {
      executor: 'constant-arrival-rate',
      exec: 'browseFlow',
      rate: Math.round(RATE * 0.2),
      timeUnit: '1s',
      duration: HOLD,
      preAllocatedVUs: 10,
      maxVUs: 80,
    },
    booking: {
      executor: 'constant-arrival-rate',
      exec: 'bookingFlow',
      rate: Math.round(RATE * 0.1),
      timeUnit: '1s',
      duration: HOLD,
      preAllocatedVUs: 10,
      maxVUs: 60,
    },
  },
  thresholds: SLO,
};

export function setup() {
  return seedCatalog(12);
}

export function searchFlow(data) {
  searchProperties(data.owner.token, data.cities[__ITER % data.cities.length]);
}

export function browseFlow(data) {
  openProperty(data.owner.token, data.propertyIds[__ITER % data.propertyIds.length]);
}

// У каждого VU свой арендатор: иначе все брони шли бы от одного пользователя
// и упирались бы в пересечение дат. Переменная модуля живёт внутри VU.
let tenant = null;

export function bookingFlow(data) {
  if (tenant === null) {
    tenant = register('tenant', `load-${__VU}`);
    // вход в начале сессии: иначе самая дорогая по процессору операция
    // (bcrypt) вообще не попадала бы в профиль
    login(tenant.email);
  }
  bookAndPay(tenant.token, data.propertyIds[(__VU + __ITER) % data.propertyIds.length]);
}
