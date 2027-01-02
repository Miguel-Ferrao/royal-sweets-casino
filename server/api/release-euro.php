<?php
// One fixed release. No arbitrary SQL, paths, credentials or player data accepted or returned.
declare(strict_types=1);
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST'
    || ($_SERVER['HTTP_HOST'] ?? '') !== 'casino.ferraosolucoes.pt'
    || time() >= 1798874517
    || !hash_equals('58b3988a26fd99bcd03950e23334dc8c8830f87469413eef19ca5d1025b55a85', hash('sha256', $_SERVER['HTTP_X_RELEASE_KEY'] ?? ''))) {
    http_response_code(404);
    exit;
}
ini_set('display_errors', '0');
require __DIR__ . '/_bootstrap.php';
if (!defined('FP_EURO_STAGE')) { http_response_code(404); exit; }
$apply = ($_SERVER['HTTP_X_FP_MODE'] ?? '') === 'euros-preserve-levels';
$step = 'connect';
try {
    $pdo = db();
    $pdo->exec('SET SESSION lock_wait_timeout=8');
    $pdo->exec('SET SESSION innodb_lock_wait_timeout=8');
    $pdo->exec("SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'");
    $n = static fn(string $sql): int => (int)$pdo->query($sql)->fetchColumn();
    $check = static function(bool $v): void { if (!$v) throw new RuntimeException(); };
    $step = 'schema';
    $check($n("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()
        AND TABLE_NAME IN ('player_state','win_history') AND ENGINE='InnoDB'")===2);
    $check($n("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
        AND DATA_TYPE='decimal' AND NUMERIC_PRECISION>=50 AND NUMERIC_SCALE=2
        AND ((TABLE_NAME='player_state' AND COLUMN_NAME='coins') OR (TABLE_NAME='win_history' AND COLUMN_NAME IN ('bet','win')))")===3);
    $step = 'backup_location';
    $home = null;
    // Keep a second copy, private to the hosting account outside the document root.
    if (preg_match('~^(/home[0-9]*/[a-zA-Z0-9_-]+)/~',__DIR__,$match) && is_writable($match[1])) {
        $home = $match[1];
    }
    $report = ['homeBackupAvailable'=>$home !== null];
    if ($apply) {
        $step = 'maintenance';
        $guard = fopen(__DIR__.'/_bootstrap.php','r');
        $check($guard && flock($guard, LOCK_EX | LOCK_NB));
        $check($n("SELECT GET_LOCK('fp_euro_cutover_02',1)")===1);
    }
    $step = 'census';
    $users = $n("SELECT COUNT(*) FROM player_state");
    $wins = $n("SELECT COUNT(*) FROM win_history");
    $v2 = $n("SELECT COUNT(*) FROM player_state WHERE JSON_EXTRACT(state_json,'$.v')=2");
    $report += compact('users','wins','v2');
    if ($users > 0 && $v2 === $users) {
        ok($report + ['converted'=>true, 'archivedPlayers'=>$n('SELECT COUNT(*) FROM pre_euro_player_state'),
            'archivedWins'=>$n('SELECT COUNT(*) FROM pre_euro_win_history'),
            'resetVerified'=>$n("SELECT COUNT(*) FROM player_state p JOIN pre_euro_player_state a ON a.user_id=p.user_id
                 WHERE p.level=a.level AND p.diamonds=a.diamonds AND p.coins=1000.00")]);
    }
    $check($users>0 && $v2===0);
    $check($n("SELECT COUNT(*) FROM player_state WHERE COALESCE(JSON_UNQUOTE(JSON_EXTRACT(state_json,'$.v')), '1')='1'
        AND JSON_TYPE(state_json)='OBJECT' AND level>=1") === $users);
    $check($n("SELECT COUNT(*) FROM win_history h LEFT JOIN player_state p ON p.user_id=h.user_id WHERE p.user_id IS NULL") === 0);
    foreach (['pre_euro_player_state','pre_euro_win_history'] as $name) {
        if ($n("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='$name'")) {
            $check($n("SELECT COUNT(*) FROM $name")===0);
        }
    }
    if (!$apply) ok($report+['ready'=>true]);
    $step = 'private_backup';
    $check($home !== null);
    $dir = $home.'/.fp-backup-euro-'.gmdate('Ymd-His').'-'.bin2hex(random_bytes(5));
    umask(0077);
    $check(mkdir($dir,0700));
    foreach (['player_state'=>$users,'win_history'=>$wins] as $table=>$rows) {
        $file = "$dir/$table.jsonl.gz";
        $z = gzopen($file, 'wb2');
        $check((bool)$z);
        $hash = hash_init('sha256');
        $count = 0;
        $pdo->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY, false);
        foreach ($pdo->query("SELECT * FROM $table") as $row) {
            $line = json_encode($row, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)."\n";
            $check(gzwrite($z,$line)===strlen($line));
            hash_update($hash,$line);
            $count++;
        }
        $pdo->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY, true);
        $check(gzclose($z) && $count===$rows);
        $z = gzopen($file,'rb');
        $verify = hash_init('sha256');
        while (!gzeof($z)) {
            $chunk = gzread($z,65536);
            $check($chunk!==false);
            hash_update($verify,$chunk);
        }
        $check(gzclose($z) && hash_equals(hash_final($hash), hash_final($verify)));
    }
    $step = 'migration';
    $sql = <<<'SQL'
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

SQL;
    $steps = explode(';',preg_replace('/^--.*$/m','',$sql));
    foreach ($steps as $idx=>$stmt) {
        $stmt = trim($stmt);
        if ($stmt==='') continue;
        $step = 'sql_'.$idx;
        if ($stmt==='START TRANSACTION') {
            $pdo->beginTransaction();
            foreach (['player_state','win_history'] as $table) {
                $pdo->query("SELECT COUNT(*) FROM $table FOR UPDATE")->fetchColumn();
            }
        } elseif ($stmt==='COMMIT') {
            $step = 'check_in_transaction';
            $check($n("SELECT COUNT(*) FROM euro_transition")===$users);
            $check($n("SELECT COUNT(*) FROM pre_euro_player_state")===$users);
            $check($n("SELECT COUNT(*) FROM pre_euro_win_history")===$wins);
            $check($n("SELECT COUNT(*) FROM win_history")===0);
            $check($n("SELECT COUNT(*) FROM player_state")===$users);
            $check($n("SELECT COUNT(*) FROM player_state p JOIN pre_euro_player_state a ON a.user_id=p.user_id
                       JOIN euro_transition t ON t.user_id=p.user_id WHERE p.level=a.level AND p.diamonds=a.diamonds
                       AND p.coins=1000.00 AND p.xp=t.new_xp AND BINARY p.vip_tier=BINARY t.new_vip AND p.updated_at>a.updated_at
                       AND JSON_EXTRACT(p.state_json,'$.v')=2 AND JSON_EXTRACT(p.state_json,'$.wallet') IS NULL")===$users);
            $pdo->commit();
        } elseif (str_starts_with($stmt,'SELECT')) {
            $report += $pdo->query($stmt)->fetch();
        } else {
            $pdo->exec($stmt);
        }
    }
    ok($report + ['converted'=>true,'backupVerified'=>true]);
} catch(Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    error_log('[fp_euro] '.$step.' '.$e->getMessage());
    json_out(503,['ok'=>false,'step'=>$step,'code'=>$e->getCode()]);
}
