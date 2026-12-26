import { Prisma, PrismaClient, Trip, TripAgreement, TripStatus } from '@prisma/client';

type DbClient = PrismaClient | Prisma.TransactionClient;

export interface CreateTripData {
  origin: string;
  destination: string;
  plannedStart?: Date;
  plannedEnd?: Date;
}

export interface CreateAgreementData {
  tripId: number;
  deliveryDate: Date;
  terms: string;
}

export interface TripWithSummaryRow extends Trip {
  agreement: { id: number } | null;
  events: Array<{ eventCode: string }>;
}

export class TripRepository {
  async create(db: DbClient, data: CreateTripData): Promise<Trip> {
    return db.trip.create({
      data: {
        origin: data.origin,
        destination: data.destination,
        plannedStart: data.plannedStart ?? null,
        plannedEnd: data.plannedEnd ?? null,
      },
    });
  }

  async findAllWithSummary(db: DbClient): Promise<TripWithSummaryRow[]> {
    return db.trip.findMany({
      include: {
        agreement: { select: { id: true } },
        events: { select: { eventCode: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async findById(db: DbClient, tripId: number): Promise<Trip | null> {
    return db.trip.findUnique({
      where: { id: tripId },
    });
  }

  /**
   * Acquires a row-level exclusive lock on the trip inside an open transaction so concurrent
   * event submissions, agreement recordings, and closure requests for the same trip serialize.
   */
  async lockByIdForUpdate(
    tx: Prisma.TransactionClient,
    tripId: number,
  ): Promise<{ id: number; status: TripStatus } | null> {
    const rows = await tx.$queryRaw<Array<{ id: number; status: TripStatus }>>`
      SELECT "id", "status"
      FROM "trips"
      WHERE "id" = ${tripId}
      FOR UPDATE
    `;
    return rows[0] ?? null;
  }

  async findAgreementByTripId(db: DbClient, tripId: number): Promise<TripAgreement | null> {
    return db.tripAgreement.findUnique({
      where: { tripId },
    });
  }

  async createAgreement(db: DbClient, data: CreateAgreementData): Promise<TripAgreement> {
    return db.tripAgreement.create({
      data: {
        tripId: data.tripId,
        deliveryDate: data.deliveryDate,
        terms: data.terms,
      },
    });
  }

  async markClosed(db: DbClient, tripId: number, closedAt: Date): Promise<Trip> {
    return db.trip.update({
      where: { id: tripId },
      data: {
        status: TripStatus.closed,
        closedAt,
      },
    });
  }
}
