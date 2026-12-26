import { computeEventPayloadHash } from '../../src/utils/hash';

describe('hash utilities', () => {
  it('produces the same hash regardless of attribute key ordering', () => {
    const h1 = computeEventPayloadHash({
      tripId: 1,
      eventCode: 'vehicle_assigned',
      occurredAtUtc: '2026-12-21T05:00:00Z',
      attributes: { vehicle_no: 'MH-12-AB-1234', note: 'express' },
      occurrenceId: null,
    });
    const h2 = computeEventPayloadHash({
      tripId: 1,
      eventCode: 'vehicle_assigned',
      occurredAtUtc: '2026-12-21T05:00:00Z',
      attributes: { note: 'express', vehicle_no: 'MH-12-AB-1234' },
      occurrenceId: null,
    });
    expect(h1).toBe(h2);
  });

  it('produces different hashes when payload values differ', () => {
    const base = computeEventPayloadHash({
      tripId: 1,
      eventCode: 'loading_completed',
      occurredAtUtc: '2026-12-21T05:00:00Z',
      attributes: { quantity: 10 },
      occurrenceId: 'load-1',
    });
    const diffQty = computeEventPayloadHash({
      tripId: 1,
      eventCode: 'loading_completed',
      occurredAtUtc: '2026-12-21T05:00:00Z',
      attributes: { quantity: 11 },
      occurrenceId: 'load-1',
    });
    const diffTrip = computeEventPayloadHash({
      tripId: 2,
      eventCode: 'loading_completed',
      occurredAtUtc: '2026-12-21T05:00:00Z',
      attributes: { quantity: 10 },
      occurrenceId: 'load-1',
    });

    expect(base).not.toBe(diffQty);
    expect(base).not.toBe(diffTrip);
  });
});
