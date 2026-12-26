import { Prisma, PrismaClient, TripStatus } from '@prisma/client';
import { CatalogueRepository } from '../repositories/catalogue.repository';
import { EventRepository } from '../repositories/event.repository';
import { TripRepository } from '../repositories/trip.repository';
import {
  AgreementResponse,
  CloseTripResponse,
  CreateTripResponse,
  NextEventResponse,
  TripEventResponse,
  TripSummaryResponse,
} from '../types/api';
import { buildTimelineCsv } from '../utils/csv';
import { ConflictError, NotFoundError } from '../utils/errors';
import { formatDateOnly, formatUtcIso } from '../utils/time';
import { CreateAgreementInput, CreateTripInput } from '../validators/trip.validator';

export class TripService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly tripRepo: TripRepository,
    private readonly catalogueRepo: CatalogueRepository,
    private readonly eventRepo: EventRepository,
  ) {}

  async createTrip(input: CreateTripInput): Promise<CreateTripResponse> {
    const trip = await this.tripRepo.create(this.prisma, {
      origin: input.origin,
      destination: input.destination,
      plannedStart: input.planned_start,
      plannedEnd: input.planned_end,
    });

    return {
      trip_id: trip.id,
      status: 'open',
    };
  }

  async listTrips(): Promise<TripSummaryResponse[]> {
    const [trips, catalogue] = await Promise.all([
      this.tripRepo.findAllWithSummary(this.prisma),
      this.catalogueRepo.findAll(this.prisma),
    ]);
    const requiredCodes = new Set(
      catalogue.filter((entry) => entry.isFixedSequence).map((entry) => entry.code),
    );
    const totalRequired = requiredCodes.size;

    return trips.map((trip) => {
      const distinctRequired = new Set<string>();
      let loadingCount = 0;
      for (const ev of trip.events) {
        if (requiredCodes.has(ev.eventCode)) {
          distinctRequired.add(ev.eventCode);
        }
        if (ev.eventCode === 'loading_completed') {
          loadingCount += 1;
        }
      }

      return {
        trip_id: trip.id,
        origin: trip.origin,
        destination: trip.destination,
        planned_start: trip.plannedStart ? formatUtcIso(trip.plannedStart) : null,
        planned_end: trip.plannedEnd ? formatUtcIso(trip.plannedEnd) : null,
        status: trip.status,
        created_at: formatUtcIso(trip.createdAt),
        closed_at: trip.closedAt ? formatUtcIso(trip.closedAt) : null,
        has_agreement: trip.agreement !== null,
        completed_events: distinctRequired.size,
        total_required_events: totalRequired,
        loading_count: loadingCount,
      };
    });
  }

  async recordAgreement(tripId: number, input: CreateAgreementInput): Promise<AgreementResponse> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const trip = await this.tripRepo.lockByIdForUpdate(tx, tripId);
        if (!trip) {
          throw new NotFoundError(`Trip ${tripId} was not found. Check the trip ID and try again.`);
        }

        if (trip.status === TripStatus.closed) {
          throw new ConflictError(
            `Trip ${tripId} is already closed. An agreement cannot be recorded for a closed trip.`,
          );
        }

        const existingAgreement = await this.tripRepo.findAgreementByTripId(tx, tripId);
        if (existingAgreement) {
          throw new ConflictError(
            `An agreement has already been recorded for trip ${tripId}. It cannot be replaced.`,
          );
        }

        const agreement = await this.tripRepo.createAgreement(tx, {
          tripId,
          deliveryDate: input.delivery_date,
          terms: input.terms,
        });

        return {
          trip_id: agreement.tripId,
          delivery_date: formatDateOnly(agreement.deliveryDate),
          terms: agreement.terms,
          recorded_at: formatUtcIso(agreement.recordedAt),
        };
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError(
          `An agreement has already been recorded for trip ${tripId}. It cannot be replaced.`,
        );
      }
      throw error;
    }
  }

  async listTripEvents(tripId: number): Promise<TripEventResponse[]> {
    const trip = await this.tripRepo.findById(this.prisma, tripId);
    if (!trip) {
      throw new NotFoundError(`Trip ${tripId} was not found. Check the trip ID and try again.`);
    }

    const events = await this.eventRepo.findAllByTripId(this.prisma, tripId);
    return events.map((event) => ({
      event_id: event.id,
      event_code: event.eventCode,
      event_name: event.catalogue.name,
      sequence_order: event.catalogue.sequenceOrder,
      occurred_at: formatUtcIso(event.occurredAt),
      recorded_at: formatUtcIso(event.recordedAt),
      recorded_by: event.recordedBy,
      attributes:
        event.attributes && typeof event.attributes === 'object' && !Array.isArray(event.attributes)
          ? (event.attributes as Record<string, unknown>)
          : null,
      occurrence_id: event.occurrenceId,
      request_id: event.requestId,
    }));
  }

  async getNextEvent(tripId: number): Promise<NextEventResponse> {
    const trip = await this.tripRepo.findById(this.prisma, tripId);
    if (!trip) {
      throw new NotFoundError(`Trip ${tripId} was not found. Check the trip ID and try again.`);
    }

    if (trip.status === TripStatus.closed) {
      return { next: null };
    }

    const [catalogueEntries, recordedCodes] = await Promise.all([
      this.catalogueRepo.findAll(this.prisma),
      this.eventRepo.findDistinctEventCodesByTripId(this.prisma, tripId),
    ]);

    const nextEntry = catalogueEntries.find((entry) => !recordedCodes.has(entry.code));
    if (!nextEntry) {
      return { next: null };
    }

    return {
      next: {
        code: nextEntry.code,
        name: nextEntry.name,
      },
    };
  }

  async exportTimelineCsv(tripId: number): Promise<string> {
    const trip = await this.tripRepo.findById(this.prisma, tripId);
    if (!trip) {
      throw new NotFoundError(`Trip ${tripId} was not found. Check the trip ID and try again.`);
    }

    const events = await this.eventRepo.findAllByTripId(this.prisma, tripId);
    return buildTimelineCsv(
      events.map((event, index) => ({
        rowNumber: index + 1,
        eventName: event.catalogue.name,
        occurredAt: event.occurredAt,
        recordedAt: event.recordedAt,
        recordedBy: event.recordedBy,
      })),
    );
  }

  async closeTrip(tripId: number): Promise<CloseTripResponse> {
    return this.prisma.$transaction(async (tx) => {
      const trip = await this.tripRepo.lockByIdForUpdate(tx, tripId);
      if (!trip) {
        throw new NotFoundError(`Trip ${tripId} was not found. Check the trip ID and try again.`);
      }

      if (trip.status === TripStatus.closed) {
        throw new ConflictError(
          `Trip ${tripId} is already closed. Closed trips cannot be closed again.`,
        );
      }

      const [catalogueEntries, recordedCodes] = await Promise.all([
        this.catalogueRepo.findAll(tx),
        this.eventRepo.findDistinctEventCodesByTripId(tx, tripId),
      ]);

      const requiredEvents = catalogueEntries.filter((entry) => entry.isFixedSequence);
      const missingEvents = requiredEvents.filter((entry) => !recordedCodes.has(entry.code));

      if (missingEvents.length > 0) {
        const missingNames = missingEvents.map((entry) => entry.name).join(', ');
        throw new ConflictError(
          `Trip ${tripId} cannot be closed yet. Record these missing events first: ${missingNames}.`,
        );
      }

      const closed = await this.tripRepo.markClosed(tx, tripId, new Date());
      return {
        trip_id: closed.id,
        status: 'closed',
        closed_at: formatUtcIso(closed.closedAt ?? new Date()),
      };
    });
  }
}
