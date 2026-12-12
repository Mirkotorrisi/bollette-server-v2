import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { BetMode, toSqlUtc } from 'src/common/bet-mode';
import { League, LeagueMember } from 'src/entities/league.entity';
import { StatsService } from 'src/stats/stats.service';
import { Repository } from 'typeorm';
import { CreateLeagueDto } from './dto/CreateLeague.dto';

@Injectable()
export class LeaguesService {
  private readonly logger = new Logger('Leagues Service');

  constructor(
    @InjectRepository(League)
    private leagueRepository: Repository<League>,
    @InjectRepository(LeagueMember)
    private memberRepository: Repository<LeagueMember>,
    private statsService: StatsService,
  ) {}

  private generateCode() {
    // 8 caratteri leggibili, senza ambiguità 0/O 1/I
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = randomBytes(8);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  }

  async create(dto: CreateLeagueDto, ownerId: number) {
    const starts = new Date(dto.starts_at);
    const ends = new Date(dto.ends_at);
    if (!(ends > starts))
      throw new BadRequestException('ends_at must be after starts_at');
    if (ends < new Date())
      throw new BadRequestException('ends_at must be in the future');

    let code = this.generateCode();
    while (await this.leagueRepository.findOneBy({ code }))
      code = this.generateCode();

    const res = await this.leagueRepository.query(
      `INSERT INTO league (name, code, owner_id, initial_budget, starts_at, ends_at, reset_rule, last_reset_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
      [
        dto.name.trim(),
        code,
        ownerId,
        dto.initial_budget,
        toSqlUtc(starts),
        toSqlUtc(ends),
        dto.reset_rule ?? 'none',
      ],
    );
    const leagueId = res.insertId;
    await this.addMember(leagueId, ownerId, dto.initial_budget);
    this.logger.log(`League ${leagueId} created by ${ownerId}`);
    return this.getLeagueSummary(leagueId, ownerId);
  }

  private async addMember(leagueId: number, userId: number, budget: number) {
    await this.memberRepository.query(
      'INSERT INTO league_member (league_id, user_id, balance) VALUES (?, ?, ?)',
      [leagueId, userId, budget],
    );
  }

  async findByCode(code: string) {
    const league = await this.leagueRepository.findOneBy({
      code: code.trim().toUpperCase(),
    });
    if (!league) throw new NotFoundException('Invalid invite code');
    return league;
  }

  /** Anteprima pubblica di una lega dal codice invito (pagina di join). */
  async previewByCode(code: string, userId?: number) {
    const league = await this.findByCode(code);
    return this.getLeagueSummary(league.id, userId);
  }

  async join(code: string, userId: number) {
    const found = await this.findByCode(code);
    const league = await this.getLeagueSummary(found.id, userId);
    if (league.is_over) throw new BadRequestException('This league is over');
    if (league.is_member) return league;
    await this.addMember(league.id, userId, Number(league.initial_budget));
    this.logger.log(`User ${userId} joined league ${league.id}`);
    return this.getLeagueSummary(league.id, userId);
  }

  /** Leghe di cui l'utente è membro, con saldo e conteggio membri. */
  async getMyLeagues(userId: number) {
    const rows = await this.leagueRepository.query(
      `SELECT l.*, lm.balance AS my_balance,
         (SELECT COUNT(*) FROM league_member m WHERE m.league_id = l.id) AS members_count,
         (l.starts_at <= UTC_TIMESTAMP() AND l.ends_at >= UTC_TIMESTAMP()) AS is_active
       FROM league l JOIN league_member lm ON lm.league_id = l.id AND lm.user_id = ?
       ORDER BY is_active DESC, l.ends_at DESC`,
      [userId],
    );
    return rows.map((r) => this.formatLeague(r));
  }

  private formatLeague(r: any) {
    return {
      ...r,
      initial_budget: Number(r.initial_budget),
      my_balance: r.my_balance != null ? Number(r.my_balance) : undefined,
      members_count: Number(r.members_count),
      is_active: !!Number(r.is_active),
    };
  }

  async getLeagueSummary(leagueId: number, userId?: number) {
    const [row] = await this.leagueRepository.query(
      `SELECT l.*,
         (SELECT COUNT(*) FROM league_member m WHERE m.league_id = l.id) AS members_count,
         (SELECT balance FROM league_member m WHERE m.league_id = l.id AND m.user_id = ?) AS my_balance,
         (l.starts_at <= UTC_TIMESTAMP() AND l.ends_at >= UTC_TIMESTAMP()) AS is_active,
         (l.ends_at < UTC_TIMESTAMP()) AS is_over
       FROM league l WHERE l.id = ?`,
      [userId ?? 0, leagueId],
    );
    if (!row) throw new NotFoundException('League not found');
    return {
      ...this.formatLeague(row),
      is_over: !!Number(row.is_over),
      is_member: row.my_balance != null,
      is_owner: userId != null && row.owner_id === userId,
    };
  }

  /** Verifica che l'utente possa giocare in questa lega adesso (membro + finestra temporale). */
  async assertCanBet(leagueId: number, userId: number) {
    const league = await this.getLeagueSummary(leagueId, userId);
    if (!league.is_member)
      throw new ForbiddenException('You are not a member of this league');
    if (!league.is_active)
      throw new BadRequestException(
        'This league is not accepting bets right now (outside its time window)',
      );
    return league;
  }

  /**
   * Dettaglio lega: classifica (per saldo) e feed delle schedine dei membri.
   * Le schedine con eventi non ancora iniziati restano nascoste agli altri membri.
   */
  async getLeagueDetail(leagueId: number, userId: number) {
    const league = await this.getLeagueSummary(leagueId, userId);
    if (!league.is_member)
      throw new ForbiddenException('Join this league to see its details');

    const ranking = await this.memberRepository.query(
      `SELECT u.id AS user_id, u.username, lm.balance, lm.joined_at,
         COUNT(b.ticket_id) AS total,
         COALESCE(SUM(b.status = 'won'), 0) AS won,
         COALESCE(SUM(b.status = 'lost'), 0) AS lost,
         COALESCE(SUM(b.status = 'ongoing'), 0) AS ongoing
       FROM league_member lm JOIN users u ON u.id = lm.user_id
       LEFT JOIN bolletta b ON b.mode = 'LEAGUE' AND b.context_id = lm.league_id AND b.user_id = lm.user_id
       WHERE lm.league_id = ?
       GROUP BY u.id, u.username, lm.balance, lm.joined_at
       ORDER BY lm.balance DESC, won DESC`,
      [leagueId],
    );

    const rawTickets = await this.memberRepository.query(
      `SELECT bolletta.ticket_id, bolletta.user_id, u.username, bolletta.import, bolletta.max_win,
         bolletta.status, bolletta.insert_time,
         (SELECT COUNT(*) FROM bet WHERE bet.ticket_id = bolletta.ticket_id) AS bets_count,
         ((SELECT COUNT(*) FROM bet WHERE bet.ticket_id = bolletta.ticket_id AND bet.commence_time > UTC_TIMESTAMP()) = 0) AS all_started
       FROM bolletta JOIN users u ON u.id = bolletta.user_id
       WHERE bolletta.mode = 'LEAGUE' AND bolletta.context_id = ?
       ORDER BY bolletta.insert_time DESC, bolletta.ticket_id DESC LIMIT 100`,
      [leagueId],
    );
    const visible = rawTickets.filter(
      (t) => t.user_id === userId || Number(t.all_started),
    );
    const withBets = await this.statsService.attachBets(visible);
    const feed = rawTickets.map((t) => {
      const full = withBets.find((w) => w.ticket_id === t.ticket_id);
      const base = {
        ticket_id: t.ticket_id,
        user_id: t.user_id,
        username: t.username,
        import: Number(t.import),
        status: t.status,
        insert_time: t.insert_time,
        mode: 'LEAGUE',
        context_id: leagueId,
        bets_count: Number(t.bets_count),
        is_mine: t.user_id === userId,
      };
      if (!full) return { ...base, hidden: true };
      return {
        ...base,
        hidden: false,
        max_win: full.max_win,
        multiplier: full.multiplier,
        bets: full.bets,
      };
    });

    return {
      league,
      ranking: ranking.map((r, i) => ({
        rank: i + 1,
        user_id: r.user_id,
        username: r.username,
        balance: Number(r.balance),
        total: Number(r.total),
        won: Number(r.won),
        lost: Number(r.lost),
        ongoing: Number(r.ongoing),
        is_me: r.user_id === userId,
      })),
      feed,
    };
  }

  /**
   * Reset periodico del budget: ogni ora controlla le leghe con regola di reset
   * e riporta tutti i saldi al budget iniziale quando il periodo è scaduto.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async applyBudgetResets() {
    const due = await this.leagueRepository.query(
      `SELECT id, initial_budget, reset_rule FROM league
       WHERE reset_rule <> 'none'
         AND starts_at <= UTC_TIMESTAMP() AND ends_at >= UTC_TIMESTAMP()
         AND (
           last_reset_at IS NULL
           OR (reset_rule = 'daily'   AND last_reset_at <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY))
           OR (reset_rule = 'weekly'  AND last_reset_at <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY))
           OR (reset_rule = 'monthly' AND last_reset_at <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MONTH))
         )`,
    );
    for (const l of due) {
      this.logger.log(`Resetting budget for league ${l.id} (${l.reset_rule})`);
      await this.memberRepository.query(
        'UPDATE league_member SET balance = ? WHERE league_id = ?',
        [l.initial_budget, l.id],
      );
      await this.leagueRepository.query(
        'UPDATE league SET last_reset_at = UTC_TIMESTAMP() WHERE id = ?',
        [l.id],
      );
    }
    return due.length;
  }
}
