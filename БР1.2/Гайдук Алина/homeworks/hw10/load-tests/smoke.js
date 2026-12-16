import { profile } from './profile.js';
export { setup } from './setup.js';
export { teardown } from './cleanup.js';

const smoke = profile([{ name: 'smoke', vus: 2, seconds: 30 }]);
export const options = smoke.options;
export const handleSummary = smoke.handleSummary;
export default smoke.run;
