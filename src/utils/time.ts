const ISO_DATETIME_WITH_TZ_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/;

const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

const IST_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const candidate = new Date(Date.UTC(year, month - 1, day));
  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  );
}

/**
 * Strictly parses an ISO-8601 timestamp that includes an explicit timezone offset (`Z` or `±HH:MM`).
 * Rejects date-only strings, naive local times, and rolled-over dates such as 2026-02-30.
 */
export function parseIsoTimestampWithTimezone(value: string): Date | null {
  const trimmed = value.trim();
  const match = ISO_DATETIME_WITH_TZ_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const tz = match[8] ?? '';

  if (!isValidCalendarDate(year, month, day)) {
    return null;
  }
  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  if (tz !== 'Z') {
    const tzHours = Number(tz.slice(1, 3));
    const tzMinutes = Number(tz.slice(4, 6));
    if (tzHours > 23 || tzMinutes > 59) {
      return null;
    }
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

/**
 * Strictly parses a calendar date string in YYYY-MM-DD format into a UTC midnight Date.
 */
export function parseIsoDateOnly(value: string): Date | null {
  const trimmed = value.trim();
  const match = ISO_DATE_ONLY_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (!isValidCalendarDate(year, month, day)) {
    return null;
  }

  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Formats a Date as UTC ISO-8601 without fractional seconds, matching the specification example
 * (e.g. `2026-12-21T05:01:12Z`).
 */
export function formatUtcIso(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Formats a UTC Date as a YYYY-MM-DD string.
 */
export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Formats a Date in India Standard Time (IST, Asia/Kolkata) using 12-hour time with AM/PM.
 * Example: `21 Dec 2026, 04:56 PM IST`.
 */
export function formatIstTimestamp(date: Date): string {
  const parts = IST_FORMATTER.formatToParts(date);
  const byType = new Map<string, string>();
  for (const part of parts) {
    byType.set(part.type, part.value);
  }

  const day = byType.get('day') ?? '';
  const month = byType.get('month') ?? '';
  const year = byType.get('year') ?? '';
  const hour = byType.get('hour') ?? '';
  const minute = byType.get('minute') ?? '';
  const dayPeriod = (byType.get('dayPeriod') ?? '').toUpperCase();

  return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod} IST`;
}

/**
 * Returns true if `occurredAt` is strictly further into the future than `now + maxSkewMinutes`.
 */
export function isBeyondFutureSkew(occurredAt: Date, now: Date, maxSkewMinutes: number): boolean {
  const maxAllowedMs = now.getTime() + maxSkewMinutes * 60_000;
  return occurredAt.getTime() > maxAllowedMs;
}
