import http from "k6/http";
import { check } from "k6";

export const BASE_URL = (__ENV.BASE_URL || "https://unhappyjob.gortem.ru").replace(/\/+$/, "");

export const SEEKER_CREDENTIALS = {
  email: __ENV.SEEKER_EMAIL || "k6_seeker@example.com",
  password: __ENV.SEEKER_PASSWORD || "K6TestPass123!",
  role: "job_seeker",
};

export const EMPLOYER_CREDENTIALS = {
  email: __ENV.EMPLOYER_EMAIL || "k6_employer@example.com",
  password: __ENV.EMPLOYER_PASSWORD || "K6TestPass123!",
  role: "employer",
};

export const SMOKE_THRESHOLDS = {
  http_req_failed: ["rate<0.01"],
  http_req_duration: ["p(95)<500"],
  checks: ["rate>0.99"],
};

export const LOAD_THRESHOLDS = {
  http_req_failed: ["rate<0.01"],
  checks: ["rate>0.99"],
  "http_req_duration{op:read}": ["p(95)<300", "p(99)<600"],
  "http_req_duration{op:write}": ["p(95)<500", "p(99)<1000"],
  "http_req_duration{op:auth}": ["p(95)<600", "p(99)<1200"],
  "http_req_duration{scenario:read_traffic}": ["p(95)<300", "p(99)<600"],
  "http_req_duration{scenario:write_traffic}": ["p(95)<600", "p(99)<1200"],
};

export const STRESS_THRESHOLDS = {
  http_req_failed: ["rate<0.01"],
  checks: ["rate>0.99"],
  "http_req_duration{op:read}": ["p(95)<300", "p(99)<600"],
  "http_req_duration{op:write}": ["p(95)<500", "p(99)<1000"],
  "http_req_duration{op:auth}": ["p(95)<600", "p(99)<1200"],
};

export function jsonHeaders() {
  return { "Content-Type": "application/json" };
}

export function authHeaders(token) {
  if (!token) {
    return jsonHeaders();
  }
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

/**
 * Idempotently logs in an existing user or registers them if they do not exist yet.
 * Temporarily marks 401 as expected during the initial probe so first-run registration
 * does not skew `http_req_failed`.
 */
export function ensureUser(creds, tags = { op: "setup" }) {
  http.setResponseCallback(http.expectedStatuses(200, 201, 401));
  let res = http.post(
    `${BASE_URL}/v1/auth/login`,
    JSON.stringify({ email: creds.email, password: creds.password }),
    { headers: jsonHeaders(), tags }
  );
  http.setResponseCallback(http.expectedStatuses({ min: 200, max: 399 }));

  if (res.status === 401) {
    res = http.post(
      `${BASE_URL}/v1/auth/register`,
      JSON.stringify({
        email: creds.email,
        password: creds.password,
        role: creds.role,
      }),
      { headers: jsonHeaders(), tags }
    );
  }

  const ok = check(res, {
    [`ensureUser ${creds.role} ok (200/201)`]: (r) => r && (r.status === 200 || r.status === 201),
    [`ensureUser ${creds.role} has token`]: (r) => Boolean(r && r.body && r.json("access_token")),
  });

  if (!ok) {
    throw new Error(`Failed to ensure user ${creds.email}: status=${res.status} body=${res.body}`);
  }

  return {
    token: res.json("access_token"),
    userId: res.json("user_id"),
    role: res.json("role"),
  };
}

export function loginUser(creds, tags = { op: "auth", endpoint: "login" }) {
  const res = http.post(
    `${BASE_URL}/v1/auth/login`,
    JSON.stringify({ email: creds.email, password: creds.password }),
    { headers: jsonHeaders(), tags }
  );

  check(res, {
    "login status 200": (r) => r && r.status === 200,
    "login returned access_token": (r) => Boolean(r && r.body && r.json("access_token")),
  });

  return res.status === 200 ? res.json("access_token") : null;
}

/**
 * Ensures the employer profile and company exist, returning companyId.
 */
export function ensureEmployerSetup(employerToken) {
  const profileRes = http.post(
    `${BASE_URL}/v1/profile/employer`,
    JSON.stringify({
      first_name: "K6",
      last_name: "Tester",
      position: "QA Engineer",
    }),
    { headers: authHeaders(employerToken), tags: { op: "setup" } }
  );
  check(profileRes, {
    "employer profile ensured (200/201)": (r) => r.status === 200 || r.status === 201,
  });

  const getProfileRes = http.get(`${BASE_URL}/v1/profile/employer`, {
    headers: authHeaders(employerToken),
    tags: { op: "setup" },
  });
  check(getProfileRes, {
    "employer profile fetched (200)": (r) => r.status === 200,
  });

  let companyId = getProfileRes.json("company_id");
  if (!companyId) {
    const companyRes = http.post(
      `${BASE_URL}/v1/companies`,
      JSON.stringify({
        name: "K6 LoadTest Corp",
        description: "Synthetic company for k6 load testing",
        website: "https://unhappyjob.gortem.ru",
      }),
      { headers: authHeaders(employerToken), tags: { op: "setup" } }
    );
    check(companyRes, {
      "company created (201)": (r) => r.status === 201,
    });
    companyId = companyRes.json("id");
  }

  return companyId;
}

/**
 * Ensures an active seed job exists for read/apply flows and returns { jobId, created }.
 */
export function ensureSeedJob(employerToken, industryId = 1) {
  const res = http.post(
    `${BASE_URL}/v1/jobs`,
    JSON.stringify({
      title: "K6 LoadTest Backend Go Developer",
      description: "Temporary active vacancy created by k6 setup for load testing",
      requirements: "Go, Gin, PostgreSQL, Docker, k6",
      industry_id: industryId,
      salary_min: 180000,
      salary_max: 260000,
      experience: "between_1_and_3",
      status: "active",
    }),
    { headers: authHeaders(employerToken), tags: { op: "setup" } }
  );

  const ok = check(res, {
    "seed job created (201)": (r) => r.status === 201 && Boolean(r.json("id")),
  });

  if (!ok) {
    throw new Error(`Failed to create seed job: status=${res.status} body=${res.body}`);
  }

  return {
    jobId: res.json("id"),
    created: true,
  };
}

export function deleteResume(seekerToken, resumeId, tags = { op: "write", endpoint: "resumes_delete" }) {
  if (!seekerToken || !resumeId) return null;
  return http.del(`${BASE_URL}/v1/resumes/${resumeId}`, null, {
    headers: authHeaders(seekerToken),
    tags,
  });
}

export function deleteApplication(seekerToken, applicationId, tags = { op: "write", endpoint: "application_delete" }) {
  if (!seekerToken || !applicationId) return null;
  return http.del(`${BASE_URL}/v1/applications/${applicationId}`, null, {
    headers: authHeaders(seekerToken),
    tags,
  });
}

export function deleteJob(employerToken, jobId, tags = { op: "teardown" }) {
  if (!employerToken || !jobId) return null;
  return http.del(`${BASE_URL}/v1/jobs/${jobId}`, null, {
    headers: authHeaders(employerToken),
    tags,
  });
}

export function cleanupSeedJob(data) {
  if (data && data.createdSeedJob && data.seedJobId && data.employerToken) {
    const res = deleteJob(data.employerToken, data.seedJobId);
    check(res, {
      "teardown archived seed job (204)": (r) => r && r.status === 204,
    });
  }
}
