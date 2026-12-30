import { Counter, Rate, Trend } from 'k6/metrics';

const model = JSON.parse(open('../traffic.json'));
const requests = new Counter('shop_requests');
const errors = new Rate('shop_errors');
const duration = new Trend('shop_ms', true);

// Minimum total RPS, maximum p95/p99 (ms), maximum error fraction.
const levels = { slo: [20, 500, 1000, 0.005], sla: [15, 750, 1500, 0.01] };
const latency = {
  browse: [300, 600], search: [350, 700], account: [500, 1000],
  editCart: [400, 800], checkout: [700, 1400], history: [350, 700],
  readReviews: [300, 600], writeReview: [600, 1200],
};

// Call once per measured request, including failed checks and transport failures.
export function recordRequest(journey, response, valid) {
  if (!Object.hasOwn(latency, journey)) throw new Error('Unknown journey: ' + journey);
  const tags = { journey };
  requests.add(1, tags);
  duration.add(response.timings.duration, tags);
  errors.add(!response.status || valid !== true, tags);
}

export function thresholdsFor(profile, seconds = 300, level = 'slo') {
  if (profile === 'smoke') return { shop_requests: ['count>0'], shop_errors: ['rate==0'] };
  if (!['load','stress','spike'].includes(profile) || !Object.hasOwn(levels, level)
      || !Number.isInteger(seconds) || seconds <= 0) throw new Error('Invalid test settings');
  const [rps, p95, p99, error] = levels[level];
  const result = {};
  function add(filter, share, a, b) {
    // A fixed observation window avoids counting warm-up time in the denominator.
    const min = profile === 'load' ? Math.ceil(rps * seconds * share / 100) : 1;
    result['shop_requests' + filter] = ['count>=' + min];
    result['shop_ms' + filter] = ['p(95)<' + a, 'p(99)<' + b];
    result['shop_errors' + filter] = ['rate<' + error];
  }
  add('', 100, p95, p99);
  const factor = level === 'sla' ? 1.5 : 1;
  for (const { name, runs, steps } of model.journeys) {
    const [a, b] = latency[name];
    add('{journey:' + name + '}', runs * steps.length, a * factor, b * factor);
  }
  return result;
}
