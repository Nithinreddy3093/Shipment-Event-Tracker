import { Router } from 'express';
import { CatalogueController } from '../controllers/catalogue.controller';
import { validateBody, validateParams } from '../middleware/validate';
import { catalogueCodeParamSchema, updateCatalogueSchema } from '../validators/catalogue.validator';

export function createCatalogueRouter(controller: CatalogueController): Router {
  const router = Router();

  router.get('/', controller.list);
  router.put(
    '/:code',
    validateParams(catalogueCodeParamSchema),
    validateBody(updateCatalogueSchema),
    controller.update,
  );

  return router;
}
