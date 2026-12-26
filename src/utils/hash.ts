import crypto from 'crypto';

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  const sorted: Record<string, unknown> = {};
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  for (const [key, val] of entries) {
    if (val !== undefined) {
      sorted[key] = canonicalizeValue(val);
    }
  }
  return sorted;
}

export interface EventIdempotencyPayload {
  tripId: number;
  eventCode: string;
  occurredAtUtc: string;
  attributes: Record<string, unknown> | null;
  occurrenceId: string | null;
}

/**
 * Computes a deterministic SHA-256 fingerprint for idempotency payload comparison.
 */
export function computeEventPayloadHash(payload: EventIdempotencyPayload): string {
  const normalized = canonicalizeValue(payload);
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}
