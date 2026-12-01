import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/config.module.js';
import { KeitaroClient } from '../keitaro/keitaro.client.js';
import { CampaignsController, FetchController } from './campaigns.controller.js';
import { CampaignsQuery } from './campaigns.query.js';
import { CampaignsStore } from './campaigns.store.js';
import { DraftService } from './draft.service.js';
import { FetchService } from './fetch.service.js';
import { OffersController } from './offers.controller.js';
import { PullService } from './pull.service.js';
import { PushService } from './push.service.js';

@Module({
  imports: [AppConfigModule],
  controllers: [CampaignsController, FetchController, OffersController],
  providers: [
    KeitaroClient,
    CampaignsStore,
    CampaignsQuery,
    DraftService,
    FetchService,
    PullService,
    PushService,
  ],
})
export class CampaignsModule {}
