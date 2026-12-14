export const loadSeconds = 300;

export const operations = {
  catalog: { rate: 7, p95: 300, p99: 700, preVUs: 5, maxVUs: 20 },
  login: { rate: 1, p95: 550, p99: 1100, preVUs: 3, maxVUs: 12 },
  message: { rate: 2, p95: 350, p99: 750, preVUs: 4, maxVUs: 16 },
};

export function scenarioFor(name, profile) {
  const operation = operations[name];
  if (profile === "smoke") {
    return {
      executor: "per-vu-iterations", exec: name, vus: 1, iterations: 25,
      maxDuration: "45s",
    };
  }

  return {
    executor: "ramping-arrival-rate",
    exec: name,
    startRate: 1,
    timeUnit: "1s",
    preAllocatedVUs: operation.preVUs,
    maxVUs: operation.maxVUs,
    stages: profile === "load"
      ? [
          { duration: "20s", target: operation.rate },
          { duration: `${loadSeconds}s`, target: operation.rate },
          { duration: "15s", target: 0 },
        ]
      : [
          { duration: "10s", target: operation.rate },
          { duration: "40s", target: operation.rate },
          { duration: "10s", target: 2 * operation.rate },
          { duration: "40s", target: 2 * operation.rate },
          { duration: "10s", target: 3 * operation.rate },
          { duration: "40s", target: 3 * operation.rate },
          { duration: "15s", target: 0 },
        ],
    gracefulStop: "10s",
  };
}

export function phaseAt(profile, seconds) {
  if (profile === "smoke") return "smoke";
  if (profile === "load") {
    if (seconds < 20) return "warmup";
    return seconds < 20 + loadSeconds ? "steady" : "cooldown";
  }
  if (seconds >= 10 && seconds < 50) return "step10";
  if (seconds >= 60 && seconds < 100) return "step20";
  if (seconds >= 110 && seconds < 150) return "step30";
  return seconds < 150 ? "transition" : "cooldown";
}
