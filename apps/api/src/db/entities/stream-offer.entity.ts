import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Offer attached to a Keitaro flow; the whole set is replaced on every fetch. */
@Entity('stream_offers')
export class StreamOfferEntity {
  /** Keitaro's own row id from the flow response. */
  @PrimaryColumn({ type: 'integer' })
  id!: number;

  @Column({ name: 'stream_id', type: 'integer' })
  streamId!: number;

  @Column({ name: 'offer_id', type: 'integer' })
  offerId!: number;

  @Column({ type: 'integer' })
  share!: number;

  @Column({ type: 'text' })
  state!: string;
}
