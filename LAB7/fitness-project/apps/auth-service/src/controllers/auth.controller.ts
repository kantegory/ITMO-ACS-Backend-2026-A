import { Router } from 'express';
import { validateDto } from '@fitness/common';
import { RegisterDto } from '../dto/register.dto';
import { LoginDto } from '../dto/login.dto';
import { AuthService } from '../services/auth.service';

export function authRouter(): Router {
  const router = Router();
  const service = new AuthService();

  router.post('/auth/register', async (req, res, next) => {
    try {
      const dto = await validateDto(RegisterDto, req.body);
      const result = await service.register(dto);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const dto = await validateDto(LoginDto, req.body);
      const result = await service.login(dto);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
