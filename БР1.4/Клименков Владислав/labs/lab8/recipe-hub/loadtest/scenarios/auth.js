/**
 * Сценарий «авторизация»: логин, регистрация и чтение профиля.
 *
 * Логин и регистрация — самые дорогие операции приложения: bcrypt с cost 10
 * занимает десятки миллисекунд CPU. На одном ядре это ограничивает частоту
 * примерно 10–15 операциями в секунду, что и должен показать этот сценарий.
 */
import { RUN_ID, USER_PASSWORD } from '../lib/config.js';
import { call } from '../lib/http.js';
import { pick, weighted } from '../lib/random.js';

export function auth(data) {
    const action = weighted([
        ['login', 70],
        ['register', 20],
        ['me', 10],
    ]);

    if (action === 'login') {
        const user = pick(data.users);
        return call({
            name: 'login',
            kind: 'auth',
            method: 'POST',
            path: '/auth/login',
            body: { username: user.username, password: USER_PASSWORD },
            expected: 200,
        });
    }

    if (action === 'register') {
        return call({
            name: 'register',
            kind: 'auth',
            method: 'POST',
            path: '/auth/register',
            body: {
                username: `lt_${RUN_ID}_r${__VU}_${__ITER}`,
                password: USER_PASSWORD,
                firstName: 'Нагрузка',
                lastName: 'Регистрация',
            },
            expected: 201,
        });
    }

    const user = pick(data.users);
    return call({
        name: 'me',
        kind: 'auth',
        method: 'GET',
        path: '/users/me',
        token: user.token,
        expected: 200,
    });
}
