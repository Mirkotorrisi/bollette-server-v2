import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type SurvivorStatus = 'open' | 'running' | 'finished' | 'cancelled';

@Entity('survivor_tournament')
export class SurvivorTournament {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column()
  owner_id: number;

  @Column({ type: 'decimal', precision: 6, scale: 2, default: 1.5 })
  min_odd: number;

  @Column({
    type: 'enum',
    enum: ['open', 'running', 'finished', 'cancelled'],
    default: 'open',
  })
  status: SurvivorStatus;

  @Column({ nullable: true })
  winner_user_id: number;

  @Column({ type: 'datetime' })
  created_at: Date;
}

@Entity('survivor_round')
export class SurvivorRound {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  tournament_id: number;

  @Column()
  round_number: number;

  /** Scadenza per piazzare la giocata; gli eventi devono iniziare tra starts_at ed ends_at. */
  @Column({ type: 'datetime' })
  starts_at: Date;

  @Column({ type: 'datetime' })
  ends_at: Date;

  @Column({ type: 'enum', enum: ['pending', 'closed'], default: 'pending' })
  status: 'pending' | 'closed';
}

@Entity('survivor_participant')
export class SurvivorParticipant {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  tournament_id: number;

  @Column()
  user_id: number;

  @Column({ type: 'enum', enum: ['active', 'eliminated'], default: 'active' })
  status: 'active' | 'eliminated';

  @Column({ nullable: true })
  eliminated_round: number;

  @Column({ default: 0 })
  rounds_passed: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  odds_sum: number;

  @Column({ type: 'datetime' })
  joined_at: Date;
}
