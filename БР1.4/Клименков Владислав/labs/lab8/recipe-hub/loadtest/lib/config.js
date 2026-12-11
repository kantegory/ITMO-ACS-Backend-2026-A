/**
 * Конфигурация нагрузочного теста.
 *
 * Все значения читаются из переменных окружения, чтобы один и тот же набор
 * сценариев работал и против локального docker compose, и против облачного
 * стенда, и в CI. Значения по умолчанию рассчитаны на локальный запуск.
 */

function intEnv(name, fallback) {
    const value = Number(__ENV[name]);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

/** Базовый адрес API (включая префикс /api), без завершающего слэша. */
export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3000/api').replace(/\/+$/, '');

/** Профиль нагрузки: smoke | baseline | stress | spike | soak. */
export const PROFILE = (__ENV.PROFILE || 'smoke').toLowerCase();

/** Сценарий: read | write | auth | mixed | health. */
export const SCENARIO = (__ENV.SCENARIO || 'mixed').toLowerCase();

/**
 * Идентификатор прогона. Попадает в имена пользователей и заголовки рецептов,
 * поэтому повторные прогоны против одной и той же БД не конфликтуют.
 */
export const RUN_ID = __ENV.RUN_ID || `run${Date.now()}`;

/** Учётные данные bootstrap-администратора (нужны только для справочников). */
export const ADMIN_USERNAME = __ENV.ADMIN_USERNAME || 'admin';
export const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || '';

/** Пароль всех создаваемых нагрузочных пользователей. */
export const USER_PASSWORD = __ENV.USER_PASSWORD || 'LoadTest123!';

/** Сколько данных готовить в setup(). */
export const SEED_USERS = intEnv('SEED_USERS', 10);
export const SEED_RECIPES = intEnv('SEED_RECIPES', 30);
export const SEED_COMMENTS = intEnv('SEED_COMMENTS', 2);

/** Целевая интенсивность baseline/soak, запросов в секунду. */
export const TARGET_RPS = intEnv('TARGET_RPS', 20);

/** Переопределение длительности профиля (например, DURATION=1m для отладки). */
export const DURATION = __ENV.DURATION || '';

/** Таймаут одного HTTP-запроса. */
export const TIMEOUT = __ENV.REQUEST_TIMEOUT || '30s';
