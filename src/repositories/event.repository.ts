import { EventCatalogue, Prisma, PrismaClient, TripEvent } from '@prisma/client';

type DbClient = PrismaClient | Prisma.TransactionClient;

export type TripEventWithCatalogue = TripEvent & {
  catalogue: EventCatalogue;
};

export interface CreateTripEventData {
  tripId: number;
  eventCode: string;
  occurredAt: Date;
  recordedAt: Date;
  recordedBy: string;
  attributes: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput;
  vehicleNo: string | null;
  gateRegisterNo: string | null;
  quantity: Prisma.Decimal | null;
  occurrenceId: string | null;
  requestId: string | null;
  requestPayloadHash: string | null;
}

export class EventRepository {
  async findByRequestId(db: DbClient, requestId: string): Promise<TripEvent | null> {
    return db.tripEvent.findUnique({
      where: { requestId },
    });
  }

  async findAllByTripId(db: DbClient, tripId: number): Promise<TripEventWithCatalogue[]> {
    return db.tripEvent.findMany({
      where: { tripId },
      include: { catalogue: true },
      orderBy: [{ catalogue: { sequenceOrder: 'asc' } }, { occurredAt: 'asc' }, { id: 'asc' }],
    });
  }

  async findLatestByTripId(db: DbClient, tripId: number): Promise<TripEvent | null> {
    return db.tripEvent.findFirst({
      where: { tripId },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    });
  }

  async findDistinctEventCodesByTripId(db: DbClient, tripId: number): Promise<Set<string>> {
    const rows = await db.tripEvent.findMany({
      where: { tripId },
      select: { eventCode: true },
      distinct: ['eventCode'],
    });
    return new Set(rows.map((row) => row.eventCode));
  }

  async existsByTripEventAndOccurrence(
    db: DbClient,
    tripId: number,
    eventCode: string,
    occurrenceId: string,
  ): Promise<boolean> {
    const existing = await db.tripEvent.findFirst({
      where: { tripId, eventCode, occurrenceId },
      select: { id: true },
    });
    return existing !== null;
  }

  async existsByGateRegisterNoCaseInsensitive(
    db: DbClient,
    gateRegisterNo: string,
  ): Promise<boolean> {
    const rows = await db.$queryRaw<Array<{ id: number }>>`
      SELECT "id"
      FROM "trip_events"
      WHERE "gate_register_no" IS NOT NULL
        AND LOWER("gate_register_no") = LOWER(${gateRegisterNo})
      LIMIT 1
    `;
    return rows.length > 0;
  }

  async create(db: DbClient, data: CreateTripEventData): Promise<TripEvent> {
    return db.tripEvent.create({
      data: {
        tripId: data.tripId,
        eventCode: data.eventCode,
        occurredAt: data.occurredAt,
        recordedAt: data.recordedAt,
        recordedBy: data.recordedBy,
        attributes: data.attributes,
        vehicleNo: data.vehicleNo,
        gateRegisterNo: data.gateRegisterNo,
        quantity: data.quantity,
        occurrenceId: data.occurrenceId,
        requestId: data.requestId,
        requestPayloadHash: data.requestPayloadHash,
      },
    });
  }
}
