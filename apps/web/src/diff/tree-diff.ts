import type { CampaignDetail, CampaignShape, OfferLine, RemoteCampaign, Stream } from '../api/types.js';
import { formatValue } from '../format.js';

export interface FieldChange {
  field: string;
  label: string;
  local: string;
  remote: string;
}

export type EntityStatus = 'changed' | 'added' | 'removed';

export interface StreamDiff {
  status: EntityStatus;
  changes: FieldChange[];
}

export interface OfferDiff {
  status: EntityStatus;
  changes: FieldChange[];
}

export interface CampaignDiff {
  campaign: FieldChange[];
  streams: Map<number, StreamDiff>;
  offers: Map<number, Map<number, OfferDiff>>;
}

export const CAMPAIGN_FIELDS: [keyof CampaignShape, string][] = [
  ['alias', 'Alias'],
  ['name', 'Название'],
  ['state', 'Состояние'],
  ['type', 'Тип'],
  ['groupName', 'Группа'],
  ['domainName', 'Домен'],
  ['trafficSourceName', 'Источник'],
  ['costType', 'Модель'],
  ['costValue', 'Ставка'],
  ['costCurrency', 'Валюта'],
  ['notes', 'Заметки'],
];

export const STREAM_FIELDS: [keyof Stream, string][] = [
  ['position', 'Позиция'],
  ['name', 'Название'],
  ['state', 'Состояние'],
  ['type', 'Тип'],
  ['schema', 'Схема'],
  ['actionType', 'Действие'],
  ['actionPayload', 'Payload'],
  ['weight', 'Вес'],
];

const OFFER_FIELDS: [keyof OfferLine, string][] = [
  ['share', 'Доля'],
  ['state', 'Состояние'],
];

function collectChanges<T extends object>(
  local: T,
  remote: T,
  fields: [keyof T, string][],
): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const [field, label] of fields) {
    const localText = formatValue(local[field]);
    const remoteText = formatValue(remote[field]);
    if (localText !== remoteText) {
      changes.push({ field: String(field), label, local: localText, remote: remoteText });
    }
  }
  return changes;
}

function diffOffers(local: OfferLine[], remote: OfferLine[]): Map<number, OfferDiff> {
  const localOffers = new Map(local.map((offer) => [offer.offerId, offer]));
  const remoteOffers = new Map(remote.map((offer) => [offer.offerId, offer]));
  const diffs = new Map<number, OfferDiff>();

  for (const [offerId, offer] of remoteOffers) {
    const localOffer = localOffers.get(offerId);
    if (!localOffer) {
      diffs.set(offerId, { status: 'added', changes: [] });
      continue;
    }
    const changes = collectChanges(localOffer, offer, OFFER_FIELDS);
    if (changes.length > 0) diffs.set(offerId, { status: 'changed', changes });
  }
  for (const offerId of localOffers.keys()) {
    if (!remoteOffers.has(offerId)) diffs.set(offerId, { status: 'removed', changes: [] });
  }

  return diffs;
}

export function diffCampaignTree(detail: CampaignDetail, remote: RemoteCampaign): CampaignDiff {
  const diff: CampaignDiff = {
    campaign: remote.campaign
      ? collectChanges<CampaignShape>(detail.campaign, remote.campaign, CAMPAIGN_FIELDS)
      : [],
    streams: new Map(),
    offers: new Map(),
  };

  const localStreams = new Map(detail.streams.map((stream) => [stream.id, stream]));
  const remoteStreams = new Map(remote.streams.map((stream) => [stream.id, stream]));

  for (const [streamId, stream] of remoteStreams) {
    const localStream = localStreams.get(streamId);
    if (!localStream) {
      diff.streams.set(streamId, { status: 'added', changes: [] });
      continue;
    }
    const changes = collectChanges(localStream, stream, STREAM_FIELDS);
    const offers = diffOffers(localStream.offers, stream.offers);
    if (offers.size > 0) diff.offers.set(streamId, offers);
    if (changes.length > 0 || offers.size > 0) {
      diff.streams.set(streamId, { status: 'changed', changes });
    }
  }
  for (const streamId of localStreams.keys()) {
    if (!remoteStreams.has(streamId)) diff.streams.set(streamId, { status: 'removed', changes: [] });
  }

  return diff;
}
