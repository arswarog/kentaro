import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { KeitaroClient, KeitaroError } from '../keitaro/keitaro.client.js';
import type {
  KeitaroCampaignCreate,
  KeitaroStreamCreate,
} from '../keitaro/keitaro.types.js';
import type { CampaignDetailDto, CreateOptionsDto } from './campaign.dto.js';
import { CampaignsQuery } from './campaigns.query.js';
import { FetchService } from './fetch.service.js';

const DEFAULT_GOOGLE_URL = 'https://www.google.com/';
const MAX_NAME_LENGTH = 255;
const GEO_CODE = /^[A-Za-z]{2}$/;

export interface CreateCampaignInput {
  name: string;
  geoCode: string;
  offerId: number;
  googleUrl: string;
  domainId: number;
  groupId: number;
  trafficSourceId: number;
}

@Injectable()
export class CampaignCreateService {
  private readonly logger = new Logger(CampaignCreateService.name);

  constructor(
    private readonly client: KeitaroClient,
    private readonly fetchService: FetchService,
    private readonly query: CampaignsQuery,
  ) {}

  /** Choices for the create form; always reads the live Keitaro catalogues. */
  async options(): Promise<CreateOptionsDto> {
    const [domains, groups, sources, offers] = await Promise.all([
      this.client.listDomains(),
      this.client.listGroups(),
      this.client.listTrafficSources(),
      this.client.listOffers(),
    ]);

    return {
      domains: domains
        .filter((domain) => domain.state !== 'deleted')
        .map((domain) => ({ id: domain.id, name: domain.name, state: domain.state ?? null })),
      groups: groups.map((group) => ({ id: group.id, name: group.name, state: null })),
      trafficSources: sources
        .filter((source) => source.state !== 'deleted')
        .map((source) => ({ id: source.id, name: source.name, state: source.state })),
      offers: offers
        .filter((offer) => offer.state !== 'deleted')
        .map((offer) => ({
          id: offer.id,
          name: offer.name,
          state: offer.state,
          country: offer.country ?? [],
        })),
    };
  }

  async create(raw: unknown): Promise<CampaignDetailDto> {
    const input = parseCreateCampaign(raw);

    const [offers, domains, groups, sources] = await Promise.all([
      this.client.listOffers(),
      this.client.listDomains(),
      this.client.listGroups(),
      this.client.listTrafficSources(),
    ]);
    assertKnown(offers, input.offerId, 'unknown_offer', 'offer');
    assertKnown(domains, input.domainId, 'unknown_domain', 'domain');
    assertKnown(groups, input.groupId, 'unknown_group', 'group');
    assertKnown(sources, input.trafficSourceId, 'unknown_traffic_source', 'traffic source');

    const campaign = await this.client.createCampaign(campaignPayload(input));

    try {
      for (const stream of await this.client.listCampaignStreams(campaign.id)) {
        await this.client.deleteStream(stream.id);
      }
      await this.client.createStream(googleStream(campaign.id, input));
      await this.client.createStream(offerStream(campaign.id, input));
    } catch (error) {
      await this.archiveQuietly(campaign.id);
      throw new ApiError(
        HttpStatus.BAD_GATEWAY,
        'create_failed',
        `Campaign ${campaign.id} was created but its streams failed; archived it in Keitaro: ${describe(error)}`,
      );
    }

    try {
      await this.fetchService.fetchOne(campaign.id);
    } catch (error) {
      throw new ApiError(
        HttpStatus.BAD_GATEWAY,
        'created_not_mirrored',
        `Campaign ${campaign.id} was created in Keitaro but not mirrored locally; run fetch for it: ${describe(error)}`,
      );
    }

    return this.query.detail(campaign.id);
  }

  private async archiveQuietly(campaignId: number): Promise<void> {
    try {
      await this.client.archiveCampaign(campaignId);
    } catch (error) {
      this.logger.error(
        `Failed to archive half-created campaign ${campaignId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}

function campaignPayload(input: CreateCampaignInput): KeitaroCampaignCreate {
  return {
    name: input.name,
    alias: randomBytes(4).toString('hex'),
    type: 'position',
    domain_id: input.domainId,
    group_id: input.groupId,
    traffic_source_id: input.trafficSourceId,
  };
}

function googleStream(campaignId: number, input: CreateCampaignInput): KeitaroStreamCreate {
  return {
    campaign_id: campaignId,
    name: 'Google',
    type: 'regular',
    schema: 'redirect',
    action_type: 'http',
    action_payload: input.googleUrl,
    position: 1,
    filters: [{ name: 'country', mode: 'accept', payload: [input.geoCode] }],
  };
}

function offerStream(campaignId: number, input: CreateCampaignInput): KeitaroStreamCreate {
  return {
    campaign_id: campaignId,
    name: 'Offer',
    type: 'default',
    schema: 'landings',
    action_type: 'http',
    position: 2,
    offers: [{ offer_id: input.offerId, share: 100, state: 'active' }],
  };
}

function parseCreateCampaign(raw: unknown): CreateCampaignInput {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw invalid('invalid_body', 'Request body must be a JSON object');
  }
  const body = raw as Record<string, unknown>;

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name.length < 1 || name.length > MAX_NAME_LENGTH) {
    throw invalid('invalid_campaign_name', `name must be 1…${MAX_NAME_LENGTH} characters`);
  }

  if (typeof body.geoCode !== 'string' || !GEO_CODE.test(body.geoCode)) {
    throw invalid('invalid_geo_code', 'geoCode must be a two-letter country code');
  }

  const googleUrl =
    body.googleUrl === undefined || body.googleUrl === null
      ? DEFAULT_GOOGLE_URL
      : readUrl(body.googleUrl);

  return {
    name,
    geoCode: body.geoCode.toUpperCase(),
    offerId: readId(body.offerId, 'invalid_offer_id'),
    googleUrl,
    domainId: readId(body.domainId, 'invalid_domain_id'),
    groupId: readId(body.groupId, 'invalid_group_id'),
    trafficSourceId: readId(body.trafficSourceId, 'invalid_traffic_source_id'),
  };
}

function readUrl(value: unknown): string {
  if (typeof value !== 'string') {
    throw invalid('invalid_google_url', 'googleUrl must be an absolute http(s) URL');
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
    return url.href;
  } catch {
    throw invalid('invalid_google_url', 'googleUrl must be an absolute http(s) URL');
  }
}

function readId(value: unknown, code: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw invalid(code, `${code.replace(/^invalid_/, '').replace(/_/g, ' ')} must be a positive integer`);
  }
  return value;
}

function assertKnown(
  items: { id: number }[],
  id: number,
  code: string,
  label: string,
): void {
  if (!items.some((item) => item.id === id)) {
    throw invalid(code, `Keitaro has no ${label} with id ${id}`);
  }
}

function invalid(code: string, message: string): ApiError {
  return new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, code, message);
}

function describe(error: unknown): string {
  if (error instanceof KeitaroError) return `${error.code}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return String(error);
}
