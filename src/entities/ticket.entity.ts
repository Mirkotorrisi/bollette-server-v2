import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BetMode } from 'src/common/bet-mode';

@Entity('bolletta')
export class Ticket {
  @PrimaryGeneratedColumn()
  ticket_id: number;

  @Column()
  import: number;

  @Column()
  max_win: number;

  @Column({
    type: 'enum',
    enum: ['ongoing', 'won', 'lost'],
    default: 'ongoing',
  })
  status: 'ongoing' | 'won' | 'lost';

  @Column()
  user_id: number;

  @Column()
  paid: boolean;

  @Column()
  insert_time: number;

  /** Contesto in cui è stata giocata la schedina: saldo globale, lega o survivor. */
  @Column({
    type: 'enum',
    enum: Object.values(BetMode),
    default: BetMode.GLOBAL,
  })
  mode: BetMode;

  /** league.id oppure survivor_tournament.id (null per GLOBAL). */
  @Column({ nullable: true })
  context_id: number;

  /** survivor_round.id, solo per mode SURVIVOR. */
  @Column({ nullable: true })
  survivor_round_id: number;
}
