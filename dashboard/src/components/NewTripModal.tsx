import { FormEvent, useState } from 'react';
import { CreateTripPayload, localDateTimeToIso } from '../api';

interface NewTripModalProps {
  submitting: boolean;
  onClose: () => void;
  onCreate: (payload: CreateTripPayload) => Promise<boolean>;
}

export function NewTripModal({ submitting, onClose, onCreate }: NewTripModalProps) {
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [plannedStart, setPlannedStart] = useState('');
  const [plannedEnd, setPlannedEnd] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const ok = await onCreate({
      origin: origin.trim(),
      destination: destination.trim(),
      ...(plannedStart ? { planned_start: localDateTimeToIso(plannedStart) } : {}),
      ...(plannedEnd ? { planned_end: localDateTimeToIso(plannedEnd) } : {}),
    });
    if (ok) {
      setOrigin('');
      setDestination('');
      setPlannedStart('');
      setPlannedEnd('');
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Create Freight Trip</h2>
          <button className="banner-close" onClick={onClose}>
            ×
          </button>
        </div>
        <form className="modal-body" onSubmit={(e) => void handleSubmit(e)}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="trip-origin">Origin *</label>
              <input
                id="trip-origin"
                className="input"
                required
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="e.g. Mumbai"
              />
            </div>
            <div className="field">
              <label htmlFor="trip-dest">Destination *</label>
              <input
                id="trip-dest"
                className="input"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g. Bengaluru"
              />
            </div>
            <div className="field">
              <label htmlFor="planned-start">Planned Start (optional)</label>
              <input
                id="planned-start"
                type="datetime-local"
                className="input"
                value={plannedStart}
                onChange={(e) => setPlannedStart(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="planned-end">Planned End (optional)</label>
              <input
                id="planned-end"
                type="datetime-local"
                className="input"
                value={plannedEnd}
                onChange={(e) => setPlannedEnd(e.target.value)}
              />
            </div>
          </div>
          <div className="form-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating…' : 'Create Trip'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
