import { options as homework } from '../../homeworks/hw10/load.js';

export { booking, catalog } from '../../homeworks/hw10/load.js';

export const options = {
  ...homework,
  // URLs in the booking scenario include a new reservation ID every cycle.
  systemTags: ['scenario', 'method', 'name', 'status', 'expected_response', 'error_code'],
};

export function handleSummary(data) {
  const name = __ENV.SUMMARY_PATH;
  const { http_reqs, http_req_failed, http_req_duration, dropped_iterations } = data.metrics;
  const summary = {
    requests: http_reqs?.values.count ?? 0,
    rps: http_reqs?.values.rate ?? 0,
    p95_ms: http_req_duration?.values['p(95)'] ?? null,
    p99_ms: http_req_duration?.values['p(99)'] ?? null,
    error_rate: http_req_failed?.values.rate ?? null,
    dropped_iterations: dropped_iterations?.values.count ?? 0,
    duration_ms: data.state.testRunDurationMs,
    thresholds: Object.fromEntries(
      Object.entries(data.metrics)
        .filter(([, metric]) => metric.thresholds)
        .map(([metric, result]) => [metric, result.thresholds]),
    ),
  };
  const output = JSON.stringify(summary, null, 2) + '\n';
  return name ? { stdout: output, [name]: output } : { stdout: output };
}
