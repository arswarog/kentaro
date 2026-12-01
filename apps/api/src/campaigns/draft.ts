import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import type { CampaignShape, CampaignTree, StreamShape } from './campaign-tree.js';

export type ChangeEntityType = 'campaign' | 'stream' | 'stream_offer';

/** Fields starting with '@' are local-only: stored in campaign_changes, never sent to Keitaro. */
export const LOCAL_FIELD_MARK = '@';
export const OFFER_FIXED_FIELD = `${LOCAL_FIELD_MARK}fixed`;
/** Pending removal of an offer; share keeps its value and the offer is omitted on push. */
export const OFFER_REMOVED_FIELD = 'removed';

export function isLocalField(field: string): boolean {
  return field.startsWith(LOCAL_FIELD_MARK);
}

export interface CampaignChange {
  entityType: ChangeEntityType;
  entityKey: string;
  field: string;
  value: unknown;
  updatedAt: string;
}

export const CAMPAIGN_EDITABLE_FIELDS = ['name', 'alias', 'state', 'notes'] as const;
export const STREAM_EDITABLE_FIELDS = ['name', 'state', 'position'] as const;
export const OFFER_EDITABLE_FIELDS = ['share', 'state'] as const;

export type CampaignField = (typeof CAMPAIGN_EDITABLE_FIELDS)[number];
export type StreamField = (typeof STREAM_EDITABLE_FIELDS)[number];
export type OfferField = (typeof OFFER_EDITABLE_FIELDS)[number];

export function isCampaignField(field: string): field is CampaignField {
  return (CAMPAIGN_EDITABLE_FIELDS as readonly string[]).includes(field);
}

export function isStreamField(field: string): field is StreamField {
  return (STREAM_EDITABLE_FIELDS as readonly string[]).includes(field);
}

export function isOfferField(field: string): field is OfferField {
  return (OFFER_EDITABLE_FIELDS as readonly string[]).includes(field);
}

/** Our version plus pending edits, deterministic order preserved. */
export function applyChanges(tree: CampaignTree, changes: CampaignChange[]): CampaignTree {
  let campaign = tree.campaign;
  const streams: StreamShape[] = tree.streams.map((stream) => ({
    ...stream,
    offers: stream.offers.map((offer) => ({ ...offer })),
  }));
  const streamById = new Map(streams.map((stream) => [stream.id, stream]));

  for (const change of changes) {
    if (isLocalField(change.field)) continue;

    if (change.entityType === 'campaign') {
      campaign = applyCampaignField(campaign, change.field, change.value);
      continue;
    }

    const [streamPart, offerPart] = change.entityKey.split(':');
    const stream = streamById.get(Number(streamPart));
    if (!stream) continue;

    if (change.entityType === 'stream') {
      applyStreamField(stream, change.field, change.value);
      continue;
    }

    const offerId = Number(offerPart);
    if (change.field === OFFER_REMOVED_FIELD) continue;
    let offer = stream.offers.find((item) => item.offerId === offerId);
    if (!offer) {
      offer = { id: 0, offerId, share: 0, state: 'active' };
      stream.offers.push(offer);
    }
    if (change.field === 'share') offer.share = Number(change.value);
    if (change.field === 'state') offer.state = String(change.value);
  }

  for (const stream of streams) stream.offers.sort((a, b) => a.offerId - b.offerId);
  return { campaign, streams };
}

function applyCampaignField(campaign: CampaignShape, field: string, value: unknown): CampaignShape {
  switch (field) {
    case 'name':
      return { ...campaign, name: String(value) };
    case 'alias':
      return { ...campaign, alias: String(value) };
    case 'state':
      return { ...campaign, state: String(value) };
    case 'notes':
      return { ...campaign, notes: String(value) };
    default:
      return campaign;
  }
}

function applyStreamField(stream: StreamShape, field: string, value: unknown): void {
  switch (field) {
    case 'name':
      stream.name = String(value);
      break;
    case 'state':
      stream.state = String(value);
      break;
    case 'position':
      stream.position = Number(value);
      break;
    default:
      break;
  }
}

export function readRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'invalid_field', 'body must be a JSON object');
  }
  return value as Record<string, unknown>;
}

export function invalidField(field: string, reason: string): ApiError {
  return new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'invalid_field', `${field}: ${reason}`);
}

export function readTextField(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw invalidField(field, 'must be a non-empty string');
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw invalidField(field, `must be at most ${maxLength} characters`);
  }
  return trimmed;
}

export function readAlias(value: unknown): string {
  const alias = readTextField(value, 'alias', 64);
  if (!/^[\w-]+$/.test(alias)) {
    throw invalidField('alias', 'may contain letters, digits, "-" and "_" only');
  }
  return alias;
}

export function readState(value: unknown): 'active' | 'disabled' {
  if (value !== 'active' && value !== 'disabled') {
    throw invalidField('state', 'must be "active" or "disabled"');
  }
  return value;
}

export function readShare(value: unknown): number {
  const share = Number(value);
  if (!Number.isInteger(share) || share < 0 || share > 100) {
    throw invalidField('share', 'must be an integer between 0 and 100');
  }
  return share;
}

export function readPosition(value: unknown): number {
  const position = Number(value);
  if (!Number.isInteger(position) || position < 1) {
    throw invalidField('position', 'must be a positive integer');
  }
  return position;
}

export function readFixed(value: unknown): boolean {
  const record = readRecord(value);
  if (typeof record.fixed !== 'boolean') {
    throw invalidField('fixed', 'must be a boolean');
  }
  return record.fixed;
}

export function readRemoved(value: unknown): boolean {
  const record = readRecord(value);
  if (typeof record.removed !== 'boolean') {
    throw invalidField('removed', 'must be a boolean');
  }
  return record.removed;
}
