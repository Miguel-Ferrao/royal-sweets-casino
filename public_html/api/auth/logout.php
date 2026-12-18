<?php
/**
 * POST /api/auth/logout.php  (Authorization: Bearer <token>)
 * Termina apenas a sessão deste dispositivo.
 */

declare(strict_types=1);

require __DIR__ . '/../_bootstrap.php';
init_endpoint('POST');

$token = bearer_token();
if ($token !== null) {
    db()->prepare('DELETE FROM user_sessions WHERE token = ?')->execute([token_hash($token)]);
}

ok(['logged_out' => true]);
