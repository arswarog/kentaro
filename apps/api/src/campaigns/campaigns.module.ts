import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/config.module.js';
import { KeitaroClient } from '../keitaro/keitaro.client.js';
import { CampaignsController, FetchController } from './campaigns.controller.js';
import { CampaignsQuery } from './campaigns.query.js';
import { CampaignsStore } from './campaigns.store.js';
import { FetchService } from './fetch.service.js';
import { PullService } from './pull.service.js';

@Module({
  imports: [AppConfigModule],
  controllers: [CampaignsController, FetchController],
  providers: [KeitaroClient, CampaignsStore, CampaignsQuery, FetchService, PullService],
})
export class CampaignsModule {}
