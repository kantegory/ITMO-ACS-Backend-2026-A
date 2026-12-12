import { Router } from 'express';
import { validateDto } from '@fitness/common';
import { CreateUserDto } from '../dto/create-user.dto';
import { UserService } from '../services/user.service';

export function internalUsersRouter(): Router {
  const router = Router();
  const service = new UserService();

  router.post('/internal/users', async (req, res, next) => {
    try {
      const dto = await validateDto(CreateUserDto, req.body);
      const user = await service.create(dto);
      res.status(201).json(user);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
