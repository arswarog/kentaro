import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * Offer catalog cache. Rows created from a stream reference may stay empty
 * (name/state null) until a catalog fetch fills them in.
 */
@Entity('offers')
export class OfferEntity {
  @PrimaryColumn({ type: 'integer' })
  id!: number;

  @Column({ type: 'text', nullable: true })
  name!: string | null;

  @Column({ type: 'text', nullable: true })
  state!: string | null;

  @Column({ name: 'payout_value', type: 'real', nullable: true })
  payoutValue!: number | null;

  @Column({ name: 'payout_currency', type: 'text', nullable: true })
  payoutCurrency!: string | null;

  @Column({ type: 'text', nullable: true })
  country!: string | null;

  @Column({ name: 'synced_at', type: 'text', nullable: true })
  syncedAt!: string | null;
}
