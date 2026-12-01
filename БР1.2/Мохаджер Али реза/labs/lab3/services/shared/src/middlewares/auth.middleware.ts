import jwt, { JwtPayload } from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';

interface JwtPayloadWithUser extends JwtPayload {
    user: { id: number; role?: 'ADMIN' | 'SELLER' | 'CUSTOMER' };
}

export interface RequestWithUser extends Request {
    user: { id: number; role?: 'ADMIN' | 'SELLER' | 'CUSTOMER' };
}

export function createAuthMiddleware(jwtSecret: string) {
    return (request: RequestWithUser, response: Response, next: NextFunction) => {
        const { authorization } = request.headers;

        try {
            if (!authorization) {
                return response
                    .status(401)
                    .send({ message: 'Unauthorized: no token provided' });
            }

            const [, accessToken] = authorization.split(' ');

            if (!accessToken) {
                return response
                    .status(401)
                    .send({ message: 'Unauthorized: no token provided' });
            }

            const { user } = jwt.verify(accessToken, jwtSecret) as JwtPayloadWithUser;
            request.user = user;
            next();
        } catch (error) {
            console.error(error);
            return response
                .status(403)
                .send({ message: 'Forbidden: token is invalid or expired' });
        }
    };
}
