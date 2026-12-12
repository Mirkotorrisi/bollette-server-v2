-- Schema base ricostruito dalle entità TypeORM e dalle query del progetto.
-- Serve solo per un ambiente locale nuovo: sul DB di produzione queste tabelle esistono già.
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password VARCHAR(255) NOT NULL,
  account_sum DECIMAL(12,2) NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS bolletta (
  ticket_id INT NOT NULL PRIMARY KEY,
  import DECIMAL(12,2) NOT NULL,
  max_win DECIMAL(12,2) NOT NULL,
  status ENUM('ongoing','won','lost') NOT NULL DEFAULT 'ongoing',
  user_id INT NOT NULL,
  paid BOOLEAN NOT NULL DEFAULT FALSE,
  insert_time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bet (
  bet_id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT NOT NULL,
  team_1 VARCHAR(255) NOT NULL,
  team_2 VARCHAR(255) NOT NULL,
  result VARCHAR(16) NOT NULL,
  odd VARCHAR(16) NOT NULL,
  commence_time DATETIME NOT NULL,
  matchId VARCHAR(255) NULL,
  status ENUM('ongoing','won','lost') NOT NULL DEFAULT 'ongoing',
  KEY idx_bet_ticket (ticket_id)
);
