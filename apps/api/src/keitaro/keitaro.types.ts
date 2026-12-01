/** Wire DTOs of the Keitaro Admin API endpoints we consume. */

export interface KeitaroCampaign {
  id: number;
  alias: string;
  name: string;
  type: string;
  state: string;
  group_id: number | null;
  group: string | null;
  domain_id: number | null;
  domain: string | null;
  traffic_source_id: number | null;
  cost_type: string;
  cost_value: number;
  cost_currency: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface KeitaroStreamOffer {
  id: number;
  stream_id: number;
  offer_id: number;
  state: string;
  share: number;
}

export interface KeitaroStream {
  id: number;
  campaign_id: number;
  position: number;
  name: string;
  state: string;
  type: string;
  schema: string;
  action_type: string;
  action_payload: string | Record<string, unknown> | null;
  weight: number;
  offers?: KeitaroStreamOffer[] | null;
}

export interface KeitaroOffer {
  id: number;
  name: string;
  state: string;
  payout_value: number | null;
  payout_currency: string | null;
  country: string[] | null;
}

export interface KeitaroTrafficSource {
  id: number;
  name: string;
  state: string;
}

export interface KeitaroDomain {
  id: number;
  name: string;
  state?: string;
}

export interface KeitaroGroup {
  id: number;
  name: string;
}

export interface KeitaroCampaignCreate {
  name: string;
  alias?: string;
  type?: 'position' | 'weight';
  group_id?: number | string;
  domain_id?: number;
  traffic_source_id?: number;
  notes?: string;
}

export interface KeitaroStreamFilterCreate {
  name: string;
  mode: 'accept' | 'reject';
  payload?: string[];
}

export interface KeitaroStreamOffering {
  offer_id: number;
  share: number;
  state?: 'active' | 'disabled';
}

export interface KeitaroStreamCreate {
  campaign_id: number;
  name: string;
  type: 'forced' | 'regular' | 'default';
  schema: 'landings' | 'redirect' | 'action';
  action_type: string;
  action_payload?: string | null;
  position?: number;
  filters?: KeitaroStreamFilterCreate[];
  offers?: KeitaroStreamOffering[];
}

export interface KeitaroCampaignUpdate {
  name?: string;
  alias?: string;
  state?: string;
  notes?: string;
}

export interface KeitaroStreamOfferUpdate {
  offer_id: number;
  share: number;
  state: string;
}

export interface KeitaroStreamUpdate {
  name?: string;
  state?: string;
  position?: number;
  offers?: KeitaroStreamOfferUpdate[];
}
