import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { toSqlUtc } from 'src/common/bet-mode';
import {
  SurvivorParticipant,
  SurvivorRound,
  SurvivorTournament,
} from 'src/entities/survivor.entity';
import { StatsService } from 'src/stats/stats.service';
import { Repository } from 'typeorm';
import { CreateSurvivorDto } from './dto/CreateSurvivor.dto';

export const TICKETS_SETTLED_EVENT = 'tickets.settled';

@Injectable()
export class SurvivorService {
  private readonly logger = new Logger('Survivor Service');

  constructor(
    @InjectRepository(SurvivorTournament)
    private tournamentRepository: Repository<SurvivorTournament>,
    @InjectRepository(SurvivorRound)
    private roundRepository: Repository<SurvivorRound>,
    @InjectRepository(SurvivorParticipant)
    private participantRepository: Repository<SurvivorParticipant>,
    private statsService: StatsService,
  ) {}

  // ---------------------------------------------------------------- creazione / iscrizione

  async create(dto: CreateSurvivorDto, ownerId: number) {
    const rounds = dto.rounds
      .map((r) => ({ starts: new Date(r.starts_at), ends: new Date(r.ends_at) }))
      .sort((a, b) => a.starts.getTime() - b.starts.getTime());
    const now = new Date();
    if (rounds[0].starts <= now)
      throw new BadRequestException('Round 1 must start in the future');
    for (let i = 0; i < rounds.length; i++) {
      if (!(rounds[i].ends > rounds[i].starts))
        throw new BadRequestException(`Round ${i + 1}: ends_at must be after starts_at`);
      if (i > 0 && rounds[i].starts < rounds[i - 1].ends)
        throw new BadRequestException(`Round ${i + 1} overlaps round ${i}`);
    }
    const res = await this.tournamentRepository.query(
      'INSERT INTO survivor_tournament (name, owner_id, min_odd) VALUES (?, ?, ?)',
      [dto.name.trim(), ownerId, dto.min_odd ?? 1.5],
    );
    const tournamentId = res.insertId;
    await this.roundRepository.query(
      'INSERT INTO survivor_round (tournament_id, round_number, starts_at, ends_at) VALUES ?',
      [
        rounds.map((r, i) => [
          tournamentId,
          i + 1,
          toSqlUtc(r.starts),
          toSqlUtc(r.ends),
        ]),
      ],
    );
    await this.join(tournamentId, ownerId);
    this.logger.log(`Survivor ${tournamentId} created by ${ownerId}`);
    return this.getDetail(tournamentId, ownerId);
  }

  async join(tournamentId: number, userId: number) {
    const t = await this.getSummary(tournamentId, userId);
    if (t.status !== 'open' || !t.registration_open)
      throw new BadRequestException(
        'Registrations are closed: round 1 has already started',
      );
    if (t.is_participant) return t;
    await this.participantRepository.query(
      'INSERT INTO survivor_participant (tournament_id, user_id) VALUES (?, ?)',
      [tournamentId, userId],
    );
    this.logger.log(`User ${userId} joined survivor ${tournamentId}`);
    return this.getSummary(tournamentId, userId);
  }

  // ---------------------------------------------------------------- letture

  private formatSummary(r: any, userId?: number) {
    return {
      id: r.id,
      name: r.name,
      owner_id: r.owner_id,
      min_odd: Number(r.min_odd),
      status: r.status,
      winner_user_id: r.winner_user_id,
      winner_username: r.winner_username ?? null,
      created_at: r.created_at,
      rounds_count: Number(r.rounds_count),
      participants_count: Number(r.participants_count),
      active_count: Number(r.active_count),
      first_round_starts_at: r.first_round_starts_at,
      registration_open: !!Number(r.registration_open),
      is_participant: r.my_status != null,
      my_status: r.my_status ?? null,
      is_owner: userId != null && r.owner_id === userId,
    };
  }

  private summarySelect = `
    SELECT t.*, w.username AS winner_username,
      (SELECT COUNT(*) FROM survivor_round r WHERE r.tournament_id = t.id) AS rounds_count,
      (SELECT COUNT(*) FROM survivor_participant p WHERE p.tournament_id = t.id) AS participants_count,
      (SELECT COUNT(*) FROM survivor_participant p WHERE p.tournament_id = t.id AND p.status = 'active') AS active_count,
      (SELECT MIN(starts_at) FROM survivor_round r WHERE r.tournament_id = t.id) AS first_round_starts_at,
      ((SELECT MIN(starts_at) FROM survivor_round r WHERE r.tournament_id = t.id) > UTC_TIMESTAMP()) AS registration_open,
      (SELECT status FROM survivor_participant p WHERE p.tournament_id = t.id AND p.user_id = ?) AS my_status
    FROM survivor_tournament t LEFT JOIN users w ON w.id = t.winner_user_id`;

  async getSummary(tournamentId: number, userId?: number) {
    const [row] = await this.tournamentRepository.query(
      `${this.summarySelect} WHERE t.id = ?`,
      [userId ?? 0, tournamentId],
    );
    if (!row) throw new NotFoundException('Tournament not found');
    return this.formatSummary(row, userId);
  }

  /** Tornei aperti o in corso, più gli ultimi conclusi. */
  async list(userId?: number, onlyMine = false) {
    const rows = await this.tournamentRepository.query(
      `${this.summarySelect}
       ${onlyMine ? 'JOIN survivor_participant mp ON mp.tournament_id = t.id AND mp.user_id = ?' : ''}
       ORDER BY FIELD(t.status, 'open', 'running', 'finished', 'cancelled'), t.created_at DESC
       LIMIT 50`,
      onlyMine ? [userId ?? 0, userId ?? 0] : [userId ?? 0],
    );
    return rows.map((r) => this.formatSummary(r, userId));
  }

  async getRounds(tournamentId: number) {
    const rounds = await this.roundRepository.query(
      `SELECT id, round_number, starts_at, ends_at, status,
         (starts_at > UTC_TIMESTAMP()) AS picks_open,
         (ends_at < UTC_TIMESTAMP()) AS is_over
       FROM survivor_round WHERE tournament_id = ? ORDER BY round_number`,
      [tournamentId],
    );
    return rounds.map((r) => ({
      ...r,
      picks_open: !!Number(r.picks_open),
      is_over: !!Number(r.is_over),
    }));
  }

  /** Il turno "corrente": il primo non ancora chiuso. */
  async getCurrentRound(tournamentId: number) {
    const rounds = await this.getRounds(tournamentId);
    return rounds.find((r) => r.status !== 'closed') ?? null;
  }

  /**
   * Verifica che l'utente possa piazzare la giocata del turno adesso.
   * Ritorna torneo e turno corrente. Chiamata dal checkout.
   */
  async assertCanPick(tournamentId: number, userId: number) {
    const tournament = await this.getSummary(tournamentId, userId);
    if (!tournament.is_participant)
      throw new ForbiddenException('You are not registered in this tournament');
    if (tournament.my_status !== 'active')
      throw new BadRequestException('You have been eliminated from this tournament');
    if (!['open', 'running'].includes(tournament.status))
      throw new BadRequestException('This tournament is over');
    const round = await this.getCurrentRound(tournamentId);
    if (!round) throw new BadRequestException('No rounds left in this tournament');
    if (!round.picks_open)
      throw new BadRequestException(
        `Round ${round.round_number} picks are closed (deadline passed)`,
      );
    const [existing] = await this.participantRepository.query(
      'SELECT ticket_id FROM bolletta WHERE user_id = ? AND survivor_round_id = ?',
      [userId, round.id],
    );
    if (existing)
      throw new BadRequestException(
        `You already placed your pick for round ${round.round_number}`,
      );
    return { tournament, round };
  }

  /** Dettaglio: turni, partecipanti, feed delle giocate (nascoste finché gli eventi non iniziano). */
  async getDetail(tournamentId: number, userId?: number) {
    const tournament = await this.getSummary(tournamentId, userId);
    const rounds = await this.getRounds(tournamentId);
    const current_round = rounds.find((r) => r.status !== 'closed') ?? null;

    const participants = await this.participantRepository.query(
      `SELECT p.user_id, u.username, p.status, p.eliminated_round, p.rounds_passed, p.odds_sum, p.joined_at
       FROM survivor_participant p JOIN users u ON u.id = p.user_id
       WHERE p.tournament_id = ?
       ORDER BY FIELD(p.status, 'active', 'eliminated'), p.rounds_passed DESC,
         (p.odds_sum / NULLIF(p.rounds_passed, 0)) DESC, p.eliminated_round DESC, p.joined_at`,
      [tournamentId],
    );

    const rawPicks = await this.participantRepository.query(
      `SELECT bolletta.ticket_id, bolletta.user_id, u.username, bolletta.status, bolletta.insert_time,
         bolletta.survivor_round_id, r.round_number,
         (SELECT COUNT(*) FROM bet WHERE bet.ticket_id = bolletta.ticket_id) AS bets_count,
         ((SELECT COUNT(*) FROM bet WHERE bet.ticket_id = bolletta.ticket_id AND bet.commence_time > UTC_TIMESTAMP()) = 0) AS all_started
       FROM bolletta JOIN users u ON u.id = bolletta.user_id
       JOIN survivor_round r ON r.id = bolletta.survivor_round_id
       WHERE bolletta.mode = 'SURVIVOR' AND bolletta.context_id = ?
       ORDER BY r.round_number DESC, bolletta.insert_time DESC`,
      [tournamentId],
    );
    const visible = rawPicks.filter(
      (t) => t.user_id === userId || Number(t.all_started),
    );
    const withBets = await this.statsService.attachBets(visible);
    const picks = rawPicks.map((t) => {
      const full = withBets.find((w) => w.ticket_id === t.ticket_id);
      const base = {
        ticket_id: t.ticket_id,
        user_id: t.user_id,
        username: t.username,
        status: t.status,
        insert_time: t.insert_time,
        mode: 'SURVIVOR',
        context_id: tournamentId,
        round_id: t.survivor_round_id,
        round_number: t.round_number,
        bets_count: Number(t.bets_count),
        is_mine: t.user_id === userId,
      };
      if (!full) return { ...base, hidden: true };
      return { ...base, hidden: false, multiplier: full.multiplier, bets: full.bets };
    });

    return {
      tournament,
      rounds,
      current_round,
      my_current_pick:
        current_round
          ? picks.find((p) => p.is_mine && p.round_id === current_round.id) ?? null
          : null,
      participants: participants.map((p) => ({
        user_id: p.user_id,
        username: p.username,
        status: p.status,
        eliminated_round: p.eliminated_round,
        rounds_passed: Number(p.rounds_passed),
        avg_odd:
          Number(p.rounds_passed) > 0
            ? Number((Number(p.odds_sum) / Number(p.rounds_passed)).toFixed(2))
            : 0,
        is_me: p.user_id === userId,
        is_winner: tournament.winner_user_id === p.user_id,
      })),
      picks,
    };
  }

  // ---------------------------------------------------------------- motore di eliminazione

  /** Dopo ogni refertazione (evento) e come fallback ogni ora. */
  @OnEvent(TICKETS_SETTLED_EVENT, { async: true })
  @Cron(CronExpression.EVERY_HOUR)
  async processTournaments() {
    try {
      await this.startDueTournaments();
      const running = await this.tournamentRepository.query(
        "SELECT id FROM survivor_tournament WHERE status = 'running'",
      );
      for (const t of running) await this.processTournament(t.id);
    } catch (err) {
      this.logger.error('Error while processing survivor tournaments', (err as Error)?.stack);
    }
  }

  /** Torneo open -> running quando scade l'iscrizione; cancellato se ha meno di 2 iscritti. */
  private async startDueTournaments() {
    const due = await this.tournamentRepository.query(
      `SELECT t.id,
         (SELECT COUNT(*) FROM survivor_participant p WHERE p.tournament_id = t.id) AS participants_count
       FROM survivor_tournament t
       WHERE t.status = 'open'
         AND (SELECT MIN(starts_at) FROM survivor_round r WHERE r.tournament_id = t.id) <= UTC_TIMESTAMP()`,
    );
    for (const t of due) {
      const status = Number(t.participants_count) >= 2 ? 'running' : 'cancelled';
      this.logger.log(`Survivor ${t.id}: registrations closed -> ${status}`);
      await this.tournamentRepository.query(
        'UPDATE survivor_tournament SET status = ? WHERE id = ?',
        [status, t.id],
      );
    }
  }

  /**
   * Chiude i turni scaduti di un torneo in corso:
   *  - giocata vinta  -> passa il turno (somma quota per il tie-break)
   *  - giocata persa o mancante -> eliminato
   *  - giocata ancora in corso -> il turno aspetta la refertazione
   * Poi proclama il vincitore se resta un solo attivo o se i turni sono finiti.
   */
  async processTournament(tournamentId: number) {
    const rounds = await this.getRounds(tournamentId);
    for (const round of rounds) {
      if (round.status === 'closed') continue;
      if (!round.is_over) return; // turno corrente ancora in corso
      const active = await this.participantRepository.query(
        `SELECT p.user_id, b.ticket_id, b.status AS ticket_status,
           (SELECT EXP(SUM(LN(bet.odd))) FROM bet WHERE bet.ticket_id = b.ticket_id) AS multiplier
         FROM survivor_participant p
         LEFT JOIN bolletta b ON b.user_id = p.user_id AND b.survivor_round_id = ?
         WHERE p.tournament_id = ? AND p.status = 'active'`,
        [round.id, tournamentId],
      );
      if (active.some((a) => a.ticket_status === 'ongoing')) {
        this.logger.debug(
          `Survivor ${tournamentId} round ${round.round_number}: waiting for settlement`,
        );
        return;
      }
      for (const a of active) {
        if (a.ticket_status === 'won') {
          await this.participantRepository.query(
            `UPDATE survivor_participant SET rounds_passed = rounds_passed + 1, odds_sum = odds_sum + ?
             WHERE tournament_id = ? AND user_id = ?`,
            [Number(a.multiplier ?? 0), tournamentId, a.user_id],
          );
        } else {
          await this.participantRepository.query(
            `UPDATE survivor_participant SET status = 'eliminated', eliminated_round = ?
             WHERE tournament_id = ? AND user_id = ?`,
            [round.round_number, tournamentId, a.user_id],
          );
        }
      }
      await this.roundRepository.query(
        "UPDATE survivor_round SET status = 'closed' WHERE id = ?",
        [round.id],
      );
      this.logger.log(`Survivor ${tournamentId}: round ${round.round_number} closed`);

      const remaining = await this.participantRepository.query(
        "SELECT user_id FROM survivor_participant WHERE tournament_id = ? AND status = 'active'",
        [tournamentId],
      );
      const isLastRound = round.round_number === rounds[rounds.length - 1].round_number;
      if (remaining.length === 1) {
        await this.finish(tournamentId, remaining[0].user_id);
        return;
      }
      if (remaining.length === 0) {
        // tutti eliminati nello stesso turno: vince la quota media più alta tra gli ultimi eliminati
        await this.finish(
          tournamentId,
          await this.pickTieBreakWinner(tournamentId, round.round_number),
        );
        return;
      }
      if (isLastRound) {
        await this.finish(tournamentId, await this.pickTieBreakWinner(tournamentId));
        return;
      }
    }
  }

  private async pickTieBreakWinner(
    tournamentId: number,
    eliminatedRound?: number,
  ): Promise<number | null> {
    // tra gli eliminati nell'ultimo turno conta solo chi ha superato almeno un turno
    const where = eliminatedRound
      ? "status = 'eliminated' AND eliminated_round = ? AND rounds_passed > 0"
      : "status = 'active'";
    const [best] = await this.participantRepository.query(
      `SELECT user_id FROM survivor_participant
       WHERE tournament_id = ? AND ${where}
       ORDER BY (odds_sum / NULLIF(rounds_passed, 0)) DESC, rounds_passed DESC, joined_at ASC
       LIMIT 1`,
      eliminatedRound ? [tournamentId, eliminatedRound] : [tournamentId],
    );
    return best?.user_id ?? null;
  }

  private async finish(tournamentId: number, winnerId: number | null) {
    await this.tournamentRepository.query(
      "UPDATE survivor_tournament SET status = 'finished', winner_user_id = ? WHERE id = ?",
      [winnerId, tournamentId],
    );
    if (winnerId) {
      await this.statsService.awardBadge(winnerId, 'survivor_winner', tournamentId);
      this.logger.log(`Survivor ${tournamentId} finished, winner ${winnerId}`);
    } else {
      this.logger.log(`Survivor ${tournamentId} finished without a winner`);
    }
  }
}
