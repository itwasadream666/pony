// Two real browser windows play online through the PHP server. Run from /data: node pony-wood-online/tests/e2e.online.js
const { chromium } = require('playwright'); const { spawn } = require('child_process'); const path = require('path');
const PORT = 8098, sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const seen = (p, fn, arg, ms = 3000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const logHas = (p, text, ms) => seen(p, t => document.getElementById('chat-log').textContent.includes(t), text, ms);
(async () => {
  const srv = spawn('php', [path.join(__dirname, '../server/server.php'), `--port=${PORT}`], { stdio: 'ignore' });
  await sleep(700);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/local/bin/chromium' });
  const errors = [];
  async function player(nick) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 720 } }); const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(nick + ': ' + e.message));
    await p.goto(`http://localhost:${PORT}/`); await p.fill('#reg-nick', nick); await p.click('#form-register button');
    await p.click('[data-go=online]'); return p;
  }
  // hold a key like a human: keydown + auto-repeat keydowns, then keyup
  async function holdKey(p, key, ms) {
    const t0 = Date.now(); await p.keyboard.down(key);
    while (Date.now() - t0 < ms - 35) { await sleep(35); await p.keyboard.down(key); }
    await sleep(Math.max(0, ms - (Date.now() - t0))); await p.keyboard.up(key);
  }
  try {
    const p1 = await player('Пинки'), p2 = await player('Блюбелл');
    ok(await p1.inputValue('#on-url') === `ws://localhost:${PORT}/ws`, 'server URL auto-detected from page host');
    await p1.click('#on-create'); await p1.waitForSelector('#scr-lobby.active');
    const code = (await p1.textContent('#lb-code')).trim(); ok(/^[A-Z0-9]{4}$/.test(code), 'room code shown: ' + code);
    await p2.fill('#on-code', code); await p2.click('#on-join'); await p2.waitForSelector('#scr-lobby.active');
    await p1.waitForFunction(() => document.querySelectorAll('#lb-slots .slot:not(.empty)').length === 2);
    ok(true, 'both players visible in lobby');

    console.log('Lobby chat');
    ok(await p1.isVisible('#chat-log') && await p1.evaluate(() => PW.chat.mode) === 'lobby', 'chat panel shown in the lobby');
    ok(await logHas(p2, 'Пинки входит в комнату'), 'the joining player gets the chat history');
    ok(await logHas(p1, 'Блюбелл входит в комнату'), 'system line "… входит в комнату"');
    await p1.click('#chat-input'); await p1.keyboard.type('Привет! Готова? 😀'); await p1.keyboard.press('Enter');
    ok(await logHas(p2, 'Пинки: Привет! Готова? 😀'), 'message typed in window 1 appears in window 2');
    ok(await p1.inputValue('#chat-input') === '' && await logHas(p1, 'Пинки: Привет! Готова? 😀'), 'input cleared, own message shown');
    await p2.click('#chat-smile'); ok(await p2.isVisible('#chat-picker'), 'smiley picker opens');
    await p2.locator('#cp-all button', { hasText: '🦄' }).click(); await p2.keyboard.type(' ура');
    await p2.screenshot({ path: '/data/shots/20b-lobby-picker.png' });
    await p2.click('#chat-send');
    ok(await logHas(p1, 'Блюбелл: 🦄 ура'), 'emoji from the picker sent');
    await p2.keyboard.press('Escape'); await p2.keyboard.press('Escape');
    ok(await p2.evaluate(() => document.activeElement.id !== 'chat-input' && !PW.chat.pickerOpen()), 'Esc closes the picker, then leaves the input');
    await p2.keyboard.press('Digit2');
    ok(await seen(p1, () => [...document.querySelectorAll('#lb-slots .emo-bubble')].some(e => e.textContent === '😂')), 'key 2 in the lobby: smiley over the card in the other window');
    await p1.click('#chat-quick button:nth-child(8)');
    ok(await seen(p2, () => [...document.querySelectorAll('#lb-slots .emo-bubble')].some(e => e.textContent === '👍')), 'quick smiley button works');
    await sleep(150); await p1.screenshot({ path: '/data/shots/20-lobby.png' });

    await p1.click('#lb-ready'); await p2.click('#lb-ready');
    await p1.waitForSelector('#scr-game.active', { timeout: 3000 }); await p2.waitForSelector('#scr-game.active', { timeout: 3000 });
    ok(true, 'game screen opened on both after ready');
    ok(await p1.evaluate(() => PW.chat.mode) === 'game' && await logHas(p1, 'Блюбелл: 🦄 ура', 500), 'chat continues in the game (same room log)');
    await p1.waitForFunction(() => PW.match && PW.match.snap && PW.match.snap.st === 'playing', null, { timeout: 5000 });
    const id1 = await p1.evaluate(() => PW.match.me);
    const st = p => p.evaluate(() => { const m = PW.match, s = m.mine(); return { srv: [s.x, s.y], pred: [m.pred.x, m.pred.y], q: s.q, h: s.h, sd: s.sd, a: s.a }; });
    const otherX = () => p2.evaluate(id => PW.match.snap.p.find(p => p.id === id).x, id1);
    await p1.keyboard.press('ArrowRight'); await sleep(60);
    const a = await st(p1); ok(a.pred[0] === 1, 'local prediction moves instantly (pred x=' + a.pred[0] + ')');
    await sleep(300); const b = await st(p1); ok(b.srv[0] === 1 && b.pred[0] === 1, 'server confirms the step');
    ok(await otherX() === 1, 'second window sees pink pony at x=1');

    console.log('Chat & smileys in the game');
    await p1.keyboard.press('Enter'); ok(await p1.evaluate(() => document.activeElement.id === 'chat-input'), 'Enter opens the chat input');
    await p1.keyboard.type('gg wp'); await p1.keyboard.press('ArrowLeft'); await sleep(300);
    const c0 = await st(p1); ok(c0.pred[0] === 1 && c0.srv[0] === 1, 'arrows while typing do not move the pony');
    await p1.keyboard.press('End'); await p1.keyboard.type(' 🌸'); await p1.keyboard.press('Enter');
    ok(await logHas(p2, 'Пинки: gg wp 🌸'), 'in-game message delivered to the other window');
    ok(await p1.evaluate(() => document.activeElement.id !== 'chat-input'), 'after sending, the keys control the pony again');
    await p1.keyboard.press('Digit1');
    ok(await seen(p2, id => PW.match.emos[id] && PW.match.emos[id].e === 0, id1), 'key 1: smiley sent to the other window');
    await sleep(120);
    ok(await p2.evaluate(id => PW.match.view.players.some(q => q.id === id && q.emo === '😀'), id1), 'smiley drawn above the pony');
    await p2.screenshot({ path: '/data/shots/24-game-chat.png' });

    console.log('Hold to walk online');
    // clear a corridor with our own bomb at (1,0) (it always destroys (2,0)) and hide at (0,1)
    await p1.evaluate(() => { window.__g = -1; window.__dings = 0; const A = PWAudio, pl = A.play.bind(A); A.play = (n, ...r) => { if (n === 'bomb') window.__dings++; return pl(n, ...r); };
      window.addEventListener('keydown', e => { if (e.code === 'Space') window.__g = PW.match.ghosts.length; }); });
    await p1.keyboard.press('Space'); await sleep(80);
    ok(await p1.evaluate(() => PW.match.snap.bm.length) === 1, 'bomb placed');
    const gh = await p1.evaluate(() => [window.__g, PW.match.ghosts.length, PW.match.view.bombs.length, window.__dings]);
    ok(gh[0] === 1 && gh[1] === 0 && gh[2] === 1 && gh[3] === 1, 'own bomb drawn and "ding" right on the key press, then replaced by the server bomb (one bomb, one sound) ' + JSON.stringify(gh));
    await p1.keyboard.press('ArrowLeft'); await sleep(240); await p1.keyboard.press('ArrowDown'); await sleep(240);
    ok(await seen(p1, () => PW.match.snap.bm.length === 0 && PW.match.snap.fl.length === 0, null, 5000) && (await st(p1)).a, 'exploded, pony safe at (0,1)');
    await p1.keyboard.press('ArrowUp'); await sleep(320);
    const run = await p1.evaluate(() => { const g = PW.match.snap.g; let r = 0; while (r + 1 < PWEngine.W && g.charAt(r + 1) === '0') r++; return r; });
    const s0 = await st(p1), corr0 = await p1.evaluate(() => PW.match.corrections);
    ok(s0.srv.join() === '0,0' && s0.pred.join() === '0,0' && run >= 2, 'at (0,0), free run of ' + run + ' cells to the right');
    await holdKey(p1, 'ArrowRight', run * s0.sd + 250); await sleep(450);
    let s = await st(p1);
    ok(s.srv[0] === run && s.pred[0] === run && await otherX() === run, `holding → walks ${run} cells to the wall (server ${s.srv}, prediction ${s.pred}, other window agrees)`);
    ok(await p1.evaluate(() => PW.match.corrections) === corr0, 'no prediction corrections while walking');
    await sleep(500); s = await st(p1); ok(s.srv[0] === run && s.h === '' && !(await p1.evaluate(() => PW.input.holding)), 'released: stands still, server hold cleared');
    await holdKey(p1, 'ArrowLeft', Math.round(s0.sd * 1.5)); await sleep(s0.sd + 350);
    s = await st(p1); ok(s.srv[0] === run - 2 && s.pred[0] === run - 2, 'release during the 2nd step → stops on the next cell (x=' + s.srv[0] + ')');
    await p1.keyboard.press('ArrowRight'); await sleep(s0.sd + 300);
    s = await st(p1); ok(s.srv[0] === run - 1 && s.pred[0] === run - 1, 'short tap = exactly one cell');
    // typing in the chat never keeps the pony walking
    await p1.keyboard.down('ArrowLeft'); await sleep(60); await p1.keyboard.press('Enter'); await sleep(s0.sd + 300); await p1.keyboard.up('ArrowLeft');
    s = await st(p1); ok(s.h === '' && s.srv[0] === s.pred[0] && run - 1 - s.srv[0] <= 1, 'opening the chat releases the held key (x=' + s.srv[0] + ')');
    await p1.keyboard.press('Escape');
    // rapid taps: 4 taps in ~120ms
    for (let i = 0; i < 4; i++) { await p1.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight'); await sleep(30); }
    await sleep(700); const d = await st(p1); ok(d.srv[0] === d.pred[0] && d.srv[1] === d.pred[1], 'prediction and server agree after rapid taps ' + JSON.stringify(d));
    // focus loss while holding a key: released on the server, no ghost walking
    await p1.keyboard.down('ArrowLeft'); await sleep(40);
    await p1.evaluate(() => window.dispatchEvent(new Event('blur'))); await p1.keyboard.up('ArrowLeft'); await sleep(600);
    const e1 = await st(p1); await sleep(400); const e2 = await st(p1);
    ok(e1.h === '' && e1.srv.join() === e2.srv.join() && e2.srv.join() === e2.pred.join(), 'blur releases a held key online ' + JSON.stringify(e2));

    const link = await p1.evaluate(() => [document.getElementById('g-ping').className, document.getElementById('g-ping').textContent]);
    ok(/q-(good|ok)/.test(link[0]) && /^\d+ мс/.test(link[1]), 'connection badge: ping and quality colour ' + JSON.stringify(link));
    console.log('Bombs, result, rematch');
    await p2.keyboard.press('ArrowUp'); await sleep(250); await p2.keyboard.press('Space'); await sleep(100);
    ok(await p1.evaluate(() => PW.match.snap.bm.length) === 1, 'bomb from window 2 visible in window 1');
    await p2.keyboard.press('ArrowDown'); await sleep(230); await p2.keyboard.press('ArrowLeft'); await sleep(230); await p2.keyboard.press('ArrowLeft');
    await p1.waitForFunction(() => PW.match.snap.fl.length > 0, null, { timeout: 4000 }); await sleep(80);
    await p1.screenshot({ path: '/data/shots/21-online-p1.png' }); await p2.screenshot({ path: '/data/shots/22-online-p2.png' });
    ok(true, 'explosion synchronized');
    await p2.click('#g-surrender'); await p2.click('#g-yes');
    await p1.waitForSelector('#scr-result.active', { timeout: 5000 }); await p2.waitForSelector('#scr-result.active', { timeout: 5000 });
    ok((await p1.textContent('#rs-title')).includes('Победа'), 'window 1: Победа!'); ok((await p2.textContent('#rs-title')).includes('Поражение'), 'window 2: Поражение');
    ok(await p2.evaluate(() => PW.chat.mode) === 'result', 'chat on the result screen');
    await p2.click('#chat-input'); await p2.keyboard.type('реванш? 😎'); await p2.keyboard.press('Enter');
    ok(await logHas(p1, 'Блюбелл: реванш? 😎'), 'result-screen message delivered');
    await p2.click('#rs-again'); await p1.waitForFunction(() => document.querySelector('#rs-ask').textContent.includes('реванш'), null, { timeout: 3000 });
    ok(true, 'window 1 sees "Соперник вызывает вас на реванш!"');
    await p1.screenshot({ path: '/data/shots/23-rematch.png' });
    await p1.click('#rs-again'); await p1.waitForSelector('#scr-game.active', { timeout: 3000 }); ok(true, 'rematch started');
    const stats = await p1.evaluate(() => JSON.parse(localStorage.getItem('pw.stats'))); ok(stats.onlineWins === 1 && stats.games === 1, 'profile stats saved to localStorage');
  } catch (e) { fail++; console.log('  FAIL exception ' + e.message); }
  ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
  await browser.close(); srv.kill(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
