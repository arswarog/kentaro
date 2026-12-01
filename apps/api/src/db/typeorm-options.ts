import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Database } from 'better-sqlite3';
import type { DataSourceOptions } from 'typeorm';
import type { AppConfig } from '../config/app-config.js';
import { CampaignSnapshotEntity } from './entities/campaign-snapshot.entity.js';
import { CampaignEntity } from './entities/campaign.entity.js';
import { OfferEntity } from './entities/offer.entity.js';
import { StreamOfferEntity } from './entities/stream-offer.entity.js';
import { StreamEntity } from './entities/stream.entity.js';
import { InitSchema1796130086125 } from './migrations/1796130086125-init.js';

export const DB_ENTITIES = [
  CampaignEntity,
  StreamEntity,
  StreamOfferEntity,
  OfferEntity,
  CampaignSnapshotEntity,
];

export function createTypeOrmOptions(config: AppConfig): DataSourceOptions {
  mkdirSync(dirname(config.dbPath), { recursive: true });

  return {
    type: 'better-sqlite3',
    database: config.dbPath,
    entities: DB_ENTITIES,
    migrations: [InitSchema1796130086125],
    migrationsRun: true,
    synchronize: false,
    prepareDatabase: (db: Database) => {
      db.pragma('foreign_keys = ON');
    },
  };
}
