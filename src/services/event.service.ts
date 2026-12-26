import { EventCatalogue, Prisma, PrismaClient, TripStatus } from '@prisma/client';
import { CatalogueRepository } from '../repositories/catalogue.repository';
import { EventRepository } from '../repositories/event.repository';
import { TripRepository } from '../repositories/trip.repository';
import { RecordEventResponse } from '../types/api';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors';
import { computeEventPayloadHash } from '../utils/hash';
import { formatUtcIso, isBeyondFutureSkew } from '../utils/time';
import { RecordEventInput } from '../validators/trip.validator';

interface ExtractedEventAttributes {
  normalizedAttributes: Record<string, unknown> | null;
  vehicleNo: string | null;
  gateRegisterNo: string | null;
  quantity: Prisma.Decimal | null;
  occurrenceId: string | null;
}

function getUniqueConstraintHint(error: Prisma.PrismaClientKnownRequestError): string {
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return `${target.join(',')} ${error.message}`.toLowerCase();
  }
  return `${String(target ?? '')} ${error.message}`.toLowerCase();
}

function extractRequiredNonEmptyString(
  attributes: Record<string, unknown> | undefined,
  field: string,
  eventName: string,
): string {
  const raw = attributes?.[field];
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new BadRequestError(
      `${eventName} requires a non-empty ${field} inside attributes. Provide attributes.${field} and try again.`,
    );
  }
  return raw.trim();
}

function extractRequiredPositiveNumber(
  attributes: Record<string, unknown> | undefined,
  field: string,
  eventName: string,
): number {
  const raw = attributes?.[field];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    throw new BadRequestError(
      `${eventName} requires attributes.${field} to be a number greater than 0. Provide a positive ${field} and try again.`,
    );
  }
  return raw;
}

function validateAndNormalizeAttributes(
  catalogueEntry: EventCatalogue,
  input: RecordEventInput,
): ExtractedEventAttributes {
  const rawAttributes = input.attributes ? { ...input.attributes } : undefined;
  let vehicleNo: string | null = null;
  let gateRegisterNo: string | null = null;
  let quantity: Prisma.Decimal | null = null;
  let occurrenceId: string | null = null;

  if (catalogueEntry.requiredAttribute === 'vehicle_no') {
    vehicleNo = extractRequiredNonEmptyString(rawAttributes, 'vehicle_no', catalogueEntry.name);
    if (rawAttributes) {
      rawAttributes.vehicle_no = vehicleNo;
    }
  }

  if (catalogueEntry.requiredAttribute === 'gate_register_no') {
    gateRegisterNo = extractRequiredNonEmptyString(
      rawAttributes,
      'gate_register_no',
      catalogueEntry.name,
    );
    if (rawAttributes) {
      rawAttributes.gate_register_no = gateRegisterNo;
    }
  }

  if (catalogueEntry.requiredAttribute === 'quantity') {
    const qty = extractRequiredPositiveNumber(rawAttributes, 'quantity', catalogueEntry.name);
    quantity = new Prisma.Decimal(qty);
    if (rawAttributes) {
      rawAttributes.quantity = qty;
    }
  }

  if (catalogueEntry.repeatable) {
    if (!input.occurrence_id) {
      throw new BadRequestError(
        `${catalogueEntry.name} requires a new occurrence_id for each recording. Provide occurrence_id and try again.`,
      );
    }
    occurrenceId = input.occurrence_id;
  } else if (input.occurrence_id !== undefined) {
    throw new BadRequestError(
      `occurrence_id is only allowed for repeatable events like Loading Completed. Remove occurrence_id and try again.`,
    );
  }

  return {
    normalizedAttributes: rawAttributes ?? null,
    vehicleNo,
    gateRegisterNo,
    quantity,
    occurrenceId,
  };
}

export class EventService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly tripRepo: TripRepository,
    private readonly catalogueRepo: CatalogueRepository,
    private readonly eventRepo: EventRepository,
    private readonly clockSkewMinutes: number,
  ) {}

  async recordEvent(
    tripId: number,
    input: RecordEventInput,
    recordedBy: string,
  ): Promise<RecordEventResponse> {
    const occurredAtUtc = formatUtcIso(input.occurred_at);
    const normalizedOccurrenceId = input.occurrence_id ?? null;

    // Normalize known trimmed string attributes before computing the idempotency fingerprint so
    // whitespace-only differences around required values are treated consistently.
    const preliminaryAttributes = input.attributes ? { ...input.attributes } : null;
    if (preliminaryAttributes) {
      if (typeof preliminaryAttributes.vehicle_no === 'string') {
        preliminaryAttributes.vehicle_no = preliminaryAttributes.vehicle_no.trim();
      }
      if (typeof preliminaryAttributes.gate_register_no === 'string') {
        preliminaryAttributes.gate_register_no = preliminaryAttributes.gate_register_no.trim();
      }
    }

    const requestId = input.request_id ?? null;
    const payloadHash = computeEventPayloadHash({
      tripId,
      eventCode: input.event_code,
      occurredAtUtc,
      attributes: preliminaryAttributes,
      occurrenceId: normalizedOccurrenceId,
    });

    try {
      return await this.prisma.$transaction(async (tx) => {
        // 1. Serialize all state changes for this trip with a row-level lock.
        const trip = await this.tripRepo.lockByIdForUpdate(tx, tripId);
        if (!trip) {
          throw new NotFoundError(`Trip ${tripId} was not found. Check the trip ID and try again.`);
        }

        // 2. Check idempotency before trip-closed or business-rule checks so safe retries of an
        //    already recorded event always return the original result.
        if (requestId) {
          const existingByRequest = await this.eventRepo.findByRequestId(tx, requestId);
          if (existingByRequest) {
            if (
              existingByRequest.tripId === tripId &&
              existingByRequest.requestPayloadHash === payloadHash
            ) {
              return {
                event_id: existingByRequest.id,
                recorded_at: formatUtcIso(existingByRequest.recordedAt),
              };
            }
            throw new ConflictError(
              'This request_id has already been used with different event details. Use a new request_id for a different event.',
            );
          }
        }

        // 3. Reject new events on closed trips.
        if (trip.status === TripStatus.closed) {
          throw new ConflictError(
            `Trip ${tripId} is already closed. No further events can be recorded for a closed trip.`,
          );
        }

        // 4. Validate event code exists in the catalogue.
        const catalogueEntries = await this.catalogueRepo.findAll(tx);
        const catalogueEntry = catalogueEntries.find((entry) => entry.code === input.event_code);
        if (!catalogueEntry) {
          throw new BadRequestError(
            `Unknown event_code "${input.event_code}". Check GET /catalogue for valid event codes and try again.`,
          );
        }

        // 5. Enforce deactivation rule.
        if (!catalogueEntry.active) {
          throw new ConflictError(
            `${catalogueEntry.name} is currently deactivated and cannot be recorded.`,
          );
        }

        // 6. Validate required attributes and occurrence_id rules.
        const extracted = validateAndNormalizeAttributes(catalogueEntry, input);

        // 7. Enforce duplicate prevention rules.
        const recordedCodes = await this.eventRepo.findDistinctEventCodesByTripId(tx, tripId);
        if (!catalogueEntry.repeatable) {
          if (recordedCodes.has(catalogueEntry.code)) {
            throw new ConflictError(
              `${catalogueEntry.name} has already been recorded for this trip and cannot be recorded again.`,
            );
          }
        } else if (extracted.occurrenceId) {
          const duplicateOccurrence = await this.eventRepo.existsByTripEventAndOccurrence(
            tx,
            tripId,
            catalogueEntry.code,
            extracted.occurrenceId,
          );
          if (duplicateOccurrence) {
            throw new ConflictError(
              `${catalogueEntry.name} with occurrence_id "${extracted.occurrenceId}" has already been recorded for this trip. Provide a new occurrence_id.`,
            );
          }
        }

        // 8. Enforce strict fixed event sequence.
        const earlierEvents = catalogueEntries.filter(
          (entry) => entry.sequenceOrder < catalogueEntry.sequenceOrder,
        );
        const firstMissingEarlier = earlierEvents.find((entry) => !recordedCodes.has(entry.code));
        if (firstMissingEarlier) {
          throw new ConflictError(`${firstMissingEarlier.name} has to be recorded first.`);
        }

        // 9. Enforce agreement prerequisite (capacity_lock_confirmed).
        if (catalogueEntry.requiresAgreement) {
          const agreement = await this.tripRepo.findAgreementByTripId(tx, tripId);
          if (!agreement) {
            throw new ConflictError(
              `A trip agreement has to be recorded before ${catalogueEntry.name}. Record the agreement first and try again.`,
            );
          }
        }

        // 10. Validate occurred_at against server clock skew allowance.
        const now = new Date();
        if (isBeyondFutureSkew(input.occurred_at, now, this.clockSkewMinutes)) {
          throw new ConflictError(
            `occurred_at cannot be more than ${this.clockSkewMinutes} minutes in the future. Provide a valid timestamp and try again.`,
          );
        }

        // 11. Validate occurred_at is not earlier than the previous recorded event (equal is OK).
        const latestEvent = await this.eventRepo.findLatestByTripId(tx, tripId);
        if (latestEvent && input.occurred_at.getTime() < latestEvent.occurredAt.getTime()) {
          throw new ConflictError(
            `occurred_at cannot be earlier than the previous event (${formatUtcIso(latestEvent.occurredAt)}). Provide an equal or later timestamp.`,
          );
        }

        // 12. Validate global uniqueness of gate_register_no (case-insensitive).
        if (extracted.gateRegisterNo) {
          const gateRegisterUsed = await this.eventRepo.existsByGateRegisterNoCaseInsensitive(
            tx,
            extracted.gateRegisterNo,
          );
          if (gateRegisterUsed) {
            throw new ConflictError(
              `Gate register number "${extracted.gateRegisterNo}" is already used on another trip. Provide a unique gate_register_no.`,
            );
          }
        }

        // 13. Persist the event.
        const created = await this.eventRepo.create(tx, {
          tripId,
          eventCode: catalogueEntry.code,
          occurredAt: input.occurred_at,
          recordedAt: now,
          recordedBy,
          attributes:
            extracted.normalizedAttributes !== null
              ? (extracted.normalizedAttributes as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          vehicleNo: extracted.vehicleNo,
          gateRegisterNo: extracted.gateRegisterNo,
          quantity: extracted.quantity,
          occurrenceId: extracted.occurrenceId,
          requestId,
          requestPayloadHash: requestId ? payloadHash : null,
        });

        return {
          event_id: created.id,
          recorded_at: formatUtcIso(created.recordedAt),
        };
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.handleUniqueConstraintConflict(error, tripId, requestId, payloadHash, input);
      }
      throw error;
    }
  }

  private async handleUniqueConstraintConflict(
    error: Prisma.PrismaClientKnownRequestError,
    tripId: number,
    requestId: string | null,
    payloadHash: string,
    input: RecordEventInput,
  ): Promise<RecordEventResponse> {
    const hint = getUniqueConstraintHint(error);

    if (hint.includes('request_id') && requestId) {
      const existing = await this.eventRepo.findByRequestId(this.prisma, requestId);
      if (existing) {
        if (existing.tripId === tripId && existing.requestPayloadHash === payloadHash) {
          return {
            event_id: existing.id,
            recorded_at: formatUtcIso(existing.recordedAt),
          };
        }
        throw new ConflictError(
          'This request_id has already been used with different event details. Use a new request_id for a different event.',
        );
      }
    }

    if (hint.includes('gate_register_no')) {
      const rawGate =
        typeof input.attributes?.gate_register_no === 'string'
          ? input.attributes.gate_register_no.trim()
          : '';
      throw new ConflictError(
        `Gate register number "${rawGate}" is already used on another trip. Provide a unique gate_register_no.`,
      );
    }

    if (hint.includes('occurrence_id')) {
      throw new ConflictError(
        `An event with occurrence_id "${input.occurrence_id ?? ''}" has already been recorded for this trip. Provide a new occurrence_id.`,
      );
    }

    throw new ConflictError(
      'This event conflicts with an already recorded event. Refresh the trip timeline and try again.',
    );
  }
}
