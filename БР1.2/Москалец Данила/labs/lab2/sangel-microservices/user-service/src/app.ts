import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import internalRoutes from './modules/internal/internal.routes';
import authRoutes from './modules/auth/auth.routes';
import userRoutes from './modules/user/user.routes';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';

export const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    service: 'user-service', 
    timestamp: new Date().toISOString() 
  });
});

// API routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1', userRoutes);

app.use('/internal', internalRoutes);

app.use(notFoundHandler);
app.use(errorHandler);