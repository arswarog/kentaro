import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

/** Pending field edit on top of our campaign version, pushed to Keitaro later. */
@Entity('campaign_changes')
@Unique('uq_campaign_changes_target', ['campaignId', 'entityType', 'entityKey', 'field'])
export class CampaignChangeEntity {
  @PrimaryGeneratedColumn('increment')
  id!: number;

  @Column({ name: 'campaign_id', type: 'integer' })
  campaignId!: number;

  /** campaign | stream | stream_offer */
  @Column({ name: 'entity_type', type: 'text' })
  entityType!: string;

  /** campaign id, stream id or "<streamId>:<offerId>" */
  @Column({ name: 'entity_key', type: 'text' })
  entityKey!: string;

  @Column({ type: 'text' })
  field!: string;

  @Column({ name: 'value_json', type: 'text' })
  valueJson!: string;

  @Column({ name: 'updated_at', type: 'text' })
  updatedAt!: string;
}
