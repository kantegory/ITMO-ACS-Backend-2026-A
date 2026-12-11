/**
 * Профили нагрузки и сборка объекта options для k6.
 *
 * Профиль задаёт не набор запросов, а интенсивность и форму нагрузки:
 *   * smoke    — 1 виртуальный пользователь, проверка работоспособности;
 *   * baseline — постоянная интенсивность, сравнение с SLO;
 *   * stress   — ступенчатый рост до отказа, поиск предела;
 *   * spike    — резкий всплеск, проверка HPA и восстановления;
 *   * soak     — длительная умеренная нагрузка, поиск деградации и утечек.
 */
import { DURATION, PROFILE, SCENARIO, TARGET_RPS } from './config.js';
import { buildThresholds } from './slo.js';

const SCENARIOS = ['read', 'write', 'auth', 'mixed', 'health'];

function smoke() {
    return {
        executor: 'constant-vus',
        vus: 1,
        duration: DURATION || '30s',
    };
}

function baseline() {
    return {
        executor: 'constant-arrival-rate',
        rate: TARGET_RPS,
        timeUnit: '1s',
        duration: DURATION || '5m',
        preAllocatedVUs: Math.max(10, TARGET_RPS),
        maxVUs: Math.max(50, TARGET_RPS * 10),
        gracefulStop: '30s',
    };
}

function stress() {
    const maxRate = Number(__ENV.STRESS_MAX_RATE) || 100;
    return {
        executor: 'ramping-arrival-rate',
        startRate: 5,
        timeUnit: '1s',
        stages: [
            { target: 20, duration: '2m' },
            { target: 50, duration: '3m' },
            { target: maxRate, duration: '3m' },
            { target: 0, duration: '1m' },
        ],
        preAllocatedVUs: 50,
        maxVUs: 300,
        gracefulStop: '30s',
    };
}

function spike() {
    const peakRate = Number(__ENV.SPIKE_RATE) || 80;
    return {
        executor: 'ramping-arrival-rate',
        startRate: 5,
        timeUnit: '1s',
        stages: [
            { target: 5, duration: '30s' },
            { target: peakRate, duration: '10s' },
            { target: peakRate, duration: '1m' },
            { target: 5, duration: '30s' },
        ],
        preAllocatedVUs: 50,
        maxVUs: 300,
        gracefulStop: '30s',
    };
}

function soak() {
    return {
        executor: 'constant-arrival-rate',
        rate: TARGET_RPS,
        timeUnit: '1s',
        duration: DURATION || '15m',
        preAllocatedVUs: Math.max(10, TARGET_RPS),
        maxVUs: Math.max(50, TARGET_RPS * 10),
        gracefulStop: '30s',
    };
}

const PROFILES = { smoke, baseline, stress, spike, soak };

export function buildOptions() {
    const profile = PROFILES[PROFILE] ? PROFILE : 'smoke';
    const scenario = SCENARIOS.includes(SCENARIO) ? SCENARIO : 'mixed';

    return {
        scenarios: {
            [scenario]: {
                exec: scenario,
                ...PROFILES[profile](),
            },
        },
        thresholds: buildThresholds(profile, scenario),
        // Без p(99) в отчёте не будет хвоста распределения.
        summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
        // Теги помогают отличить прогоны в Prometheus/Grafana.
        tags: {
            loadtest: 'recipehub',
            lt_profile: profile,
            lt_scenario: scenario,
        },
        userAgent: 'recipehub-loadtest/1.0',
    };
}
