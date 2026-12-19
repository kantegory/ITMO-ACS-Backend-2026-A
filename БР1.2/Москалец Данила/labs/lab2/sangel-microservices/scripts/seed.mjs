import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const projectDirectory = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.SANGEL_SEED_PORT ?? 3000);
const batch = randomBytes(6).toString('hex');
const password = randomBytes(12).toString('base64url');

async function request(method, path, status, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();

  if (response.status !== status) {
    throw new Error(`${method} ${path} returned ${response.status}: ${result.error?.message ?? response.statusText}`);
  }
  return result;
}

async function api(method, path, status, options) {
  const result = await request(method, `/api/v1${path}`, status, options);
  return result.data;
}

async function register(role, firstName, lastName) {
  return api('POST', '/auth/register', 201, {
    body: {
      email: `${role}.${batch}@example.test`,
      password,
      first_name: firstName,
      last_name: lastName,
    },
  });
}

async function login(account) {
  const result = await api('POST', '/auth/login', 200, { body: { email: account.email, password } });
  return { ...account, token: result.tokens.access_token };
}

function provisionAdmin(account) {
  const updatedId = execFileSync('docker', [
    'compose', 'exec', '-T', 'user-db', 'psql', '-XAtq', '-U', 'postgres', '-d', 'user_db',
    '--set=ON_ERROR_STOP=1', `--set=seed_id=${account.id}`, `--set=seed_email=${account.email}`,
  ], {
    cwd: projectDirectory,
    encoding: 'utf8',
    timeout: 10000,
    input: `
      UPDATE users SET role = 'ADMIN'
      WHERE id = :'seed_id'::integer AND email = :'seed_email' AND role = 'USER'
      RETURNING id;
    `,
  });
  if (updatedId.trim() !== String(account.id)) {
    throw new Error('The seed administrator was not found in the selected Compose project');
  }
}

async function createCompany(owner, title, categories) {
  const company = await api('POST', '/companies', 201, {
    token: owner.token,
    body: { title: `${title} [seed-${batch}]`, description: 'Демонстрационная охранная компания' },
  });
  const services = [];
  for (const [index, category] of categories.entries()) {
    services.push(await api('POST', `/companies/${company.id}/services`, 201, {
      token: owner.token,
      body: { name: category.name, price: 1800 + 1000 * index, category_ids: [category.id] },
    }));
  }
  return { ...company, services };
}

async function createOrder({ service, customer, owner, status, rating }) {
  const order = await api('POST', `/services/${service.id}/requests`, 201, {
    token: customer.token,
    body: { description: 'Демонстрационная заявка на охрану объекта' },
  });

  if (status === 'CANCELLED') {
    await api('PUT', `/requests/${order.id}/cancel`, 200, { token: customer.token });
  } else if (status !== 'PENDING') {
    await api('PUT', `/requests/${order.id}/status`, 200, { token: owner.token, body: { status } });
  }

  if (rating !== undefined) {
    await api('POST', `/services/${service.id}/reviews`, 201, {
      token: customer.token,
      body: { rating, comment: 'Демонстрационный отзыв' },
    });
  }
}

async function seed() {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SANGEL_SEED_PORT must be a valid TCP port');
  }
  const health = await request('GET', '/health', 200);
  if (health.service !== 'api-gateway') throw new Error('The configured port does not serve the Sangel API Gateway');

  console.log(`Создание набора seed-${batch}`);
  const administrator = await register('admin', 'Алексей', 'Орлов');
  provisionAdmin(administrator);
  const admin = await login(administrator);

  const ownerA = await login(await register('owner-a', 'Анна', 'Иванова'));
  const ownerB = await login(await register('owner-b', 'Борис', 'Волков'));
  const customerA = await login(await register('customer-a', 'Вера', 'Павлова'));
  const customerB = await login(await register('customer-b', 'Глеб', 'Лебедев'));

  const categories = [];
  for (const name of ['Охрана объектов', 'Пультовое наблюдение']) {
    const category = await api('POST', '/categories', 201, {
      token: admin.token,
      body: { title: `${name} [seed-${batch}]` },
    });
    categories.push({ id: category.id, name });
  }

  const companyA = await createCompany(ownerA, 'Рубеж', categories);
  const companyB = await createCompany(ownerB, 'Дозор', categories);
  const [guardA, monitoringA] = companyA.services;
  const [guardB, monitoringB] = companyB.services;
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  await api('POST', `/services/${guardA.id}/discount`, 201, {
    token: ownerA.token,
    body: {
      percentage: 15,
      start_at: new Date(now - day).toISOString(),
      end_at: new Date(now + 30 * day).toISOString(),
    },
  });

  const orders = [
    { service: guardA, customer: customerA, owner: ownerA, status: 'ACCEPTED', rating: 5 },
    { service: guardA, customer: customerB, owner: ownerA, status: 'ACCEPTED', rating: 4 },
    { service: monitoringA, customer: customerB, owner: ownerA, status: 'REJECTED' },
    { service: guardB, customer: customerA, owner: ownerB, status: 'PENDING' },
    { service: monitoringB, customer: customerB, owner: ownerB, status: 'CANCELLED' },
  ];
  for (const order of orders) await createOrder(order);

  await api('POST', `/favorites/${guardA.id}`, 201, { token: customerA.token });
  await api('POST', `/favorites/${guardB.id}`, 201, { token: customerB.token });

  console.log('Созданы 5 пользователей, 2 категории, 2 компании, 4 услуги, скидка, 5 заявок, 2 отзыва и 2 записи избранного.');
  console.log(`Пароль для всех аккаунтов набора: ${password}`);
  for (const account of [admin, ownerA, ownerB, customerA, customerB]) console.log(account.email);
}

seed().catch((error) => {
  console.error(`Ошибка генерации seed-${batch}: ${error.message}`);
  process.exitCode = 1;
});
