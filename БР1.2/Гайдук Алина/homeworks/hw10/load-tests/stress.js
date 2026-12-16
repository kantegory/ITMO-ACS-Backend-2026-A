import { profile } from './profile.js';
export { setup } from './setup.js';
export { teardown } from './cleanup.js';

const stress = profile([
  ...[10, 20, 30, 40].map(rps => ({ name: `stress_${rps}`, rps, seconds: 120 })),
  { name: 'cooldown', from: 40, to: 0, seconds: 60 },
]);
export const options = stress.options;
export const handleSummary = stress.handleSummary;
export default stress.run;
