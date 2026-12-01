import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error.js';
import type { CampaignDetailDto } from './campaign.dto.js';
import type { CampaignTree, StreamShape } from './campaign-tree.js';
import { CampaignsQuery } from './campaigns.query.js';
import { CampaignsStore } from './campaigns.store.js';
import {
  type CampaignField,
  type ChangeEntityType,
  type StreamField,
  invalidField,
  isCampaignField,
  isOfferField,
  isStreamField,
  readAlias,
  readPosition,
  readRecord,
  readShare,
  readState,
  readTextField,
} from './draft.js';

type OfferPatch = Partial<{ share: number; state: 'active' | 'disabled' }>;

@Injectable()
export class DraftService {
  constructor(
    private readonly store: CampaignsStore,
    private readonly query: CampaignsQuery,
    private readonly dataSource: DataSource,
  ) {}

  async updateCampaign(campaignId: number, body: unknown): Promise<CampaignDetailDto> {
    const tree = await this.loadTree(campaignId);
    const patch = parseCampaignPatch(body);
    await this.applyPatch(
      campaignId,
      'campaign',
      String(campaignId),
      patch,
      (field) => tree.campaign[field as CampaignField],
    );
    return this.query.detail(campaignId);
  }

  async updateStream(
    campaignId: number,
    streamId: number,
    body: unknown,
  ): Promise<CampaignDetailDto> {
    const tree = await this.loadTree(campaignId);
    const stream = requireStream(tree, streamId);
    const patch = parseStreamPatch(body);
    await this.applyPatch(campaignId, 'stream', String(streamId), patch, (field) =>
      field === 'position' ? stream.position : field === 'state' ? stream.state : stream.name,
    );
    return this.query.detail(campaignId);
  }

  async putOffer(
    campaignId: number,
    streamId: number,
    offerId: number,
    body: unknown,
  ): Promise<CampaignDetailDto> {
    const tree = await this.loadTree(campaignId);
    const stream = requireStream(tree, streamId);
    const existing = stream.offers.find((offer) => offer.offerId === offerId);
    const patch = parseOfferPatch(body, existing === undefined);

    if (!existing) {
      const catalog = await this.store.loadOfferCatalog([offerId]);
      if (!catalog.has(offerId)) {
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'unknown_offer',
          `Offer ${offerId} is not in the local catalog; fetch first`,
        );
      }
    }

    await this.applyPatch(campaignId, 'stream_offer', `${streamId}:${offerId}`, patch, (field) =>
      existing ? (field === 'share' ? existing.share : existing.state) : undefined,
    );
    return this.query.detail(campaignId);
  }

  /** Removing an offer means setting its share to 0, never dropping it from the flow. */
  async removeOffer(
    campaignId: number,
    streamId: number,
    offerId: number,
  ): Promise<CampaignDetailDto> {
    const tree = await this.loadTree(campaignId);
    const stream = requireStream(tree, streamId);
    const offer = stream.offers.find((item) => item.offerId === offerId);
    if (!offer) {
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'offer_not_found',
        `Offer ${offerId} is not attached to stream ${streamId}`,
      );
    }

    const key = `${streamId}:${offerId}`;
    const now = new Date().toISOString();
    await this.dataSource.transaction(async (manager) => {
      if (offer.share === 0) {
        await this.store.deleteChange(manager, campaignId, 'stream_offer', key, 'share');
      } else {
        await this.store.upsertChange(manager, campaignId, 'stream_offer', key, 'share', 0, now);
      }
      await this.store.deleteChange(manager, campaignId, 'stream_offer', key, 'state');
    });

    return this.query.detail(campaignId);
  }

  async revertField(
    campaignId: number,
    entityType: string,
    entityKey: string,
    field: string,
  ): Promise<CampaignDetailDto> {
    await this.requireCampaign(campaignId);
    const type = requireEntityType(entityType);
    const editable =
      type === 'campaign'
        ? isCampaignField(field)
        : type === 'stream'
          ? isStreamField(field)
          : isOfferField(field);
    if (!editable) throw invalidField(field, `is not editable on ${type}`);
    if (type === 'stream_offer' && !/^\d+:\d+$/.test(entityKey)) {
      throw invalidField('entityKey', 'must look like "<streamId>:<offerId>"');
    }

    await this.dataSource.transaction(async (manager) => {
      await this.store.deleteChange(manager, campaignId, type, entityKey, field);
    });
    return this.query.detail(campaignId);
  }

  async discard(campaignId: number): Promise<CampaignDetailDto> {
    await this.requireCampaign(campaignId);
    await this.dataSource.transaction(async (manager) => {
      await this.store.deleteChanges(manager, campaignId);
    });
    return this.query.detail(campaignId);
  }

  private async applyPatch(
    campaignId: number,
    entityType: ChangeEntityType,
    entityKey: string,
    patch: Record<string, unknown>,
    baseValue: (field: string) => unknown,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.dataSource.transaction(async (manager) => {
      for (const [field, value] of Object.entries(patch)) {
        if (JSON.stringify(value) === JSON.stringify(baseValue(field))) {
          await this.store.deleteChange(manager, campaignId, entityType, entityKey, field);
          continue;
        }
        await this.store.upsertChange(manager, campaignId, entityType, entityKey, field, value, now);
      }
    });
  }

  private async requireCampaign(campaignId: number): Promise<void> {
    const campaign = await this.store.loadCampaign(campaignId);
    if (!campaign) {
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'campaign_not_found',
        `Campaign ${campaignId} is not stored`,
      );
    }
  }

  private async loadTree(campaignId: number): Promise<CampaignTree> {
    const campaign = await this.store.loadCampaign(campaignId);
    if (!campaign) {
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'campaign_not_found',
        `Campaign ${campaignId} is not stored`,
      );
    }
    if (campaign.removedAt !== null) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        'campaign_removed',
        `Campaign ${campaignId} is removed in Keitaro`,
      );
    }
    const tree = await this.store.loadTree(campaignId);
    if (!tree) {
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'campaign_not_found',
        `Campaign ${campaignId} is not stored`,
      );
    }
    return tree;
  }
}

function requireStream(tree: CampaignTree, streamId: number): StreamShape {
  const stream = tree.streams.find((item) => item.id === streamId);
  if (!stream) {
    throw new ApiError(
      HttpStatus.NOT_FOUND,
      'stream_not_found',
      `Stream ${streamId} is not part of campaign ${tree.campaign.id}`,
    );
  }
  return stream;
}

function requireEntityType(value: string): ChangeEntityType {
  if (value === 'campaign' || value === 'stream' || value === 'stream_offer') return value;
  throw invalidField('entityType', 'must be campaign, stream or stream_offer');
}

function parseCampaignPatch(body: unknown): Partial<Record<CampaignField, string>> {
  const patch: Partial<Record<CampaignField, string>> = {};
  for (const [field, value] of Object.entries(readRecord(body))) {
    if (!isCampaignField(field)) throw invalidField(field, 'is not editable on campaign');
    patch[field] =
      field === 'alias'
        ? readAlias(value)
        : field === 'state'
          ? readState(value)
          : readTextField(value, field, field === 'notes' ? 2000 : 255);
  }
  if (Object.keys(patch).length === 0) throw invalidField('body', 'nothing to change');
  return patch;
}

function parseStreamPatch(body: unknown): Partial<Record<StreamField, string | number>> {
  const patch: Partial<Record<StreamField, string | number>> = {};
  for (const [field, value] of Object.entries(readRecord(body))) {
    if (!isStreamField(field)) throw invalidField(field, 'is not editable on stream');
    if (field === 'position') patch.position = readPosition(value);
    else if (field === 'state') patch.state = readState(value);
    else patch.name = readTextField(value, 'name', 255);
  }
  if (Object.keys(patch).length === 0) throw invalidField('body', 'nothing to change');
  return patch;
}

function parseOfferPatch(body: unknown, isNew: boolean): OfferPatch {
  const patch: OfferPatch = {};
  for (const [field, value] of Object.entries(readRecord(body))) {
    if (!isOfferField(field)) throw invalidField(field, 'is not editable on offer');
    if (field === 'share') patch.share = readShare(value);
    else patch.state = readState(value);
  }
  if (isNew) {
    if (patch.share === undefined) throw invalidField('share', 'is required for a new offer');
    patch.state ??= 'active';
  }
  if (Object.keys(patch).length === 0) throw invalidField('body', 'nothing to change');
  return patch;
}
