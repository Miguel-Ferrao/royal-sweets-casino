-- Ferrão Play · MySQL 5.7+ / MariaDB 10.3+ · InnoDB
-- Execução manual, uma vez, com a aplicação em manutenção e cópia externa da BD.
-- Selecionar a BD correta. Parar ao primeiro erro. Não publicar a API antiga após a conversão.
-- O DDL inicial cria arquivos privados e altera apenas o valor por omissão.
SET time_zone = '+00:00';
CREATE TABLE IF NOT EXISTS pre_euro_player_state LIKE player_state;
CREATE TABLE IF NOT EXISTS pre_euro_win_history LIKE win_history;
ALTER TABLE player_state ALTER COLUMN coins SET DEFAULT 1000.00;

-- A seleção só inclui contas anteriores à v2. A segunda execução não repõe contas convertidas.
DROP TEMPORARY TABLE IF EXISTS euro_transition;
CREATE TEMPORARY TABLE euro_transition (
    user_id INT UNSIGNED PRIMARY KEY,
    new_level INT UNSIGNED NOT NULL,
    new_xp BIGINT UNSIGNED NOT NULL,
    new_vip VARCHAR(16) NOT NULL
) ENGINE=InnoDB;

START TRANSACTION;
INSERT INTO euro_transition
SELECT user_id, level,
  -- Preservar a fração do nível já cumprida na curva anterior.
  FLOOR(LEAST(1 - 0.000000001, CAST(xp AS DECIMAL(32,12)) /
    CASE level WHEN 1 THEN 600 WHEN 2 THEN 1100 WHEN 3 THEN 1800 WHEN 4 THEN 2900
      ELSE FLOOR(140 * POW(level, 2.25)) END) *
    CASE WHEN level >= 250 THEN 25000000 WHEN level >= 200 THEN 12500000
      WHEN level >= 150 THEN 4000000 WHEN level >= 125 THEN 1750000
      WHEN level >= 100 THEN 750000 WHEN level >= 75 THEN 250000
      WHEN level >= 50 THEN 100000 WHEN level >= 40 THEN 40000
      WHEN level >= 30 THEN 25000 WHEN level >= 20 THEN 12000
      WHEN level >= 15 THEN 6000 WHEN level >= 10 THEN 3000
      WHEN level >= 5 THEN 1500 ELSE 500 END),
  CASE WHEN level >= 250 THEN 'lenda' WHEN level >= 200 THEN 'celestial'
    WHEN level >= 150 THEN 'mitico' WHEN level >= 125 THEN 'soberano'
    WHEN level >= 100 THEN 'imperial' WHEN level >= 75 THEN 'royal'
    WHEN level >= 51 THEN 'elite' WHEN level >= 33 THEN 'diamante'
    WHEN level >= 21 THEN 'platina' WHEN level >= 13 THEN 'ouro'
    WHEN level >= 7 THEN 'prata' ELSE 'bronze' END
FROM player_state
WHERE COALESCE(JSON_UNQUOTE(JSON_EXTRACT(state_json,'$.v')), '1') = '1'
  AND JSON_TYPE(state_json) = 'OBJECT' AND level >= 1;

-- OPCIONAL. Descomentar esta linha antes da primeira execução para reiniciar nível e XP.
-- UPDATE euro_transition SET new_level = 1, new_xp = 0, new_vip = 'bronze';

INSERT INTO pre_euro_player_state
SELECT p.* FROM player_state p JOIN euro_transition t ON t.user_id = p.user_id;
INSERT INTO pre_euro_win_history
SELECT h.* FROM win_history h JOIN euro_transition t ON t.user_id = h.user_id;

-- Manter diamantes, inventário, temas e preferências. O cliente recalcula o XP total.
UPDATE player_state p
JOIN euro_transition t ON t.user_id = p.user_id
JOIN pre_euro_player_state a ON a.user_id = p.user_id
SET p.coins = 1000.00, p.level = t.new_level, p.xp = t.new_xp, p.vip_tier = t.new_vip,
    p.state_json = JSON_SET(JSON_REMOVE(a.state_json,
      '$.wallet', '$.syncReceipt', '$.lastMovement', '$.progression.totalXp',
      '$.progression.xpFraction', '$.progression.records', '$.progression.achievements',
      '$.progression.missions', '$.progression.missionsDate', '$.progression.dailyChestClaimed',
      '$.progression.tournamentState', '$.progression.tournamentHistory',
      '$.progression.mechanicHunts', '$.progression.battleXpId'), '$.v', 2),
    p.updated_at = GREATEST(UTC_TIMESTAMP(3), a.updated_at + INTERVAL 1000 MICROSECOND)
WHERE a.updated_at = p.updated_at;

DELETE h FROM win_history h
JOIN euro_transition t ON t.user_id = h.user_id
JOIN player_state p ON p.user_id = h.user_id
JOIN pre_euro_win_history a ON a.id = h.id AND a.user_id = h.user_id AND a.tx_id = h.tx_id
WHERE JSON_EXTRACT(p.state_json,'$.v') = 2 AND h.win = a.win AND h.bet = a.bet;
COMMIT;

SELECT COUNT(*) AS contas_selecionadas FROM euro_transition;
SELECT COUNT(*) AS contas_arquivadas FROM pre_euro_player_state;
SELECT COUNT(*) AS premios_arquivados FROM pre_euro_win_history;
SELECT COUNT(*) AS contas_por_verificar FROM player_state
WHERE COALESCE(JSON_EXTRACT(state_json,'$.v'), 0) <> 2;
DROP TEMPORARY TABLE euro_transition;
