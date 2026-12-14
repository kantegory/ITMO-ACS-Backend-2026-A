import http from "k6/http";
import { check, sleep } from "k6";
import {
  BASE_URL,
  SEEKER_CREDENTIALS,
  EMPLOYER_CREDENTIALS,
  STRESS_THRESHOLDS,
  authHeaders,
  ensureUser,
  loginUser,
  ensureEmployerSetup,
  ensureSeedJob,
  deleteResume,
  cleanupSeedJob,
} from "./config.js";

// Stress + Spike profile targeting saturation on 1-vCPU VM (pods limited to 150m-250m CPU)
export const options = {
  scenarios: {
    stress_ramp: {
      executor: "ramping-vus",
      exec: "mixedTraffic",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 20 },  // Baseline warm-up
        { duration: "1m", target: 50 },   // Moderate stress
        { duration: "1m", target: 100 },  // Approaching 250m pod CPU saturation
        { duration: "1m", target: 150 },  // Breakpoint / overload probe
        { duration: "30s", target: 10 },  // Partial recovery before spike
      ],
      gracefulRampDown: "10s",
    },
    spike_burst: {
      executor: "ramping-vus",
      exec: "mixedTraffic",
      startTime: "4m10s",
      startVUs: 0,
      stages: [
        { duration: "10s", target: 200 }, // Sudden 10x burst
        { duration: "30s", target: 200 }, // Peak hold
        { duration: "20s", target: 10 },  // Sudden drop
        { duration: "30s", target: 0 },   // Post-spike recovery
      ],
      gracefulRampDown: "10s",
    },
  },
  thresholds: STRESS_THRESHOLDS,
};

export function setup() {
  const seeker = ensureUser(SEEKER_CREDENTIALS);
  const employer = ensureUser(EMPLOYER_CREDENTIALS);
  const companyId = ensureEmployerSetup(employer.token);
  const seed = ensureSeedJob(employer.token, 1);

  return {
    seekerToken: seeker.token,
    employerToken: employer.token,
    companyId,
    seedJobId: seed.jobId,
    createdSeedJob: seed.created,
  };
}

export function mixedTraffic(data) {
  const roll = Math.random();

  if (roll < 0.50) {
    // 50%: Job catalog + detail read
    const listRes = http.get(`${BASE_URL}/v1/jobs`, {
      tags: { op: "read", endpoint: "jobs_list" },
    });
    check(listRes, {
      "stress GET /v1/jobs 200": (r) => r.status === 200,
    });

    const detailRes = http.get(`${BASE_URL}/v1/jobs/${data.seedJobId}`, {
      tags: { op: "read", endpoint: "job_detail" },
    });
    check(detailRes, {
      "stress GET /v1/jobs/:id 200": (r) => r.status === 200,
    });
  } else if (roll < 0.75) {
    // 25%: Dictionaries & company lookup
    const indRes = http.get(`${BASE_URL}/v1/industries`, {
      tags: { op: "read", endpoint: "industries" },
    });
    check(indRes, {
      "stress GET /v1/industries 200": (r) => r.status === 200,
    });

    if (data.companyId) {
      const compRes = http.get(`${BASE_URL}/v1/companies/${data.companyId}`, {
        tags: { op: "read", endpoint: "companies" },
      });
      check(compRes, {
        "stress GET /v1/companies/:id 200": (r) => r.status === 200,
      });
    }
  } else if (roll < 0.90) {
    // 15%: CPU-bound bcrypt login (main CPU saturation driver on auth-service)
    loginUser(SEEKER_CREDENTIALS, { op: "auth", endpoint: "login" });
  } else {
    // 10%: Write + immediate cleanup (POST + DELETE /v1/resumes)
    let resumeId = null;
    try {
      const createRes = http.post(
        `${BASE_URL}/v1/resumes`,
        JSON.stringify({
          title: `Stress Resume VU${__VU}-${__ITER}`,
          summary: "Stress test payload",
          salary_expectation: 190000,
          is_active: true,
          skills: [{ name: "Go" }],
          educations: [],
          experiences: [],
        }),
        {
          headers: authHeaders(data.seekerToken),
          tags: { op: "write", endpoint: "resumes_create" },
        }
      );
      check(createRes, {
        "stress POST /v1/resumes 201": (r) => r.status === 201,
      });
      resumeId = createRes.json("id");
    } finally {
      if (resumeId) {
        const delRes = deleteResume(data.seekerToken, resumeId);
        check(delRes, {
          "stress DELETE /v1/resumes 204": (r) => r && r.status === 204,
        });
      }
    }
  }

  sleep(0.5);
}

export function teardown(data) {
  cleanupSeedJob(data);
}
