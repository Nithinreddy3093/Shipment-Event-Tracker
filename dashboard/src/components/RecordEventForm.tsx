import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  CatalogueItem,
  localDateTimeToIso,
  RecordEventPayload,
  toLocalDateTimeInput,
} from '../api';

function makeRequestId(): string {
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

interface RecordEventFormProps {
  catalogue: CatalogueItem[];
  suggestedEventCode: string;
  submitting: boolean;
  onSubmit: (payload: RecordEventPayload, recordedBy: string, eventLabel: string) => Promise<boolean>;
}

export function RecordEventForm({
  catalogue,
  suggestedEventCode,
  submitting,
  onSubmit,
}: RecordEventFormProps) {
  const [eventCode, setEventCode] = useState(suggestedEventCode);
  const [occurredAt, setOccurredAt] = useState(() => toLocalDateTimeInput());
  const [recordedBy, setRecordedBy] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [gateRegisterNo, setGateRegisterNo] = useState('');
  const [quantity, setQuantity] = useState('');
  const [occurrenceId, setOccurrenceId] = useState('');
  const [requestId, setRequestId] = useState(() => makeRequestId());

  useEffect(() => {
    setEventCode(suggestedEventCode);
    setOccurredAt(toLocalDateTimeInput());
  }, [suggestedEventCode]);

  const selectedItem = useMemo(
    () => catalogue.find((c) => c.code === eventCode) ?? null,
    [catalogue, eventCode],
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const attributes: Record<string, unknown> = {};
    if (selectedItem?.required_attribute === 'vehicle_no' && vehicleNo.trim()) {
      attributes.vehicle_no = vehicleNo.trim();
    }
    if (selectedItem?.required_attribute === 'gate_register_no' && gateRegisterNo.trim()) {
      attributes.gate_register_no = gateRegisterNo.trim();
    }
    if (selectedItem?.required_attribute === 'quantity' && quantity.trim() !== '') {
      attributes.quantity = Number(quantity);
    }

    const ok = await onSubmit(
      {
        event_code: eventCode,
        occurred_at: localDateTimeToIso(occurredAt),
        ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
        ...(occurrenceId.trim() ? { occurrence_id: occurrenceId.trim() } : {}),
        ...(requestId.trim() ? { request_id: requestId.trim() } : {}),
      },
      recordedBy,
      selectedItem?.name ?? eventCode,
    );

    if (ok) {
      setVehicleNo('');
      setGateRegisterNo('');
      setQuantity('');
      setOccurrenceId('');
      setRequestId(makeRequestId());
      setOccurredAt(toLocalDateTimeInput());
    }
  }

  return (
    <form className="card section" onSubmit={(e) => void handleSubmit(e)}>
      <div className="section-header">
        <div>
          <h2 className="section-title">Record Event</h2>
          <div className="section-sub">
            Rule validation is enforced server-side inside a PostgreSQL transaction.
          </div>
        </div>
      </div>

      <div className="form-grid">
        <div className="field">
          <label htmlFor="event-code">Event</label>
          <select
            id="event-code"
            className="select"
            value={eventCode}
            onChange={(e) => setEventCode(e.target.value)}
          >
            {catalogue.map((item) => (
              <option key={item.code} value={item.code}>
                {item.order}. {item.name} ({item.code})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="occurred-at">Occurred At (local time → sent as UTC)</label>
          <input
            id="occurred-at"
            type="datetime-local"
            step="1"
            className="input"
            required
            value={occurredAt}
            onChange={(e) => setOccurredAt(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="request-id">Request ID (idempotency key)</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              id="request-id"
              className="input mono"
              value={requestId}
              onChange={(e) => setRequestId(e.target.value)}
              placeholder="Optional"
            />
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 36 }}
              onClick={() => setRequestId(makeRequestId())}
              title="Generate new request_id"
            >
              New
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="recorded-by">Recorded By (optional header)</label>
          <input
            id="recorded-by"
            className="input"
            value={recordedBy}
            onChange={(e) => setRecordedBy(e.target.value)}
            placeholder="defaults to system"
          />
        </div>

        {selectedItem?.required_attribute === 'vehicle_no' && (
          <div className="field">
            <label htmlFor="vehicle-no">Vehicle No (required)</label>
            <input
              id="vehicle-no"
              className="input mono"
              value={vehicleNo}
              onChange={(e) => setVehicleNo(e.target.value)}
              placeholder="e.g. MH-12-AB-1234"
            />
          </div>
        )}

        {selectedItem?.required_attribute === 'gate_register_no' && (
          <div className="field">
            <label htmlFor="gate-reg">Gate Register No (unique across trips)</label>
            <input
              id="gate-reg"
              className="input mono"
              value={gateRegisterNo}
              onChange={(e) => setGateRegisterNo(e.target.value)}
              placeholder="e.g. GR-2026-0001"
            />
          </div>
        )}

        {selectedItem?.required_attribute === 'quantity' && (
          <div className="field">
            <label htmlFor="quantity">Quantity (&gt; 0)</label>
            <input
              id="quantity"
              type="number"
              step="any"
              className="input"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="e.g. 25.5"
            />
          </div>
        )}

        {selectedItem?.repeatable && (
          <div className="field">
            <label htmlFor="occurrence-id">Occurrence ID (required, unique)</label>
            <input
              id="occurrence-id"
              className="input mono"
              value={occurrenceId}
              onChange={(e) => setOccurrenceId(e.target.value)}
              placeholder="e.g. load-1"
            />
          </div>
        )}
      </div>

      <div className="form-footer">
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Submitting…' : 'Record Event'}
        </button>
      </div>
    </form>
  );
}
