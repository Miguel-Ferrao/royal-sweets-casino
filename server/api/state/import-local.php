<?php
/**
 * POST /api/state/import-local.php  (Authorization: Bearer <token>)
 *
 * Primeira importação do progresso guardado no localStorage do dispositivo.
 * Só é aceite se a conta na cloud ainda estiver "fresca" (nunca sincronizada);
 * caso contrário devolve 409 e NÃO altera nada (evita apagar progresso já existente).
 *
 * Corpo: igual a save.php (sem base_updated_at).
 */

declare(strict_types=1);

require __DIR__ . '/../_bootstrap.php';
init_endpoint('POST');

$auth = require_auth();
$userId = (int) $auth['user']['id'];

$in = read_json_body();
$payload = validate_state_payload($in);

$pdo = db();
fetch_state_row($userId);
$pdo->beginTransaction();
try {
    $row = fetch_state_row($userId, true);

    if (!state_row_is_fresh($row)) {
        $pdo->rollBack();
        fail(409, 'not_fresh', 'A conta já tem progresso na cloud; importação recusada.', [
            'is_fresh' => false,
            'player' => format_state_row($row),
            'history' => fetch_recent_history($userId),
        ]);
    }

    verify_euro_batch($row, $payload, $in);
    $newMs = write_state($userId, $payload, sql_to_ms((string) $row['updated_at']));
    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    throw $e;
}

ok(['imported' => true, 'updated_at' => $newMs, 'is_fresh' => false]);
