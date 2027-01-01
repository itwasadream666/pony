// Integration test: starts `php server/server.php` and plays through the protocol with WebSocket clients.
// Run: node tests/server.test.js   (Node 22+ has a global WebSocket)
const { spawn } = require('child_process'); const path = require('path'); const net = require('net');
const PORT = 8099, URL = `ws://127.0.0.1:${PORT}/ws`, HTTP = `http://127.0.0.1:${PORT}`;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(10); } return !!fn(); };
const take = (c, pred) => { const out = c.msgs.filter(pred); c.msgs = c.msgs.filter(m => !pred(m)); return out; };
const E = require('../js/engine.js');

function client(nick) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(URL), c = { ws, msgs: [], waiters: [], nick };
    c.send = o => ws.send(JSON.stringify(o));
    c.wait = (pred, ms = 3000) => new Promise((r, j) => {
      const found = c.msgs.find(pred); if (found) { c.msgs.splice(c.msgs.indexOf(found), 1); return r(found); }
      const w = { pred, r }; c.waiters.push(w); setTimeout(() => { const i = c.waiters.indexOf(w); if (i >= 0) { c.waiters.splice(i, 1); j(new Error(nick + ' timeout waiting')); } }, ms);
    });
    c.last = null;
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 's') c.last = m; const w = c.waiters.find(w => w.pred(m)); if (w) { c.waiters.splice(c.waiters.indexOf(w), 1); w.r(m); } else c.msgs.push(m); if (c.msgs.length > 400) c.msgs.splice(0, 200); };
    ws.onopen = () => { c.send({ t: 'hello', nick }); res(c); };
    ws.onerror = rej;
  });
}
const me = (c, id) => c.last.p.find(p => p.id === id);

(async () => {
  const srv = spawn('php', [path.join(__dirname, '../server/server.php'), `--port=${PORT}`, '--host=127.0.0.1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let errLog = ''; srv.stderr.on('data', d => errLog += d);
  for (let i = 0; i < 50; i++) { await sleep(100); try { const r = await fetch(HTTP + '/api/health'); if (r.ok) break; } catch (e) {} }
  try {
    console.log('HTTP');
    let r = await fetch(HTTP + '/'); ok(r.status === 200 && (await r.text()).includes('Pony Wood Online'), 'GET / serves index.html');
    r = await fetch(HTTP + '/js/engine.js'); ok(r.status === 200 && r.headers.get('content-type').includes('javascript'), 'serves js with mime type');
    r = await fetch(HTTP + '/api/health'); const h = await r.json(); ok(h.ok === true, '/api/health ok');
    r = await fetch(HTTP + '/server/Game.php'); ok(r.status === 403, 'server sources are not served (403)');
    r = await fetch(HTTP + '/%2e%2e/%2e%2e/etc/passwd'); ok(r.status === 404 || r.status === 403, 'path traversal blocked');

    console.log('Lobby');
    const A = await client('Аня'), B = await client('Боб'), C = await client('Ceя'), D = await client('Дина');
    const wA = await A.wait(m => m.t === 'welcome'), wB = await B.wait(m => m.t === 'welcome'), wC = await C.wait(m => m.t === 'welcome'); await D.wait(m => m.t === 'welcome');
    ok(wA.nick === 'Аня', 'nick registration (cyrillic ok)');
    const dup = await client('аня'); const de = await dup.wait(m => m.t === 'error'); ok(de.code === 'nick_taken', 'duplicate nick rejected (case-insensitive)'); dup.ws.close();
    const bad = await client('x'); ok((await bad.wait(m => m.t === 'error')).code === 'bad_nick', 'too short nick rejected'); bad.ws.close();
    A.send({ t: 'create' }); const room = await A.wait(m => m.t === 'room'); ok(/^[A-Z0-9]{4}$/.test(room.code), 'room created with code ' + room.code);
    B.send({ t: 'join', code: room.code.toLowerCase() }); C.send({ t: 'join', code: room.code }); D.send({ t: 'join', code: room.code });
    const r4 = await A.wait(m => m.t === 'room' && m.players.length === 4); ok(r4.players.map(p => p.slot).sort().join() === '0,1,2,3', '4 players, unique slots');
    const E5 = await client('Ева'); await E5.wait(m => m.t === 'welcome'); E5.send({ t: 'join', code: room.code }); ok((await E5.wait(m => m.t === 'error')).code === 'full', '5th player rejected (max 4)');
    E5.send({ t: 'join', code: 'ZZZZ' }); ok((await E5.wait(m => m.t === 'error')).code === 'no_room', 'unknown code rejected');

    console.log('Chat & smileys');
    const hB = await B.wait(m => m.t === 'chat_hist');
    ok(hB.code === room.code && hB.list.some(x => x.sys && x.text === 'Аня входит в комнату'), 'join sends the room chat history (chat_hist)');
    ok(!!(await A.wait(m => m.t === 'chat' && m.sys === 1 && m.text === 'Дина входит в комнату')), 'system line when a player joins');
    A.send({ t: 'chat', text: 'Привет всем 😀' });
    const cB = await B.wait(m => m.t === 'chat' && m.id === wA.id), cA = await A.wait(m => m.t === 'chat' && m.id === wA.id);
    ok(cB.text === 'Привет всем 😀' && cB.nick === 'Аня' && cB.slot === 0 && cA.text === cB.text, 'chat message goes to everyone in the room (nick, slot, emoji kept)');
    A.send({ t: 'chat', text: '  a\u0000b\u202Ec\n\n d  ' + 'я'.repeat(300) });
    const cS = await B.wait(m => m.t === 'chat' && m.id === wA.id);
    ok(cS.text.startsWith('a b c d я') && [...cS.text].length === 140 && !/[\u0000-\u001f\u202a-\u202e]/.test(cS.text), 'chat text sanitized: control / bidi chars removed, max 140 characters');
    A.send({ t: 'chat', text: '   \n\t ' }); A.send({ t: 'chat', text: 42 }); A.send({ t: 'chat', text: 'z' + '\u0301'.repeat(12) });
    const cZ = await B.wait(m => m.t === 'chat' && m.id === wA.id);
    ok(cZ.text === 'z' + '\u0301'.repeat(3), 'empty / non-string messages ignored, towers of combining marks cut');
    for (let i = 1; i <= 7; i++) B.send({ t: 'chat', text: 'f' + i });
    const fe = await B.wait(m => m.t === 'error' && m.code === 'flood'); await sleep(150);
    const got = take(A, m => m.t === 'chat' && m.id === wB.id).map(m => m.text);
    ok(!!fe && got.join() === 'f1,f2,f3,f4,f5,f6', 'flood control: 7th message within 8 s rejected (' + got.join() + ')');
    E5.send({ t: 'chat', text: 'кто здесь?' }); ok(!!(await E5.wait(m => m.t === 'error' && m.code === 'no_room')), 'chat outside a room rejected');
    A.send({ t: 'emo', e: 2 }); A.send({ t: 'emo', e: 3 }); A.send({ t: 'emo', e: 99 }); A.send({ t: 'emo', e: '1' });
    const e1 = await C.wait(m => m.t === 'emo' && m.id === wA.id); ok(e1.e === 2, 'smiley broadcast to the room');
    await sleep(650); A.send({ t: 'emo', e: 5 });
    const e2 = await C.wait(m => m.t === 'emo' && m.id === wA.id); ok(e2.e === 5, 'smiley rate limit (600 ms), invalid indexes ignored');
    A.send({ t: 'ready', v: true }); B.send({ t: 'ready', v: true }); C.send({ t: 'ready', v: true });
    await sleep(150); ok(!A.last, 'no start until everyone is ready');
    D.send({ t: 'ready', v: true });
    const s0 = await A.wait(m => m.t === 's'); ok(s0.st === 'countdown' && s0.p.length === 4, 'all ready -> game starts with countdown');
    const gid1 = s0.gid;
    A.send({ t: 'move', d: 'right', s: 1 }); await sleep(100); ok(me(A, wA.id).x === 0, 'moves ignored during countdown');

    console.log('Gameplay sync');
    await A.wait(m => m.t === 's' && m.st === 'playing', 4000);
    // clear a path deterministically is impossible from outside; (1,0) and (0,1) are always free (spawn safe zone)
    A.send({ t: 'move', d: 'right', s: 2 }); await sleep(60);
    let pa = me(A, wA.id); ok(pa.x === 1 && pa.y === 0 && pa.q === 2, 'one move = one cell, ack seq 2');
    ok(me(B, wA.id).x === 1, 'other clients see the same position');
    C.send({ t: 'chat', text: 'в игре' }); ok(!!(await A.wait(m => m.t === 'chat' && m.id === wC.id && m.text === 'в игре')), 'chat works during the game');
    await sleep(250);
    for (let i = 0; i < 6; i++) A.send({ t: 'move', d: i % 2 ? 'right' : 'left', s: 3 + i });
    await sleep(600); pa = me(A, wA.id);
    ok(Math.abs(pa.x - 1) <= 1 && pa.y === 0 && Number.isInteger(pa.x), 'burst of 6 moves -> at most 2 steps, integer cell (x=' + pa.x + ')');
    ok(pa.q === 8, 'all seqs acknowledged (q=' + pa.q + ')');
    // back to (1,0) then bomb and hide at (0,1)
    while (me(A, wA.id).x !== 1) { A.send({ t: 'move', d: me(A, wA.id).x > 1 ? 'left' : 'right', s: 20 }); await sleep(260); }
    A.send({ t: 'hold', d: '', s: 21, x: 'x', y: -5 }); A.send({ t: 'move', d: 'up', s: 22, x: 99, y: 1.5 }); await sleep(80); // malformed cell hints are ignored
    ok(me(A, wA.id).x === 1 && me(A, wA.id).q === 22, 'malformed lag-compensation hints are ignored');
    A.send({ t: 'bomb', x: 7, y: 9 }); await sleep(80); // a hint far from the pony falls back to its own cell
    ok(A.last.bm.length === 1 && A.last.bm[0][1] === 1 && A.last.bm[0][2] === 0, 'bomb placed at (1,0) (far hint ignored)');
    ok(A.last.ev.some(e => e.e === 'bomb'), 'the bomb snapshot goes out at once, with the event');
    A.send({ t: 'bomb' }); await sleep(60); ok(A.last.bm.length === 1, 'bomb limit enforced by server');
    // (0,0) is always free (spawn safe zone): step off the bomb, then try to walk back onto it
    A.send({ t: 'move', d: 'left', s: 30 }); await sleep(300);
    A.send({ t: 'move', d: 'right', s: 31 }); await sleep(300);
    ok(me(A, wA.id).x === 0, 'cannot walk back into a bomb (x=' + me(A, wA.id).x + ')');
    A.send({ t: 'move', d: 'down', s: 32 }); await sleep(260);
    const boom = await A.wait(m => m.t === 's' && m.ev.some(e => e.e === 'boom'), 3500); ok(boom.fl.length > 0, 'bomb exploded on the server timer, flames broadcast');

    console.log('Hold to walk');
    await until(() => A.last.fl.length === 0 && A.last.bm.length === 0, 3000);
    A.send({ t: 'move', d: 'up', s: 40 });
    ok(await until(() => me(A, wA.id).x === 0 && me(A, wA.id).y === 0, 800), 'tap up -> (0,0)');
    await sleep(me(A, wA.id).sd + 50);
    // free run to the right of (0,0): (1,0) is the spawn zone, (2,0) was cleared by the explosion
    let run = 0; while (run + 1 < E.W && A.last.g.charAt(run + 1) === '0') run++;
    const sd = me(A, wA.id).sd, t0 = Date.now();
    A.send({ t: 'move', d: 'right', s: 41, h: 1 });
    await sleep(50); ok(me(A, wA.id).h === 'right' && me(A, wA.id).x === 1, 'move {h:1} = step at once + keep walking (snapshot h=right)');
    const reached = await until(() => me(A, wA.id).x === run, run * sd + 800), tWalk = Date.now() - t0;
    await sleep(sd + 200);
    ok(run >= 2 && reached && me(A, wA.id).x === run && me(B, wA.id).x === run, `held key walks cell by cell until blocked: ${run} cells, others see the same`);
    ok(tWalk <= (run - 1) * sd + 150, `walking is even, no stalls between cells (${run - 1} steps in ${tWalk} ms, step ${sd} ms)`);
    A.send({ t: 'hold', d: '', s: 42 }); await sleep(80);
    ok(me(A, wA.id).h === '' && me(A, wA.id).q === 42, 'hold {d:""} = released (h empty, seq acknowledged)');
    const sd2 = me(A, wA.id).sd, x0 = me(A, wA.id).x;
    A.send({ t: 'move', d: 'left', s: 43, h: 1 }); await sleep(Math.round(sd2 * 1.5)); A.send({ t: 'hold', d: '', s: 44 }); await sleep(sd2 + 250);
    ok(x0 - me(A, wA.id).x === 2, 'release during the 2nd step -> stops on the next cell (moved ' + (x0 - me(A, wA.id).x) + ')');
    const x1 = me(A, wA.id).x;
    A.send({ t: 'move', d: 'right', s: 45, h: 1 }); await sleep(30); A.send({ t: 'hold', d: '', s: 46 }); await sleep(sd2 + 250);
    ok(me(A, wA.id).x === x1 + 1 && me(A, wA.id).q === 46, 'short tap (press + release) = exactly one cell');

    console.log('Disconnect / surrender / result');
    D.ws.close(); const dd = await A.wait(m => m.t === 's' && m.ev.some(e => e.e === 'surrender'), 2000); ok(!!dd, 'disconnected player is eliminated');
    ok(!!(await A.wait(m => m.t === 'chat' && m.sys === 1 && m.text === 'Дина выходит из комнаты', 2000)), 'system line when a player leaves');
    B.send({ t: 'surrender' }); C.send({ t: 'surrender' });
    const res = await A.wait(m => m.t === 'result', 5000);
    ok(res.winner === wA.id || res.winner === -1, 'result broadcast (winner ' + res.winner + ')');
    const rr = await B.wait(m => m.t === 'room' && m.state === 'result', 2000); ok(rr.players.length === 3, 'room in result state with 3 players');
    console.log('Rematch');
    B.send({ t: 'again' }); const ch = await A.wait(m => m.t === 'room' && m.again.length === 1); ok(ch.again[0] !== wA.id, 'A is notified that the opponent wants a rematch');
    A.send({ t: 'again' }); C.send({ t: 'again' });
    const s2 = await A.wait(m => m.t === 's' && m.gid !== gid1, 3000); ok(s2.st === 'countdown' && s2.p.length === 3, 'rematch starts a new game for 3 players');
    A.send({ t: 'move', d: 'down', s: 1, h: 1 }); await sleep(100);
    ok(me(A, wA.id).h === 'down' && me(A, wA.id).y === 0, 'key held during the countdown is remembered (no step yet)');
    await until(() => A.last.st === 'playing', 4000); await sleep(120);
    ok(me(A, wA.id).y === 1, 'held key starts walking right at GO');
    A.send({ t: 'hold', d: '', s: 2 });

    console.log('Quick match & robustness');
    const Q1 = await client('Квик1'), Q2 = await client('Квик2'); await Q1.wait(m => m.t === 'welcome'); await Q2.wait(m => m.t === 'welcome');
    Q1.send({ t: 'quick' }); const q1 = await Q1.wait(m => m.t === 'room'); Q2.send({ t: 'quick' }); const q2 = await Q2.wait(m => m.t === 'room');
    ok(q1.code === q2.code, 'quick match puts two players in the same public room');
    const raw = new net.Socket(); await new Promise(r => raw.connect(PORT, '127.0.0.1', r));
    raw.write('GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n');
    await sleep(100); raw.write(Buffer.from([0x81, 0x05, 0x68, 0x65, 0x6c, 0x6c, 0x6f])); // unmasked frame = protocol violation
    await sleep(200); Q1.send({ t: 'ping', c: 1 }); const pong = await Q1.wait(m => m.t === 'pong'); ok(!!pong, 'server survives protocol violations from another socket');
    Q1.ws.send('not json {{{'); Q1.send({ t: 'move', d: 'nowhere' }); Q1.send({ t: 'ping', c: 2 }); ok(!!(await Q1.wait(m => m.t === 'pong')), 'garbage messages ignored');
    r = await fetch(HTTP + '/api/rooms'); const rooms = await r.json(); ok(rooms.rooms.length >= 2, '/api/rooms lists rooms in memory');
    [A, B, C, E5, Q1, Q2].forEach(c => c.ws.close()); raw.destroy();
    await sleep(300);
    r = await fetch(HTTP + '/api/health'); const h2 = await r.json(); ok(h2.players === 0 && h2.rooms === 0, 'all rooms & nicks freed after disconnect (RAM only)');
  } catch (e) { fail++; console.log('  FAIL exception: ' + e.message); }
  srv.kill();
  if (errLog.trim()) console.log('server stderr:\n' + errLog);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
