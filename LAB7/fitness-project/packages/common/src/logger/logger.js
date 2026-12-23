"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = void 0;
function write(level, message, meta) {
    const payload = {
        level,
        message,
        timestamp: new Date().toISOString(),
        meta,
    };
    // JSON logs are easier to collect in Docker/Kubernetes.
    console[level === 'debug' ? 'log' : level](JSON.stringify(payload));
}
exports.logger = {
    info: (message, meta) => write('info', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    error: (message, meta) => write('error', message, meta),
    debug: (message, meta) => write('debug', message, meta),
};
