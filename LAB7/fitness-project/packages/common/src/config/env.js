"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getEnv = getEnv;
exports.getNumberEnv = getNumberEnv;
function getEnv(name, defaultValue) {
    const value = process.env[name] ?? defaultValue;
    if (value === undefined || value === '') {
        throw new Error(`Environment variable ${name} is required`);
    }
    return value;
}
function getNumberEnv(name, defaultValue) {
    const raw = process.env[name];
    if (raw === undefined || raw === '') {
        if (defaultValue === undefined)
            throw new Error(`Environment variable ${name} is required`);
        return defaultValue;
    }
    const parsed = Number(raw);
    if (Number.isNaN(parsed))
        throw new Error(`Environment variable ${name} must be a number`);
    return parsed;
}
