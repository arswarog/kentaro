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
}

export interface CampaignDetail {
  campaign: CampaignDto;
  streams: Stream[];
  sameAsRemote: boolean;
  remoteFetchedAt: string | null;
}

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
