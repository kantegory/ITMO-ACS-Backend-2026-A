/**
 * Хелперы авторизации для сценариев.
 *
 * Регистрация и логин вынесены отдельно, потому что это самые «дорогие»
 * операции приложения: bcrypt с cost 10 тратит десятки миллисекунд CPU на
 * каждый запрос. Именно поэтому они измеряются отдельным классом `auth`.
 */
import { USER_PASSWORD } from './config.js';
import { call } from './http.js';

/** Зарегистрировать пользователя. Ожидается 201. */
export function register(username, password = USER_PASSWORD) {
    return call({
        name: 'register',
        kind: 'auth',
        method: 'POST',
        path: '/auth/register',
        body: {
            username,
            password,
            firstName: 'Нагрузка',
            lastName: 'Тестовая',
        },
        expected: 201,
    });
}

/** Войти и вернуть JWT. Ожидается 200. */
export function login(username, password = USER_PASSWORD) {
    const response = call({
        name: 'login',
        kind: 'auth',
        method: 'POST',
        path: '/auth/login',
        body: { username, password },
        expected: 200,
    });
    return response.json('jwtToken');
}
