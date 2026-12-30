-- ============================================================================
-- Royal Sweets Casino Social — Esquema MySQL / MariaDB
-- Importar no phpMyAdmin (separador "Importar") com a base de dados já selecionada.
-- Requisitos: MySQL 5.7+ / MariaDB 10.3+ (InnoDB, utf8mb4).
-- ============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- ---------------------------------------------------------------------------
-- Utilizadores
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email`         VARCHAR(190) NOT NULL,
  `username`      VARCHAR(32)  NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_login`    DATETIME     NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Sessões (autenticação por Bearer Token guardado na BD, sem bibliotecas externas)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `user_sessions` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id`    INT UNSIGNED NOT NULL,
  `token`      CHAR(64)     NOT NULL,
  `expires_at` DATETIME     NOT NULL,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sessions_token` (`token`),
  KEY `idx_sessions_user` (`user_id`),
  KEY `idx_sessions_expires` (`expires_at`),
  CONSTRAINT `fk_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Estado do jogador (saldo, diamantes, nível, XP, VIP + JSON com o restante)
-- `state_json` guarda: missões diárias, Slot Tour, boosters ativos, streak diário,
-- última recarga, estatísticas da carteira, histórico recente e Desafios
-- (progression.tournamentState, tournamentHistory e mechanicHunts).
-- `updated_at` (milissegundos, UTC) é usado na proteção de conflitos entre dispositivos.
-- `state_json = '{}'` significa conta "fresca" (nunca sincronizada) -> permite importar progresso local.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `player_state` (
  `user_id`    INT UNSIGNED    NOT NULL,
  `coins`      DECIMAL(38,2)   NOT NULL DEFAULT 10000.00,
  `diamonds`   INT UNSIGNED    NOT NULL DEFAULT 25,
  `level`      INT UNSIGNED    NOT NULL DEFAULT 1,
  `xp`         BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `vip_tier`   VARCHAR(16)     NOT NULL DEFAULT 'bronze',
  `state_json` LONGTEXT        NOT NULL,
  `updated_at` DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_state_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Histórico de prémios
-- `tx_id` evita duplicados quando o mesmo prémio é reenviado após falha de rede.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `win_history` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id`    INT UNSIGNED    NOT NULL,
  `tx_id`      VARCHAR(64)     NOT NULL,
  `game_id`    VARCHAR(64)     NOT NULL,
  `bet`        DECIMAL(38,2)   NOT NULL DEFAULT 0.00,
  `win`        DECIMAL(38,2)   NOT NULL DEFAULT 0.00,
  `multiplier` DECIMAL(20,2)   NOT NULL DEFAULT 0.00,
  `created_at` DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_win_user_tx` (`user_id`, `tx_id`),
  KEY `idx_win_user_created` (`user_id`, `created_at`),
  CONSTRAINT `fk_win_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Migração (bases criadas com DECIMAL(18,2), limite ~10Qa). Preserva os dados.
-- A API tenta aplicá-la sozinha no primeiro saldo acima de ~10Qa; se o utilizador
-- MySQL não tiver permissão ALTER, executar manualmente no phpMyAdmin:
-- ---------------------------------------------------------------------------
-- ALTER TABLE `player_state` MODIFY `coins` DECIMAL(38,2) NOT NULL DEFAULT 10000.00;
-- ALTER TABLE `win_history` MODIFY `bet` DECIMAL(38,2) NOT NULL DEFAULT 0.00, MODIFY `win` DECIMAL(38,2) NOT NULL DEFAULT 0.00, MODIFY `multiplier` DECIMAL(20,2) NOT NULL DEFAULT 0.00;
