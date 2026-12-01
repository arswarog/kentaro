import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { AppConfig } from '../src/config/app-config.js';
import { APP_CONFIG } from '../src/config/app-config.js';
import { KeitaroClient } from '../src/keitaro/keitaro.client.js';
import type {
  KeitaroCampaign,
  KeitaroOffer,
  KeitaroStream,
  KeitaroTrafficSource,
} from '../src/keitaro/keitaro.types.js';

const config: AppConfig = {
  port: 3000,
  corsOrigin: 'http://localhost:4200',
  dbPath: ':memory:',
  keitaroBaseUrl: 'https://kt.test/admin_api/v1',
  keitaroApiKey: 'test-key',
};

class FakeKeitaroClient {
  removed = false;

  campaign: KeitaroCampaign = {
    id: 936,
    alias: '63491c19',
    name: 'еуые',
    type: 'position',
    state: 'active',
    group_id: 10332,
    group: 'FORTESTS',
    domain_id: 1813,
    domain: 'https://kt-emulator.test/',
    traffic_source_id: 836,
    cost_type: 'CPC',
    cost_value: 0,
    cost_currency: 'USD',
    notes: '',
    created_at: '2026-11-30 18:37:46',
    updated_at: '2026-12-01 09:55:05',
  };

  streams: KeitaroStream[] = [
    {
      id: 1707,
      campaign_id: 936,
      position: 1,
      name: 'ываыва',
      state: 'active',
      type: 'regular',
      schema: 'landings',
      action_type: 'http',
      action_payload: null,
      weight: 0,
      offers: [
        { id: 2661, stream_id: 1707, offer_id: 18002, state: 'active', share: 50 },
        { id: 2665, stream_id: 1707, offer_id: 18004, state: 'active', share: 50 },
      ],
    },
  ];

  offers: KeitaroOffer[] = [
    {
      id: 18002,
      name: '18002 Fungiclean',
      state: 'active',
      payout_value: 30,
      payout_currency: 'USD',
      country: ['TH'],
    },
    {
      id: 18004,
      name: '18004 Hepatix',
      state: 'active',
      payout_value: 25,
      payout_currency: 'USD',
      country: ['DE'],
    },
  ];

  sources: KeitaroTrafficSource[] = [{ id: 836, name: 'FORTESTS', state: 'active' }];

  async listCampaigns(): Promise<KeitaroCampaign[]> {
    return this.removed ? [] : [this.campaign];
  }

  async getCampaign(id: number): Promise<KeitaroCampaign | null> {
    return this.removed || id !== this.campaign.id ? null : this.campaign;
  }

  async listCampaignStreams(): Promise<KeitaroStream[]> {
    return this.removed ? [] : this.streams;
  }

  async listOffers(): Promise<KeitaroOffer[]> {
    return this.offers;
  }

  async listTrafficSources(): Promise<KeitaroTrafficSource[]> {
    return this.sources;
  }
}

describe('Campaigns (e2e)', () => {
  let app: INestApplication<App>;
  let fake: FakeKeitaroClient;

  beforeEach(async () => {
    fake = new FakeKeitaroClient();
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(config)
      .overrideProvider(KeitaroClient)
      .useValue(fake)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('bootstraps campaigns on fetch and serves them from the database', async () => {
    await request(app.getHttpServer()).get('/api/campaigns').expect(200).expect([]);

    const fetch = await request(app.getHttpServer()).post('/api/fetch').expect(201);
    expect(fetch.body).toMatchObject({
      campaigns: 1,
      streams: 1,
      offers: 2,
      results: [{ id: 936, status: 'added' }],
    });

    const list = await request(app.getHttpServer()).get('/api/campaigns').expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({
      id: 936,
      domainName: 'kt-emulator.test',
      trafficSourceName: 'FORTESTS',
      streamsCount: 1,
      offersCount: 2,
      sameAsRemote: true,
      remoteFetchedAt: null,
    });

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(detail.body.sameAsRemote).toBe(true);
    expect(detail.body.campaign).toMatchObject({ name: 'еуые', removedAt: null });
    expect(detail.body.streams[0]).toMatchObject({
      id: 1707,
      offers: [
        { offerId: 18002, share: 50, name: '18002 Fungiclean', country: ['TH'] },
        { offerId: 18004, share: 50, name: '18004 Hepatix', country: ['DE'] },
      ],
    });

    await request(app.getHttpServer()).get('/api/campaigns/936/remote').expect(404);
  });

  it('reports an unchanged campaign without staging a snapshot', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    const again = await request(app.getHttpServer()).post('/api/campaigns/936/fetch').expect(201);
    expect(again.body.results).toEqual([{ id: 936, status: 'unchanged' }]);
    await request(app.getHttpServer()).get('/api/campaigns/936/remote').expect(404);
  });

  it('stages remote changes, exposes them and applies them on pull', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    fake.campaign = { ...fake.campaign, name: 'Kentaro review', updated_at: '2026-12-01 14:00:00' };
    fake.streams = [
      {
        ...fake.streams[0],
        offers: [
          { id: 2661, stream_id: 1707, offer_id: 18002, state: 'active', share: 70 },
          { id: 2665, stream_id: 1707, offer_id: 18004, state: 'active', share: 30 },
        ],
      },
    ];

    const fetched = await request(app.getHttpServer()).post('/api/campaigns/936/fetch').expect(201);
    expect(fetched.body.results).toEqual([{ id: 936, status: 'pending' }]);

    const list = await request(app.getHttpServer()).get('/api/campaigns').expect(200);
    expect(list.body[0].sameAsRemote).toBe(false);
    expect(typeof list.body[0].remoteFetchedAt).toBe('string');

    const remote = await request(app.getHttpServer()).get('/api/campaigns/936/remote').expect(200);
    expect(remote.body.removedInRemote).toBe(false);
    expect(remote.body.campaign.name).toBe('Kentaro review');
    expect(remote.body.streams[0].offers.map((offer: { share: number }) => offer.share)).toEqual([
      70, 30,
    ]);

    const local = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(local.body.campaign.name).toBe('еуые');

    await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(201);

    const pulled = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(pulled.body.campaign.name).toBe('Kentaro review');
    expect(pulled.body.sameAsRemote).toBe(true);
    expect(
      pulled.body.streams[0].offers.map((offer: { share: number }) => offer.share),
    ).toEqual([70, 30]);

    await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(404);
  });

  it('stages and applies removal of a campaign deleted in Keitaro', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    fake.removed = true;
    const fetched = await request(app.getHttpServer()).post('/api/campaigns/936/fetch').expect(201);
    expect(fetched.body.results).toEqual([{ id: 936, status: 'removed' }]);

    const remote = await request(app.getHttpServer()).get('/api/campaigns/936/remote').expect(200);
    expect(remote.body).toMatchObject({ removedInRemote: true, campaign: null, streams: [] });

    await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(201);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(detail.body.campaign.removedAt).not.toBeNull();
    expect(detail.body.streams).toEqual([]);

    const list = await request(app.getHttpServer()).get('/api/campaigns').expect(200);
    expect(list.body[0]).toMatchObject({ id: 936, sameAsRemote: true });

    const again = await request(app.getHttpServer()).post('/api/fetch').expect(201);
    expect(again.body.results).toEqual([]);
    await request(app.getHttpServer()).get('/api/campaigns/936/remote').expect(404);
  });

  it('rejects malformed and unknown campaign ids', async () => {
    const bad = await request(app.getHttpServer()).get('/api/campaigns/abc').expect(400);
    expect(bad.body.code).toBe('invalid_campaign_id');

    const missing = await request(app.getHttpServer()).get('/api/campaigns/123456').expect(404);
    expect(missing.body.code).toBe('campaign_not_found');

    const noSnapshot = await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(404);
    expect(noSnapshot.body.code).toBe('no_remote_version');
  });
});
