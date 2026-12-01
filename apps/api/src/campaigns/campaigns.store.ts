import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { CampaignChangeEntity } from '../db/entities/campaign-change.entity.js';
import { CampaignSnapshotEntity } from '../db/entities/campaign-snapshot.entity.js';
import { CampaignEntity } from '../db/entities/campaign.entity.js';
import { OfferEntity } from '../db/entities/offer.entity.js';
import { StreamEntity } from '../db/entities/stream.entity.js';
import type { KeitaroOffer } from '../keitaro/keitaro.types.js';
import type { CampaignDto, CampaignSummaryDto, StreamDto } from './campaign.dto.js';
import type { CampaignShape, CampaignTree, StreamOfferRef, StreamShape } from './campaign-tree.js';
import {
  OFFER_FIXED_FIELD,
  OFFER_REMOVED_FIELD,
  type CampaignChange,
  type ChangeEntityType,
} from './draft.js';

interface CampaignRow {
  id: number;
  alias: string;
  name: string;
  state: string;
  type: string;
  group_id: number | null;
  group_name: string | null;
  domain_id: number | null;
  domain_name: string | null;
  traffic_source_id: number | null;
  traffic_source_name: string | null;
  cost_type: string;
  cost_value: number;
  cost_currency: string;
  notes: string;
  remote_created_at: string;
  remote_updated_at: string;
  synced_at: string;
  removed_at: string | null;
}

interface SummaryRow {
  id: number;
  name: string;
  alias: string;
  state: string;
  type: string;
  group_name: string | null;
  domain_name: string | null;
  traffic_source_name: string | null;
  cost_type: string;
  cost_value: number;
  cost_currency: string;
  streams_count: number;
  offers_count: number;
  synced_at: string;
  removed_at: string | null;
  remote_fetched_at: string | null;
  changes_count: number;
}

interface StreamRow {
  id: number;
  position: number;
  name: string;
  state: string;
  type: string;
  schema: string;
  action_type: string;
  action_payload: string | null;
  weight: number;
}

interface OfferLineRow {
  stream_id: number;
  position: number;
  name: string;
  state: string;
  type: string;
  schema: string;
  action_type: string;
  action_payload: string | null;
  weight: number;
  offer_id: number | null;
  share: number | null;
  offer_state: string | null;
  offer_name: string | null;
  payout_value: number | null;
  payout_currency: string | null;
  country: string | null;
}

interface OfferRefRow {
  id: number;
  stream_id: number;
  offer_id: number;
  share: number;
  state: string;
}

export interface SnapshotRecord {
  campaignId: number;
  fetchedAt: string;
  remoteUpdatedAt: string | null;
  removed: boolean;
  payloadJson: string;
}

export interface OfferCatalogRow {
  offerId: number;
  name: string | null;
  state: string | null;
  payoutValue: number | null;
  payoutCurrency: string | null;
  country: string[];
}

const CAMPAIGN_COLUMNS = `
  id, alias, name, state, type, group_id, group_name, domain_id, domain_name,
  traffic_source_id, traffic_source_name, cost_type, cost_value, cost_currency, notes,
  remote_created_at, remote_updated_at, synced_at, removed_at`;

const STREAM_COLUMNS = `
  id, position, name, state, type, schema, action_type, action_payload, weight`;

function campaignShapeFromRow(row: CampaignRow): CampaignShape {
  return {
    id: row.id,
    alias: row.alias,
    name: row.name,
    state: row.state,
    type: row.type,
    groupId: row.group_id,
    groupName: row.group_name,
    domainId: row.domain_id,
    domainName: row.domain_name,
    trafficSourceId: row.traffic_source_id,
    trafficSourceName: row.traffic_source_name,
    costType: row.cost_type,
    costValue: row.cost_value,
    costCurrency: row.cost_currency,
    notes: row.notes,
    remoteCreatedAt: row.remote_created_at,
    remoteUpdatedAt: row.remote_updated_at,
  };
}

@Injectable()
export class CampaignsStore {
  constructor(private readonly dataSource: DataSource) {}

  async listSummaries(): Promise<CampaignSummaryDto[]> {
    const rows = (await this.dataSource.query(`
      SELECT c.id, c.name, c.alias, c.state, c.type, c.group_name, c.domain_name,
             c.traffic_source_name, c.cost_type, c.cost_value, c.cost_currency,
             c.synced_at, c.removed_at,
             (SELECT COUNT(*) FROM streams s
               WHERE s.campaign_id = c.id AND s.removed_at IS NULL) AS streams_count,
             (SELECT COUNT(*) FROM stream_offers so
               JOIN streams s ON s.id = so.stream_id
               WHERE s.campaign_id = c.id AND s.removed_at IS NULL
                 AND so.removed_at IS NULL) AS offers_count,
             snap.fetched_at AS remote_fetched_at,
             (SELECT COUNT(*) FROM campaign_changes ch
               WHERE ch.campaign_id = c.id AND ch.field NOT LIKE '@%') AS changes_count
      FROM campaigns c
      LEFT JOIN campaign_snapshots snap ON snap.campaign_id = c.id
      ORDER BY c.remote_updated_at DESC, c.id DESC
    `)) as SummaryRow[];

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      alias: row.alias,
      state: row.state,
      type: row.type,
      groupName: row.group_name,
      domainName: row.domain_name,
      trafficSourceName: row.traffic_source_name,
      costType: row.cost_type,
      costValue: row.cost_value,
      costCurrency: row.cost_currency,
      streamsCount: row.streams_count,
      offersCount: row.offers_count,
      syncedAt: row.synced_at,
      removedAt: row.removed_at,
      sameAsRemote: row.remote_fetched_at === null,
      remoteFetchedAt: row.remote_fetched_at,
      changesCount: row.changes_count,
    }));
  }

  async loadCampaign(
    campaignId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<CampaignDto | null> {
    const rows = (await manager.query(
      `SELECT ${CAMPAIGN_COLUMNS} FROM campaigns WHERE id = ?`,
      [campaignId],
    )) as CampaignRow[];
    const row = rows[0];
    if (!row) return null;

    return { ...campaignShapeFromRow(row), syncedAt: row.synced_at, removedAt: row.removed_at };
  }

  async loadStreams(campaignId: number): Promise<StreamDto[]> {
    const rows = (await this.dataSource.query(
      `SELECT s.id AS stream_id, s.position, s.name, s.state, s.type, s.schema, s.action_type,
              s.action_payload, s.weight,
              so.offer_id, so.share, so.state AS offer_state,
              o.name AS offer_name, o.payout_value, o.payout_currency, o.country
       FROM streams s
       LEFT JOIN stream_offers so ON so.stream_id = s.id AND so.removed_at IS NULL
       LEFT JOIN offers o ON o.id = so.offer_id
       WHERE s.campaign_id = ? AND s.removed_at IS NULL
       ORDER BY s.position, s.id, so.share DESC, so.offer_id`,
      [campaignId],
    )) as OfferLineRow[];

    const streams = new Map<number, StreamDto>();
    for (const row of rows) {
      let stream = streams.get(row.stream_id);
      if (!stream) {
        stream = {
          id: row.stream_id,
          position: row.position,
          name: row.name,
          state: row.state,
          type: row.type,
          schema: row.schema,
          actionType: row.action_type,
          actionPayload: row.action_payload,
          weight: row.weight,
          offers: [],
        };
        streams.set(row.stream_id, stream);
      }
      if (row.offer_id !== null && row.share !== null && row.offer_state !== null) {
        stream.offers.push({
          offerId: row.offer_id,
          share: row.share,
          state: row.offer_state,
          name: row.offer_name,
          payoutValue: row.payout_value,
          payoutCurrency: row.payout_currency,
          country: row.country === null ? null : (JSON.parse(row.country) as string[]),
          fixed: false,
          removed: false,
        });
      }
    }

    return [...streams.values()];
  }

  /** Tree of our own version; null when the campaign is unknown or removed. */
  async loadTree(campaignId: number, manager: EntityManager = this.dataSource.manager): Promise<CampaignTree | null> {
    const campaignRows = (await manager.query(
      `SELECT ${CAMPAIGN_COLUMNS} FROM campaigns WHERE id = ? AND removed_at IS NULL`,
      [campaignId],
    )) as CampaignRow[];
    const campaignRow = campaignRows[0];
    if (!campaignRow) return null;

    const streamRows = (await manager.query(
      `SELECT ${STREAM_COLUMNS} FROM streams
       WHERE campaign_id = ? AND removed_at IS NULL
       ORDER BY position, id`,
      [campaignId],
    )) as StreamRow[];

    const offerRows = (await manager.query(
      `SELECT so.id, so.stream_id, so.offer_id, so.share, so.state
       FROM stream_offers so
       JOIN streams s ON s.id = so.stream_id
       WHERE s.campaign_id = ? AND s.removed_at IS NULL AND so.removed_at IS NULL
       ORDER BY so.offer_id, so.id`,
      [campaignId],
    )) as OfferRefRow[];

    const offersByStream = new Map<number, StreamOfferRef[]>();
    for (const row of offerRows) {
      const list = offersByStream.get(row.stream_id) ?? [];
      list.push({ id: row.id, offerId: row.offer_id, share: row.share, state: row.state });
      offersByStream.set(row.stream_id, list);
    }

    const streams: StreamShape[] = streamRows.map((row) => ({
      id: row.id,
      position: row.position,
      name: row.name,
      state: row.state,
      type: row.type,
      schema: row.schema,
      actionType: row.action_type,
      actionPayload: row.action_payload,
      weight: row.weight,
      offers: offersByStream.get(row.id) ?? [],
    }));

    return { campaign: campaignShapeFromRow(campaignRow), streams };
  }

  async loadActiveCampaignIds(manager: EntityManager): Promise<number[]> {
    const rows = (await manager.query(
      `SELECT id FROM campaigns WHERE removed_at IS NULL ORDER BY id`,
    )) as { id: number }[];
    return rows.map((row) => row.id);
  }

  async getSnapshot(
    campaignId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<SnapshotRecord | null> {
    const rows = (await manager.query(
      `SELECT campaign_id, fetched_at, remote_updated_at, removed, payload_json
       FROM campaign_snapshots WHERE campaign_id = ?`,
      [campaignId],
    )) as {
      campaign_id: number;
      fetched_at: string;
      remote_updated_at: string | null;
      removed: number;
      payload_json: string;
    }[];
    const row = rows[0];
    if (!row) return null;

    return {
      campaignId: row.campaign_id,
      fetchedAt: row.fetched_at,
      remoteUpdatedAt: row.remote_updated_at,
      removed: row.removed === 1,
      payloadJson: row.payload_json,
    };
  }

  async putSnapshot(manager: EntityManager, snapshot: SnapshotRecord): Promise<void> {
    await manager.getRepository(CampaignSnapshotEntity).save({
      campaignId: snapshot.campaignId,
      fetchedAt: snapshot.fetchedAt,
      remoteUpdatedAt: snapshot.remoteUpdatedAt,
      removed: snapshot.removed,
      payloadJson: snapshot.payloadJson,
    });
  }

  async deleteSnapshot(manager: EntityManager, campaignId: number): Promise<void> {
    await manager.getRepository(CampaignSnapshotEntity).delete({ campaignId });
  }

  async loadOfferCatalog(offerIds: number[]): Promise<Map<number, OfferCatalogRow>> {
    if (offerIds.length === 0) return new Map();
    const placeholders = offerIds.map(() => '?').join(', ');
    const rows = (await this.dataSource.query(
      `SELECT id, name, state, payout_value, payout_currency, country FROM offers WHERE id IN (${placeholders})`,
      offerIds,
    )) as {
      id: number;
      name: string | null;
      state: string | null;
      payout_value: number | null;
      payout_currency: string | null;
      country: string | null;
    }[];

    const catalog = new Map<number, OfferCatalogRow>();
    for (const row of rows) {
      catalog.set(row.id, {
        offerId: row.id,
        name: row.name,
        state: row.state,
        payoutValue: row.payout_value,
        payoutCurrency: row.payout_currency,
        country: row.country === null ? [] : (JSON.parse(row.country) as string[]),
      });
    }
    return catalog;
  }

  async upsertCatalog(manager: EntityManager, offers: KeitaroOffer[], now: string): Promise<number> {
    if (offers.length === 0) return 0;
    await manager.getRepository(OfferEntity).upsert(
      offers.map((offer) => ({
        id: offer.id,
        name: offer.name,
        state: offer.state,
        payoutValue: offer.payout_value,
        payoutCurrency: offer.payout_currency,
        country: JSON.stringify(offer.country ?? []),
        syncedAt: now,
      })),
      ['id'],
    );
    return offers.length;
  }

  /** Writes/updates our version of a campaign from a tree (bootstrap and pull). */
  async writeTree(manager: EntityManager, tree: CampaignTree, now: string): Promise<void> {
    const campaign = tree.campaign;
    await manager.getRepository(CampaignEntity).save({
      id: campaign.id,
      alias: campaign.alias,
      name: campaign.name,
      state: campaign.state,
      type: campaign.type,
      groupId: campaign.groupId,
      groupName: campaign.groupName,
      domainId: campaign.domainId,
      domainName: campaign.domainName,
      trafficSourceId: campaign.trafficSourceId,
      trafficSourceName: campaign.trafficSourceName,
      costType: campaign.costType,
      costValue: campaign.costValue,
      costCurrency: campaign.costCurrency,
      notes: campaign.notes,
      remoteCreatedAt: campaign.remoteCreatedAt,
      remoteUpdatedAt: campaign.remoteUpdatedAt,
      syncedAt: now,
      removedAt: null,
    });

    const offerIds = [...new Set(tree.streams.flatMap((stream) => stream.offers.map((offer) => offer.offerId)))];
    if (offerIds.length > 0) {
      await manager.query(
        `INSERT OR IGNORE INTO offers (id) VALUES ${offerIds.map(() => '(?)').join(', ')}`,
        offerIds,
      );
    }

    const streamRepository = manager.getRepository(StreamEntity);
    const existingStreams = await streamRepository.find({ where: { campaignId: campaign.id } });
    const incomingStreamIds = new Set(tree.streams.map((stream) => stream.id));

    for (const stream of existingStreams) {
      if (incomingStreamIds.has(stream.id)) continue;
      await streamRepository.update({ id: stream.id }, { removedAt: now });
      await this.markMissingStreamOffers(manager, campaign.id, stream.id, [], now);
    }

    for (const stream of tree.streams) {
      await streamRepository.save({
        id: stream.id,
        campaignId: campaign.id,
        position: stream.position,
        name: stream.name,
        state: stream.state,
        type: stream.type,
        schema: stream.schema,
        actionType: stream.actionType,
        actionPayload: stream.actionPayload,
        weight: stream.weight,
        syncedAt: now,
        removedAt: null,
      });
      for (const offer of stream.offers) {
        await manager.query(
          `INSERT INTO stream_offers (stream_id, offer_id, share, state, removed_at)
           VALUES (?, ?, ?, ?, NULL)
           ON CONFLICT(stream_id, offer_id) DO UPDATE SET
             share = excluded.share, state = excluded.state, removed_at = NULL`,
          [stream.id, offer.offerId, offer.share, offer.state],
        );
      }
      await this.markMissingStreamOffers(
        manager,
        campaign.id,
        stream.id,
        stream.offers.map((offer) => offer.offerId),
        now,
      );
    }
  }

  /** Marks offers that disappeared from a stream and drops their pending edits. */
  private async markMissingStreamOffers(
    manager: EntityManager,
    campaignId: number,
    streamId: number,
    keepOfferIds: number[],
    now: string,
  ): Promise<void> {
    const keepClause =
      keepOfferIds.length > 0 ? `AND offer_id NOT IN (${keepOfferIds.map(() => '?').join(', ')})` : '';
    const rows = (await manager.query(
      `SELECT offer_id FROM stream_offers
       WHERE stream_id = ? AND removed_at IS NULL ${keepClause}`,
      keepOfferIds.length > 0 ? [streamId, ...keepOfferIds] : [streamId],
    )) as { offer_id: number }[];
    if (rows.length === 0) return;

    const removedIds = rows.map((row) => row.offer_id);
    await manager.query(
      `UPDATE stream_offers SET removed_at = ?
       WHERE stream_id = ? AND offer_id IN (${removedIds.map(() => '?').join(', ')})`,
      [now, streamId, ...removedIds],
    );
    for (const offerId of removedIds) {
      await manager.query(
        `DELETE FROM campaign_changes
         WHERE campaign_id = ? AND entity_type = 'stream_offer' AND entity_key = ?
           AND field NOT LIKE '@%'`,
        [campaignId, `${streamId}:${offerId}`],
      );
    }
  }

  async touchSynced(manager: EntityManager, tree: CampaignTree, now: string): Promise<void> {
    await manager.getRepository(CampaignEntity).update(
      { id: tree.campaign.id },
      { syncedAt: now, remoteUpdatedAt: tree.campaign.remoteUpdatedAt },
    );
    await manager.getRepository(StreamEntity).update(
      { campaignId: tree.campaign.id },
      { syncedAt: now },
    );
  }

  /** Applies "removed in Keitaro" to our version without touching other campaigns. */
  async markRemoved(manager: EntityManager, campaignId: number, now: string): Promise<void> {
    await manager.getRepository(CampaignEntity).update({ id: campaignId }, { removedAt: now });
    await manager.query(
      `UPDATE streams SET removed_at = ? WHERE campaign_id = ? AND removed_at IS NULL`,
      [now, campaignId],
    );
    await manager.query(
      `UPDATE stream_offers SET removed_at = ?
       WHERE stream_id IN (SELECT id FROM streams WHERE campaign_id = ?) AND removed_at IS NULL`,
      [now, campaignId],
    );
    await manager.query(
      `DELETE FROM campaign_changes WHERE campaign_id = ? AND field NOT LIKE '@%'`,
      [campaignId],
    );
  }

  /** Local fixed keys as "<streamId>:<offerId>" for a campaign. */
  async loadFixedKeys(
    campaignId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Set<string>> {
    const rows = (await manager.query(
      `SELECT entity_key FROM campaign_changes
       WHERE campaign_id = ? AND entity_type = 'stream_offer' AND field = ?`,
      [campaignId, OFFER_FIXED_FIELD],
    )) as { entity_key: string }[];
    return new Set(rows.map((row) => row.entity_key));
  }

  /** Offers marked removed in the draft, as "<streamId>:<offerId>". */
  async loadRemovedKeys(
    campaignId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Set<string>> {
    const rows = (await manager.query(
      `SELECT entity_key FROM campaign_changes
       WHERE campaign_id = ? AND entity_type = 'stream_offer' AND field = ? AND value_json = 'true'`,
      [campaignId, OFFER_REMOVED_FIELD],
    )) as { entity_key: string }[];
    return new Set(rows.map((row) => row.entity_key));
  }

  /** Soft-deleted offers of active streams; shown as removed with a return action. */
  async loadSoftDeletedOffers(
    campaignId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<{ streamId: number; offerId: number; share: number; state: string }[]> {
    const rows = (await manager.query(
      `SELECT so.stream_id, so.offer_id, so.share, so.state
       FROM stream_offers so
       JOIN streams s ON s.id = so.stream_id
       WHERE s.campaign_id = ? AND s.removed_at IS NULL AND so.removed_at IS NOT NULL
       ORDER BY so.stream_id, so.offer_id`,
      [campaignId],
    )) as { stream_id: number; offer_id: number; share: number; state: string }[];
    return rows.map((row) => ({
      streamId: row.stream_id,
      offerId: row.offer_id,
      share: row.share,
      state: row.state,
    }));
  }

  /** Any stored offer row, including soft-deleted ones. */
  async findStreamOffer(
    streamId: number,
    offerId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<{ share: number; state: string; removedAt: string | null } | null> {
    const rows = (await manager.query(
      `SELECT share, state, removed_at FROM stream_offers WHERE stream_id = ? AND offer_id = ?`,
      [streamId, offerId],
    )) as { share: number; state: string; removed_at: string | null }[];
    const row = rows[0];
    if (!row) return null;
    return { share: row.share, state: row.state, removedAt: row.removed_at };
  }

  async listChanges(
    campaignId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<CampaignChange[]> {
    const rows = (await manager.query(
      `SELECT entity_type, entity_key, field, value_json, updated_at
       FROM campaign_changes WHERE campaign_id = ?
       ORDER BY entity_type, entity_key, field`,
      [campaignId],
    )) as {
      entity_type: ChangeEntityType;
      entity_key: string;
      field: string;
      value_json: string;
      updated_at: string;
    }[];

    return rows.map((row) => ({
      entityType: row.entity_type,
      entityKey: row.entity_key,
      field: row.field,
      value: JSON.parse(row.value_json) as unknown,
      updatedAt: row.updated_at,
    }));
  }

  async upsertChange(
    manager: EntityManager,
    campaignId: number,
    entityType: ChangeEntityType,
    entityKey: string,
    field: string,
    value: unknown,
    now: string,
  ): Promise<void> {
    await manager.getRepository(CampaignChangeEntity).upsert(
      {
        campaignId,
        entityType,
        entityKey,
        field,
        valueJson: JSON.stringify(value),
        updatedAt: now,
      },
      ['campaignId', 'entityType', 'entityKey', 'field'],
    );
  }

  async deleteChange(
    manager: EntityManager,
    campaignId: number,
    entityType: ChangeEntityType,
    entityKey: string,
    field: string,
  ): Promise<void> {
    await manager
      .getRepository(CampaignChangeEntity)
      .delete({ campaignId, entityType, entityKey, field });
  }

  async deletePendingChanges(manager: EntityManager, campaignId: number): Promise<void> {
    await manager.query(
      `DELETE FROM campaign_changes WHERE campaign_id = ? AND field NOT LIKE '@%'`,
      [campaignId],
    );
  }

  /** Drops local-only rows whose offer no longer exists in the mirror at all. */
  async pruneOrphanLocalChanges(manager: EntityManager, campaignId: number): Promise<void> {
    await manager.query(
      `DELETE FROM campaign_changes
       WHERE campaign_id = ? AND entity_type = 'stream_offer' AND field LIKE '@%'
         AND NOT EXISTS (
           SELECT 1 FROM stream_offers so
           JOIN streams s ON s.id = so.stream_id
           WHERE s.campaign_id = ?
             AND s.id = CAST(substr(entity_key, 1, instr(entity_key, ':') - 1) AS INTEGER)
             AND so.offer_id = CAST(substr(entity_key, instr(entity_key, ':') + 1) AS INTEGER)
         )`,
      [campaignId, campaignId],
    );
  }

  async searchOffers(query: string, limit = 50): Promise<OfferCatalogRow[]> {
    const rows = (await this.dataSource.query(
      `SELECT id, name, state, payout_value, payout_currency, country
       FROM offers
       WHERE ? = '' OR name LIKE ?
       ORDER BY name
       LIMIT ?`,
      [query, `%${query}%`, limit],
    )) as {
      id: number;
      name: string | null;
      state: string | null;
      payout_value: number | null;
      payout_currency: string | null;
      country: string | null;
    }[];

    return rows.map((row) => ({
      offerId: row.id,
      name: row.name,
      state: row.state,
      payoutValue: row.payout_value,
      payoutCurrency: row.payout_currency,
      country: row.country === null ? [] : (JSON.parse(row.country) as string[]),
    }));
  }
}
