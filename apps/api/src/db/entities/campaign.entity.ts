import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Keitaro campaign mirrored into our own tables. Never written by read paths. */
@Entity('campaigns')
export class CampaignEntity {
  @PrimaryColumn({ type: 'integer' })
  id!: number;

  @Column({ type: 'text' })
  alias!: string;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'text' })
  state!: string;

  @Column({ type: 'text' })
  type!: string;

  @Column({ name: 'group_id', type: 'integer', nullable: true })
  groupId!: number | null;

  @Column({ name: 'group_name', type: 'text', nullable: true })
  groupName!: string | null;

  @Column({ name: 'domain_id', type: 'integer', nullable: true })
  domainId!: number | null;

  @Column({ name: 'domain_name', type: 'text', nullable: true })
  domainName!: string | null;

  @Column({ name: 'traffic_source_id', type: 'integer', nullable: true })
  trafficSourceId!: number | null;

  @Column({ name: 'traffic_source_name', type: 'text', nullable: true })
  trafficSourceName!: string | null;

  @Column({ name: 'cost_type', type: 'text' })
  costType!: string;

  @Column({ name: 'cost_value', type: 'real' })
  costValue!: number;

  @Column({ name: 'cost_currency', type: 'text' })
  costCurrency!: string;

  @Column({ type: 'text' })
  notes!: string;

  @Column({ name: 'remote_created_at', type: 'text' })
  remoteCreatedAt!: string;

  @Column({ name: 'remote_updated_at', type: 'text' })
  remoteUpdatedAt!: string;

  @Column({ name: 'synced_at', type: 'text' })
  syncedAt!: string;

  @Column({ name: 'removed_at', type: 'text', nullable: true })
  removedAt!: string | null;
}
