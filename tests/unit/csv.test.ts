import { buildTimelineCsv, escapeCsvField } from '../../src/utils/csv';

describe('csv utilities', () => {
  it('escapes commas, quotes, and newlines according to RFC 4180', () => {
    expect(escapeCsvField('plain')).toBe('plain');
    expect(escapeCsvField('21 Dec 2026, 04:56 PM IST')).toBe('"21 Dec 2026, 04:56 PM IST"');
    expect(escapeCsvField('Say "Hi"')).toBe('"Say ""Hi"""');
    expect(escapeCsvField('line1\nline2')).toBe('"line1\nline2"');
  });

  it('builds CSV with exact required columns and IST timestamps', () => {
    const csv = buildTimelineCsv([
      {
        rowNumber: 1,
        eventName: 'Demand Entry Recorded',
        occurredAt: new Date('2026-12-21T11:26:00Z'),
        recordedAt: new Date('2026-12-21T11:27:00Z'),
        recordedBy: 'ops, "primary"',
      },
    ]);

    const lines = csv.trimEnd().split('\n');
    expect(lines[0]).toBe('#,Event,Occurred At,Recorded At,Recorded By');
    expect(lines[1]).toBe(
      '1,Demand Entry Recorded,"21 Dec 2026, 04:56 PM IST","21 Dec 2026, 04:57 PM IST","ops, ""primary"""',
    );
  });

  it('returns only the header row when there are no events', () => {
    expect(buildTimelineCsv([])).toBe('#,Event,Occurred At,Recorded At,Recorded By\n');
  });

  it('neutralizes spreadsheet formula injection in string fields', () => {
    expect(escapeCsvField("=cmd|' /C calc'!A0")).toBe("'=cmd|' /C calc'!A0");
    expect(escapeCsvField('+1+1')).toBe("'+1+1");
    expect(escapeCsvField('-2+3')).toBe("'-2+3");
    expect(escapeCsvField('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCsvField('\t=1+1')).toBe("'\t=1+1");
    expect(escapeCsvField(1)).toBe('1');
  });
});
