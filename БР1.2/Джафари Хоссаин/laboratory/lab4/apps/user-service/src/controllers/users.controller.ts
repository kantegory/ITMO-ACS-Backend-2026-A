import { Router } from 'express';
import { authMiddleware, validateDto } from '@fitness/common';
import { config } from '../config/config';
import { UpdateUserDto } from '../dto/update-user.dto';
import { UpdateProfileDto } from '../dto/update-profile.dto';
import { UserService } from '../services/user.service';

export function usersRouter(): Router {
  const router = Router();
  const service = new UserService();
  const requireAuth = authMiddleware(config.jwtSecret);

  router.get('/users/me', requireAuth, async (req, res, next) => {
    try {
      const user = await service.getById(req.auth!.user.id);
      res.json(user);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/users/me', requireAuth, async (req, res, next) => {
    try {
      const dto = await validateDto(UpdateUserDto, req.body);
      const user = await service.update(req.auth!.user.id, dto);
      res.json(user);
    } catch (error) {
      next(error);
    }
  });

  router.get('/me/profile', requireAuth, async (req, res, next) => {
    try {
      const profile = await service.getProfile(req.auth!.user.id);
      res.json(profile);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/me/profile', requireAuth, async (req, res, next) => {
    try {
      const dto = await validateDto(UpdateProfileDto, req.body);
      const profile = await service.updateProfile(req.auth!.user.id, dto);
      res.json(profile);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
