"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.httpJson = httpJson;
const http_error_1 = require("../errors/http-error");
async function httpJson(url, init) {
    const response = await fetch(url, {
        ...init,
        headers: {
            'Content-Type': 'application/json',
            ...(init?.headers ?? {}),
        },
    });
    const text = await response.text();
    const body = text ? JSON.parse(text) : undefined;
    if (!response.ok) {
        throw new http_error_1.HttpError(response.status, body?.message ?? response.statusText, body);
    }
    return body;
}
