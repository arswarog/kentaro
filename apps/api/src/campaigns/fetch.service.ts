import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error.js';
import { KeitaroClient } from '../keitaro/keitaro.client.js';
import type { FetchReport, FetchResultItem } from './campaign.dto.js';
import { type CampaignTree, comparableTreeKey, normalizeCampaignTree } from './campaign-tree.js';
import { CampaignsStore } from './campaigns.store.js';

@Injectable()
export class FetchService {
  private inFlight = false;

  constructor(
    private readonly client: KeitaroClient,
    private readonly store: CampaignsStore,
    private readonly dataSource: DataSource,
  ) {}

  /** git fetch for every campaign visible to the API key. */
  async fetchAll(): Promise<FetchReport> {
    return this.runExclusive(async () => {
      const now = new Date().toISOString();
      const [campaigns, offers, sources] = await Promise.all([
        this.client.listCampaigns(),
        this.client.listOffers(),
        this.client.listTrafficSources(),
      ]);
      const sourceNames = new Map(sources.map((source) => [source.id, source.name]));

      const trees: CampaignTree[] = [];
      for (const campaign of campaigns) {
        const streams = await this.client.listCampaignStreams(campaign.id);
        trees.push(
          normalizeCampaignTree(
            campaign,
            streams,
            campaign.traffic_source_id === null
              ? null
              : (sourceNames.get(campaign.traffic_source_id) ?? null),
          ),
        );
      }

      return this.dataSource.transaction(async (manager) => {
        await this.store.upsertCatalog(manager, offers, now);
        const results: FetchResultItem[] = [];

        for (const tree of trees) {
          const local = await this.store.loadTree(tree.campaign.id, manager);
          if (local === null) {
            await this.store.writeTree(manager, tree, now);
            results.push({ id: tree.campaign.id, status: 'added' });
            continue;
          }
          if (comparableTreeKey(local) === comparableTreeKey(tree)) {
            await this.store.touchSynced(manager, tree, now);
            await this.store.deleteSnapshot(manager, tree.campaign.id);
            results.push({ id: tree.campaign.id, status: 'unchanged' });
            continue;
          }
          await this.store.putSnapshot(manager, {
            campaignId: tree.campaign.id,
            fetchedAt: now,
            remoteUpdatedAt: tree.campaign.remoteUpdatedAt,
            removed: false,
            payloadJson: JSON.stringify(tree),
          });
          results.push({ id: tree.campaign.id, status: 'pending' });
        }

        const fetchedIds = new Set(trees.map((tree) => tree.campaign.id));
        for (const campaignId of await this.store.loadActiveCampaignIds(manager)) {
          if (fetchedIds.has(campaignId)) continue;
          await this.store.putSnapshot(manager, {
            campaignId,
            fetchedAt: now,
            remoteUpdatedAt: null,
            removed: true,
            payloadJson: JSON.stringify({ removed: true }),
          });
          results.push({ id: campaignId, status: 'removed' });
        }

        return {
          campaigns: trees.length,
          streams: trees.reduce((sum, tree) => sum + tree.streams.length, 0),
          offers: offers.length,
          results,
        };
      });
    });
  }

  /** git fetch for a single campaign. */
  async fetchOne(campaignId: number): Promise<FetchReport> {
    return this.runExclusive(async () => {
      const now = new Date().toISOString();
      const [campaign, offers, sources] = await Promise.all([
        this.client.getCampaign(campaignId),
        this.client.listOffers(),
        this.client.listTrafficSources(),
      ]);
      const sourceNames = new Map(sources.map((source) => [source.id, source.name]));
      const streams = campaign === null ? [] : await this.client.listCampaignStreams(campaignId);
      const tree =
        campaign === null
          ? null
          : normalizeCampaignTree(
              campaign,
              streams,
              campaign.traffic_source_id === null
                ? null
                : (sourceNames.get(campaign.traffic_source_id) ?? null),
            );

      return this.dataSource.transaction(async (manager) => {
        await this.store.upsertCatalog(manager, offers, now);

        if (tree === null) {
          const local = await this.store.loadTree(campaignId, manager);
          if (local === null) {
            throw new ApiError(
              HttpStatus.NOT_FOUND,
              'campaign_not_found',
              `Campaign ${campaignId} is neither stored nor present in Keitaro`,
            );
          }
          await this.store.putSnapshot(manager, {
            campaignId,
            fetchedAt: now,
            remoteUpdatedAt: null,
            removed: true,
            payloadJson: JSON.stringify({ removed: true }),
          });
          return {
            campaigns: 1,
            streams: 0,
            offers: offers.length,
            results: [{ id: campaignId, status: 'removed' }],
          };
        }

        const local = await this.store.loadTree(campaignId, manager);
        let item: FetchResultItem;
        if (local === null) {
          await this.store.writeTree(manager, tree, now);
          item = { id: campaignId, status: 'added' };
        } else if (comparableTreeKey(local) === comparableTreeKey(tree)) {
          await this.store.touchSynced(manager, tree, now);
          await this.store.deleteSnapshot(manager, campaignId);
          item = { id: campaignId, status: 'unchanged' };
        } else {
          await this.store.putSnapshot(manager, {
            campaignId,
            fetchedAt: now,
            remoteUpdatedAt: tree.campaign.remoteUpdatedAt,
            removed: false,
            payloadJson: JSON.stringify(tree),
          });
          item = { id: campaignId, status: 'pending' };
        }

        return {
          campaigns: 1,
          streams: tree.streams.length,
          offers: offers.length,
          results: [item],
        };
      });
    });
  }

  private async runExclusive<T>(work: () => Promise<T>): Promise<T> {
    if (this.inFlight) {
      throw new ApiError(HttpStatus.CONFLICT, 'fetch_in_progress', 'A fetch is already running');
    }
    this.inFlight = true;
    try {
      return await work();
    } finally {
      this.inFlight = false;
    }
  }
}
