import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import type {
  KeitaroCampaign,
  KeitaroCampaignCreate,
  KeitaroCampaignUpdate,
  KeitaroDomain,
  KeitaroGroup,
  KeitaroOffer,
  KeitaroStream,
  KeitaroStreamCreate,
  KeitaroStreamUpdate,
  KeitaroTrafficSource,
} from './keitaro.types.js';

export type KeitaroErrorCode =
  | 'unauthorized'
  | 'unavailable'
  | 'bad_response'
  | 'not_found'
  | 'rejected';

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
        query: { offset: page * PAGE_SIZE, limit: PAGE_SIZE },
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

  async listDomains(): Promise<KeitaroDomain[]> {
    return this.request<KeitaroDomain[]>('GET', '/domains');
  }

  async listGroups(): Promise<KeitaroGroup[]> {
    return this.request<KeitaroGroup[]>('GET', '/groups');
  }

  async createCampaign(body: KeitaroCampaignCreate): Promise<KeitaroCampaign> {
    return this.request<KeitaroCampaign>('POST', '/campaigns', { body });
  }

  async createStream(body: KeitaroStreamCreate): Promise<KeitaroStream> {
    return this.request<KeitaroStream>('POST', '/streams', { body });
  }

  /** Moves a campaign to the Keitaro archive; there is no hard delete. */
  async archiveCampaign(id: number): Promise<void> {
    await this.request<unknown>('DELETE', `/campaigns/${id}`);
  }

  async deleteStream(id: number): Promise<void> {
    await this.request<unknown>('DELETE', `/streams/${id}`);
  }

  async updateCampaign(id: number, body: KeitaroCampaignUpdate): Promise<KeitaroCampaign> {
    return this.request<KeitaroCampaign>('PUT', `/campaigns/${id}`, { body });
  }

  async updateStream(id: number, body: KeitaroStreamUpdate): Promise<KeitaroStream> {
    return this.request<KeitaroStream>('PUT', `/streams/${id}`, { body });
  }

  private async request<T>(
    method: string,
    path: string,
    options: { query?: Record<string, string | number>; body?: unknown } = {},
  ): Promise<T> {
    const url = new URL(`${this.config.keitaroBaseUrl}${path}`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      url.searchParams.set(key, String(value));
    }

    const startedAt = Date.now();
    let response: Response;
    let body: string;
    try {
      response = await fetch(url, {
        method,
        headers: {
          'Api-Key': this.config.keitaroApiKey,
          Accept: 'application/json',
          ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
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
      if (response.status === 400 || response.status === 406 || response.status === 422) {
        throw new KeitaroError(
          'rejected',
          response.status,
          method,
          path,
          `Keitaro rejected the change (${response.status}): ${body.length > MAX_DETAIL_LENGTH ? `${body.slice(0, MAX_DETAIL_LENGTH)}…` : body}`,
        );
      }
      throw new KeitaroError(
        'bad_response',
        response.status,
        method,
        path,
        `Keitaro responded ${response.status}: ${body.length > MAX_DETAIL_LENGTH ? `${body.slice(0, MAX_DETAIL_LENGTH)}…` : body}`,
      );
    }

    if (body.trim() === '') return undefined as T;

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
