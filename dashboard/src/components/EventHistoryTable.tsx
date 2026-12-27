import { formatIstDisplay, TripEvent } from '../api';

interface EventHistoryTableProps {
  tripId: number;
  events: TripEvent[];
}

export function EventHistoryTable({ tripId, events }: EventHistoryTableProps) {
  return (
    <div className="card section">
      <div className="section-header">
        <div>
          <h2 className="section-title">Recorded Event History ({events.length})</h2>
          <div className="section-sub">
            Stored in UTC internally; displayed below in IST matching the CSV export.
          </div>
        </div>
      </div>
      {events.length === 0 ? (
        <div className="empty">No events recorded yet for trip #{tripId}.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Event</th>
                <th>Occurred At (IST)</th>
                <th>Recorded At (IST)</th>
                <th>Recorded By</th>
                <th>Attributes / IDs</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev, index) => (
                <tr key={ev.event_id}>
                  <td className="mono">{index + 1}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{ev.event_name}</div>
                    <div className="mono" style={{ color: 'var(--ink-muted)' }}>
                      {ev.event_code}
                    </div>
                  </td>
                  <td>
                    <div>{formatIstDisplay(ev.occurred_at)}</div>
                    <div className="mono" style={{ color: 'var(--ink-muted)' }}>
                      {ev.occurred_at}
                    </div>
                  </td>
                  <td>{formatIstDisplay(ev.recorded_at)}</td>
                  <td>{ev.recorded_by}</td>
                  <td>
                    {ev.attributes &&
                      Object.entries(ev.attributes).map(([k, v]) => (
                        <span key={k} className="attr-chip mono">
                          {k}: {String(v)}
                        </span>
                      ))}
                    {ev.occurrence_id && (
                      <span className="attr-chip mono">occ: {ev.occurrence_id}</span>
                    )}
                    {ev.request_id && <span className="attr-chip mono">req: {ev.request_id}</span>}
                    {!ev.attributes && !ev.occurrence_id && !ev.request_id && '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
