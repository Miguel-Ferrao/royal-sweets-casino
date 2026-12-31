<?php
/**
 * POST /api/auth/register.php
 * Corpo: { "email": "...", "username": "...", "password": "..." }
 */

declare(strict_types=1);

require __DIR__ . '/../_bootstrap.php';
init_endpoint('POST');

$in = read_json_body();
$email = strtolower(trim((string) ($in['email'] ?? '')));
$username = trim((string) ($in['username'] ?? ''));
$password = (string) ($in['password'] ?? '');

if ($email === '' || strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fail(422, 'invalid_email', 'Email inválido.', ['field' => 'email']);
}
if (!preg_match('/^[\p{L}\p{N}_.\- ]{3,32}$/u', $username)) {
    fail(422, 'invalid_username', 'O nome de utilizador deve ter 3–32 caracteres (letras, números, espaços, _ . -).', ['field' => 'username']);
}
if (strlen($password) < 8 || strlen($password) > 72) {
    fail(422, 'invalid_password', 'A palavra-passe deve ter entre 8 e 72 caracteres.', ['field' => 'password']);
}

$pdo = db();
$exists = $pdo->prepare('SELECT 1 FROM users WHERE email = ? LIMIT 1');
$exists->execute([$email]);
if ($exists->fetchColumn()) {
    fail(409, 'email_taken', 'Já existe uma conta com este email.', ['field' => 'email']);
}

$hash = password_hash($password, PASSWORD_DEFAULT);

try {
    $pdo->beginTransaction();
    $pdo->prepare('INSERT INTO users (email, username, password_hash, last_login) VALUES (?, ?, ?, UTC_TIMESTAMP())')
        ->execute([$email, $username, $hash]);
    $userId = (int) $pdo->lastInsertId();
    default_player_state_row($userId);
    $token = create_session($userId);
    $pdo->commit();
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if ((string) $e->getCode() === '23000') {
        fail(409, 'email_taken', 'Já existe uma conta com este email.', ['field' => 'email']);
    }
    throw $e;
}

$row = fetch_state_row($userId);

$newUser = ['id' => $userId, 'email' => $email, 'username' => $username];

ok([
    'token' => $token,
    'user' => public_user($newUser),
    'isAdmin' => is_admin_user($newUser),
    'is_fresh' => state_row_is_fresh($row),
    'player' => format_state_row($row),
    'history' => [],
]);
