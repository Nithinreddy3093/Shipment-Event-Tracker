-- CreateEnum
CREATE TYPE "TripStatus" AS ENUM ('open', 'closed');

-- CreateTable
CREATE TABLE "trips" (
    "id" SERIAL NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "planned_start" TIMESTAMPTZ(6),
    "planned_end" TIMESTAMPTZ(6),
    "status" "TripStatus" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(6),

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trips_origin_nonempty_chk" CHECK (BTRIM("origin") <> ''),
    CONSTRAINT "trips_destination_nonempty_chk" CHECK (BTRIM("destination") <> ''),
    CONSTRAINT "trips_planned_window_chk" CHECK (
        "planned_end" IS NULL OR "planned_start" IS NULL OR "planned_end" >= "planned_start"
    ),
    CONSTRAINT "trips_closed_state_chk" CHECK (
        ("status" = 'closed' AND "closed_at" IS NOT NULL)
        OR ("status" = 'open' AND "closed_at" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "trip_agreements" (
    "id" SERIAL NOT NULL,
    "trip_id" INTEGER NOT NULL,
    "delivery_date" DATE NOT NULL,
    "terms" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_agreements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trip_agreements_terms_nonempty_chk" CHECK (BTRIM("terms") <> '')
);

-- CreateTable
CREATE TABLE "event_catalogue" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sequence_order" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "is_fixed_sequence" BOOLEAN NOT NULL DEFAULT true,
    "repeatable" BOOLEAN NOT NULL DEFAULT false,
    "requires_agreement" BOOLEAN NOT NULL DEFAULT false,
    "required_attribute" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_catalogue_pkey" PRIMARY KEY ("code"),
    CONSTRAINT "event_catalogue_name_nonempty_chk" CHECK (BTRIM("name") <> ''),
    CONSTRAINT "event_catalogue_sequence_positive_chk" CHECK ("sequence_order" > 0)
);

-- CreateTable
CREATE TABLE "trip_events" (
    "id" SERIAL NOT NULL,
    "trip_id" INTEGER NOT NULL,
    "event_code" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by" TEXT NOT NULL DEFAULT 'system',
    "attributes" JSONB,
    "vehicle_no" TEXT,
    "gate_register_no" TEXT,
    "quantity" DECIMAL(18,4),
    "occurrence_id" TEXT,
    "request_id" TEXT,
    "request_payload_hash" TEXT,

    CONSTRAINT "trip_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trip_events_quantity_positive_chk" CHECK ("quantity" IS NULL OR "quantity" > 0),
    CONSTRAINT "trip_events_vehicle_required_chk" CHECK (
        "event_code" <> 'vehicle_assigned'
        OR ("vehicle_no" IS NOT NULL AND BTRIM("vehicle_no") <> '')
    ),
    CONSTRAINT "trip_events_gate_register_required_chk" CHECK (
        "event_code" <> 'gate_entry_recorded'
        OR ("gate_register_no" IS NOT NULL AND BTRIM("gate_register_no") <> '')
    ),
    CONSTRAINT "trip_events_loading_required_chk" CHECK (
        "event_code" <> 'loading_completed'
        OR (
            "quantity" IS NOT NULL
            AND "quantity" > 0
            AND "occurrence_id" IS NOT NULL
            AND BTRIM("occurrence_id") <> ''
        )
    ),
    CONSTRAINT "trip_events_non_loading_occurrence_chk" CHECK (
        "event_code" = 'loading_completed' OR "occurrence_id" IS NULL
    )
);

-- CreateIndex
CREATE INDEX "trips_status_idx" ON "trips"("status");

-- CreateIndex
CREATE UNIQUE INDEX "trip_agreements_trip_id_key" ON "trip_agreements"("trip_id");

-- CreateIndex
CREATE UNIQUE INDEX "event_catalogue_sequence_order_key" ON "event_catalogue"("sequence_order");

-- CreateIndex
CREATE UNIQUE INDEX "trip_events_gate_register_no_key" ON "trip_events"("gate_register_no");

-- CreateIndex
CREATE UNIQUE INDEX "trip_events_request_id_key" ON "trip_events"("request_id");

-- CreateIndex
CREATE INDEX "trip_events_trip_id_occurred_at_id_idx" ON "trip_events"("trip_id", "occurred_at", "id");

-- CreateIndex
CREATE INDEX "trip_events_trip_id_event_code_idx" ON "trip_events"("trip_id", "event_code");

-- CreateIndex
CREATE UNIQUE INDEX "trip_events_trip_id_event_code_occurrence_id_key"
    ON "trip_events"("trip_id", "event_code", "occurrence_id");

-- Partial unique index: non-repeatable events (occurrence_id IS NULL) can occur at most once per trip
CREATE UNIQUE INDEX "trip_events_single_per_trip_idx"
    ON "trip_events"("trip_id", "event_code")
    WHERE "occurrence_id" IS NULL;

-- Case-insensitive unique index: prevent gate register collisions differing only by case
CREATE UNIQUE INDEX "trip_events_gate_register_no_lower_idx"
    ON "trip_events"(LOWER("gate_register_no"))
    WHERE "gate_register_no" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "trip_agreements"
    ADD CONSTRAINT "trip_agreements_trip_id_fkey"
    FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_events"
    ADD CONSTRAINT "trip_events_trip_id_fkey"
    FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_events"
    ADD CONSTRAINT "trip_events_event_code_fkey"
    FOREIGN KEY ("event_code") REFERENCES "event_catalogue"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
