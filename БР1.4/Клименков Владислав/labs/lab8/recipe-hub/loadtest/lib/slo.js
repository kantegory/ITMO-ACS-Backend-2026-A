/**
 * Целевые показатели и пороги k6.
 *
 * SLO взяты из технического дизайна (docs/cloud/technical-design.md, раздел 1.3):
 *   * p95 чтения  < 300 мс;
 *   * p95 записи  < 600 мс;
 *   * доля ошибок < 1 %.
 *
 * Для авторизации отдельный, более мягкий порог: bcrypt с cost 10 — это
 * десятки миллисекунд CPU на запрос, и на одном ядре физически не уложиться в
 * 300 мс при высокой частоте. Значение 1000 мс — не «норма», а граница, после
 * которой логин начинает мешать остальному трафику.
 *
 * Пороги stress и spike намеренно мягкие: эти профили ищут точку отказа, а не
 * подтверждают SLO.
 */

export const SLO = {
    readP95Ms: 300,
    writeP95Ms: 600,
    authP95Ms: 1000,
    errorRate: 0.01,
    availability: 0.99,
};

const ALL_KINDS = ['read', 'write', 'auth', 'health'];

/** Какие классы операций задействует сценарий. */
export function kindsForScenario(scenario) {
    switch (scenario) {
        case 'read':
            return ['read'];
        case 'write':
            return ['write'];
        case 'auth':
            return ['auth'];
        case 'health':
            return ['health'];
        default:
            // mixed: чтение + запись + авторизация, health в него не входит.
            return ['read', 'write', 'auth'];
    }
}

function sloThresholds(kinds) {
    const thresholds = {};

    if (kinds.includes('read')) {
        thresholds.failed_read = [`rate<${SLO.errorRate}`];
        thresholds.duration_read = [`p(95)<${SLO.readP95Ms}`];
    }
    if (kinds.includes('write')) {
        thresholds.failed_write = [`rate<${SLO.errorRate}`];
        thresholds.duration_write = [`p(95)<${SLO.writeP95Ms}`];
    }
    if (kinds.includes('auth')) {
        thresholds.failed_auth = [`rate<${SLO.errorRate}`];
        thresholds.duration_auth = [`p(95)<${SLO.authP95Ms}`];
    }
    if (kinds.includes('health')) {
        thresholds.failed_health = [`rate<${SLO.errorRate}`];
    }

    thresholds.checks = ['rate>0.99'];
    // Проверка, что генератор действительно создал нагрузку, а не «моргнул».
    thresholds.lt_requests = ['rate>10'];

    return thresholds;
}

export function buildThresholds(profile, scenario) {
    if (profile === 'smoke') {
        return {
            http_req_failed: ['rate<0.02'],
            checks: ['rate>0.98'],
        };
    }

    if (profile === 'stress') {
        return {
            failed_read: ['rate<0.10'],
            duration_read: ['p(95)<2000'],
        };
    }

    if (profile === 'spike') {
        return {
            failed_read: ['rate<0.10'],
            duration_read: ['p(95)<3000'],
        };
    }

    // baseline и soak подтверждают SLO.
    return sloThresholds(kindsForScenario(scenario));
}
