import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Offer attached to a Keitaro flow. Rows are reconciled on every fetch/pull/push:
 * the stable key is (stream_id, offer_id), `id` is a local surrogate primary key
 * and the Keitaro link row id is not stored.
 */
@Entity('stream_offers')
export class StreamOfferEntity {
  @PrimaryGeneratedColumn('increment')
  id!: number;

  @Column({ name: 'stream_id', type: 'integer' })
  streamId!: number;

  @Column({ name: 'offer_id', type: 'integer' })
  offerId!: number;

  @Column({ type: 'integer' })
  share!: number;

  @Column({ type: 'text' })
  state!: string;

  /** Set when Keitaro no longer has the offer in this flow; the row is kept. */
  @Column({ name: 'removed_at', type: 'text', nullable: true })
  removedAt!: string | null;
}
