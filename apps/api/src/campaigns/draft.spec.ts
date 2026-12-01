import { describe, expect, it } from 'vitest';
import type { CampaignTree } from './campaign-tree.js';
import {
  applyChanges,
  isLocalField,
  readAlias,
  readShare,
  readState,
} from './draft.js';

const base: CampaignTree = {
  campaign: {
    id: 936,
    alias: '63491c19',
    name: 'еуые',
    state: 'active',
    type: 'position',
    groupId: 10332,
    groupName: 'FORTESTS',
    domainId: 1813,
    domainName: 'kt-emulator.test',
    trafficSourceId: 836,
    trafficSourceName: 'FORTESTS',
    costType: 'CPC',
    costValue: 0,
    costCurrency: 'USD',
    notes: '',
    remoteCreatedAt: '2026-11-30 18:37:46',
    remoteUpdatedAt: '2026-12-01 09:55:05',
  },
  streams: [
    {
      id: 1707,
      position: 1,
      name: 'ываыва',
      state: 'active',
      type: 'regular',
      schema: 'landings',
      actionType: 'http',
      actionPayload: null,
      weight: 0,
      offers: [
        { id: 2661, offerId: 18002, share: 50, state: 'active' },
        { id: 2665, offerId: 18004, share: 50, state: 'active' },
      ],
    },
  ],
};

describe('applyChanges', () => {
  it('merges campaign, stream and offer edits without mutating the base', () => {
    const merged = applyChanges(base, [
      { entityType: 'campaign', entityKey: '936', field: 'name', value: 'Kentaro', updatedAt: 't' },
      { entityType: 'stream', entityKey: '1707', field: 'position', value: 3, updatedAt: 't' },
      { entityType: 'stream_offer', entityKey: '1707:18002', field: 'share', value: 70, updatedAt: 't' },
      { entityType: 'stream_offer', entityKey: '1707:18004', field: 'share', value: 0, updatedAt: 't' },
    ]);

    expect(merged.campaign.name).toBe('Kentaro');
    expect(merged.streams[0].position).toBe(3);
    expect(merged.streams[0].offers.map((offer) => [offer.offerId, offer.share])).toEqual([
      [18002, 70],
      [18004, 0],
    ]);
    expect(base.campaign.name).toBe('еуые');
    expect(base.streams[0].offers[0].share).toBe(50);
  });

  it('appends an offer that is not in the base version', () => {
    const merged = applyChanges(base, [
      { entityType: 'stream_offer', entityKey: '1707:18003', field: 'share', value: 10, updatedAt: 't' },
      { entityType: 'stream_offer', entityKey: '1707:18003', field: 'state', value: 'active', updatedAt: 't' },
    ]);

    expect(merged.streams[0].offers).toHaveLength(3);
    expect(merged.streams[0].offers[1]).toEqual({
      id: 0,
      offerId: 18003,
      share: 10,
      state: 'active',
    });
  });

  it('ignores changes for unknown streams', () => {
    const merged = applyChanges(base, [
      { entityType: 'stream', entityKey: '9999', field: 'name', value: 'x', updatedAt: 't' },
    ]);
    expect(merged.streams).toHaveLength(1);
    expect(merged.streams[0].name).toBe('ываыва');
  });

  it('never turns a local-only field into an offer', () => {
    const merged = applyChanges(base, [
      { entityType: 'stream_offer', entityKey: '1707:18003', field: '@fixed', value: true, updatedAt: 't' },
    ]);
    expect(merged.streams[0].offers).toHaveLength(2);
    expect(merged.streams[0].offers.map((offer) => offer.offerId)).toEqual([18002, 18004]);
  });
});

describe('local field marker', () => {
  it('detects local-only fields by the @ prefix', () => {
    expect(isLocalField('@fixed')).toBe(true);
    expect(isLocalField('share')).toBe(false);
    expect(isLocalField('state')).toBe(false);
  });
});

describe('draft field validation', () => {
  it('accepts valid values', () => {
    expect(readShare(0)).toBe(0);
    expect(readShare(100)).toBe(100);
    expect(readState('disabled')).toBe('disabled');
    expect(readAlias('campaign_1')).toBe('campaign_1');
  });

  it('rejects out-of-range shares, bad states and aliases with spaces', () => {
    expect(() => readShare(101)).toThrow(/share/);
    expect(() => readShare(-1)).toThrow(/share/);
    expect(() => readState('deleted')).toThrow(/state/);
    expect(() => readAlias('bad alias')).toThrow(/alias/);
  });
});
