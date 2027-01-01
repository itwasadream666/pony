// Headless bot-vs-bot simulation: checks the engine never breaks and matches finish.
const E = require('../js/engine.js'); const { Bot } = require('../js/ai.js');
let res = { win: 0, draw: 0, timeout: 0, suicides: 0, kills: 0 }, errors = 0;
for (let m = 0; m < 60; m++) {
  const n = 2 + (m % 3), players = []; for (let i = 0; i < n; i++) players.push({ id: i + 1, name: 'B' + i, slot: i });
  const g = new E.Game({ seed: 1000 + m, players, now: 0, countdown: 0 });
  const bots = players.map(p => new Bot(g, p.id, m % 3));
  let t = 0;
  try {
    while (g.status !== 'over' && t < 200000) {
      t += 16; bots.forEach(b => b.think(t)); g.update(t);
      for (const ev of g.drainEvents()) if (ev.e === 'die') { if (ev.by === ev.id) res.suicides++; else res.kills++; }
      for (const p of g.players) if (!Number.isInteger(p.x) || g.grid[p.y * 13 + p.x] !== 0) throw new Error('bad pos');
    }
  } catch (e) { errors++; console.log(e); }
  if (g.status !== 'over') res.timeout++; else if (g.winner === -1) res.draw++; else res.win++;
}
console.log(JSON.stringify(res), 'errors', errors);
process.exit(errors ? 1 : 0);
