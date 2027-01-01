// Network lab (measurement, not pass/fail): php server (open map) + laggy TCP proxy + two browsers walking; measures how evenly each
// browser shows the OTHER pony (fit of a constant-speed line) and own-pony corrections.
// usage: node tests/net.lab.js [base=60] [jitter=50] [spikeP=0.03] [spikeMs=150] [label]
const { chromium } = require('playwright');
const net = require('net'), { spawn } = require('child_process');
const [base = 60, jitter = 50, spikeP = 0.03, spikeMs = 150] = process.argv.slice(2, 6).map(Number);
const label = process.argv[7 - 1] || '';
const SRV = +(process.env.SRV || 8095), PRX = SRV + 1, ROOT = process.env.ROOT || require('path').join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function lagPipe(src, dst) {
  let last = 0;
  src.on('data', ch => {
    const now = Date.now();
    let d = base + Math.random() * jitter + (Math.random() < spikeP ? spikeMs : 0);
    const at = Math.max(last, now + d); last = at;
    setTimeout(() => { if (!dst.destroyed) dst.write(ch); }, at - now);
  });
  src.on('close', () => setTimeout(() => dst.destroy(), base + jitter + spikeMs + 50));
  src.on('error', () => {});
}
const proxy = net.createServer(c => {
  c.setNoDelay(true);
  const s = net.connect(SRV, '127.0.0.1'); s.setNoDelay(true);
  lagPipe(c, s); lagPipe(s, c);
}).listen(PRX);
(async () => {
  const php = spawn('php', ['server/server.php', '--port=' + SRV], { cwd: ROOT, env: Object.assign({}, process.env, { PW_TEST_OPEN: '1' }), stdio: ['ignore', 'ignore', 'inherit'] });
  await sleep(700);
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/local/bin/chromium', args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
  const mk = async (nick) => {
    const p = await (await b.newContext({ viewport: { width: 960, height: 720 } })).newPage();
    p.on('pageerror', e => console.log('ERR', nick, e.message));
    await p.goto('http://localhost:' + SRV + '/');
    await p.evaluate(n => { localStorage.setItem('pw.nick', JSON.stringify(n)); localStorage.setItem('pw.settings', JSON.stringify({ muted: true })); }, nick); await p.reload();
    await p.evaluate(() => PW.show('online'));
    await p.fill('#on-url', 'ws://localhost:' + PRX + '/ws');
    return p;
  };
  const A = await mk('Alpha'), B = await mk('Beta');
  await A.click('#on-create'); await A.waitForSelector('#scr-lobby.active', { timeout: 15000 });
  const code = (await A.textContent('#lb-code')).trim();
  await B.fill('#on-code', code); await B.click('#on-join'); await B.waitForSelector('#scr-lobby.active', { timeout: 15000 });
  await A.click('#lb-ready'); await B.click('#lb-ready');
  for (const p of [A, B]) await p.waitForFunction(() => PW.match && PW.match.snap && PW.match.snap.st === 'playing', null, { timeout: 12000 });
  const rec = () => {
    window.__s = [];
    const loop = () => { const m = PW.match, v = m && m.view; if (v) { const o = v.players.find(q => q.id !== m.me), me = v.players.find(q => q.id === m.me); if (o && me) window.__s.push([performance.timeOrigin + performance.now(), o.rx, o.ry, me.rx, me.ry]); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  };
  await A.evaluate(rec); await B.evaluate(rec);
  // A walks along row 0 (right / left), B along row 10 (left / right); both at the same time, 3 rounds
  const marks = { A: [], B: [] };
  const walk = async (p, who, k1, k2, ms) => { for (let i = 0; i < 3; i++) { for (const k of [k1, k2]) {
    const m = { sign: k === 'ArrowRight' ? 1 : -1, down: Date.now() }; await p.keyboard.down(k); await sleep(ms); m.up = Date.now(); await p.keyboard.up(k); marks[who].push(m); await sleep(450); } } };
  await Promise.all([walk(A, 'A', 'ArrowRight', 'ArrowLeft', 1900), (async () => { await sleep(230); await walk(B, 'B', 'ArrowLeft', 'ArrowRight', 1900); })()]);
  await sleep(900);
  // per run: fit x = a + t / 200 ms in the steady part, count backward frames / freezes; after the release:
  // overshoot past the final cell and backward slides ("rubber band")
  const an = (mk) => {
    const S = window.__s, res = {};
    for (const [name, ix, runs, lag] of [['other', 1, mk.other, 450], ['self', 3, mk.self, 60]]) {
      let n = 0, se = 0, maxe = 0, back = 0, backSum = 0, freeze = 0, over = 0, stopBack = 0;
      for (const r of runs) {
        const mid = S.filter(q => q[0] >= r.down + lag && q[0] <= r.up + (name === 'other' ? 100 : 0));
        if (mid.length > 10) {
          const v = r.sign / 200; let a = 0; for (const q of mid) a += q[ix] - v * q[0]; a /= mid.length;
          for (let k = 0; k < mid.length; k++) {
            const e = mid[k][ix] - (a + v * mid[k][0]); n++; se += e * e; maxe = Math.max(maxe, Math.abs(e));
            if (k) { const d = (mid[k][ix] - mid[k - 1][ix]) * r.sign, dt = mid[k][0] - mid[k - 1][0];
              if (d < -0.01) { back++; backSum += -d; } if (Math.abs(d) < 0.002 && dt > 8) freeze += dt; }
          }
        }
        const tail = S.filter(q => q[0] >= r.up && q[0] <= r.up + 440); if (!tail.length) continue;
        const rest = tail[tail.length - 1][ix];
        for (let k = 0; k < tail.length; k++) {
          over = Math.max(over, (tail[k][ix] - rest) * r.sign);
          if (k) stopBack = Math.max(stopBack, (tail[k - 1][ix] - tail[k][ix]) * r.sign);
        }
      }
      res[name] = { rms: +Math.sqrt(se / Math.max(1, n)).toFixed(3), max: +maxe.toFixed(3), back, backSum: +backSum.toFixed(2), freezeMs: Math.round(freeze), overshoot: +over.toFixed(2), stopBack: +stopBack.toFixed(3) };
    }
    res.corrections = PW.match.corrections; res.corrLog = (PW.match.corrLog || []).slice(-4);
    const t = document.getElementById('g-ping').textContent; res.ping = t;
    return res;
  };
  const ra = await A.evaluate(an, { other: marks.B, self: marks.A }), rb = await B.evaluate(an, { other: marks.A, self: marks.B });
  if (process.env.SHOT) { await A.keyboard.down('ArrowRight'); await sleep(2500); await A.screenshot({ path: process.env.SHOT }); await A.keyboard.up('ArrowRight'); }
  console.log(JSON.stringify({ label, base, jitter, spikeP, spikeMs, A: ra, B: rb }));
  await b.close(); php.kill('SIGTERM'); proxy.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
