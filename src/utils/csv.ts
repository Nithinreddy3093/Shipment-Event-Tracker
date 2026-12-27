import { formatIstTimestamp } from './time';

export interface TimelineCsvRow {
  rowNumber: number;
  eventName: string;
  occurredAt: Date;
  recordedAt: Date;
  recordedBy: string;
}

const CSV_HEADERS = ['#', 'Event', 'Occurred At', 'Recorded At', 'Recorded By'] as const;
const FORMULA_PREFIXES = new Set(['=', '+', '-', '@', '\t', '\r']);

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) for string values by prefixing dangerous
 * leading characters with a single quote.
 */
function neutralizeFormula(value: string): string {
  if (value.length > 0 && FORMULA_PREFIXES.has(value[0]!)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Escapes a single CSV field according to RFC 4180 and guards string fields against spreadsheet
 * formula injection.
 */
export function escapeCsvField(value: string | number): string {
  const str = typeof value === 'number' ? String(value) : neutralizeFormula(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildTimelineCsv(rows: TimelineCsvRow[]): string {
  const lines: string[] = [CSV_HEADERS.map(escapeCsvField).join(',')];

  for (const row of rows) {
    const fields = [
      row.rowNumber,
      row.eventName,
      formatIstTimestamp(row.occurredAt),
      formatIstTimestamp(row.recordedAt),
      row.recordedBy,
    ];
    lines.push(fields.map(escapeCsvField).join(','));
  }

  return `${lines.join('\n')}\n`;
}
