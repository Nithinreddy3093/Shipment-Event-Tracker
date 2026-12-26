import { EventCatalogue, PrismaClient } from '@prisma/client';
import { CatalogueRepository } from '../repositories/catalogue.repository';
import { CatalogueItemResponse } from '../types/api';
import { ConflictError, NotFoundError } from '../utils/errors';
import { UpdateCatalogueInput } from '../validators/catalogue.validator';

function toCatalogueResponse(entry: EventCatalogue): CatalogueItemResponse {
  return {
    code: entry.code,
    name: entry.name,
    order: entry.sequenceOrder,
    active: entry.active,
    is_fixed_sequence: entry.isFixedSequence,
    repeatable: entry.repeatable,
    requires_agreement: entry.requiresAgreement,
    required_attribute: entry.requiredAttribute,
  };
}

export class CatalogueService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly catalogueRepo: CatalogueRepository,
  ) {}

  async listCatalogue(): Promise<CatalogueItemResponse[]> {
    const entries = await this.catalogueRepo.findAll(this.prisma);
    return entries.map(toCatalogueResponse);
  }

  async updateCatalogueItem(
    code: string,
    input: UpdateCatalogueInput,
  ): Promise<CatalogueItemResponse> {
    const existing = await this.catalogueRepo.findByCode(this.prisma, code);
    if (!existing) {
      throw new NotFoundError(
        `Event "${code}" was not found in the catalogue. Check the event code and try again.`,
      );
    }

    if (input.active === false && existing.isFixedSequence) {
      throw new ConflictError(
        `${existing.name} cannot be deactivated because it is part of the fixed event sequence.`,
      );
    }

    const updated = await this.catalogueRepo.update(this.prisma, code, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
    });

    return toCatalogueResponse(updated);
  }
}
