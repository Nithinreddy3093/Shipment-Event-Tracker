import { Router } from 'express';
import { TripController } from '../controllers/trip.controller';
import { validateBody, validateParams } from '../middleware/validate';
import {
  createAgreementSchema,
  createTripSchema,
  recordEventSchema,
  tripIdParamSchema,
} from '../validators/trip.validator';

export function createTripRouter(controller: TripController): Router {
  const router = Router();

  router.get('/', controller.list);
  router.post('/', validateBody(createTripSchema), controller.create);
  router.post(
    '/:id/agreement',
    validateParams(tripIdParamSchema),
    validateBody(createAgreementSchema),
    controller.recordAgreement,
  );
  router.post(
    '/:id/events',
    validateParams(tripIdParamSchema),
    validateBody(recordEventSchema),
    controller.recordEvent,
  );
  router.get('/:id/events', validateParams(tripIdParamSchema), controller.listEvents);
  router.get('/:id/next-event', validateParams(tripIdParamSchema), controller.getNextEvent);
  router.get('/:id/timeline.csv', validateParams(tripIdParamSchema), controller.exportTimelineCsv);
  router.post('/:id/close', validateParams(tripIdParamSchema), controller.close);

  return router;
}
