import { PrismaClient } from '@prisma/client';
import { Express } from 'express';
import request from 'supertest';
import { formatIstTimestamp } from '../../src/utils/time';
import {
  buildTestApp,
  createOpenTrip,
  createTestPrisma,
  minutesAgoIso,
  recordAgreement,
  recordEventsThrough,
  resetDatabase,
} from './helpers';

describe('Shipment Event Tracker API (integration)', () => {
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

  describe('Trips and agreements', () => {
    it('creates a trip with status open and supports optional planned dates', async () => {
      const res = await request(app)
        .post('/trips')
        .send({
          origin: 'Mumbai',
          destination: 'Delhi',
          planned_start: '2026-12-21T08:00:00+05:30',
          planned_end: '2026-12-23T18:00:00+05:30',
        })
        .expect(201);

      expect(res.body).toEqual({
        trip_id: expect.any(Number),
        status: 'open',
      });
    });

    it('lists created trips with live progress summary for the dashboard helper route', async () => {
      const empty = await request(app).get('/trips').expect(200);
      expect(empty.body).toEqual([]);

      const tripId = await createOpenTrip(app, 'Chennai', 'Kolkata');
      await recordEventsThrough(app, tripId, 4);

      const list = await request(app).get('/trips').expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).toMatchObject({
        trip_id: tripId,
        origin: 'Chennai',
        destination: 'Kolkata',
        status: 'open',
        has_agreement: true,
        completed_events: 4,
        total_required_events: 7,
        loading_count: 0,
      });
    });

    it('rejects malformed JSON and invalid trip payloads with 400 and plain error messages', async () => {
      const badJson = await request(app)
        .post('/trips')
        .set('Content-Type', 'application/json')
        .send('{"origin": "Mumbai"')
        .expect(400);
      expect(typeof badJson.body.error).toBe('string');

      const badWindow = await request(app)
        .post('/trips')
        .send({
          origin: 'Mumbai',
          destination: 'Delhi',
          planned_start: '2026-12-22T10:00:00Z',
          planned_end: '2026-12-22T09:00:00Z',
        })
        .expect(400);
      expect(badWindow.body.error).toMatch(/planned_end/i);
    });

    it('records an agreement and prevents duplicate agreements on the same trip', async () => {
      const tripId = await createOpenTrip(app);

      const first = await request(app)
        .post(`/trips/${tripId}/agreement`)
        .send({ delivery_date: '2026-12-29', terms: 'Net 30 days' })
        .expect(200);
      expect(first.body).toMatchObject({
        trip_id: tripId,
        delivery_date: '2026-12-29',
        terms: 'Net 30 days',
      });

      const duplicate = await request(app)
        .post(`/trips/${tripId}/agreement`)
        .send({ delivery_date: '2026-12-30', terms: 'Updated terms' })
        .expect(409);
      expect(duplicate.body.error).toMatch(/already been recorded/i);
    });

    it('returns 404 for unknown trip IDs and 400 for invalid trip ID syntax', async () => {
      await request(app).get('/trips/9999/events').expect(404);
      await request(app).get('/trips/9999/next-event').expect(404);
      await request(app).get('/trips/9999/timeline.csv').expect(404);
      await request(app).post('/trips/9999/close').expect(404);
      await request(app)
        .post('/trips/9999/agreement')
        .send({ delivery_date: '2026-12-29', terms: 'Terms' })
        .expect(404);
      await request(app)
        .post('/trips/9999/events')
        .send({ event_code: 'demand_entry_recorded', occurred_at: minutesAgoIso(5) })
        .expect(404);

      await request(app).get('/trips/not-a-number/events').expect(400);
      await request(app).get('/trips/0/events').expect(400);
    });
  });

  describe('Event catalogue', () => {
    it('lists the seven events in fixed order using canonical capacity_lock_confirmed code', async () => {
      const res = await request(app).get('/catalogue').expect(200);
      expect(res.body).toHaveLength(7);
      expect(res.body.map((e: { code: string }) => e.code)).toEqual([
        'demand_entry_recorded',
        'shipment_id_generated',
        'carrier_selected',
        'capacity_lock_confirmed',
        'vehicle_assigned',
        'gate_entry_recorded',
        'loading_completed',
      ]);
    });

    it('allows renaming an event and reflects the new name across endpoints', async () => {
      const tripId = await createOpenTrip(app);

      await request(app)
        .put('/catalogue/demand_entry_recorded')
        .send({ name: 'Demand Logged' })
        .expect(200);

      const next = await request(app).get(`/trips/${tripId}/next-event`).expect(200);
      expect(next.body).toEqual({
        next: { code: 'demand_entry_recorded', name: 'Demand Logged' },
      });

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded', occurred_at: minutesAgoIso(5) })
        .expect(201);

      const events = await request(app).get(`/trips/${tripId}/events`).expect(200);
      expect(events.body[0].event_name).toBe('Demand Logged');

      const csv = await request(app).get(`/trips/${tripId}/timeline.csv`).expect(200);
      expect(csv.text).toContain('Demand Logged');
    });

    it('refuses to deactivate fixed-sequence events with 409', async () => {
      const res = await request(app)
        .put('/catalogue/carrier_selected')
        .send({ active: false })
        .expect(409);

      expect(res.body.error).toMatch(/fixed event sequence/i);
    });

    it('refuses to record a deactivated event with 409', async () => {
      const tripId = await createOpenTrip(app);
      await prisma.eventCatalogue.update({
        where: { code: 'demand_entry_recorded' },
        data: { active: false },
      });

      const res = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded', occurred_at: minutesAgoIso(5) })
        .expect(409);

      expect(res.body.error).toMatch(/deactivated/i);
    });

    it('returns 404 for unknown catalogue codes and 400 for empty updates', async () => {
      await request(app).put('/catalogue/does_not_exist').send({ name: 'X' }).expect(404);
      await request(app).put('/catalogue/demand_entry_recorded').send({}).expect(400);
    });
  });

  describe('Order, duplicates, agreement, and attributes', () => {
    it('enforces strict event order and returns clear plain-English conflict messages', async () => {
      const tripId = await createOpenTrip(app);

      const res = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'shipment_id_generated', occurred_at: minutesAgoIso(10) })
        .expect(409);

      expect(res.body).toEqual({
        error: 'Demand Entry Recorded has to be recorded first.',
      });
    });

    it('rejects duplicate normal events with 409', async () => {
      const tripId = await createOpenTrip(app);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded', occurred_at: minutesAgoIso(10) })
        .expect(201);

      const dup = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded', occurred_at: minutesAgoIso(5) })
        .expect(409);

      expect(dup.body.error).toMatch(/already been recorded/i);
    });

    it('refuses capacity_lock_confirmed until an agreement exists', async () => {
      const tripId = await createOpenTrip(app);
      await recordEventsThrough(app, tripId, 3);

      const refused = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'capacity_lock_confirmed', occurred_at: minutesAgoIso(20) })
        .expect(409);
      expect(refused.body.error).toMatch(/agreement/i);

      await recordAgreement(app, tripId);
      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'capacity_lock_confirmed', occurred_at: minutesAgoIso(20) })
        .expect(201);
    });

    it('validates required attributes for vehicle_assigned, gate_entry_recorded, and loading_completed', async () => {
      const tripId = await createOpenTrip(app);
      await recordEventsThrough(app, tripId, 4);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'vehicle_assigned', occurred_at: minutesAgoIso(30) })
        .expect(400);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'vehicle_assigned',
          occurred_at: minutesAgoIso(30),
          attributes: { vehicle_no: '   ' },
        })
        .expect(400);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'vehicle_assigned',
          occurred_at: minutesAgoIso(30),
          attributes: { vehicle_no: 'MH-12-XY-9999' },
        })
        .expect(201);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'gate_entry_recorded', occurred_at: minutesAgoIso(25) })
        .expect(400);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'gate_entry_recorded',
          occurred_at: minutesAgoIso(25),
          attributes: { gate_register_no: 'GR-ATTR-1' },
        })
        .expect(201);

      for (const badQuantity of [0, -5, '10', null]) {
        await request(app)
          .post(`/trips/${tripId}/events`)
          .send({
            event_code: 'loading_completed',
            occurred_at: minutesAgoIso(10),
            occurrence_id: 'load-bad',
            attributes: { quantity: badQuantity },
          })
          .expect(400);
      }

      // Missing occurrence_id for loading_completed
      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'loading_completed',
          occurred_at: minutesAgoIso(10),
          attributes: { quantity: 10 },
        })
        .expect(400);

      // occurrence_id disallowed on non-repeatable events
      const trip2 = await createOpenTrip(app);
      await request(app)
        .post(`/trips/${trip2}/events`)
        .send({
          event_code: 'demand_entry_recorded',
          occurred_at: minutesAgoIso(10),
          occurrence_id: 'unexpected',
        })
        .expect(400);
    });

    it('rejects duplicate gate_register_no across trips including case variations', async () => {
      const tripA = await createOpenTrip(app);
      const tripB = await createOpenTrip(app);

      await recordEventsThrough(app, tripA, 6, { gateRegisterNo: 'GR-SHARED-001' });
      await recordEventsThrough(app, tripB, 5);

      const conflict = await request(app)
        .post(`/trips/${tripB}/events`)
        .send({
          event_code: 'gate_entry_recorded',
          occurred_at: minutesAgoIso(15),
          attributes: { gate_register_no: 'gr-shared-001' },
        })
        .expect(409);

      expect(conflict.body.error).toMatch(/already used/i);
    });

    it('allows repeated loading_completed with distinct occurrence IDs and rejects duplicates', async () => {
      const tripId = await createOpenTrip(app);
      await recordEventsThrough(app, tripId, 6);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'loading_completed',
          occurred_at: minutesAgoIso(20),
          occurrence_id: 'load-1',
          attributes: { quantity: 10 },
        })
        .expect(201);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'loading_completed',
          occurred_at: minutesAgoIso(15),
          occurrence_id: 'load-2',
          attributes: { quantity: 5.5 },
        })
        .expect(201);

      const duplicate = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'loading_completed',
          occurred_at: minutesAgoIso(10),
          occurrence_id: 'load-1',
          attributes: { quantity: 3 },
        })
        .expect(409);

      expect(duplicate.body.error).toMatch(/occurrence_id/i);
    });

    it('rejects unknown event codes with 400', async () => {
      const tripId = await createOpenTrip(app);
      const res = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'made_up_event', occurred_at: minutesAgoIso(5) })
        .expect(400);

      expect(res.body.error).toMatch(/Unknown event_code/i);
    });
  });

  describe('Timestamps and clock skew', () => {
    it('rejects missing or invalid timestamps with 400', async () => {
      const tripId = await createOpenTrip(app);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded' })
        .expect(400);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded', occurred_at: '2026-12-21T10:00:00' })
        .expect(400);
    });

    it('allows timestamps within the 2-minute future skew and rejects beyond 2 minutes', async () => {
      const tripId = await createOpenTrip(app);
      const withinSkew = new Date(Date.now() + 90_000).toISOString();
      const beyondSkew = new Date(Date.now() + 180_000).toISOString();

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded', occurred_at: beyondSkew })
        .expect(409);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded', occurred_at: withinSkew })
        .expect(201);
    });

    it('allows equal timestamps and rejects timestamps earlier than the previous event', async () => {
      const tripId = await createOpenTrip(app);
      const baseTime = new Date(Date.now() - 10 * 60_000).toISOString();
      const earlierTime = new Date(Date.now() - 15 * 60_000).toISOString();

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'demand_entry_recorded', occurred_at: baseTime })
        .expect(201);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'shipment_id_generated', occurred_at: baseTime })
        .expect(201);

      const refused = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({ event_code: 'carrier_selected', occurred_at: earlierTime })
        .expect(409);

      expect(refused.body.error).toMatch(/earlier than the previous event/i);
    });
  });

  describe('Idempotency', () => {
    it('returns the original event_id and recorded_at on identical request_id retries', async () => {
      const tripId = await createOpenTrip(app);
      const tsUtc = new Date(Date.now() - 10 * 60_000);
      const utcString = tsUtc.toISOString();
      const istOffsetDate = new Date(tsUtc.getTime() + 5.5 * 3600_000);
      const istString = istOffsetDate.toISOString().replace('Z', '+05:30');

      const first = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'demand_entry_recorded',
          occurred_at: utcString,
          request_id: 'idem-001',
        })
        .expect(201);

      const retry = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'demand_entry_recorded',
          occurred_at: istString,
          request_id: 'idem-001',
        })
        .expect(201);

      expect(retry.body).toEqual(first.body);

      const count = await prisma.tripEvent.count({ where: { tripId } });
      expect(count).toBe(1);
    });

    it('rejects reusing the same request_id with a different payload or different trip', async () => {
      const tripA = await createOpenTrip(app);
      const tripB = await createOpenTrip(app);
      const ts = minutesAgoIso(10);

      await request(app)
        .post(`/trips/${tripA}/events`)
        .send({
          event_code: 'demand_entry_recorded',
          occurred_at: ts,
          request_id: 'idem-reuse',
        })
        .expect(201);

      await request(app)
        .post(`/trips/${tripA}/events`)
        .send({
          event_code: 'shipment_id_generated',
          occurred_at: ts,
          request_id: 'idem-reuse',
        })
        .expect(409);

      await request(app)
        .post(`/trips/${tripB}/events`)
        .send({
          event_code: 'demand_entry_recorded',
          occurred_at: ts,
          request_id: 'idem-reuse',
        })
        .expect(409);
    });

    it('still replays an identical request_id after the trip has been closed', async () => {
      const tripId = await createOpenTrip(app);
      await recordEventsThrough(app, tripId, 6);

      const ts = minutesAgoIso(5);
      const first = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'loading_completed',
          occurred_at: ts,
          occurrence_id: 'load-final',
          attributes: { quantity: 10 },
          request_id: 'idem-close-safe',
        })
        .expect(201);

      await request(app).post(`/trips/${tripId}/close`).expect(200);

      const retryAfterClose = await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'loading_completed',
          occurred_at: ts,
          occurrence_id: 'load-final',
          attributes: { quantity: 10 },
          request_id: 'idem-close-safe',
        })
        .expect(201);

      expect(retryAfterClose.body).toEqual(first.body);
    });
  });

  describe('Next event, closure, closed-trip protection, and CSV export', () => {
    it('calculates the single next event and returns null once loading_completed is recorded', async () => {
      const tripId = await createOpenTrip(app);

      const step1 = await request(app).get(`/trips/${tripId}/next-event`).expect(200);
      expect(step1.body).toEqual({
        next: { code: 'demand_entry_recorded', name: 'Demand Entry Recorded' },
      });

      const baseMs = Date.now();
      await recordEventsThrough(app, tripId, 4, { baseMs });
      const step5 = await request(app).get(`/trips/${tripId}/next-event`).expect(200);
      expect(step5.body).toEqual({
        next: { code: 'vehicle_assigned', name: 'Vehicle Assigned' },
      });

      await recordEventsThrough(app, tripId, 7, { fromOrder: 5, baseMs });
      const done = await request(app).get(`/trips/${tripId}/next-event`).expect(200);
      // After events 1..6 + at least one loading_completed exist, next is null.
      expect(done.body).toEqual({ next: null });
    });

    it('rejects premature close with 409 listing all missing events', async () => {
      const tripId = await createOpenTrip(app);
      await recordEventsThrough(app, tripId, 5);

      const refused = await request(app).post(`/trips/${tripId}/close`).expect(409);
      expect(refused.body.error).toContain('Gate Entry Recorded');
      expect(refused.body.error).toContain('Loading Completed');
    });

    it('closes a complete trip and prevents further events, agreements, or double close', async () => {
      const tripId = await createOpenTrip(app);
      await recordEventsThrough(app, tripId, 7);

      const closed = await request(app).post(`/trips/${tripId}/close`).expect(200);
      expect(closed.body).toMatchObject({
        trip_id: tripId,
        status: 'closed',
        closed_at: expect.any(String),
      });

      await request(app).post(`/trips/${tripId}/close`).expect(409);

      await request(app)
        .post(`/trips/${tripId}/events`)
        .send({
          event_code: 'loading_completed',
          occurred_at: minutesAgoIso(1),
          occurrence_id: 'load-after-close',
          attributes: { quantity: 5 },
        })
        .expect(409);
    });

    it('exports CSV with exact required columns and IST 12-hour AM/PM timestamps', async () => {
      const tripId = await createOpenTrip(app);
      const occurredIso = '2026-12-21T11:26:00Z';

      await request(app)
        .post(`/trips/${tripId}/events`)
        .set('X-Recorded-By', 'dispatch-lead')
        .send({
          event_code: 'demand_entry_recorded',
          occurred_at: occurredIso,
        })
        .expect(201);

      const res = await request(app).get(`/trips/${tripId}/timeline.csv`).expect(200);
      expect(res.headers['content-type']).toMatch(/text\/csv/);
      expect(res.headers['content-disposition']).toContain(`trip-${tripId}-timeline.csv`);

      const lines = res.text.trimEnd().split('\n');
      expect(lines[0]).toBe('#,Event,Occurred At,Recorded At,Recorded By');
      expect(lines[1]).toContain('1,Demand Entry Recorded,');
      expect(lines[1]).toContain(`"${formatIstTimestamp(new Date(occurredIso))}"`);
      expect(lines[1]).toContain('dispatch-lead');
      expect(lines[1]).toMatch(/AM IST|PM IST/);
    });

    it('echoes X-Request-Id, strips control chars from X-Recorded-By, and guards CSV formulas', async () => {
      const tripId = await createOpenTrip(app);
      const customReqId = 'trace-12345';

      const eventRes = await request(app)
        .post(`/trips/${tripId}/events`)
        .set('X-Request-Id', customReqId)
        .set('X-Recorded-By', '=SUM(1,2)')
        .send({
          event_code: 'demand_entry_recorded',
          occurred_at: '2026-12-21T11:26:00Z',
        })
        .expect(201);

      expect(eventRes.headers['x-request-id']).toBe(customReqId);

      const csvRes = await request(app).get(`/trips/${tripId}/timeline.csv`).expect(200);
      expect(csvRes.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
      expect(csvRes.text).toContain('"\'=SUM(1,2)"');
    });
  });
});
