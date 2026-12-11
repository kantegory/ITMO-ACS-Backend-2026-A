/**
 * Смешанный сценарий — основной профиль для сравнения с SLO.
 *
 * Пропорции близки к реальному профилю сервиса обмена рецептами: подавляющая
 * часть трафика — чтение, около пятой части — запись, и небольшая доля —
 * авторизация. Именно этот сценарий прогоняется в baseline и soak.
 */
import { weighted } from '../lib/random.js';
import { auth } from './auth.js';
import { read } from './read.js';
import { write } from './write.js';

export function mixed(data) {
    const kind = weighted([
        ['read', 70],
        ['write', 20],
        ['auth', 10],
    ]);

    if (kind === 'read') {
        return read(data);
    }
    if (kind === 'write') {
        return write(data);
    }
    return auth(data);
}
