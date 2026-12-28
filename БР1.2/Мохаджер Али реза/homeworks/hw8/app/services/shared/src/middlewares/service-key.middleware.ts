import { Request, Response, NextFunction } from 'express';

export function createServiceKeyMiddleware(expectedKey: string) {
    return (request: Request, response: Response, next: NextFunction) => {
        const key = request.headers['x-service-key'];
        if (key !== expectedKey) {
            return response.status(403).send({ message: 'Forbidden: invalid service key' });
        }
        next();
    };
}
