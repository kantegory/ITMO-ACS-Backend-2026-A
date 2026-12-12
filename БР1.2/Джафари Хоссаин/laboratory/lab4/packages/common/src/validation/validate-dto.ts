import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BadRequestError } from '../errors/http-error';

export async function validateDto<T extends object>(cls: new () => T, data: unknown): Promise<T> {
  const instance = plainToInstance(cls, data);
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length > 0) {
    throw new BadRequestError('Validation failed', errors.map((e) => ({ property: e.property, constraints: e.constraints })));
  }
  return instance;
}
