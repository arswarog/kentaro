import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitSchema1796130086125 implements MigrationInterface {
  name = 'InitSchema1796130086125';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE campaigns (
        id                   INTEGER PRIMARY KEY,
        alias                TEXT    NOT NULL,
        name                 TEXT    NOT NULL,
        state                TEXT    NOT NULL,
        type                 TEXT    NOT NULL,
        group_id             INTEGER,
        group_name           TEXT,
        domain_id            INTEGER,
        domain_name          TEXT,
        traffic_source_id    INTEGER,
        traffic_source_name  TEXT,
        cost_type            TEXT    NOT NULL,
        cost_value           REAL    NOT NULL DEFAULT 0,
        cost_currency        TEXT    NOT NULL,
        notes                TEXT    NOT NULL DEFAULT '',
        remote_created_at    TEXT    NOT NULL,
        remote_updated_at    TEXT    NOT NULL,
        synced_at            TEXT    NOT NULL,
        removed_at           TEXT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX idx_campaigns_active ON campaigns (removed_at, remote_updated_at DESC)`,
    );

    await queryRunner.query(`
      CREATE TABLE streams (
        id             INTEGER PRIMARY KEY,
        campaign_id    INTEGER NOT NULL REFERENCES campaigns(id),
        position       INTEGER NOT NULL,
        name           TEXT    NOT NULL,
        state          TEXT    NOT NULL,
        type           TEXT    NOT NULL,
        schema         TEXT    NOT NULL,
        action_type    TEXT    NOT NULL,
        action_payload TEXT,
        weight         REAL    NOT NULL DEFAULT 0,
        synced_at      TEXT    NOT NULL,
        removed_at     TEXT
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_streams_campaign ON streams (campaign_id, position)`);

    await queryRunner.query(`
      CREATE TABLE offers (
        id              INTEGER PRIMARY KEY,
        name            TEXT,
        state           TEXT,
        payout_value    REAL,
        payout_currency TEXT,
        country         TEXT,
        synced_at       TEXT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE stream_offers (
        id        INTEGER PRIMARY KEY,
        stream_id INTEGER NOT NULL REFERENCES streams(id),
        offer_id  INTEGER NOT NULL REFERENCES offers(id),
        share     INTEGER NOT NULL,
        state     TEXT    NOT NULL,
        UNIQUE (stream_id, offer_id)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_stream_offers_offer ON stream_offers (offer_id)`);

    await queryRunner.query(`
      CREATE TABLE campaign_snapshots (
        campaign_id       INTEGER PRIMARY KEY,
        fetched_at        TEXT    NOT NULL,
        remote_updated_at TEXT,
        removed           INTEGER NOT NULL DEFAULT 0,
        payload_json      TEXT    NOT NULL
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE campaign_snapshots`);
    await queryRunner.query(`DROP TABLE stream_offers`);
    await queryRunner.query(`DROP TABLE offers`);
    await queryRunner.query(`DROP TABLE streams`);
    await queryRunner.query(`DROP TABLE campaigns`);
  }
}
