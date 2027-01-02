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

$huge = '1000000000000000000000000.01';
if (money_field($huge, 'coins') !== $huge ||
    money_field('1.1', 'coins') !== '1.10' ||
    money_compare($huge, '1000000000000000000000000.00') <= 0 ||
    money_field(50000, 'bet', '50000.00') !== '50000.00' ||
    money_field(str_repeat('9', 48) . '.99', 'win') !== str_repeat('9', 48) . '.99') {
    throw new RuntimeException('Perda de precisão monetária');
}
$giantState = static function (string $wager) use ($old): array {
    $state = json_decode($old['state_json'], true);
    $state['wallet']['totalWagered'] = $wager;
    return array_replace($old, ['state_json' => json_encode($state)]);
};
if (!progress_regresses($giantState($huge), $giantState('1000000000000000000000000.00'))) {
    throw new RuntimeException('Recuo de um cêntimo não detetado');
}
echo "Precisão decimal PHP OK\n";

$row = ['state_json'=>'{"v":2}', 'coins'=>'1000.00', 'level'=>1, 'xp'=>0];
$batch = static function(string $coins, int $level, int $xp, array $wallet, int $fraction = 0): array {
    $state = ['v'=>2, 'wallet'=>$wallet, 'progression'=>['xpFraction'=>$fraction]];
    return compact('coins','level','xp') + ['state_json'=>json_encode($state)];
};
$buy = $batch('0.00',2,0,['totalSpins'=>1,'totalWagered'=>1000]);
$debit = ['a','bonus_buy',-1000,'sugar-rush-1000',10,100,1];
$moves = [$debit,['x','wager_xp',100000]];
$poor = array_replace($row,['coins'=>'999.99']);
if (!euro_valid_batch($row,$buy,$moves)
    || euro_valid_batch($poor,$buy,[...$moves,['w','win',0.01]])
    || euro_valid_batch($row,$buy,[$debit,$debit])
    || euro_valid_batch($row,$buy,[$debit,['x','wager_xp',50000]])
    || euro_debit(['a','bonus_buy',-1001,'sugar-rush-1000',10.01,100,1],1) !== -1
    || euro_debit(['a','bonus_buy',-1000,'sugar-rush-1000',5,200,1],1) !== -1
    || euro_debit(['a','bet',-12.5,'sweet-bonanza-2500',10,1.25,1],1) !== 1250
    || euro_debit(['a','bet',-50000,'ferrao-hilo',50000,1,250],250) !== 5000000
    || euro_debit(['a','bet',-50000,'ferrao-minas',50000,1,249],249) !== -1
    || euro_debit(['a','bet',-2,'dust-and-lead',2,1,1],1) !== 200
    || euro_debit(['a','bonus_buy',-80,'dust-and-lead',1,80,1],1) !== 8000
    || euro_debit(['a','bonus_buy',-200,'dust-and-lead',1,200,1],1) !== 20000
    || euro_debit(['a','bonus_buy',-400,'dust-and-lead',1,400,1],1) !== 40000
    || euro_debit(['a','bonus_buy',-100,'dust-and-lead',1,100,1],1) !== -1
    || euro_debit(['a','bet',-1.50,'dust-and-lead',1.50,1,1],1) !== 150
    || euro_debit(['a','bonus_buy',-120,'dust-and-lead',1.50,80,1],1) !== 12000
    || euro_debit(['a','bonus_buy',-3000,'dust-and-lead',7.50,400,1],1) !== 300000
    || euro_debit(['a','bonus_buy',-6000,'dust-and-lead',75,80,20],20) !== 600000
    || euro_debit(['a','bet',-75,'dust-and-lead',75,1,15],15) !== -1
    || euro_debit(['a','bonus_buy',-150000,'dust-and-lead',750,200,75],75) !== 15000000
    || euro_debit(['a','bonus_buy',-1200000,'dust-and-lead',15000,80,200],200) !== 120000000
    || euro_debit(['a','bonus_buy',-8000000,'dust-and-lead',20000,400,200],200) !== 800000000
    || euro_debit(['a','bonus_buy',-12000000,'dust-and-lead',30000,400,250],250) !== 1200000000
    || euro_debit(['a','bonus_buy',-16000000,'dust-and-lead',40000,400,250],250) !== 1600000000
    || euro_debit(['a','bet',-30000,'ferrao-minas',30000,1,200],200) !== -1
    || !euro_valid_batch($row,$batch('999.87',1,0,['totalSpins'=>1,'totalWagered'=>0.13],26),
       [['a','bet',-0.13,'sweet-bonanza-2500',0.1,1.25,1],['x','wager_xp',26]])
    || euro_sum('1000000000000000000000000.99','0.01') !== '1000000000000000000000001.00') {
    throw new RuntimeException('Erro de validação de base, custo, saldo ou XP');
}
$time = 10 * 86400000 + 12 * 3600000;
$rescue = [['r','free_refill',250,$time,1]];
$prior = static fn(int $ago, int $count) => array_replace($row, $batch('0.99',1,0,['lastRescueAt'=>$time-$ago,'rescuesToday'=>$count]));
$after = $batch('250.99',1,0,['lastRescueAt'=>$time,'rescuesToday'=>3]);
if (!euro_refill(1, '50.00') || !euro_refill(7, '86.25') || !euro_refill(250, '187500.00')
    || euro_refill(1, '250.00') || !euro_valid_batch($prior(7200000,2),$after,$rescue)
    || euro_valid_batch($prior(7199999,2),$after,$rescue)
    || euro_valid_batch($prior(7200000,3),$batch('250.99',1,0,['lastRescueAt'=>$time,'rescuesToday'=>4]),$rescue)
    || euro_valid_batch(array_replace($prior(7200000,2),['coins'=>'1.00']), array_replace($after,['coins'=>'251.00']),$rescue)) {
    throw new RuntimeException('Resgate inválido');
}
echo "Validação de movimentos e resgate OK\n";
