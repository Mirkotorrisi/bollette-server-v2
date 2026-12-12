import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Ticket } from 'src/entities/ticket.entity';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import {
  DAILY_BONUS_AMOUNT,
  DAILY_BONUS_THRESHOLD,
} from 'src/common/bet-mode';

@Injectable()
export class UsersService {
  private readonly logger = new Logger('Users Service');

  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(Ticket)
    private ticketRepository: Repository<Ticket>,
  ) {}

  findOne({
    email,
    username,
  }: {
    email: string;
    username: string;
  }): Promise<User> {
    this.logger.log('Find one user');
    return this.usersRepository.findOneBy([{ email }, { username }]);
  }

  async getUserInfo(userId: string): Promise<Omit<User, 'password'>> {
    this.logger.log('Get account sum');
    const user = await this.usersRepository.findOneBy({ id: +userId });
    if (!user) throw new BadRequestException('Invalid id');
    delete user.password;
    return user;
  }

  async getUserTickets(userId: string): Promise<Ticket[]> {
    this.logger.log('Get user tickets');
    const allRawBetTickets = await this.ticketRepository.query(
      `SELECT team_1,team_2,result,odd,bet.ticket_id,commence_time,bet.status AS bet_status, bolletta.status AS bolletta_status,import AS bet_import,max_win, insert_time,
         bolletta.mode, bolletta.context_id, bolletta.survivor_round_id,
         COALESCE(l.name, st.name) AS context_name
       FROM bet INNER JOIN bolletta ON bet.ticket_id = bolletta.ticket_id
       LEFT JOIN league l ON bolletta.mode = 'LEAGUE' AND l.id = bolletta.context_id
       LEFT JOIN survivor_tournament st ON bolletta.mode = 'SURVIVOR' AND st.id = bolletta.context_id
       WHERE bolletta.user_id = ? ORDER BY insert_time DESC;`,
      [+userId],
    );
    const tickets = allRawBetTickets.reduce((acc, curr) => {
      const foundTicket = acc.find((t) => t.ticket_id === curr.ticket_id);
      const {
        ticket_id,
        bolletta_status,
        bet_import,
        max_win,
        insert_time,
        mode,
        context_id,
        survivor_round_id,
        context_name,
        ...betTicket
      } = curr;

      if (foundTicket) {
        foundTicket.tickets.push(betTicket);
        return acc;
      } else {
        return [
          ...acc,
          {
            ticket_id,
            bolletta_status,
            bet_import,
            max_win,
            insert_time,
            mode,
            context_id,
            survivor_round_id,
            context_name,
            tickets: [betTicket],
          },
        ];
      }
    }, []);
    return tickets;
  }

  async decrementUserBalance(userId: string, betImport: number) {
    this.logger.log(`Bet charged to ${userId}import ${betImport}`);
    const { account_sum } = await this.getUserInfo(userId);
    if (account_sum < betImport)
      throw new HttpException(
        `Your balance is not enough to place this bet (${account_sum}$)`,
        402,
      );
    await this.usersRepository.query(
      `UPDATE users SET account_sum = account_sum - ${betImport} WHERE (id = ${userId})`,
    );
    return account_sum - betImport;
  }

  async incrementUserBalance(userId: string, winImport: number) {
    this.logger.log(`Win accredited to ${userId}import ${winImport}`);
    await this.usersRepository.query(
      `UPDATE users SET account_sum = account_sum + ${winImport} WHERE (id = ${userId})`,
    );
  }

  /**
   * Bonus giornaliero: se il saldo globale è sotto la soglia e sono passate
   * almeno 24 ore dall'ultimo riscatto, accredita il bonus.
   */
  async claimDailyBonus(userId: string) {
    const user = await this.getUserInfo(userId);
    if (Number(user.account_sum) >= DAILY_BONUS_THRESHOLD)
      throw new BadRequestException(
        `Daily bonus is available only when your balance is below ${DAILY_BONUS_THRESHOLD}$`,
      );
    const [row] = await this.usersRepository.query(
      'SELECT last_bonus_at IS NOT NULL AND last_bonus_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR) AS recent FROM users WHERE id = ?',
      [+userId],
    );
    if (Number(row?.recent))
      throw new BadRequestException(
        'Daily bonus already claimed, come back in 24 hours',
      );
    await this.usersRepository.query(
      'UPDATE users SET account_sum = account_sum + ?, last_bonus_at = UTC_TIMESTAMP() WHERE id = ?',
      [DAILY_BONUS_AMOUNT, +userId],
    );
    this.logger.log(`Daily bonus of ${DAILY_BONUS_AMOUNT} granted to ${userId}`);
    return {
      bonus: DAILY_BONUS_AMOUNT,
      account_sum: Number(user.account_sum) + DAILY_BONUS_AMOUNT,
    };
  }

  createOne({ username, email, password }: Partial<User>) {
    return this.usersRepository.insert({ username, email, password });
  }
}
