export enum BetMode {
  GLOBAL = 'GLOBAL',
  LEAGUE = 'LEAGUE',
  SURVIVOR = 'SURVIVOR',
}

export const betModes = Object.values(BetMode);

/** Crediti con cui parte ogni utente nel contesto globale (default colonna users.account_sum). */
export const INITIAL_CREDITS = 100;

/** Bonus giornaliero: riscattabile sotto la soglia, una volta ogni 24 ore. */
export const DAILY_BONUS_THRESHOLD = 10;
export const DAILY_BONUS_AMOUNT = 50;

/** Soglia minima di schedine concluse per entrare in classifica. */
export const LEADERBOARD_MIN_TICKETS = 3;

/** Converte una data (ISO o Date) in 'YYYY-MM-DD HH:MM:SS' UTC per MySQL DATETIME. */
export const toSqlUtc = (d: string | Date): string =>
  new Date(d).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
