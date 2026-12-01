import type { KeitaroCampaign, KeitaroStream } from '../keitaro/keitaro.types.js';

/** Campaign fields we mirror from Keitaro. */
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

export interface StreamOfferRef {
  /** Keitaro's own row id of the stream/offer link. */
  id: number;
  offerId: number;
  share: number;
  state: string;
}

export interface StreamShape {
  id: number;
  position: number;
  name: string;
  state: string;
  type: string;
  schema: string;
  actionType: string;
  actionPayload: string | null;
  weight: number;
  offers: StreamOfferRef[];
}

export interface CampaignTree {
  campaign: CampaignShape;
  streams: StreamShape[];
}

/** Keitaro wire data -> the normalized tree stored in DB and snapshots. */
export function normalizeCampaignTree(
  campaign: KeitaroCampaign,
  streams: KeitaroStream[],
  trafficSourceName: string | null,
): CampaignTree {
  return {
    campaign: {
      id: campaign.id,
      alias: campaign.alias,
      name: campaign.name,
      state: campaign.state,
      type: campaign.type,
      groupId: campaign.group_id ?? null,
      groupName: campaign.group ?? null,
      domainId: campaign.domain_id ?? null,
      domainName: hostFromUrl(campaign.domain),
      trafficSourceId: campaign.traffic_source_id ?? null,
      trafficSourceName,
      costType: campaign.cost_type,
      costValue: Number(campaign.cost_value ?? 0),
      costCurrency: campaign.cost_currency,
      notes: campaign.notes ?? '',
      remoteCreatedAt: campaign.created_at,
      remoteUpdatedAt: campaign.updated_at,
    },
    streams: streams
      .slice()
      .sort((a, b) => a.position - b.position || a.id - b.id)
      .map(normalizeStream),
  };
}

/** Keitaro flow -> normalized stream shape; used by snapshots and by push responses. */
export function normalizeStream(stream: KeitaroStream): StreamShape {
  return {
    id: stream.id,
    position: stream.position,
    name: stream.name,
    state: stream.state,
    type: stream.type,
    schema: stream.schema,
    actionType: stream.action_type,
    actionPayload:
      typeof stream.action_payload === 'object' && stream.action_payload !== null
        ? JSON.stringify(stream.action_payload)
        : (stream.action_payload ?? null),
    weight: Number(stream.weight ?? 0),
    offers: (stream.offers ?? [])
      .slice()
      .sort((a, b) => a.offer_id - b.offer_id)
      .map((offer) => ({
        id: offer.id,
        offerId: offer.offer_id,
        share: offer.share,
        state: offer.state,
      })),
  };
}

/**
 * Canonical key for "is our version equal to the fetched one". `remoteUpdatedAt`
 * is metadata: Keitaro bumps it for changes outside our field set, so it is
 * excluded — otherwise every fetch would report a pending version.
 */
export function comparableTreeKey(tree: CampaignTree): string {
  const c = tree.campaign;
  return JSON.stringify([
    c.id,
    c.alias,
    c.name,
    c.state,
    c.type,
    c.groupId,
    c.groupName,
    c.domainId,
    c.domainName,
    c.trafficSourceId,
    c.trafficSourceName,
    c.costType,
    c.costValue,
    c.costCurrency,
    c.notes,
    c.remoteCreatedAt,
    tree.streams.map((stream) => [
      stream.id,
      stream.position,
      stream.name,
      stream.state,
      stream.type,
      stream.schema,
      stream.actionType,
      stream.actionPayload,
      stream.weight,
      stream.offers.map((offer) => [offer.offerId, offer.share, offer.state]),
    ]),
  ]);
}

function hostFromUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).hostname;
  } catch {
    return raw;
  }
}
