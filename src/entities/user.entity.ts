import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  username: string;

  @Column()
  email: string;

  @Column()
  password: string;

  @Column({
    default: 100,
  })
  account_sum: number;

  /** Ultimo riscatto del bonus giornaliero (UTC). */
  @Column({ type: 'datetime', nullable: true })
  last_bonus_at: Date;
}
