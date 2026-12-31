<?php
/**
 * POST /api/admin/set-balance.php  (Authorization: Bearer <token>)
 *
 * Corpo: { "mode": "set" | "add", "amount": <número >= 0> }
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

$amount = (float) num_field($in, 'amount', 0, COIN_CEILING, false);
if ($amount >= 1000000.0) {
    $amount = round($amount);
}

$pdo = db();
$existing = fetch_state_row($userId); // garante que a linha existe antes do bloqueio
$projected = $mode === 'add' ? ((float) $existing['coins'] + $amount) : $amount;
if (!is_finite($projected) || $projected < 0 || $projected > COIN_CEILING) {
    fail(422, 'out_of_range', 'Valor fora dos limites: coins.', ['field' => 'coins']);
}
if ($amount > LEGACY_DECIMAL_MAX || $projected > LEGACY_DECIMAL_MAX) {
    ensure_money_columns();
}

$pdo->beginTransaction();
try {
    $row = fetch_state_row($userId, true);
    $newCoins = $mode === 'add' ? ((float) $row['coins'] + $amount) : $amount;
    if (!is_finite($newCoins) || $newCoins < 0 || $newCoins > COIN_CEILING) {
        $pdo->rollBack();
        fail(422, 'out_of_range', 'Valor fora dos limites: coins.', ['field' => 'coins']);
    }
    $newCoins = $newCoins >= 1000000.0 ? round($newCoins) : round($newCoins, 2);

    $currentMs = sql_to_ms((string) $row['updated_at']);
    $newMs = max(now_ms(), $currentMs + 1);
    $stmt = $pdo->prepare('UPDATE player_state SET coins = ?, updated_at = ? WHERE user_id = ?');
    $stmt->execute([money_sql($newCoins), ms_to_sql($newMs), $userId]);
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
