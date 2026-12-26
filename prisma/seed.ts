import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

export interface CatalogueSeedItem {
  code: string;
  name: string;
  sequenceOrder: number;
  active: boolean;
  isFixedSequence: boolean;
  repeatable: boolean;
  requiresAgreement: boolean;
  requiredAttribute: string | null;
}

export const EVENT_CATALOGUE_SEED: CatalogueSeedItem[] = [
  {
    code: 'demand_entry_recorded',
    name: 'Demand Entry Recorded',
    sequenceOrder: 1,
    active: true,
    isFixedSequence: true,
    repeatable: false,
    requiresAgreement: false,
    requiredAttribute: null,
  },
  {
    code: 'shipment_id_generated',
    name: 'Shipment ID Generated',
    sequenceOrder: 2,
    active: true,
    isFixedSequence: true,
    repeatable: false,
    requiresAgreement: false,
    requiredAttribute: null,
  },
  {
    code: 'carrier_selected',
    name: 'Carrier Selected',
    sequenceOrder: 3,
    active: true,
    isFixedSequence: true,
    repeatable: false,
    requiresAgreement: false,
    requiredAttribute: null,
  },
  {
    code: 'capacity_lock_confirmed',
    name: 'Capacity Lock Confirmed',
    sequenceOrder: 4,
    active: true,
    isFixedSequence: true,
    repeatable: false,
    requiresAgreement: true,
    requiredAttribute: null,
  },
  {
    code: 'vehicle_assigned',
    name: 'Vehicle Assigned',
    sequenceOrder: 5,
    active: true,
    isFixedSequence: true,
    repeatable: false,
    requiresAgreement: false,
    requiredAttribute: 'vehicle_no',
  },
  {
    code: 'gate_entry_recorded',
    name: 'Gate Entry Recorded',
    sequenceOrder: 6,
    active: true,
    isFixedSequence: true,
    repeatable: false,
    requiresAgreement: false,
    requiredAttribute: 'gate_register_no',
  },
  {
    code: 'loading_completed',
    name: 'Loading Completed',
    sequenceOrder: 7,
    active: true,
    isFixedSequence: true,
    repeatable: true,
    requiresAgreement: false,
    requiredAttribute: 'quantity',
  },
];

export async function seedEventCatalogue(prisma: PrismaClient): Promise<void> {
  for (const item of EVENT_CATALOGUE_SEED) {
    await prisma.eventCatalogue.upsert({
      where: { code: item.code },
      // Do not overwrite user-customized names on repeated runs of seed.
      update: {
        sequenceOrder: item.sequenceOrder,
        isFixedSequence: item.isFixedSequence,
        repeatable: item.repeatable,
        requiresAgreement: item.requiresAgreement,
        requiredAttribute: item.requiredAttribute,
      },
      create: item,
    });
  }
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await seedEventCatalogue(prisma);
    console.info(`Seeded ${EVENT_CATALOGUE_SEED.length} event catalogue entries.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error('Failed to seed event catalogue:', error);
    process.exit(1);
  });
}
