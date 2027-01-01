/*
 * Pony Wood Online — deterministic game engine (grid / step based).
 * The same rules are ported 1:1 to PHP (server/Game.php). Both are
 * cross-checked by tests/crosscheck.test.js.
 *
 * Movement model (the most important part):
 *  - A pony always has an integer logical cell (x, y).
 *  - A step always moves exactly one cell. The logical cell switches to the
 *    target immediately, the renderer interpolates from (fx, fy) over stepDur.
 *  - A key press = requestMove(): one step now, or (while a step is running)
 *    stored in a 1-slot buffer (latest wins) and executed when the step ends.
 *  - Holding a key = setHold(dir): when a step ends and nothing is buffered the
 *    pony keeps walking cell by cell in that direction until the key is
 *    released (setHold('')) or the way is blocked. A short tap is one cell.
 *  - Kick bonus: walking into a bomb pushes it; it slides one cell per
 *    SLIDE_MS until a tree, flower bed, bomb, bonus or pony stops it.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PWEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var W = 13, H = 11;
  var TILE = { EMPTY: 0, TREE: 1, FLOWER: 2 };
  var ITEM = { NONE: 0, BOMB: 1, RANGE: 2, SPEED: 3, SHIELD: 4, RAINBOW: 5, KICK: 6 };
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var DIR_ORDER = ['up', 'down', 'left', 'right'];
  var CFG = {
    STEP_MS: 200, STEP_MIN: 120, STEP_DEC: 20,
    FUSE_MS: 2400, FLAME_MS: 550, SLIDE_MS: 80,
    START_BOMBS: 1, START_RANGE: 2, MAX_BOMBS: 8, MAX_RANGE: 10, MAX_SPEED: 4,
    COUNTDOWN_MS: 3000, ROUND_MS: 180000, OVER_DELAY_MS: 1200,
    BUFFER_MS: 260, LATE_START_MS: 60, SHIELD_INVULN_MS: 1200, UNDO_MS: 150,
    FLOWER_PCT: 82, ITEM_PCT: 40
  };
  var SPAWNS = [[0, 0], [12, 10], [12, 0], [0, 10]];
  var COLORS = ['pink', 'blue', 'yellow', 'mint'];

  /* mulberry32 returning uint32 — ported bit-exact to PHP */
  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return (t ^ (t >>> 14)) >>> 0;
    };
  }

  function isSafe(x, y) {
    for (var i = 0; i < SPAWNS.length; i++) {
      if (Math.abs(x - SPAWNS[i][0]) + Math.abs(y - SPAWNS[i][1]) <= 1) return true;
    }
    return false;
  }

  function genMap(seed) {
    var r = makeRng(seed), grid = [], items = [];
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var i = y * W + x;
      grid[i] = TILE.EMPTY; items[i] = ITEM.NONE;
      if (x % 2 === 1 && y % 2 === 1) { grid[i] = TILE.TREE; continue; }
      if (isSafe(x, y)) continue;
      if (r() % 100 < CFG.FLOWER_PCT) {
        grid[i] = TILE.FLOWER;
        if (r() % 100 < CFG.ITEM_PCT) {
          var k = r() % 100;
          // 29% +1 bomb, 29% +1 blast length, 17% speed, 17% kick, 8% shield (rare). RAINBOW (5) is no longer dropped.
          items[i] = k < 29 ? ITEM.BOMB : k < 58 ? ITEM.RANGE : k < 75 ? ITEM.SPEED : k < 92 ? ITEM.KICK : ITEM.SHIELD;
        }
      }
    }
    return { grid: grid, items: items };
  }

  function Game(opts) {
    var now = opts.now || 0;
    this.seed = opts.seed >>> 0;
    var m = genMap(this.seed);
    this.grid = m.grid;
    this.items = m.items;
    this.itemVis = []; this.itemBorn = [];
    this.flameUntil = []; this.flameKind = []; this.flameOwner = [];
    for (var i = 0; i < W * H; i++) { this.itemVis[i] = 0; this.itemBorn[i] = 0; this.flameUntil[i] = 0; this.flameKind[i] = ''; this.flameOwner[i] = -1; }
    this.bombs = [];
    this.bombSeq = 0;
    this.events = [];
    this.status = 'countdown';
    this.startAt = now + (opts.countdown === undefined ? CFG.COUNTDOWN_MS : opts.countdown);
    this.endAt = this.startAt + CFG.ROUND_MS;
    this.overAt = 0;
    this.winner = -1; // player id, -1 = none/draw
    this.now = now;
    this.players = [];
    var list = opts.players.slice().sort(function (a, b) { return a.slot - b.slot; });
    for (var j = 0; j < list.length; j++) {
      var pl = list[j], sp = SPAWNS[pl.slot];
      this.players.push({
        id: pl.id, name: pl.name, slot: pl.slot, color: COLORS[pl.slot],
        x: sp[0], y: sp[1], fx: sp[0], fy: sp[1], dir: 'down', alive: 1,
        maxBombs: CFG.START_BOMBS, range: CFG.START_RANGE, speed: 0, shield: 0, kick: 0,
        invulnUntil: 0, stepStart: 0, stepEnd: 0, buf: null, hold: '', seq: 0, diedAt: 0, auto: false, picked: false, holdAt: null,
        stats: { bombs: 0, flowers: 0, items: 0, kills: 0 }
      });
    }
    if (this.startAt <= now) this.status = 'playing';
  }

  var P = Game.prototype;

  P.player = function (id) {
    for (var i = 0; i < this.players.length; i++) if (this.players[i].id === id) return this.players[i];
    return null;
  };
  P.inBounds = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H; };
  P.bombAt = function (x, y) {
    for (var i = 0; i < this.bombs.length; i++) if (this.bombs[i].x === x && this.bombs[i].y === y) return this.bombs[i];
    return null;
  };
  P.walkable = function (x, y) {
    return this.inBounds(x, y) && this.grid[y * W + x] === TILE.EMPTY && !this.bombAt(x, y);
  };
  P.ponyAt = function (x, y) {
    for (var i = 0; i < this.players.length; i++) { var p = this.players[i]; if (p.alive && p.x === x && p.y === y) return p; }
    return null;
  };
  /* A kicked bomb may slide into an empty cell without bombs, bonuses or ponies. */
  P.bombCanEnter = function (x, y) {
    if (!this.inBounds(x, y)) return false;
    var i = y * W + x;
    return this.grid[i] === TILE.EMPTY && !this.itemVis[i] && !this.bombAt(x, y) && !this.ponyAt(x, y);
  };
  P.stepDur = function (p) { return Math.max(CFG.STEP_MIN, CFG.STEP_MS - p.speed * CFG.STEP_DEC); };
  P.isStepping = function (p, now) { return now < p.stepEnd; };

  /* Request a single step. Returns 'moved' | 'blocked' | 'buffered' | 'ignored'.
     hx, hy (optional, online): the cell from which the client executes this press, see _undoStep / _toward. */
  P.requestMove = function (id, dir, now, seq, hx, hy) {
    var p = this.player(id);
    if (!p || !p.alive || this.status !== 'playing' || !DIRS[dir]) {
      if (p && seq) p.seq = Math.max(p.seq, seq);
      return 'ignored';
    }
    this._advance(p, now);
    var ut = this._undoStep(p, hx, hy, now);
    if (ut >= 0) return this._startStep(p, dir, ut, seq || 0) ? 'moved' : 'blocked';
    if (now < p.stepEnd) {
      if (p.buf && p.buf.seq) p.seq = Math.max(p.seq, p.buf.seq); // replaced request is consumed
      p.buf = { dir: dir, t: now, seq: seq || 0 };
      if (hint(hx, hy)) { p.buf.hx = hx; p.buf.hy = hy; }
      return 'buffered';
    }
    return this._startStep(p, dir, now, seq || 0) ? 'moved' : 'blocked';
  };

  /* Hold a direction ('' = released). Also allowed during the countdown. hx, hy: like requestMove. */
  P.setHold = function (id, dir, now, seq, hx, hy) {
    var p = this.player(id);
    if (!p) return false;
    if (this.status === 'playing') this._advance(p, now);
    var nd = p.alive && DIRS[dir] ? dir : '', ut = this._undoStep(p, hx, hy, now);
    if (seq) p.seq = Math.max(p.seq, seq);
    p.holdAt = null;
    if (ut < 0 && hint(hx, hy) && this.status === 'playing' && p.alive && now < p.stepEnd && p.hold && p.hold === p.dir && nd !== p.hold && this._toward(p, hx, hy))
      p.holdAt = { x: hx, y: hy, d: nd, t: now }; // the client changed it one cell further on: keep walking there first
    else p.hold = nd;
    if (ut >= 0 && p.hold && this._startStep(p, p.hold, ut, 0)) p.auto = true;
    return true;
  };

  /* Online lag compensation (server/Game.php is the authority online; the same code here keeps both engines
     identical, crosscheck.test.js compares them). A client tells from which cell (hx, hy) its press, turn or
     release takes effect. When that message arrives late, the server has often already begun the next *held* step
     from that cell: such a young step (<= UNDO_MS, no bonus taken) is undone. When it arrives early, the pony is
     still walking into that cell: the change waits until it gets there (_toward). Returns the undone step start. */
  function hint(hx, hy) { return typeof hx === 'number' && typeof hy === 'number'; }
  P._undoStep = function (p, hx, hy, now) {
    if (!hint(hx, hy) || !p.alive || this.status !== 'playing' || !p.auto || p.picked || p.buf || now >= p.stepEnd) return -1;
    if (p.fx !== hx || p.fy !== hy || (p.x === hx && p.y === hy)) return -1;
    if (now - p.stepStart > Math.min(CFG.UNDO_MS, Math.floor(this.stepDur(p) * 3 / 4))) return -1;
    var b = this.bombAt(hx, hy);
    if (b && b.placedAt > p.stepStart) return -1;
    var t = p.stepStart;
    p.x = hx; p.y = hy; p.stepEnd = t; p.auto = false; p.holdAt = null;
    return t;
  };
  /* (x, y) is the next free cell straight ahead of the pony */
  P._toward = function (p, x, y) { var v = DIRS[p.dir]; return !!v && p.x + v[0] === x && p.y + v[1] === y && this.walkable(x, y); };

  /* Movement phase of one pony at time `now`: a finished step is followed by the
     buffered request, otherwise by the held direction. A step that ends between
     two updates starts on time (LATE_START_MS), so walking is perfectly even. */
  P._advance = function (p, now) {
    if (!p.alive || now < p.stepEnd) return;
    var start = (now - p.stepEnd <= CFG.LATE_START_MS) ? p.stepEnd : now, sd = this.stepDur(p), ha = p.holdAt, bf = p.buf;
    if (ha && ((p.x === ha.x && p.y === ha.y) || now - ha.t > CFG.BUFFER_MS + sd || !this._toward(p, ha.x, ha.y))) { p.hold = ha.d; p.holdAt = null; }
    if (bf) {
      // an early press waits for the cell where the client made it: one more step straight on first
      if (hint(bf.hx, bf.hy) && (p.x !== bf.hx || p.y !== bf.hy) && now - bf.t <= CFG.BUFFER_MS + sd && this._toward(p, bf.hx, bf.hy) &&
          this._startStep(p, p.dir, start, 0)) { p.auto = true; return; }
      p.buf = null;
      if (now - bf.t > CFG.BUFFER_MS + sd) { if (bf.seq) p.seq = Math.max(p.seq, bf.seq); }
      else if (this._startStep(p, bf.dir, start, bf.seq)) return;
    }
    if (p.hold && this._startStep(p, p.hold, start, 0)) p.auto = true;
  };

  P._startStep = function (p, dir, start, seq) {
    if (seq) p.seq = Math.max(p.seq, seq);
    p.dir = dir;
    var nx = p.x + DIRS[dir][0], ny = p.y + DIRS[dir][1];
    if (!this.walkable(nx, ny)) {
      p.fx = p.x; p.fy = p.y;
      if (p.kick) this._kick(p, nx, ny, dir, start);
      return false;
    }
    p.fx = p.x; p.fy = p.y; p.x = nx; p.y = ny;
    p.stepStart = start; p.stepEnd = start + this.stepDur(p); p.auto = false; p.picked = false;
    this._pickup(p, start);
    this.events.push({ e: 'step', id: p.id });
    return true;
  };

  /* Kick bonus: push the bomb in front of the pony (it starts sliding at once). */
  P._kick = function (p, x, y, dir, now) {
    var b = this.bombAt(x, y);
    if (!b || b.mv) return false;
    var nx = x + DIRS[dir][0], ny = y + DIRS[dir][1];
    if (!this.bombCanEnter(nx, ny)) return false;
    b.mv = dir; b.fx = x; b.fy = y; b.x = nx; b.y = ny; b.ms = now;
    if (this.flameUntil[ny * W + nx] > now && b.explodeAt > now) b.explodeAt = now;
    this.events.push({ e: 'kick', id: p.id, x: x, y: y, d: dir });
    return true;
  };

  P._pickup = function (p, now) {
    var i = p.y * W + p.x;
    if (!this.itemVis[i]) return;
    var t = this.items[i];
    this.items[i] = ITEM.NONE; this.itemVis[i] = 0;
    if (t === ITEM.BOMB) p.maxBombs = Math.min(CFG.MAX_BOMBS, p.maxBombs + 1);
    else if (t === ITEM.RANGE) p.range = Math.min(CFG.MAX_RANGE, p.range + 1);
    else if (t === ITEM.SPEED) p.speed = Math.min(CFG.MAX_SPEED, p.speed + 1);
    else if (t === ITEM.SHIELD) p.shield = 1;
    else if (t === ITEM.RAINBOW) p.range = CFG.MAX_RANGE;
    else if (t === ITEM.KICK) p.kick = 1;
    p.stats.items++; p.picked = true;
    this.events.push({ e: 'pickup', id: p.id, item: t, x: p.x, y: p.y });
  };

  P.activeBombs = function (id) {
    var n = 0;
    for (var i = 0; i < this.bombs.length; i++) if (this.bombs[i].owner === id) n++;
    return n;
  };

  /* The bomb goes to the cell the pony visually occupies most. */
  P.bombCell = function (p, now) {
    if (now < p.stepEnd && p.stepEnd > p.stepStart) {
      var prog = (now - p.stepStart) / (p.stepEnd - p.stepStart);
      if (prog < 0.5) return [p.fx, p.fy];
    }
    return [p.x, p.y];
  };

  /* hx, hy (optional, online): the cell where the client saw its pony; accepted when it is one of the two
     cells of the current step, so network jitter does not move the bomb (same rule as server/Game.php). */
  P.placeBomb = function (id, now, hx, hy) {
    var p = this.player(id);
    if (!p || !p.alive || this.status !== 'playing') return false;
    if (this.activeBombs(id) >= p.maxBombs) return false;
    var c = this.bombCell(p, now);
    if (hx !== undefined && hy !== undefined && hx !== null && hy !== null && (hx !== c[0] || hy !== c[1])) {
      this._advance(p, now);
      if ((hx === p.x && hy === p.y) || (hx === p.fx && hy === p.fy && now - p.stepStart <= Math.max(250, this.stepDur(p)))) c = [hx, hy];
    }
    if (this.bombAt(c[0], c[1])) return false;
    if (this.grid[c[1] * W + c[0]] !== TILE.EMPTY) return false;
    this.bombSeq++;
    this.bombs.push({ id: this.bombSeq, x: c[0], y: c[1], owner: id, range: p.range, placedAt: now, explodeAt: now + CFG.FUSE_MS, mv: '', fx: c[0], fy: c[1], ms: 0 });
    p.stats.bombs++;
    this.events.push({ e: 'bomb', id: id, x: c[0], y: c[1] });
    return true;
  };

  P.surrender = function (id, now) {
    var p = this.player(id);
    if (!p || !p.alive) return false;
    this._kill(p, now, -1, true);
    return true;
  };

  P._kill = function (p, now, killer, surrendered) {
    p.alive = 0; p.diedAt = now; p.buf = null; p.hold = ''; p.holdAt = null;
    p.fx = p.x; p.fy = p.y; p.stepEnd = Math.min(p.stepEnd, now);
    if (killer >= 0 && killer !== p.id) { var k = this.player(killer); if (k) k.stats.kills++; }
    this.events.push({ e: surrendered ? 'surrender' : 'die', id: p.id, by: killer, x: p.x, y: p.y });
  };

  P._setFlame = function (i, kind, until, owner) {
    var cur = this.flameUntil[i] > this.now ? this.flameKind[i] : '';
    var k = kind;
    if (cur && cur !== kind) {
      var hz = 'hlr', vt = 'vud';
      if (hz.indexOf(cur) >= 0 && hz.indexOf(kind) >= 0) k = 'h';
      else if (vt.indexOf(cur) >= 0 && vt.indexOf(kind) >= 0) k = 'v';
      else k = 'c';
    }
    this.flameKind[i] = k;
    this.flameUntil[i] = Math.max(this.flameUntil[i], until);
    this.flameOwner[i] = owner;
  };

  P._explode = function (b, now) {
    var idx = this.bombs.indexOf(b);
    if (idx >= 0) this.bombs.splice(idx, 1);
    var until = now + CFG.FLAME_MS;
    this._setFlame(b.y * W + b.x, 'c', until, b.owner);
    this.events.push({ e: 'boom', id: b.owner, x: b.x, y: b.y });
    var endKind = { up: 'u', down: 'd', left: 'l', right: 'r' };
    for (var d = 0; d < DIR_ORDER.length; d++) {
      var dn = DIR_ORDER[d], dx = DIRS[dn][0], dy = DIRS[dn][1];
      var mid = dx !== 0 ? 'h' : 'v';
      for (var s = 1; s <= b.range; s++) {
        var x = b.x + dx * s, y = b.y + dy * s;
        if (!this.inBounds(x, y)) break;
        var i = y * W + x;
        if (this.grid[i] === TILE.TREE) break;
        if (this.grid[i] === TILE.FLOWER) {
          this.grid[i] = TILE.EMPTY;
          if (this.items[i] !== ITEM.NONE) { this.itemVis[i] = 1; this.itemBorn[i] = now; }
          var ow = this.player(b.owner); if (ow) ow.stats.flowers++;
          this.events.push({ e: 'flower', x: x, y: y });
          this._setFlame(i, endKind[dn], until, b.owner);
          break;
        }
        var other = this.bombAt(x, y);
        if (other) {
          if (other.explodeAt > now) other.explodeAt = now;
          this._setFlame(i, s === b.range ? endKind[dn] : mid, until, b.owner);
          break;
        }
        if (this.itemVis[i] && this.itemBorn[i] < now) {
          this.items[i] = ITEM.NONE; this.itemVis[i] = 0;
          this._setFlame(i, endKind[dn], until, b.owner);
          break;
        }
        this._setFlame(i, s === b.range ? endKind[dn] : mid, until, b.owner);
      }
    }
  };

  P.update = function (now) {
    if (now < this.now) now = this.now;
    this.now = now;
    if (this.status === 'countdown') {
      if (now >= this.startAt) this.status = 'playing'; else return;
    }
    if (this.status === 'over') return;
    var i, p;
    // 1) movement: buffered presses, then held directions
    for (i = 0; i < this.players.length; i++) this._advance(this.players[i], now);
    // 2) kicked bombs slide one cell per SLIDE_MS; a burning cell sets them off
    for (i = 0; i < this.bombs.length; i++) {
      var sb = this.bombs[i];
      while (sb.mv && now >= sb.ms + CFG.SLIDE_MS) {
        var nx = sb.x + DIRS[sb.mv][0], ny = sb.y + DIRS[sb.mv][1];
        if (!this.bombCanEnter(nx, ny)) { sb.mv = ''; sb.fx = sb.x; sb.fy = sb.y; break; }
        sb.fx = sb.x; sb.fy = sb.y; sb.x = nx; sb.y = ny; sb.ms += CFG.SLIDE_MS;
        if (this.flameUntil[ny * W + nx] > now && sb.explodeAt > now) sb.explodeAt = now;
      }
    }
    // 3) bombs (timers are independent from movement)
    for (;;) {
      var next = null;
      for (i = 0; i < this.bombs.length; i++) {
        var b = this.bombs[i];
        if (b.explodeAt <= now && (!next || b.explodeAt < next.explodeAt || (b.explodeAt === next.explodeAt && b.id < next.id))) next = b;
      }
      if (!next) break;
      this._explode(next, now);
    }
    // 4) damage
    for (i = 0; i < this.players.length; i++) {
      p = this.players[i];
      if (!p.alive) continue;
      var c = p.y * W + p.x;
      if (this.flameUntil[c] > now && now >= p.invulnUntil) {
        if (p.shield) { p.shield = 0; p.invulnUntil = now + CFG.SHIELD_INVULN_MS; this.events.push({ e: 'shield', id: p.id }); }
        else this._kill(p, now, this.flameOwner[c], false);
      }
    }
    // 5) round state
    var alive = 0, last = -1;
    for (i = 0; i < this.players.length; i++) if (this.players[i].alive) { alive++; last = this.players[i].id; }
    if (!this.overAt && this.players.length > 1 && alive <= 1) this.overAt = now + CFG.OVER_DELAY_MS;
    if (!this.overAt && now >= this.endAt) this.overAt = now;
    if (this.overAt && now >= this.overAt) {
      this.status = 'over';
      this.winner = alive === 1 ? last : -1;
      this.events.push({ e: 'over', winner: this.winner });
    }
  };

  P.drainEvents = function () { var e = this.events; this.events = []; return e; };

  /* Compact snapshot (also the network format). */
  P.snapshot = function (now) {
    if (now === undefined) now = this.now;
    var g = '', it = [], fl = [], bm = [], ps = [], i;
    for (i = 0; i < W * H; i++) {
      g += this.grid[i];
      if (this.itemVis[i]) it.push([i, this.items[i]]);
      if (this.flameUntil[i] > now) fl.push([i, this.flameKind[i], this.flameUntil[i] - now]);
    }
    for (i = 0; i < this.bombs.length; i++) {
      var b = this.bombs[i];
      bm.push([b.id, b.x, b.y, b.owner, Math.max(0, b.explodeAt - now), b.fx, b.fy, b.mv ? now - b.ms : 0, b.mv]);
    }
    for (i = 0; i < this.players.length; i++) {
      var p = this.players[i];
      var sd = this.stepDur(p);
      var el = p.stepEnd > now ? now - p.stepStart : sd;
      ps.push({ id: p.id, n: p.name, s: p.slot, x: p.x, y: p.y, fx: p.fx, fy: p.fy, d: p.dir, a: p.alive,
        sd: sd, el: el, b: p.maxBombs, r: p.range, sp: p.speed, sh: p.shield, k: p.kick, h: p.hold,
        iv: Math.max(0, p.invulnUntil - now), q: p.seq, st: [p.stats.bombs, p.stats.flowers, p.stats.items, p.stats.kills] });
    }
    return { now: now, st: this.status, sa: this.startAt - now, ea: this.endAt - now, w: this.winner,
      g: g, it: it, bm: bm, fl: fl, p: ps };
  };

  return { W: W, H: H, TILE: TILE, ITEM: ITEM, DIRS: DIRS, DIR_ORDER: DIR_ORDER, CFG: CFG,
    SPAWNS: SPAWNS, COLORS: COLORS, makeRng: makeRng, genMap: genMap, Game: Game };
});
