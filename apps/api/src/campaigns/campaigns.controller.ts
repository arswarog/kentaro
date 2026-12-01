import { Controller, Get, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import type {
  CampaignDetailDto,
  CampaignSummaryDto,
  FetchReport,
  RemoteCampaignDto,
} from './campaign.dto.js';
import { CampaignsQuery } from './campaigns.query.js';
import { FetchService } from './fetch.service.js';
import { PullService } from './pull.service.js';

@Controller('campaigns')
export class CampaignsController {
  constructor(
    private readonly query: CampaignsQuery,
    private readonly fetchService: FetchService,
    private readonly pullService: PullService,
  ) {}

  @Get()
  list(): Promise<CampaignSummaryDto[]> {
    return this.query.list();
  }

  @Get(':id')
  detail(@Param('id') rawId: string): Promise<CampaignDetailDto> {
    return this.query.detail(this.campaignId(rawId));
  }

  @Get(':id/remote')
  remote(@Param('id') rawId: string): Promise<RemoteCampaignDto> {
    return this.query.remote(this.campaignId(rawId));
  }

  @Post(':id/fetch')
  fetch(@Param('id') rawId: string): Promise<FetchReport> {
    return this.fetchService.fetchOne(this.campaignId(rawId));
  }

  @Post(':id/pull')
  pull(@Param('id') rawId: string): Promise<{ pulled: true }> {
    return this.pullService.pull(this.campaignId(rawId));
  }

  private campaignId(raw: string): number {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      throw new ApiError(
        HttpStatus.BAD_REQUEST,
        'invalid_campaign_id',
        `"${raw}" is not a campaign id`,
      );
    }
    return id;
  }
}

@Controller()
export class FetchController {
  constructor(private readonly fetchService: FetchService) {}

  @Post('fetch')
  fetchAll(): Promise<FetchReport> {
    return this.fetchService.fetchAll();
  }
}
