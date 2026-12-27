import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  CatalogueItem,
  CreateTripPayload,
  formatIstDisplay,
  NextEventResponse,
  RecordEventPayload,
  TripEvent,
  TripSummary,
} from './api';
import { AgreementCard } from './components/AgreementCard';
import { Banner, BannerState } from './components/Banner';
import { CatalogueModal } from './components/CatalogueModal';
import { EventHistoryTable } from './components/EventHistoryTable';
import { EventStepper } from './components/EventStepper';
import { NewTripModal } from './components/NewTripModal';
import { RecordEventForm } from './components/RecordEventForm';
import { TripFilter, TripSidebar } from './components/TripSidebar';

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

  const [showNewTrip, setShowNewTrip] = useState(false);
  const [showCatalogue, setShowCatalogue] = useState(false);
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

  const loadOverview = useCallback(async (preferredTripId?: number | null) => {
    try {
      const [healthRes, catRes, tripsRes] = await Promise.all([
        api.health(),
        api.listCatalogue(),
        api.listTrips(),
      ]);
      setHealthy(healthRes.status === 'ok');
      setCatalogue(catRes);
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

  async function handleCreateTrip(payload: CreateTripPayload): Promise<boolean> {
    setSubmitting(true);
    setBanner(null);
    try {
      const created = await api.createTrip(payload);
      setShowNewTrip(false);
      await loadOverview(created.trip_id);
      setBanner({
        type: 'success',
        message: `Created trip #${created.trip_id} (${payload.origin} → ${payload.destination}).`,
      });
      return true;
    } catch (error) {
      setBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to create trip.',
      });
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordAgreement(payload: {
    delivery_date: string;
    terms: string;
  }): Promise<boolean> {
    if (!selectedTrip) return false;
    setSubmitting(true);
    setBanner(null);
    try {
      await api.recordAgreement(selectedTrip.trip_id, payload);
      await Promise.all([loadOverview(selectedTrip.trip_id), loadTripDetail(selectedTrip.trip_id)]);
      setBanner({
        type: 'success',
        message: `Agreement recorded for trip #${selectedTrip.trip_id}.`,
      });
      return true;
    } catch (error) {
      setBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to record agreement.',
      });
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordEvent(
    payload: RecordEventPayload,
    recordedBy: string,
    eventLabel: string,
  ): Promise<boolean> {
    if (!selectedTrip) return false;
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await api.recordEvent(selectedTrip.trip_id, payload, recordedBy);
      await Promise.all([loadOverview(selectedTrip.trip_id), loadTripDetail(selectedTrip.trip_id)]);
      setBanner({
        type: 'success',
        message: `Recorded event #${res.event_id} (${eventLabel}) at ${formatIstDisplay(res.recorded_at)}.`,
      });
      return true;
    } catch (error) {
      setBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to record event.',
      });
      return false;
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

  async function handleRenameCatalogue(code: string, name: string) {
    setCatalogueBanner(null);
    try {
      const updated = await api.updateCatalogue(code, { name });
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
        <TripSidebar
          trips={filteredTrips}
          loading={loading}
          filter={filter}
          search={search}
          selectedTripId={selectedTripId}
          onFilterChange={setFilter}
          onSearchChange={setSearch}
          onSelectTrip={(id) => {
            setBanner(null);
            setSelectedTripId(id);
          }}
          onRefresh={() => void loadOverview(selectedTripId)}
          onNewTrip={() => setShowNewTrip(true)}
        />

        <section className="detail">
          {banner && <Banner banner={banner} onDismiss={() => setBanner(null)} />}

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
                    <span
                      className={`badge ${selectedTrip.has_agreement ? 'badge-closed' : 'badge-warn'}`}
                    >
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
                      {selectedTrip.loading_count > 1
                        ? ` (${selectedTrip.loading_count} loads)`
                        : ''}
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

              <EventStepper
                catalogue={catalogue}
                recordedByCode={recordedByCode}
                nextEvent={nextEvent}
                tripStatus={selectedTrip.status}
              />

              <div className="action-grid">
                <RecordEventForm
                  catalogue={catalogue}
                  suggestedEventCode={nextEvent?.code ?? 'loading_completed'}
                  submitting={submitting}
                  onSubmit={handleRecordEvent}
                />
                <AgreementCard
                  hasAgreement={selectedTrip.has_agreement}
                  isClosed={selectedTrip.status === 'closed'}
                  submitting={submitting}
                  onSubmit={handleRecordAgreement}
                />
              </div>

              <EventHistoryTable tripId={selectedTrip.trip_id} events={events} />
            </>
          )}
        </section>
      </main>

      {showNewTrip && (
        <NewTripModal
          submitting={submitting}
          onClose={() => setShowNewTrip(false)}
          onCreate={handleCreateTrip}
        />
      )}

      {showCatalogue && (
        <CatalogueModal
          catalogue={catalogue}
          banner={catalogueBanner}
          onDismissBanner={() => setCatalogueBanner(null)}
          onClose={() => setShowCatalogue(false)}
          onRename={handleRenameCatalogue}
          onToggleActive={handleToggleCatalogueActive}
        />
      )}
    </div>
  );
}
