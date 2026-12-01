import type { CampaignShape, StreamShape } from './campaign-tree.js';
import type { CampaignChange } from './draft.js';

export interface OfferLineDto {
  offerId: number;
  share: number;
  state: string;
  name: string | null;
  payoutValue: number | null;
  payoutCurrency: string | null;
  country: string[] | null;
  /** Local-only: the share is excluded from redistribution. */
  fixed: boolean;
  /** Removed from distribution and from Keitaro on push; the row stays locally. */
  removed: boolean;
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
  changesCount: number;
}

export interface CampaignDetailDto {
  campaign: CampaignDto;
  streams: StreamDto[];
  sameAsRemote: boolean;
  remoteFetchedAt: string | null;
  changes: CampaignChange[];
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

export interface CatalogOptionDto {
  id: number;
  name: string;
  state: string | null;
}

export interface OfferOptionDto {
  id: number;
  name: string;
  state: string;
  country: string[];
}

export interface CreateOptionsDto {
  domains: CatalogOptionDto[];
  groups: CatalogOptionDto[];
  trafficSources: CatalogOptionDto[];
  offers: OfferOptionDto[];
}

export interface OfferCatalogItemDto {
  id: number;
  name: string | null;
  state: string | null;
  payoutValue: number | null;
  payoutCurrency: string | null;
  country: string[];
}

export interface FetchReport {
  campaigns: number;
  streams: number;
  offers: number;
  results: FetchResultItem[];
}
