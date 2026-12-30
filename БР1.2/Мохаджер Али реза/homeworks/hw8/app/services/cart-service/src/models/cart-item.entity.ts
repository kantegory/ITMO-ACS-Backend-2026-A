import {
    BaseEntity,
    Column,
    CreateDateColumn,
    Entity,
    Index,
    ManyToOne,
    PrimaryGeneratedColumn,
    Unique,
} from 'typeorm';
import { Cart } from './cart.entity';

@Entity()
@Unique(['cart', 'carpet_id'])
export class CartItem extends BaseEntity {
    @PrimaryGeneratedColumn()
    id: number;

    @Index()
    @ManyToOne(() => Cart, (cart) => cart.items, {
        nullable: false,
        onDelete: 'CASCADE',
    })
    cart: Cart;

    @Index()
    @Column({ type: 'int', nullable: false })
    carpet_id: number;

    @Column({ type: 'int', nullable: false, default: 1 })
    quantity: number;

    @CreateDateColumn({ type: 'timestamptz' })
    created_at: Date;
}
