-- Ferrão Play | MySQL 5.7+ / MariaDB 10.3+
-- Selecionar a BD correta, fazer backup e suspender escritas durante o ALTER.
-- Só alarga DECIMAL(p,2) do esquema da aplicação. Nunca reduz a precisão.
-- Sem DROP, UPDATE ou privilégios de criação de rotinas. DDL faz commit implícito.
SET @ddl = IF(EXISTS (
  SELECT 1 FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'player_state'
    AND COLUMN_NAME = 'coins' AND DATA_TYPE = 'decimal'
    AND NUMERIC_SCALE = 2 AND NUMERIC_PRECISION < 50
), 'ALTER TABLE `player_state` MODIFY `coins` DECIMAL(50,2) NOT NULL DEFAULT 10000.00', 'DO 0');
PREPARE widen_money FROM @ddl;
EXECUTE widen_money;
DEALLOCATE PREPARE widen_money;

SELECT GROUP_CONCAT(CONCAT('MODIFY `', COLUMN_NAME, '` DECIMAL(50,2) NOT NULL DEFAULT 0.00')
  ORDER BY ORDINAL_POSITION SEPARATOR ', ') INTO @changes
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'win_history'
  AND COLUMN_NAME IN ('bet', 'win') AND DATA_TYPE = 'decimal'
  AND NUMERIC_SCALE = 2 AND NUMERIC_PRECISION < 50;
SET @ddl = IF(@changes IS NULL, 'DO 0', CONCAT('ALTER TABLE `win_history` ', @changes));
PREPARE widen_money FROM @ddl;
EXECUTE widen_money;
DEALLOCATE PREPARE widen_money;

-- Confirmar três linhas com pelo menos 48 algarismos inteiros e 2 decimais.
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND ((TABLE_NAME = 'player_state' AND COLUMN_NAME = 'coins')
  OR (TABLE_NAME = 'win_history' AND COLUMN_NAME IN ('bet', 'win')));
