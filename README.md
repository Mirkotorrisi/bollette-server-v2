# bollette-server

### [SWAGGER](https://bollette-server-v2.mirkotorrisi1.repl.co/documentation)

Express server for my betting web app

Bollette Calcio is a web app which allows to place fake bets on the most popular soccer/football championships.

Server made with Nest.js, using Redis for caching and storing tokens, and MySql as db to store tickets and users data.

To provide odds I rely on a 3rd party service: [the odds api](https://the-odds-api.com)

To place bets, api must call championship route first, in order to load fresh odds related to the desired market and championship.

To bring match results and update won/lost tickets and pay users for their wins, I call [another server built in Flask](https://github.com/Mirkotorrisi/soccer_results_scraper)

## ROUTES

- **GET /championships/:championship/** route takes one parameters: championship, it provides all the odds for that championship

- **GET /championships/all/** route takes no parameters: it returns an array with all the matches of all the championships sorted by start date.

After desired odds are cached, user can place some bets on them throught the /bets route.

- **POST /bets** can have 3 body attributes: match, odd (required), ticket_id. If no ticket id is provided, will be generated another ticket. To create a ticket with multiple bets, is needed to use it.
  If user bets on a game he already betted in, the past bet will be overwritten, because the first rule of betting is that you can't place different - incongruent bets on the same game.

- **DELETE /bets** needs match number and ticket_id on body. Deletes selected bet from specified ticket

- **POST /checkout/:ticket_id** takes one request parameter (ticket id), one body attribute (bet import) and user token from header. Checks if token is provided, if ticket exists, if user's account has enough money. After that, stores ticket on DB and decrements user's account sum.

- **GET /ranking** returns fetched list of all users' accounts
- **GET /ranking/maxwins** returns fetched list of all users' accounts
- **POST /users/register** needs email, password, repeat password and username. Checks if username or email is already stored on the db, then generates hashed password and a token. Token is stored on Redis' db with expiration on 10 minutes, then is returned as header.
- **POST /users/login** needs email or username and password. Checks if username or email and password are valid, then generates a token. Token is stored on Redis' db with expiration on 10 minutes, then is returned as header.
- **GET /users/account_sum** if authenticated, returns user account sum.
- **GET /users/ticket** if authenticated, returns user's tickets.

- **POST/slot** a fake slot return

## SOCIAL & GAMIFICATION (tipster profile, private leagues, survivor)

Every ticket (`bolletta`) now carries a context: `mode` = `GLOBAL` | `LEAGUE` | `SURVIVOR` plus `context_id`
(league id or survivor tournament id) and, for survivor picks, `survivor_round_id`.
Balances are handled by `WalletService` keyed by `(user, mode, context_id)`:
`GLOBAL` → `users.account_sum`, `LEAGUE` → `league_member.balance`, `SURVIVOR` → no balance (symbolic pick).
Settlement (`UpdateBetsService`, every 10 minutes) pays won tickets on the wallet they were played with and then
emits `tickets.settled`, which drives survivor round closing.

### Database

Schema is managed by hand. Run once on the existing DB:

```
mysql <db> < migrations/001_social_gamification.sql
```

`migrations/000_base_schema.sql` recreates the historical tables (`users`, `bolletta`, `bet`) for a fresh local DB only.
All new DATETIME columns are UTC and compared with `UTC_TIMESTAMP()`, like `bet.commence_time`.

### Checkout

- **POST /bets/checkout** accepts two optional fields: `mode` (default `GLOBAL`) and `context_id`.
  - `LEAGUE`: user must be a member and the league must be inside its time window; the stake is taken from the league balance.
  - `SURVIVOR`: user must be an active participant, picks must be locked before the current round deadline, one pick per round,
    total odd ≥ tournament `min_odd`, every event must kick off inside the round window. Stake is stored as 0.
  - Response adds `mode`, `context_id`, `context_label`, `balance` (context balance) next to the usual `account_sum` (global).

### Profile & leaderboard (Phase 1)

- **GET /profile/:username** public: stats on settled global tickets (net profit, yield, win rate, avg won odd, best odd, streak),
  badges (`sniper`, `on_fire`, `veteran`, `profitable`, `survivor_winner`), survivor trophies, last 10 settled tickets (open ones hidden).
- **GET /profile/ticket/:ticket_id** public: a single ticket with its bets (share link `/t/:id` on the UI).
- **GET /profile/me** auth: own stats and badges.
- **GET /ranking/leaderboard?metric=profit|yield&period=weekly|monthly|all&minTickets=3** public leaderboard on settled global tickets.
- **POST /users/bonus** auth: daily bonus (+50) when the global balance is below 10, once every 24h (`users.last_bonus_at`).
- **GET /users/tickets** now returns `mode`, `context_id`, `survivor_round_id`, `context_name` per ticket.

### Private leagues (Phase 2)

- **POST /leagues** `{ name, initial_budget, starts_at, ends_at, reset_rule: none|daily|weekly|monthly }` — creator joins automatically, gets an 8-char invite `code`.
- **GET /leagues** my leagues with my balance. **GET /leagues/code/:code** public preview. **POST /leagues/join/:code** join.
- **GET /leagues/:id** members only: standings by league balance + ticket feed. Other members' tickets are returned with `hidden: true`
  (only count/stake) until every event has kicked off.
- Budget reset: hourly cron resets all balances to `initial_budget` when the reset period has elapsed (`league.last_reset_at`).

### Survivor (Phase 3)

- **POST /survivor** `{ name, min_odd, rounds: [{ starts_at, ends_at }] }` — `starts_at` is the pick deadline, events must start in `[starts_at, ends_at]`.
- **GET /survivor** list, **GET /survivor/mine** auth, **POST /survivor/:id/join** (until round 1 deadline), **GET /survivor/:id** detail
  (rounds, participants with rounds passed / avg odd, picks hidden until kick-off, `current_round`, `my_current_pick`).
- Engine (`SurvivorService.processTournaments`, on `tickets.settled` and hourly): at round 1 deadline `open` → `running`
  (or `cancelled` with < 2 players); when a round is over and all its picks are settled: won → pass, lost or no pick → `eliminated`.
  Last active player wins; if everybody is eliminated in the same round or rounds run out, the highest average odd over passed rounds wins.
  The winner gets the persistent `survivor_winner` badge (`user_badge`).

### Runtime requirements (after the December 2026 dependency upgrade)

- Node **≥ 20.19** (NestJS 12 is ESM-only and is loaded through `require(esm)`; TypeORM 1.x requires it too). The Dockerfile uses `node:22-alpine`.
- Tests run with `NODE_OPTIONS=--experimental-vm-modules` (already set in the npm scripts): Jest 30 needs it to load ESM packages.
- `mysql2` 3.x refuses RSA public-key retrieval without TLS by default; `app.module.ts` sets `allowPublicKeyRetrieval: true` to keep the previous behaviour. Enabling TLS on the DB connection is the better fix.
- ESLint 10 uses the flat config in `eslint.config.js` (`.eslintrc.js` removed).
