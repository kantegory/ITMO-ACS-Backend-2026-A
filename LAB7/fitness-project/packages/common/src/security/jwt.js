"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signAccessToken = signAccessToken;
exports.verifyAccessToken = verifyAccessToken;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const http_error_1 = require("../errors/http-error");
function signAccessToken(payload, secret, expiresIn) {
    return jsonwebtoken_1.default.sign(payload, secret, { expiresIn });
}
function verifyAccessToken(token, secret) {
    try {
        return jsonwebtoken_1.default.verify(token, secret);
    }
    catch {
        throw new http_error_1.UnauthorizedError('Invalid or expired token');
    }
}
