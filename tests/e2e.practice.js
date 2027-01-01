// Browser test of offline practice (file://, no server). Run from /data: node pony-wood-online/tests/e2e.practice.js
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/local/bin/chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  let pass = 0, fail = 0;
  const ok = (name, cond, info) => { if (cond) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, info !== undefined ? JSON.stringify(info) : ''); } };
  const W = ms => page.waitForTimeout(ms);
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.screenshot({ path: '/data/shots/01-register.png' });
  await page.fill('#reg-nick', 'Тестер');
  await page.click('#form-register button');
  await W(300);
  ok('menu shown after nick registration', await page.evaluate(() => localStorage.getItem('pw.nick') !== null));
  await page.screenshot({ path: '/data/shots/02-menu.png' });
  await page.click('[data-go=practice]');
  await page.click('#pr-start');
  await W(1200);
  await page.screenshot({ path: '/data/shots/03-countdown.png' });
  // isolate the test while the countdown is still running (the bot must not get a chance to drop a bomb):
  // stop the bot, remove flower beds & hidden items so the paths are deterministic
  await page.evaluate(() => {
    const m = PW.match, g = m.game; m.bots = [];
    for (let i = 0; i < g.grid.length; i++) { if (g.grid[i] === 2) g.grid[i] = 0; g.items[i] = 0; g.itemVis[i] = 0; }
  });
  ok('isolated during the countdown', await page.evaluate(() => PW.match.game.status === 'countdown' && PW.match.game.bombs.length === 0));
  await W(2300);
  const pos = () => page.evaluate(() => { const p = PW.match.game.player(1); return [p.x, p.y]; });
  const settle = async () => { await W(450); return pos(); };
  ok('start at top-left', JSON.stringify(await pos()) === '[0,0]', await pos());

  await page.keyboard.press('ArrowRight');
  let p = await settle(); ok('short tap = exactly one cell', p[0] === 1 && p[1] === 0, p);

  // hold the key ~0.9 s (with auto-repeat keydowns): the pony walks cell by cell, then stops on release
  const t0 = Date.now(); await page.keyboard.down('ArrowRight');
  for (let i = 0; i < 20; i++) { await W(40); await page.keyboard.down('ArrowRight'); }
  const held = Date.now() - t0; await page.keyboard.up('ArrowRight');
  p = await settle(); const walked = p[0] - 1, expect = Math.floor(held / 200) + 1;
  ok('holding a key walks continuously (' + walked + ' cells in ' + held + ' ms)', walked >= expect - 1 && walked <= expect + 1 && p[1] === 0, p);
  const stopX = p[0]; await W(600); p = await pos(); ok('release stops: no extra steps', p[0] === stopX, p);
  ok('pony stands still on a whole cell after release', await page.evaluate(() => { const m = PW.match, g = m.game, q = g.player(1), now = m.clock.now(); const v = m.view && m.view.players.find(o => o.id === 1); return q.hold === '' && !g.isStepping(q, now) && Number.isInteger(q.x) && (!v || (Math.abs(v.rx - q.x) < 1e-6 && Math.abs(v.ry - q.y) < 1e-6 && !v.moving)); }));

  // 3 very fast taps: never more than one step per tap, the buffer keeps only the latest one
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowLeft'); await W(15); }
  p = await settle(); ok('3 fast taps -> 1..3 cells, no runaway', stopX - p[0] >= 1 && stopX - p[0] <= 3 && p[1] === 0, [stopX, p]);
  const afterTaps = p[0];
  await W(600); p = await pos(); ok('no extra steps after taps settle', p[0] === afterTaps, p);

  // layout-independent WASD (code KeyA works for Russian layout too)
  await page.keyboard.press('KeyA');
  p = await settle(); ok('KeyA moves left one cell', p[0] === afterTaps - 1, p);

  // focus loss: blur pauses practice and clears held keys
  await page.keyboard.down('ArrowRight');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  ok('blur pauses practice', await page.evaluate(() => PW.match.paused));
  await page.keyboard.up('ArrowRight');
  await page.click('#g-resume'); await W(500);
  ok('resume works', await page.evaluate(() => !PW.match.paused));
  const before = await pos(); await W(600);
  ok('no ghost movement after focus loss', JSON.stringify(await pos()) === JSON.stringify(before), [before, await pos()]);

  // bomb + escape out of the blast line
  await page.keyboard.press('Space'); await W(60);
  ok('bomb placed', await page.evaluate(() => PW.match.game.bombs.length === 1));
  p = await pos();
  const rights = (p[0] + 1) % 2 === 0 ? 1 : 2;
  for (let i = 0; i < rights; i++) { await page.keyboard.press('ArrowRight'); await W(260); }
  await page.keyboard.press('ArrowDown'); await W(260);
  await page.keyboard.press('ArrowDown'); await W(260);
  p = await pos(); ok('escaped out of blast line', p[1] === 2, p);
  await page.screenshot({ path: '/data/shots/04-bomb.png' });
  await W(1600);
  await page.screenshot({ path: '/data/shots/05-boom.png' });
  await W(900);
  ok('bomb exploded', await page.evaluate(() => PW.match.game.bombs.length === 0));
  ok('player survived own bomb after escape', await page.evaluate(() => PW.match.game.player(1).alive));

  // smiley above the own pony (keys 1–8 work in practice too)
  await page.keyboard.press('Digit3'); await W(120);
  ok('key 3 shows a smiley above the pony', await page.evaluate(() => PW.match.view.players.some(q => q.id === 1 && q.emo === '😍')));
  await page.screenshot({ path: '/data/shots/06-emote.png' });

  // kick bonus: put a bomb down, step aside, step back into it -> it slides away to the left border
  await page.evaluate(() => { PW.match.game.player(1).kick = 1; });
  p = await pos();
  await page.keyboard.press('Space'); await W(60); await page.keyboard.press('ArrowRight'); await W(300);
  await page.keyboard.press('ArrowLeft'); await W(150);
  const kb1 = await page.evaluate(() => { const b = PW.match.game.bombs[0]; return b && [b.x, b.mv]; });
  ok('kick: the bomb starts sliding left', kb1 && kb1[1] === 'left' && kb1[0] < p[0], kb1);
  await W(250); await page.screenshot({ path: '/data/shots/07-kick.png' });
  await W(900);
  const kb2 = await page.evaluate(() => { const b = PW.match.game.bombs[0]; return b && [b.x, b.mv]; });
  ok('kicked bomb stops at the border', kb2 && kb2[0] === 0 && kb2[1] === '', kb2);
  ok('no JS errors', errors.length === 0, errors);
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
