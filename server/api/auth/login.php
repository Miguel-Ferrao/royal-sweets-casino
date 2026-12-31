<?php
/**
 * POST /api/auth/login.php
 * Corpo: { "email": "...", "password": "..." }
 * Resposta: { ok, token, user, is_fresh, player, history }
 */

declare(strict_types=1);

require __DIR__ . '/../_bootstrap.php';
init_endpoint('POST');

$in = read_json_body();
$email = strtolower(trim((string) ($in['email'] ?? '')));
$password = (string) ($in['password'] ?? '');

if ($email === '' || $password === '' || strlen($password) > 72) {
    fail(422, 'invalid_credentials', 'Indica o email e a palavra-passe.');
}

$pdo = db();
$stmt = $pdo->prepare('SELECT id, email, username, password_hash FROM users WHERE email = ? LIMIT 1');
$stmt->execute([$email]);
$user = $stmt->fetch();

// Hash fictício para manter o tempo de resposta semelhante quando o email não existe.
$dummy = '$2y$10$usesomesillystringforsalt.u8Wf4XJ8Qx2XnR3o0xk5C3e7e1T6iG';
$valid = password_verify($password, $user ? (string) $user['password_hash'] : $dummy);

if (!$user || !$valid) {
    usleep(400000);
    fail(401, 'invalid_credentials', 'Email ou palavra-passe incorretos.');
}

if (password_needs_rehash((string) $user['password_hash'], PASSWORD_DEFAULT)) {
    $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
        ->execute([password_hash($password, PASSWORD_DEFAULT), $user['id']]);
}

$userId = (int) $user['id'];
$pdo->prepare('DELETE FROM user_sessions WHERE user_id = ? AND expires_at <= UTC_TIMESTAMP()')->execute([$userId]);
$pdo->prepare('UPDATE users SET last_login = UTC_TIMESTAMP() WHERE id = ?')->execute([$userId]);
$token = create_session($userId);

$row = fetch_state_row($userId);

ok([
    'token' => $token,
    'user' => public_user($user),
    'isAdmin' => is_admin_user($user),
    'is_fresh' => state_row_is_fresh($row),
    'player' => format_state_row($row),
    'history' => fetch_recent_history($userId),
]);
