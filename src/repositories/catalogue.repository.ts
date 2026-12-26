import { EventCatalogue, Prisma, PrismaClient } from '@prisma/client';

type DbClient = PrismaClient | Prisma.TransactionClient;

export class CatalogueRepository {
  async findAll(db: DbClient): Promise<EventCatalogue[]> {
    return db.eventCatalogue.findMany({
      orderBy: { sequenceOrder: 'asc' },
    });
  }

  async findByCode(db: DbClient, code: string): Promise<EventCatalogue | null> {
    return db.eventCatalogue.findUnique({
      where: { code },
    });
  }

  async update(
    db: DbClient,
    code: string,
    data: { name?: string; active?: boolean },
  ): Promise<EventCatalogue> {
    return db.eventCatalogue.update({
      where: { code },
      data,
    });
  }
}
