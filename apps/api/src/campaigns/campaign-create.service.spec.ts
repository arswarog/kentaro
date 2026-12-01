import { describe, expect, it, vi, type Mock } from 'vitest';
import { ApiError } from '../common/api-error.js';
import { KeitaroClient, KeitaroError } from '../keitaro/keitaro.client.js';
import type { CampaignDetailDto } from './campaign.dto.js';
import { CampaignCreateService, type CreateCampaignInput } from './campaign-create.service.js';
import { CampaignsQuery } from './campaigns.query.js';
import { FetchService } from './fetch.service.js';

interface FakeClient {
  listOffers: Mock<() => Promise<{ id: number }[]>>;
  listDomains: Mock<() => Promise<{ id: number; name: string; state?: string }[]>>;
  listGroups: Mock<() => Promise<{ id: number; name: string }[]>>;
  listTrafficSources: Mock<() => Promise<{ id: number; name: string; state: string }[]>>;
  createCampaign: Mock<(body: unknown) => Promise<{ id: number }>>;
  listCampaignStreams: Mock<(campaignId: number) => Promise<{ id: number }[]>>;
  deleteStream: Mock<(streamId: number) => Promise<void>>;
  createStream: Mock<(body: unknown) => Promise<unknown>>;
  archiveCampaign: Mock<(campaignId: number) => Promise<void>>;
}

const input: CreateCampaignInput = {
  name: 'DE Detox',
  geoCode: 'DE',
  offerId: 18002,
  googleUrl: 'https://www.google.com/',
  domainId: 1813,
  groupId: 10332,
  trafficSourceId: 836,
};

const detail = { campaign: { id: 974 } } as unknown as CampaignDetailDto;

function makeClient(): FakeClient {
  return {
    listOffers: vi.fn(async () => [
      {
        id: 18002,
        name: '18002 Fungiclean',
        state: 'active',
        country: ['TH'],
        payout_value: 30,
        payout_currency: 'USD',
      },
    ]),
    listDomains: vi.fn(async () => [{ id: 1813, name: 'kt-emulator.test', state: 'active' }]),
    listGroups: vi.fn(async () => [{ id: 10332, name: 'FORTESTS' }]),
    listTrafficSources: vi.fn(async () => [{ id: 836, name: 'FORTESTS', state: 'active' }]),
    createCampaign: vi.fn(async () => ({ id: 974 })),
    listCampaignStreams: vi.fn(async () => [] as { id: number }[]),
    deleteStream: vi.fn(async () => undefined),
    createStream: vi.fn(async (body: unknown) => body),
    archiveCampaign: vi.fn(async () => undefined),
  };
}

function makeService(client: FakeClient) {
  const fetchService = { fetchOne: vi.fn(async () => ({})) };
  const query = { detail: vi.fn(async () => detail) };
  const service = new CampaignCreateService(
    client as unknown as KeitaroClient,
    fetchService as unknown as FetchService,
    query as unknown as CampaignsQuery,
  );
  return { service, fetchService, query };
}

describe('CampaignCreateService', () => {
  it('creates the campaign, its two streams and mirrors it', async () => {
    const client = makeClient();
    const { service, fetchService, query } = makeService(client);

    await expect(service.create(input)).resolves.toBe(detail);

    expect(client.createCampaign).toHaveBeenCalledWith({
      name: 'DE Detox',
      alias: expect.stringMatching(/^[0-9a-f]{8}$/),
      type: 'position',
      domain_id: 1813,
      group_id: 10332,
      traffic_source_id: 836,
    });
    expect(client.createStream.mock.calls.map(([body]) => body)).toEqual([
      {
        campaign_id: 974,
        name: 'Google',
        type: 'regular',
        schema: 'redirect',
        action_type: 'http',
        action_payload: 'https://www.google.com/',
        position: 1,
        filters: [{ name: 'country', mode: 'accept', payload: ['DE'] }],
      },
      {
        campaign_id: 974,
        name: 'Offer',
        type: 'default',
        schema: 'landings',
        action_type: 'http',
        position: 2,
        offers: [{ offer_id: 18002, share: 100, state: 'active' }],
      },
    ]);
    expect(fetchService.fetchOne).toHaveBeenCalledWith(974);
    expect(query.detail).toHaveBeenCalledWith(974);
    expect(client.archiveCampaign).not.toHaveBeenCalled();
  });

  it('removes streams Keitaro created with the campaign', async () => {
    const client = makeClient();
    client.listCampaignStreams.mockResolvedValueOnce([{ id: 1701 }, { id: 1702 }]);
    const { service } = makeService(client);

    await service.create(input);

    expect(client.deleteStream.mock.calls).toEqual([[1701], [1702]]);
  });

  it.each([
    [{ ...input, name: '   ' }, 'invalid_campaign_name'],
    [{ ...input, name: 'x'.repeat(256) }, 'invalid_campaign_name'],
    [{ ...input, geoCode: 'D1' }, 'invalid_geo_code'],
    [{ ...input, googleUrl: 'javascript:alert(1)' }, 'invalid_google_url'],
    [{ ...input, offerId: '18002' }, 'invalid_offer_id'],
    [{ ...input, domainId: 0 }, 'invalid_domain_id'],
    [{ ...input, groupId: 1.5 }, 'invalid_group_id'],
    [{ ...input, trafficSourceId: -1 }, 'invalid_traffic_source_id'],
    [{}, 'invalid_campaign_name'],
    [null, 'invalid_body'],
  ])('rejects invalid input %#', async (body, code) => {
    const client = makeClient();
    const { service } = makeService(client);

    await expect(service.create(body)).rejects.toMatchObject({ code, status: 422 });
    expect(client.createCampaign).not.toHaveBeenCalled();
  });

  it.each([
    [{ offerId: 999 }, 'unknown_offer'],
    [{ domainId: 999 }, 'unknown_domain'],
    [{ groupId: 999 }, 'unknown_group'],
    [{ trafficSourceId: 999 }, 'unknown_traffic_source'],
  ])('rejects ids missing from Keitaro %#', async (patch, code) => {
    const client = makeClient();
    const { service } = makeService(client);

    await expect(service.create({ ...input, ...patch })).rejects.toMatchObject({ code, status: 422 });
    expect(client.createCampaign).not.toHaveBeenCalled();
  });

  it('archives the campaign when stream creation fails', async () => {
    const client = makeClient();
    client.createStream
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new KeitaroError('rejected', 422, 'POST', '/streams', 'bad offer'));
    const { service, fetchService } = makeService(client);

    const error = await service.create(input).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'create_failed', status: 502 });
    expect((error as Error).message).toContain('974');
    expect(client.archiveCampaign).toHaveBeenCalledWith(974);
    expect(fetchService.fetchOne).not.toHaveBeenCalled();
  });

  it('keeps the campaign when only mirroring fails', async () => {
    const client = makeClient();
    const { service, fetchService } = makeService(client);
    fetchService.fetchOne.mockRejectedValueOnce(new Error('boom'));

    await expect(service.create(input)).rejects.toMatchObject({
      code: 'created_not_mirrored',
      status: 502,
    });
    expect(client.archiveCampaign).not.toHaveBeenCalled();
  });

  it('defaults the redirect url and uppercases the geo code', async () => {
    const client = makeClient();
    const { service } = makeService(client);

    await service.create({ ...input, geoCode: 'de', googleUrl: undefined });

    const streams = client.createStream.mock.calls.map(([body]) => body) as {
      action_payload?: string;
      filters?: { payload: string[] }[];
    }[];
    expect(streams[0].action_payload).toBe('https://www.google.com/');
    expect(streams[0].filters?.[0].payload).toEqual(['DE']);
  });

  it('lists options without deleted entries', async () => {
    const client = makeClient();
    client.listDomains.mockResolvedValueOnce([
      { id: 1, name: 'one.test', state: 'active' },
      { id: 2, name: 'two.test', state: 'deleted' },
    ]);
    client.listTrafficSources.mockResolvedValueOnce([
      { id: 836, name: 'FORTESTS', state: 'active' },
      { id: 837, name: 'gone', state: 'deleted' },
    ]);
    const { service } = makeService(client);

    await expect(service.options()).resolves.toEqual({
      domains: [{ id: 1, name: 'one.test', state: 'active' }],
      groups: [{ id: 10332, name: 'FORTESTS', state: null }],
      trafficSources: [{ id: 836, name: 'FORTESTS', state: 'active' }],
      offers: [
        { id: 18002, name: '18002 Fungiclean', state: 'active', country: ['TH'] },
      ],
    });
  });
});
