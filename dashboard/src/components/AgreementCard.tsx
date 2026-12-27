import { FormEvent, useState } from 'react';

interface AgreementCardProps {
  hasAgreement: boolean;
  isClosed: boolean;
  submitting: boolean;
  onSubmit: (payload: { delivery_date: string; terms: string }) => Promise<boolean>;
}

export function AgreementCard({
  hasAgreement,
  isClosed,
  submitting,
  onSubmit,
}: AgreementCardProps) {
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date(Date.now() + 3 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [terms, setTerms] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const ok = await onSubmit({ delivery_date: deliveryDate, terms: terms.trim() });
    if (ok) {
      setTerms('');
    }
  }

  return (
    <form className="card section" onSubmit={(e) => void handleSubmit(e)}>
      <div className="section-header">
        <div>
          <h2 className="section-title">Trip Agreement</h2>
          <div className="section-sub">
            Required before <span className="mono">capacity_lock_confirmed</span>.
          </div>
        </div>
      </div>

      {hasAgreement ? (
        <div className="banner banner-success">
          <span>Agreement is already recorded for this trip.</span>
        </div>
      ) : (
        <>
          <div className="field" style={{ marginBottom: 12 }}>
            <label htmlFor="delivery-date">Delivery Date</label>
            <input
              id="delivery-date"
              type="date"
              className="input"
              required
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="agreement-terms">Terms</label>
            <textarea
              id="agreement-terms"
              className="textarea"
              required
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              placeholder="Standard SLA, detention terms…"
            />
          </div>
          <div className="form-footer">
            <button type="submit" className="btn btn-primary" disabled={submitting || isClosed}>
              Record Agreement
            </button>
          </div>
        </>
      )}
    </form>
  );
}
