import {
  formatDateOnly,
  formatIstTimestamp,
  formatUtcIso,
  isBeyondFutureSkew,
  parseIsoDateOnly,
  parseIsoTimestampWithTimezone,
} from '../../src/utils/time';

describe('time utilities', () => {
  describe('parseIsoTimestampWithTimezone', () => {
    it('parses UTC Z timestamps', () => {
      const parsed = parseIsoTimestampWithTimezone('2026-12-21T05:01:12Z');
      expect(parsed?.toISOString()).toBe('2026-12-21T05:01:12.000Z');
    });

    it('parses IST offset timestamps and converts to UTC', () => {
      const parsed = parseIsoTimestampWithTimezone('2026-12-21T10:30:00+05:30');
      expect(parsed?.toISOString()).toBe('2026-12-21T05:00:00.000Z');
    });

    it('parses negative timezone offsets and fractional seconds', () => {
      const parsed = parseIsoTimestampWithTimezone('2026-12-21T05:00:00.250-04:00');
      expect(parsed?.toISOString()).toBe('2026-12-21T09:00:00.250Z');
    });

    it.each([
      '2026-12-21',
      '2026-12-21T10:30:00',
      '2026-02-30T10:00:00Z',
      '2026-12-21T25:00:00Z',
      '2026-12-21T10:30:00+25:00',
      'not-a-timestamp',
      '',
    ])('rejects invalid timestamp %s', (input) => {
      expect(parseIsoTimestampWithTimezone(input)).toBeNull();
    });
  });

  describe('parseIsoDateOnly', () => {
    it('parses valid calendar dates including leap days', () => {
      const d1 = parseIsoDateOnly('2026-12-25');
      expect(d1 && formatDateOnly(d1)).toBe('2026-12-25');

      const leap = parseIsoDateOnly('2024-02-29');
      expect(leap && formatDateOnly(leap)).toBe('2024-02-29');
    });

    it.each(['2025-02-29', '2026-13-01', '2026-12-25T00:00:00Z', '25-12-2026', ''])(
      'rejects invalid date %s',
      (input) => {
        expect(parseIsoDateOnly(input)).toBeNull();
      },
    );
  });

  describe('formatUtcIso', () => {
    it('formats UTC ISO timestamps without milliseconds', () => {
      const date = new Date('2026-12-21T05:01:12.456Z');
      expect(formatUtcIso(date)).toBe('2026-12-21T05:01:12Z');
    });
  });

  describe('formatIstTimestamp', () => {
    it('matches the specification example format', () => {
      // 11:26 UTC == 16:56 IST (04:56 PM IST)
      const date = new Date('2026-12-21T11:26:00Z');
      expect(formatIstTimestamp(date)).toBe('21 Dec 2026, 04:56 PM IST');
    });

    it('handles midnight and noon correctly', () => {
      // 18:30 UTC == 00:00 IST next day
      expect(formatIstTimestamp(new Date('2026-12-21T18:30:00Z'))).toBe(
        '22 Dec 2026, 12:00 AM IST',
      );
      // 06:30 UTC == 12:00 PM IST same day
      expect(formatIstTimestamp(new Date('2026-12-21T06:30:00Z'))).toBe(
        '21 Dec 2026, 12:00 PM IST',
      );
    });

    it('handles UTC to IST day rollover and single-digit days', () => {
      expect(formatIstTimestamp(new Date('2026-01-04T19:00:00Z'))).toBe(
        '05 Jan 2026, 12:30 AM IST',
      );
    });
  });

  describe('isBeyondFutureSkew', () => {
    const now = new Date('2026-12-21T10:00:00.000Z');

    it('allows timestamps within or exactly at the 2-minute skew limit', () => {
      expect(isBeyondFutureSkew(new Date('2026-12-21T10:02:00.000Z'), now, 2)).toBe(false);
      expect(isBeyondFutureSkew(new Date('2026-12-21T09:59:00.000Z'), now, 2)).toBe(false);
    });

    it('rejects timestamps beyond the 2-minute skew limit', () => {
      expect(isBeyondFutureSkew(new Date('2026-12-21T10:02:00.001Z'), now, 2)).toBe(true);
    });
  });
});
