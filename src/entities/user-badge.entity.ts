import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('user_badge')
export class UserBadge {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  user_id: number;

  @Column()
  badge_key: string;

  @Column({ default: 0 })
  context_id: number;

  @Column({ type: 'datetime' })
  awarded_at: Date;
}
