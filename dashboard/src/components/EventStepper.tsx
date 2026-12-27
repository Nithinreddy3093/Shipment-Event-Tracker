import { CatalogueItem, formatIstDisplay, NextEventResponse, TripEvent } from '../api';

interface EventStepperProps {
  catalogue: CatalogueItem[];
  recordedByCode: Map<string, TripEvent[]>;
  nextEvent: NextEventResponse['next'];
  tripStatus: 'open' | 'closed';
}

export function EventStepper({
  catalogue,
  recordedByCode,
  nextEvent,
  tripStatus,
}: EventStepperProps) {
  return (
    <div className="card section">
      <div className="section-header">
        <div>
          <h2 className="section-title">Shipment Event Progress</h2>
          <div className="section-sub">
            {tripStatus === 'closed'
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
          const isNext = nextEvent?.code === item.code && tripStatus === 'open';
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
  );
}
