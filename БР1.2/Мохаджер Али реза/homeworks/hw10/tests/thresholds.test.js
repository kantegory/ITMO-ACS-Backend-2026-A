// Offline threshold test. No HTTP client, no real users.
import { thresholdsFor, recordRequest } from '../config/thresholds.js';
const model = JSON.parse(open('../traffic.json'));
const level = __ENV.LEVEL || 'slo';
export const options = {
  vus: 1, iterations: 1, thresholds: thresholdsFor('load', 300, level),
};
export default function () {
  for (const {name, runs, steps} of model.journeys) {
    const n = (level === 'sla' ? 45 : 60) * runs * steps.length;
    for (let i = 0; i < n; i++) {
      const probe = name === 'readReviews' && i < n / 4;
      if (probe && __ENV.FAULT === 'count') continue;
      const ms = probe && __ENV.FAULT === 'latency' ? 301 :
        (probe && i < 4 && __ENV.FAULT === 'p99' ? 601 : 100);
      recordRequest(name, {status: 200, timings: {duration: ms}},
        !(probe && __ENV.FAULT === 'error'));
    }
  }
}
