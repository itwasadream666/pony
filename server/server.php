<?php
/*
 * Pony Wood Online — game server.
 *   php server/server.php [--host=0.0.0.0] [--port=8080] [--base=/pony]
 *   --base: URL prefix kept by a reverse proxy (WebSocket also accepted on any path ending in /ws)
 * Serves the game (http://HOST:PORT/), the JSON API (/api/health, /api/rooms)
 * and the WebSocket endpoint (ws://HOST:PORT/ws). No database: RAM only.
 */
declare(strict_types=1);
error_reporting(E_ALL);
ini_set('display_errors', 'stderr');
ini_set('memory_limit', '256M');
set_time_limit(0);
if (PHP_SAPI !== 'cli') { http_response_code(500); exit("Run from the command line: php server/server.php\n"); }

require __DIR__ . '/Game.php';
require __DIR__ . '/WsServer.php';
require __DIR__ . '/Lobby.php';

$opt = getopt('', ['host::', 'port::', 'base::']);
$host = (string)($opt['host'] ?? getenv('PW_HOST') ?: '0.0.0.0');
$port = (int)($opt['port'] ?? getenv('PW_PORT') ?: 8080);

$base = rtrim('/' . trim((string)($opt['base'] ?? getenv('PW_BASE') ?: ''), '/'), '/');
$ws = new WsServer($host, $port, dirname(__DIR__), $base);
$lobby = new Lobby($ws);
$ws->onOpen = fn(int $id) => $lobby->onOpen($id);
$ws->onClose = fn(int $id) => $lobby->onClose($id);
$ws->onMessage = function (int $id, string $m) use ($lobby) {
    try { $lobby->onMessage($id, $m); } catch (Throwable $e) { fwrite(STDERR, '[error] ' . $e->getMessage() . ' @' . $e->getFile() . ':' . $e->getLine() . "\n"); }
};
$ws->onApi = fn(string $path) => $lobby->api($path);

$shown = $host === '0.0.0.0' ? 'localhost' : $host;
fwrite(STDOUT, "Pony Wood Online server (listening on {$host}:{$port})\n  game:      http://{$shown}:{$port}{$base}/\n  websocket: ws://{$shown}:{$port}{$base}/ws\n  api:       http://{$shown}:{$port}{$base}/api/health\n"
    . "Behind nginx/Apache over HTTPS, proxy <site>{$base}/ws to this port (see README, section VPS).\nPress Ctrl+C to stop.\n");
$ws->run(function () use ($lobby) {
    try { $lobby->tick(); } catch (Throwable $e) { fwrite(STDERR, '[tick error] ' . $e->getMessage() . "\n"); }
}, 20);
