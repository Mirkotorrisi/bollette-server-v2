import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type LeagueResetRule = 'none' | 'daily' | 'weekly' | 'monthly';
export const leagueResetRules: LeagueResetRule[] = [
  'none',
  'daily',
  'weekly',
  'monthly',
];

@Entity('league')
export class League {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column()
  code: string;

  @Column()
  owner_id: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 1000 })
  initial_budget: number;

  @Column({ type: 'datetime' })
  starts_at: Date;

  @Column({ type: 'datetime' })
  ends_at: Date;

  @Column({ type: 'enum', enum: leagueResetRules, default: 'none' })
  reset_rule: LeagueResetRule;

  @Column({ type: 'datetime', nullable: true })
  last_reset_at: Date;

  @Column({ type: 'datetime' })
  created_at: Date;
}

@Entity('league_member')
export class LeagueMember {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  league_id: number;

  @Column()
  user_id: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  balance: number;

  @Column({ type: 'datetime' })
  joined_at: Date;
}
