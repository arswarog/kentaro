import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error.js';
import { KeitaroClient } from '../keitaro/keitaro.client.js';
import type {
  KeitaroCampaign,
  KeitaroCampaignUpdate,
  KeitaroStream,
  KeitaroStreamUpdate,
} from '../keitaro/keitaro.types.js';
import {
  type CampaignTree,
  comparableTreeKey,
  normalizeCampaignTree,
  normalizeStream,
} from './campaign-tree.js';
import { CampaignsStore } from './campaigns.store.js';
import { OFFER_REMOVED_FIELD, applyChanges, isLocalField } from './draft.js';

@Injectable()
export class PushService {
  constructor(
    private readonly client: KeitaroClient,
    private readonly store: CampaignsStore,
    private readonly dataSource: DataSource,
  ) {}

  /** Sends pending edits to Keitaro, then makes them our version. */
  async push(campaignId: number): Promise<{ pushed: true; changes: number }> {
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

    const base = await this.store.loadTree(campaignId);
    if (!base) {
      throw new ApiError(
        HttpStatus.NOT_FOUND,
        'campaign_not_found',
        `Campaign ${campaignId} is not stored`,
      );
    }

    const changes = (await this.store.listChanges(campaignId)).filter(
      (change) => !isLocalField(change.field),
    );
    if (changes.length === 0) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'no_changes', 'There are no pending changes');
    }

    const [remoteCampaign, remoteStreams] = await Promise.all([
      this.client.getCampaign(campaignId),
      this.client.listCampaignStreams(campaignId),
    ]);
    const remoteTree =
      remoteCampaign === null
        ? null
        : normalizeCampaignTree(remoteCampaign, remoteStreams, base.campaign.trafficSourceName);
    if (!remoteTree || comparableTreeKey(remoteTree) !== comparableTreeKey(base)) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        'remote_changed',
        'Keitaro changed since the last fetch: fetch the campaign and apply the remote version first',
      );
    }

    const merged = applyChanges(base, changes);

    const campaignChanges = changes.filter((change) => change.entityType === 'campaign');
    let updatedCampaign: KeitaroCampaign | null = null;
    if (campaignChanges.length > 0) {
      const body: KeitaroCampaignUpdate = {};
      for (const change of campaignChanges) {
        if (change.field === 'name') body.name = String(change.value);
        else if (change.field === 'alias') body.alias = String(change.value);
        else if (change.field === 'state') body.state = String(change.value);
        else if (change.field === 'notes') body.notes = String(change.value);
      }
      updatedCampaign = await this.client.updateCampaign(campaignId, body);
    }

    const touchedStreams = new Set<number>();
    for (const change of changes) {
      if (change.entityType === 'stream' || change.entityType === 'stream_offer') {
        touchedStreams.add(Number(change.entityKey.split(':')[0]));
      }
    }

    const updatedStreams = new Map<number, KeitaroStream>();
    for (const streamId of touchedStreams) {
      const mergedStream = merged.streams.find((stream) => stream.id === streamId);
      if (!mergedStream) continue;

      const body: KeitaroStreamUpdate = {};
      for (const change of changes) {
        if (change.entityType !== 'stream' || Number(change.entityKey) !== streamId) continue;
        if (change.field === 'name') body.name = String(change.value);
        else if (change.field === 'state') body.state = String(change.value);
        else if (change.field === 'position') body.position = Number(change.value);
      }

      const hasOfferChanges = changes.some(
        (change) =>
          change.entityType === 'stream_offer' &&
          Number(change.entityKey.split(':')[0]) === streamId,
      );
      if (hasOfferChanges) {
        const removedOfferIds = new Set<number>();
        for (const change of changes) {
          if (change.entityType !== 'stream_offer' || change.field !== OFFER_REMOVED_FIELD) {
            continue;
          }
          if (change.value !== true) continue;
          const [streamPart, offerPart] = change.entityKey.split(':');
          if (Number(streamPart) !== streamId) continue;
          removedOfferIds.add(Number(offerPart));
        }
        body.offers = mergedStream.offers
          .filter((offer) => !removedOfferIds.has(offer.offerId))
          .map((offer) => ({
            offer_id: offer.offerId,
            share: offer.share,
            state: offer.state,
          }));
      }

      updatedStreams.set(streamId, await this.client.updateStream(streamId, body));
    }

    const finalTree: CampaignTree = {
      campaign:
        updatedCampaign === null
          ? merged.campaign
          : normalizeCampaignTree(updatedCampaign, [], base.campaign.trafficSourceName).campaign,
      streams: base.streams.map((stream) => {
        const updated = updatedStreams.get(stream.id);
        return updated ? normalizeStream(updated) : stream;
      }),
    };

    const now = new Date().toISOString();
    await this.dataSource.transaction(async (manager) => {
      await this.store.writeTree(manager, finalTree, now);
      await this.store.deletePendingChanges(manager, campaignId);
      await this.store.pruneOrphanLocalChanges(manager, campaignId);
      await this.store.deleteSnapshot(manager, campaignId);
    });

    return { pushed: true, changes: changes.length };
  }
}
