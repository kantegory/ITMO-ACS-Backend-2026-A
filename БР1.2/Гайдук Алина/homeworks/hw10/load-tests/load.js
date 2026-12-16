import { profile } from './profile.js';
export { setup } from './setup.js';
export { teardown } from './cleanup.js';

const steadySeconds = Number(__ENV.LOAD_SECONDS ?? 600);
if (!Number.isSafeInteger(steadySeconds) || steadySeconds < 1) {
  throw new Error('LOAD_SECONDS должно быть целым положительным числом секунд');
}

const load = profile([
  { name: 'warmup', from: 0, to: 10, seconds: 60 },
  { name: 'steady', rps: 10, seconds: steadySeconds },
  { name: 'cooldown', from: 10, to: 0, seconds: 60 },
]);
export const options = load.options;
export const handleSummary = load.handleSummary;
export default load.run;
