/* Pony Wood Online — practice bots. They use exactly the same one-step API as humans. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.PWBot = factory(root.PWEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  var W = E.W, H = E.H, N = W * H;
  var REACTION = [430, 230, 120];

  function blastCells(g, b) {
    var out = [b.y * W + b.x];
    for (var d = 0; d < 4; d++) {
      var v = E.DIRS[E.DIR_ORDER[d]];
      for (var s = 1; s <= b.range; s++) {
        var x = b.x + v[0] * s, y = b.y + v[1] * s;
        if (x < 0 || y < 0 || x >= W || y >= H) break;
        var i = y * W + x;
        if (g.grid[i] === 1) break;
        out.push(i);
        if (g.grid[i] === 2 || g.bombAt(x, y)) break;
      }
    }
    return out;
  }

  function dangerMap(g, now, extra) {
    var d = [], de = [], i;
    for (i = 0; i < N; i++) { d[i] = Infinity; de[i] = -Infinity; if (g.flameUntil[i] > now) { d[i] = 0; de[i] = g.flameUntil[i] - now; } }
    var bs = g.bombs.map(function (b) { return { x: b.x, y: b.y, range: b.range, t: b.explodeAt - now }; });
    if (extra) bs.push(extra);
    var cells = bs.map(function (b) { return blastCells(g, b); });
    var changed = true, guard = 0;
    while (changed && guard++ < 20) {
      changed = false;
      for (var a = 0; a < bs.length; a++) for (var c = 0; c < cells[a].length; c++) for (var b = 0; b < bs.length; b++) {
        if (b !== a && bs[b].y * W + bs[b].x === cells[a][c] && bs[b].t > bs[a].t) { bs[b].t = bs[a].t; changed = true; }
      }
    }
    for (var k = 0; k < bs.length; k++) for (var m = 0; m < cells[k].length; m++) {
      var ci = cells[k][m]; d[ci] = Math.min(d[ci], Math.max(0, bs[k].t)); de[ci] = Math.max(de[ci], bs[k].t + E.CFG.FLAME_MS);
    }
    return { d: d, de: de };
  }

  function Bot(game, id, level) {
    this.g = game; this.id = id; this.level = level === undefined ? 1 : level;
    this.rng = E.makeRng((id * 7919 + game.seed) >>> 0); this.next = 0;
  }
  Bot.prototype.rand = function () { return this.rng() / 4294967296; };

  Bot.prototype.bfs = function (p, dm, now, sd, strict) {
    var g = this.g, start = p.y * W + p.x, dist = {}, first = {}, q = [start], order = [start];
    dist[start] = 0; first[start] = null;
    while (q.length) {
      var c = q.shift(), cx = c % W, cy = (c / W) | 0;
      for (var k = 0; k < 4; k++) {
        var dn = E.DIR_ORDER[k], v = E.DIRS[dn], nx = cx + v[0], ny = cy + v[1], ni = ny * W + nx;
        if (!g.walkable(nx, ny) || dist[ni] !== undefined) continue;
        var arrive = (dist[c] + 1) * sd;
        if (strict) { if (dm.d[ni] !== Infinity) continue; }
        else if (dm.d[ni] <= arrive + sd + 120 && dm.de[ni] >= arrive - sd - 40) continue;
        dist[ni] = dist[c] + 1; first[ni] = first[c] || dn; q.push(ni); order.push(ni);
      }
    }
    return { dist: dist, first: first, order: order };
  };

  Bot.prototype.think = function (now) {
    var g = this.g, p = g.player(this.id);
    if (!p || !p.alive || g.status !== 'playing' || now < this.next || now < p.stepEnd) return;
    this.next = now + REACTION[this.level] * (0.7 + this.rand() * 0.6);
    var sd = g.stepDur(p), cur = p.y * W + p.x, dm = dangerMap(g, now, null), i;

    if (dm.d[cur] !== Infinity) { // escape: react immediately (easy bots a bit slower)
      this.next = now + (this.level === 0 ? 90 : 0);
      var r = this.bfs(p, dm, now, sd, false), best = null;
      for (i = 0; i < r.order.length; i++) if (dm.d[r.order[i]] === Infinity) { best = r.order[i]; break; }
      if (best !== null && r.first[best]) g.requestMove(this.id, r.first[best], now);
      else { this.next = now + 40; }
      return;
    }

    var enemies = g.players.filter(function (o) { return o.alive && o.id !== p.id; });
    if (g.activeBombs(p.id) < p.maxBombs && this.wantsBomb(p, enemies)) {
      var extra = { x: p.x, y: p.y, range: p.range, t: E.CFG.FUSE_MS };
      var dm2 = dangerMap(g, now, extra);
      var rr = this.bfs(p, dm2, now, sd, false), esc = false;
      for (i = 0; i < rr.order.length; i++) if (dm2.d[rr.order[i]] === Infinity && rr.dist[rr.order[i]] * sd < E.CFG.FUSE_MS - 500) { esc = true; break; }
      if (esc || (this.level === 0 && this.rand() < 0.03)) { g.placeBomb(this.id, now); this.next = now + 60; return; }
    }

    var s = this.bfs(p, dm, now, sd, true), bestCell = null, bestScore = -1e9, self = this;
    for (i = 0; i < s.order.length; i++) {
      var c = s.order[i], cx = c % W, cy = (c / W) | 0, dd = s.dist[c], sc = -dd * 2 + this.rand() * 6;
      if (g.itemVis[c] && !(this.level === 0 && this.rand() < 0.5)) sc += 90 - dd * 2;
      var nearFlower = false;
      for (var k = 0; k < 4; k++) { var v = E.DIRS[E.DIR_ORDER[k]], nx = cx + v[0], ny = cy + v[1]; if (nx >= 0 && ny >= 0 && nx < W && ny < H && g.grid[ny * W + nx] === 2) nearFlower = true; }
      if (nearFlower) sc += 25;
      enemies.forEach(function (o) {
        var md = Math.abs(o.x - cx) + Math.abs(o.y - cy);
        sc += (self.level + 1) * Math.max(0, 14 - md);
        if ((o.x === cx || o.y === cy) && md <= p.range) sc += 10 * self.level;
      });
      if (sc > bestScore) { bestScore = sc; bestCell = c; }
    }
    if (bestCell !== null && bestCell !== cur && s.first[bestCell]) g.requestMove(this.id, s.first[bestCell], now);
  };

  Bot.prototype.wantsBomb = function (p, enemies) {
    var cells = blastCells(this.g, { x: p.x, y: p.y, range: p.range });
    var g = this.g, hitsFlower = false, hitsEnemy = false;
    for (var i = 1; i < cells.length; i++) {
      if (g.grid[cells[i]] === 2) hitsFlower = true;
      for (var e = 0; e < enemies.length; e++) if (enemies[e].y * W + enemies[e].x === cells[i]) hitsEnemy = true;
    }
    if (hitsEnemy) return this.level > 0 || this.rand() < 0.5;
    return hitsFlower && this.rand() < (this.level === 0 ? 0.5 : 0.85);
  };

  return { Bot: Bot, dangerMap: dangerMap, blastCells: blastCells };
});
