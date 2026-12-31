<?php
/**
 * GET /api/auth/me.php  (Authorization: Bearer <token>)
 * Valida a sessão e devolve utilizador + metadados leves do estado (sem o JSON completo).
 */

declare(strict_types=1);

require __DIR__ . '/../_bootstrap.php';
init_endpoint('GET');

$auth = require_auth();
$user = $auth['user'];
$row = fetch_state_row((int) $user['id']);

ok([
    'user' => public_user($user),
    'isAdmin' => is_admin_user($user),
    'is_fresh' => state_row_is_fresh($row),
    'updated_at' => sql_to_ms((string) $row['updated_at']),
]);
