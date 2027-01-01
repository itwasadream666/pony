// Cross-checks js/engine.js against server/Game.php with random scenarios (requires php in PATH).
// Actions: press (= step + hold, like the 'move' network message), hold change / release, bomb, surrender.
// Half of the scenarios give every pony the kick bonus, so kicked / sliding bombs are compared too.
const E = require('../js/engine.js'); const { execFileSync } = require('child_process'); const path = require('path');
let fails = 0, checks = 0, kicks = 0, steps = 0;
// Online messages may carry a lag-compensation cell hint; mode 1 = the pony's cell, 2 = the cell it came from,
// 3 = the next cell straight ahead (resolved from the pony's state right before the action, the same in both engines)
function hintOf(g, id, mode) {
  const p = g.player(id); if (!p || !mode) return [undefined, undefined];
  if (mode === 1) return [p.x, p.y];
  if (mode === 2) return [p.fx, p.fy];
  const v = E.DIRS[p.dir], x = p.x + v[0], y = p.y + v[1];
  return x >= 0 && y >= 0 && x < E.W && y < E.H ? [x, y] : [undefined, undefined];
}
let hinted = 0;
function apply(g, a) {
  const h = a[1] === 'bomb' ? hintOf(g, a[2], a[3]) : hintOf(g, a[2], a[5]);
  if (h[0] !== undefined) hinted++;
  if (a[1] === 'press') { g.requestMove(a[2], a[3], a[0], a[4], h[0], h[1]); g.setHold(a[2], a[3], a[0], 0); }
  else if (a[1] === 'move') g.requestMove(a[2], a[3], a[0], a[4], h[0], h[1]);
  else if (a[1] === 'hold') g.setHold(a[2], a[3], a[0], a[4], h[0], h[1]);
  else if (a[1] === 'bomb') g.placeBomb(a[2], a[0], h[0], h[1]);
  else if (a[1] === 'surr') g.surrender(a[2], a[0]);
}
for (let k = 0; k < 16; k++) {
  const r = E.makeRng(4242 + k); const n = 2 + (k % 3);
  const players = []; for (let i = 0; i < n; i++) players.push({ id: i + 1, name: 'P' + (i + 1), slot: i });
  const seed = r(); const actions = []; const dirs = ['up', 'down', 'left', 'right']; let seq = 0;
  const open = k % 4 !== 3; // open map: flower beds removed, their bonuses lie on the ground
  for (let t = 0; t < 60000; t += 1 + (r() % 80)) {
    const id = 1 + (r() % n), a = r() % 100;
    const hm = k % 4 === 0 ? 0 : r() % 4; // every 4th scenario without hints (local play / old clients)
    if (a < 34) actions.push([t, 'press', id, dirs[r() % 4], ++seq, hm]);
    else if (a < 40) actions.push([t, 'move', id, dirs[r() % 4], ++seq, hm]);
    else if (a < 72) actions.push([t, 'hold', id, '', ++seq, hm]);
    else if (a < 82) actions.push([t, 'hold', id, dirs[r() % 4], ++seq, hm]);
    else if (a < (open ? 88 : 95)) actions.push([t, 'bomb', id, hm]);
    else if (a === 99 && r() % 40 === 0) actions.push([t, 'surr', id]);
  }
  const sc = { seed, players, countdown: k % 4 < 2 ? 0 : 3000, kick: k % 2, open: open ? 1 : 0, safe: k % 4 === 1 || k % 4 === 2 ? 1 : 0, actions, end: 60000, tick: k % 3 === 0 ? 20 : 10, every: 250 };
  const php = JSON.parse(execFileSync('php', [path.join(__dirname, 'crosscheck.php')], { input: JSON.stringify(sc), maxBuffer: 1 << 28 }).toString());
  const jm = E.genMap(seed);
  if (JSON.stringify(jm.grid) !== JSON.stringify(php.map[0]) || JSON.stringify(jm.items) !== JSON.stringify(php.map[1])) { fails++; console.log('map mismatch seed', seed); continue; }
  const g = new E.Game({ seed, players, now: 0, countdown: sc.countdown }); let ai = 0, oi = 0, bad = false, sk = 0;
  if (sc.kick) g.players.forEach(p => { p.kick = 1; });
  if (sc.safe) g.players.forEach(p => { p.invulnUntil = 1e9; }); // nobody dies: a full minute of walking / kicking
  if (sc.open) for (let i = 0; i < E.W * E.H; i++) if (g.grid[i] === E.TILE.FLOWER) { g.grid[i] = E.TILE.EMPTY; if (g.items[i]) g.itemVis[i] = 1; }
  let evAcc = [];
  for (let t = 0; t <= sc.end && !bad; t += sc.tick) {
    while (ai < actions.length && actions[ai][0] <= t) apply(g, actions[ai++]);
    g.update(t); const ev = g.drainEvents(); evAcc = evAcc.concat(ev);
    ev.forEach(e => { if (e.e === 'kick') { kicks++; sk++; } else if (e.e === 'step') steps++; });
    if (t % sc.every === 0) {
      const js = JSON.stringify({ snap: g.snapshot(t), ev: evAcc }), ph = JSON.stringify(php.out[oi++]); checks++; evAcc = [];
      if (js !== ph) { bad = true; fails++; console.log('MISMATCH scenario', k, 't=', t); console.log(' js ', js.slice(0, 900)); console.log(' php', ph.slice(0, 900)); }
    }
  }
  if (!bad) console.log(`  ok  scenario ${k}: ${n} players, ${actions.length} actions, kick=${sc.kick}, open=${sc.open}, safe=${sc.safe}, ${sk} kicks, final ${g.status}, winner ${g.winner}`);
}
console.log(`${checks} snapshots compared (${steps} steps, ${kicks} kicks, ${hinted} actions with a cell hint), ${fails} failing scenarios`);
process.exit(fails ? 1 : 0);
