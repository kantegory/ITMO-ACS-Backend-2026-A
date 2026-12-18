import http from "k6/http";
import { check } from "k6";

const BASE_URL = (__ENV.BASE_URL || "http://192.168.212.132").replace(/\/+$/, "");
const PROFILE = __ENV.PROFILE || "smoke";

function isPrivateIPv4(host) {
  const octets = host.split(".").map((part) => Number(part));
  if (
    octets.length !== 4 ||
    octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return false;
  }

  return (
    octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168)
  );
}

function validateTarget(rawUrl) {
  const match = rawUrl.match(/^https?:\/\/([^/:]+)(?::\d+)?\/?$/i);
  if (!match) {
    throw new Error("BASE_URL must be an HTTP(S) origin without a path");
  }

  const host = match[1].toLowerCase();
  if (host !== "localhost" && host !== "127.0.0.1" && !isPrivateIPv4(host)) {
    throw new Error("Refusing to load-test a non-private target: " + host);
  }
}

validateTarget(BASE_URL);

const profiles = {
  smoke: {
    startRate: 1,
    preAllocatedVUs: 2,
    maxVUs: 5,
    stages: [
      { duration: "10s", target: 1 },
      { duration: "15s", target: 1 },
      { duration: "5s", target: 0 },
    ],
    thresholds: {
      checks: ["rate>0.95"],
      http_req_failed: ["rate<0.05"],
      http_req_duration: ["p(95)<1500", "p(99)<3000"],
    },
  },
  baseline: {
    startRate: 1,
    preAllocatedVUs: 5,
    maxVUs: 15,
    stages: [
      { duration: "30s", target: 3 },
      { duration: "3m", target: 3 },
      { duration: "30s", target: 0 },
    ],
    thresholds: {
      checks: ["rate>0.99"],
      http_req_failed: ["rate<0.01"],
      http_req_duration: ["p(95)<750", "p(99)<1500"],
      http_reqs: ["rate>2.5"],
      dropped_iterations: ["count==0"],
    },
  },
  stress: {
    startRate: 1,
    preAllocatedVUs: 10,
    maxVUs: 30,
    stages: [
      { duration: "1m", target: 5 },
      { duration: "2m", target: 8 },
      { duration: "2m", target: 8 },
      { duration: "1m", target: 0 },
    ],
    thresholds: {
      checks: ["rate>0.95"],
      http_req_failed: ["rate<0.05"],
      http_req_duration: ["p(95)<1500", "p(99)<3000"],
      http_reqs: ["rate>4"],
      dropped_iterations: ["count==0"],
    },
  },
};

const profile = profiles[PROFILE];
if (!profile) {
  throw new Error("PROFILE must be one of: smoke, baseline, stress");
}

export const options = {
  scenarios: {
    api_read: {
      executor: "ramping-arrival-rate",
      startRate: profile.startRate,
      timeUnit: "1s",
      preAllocatedVUs: profile.preAllocatedVUs,
      maxVUs: profile.maxVUs,
      stages: profile.stages,
    },
  },
  thresholds: profile.thresholds,
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const endpoints = [
  {
    service: "auth",
    path: "/auth/validate",
    method: "POST",
    expectedStatus: 401,
    body: { token: "invalid-load-test-token" },
  },
  { service: "users", path: "/users" },
  { service: "workouts", path: "/workouts" },
  { service: "userworkouts", path: "/user-workouts" },
  { service: "progress", path: "/progress" },
  { service: "blog", path: "/blog/posts" },
];

export default function () {
  const endpoint = endpoints[Math.floor(Math.random() * endpoints.length)];
  const params = {
    timeout: "5s",
    responseCallback: http.expectedStatuses(endpoint.expectedStatus || 200),
    tags: {
      service: endpoint.service,
      endpoint: endpoint.path,
      name: endpoint.path,
    },
  };
  let response;
  if (endpoint.method === "POST") {
    params.headers = { "Content-Type": "application/json" };
    response = http.post(
      BASE_URL + endpoint.path,
      JSON.stringify(endpoint.body),
      params,
    );
  } else {
    response = http.get(BASE_URL + endpoint.path, params);
  }
  const expectedStatus = endpoint.expectedStatus || 200;

  check(response, {
    ["Expected HTTP status " + endpoint.path]: (res) =>
      res.status === expectedStatus,
    ["JSON content type " + endpoint.path]: (res) =>
      (res.headers["Content-Type"] || "").includes("application/json"),
    ["expected JSON shape " + endpoint.path]: (res) => {
      if (res.status !== expectedStatus) return false;
      try {
        const body = res.json();
        return endpoint.body
          ? typeof body.code === "string"
          : Array.isArray(body);
      } catch (_error) {
        return false;
      }
    },
  });
}
