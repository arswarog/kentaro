import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { ApiError } from '../common/api-error.js';
import type { CampaignDetailDto } from './campaign.dto.js';
import type { CampaignTree, StreamShape } from './campaign-tree.js';
import { CampaignsQuery } from './campaigns.query.js';
import { CampaignsStore } from './campaigns.store.js';
import {
  OFFER_FIXED_FIELD,
  OFFER_REMOVED_FIELD,
  type CampaignField,
  type ChangeEntityType,
  type StreamField,
  applyChanges,
  invalidField,
  isCampaignField,
  isLocalField,
  isOfferField,
  isStreamField,
  readAlias,
  readPosition,
  readRecord,
  readShare,
  readState,
  readTextField,
} from './draft.js';
import { SHARE_TOTAL, planShares } from './share-plan.js';

type OfferPatch = Partial<{ share: number; state: 'active' | 'disabled' }>;
type OfferPatchMode = 'new' | 'existing';

@Injectable()
export class DraftService {
  constructor(
    private readonly store: CampaignsStore,
    private readonly query: CampaignsQuery,
    private readonly dataSource: DataSource,
  ) {}

  async updateCampaign(campaignId: number, body: unknown): Promise<CampaignDetailDto> {
    const patch = parseCampaignPatch(body);
    await this.dataSource.transaction(async (manager) => {
      const tree = await this.loadTree(campaignId, manager);
      await this.applyPatch(
        manager,
        campaignId,
        'campaign',
        String(campaignId),
        patch,
        (field) => tree.campaign[field as CampaignField],
      );
    });
    return this.query.detail(campaignId);
  }

  async updateStream(
    campaignId: number,
    streamId: number,
    body: unknown,
  ): Promise<CampaignDetailDto> {
    const patch = parseStreamPatch(body);
    await this.dataSource.transaction(async (manager) => {
      const tree = await this.loadTree(campaignId, manager);
      const stream = requireStream(tree, streamId);
      await this.applyPatch(manager, campaignId, 'stream', String(streamId), patch, (field) =>
        field === 'position' ? stream.position : field === 'state' ? stream.state : stream.name,
      );
    });
    return this.query.detail(campaignId);
  }

  async putOffer(
    campaignId: number,
    streamId: number,
    offerId: number,
    body: unknown,
  ): Promise<CampaignDetailDto> {
    const now = new Date().toISOString();
    await this.dataSource.transaction(async (manager) => {
      const base = await this.loadTree(campaignId, manager);
      const merged = await this.mergedTree(campaignId, manager, base);
      const stream = requireStream(merged, streamId);
      const existing = stream.offers.find((offer) => offer.offerId === offerId);
      const patch = parseOfferPatch(body, existing ? 'existing' : 'new');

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

      const key = `${streamId}:${offerId}`;
      const removedKeys = await this.store.loadRemovedKeys(campaignId, manager);
      if (removedKeys.has(key)) {
        throw invalidField('removed', 'offer is removed; return it first');
      }
      const baseOffer = requireStream(base, streamId).offers.find(
        (offer) => offer.offerId === offerId,
      );

      if (patch.state !== undefined) {
        await this.applyPatch(manager, campaignId, 'stream_offer', key, { state: patch.state }, () =>
          existing?.state,
        );
      }
      if (!existing) {
        await this.store.deleteChange(manager, campaignId, 'stream_offer', key, OFFER_FIXED_FIELD);
        await this.rebalance(manager, campaignId, base, streamId, now, [offerId]);
        return;
      }

      if (patch.share === undefined) return;

      const share = patch.share;
      if (share === 0) {
        throw invalidField('share', 'must be at least 1; use the remove action');
      }
      if (existing.share === share) return;

      const fixedKeys = await this.store.loadFixedKeys(campaignId, manager);
      const movableIds = stream.offers
        .filter(
          (offer) =>
            offer.share > 0 &&
            !removedKeys.has(`${streamId}:${offer.offerId}`) &&
            !fixedKeys.has(`${streamId}:${offer.offerId}`),
        )
        .map((offer) => offer.offerId);
      if (movableIds.length === 1 && movableIds[0] === offerId) {
        throw invalidField(
          'share',
          'this is the only unfixed offer: its share is forced by the fixed ones',
        );
      }

      await this.store.upsertChange(
        manager,
        campaignId,
        'stream_offer',
        key,
        OFFER_FIXED_FIELD,
        true,
        now,
      );
      await this.writeShareChange(
        manager,
        campaignId,
        streamId,
        offerId,
        baseOffer?.share,
        share,
        now,
      );
      await this.rebalance(manager, campaignId, base, streamId, now);
    });

    return this.query.detail(campaignId);
  }

  async setOfferFixed(
    campaignId: number,
    streamId: number,
    offerId: number,
    fixed: boolean,
  ): Promise<CampaignDetailDto> {
    const now = new Date().toISOString();
    await this.dataSource.transaction(async (manager) => {
      const base = await this.loadTree(campaignId, manager);
      const merged = await this.mergedTree(campaignId, manager, base);
      const offer = requireStream(merged, streamId).offers.find(
        (item) => item.offerId === offerId,
      );
      if (!offer) {
        throw new ApiError(
          HttpStatus.NOT_FOUND,
          'offer_not_found',
          `Offer ${offerId} is not attached to stream ${streamId}`,
        );
      }

      const key = `${streamId}:${offerId}`;
      const removedKeys = await this.store.loadRemovedKeys(campaignId, manager);
      if (removedKeys.has(key)) {
        throw invalidField('fixed', 'offer is removed; return it first');
      }
      if (!fixed) {
        await this.store.deleteChange(manager, campaignId, 'stream_offer', key, OFFER_FIXED_FIELD);
        if (offer.share > 0) await this.rebalance(manager, campaignId, base, streamId, now);
        return;
      }
      if (offer.share === 0) {
        throw invalidField('fixed', 'cannot fix an offer with share 0');
      }
      await this.store.upsertChange(
        manager,
        campaignId,
        'stream_offer',
        key,
        OFFER_FIXED_FIELD,
        true,
        now,
      );
    });

    return this.query.detail(campaignId);
  }

  /** Marks the offer removed: keeps its share, excludes it from the split and deletes it in Keitaro on push. */
  async removeOffer(
    campaignId: number,
    streamId: number,
    offerId: number,
  ): Promise<CampaignDetailDto> {
    return this.setOfferRemoved(campaignId, streamId, offerId, true);
  }

  async setOfferRemoved(
    campaignId: number,
    streamId: number,
    offerId: number,
    removed: boolean,
  ): Promise<CampaignDetailDto> {
    const now = new Date().toISOString();
    await this.dataSource.transaction(async (manager) => {
      const base = await this.loadTree(campaignId, manager);
      const merged = await this.mergedTree(campaignId, manager, base);
      const mergedOffer = requireStream(merged, streamId).offers.find(
        (item) => item.offerId === offerId,
      );
      const key = `${streamId}:${offerId}`;
      const marked = (await this.store.loadRemovedKeys(campaignId, manager)).has(key);
      const stored = await this.store.findStreamOffer(streamId, offerId, manager);

      if (removed) {
        if (marked) return;
        if (!mergedOffer && !stored) {
          throw new ApiError(
            HttpStatus.NOT_FOUND,
            'offer_not_found',
            `Offer ${offerId} is not attached to stream ${streamId}`,
          );
        }
        await this.markRemovedWithin(
          manager,
          campaignId,
          base,
          streamId,
          offerId,
          mergedOffer?.share ?? 0,
          now,
        );
        return;
      }

      await this.store.deleteChange(manager, campaignId, 'stream_offer', key, OFFER_REMOVED_FIELD);
      await this.store.deleteChange(manager, campaignId, 'stream_offer', key, OFFER_FIXED_FIELD);

      if (!mergedOffer && !stored) {
        throw new ApiError(
          HttpStatus.NOT_FOUND,
          'offer_not_found',
          `Offer ${offerId} is not attached to stream ${streamId}`,
        );
      }
      if (mergedOffer && !marked && mergedOffer.share > 0) return;
      if (!mergedOffer) {
        await this.applyPatch(
          manager,
          campaignId,
          'stream_offer',
          key,
          { state: 'active' },
          () => stored?.state,
        );
      }
      await this.rebalance(manager, campaignId, base, streamId, now, [offerId]);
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
    if (isLocalField(field)) {
      throw invalidField(field, 'is a local field and cannot be reverted here');
    }
    if (type === 'stream_offer' && field === 'share') {
      throw invalidField(
        'share',
        'is recomputed; discard the draft or enter a share to fix the offer',
      );
    }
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
      await this.store.deletePendingChanges(manager, campaignId);
      await this.store.pruneOrphanLocalChanges(manager, campaignId);
    });
    return this.query.detail(campaignId);
  }

  /**
   * A pull replaces the base tree, so pending share/removal edits can leave a stream
   * without a 100% split. Recompute movable shares against the new base; fixed offers
   * keep their merged share, removed offers stay out of the split.
   */
  async rebalanceAfterPull(
    campaignId: number,
    manager: EntityManager,
    now: string,
  ): Promise<void> {
    const changes = await this.store.listChanges(campaignId, manager);
    const streamIds = new Set<number>();
    for (const change of changes) {
      if (change.entityType !== 'stream_offer') continue;
      const affectsSplit =
        change.field === 'share' ||
        (change.field === OFFER_REMOVED_FIELD && change.value === true);
      if (!affectsSplit) continue;
      streamIds.add(Number(change.entityKey.split(':')[0]));
    }
    if (streamIds.size === 0) return;

    const base = await this.loadTree(campaignId, manager);
    const known = new Set(base.streams.map((stream) => stream.id));
    for (const streamId of [...streamIds].sort((a, b) => a - b)) {
      if (known.has(streamId)) await this.rebalance(manager, campaignId, base, streamId, now);
    }
  }

  /** Marks the offer removed without touching its share and redistributes what is left. */
  private async markRemovedWithin(
    manager: EntityManager,
    campaignId: number,
    base: CampaignTree,
    streamId: number,
    offerId: number,
    share: number,
    now: string,
  ): Promise<void> {
    const key = `${streamId}:${offerId}`;
    await this.store.upsertChange(
      manager,
      campaignId,
      'stream_offer',
      key,
      OFFER_REMOVED_FIELD,
      true,
      now,
    );
    await this.store.deleteChange(manager, campaignId, 'stream_offer', key, OFFER_FIXED_FIELD);
    if (share > 0) await this.rebalance(manager, campaignId, base, streamId, now);
  }

  /** Recomputes shares of all movable offers so the stream sums up to 100. */
  private async rebalance(
    manager: EntityManager,
    campaignId: number,
    base: CampaignTree,
    streamId: number,
    now: string,
    extraActiveIds: number[] = [],
  ): Promise<void> {
    const merged = await this.mergedTree(campaignId, manager, base);
    const stream = requireStream(merged, streamId);
    const baseStream = requireStream(base, streamId);
    const fixedKeys = await this.store.loadFixedKeys(campaignId, manager);
    const removedKeys = await this.store.loadRemovedKeys(campaignId, manager);

    const fixedShares = new Map<number, number>();
    const activeIds = new Set<number>();
    for (const offer of stream.offers) {
      if (offer.share <= 0) continue;
      if (removedKeys.has(`${streamId}:${offer.offerId}`)) continue;
      activeIds.add(offer.offerId);
      if (fixedKeys.has(`${streamId}:${offer.offerId}`)) {
        fixedShares.set(offer.offerId, offer.share);
      }
    }
    for (const offerId of extraActiveIds) {
      if (removedKeys.has(`${streamId}:${offerId}`)) continue;
      activeIds.add(offerId);
    }

    const plan = planShares([...activeIds], fixedShares);
    if (!plan.ok) {
      const fixedSum = [...fixedShares.values()].reduce((sum, share) => sum + share, 0);
      const movable = [...activeIds].filter((offerId) => !fixedShares.has(offerId)).length;
      const budget = SHARE_TOTAL - fixedSum;
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'share_split_impossible',
        plan.error === 'budget_exceeded'
          ? `fixed offers take ${fixedSum}% of ${SHARE_TOTAL}`
          : `budget ${budget}% cannot be split across ${movable} unfixed offer(s)`,
      );
    }

    const baseShares = new Map(baseStream.offers.map((offer) => [offer.offerId, offer.share]));
    for (const [offerId, share] of plan.shares) {
      await this.writeShareChange(
        manager,
        campaignId,
        streamId,
        offerId,
        baseShares.get(offerId),
        share,
        now,
      );
    }
  }

  private async writeShareChange(
    manager: EntityManager,
    campaignId: number,
    streamId: number,
    offerId: number,
    baseShare: number | undefined,
    share: number,
    now: string,
  ): Promise<void> {
    const key = `${streamId}:${offerId}`;
    if (baseShare === share) {
      await this.store.deleteChange(manager, campaignId, 'stream_offer', key, 'share');
      return;
    }
    await this.store.upsertChange(manager, campaignId, 'stream_offer', key, 'share', share, now);
  }

  private async mergedTree(
    campaignId: number,
    manager: EntityManager,
    base?: CampaignTree,
  ): Promise<CampaignTree> {
    const tree = base ?? (await this.loadTree(campaignId, manager));
    const changes = await this.store.listChanges(campaignId, manager);
    return applyChanges(tree, changes);
  }

  private async applyPatch(
    manager: EntityManager,
    campaignId: number,
    entityType: ChangeEntityType,
    entityKey: string,
    patch: Record<string, unknown>,
    baseValue: (field: string) => unknown,
  ): Promise<void> {
    const now = new Date().toISOString();
    for (const [field, value] of Object.entries(patch)) {
      if (JSON.stringify(value) === JSON.stringify(baseValue(field))) {
        await this.store.deleteChange(manager, campaignId, entityType, entityKey, field);
        continue;
      }
      await this.store.upsertChange(manager, campaignId, entityType, entityKey, field, value, now);
    }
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

  private async loadTree(
    campaignId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<CampaignTree> {
    const campaign = await this.store.loadCampaign(campaignId, manager);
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
    const tree = await this.store.loadTree(campaignId, manager);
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

function parseOfferPatch(body: unknown, mode: OfferPatchMode): OfferPatch {
  const patch: OfferPatch = {};
  for (const [field, value] of Object.entries(readRecord(body))) {
    if (field === 'share') {
      const share = readShare(value);
      if (mode === 'new' && share !== 0) {
        throw invalidField('share', 'is computed when an offer is added');
      }
      patch.share = share;
    } else if (field === 'state') {
      patch.state = readState(value);
    } else {
      throw invalidField(field, 'is not editable on offer');
    }
  }
  if (mode === 'new') {
    if (patch.state !== undefined && patch.state !== 'active') {
      throw invalidField('state', 'must be "active" for a new offer');
    }
    patch.state = 'active';
  }
  if (Object.keys(patch).length === 0) throw invalidField('body', 'nothing to change');
  return patch;
}
