export interface TripSummary {
  trip_id: number;
  origin: string;
  destination: string;
  planned_start: string | null;
  planned_end: string | null;
  status: 'open' | 'closed';
  created_at: string;
  closed_at: string | null;
  has_agreement: boolean;
  completed_events: number;
  total_required_events: number;
  loading_count: number;
}

export interface CatalogueItem {
  code: string;
  name: string;
  order: number;
  active: boolean;
  is_fixed_sequence: boolean;
  repeatable: boolean;
  requires_agreement: boolean;
  required_attribute: string | null;
}

export interface TripEvent {
  event_id: number;
  event_code: string;
  event_name: string;
  sequence_order: number;
  occurred_at: string;
  recorded_at: string;
  recorded_by: string;
  attributes: Record<string, unknown> | null;
  occurrence_id: string | null;
  request_id: string | null;
}

export interface NextEventResponse {
  next: {
    code: string;
    name: string;
  } | null;
}

export interface CreateTripPayload {
  origin: string;
  destination: string;
  planned_start?: string;
  planned_end?: string;
}

export interface RecordEventPayload {
  event_code: string;
  occurred_at: string;
  attributes?: Record<string, unknown>;
  occurrence_id?: string;
  request_id?: string;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => requestJson<{ status: string }>('/health'),
  listCatalogue: () => requestJson<CatalogueItem[]>('/catalogue'),
  updateCatalogue: (code: string, payload: { name?: string; active?: boolean }) =>
    requestJson<CatalogueItem>(`/catalogue/${encodeURIComponent(code)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  listTrips: () => requestJson<TripSummary[]>('/trips'),
  createTrip: (payload: CreateTripPayload) =>
    requestJson<{ trip_id: number; status: 'open' }>('/trips', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  recordAgreement: (tripId: number, payload: { delivery_date: string; terms: string }) =>
    requestJson<{ trip_id: number; delivery_date: string; terms: string; recorded_at: string }>(
      `/trips/${tripId}/agreement`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  listEvents: (tripId: number) => requestJson<TripEvent[]>(`/trips/${tripId}/events`),
  getNextEvent: (tripId: number) => requestJson<NextEventResponse>(`/trips/${tripId}/next-event`),
  recordEvent: (tripId: number, payload: RecordEventPayload, recordedBy?: string) =>
    requestJson<{ event_id: number; recorded_at: string }>(`/trips/${tripId}/events`, {
      method: 'POST',
      headers: recordedBy?.trim() ? { 'X-Recorded-By': recordedBy.trim() } : undefined,
      body: JSON.stringify(payload),
    }),
  closeTrip: (tripId: number) =>
    requestJson<{ trip_id: number; status: 'closed'; closed_at: string }>(
      `/trips/${tripId}/close`,
      { method: 'POST' },
    ),
  timelineCsvUrl: (tripId: number) => `/trips/${tripId}/timeline.csv`,
};

export function formatIstDisplay(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return isoUtc;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()} IST`;
}

export function toLocalDateTimeInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function localDateTimeToIso(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toISOString();
}
