<?php
/**
 * GET /api/state/get.php  (Authorization: Bearer <token>)
 * Devolve o estado do jogador + histórico recente de prémios.
 */

declare(strict_types=1);

require __DIR__ . '/../_bootstrap.php';
init_endpoint('GET');

$auth = require_auth();
$userId = (int) $auth['user']['id'];
$row = fetch_state_row($userId);

ok([
    'user' => public_user($auth['user']),
    'isAdmin' => is_admin_user($auth['user']),
    'is_fresh' => state_row_is_fresh($row),
    'player' => format_state_row($row),
    'history' => fetch_recent_history($userId),
]);
