import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { BetMode, LEADERBOARD_MIN_TICKETS } from 'src/common/bet-mode';
import { Ticket } from 'src/entities/ticket.entity';
import { UserBadge } from 'src/entities/user-badge.entity';
import { User } from 'src/entities/user.entity';
import { Repository } from 'typeorm';

export type LeaderboardPeriod = 'weekly' | 'monthly' | 'all';
export type LeaderboardMetric = 'profit' | 'yield';

export interface UserStats {
  total: number;
  won: number;
  lost: number;
  staked: number;
  returned: number;
  profit: number;
  yield: number;
  win_rate: number;
  avg_won_odd: number;
  best_won_odd: number;
  streak: { type: 'won' | 'lost' | null; length: number };
}

export interface Badge {
  key: string;
  label: string;
  description: string;
  awarded_at?: Date;
}

export const BADGES: Record<string, Omit<Badge, 'key'>> = {
  sniper: {
    label: 'Cecchino',
    description: 'Ha vinto una schedina con quota complessiva ≥ 5',
  },
  on_fire: {
    label: 'In striscia',
    description: 'Almeno 3 schedine vinte di fila',
  },
  veteran: {
    label: 'Veterano',
    description: 'Almeno 50 schedine concluse',
  },
  profitable: {
    label: 'In profitto',
    description: 'Profitto netto positivo su almeno 10 schedine',
  },
  survivor_winner: {
    label: 'Survivor',
    description: 'Ha vinto un torneo Survivor',
  },
};

/** Condizione SQL: tutti gli eventi della schedina sono iniziati (o conclusi). */
export const ALL_STARTED_SQL = `(SELECT COUNT(*) FROM bet WHERE bet.ticket_id = bolletta.ticket_id AND bet.commence_time > UTC_TIMESTAMP()) = 0`;

const periodSql = (period: LeaderboardPeriod, column = 'insert_time') => {
  if (period === 'weekly') return ` AND ${column} >= DATE_SUB(NOW(), INTERVAL 7 DAY)`;
  if (period === 'monthly') return ` AND ${column} >= DATE_SUB(NOW(), INTERVAL 1 MONTH)`;
  return '';
};

@Injectable()
export class StatsService {
  private readonly logger = new Logger('Stats Service');

  constructor(
    @InjectRepository(Ticket)
    private ticketRepository: Repository<Ticket>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(UserBadge)
    private badgeRepository: Repository<UserBadge>,
  ) {}

  /** Statistiche aggregate sulle schedine concluse di un utente nel contesto globale. */
  async getUserStats(
    userId: number,
    period: LeaderboardPeriod = 'all',
  ): Promise<UserStats> {
    const [row] = await this.ticketRepository.query(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(status = 'won'), 0) AS won,
         COALESCE(SUM(status = 'lost'), 0) AS lost,
         COALESCE(SUM(import), 0) AS staked,
         COALESCE(SUM(CASE WHEN status = 'won' THEN max_win ELSE 0 END), 0) AS returned,
         AVG(CASE WHEN status = 'won' AND import > 0 THEN max_win / import END) AS avg_won_odd,
         MAX(CASE WHEN status = 'won' AND import > 0 THEN max_win / import END) AS best_won_odd
       FROM bolletta
       WHERE user_id = ? AND mode = ? AND status IN ('won','lost')${periodSql(period)}`,
      [userId, BetMode.GLOBAL],
    );
    const total = Number(row.total);
    const won = Number(row.won);
    const staked = Number(row.staked);
    const returned = Number(row.returned);
    const profit = Number((returned - staked).toFixed(2));
    return {
      total,
      won,
      lost: Number(row.lost),
      staked: Number(staked.toFixed(2)),
      returned: Number(returned.toFixed(2)),
      profit,
      yield: staked > 0 ? Number(((profit / staked) * 100).toFixed(2)) : 0,
      win_rate: total > 0 ? Number(((won / total) * 100).toFixed(2)) : 0,
      avg_won_odd: row.avg_won_odd ? Number(Number(row.avg_won_odd).toFixed(2)) : 0,
      best_won_odd: row.best_won_odd ? Number(Number(row.best_won_odd).toFixed(2)) : 0,
      streak: await this.getStreak(userId),
    };
  }

  /** Striscia attiva: quante schedine concluse consecutive hanno lo stesso esito, a partire dall'ultima. */
  async getStreak(userId: number): Promise<UserStats['streak']> {
    const rows: { status: 'won' | 'lost' }[] = await this.ticketRepository.query(
      `SELECT status FROM bolletta
       WHERE user_id = ? AND mode = ? AND status IN ('won','lost')
       ORDER BY insert_time DESC, ticket_id DESC LIMIT 100`,
      [userId, BetMode.GLOBAL],
    );
    if (!rows.length) return { type: null, length: 0 };
    const type = rows[0].status;
    let length = 0;
    for (const r of rows) {
      if (r.status !== type) break;
      length++;
    }
    return { type, length };
  }

  /** Badge calcolati dalle statistiche + badge persistenti (es. trofeo survivor). */
  async getBadges(userId: number, stats: UserStats): Promise<Badge[]> {
    const badges: Badge[] = [];
    const push = (key: string, awarded_at?: Date) =>
      badges.push({ key, ...BADGES[key], awarded_at });
    if (stats.best_won_odd >= 5) push('sniper');
    if (stats.streak.type === 'won' && stats.streak.length >= 3) push('on_fire');
    if (stats.total >= 50) push('veteran');
    if (stats.total >= 10 && stats.profit > 0) push('profitable');
    const stored = await this.badgeRepository.find({
      where: { user_id: userId },
      order: { awarded_at: 'DESC' },
    });
    for (const b of stored) {
      if (BADGES[b.badge_key] && !badges.some((x) => x.key === b.badge_key))
        push(b.badge_key, b.awarded_at);
    }
    return badges;
  }

  async awardBadge(userId: number, key: string, contextId = 0) {
    await this.badgeRepository.query(
      'INSERT IGNORE INTO user_badge (user_id, badge_key, context_id) VALUES (?, ?, ?)',
      [userId, key, contextId],
    );
  }

  /**
   * Schedine di un utente con le relative giocate. Con onlySettled esclude le ongoing
   * (profilo pubblico: niente schedine aperte per evitare copiature).
   */
  async getUserTicketsWithBets(
    userId: number,
    { onlySettled = false, limit = 10, mode = BetMode.GLOBAL } = {},
  ) {
    const tickets = await this.ticketRepository.query(
      `SELECT ticket_id, import, max_win, status, insert_time, mode, context_id
       FROM bolletta WHERE user_id = ? AND mode = ?${
         onlySettled ? " AND status IN ('won','lost')" : ''
       }
       ORDER BY insert_time DESC, ticket_id DESC LIMIT ?`,
      [userId, mode, limit],
    );
    return this.attachBets(tickets);
  }

  async attachBets(tickets: any[]) {
    if (!tickets.length) return [];
    const ids = tickets.map((t) => t.ticket_id);
    const bets = await this.ticketRepository.query(
      `SELECT ticket_id, team_1, team_2, result, odd, commence_time, status FROM bet WHERE ticket_id IN (?) ORDER BY commence_time`,
      [ids],
    );
    return tickets.map((t) => {
      const ticketBets = bets.filter((b) => b.ticket_id === t.ticket_id);
      const multiplier = ticketBets.reduce((acc, b) => acc * Number(b.odd), 1);
      return {
        ...t,
        import: Number(t.import),
        max_win: Number(t.max_win),
        multiplier: Number(multiplier.toFixed(2)),
        bets: ticketBets.map(({ ticket_id, ...b }) => ({
          ...b,
          odd: Number(b.odd),
        })),
      };
    });
  }

  /** Profilo pubblico: metriche, badge e ultime schedine concluse. */
  async getPublicProfile(username: string) {
    const user = await this.usersRepository.findOneBy({ username });
    if (!user) throw new NotFoundException('User not found');
    const stats = await this.getUserStats(user.id);
    const badges = await this.getBadges(user.id, stats);
    const recent_tickets = await this.getUserTicketsWithBets(user.id, {
      onlySettled: true,
      limit: 10,
    });
    const trophies = await this.badgeRepository.query(
      `SELECT ub.badge_key, ub.context_id, ub.awarded_at, st.name AS tournament_name
       FROM user_badge ub LEFT JOIN survivor_tournament st ON st.id = ub.context_id
       WHERE ub.user_id = ? AND ub.badge_key = 'survivor_winner' ORDER BY ub.awarded_at DESC`,
      [user.id],
    );
    return {
      username: user.username,
      account_sum: Number(user.account_sum),
      stats,
      badges,
      trophies,
      recent_tickets,
    };
  }

  /**
   * Schedina pubblica (link di condivisione). Il link è generato volontariamente dal
   * proprietario, quindi mostra sempre tutti i dettagli.
   */
  async getPublicTicket(ticketId: number) {
    const rows = await this.ticketRepository.query(
      `SELECT b.ticket_id, b.import, b.max_win, b.status, b.insert_time, b.mode, b.context_id, u.username
       FROM bolletta b JOIN users u ON u.id = b.user_id WHERE b.ticket_id = ?`,
      [ticketId],
    );
    if (!rows.length) throw new NotFoundException('Ticket not found');
    const [ticket] = await this.attachBets(rows);
    return ticket;
  }

  /** Classifica globale per profitto o yield, con soglia minima di schedine concluse. */
  async getLeaderboard({
    metric = 'profit',
    period = 'all',
    minTickets = LEADERBOARD_MIN_TICKETS,
    limit = 50,
  }: {
    metric?: LeaderboardMetric;
    period?: LeaderboardPeriod;
    minTickets?: number;
    limit?: number;
  }) {
    const orderBy = metric === 'yield' ? 'yield_pct' : 'profit';
    const rows = await this.ticketRepository.query(
      `SELECT u.id AS user_id, u.username,
         COUNT(*) AS total,
         SUM(b.status = 'won') AS won,
         SUM(b.import) AS staked,
         SUM(CASE WHEN b.status = 'won' THEN b.max_win ELSE 0 END) - SUM(b.import) AS profit,
         (SUM(CASE WHEN b.status = 'won' THEN b.max_win ELSE 0 END) - SUM(b.import)) / SUM(b.import) * 100 AS yield_pct
       FROM bolletta b JOIN users u ON u.id = b.user_id
       WHERE b.mode = ? AND b.status IN ('won','lost') AND b.import > 0${periodSql(
         period,
         'b.insert_time',
       )}
       GROUP BY u.id, u.username
       HAVING COUNT(*) >= ?
       ORDER BY ${orderBy} DESC, total DESC
       LIMIT ?`,
      [BetMode.GLOBAL, minTickets, limit],
    );
    return rows.map((r, i) => ({
      rank: i + 1,
      user_id: r.user_id,
      username: r.username,
      total: Number(r.total),
      won: Number(r.won),
      staked: Number(Number(r.staked).toFixed(2)),
      profit: Number(Number(r.profit).toFixed(2)),
      yield: Number(Number(r.yield_pct).toFixed(2)),
      win_rate: Number(((Number(r.won) / Number(r.total)) * 100).toFixed(2)),
    }));
  }
}
