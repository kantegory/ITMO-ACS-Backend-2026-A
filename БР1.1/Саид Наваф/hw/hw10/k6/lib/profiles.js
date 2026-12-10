import { TARGET_RPS, JOURNEY_VUS, MAX_VUS, SOAK_MINUTES, PROFILE } from './config.js';

const SHAPES = {
  smoke: { start: 0.04, stages: [['1m', 0.04]] },
  baseline: { start: 0.1, stages: [['5m', 0.1]] },
  load: { start: 0.1, stages: [['2m', 1], ['10m', 1], ['1m', 0]] },
  stress: {
    start: 0.5,
    stages: [
      ['30s', 0.5], ['2m', 0.5],
      ['30s', 1], ['2m', 1],
      ['30s', 1.5], ['2m', 1.5],
      ['30s', 2], ['2m', 2],
      ['30s', 3], ['2m', 3],
      ['30s', 4], ['2m', 4],
      ['1m', 0],
    ],
  },
  spike: { start: 0.2, stages: [['1m', 0.2], ['10s', 3], ['2m', 3], ['10s', 0.2], ['3m', 0.2], ['30s', 0]] },
  soak: { start: 0.1, stages: [['2m', 0.6], [`${SOAK_MINUTES}m`, 0.6], ['1m', 0]] },
  breakpoint: { start: 0.1, stages: [['20m', 8]] },
};

export function shape() {
  const s = SHAPES[PROFILE];
  if (!s) {
    throw new Error(`unknown PROFILE "${PROFILE}", expected one of: ${Object.keys(SHAPES).join(', ')}`);
  }
  return s;
}

function scaled(factor, base) {
  return factor === 0 ? 0 : Math.max(1, Math.round(base * factor));
}

export function openModel(execName) {
  const s = shape();
  return {
    executor: 'ramping-arrival-rate',
    exec: execName,
    startRate: scaled(s.start, TARGET_RPS),
    timeUnit: '1s',
    preAllocatedVUs: Math.min(50, MAX_VUS),
    maxVUs: MAX_VUS,
    stages: s.stages.map(([duration, f]) => ({ duration, target: scaled(f, TARGET_RPS) })),
  };
}

export function closedModel(execName, share) {
  const s = shape();
  const base = JOURNEY_VUS * share;
  return {
    executor: 'ramping-vus',
    exec: execName,
    startVUs: scaled(s.start, base),
    gracefulRampDown: '30s',
    stages: s.stages.map(([duration, f]) => ({ duration, target: scaled(f, base) })),
  };
}
