import exec from 'k6/execution';
import { config, schedule } from '../config/profiles.js';
import { prepare, runJourney, cleanup, renewSessions, waitForCart } from '../scenarios/journeys.js';

const settings = config(__ENV.PROFILE || 'smoke', __ENV.PREVIEW === '1');
export const options = settings.options;

export function setup() {
  return Array.from({length: settings.users}, (_, i) => prepare(i + 1));
}

let pending = false;
export default function (pool) {
  const data = pool[exec.vu.idInTest - 1];
  renewSessions(data);
  const name = schedule[exec.scenario.iterationInTest % schedule.length];
  if (pending && (name === 'checkout' || name === 'editCart')) {
    waitForCart(data.customer);
    pending = false;
  }
  if (name === 'checkout') pending = true;
  runJourney(name, data);
}

export function teardown(pool) {
  // Each fixture recorded stock just before reserving one unit.
  for (const data of pool.reverse()) {
    renewSessions(data);
    waitForCart(data.customer);
    cleanup(data);
  }
}
