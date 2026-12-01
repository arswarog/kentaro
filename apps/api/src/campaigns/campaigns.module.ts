import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/config.module.js';
import { KeitaroClient } from '../keitaro/keitaro.client.js';
import { CampaignCreateService } from './campaign-create.service.js';
import { CampaignsController, FetchController } from './campaigns.controller.js';
import { CampaignsQuery } from './campaigns.query.js';
import { CreateOptionsController } from './create-options.controller.js';
import { CampaignsStore } from './campaigns.store.js';
import { DraftService } from './draft.service.js';
import { FetchService } from './fetch.service.js';
import { OffersController } from './offers.controller.js';
import { PullService } from './pull.service.js';
import { PushService } from './push.service.js';

@Module({
  imports: [AppConfigModule],
  controllers: [
    CampaignsController,
    FetchController,
    OffersController,
    CreateOptionsController,
  ],
  providers: [
    KeitaroClient,
    CampaignsStore,
    CampaignsQuery,
    CampaignCreateService,
    DraftService,
    FetchService,
    PullService,
    PushService,
  ],
})
export class CampaignsModule {}
