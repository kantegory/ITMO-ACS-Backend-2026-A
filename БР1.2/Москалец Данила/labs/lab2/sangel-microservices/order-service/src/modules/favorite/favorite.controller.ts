import { Response, NextFunction } from 'express';
import { FavoriteService } from './favorite.service';
import { successResponse, errorResponse } from '../../common/dto';
import { AuthRequest } from '../../middleware/auth.middleware';
import { buildPaginatedResponse } from '../../common/pagination';
import { parseIdParam } from '../../utils/parse-id-param';
import axios from 'axios';
import { z } from 'zod';

import { settings } from '../../config/settings';

const favoritesQuery = z.object({
  page: z.coerce.number().int().min(1).max(10000000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

export class FavoriteController {
  private favoriteService: FavoriteService;

  constructor() {
    this.favoriteService = new FavoriteService();
  }

  getMyFavorites = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId!;
      const { page, page_size } = favoritesQuery.parse(req.query);

      const [favorites, total] = await this.favoriteService.findByUser(userId, page, page_size);
      
      const enriched = await Promise.all(favorites.map(async (fav) => {
        let serviceInfo = null;
        try {
          const response = await axios.get(`${settings.companyServiceUrl}/api/v1/services/${fav.service_id}`, { timeout: 5000 });
          serviceInfo = response.data.data;
        } catch (error) {
          // Service not found
        }
        
        return {
          service_id: fav.service_id,
          name: serviceInfo?.name || 'Unknown',
          company: {
            id: serviceInfo?.company_id || 0,
            title: serviceInfo?.company_title || 'Unknown',
          },
          price: serviceInfo?.price || 0,
          final_price: serviceInfo?.final_price || 0,
          avg_rating: serviceInfo?.avg_rating ?? null,
          added_at: fav.created_at,
        };
      }));
      
      res.status(200).json(successResponse(
        buildPaginatedResponse(enriched, total, { page, page_size })
      ));
    } catch (error: any) {
      next(error);
    }
  };

  addToFavorites = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId!;
      const serviceId = parseIdParam(req.params.service_id, 'service_id');
      
      await this.favoriteService.add(userId, serviceId);
      res.status(201).json(successResponse({ message: 'Added to favorites' }));
    } catch (error: any) {
      if (error.message === 'Service not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else if (error.message === 'Service already in favorites') {
        res.status(409).json(errorResponse(409, error.message));
      } else {
        next(error);
      }
    }
  };

  removeFromFavorites = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId!;
      const serviceId = parseIdParam(req.params.service_id, 'service_id');
      
      await this.favoriteService.remove(userId, serviceId);
      res.status(204).send();
    } catch (error: any) {
      if (error.message === 'Favorite not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else {
        next(error);
      }
    }
  };
}