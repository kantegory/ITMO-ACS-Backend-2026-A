import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent


def build_test(expected_status, capture=None, response_array=False):
    lines = [
        "pm.test('HTTP status is %s', function () {" % expected_status,
        "  pm.response.to.have.status(%s);" % expected_status,
        "});",
        "",
        "pm.test('Response content type is JSON', function () {",
        "  pm.expect(pm.response.headers.get('Content-Type')).to.include('application/json');",
        "});",
        "",
        "pm.test('Response time is below 2000 ms', function () {",
        "  pm.expect(pm.response.responseTime).to.be.below(2000);",
        "});",
    ]

    if response_array:
        lines += [
            "",
            "pm.test('Response body is an array', function () {",
            "  pm.expect(pm.response.json()).to.be.an('array');",
            "});",
        ]

    if capture == "accessToken":
        lines += [
            "",
            "pm.test('Save bearer access token', function () {",
            "  const responseBody = pm.response.json();",
            "  pm.expect(responseBody.accessToken).to.be.a('string').and.not.empty;",
            "  pm.collectionVariables.set('accessToken', responseBody.accessToken);",
            "});",
        ]
    elif capture:
        lines += [
            "",
            "pm.test('Save %s from response', function () {" % capture,
            "  const responseBody = pm.response.json();",
            "  pm.expect(responseBody.id).to.be.a('string').and.not.empty;",
            "  pm.collectionVariables.set('%s', responseBody.id);" % capture,
            "});",
        ]

    return "\n".join(lines)


def request_item(
    name,
    method,
    path,
    expected_status=200,
    body=None,
    capture=None,
    response_array=False,
    headers=None,
    pre_request=None,
):
    request = {
        "method": method,
        "header": headers or [],
        "url": "{{baseUrl}}%s" % path,
    }
    if body is not None:
        request["body"] = {
            "mode": "raw",
            "raw": json.dumps(body, ensure_ascii=False, indent=2),
            "options": {"raw": {"language": "json"}},
        }

    events = []
    if pre_request:
        events.append(
            {
                "listen": "prerequest",
                "script": {"type": "text/javascript", "exec": pre_request.splitlines()},
            }
        )
    events.append(
        {
            "listen": "test",
            "script": {
                "type": "text/javascript",
                "exec": build_test(expected_status, capture, response_array).splitlines(),
            },
        }
    )
    return {"name": name, "event": events, "request": request, "response": []}


JSON_HEADER = [{"key": "Content-Type", "value": "application/json"}]
BEARER_HEADER = [
    {"key": "Authorization", "value": "Bearer {{accessToken}}"},
    {"key": "Content-Type", "value": "application/json"},
]

folders = [
    {
        "name": "1. Auth",
        "item": [
            request_item(
                "Register test account",
                "POST",
                "/auth/register",
                201,
                {
                    "email": "{{testEmail}}",
                    "password": "{{testPassword}}",
                    "displayName": "Postman Test User",
                    "role": "user",
                },
                capture="userId",
                headers=JSON_HEADER,
                pre_request=(
                    "pm.collectionVariables.set('testEmail', "
                    "`fitness-${Date.now()}@example.test`);"
                ),
            ),
            request_item(
                "Login",
                "POST",
                "/auth/login",
                200,
                {"email": "{{testEmail}}", "password": "{{testPassword}}"},
                capture="accessToken",
                headers=JSON_HEADER,
            ),
            request_item(
                "Validate bearer token",
                "POST",
                "/auth/validate",
                200,
                {},
                headers=BEARER_HEADER,
            ),
        ],
    },
    {
        "name": "2. Users",
        "item": [
            request_item("List users", "GET", "/users", response_array=True),
            request_item("Get registered user", "GET", "/users/{{userId}}"),
            request_item(
                "Update profile",
                "PATCH",
                "/users/{{userId}}/profile",
                200,
                {"displayName": "Postman API User", "age": 28, "heightCm": 172},
                headers=JSON_HEADER,
            ),
        ],
    },
    {
        "name": "3. Workouts",
        "item": [
            request_item(
                "Create workout",
                "POST",
                "/workouts",
                201,
                {
                    "title": "Postman Sample Workout",
                    "type": "cardio",
                    "difficultyLevel": "beginner",
                    "description": "Created by the Postman collection",
                    "durationMin": 30,
                    "createdBy": "{{userId}}",
                    "exercises": [
                        {
                            "title": "Warm-up",
                            "targetMuscleGroup": "full body",
                            "equipment": "none",
                            "sets": 1,
                            "reps": 10,
                        }
                    ],
                },
                capture="workoutId",
                headers=JSON_HEADER,
            ),
            request_item("List workouts", "GET", "/workouts", response_array=True),
            request_item("Get created workout", "GET", "/workouts/{{workoutId}}"),
        ],
    },
    {
        "name": "4. User Workouts",
        "item": [
            request_item(
                "Assign workout",
                "POST",
                "/user-workouts/assign",
                201,
                {
                    "userId": "{{userId}}",
                    "workoutId": "{{workoutId}}",
                    "scheduledDate": "2026-12-17",
                },
                capture="userWorkoutId",
                headers=JSON_HEADER,
            ),
            request_item(
                "List user's assigned workouts",
                "GET",
                "/user-workouts?userId={{userId}}",
                response_array=True,
            ),
            request_item(
                "Complete assigned workout",
                "POST",
                "/user-workouts/{{userWorkoutId}}/complete",
                200,
                {
                    "rating": 5,
                    "resultNotes": "Completed from Postman",
                    "completedExercisesCount": 1,
                    "metrics": {"weightKg": 70.5, "heightCm": 172},
                },
                headers=JSON_HEADER,
            ),
        ],
    },
    {
        "name": "5. Progress",
        "item": [
            request_item(
                "Create progress record",
                "POST",
                "/progress",
                201,
                {
                    "userId": "{{userId}}",
                    "date": "2026-12-16",
                    "weightKg": 70.5,
                    "heightCm": 172,
                    "muscleMassKg": 32.1,
                },
                headers=JSON_HEADER,
            ),
            request_item(
                "List user's progress",
                "GET",
                "/progress?userId={{userId}}",
                response_array=True,
            ),
        ],
    },
    {
        "name": "6. Blog",
        "item": [
            request_item(
                "Create blog post",
                "POST",
                "/blog/posts",
                201,
                {
                    "authorId": "{{userId}}",
                    "title": "Postman API example",
                    "content": "Example article created by the Postman collection.",
                    "category": "health",
                },
                capture="postId",
                headers=JSON_HEADER,
            ),
            request_item("List blog posts", "GET", "/blog/posts", response_array=True),
            request_item("Get created blog post", "GET", "/blog/posts/{{postId}}"),
        ],
    },
]

collection = {
    "info": {
        "_postman_id": "f754229b-172e-4e1f-b799-e2b7485cc086",
        "name": "Fitness Platform API — HW9",
        "description": (
            "Requests follow the current Fitness Platform API. Run the collection "
            "in order against a disposable local environment; write operations "
            "create test records."
        ),
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "item": folders,
    "variable": [
        {"key": "baseUrl", "value": "http://192.168.212.132"},
        {"key": "testEmail", "value": ""},
        {"key": "testPassword", "value": "DemoOnly-Change-Me1!"},
        {"key": "userId", "value": ""},
        {"key": "accessToken", "value": ""},
        {"key": "workoutId", "value": ""},
        {"key": "userWorkoutId", "value": ""},
        {"key": "postId", "value": ""},
    ],
}

output_path = ROOT / "Fitness_Platform.postman_collection.json"
output_path.write_text(json.dumps(collection, ensure_ascii=False, indent=2) + "\n")
print("Wrote %s" % output_path)
