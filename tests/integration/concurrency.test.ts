import { PrismaClient } from '@prisma/client';
import { Express } from 'express';
import request from 'supertest';
import {
  buildTestApp,
  createOpenTrip,
  createTestPrisma,
  minutesAgoIso,
  recordEventsThrough,
  resetDatabase,
} from './helpers';

describe('Concurrency and transaction safety (integration)', () => {
  let prisma: PrismaClient;
  let app: Express;

  beforeAll(async () => {
    prisma = createTestPrisma();
    await prisma.$connect();
    app = buildTestApp(prisma);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('handles concurrent identical request_id retries without creating duplicates', async () => {
    const tripId = await createOpenTrip(app);
    const ts = minutesAgoIso(10);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app).post(`/trips/${tripId}/events`).send({
          event_code: 'demand_entry_recorded',
          occurred_at: ts,
          request_id: 'concurrent-idem-1',
        }),
      ),
    );

    expect(responses.every((res) => res.status === 201)).toBe(true);
    const ids = new Set(responses.map((res) => res.body.event_id as number));
    expect(ids.size).toBe(1);
    expect(await prisma.tripEvent.count({ where: { tripId } })).toBe(1);
  });

  it('allows only one winner when the same non-repeatable event is submitted concurrently', async () => {
    const tripId = await createOpenTrip(app);
    const ts = minutesAgoIso(10);

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        request(app)
          .post(`/trips/${tripId}/events`)
          .send({
            event_code: 'demand_entry_recorded',
            occurred_at: ts,
            request_id: `concurrent-dup-${idx}`,
          }),
      ),
    );

    const created = responses.filter((res) => res.status === 201);
    const conflicts = responses.filter((res) => res.status === 409);

    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(4);
    expect(await prisma.tripEvent.count({ where: { tripId } })).toBe(1);
  });

  it('never violates event ordering when step 1 and step 2 race', async () => {
    const tripId = await createOpenTrip(app);
    const ts = minutesAgoIso(10);

    await Promise.all([
      request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'shipment_id_generated', occurred_at: ts }),
      request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded', occurred_at: ts }),
    ]);

    const events = await prisma.tripEvent.findMany({ where: { tripId } });
    const codes = new Set(events.map((e) => e.eventCode));
    if (codes.has('shipment_id_generated')) {
      expect(codes.has('demand_entry_recorded')).toBe(true);
    }
    expect(codes.has('demand_entry_recorded')).toBe(true);
  });

  it('allows only one trip to claim the same gate_register_no concurrently', async () => {
    const tripA = await createOpenTrip(app);
    const tripB = await createOpenTrip(app);
    await recordEventsThrough(app, tripA, 5);
    await recordEventsThrough(app, tripB, 5);

    const ts = minutesAgoIso(10);
    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/trips/${tripA}/events`)
        .send({
          event_code: 'gate_entry_recorded',
          occurred_at: ts,
          attributes: { gate_register_no: 'GR-RACE-001' },
        }),
      request(app)
        .post(`/trips/${tripB}/events`)
        .send({
          event_code: 'gate_entry_recorded',
          occurred_at: ts,
          attributes: { gate_register_no: 'GR-RACE-001' },
        }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
  });

  it('allows only one trip to claim the same request_id concurrently', async () => {
    const tripA = await createOpenTrip(app);
    const tripB = await createOpenTrip(app);
    const ts = minutesAgoIso(10);

    const [resA, resB] = await Promise.all([
      request(app).post(`/trips/${tripA}/events`).send({
        event_code: 'demand_entry_recorded',
        occurred_at: ts,
        request_id: 'cross-trip-race-id',
      }),
      request(app).post(`/trips/${tripB}/events`).send({
        event_code: 'demand_entry_recorded',
        occurred_at: ts,
        request_id: 'cross-trip-race-id',
      }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
  });

  it('allows concurrent loading_completed events with distinct occurrence IDs', async () => {
    const tripId = await createOpenTrip(app);
    await recordEventsThrough(app, tripId, 6);
    const ts = minutesAgoIso(10);

    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'loading_completed',
          occurred_at: ts,
          occurrence_id: 'load-c-1',
          attributes: { quantity: 10 },
        }),
      request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'loading_completed',
          occurred_at: ts,
          occurrence_id: 'load-c-2',
          attributes: { quantity: 20 },
        }),
    ]);

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(
      await prisma.tripEvent.count({
        where: { tripId, eventCode: 'loading_completed' },
      }),
    ).toBe(2);
  });

  it('serializes concurrent trip close requests safely', async () => {
    const tripId = await createOpenTrip(app);
    await recordEventsThrough(app, tripId, 7);

    const [res1, res2] = await Promise.all([
      request(app).post(`/trips/${tripId}/close`),
      request(app).post(`/trips/${tripId}/close`),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
  });
});
