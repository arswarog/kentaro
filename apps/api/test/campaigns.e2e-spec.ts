import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import type { AppConfig } from '../src/config/app-config.js';
import { APP_CONFIG } from '../src/config/app-config.js';
import { KeitaroClient } from '../src/keitaro/keitaro.client.js';
import type {
  KeitaroCampaign,
  KeitaroCampaignCreate,
  KeitaroCampaignUpdate,
  KeitaroDomain,
  KeitaroGroup,
  KeitaroOffer,
  KeitaroStream,
  KeitaroStreamCreate,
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

  domains: KeitaroDomain[] = [{ id: 1813, name: 'kt-emulator.test', state: 'active' }];

  groups: KeitaroGroup[] = [{ id: 10332, name: 'FORTESTS' }];

  createdCampaigns: KeitaroCampaign[] = [];

  createdStreams: KeitaroStream[] = [];

  deletedStreams: number[] = [];

  archivedCampaigns: number[] = [];

  private nextCampaignId = 1000;

  private nextStreamId = 8000;

  updates: { campaigns: { id: number; body: KeitaroCampaignUpdate }[]; streams: { id: number; body: KeitaroStreamUpdate }[] } = {
    campaigns: [],
    streams: [],
  };

  async listCampaigns(): Promise<KeitaroCampaign[]> {
    const archived = new Set(this.archivedCampaigns);
    return [
      ...(this.removed ? [] : [this.campaign]),
      ...this.createdCampaigns.filter((campaign) => !archived.has(campaign.id)),
    ];
  }

  async getCampaign(id: number): Promise<KeitaroCampaign | null> {
    if (this.archivedCampaigns.includes(id)) return null;
    if (!this.removed && id === this.campaign.id) return this.campaign;
    return this.createdCampaigns.find((campaign) => campaign.id === id) ?? null;
  }

  async listCampaignStreams(campaignId: number): Promise<KeitaroStream[]> {
    return [
      ...(this.removed ? [] : this.streams.filter((stream) => stream.campaign_id === campaignId)),
      ...this.createdStreams.filter((stream) => stream.campaign_id === campaignId),
    ];
  }

  async listOffers(): Promise<KeitaroOffer[]> {
    return this.offers;
  }

  async listTrafficSources(): Promise<KeitaroTrafficSource[]> {
    return this.sources;
  }

  async listDomains(): Promise<KeitaroDomain[]> {
    return this.domains;
  }

  async listGroups(): Promise<KeitaroGroup[]> {
    return this.groups;
  }

  async createCampaign(body: KeitaroCampaignCreate): Promise<KeitaroCampaign> {
    const id = this.nextCampaignId++;
    const campaign: KeitaroCampaign = {
      id,
      alias: body.alias ?? '',
      name: body.name,
      type: body.type ?? 'position',
      state: 'active',
      group_id: body.group_id === undefined ? null : Number(body.group_id),
      group: 'FORTESTS',
      domain_id: body.domain_id ?? null,
      domain: 'https://kt-emulator.test/',
      traffic_source_id: body.traffic_source_id ?? null,
      cost_type: 'CPC',
      cost_value: 0,
      cost_currency: 'USD',
      notes: '',
      created_at: '2026-12-01 18:00:00',
      updated_at: '2026-12-01 18:00:00',
    };
    this.createdCampaigns.push(campaign);
    // Real Keitaro may ship a default stream with a new campaign; the creator must drop it.
    this.createdStreams.push({
      id: this.nextStreamId++,
      campaign_id: id,
      position: 1,
      name: 'Default',
      state: 'active',
      type: 'default',
      schema: 'landings',
      action_type: 'http',
      action_payload: null,
      weight: 0,
      offers: [],
    });
    return campaign;
  }

  async createStream(body: KeitaroStreamCreate): Promise<KeitaroStream> {
    const id = this.nextStreamId++;
    const stream: KeitaroStream = {
      id,
      campaign_id: body.campaign_id,
      position: body.position ?? 1,
      name: body.name,
      state: 'active',
      type: body.type,
      schema: body.schema,
      action_type: body.action_type,
      action_payload: body.action_payload ?? null,
      weight: 0,
      offers: (body.offers ?? []).map((offer, index) => ({
        id: id * 10 + index,
        stream_id: id,
        offer_id: offer.offer_id,
        share: offer.share,
        state: offer.state ?? 'active',
      })),
    };
    this.createdStreams.push(stream);
    return stream;
  }

  async deleteStream(id: number): Promise<void> {
    this.deletedStreams.push(id);
    this.streams = this.streams.filter((stream) => stream.id !== id);
    this.createdStreams = this.createdStreams.filter((stream) => stream.id !== id);
  }

  async archiveCampaign(id: number): Promise<void> {
    this.archivedCampaigns.push(id);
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

  function ensureOffers(...ids: number[]): void {
    for (const id of ids) {
      if (fake.offers.some((offer) => offer.id === id)) continue;
      fake.offers.push({
        id,
        name: `offer ${id}`,
        state: 'active',
        payout_value: 10,
        payout_currency: 'USD',
        country: ['TH'],
      });
    }
  }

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

  it('rebalances pending shares after pull when Keitaro changes the offer set', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    ensureOffers(18005);

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 70 })
      .expect(200);

    fake.streams = [
      {
        ...fake.streams[0],
        offers: [
          { id: 2661, stream_id: 1707, offer_id: 18002, state: 'active', share: 50 },
          { id: 2665, stream_id: 1707, offer_id: 18004, state: 'active', share: 30 },
          { id: 2666, stream_id: 1707, offer_id: 18005, state: 'active', share: 20 },
        ],
      },
    ];
    await request(app.getHttpServer()).post('/api/campaigns/936/fetch').expect(201);
    await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(201);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    const offers = detail.body.streams[0].offers as {
      offerId: number;
      share: number;
      fixed: boolean;
    }[];
    expect(offers.map((offer) => [offer.offerId, offer.share, offer.fixed])).toEqual([
      [18002, 70, true],
      [18004, 15, false],
      [18005, 15, false],
    ]);
    expect(offers.reduce((sum, offer) => sum + offer.share, 0)).toBe(100);
  });

  it('soft-deletes offers removed in Keitaro and revives them on return', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    const [firstOffer] = fake.streams[0].offers ?? [];
    fake.streams = [{ ...fake.streams[0], offers: [firstOffer] }];

    const staged = await request(app.getHttpServer()).post('/api/campaigns/936/fetch').expect(201);
    expect(staged.body.results).toEqual([{ id: 936, status: 'pending' }]);
    await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(201);

    const hidden = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(
      hidden.body.streams[0].offers.map((offer: { offerId: number; removed: boolean; share: number }) => [
        offer.offerId,
        offer.removed,
        offer.share,
      ]),
    ).toEqual([
      [18002, false, 50],
      [18004, true, 50],
    ]);
    const hiddenList = await request(app.getHttpServer()).get('/api/campaigns').expect(200);
    expect(hiddenList.body[0].offersCount).toBe(1);

    fake.streams = [
      {
        ...fake.streams[0],
        offers: [
          { id: 2661, stream_id: 1707, offer_id: 18002, state: 'active', share: 50 },
          { id: 2665, stream_id: 1707, offer_id: 18004, state: 'active', share: 50 },
        ],
      },
    ];
    await request(app.getHttpServer()).post('/api/campaigns/936/fetch').expect(201);
    await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(201);

    const revived = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(
      revived.body.streams[0].offers.map((offer: { offerId: number; removed: boolean }) => [
        offer.offerId,
        offer.removed,
      ]),
    ).toEqual([
      [18002, false],
      [18004, false],
    ]);
    const revivedList = await request(app.getHttpServer()).get('/api/campaigns').expect(200);
    expect(revivedList.body[0].offersCount).toBe(2);
  });

  it('drops pending edits of an offer removed in Keitaro instead of resurrecting it', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 70 })
      .expect(200);

    const [, secondOffer] = fake.streams[0].offers ?? [];
    fake.streams = [{ ...fake.streams[0], offers: [secondOffer] }];
    await request(app.getHttpServer()).post('/api/campaigns/936/fetch').expect(201);
    await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(201);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(
      detail.body.streams[0].offers.map((offer: { offerId: number; removed: boolean }) => [
        offer.offerId,
        offer.removed,
      ]),
    ).toEqual([
      [18002, true],
      [18004, false],
    ]);
    expect(detail.body.changes).not.toContainEqual(
      expect.objectContaining({ entityKey: '1707:18002', field: 'share' }),
    );

    await request(app.getHttpServer())
      .patch('/api/campaigns/936')
      .send({ name: 'Kentaro edit' })
      .expect(200);
    await request(app.getHttpServer()).post('/api/campaigns/936/push').expect(201);
    expect(fake.updates.campaigns).toEqual([{ id: 936, body: { name: 'Kentaro edit' } }]);
    expect(fake.updates.streams).toEqual([
      {
        id: 1707,
        body: {
          offers: [{ offer_id: 18004, share: 100, state: 'active' }],
        },
      },
    ]);
  });

  it('toggles a local offer fix without changing shares', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    const before = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(before.body.streams[0].offers.map((offer: { fixed: boolean }) => offer.fixed)).toEqual([
      false,
      false,
    ]);

    const fixed = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: true })
      .expect(200);
    expect(
      fixed.body.streams[0].offers.map((offer: { offerId: number; share: number; fixed: boolean }) => [
        offer.offerId,
        offer.share,
        offer.fixed,
      ]),
    ).toEqual([
      [18002, 50, true],
      [18004, 50, false],
    ]);

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: true })
      .expect(200);

    const bad = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: 'yes' })
      .expect(422);
    expect(bad.body.code).toBe('invalid_field');

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/999999/fixed')
      .send({ fixed: true })
      .expect(404);

    const blocked = await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(422);
    expect(blocked.body.code).toBe('share_split_impossible');

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: false })
      .expect(200);
    await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(200);
    const zero = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18004/fixed')
      .send({ fixed: true })
      .expect(422);
    expect(zero.body.code).toBe('invalid_field');
  });

  it('rejects a share edit on the only unfixed offer', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: true })
      .expect(200);

    const locked = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18004')
      .send({ share: 40 })
      .expect(422);
    expect(locked.body).toMatchObject({ code: 'invalid_field' });
    expect(locked.body.message).toContain('only unfixed offer');

    const edited = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 40 })
      .expect(200);
    expect(
      edited.body.streams[0].offers.map(
        (offer: { offerId: number; share: number; fixed: boolean }) => [
          offer.offerId,
          offer.share,
          offer.fixed,
        ],
      ),
    ).toEqual([
      [18002, 40, true],
      [18004, 60, false],
    ]);
  });

  it('redistributes movable offers when offers are added around a fixed one', async () => {
    ensureOffers(18003, 18005);
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    const added = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18003')
      .send({ state: 'active' })
      .expect(200);
    expect(
      added.body.streams[0].offers.map((offer: { offerId: number; share: number }) => [
        offer.offerId,
        offer.share,
      ]),
    ).toEqual([
      [18002, 34],
      [18003, 33],
      [18004, 33],
    ]);

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18003/fixed')
      .send({ fixed: true })
      .expect(200);

    const fourth = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18005')
      .send({ state: 'active' })
      .expect(200);
    expect(
      fourth.body.streams[0].offers.map((offer: { offerId: number; share: number }) => [
        offer.offerId,
        offer.share,
      ]),
    ).toEqual([
      [18002, 23],
      [18003, 33],
      [18004, 22],
      [18005, 22],
    ]);
  });

  it('fixes a manually entered share and redistributes after unfixing', async () => {
    ensureOffers(18003);
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18003')
      .send({ state: 'active' })
      .expect(200);

    const manual = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 50 })
      .expect(200);
    expect(
      manual.body.streams[0].offers.map((offer: { share: number; fixed: boolean }) => [
        offer.share,
        offer.fixed,
      ]),
    ).toEqual([
      [50, true],
      [25, false],
      [25, false],
    ]);

    const unfixed = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: false })
      .expect(200);
    expect(unfixed.body.streams[0].offers.map((offer: { share: number }) => offer.share)).toEqual([
      34, 33, 33,
    ]);
  });

  it('re-adds an offer after it was deleted from Keitaro by push', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(200);
    await request(app.getHttpServer()).post('/api/campaigns/936/push').expect(201);
    expect(fake.streams[0].offers?.map((offer) => offer.offer_id)).toEqual([18002]);

    const added = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18004/removed')
      .send({ removed: false })
      .expect(200);
    expect(
      added.body.streams[0].offers.map((offer: { offerId: number; share: number; removed: boolean }) => [
        offer.offerId,
        offer.share,
        offer.removed,
      ]),
    ).toEqual([
      [18002, 50, false],
      [18004, 50, false],
    ]);

    await request(app.getHttpServer()).post('/api/campaigns/936/push').expect(201);
    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(
      detail.body.streams[0].offers.map((offer: { offerId: number; share: number }) => [
        offer.offerId,
        offer.share,
      ]),
    ).toEqual([
      [18002, 50],
      [18004, 50],
    ]);
    expect(fake.streams[0].offers?.map((offer) => offer.offer_id)).toEqual([18002, 18004]);
  });

  it('keeps a fixed share when another offer is removed', async () => {
    ensureOffers(18003);
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18003')
      .send({ state: 'active' })
      .expect(200);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: true })
      .expect(200);

    const removed = await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18003')
      .expect(200);
    expect(
      removed.body.streams[0].offers.map((offer: { offerId: number; share: number; removed: boolean }) => [
        offer.offerId,
        offer.share,
        offer.removed,
      ]),
    ).toEqual([
      [18002, 34, false],
      [18003, 33, true],
      [18004, 66, false],
    ]);
  });

  it('restores a pending removal on discard', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(200);

    const discarded = await request(app.getHttpServer())
      .delete('/api/campaigns/936/draft')
      .expect(200);
    expect(discarded.body.changes).toEqual([]);
    expect(
      discarded.body.streams[0].offers.map((offer: { offerId: number; share: number; removed: boolean }) => [
        offer.offerId,
        offer.share,
        offer.removed,
      ]),
    ).toEqual([
      [18002, 50, false],
      [18004, 50, false],
    ]);
  });

  it('rejects a zero share input', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    const rejected = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18004')
      .send({ share: 0 })
      .expect(422);
    expect(rejected.body.code).toBe('invalid_field');

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(
      detail.body.streams[0].offers.map((offer: { offerId: number; share: number; removed: boolean }) => [
        offer.offerId,
        offer.share,
        offer.removed,
      ]),
    ).toEqual([
      [18002, 50, false],
      [18004, 50, false],
    ]);
  });

  it('keeps a removed offer removed on a repeated delete', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    const first = await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(200);
    expect(
      first.body.streams[0].offers.map((offer: { share: number; removed: boolean }) => [
        offer.share,
        offer.removed,
      ]),
    ).toEqual([
      [100, false],
      [50, true],
    ]);

    const second = await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(200);
    expect(
      second.body.streams[0].offers.map((offer: { share: number; removed: boolean }) => [
        offer.share,
        offer.removed,
      ]),
    ).toEqual([
      [100, false],
      [50, true],
    ]);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(
      detail.body.streams[0].offers.map((offer: { offerId: number; share: number; removed: boolean }) => [
        offer.offerId,
        offer.share,
        offer.removed,
      ]),
    ).toEqual([
      [18002, 100, false],
      [18004, 50, true],
    ]);
  });

  it('rejects the removal that cannot keep the sum at 100', async () => {
    ensureOffers(18003);
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18003')
      .send({ state: 'active' })
      .expect(200);
    for (const offerId of [18002, 18003, 18004]) {
      await request(app.getHttpServer())
        .put(`/api/campaigns/936/streams/1707/offers/${offerId}/fixed`)
        .send({ fixed: true })
        .expect(200);
    }

    const blocked = await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18003')
      .expect(422);
    expect(blocked.body.code).toBe('share_split_impossible');

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(detail.body.streams[0].offers.map((offer: { share: number }) => offer.share)).toEqual([
      34, 33, 33,
    ]);
  });

  it('returns a removed offer as movable and clears a stale fix', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18004/fixed')
      .send({ fixed: true })
      .expect(200);
    await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(200);

    const returned = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18004/removed')
      .send({ removed: false })
      .expect(200);
    expect(
      returned.body.streams[0].offers.map((offer: { offerId: number; share: number; fixed: boolean }) => [
        offer.offerId,
        offer.share,
        offer.fixed,
      ]),
    ).toEqual([
      [18002, 50, false],
      [18004, 50, false],
    ]);
  });

  it('ignores an unchanged share input and keeps state edits outside the split', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    const unchanged = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 50 })
      .expect(200);
    expect(
      unchanged.body.streams[0].offers.map((offer: { share: number; fixed: boolean }) => [
        offer.share,
        offer.fixed,
      ]),
    ).toEqual([
      [50, false],
      [50, false],
    ]);

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: true })
      .expect(200);
    const disabled = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ state: 'disabled' })
      .expect(200);
    expect(disabled.body.streams[0].offers[0]).toMatchObject({
      share: 50,
      fixed: true,
      state: 'disabled',
    });
    expect(disabled.body.streams[0].offers[1].share).toBe(50);
  });

  it('pushes pending shares, keeps the local fix and excludes it from the count', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 70 })
      .expect(200);

    const pushed = await request(app.getHttpServer()).post('/api/campaigns/936/push').expect(201);
    expect(pushed.body).toEqual({ pushed: true, changes: 2 });
    expect(fake.updates.streams).toEqual([
      {
        id: 1707,
        body: {
          offers: [
            { offer_id: 18002, share: 70, state: 'active' },
            { offer_id: 18004, share: 30, state: 'active' },
          ],
        },
      },
    ]);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(detail.body.changes).toEqual([]);
    expect(
      detail.body.streams[0].offers.map((offer: { share: number; fixed: boolean }) => [
        offer.share,
        offer.fixed,
      ]),
    ).toEqual([
      [70, true],
      [30, false],
    ]);
  });

  it('rejects a fix-only push before touching Keitaro', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: true })
      .expect(200);

    fake.campaign = { ...fake.campaign, name: 'changed elsewhere' };
    const pushed = await request(app.getHttpServer()).post('/api/campaigns/936/push').expect(400);
    expect(pushed.body.code).toBe('no_changes');
    expect(fake.updates.campaigns).toEqual([]);
    expect(fake.updates.streams).toEqual([]);

    const list = await request(app.getHttpServer()).get('/api/campaigns').expect(200);
    expect(list.body[0].changesCount).toBe(0);
  });

  it('keeps fixes across discard and prunes fixes of discarded draft offers', async () => {
    ensureOffers(18003);
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: true })
      .expect(200);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18003')
      .send({ state: 'active' })
      .expect(200);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18003/fixed')
      .send({ fixed: true })
      .expect(200);

    const discarded = await request(app.getHttpServer())
      .delete('/api/campaigns/936/draft')
      .expect(200);
    expect(discarded.body.changes).toEqual([]);
    expect(
      discarded.body.streams[0].offers.map((offer: { offerId: number; fixed: boolean }) => [
        offer.offerId,
        offer.fixed,
      ]),
    ).toEqual([
      [18002, true],
      [18004, false],
    ]);

    const readded = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18003')
      .send({ state: 'active' })
      .expect(200);
    expect(
      readded.body.streams[0].offers.map((offer: { offerId: number; fixed: boolean }) => [
        offer.offerId,
        offer.fixed,
      ]),
    ).toEqual([
      [18002, true],
      [18003, false],
      [18004, false],
    ]);

    const dataSource = app.get(DataSource);
    const fixedRows = (await dataSource.query(
      `SELECT entity_key FROM campaign_changes
       WHERE campaign_id = 936 AND field = '@fixed' ORDER BY entity_key`,
    )) as { entity_key: string }[];
    expect(fixedRows.map((row) => row.entity_key)).toEqual(['1707:18002']);
  });

  it('keeps offers intact across repeated pushes that renumber Keitaro link ids', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 70 })
      .expect(200);
    await request(app.getHttpServer()).post('/api/campaigns/936/push').expect(201);

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 60 })
      .expect(200);
    await request(app.getHttpServer()).post('/api/campaigns/936/push').expect(201);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(
      detail.body.streams[0].offers.map((offer: { offerId: number; share: number }) => [
        offer.offerId,
        offer.share,
      ]),
    ).toEqual([
      [18002, 60],
      [18004, 40],
    ]);
  });

  it('restores a dormant fix when the offer returns to Keitaro', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18004/fixed')
      .send({ fixed: true })
      .expect(200);

    const [firstOffer, secondOffer] = fake.streams[0].offers ?? [];
    fake.streams = [{ ...fake.streams[0], offers: [firstOffer] }];
    await request(app.getHttpServer()).post('/api/campaigns/936/fetch').expect(201);
    await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(201);

    fake.streams = [{ ...fake.streams[0], offers: [firstOffer, secondOffer] }];
    await request(app.getHttpServer()).post('/api/campaigns/936/fetch').expect(201);
    await request(app.getHttpServer()).post('/api/campaigns/936/pull').expect(201);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(
      detail.body.streams[0].offers.map((offer: { offerId: number; fixed: boolean }) => [
        offer.offerId,
        offer.fixed,
      ]),
    ).toEqual([
      [18002, false],
      [18004, true],
    ]);
  });

  it('rejects reverting a share or a local field', async () => {
    await request(app.getHttpServer()).post('/api/fetch').expect(201);
    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ share: 70 })
      .expect(200);

    const shareRevert = await request(app.getHttpServer())
      .delete('/api/campaigns/936/draft/field')
      .query({ entityType: 'stream_offer', entityKey: '1707:18002', field: 'share' })
      .expect(422);
    expect(shareRevert.body.code).toBe('invalid_field');

    const localRevert = await request(app.getHttpServer())
      .delete('/api/campaigns/936/draft/field')
      .query({ entityType: 'stream_offer', entityKey: '1707:18002', field: '@fixed' })
      .expect(422);
    expect(localRevert.body.code).toBe('invalid_field');

    await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002')
      .send({ state: 'disabled' })
      .expect(200);
    const stateRevert = await request(app.getHttpServer())
      .delete('/api/campaigns/936/draft/field')
      .query({ entityType: 'stream_offer', entityKey: '1707:18002', field: 'state' })
      .expect(200);
    expect(stateRevert.body.streams[0].offers[0].state).toBe('active');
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
    expect(
      shareChanged.body.streams[0].offers.map((offer: { share: number; fixed: boolean }) => [
        offer.share,
        offer.fixed,
      ]),
    ).toEqual([
      [70, true],
      [30, false],
    ]);

    const blocked = await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(422);
    expect(blocked.body.code).toBe('share_split_impossible');

    const unfixed = await request(app.getHttpServer())
      .put('/api/campaigns/936/streams/1707/offers/18002/fixed')
      .send({ fixed: false })
      .expect(200);
    expect(unfixed.body.streams[0].offers.map((offer: { share: number }) => offer.share)).toEqual([
      50, 50,
    ]);

    const removed = await request(app.getHttpServer())
      .delete('/api/campaigns/936/streams/1707/offers/18004')
      .expect(200);
    expect(removed.body.streams[0].offers.map((offer: { share: number }) => offer.share)).toEqual([
      100, 50,
    ]);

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
          offers: [{ offer_id: 18002, share: 100, state: 'active' }],
        },
      },
    ]);

    const detail = await request(app.getHttpServer()).get('/api/campaigns/936').expect(200);
    expect(detail.body.campaign.name).toBe('Kentaro edit');
    expect(detail.body.changes).toEqual([]);
    expect(
      detail.body.streams[0].offers.map((offer: { offerId: number; share: number; removed: boolean }) => [
        offer.offerId,
        offer.share,
        offer.removed,
      ]),
    ).toEqual([
      [18002, 100, false],
      [18004, 50, true],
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
      .send({ state: 'active' })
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

  it('serves create options from the Keitaro catalogues', async () => {
    const response = await request(app.getHttpServer()).get('/api/create-options').expect(200);

    expect(response.body).toEqual({
      domains: [{ id: 1813, name: 'kt-emulator.test', state: 'active' }],
      groups: [{ id: 10332, name: 'FORTESTS', state: null }],
      trafficSources: [{ id: 836, name: 'FORTESTS', state: 'active' }],
      offers: [
        { id: 18002, name: '18002 Fungiclean', state: 'active', country: ['TH'] },
        { id: 18004, name: '18004 Hepatix', state: 'active', country: ['DE'] },
      ],
    });
  });

  it('creates a campaign with the google and offer streams and mirrors it', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/campaigns')
      .send({
        name: 'DE Detox',
        geoCode: 'de',
        offerId: 18002,
        domainId: 1813,
        groupId: 10332,
        trafficSourceId: 836,
      })
      .expect(201);

    expect(response.body.campaign).toMatchObject({
      id: 1000,
      name: 'DE Detox',
      domainName: 'kt-emulator.test',
      trafficSourceName: 'FORTESTS',
      state: 'active',
    });
    expect(fake.createdCampaigns[0].alias).toMatch(/^[0-9a-f]{8}$/);
    expect(fake.deletedStreams).toEqual([8000]);
    expect(response.body.streams).toHaveLength(2);
    expect(response.body.streams[0]).toMatchObject({
      name: 'Google',
      type: 'regular',
      schema: 'redirect',
      actionType: 'http',
      actionPayload: 'https://www.google.com/',
      position: 1,
    });
    expect(response.body.streams[1]).toMatchObject({
      name: 'Offer',
      type: 'default',
      position: 2,
      offers: [{ offerId: 18002, share: 100, name: '18002 Fungiclean', removed: false }],
    });

    const local = await request(app.getHttpServer()).get('/api/campaigns/1000').expect(200);
    expect(local.body.campaign.name).toBe('DE Detox');
    expect(local.body.streams).toHaveLength(2);
    expect(local.body.sameAsRemote).toBe(true);
  });

  it('rejects create input before touching Keitaro', async () => {
    const badGeo = await request(app.getHttpServer())
      .post('/api/campaigns')
      .send({
        name: 'DE Detox',
        geoCode: 'D1',
        offerId: 18002,
        domainId: 1813,
        groupId: 10332,
        trafficSourceId: 836,
      })
      .expect(422);
    expect(badGeo.body.code).toBe('invalid_geo_code');

    const unknownOffer = await request(app.getHttpServer())
      .post('/api/campaigns')
      .send({
        name: 'DE Detox',
        geoCode: 'DE',
        offerId: 999999,
        domainId: 1813,
        groupId: 10332,
        trafficSourceId: 836,
      })
      .expect(422);
    expect(unknownOffer.body.code).toBe('unknown_offer');

    expect(fake.createdCampaigns).toHaveLength(0);
  });
});
