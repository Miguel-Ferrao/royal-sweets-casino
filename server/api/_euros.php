<?php
declare(strict_types=1);

// [first level, base stake in euros, XP to next level]. Mirrors progressionConfig.ts.
const EURO_BANDS = [
    [1,10,500], [5,20,1500], [10,25,3000], [15,50,6000],
    [20,100,12000], [30,200,25000], [40,250,40000], [50,500,100000],
    [75,1000,250000], [100,2500,750000], [125,5000,1750000],
    [150,10000,4000000], [200,25000,12500000], [250,50000,25000000],
];

// Multipliers in hundredths, grouped by game and debit type.
const EURO_PRICES = [
    'sweet-bonanza-2500' => [[100,125],[10000,50000]],
    'sugar-rush-1000' => [[100],[10000,50000]],
    '5-lions-megaways' => [[100,125],[10000]],
    'le-bandit' => [[100,267],[3801,8536,20952,443300]],
    'zeus-vs-hades' => [[100],[7500,15000,30000]],
    'power-of-merlin-megaways' => [[100],[15000]],
    'rip-city' => [[100,300,2000,5000],[11000,20000]],
    'hand-of-anubis' => [[100],[12900,20000]],
    'ferrao-forge' => [[100],[10000]],
    'ferrao-canyon' => [[100,125],[10000]],
    'sticky-diamonds' => [[100],[]],
    'dust-and-lead' => [[100],[8000,20000,40000]],
    'ferrao-minas' => [[100],[]],
    'ferrao-hilo' => [[100],[]],
];

// VIP multipliers as percentages, in ascending order of unlock level.
const EURO_VIP = [1=>100, 7=>115, 13=>135, 21=>160, 33=>190, 51=>225,
    75=>275, 100=>350, 125=>500, 150=>800, 200=>1500, 250=>2500];

function euro_refill(int $level, string $credit): bool
{
    $percent = 100;
    foreach (EURO_VIP as $first => $rate) {
        if ($level < $first) break;
        $percent = $rate;
    }
    $base = max(50, intdiv(euro_band($level)[1], 10)) * $percent;
    return in_array(euro_cents($credit, 18750000), [$base, intdiv($base * 3, 2)], true);
}

function euro_band(int $level): array
{
    $result = EURO_BANDS[0];
    foreach (EURO_BANDS as $band) {
        if ($level < $band[0]) break;
        $result = $band;
    }
    return $result;
}

function euro_total(int $level, int $xp): int
{
    foreach (EURO_BANDS as $i => [$first, , $cost]) {
        if ($first >= $level) break;
        $xp += (min($level, EURO_BANDS[$i+1][0] ?? $level) - $first) * $cost;
    }
    return $xp;
}

// Add nonnegative canonical decimals as strings. No BCMath dependency on cPanel.
function euro_sum(string $a, string $b): string
{
    $a = strrev(str_replace('.', '', $a));
    $b = strrev(str_replace('.', '', $b));
    $sum = '';
    $carry = 0;
    for ($i = 0; $i < max(strlen($a), strlen($b)) || $carry; $i++) {
        $v = (int)($a[$i] ?? 0) + (int)($b[$i] ?? 0) + $carry;
        $sum = ($v % 10) . $sum;
        $carry = intdiv($v, 10);
    }
    return substr($sum, 0, -2) . '.' . substr($sum, -2);
}

function euro_cents(mixed $value, int $max): int
{
    if (!is_scalar($value) || !preg_match('/^\d{1,10}(?:\.\d{1,2})?$/D', (string)$value)) return -1;
    $parts = explode('.', (string)$value);
    $n = (int)$parts[0] * 100 + (int)str_pad($parts[1] ?? '', 2, '0');
    return $n <= $max ? $n : -1;
}

function euro_debit(array $move, int $level): int
{
    [, $kind, $signed, $game, $base, $factor, $atLevel] = $move + array_fill(0, 7, null);
    if ($level !== $atLevel || !is_string($game) || !str_starts_with((string)$signed, '-')) return -1;
    $stake = euro_cents($base, euro_band($level)[1] * 100);
    $price = euro_cents($factor, 443300);
    if ($stake < 10 || !in_array($price, EURO_PRICES[$game][$kind === 'bonus_buy' ? 1 : 0] ?? [], true)) return -1;
    $cost = intdiv($stake * $price + 50, 100);
    return $cost === euro_cents(substr((string)$signed, 1), 22165000000) ? $cost : -1;
}

// Replay in order under SELECT FOR UPDATE. A later win or a new level cannot
// finance a previous debit. Credits and outcomes are still client-simulated.
function euro_valid_batch(array $row, array $payload, array $moves): bool
{
    $old = json_decode($row['state_json'], true);
    $new = json_decode($payload['state_json'], true);
    if (($new['v'] ?? null) !== 2 || (!empty($old) && ($old['v'] ?? null) !== 2)) return false;
    $w = $old['wallet'] ?? [];
    $next = $new['wallet'] ?? [];
    $level = (int)$row['level'];
    $xp = (int)$row['xp'] * 200 + ($old['progression']['xpFraction'] ?? 0);
    $spins = $w['totalSpins'] ?? 0;
    $wagered = money_field($w['totalWagered'] ?? 0, 'totalWagered');
    $last = $w['lastRescueAt'] ?? null;
    $count = $w['rescuesToday'] ?? 0;
    $refill = $w['lastRefillAt'] ?? null;
    $available = money_field($row['coins'], 'coins');
    $spent = '0.00';
    $expected = 0;
    $battleXp = euro_cents($w['battles']['active']['cost'] ?? 0, 22165000000);
    $seen = [];
    foreach ($moves as $m) {
        if (!is_array($m) || !is_string($m[1] ?? null) || !is_string($m[0] ?? null) || isset($seen[$m[0]]) || !is_scalar($m[2] ?? null)) return false;
        $seen[$m[0]] = true;
        [, $kind, $amount] = $m;
        if (in_array($kind, ['wager_xp','battle_xp','challenge_xp'], true)) {
            if (!is_int($amount) || $amount <= 0) return false;
            if ($kind === 'wager_xp') {
                if (!in_array($amount, [$expected,2*$expected,3*$expected,5*$expected], true)) return false;
                $expected = 0;
            } elseif ($kind === 'battle_xp') {
                if ($battleXp !== $amount) return false;
                $battleXp = 0;
            } elseif (!in_array($amount, [20000,50000,100000,200000], true)) return false;
            $xp += $amount;
            while ($xp >= ($need = euro_band($level)[2] * 200)) {
                $xp -= $need;
                $level++;
            }
            continue;
        }
        $debit = $kind === 'bet' || $kind === 'bonus_buy';
        if ($debit || $kind === 'vault_deposit') {
            if (!str_starts_with((string)$amount, '-')) return false;
            $cost = money_field(substr((string)$amount, 1), 'amount');
            if ($debit) {
                $paid = euro_debit($m, $level);
                if ($paid < 0) return false;
                if ($expected !== 0) return false;
                if ($kind === 'bonus_buy' && str_ends_with($m[0], '-open')) {
                    $battleXp = $paid;
                } else {
                    $expected = $paid * ($kind === 'bet' ? 2 : 1);
                }
                $spins++;
                $wagered = euro_sum($wagered, $cost);
            }
            $spent = euro_sum($spent, $cost);
            if (money_compare($spent, $available) > 0) return false;
            continue;
        }
        if (!in_array($kind, ['win','reward','level_up','free_refill','rakeback_claim','vault_withdraw'], true)) return false;
        $credit = money_field($amount, 'credit');
        if ($kind === 'free_refill') {
            $time = $m[3] ?? null;
            if (!is_int($time) || $time < 0 || $time > now_ms() + 60000) return false;
            $low = money_compare($available, euro_sum($spent, '1.00')) < 0;
            if ($low !== (($m[4] ?? null) === 1)) return false;
            if ($low) {
                if ($credit !== '250.00' || ($last !== null && $time - $last < 7200000)) return false;
                if ($last === null || intdiv($last,86400000) !== intdiv($time,86400000)) $count = 0;
                if (++$count > 3) return false;
                $last = $time;
            } else {
                if (!euro_refill($level, $credit) || ($refill !== null && $time - $refill < 7200000)) return false;
                $refill = $time;
            }
        }
        $available = euro_sum($available, $credit);
    }
    return $expected === 0 && $level === $payload['level'] && $xp === $payload['xp'] * 200 + ($new['progression']['xpFraction'] ?? 0)
        && $spins === ($next['totalSpins'] ?? 0) && $wagered === money_field($next['totalWagered'] ?? 0, 'totalWagered')
        && $last === ($next['lastRescueAt'] ?? null) && $count === ($next['rescuesToday'] ?? 0)
        && $refill === ($next['lastRefillAt'] ?? null)
        && $available === euro_sum($spent, $payload['coins']);
}

function verify_euro_batch(array $row, array $payload, array $input): void
{
    if (!is_array($input['movements'] ?? null) || !euro_valid_batch($row, $payload, $input['movements'])) {
        db()->rollBack();
        fail(422, 'invalid_movements', 'Saldo, nível ou movimentos incompatíveis. O progresso local foi preservado.');
    }
}
