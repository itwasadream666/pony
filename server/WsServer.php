<?php
/*
 * Minimal dependency-free WebSocket (RFC 6455) + static HTTP server on one port.
 * Single process, non-blocking sockets, stream_select loop. State lives in RAM only.
 */
declare(strict_types=1);

final class Client
{
    public string $in = ''; public string $out = '';
    public bool $ws = false; public bool $closeAfterWrite = false;
    public string $frag = ''; public int $fragOp = 0;
    public float $lastSeen; public int $msgCount = 0; public float $msgWindow = 0;
    public function __construct(public int $id, public $sock, public string $ip) { $this->lastSeen = microtime(true); $this->msgWindow = $this->lastSeen; }
}

final class WsServer
{
    private $server;
    /** @var array<int,Client> */ private array $clients = [];
    /** @var array<int,Client> */ private array $byId = [];
    private int $nextId = 1;
    public $onOpen; public $onMessage; public $onClose; public $onApi;
    private const MIME = ['html' => 'text/html; charset=utf-8', 'css' => 'text/css; charset=utf-8', 'js' => 'application/javascript; charset=utf-8',
        'svg' => 'image/svg+xml', 'png' => 'image/png', 'jpg' => 'image/jpeg', 'ico' => 'image/x-icon', 'json' => 'application/json', 'txt' => 'text/plain; charset=utf-8',
        'md' => 'text/plain; charset=utf-8', 'woff2' => 'font/woff2', 'mp3' => 'audio/mpeg', 'ogg' => 'audio/ogg'];
    private const MAX_FRAME = 65536;

    public function __construct(private string $host, private int $port, private string $root, private string $base = '')
    {
        // tcp_nodelay: no Nagle buffering of the small game frames (works without ext-sockets; accepted sockets inherit it)
        $ctx = stream_context_create(['socket' => ['so_reuseport' => false, 'backlog' => 128, 'tcp_nodelay' => true]]);
        $this->server = @stream_socket_server("tcp://{$host}:{$port}", $errno, $errstr, STREAM_SERVER_BIND | STREAM_SERVER_LISTEN, $ctx);
        if (!$this->server) throw new RuntimeException("Cannot listen on {$host}:{$port}: {$errstr}");
        stream_set_blocking($this->server, false);
        $this->root = realpath($root) ?: $root;
    }

    public function count(): int { $n = 0; foreach ($this->clients as $c) if ($c->ws) $n++; return $n; }

    public function run(callable $tick, int $tickMs): void
    {
        $next = microtime(true) + $tickMs / 1000;
        while (true) {
            $read = [$this->server]; $write = []; $except = null;
            foreach ($this->clients as $c) { $read[] = $c->sock; if ($c->out !== '') $write[] = $c->sock; }
            $wait = max(0.0, $next - microtime(true));
            $n = @stream_select($read, $write, $except, 0, (int)($wait * 1e6));
            if ($n === false) { usleep(1000); }
            elseif ($n > 0) {
                foreach ($read as $s) {
                    if ($s === $this->server) { $this->accept(); continue; }
                    $c = $this->bySock($s); if (!$c) continue;
                    $data = @fread($s, 65536);
                    if ($data === false || ($data === '' && feof($s))) { $this->drop($c); continue; }
                    if ($data === '') continue;
                    $c->in .= $data; $c->lastSeen = microtime(true);
                    if (strlen($c->in) > 1 << 20) { $this->drop($c); continue; }
                    $c->ws ? $this->readFrames($c) : $this->readHttp($c);
                }
                foreach ($write as $s) { $c = $this->bySock($s); if ($c) $this->flush($c); }
            }
            $now = microtime(true);
            if ($now >= $next) {
                $tick();
                $next += $tickMs / 1000;
                if ($next < $now) $next = $now + $tickMs / 1000;
                foreach ($this->clients as $c) {
                    $idle = $now - $c->lastSeen;
                    if ((!$c->ws && $idle > 15) || ($c->ws && $idle > 30)) $this->drop($c);
                }
            }
        }
    }

    private function bySock($s): ?Client { return $this->clients[(int)$s] ?? null; }

    private function accept(): void
    {
        $s = @stream_socket_accept($this->server, 0, $peer);
        if (!$s) return;
        stream_set_blocking($s, false);
        if (function_exists('socket_import_stream')) { $sock = @socket_import_stream($s); if ($sock) @socket_set_option($sock, SOL_TCP, TCP_NODELAY, 1); }
        $c = new Client($this->nextId++, $s, (string)$peer);
        $this->clients[(int)$s] = $c; $this->byId[$c->id] = $c;
    }

    private function readHttp(Client $c): void
    {
        $p = strpos($c->in, "\r\n\r\n");
        if ($p === false) { if (strlen($c->in) > 16384) $this->drop($c); return; }
        $head = substr($c->in, 0, $p); $c->in = substr($c->in, $p + 4);
        $lines = explode("\r\n", $head);
        $req = explode(' ', array_shift($lines));
        $method = $req[0] ?? ''; $uri = $req[1] ?? '/';
        $h = [];
        foreach ($lines as $l) { $k = strpos($l, ':'); if ($k) $h[strtolower(trim(substr($l, 0, $k)))] = trim(substr($l, $k + 1)); }
        $path = parse_url($uri, PHP_URL_PATH) ?: '/';
        // works behind a reverse proxy that keeps a sub-folder prefix, e.g. /pony/ws, /pony/api/health
        if ($this->base !== '' && str_starts_with($path, $this->base . '/')) $path = substr($path, strlen($this->base));
        elseif ($this->base !== '' && $path === $this->base) $path = '/';
        $isWsPath = $path === '/ws' || str_ends_with($path, '/ws');
        if (($k = strpos($path, '/api/')) !== false && $k > 0) $path = substr($path, $k);
        if (isset($h['upgrade']) && strtolower($h['upgrade']) === 'websocket' && isset($h['sec-websocket-key'])) {
            if (!$isWsPath) { $this->http($c, 404, 'text/plain', 'Not found'); return; }
            $acc = base64_encode(sha1($h['sec-websocket-key'] . '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', true));
            $c->out .= "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {$acc}\r\n\r\n";
            $c->ws = true; $this->flush($c);
            if ($this->onOpen) ($this->onOpen)($c->id);
            if ($c->in !== '') $this->readFrames($c);
            return;
        }
        if ($method !== 'GET' && $method !== 'HEAD') { $this->http($c, 405, 'text/plain', 'Method not allowed'); return; }
        if (str_starts_with($path, '/api/')) {
            $res = $this->onApi ? ($this->onApi)(substr($path, 5)) : null;
            if ($res === null) $this->http($c, 404, 'application/json', '{"error":"not_found"}');
            else $this->http($c, 200, 'application/json', json_encode($res, JSON_UNESCAPED_UNICODE), ['Access-Control-Allow-Origin: *', 'Cache-Control: no-store']);
            return;
        }
        $this->serveStatic($c, rawurldecode($path), $method === 'HEAD');
    }

    private function serveStatic(Client $c, string $path, bool $head): void
    {
        if ($path === '/' || $path === '') $path = '/index.html';
        $first = explode('/', ltrim($path, '/'))[0];
        if (in_array($first, ['server', 'tests', '.git', 'vendor'], true) || str_contains($path, "\0")) { $this->http($c, 403, 'text/plain', 'Forbidden'); return; }
        $full = realpath($this->root . $path);
        $ext = strtolower(pathinfo((string)$full, PATHINFO_EXTENSION));
        if (!$full || !str_starts_with($full, $this->root . DIRECTORY_SEPARATOR) || !is_file($full) || !isset(self::MIME[$ext])) { $this->http($c, 404, 'text/plain', 'Not found'); return; }
        $body = (string)file_get_contents($full);
        $this->http($c, 200, self::MIME[$ext], $head ? '' : $body, ['Cache-Control: no-cache'], strlen($body));
    }

    private function http(Client $c, int $code, string $type, string $body, array $extra = [], ?int $len = null): void
    {
        $txt = [200 => 'OK', 403 => 'Forbidden', 404 => 'Not Found', 405 => 'Method Not Allowed'][$code] ?? 'OK';
        $c->out .= "HTTP/1.1 {$code} {$txt}\r\nContent-Type: {$type}\r\nContent-Length: " . ($len ?? strlen($body)) . "\r\nConnection: close\r\n"
            . ($extra ? implode("\r\n", $extra) . "\r\n" : '') . "\r\n" . $body;
        $c->closeAfterWrite = true;
        $this->flush($c);
    }

    private function readFrames(Client $c): void
    {
        while (true) {
            $len = strlen($c->in);
            if ($len < 2) return;
            $b0 = ord($c->in[0]); $b1 = ord($c->in[1]);
            $fin = ($b0 & 0x80) !== 0; $op = $b0 & 0x0F; $masked = ($b1 & 0x80) !== 0; $pl = $b1 & 0x7F; $off = 2;
            if ($pl === 126) { if ($len < 4) return; $pl = unpack('n', substr($c->in, 2, 2))[1]; $off = 4; }
            elseif ($pl === 127) { if ($len < 10) return; $pl = unpack('J', substr($c->in, 2, 8))[1]; $off = 10; }
            if ($pl > self::MAX_FRAME || !$masked) { $this->closeWs($c, 1009); return; }
            if ($len < $off + 4 + $pl) return;
            $mask = substr($c->in, $off, 4);
            $payload = substr($c->in, $off + 4, $pl);
            $c->in = (string)substr($c->in, $off + 4 + $pl);
            if ($pl > 0) $payload ^= substr(str_repeat($mask, intdiv($pl, 4) + 1), 0, $pl);
            switch ($op) {
                case 0x0:
                    $c->frag .= $payload;
                    if (strlen($c->frag) > self::MAX_FRAME) { $this->closeWs($c, 1009); return; }
                    if ($fin) { $m = $c->frag; $c->frag = ''; $this->message($c, $m); }
                    break;
                case 0x1: case 0x2:
                    if ($fin) $this->message($c, $payload); else { $c->frag = $payload; $c->fragOp = $op; }
                    break;
                case 0x8: $this->closeWs($c, 1000); return;
                case 0x9: $c->out .= $this->frame($payload, 0xA); $this->flush($c); break;
                case 0xA: break;
                default: $this->closeWs($c, 1002); return;
            }
            if (!isset($this->clients[(int)$c->sock])) return;
        }
    }

    private function message(Client $c, string $m): void
    {
        $now = microtime(true);
        if ($now - $c->msgWindow > 1) { $c->msgWindow = $now; $c->msgCount = 0; }
        if (++$c->msgCount > 80) return; // simple flood protection
        if ($this->onMessage) ($this->onMessage)($c->id, $m);
    }

    private function frame(string $payload, int $op = 0x1): string
    {
        $l = strlen($payload);
        if ($l < 126) $h = chr(0x80 | $op) . chr($l);
        elseif ($l < 65536) $h = chr(0x80 | $op) . chr(126) . pack('n', $l);
        else $h = chr(0x80 | $op) . chr(127) . pack('J', $l);
        return $h . $payload;
    }

    public function send(int $id, string $text): void
    {
        $c = $this->byId[$id] ?? null;
        if (!$c || !$c->ws) return;
        $c->out .= $this->frame($text);
        if (strlen($c->out) > 4 << 20) { $this->drop($c); return; } // too slow client
        $this->flush($c);
    }

    private function closeWs(Client $c, int $code): void
    {
        $c->out .= $this->frame(pack('n', $code), 0x8);
        $c->closeAfterWrite = true;
        $this->flush($c);
    }

    private function flush(Client $c): void
    {
        if ($c->out !== '') {
            $w = @fwrite($c->sock, $c->out);
            if ($w === false) { $this->drop($c); return; }
            if ($w > 0) $c->out = (string)substr($c->out, $w);
        }
        if ($c->out === '' && $c->closeAfterWrite) $this->drop($c);
    }

    private function drop(Client $c): void
    {
        $k = (int)$c->sock;
        if (!isset($this->clients[$k])) return;
        unset($this->clients[$k], $this->byId[$c->id]);
        @fclose($c->sock);
        if ($c->ws && $this->onClose) ($this->onClose)($c->id);
    }
}
