import { thresholdsFor } from './thresholds.js';

const journeys = JSON.parse(open('../traffic.json')).journeys;
// Spread the runs of each journey evenly across a repeating 100-request block.
const slots = [];
for (const j of journeys) {
  for (let i = 0; i < j.runs; i++)
    slots.push({ name: j.name, position: (i + 0.5) / j.runs });
}
export const schedule = slots.sort((a,b) => a.position - b.position).map(s => s.name);
const blockSize = journeys.reduce((n,j) => n + j.runs * j.steps.length, 0);
if (blockSize !== 100 || schedule.length !== 34) throw new Error('Recheck profile weights');

// One block/minute = 34 iterations/minute = 100 HTTP requests/minute.
const ramps = {
  stress: [[30,6], [30,12], [60,12], [30,24], [60,24], [30,36], [60,36], [30,6], [30,6]],
  spike: [[60,6], [5,48], [30,48], [5,6], [80,6]],
};

export function config(profile, preview) {
  if (!['smoke','load','stress','spike'].includes(profile)) throw new Error('Invalid profile');
  const smoke = profile === 'smoke';
  const users = smoke ? 2 : 5;
  const seconds = preview ? 10 : 300;
  const thresholds = thresholdsFor(preview ? 'smoke' : profile, seconds);
  thresholds.checks = ['rate==1'];
  let scenario;
  if (smoke) {
    scenario = {executor:'shared-iterations', vus:users, iterations:schedule.length, maxDuration:'1m'};
    thresholds.shop_requests = ['count==100'];
    for (const j of journeys)
      thresholds['shop_requests{journey:' + j.name + '}'] = ['count==' + j.runs * j.steps.length];
  } else {
    thresholds.dropped_iterations = ['count==0'];
    const base = {timeUnit:'1m', preAllocatedVUs:users, maxVUs:users};
    if (profile === 'load') {
      scenario = {...base, executor:'constant-arrival-rate', rate:13 * schedule.length, duration:seconds+'s'};
    } else {
      scenario = {...base, executor:'ramping-arrival-rate', startRate:6 * schedule.length,
        stages:ramps[profile].map(([duration, blocks]) => ({
          duration:(preview ? Math.max(1, Math.round(duration / 15)) : duration)+'s',
          target:(preview ? 6 + (blocks - 6) / 3 : blocks) * schedule.length,
        }))};
    }
    if (preview) {
      for (const j of journeys) thresholds['shop_requests{journey:' + j.name + '}'] = ['count>0'];
    }
  }
  return {users, options:{scenarios:{[profile]:{...scenario, gracefulStop:'30s'}},
    thresholds, maxRedirects:0, setupTimeout:'2m', teardownTimeout:'1m',
    summaryTrendStats:['avg','med','p(95)','p(99)','max']}};
}
