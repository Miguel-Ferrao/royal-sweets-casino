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
 * A revisão tem de coincidir e a gravação não pode recuar o progresso.
 * Em conflito, devolver a versão bloqueada para reconciliação pelo cliente.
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

    if ($currentMs !== $baseMs || progress_regresses($row, $payload)) {
        $pdo->rollBack();
        fail(409, 'conflict', 'A versão ou o progresso da conta mudou.', [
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
    verify_euro_batch($row, $payload, $in);
    $newMs = write_state($userId, $payload, $currentMs);
    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    throw $e;
}

ok(['updated_at' => $newMs, 'is_fresh' => false]);
