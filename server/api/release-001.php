<?php
// Temporary, release-specific migration. Removed by the application deployment.
// No user data or SQL is accepted from the caller.
declare(strict_types=1);
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST'
    || ($_SERVER['HTTP_HOST'] ?? '') !== 'casino.ferraosolucoes.pt'
    || time() >= 1798827424
    || !hash_equals('a99bd8770ae4df2a5bfccbf6a8feeb2f089fc1849dc3815bbb8324107cd5bf6e', hash('sha256', $_SERVER['HTTP_X_RELEASE_KEY'] ?? ''))) {
    http_response_code(404);
    exit;
}
require __DIR__ . '/_bootstrap.php';
header('Cache-Control: no-store');
$step = 'connect';
try {
    $pdo = db();
    $pdo->exec('SET SESSION lock_wait_timeout=10');
    $step = 'lock';
    if ((int)$pdo->query("SELECT GET_LOCK(CONCAT('fp001:', MD5(DATABASE())), 2)")->fetchColumn() !== 1) {
        throw new RuntimeException();
    }
    $metadata = static function () use ($pdo): array {
        $rows = $pdo->query("SELECT TABLE_NAME, COLUMN_NAME, NUMERIC_PRECISION, NUMERIC_SCALE, DATA_TYPE,
                                    IS_NULLABLE, COLUMN_TYPE, EXTRA
            FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
              AND ((TABLE_NAME='player_state' AND COLUMN_NAME='coins')
                OR (TABLE_NAME='win_history' AND COLUMN_NAME IN ('bet','win')))")->fetchAll();
        $result = [];
        foreach ($rows as $row) {
            if ($row['DATA_TYPE'] !== 'decimal' || (int)$row['NUMERIC_SCALE'] !== 2
                || $row['IS_NULLABLE'] !== 'NO' || $row['EXTRA'] !== ''
                || !preg_match('/^decimal\([0-9]+,2\)$/iD', $row['COLUMN_TYPE'])) {
                throw new RuntimeException();
            }
            $result[$row['TABLE_NAME'].'.'.$row['COLUMN_NAME']] = (int)$row['NUMERIC_PRECISION'];
        }
        if (count($result) !== 3) throw new RuntimeException();
        return $result;
    };
    $step = 'schema';
    $before = $metadata();
    if (min($before) < 50) {
        $step = 'snapshot';
        $pdo->exec("CREATE TABLE IF NOT EXISTS fp001_player_coins (PRIMARY KEY(user_id)) ENGINE=InnoDB
                    AS SELECT user_id, coins, updated_at FROM player_state");
        $pdo->exec("CREATE TABLE IF NOT EXISTS fp001_history_amounts (PRIMARY KEY(id)) ENGINE=InnoDB
                    AS SELECT id, bet, win FROM win_history");
        $step = 'validate_snapshot';
        $check = static function () use ($pdo): void {
            foreach ([
                "SELECT 1 FROM fp001_player_coins b LEFT JOIN player_state s ON s.user_id=b.user_id
                    WHERE s.user_id IS NULL OR (s.updated_at=b.updated_at AND s.coins<>b.coins) LIMIT 1",
                "SELECT 1 FROM fp001_history_amounts b LEFT JOIN win_history h ON h.id=b.id
                    WHERE h.id IS NULL OR h.bet<>b.bet OR h.win<>b.win LIMIT 1",
            ] as $sql) {
                if ($pdo->query($sql)->fetchColumn() !== false) throw new RuntimeException();
            }
        };
        $check();
        $step = 'history';
        $mods = [];
        foreach (['bet','win'] as $field) {
            if ($before['win_history.'.$field] < 50) {
                $mods[] = "MODIFY `$field` DECIMAL(50,2) NOT NULL DEFAULT 0.00";
            }
        }
        if ($mods) $pdo->exec('ALTER TABLE win_history '.implode(', ', $mods));
        $step = 'coins';
        if ($before['player_state.coins'] < 50) {
            $pdo->exec('ALTER TABLE player_state MODIFY coins DECIMAL(50,2) NOT NULL DEFAULT 10000.00');
        }
        $step = 'verify_values';
        $check();
    }
    $step = 'verify_schema';
    $after = $metadata();
    if (min($after) < 50) throw new RuntimeException();
    ok(['before' => $before, 'after' => $after, 'scale' => 2, 'snapshotVerified' => min($before) < 50]);
} catch (Throwable $e) {
    error_log('[fp001] '.$step.' '.$e->getMessage());
    json_out(503, ['ok' => false, 'step' => $step, 'code' => $e->getCode()]);
}
