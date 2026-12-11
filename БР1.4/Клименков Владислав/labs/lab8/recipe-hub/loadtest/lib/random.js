/**
 * Небольшие утилиты случайного выбора.
 *
 * Свои, а не из jslib.k6.io: во время прогона скрипт не должен зависеть от
 * доступности CDN, иначе тест падает по причине, не связанной с приложением.
 */

/** Случайное целое в диапазоне [min, max] включительно. */
export function randomInt(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
}

/** Случайный элемент массива. */
export function pick(items) {
    return items[randomInt(0, items.length - 1)];
}

/** Случайный элемент массива или undefined, если массив пуст. */
export function pickOrUndefined(items) {
    return items.length > 0 ? pick(items) : undefined;
}

/**
 * Взвешенный выбор: entries — массив [значение, вес].
 * Возвращает значение, вес которого выпал.
 */
export function weighted(entries) {
    const total = entries.reduce((sum, entry) => sum + entry[1], 0);
    let roll = Math.random() * total;
    for (const [value, weight] of entries) {
        roll -= weight;
        if (roll <= 0) {
            return value;
        }
    }
    return entries[entries.length - 1][0];
}
