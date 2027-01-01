// Run: node tests/engine.test.js
const E = require('../js/engine.js');
const { GridInput } = require('../js/input.js');
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('  ok  ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } }
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); }
function ok(v, m) { if (!v) throw new Error(m || 'assertion failed'); }

function mkGame(n = 2, seed = 12345) {
  const players = []; for (let i = 0; i < n; i++) players.push({ id: i + 1, name: 'P' + (i + 1), slot: i });
  const g = new E.Game({ seed, players, now: 0, countdown: 0 });
  return g;
}
function clearRow0(g) { for (let x = 0; x < E.W; x++) g.grid[x] = 0; for (let y = 0; y < E.H; y++) g.grid[y * E.W] = 0; }

console.log('Map');
t('13x11 map, trees on odd/odd, spawn corners free', () => {
  const g = mkGame(4);
  eq(g.grid.length, 143);
  for (let y = 0; y < 11; y++) for (let x = 0; x < 13; x++) if (x % 2 && y % 2) eq(g.grid[y * 13 + x], 1);
  for (const [sx, sy] of E.SPAWNS) { eq(g.grid[sy * 13 + sx], 0); }
  eq(g.grid[1], 0); eq(g.grid[13], 0); // neighbours of (0,0)
});
t('map generation is deterministic per seed', () => { eq(E.genMap(7).grid, E.genMap(7).grid); ok(JSON.stringify(E.genMap(7).grid) !== JSON.stringify(E.genMap(8).grid)); });

console.log('Movement');
t('one press without holding = exactly one cell', () => {
  const g = mkGame(); clearRow0(g);
  eq(g.requestMove(1, 'right', 0), 'moved'); eq([g.players[0].x, g.players[0].y], [1, 0]);
  g.update(5000); eq([g.players[0].x, g.players[0].y], [1, 0], 'no auto-walk');
});
t('request during a step is buffered, executed once at step end', () => {
  const g = mkGame(); clearRow0(g);
  g.requestMove(1, 'right', 0);
  eq(g.requestMove(1, 'right', 50), 'buffered');
  g.update(100); eq(g.players[0].x, 1, 'not before step end');
  g.update(200); eq(g.players[0].x, 2, 'buffered step starts exactly at step end');
  g.update(1000); eq(g.players[0].x, 2, 'nothing more');
});
t('spamming 10 presses during one step yields max 2 steps (no runaway)', () => {
  const g = mkGame(); clearRow0(g);
  g.requestMove(1, 'right', 0);
  for (let i = 1; i <= 10; i++) g.requestMove(1, 'right', i * 15);
  for (let tt = 0; tt <= 3000; tt += 16) g.update(tt);
  eq(g.players[0].x, 2);
});
t('latest buffered direction wins', () => {
  const g = mkGame(); clearRow0(g);
  g.requestMove(1, 'right', 0); g.requestMove(1, 'right', 40); g.requestMove(1, 'left', 80);
  g.update(200); eq(g.players[0].x, 0);
});
t('stale buffer is dropped (no delayed ghost step)', () => {
  const g = mkGame(); clearRow0(g);
  g.requestMove(1, 'right', 0); g.requestMove(1, 'right', 10);
  g.update(2000); eq(g.players[0].x, 1);
});
t('blocked by tree / border / flower: turns, stays on integer cell', () => {
  const g = mkGame(); clearRow0(g);
  eq(g.requestMove(1, 'up', 0), 'blocked'); eq(g.players[0].dir, 'up');
  eq(g.requestMove(1, 'left', 1), 'blocked');
  g.requestMove(1, 'right', 2); g.update(300); // (1,0)
  eq(g.requestMove(1, 'down', 300), 'blocked', 'tree at (1,1)');
  eq([g.players[0].x, g.players[0].y, g.players[0].fx, g.players[0].fy], [1, 0, 1, 0]);
  g.grid[2] = 2; eq(g.requestMove(1, 'right', 301), 'blocked', 'flower');
});
t('blocked buffered move does not leave pony between cells', () => {
  const g = mkGame(); clearRow0(g);
  g.requestMove(1, 'right', 0); g.requestMove(1, 'down', 50); // (1,1) is tree
  g.update(200); const p = g.players[0];
  eq([p.x, p.y, p.fx, p.fy], [1, 0, 1, 0]); ok(!g.isStepping(p, 201));
});
t('positions are always integers after any input storm', () => {
  const g = mkGame(2, 99); clearRow0(g); const dirs = ['up', 'down', 'left', 'right'];
  const r = E.makeRng(5);
  for (let tt = 0; tt < 20000; tt += 7) { if (r() % 3 === 0) g.requestMove(1, dirs[r() % 4], tt); g.update(tt); }
  const p = g.players[0]; ok(Number.isInteger(p.x) && Number.isInteger(p.y)); ok(g.grid[p.y * 13 + p.x] === 0);
});
t('cannot walk into a bomb, but can leave the bomb cell', () => {
  const g = mkGame(); clearRow0(g);
  ok(g.placeBomb(1, 0)); eq(g.requestMove(1, 'right', 1), 'moved');
  g.update(300); eq(g.requestMove(1, 'left', 300), 'blocked');
});
t('speed bonus shortens step, min 120ms', () => {
  const g = mkGame(); const p = g.players[0];
  eq(g.stepDur(p), 200); p.speed = 4; eq(g.stepDur(p), 120); p.speed = 9; eq(g.stepDur(p), 120);
});

console.log('Hold to walk');
function clearAll(g) { for (let i = 0; i < E.W * E.H; i++) if (g.grid[i] === 2) g.grid[i] = 0; }
function run(g, from, to, dt = 10) { for (let tt = from; tt <= to; tt += dt) g.update(tt); }
function press(g, id, d, now) { const r = g.requestMove(id, d, now); g.setHold(id, d, now); return r; }
t('holding a key walks cell by cell, evenly, until released', () => {
  const g = mkGame(); clearAll(g); const p = g.players[0];
  eq(press(g, 1, 'right', 0), 'moved');
  run(g, 10, 990, 16); eq(p.x, 5, 'five cells in ~1 s');
  eq(p.stepStart % 200, 0, 'steps start exactly on the beat (no drift with 16 ms ticks)');
  g.setHold(1, '', 1010); run(g, 1010, 3000); eq(p.x, 6, 'stops on the next cell after release');
});
t('short tap while holding nothing = exactly one cell', () => {
  const g = mkGame(); clearAll(g); press(g, 1, 'right', 0); g.setHold(1, '', 80); run(g, 0, 3000); eq(g.players[0].x, 1);
});
t('hold stops at an obstacle and goes on when the way opens', () => {
  const g = mkGame(); clearAll(g); const p = g.players[0]; g.grid[3] = 2;
  press(g, 1, 'right', 0); run(g, 0, 1500); eq(p.x, 2, 'stopped before the flower bed');
  eq([p.fx, p.fy, p.dir], [2, 0, 'right'], 'stands on an integer cell, looking right');
  g.grid[3] = 0; run(g, 1500, 1690); eq(p.x, 3, 'walks on once the bed is gone'); eq(p.stepStart, 1500);
});
t('tap the other way during a hold: one cell back, then the hold resumes', () => {
  const g = mkGame(); clearAll(g); const p = g.players[0];
  press(g, 1, 'right', 0); run(g, 0, 440); eq(p.x, 3);
  press(g, 1, 'left', 450); g.setHold(1, 'right', 500); // the left key is released, right still held
  run(g, 450, 790); eq(p.x, 2, 'one step left'); run(g, 800, 1010); eq(p.x, 4, 'then right again');
});
t('hold during the countdown starts walking at "Go!"', () => {
  const g = new E.Game({ seed: 3, players: [{ id: 1, name: 'a', slot: 0 }, { id: 2, name: 'b', slot: 1 }], now: 0 });
  clearAll(g); eq(g.requestMove(1, 'right', 100), 'ignored'); g.setHold(1, 'right', 100);
  run(g, 0, 2990); eq(g.players[0].x, 0); run(g, 3000, 3210); eq(g.players[0].x, 2);
});
t('release right at a cell boundary still counts that step (same rule on client and server)', () => {
  const g = mkGame(); clearAll(g); press(g, 1, 'right', 0); g.setHold(1, '', 200); run(g, 0, 2000); eq(g.players[0].x, 2);
});
t('dead pony stops holding', () => {
  const g = mkGame(); clearAll(g); press(g, 1, 'right', 0); g.surrender(1, 50); eq(g.players[0].hold, ''); eq(g.snapshot(60).p[0].h, '');
});

console.log('Kick bonus');
function addBomb(g, id, x, y, owner, explodeAt) { g.bombs.push({ id, x, y, owner, range: 2, placedAt: 0, explodeAt, mv: '', fx: x, fy: y, ms: 0 }); }
console.log('Lag compensation (online cell hints)');
t('late release: the young held step from the hinted cell is undone, the pony stops there', () => {
  const g = mkGame(); clearAll(g); const p = g.players[0];
  press(g, 1, 'right', 0); run(g, 0, 630); eq([p.fx, p.x, p.stepStart], [3, 4, 600], 'server already walks 3 -> 4');
  g.setHold(1, '', 640, 5, 3, 0); eq([p.x, p.y], [3, 0], 'undone at once'); run(g, 640, 2000); eq(p.x, 3, 'stays where the player released');
  ok(g.snapshot(2000).p[0].el >= g.snapshot(2000).p[0].sd, 'idle');
});
t('too late (> UNDO_MS) or after a bonus was taken: no undo', () => {
  let g = mkGame(); clearAll(g); let p = g.players[0];
  press(g, 1, 'right', 0); run(g, 0, 760); g.setHold(1, '', 760, 5, 3, 0); run(g, 760, 2000); eq(p.x, 4, 'old step kept');
  g = mkGame(); clearAll(g); p = g.players[0]; g.items[4] = E.ITEM.SPEED; g.itemVis[4] = 1;
  press(g, 1, 'right', 0); run(g, 0, 630); eq(p.speed, 1, 'bonus taken on (4,0)');
  g.setHold(1, '', 640, 5, 3, 0); run(g, 640, 2000); eq(p.x, 4, 'a step with a bonus is never undone');
});
t('early release: the pony first walks into the hinted cell, then stops', () => {
  const g = mkGame(); clearAll(g); const p = g.players[0];
  press(g, 1, 'right', 0); run(g, 0, 450); eq(p.x, 3);
  g.setHold(1, '', 450, 5, 4, 0); eq(p.hold, 'right', 'still walking'); run(g, 450, 2000); eq(p.x, 4, 'stopped one cell further, where the client stopped');
  eq(p.hold, '');
});
t('late turn: undo the straight step, turn from the hinted cell on the same beat', () => {
  const g = mkGame(); clearAll(g); const p = g.players[0];
  press(g, 1, 'right', 0); run(g, 0, 420); eq([p.fx, p.x], [2, 3]);
  eq(g.requestMove(1, 'down', 430, 7, 2, 0), 'moved'); g.setHold(1, 'down', 430, 0);
  eq([p.x, p.y, p.stepStart], [2, 1, 400], 'turned at (2,0), step started at 400'); run(g, 430, 810); eq([p.x, p.y], [2, 3]);
});
t('early turn: one more step straight on, then the buffered turn', () => {
  const g = mkGame(); clearAll(g); const p = g.players[0];
  press(g, 1, 'right', 0); run(g, 0, 450); eq(p.x, 3);
  eq(g.requestMove(1, 'down', 450, 7, 4, 0), 'buffered'); g.setHold(1, 'down', 450, 0);
  run(g, 450, 790); eq([p.x, p.y], [4, 0], 'walked on to (4,0)'); run(g, 800, 810); eq([p.x, p.y, p.stepStart], [4, 1, 800], 'then down on the beat');
});
t('hints that do not fit are ignored (old behaviour)', () => {
  const g = mkGame(); clearAll(g); const p = g.players[0];
  press(g, 1, 'right', 0); run(g, 0, 450); g.setHold(1, '', 450, 5, 9, 9); run(g, 450, 2000); eq(p.x, 3);
});
t('bomb hint: either cell of the current step is accepted, anything else falls back', () => {
  let g = mkGame(); clearAll(g); let p = g.players[0];
  press(g, 1, 'right', 0); run(g, 0, 250); // step 200-400 from 1 to 2, progress 25 % -> default cell (1,0)
  ok(g.placeBomb(1, 250, 2, 0)); eq([g.bombs[0].x, g.bombs[0].y], [2, 0], 'client saw itself in (2,0)');
  g = mkGame(); clearAll(g); p = g.players[0]; press(g, 1, 'right', 0); run(g, 0, 250);
  ok(g.placeBomb(1, 250, 7, 0)); eq([g.bombs[0].x, g.bombs[0].y], [1, 0], 'far hint ignored');
});

t('kick bonus drops from flower beds and is picked up', () => {
  let found = 0; for (let s = 1; s < 60 && !found; s++) found = E.genMap(s).items.filter(i => i === E.ITEM.KICK).length;
  ok(found > 0, 'kick items exist in generated maps');
  const g = mkGame(); clearRow0(g); g.items[1] = E.ITEM.KICK; g.itemVis[1] = 1; g.requestMove(1, 'right', 0); eq(g.players[0].kick, 1);
  eq(g.snapshot(0).p[0].k, 1);
});
t('without the bonus a bomb blocks the way', () => {
  const g = mkGame(); clearAll(g); addBomb(g, 1, 1, 0, 2, 9999);
  eq(g.requestMove(1, 'right', 0), 'blocked'); run(g, 0, 500); eq(g.bombs[0].x, 1);
});
t('kicked bomb slides one cell per SLIDE_MS until the border', () => {
  const g = mkGame(); clearAll(g); g.players[0].kick = 1; addBomb(g, 1, 1, 0, 2, 9999);
  eq(g.requestMove(1, 'right', 0), 'blocked', 'the kick itself does not move the pony');
  ok(g.drainEvents().some(e => e.e === 'kick'), 'kick event');
  const b = g.bombs[0]; eq([b.x, b.mv], [2, 'right'], 'logical cell switches at once');
  eq(g.snapshot(40).bm[0].slice(5), [1, 0, 40, 'right'], 'snapshot: from-cell, elapsed, direction');
  run(g, 10, 75); eq(b.x, 2); run(g, 80, 85); eq(b.x, 3);
  run(g, 90, 1000); eq([b.x, b.mv, b.fx], [12, '', 12], 'stopped at the border');
});
t('kicked bomb stops before a pony, a bonus or another bomb', () => {
  const g = mkGame(); clearAll(g); g.players[0].kick = 1; addBomb(g, 1, 1, 0, 1, 9999);
  g.players[1].x = 6; g.players[1].y = 0; g.requestMove(1, 'right', 0); run(g, 0, 1000); eq(g.bombs[0].x, 5, 'pony');
  const h = mkGame(); clearAll(h); h.players[0].kick = 1; addBomb(h, 1, 1, 0, 1, 9999); h.items[4] = 2; h.itemVis[4] = 1;
  h.requestMove(1, 'right', 0); run(h, 0, 1000); eq(h.bombs[0].x, 3, 'bonus');
  const k = mkGame(); clearAll(k); k.players[0].kick = 1; addBomb(k, 1, 1, 0, 1, 9999); addBomb(k, 2, 7, 0, 2, 9999);
  k.requestMove(1, 'right', 0); run(k, 0, 1000); eq(k.bombs[0].x, 6, 'bomb');
});
t('holding towards the bomb: kick, then follow it', () => {
  const g = mkGame(); clearAll(g); g.players[0].kick = 1; addBomb(g, 1, 1, 0, 1, 9999);
  press(g, 1, 'right', 0); run(g, 0, 600); ok(g.players[0].x >= 2, 'pony walks after the bomb'); ok(g.bombs[0].x > g.players[0].x, 'bomb stays ahead');
});
t('a bomb cannot be kicked when something is right behind it', () => {
  const g = mkGame(); clearAll(g); g.players[0].kick = 1; addBomb(g, 1, 1, 0, 1, 9999); g.grid[2] = 2;
  eq(g.requestMove(1, 'right', 0), 'blocked'); eq(g.bombs[0].mv, '');
});
t('kicked bomb sliding into flames explodes there', () => {
  const g = mkGame(); clearAll(g); g.players[0].kick = 1; addBomb(g, 1, 1, 0, 1, 9999);
  g.flameUntil[4] = 5000; g.flameKind[4] = 'c';
  g.requestMove(1, 'right', 0); run(g, 0, 300); eq(g.bombs.length, 0, 'exploded'); ok(g.flameUntil[3] > 300, 'its own flames around the cell');
});
t('pony cannot kick its own bomb from under itself; walking off still works', () => {
  const g = mkGame(); clearAll(g); g.players[0].kick = 1; ok(g.placeBomb(1, 0)); eq(g.requestMove(1, 'right', 1), 'moved'); eq(g.bombs[0].mv, '');
});

console.log('Bombs');
t('bomb limit and fuse timer independent of movement', () => {
  const g = mkGame(); clearRow0(g);
  ok(g.placeBomb(1, 0)); ok(!g.placeBomb(1, 1), 'limit 1');
  g.requestMove(1, 'right', 2); g.update(202); g.requestMove(1, 'right', 202); g.update(402); g.requestMove(1, 'right', 402);
  g.update(2399); eq(g.bombs.length, 1); g.update(2400); eq(g.bombs.length, 0, 'exploded at exactly FUSE_MS');
  ok(g.flameUntil[0] > 2400);
});
t('flames stop at trees, destroy first flower, reveal item', () => {
  const g = mkGame(); clearRow0(g);
  g.grid[2] = 2; g.items[2] = E.ITEM.BOMB; g.grid[3] = 2;
  g.players[0].x = 0; g.players[0].y = 0; g.placeBomb(1, 0);
  g.players[0].x = 0; g.players[0].y = 2; // move away (teleport for test)
  g.update(2400);
  eq(g.grid[2], 0); eq(g.grid[3], 2, 'only first flower'); eq(g.itemVis[2], 1);
});
t('chain reaction', () => {
  const g = mkGame(); clearRow0(g);
  addBomb(g, 1, 0, 0, 1, 2400); addBomb(g, 2, 2, 0, 2, 9999);
  g.players[0].y = 4; g.players[0].x = 0; g.grid[52] = 0; g.players[1].x = 12; g.players[1].y = 10;
  g.update(2400); eq(g.bombs.length, 0);
});
t('player in flame dies; shield absorbs one hit', () => {
  const g = mkGame(); clearRow0(g);
  g.players[1].x = 2; g.players[1].y = 0; g.players[1].shield = 1;
  g.placeBomb(1, 0); g.players[0].x = 0; g.players[0].y = 2; g.grid[26] = 0;
  g.update(2400); eq(g.players[1].alive, 1); eq(g.players[1].shield, 0);
});
t('last pony standing wins after delay; draw when both die', () => {
  const g = mkGame(); clearRow0(g);
  g.players[1].x = 2; g.players[1].y = 0; g.placeBomb(1, 0); g.players[0].x = 2; g.players[0].y = 2; g.grid[28] = 0;
  g.update(2400); eq(g.players[0].alive, 1); eq(g.players[1].alive, 0); eq(g.status, 'playing');
  g.update(2400 + 1200); eq(g.status, 'over'); eq(g.winner, 1);
  const h = mkGame(); clearRow0(h); h.players[1].x = 1; h.players[1].y = 0; h.placeBomb(1, 0);
  h.update(2400); h.update(4000); eq(h.status, 'over'); eq(h.winner, -1);
});
t('pickup applies bonus', () => {
  const g = mkGame(); clearRow0(g); g.items[1] = E.ITEM.RANGE; g.itemVis[1] = 1;
  g.requestMove(1, 'right', 0); eq(g.players[0].range, 3); eq(g.itemVis[1], 0);
});
t('surrender', () => { const g = mkGame(); g.surrender(1, 0); g.update(0); g.update(1200); eq(g.winner, 2); });
t('countdown blocks input', () => {
  const g = new E.Game({ seed: 1, players: [{ id: 1, name: 'a', slot: 0 }, { id: 2, name: 'b', slot: 1 }], now: 0 });
  clearRow0(g); eq(g.requestMove(1, 'right', 100), 'ignored'); g.update(3000); eq(g.requestMove(1, 'right', 3000), 'moved');
});

console.log('Keyboard controller (hold-to-walk)');
function kb(extra) {
  let now = 0; const log = [];
  const inp = new GridInput(Object.assign({ onMove: d => log.push(d), onHold: d => log.push('hold:' + d), onBomb: () => log.push('B'), clock: () => now }, extra || {}));
  inp.enabled = true; return { inp, log, set: v => { now = v; } };
}
const ev = (code, repeat = false, target = null) => ({ code, repeat, target, preventDefault() {} });
t('press = one step + hold, release = stop (onHold(""))', () => {
  const { inp, log } = kb(); inp.keydown(ev('ArrowRight')); inp.keyup(ev('ArrowRight')); eq(log, ['right', 'hold:']);
});
t('auto-repeat events never add steps', () => {
  const { inp, log, set } = kb(); inp.keydown(ev('ArrowRight'));
  for (let i = 1; i < 50; i++) { set(500 + i * 33); inp.keydown(ev('ArrowRight', true)); }
  eq(log, ['right']);
});
t('repeat keydown without repeat flag ignored while held', () => {
  const { inp, log, set } = kb(); inp.keydown(ev('KeyD'));
  for (let i = 1; i < 50; i++) { set(i * 33); inp.keydown(ev('KeyD')); }
  eq(log, ['right']);
});
t('fast taps each count once', () => {
  const { inp, log, set } = kb();
  for (let i = 0; i < 5; i++) { set(i * 40); inp.keydown(ev('ArrowLeft')); inp.keyup(ev('ArrowLeft')); }
  eq(log.filter(x => x === 'left').length, 5); eq(log.filter(x => x === 'hold:').length, 5);
});
t('two held keys: newest wins, releasing it returns to the older one', () => {
  const { inp, log } = kb(); inp.keydown(ev('ArrowRight')); inp.keydown(ev('ArrowUp'));
  inp.keyup(ev('ArrowUp')); inp.keyup(ev('ArrowRight')); eq(log, ['right', 'up', 'hold:right', 'hold:']);
});
t('releasing an older key keeps the newest direction', () => {
  const { inp, log } = kb(); inp.keydown(ev('KeyD')); inp.keydown(ev('KeyW')); inp.keyup(ev('KeyD')); inp.keyup(ev('KeyW'));
  eq(log, ['right', 'up', 'hold:']);
});
t('blur releases held keys (no stuck walking)', () => {
  const { inp, log, set } = kb(); inp.keydown(ev('KeyW')); inp.reset(); set(10); inp.keydown(ev('KeyW')); eq(log, ['up', 'hold:', 'up']);
});
t('lost keyup: a fresh press after a while counts again', () => {
  const { inp, log, set } = kb(); inp.keydown(ev('KeyW')); set(2000); inp.keydown(ev('KeyW')); eq(log, ['up', 'up']);
});
t('typing in inputs is ignored', () => {
  const { inp, log } = kb(); inp.keydown(ev('KeyW', false, { tagName: 'INPUT' })); eq(log, []);
});
t('space = bomb, two keys at once are independent', () => {
  const { inp, log } = kb(); inp.keydown(ev('ArrowUp')); inp.keydown(ev('Space')); inp.keydown(ev('ArrowUp', true)); eq(log, ['up', 'B']);
});
t('onKey hook can take keys (Enter opens the chat)', () => {
  const { inp, log } = kb({ onKey: e => e.code === 'Enter' }); inp.keydown(ev('Enter')); inp.keydown(ev('Space')); eq(log, ['B']);
});
t('touch d-pad: press and hold like a key', () => {
  const { inp, log } = kb(); inp.virtualDown('left'); inp.virtualDown('bomb'); inp.virtualUp('left'); eq(log, ['left', 'B', 'hold:']);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
