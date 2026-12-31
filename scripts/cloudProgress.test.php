<?php
declare(strict_types=1);

require __DIR__ . '/../server/api/_bootstrap.php';

function snapshot(int $level, int $xp, int $totalXp, int $totalSpins, float $totalWagered): array
{
    $state = ['wallet' => compact('totalSpins', 'totalWagered'), 'progression' => compact('totalXp')];
    return compact('level', 'xp') + ['state_json' => json_encode($state)];
}

$old = snapshot(202, 12, 100, 400, 854.35);
foreach ([
    [snapshot(185, 8000, 300, 410, 999), true],
    [snapshot(203, 0, 0, 401, 870), false],
    [snapshot(202, 11, 100, 405, 854.35), true],
    [snapshot(202, 12, 100, 399, 900), true],
    [snapshot(202, 12, 100, 400, 854.34), true],
    [snapshot(202, 12, 0, 401, 900), false],
    [snapshot(202, 12, 9999999999, 400, 854.35), false],
    [$old + ['coins' => 0, 'diamonds' => 0], false],
] as [$new, $expected]) {
    if (progress_regresses($old, $new) !== $expected) {
        throw new RuntimeException('Falha ao comparar ' . json_encode($new));
    }
}
if (state_row_is_fresh(['level' => 201, 'xp' => 0, 'state_json' => '{}'])) {
    throw new RuntimeException('Nível administrativo confundido com uma conta nova');
}
$adminCfg = ['ADMIN_EMAILS' => ['djmigasf@gmail.com'], 'ADMIN_USER_IDS' => [42]];
if (!is_admin_user(['id' => 1, 'email' => 'DJMIGASF@GMAIL.COM'], $adminCfg)) {
    throw new RuntimeException('Email admin deve ser reconhecido sem distinção de maiúsculas');
}
if (!is_admin_user(['id' => 42, 'email' => 'outro@example.com'], $adminCfg)) {
    throw new RuntimeException('ID admin deve ser reconhecido');
}
if (is_admin_user(['id' => 7, 'email' => 'jogador@example.com'], $adminCfg)) {
    throw new RuntimeException('Utilizador normal não pode ser admin');
}
echo "Proteção de progresso PHP OK\n";
