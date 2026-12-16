// Цикл общий для всех VU одного сценария. Один элемент соответствует одному HTTP-запросу.
export const traffic = [
  'search', 'recipe', 'dish_types',
  'search', 'recipe', 'posts',
  'search', 'recipe', 'login', 'comment',
];

// Время ответа в миллисекундах. Доли вычисляются из цикла, а не задаются второй раз.
export const slo = {
  search:     { p95: 250, p99: 600 },
  recipe:     { p95: 200, p99: 500 },
  dish_types: { p95: 150, p99: 400 },
  posts:      { p95: 250, p99: 600 },
  login:      { p95: 400, p99: 800 },
  comment:    { p95: 350, p99: 700 },
};
const errorLimit = 0.005;
const sla = { p95: 500, p99: 1000, errorLimit: 0.01 };

function executor(stage, start) {
  const common = { startTime: `${start}s`, gracefulStop: '15s' };
  const duration = `${stage.seconds}s`;
  if (stage.vus) {
    return { ...common, executor: 'constant-vus', vus: stage.vus, duration };
  }
  const peak = stage.rps || Math.max(stage.from, stage.to);
  const pool = { preAllocatedVUs: peak, maxVUs: 3 * peak, timeUnit: '1s' };
  if (stage.rps) {
    return { ...common, ...pool, executor: 'constant-arrival-rate', rate: stage.rps, duration };
  }
  return {
    ...common, ...pool, executor: 'ramping-arrival-rate',
    startRate: stage.from, stages: [{ target: stage.to, duration }],
  };
}

// Порог и строка итоговой таблицы должны использовать одну и ту же выборку.
export function metricKeys(stage, endpoint) {
  const filter = `scenario:${stage.name},phase:workload` + (endpoint ? `,endpoint:${endpoint}` : '');
  return {
    requests: `http_reqs{${filter}}`,
    latency: `http_req_duration{${filter}}`,
    errors: `operation_failed{${filter}}`,
  };
}

function thresholdsFor(stage, endpoint) {
  const { requests, latency, errors } = metricKeys(stage, endpoint);
  const share = endpoint ? traffic.filter(key => key === endpoint).length / traffic.length : 1;
  const count = stage.rps ? Math.round(stage.seconds * stage.rps * share) : 1;
  const thresholds = { [requests]: [`count>=${count}`] };
  if (stage.vus) {
    // Smoke проверяет наличие и корректность ответов. Выборка мала для оценки p99.
    thresholds[errors] = ['rate==0'];
    thresholds[latency] = [];
  } else {
    const target = endpoint ? slo[endpoint] : sla;
    thresholds[latency] = [`p(95)<${target.p95}`, `p(99)<${target.p99}`];
    thresholds[errors] = [`rate<${target.errorLimit ?? errorLimit}`];
  }
  return thresholds;
}

export function optionsFor(stages) {
  const scenarios = {};
  const thresholds = {};
  let start = 0;
  for (const stage of stages) {
    scenarios[stage.name] = executor(stage, start);
    start += stage.seconds;
    if (!stage.rps && !stage.vus) continue; // Исключаем разгон и спад.
    if (stage.rps) thresholds[`dropped_iterations{scenario:${stage.name}}`] = ['count==0'];
    Object.assign(thresholds, thresholdsFor(stage));
    for (const endpoint of Object.keys(slo)) {
      Object.assign(thresholds, thresholdsFor(stage, endpoint));
    }
  }
  return {
    scenarios, thresholds,
    summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
    setupTimeout: '1m',
    teardownTimeout: '3m',
  };
}
