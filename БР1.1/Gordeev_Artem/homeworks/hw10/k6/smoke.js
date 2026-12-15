import http from "k6/http";
import { check, sleep } from "k6";
import {
  BASE_URL,
  SEEKER_CREDENTIALS,
  EMPLOYER_CREDENTIALS,
  SMOKE_THRESHOLDS,
  authHeaders,
  ensureUser,
  loginUser,
  ensureEmployerSetup,
  ensureSeedJob,
  deleteResume,
  cleanupSeedJob,
} from "./config.js";

export const options = {
  vus: 2,
  duration: "30s",
  thresholds: SMOKE_THRESHOLDS,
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

export default function (data) {
  // 1. Health check
  const healthRes = http.get(`${BASE_URL}/health`, {
    tags: { op: "read", endpoint: "health" },
  });
  check(healthRes, {
    "health status 200": (r) => r.status === 200,
    "health status ok": (r) => r.json("status") === "ok",
  });

  // 2. Auth login
  const freshToken = loginUser(SEEKER_CREDENTIALS);
  const token = freshToken || data.seekerToken;

  // 3. Read industries dictionary
  const industriesRes = http.get(`${BASE_URL}/v1/industries`, {
    tags: { op: "read", endpoint: "industries" },
  });
  check(industriesRes, {
    "industries status 200": (r) => r.status === 200,
    "industries non-empty": (r) => Array.isArray(r.json()) && r.json().length > 0,
  });

  // 4. Read active jobs list & seed job detail & company detail
  const jobsRes = http.get(`${BASE_URL}/v1/jobs`, {
    tags: { op: "read", endpoint: "jobs_list" },
  });
  check(jobsRes, {
    "jobs list status 200": (r) => r.status === 200,
    "jobs list is array": (r) => Array.isArray(r.json()) && r.json().length > 0,
  });

  const jobDetailRes = http.get(`${BASE_URL}/v1/jobs/${data.seedJobId}`, {
    tags: { op: "read", endpoint: "job_detail" },
  });
  check(jobDetailRes, {
    "job detail status 200": (r) => r.status === 200,
    "job detail id matches": (r) => r.json("ID") === data.seedJobId,
  });

  if (data.companyId) {
    const companyRes = http.get(`${BASE_URL}/v1/companies/${data.companyId}`, {
      tags: { op: "read", endpoint: "company_detail" },
    });
    check(companyRes, {
      "company detail status 200": (r) => r.status === 200,
      "company id matches": (r) => r.json("id") === data.companyId,
    });
  }

  // 5. Create, fetch, and delete resume (job_seeker) with guaranteed cleanup
  let resumeId = null;
  try {
    const createResumeRes = http.post(
      `${BASE_URL}/v1/resumes`,
      JSON.stringify({
        title: `Smoke Go Engineer VU${__VU}-${__ITER}`,
        summary: "Smoke verification resume",
        salary_expectation: 200000,
        is_active: true,
        skills: [{ name: "Go" }, { name: "Kubernetes" }],
        educations: [],
        experiences: [],
      }),
      {
        headers: authHeaders(token),
        tags: { op: "write", endpoint: "resumes_create" },
      }
    );
    check(createResumeRes, {
      "resume created (201)": (r) => r.status === 201 && Boolean(r.json("id")),
    });
    resumeId = createResumeRes.json("id");

    if (resumeId) {
      const getResumeRes = http.get(`${BASE_URL}/v1/resumes/${resumeId}`, {
        tags: { op: "read", endpoint: "resumes_detail" },
      });
      check(getResumeRes, {
        "resume fetched (200)": (r) => r.status === 200,
      });
    }
  } finally {
    if (resumeId) {
      const delRes = deleteResume(token, resumeId);
      check(delRes, {
        "resume deleted (204)": (r) => r && r.status === 204,
      });
    }
  }

  sleep(1);
}

export function teardown(data) {
  cleanupSeedJob(data);
}
