import { Controller, Get } from '@nestjs/common';
import type { CreateOptionsDto } from './campaign.dto.js';
import { CampaignCreateService } from './campaign-create.service.js';

@Controller('create-options')
export class CreateOptionsController {
  constructor(private readonly createService: CampaignCreateService) {}

  /** Domains, groups and traffic sources for the create-campaign form. */
  @Get()
  options(): Promise<CreateOptionsDto> {
    return this.createService.options();
  }
}
