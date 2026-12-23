"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateDto = validateDto;
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const http_error_1 = require("../errors/http-error");
async function validateDto(cls, data) {
    const instance = (0, class_transformer_1.plainToInstance)(cls, data);
    const errors = await (0, class_validator_1.validate)(instance, { whitelist: true, forbidNonWhitelisted: true });
    if (errors.length > 0) {
        throw new http_error_1.BadRequestError('Validation failed', errors.map((e) => ({ property: e.property, constraints: e.constraints })));
    }
    return instance;
}
