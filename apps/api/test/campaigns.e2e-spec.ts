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
  KeitaroCampaignUpdate,
  KeitaroOffer,
  KeitaroStream,
  KeitaroStreamUpdate,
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

  updates: { campaigns: { id: number; body: KeitaroCampaignUpdate }[]; streams: { id: number; body: KeitaroStreamUpdate }[] } = {
    campaigns: [],
    streams: [],
  };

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

  async updateCampaign(id: number, body: KeitaroCampaignUpdate): Promise<KeitaroCampaign> {
    this.updates.campaigns.push({ id, body });
    this.campaign = { ...this.campaign, ...body, updated_at: '2026-12-01 15:00:00' };
    return this.campaign;
  }

  async updateStream(id: number, body: KeitaroStreamUpdate): Promise<KeitaroStream> {
    this.updates.streams.push({ id, body });
    const stream = this.streams.find((item) => item.id === id);
    if (!stream) throw new Error(`fake stream ${id} is missing`);
    if (body.name !== undefined) stream.name = body.name;
    if (body.state !== undefined) stream.state = body.state;
    if (body.position !== undefined) stream.position = body.position;
    if (body.offers !== undefined) {
      stream.offers = body.offers.map((offer, index) => ({
        id: 9000 + index,
        stream_id: id,
        offer_id: offer.offer_id,
        share: offer.share,
        state: offer.state,
      }));
    }
    return stream;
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

  it('stores drafts, exposes them and pushes them to Keitaro', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    const renamed = await request(app.getHttpServer())
      .patch('/api/campaigns/936')
      .send({ name: 'Kentaro edit' })
      .expect(200);
    expect(renamed.body.campaign.name).toBe('Kentaro edit');
    expect(renamed.body.changes).toEqual([
      { entityType: 'campaign', entityKey: '936', field: 'name', value: 'Kentaro edit', updatedAt: expect.any(String) },
    ]);

    const streamRenamed = await request(app.getHttpServer())
      .patch('/api/campaigns/936/streams/1707')
      .send({ name: 'Офферы DE' })
      .expect(200);
    expect(streamRenamed.body.streams[0].name).toBe('Офферы DE');
    expect(streamRenamed.body.changes).toHaveLength(2);

    const shareChanged = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 70 })
      .expect(200);
    expect(shareChanged.body.streams[0].offers.map((offer: { share: number }) => offer.share)).toEqual([
      70, 50,
    ]);

    const removed = await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(200);
    expect(removed.body.streams[0].offers[1].share).toBe(0);

    const pushed = await request(app.getHttpServer())
      .post('/api/campaigns/936/push')
      .expect(201);
    expect(pushed.body).toEqual({ pushed: true, changes: 4 });
    expect(fake.updates.campaigns).toEqual([{ id: 936, body: { name: 'Kentaro edit' } }]);
    expect(fake.updates.streams).toEqual([
      {
        id: 1707,
        body: {
          name: 'Офферы DE',
          offers: [
            { offer_id: 18002, share: 70, state: 'active' },
            { offer_id: 18004, share: 0, state: 'active' },
          ],
        },
      },
    ]);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(detail.body.campaign.name).toBe('Kentaro edit');
    expect(detail.body.changes).toEqual([]);
    expect(
      detail.body.streams[0].offers.map((offer: { offerId: number; share: number }) => [
        offer.offerId,
        offer.share,
      ]),
    ).toEqual([
      [18002, 70],
      [18004, 0],
    ]);

    await request(app.getHttpServer()).post('/api/campaigns/936/push').expect(400);
  });

  it('refuses to push when Keitaro changed after the fetch', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .patch('/api/campaigns/936')
      .send({ name: 'Kentaro edit' })
      .expect(200);

    fake.campaign = { ...fake.campaign, name: 'changed elsewhere' };
    const conflict = await request(app.getHttpServer())
      .post('/api/campaigns/936/push')
      .expect(409);
    expect(conflict.body.code).toBe('remote_changed');
    expect(fake.updates.campaigns).toEqual([]);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(detail.body.changes).toHaveLength(1);
  });

  it('reverts a single field and discards the whole draft', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .patch('/api/campaigns/936')
      .send({ name: 'Kentaro edit', notes: 'hello' })
      .expect(200);

    const reverted = await request(app.getHttpServer())
      .delete('/api/campaigns/936/draft/field')
      .query({ entityType: 'campaign', entityKey: '936', field: 'name' })
      .expect(200);
    expect(reverted.body.campaign.name).toBe('еуые');
    expect(reverted.body.changes).toHaveLength(1);

    const discarded = await request(app.getHttpServer())
      .delete('/api/campaigns/936/draft')
      .expect(200);
    expect(discarded.body.changes).toEqual([]);
    expect(discarded.body.campaign.notes).toBe('');
  });

  it('validates draft values', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    const badAlias = await request(app.getHttpServer())
      .patch('/api/campaigns/936')
      .send({ alias: 'bad alias' })
      .expect(422);
    expect(badAlias.body).toMatchObject({ code: 'invalid_field' });

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 101 })
      .expect(422);

    const unknownOffer = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/999999')
      .send({ share: 10 })
      .expect(422);
    expect(unknownOffer.body.code).toBe('unknown_offer');

    await request(app.getHttpServer())
      .patch('/api/campaigns/936/streams/9999')
      .send({ name: 'x' })
      .expect(404);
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
