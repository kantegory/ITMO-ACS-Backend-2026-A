import { ENDPOINTS, RUN_ID, PROFILE, TARGET_RPS } from './config.js';

function val(data, name, stat) {
  const m = data.metrics[name];
  return m && m.values && m.values[stat] !== undefined ? m.values[stat] : null;
}

function fmt(x, digits = 1) {
  return x === null || x === undefined ? '-' : Number(x).toFixed(digits);
}

export function makeSummary(data, scenario) {
  const seconds = data.state.testRunDurationMs / 1000;
  const rows = [];
  const services = {};

  for (const [id, meta] of Object.entries(ENDPOINTS)) {
    const count = val(data, `http_reqs{endpoint:${id},phase:run}`, 'count');
    if (!count) {
      continue;
    }
    const failRate = val(data, `http_req_failed{endpoint:${id},phase:run}`, 'rate') || 0;
    const row = {
      endpoint: meta.label,
      service: meta.service,
      count,
      rps: count / seconds,
      avg: val(data, `http_req_duration{endpoint:${id},phase:run}`, 'avg'),
      p95: val(data, `http_req_duration{endpoint:${id},phase:run}`, 'p(95)'),
      p99: val(data, `http_req_duration{endpoint:${id},phase:run}`, 'p(99)'),
      max: val(data, `http_req_duration{endpoint:${id},phase:run}`, 'max'),
      failRate,
    };
    rows.push(row);
    const s = services[meta.service] || { count: 0, failed: 0 };
    s.count += count;
    s.failed += count * failRate;
    services[meta.service] = s;
  }

  const lines = [];
  lines.push(`Scenario: ${scenario}, profile: ${PROFILE}, target RPS: ${TARGET_RPS}, duration: ${fmt(seconds, 0)} s`);
  lines.push('');
  lines.push('| Endpoint | Requests | RPS | avg, ms | p95, ms | p99, ms | max, ms | Error rate, % |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const r of rows) {
    lines.push(`| ${r.endpoint} | ${r.count} | ${fmt(r.rps)} | ${fmt(r.avg)} | ${fmt(r.p95)} | ${fmt(r.p99)} | ${fmt(r.max)} | ${fmt(r.failRate * 100, 2)} |`);
  }
  lines.push('');
  lines.push('| Service | Requests | Error rate, % |');
  lines.push('|---|---|---|');
  for (const [name, s] of Object.entries(services)) {
    lines.push(`| ${name} | ${s.count} | ${fmt((s.failed / s.count) * 100, 2)} |`);
  }
  lines.push('');
  lines.push(`Total: ${fmt(val(data, 'http_reqs{phase:run}', 'count'), 0)} requests, ${fmt(val(data, 'http_reqs{phase:run}', 'rate'))} RPS, p95 ${fmt(val(data, 'http_req_duration{phase:run}', 'p(95)'))} ms, p99 ${fmt(val(data, 'http_req_duration{phase:run}', 'p(99)'))} ms, error rate ${fmt((val(data, 'http_req_failed{phase:run}', 'rate') || 0) * 100, 2)} %`);
  const dropped = val(data, 'dropped_iterations', 'count') || 0;
  const done = val(data, 'iterations', 'count') || 0;
  const share = done + dropped > 0 ? (dropped / (done + dropped)) * 100 : 0;
  lines.push(`Dropped iterations: ${fmt(dropped, 0)} (${fmt(share, 2)} % of planned), max VUs: ${fmt(val(data, 'vus_max', 'max'), 0)}`);
  const text = lines.join('\n') + '\n';

  return {
    stdout: '\n' + text,
    [`results/${RUN_ID}.md`]: text,
    [`results/${RUN_ID}.json`]: JSON.stringify(data, null, 2),
  };
}
