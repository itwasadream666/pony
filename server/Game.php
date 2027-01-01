<?php
/*
 * Pony Wood Online — authoritative game engine (1:1 port of js/engine.js).
 * Kept bit-exact with the JS version; verified by tests/crosscheck.test.js.
 */
declare(strict_types=1);

final class Rng
{
    private int $s;
    public function __construct(int $seed) { $this->s = $seed & 0xFFFFFFFF; }
    private static function imul(int $a, int $b): int
    {
        $a &= 0xFFFFFFFF; $b &= 0xFFFFFFFF;
        $al = $a & 0xFFFF; $ah = ($a >> 16) & 0xFFFF; $bl = $b & 0xFFFF; $bh = ($b >> 16) & 0xFFFF;
        return (($al * $bl) + (((($ah * $bl) + ($al * $bh)) & 0xFFFF) << 16)) & 0xFFFFFFFF;
    }
    public function next(): int
    {
        $this->s = ($this->s + 0x6D2B79F5) & 0xFFFFFFFF;
        $t = $this->s;
        $t = self::imul($t ^ ($t >> 15), $t | 1);
        $t = ($t ^ (($t + self::imul($t ^ ($t >> 7), $t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF;
        return ($t ^ ($t >> 14)) & 0xFFFFFFFF;
    }
}

final class Player
{
    public int $x; public int $y; public int $fx; public int $fy;
    public string $dir = 'down'; public int $alive = 1;
    public int $maxBombs; public int $range; public int $speed = 0; public int $shield = 0; public int $kick = 0;
    public int $invulnUntil = 0; public int $stepStart = 0; public int $stepEnd = 0;
    public ?array $buf = null; public string $hold = ''; public int $seq = 0; public int $diedAt = 0;
    public bool $auto = false; public bool $picked = false; public ?array $holdAt = null;
    public array $stats = ['bombs' => 0, 'flowers' => 0, 'items' => 0, 'kills' => 0];
    public function __construct(public int $id, public string $name, public int $slot, public string $color) {}
}

final class Game
{
    public const W = 13, H = 11;
    public const EMPTY = 0, TREE = 1, FLOWER = 2;
    public const I_NONE = 0, I_BOMB = 1, I_RANGE = 2, I_SPEED = 3, I_SHIELD = 4, I_RAINBOW = 5, I_KICK = 6;
    public const DIRS = ['up' => [0, -1], 'down' => [0, 1], 'left' => [-1, 0], 'right' => [1, 0]];
    public const DIR_ORDER = ['up', 'down', 'left', 'right'];
    public const CFG = [
        'STEP_MS' => 200, 'STEP_MIN' => 120, 'STEP_DEC' => 20,
        'FUSE_MS' => 2400, 'FLAME_MS' => 550, 'SLIDE_MS' => 80,
        'START_BOMBS' => 1, 'START_RANGE' => 2, 'MAX_BOMBS' => 8, 'MAX_RANGE' => 10, 'MAX_SPEED' => 4,
        'COUNTDOWN_MS' => 3000, 'ROUND_MS' => 180000, 'OVER_DELAY_MS' => 1200,
        'BUFFER_MS' => 260, 'LATE_START_MS' => 60, 'SHIELD_INVULN_MS' => 1200, 'UNDO_MS' => 150,
        'FLOWER_PCT' => 82, 'ITEM_PCT' => 40,
    ];
    public const SPAWNS = [[0, 0], [12, 10], [12, 0], [0, 10]];
    public const COLORS = ['pink', 'blue', 'yellow', 'mint'];

    public array $grid = []; public array $items = []; public array $itemVis = []; public array $itemBorn = [];
    public array $flameUntil = []; public array $flameKind = []; public array $flameOwner = [];
    /** @var array<int,array> */ public array $bombs = [];
    public int $bombSeq = 0; public array $events = [];
    public string $status = 'countdown';
    public int $startAt; public int $endAt; public int $overAt = 0; public int $winner = -1; public int $now;
    /** @var Player[] */ public array $players = [];
    public int $seed;

    public static function isSafe(int $x, int $y): bool
    {
        foreach (self::SPAWNS as $s) if (abs($x - $s[0]) + abs($y - $s[1]) <= 1) return true;
        return false;
    }

    public static function genMap(int $seed): array
    {
        $r = new Rng($seed); $grid = []; $items = [];
        for ($y = 0; $y < self::H; $y++) for ($x = 0; $x < self::W; $x++) {
            $i = $y * self::W + $x; $grid[$i] = self::EMPTY; $items[$i] = self::I_NONE;
            if ($x % 2 === 1 && $y % 2 === 1) { $grid[$i] = self::TREE; continue; }
            if (self::isSafe($x, $y)) continue;
            if ($r->next() % 100 < self::CFG['FLOWER_PCT']) {
                $grid[$i] = self::FLOWER;
                if ($r->next() % 100 < self::CFG['ITEM_PCT']) {
                    $k = $r->next() % 100;
                    // 29% +1 bomb, 29% +1 blast length, 17% speed, 17% kick, 8% shield (rare). I_RAINBOW is no longer dropped.
                    $items[$i] = $k < 29 ? self::I_BOMB : ($k < 58 ? self::I_RANGE : ($k < 75 ? self::I_SPEED : ($k < 92 ? self::I_KICK : self::I_SHIELD)));
                }
            }
        }
        return [$grid, $items];
    }

    /** @param array<int,array{id:int,name:string,slot:int}> $players */
    public function __construct(int $seed, array $players, int $now, ?int $countdown = null)
    {
        $this->seed = $seed & 0xFFFFFFFF;
        [$this->grid, $this->items] = self::genMap($this->seed);
        for ($i = 0; $i < self::W * self::H; $i++) {
            $this->itemVis[$i] = 0; $this->itemBorn[$i] = 0; $this->flameUntil[$i] = 0; $this->flameKind[$i] = ''; $this->flameOwner[$i] = -1;
        }
        $this->startAt = $now + ($countdown ?? self::CFG['COUNTDOWN_MS']);
        $this->endAt = $this->startAt + self::CFG['ROUND_MS'];
        $this->now = $now;
        usort($players, fn($a, $b) => $a['slot'] <=> $b['slot']);
        foreach ($players as $pl) {
            $sp = self::SPAWNS[$pl['slot']];
            $p = new Player((int)$pl['id'], (string)$pl['name'], (int)$pl['slot'], self::COLORS[$pl['slot']]);
            $p->x = $p->fx = $sp[0]; $p->y = $p->fy = $sp[1];
            $p->maxBombs = self::CFG['START_BOMBS']; $p->range = self::CFG['START_RANGE'];
            $this->players[] = $p;
        }
        if ($this->startAt <= $now) $this->status = 'playing';
    }

    /** Test hook (PW_TEST_OPEN=1): an open meadow without flower beds and bonuses. */
    public function openMap(): void
    {
        for ($i = 0; $i < self::W * self::H; $i++) { if ($this->grid[$i] === self::FLOWER) $this->grid[$i] = self::EMPTY; $this->items[$i] = self::I_NONE; $this->itemVis[$i] = 0; }
    }

    public function player(int $id): ?Player { foreach ($this->players as $p) if ($p->id === $id) return $p; return null; }
    public function inBounds(int $x, int $y): bool { return $x >= 0 && $y >= 0 && $x < self::W && $y < self::H; }
    public function bombIndexAt(int $x, int $y): int { foreach ($this->bombs as $k => $b) if ($b['x'] === $x && $b['y'] === $y) return $k; return -1; }
    public function walkable(int $x, int $y): bool { return $this->inBounds($x, $y) && $this->grid[$y * self::W + $x] === self::EMPTY && $this->bombIndexAt($x, $y) < 0; }
    public function ponyAt(int $x, int $y): ?Player { foreach ($this->players as $p) if ($p->alive && $p->x === $x && $p->y === $y) return $p; return null; }
    /** A kicked bomb may slide into an empty cell without bombs, bonuses or ponies. */
    public function bombCanEnter(int $x, int $y): bool
    {
        if (!$this->inBounds($x, $y)) return false;
        $i = $y * self::W + $x;
        return $this->grid[$i] === self::EMPTY && !$this->itemVis[$i] && $this->bombIndexAt($x, $y) < 0 && !$this->ponyAt($x, $y);
    }
    public function stepDur(Player $p): int { return max(self::CFG['STEP_MIN'], self::CFG['STEP_MS'] - $p->speed * self::CFG['STEP_DEC']); }

    /** A key press: one step or buffered. $hx, $hy (optional): the cell from which the client executes it (undoStep / toward). */
    public function requestMove(int $id, string $dir, int $now, int $seq = 0, ?int $hx = null, ?int $hy = null): string
    {
        $p = $this->player($id);
        if (!$p || !$p->alive || $this->status !== 'playing' || !isset(self::DIRS[$dir])) {
            if ($p && $seq) $p->seq = max($p->seq, $seq);
            return 'ignored';
        }
        $this->advance($p, $now);
        $ut = $this->undoStep($p, $hx, $hy, $now);
        if ($ut >= 0) return $this->startStep($p, $dir, $ut, $seq) ? 'moved' : 'blocked';
        if ($now < $p->stepEnd) {
            if ($p->buf && $p->buf['seq']) $p->seq = max($p->seq, $p->buf['seq']);
            $p->buf = ['dir' => $dir, 't' => $now, 'seq' => $seq];
            if ($hx !== null && $hy !== null) { $p->buf['hx'] = $hx; $p->buf['hy'] = $hy; }
            return 'buffered';
        }
        return $this->startStep($p, $dir, $now, $seq) ? 'moved' : 'blocked';
    }

    /** Hold a direction ('' = released). Also allowed during the countdown. $hx, $hy: like requestMove. */
    public function setHold(int $id, string $dir, int $now, int $seq = 0, ?int $hx = null, ?int $hy = null): bool
    {
        $p = $this->player($id);
        if (!$p) return false;
        if ($this->status === 'playing') $this->advance($p, $now);
        $nd = ($p->alive && isset(self::DIRS[$dir])) ? $dir : '';
        $ut = $this->undoStep($p, $hx, $hy, $now);
        if ($seq) $p->seq = max($p->seq, $seq);
        $p->holdAt = null;
        if ($ut < 0 && $hx !== null && $hy !== null && $this->status === 'playing' && $p->alive && $now < $p->stepEnd && $p->hold !== '' && $p->hold === $p->dir && $nd !== $p->hold && $this->toward($p, $hx, $hy))
            $p->holdAt = ['x' => $hx, 'y' => $hy, 'd' => $nd, 't' => $now]; // changed one cell further on: keep walking there first
        else $p->hold = $nd;
        if ($ut >= 0 && $p->hold !== '' && $this->startStep($p, $p->hold, $ut, 0)) $p->auto = true;
        return true;
    }

    /**
     * Online lag compensation. A client tells from which cell (hx, hy) its press, turn or release takes effect.
     * When that message arrives late, the server has often already begun the next *held* step from that cell:
     * such a young step (<= UNDO_MS, no bonus taken) is undone. When it arrives early, the pony is still walking
     * into that cell: the change waits until it gets there (toward). Returns the start of the undone step or -1.
     */
    private function undoStep(Player $p, ?int $hx, ?int $hy, int $now): int
    {
        if ($hx === null || $hy === null || !$p->alive || $this->status !== 'playing' || !$p->auto || $p->picked || $p->buf || $now >= $p->stepEnd) return -1;
        if ($p->fx !== $hx || $p->fy !== $hy || ($p->x === $hx && $p->y === $hy)) return -1;
        if ($now - $p->stepStart > min(self::CFG['UNDO_MS'], intdiv($this->stepDur($p) * 3, 4))) return -1;
        $k = $this->bombIndexAt($hx, $hy);
        if ($k >= 0 && $this->bombs[$k]['placedAt'] > $p->stepStart) return -1;
        $t = $p->stepStart;
        $p->x = $hx; $p->y = $hy; $p->stepEnd = $t; $p->auto = false; $p->holdAt = null;
        return $t;
    }

    /** (x, y) is the next free cell straight ahead of the pony. */
    private function toward(Player $p, int $x, int $y): bool
    {
        $v = self::DIRS[$p->dir] ?? null;
        return $v !== null && $p->x + $v[0] === $x && $p->y + $v[1] === $y && $this->walkable($x, $y);
    }

    /** Movement phase of one pony: buffered press first, otherwise the held direction. */
    private function advance(Player $p, int $now): void
    {
        if (!$p->alive || $now < $p->stepEnd) return;
        $start = ($now - $p->stepEnd <= self::CFG['LATE_START_MS']) ? $p->stepEnd : $now;
        $sd = $this->stepDur($p); $ha = $p->holdAt; $bf = $p->buf;
        if ($ha && (($p->x === $ha['x'] && $p->y === $ha['y']) || $now - $ha['t'] > self::CFG['BUFFER_MS'] + $sd || !$this->toward($p, $ha['x'], $ha['y']))) { $p->hold = $ha['d']; $p->holdAt = null; }
        if ($bf) {
            // an early press waits for the cell where the client made it: one more step straight on first
            if (isset($bf['hx']) && ($p->x !== $bf['hx'] || $p->y !== $bf['hy']) && $now - $bf['t'] <= self::CFG['BUFFER_MS'] + $sd && $this->toward($p, $bf['hx'], $bf['hy'])
                && $this->startStep($p, $p->dir, $start, 0)) { $p->auto = true; return; }
            $p->buf = null;
            if ($now - $bf['t'] > self::CFG['BUFFER_MS'] + $sd) { if ($bf['seq']) $p->seq = max($p->seq, $bf['seq']); }
            elseif ($this->startStep($p, $bf['dir'], $start, $bf['seq'])) return;
        }
        if ($p->hold !== '' && $this->startStep($p, $p->hold, $start, 0)) $p->auto = true;
    }

    private function startStep(Player $p, string $dir, int $start, int $seq): bool
    {
        if ($seq) $p->seq = max($p->seq, $seq);
        $p->dir = $dir;
        $nx = $p->x + self::DIRS[$dir][0]; $ny = $p->y + self::DIRS[$dir][1];
        if (!$this->walkable($nx, $ny)) {
            $p->fx = $p->x; $p->fy = $p->y;
            if ($p->kick) $this->kick($p, $nx, $ny, $dir, $start);
            return false;
        }
        $p->fx = $p->x; $p->fy = $p->y; $p->x = $nx; $p->y = $ny;
        $p->stepStart = $start; $p->stepEnd = $start + $this->stepDur($p); $p->auto = false; $p->picked = false;
        $this->pickup($p);
        $this->events[] = ['e' => 'step', 'id' => $p->id];
        return true;
    }

    /** Kick bonus: push the bomb in front of the pony (it starts sliding at once). */
    private function kick(Player $p, int $x, int $y, string $dir, int $now): bool
    {
        $k = $this->bombIndexAt($x, $y);
        if ($k < 0 || $this->bombs[$k]['mv'] !== '') return false;
        $nx = $x + self::DIRS[$dir][0]; $ny = $y + self::DIRS[$dir][1];
        if (!$this->bombCanEnter($nx, $ny)) return false;
        $b = &$this->bombs[$k];
        $b['mv'] = $dir; $b['fx'] = $x; $b['fy'] = $y; $b['x'] = $nx; $b['y'] = $ny; $b['ms'] = $now;
        if ($this->flameUntil[$ny * self::W + $nx] > $now && $b['explodeAt'] > $now) $b['explodeAt'] = $now;
        unset($b);
        $this->events[] = ['e' => 'kick', 'id' => $p->id, 'x' => $x, 'y' => $y, 'd' => $dir];
        return true;
    }

    private function pickup(Player $p): void
    {
        $i = $p->y * self::W + $p->x;
        if (!$this->itemVis[$i]) return;
        $t = $this->items[$i]; $this->items[$i] = self::I_NONE; $this->itemVis[$i] = 0;
        if ($t === self::I_BOMB) $p->maxBombs = min(self::CFG['MAX_BOMBS'], $p->maxBombs + 1);
        elseif ($t === self::I_RANGE) $p->range = min(self::CFG['MAX_RANGE'], $p->range + 1);
        elseif ($t === self::I_SPEED) $p->speed = min(self::CFG['MAX_SPEED'], $p->speed + 1);
        elseif ($t === self::I_SHIELD) $p->shield = 1;
        elseif ($t === self::I_RAINBOW) $p->range = self::CFG['MAX_RANGE'];
        elseif ($t === self::I_KICK) $p->kick = 1;
        $p->stats['items']++; $p->picked = true;
        $this->events[] = ['e' => 'pickup', 'id' => $p->id, 'item' => $t, 'x' => $p->x, 'y' => $p->y];
    }

    public function activeBombs(int $id): int { $n = 0; foreach ($this->bombs as $b) if ($b['owner'] === $id) $n++; return $n; }

    public function bombCell(Player $p, int $now): array
    {
        if ($now < $p->stepEnd && $p->stepEnd > $p->stepStart) {
            $prog = ($now - $p->stepStart) / ($p->stepEnd - $p->stepStart);
            if ($prog < 0.5) return [$p->fx, $p->fy];
        }
        return [$p->x, $p->y];
    }

    /**
     * Online the client sends the cell where it saw its pony (hx, hy). Network jitter may shift the press by a
     * few dozen ms on the server, so a hint is accepted when it is one of the two cells of the current step.
     */
    public function placeBomb(int $id, int $now, ?int $hx = null, ?int $hy = null): bool
    {
        $p = $this->player($id);
        if (!$p || !$p->alive || $this->status !== 'playing') return false;
        if ($this->activeBombs($id) >= $p->maxBombs) return false;
        [$cx, $cy] = $this->bombCell($p, $now);
        if ($hx !== null && $hy !== null && ($hx !== $cx || $hy !== $cy)) {
            $this->advance($p, $now);
            if (($hx === $p->x && $hy === $p->y) || ($hx === $p->fx && $hy === $p->fy && $now - $p->stepStart <= max(250, $this->stepDur($p)))) { $cx = $hx; $cy = $hy; }
        }
        if ($this->bombIndexAt($cx, $cy) >= 0) return false;
        if ($this->grid[$cy * self::W + $cx] !== self::EMPTY) return false;
        $this->bombSeq++;
        $this->bombs[] = ['id' => $this->bombSeq, 'x' => $cx, 'y' => $cy, 'owner' => $id, 'range' => $p->range, 'placedAt' => $now, 'explodeAt' => $now + self::CFG['FUSE_MS'], 'mv' => '', 'fx' => $cx, 'fy' => $cy, 'ms' => 0];
        $p->stats['bombs']++;
        $this->events[] = ['e' => 'bomb', 'id' => $id, 'x' => $cx, 'y' => $cy];
        return true;
    }

    public function surrender(int $id, int $now): bool
    {
        $p = $this->player($id);
        if (!$p || !$p->alive) return false;
        $this->kill($p, $now, -1, true);
        return true;
    }

    private function kill(Player $p, int $now, int $killer, bool $surrendered): void
    {
        $p->alive = 0; $p->diedAt = $now; $p->buf = null; $p->hold = ''; $p->holdAt = null;
        $p->fx = $p->x; $p->fy = $p->y; $p->stepEnd = min($p->stepEnd, $now);
        if ($killer >= 0 && $killer !== $p->id) { $k = $this->player($killer); if ($k) $k->stats['kills']++; }
        $this->events[] = ['e' => $surrendered ? 'surrender' : 'die', 'id' => $p->id, 'by' => $killer, 'x' => $p->x, 'y' => $p->y];
    }

    private function setFlame(int $i, string $kind, int $until, int $owner): void
    {
        $cur = $this->flameUntil[$i] > $this->now ? $this->flameKind[$i] : '';
        $k = $kind;
        if ($cur !== '' && $cur !== $kind) {
            if (str_contains('hlr', $cur) && str_contains('hlr', $kind)) $k = 'h';
            elseif (str_contains('vud', $cur) && str_contains('vud', $kind)) $k = 'v';
            else $k = 'c';
        }
        $this->flameKind[$i] = $k;
        $this->flameUntil[$i] = max($this->flameUntil[$i], $until);
        $this->flameOwner[$i] = $owner;
    }

    private function explode(int $key, int $now): void
    {
        $b = $this->bombs[$key];
        array_splice($this->bombs, $key, 1);
        $until = $now + self::CFG['FLAME_MS'];
        $this->setFlame($b['y'] * self::W + $b['x'], 'c', $until, $b['owner']);
        $this->events[] = ['e' => 'boom', 'id' => $b['owner'], 'x' => $b['x'], 'y' => $b['y']];
        $endKind = ['up' => 'u', 'down' => 'd', 'left' => 'l', 'right' => 'r'];
        foreach (self::DIR_ORDER as $dn) {
            [$dx, $dy] = self::DIRS[$dn];
            $mid = $dx !== 0 ? 'h' : 'v';
            for ($s = 1; $s <= $b['range']; $s++) {
                $x = $b['x'] + $dx * $s; $y = $b['y'] + $dy * $s;
                if (!$this->inBounds($x, $y)) break;
                $i = $y * self::W + $x;
                if ($this->grid[$i] === self::TREE) break;
                if ($this->grid[$i] === self::FLOWER) {
                    $this->grid[$i] = self::EMPTY;
                    if ($this->items[$i] !== self::I_NONE) { $this->itemVis[$i] = 1; $this->itemBorn[$i] = $now; }
                    $ow = $this->player($b['owner']); if ($ow) $ow->stats['flowers']++;
                    $this->events[] = ['e' => 'flower', 'x' => $x, 'y' => $y];
                    $this->setFlame($i, $endKind[$dn], $until, $b['owner']);
                    break;
                }
                $ok = $this->bombIndexAt($x, $y);
                if ($ok >= 0) {
                    if ($this->bombs[$ok]['explodeAt'] > $now) $this->bombs[$ok]['explodeAt'] = $now;
                    $this->setFlame($i, $s === $b['range'] ? $endKind[$dn] : $mid, $until, $b['owner']);
                    break;
                }
                if ($this->itemVis[$i] && $this->itemBorn[$i] < $now) {
                    $this->items[$i] = self::I_NONE; $this->itemVis[$i] = 0;
                    $this->setFlame($i, $endKind[$dn], $until, $b['owner']);
                    break;
                }
                $this->setFlame($i, $s === $b['range'] ? $endKind[$dn] : $mid, $until, $b['owner']);
            }
        }
    }

    public function update(int $now): void
    {
        if ($now < $this->now) $now = $this->now;
        $this->now = $now;
        if ($this->status === 'countdown') {
            if ($now >= $this->startAt) $this->status = 'playing'; else return;
        }
        if ($this->status === 'over') return;
        foreach ($this->players as $p) $this->advance($p, $now);
        $n = count($this->bombs);
        for ($k = 0; $k < $n; $k++) {
            while ($this->bombs[$k]['mv'] !== '' && $now >= $this->bombs[$k]['ms'] + self::CFG['SLIDE_MS']) {
                $b = $this->bombs[$k];
                $nx = $b['x'] + self::DIRS[$b['mv']][0]; $ny = $b['y'] + self::DIRS[$b['mv']][1];
                if (!$this->bombCanEnter($nx, $ny)) { $this->bombs[$k]['mv'] = ''; $this->bombs[$k]['fx'] = $b['x']; $this->bombs[$k]['fy'] = $b['y']; break; }
                $this->bombs[$k]['fx'] = $b['x']; $this->bombs[$k]['fy'] = $b['y']; $this->bombs[$k]['x'] = $nx; $this->bombs[$k]['y'] = $ny;
                $this->bombs[$k]['ms'] += self::CFG['SLIDE_MS'];
                if ($this->flameUntil[$ny * self::W + $nx] > $now && $this->bombs[$k]['explodeAt'] > $now) $this->bombs[$k]['explodeAt'] = $now;
            }
        }
        for (;;) {
            $next = -1;
            foreach ($this->bombs as $k => $b) {
                if ($b['explodeAt'] <= $now && ($next < 0 || $b['explodeAt'] < $this->bombs[$next]['explodeAt']
                    || ($b['explodeAt'] === $this->bombs[$next]['explodeAt'] && $b['id'] < $this->bombs[$next]['id']))) $next = $k;
            }
            if ($next < 0) break;
            $this->explode($next, $now);
        }
        foreach ($this->players as $p) {
            if (!$p->alive) continue;
            $c = $p->y * self::W + $p->x;
            if ($this->flameUntil[$c] > $now && $now >= $p->invulnUntil) {
                if ($p->shield) { $p->shield = 0; $p->invulnUntil = $now + self::CFG['SHIELD_INVULN_MS']; $this->events[] = ['e' => 'shield', 'id' => $p->id]; }
                else $this->kill($p, $now, $this->flameOwner[$c], false);
            }
        }
        $alive = 0; $last = -1;
        foreach ($this->players as $p) if ($p->alive) { $alive++; $last = $p->id; }
        if (!$this->overAt && count($this->players) > 1 && $alive <= 1) $this->overAt = $now + self::CFG['OVER_DELAY_MS'];
        if (!$this->overAt && $now >= $this->endAt) $this->overAt = $now;
        if ($this->overAt && $now >= $this->overAt) {
            $this->status = 'over';
            $this->winner = $alive === 1 ? $last : -1;
            $this->events[] = ['e' => 'over', 'winner' => $this->winner];
        }
    }

    public function drainEvents(): array { $e = $this->events; $this->events = []; return $e; }

    public function snapshot(?int $now = null): array
    {
        $now ??= $this->now;
        $g = ''; $it = []; $fl = []; $bm = []; $ps = [];
        for ($i = 0; $i < self::W * self::H; $i++) {
            $g .= (string)$this->grid[$i];
            if ($this->itemVis[$i]) $it[] = [$i, $this->items[$i]];
            if ($this->flameUntil[$i] > $now) $fl[] = [$i, $this->flameKind[$i], $this->flameUntil[$i] - $now];
        }
        foreach ($this->bombs as $b) $bm[] = [$b['id'], $b['x'], $b['y'], $b['owner'], max(0, $b['explodeAt'] - $now), $b['fx'], $b['fy'], $b['mv'] !== '' ? $now - $b['ms'] : 0, $b['mv']];
        foreach ($this->players as $p) {
            $sd = $this->stepDur($p);
            $el = $p->stepEnd > $now ? $now - $p->stepStart : $sd;
            $ps[] = ['id' => $p->id, 'n' => $p->name, 's' => $p->slot, 'x' => $p->x, 'y' => $p->y, 'fx' => $p->fx, 'fy' => $p->fy, 'd' => $p->dir, 'a' => $p->alive,
                'sd' => $sd, 'el' => $el, 'b' => $p->maxBombs, 'r' => $p->range, 'sp' => $p->speed, 'sh' => $p->shield, 'k' => $p->kick, 'h' => $p->hold,
                'iv' => max(0, $p->invulnUntil - $now), 'q' => $p->seq, 'st' => [$p->stats['bombs'], $p->stats['flowers'], $p->stats['items'], $p->stats['kills']]];
        }
        return ['now' => $now, 'st' => $this->status, 'sa' => $this->startAt - $now, 'ea' => $this->endAt - $now, 'w' => $this->winner,
            'g' => $g, 'it' => $it, 'bm' => $bm, 'fl' => $fl, 'p' => $ps];
    }
}
