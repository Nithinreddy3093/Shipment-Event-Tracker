import { Router } from 'express';
import { CatalogueController } from '../controllers/catalogue.controller';
import { TripController } from '../controllers/trip.controller';
import { createCatalogueRouter } from './catalogue.routes';
import { createTripRouter } from './trip.routes';

export function createApiRouter(
  tripController: TripController,
  catalogueController: CatalogueController,
): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });
  router.use('/trips', createTripRouter(tripController));
  router.use('/catalogue', createCatalogueRouter(catalogueController));

  return router;
}
