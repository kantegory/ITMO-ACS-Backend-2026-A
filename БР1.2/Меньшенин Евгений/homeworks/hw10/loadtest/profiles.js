export function profile(name) {
  const rates = {
    smoke: { executor: 'constant-arrival-rate', rate: 1, duration: '20s', preAllocatedVUs: 2, maxVUs: 5 },
    baseline: { executor: 'constant-arrival-rate', rate: 10, duration: '5m', preAllocatedVUs: 20, maxVUs: 100 },
    load: { executor: 'ramping-arrival-rate', startRate: 5, preAllocatedVUs: 30, maxVUs: 200,
      stages: [{target: 10, duration: '1m'}, {target: 30, duration: '3m'}, {target: 30, duration: '5m'}, {target: 0, duration: '1m'}] },
    stress: { executor: 'ramping-arrival-rate', startRate: 10, preAllocatedVUs: 50, maxVUs: 300,
      stages: [{target: 30, duration: '2m'}, {target: 60, duration: '3m'}, {target: 100, duration: '3m'}, {target: 0, duration: '2m'}] },
    soak: { executor: 'constant-arrival-rate', rate: 10, duration: '30m', preAllocatedVUs: 20, maxVUs: 100 },
  };
  if (!rates[name]) throw new Error(`Unknown PROFILE: ${name}`);
  return {timeUnit: '1s', gracefulStop: '30s', ...rates[name]};
}
