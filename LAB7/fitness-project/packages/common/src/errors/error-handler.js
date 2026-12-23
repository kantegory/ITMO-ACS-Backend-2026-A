"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorHandler = void 0;
const http_error_1 = require("./http-error");
const logger_1 = require("../logger/logger");
const errorHandler = (err, req, res, _next) => {
    if (err instanceof http_error_1.HttpError) {
        return res.status(err.statusCode).json({
            message: err.message,
            details: err.details,
            path: req.path,
        });
    }
    logger_1.logger.error('Unhandled error', { message: err?.message, stack: err?.stack, path: req.path });
    return res.status(500).json({ message: 'Internal server error', path: req.path });
};
exports.errorHandler = errorHandler;
