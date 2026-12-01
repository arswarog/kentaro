import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../config/app-config.js';
import { KeitaroClient, KeitaroError } from './keitaro.client.js';

const config: AppConfig = {
  port: 3000,
  corsOrigin: 'http://localhost:4200',
  dbPath: ':memory:',
  keitaroBaseUrl: 'https://kt.test/admin_api/v1',
  keitaroApiKey: 'secret-key',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('KeitaroClient', () => {
  it('sends the API key and paginates until a short page', async () => {
    const fetchMock = vi.fn(async (input: URL) => {
      const offset = Number(input.searchParams.get('offset'));
      const pageSize = offset === 0 ? 100 : offset === 100 ? 1 : 0;
      return jsonResponse(
        Array.from({ length: pageSize }, (_, index) => ({ id: offset + index + 1 })),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const campaigns = await new KeitaroClient(config).listCampaigns();

    expect(campaigns).toHaveLength(101);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe('https://kt.test/admin_api/v1/campaigns?offset=0&limit=100');
    expect((init.headers as Record<string, string>)['Api-Key']).toBe('secret-key');
  });

  it('maps 401 to keitaro_unauthorized', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: 'Unauthorized' }, 401)));

    await expect(new KeitaroClient(config).listOffers()).rejects.toMatchObject({
      name: 'KeitaroError',
      code: 'unauthorized',
      status: 401,
    });
  });

  it('maps network failures to keitaro_unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      }),
    );

    await expect(new KeitaroClient(config).listOffers()).rejects.toMatchObject({
      code: 'unavailable',
      status: 0,
    });
  });

  it('rejects a non-JSON success response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>oops</html>', { status: 200 })));

    const error = await new KeitaroClient(config)
      .listOffers()
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(KeitaroError);
    expect(error).toMatchObject({ code: 'bad_response' });
    expect((error as Error).message).toContain('<html>oops</html>');
  });

  it('returns null for a missing campaign and [] for missing flows', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ detail: 'Not Found' }, 404)));

    const client = new KeitaroClient(config);
    await expect(client.getCampaign(404)).resolves.toBeNull();
    await expect(client.listCampaignStreams(404)).resolves.toEqual([]);
  });

  it('posts campaign and stream payloads as JSON', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: 974 }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new KeitaroClient(config);
    await client.createCampaign({ name: 'Probe', alias: '1d43642b', domain_id: 1813 });
    await client.createStream({
      campaign_id: 974,
      name: 'Google',
      type: 'regular',
      schema: 'redirect',
      action_type: 'http',
      action_payload: 'https://www.google.com/',
      filters: [{ name: 'country', mode: 'accept', payload: ['DE'] }],
    });

    expect(fetchMock.mock.calls.map(([url]) => (url as URL).href)).toEqual([
      'https://kt.test/admin_api/v1/campaigns',
      'https://kt.test/admin_api/v1/streams',
    ]);
    const [campaignUrl, campaignInit] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(campaignUrl.pathname).toBe('/admin_api/v1/campaigns');
    expect(campaignInit.method).toBe('POST');
    expect((campaignInit.headers as Record<string, string>)['Content-Type']).toBe(
      'application/json',
    );
    expect(JSON.parse(campaignInit.body as string)).toEqual({
      name: 'Probe',
      alias: '1d43642b',
      domain_id: 1813,
    });
    const [, streamInit] = fetchMock.mock.calls[1] as unknown as [URL, RequestInit];
    expect(JSON.parse(streamInit.body as string)).toMatchObject({
      campaign_id: 974,
      filters: [{ name: 'country', mode: 'accept', payload: ['DE'] }],
    });
  });

  it('treats 406 as rejected and accepts an empty delete response', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'name is required' }, 406))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new KeitaroClient(config);
    await expect(client.createCampaign({ name: '' })).rejects.toMatchObject({
      code: 'rejected',
      status: 406,
    });
    await expect(client.deleteStream(1707)).resolves.toBeUndefined();
  });

  it('lists domains and groups', async () => {
    const fetchMock = vi.fn(async () => jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);

    const client = new KeitaroClient(config);
    await client.listDomains();
    await client.listGroups();

    expect(fetchMock.mock.calls.map(([url]) => (url as URL).href)).toEqual([
      'https://kt.test/admin_api/v1/domains',
      'https://kt.test/admin_api/v1/groups',
    ]);
  });
});
