<?php
/**
 * Royal Sweets Casino Social — utilitários partilhados da API (PHP 8+, PDO, sem Composer).
 * Este ficheiro NÃO é acessível via web (bloqueado pelo .htaccess da pasta api/).
 */

declare(strict_types=1);

date_default_timezone_set('UTC');
mb_internal_encoding('UTF-8');

const VIP_TIERS = [
    'bronze',
    'prata',
    'ouro',
    'platina',
    'diamante',
    'elite',
    'royal',
    'imperial',
    'soberano', 'mitico', 'celestial', 'lenda',
];
const MAX_STATE_BYTES = 262144; // 256 KB
const MAX_WINS_PER_REQUEST = 200;
const HISTORY_RETURN_LIMIT = 120;
/**
 * Teto técnico de moedas aceite no sync (saldo, apostas e prémios): 1e30 cobre T, Qa, Qi e Sx
 * com margem e cabe em DECIMAL(38,2) (36 dígitos inteiros). Só NaN/Infinity/negativos são rejeitados.
 */
const COIN_CEILING = 1.0e30;
/** Acima deste valor as colunas antigas DECIMAL(18,2) rebentam (out of range). */
const LEGACY_DECIMAL_MAX = 9.99e15;

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------
function cfg(): array
{
    static $config = null;
    if ($config === null) {
        $file = __DIR__ . '/config.php';
        if (!is_file($file)) {
            fail(500, 'server_not_configured', 'API não configurada: cria o ficheiro api/config.php a partir de config.example.php.');
        }
        $loaded = require $file;
        if (!is_array($loaded)) {
            fail(500, 'server_not_configured', 'config.php inválido.');
        }
        // Antigos config.php fixavam MAX_COINS (1e12, 1e14 = 100T, 9e15...) e bloqueavam o sync
        // de saldos legítimos ("Valor fora dos limites: coins"). O valor configurado é
        // ignorado: o teto é sempre o técnico (COIN_CEILING), que cabe nas colunas DECIMAL(38,2).
        $loaded['MAX_COINS'] = COIN_CEILING;
        $config = $loaded + [
            'ALLOWED_ORIGINS' => [],
            'SESSION_TTL_DAYS' => 30,
            'MAX_DIAMONDS' => 100000000,
            'MAX_LEVEL' => 1000,
            'ADMIN_EMAILS' => ['djmigasf@gmail.com'],
            'ADMIN_USER_IDS' => [],
            'DEBUG' => false,
        ];
    }
    return $config;
}

// ---------------------------------------------------------------------------
// Respostas JSON + CORS
// ---------------------------------------------------------------------------
function send_cors_headers(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '') {
        $allowed = [];
        $file = __DIR__ . '/config.php';
        if (is_file($file)) {
            $c = cfg();
            $allowed = is_array($c['ALLOWED_ORIGINS']) ? $c['ALLOWED_ORIGINS'] : [];
        }
        if (in_array('*', $allowed, true) || in_array($origin, $allowed, true)) {
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Vary: Origin');
            header('Access-Control-Allow-Headers: Authorization, Content-Type, X-Auth-Token');
            header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
            header('Access-Control-Max-Age: 86400');
        }
    }
}

function json_out(int $status, array $data): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function fail(int $status, string $code, string $message, array $extra = []): never
{
    json_out($status, ['ok' => false, 'error' => $code, 'message' => $message] + $extra);
}

function ok(array $data = []): never
{
    json_out(200, ['ok' => true] + $data);
}

/** Inicializa um endpoint: CORS, preflight OPTIONS e método HTTP permitido. */
function init_endpoint(string $method): void
{
    set_exception_handler(static function (Throwable $e): void {
        error_log('[royal-sweets-api] ' . get_class($e) . ': ' . $e->getMessage());
        $debug = false;
        try {
            $debug = (bool) (cfg()['DEBUG'] ?? false);
        } catch (Throwable) {
        }
        json_out(500, [
            'ok' => false,
            'error' => 'server_error',
            'message' => $debug ? $e->getMessage() : 'Erro interno do servidor.',
        ]);
    });

    send_cors_headers();

    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== $method) {
        header('Allow: ' . $method . ', OPTIONS');
        fail(405, 'method_not_allowed', 'Método não permitido.');
    }
}

function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') {
        return [];
    }
    if (strlen($raw) > MAX_STATE_BYTES * 2) {
        fail(413, 'payload_too_large', 'Pedido demasiado grande.');
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        fail(400, 'invalid_json', 'Corpo do pedido inválido (JSON esperado).');
    }
    return $data;
}

// ---------------------------------------------------------------------------
// Base de dados
// ---------------------------------------------------------------------------
function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $c = cfg();
        $dsn = sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', $c['DB_HOST'], $c['DB_NAME']);
        try {
            $pdo = new PDO($dsn, (string) $c['DB_USER'], (string) $c['DB_PASS'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
        } catch (PDOException $e) {
            error_log('[royal-sweets-api] DB connect failed: ' . $e->getMessage());
            fail(503, 'db_unavailable', 'Base de dados indisponível.');
        }
        $pdo->exec("SET time_zone = '+00:00'");
    }
    return $pdo;
}

// ---------------------------------------------------------------------------
// Tempo (milissegundos UTC)
// ---------------------------------------------------------------------------
function now_ms(): int
{
    return (int) round(microtime(true) * 1000);
}

function ms_to_sql(int $ms): string
{
    $sec = intdiv($ms, 1000);
    return gmdate('Y-m-d H:i:s', $sec) . '.' . sprintf('%03d', $ms % 1000);
}

function sql_to_ms(string $sql): int
{
    $dt = DateTimeImmutable::createFromFormat('Y-m-d H:i:s.u', strlen($sql) > 19 ? $sql : $sql . '.000', new DateTimeZone('UTC'));
    if ($dt === false) {
        $dt = new DateTimeImmutable($sql, new DateTimeZone('UTC'));
    }
    return (int) $dt->format('U') * 1000 + intdiv((int) $dt->format('u'), 1000);
}

// ---------------------------------------------------------------------------
// Autenticação (Bearer Token guardado em user_sessions; na BD fica o SHA-256)
// ---------------------------------------------------------------------------
function token_hash(string $token): string
{
    return hash('sha256', $token);
}

function bearer_token(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? null;

    if ($header === null && function_exists('getallheaders')) {
        foreach (getallheaders() as $name => $value) {
            if (strcasecmp((string) $name, 'Authorization') === 0) {
                $header = (string) $value;
                break;
            }
        }
    }
    if (is_string($header) && preg_match('/^Bearer\s+([A-Fa-f0-9]{64})$/', trim($header), $m)) {
        return strtolower($m[1]);
    }
    // Fallback para alojamentos que removem o cabeçalho Authorization.
    $alt = $_SERVER['HTTP_X_AUTH_TOKEN'] ?? null;
    if (is_string($alt) && preg_match('/^[A-Fa-f0-9]{64}$/', trim($alt))) {
        return strtolower(trim($alt));
    }
    return null;
}

function create_session(int $userId): string
{
    $token = bin2hex(random_bytes(32));
    $ttl = max(1, (int) cfg()['SESSION_TTL_DAYS']);
    $stmt = db()->prepare(
        'INSERT INTO user_sessions (user_id, token, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY))'
    );
    $stmt->execute([$userId, token_hash($token), $ttl]);
    return $token;
}

/** Devolve ['user' => linha de users, 'token_hash' => string] ou termina com 401. */
function require_auth(): array
{
    $token = bearer_token();
    if ($token === null) {
        fail(401, 'unauthorized', 'Sessão em falta. Inicia sessão novamente.');
    }
    $hash = token_hash($token);
    $stmt = db()->prepare(
        'SELECT u.id, u.email, u.username, u.created_at, u.last_login
           FROM user_sessions s
           JOIN users u ON u.id = s.user_id
          WHERE s.token = ? AND s.expires_at > UTC_TIMESTAMP()
          LIMIT 1'
    );
    $stmt->execute([$hash]);
    $user = $stmt->fetch();
    if (!$user) {
        fail(401, 'unauthorized', 'Sessão expirada ou inválida. Inicia sessão novamente.');
    }
    // Sessão deslizante: renova a validade.
    $ttl = max(1, (int) cfg()['SESSION_TTL_DAYS']);
    db()->prepare('UPDATE user_sessions SET expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY) WHERE token = ?')
        ->execute([$ttl, $hash]);

    return ['user' => $user, 'token_hash' => $hash];
}

function is_admin_user(array $user, ?array $config = null): bool
{
    $c = $config ?? cfg();
    $userId = isset($user['id']) && is_numeric($user['id']) ? (int) $user['id'] : 0;
    $email = strtolower(trim((string) ($user['email'] ?? '')));

    $adminIds = is_array($c['ADMIN_USER_IDS'] ?? null) ? $c['ADMIN_USER_IDS'] : [];
    foreach ($adminIds as $aid) {
        if (is_int($aid) || (is_string($aid) && ctype_digit(trim($aid)))) {
            if ($userId > 0 && $userId === (int) $aid) {
                return true;
            }
        }
    }

    $adminEmails = is_array($c['ADMIN_EMAILS'] ?? null) ? $c['ADMIN_EMAILS'] : [];
    if ($email !== '') {
        foreach ($adminEmails as $ae) {
            if (is_string($ae) && $email === strtolower(trim($ae))) {
                return true;
            }
        }
    }

    return false;
}

/** Exige sessão autenticada com privilégios de administrador (403 caso contrário). */
function require_admin(): array
{
    $auth = require_auth();
    if (!is_admin_user($auth['user'])) {
        fail(403, 'forbidden', 'Acesso reservado a administradores.');
    }
    return $auth;
}

function public_user(array $user): array
{
    return [
        'id' => (int) $user['id'],
        'email' => (string) $user['email'],
        'username' => (string) $user['username'],
        'isAdmin' => is_admin_user($user),
    ];
}

// ---------------------------------------------------------------------------
// Estado do jogador
// ---------------------------------------------------------------------------
function default_player_state_row(int $userId): void
{
    $stmt = db()->prepare(
        "INSERT IGNORE INTO player_state (user_id, coins, diamonds, level, xp, vip_tier, state_json, updated_at)
         VALUES (?, 10000.00, 25, 1, 0, 'bronze', '{}', ?)"
    );
    $stmt->execute([$userId, ms_to_sql(now_ms())]);
}

function state_row_is_fresh(array $row): bool
{
    // Uma promoção administrativa pode existir antes do primeiro snapshot JSON.
    if ((int) $row['level'] > 1 || (int) $row['xp'] > 0) {
        return false;
    }
    $json = trim((string) $row['state_json']);
    if ($json === '' || $json === '{}' || $json === '[]') {
        return true;
    }
    $decoded = json_decode($json, true);
    return is_array($decoded) && count($decoded) === 0;
}

function format_state_row(array $row): array
{
    $decoded = json_decode((string) $row['state_json'], true);
    return [
        'coins' => (float) $row['coins'],
        'diamonds' => (int) $row['diamonds'],
        'level' => (int) $row['level'],
        'xp' => (int) $row['xp'],
        'vip_tier' => (string) $row['vip_tier'],
        'state' => is_array($decoded) && count($decoded) > 0 ? $decoded : new stdClass(),
        'updated_at' => sql_to_ms((string) $row['updated_at']),
    ];
}

function fetch_state_row(int $userId, bool $forUpdate = false): array
{
    $sql = 'SELECT coins, diamonds, level, xp, vip_tier, state_json, updated_at FROM player_state WHERE user_id = ? LIMIT 1'
        . ($forUpdate ? ' FOR UPDATE' : '');
    $stmt = db()->prepare($sql);
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    if (!$row) {
        default_player_state_row($userId);
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
    }
    return $row;
}

function fetch_recent_history(int $userId, int $limit = HISTORY_RETURN_LIMIT): array
{
    $limit = max(1, min(500, $limit));
    $stmt = db()->prepare(
        'SELECT tx_id, game_id, bet, win, multiplier, created_at
           FROM win_history WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ' . $limit
    );
    $stmt->execute([$userId]);
    $out = [];
    foreach ($stmt->fetchAll() as $r) {
        $out[] = [
            'tx_id' => (string) $r['tx_id'],
            'game_id' => (string) $r['game_id'],
            'bet' => (float) $r['bet'],
            'win' => (float) $r['win'],
            'multiplier' => (float) $r['multiplier'],
            'created_at' => sql_to_ms((string) $r['created_at']),
        ];
    }
    return $out;
}

// ---------------------------------------------------------------------------
// Validação do payload de estado (save + import-local)
// ---------------------------------------------------------------------------
function num_field(array $in, string $key, float $min, float $max, bool $integer): float|int
{
    if (!array_key_exists($key, $in) || !(is_int($in[$key]) || is_float($in[$key]) || (is_string($in[$key]) && is_numeric($in[$key])))) {
        fail(422, 'invalid_field', "Campo inválido: {$key}.", ['field' => $key]);
    }
    $v = (float) $in[$key];
    if (!is_finite($v) || $v < $min || $v > $max) {
        fail(422, 'out_of_range', "Valor fora dos limites: {$key}.", ['field' => $key]);
    }
    return $integer ? (int) floor($v) : round($v, 2);
}

/** Um cliente anterior a Desafios pode gravar a carteira sem conhecer estes campos. */
function preserve_challenges(array $state, string $previousJson): array
{
    $keys = ['tournamentState', 'tournamentHistory', 'mechanicHunts'];
    $progression = $state['progression'] ?? [];
    if (!is_array($progression)) {
        return $state;
    }
    $missing = array_diff($keys, array_keys($progression));
    if ($missing) {
        $previous = json_decode($previousJson, true)['progression'] ?? [];
        foreach ($missing as $key) {
            if (isset($previous[$key]) && is_array($previous[$key])) {
                $state['progression'][$key] = $previous[$key];
            }
        }
    }
    return $state;
}

/**
 * Defesa contra clientes desatualizados, mesmo com a revisão atual.
 * Espelha compareProgress. O limite inferior é apenas para comparar estados
 * antigos e nunca altera o XP, o nível ou o VIP gravado.
 */
function progress_regresses(array $row, array $payload): bool
{
    foreach (['level', 'xp'] as $key) {
        if ((int) $row[$key] !== $payload[$key]) {
            return $payload[$key] < (int) $row[$key];
        }
    }
    $old = json_decode((string) $row['state_json'], true);
    $new = json_decode($payload['state_json'], true);
    $oldXp = (int) ($old['progression']['totalXp'] ?? 0);
    $newXp = (int) ($new['progression']['totalXp'] ?? 0);
    if ($oldXp !== $newXp) {
        // Mesma curva de leitura de cumulativeXpForLevel em progressionConfig.ts.
        $floor = $payload['xp'];
        $initial = [1 => 600, 2 => 1100, 3 => 1800, 4 => 2900];
        for ($level = 1; $level < $payload['level']; $level++) {
            $floor += $initial[$level] ?? (int) floor(140 * pow($level, 2.25));
        }
        if (max($oldXp, $newXp) > $floor) {
            return $newXp < $oldXp;
        }
    }
    foreach (['totalSpins', 'totalWagered'] as $key) {
        $before = (float) ($old['wallet'][$key] ?? 0);
        $after = (float) ($new['wallet'][$key] ?? 0);
        if ($before !== $after) {
            return $after < $before;
        }
    }
    return false;
}

/** Valida e normaliza o estado enviado pelo cliente. */
function validate_state_payload(array $in): array
{
    $c = cfg();
    $coins = num_field($in, 'coins', 0, (float) $c['MAX_COINS'], false);
    $diamonds = num_field($in, 'diamonds', 0, (float) $c['MAX_DIAMONDS'], true);
    $level = num_field($in, 'level', 1, (float) $c['MAX_LEVEL'], true);
    $xp = num_field($in, 'xp', 0, 1.0e15, true);

    $vip = $in['vip_tier'] ?? null;
    if (!is_string($vip) || !in_array($vip, VIP_TIERS, true)) {
        fail(422, 'invalid_field', 'Campo inválido: vip_tier.', ['field' => 'vip_tier']);
    }

    $state = $in['state'] ?? null;
    if (!is_array($state) || count($state) === 0) {
        fail(422, 'invalid_field', 'Campo inválido: state.', ['field' => 'state']);
    }
    $stateJson = json_encode($state, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
    if ($stateJson === false || strlen($stateJson) > MAX_STATE_BYTES) {
        fail(413, 'state_too_large', 'Estado demasiado grande.');
    }

    $winsIn = $in['wins'] ?? [];
    if (!is_array($winsIn) || count($winsIn) > MAX_WINS_PER_REQUEST) {
        fail(422, 'invalid_field', 'Campo inválido: wins.', ['field' => 'wins']);
    }
    $wins = [];
    foreach ($winsIn as $w) {
        if (!is_array($w)) {
            continue;
        }
        $txId = isset($w['tx_id']) && is_string($w['tx_id']) ? substr($w['tx_id'], 0, 64) : '';
        $gameId = isset($w['game_id']) && is_string($w['game_id']) ? substr($w['game_id'], 0, 64) : '';
        if ($txId === '' || $gameId === '' || !preg_match('/^[A-Za-z0-9_\-.]+$/', $txId)) {
            continue;
        }
        $bet = isset($w['bet']) && is_numeric($w['bet']) ? max(0.0, min(COIN_CEILING, (float) $w['bet'])) : 0.0;
        $win = isset($w['win']) && is_numeric($w['win']) ? max(0.0, min(COIN_CEILING, (float) $w['win'])) : 0.0;
        if (!is_finite($bet) || !is_finite($win)) {
            continue;
        }
        $mult = isset($w['multiplier']) && is_numeric($w['multiplier']) ? max(0.0, min(1.0e9, (float) $w['multiplier'])) : 0.0;
        $ts = isset($w['ts']) && is_numeric($w['ts']) ? (int) $w['ts'] : now_ms();
        $ts = max(0, min($ts, now_ms() + 60000));
        $wins[] = [
            'tx_id' => $txId,
            'game_id' => $gameId,
            'bet' => round($bet, 2),
            'win' => round($win, 2),
            'multiplier' => round($mult, 2),
            'ts' => $ts,
        ];
    }

    $largest = $coins;
    foreach ($wins as $w) {
        $largest = max($largest, $w['bet'], $w['win']);
    }
    if ($largest > LEGACY_DECIMAL_MAX) {
        ensure_money_columns();
    }

    return [
        'coins' => $coins,
        'diamonds' => $diamonds,
        'level' => $level,
        'xp' => $xp,
        'vip_tier' => $vip,
        'state_json' => $stateJson,
        'wins' => $wins,
    ];
}

/**
 * Valor monetário como string decimal exata para o MySQL. Um float passado diretamente ao PDO é
 * convertido com `precision` (14 dígitos) e perdia dígitos em saldos de triliões ou mais.
 */
function money_sql(float $v): string
{
    return number_format($v, 2, '.', '');
}

/**
 * Migração automática das colunas monetárias de DECIMAL(18,2) para DECIMAL(38,2), feita uma vez
 * quando chega o primeiro valor que não cabe no esquema antigo. Corre fora de transações
 * (ALTER TABLE faz commit implícito). Os dados existentes são preservados.
 */
function ensure_money_columns(): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $pdo = db();
    if ($pdo->inTransaction()) {
        return;
    }
    try {
        $stmt = $pdo->prepare(
            "SELECT TABLE_NAME, COLUMN_NAME, NUMERIC_PRECISION
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND (
                    (TABLE_NAME = 'player_state' AND COLUMN_NAME = 'coins')
                    OR (TABLE_NAME = 'win_history' AND COLUMN_NAME IN ('bet', 'win'))
                )"
        );
        $stmt->execute();
        $precisions = [];
        foreach ($stmt->fetchAll() as $col) {
            $precisions[$col['TABLE_NAME'] . '.' . $col['COLUMN_NAME']] = (int) $col['NUMERIC_PRECISION'];
        }
        $needsPlayer = ($precisions['player_state.coins'] ?? 0) < 38;
        $needsHistory = ($precisions['win_history.bet'] ?? 0) < 38 || ($precisions['win_history.win'] ?? 0) < 38;
        if ($needsPlayer) {
            $pdo->exec("ALTER TABLE `player_state` MODIFY `coins` DECIMAL(38,2) NOT NULL DEFAULT 10000.00");
        }
        if ($needsHistory) {
            $pdo->exec("ALTER TABLE `win_history` MODIFY `bet` DECIMAL(38,2) NOT NULL DEFAULT 0.00, MODIFY `win` DECIMAL(38,2) NOT NULL DEFAULT 0.00, MODIFY `multiplier` DECIMAL(20,2) NOT NULL DEFAULT 0.00");
        }
        $checked = true;
    } catch (PDOException $e) {
        error_log('[royal-sweets-api] money column migration failed: ' . $e->getMessage());
        fail(500, 'db_schema_outdated', 'A base de dados ainda usa DECIMAL(18,2) e não suporta saldos acima de ~10Qa. Executa o ALTER TABLE de server/schema.sql.');
    }
}

function insert_wins(int $userId, array $wins): void
{
    if (!$wins) {
        return;
    }
    $stmt = db()->prepare(
        'INSERT IGNORE INTO win_history (user_id, tx_id, game_id, bet, win, multiplier, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($wins as $w) {
        $stmt->execute([$userId, $w['tx_id'], $w['game_id'], money_sql($w['bet']), money_sql($w['win']), money_sql($w['multiplier']), ms_to_sql($w['ts'])]);
    }
}

/** Grava o estado validado (dentro de transação já aberta) e devolve o novo updated_at (ms). */
function write_state(int $userId, array $p, int $previousMs): int
{
    $newMs = max(now_ms(), $previousMs + 1);
    $stmt = db()->prepare(
        'UPDATE player_state
            SET coins = ?, diamonds = ?, level = ?, xp = ?, vip_tier = ?, state_json = ?, updated_at = ?
          WHERE user_id = ?'
    );
    $stmt->execute([money_sql((float) $p['coins']), $p['diamonds'], $p['level'], $p['xp'], $p['vip_tier'], $p['state_json'], ms_to_sql($newMs), $userId]);
    insert_wins($userId, $p['wins']);
    return $newMs;
}
