import {
    BaseEntity,
    Column,
    CreateDateColumn,
    Entity,
    Index,
    PrimaryGeneratedColumn,
    Unique,
} from 'typeorm';

// Одна резервация (reservation_id) охватывает несколько ковров, поэтому на каждый
// ковёр создаётся отдельная строка. Уникален не сам reservation_id, а пара
// (reservation_id, carpet_id); на reservation_id — обычный индекс для выборок.
@Entity()
@Unique(['reservation_id', 'carpet_id'])
export class InventoryReservation {
    @PrimaryGeneratedColumn()
    id: number;

    @Index()
    @Column({ type: 'varchar', length: 64, nullable: false })
    reservation_id: string;

    @Column({ type: 'int', nullable: false })
    carpet_id: number;

    @Column({ type: 'int', nullable: false })
    quantity: number;

    @Column({ type: 'varchar', length: 20, default: 'ACTIVE' })
    status: 'ACTIVE' | 'RELEASED';

    @CreateDateColumn({ type: 'timestamptz' })
    created_at: Date;
}
