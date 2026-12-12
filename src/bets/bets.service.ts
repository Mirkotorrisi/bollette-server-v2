import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ChampionshipService } from 'src/championship/championship.service';
import { ChampionshipEnum } from 'src/championship/dto/GetMatches.dto';
import { BetMode } from 'src/common/bet-mode';
import { Bet } from 'src/entities/bet.entity';
import { Ticket } from 'src/entities/ticket.entity';
import { LeaguesService } from 'src/leagues/leagues.service';
import { SurvivorService } from 'src/survivor/survivor.service';
import { UsersService } from 'src/users/users.service';
import { WalletService } from 'src/wallet/wallet.service';
import { Repository } from 'typeorm';
import { BetDto, SubmitCheckoutDto } from './dto/SubmitCheckout.dto';

@Injectable()
export class BetsService {
  constructor(
    @InjectRepository(Bet)
    private betRepository: Repository<Bet>,
    @InjectRepository(Ticket)
    private ticketRepository: Repository<Ticket>,
    private userService: UsersService,
    private championshipService: ChampionshipService,
    private walletService: WalletService,
    private leaguesService: LeaguesService,
    private survivorService: SurvivorService,
  ) {}

  getMultiplier = (ticket: BetDto[]) => {
    let res = 1;
    ticket.map((item: BetDto) => {
      res *= item.odd;
    });
    return res;
  };

  async submitCheckout(
    { betImport, ticket, mode = BetMode.GLOBAL, context_id }: SubmitCheckoutDto,
    userId: string,
  ) {
    const ticket_id = Number(new Date().getTime().toString().substring(8));
    if (mode !== BetMode.GLOBAL && !context_id)
      throw new BadRequestException(`context_id is required for mode ${mode}`);
    // CHECK IF ODDS ARE CHANGED
    const championships = Array.from(
      new Set(ticket.map((bet) => bet.sport_key)),
    );
    const list = await Promise.all(
      championships.map(
        async (sport_key) =>
          await this.championshipService.getMatches(
            sport_key as ChampionshipEnum,
            true,
          ),
      ),
    );
    const flatList = list.flatMap((l) => l);
    const updatedTicket = ticket.map((bet: BetDto) => {
      const matchOnList = flatList.find((m) => m.id === bet.id);
      if (!matchOnList)
        throw new BadRequestException(
          'Some bets are expired, create another ticket',
        );
      if (matchOnList.odds[bet.result] !== bet.odd) {
        return {
          ...bet,
          odd: matchOnList.odds[bet.result],
          prevOdd: bet.odd,
        };
      }
      return bet;
    });

    const multiplier = updatedTicket.reduce((acc, bet) => (acc *= bet.odd), 1);
    const hasSomeChanges = updatedTicket.some(
      (b) => !!b.prevOdd && b.prevOdd !== b.odd,
    );

    if (hasSomeChanges) {
      return {
        import: betImport,
        multiplier,
        updatedTicket,
        ticket_id,
      };
    }

    // CONTEXT RULES (league window / survivor round), then debit the right wallet
    let survivorRoundId: number | null = null;
    let effectiveImport = betImport;
    let contextLabel: string | undefined;
    if (mode === BetMode.LEAGUE) {
      const league = await this.leaguesService.assertCanBet(context_id, +userId);
      contextLabel = league.name;
    } else if (mode === BetMode.SURVIVOR) {
      const { tournament, round } = await this.survivorService.assertCanPick(
        context_id,
        +userId,
      );
      if (multiplier < tournament.min_odd)
        throw new BadRequestException(
          `Survivor picks need a total odd of at least ${tournament.min_odd} (yours is ${multiplier.toFixed(2)})`,
        );
      const roundStart = new Date(round.starts_at).getTime();
      const roundEnd = new Date(round.ends_at).getTime();
      const outside = updatedTicket.filter((b) => {
        const t = new Date(b.start).getTime();
        return t < roundStart || t > roundEnd;
      });
      if (outside.length)
        throw new BadRequestException(
          `All events must take place within round ${round.round_number} (${outside
            .map((b) => b.teams.join('-'))
            .join(', ')} are outside)`,
        );
      survivorRoundId = round.id;
      effectiveImport = 0; // giocata simbolica: nessun saldo coinvolto
      contextLabel = tournament.name;
    }

    // STORE BOLLETTA ON DB AND UPDATE CONTEXT BALANCE
    const balance = await this.walletService.debit(
      userId,
      mode,
      context_id,
      effectiveImport,
    );
    const maxWin = (multiplier * effectiveImport).toFixed(2);

    await this.ticketRepository.query(
      `INSERT INTO bolletta (ticket_id, import, max_win, user_id, mode, context_id, survivor_round_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        ticket_id,
        effectiveImport,
        maxWin,
        +userId,
        mode,
        mode === BetMode.GLOBAL ? null : context_id,
        survivorRoundId,
      ],
    );

    const valuesToInsert = updatedTicket.map(
      ({ teams, odd, result, start, matchId }: BetDto) => [
        teams[0],
        teams[1],
        result,
        odd.toString(),
        ticket_id,
        start.replace('T', ' ').replace('Z', ''),
        matchId,
      ],
    );
    await this.betRepository.query(
      `INSERT INTO bet (team_1, team_2, result, odd, ticket_id, commence_time, matchId) VALUES ?`,
      [valuesToInsert],
    );

    const account_sum =
      mode === BetMode.GLOBAL
        ? balance
        : await this.walletService.getBalance(userId, BetMode.GLOBAL);

    return {
      import: effectiveImport,
      multiplier,
      maxWin,
      ticket_id,
      account_sum,
      mode,
      context_id: mode === BetMode.GLOBAL ? undefined : context_id,
      context_label: contextLabel,
      balance,
      survivor_round_id: survivorRoundId ?? undefined,
    };
  }
}
