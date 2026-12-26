export interface CreateTripResponse {
  trip_id: number;
  status: 'open';
}

export interface AgreementResponse {
  trip_id: number;
  delivery_date: string;
  terms: string;
  recorded_at: string;
}

export interface RecordEventResponse {
  event_id: number;
  recorded_at: string;
}

export interface TripEventResponse {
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

export interface CloseTripResponse {
  trip_id: number;
  status: 'closed';
  closed_at: string;
}

export interface CatalogueItemResponse {
  code: string;
  name: string;
  order: number;
  active: boolean;
  is_fixed_sequence: boolean;
  repeatable: boolean;
  requires_agreement: boolean;
  required_attribute: string | null;
}

export interface ErrorResponse {
  error: string;
}
