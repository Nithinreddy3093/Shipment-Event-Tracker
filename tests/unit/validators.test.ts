import { updateCatalogueSchema } from '../../src/validators/catalogue.validator';
import {
  createAgreementSchema,
  createTripSchema,
  recordEventSchema,
  tripIdParamSchema,
} from '../../src/validators/trip.validator';

describe('request validators', () => {
  it('validates positive integer trip IDs', () => {
    expect(tripIdParamSchema.safeParse({ id: '42' }).success).toBe(true);
    expect(tripIdParamSchema.safeParse({ id: '0' }).success).toBe(false);
    expect(tripIdParamSchema.safeParse({ id: '-5' }).success).toBe(false);
    expect(tripIdParamSchema.safeParse({ id: '12abc' }).success).toBe(false);
    expect(tripIdParamSchema.safeParse({ id: '1.5' }).success).toBe(false);
  });

  it('validates trip creation payload and planned window ordering', () => {
    expect(
      createTripSchema.safeParse({
        origin: 'Mumbai',
        destination: 'Pune',
        planned_start: '2026-12-21T08:00:00Z',
        planned_end: '2026-12-21T08:00:00Z',
      }).success,
    ).toBe(true);

    expect(
      createTripSchema.safeParse({
        origin: 'Mumbai',
        destination: 'Pune',
        planned_start: '2026-12-21T10:00:00Z',
        planned_end: '2026-12-21T09:00:00Z',
      }).success,
    ).toBe(false);

    expect(createTripSchema.safeParse({ origin: '   ', destination: 'Pune' }).success).toBe(false);
  });

  it('validates agreement payload', () => {
    expect(
      createAgreementSchema.safeParse({ delivery_date: '2026-12-25', terms: 'Net 30' }).success,
    ).toBe(true);
    expect(
      createAgreementSchema.safeParse({ delivery_date: '2026-02-30', terms: 'Net 30' }).success,
    ).toBe(false);
  });

  it('validates event recording payload', () => {
    expect(
      recordEventSchema.safeParse({
        event_code: 'demand_entry_recorded',
        occurred_at: '2026-12-21T10:30:00+05:30',
      }).success,
    ).toBe(true);
    expect(
      recordEventSchema.safeParse({
        event_code: 'demand_entry_recorded',
        occurred_at: '2026-12-21T10:30:00',
      }).success,
    ).toBe(false);
  });

  it('requires at least one field in catalogue updates', () => {
    expect(updateCatalogueSchema.safeParse({}).success).toBe(false);
    expect(updateCatalogueSchema.safeParse({ name: 'Renamed Event' }).success).toBe(true);
    expect(updateCatalogueSchema.safeParse({ active: false }).success).toBe(true);
  });
});
