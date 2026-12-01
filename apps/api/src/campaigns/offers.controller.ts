import { Controller, Get, Query } from '@nestjs/common';
import type { OfferCatalogItemDto } from './campaign.dto.js';
import { CampaignsQuery } from './campaigns.query.js';

@Controller('offers')
export class OffersController {
  constructor(private readonly query: CampaignsQuery) {}

  /** Local offer catalog for the "add offer to stream" picker. */
  @Get()
  list(@Query('q') query?: string): Promise<OfferCatalogItemDto[]> {
    return this.query.offers(query?.trim() ?? '');
  }
}
