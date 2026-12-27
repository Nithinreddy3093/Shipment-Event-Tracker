import { TripSummary } from '../api';

export type TripFilter = 'all' | 'open' | 'closed';

interface TripSidebarProps {
  trips: TripSummary[];
  loading: boolean;
  filter: TripFilter;
  search: string;
  selectedTripId: number | null;
  onFilterChange: (filter: TripFilter) => void;
  onSearchChange: (search: string) => void;
  onSelectTrip: (tripId: number) => void;
  onRefresh: () => void;
  onNewTrip: () => void;
}

export function TripSidebar({
  trips,
  loading,
  filter,
  search,
  selectedTripId,
  onFilterChange,
  onSearchChange,
  onSelectTrip,
  onRefresh,
  onNewTrip,
}: TripSidebarProps) {
  return (
    <aside className="card sidebar">
      <div className="sidebar-head">
        <div className="sidebar-title-row">
          <h2 className="sidebar-title">Trips ({trips.length})</h2>
          <button className="btn btn-sm" onClick={onRefresh} disabled={loading}>
            Refresh
          </button>
        </div>
        <input
          className="input"
          placeholder="Search by ID, origin, or destination…"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        <div className="filter-tabs" role="tablist">
          {(['all', 'open', 'closed'] as const).map((tab) => (
            <button
              key={tab}
              role="tab"
              aria-selected={filter === tab}
              className={`filter-tab ${filter === tab ? 'active' : ''}`}
              onClick={() => onFilterChange(tab)}
            >
              {tab[0]!.toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="trips-list">
        {loading ? (
          <div className="empty">Loading trips from API…</div>
        ) : trips.length === 0 ? (
          <div className="empty">
            <p className="empty-title">No trips found</p>
            <span>Create a freight trip to start recording shipment events.</span>
            <button className="btn btn-primary btn-sm" onClick={onNewTrip}>
              + Create Trip
            </button>
          </div>
        ) : (
          trips.map((trip) => {
            const pct =
              trip.total_required_events > 0
                ? Math.round((trip.completed_events / trip.total_required_events) * 100)
                : 0;
            return (
              <button
                key={trip.trip_id}
                className={`trip-item ${selectedTripId === trip.trip_id ? 'selected' : ''}`}
                onClick={() => onSelectTrip(trip.trip_id)}
              >
                <div className="trip-item-top">
                  <span className="mono">Trip #{trip.trip_id}</span>
                  <span
                    className={`badge ${trip.status === 'closed' ? 'badge-closed' : 'badge-open'}`}
                  >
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
  );
}
