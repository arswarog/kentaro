import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CampaignChanges1796130600000 implements MigrationInterface {
  name = 'CampaignChanges1796130600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE campaign_changes (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        campaign_id INTEGER NOT NULL REFERENCES campaigns(id),
        entity_type TEXT    NOT NULL,
        entity_key  TEXT    NOT NULL,
        field       TEXT    NOT NULL,
        value_json  TEXT    NOT NULL,
        updated_at  TEXT    NOT NULL,
        UNIQUE (campaign_id, entity_type, entity_key, field)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX idx_campaign_changes_campaign ON campaign_changes (campaign_id)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE campaign_changes`);
  }
}
