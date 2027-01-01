<?php
/*
 * Pony Wood Online — rooms, nick registry and match flow. Everything is kept in RAM.
 */
declare(strict_types=1);

final class Room
{
    /** @var int[] */ public array $members = [];
    public array $slot = []; public array $ready = []; public array $again = [];
    public string $state = 'lobby'; public ?Game $game = null; public string $gid = ''; public int $games = 0;
    public int $lastSend = 0; public int $host = 0; public bool $dirty = false;
    /** last chat messages, replayed to players who join */ public array $chat = [];
    public function __construct(public string $code, public bool $public) {}
}

final class Lobby
{
    private array $nick = [];      // clientId => nick
    private array $nickIdx = [];   // lowercase nick => clientId
    private array $roomOf = [];    // clientId => code
    /** @var array<string,Room> */ private array $rooms = [];
    private array $chatTimes = []; // clientId => recent chat timestamps (flood control)
    private array $emoAt = [];     // clientId => last emote time
    private int $t0;
    private int $started;
    public const CHAT_MAX = 140, CHAT_HISTORY = 40, CHAT_BURST = 6, CHAT_WINDOW_MS = 8000, EMOTES = 8, EMOTE_GAP_MS = 600;

    public function __construct(private WsServer $ws) { $this->t0 = hrtime(true); $this->started = time(); }
    /** Case-insensitive nick key; works without the mbstring extension. */
    public static function lower(string $s): string
    {
        if (function_exists('mb_strtolower')) return mb_strtolower($s, 'UTF-8');
        static $map = null;
        if ($map === null) {
            $up = 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'; $lo = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'; $map = [];
            preg_match_all('/./u', $up, $u); preg_match_all('/./u', $lo, $l);
            foreach ($u[0] as $i => $ch) $map[$ch] = $l[0][$i];
        }
        return strtr(strtolower($s), $map);
    }

    public function now(): int { return intdiv(hrtime(true) - $this->t0, 1000000); }

    private function send(int $id, array $m): void
    {
        $j = json_encode($m, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        if ($j !== false) $this->ws->send($id, $j);
    }
    private function err(int $id, string $code, string $msg): void { $this->send($id, ['t' => 'error', 'code' => $code, 'msg' => $msg]); }

    public function onOpen(int $id): void {}

    public function onClose(int $id): void
    {
        $this->leave($id);
        if (isset($this->nick[$id])) { unset($this->nickIdx[self::lower($this->nick[$id])]); unset($this->nick[$id]); }
        unset($this->chatTimes[$id], $this->emoAt[$id]);
    }

    public function onMessage(int $id, string $raw): void
    {
        $m = json_decode($raw, true);
        if (!is_array($m) || !isset($m['t']) || !is_string($m['t'])) return;
        $t = $m['t'];
        if ($t === 'ping') { $this->send($id, ['t' => 'pong', 'c' => $m['c'] ?? 0, 'srv' => $this->now()]); return; }
        if ($t === 'hello') { $this->hello($id, (string)($m['nick'] ?? '')); return; }
        if (!isset($this->nick[$id])) { $this->err($id, 'no_hello', 'Сначала представьтесь'); return; }
        switch ($t) {
            case 'create': $this->leave($id); $this->join($id, $this->newRoom(false)); break;
            case 'quick': $this->quick($id); break;
            case 'join':
                $code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($m['code'] ?? '')));
                if (!isset($this->rooms[$code])) { $this->err($id, 'no_room', 'Комната не найдена'); break; }
                if (($this->roomOf[$id] ?? '') === $code) { $this->broadcastRoom($this->rooms[$code]); break; }
                $this->leave($id); $this->join($id, $this->rooms[$code]); break;
            case 'leave': $this->leave($id); break;
            case 'ready': $this->ready($id, (bool)($m['v'] ?? true)); break;
            case 'move': $this->move($id, (string)($m['d'] ?? ''), (int)($m['s'] ?? 0), !empty($m['h']), self::cell($m)); break;
            case 'hold': $this->hold($id, (string)($m['d'] ?? ''), (int)($m['s'] ?? 0), self::cell($m)); break;
            case 'chat': $this->chat($id, is_string($m['text'] ?? null) ? $m['text'] : ''); break;
            case 'emo': $this->emote($id, is_int($m['e'] ?? null) ? $m['e'] : -1); break;
            case 'bomb':
                if ($r = $this->gameRoom($id)) {
                    [$hx, $hy] = self::cell($m);
                    if ($r->game->placeBomb($id, $this->now(), $hx, $hy)) $this->sendSnap($r, $r->game->drainEvents()); // nobody waits for the next tick
                }
                break;
            case 'surrender': if ($r = $this->gameRoom($id)) $r->game->surrender($id, $this->now()); break;
            case 'again': $this->again($id); break;
        }
    }

    private function hello(int $id, string $nick): void
    {
        $nick = trim($nick);
        if (!preg_match('/^[\p{L}\p{N}_\-. ]{2,16}$/u', $nick)) { $this->err($id, 'bad_nick', 'Ник: 2–16 символов'); return; }
        $low = self::lower($nick);
        if (isset($this->nickIdx[$low]) && $this->nickIdx[$low] !== $id) { $this->err($id, 'nick_taken', 'Ник «' . $nick . '» уже в игре. Выберите другой в профиле.'); return; }
        if (isset($this->nick[$id])) unset($this->nickIdx[self::lower($this->nick[$id])]);
        $this->nick[$id] = $nick; $this->nickIdx[$low] = $id;
        $this->send($id, ['t' => 'welcome', 'id' => $id, 'nick' => $nick]);
    }

    private function newRoom(bool $public): Room
    {
        $abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        do { $code = ''; for ($i = 0; $i < 4; $i++) $code .= $abc[random_int(0, strlen($abc) - 1)]; } while (isset($this->rooms[$code]));
        return $this->rooms[$code] = new Room($code, $public);
    }

    private function quick(int $id): void
    {
        $this->leave($id);
        $best = null;
        foreach ($this->rooms as $r) {
            if ($r->public && $r->state === 'lobby' && count($r->members) < 4 && (!$best || count($r->members) > count($best->members))) $best = $r;
        }
        $this->join($id, $best ?? $this->newRoom(true));
    }

    private function join(int $id, Room $r): void
    {
        if ($r->state !== 'lobby') { $this->err($id, 'running', 'В этой комнате уже идёт игра'); return; }
        if (count($r->members) >= 4) { $this->err($id, 'full', 'Комната заполнена (максимум 4)'); return; }
        $used = array_values($r->slot); $s = 0; while (in_array($s, $used, true)) $s++;
        $r->members[] = $id; $r->slot[$id] = $s; $r->ready[$id] = false;
        if (!$r->host) $r->host = $id;
        $this->roomOf[$id] = $r->code;
        $this->broadcastRoom($r);
        $this->send($id, ['t' => 'chat_hist', 'code' => $r->code, 'list' => $r->chat]);
        $this->sysChat($r, $this->nick[$id] . ' входит в комнату');
    }

    private function leave(int $id): void
    {
        $code = $this->roomOf[$id] ?? null;
        if ($code === null) return;
        unset($this->roomOf[$id]);
        $r = $this->rooms[$code] ?? null; if (!$r) return;
        if ($r->state === 'game' && $r->game) $r->game->surrender($id, $this->now());
        $r->members = array_values(array_filter($r->members, fn($m) => $m !== $id));
        unset($r->slot[$id], $r->ready[$id]);
        $r->again = array_values(array_filter($r->again, fn($m) => $m !== $id));
        if (!$r->members) { unset($this->rooms[$code]); return; }
        if ($r->host === $id) $r->host = $r->members[0];
        if ($r->state === 'result' && count($r->members) < 2) $this->toLobby($r);
        $this->broadcastRoom($r);
        $this->sysChat($r, ($this->nick[$id] ?? '?') . ' выходит из комнаты');
        if ($r->state === 'lobby') $this->maybeStart($r);
        if ($r->state === 'result') $this->maybeRematch($r);
    }

    private function toLobby(Room $r): void
    {
        $r->state = 'lobby'; $r->game = null; $r->again = [];
        foreach ($r->members as $m) $r->ready[$m] = false;
    }

    private function ready(int $id, bool $v): void
    {
        $r = $this->rooms[$this->roomOf[$id] ?? ''] ?? null;
        if (!$r || $r->state !== 'lobby') return;
        $r->ready[$id] = $v;
        $this->broadcastRoom($r);
        $this->maybeStart($r);
    }

    private function maybeStart(Room $r): void
    {
        if ($r->state !== 'lobby' || count($r->members) < 2) return;
        foreach ($r->members as $m) if (!$r->ready[$m]) return;
        $this->startGame($r);
    }

    private function startGame(Room $r): void
    {
        $players = [];
        foreach ($r->members as $m) $players[] = ['id' => $m, 'name' => $this->nick[$m], 'slot' => $r->slot[$m]];
        $r->games++;
        $r->gid = $r->code . '-' . $r->games . '-' . random_int(1000, 9999);
        $r->game = new Game(random_int(1, 0x7FFFFFFF), $players, $this->now());
        if (getenv('PW_TEST_OPEN') === '1') $r->game->openMap(); // network tests: free walking everywhere
        $r->state = 'game'; $r->again = [];
        foreach ($r->members as $m) $r->ready[$m] = false;
        $this->broadcastRoom($r);
        $this->sendSnap($r, []);
    }

    private function again(int $id): void
    {
        $r = $this->rooms[$this->roomOf[$id] ?? ''] ?? null;
        if (!$r || $r->state !== 'result') return;
        if (!in_array($id, $r->again, true)) $r->again[] = $id;
        $this->broadcastRoom($r);
        $this->maybeRematch($r);
    }

    private function maybeRematch(Room $r): void
    {
        if ($r->state !== 'result' || count($r->members) < 2) return;
        foreach ($r->members as $m) if (!in_array($m, $r->again, true)) return;
        $this->startGame($r);
    }

    private function gameRoom(int $id): ?Room
    {
        $r = $this->rooms[$this->roomOf[$id] ?? ''] ?? null;
        return ($r && $r->state === 'game' && $r->game) ? $r : null;
    }

    /** Optional cell hint {x, y} of move / hold / bomb messages: where the client's pony was (lag compensation). */
    private static function cell(array $m): array
    {
        $x = $m['x'] ?? null; $y = $m['y'] ?? null;
        return is_int($x) && is_int($y) && $x >= 0 && $y >= 0 && $x < Game::W && $y < Game::H ? [$x, $y] : [null, null];
    }

    /** A key press: one step (or buffered) and, with h=1, keep walking while the key is held. */
    private function move(int $id, string $d, int $seq, bool $hold, array $c = [null, null]): void
    {
        $r = $this->gameRoom($id);
        if (!$r || !isset(Game::DIRS[$d])) return;
        $now = $this->now();
        $r->game->requestMove($id, $d, $now, $seq, $c[0], $c[1]);
        if ($hold) $r->game->setHold($id, $d, $now, 0);
        // send right away so remote ponies start moving with minimal delay
        $this->sendSnap($r, $r->game->drainEvents());
    }

    /** Held direction changed: d = 'up'|'down'|'left'|'right', '' = all keys released. */
    private function hold(int $id, string $d, int $seq, array $c = [null, null]): void
    {
        $r = $this->gameRoom($id);
        if (!$r) return;
        $r->game->setHold($id, isset(Game::DIRS[$d]) ? $d : '', $this->now(), $seq, $c[0], $c[1]);
        $this->sendSnap($r, $r->game->drainEvents()); // a stop / turn is shown to the others right away
    }

    /** Chat text: valid UTF-8, no control / bidi-override characters, single line, <= CHAT_MAX characters. */
    public static function cleanText(string $s, int $max = self::CHAT_MAX): string
    {
        if ($s === '' || !preg_match('//u', $s)) return '';
        $s = preg_replace('/[\p{Cc}\x{2028}\x{2029}\x{200B}\x{200E}\x{200F}\x{202A}-\x{202E}\x{2060}-\x{2064}\x{2066}-\x{2069}\x{FEFF}\x{FFF9}-\x{FFFB}]/u', ' ', $s);
        $s = preg_replace('/(\p{M}{3})\p{M}+/u', '$1', $s);   // no "zalgo" towers of combining marks
        $s = trim(preg_replace('/\s+/u', ' ', $s));
        if (preg_match_all('/./us', $s, $mm) > $max) $s = rtrim(implode('', array_slice($mm[0], 0, $max)));
        return $s;
    }

    private function roomOfClient(int $id): ?Room { return $this->rooms[$this->roomOf[$id] ?? ''] ?? null; }

    private function chat(int $id, string $text): void
    {
        $r = $this->roomOfClient($id);
        if (!$r) { $this->err($id, 'no_room', 'Чат работает только в комнате'); return; }
        $text = self::cleanText($text);
        if ($text === '') return;
        $now = $this->now();
        $times = array_values(array_filter($this->chatTimes[$id] ?? [], fn($t) => $now - $t < self::CHAT_WINDOW_MS));
        if (count($times) >= self::CHAT_BURST) { $this->chatTimes[$id] = $times; $this->err($id, 'flood', 'Не так быстро! Подождите пару секунд.'); return; }
        $times[] = $now; $this->chatTimes[$id] = $times;
        $this->roomChat($r, ['t' => 'chat', 'id' => $id, 'nick' => $this->nick[$id], 'slot' => $r->slot[$id] ?? -1, 'text' => $text, 'ts' => time()]);
    }

    private function sysChat(Room $r, string $text): void { $this->roomChat($r, ['t' => 'chat', 'id' => 0, 'sys' => 1, 'text' => $text, 'ts' => time()]); }

    private function roomChat(Room $r, array $msg): void
    {
        $r->chat[] = $msg;
        if (count($r->chat) > self::CHAT_HISTORY) array_splice($r->chat, 0, count($r->chat) - self::CHAT_HISTORY);
        foreach ($r->members as $m) $this->send($m, $msg);
    }

    /** Quick emote shown above the pony (lobby card / garden): index into the client's emote list. */
    private function emote(int $id, int $e): void
    {
        $r = $this->roomOfClient($id);
        if (!$r || $e < 0 || $e >= self::EMOTES) return;
        $now = $this->now();
        if ($now - ($this->emoAt[$id] ?? -100000) < self::EMOTE_GAP_MS) return;
        $this->emoAt[$id] = $now;
        foreach ($r->members as $m) $this->send($m, ['t' => 'emo', 'id' => $id, 'e' => $e]);
    }

    private function roomMsg(Room $r): array
    {
        $ps = [];
        foreach ($r->members as $m) $ps[] = ['id' => $m, 'nick' => $this->nick[$m] ?? '?', 'slot' => $r->slot[$m], 'ready' => $r->ready[$m]];
        return ['t' => 'room', 'code' => $r->code, 'host' => $r->host, 'state' => $r->state, 'players' => $ps, 'again' => $r->again, 'public' => $r->public];
    }

    private function broadcastRoom(Room $r): void { $m = $this->roomMsg($r); foreach ($r->members as $id) $this->send($id, $m); }

    private function sendSnap(Room $r, array $events): void
    {
        $now = $this->now();
        $s = $r->game->snapshot($now);
        $s['t'] = 's'; $s['gid'] = $r->gid; $s['ev'] = $events;
        $json = json_encode($s, JSON_UNESCAPED_UNICODE);
        foreach ($r->members as $id) $this->ws->send($id, $json);
        $r->lastSend = $now; $r->dirty = false;
    }

    public function tick(): void
    {
        $now = $this->now();
        foreach ($this->rooms as $r) {
            if ($r->state !== 'game' || !$r->game) continue;
            $g = $r->game;
            $g->update($now);
            $ev = $g->drainEvents();
            $sliding = false; foreach ($g->bombs as $b) if ($b['mv'] !== '') { $sliding = true; break; }
            if ($ev || $r->dirty || $now - $r->lastSend >= ($sliding ? 40 : 100)) $this->sendSnap($r, $ev);
            if ($g->status === 'over') {
                $snap = $g->snapshot($now);
                $res = ['t' => 'result', 'gid' => $r->gid, 'winner' => $g->winner, 'players' => $snap['p']];
                foreach ($r->members as $id) $this->send($id, $res);
                $r->state = 'result'; $r->again = []; $r->game = null;
                if (count($r->members) < 2) $this->toLobby($r);
                $this->broadcastRoom($r);
            }
        }
    }

    public function api(string $path): ?array
    {
        if ($path === 'health') {
            return ['ok' => true, 'name' => 'Pony Wood Online', 'uptime' => time() - $this->started, 'rooms' => count($this->rooms),
                'players' => count($this->nick), 'php' => PHP_VERSION, 'memoryMB' => round(memory_get_usage(true) / 1048576, 1)];
        }
        if ($path === 'rooms') {
            $out = [];
            foreach ($this->rooms as $r) $out[] = ['code' => $r->public ? $r->code : null, 'public' => $r->public, 'state' => $r->state, 'players' => count($r->members), 'max' => 4];
            return ['rooms' => $out];
        }
        return null;
    }
}
