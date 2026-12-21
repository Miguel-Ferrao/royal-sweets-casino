<?php
/**
 * POST /api/state/save.php  (Authorization: Bearer <token>)
 *
 * Corpo: {
 *   "base_updated_at": <ms do último estado do servidor conhecido pelo dispositivo>,
 *   "coins", "diamonds", "level", "xp", "vip_tier",
 *   "state": { ...JSON com missões, Slot Tour, boosters, streak, recarga, histórico... },
 *   "wins": [ { tx_id, game_id, bet, win, multiplier, ts } ]
 * }
 *
 * Proteção de conflitos entre dispositivos: se o estado no servidor é MAIS RECENTE do que
 * `base_updated_at`, outro dispositivo gravou entretanto -> HTTP 409 com o estado atual do servidor
 * (o cliente adota-o em vez de o sobrescrever).
 */

declare(strict_types=1);

require __DIR__ . '/../_bootstrap.php';
init_endpoint('POST');

$auth = require_auth();
$userId = (int) $auth['user']['id'];

$in = read_json_body();
$payload = validate_state_payload($in);

if (!isset($in['base_updated_at']) || !is_numeric($in['base_updated_at'])) {
    fail(422, 'invalid_field', 'Campo inválido: base_updated_at.', ['field' => 'base_updated_at']);
}
$baseMs = (int) $in['base_updated_at'];

$pdo = db();
fetch_state_row($userId); // garante que a linha existe antes do bloqueio
$pdo->beginTransaction();
try {
    $row = fetch_state_row($userId, true);
    $currentMs = sql_to_ms((string) $row['updated_at']);

    if ($currentMs > $baseMs) {
        $pdo->rollBack();
        fail(409, 'conflict', 'O servidor tem um estado mais recente (outro dispositivo).', [
            'is_fresh' => state_row_is_fresh($row),
            'player' => format_state_row($row),
            'history' => fetch_recent_history($userId),
        ]);
    }

    // Revalidar o limite de 256 KB após repor campos omitidos por clientes antigos.
    $merged = preserve_challenges($in['state'], (string) $row['state_json']);
    if ($merged !== $in['state']) {
        $in['state'] = $merged;
        $payload = validate_state_payload($in);
    }
    $newMs = write_state($userId, $payload, $currentMs);
    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    throw $e;
}

ok(['updated_at' => $newMs, 'is_fresh' => false]);
