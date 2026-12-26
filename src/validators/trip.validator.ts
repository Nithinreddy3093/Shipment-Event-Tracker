import { z } from 'zod';
import { parseIsoDateOnly, parseIsoTimestampWithTimezone } from '../utils/time';

const isoTimestampSchema = (fieldName: string) =>
  z
    .string({
      required_error: `${fieldName} is required. Provide an ISO-8601 timestamp with a timezone offset or Z.`,
      invalid_type_error: `${fieldName} must be an ISO-8601 timestamp string with a timezone offset or Z.`,
    })
    .transform((value, ctx) => {
      const parsed = parseIsoTimestampWithTimezone(value);
      if (!parsed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldName} must be a valid ISO-8601 timestamp with a timezone offset or Z, such as 2026-12-21T10:30:00+05:30.`,
        });
        return z.NEVER;
      }
      return parsed;
    });

const isoDateOnlySchema = (fieldName: string) =>
  z
    .string({
      required_error: `${fieldName} is required. Provide a date in YYYY-MM-DD format.`,
      invalid_type_error: `${fieldName} must be a date string in YYYY-MM-DD format.`,
    })
    .transform((value, ctx) => {
      const parsed = parseIsoDateOnly(value);
      if (!parsed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldName} must be a valid calendar date in YYYY-MM-DD format.`,
        });
        return z.NEVER;
      }
      return parsed;
    });

export const tripIdParamSchema = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d*$/, 'Trip ID must be a positive integer.')
    .transform((value) => Number.parseInt(value, 10)),
});

export const createTripSchema = z
  .object({
    origin: z
      .string({
        required_error: 'origin is required. Provide the trip origin location.',
        invalid_type_error: 'origin must be a text string.',
      })
      .trim()
      .min(1, 'origin cannot be empty. Provide the trip origin location.')
      .max(200, 'origin must be 200 characters or fewer.'),
    destination: z
      .string({
        required_error: 'destination is required. Provide the trip destination location.',
        invalid_type_error: 'destination must be a text string.',
      })
      .trim()
      .min(1, 'destination cannot be empty. Provide the trip destination location.')
      .max(200, 'destination must be 200 characters or fewer.'),
    planned_start: isoTimestampSchema('planned_start').optional(),
    planned_end: isoTimestampSchema('planned_end').optional(),
  })
  .superRefine((data, ctx) => {
    if (data.planned_start && data.planned_end && data.planned_end < data.planned_start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'planned_end cannot be earlier than planned_start. Adjust the planned trip times.',
        path: ['planned_end'],
      });
    }
  });

export const createAgreementSchema = z.object({
  delivery_date: isoDateOnlySchema('delivery_date'),
  terms: z
    .string({
      required_error: 'terms is required. Provide the agreed trip terms.',
      invalid_type_error: 'terms must be a text string.',
    })
    .trim()
    .min(1, 'terms cannot be empty. Provide the agreed trip terms.')
    .max(2000, 'terms must be 2000 characters or fewer.'),
});

export const recordEventSchema = z.object({
  event_code: z
    .string({
      required_error: 'event_code is required. Provide a valid event code from the catalogue.',
      invalid_type_error: 'event_code must be a text string.',
    })
    .trim()
    .min(1, 'event_code cannot be empty. Provide a valid event code from the catalogue.'),
  occurred_at: isoTimestampSchema('occurred_at'),
  attributes: z
    .record(z.unknown(), {
      invalid_type_error: 'attributes must be a JSON object.',
    })
    .optional(),
  occurrence_id: z
    .string({
      invalid_type_error: 'occurrence_id must be a text string.',
    })
    .trim()
    .min(1, 'occurrence_id cannot be empty when provided.')
    .max(120, 'occurrence_id must be 120 characters or fewer.')
    .optional(),
  request_id: z
    .string({
      invalid_type_error: 'request_id must be a text string.',
    })
    .trim()
    .min(1, 'request_id cannot be empty when provided.')
    .max(120, 'request_id must be 120 characters or fewer.')
    .optional(),
});

export type CreateTripInput = z.infer<typeof createTripSchema>;
export type CreateAgreementInput = z.infer<typeof createAgreementSchema>;
export type RecordEventInput = z.infer<typeof recordEventSchema>;
