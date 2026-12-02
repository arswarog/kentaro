import { resolve } from 'node:path';

export const APP_CONFIG = 'APP_CONFIG';

export interface AppConfig {
  port: number;
  corsOrigin: string;
  dbPath: string;
  keitaroBaseUrl: string;
  keitaroApiKey: string;
}

const DEFAULT_KEITARO_BASE_URL = 'https://keitaro-for-tests.etolegko.com/admin_api/v1';
const DEFAULT_DB_PATH = './data/kentaro.sqlite';

/** `DB_PATH` is resolved against the process working directory (apps/api in dev). */
export function resolveDbPath(raw: string | undefined = process.env.DB_PATH): string {
  return resolve(raw?.trim() || DEFAULT_DB_PATH);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const keitaroApiKey = env.KEITARO_API_KEY?.trim();
  if (!keitaroApiKey) {
    throw new Error('KEITARO_API_KEY is required: set it in .env (see .env.example)');
  }

  return {
    port: readInt(env.PORT, 3000, 'PORT'),
    corsOrigin: env.CORS_ORIGIN?.trim() || 'http://localhost:4200',
    dbPath: resolveDbPath(env.DB_PATH),
    keitaroBaseUrl: (env.KEITARO_BASE_URL?.trim() || DEFAULT_KEITARO_BASE_URL).replace(/\/+$/, ''),
    keitaroApiKey,
  };
}

function readInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}
