export interface CampaignShape {
  id: number;
  alias: string;
  name: string;
  state: string;
  type: string;
  groupId: number | null;
  groupName: string | null;
  domainId: number | null;
  domainName: string | null;
  trafficSourceId: number | null;
  trafficSourceName: string | null;
  costType: string;
  costValue: number;
  costCurrency: string;
  notes: string;
  remoteCreatedAt: string;
  remoteUpdatedAt: string;
}

export interface CampaignDto extends CampaignShape {
  syncedAt: string;
  removedAt: string | null;
}

export interface OfferLine {
  offerId: number;
  share: number;
  state: string;
  name: string | null;
  payoutValue: number | null;
  payoutCurrency: string | null;
  country: string[] | null;
  fixed: boolean;
  removed: boolean;
}

export interface Stream {
  id: number;
  position: number;
  name: string;
  state: string;
  type: string;
  schema: string;
  actionType: string;
  actionPayload: string | null;
  weight: number;
  offers: OfferLine[];
}

export interface CampaignSummary {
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

export type ChangeEntityType = 'campaign' | 'stream' | 'stream_offer';

export interface CampaignChange {
  entityType: ChangeEntityType;
  entityKey: string;
  field: string;
  value: unknown;
  updatedAt: string;
}

export interface CampaignDetail {
  campaign: CampaignDto;
  streams: Stream[];
  sameAsRemote: boolean;
  remoteFetchedAt: string | null;
  changes: CampaignChange[];
}

export interface OfferCatalogItem {
  id: number;
  name: string | null;
  state: string | null;
  payoutValue: number | null;
  payoutCurrency: string | null;
  country: string[];
}

export type CampaignPatch = Partial<{
  name: string;
  alias: string;
  state: 'active' | 'disabled';
  notes: string;
}>;

export type StreamPatch = Partial<{
  name: string;
  state: 'active' | 'disabled';
  position: number;
}>;

export type OfferPatch = Partial<{
  share: number;
  state: 'active' | 'disabled';
}>;

export interface RemoteCampaign {
  fetchedAt: string;
  removedInRemote: boolean;
  campaign: CampaignShape | null;
  streams: Stream[];
}

export type FetchStatus = 'added' | 'pending' | 'unchanged' | 'removed';

export interface FetchReport {
  campaigns: number;
  streams: number;
  offers: number;
  results: { id: number; status: FetchStatus }[];
}

export interface CatalogOption {
  id: number;
  name: string;
  state: string | null;
}

export interface OfferOption {
  id: number;
  name: string;
  state: string;
  country: string[];
}

export interface CreateOptions {
  domains: CatalogOption[];
  groups: CatalogOption[];
  trafficSources: CatalogOption[];
  offers: OfferOption[];
}

export interface CreateCampaignBody {
  name: string;
  geoCode: string;
  offerId: number;
  googleUrl?: string;
  domainId: number;
  groupId: number;
  trafficSourceId: number;
}
