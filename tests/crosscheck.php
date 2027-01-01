<?php
// Reads a scenario (JSON) from stdin, runs it through server/Game.php, prints snapshots as JSON.
require __DIR__ . '/../server/Game.php';
$sc = json_decode(stream_get_contents(STDIN), true);
$g = new Game($sc['seed'], $sc['players'], 0, $sc['countdown']);
if (!empty($sc['kick'])) foreach ($g->players as $p) $p->kick = 1;
if (!empty($sc['safe'])) foreach ($g->players as $p) $p->invulnUntil = 1000000000;
if (!empty($sc['open'])) for ($i = 0; $i < Game::W * Game::H; $i++) if ($g->grid[$i] === Game::FLOWER) { $g->grid[$i] = Game::EMPTY; if ($g->items[$i]) $g->itemVis[$i] = 1; }
function hint(Game $g, int $id, int $mode): array
{
    $p = $g->player($id); if (!$p || !$mode) return [null, null];
    if ($mode === 1) return [$p->x, $p->y];
    if ($mode === 2) return [$p->fx, $p->fy];
    $v = Game::DIRS[$p->dir]; $x = $p->x + $v[0]; $y = $p->y + $v[1];
    return ($x >= 0 && $y >= 0 && $x < Game::W && $y < Game::H) ? [$x, $y] : [null, null];
}
$out = []; $ai = 0; $acts = $sc['actions']; $acc = [];
for ($t = 0; $t <= $sc['end']; $t += $sc['tick']) {
    while ($ai < count($acts) && $acts[$ai][0] <= $t) {
        $a = $acts[$ai++];
        [$hx, $hy] = $a[1] === 'bomb' ? hint($g, $a[2], $a[3] ?? 0) : ($a[1] === 'surr' ? [null, null] : hint($g, $a[2], $a[5] ?? 0));
        if ($a[1] === 'press') { $g->requestMove($a[2], $a[3], $a[0], $a[4], $hx, $hy); $g->setHold($a[2], $a[3], $a[0], 0); }
        elseif ($a[1] === 'move') $g->requestMove($a[2], $a[3], $a[0], $a[4], $hx, $hy);
        elseif ($a[1] === 'hold') $g->setHold($a[2], $a[3], $a[0], $a[4], $hx, $hy);
        elseif ($a[1] === 'bomb') $g->placeBomb($a[2], $a[0], $hx, $hy);
        elseif ($a[1] === 'surr') $g->surrender($a[2], $a[0]);
    }
    $g->update($t);
    foreach ($g->drainEvents() as $e) $acc[] = $e;
    if ($t % $sc['every'] === 0) { $out[] = ['snap' => $g->snapshot($t), 'ev' => $acc]; $acc = []; }
}
echo json_encode(['map' => Game::genMap($sc['seed']), 'out' => $out]);
