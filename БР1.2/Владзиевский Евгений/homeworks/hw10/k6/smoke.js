// Дымовой прогон: один виртуальный пользователь проходит весь сценарий.
// Задача — поймать поломку сценария или окружения до большого прогона.
import { sleep } from 'k6';
import { SLO, seedCatalog, register, login, searchProperties, openProperty, bookAndPay, health } from './lib/api.js';

export const options = {
  vus: 1,
  iterations: 5,
  thresholds: SLO,
};

export function setup() {
  return seedCatalog(3);
}

export default function (data) {
  health();
  const tenant = register('tenant', `smoke-${__ITER}`);
  login(tenant.email);
  searchProperties(tenant.token, data.cities[0]);
  openProperty(tenant.token, data.propertyIds[0]);
  bookAndPay(tenant.token, data.propertyIds[__ITER % data.propertyIds.length]);
  sleep(1);
}
