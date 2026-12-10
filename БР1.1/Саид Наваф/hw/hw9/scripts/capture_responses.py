import json
import sys
import time
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://jobsearch.localtest.me:8081"
OUT = sys.argv[2] if len(sys.argv) > 2 else "hw9-responses.json"

records = []
tokens = {}


def redact(value):
    if isinstance(value, dict):
        return {k: ("<JWT>" if k == "token" else redact(v)) for k, v in value.items()}
    if isinstance(value, list):
        return [redact(v) for v in value]
    return value


def call(key, method, path, body=None, raw=None, role=None, setup=False, header=None):
    headers = {"Accept": "application/json"}
    data = None
    if raw is not None:
        data = raw.encode("utf-8")
        headers["Content-Type"] = "application/json"
    elif body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if role is not None:
        headers["Authorization"] = "Bearer " + tokens[role]
    if header is not None:
        headers["Authorization"] = header
    request = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            status = response.status
            content_type = response.headers.get("Content-Type", "")
            text = response.read().decode("utf-8")
    except urllib.error.HTTPError as error:
        status = error.code
        content_type = error.headers.get("Content-Type", "")
        text = error.read().decode("utf-8")
    parsed = None
    try:
        parsed = json.loads(text)
    except ValueError:
        parsed = None
    record = {
        "key": key,
        "method": method,
        "path": path,
        "role": role,
        "setup": setup,
        "request_body": raw if raw is not None else body,
        "status": status,
        "content_type": content_type,
    }
    if parsed is not None and content_type.startswith("application/json"):
        record["response_json"] = redact(parsed)
    else:
        record["response_text"] = text
    records.append(record)
    print("%-34s %s %s" % (key, status, path))
    return parsed, status


def main():
    suffix = str(int(time.time()))
    employer = {"email": "docs-employer@example.com", "password": "StrongPass123", "phone": "+79990000000", "role": "employer"}
    applicant = {"email": "docs-applicant@example.com", "password": "StrongPass123", "phone": "+79991112233", "role": "applicant"}

    call("setup_register_employer", "POST", "/api/v1/auth/register", employer, setup=True)
    call("setup_register_applicant", "POST", "/api/v1/auth/register", applicant, setup=True)

    parsed, _ = call("login_200", "POST", "/api/v1/auth/login", {"email": employer["email"], "password": employer["password"]})
    tokens["employer"] = parsed["token"]
    parsed, _ = call("setup_login_applicant", "POST", "/api/v1/auth/login", {"email": applicant["email"], "password": applicant["password"]}, setup=True)
    tokens["applicant"] = parsed["token"]

    fresh = {"email": "docs-new-%s@example.com" % suffix, "password": "StrongPass123", "phone": "+79993334455", "role": "applicant"}
    call("register_201", "POST", "/api/v1/auth/register", fresh)
    call("register_409", "POST", "/api/v1/auth/register", fresh)
    call("register_400_role", "POST", "/api/v1/auth/register", {"email": "x-%s@example.com" % suffix, "password": "StrongPass123", "role": "admin"})
    call("register_400_body", "POST", "/api/v1/auth/register", raw="{")
    call("login_401", "POST", "/api/v1/auth/login", {"email": employer["email"], "password": "wrong-password"})
    call("login_400", "POST", "/api/v1/auth/login", raw="{")

    categories, _ = call("categories_200", "GET", "/api/v1/categories")
    category_id = categories[0]["id"] if categories else 1

    vacancy_body = {
        "category_id": category_id,
        "title": "Backend-разработчик (Go)",
        "description": "Разработка REST API сервиса поиска работы",
        "requirements": "Go, PostgreSQL, Docker",
        "working_conditions": "Гибрид, ДМС",
        "salary_min": 200000,
        "salary_max": 300000,
        "experience_required": 3,
        "city": "Санкт-Петербург",
        "address": "Кронверкский пр., 49",
    }
    vacancy, _ = call("vacancies_create_201", "POST", "/api/v1/vacancies", vacancy_body, role="employer")
    vacancy_id = vacancy["id"]
    call("vacancies_create_400", "POST", "/api/v1/vacancies", {"category_id": category_id}, role="employer")
    call("vacancies_create_401", "POST", "/api/v1/vacancies", vacancy_body)
    call("vacancies_create_403", "POST", "/api/v1/vacancies", vacancy_body, role="applicant")
    call("vacancies_list_200", "GET", "/api/v1/vacancies?limit=5&offset=0")
    call("vacancies_get_200", "GET", "/api/v1/vacancies/%d" % vacancy_id)
    call("vacancies_get_400", "GET", "/api/v1/vacancies/abc")
    call("vacancies_get_404", "GET", "/api/v1/vacancies/999999")

    resume_body = {
        "desired_position": "Go-разработчик",
        "expected_salary": 250000,
        "experience": 3,
        "about": "Пишу backend-сервисы на Go и PostgreSQL",
    }
    resume, _ = call("resumes_create_201", "POST", "/api/v1/resumes", resume_body, role="applicant")
    resume_id = resume["id"]
    call("resumes_create_400", "POST", "/api/v1/resumes", {"about": "без должности"}, role="applicant")
    call("resumes_create_401", "POST", "/api/v1/resumes", resume_body)
    call("resumes_create_403", "POST", "/api/v1/resumes", resume_body, role="employer")
    call("resumes_list_200", "GET", "/api/v1/resumes?limit=5&offset=0")
    call("resumes_get_200", "GET", "/api/v1/resumes/%d" % resume_id)
    call("resumes_get_400", "GET", "/api/v1/resumes/abc")
    call("resumes_get_404", "GET", "/api/v1/resumes/999999")

    application_body = {"vacancy_id": vacancy_id, "resume_id": resume_id}
    application, _ = call("applications_create_201", "POST", "/api/v1/applications", application_body, role="applicant")
    application_id = application["id"]
    call("applications_create_duplicate", "POST", "/api/v1/applications", application_body, role="applicant")
    call("applications_create_401", "POST", "/api/v1/applications", application_body)
    call("applications_create_403", "POST", "/api/v1/applications", application_body, role="employer")
    call("applications_list_200", "GET", "/api/v1/applications", role="applicant")
    call("employer_applications_200", "GET", "/api/v1/employer/applications", role="employer")
    call("applications_status_200", "PATCH", "/api/v1/applications/%d/status" % application_id, {"status": "accepted"}, role="employer")
    call("applications_status_401", "PATCH", "/api/v1/applications/%d/status" % application_id, {"status": "accepted"})

    call("profile_200", "GET", "/api/v1/profile", role="applicant")
    call("profile_401", "GET", "/api/v1/profile")
    call("profile_401_bad_format", "GET", "/api/v1/profile", header="Token abc")
    call("profile_401_bad_token", "GET", "/api/v1/profile", header="Bearer invalid.token.value")
    call("vacancies_create_400_body", "POST", "/api/v1/vacancies", raw="{", role="employer")
    call("resumes_create_400_body", "POST", "/api/v1/resumes", raw="{", role="applicant")
    call("applications_create_400_body", "POST", "/api/v1/applications", raw="{", role="applicant")
    call("applications_create_missing_vacancy", "POST", "/api/v1/applications", {"vacancy_id": 999999, "resume_id": resume_id}, role="applicant")

    with open(OUT, "w", encoding="utf-8") as handle:
        json.dump({"base": BASE, "records": records}, handle, ensure_ascii=False, indent=2)
    print("saved %d records to %s" % (len(records), OUT))


main()
