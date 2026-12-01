import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * Staged Keitaro state of one campaign: written by fetch, consumed by pull.
 * payloadJson holds a normalized CampaignTree or `{"removed":true}`.
 */
@Entity('campaign_snapshots')
export class CampaignSnapshotEntity {
  @PrimaryColumn({ name: 'campaign_id', type: 'integer' })
  campaignId!: number;

  @Column({ name: 'fetched_at', type: 'text' })
  fetchedAt!: string;

  @Column({ name: 'remote_updated_at', type: 'text', nullable: true })
  remoteUpdatedAt!: string | null;

  @Column({ type: 'boolean' })
  removed!: boolean;

  @Column({ name: 'payload_json', type: 'text' })
  payloadJson!: string;
}
