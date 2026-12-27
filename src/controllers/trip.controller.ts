import { NextFunction, Request, Response } from 'express';
import { EventService } from '../services/event.service';
import { TripService } from '../services/trip.service';
import {
  CreateAgreementInput,
  CreateTripInput,
  RecordEventInput,
} from '../validators/trip.validator';

function stripControlCharacters(value: string): string {
  return Array.from(value)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('');
}

function resolveRecordedBy(req: Request): string {
  const header = req.header('X-Recorded-By');
  if (!header) {
    return 'system';
  }
  const cleaned = stripControlCharacters(header).trim();
  if (cleaned.length === 0) {
    return 'system';
  }
  return cleaned.slice(0, 100);
}

export class TripController {
  constructor(
    private readonly tripService: TripService,
    private readonly eventService: EventService,
  ) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.tripService.createTrip(req.body as CreateTripInput);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  };

  list = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.tripService.listTrips();
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  recordAgreement = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tripId = Number(req.params.id);
      const result = await this.tripService.recordAgreement(
        tripId,
        req.body as CreateAgreementInput,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  recordEvent = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tripId = Number(req.params.id);
      const recordedBy = resolveRecordedBy(req);
      const result = await this.eventService.recordEvent(
        tripId,
        req.body as RecordEventInput,
        recordedBy,
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  };

  listEvents = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tripId = Number(req.params.id);
      const result = await this.tripService.listTripEvents(tripId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  getNextEvent = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tripId = Number(req.params.id);
      const result = await this.tripService.getNextEvent(tripId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  exportTimelineCsv = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tripId = Number(req.params.id);
      const csv = await this.tripService.exportTimelineCsv(tripId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="trip-${tripId}-timeline.csv"`);
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  };

  close = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tripId = Number(req.params.id);
      const result = await this.tripService.closeTrip(tripId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}
