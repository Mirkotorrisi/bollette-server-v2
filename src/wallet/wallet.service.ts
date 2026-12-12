import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { BetMode } from 'src/common/bet-mode';
import { LeagueMember } from 'src/entities/league.entity';
import { User } from 'src/entities/user.entity';
import { Repository } from 'typeorm';

/**
 * Unico punto di accesso ai saldi. Ogni saldo è identificato dalla tripla
 * (user_id, mode, context_id):
 *  - GLOBAL   -> users.account_sum (resta la colonna storica, usata anche da slot e ranking)
 *  - LEAGUE   -> league_member.balance
 *  - SURVIVOR -> nessun saldo: la giocata è simbolica, conta solo vinta/persa
 */
@Injectable()
export class WalletService {
  private readonly logger = new Logger('Wallet Service');

  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(LeagueMember)
    private leagueMemberRepository: Repository<LeagueMember>,
  ) {}

  async getBalance(
    userId: number | string,
    mode: BetMode,
    contextId?: number,
  ): Promise<number | null> {
    switch (mode) {
      case BetMode.GLOBAL: {
        const user = await this.usersRepository.findOneBy({ id: +userId });
        if (!user) throw new BadRequestException('Invalid user id');
        return Number(user.account_sum);
      }
      case BetMode.LEAGUE: {
        const member = await this.leagueMemberRepository.findOneBy({
          league_id: contextId,
          user_id: +userId,
        });
        if (!member)
          throw new BadRequestException('You are not a member of this league');
        return Number(member.balance);
      }
      case BetMode.SURVIVOR:
        return null;
    }
  }

  /** Scala l'importo dal saldo del contesto; 402 se insufficiente. Ritorna il nuovo saldo. */
  async debit(
    userId: number | string,
    mode: BetMode,
    contextId: number | undefined,
    amount: number,
  ): Promise<number | null> {
    if (mode === BetMode.SURVIVOR) return null;
    const balance = await this.getBalance(userId, mode, contextId);
    if (balance < amount)
      throw new HttpException(
        `Your balance is not enough to place this bet (${balance}$)`,
        402,
      );
    this.logger.log(`Debit ${amount} from ${userId} [${mode}/${contextId}]`);
    if (mode === BetMode.GLOBAL) {
      await this.usersRepository.query(
        'UPDATE users SET account_sum = account_sum - ? WHERE id = ?',
        [amount, +userId],
      );
    } else {
      await this.leagueMemberRepository.query(
        'UPDATE league_member SET balance = balance - ? WHERE league_id = ? AND user_id = ?',
        [amount, contextId, +userId],
      );
    }
    return Number((balance - amount).toFixed(2));
  }

  /** Accredita l'importo sul saldo del contesto (vincite, bonus). */
  async credit(
    userId: number | string,
    mode: BetMode,
    contextId: number | undefined,
    amount: number,
  ): Promise<void> {
    if (mode === BetMode.SURVIVOR) return;
    this.logger.log(`Credit ${amount} to ${userId} [${mode}/${contextId}]`);
    if (mode === BetMode.GLOBAL) {
      await this.usersRepository.query(
        'UPDATE users SET account_sum = account_sum + ? WHERE id = ?',
        [amount, +userId],
      );
    } else {
      await this.leagueMemberRepository.query(
        'UPDATE league_member SET balance = balance + ? WHERE league_id = ? AND user_id = ?',
        [amount, contextId, +userId],
      );
    }
  }
}
