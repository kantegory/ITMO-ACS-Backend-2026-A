export const operations = {
  catalog: { rate: 6, p95: 250, p99: 500, preAllocatedVUs: 6, maxVUs: 18 },
  history: { rate: 1, p95: 350, p99: 700, preAllocatedVUs: 3, maxVUs: 9 },
  login: { rate: 2, p95: 650, p99: 1000, preAllocatedVUs: 6, maxVUs: 18 },
  booking: { rate: 1, p95: 450, p99: 900, preAllocatedVUs: 3, maxVUs: 9 },
};

const stressStages = [
  { seconds: 30, multiplier: 1 },
  { seconds: 30, multiplier: 2 },
  { seconds: 45, multiplier: 2 },
  { seconds: 30, multiplier: 3 },
  { seconds: 45, multiplier: 3 },
  { seconds: 15, multiplier: 0 },
];

export const profiles = {
  smoke: { seconds: 20, errorThreshold: "rate==0" },
  load: { seconds: 120, errorThreshold: "rate<0.01" },
  stress: {
    seconds: stressStages.reduce((total, stage) => total + stage.seconds, 0),
    errorThreshold: "rate<0.01",
  },
};

export function buildOptions(profile) {
  const { seconds, errorThreshold } = profiles[profile];
  const scenarios = {};
  const thresholds = { dropped_iterations: ["count==0"] };

  for (const [operation, target] of Object.entries(operations)) {
    const smoke = profile === "smoke";
    const rate = smoke ? 1 : target.rate;
    const common = {
      exec: operation,
      timeUnit: "1s",
      preAllocatedVUs: smoke ? 2 : target.preAllocatedVUs,
      maxVUs: target.maxVUs,
      gracefulStop: "8s",
    };

    scenarios[operation] = profile === "stress"
      ? {
          ...common,
          executor: "ramping-arrival-rate",
          startRate: rate,
          stages: stressStages.map(({ seconds, multiplier }) => ({
            duration: `${seconds}s`,
            target: rate * multiplier,
          })),
        }
      : { ...common, executor: "constant-arrival-rate", rate, duration: `${seconds}s` };

    const tag = `{operation:${operation}}`;
    thresholds[`op_requests${tag}`] = [profile === "stress" ? "count>0" : `count>=${rate * seconds}`];
    thresholds[`op_errors${tag}`] = [errorThreshold];
    thresholds[`op_latency${tag}`] = [
      `p(95)<${smoke ? 1000 : target.p95}`,
      `p(99)<${smoke ? 1500 : target.p99}`,
    ];
  }

  return { scenarios, thresholds, summaryTrendStats: ["avg", "med", "p(95)", "p(99)"] };
}
