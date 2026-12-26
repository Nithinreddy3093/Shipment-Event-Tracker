import { z } from 'zod';

export const catalogueCodeParamSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Catalogue event code is required.')
    .max(100, 'Catalogue event code is too long.'),
});

export const updateCatalogueSchema = z
  .object({
    name: z
      .string({
        invalid_type_error: 'name must be a text string.',
      })
      .trim()
      .min(1, 'name cannot be empty. Provide a display name for the event.')
      .max(150, 'name must be 150 characters or fewer.')
      .optional(),
    active: z
      .boolean({
        invalid_type_error: 'active must be true or false.',
      })
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.active !== undefined, {
    message: 'Provide at least one field to update: name or active.',
  });

export type UpdateCatalogueInput = z.infer<typeof updateCatalogueSchema>;
