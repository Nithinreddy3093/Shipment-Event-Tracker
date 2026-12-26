import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { Express } from 'express';
import request from 'supertest';
import { EVENT_CATALOGUE_SEED, seedEventCatalogue } from '../../prisma/seed';
import { createApp } from '../../src/app';

export function createTestPrisma(): PrismaClient {
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'Set TEST_DATABASE_URL or DATABASE_URL to a PostgreSQL connection string before running integration tests.',
    );
  }
  return new PrismaClient({
    datasources: {
      db: { url },
    },
  });
}

export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "trip_events", "trip_agreements", "trips" RESTART IDENTITY CASCADE;',
  );
  // Reset catalogue names and active flags to canonical defaults before each test.
  for (const item of EVENT_CATALOGUE_SEED) {
    await prisma.eventCatalogue.upsert({
      where: { code: item.code },
      update: {
        name: item.name,
        sequenceOrder: item.sequenceOrder,
        active: true,
        isFixedSequence: item.isFixedSequence,
        repeatable: item.repeatable,
        requiresAgreement: item.requiresAgreement,
        requiredAttribute: item.requiredAttribute,
      },
      create: item,
    });
  }
  await seedEventCatalogue(prisma);
}

export function buildTestApp(prisma: PrismaClient): Express {
  return createApp({ prisma, clockSkewMinutes: 2 });
}

export function minutesAgoIso(minutesAgo: number, baseMs = Date.now()): string {
  return new Date(baseMs - minutesAgo * 60_000).toISOString();
}

export async function createOpenTrip(
  app: Express,
  origin = 'Mumbai',
  destination = 'Bengaluru',
): Promise<number> {
  const res = await request(app).post('/trips').send({ origin, destination }).expect(201);
  return (res.body as { trip_id: number }).trip_id;
}

export async function recordAgreement(app: Express, tripId: number): Promise<void> {
  await request(app)
    .post(`/trips/${tripId}/agreement`)
    .send({ delivery_date: '2026-12-30', terms: 'Standard freight terms' })
    .expect(200);
}

export async function recordEventsThrough(
  app: Express,
  tripId: number,
  throughOrder: number,
  options?: {
    fromOrder?: number;
    baseMs?: number;
    gateRegisterNo?: string;
    vehicleNo?: string;
    occurrenceId?: string;
    quantity?: number;
    skipAgreement?: boolean;
  },
): Promise<void> {
  const fromOrder = options?.fromOrder ?? 1;
  const baseMs = options?.baseMs ?? Date.now();
  const sequence: Array<{
    order: number;
    code: string;
    attributes?: Record<string, unknown>;
    occurrence_id?: string;
  }> = [
    { order: 1, code: 'demand_entry_recorded' },
    { order: 2, code: 'shipment_id_generated' },
    { order: 3, code: 'carrier_selected' },
    { order: 4, code: 'capacity_lock_confirmed' },
    {
      order: 5,
      code: 'vehicle_assigned',
      attributes: { vehicle_no: options?.vehicleNo ?? `MH-12-AB-${1000 + tripId}` },
    },
    {
      order: 6,
      code: 'gate_entry_recorded',
      attributes: { gate_register_no: options?.gateRegisterNo ?? `GR-${tripId}-001` },
    },
    {
      order: 7,
      code: 'loading_completed',
      attributes: { quantity: options?.quantity ?? 12.5 },
      occurrence_id: options?.occurrenceId ?? `load-${tripId}-1`,
    },
  ];

  for (const step of sequence) {
    if (step.order < fromOrder) {
      continue;
    }
    if (step.order > throughOrder) {
      break;
    }
    if (step.order === 4 && !options?.skipAgreement) {
      await recordAgreement(app, tripId);
    }
    await request(app)
      .post(`/trips/${tripId}/events`)
      .send({
        event_code: step.code,
        occurred_at: minutesAgoIso(60 - step.order * 5, baseMs),
        ...(step.attributes ? { attributes: step.attributes } : {}),
        ...(step.occurrence_id ? { occurrence_id: step.occurrence_id } : {}),
      })
      .expect(201);
  }
}
