import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Database } from 'better-sqlite3';
import type { DataSourceOptions } from 'typeorm';
import type { AppConfig } from '../config/app-config.js';
import { CampaignChangeEntity } from './entities/campaign-change.entity.js';
import { CampaignSnapshotEntity } from './entities/campaign-snapshot.entity.js';
import { CampaignEntity } from './entities/campaign.entity.js';
import { OfferEntity } from './entities/offer.entity.js';
import { StreamOfferEntity } from './entities/stream-offer.entity.js';
import { StreamEntity } from './entities/stream.entity.js';
import { InitSchema1796130086125 } from './migrations/1796130086125-init.js';
import { CampaignChanges1796130600000 } from './migrations/1796130600000-campaign-changes.js';
import { StreamOfferRemovedAt1796131200000 } from './migrations/1796131200000-stream-offer-removed-at.js';

export const DB_ENTITIES = [
  CampaignEntity,
  StreamEntity,
  StreamOfferEntity,
  OfferEntity,
  CampaignSnapshotEntity,
  CampaignChangeEntity,
];

export function createTypeOrmOptions(config: Pick<AppConfig, 'dbPath'>): DataSourceOptions {
  mkdirSync(dirname(config.dbPath), { recursive: true });

  return {
    type: 'better-sqlite3',
    database: config.dbPath,
    entities: DB_ENTITIES,
    migrations: [
      InitSchema1796130086125,
      CampaignChanges1796130600000,
      StreamOfferRemovedAt1796131200000,
    ],
    migrationsRun: true,
    synchronize: false,
    prepareDatabase: (db: Database) => {
      db.pragma('foreign_keys = ON');
    },
  };
}
