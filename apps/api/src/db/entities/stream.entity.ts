import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Keitaro flow (stream) of a campaign. */
@Entity('streams')
export class StreamEntity {
  @PrimaryColumn({ type: 'integer' })
  id!: number;

  @Column({ name: 'campaign_id', type: 'integer' })
  campaignId!: number;

  @Column({ type: 'integer' })
  position!: number;

  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'text' })
  state!: string;

  @Column({ type: 'text' })
  type!: string;

  @Column({ type: 'text' })
  schema!: string;

  @Column({ name: 'action_type', type: 'text' })
  actionType!: string;

  @Column({ name: 'action_payload', type: 'text', nullable: true })
  actionPayload!: string | null;

  @Column({ type: 'real' })
  weight!: number;

  @Column({ name: 'synced_at', type: 'text' })
  syncedAt!: string;

  @Column({ name: 'removed_at', type: 'text', nullable: true })
  removedAt!: string | null;
}
