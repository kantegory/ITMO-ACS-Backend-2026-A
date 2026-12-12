import { ENDPOINTS, SLO, PROFILE } from './config.js';

export function buildThresholds() {
  if (PROFILE === 'breakpoint') {
    return {
      http_req_failed: [{ threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '30s' }],
      http_req_duration: [{ threshold: 'p(95)<1500', abortOnFail: true, delayAbortEval: '30s' }],
    };
  }
  const t = {
    'http_req_failed{phase:run}': [`rate<${SLO.errorRate}`],
    'http_req_duration{phase:run}': ['p(95)>=0'],
    'http_reqs{phase:run}': ['count>=0'],
    checks: ['rate>0.99'],
  };
  for (const [id, meta] of Object.entries(ENDPOINTS)) {
    const slo = SLO[meta.kind];
    t[`http_req_duration{endpoint:${id},phase:run}`] = [`p(95)<${slo.p95}`, `p(99)<${slo.p99}`];
    t[`http_req_failed{endpoint:${id},phase:run}`] = [`rate<${SLO.errorRate}`];
    t[`http_reqs{endpoint:${id},phase:run}`] = ['count>=0'];
  }
  return t;
}
