import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error.js';
import type { CampaignTree } from './campaign-tree.js';
import { CampaignsStore } from './campaigns.store.js';
import { DraftService } from './draft.service.js';

@Injectable()
export class PullService {
  constructor(
    private readonly store: CampaignsStore,
    private readonly draftService: DraftService,
    private readonly dataSource: DataSource,
  ) {}

  /** git pull (fast-forward): apply the fetched Keitaro snapshot to our version. */
  async pull(campaignId: number): Promise<{ pulled: true }> {
    const now = new Date().toISOString();

    return this.dataSource.transaction(async (manager) => {
      const snapshot = await this.store.getSnapshot(campaignId, manager);
      if (!snapshot) {
        throw new ApiError(
          HttpStatus.NOT_FOUND,
          'no_remote_version',
          `No fetched Keitaro version for campaign ${campaignId}`,
        );
      }

      if (snapshot.removed) {
        await this.store.markRemoved(manager, campaignId, now);
      } else {
        await this.store.writeTree(manager, JSON.parse(snapshot.payloadJson) as CampaignTree, now);
        await this.draftService.rebalanceAfterPull(campaignId, manager, now);
      }

      await this.store.deleteSnapshot(manager, campaignId);
      return { pulled: true };
    });
  }
}
