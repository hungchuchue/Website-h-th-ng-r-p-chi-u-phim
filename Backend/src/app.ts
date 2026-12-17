import { cinemaEnabled } from './config/cinema';
import { cinemaHealth } from './jobs/cinema.runtime';
import helmet from 'helmet';
import cors from 'cors';
import express from 'express';
import { errorHandler } from './middleware/errorHandler';
import apiRoutes from './routes';
import swaggerUi from 'swagger-ui-express';
import { cinemaOpenApi } from './config/cinema.openapi';
import { swaggerUiOptions } from './config/swagger-servers';
import { logger } from './utils/logger';
import { config } from './config';

const app = express();

// Trust proxy if behind Cloudflare/Nginx (crucial for rate limits)
app.set('trust proxy', 1);

// swagger
const swaggerDocument = cinemaOpenApi(config.env);
const swaggerOptions = { swaggerOptions: swaggerUiOptions };
app.use('/api-docs', swaggerUi.serveFiles(swaggerDocument, swaggerOptions), swaggerUi.setup(swaggerDocument, swaggerOptions));

// Security middlewares
app.use(helmet());
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Device-ID', 'Idempotency-Key', 'X-Correlation-Id', 'ngrok-skip-browser-warning']
}));

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health Check
app.get('/health', async (_req, res) => {
  if (cinemaEnabled()) {
    const health = await cinemaHealth();
    res.status(health.ready ? 200 : 503).json({ status: health.ready ? 'ok' : 'degraded', ...health });
    return;
  }
  res.status(200).json({ status: 'ok', time: new Date().toISOString() });
});

// Global request logging middleware
app.use((req, _res, next) => {
  logger.debug(`[API Request] ${req.method} ${req.path}`);
  next();
});

// Mount all API routes under /api/v1
app.use('/api/v1', apiRoutes);

// Global Error Handler (must be last)
app.use(errorHandler);

export default app;
