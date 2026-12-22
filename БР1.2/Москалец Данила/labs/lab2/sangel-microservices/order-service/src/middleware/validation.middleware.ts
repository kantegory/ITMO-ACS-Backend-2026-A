import { Request, Response, NextFunction } from 'express';
import { ZodObject } from 'zod';

export function validate(schema: ZodObject) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const validated = await schema.parseAsync({ body: req.body, params: req.params, query: req.query });
      req.body = validated.body ?? req.body;
      next();
    } catch (error) {
      next(error);
    }
  };
}
