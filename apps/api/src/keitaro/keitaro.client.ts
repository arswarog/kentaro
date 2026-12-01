import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import type {
  KeitaroCampaign,
  KeitaroOffer,
  KeitaroStream,
  KeitaroTrafficSource,
} from './keitaro.types.js';

export type KeitaroErrorCode = 'unauthorized' | 'unavailable' | 'bad_response' | 'not_found';

export class KeitaroError extends Error {
  constructor(
    readonly code: KeitaroErrorCode,
    readonly status: number,
    readonly method: string,
    readonly path: string,
    message: string,
  ) {
    super(message);
    this.name = 'KeitaroError';
  }
}

const PAGE_SIZE = 100;
const MAX_PAGES = 100;
const TIMEOUT_MS = 10_000;
const MAX_DETAIL_LENGTH = 200;

@Injectable()
export class KeitaroClient {
  private readonly logger = new Logger(KeitaroClient.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** Every campaign visible to the API key. Paginates until a short page. */
  async listCampaigns(): Promise<KeitaroCampaign[]> {
    const campaigns = new Map<number, KeitaroCampaign>();

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const batch = await this.request<KeitaroCampaign[]>('GET', '/campaigns', {
        offset: page * PAGE_SIZE,
        limit: PAGE_SIZE,
      });
      for (const campaign of batch) campaigns.set(campaign.id, campaign);
      if (batch.length < PAGE_SIZE) break;
    }

    return [...campaigns.values()];
  }

  /** Returns null when Keitaro answers 404. */
  async getCampaign(id: number): Promise<KeitaroCampaign | null> {
    try {
      return await this.request<KeitaroCampaign>('GET', `/campaigns/${id}`);
    } catch (error) {
      if (error instanceof KeitaroError && error.code === 'not_found') return null;
      throw error;
    }
  }

  /** Campaign flows; a campaign removed between two calls yields an empty list. */
  async listCampaignStreams(campaignId: number): Promise<KeitaroStream[]> {
    try {
      return await this.request<KeitaroStream[]>('GET', `/campaigns/${campaignId}/streams`);
    } catch (error) {
      if (error instanceof KeitaroError && error.code === 'not_found') return [];
      throw error;
    }
  }

  async listOffers(): Promise<KeitaroOffer[]> {
    return this.request<KeitaroOffer[]>('GET', '/offers');
  }

  async listTrafficSources(): Promise<KeitaroTrafficSource[]> {
    return this.request<KeitaroTrafficSource[]>('GET', '/traffic_sources');
  }

  private async request<T>(
    method: string,
    path: string,
    query: Record<string, string | number> = {},
  ): Promise<T> {
    const url = new URL(`${this.config.keitaroBaseUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, String(value));
    }

    const startedAt = Date.now();
    let response: Response;
    let body: string;
    try {
      response = await fetch(url, {
        method,
        headers: { 'Api-Key': this.config.keitaroApiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      body = await response.text();
    } catch (error) {
      throw new KeitaroError(
        'unavailable',
        0,
        method,
        path,
        `${method} ${path} failed: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
      );
    }

    this.logger.debug(`${method} ${path} -> ${response.status} in ${Date.now() - startedAt}ms`);

    if (!response.ok) {
      if (response.status === 401) {
        throw new KeitaroError(
          'unauthorized',
          401,
          method,
          path,
          'Keitaro rejected the API key (401)',
        );
      }
      if (response.status === 404) {
        throw new KeitaroError('not_found', 404, method, path, `${method} ${path} not found`);
      }
      throw new KeitaroError(
        'bad_response',
        response.status,
        method,
        path,
        `Keitaro responded ${response.status}: ${body.length > MAX_DETAIL_LENGTH ? `${body.slice(0, MAX_DETAIL_LENGTH)}…` : body}`,
      );
    }

    try {
      return JSON.parse(body) as T;
    } catch {
      throw new KeitaroError(
        'bad_response',
        response.status,
        method,
        path,
        `Keitaro response is not JSON: ${body.length > MAX_DETAIL_LENGTH ? `${body.slice(0, MAX_DETAIL_LENGTH)}…` : body}`,
      );
    }
  }
}
