import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  CatalogueItem,
  formatIstDisplay,
  localDateTimeToIso,
  NextEventResponse,
  toLocalDateTimeInput,
  TripEvent,
  TripSummary,
} from './api';

type TripFilter = 'all' | 'open' | 'closed';

interface BannerState {
  type: 'success' | 'error' | 'info';
  message: string;
}

function makeRequestId(): string {
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function App() {
  const [healthy, setHealthy] = useState<boolean | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueItem[]>([]);
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<number | null>(null);
  const [events, setEvents] = useState<TripEvent[]>([]);
  const [nextEvent, setNextEvent] = useState<NextEventResponse['next']>(null);

  const [filter, setFilter] = useState<TripFilter>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<BannerState | null>(null);

  // Modals
  const [showNewTrip, setShowNewTrip] = useState(false);
  const [showCatalogue, setShowCatalogue] = useState(false);

  // New trip form
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [plannedStart, setPlannedStart] = useState('');
  const [plannedEnd, setPlannedEnd] = useState('');

  // Agreement form
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date(Date.now() + 3 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [terms, setTerms] = useState('');

  // Record event form
  const [eventCode, setEventCode] = useState('demand_entry_recorded');
  const [occurredAt, setOccurredAt] = useState(() => toLocalDateTimeInput());
  const [recordedBy, setRecordedBy] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [gateRegisterNo, setGateRegisterNo] = useState('');
  const [quantity, setQuantity] = useState('');
  const [occurrenceId, setOccurrenceId] = useState('');
  const [requestId, setRequestId] = useState(() => makeRequestId());

  // Catalogue edits
  const [catalogueDrafts, setCatalogueDrafts] = useState<Record<string, string>>({});
  const [catalogueBanner, setCatalogueBanner] = useState<BannerState | null>(null);

  const selectedTrip = useMemo(
    () => trips.find((t) => t.trip_id === selectedTripId) ?? null,
    [trips, selectedTripId],
  );

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      if (filter !== 'all' && t.status !== filter) return false;
      if (!q) return true;
      return (
        String(t.trip_id).includes(q) ||
        t.origin.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q)
      );
    });
  }, [trips, filter, search]);

  const recordedByCode = useMemo(() => {
    const map = new Map<string, TripEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.event_code) ?? [];
      list.push(ev);
      map.set(ev.event_code, list);
    }
    return map;
  }, [events]);

  const selectedCatalogueItem = useMemo(
    () => catalogue.find((c) => c.code === eventCode) ?? null,
    [catalogue, eventCode],
  );

  const loadOverview = useCallback(async (preferredTripId?: number | null) => {
    try {
      const [healthRes, catRes, tripsRes] = await Promise.all([
        api.health(),
        api.listCatalogue(),
        api.listTrips(),
      ]);
      setHealthy(healthRes.status === 'ok');
      setCatalogue(catRes);
      setCatalogueDrafts((prev) => {
        const next: Record<string, string> = {};
        for (const item of catRes) {
          next[item.code] = prev[item.code] ?? item.name;
        }
        return next;
      });
      setTrips(tripsRes);
      setSelectedTripId((curr) => {
        if (preferredTripId !== undefined) return preferredTripId;
        if (curr !== null && tripsRes.some((t) => t.trip_id === curr)) return curr;
        return tripsRes[0]?.trip_id ?? null;
      });
    } catch (error) {
      setHealthy(false);
      setBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to reach API.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTripDetail = useCallback(async (tripId: number) => {
    try {
      const [evRes, nextRes] = await Promise.all([
        api.listEvents(tripId),
        api.getNextEvent(tripId),
      ]);
      setEvents(evRes);
      setNextEvent(nextRes.next);
      if (nextRes.next) {
        setEventCode(nextRes.next.code);
      } else {
        setEventCode('loading_completed');
      }
      setOccurredAt(toLocalDateTimeInput());
    } catch (error) {
      setBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to load trip events.',
      });
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (selectedTripId !== null) {
      void loadTripDetail(selectedTripId);
    } else {
      setEvents([]);
      setNextEvent(null);
    }
  }, [selectedTripId, loadTripDetail]);

  async function handleCreateTrip(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setBanner(null);
    try {
      const created = await api.createTrip({
        origin: origin.trim(),
        destination: destination.trim(),
        ...(plannedStart ? { planned_start: localDateTimeToIso(plannedStart) } : {}),
        ...(plannedEnd ? { planned_end: localDateTimeToIso(plannedEnd) } : {}),
      });
      setOrigin('');
      setDestination('');
      setPlannedStart('');
      setPlannedEnd('');
      setShowNewTrip(false);
      await loadOverview(created.trip_id);
      setBanner({
        type: 'success',
        message: `Created trip #${created.trip_id} (${origin.trim()} → ${destination.trim()}).`,
      });
    } catch (error) {
      setBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to create trip.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordAgreement(e: FormEvent) {
    e.preventDefault();
    if (!selectedTrip) return;
    setSubmitting(true);
    setBanner(null);
    try {
      await api.recordAgreement(selectedTrip.trip_id, {
        delivery_date: deliveryDate,
        terms: terms.trim(),
      });
      setTerms('');
      await Promise.all([loadOverview(selectedTrip.trip_id), loadTripDetail(selectedTrip.trip_id)]);
      setBanner({
        type: 'success',
        message: `Agreement recorded for trip #${selectedTrip.trip_id}.`,
      });
    } catch (error) {
      setBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to record agreement.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordEvent(e: FormEvent) {
    e.preventDefault();
    if (!selectedTrip) return;
    setSubmitting(true);
    setBanner(null);
    try {
      const attributes: Record<string, unknown> = {};
      if (selectedCatalogueItem?.required_attribute === 'vehicle_no' && vehicleNo.trim()) {
        attributes.vehicle_no = vehicleNo.trim();
      }
      if (
        selectedCatalogueItem?.required_attribute === 'gate_register_no' &&
        gateRegisterNo.trim()
      ) {
        attributes.gate_register_no = gateRegisterNo.trim();
      }
      if (selectedCatalogueItem?.required_attribute === 'quantity' && quantity.trim() !== '') {
        attributes.quantity = Number(quantity);
      }

      const res = await api.recordEvent(
        selectedTrip.trip_id,
        {
          event_code: eventCode,
          occurred_at: localDateTimeToIso(occurredAt),
          ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
          ...(occurrenceId.trim() ? { occurrence_id: occurrenceId.trim() } : {}),
          ...(requestId.trim() ? { request_id: requestId.trim() } : {}),
        },
        recordedBy,
      );

      setVehicleNo('');
      setGateRegisterNo('');
      setQuantity('');
      setOccurrenceId('');
      setRequestId(makeRequestId());

      await Promise.all([loadOverview(selectedTrip.trip_id), loadTripDetail(selectedTrip.trip_id)]);
      setBanner({
        type: 'success',
        message: `Recorded event #${res.event_id} (${selectedCatalogueItem?.name ?? eventCode}) at ${formatIstDisplay(res.recorded_at)}.`,
      });
    } catch (error) {
      setBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to record event.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCloseTrip() {
    if (!selectedTrip) return;
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await api.closeTrip(selectedTrip.trip_id);
      await Promise.all([loadOverview(selectedTrip.trip_id), loadTripDetail(selectedTrip.trip_id)]);
      setBanner({
        type: 'success',
        message: `Trip #${res.trip_id} closed at ${formatIstDisplay(res.closed_at)}.`,
      });
    } catch (error) {
      setBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to close trip.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRenameCatalogue(code: string) {
    setCatalogueBanner(null);
    try {
      const nextName = (catalogueDrafts[code] ?? '').trim();
      const updated = await api.updateCatalogue(code, { name: nextName });
      await loadOverview(selectedTripId);
      if (selectedTripId !== null) await loadTripDetail(selectedTripId);
      setCatalogueBanner({ type: 'success', message: `Updated name to "${updated.name}".` });
    } catch (error) {
      setCatalogueBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to update catalogue item.',
      });
    }
  }

  async function handleToggleCatalogueActive(item: CatalogueItem) {
    setCatalogueBanner(null);
    try {
      await api.updateCatalogue(item.code, { active: !item.active });
      await loadOverview(selectedTripId);
      setCatalogueBanner({ type: 'success', message: `Updated status for "${item.name}".` });
    } catch (error) {
      setCatalogueBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to update active status.',
      });
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">ST</div>
          <div>
            <div className="brand-title">Shipment Event Tracker</div>
            <div className="brand-sub">Freight trip lifecycle &amp; rule enforcement</div>
          </div>
        </div>
        <div className="topbar-actions">
          <span className={`health-pill ${healthy === false ? 'offline' : ''}`}>
            <span className="health-dot" />
            {healthy === null ? 'Connecting…' : healthy ? 'API Online' : 'API Offline'}
          </span>
          <button
            className="btn"
            onClick={() => {
              setCatalogueBanner(null);
              setShowCatalogue(true);
            }}
          >
            Event Catalogue
          </button>
          <a className="btn" href="/docs" target="_blank" rel="noreferrer">
            Swagger Docs
          </a>
          <button className="btn btn-primary" onClick={() => setShowNewTrip(true)}>
            + New Trip
          </button>
        </div>
      </header>

      <main className="workspace">
        <aside className="card sidebar">
          <div className="sidebar-head">
            <div className="sidebar-title-row">
              <h2 className="sidebar-title">Trips ({filteredTrips.length})</h2>
              <button
                className="btn btn-sm"
                onClick={() => void loadOverview(selectedTripId)}
                disabled={loading}
              >
                Refresh
              </button>
            </div>
            <input
              className="input"
              placeholder="Search by ID, origin, or destination…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="filter-tabs" role="tablist">
              {(['all', 'open', 'closed'] as const).map((tab) => (
                <button
                  key={tab}
                  role="tab"
                  aria-selected={filter === tab}
                  className={`filter-tab ${filter === tab ? 'active' : ''}`}
                  onClick={() => setFilter(tab)}
                >
                  {tab[0]!.toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="trips-list">
            {loading ? (
              <div className="empty">Loading trips from API…</div>
            ) : filteredTrips.length === 0 ? (
              <div className="empty">
                <p className="empty-title">No trips found</p>
                <span>Create a freight trip to start recording shipment events.</span>
                <button className="btn btn-primary btn-sm" onClick={() => setShowNewTrip(true)}>
                  + Create Trip
                </button>
              </div>
            ) : (
              filteredTrips.map((trip) => {
                const pct =
                  trip.total_required_events > 0
                    ? Math.round((trip.completed_events / trip.total_required_events) * 100)
                    : 0;
                return (
                  <button
                    key={trip.trip_id}
                    className={`trip-item ${selectedTripId === trip.trip_id ? 'selected' : ''}`}
                    onClick={() => {
                      setBanner(null);
                      setSelectedTripId(trip.trip_id);
                    }}
                  >
                    <div className="trip-item-top">
                      <span className="mono">Trip #{trip.trip_id}</span>
                      <span className={`badge ${trip.status === 'closed' ? 'badge-closed' : 'badge-open'}`}>
                        {trip.status}
                      </span>
                    </div>
                    <div className="trip-route">
                      {trip.origin} → {trip.destination}
                    </div>
                    <div className="progress-row">
                      <div className="progress-bar">
                        <div
                          className={`progress-fill ${trip.status === 'closed' || pct === 100 ? 'done' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="progress-label">
                        {trip.completed_events}/{trip.total_required_events}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="detail">
          {banner && (
            <div className={`banner banner-${banner.type}`} role="alert">
              <span>{banner.message}</span>
              <button className="banner-close" onClick={() => setBanner(null)} aria-label="Dismiss">
                ×
              </button>
            </div>
          )}

          {!selectedTrip ? (
            <div className="card empty">
              <p className="empty-title">No trip selected</p>
              <span>
                Select a trip from the sidebar or create a new freight trip to manage its agreement,
                ordered shipment events, CSV export, and closure.
              </span>
              <button className="btn btn-primary" onClick={() => setShowNewTrip(true)}>
                + Create First Trip
              </button>
            </div>
          ) : (
            <>
              <div className="card detail-header">
                <div className="detail-heading">
                  <div className="detail-title-row">
                    <h1 className="detail-title">
                      Trip #{selectedTrip.trip_id}: {selectedTrip.origin} →{' '}
                      {selectedTrip.destination}
                    </h1>
                    <span
                      className={`badge ${selectedTrip.status === 'closed' ? 'badge-closed' : 'badge-open'}`}
                    >
                      {selectedTrip.status}
                    </span>
                    <span className={`badge ${selectedTrip.has_agreement ? 'badge-closed' : 'badge-warn'}`}>
                      {selectedTrip.has_agreement ? 'Agreement Recorded' : 'No Agreement'}
                    </span>
                  </div>
                  <div className="detail-meta">
                    <span>Created: {formatIstDisplay(selectedTrip.created_at)}</span>
                    {selectedTrip.closed_at && (
                      <span>Closed: {formatIstDisplay(selectedTrip.closed_at)}</span>
                    )}
                    <span>
                      Progress: {selectedTrip.completed_events}/{selectedTrip.total_required_events}{' '}
                      required events
                      {selectedTrip.loading_count > 1 ? ` (${selectedTrip.loading_count} loads)` : ''}
                    </span>
                  </div>
                </div>
                <div className="detail-actions">
                  <a
                    className="btn"
                    href={api.timelineCsvUrl(selectedTrip.trip_id)}
                    download={`trip-${selectedTrip.trip_id}-timeline.csv`}
                  >
                    Download CSV
                  </a>
                  <button
                    className="btn btn-danger"
                    onClick={() => void handleCloseTrip()}
                    disabled={submitting || selectedTrip.status === 'closed'}
                  >
                    {selectedTrip.status === 'closed' ? 'Trip Closed' : 'Close Trip'}
                  </button>
                </div>
              </div>

              {/* 7-step progress stepper */}
              <div className="card section">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">Shipment Event Progress</h2>
                    <div className="section-sub">
                      {selectedTrip.status === 'closed'
                        ? 'This trip is closed. No further events can be recorded.'
                        : nextEvent
                          ? `Next permitted event: ${nextEvent.name} (${nextEvent.code})`
                          : 'All required events recorded. You may record additional Loading Completed events or close the trip.'}
                    </div>
                  </div>
                </div>
                <div className="stepper">
                  {catalogue.map((item) => {
                    const recorded = recordedByCode.get(item.code) ?? [];
                    const isDone = recorded.length > 0;
                    const isNext = nextEvent?.code === item.code && selectedTrip.status === 'open';
                    return (
                      <div
                        key={item.code}
                        className={`step ${isDone ? 'completed' : ''} ${isNext ? 'next' : ''}`}
                      >
                        <div className="step-num">{isDone ? '✓' : item.order}</div>
                        <div className="step-name">{item.name}</div>
                        <div className="step-time">
                          {isDone
                            ? `${formatIstDisplay(recorded[recorded.length - 1]!.occurred_at)}${recorded.length > 1 ? ` (×${recorded.length})` : ''}`
                            : isNext
                              ? 'Next up'
                              : 'Pending'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Action forms */}
              <div className="action-grid">
                <form className="card section" onSubmit={(e) => void handleRecordEvent(e)}>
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

                    {selectedCatalogueItem?.required_attribute === 'vehicle_no' && (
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

                    {selectedCatalogueItem?.required_attribute === 'gate_register_no' && (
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

                    {selectedCatalogueItem?.required_attribute === 'quantity' && (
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

                    {selectedCatalogueItem?.repeatable && (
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

                <form className="card section" onSubmit={(e) => void handleRecordAgreement(e)}>
                  <div className="section-header">
                    <div>
                      <h2 className="section-title">Trip Agreement</h2>
                      <div className="section-sub">
                        Required before <span className="mono">capacity_lock_confirmed</span>.
                      </div>
                    </div>
                  </div>

                  {selectedTrip.has_agreement ? (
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
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={submitting || selectedTrip.status === 'closed'}
                        >
                          Record Agreement
                        </button>
                      </div>
                    </>
                  )}
                </form>
              </div>

              {/* Event History Table */}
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
                  <div className="empty">No events recorded yet for trip #{selectedTrip.trip_id}.</div>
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
                              {ev.request_id && (
                                <span className="attr-chip mono">req: {ev.request_id}</span>
                              )}
                              {!ev.attributes && !ev.occurrence_id && !ev.request_id && '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </main>

      {/* Create Trip Modal */}
      {showNewTrip && (
        <div className="modal-backdrop" onClick={() => setShowNewTrip(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Create Freight Trip</h2>
              <button className="banner-close" onClick={() => setShowNewTrip(false)}>
                ×
              </button>
            </div>
            <form className="modal-body" onSubmit={(e) => void handleCreateTrip(e)}>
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
                <button type="button" className="btn" onClick={() => setShowNewTrip(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Creating…' : 'Create Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Catalogue Modal */}
      {showCatalogue && (
        <div className="modal-backdrop" onClick={() => setShowCatalogue(false)}>
          <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Event Catalogue (Fixed Order)</h2>
              <button className="banner-close" onClick={() => setShowCatalogue(false)}>
                ×
              </button>
            </div>
            <div className="modal-body">
              {catalogueBanner && (
                <div
                  className={`banner banner-${catalogueBanner.type}`}
                  style={{ marginBottom: 14 }}
                >
                  <span>{catalogueBanner.message}</span>
                  <button className="banner-close" onClick={() => setCatalogueBanner(null)}>
                    ×
                  </button>
                </div>
              )}
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Code</th>
                      <th>Display Name</th>
                      <th>Rules</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {catalogue.map((item) => (
                      <tr key={item.code}>
                        <td className="mono">{item.order}</td>
                        <td className="mono">{item.code}</td>
                        <td>
                          <input
                            className="input"
                            value={catalogueDrafts[item.code] ?? item.name}
                            onChange={(e) =>
                              setCatalogueDrafts((prev) => ({
                                ...prev,
                                [item.code]: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                          {item.requires_agreement && <div>Needs agreement</div>}
                          {item.required_attribute && (
                            <div className="mono">attr: {item.required_attribute}</div>
                          )}
                          {item.repeatable && <div>Repeatable (occurrence_id)</div>}
                          {!item.requires_agreement &&
                            !item.required_attribute &&
                            !item.repeatable &&
                            '—'}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              className="btn btn-sm btn-primary"
                              onClick={() => void handleRenameCatalogue(item.code)}
                            >
                              Save
                            </button>
                            <button
                              className="btn btn-sm"
                              onClick={() => void handleToggleCatalogueActive(item)}
                            >
                              {item.active ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
