-- Social & Gamification: profilo tipster, leghe private, survivor.
-- Da eseguire una sola volta sul DB MySQL esistente (nessuna migration automatica nel progetto).
-- Tutte le colonne DATETIME introdotte qui sono in UTC e vanno confrontate con UTC_TIMESTAMP(),
-- come già avviene per bet.commence_time (ISO UTC senza 'Z').

-- Fase 1: bonus giornaliero
ALTER TABLE users
  ADD COLUMN last_bonus_at DATETIME NULL;

-- Core: contesto della schedina (GLOBAL | LEAGUE | SURVIVOR)
ALTER TABLE bolletta
  ADD COLUMN mode ENUM('GLOBAL','LEAGUE','SURVIVOR') NOT NULL DEFAULT 'GLOBAL',
  ADD COLUMN context_id INT NULL,
  ADD COLUMN survivor_round_id INT NULL,
  ADD INDEX idx_bolletta_mode_context (mode, context_id),
  ADD INDEX idx_bolletta_user_status (user_id, status),
  ADD UNIQUE INDEX uq_bolletta_user_round (user_id, survivor_round_id);

-- Fase 2: leghe private
CREATE TABLE IF NOT EXISTS league (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  code VARCHAR(12) NOT NULL,
  owner_id INT NOT NULL,
  initial_budget DECIMAL(12,2) NOT NULL DEFAULT 1000,
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  reset_rule ENUM('none','daily','weekly','monthly') NOT NULL DEFAULT 'none',
  last_reset_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_league_code (code)
);

CREATE TABLE IF NOT EXISTS league_member (
  id INT AUTO_INCREMENT PRIMARY KEY,
  league_id INT NOT NULL,
  user_id INT NOT NULL,
  balance DECIMAL(12,2) NOT NULL,
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_league_user (league_id, user_id),
  KEY idx_league_member_user (user_id)
);

-- Fase 3: survivor
CREATE TABLE IF NOT EXISTS survivor_tournament (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  owner_id INT NOT NULL,
  min_odd DECIMAL(6,2) NOT NULL DEFAULT 1.50,
  status ENUM('open','running','finished','cancelled') NOT NULL DEFAULT 'open',
  winner_user_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS survivor_round (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id INT NOT NULL,
  round_number INT NOT NULL,
  -- starts_at: scadenza per piazzare la giocata; gli eventi devono iniziare tra starts_at ed ends_at
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  status ENUM('pending','closed') NOT NULL DEFAULT 'pending',
  UNIQUE KEY uq_survivor_round (tournament_id, round_number)
);

CREATE TABLE IF NOT EXISTS survivor_participant (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tournament_id INT NOT NULL,
  user_id INT NOT NULL,
  status ENUM('active','eliminated') NOT NULL DEFAULT 'active',
  eliminated_round INT NULL,
  rounds_passed INT NOT NULL DEFAULT 0,
  odds_sum DECIMAL(12,2) NOT NULL DEFAULT 0,
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_survivor_participant (tournament_id, user_id),
  KEY idx_survivor_participant_user (user_id)
);

-- Badge persistenti (es. trofeo survivor); gli altri badge sono calcolati dalle statistiche
CREATE TABLE IF NOT EXISTS user_badge (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  badge_key VARCHAR(40) NOT NULL,
  context_id INT NOT NULL DEFAULT 0,
  awarded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_badge (user_id, badge_key, context_id)
);
