import type { MigrationInterface, QueryRunner } from 'typeorm';

export class StreamOfferRemovedAt1796131200000 implements MigrationInterface {
  name = 'StreamOfferRemovedAt1796131200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE stream_offers ADD COLUMN removed_at TEXT`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE stream_offers DROP COLUMN removed_at`);
  }
}
