import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { resolveDbPath } from '../config/app-config.js';
import { createTypeOrmOptions } from './typeorm-options.js';

// Same lookup order as AppConfigModule: dev runs in apps/api, prod may run from the repo root.
for (const file of ['.env', '../../.env']) {
  const path = resolve(file);
  if (existsSync(path)) process.loadEnvFile(path);
}

const dbPath = resolveDbPath();
const dataSource = new DataSource(createTypeOrmOptions({ dbPath }));

try {
  await dataSource.initialize();
  const applied = (await dataSource.query(
    'SELECT name FROM migrations ORDER BY id',
  )) as { name: string }[];
  console.log(`Database ${dbPath} is up to date; ${applied.length} migrations applied.`);
  for (const { name } of applied) console.log(`  ${name}`);
} catch (error) {
  console.error(
    `Migration failed for ${dbPath}: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
} finally {
  if (dataSource.isInitialized) await dataSource.destroy();
}
