"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authMiddleware = authMiddleware;
const http_error_1 = require("../errors/http-error");
const jwt_1 = require("./jwt");
function authMiddleware(secret) {
    return (req, _res, next) => {
        const header = req.header('Authorization');
        if (!header?.startsWith('Bearer ')) {
            return next(new http_error_1.UnauthorizedError('Unauthorized: no token provided'));
        }
        const token = header.replace('Bearer ', '').trim();
        try {
            req.auth = (0, jwt_1.verifyAccessToken)(token, secret);
            return next();
        }
        catch (error) {
            return next(error);
        }
    };
}
