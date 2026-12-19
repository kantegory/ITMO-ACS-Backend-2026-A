import { Entity, Column, Index, Unique } from 'typeorm';
import { BaseEntity } from '../common/base.entity';

@Entity({ name: 'reviews' })
@Unique(['service_id', 'user_id'])
export class Review extends BaseEntity {
  @Column({ name: 'service_id' })
  service_id: number;

  @Index()
  @Column({ type: 'integer', nullable: true })
  company_id: number | null;

  @Column({ name: 'user_id' })
  user_id: number;

  @Column({ type: 'integer' })
  rating: number;

  @Column({ type: 'text', nullable: true })
  comment: string | null;
}