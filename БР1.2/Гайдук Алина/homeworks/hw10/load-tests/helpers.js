import http from 'k6/http';

export const localUrl = 'http://127.0.0.1:8081';
export const baseUrl = (__ENV.BASE_URL || localUrl).replace(/\/+$/, '');

export function pick(items) {
  return items[Math.floor(Math.random() * items.length)];
}

export function request(method, path, { phase, endpoint, body, token, statuses = [200] }) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  // Параметры фильтров и конкретные ID не должны создавать отдельные ряды метрик.
  const route = path.split('?')[0].replace(/\/\d+(?=\/|$)/g, '/{id}');
  const tags = { phase, name: `${method} ${route}` };
  if (endpoint) tags.endpoint = endpoint;
  const response = http.request(method, baseUrl + path, body ? JSON.stringify(body) : null, {
    headers, tags,
    responseCallback: http.expectedStatuses(...statuses),
    timeout: '10s',
    redirects: 0,
  });
  // В рабочем сценарии ошибку учитывает check(), а служебный запрос должен сообщить о сбое.
  if (phase !== 'workload' && !statuses.includes(response.status)) {
    throw new Error(`${method} ${path}: HTTP ${response.status}, ожидался ${statuses.join(' или ')}`);
  }
  return response;
}
