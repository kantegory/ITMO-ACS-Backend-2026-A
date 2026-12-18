import http from 'k6/http';
import {check, sleep} from 'k6';
import {Rate} from 'k6/metrics';

// k6 run -e VUS=5 -e DURATION=30s rental-platform-load.js
const BASE_URL = (__ENV.BASE_URL || 'http://82.179.250.71:81').replace(/\/$/, '');
const EMAIL = __ENV.EMAIL || 'testuser@example.com';
const PASSWORD = __ENV.PASSWORD || 'Test1234!';
const VUS = Number(__ENV.VUS || 1);
const DURATION = __ENV.DURATION || '1m';
const THINK_TIME = Number(__ENV.THINK_TIME || 1);

const scenarioErrors = new Rate('scenario_errors');

export const options = {
    scenarios: {
        main_endpoints: {
            executor: 'constant-vus',
            vus: VUS,
            duration: DURATION,
            gracefulStop: '10s',
        },
    },
    thresholds: {
        http_req_failed: ['rate<0.01'],
        http_req_duration: ['p(95)<1000', 'p(99)<2000'],
        scenario_errors: ['rate<0.01'],
    },
};

const jsonHeaders = {'Content-Type': 'application/json'};

function validJson(response) {
    try {
        return response.json();
    } catch (_) {
        return null;
    }
}

// Login happens once per test run, not once per VU.
export function setup() {
    const login = http.post(`${BASE_URL}/auth/api/auth/login`, JSON.stringify({email: EMAIL, password: PASSWORD}), {
        headers: jsonHeaders,
        tags: {name: 'login'},
    });
    const loginData = validJson(login);
    if (!check(login, {'login: status 200': (r) => r.status === 200}) || !loginData || typeof loginData.token !== 'string' || !loginData.token) {
        const responseBody = String(login.body || '').slice(0, 500);
        throw new Error(`Login failed (HTTP ${login.status}); response: ${responseBody || '<empty>'}. Verify BASE_URL, EMAIL and PASSWORD.`);
    }
    return {token: loginData.token};
}

export default function (data) {
    const authHeaders = {...jsonHeaders, Authorization: `Bearer ${data.token}`};
    let failed = false;

    const property = http.post(`${BASE_URL}/property/api/properties`, JSON.stringify({
        title: `k6 test property VU${__VU} iteration${__ITER}`,
        description: 'Property created by k6 load test',
        price_per_month: 65000,
        square: 42,
        type: 'apartment',
        location: {
            address: 'Nevsky Prospekt, 1',
            city: 'Saint Petersburg',
            country: 'Russia',
            latitude: 59.9343,
            longitude: 30.3351
        },
        attributes: {
            floor: 3,
            building_type: 'brick',
            bathrooms_count: 1,
            has_washing_machine: true,
            view_type: 'city',
            has_kitchen: true
        },
    }), {headers: authHeaders, tags: {name: 'create_property'}});
    const propertyOk = check(property, {'create property: status 200 or 201': (r) => [200, 201].includes(r.status)});
    failed = failed || !propertyOk;

    const list = http.get(`${BASE_URL}/property/api/properties`, {tags: {name: 'list_properties'}});
    const listData = validJson(list);
    const listOk = check(list, {'list properties: status 200 and array body': (r) => r.status === 200 && Array.isArray(listData)});
    failed = failed || !listOk;

    const profile = http.get(`${BASE_URL}/auth/api/users/me`, {
        headers: {Authorization: `Bearer ${data.token}`},
        tags: {name: 'get_profile'},
    });
    const profileOk = check(profile, {'profile: status 200': (r) => r.status === 200});
    failed = failed || !profileOk;

    scenarioErrors.add(failed);
    sleep(THINK_TIME);
}
