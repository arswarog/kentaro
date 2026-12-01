import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import type {
  CampaignDetailDto,
  CampaignSummaryDto,
  FetchReport,
  RemoteCampaignDto,
} from './campaign.dto.js';
import { CampaignCreateService } from './campaign-create.service.js';
import { CampaignsQuery } from './campaigns.query.js';
import { DraftService } from './draft.service.js';
import { readFixed, readRemoved } from './draft.js';
import { FetchService } from './fetch.service.js';
import { PullService } from './pull.service.js';
import { PushService } from './push.service.js';

@Controller('campaigns')
export class CampaignsController {
  constructor(
    private readonly query: CampaignsQuery,
    private readonly fetchService: FetchService,
    private readonly pullService: PullService,
    private readonly draftService: DraftService,
    private readonly pushService: PushService,
    private readonly createService: CampaignCreateService,
  ) {}

  @Get()
  list(): Promise<CampaignSummaryDto[]> {
    return this.query.list();
  }

  @Post()
  create(@Body() body: unknown): Promise<CampaignDetailDto> {
    return this.createService.create(body);
  }

  @Get(':id')
  detail(@Param('id') rawId: string): Promise<CampaignDetailDto> {
    return this.query.detail(this.positiveId(rawId, 'invalid_campaign_id'));
  }

  @Get(':id/remote')
  remote(@Param('id') rawId: string): Promise<RemoteCampaignDto> {
    return this.query.remote(this.positiveId(rawId, 'invalid_campaign_id'));
  }

  @Post(':id/fetch')
  fetch(@Param('id') rawId: string): Promise<FetchReport> {
    return this.fetchService.fetchOne(this.positiveId(rawId, 'invalid_campaign_id'));
  }

  @Post(':id/pull')
  pull(@Param('id') rawId: string): Promise<{ pulled: true }> {
    return this.pullService.pull(this.positiveId(rawId, 'invalid_campaign_id'));
  }

  @Patch(':id')
  updateCampaign(
    @Param('id') rawId: string,
    @Body() body: unknown,
  ): Promise<CampaignDetailDto> {
    return this.draftService.updateCampaign(
      this.positiveId(rawId, 'invalid_campaign_id'),
      body,
    );
  }

  @Patch(':id/streams/:streamId')
  updateStream(
    @Param('id') rawId: string,
    @Param('streamId') rawStreamId: string,
    @Body() body: unknown,
  ): Promise<CampaignDetailDto> {
    return this.draftService.updateStream(
      this.positiveId(rawId, 'invalid_campaign_id'),
      this.positiveId(rawStreamId, 'invalid_stream_id'),
      body,
    );
  }

  @Put(':id/streams/:streamId/offers/:offerId')
  putOffer(
    @Param('id') rawId: string,
    @Param('streamId') rawStreamId: string,
    @Param('offerId') rawOfferId: string,
    @Body() body: unknown,
  ): Promise<CampaignDetailDto> {
    return this.draftService.putOffer(
      this.positiveId(rawId, 'invalid_campaign_id'),
      this.positiveId(rawStreamId, 'invalid_stream_id'),
      this.positiveId(rawOfferId, 'invalid_offer_id'),
      body,
    );
  }

  @Put(':id/streams/:streamId/offers/:offerId/fixed')
  setOfferFixed(
    @Param('id') rawId: string,
    @Param('streamId') rawStreamId: string,
    @Param('offerId') rawOfferId: string,
    @Body() body: unknown,
  ): Promise<CampaignDetailDto> {
    return this.draftService.setOfferFixed(
      this.positiveId(rawId, 'invalid_campaign_id'),
      this.positiveId(rawStreamId, 'invalid_stream_id'),
      this.positiveId(rawOfferId, 'invalid_offer_id'),
      readFixed(body),
    );
  }

  @Put(':id/streams/:streamId/offers/:offerId/removed')
  setOfferRemoved(
    @Param('id') rawId: string,
    @Param('streamId') rawStreamId: string,
    @Param('offerId') rawOfferId: string,
    @Body() body: unknown,
  ): Promise<CampaignDetailDto> {
    return this.draftService.setOfferRemoved(
      this.positiveId(rawId, 'invalid_campaign_id'),
      this.positiveId(rawStreamId, 'invalid_stream_id'),
      this.positiveId(rawOfferId, 'invalid_offer_id'),
      readRemoved(body),
    );
  }

  @Delete(':id/streams/:streamId/offers/:offerId')
  removeOffer(
    @Param('id') rawId: string,
    @Param('streamId') rawStreamId: string,
    @Param('offerId') rawOfferId: string,
  ): Promise<CampaignDetailDto> {
    return this.draftService.removeOffer(
      this.positiveId(rawId, 'invalid_campaign_id'),
      this.positiveId(rawStreamId, 'invalid_stream_id'),
      this.positiveId(rawOfferId, 'invalid_offer_id'),
    );
  }

  @Delete(':id/draft')
  discard(@Param('id') rawId: string): Promise<CampaignDetailDto> {
    return this.draftService.discard(this.positiveId(rawId, 'invalid_campaign_id'));
  }

  @Delete(':id/draft/field')
  revertField(
    @Param('id') rawId: string,
    @Query('entityType') entityType: string | undefined,
    @Query('entityKey') entityKey: string | undefined,
    @Query('field') field: string | undefined,
  ): Promise<CampaignDetailDto> {
    if (!entityType || !entityKey || !field) {
      throw new ApiError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'invalid_field',
        'entityType, entityKey and field are required',
      );
    }
    return this.draftService.revertField(
      this.positiveId(rawId, 'invalid_campaign_id'),
      entityType,
      entityKey,
      field,
    );
  }

  @Post(':id/push')
  push(@Param('id') rawId: string): Promise<{ pushed: true; changes: number }> {
    return this.pushService.push(this.positiveId(rawId, 'invalid_campaign_id'));
  }

  private positiveId(raw: string, code: string): number {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      throw new ApiError(HttpStatus.BAD_REQUEST, code, `"${raw}" is not a valid id`);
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
