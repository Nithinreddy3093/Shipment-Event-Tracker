import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { CatalogueController } from './controllers/catalogue.controller';
import { TripController } from './controllers/trip.controller';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { requestLogger } from './middleware/request-logger';
import { CatalogueRepository } from './repositories/catalogue.repository';
import { EventRepository } from './repositories/event.repository';
import { TripRepository } from './repositories/trip.repository';
import { createApiRouter } from './routes';
import { CatalogueService } from './services/catalogue.service';
import { EventService } from './services/event.service';
import { TripService } from './services/trip.service';

export interface AppDependencies {
  prisma: PrismaClient;
  clockSkewMinutes?: number;
  corsOrigins?: string[];
}

function loadOpenApiSpec(): Record<string, unknown> | null {
  const candidates = [
    path.resolve(process.cwd(), 'docs', 'openapi.yaml'),
    path.resolve(__dirname, '..', '..', 'docs', 'openapi.yaml'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const content = fs.readFileSync(candidate, 'utf8');
      return YAML.parse(content) as Record<string, unknown>;
    }
  }
  return null;
}

export function createApp({
  prisma,
  clockSkewMinutes = 2,
  corsOrigins = [],
}: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestLogger);
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins.length > 0 ? corsOrigins : false,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  const tripRepo = new TripRepository();
  const catalogueRepo = new CatalogueRepository();
  const eventRepo = new EventRepository();

  const tripService = new TripService(prisma, tripRepo, catalogueRepo, eventRepo);
  const eventService = new EventService(
    prisma,
    tripRepo,
    catalogueRepo,
    eventRepo,
    clockSkewMinutes,
  );
  const catalogueService = new CatalogueService(prisma, catalogueRepo);

  const tripController = new TripController(tripService, eventService);
  const catalogueController = new CatalogueController(catalogueService);

  const openApiSpec = loadOpenApiSpec();
  if (openApiSpec) {
    app.use(
      '/docs',
      helmet({ contentSecurityPolicy: false }),
      swaggerUi.serve,
      swaggerUi.setup(openApiSpec),
    );
    app.get('/openapi.json', (_req, res) => {
      res.status(200).json(openApiSpec);
    });
  }

  app.use('/', createApiRouter(tripController, catalogueController));

  const dashboardCandidates = [
    path.resolve(process.cwd(), 'dashboard', 'dist'),
    path.resolve(__dirname, '..', '..', '..', 'dashboard', 'dist'),
  ];
  const dashboardDir = dashboardCandidates.find((dir) =>
    fs.existsSync(path.join(dir, 'index.html')),
  );
  if (dashboardDir) {
    app.use('/assets', express.static(path.join(dashboardDir, 'assets')));
    app.get('/', (_req, res) => {
      res.sendFile(path.join(dashboardDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
