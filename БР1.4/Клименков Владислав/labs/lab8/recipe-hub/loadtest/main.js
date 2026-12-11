/**
 * Точка входа k6.
 *
 * Запуск:
 *   k6 run loadtest/main.js                      # smoke + mixed по умолчанию
 *   PROFILE=baseline SCENARIO=read k6 run ...    # профиль и сценарий из env
 *
 * Все сценарии экспортируются по именам, потому что k6 вызывает их через
 * `options.scenarios[].exec`. Набор данных готовится в setup() и передаётся
 * каждому виртуальному пользователю.
 */
import { setup, teardown } from './lib/data.js';
import { buildOptions } from './lib/options.js';

export { read } from './scenarios/read.js';
export { write } from './scenarios/write.js';
export { auth } from './scenarios/auth.js';
export { mixed } from './scenarios/mixed.js';
export { health } from './scenarios/health.js';

export { handleSummary } from './lib/summary.js';

export const options = buildOptions();

export { setup, teardown };

// Не используется: нагрузка задаётся через options.scenarios[].exec.
export default function () {}
