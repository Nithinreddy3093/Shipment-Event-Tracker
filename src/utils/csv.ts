import { formatIstTimestamp } from './time';

export interface TimelineCsvRow {
  rowNumber: number;
  eventName: string;
  occurredAt: Date;
  recordedAt: Date;
  recordedBy: string;
}

const CSV_HEADERS = ['#', 'Event', 'Occurred At', 'Recorded At', 'Recorded By'] as const;

/**
 * Escapes a single CSV field according to RFC 4180.
 */
export function escapeCsvField(value: string | number): string {
  const str = String(value);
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
