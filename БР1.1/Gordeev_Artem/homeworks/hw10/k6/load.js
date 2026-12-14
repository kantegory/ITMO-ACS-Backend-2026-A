import http from "k6/http";
import { check, sleep } from "k6";
import {
  BASE_URL,
  SEEKER_CREDENTIALS,
  EMPLOYER_CREDENTIALS,
  LOAD_THRESHOLDS,
  authHeaders,
  ensureUser,
  loginUser,
  ensureEmployerSetup,
  ensureSeedJob,
  deleteResume,
  deleteApplication,
  cleanupSeedJob,
} from "./config.js";

// 4-minute load profile: ramp 0 -> 20 -> 40 VUs (32 read VUs + 8 write/auth VUs = ~76% read / ~24% write)
export const options = {
  scenarios: {
    read_traffic: {
      executor: "ramping-vus",
      exec: "readFlow",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 16 },
        { duration: "1m", target: 16 },
        { duration: "30s", target: 32 },
        { duration: "1m30s", target: 32 },
        { duration: "30s", target: 0 },
      ],
      gracefulRampDown: "15s",
    },
    write_traffic: {
      executor: "ramping-vus",
      exec: "writeFlow",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 4 },
        { duration: "1m", target: 4 },
        { duration: "30s", target: 8 },
        { duration: "1m30s", target: 8 },
        { duration: "30s", target: 0 },
      ],
      gracefulRampDown: "15s",
    },
  },
  thresholds: LOAD_THRESHOLDS,
};

// Per-VU cached seeker token to avoid unique constraint (job_id, job_seeker_id) collisions across VUs
let vuSeekerToken = null;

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

export function readFlow(data) {
  // 1. GET /v1/jobs (with filter)
  const jobsRes = http.get(`${BASE_URL}/v1/jobs?industry_id=1`, {
    tags: { op: "read", endpoint: "jobs_list" },
  });
  check(jobsRes, {
    "GET /v1/jobs status 200": (r) => r.status === 200,
    "GET /v1/jobs is array": (r) => Array.isArray(r.json()),
  });

  // 2. GET /v1/jobs/:id
  const jobDetailRes = http.get(`${BASE_URL}/v1/jobs/${data.seedJobId}`, {
    tags: { op: "read", endpoint: "job_detail" },
  });
  check(jobDetailRes, {
    "GET /v1/jobs/:id status 200": (r) => r.status === 200,
  });

  // 3. GET /v1/industries
  const industriesRes = http.get(`${BASE_URL}/v1/industries`, {
    tags: { op: "read", endpoint: "industries" },
  });
  check(industriesRes, {
    "GET /v1/industries status 200": (r) => r.status === 200,
  });

  // 4. GET /v1/companies/:id (profile-service exposes single-company lookup by ID)
  if (data.companyId) {
    const companyRes = http.get(`${BASE_URL}/v1/companies/${data.companyId}`, {
      tags: { op: "read", endpoint: "companies" },
    });
    check(companyRes, {
      "GET /v1/companies/:id status 200": (r) => r.status === 200,
    });
  }

  sleep(1);
}

export function writeFlow(data) {
  if (!vuSeekerToken) {
    const vuUser = ensureUser(
      {
        email: `k6_seeker_vu${__VU}@example.com`,
        password: SEEKER_CREDENTIALS.password,
        role: "job_seeker",
      },
      { op: "auth", endpoint: "vu_init" }
    );
    vuSeekerToken = vuUser.token;
  }

  // 1. POST /v1/auth/login (explicit auth load check)
  loginUser(SEEKER_CREDENTIALS, { op: "auth", endpoint: "login" });

  // 2. POST /v1/resumes -> POST /v1/jobs/:id/apply -> DELETE /v1/applications/:id -> DELETE /v1/resumes/:id
  let resumeId = null;
  let applicationId = null;

  try {
    const createResumeRes = http.post(
      `${BASE_URL}/v1/resumes`,
      JSON.stringify({
        title: `Load Go Developer VU${__VU}-${__ITER}`,
        summary: "Load test resume",
        salary_expectation: 220000,
        is_active: true,
        skills: [{ name: "Go" }, { name: "PostgreSQL" }],
        educations: [],
        experiences: [],
      }),
      {
        headers: authHeaders(vuSeekerToken),
        tags: { op: "write", endpoint: "resumes_create" },
      }
    );
    check(createResumeRes, {
      "POST /v1/resumes status 201": (r) => r.status === 201 && Boolean(r.json("id")),
    });
    resumeId = createResumeRes.json("id");

    if (resumeId && data.seedJobId) {
      const applyRes = http.post(
        `${BASE_URL}/v1/jobs/${data.seedJobId}/apply`,
        JSON.stringify({
          resume_id: resumeId,
          cover_letter: "Automated k6 load test application",
        }),
        {
          headers: authHeaders(vuSeekerToken),
          tags: { op: "write", endpoint: "apply" },
        }
      );
      check(applyRes, {
        "POST /v1/jobs/:id/apply status 201": (r) => r.status === 201 && Boolean(r.json("id")),
      });
      applicationId = applyRes.json("id");
    }
  } finally {
    if (applicationId) {
      const delAppRes = deleteApplication(vuSeekerToken, applicationId);
      check(delAppRes, {
        "DELETE /v1/applications/:id status 204": (r) => r && r.status === 204,
      });
    }
    if (resumeId) {
      const delResumeRes = deleteResume(vuSeekerToken, resumeId);
      check(delResumeRes, {
        "DELETE /v1/resumes/:id status 204": (r) => r && r.status === 204,
      });
    }
  }

  sleep(1);
}

export function teardown(data) {
  cleanupSeedJob(data);
}
