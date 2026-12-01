import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import type {
  CampaignDetailDto,
  CampaignSummaryDto,
  OfferCatalogItemDto,
  OfferLineDto,
  RemoteCampaignDto,
  StreamDto,
} from './campaign.dto.js';
import type { CampaignTree } from './campaign-tree.js';
import { type OfferCatalogRow, CampaignsStore } from './campaigns.store.js';
import { applyChanges, isLocalField } from './draft.js';

@Injectable()
export class CampaignsQuery {
  constructor(private readonly store: CampaignsStore) {}

  list(): Promise<CampaignSummaryDto[]> {
    return this.store.listSummaries();
  }

  async detail(campaignId: number): Promise<CampaignDetailDto> {
    const campaign = await this.store.loadCampaign(campaignId);
    if (!campaign) {
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'campaign_not_found',
        `Campaign ${campaignId} is not stored`,
      );
    }

    const snapshot = await this.store.getSnapshot(campaignId);
    const changes = await this.store.listChanges(campaignId);
    const visibleChanges = changes.filter((change) => !isLocalField(change.field));
    const base = campaign.removedAt === null ? await this.store.loadTree(campaignId) : null;

    const common = {
      sameAsRemote: snapshot === null,
      remoteFetchedAt: snapshot?.fetchedAt ?? null,
    };

    if (!base) {
      return {
        campaign,
        streams: await this.store.loadStreams(campaignId),
        changes: [],
        ...common,
      };
    }

    const merged = applyChanges(base, changes);
    const fixedKeys = await this.store.loadFixedKeys(campaignId);
    const removedKeys = await this.store.loadRemovedKeys(campaignId);
    const softDeleted = await this.store.loadSoftDeletedOffers(campaignId);

    const catalogIds = new Set<number>();
    for (const stream of merged.streams) {
      for (const offer of stream.offers) catalogIds.add(offer.offerId);
    }
    for (const row of softDeleted) catalogIds.add(row.offerId);
    const catalog = await this.store.loadOfferCatalog([...catalogIds]);

    const softDeletedByStream = new Map<number, typeof softDeleted>();
    for (const row of softDeleted) {
      const list = softDeletedByStream.get(row.streamId) ?? [];
      list.push(row);
      softDeletedByStream.set(row.streamId, list);
    }

    const streams: StreamDto[] = merged.streams.map((stream) => {
      const offers: OfferLineDto[] = stream.offers.map((offer) => {
        const key = `${stream.id}:${offer.offerId}`;
        const removed = removedKeys.has(key);
        const row: OfferCatalogRow | undefined = catalog.get(offer.offerId);
        return {
          offerId: offer.offerId,
          share: offer.share,
          state: offer.state,
          name: row?.name ?? null,
          payoutValue: row?.payoutValue ?? null,
          payoutCurrency: row?.payoutCurrency ?? null,
          country: row?.country ?? null,
          fixed: !removed && fixedKeys.has(key),
          removed,
        };
      });
      const present = new Set(offers.map((offer) => offer.offerId));
      for (const row of softDeletedByStream.get(stream.id) ?? []) {
        if (present.has(row.offerId)) continue;
        const catalogOffer = catalog.get(row.offerId);
        offers.push({
          offerId: row.offerId,
          share: row.share,
          state: row.state,
          name: catalogOffer?.name ?? null,
          payoutValue: catalogOffer?.payoutValue ?? null,
          payoutCurrency: catalogOffer?.payoutCurrency ?? null,
          country: catalogOffer?.country ?? null,
          fixed: false,
          removed: true,
        });
      }
      offers.sort((a, b) => a.offerId - b.offerId);
      return {
        id: stream.id,
        position: stream.position,
        name: stream.name,
        state: stream.state,
        type: stream.type,
        schema: stream.schema,
        actionType: stream.actionType,
        actionPayload: stream.actionPayload,
        weight: stream.weight,
        offers,
      };
    });

    return {
      campaign: { ...merged.campaign, syncedAt: campaign.syncedAt, removedAt: campaign.removedAt },
      streams,
      changes: visibleChanges,
      ...common,
    };
  }

  async offers(query: string): Promise<OfferCatalogItemDto[]> {
    const rows = await this.store.searchOffers(query);
    return rows.map((row) => ({
      id: row.offerId,
      name: row.name,
      state: row.state,
      payoutValue: row.payoutValue,
      payoutCurrency: row.payoutCurrency,
      country: row.country,
    }));
  }

  async remote(campaignId: number): Promise<RemoteCampaignDto> {
    const snapshot = await this.store.getSnapshot(campaignId);
    if (!snapshot) {
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'no_remote_version',
        `No fetched Keitaro version for campaign ${campaignId}`,
      );
    }
    if (snapshot.removed) {
      return {
        fetchedAt: snapshot.fetchedAt,
        removedInRemote: true,
        campaign: null,
        streams: [],
      };
    }

    const tree = JSON.parse(snapshot.payloadJson) as CampaignTree;
    const catalog = await this.store.loadOfferCatalog([
      ...new Set(tree.streams.flatMap((stream) => stream.offers.map((offer) => offer.offerId))),
    ]);

    return {
      fetchedAt: snapshot.fetchedAt,
      removedInRemote: false,
      campaign: tree.campaign,
      streams: tree.streams.map((stream): StreamDto => {
        const offers = stream.offers.map((offer) => {
          const catalogOffer: OfferCatalogRow | undefined = catalog.get(offer.offerId);
          return {
            offerId: offer.offerId,
            share: offer.share,
            state: offer.state,
            name: catalogOffer?.name ?? null,
            payoutValue: catalogOffer?.payoutValue ?? null,
            payoutCurrency: catalogOffer?.payoutCurrency ?? null,
            country: catalogOffer?.country ?? null,
            fixed: false,
            removed: false,
          };
        });
        return {
          id: stream.id,
          position: stream.position,
          name: stream.name,
          state: stream.state,
          type: stream.type,
          schema: stream.schema,
          actionType: stream.actionType,
          actionPayload: stream.actionPayload,
          weight: stream.weight,
          offers,
        };
      }),
    };
  }
}
