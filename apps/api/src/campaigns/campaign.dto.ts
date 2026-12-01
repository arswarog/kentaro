import type { CampaignShape, StreamShape } from './campaign-tree.js';

export interface OfferLineDto {
  offerId: number;
  share: number;
  state: string;
  name: string | null;
  payoutValue: number | null;
  payoutCurrency: string | null;
  country: string[] | null;
}

export interface StreamDto extends Omit<StreamShape, 'offers'> {
  offers: OfferLineDto[];
}

export interface CampaignDto extends CampaignShape {
  syncedAt: string;
  removedAt: string | null;
}

export interface CampaignSummaryDto {
  id: number;
  name: string;
  alias: string;
  state: string;
  type: string;
  groupName: string | null;
  domainName: string | null;
  trafficSourceName: string | null;
  costType: string;
  costValue: number;
  costCurrency: string;
  streamsCount: number;
  offersCount: number;
  syncedAt: string;
  removedAt: string | null;
  sameAsRemote: boolean;
  remoteFetchedAt: string | null;
}

export interface CampaignDetailDto {
  campaign: CampaignDto;
  streams: StreamDto[];
  sameAsRemote: boolean;
  remoteFetchedAt: string | null;
}

export interface RemoteCampaignDto {
  fetchedAt: string;
  removedInRemote: boolean;
  campaign: CampaignShape | null;
  streams: StreamDto[];
}

export type FetchStatus = 'added' | 'pending' | 'unchanged' | 'removed';

export interface FetchResultItem {
  id: number;
  status: FetchStatus;
}

export interface FetchReport {
  campaigns: number;
  streams: number;
  offers: number;
  results: FetchResultItem[];
}
