<?php
/**
 * POST /api/admin/set-balance.php  (Authorization: Bearer <token>)
 *
 * Corpo: { "mode": "set" | "add", "amount": <decimal >= 0> }
 * Reservado exclusivamente a contas autorizadas em ADMIN_EMAILS / ADMIN_USER_IDS (config.php).
 */

declare(strict_types=1);

require __DIR__ . '/../_bootstrap.php';
init_endpoint('POST');

$auth = require_admin();
$userId = (int) $auth['user']['id'];

$in = read_json_body();
$mode = $in['mode'] ?? 'set';
if (!is_string($mode) || !in_array($mode, ['set', 'add'], true)) {
    fail(422, 'invalid_field', 'Modo inválido (usa "set" ou "add").', ['field' => 'mode']);
}

$amount = money_field($in['amount'] ?? null, 'amount');
$pdo = db();
ensure_money_columns();
fetch_state_row($userId);
$pdo->beginTransaction();
try {
    $row = fetch_state_row($userId, true);
    $newCoins = $amount;
    if ($mode === 'add') {
        // The extra integer digit lets us detect overflow before writing the row.
        $sum = $pdo->prepare('SELECT CAST(? AS DECIMAL(50,2)) + CAST(? AS DECIMAL(50,2))');
        $sum->execute([$row['coins'], $amount]);
        $newCoins = (string) $sum->fetchColumn();
        if (strlen($newCoins) > 51) {
            $pdo->rollBack();
            fail(422, 'out_of_range', 'Saldo acima da capacidade da base de dados.', ['field' => 'coins']);
        }
    }

    $currentMs = sql_to_ms((string) $row['updated_at']);
    $newMs = max(now_ms(), $currentMs + 1);
    $stmt = $pdo->prepare('UPDATE player_state SET coins = ?, updated_at = ? WHERE user_id = ?');
    $stmt->execute([$newCoins, ms_to_sql($newMs), $userId]);
    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    throw $e;
}

ok([
    'coins' => $newCoins,
    'updated_at' => $newMs,
]);
