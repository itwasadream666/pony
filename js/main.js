/* Pony Wood Online — application: screens, profile, practice and online matches. */
(function () {
  'use strict';
  var E = window.PWEngine, S = window.PWSprites, A = window.PWAudio, Bot = window.PWBot.Bot;
  var $ = function (id) { return document.getElementById(id); };
  var BOT_NAMES = ['Снежинка', 'Ромашка', 'Карамелька'];

  /* ---------- storage (localStorage) ---------- */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('pw.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('pw.' + k, JSON.stringify(v)); } catch (e) {} }
  };
  function defStats() { return { games: 0, wins: 0, losses: 0, draws: 0, bombs: 0, flowers: 0, items: 0, kills: 0, onlineGames: 0, onlineWins: 0, practiceGames: 0, lastGid: '' }; }
  var settings = Object.assign({ sfx: 70, music: 35, scheme: 'both', grid: '0', touch: 'auto', server: '', muted: false }, store.get('settings', {}));
  var stats = Object.assign(defStats(), store.get('stats', {}));
  var nick = store.get('nick', '');
  function saveSettings() { store.set('settings', settings); applySettings(); }
  function applySettings() {
    A.sfxVol = settings.sfx / 100; A.musicVol = settings.music / 100; A.muted = !!settings.muted; A.apply();
    renderer.showGrid = settings.grid === '1';
    $('g-sound').classList.toggle('off', !!settings.muted);
    var touch = settings.touch === 'on' || (settings.touch === 'auto' && window.matchMedia && matchMedia('(pointer: coarse)').matches);
    $('dpad').classList.toggle('show', touch);
  }
  function validNick(n) { n = (n || '').trim(); return /^[\p{L}\p{N}_\-. ]{2,16}$/u.test(n) ? n : null; }

  /* ---------- stage ---------- */
  var renderer = new window.PWRenderer($('game'));
  var bgCanvas = $('bg'), bgGarden = null, bgKind = '';
  function fit() {
    var s = Math.min(window.innerWidth / 960, window.innerHeight / 720), st = $('stage');
    st.style.width = Math.floor(960 * s) + 'px'; st.style.height = Math.floor(720 * s) + 'px'; st.style.setProperty('--u', s + 'px');
    renderer.resize(); drawBg(bgKind, true);
  }
  function drawBg(kind, force) {
    if (kind === bgKind && !force) return;
    bgKind = kind;
    var dpr = Math.min(window.devicePixelRatio || 1, 2), r = bgCanvas.getBoundingClientRect();
    bgCanvas.width = Math.max(320, Math.round(r.width * dpr)); bgCanvas.height = Math.round(bgCanvas.width * 0.75);
    var x = bgCanvas.getContext('2d'), k = bgCanvas.width / 960;
    x.setTransform(k, 0, 0, k, 0, 0); x.imageSmoothingQuality = 'high';
    var A = window.PWAssets, pic = A && A.get(kind === 'menu' ? 'menu' : 'plain');
    if (pic) x.drawImage(pic, 0, 0, 960, 720);
    else x.drawImage(S.makeScene(kind, kind === 'result' ? (resultColor || 'pink') : 'pink'), 0, 0, 960, 720);
  }
  if (window.PWAssets) window.PWAssets.onLoad(function (k) { if (k === 'menu' || k === 'plain') drawBg(bgKind, true); });
  S.installCssTextures();
  // pre-build the heavy garden art while the player is still in the menus
  setTimeout(function () { try { if (!(window.PWAssets && window.PWAssets.get('field'))) renderer.ensureAssets(); } catch (e) {} }, 2500);

  /* ---------- screens ---------- */
  var current = '';
  function show(name) {
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('active', s.id === 'scr-' + name); });
    current = name;
    input.enabled = false;
    if (name === 'menu') $('menu-nick').textContent = nick;
    if (name === 'profile') fillProfile();
    if (name === 'settings') fillSettings();
    if (name === 'online') { $('on-url').value = settings.server || window.PWNet.defaultUrl(); }
    if (name === 'game') { input.enabled = true; renderer.resize(); }
    drawBg(name === 'menu' || name === 'register' ? 'menu' : name === 'result' ? 'result' : 'plain');
    if (chat) syncChat();
  }
  var toastT = 0;
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('show'); }, 2600); }

  /* ---------- input ---------- */
  var match = null;
  var input = new window.PWInput.GridInput({
    scheme: function () { return settings.scheme; },
    clock: function () { return performance.now(); },
    onMove: function (d) { if (match && current === 'game') match.onMove(d); },   // press: one step + keep walking
    onHold: function (d) { if (match && current === 'game') match.onHold(d); },   // held direction changed / released
    onBomb: function () { if (match && current === 'game') match.onBomb(); },
    onKey: function (e) { return chatKey(e); },
    onReset: function () { if (match && match.onBlur) match.onBlur(); }
  });
  input.attach(window, document);
  window.addEventListener('keydown', function (e) {
    if (e.code === 'Escape' && current === 'game' && match && match.mode === 'practice') {
      if ($('g-confirm').classList.contains('show')) { $('g-confirm').classList.remove('show'); return; }
      if (match.paused) match.resume(); else match.pause();
    }
  });

  /* ---------- shared view builder (snapshot → render view) ---------- */
  function snapFree(snap, x, y) {
    if (x < 0 || y < 0 || x >= E.W || y >= E.H || snap.g.charAt(y * E.W + x) !== '0') return false;
    for (var i = 0; i < snap.bm.length; i++) if (snap.bm[i][1] === x && snap.bm[i][2] === y) return false;
    return true;
  }
  function snapBombFree(snap, x, y) { // same rule as Game.bombCanEnter
    if (!snapFree(snap, x, y)) return false;
    var i, c = y * E.W + x;
    for (i = 0; i < snap.it.length; i++) if (snap.it[i][0] === c) return false;
    for (i = 0; i < snap.p.length; i++) if (snap.p[i].a && snap.p[i].x === x && snap.p[i].y === y) return false;
    return true;
  }
  /* bomb tuple [id, x, y, owner, fuseLeft, fromX, fromY, slideElapsed, slideDir]: a kicked bomb
     slides one cell per SLIDE_MS; between two snapshots the slide is continued while the way is free */
  function bombView(snap, b, age) {
    var x = b[1], y = b[2], fx = b[5] === undefined ? x : b[5], fy = b[6] === undefined ? y : b[6], el = (b[7] || 0) + age, mv = b[8], prog = 1;
    if (mv) {
      var d = E.DIRS[mv], n = 0;
      while (age > 0 && el >= E.CFG.SLIDE_MS && n < 3 && snapBombFree(snap, x + d[0], y + d[1])) { fx = x; fy = y; x += d[0]; y += d[1]; el -= E.CFG.SLIDE_MS; n++; }
      prog = Math.max(0, Math.min(1, el / E.CFG.SLIDE_MS));
    }
    return [b[0], fx + (x - fx) * prog, fy + (y - fy) * prog, b[3], b[4] - age, mv && prog < 1 ? mv : ''];
  }
  /* remote ponies: absorb snapshot jumps (late step / wrong guess) into an offset that fades out quickly */
  function smoothPos(f, rx, ry, t) {
    if (f.lt === undefined || t - f.lt > 400) { f.ox = 0; f.oy = 0; }
    else {
      var dt = Math.max(1, t - f.lt), k = Math.exp(-dt / 70);
      f.ox *= k; f.oy *= k;
      var jx = f.lx - (rx + f.ox), jy = f.ly - (ry + f.oy), jump = Math.abs(jx) + Math.abs(jy);
      if (jump >= 2.5) { f.ox = 0; f.oy = 0; } else if (jump > 0.22 + dt / 110) { f.ox += jx; f.oy += jy; }
    }
    f.lx = rx + f.ox; f.ly = ry + f.oy; f.lt = t;
  }
  function buildView(snap, age, t, face, me, online) {
    var v = { t: t, grid: snap.g, items: snap.it, status: snap.st, players: [],
      bombs: snap.bm.map(function (b) { return bombView(snap, b, age); }),
      flames: snap.fl.map(function (f) { return [f[0], f[1], f[2] - age]; }).filter(function (f) { return f[2] > 0; }),
      countdownLeft: snap.sa - age, timeLeft: snap.st === 'countdown' ? E.CFG.ROUND_MS : snap.ea - age };
    if (snap.st === 'playing' && age - snap.sa < 800) v.goAgo = age - snap.sa;
    snap.p.forEach(function (p) {
      var f = face[p.id] || (face[p.id] = { left: p.s === 1 || p.s === 2, steps: 0, key: '', diedAt: 0 });
      var tt = p.el + age, fx = p.fx, fy = p.fy, px = p.x, py = p.y, dv = p.h && E.DIRS[p.h], n = 0;
      // a held key keeps the pony walking on the server: continue the walk (up to 3 cells) until the next snapshot
      if (online && p.id !== me && p.a && dv && snap.st === 'playing')
        while (tt >= p.sd && n < 3 && snapFree(snap, px + dv[0], py + dv[1])) { fx = px; fy = py; px += dv[0]; py += dv[1]; tt -= p.sd; n++; }
      var prog = Math.max(0, Math.min(1, tt / p.sd)), moving = prog < 1 && (px !== fx || py !== fy);
      var dir = moving ? (px > fx ? 'right' : px < fx ? 'left' : py > fy ? 'down' : 'up') : p.d;
      if (dir === 'left') f.left = true; else if (dir === 'right') f.left = false;
      var key = fx + ',' + fy + '>' + px + ',' + py;
      if (moving && key !== f.key) { f.key = key; f.steps++; }
      if (!p.a && !f.diedAt) f.diedAt = t;
      var rx = fx + (px - fx) * prog, ry = fy + (py - fy) * prog;
      if (online && p.id !== me && p.a) { smoothPos(f, rx, ry, t); rx = f.lx; ry = f.ly; }
      v.players.push({ id: p.id, name: p.n, slot: p.s, color: E.COLORS[p.s], rx: rx, ry: ry,
        moving: moving, phase: moving ? prog * 0.5 + (f.steps % 2) * 0.5 : t / 1600, faceLeft: f.left, dir: dir || 'down', alive: p.a, diedAgo: p.a ? 0 : t - f.diedAt,
        iv: p.iv - age, shield: p.sh, kick: p.k, b: p.b, r: p.r, sp: p.sp, marker: snap.st === 'countdown' });
    });
    return v;
  }
  var EMO_MS = 2600;
  function attachEmotes(v, emos, t) {
    for (var i = 0; i < v.players.length; i++) {
      var p = v.players[i], em = emos[p.id];
      if (em && t - em.t < EMO_MS && p.alive) { p.emo = window.PWChat.EMOTES[em.e]; p.emoAge = t - em.t; }
    }
  }
  function soundFor(ev, me) {
    if (ev.e === 'bomb') A.play('bomb');
    else if (ev.e === 'boom') A.play('boom');
    else if (ev.e === 'pickup') A.play('pickup');
    else if (ev.e === 'shield') A.play('shield');
    else if (ev.e === 'kick') A.play('kick');
    else if (ev.e === 'die' || ev.e === 'surrender') A.play('die');
  }

  /* ---------- practice (fully offline) ---------- */
  function SimClock() { this.sim = 0; this.wall = performance.now(); this.running = true; }
  SimClock.prototype.tick = function () { var w = performance.now(), dt = w - this.wall; this.wall = w; if (this.running) this.sim += Math.min(dt, 50); return this.sim; };
  SimClock.prototype.now = function () { return this.sim + (this.running ? Math.min(performance.now() - this.wall, 50) : 0); };

  function Practice(opts) { this.mode = 'practice'; this.opts = opts; this.me = 1; this.start(); }
  Practice.prototype.start = function () {
    showLink(null); // no connection badge offline
    this.clock = new SimClock(); this.face = {}; this.emos = {}; this.overSeen = 0; this.done = false; this.lastCount = 0; this.paused = false;
    var players = [{ id: 1, name: nick, slot: 0 }];
    for (var i = 0; i < this.opts.bots; i++) players.push({ id: i + 2, name: BOT_NAMES[i], slot: i + 1 });
    this.seed = (Math.random() * 4294967296) >>> 0;
    this.gid = 'p' + this.seed;
    this.game = new E.Game({ seed: this.seed, players: players, now: 0 });
    var g = this.game, lvl = this.opts.level;
    this.bots = players.slice(1).map(function (p) { return new Bot(g, p.id, lvl); });
  };
  Practice.prototype.onMove = function (d) {
    if (this.paused) return;
    var now = this.clock.now(), r = this.game.requestMove(1, d, now);
    this.game.setHold(1, d, now); // keep walking while the key is held
    if (r === 'blocked') A.play('bump');
  };
  Practice.prototype.onHold = function (d) { this.game.setHold(1, d, this.clock.now()); };
  Practice.prototype.emote = function (id, e) { this.emos[id] = { e: e, t: performance.now() }; };
  Practice.prototype.onBomb = function () { if (!this.paused) this.game.placeBomb(1, this.clock.now()); };
  Practice.prototype.surrender = function () { this.game.surrender(1, this.clock.now()); };
  Practice.prototype.onBlur = function () { if (current === 'game' && !this.done) this.pause(); };
  Practice.prototype.pause = function () { if (this.paused || this.done) return; this.clock.tick(); this.clock.running = false; this.paused = true; $('g-pause').classList.add('show'); };
  Practice.prototype.resume = function () { this.clock.wall = performance.now(); this.clock.running = true; this.paused = false; $('g-pause').classList.remove('show'); };
  Practice.prototype.tick = function () {
    var now = this.clock.tick(), g = this.game;
    if (!this.paused) {
      for (var i = 0; i < this.bots.length; i++) this.bots[i].think(now);
      g.update(now);
    }
    var t = performance.now(), evs = g.drainEvents();
    for (var j = 0; j < evs.length; j++) { soundFor(evs[j], 1); renderer.fx(evs[j], t); }
    countdownSound(this, g.startAt - now);
    if (g.status === 'over' && !this.done) {
      if (!this.overSeen) this.overSeen = now;
      if (now - this.overSeen > 900) { this.done = true; finish(this, g.winner, g.snapshot(now)); }
    }
    this.view = buildView(g.snapshot(now), 0, t, this.face, this.me, false);
    attachEmotes(this.view, this.emos, t);
  };
  function countdownSound(m, left) {
    var n = left > 0 ? Math.ceil(left / 1000) : 0;
    if (n !== m.lastCount) { if (n > 0) A.play('count'); else if (m.lastCount > 0) A.play('go'); m.lastCount = n; }
  }

  /* ---------- online ---------- */
  var net = new window.PWNet(), room = null, connecting = false;
  function Online(gid) {
    this.mode = 'online'; this.me = net.id; this.gid = gid; this.snap = null; this.face = {}; this.pred = null; this.trail = [];
    this.seq = 0; this.lastCount = 0; this.done = false; this.emos = {}; this.corrections = 0;
    this.ghosts = []; this.dings = 0; this.lastBombId = 0;
  }
  Online.prototype.onSnap = function (m) {
    var t = performance.now(), self = this;
    this.snap = m; this.recvAt = t;
    if (m.ev) m.ev.forEach(function (ev) {
      // our own bomb already got its "ding" when the key was pressed
      if (ev.e === 'bomb' && ev.id === self.me && self.dings > 0) { self.dings--; self.dropGhost(ev.x, ev.y, true); return; }
      soundFor(ev, net.id); renderer.fx(ev, t);
    });
    for (var i = 0; i < m.bm.length; i++) {
      if (m.bm[i][0] > this.lastBombId) this.lastBombId = m.bm[i][0];
      if (m.bm[i][3] === this.me) this.dropGhost(m.bm[i][1], m.bm[i][2]);
    }
    var sp = this.mine();
    if (sp) this.reconcile(sp, t);
  };
  /* How old the snapshot is in server time: independent of how late it arrived (net.serverNow, js/net.js). */
  Online.prototype.age = function (t) {
    var sn = net.serverNow(t), a = sn === null || typeof this.snap.now !== 'number' ? t - this.recvAt : sn - this.snap.now;
    return Math.max(0, Math.min(700, a));
  };
  /* own bomb shown at once ("ghost") until the server's snapshot has it */
  Online.prototype.dropGhost = function (x, y, any) { // any: the server put it elsewhere -> the oldest ghost goes
    for (var i = 0; i < this.ghosts.length; i++) if (this.ghosts[i].x === x && this.ghosts[i].y === y) { this.ghosts.splice(i, 1); return; }
    if (any) this.ghosts.shift();
  };
  Online.prototype.ghostAt = function (x, y) { for (var i = 0; i < this.ghosts.length; i++) if (this.ghosts[i].x === x && this.ghosts[i].y === y) return true; return false; };
  Online.prototype.mine = function () { if (!this.snap) return null; for (var i = 0; i < this.snap.p.length; i++) if (this.snap.p[i].id === this.me) return this.snap.p[i]; return null; };
  Online.prototype.walkable = function (x, y) { return snapFree(this.snap, x, y) && !this.ghostAt(x, y); };
  Online.prototype.playing = function (t) { var s = this.snap; return !!s && (s.st === 'playing' || (s.st === 'countdown' && s.sa - this.age(t) <= 0)); };
  Online.prototype.canAct = function (t) { var sp = this.mine(); return !!(this.pred && sp && sp.a && !this.done && this.playing(t === undefined ? performance.now() : t)); };

  /* Client-side prediction of our own pony — the same rules as the engine (Game._advance):
     a finished step is followed by the buffered press, otherwise by the held direction. */
  Online.prototype.stepTo = function (d, start) {
    var pr = this.pred, v = E.DIRS[d], nx = pr.x + v[0], ny = pr.y + v[1];
    pr.dir = d;
    if (!this.walkable(nx, ny)) { pr.fx = pr.x; pr.fy = pr.y; return false; }
    // the cell we leave counts as "recent" from now on (we stood there until this moment)
    var last = this.trail[this.trail.length - 1];
    if (last && last.x === pr.x && last.y === pr.y) last.t = start; else this.trail.push({ x: pr.x, y: pr.y, t: start });
    pr.fx = pr.x; pr.fy = pr.y; pr.x = nx; pr.y = ny; pr.stepStart = start; pr.stepEnd = start + pr.sd;
    this.trail.push({ x: nx, y: ny, t: start });
    return true;
  };
  Online.prototype.advance = function (t) {
    var pr = this.pred;
    if (!pr || t < pr.stepEnd || !this.canAct(t)) return;
    var start = t - pr.stepEnd <= E.CFG.LATE_START_MS ? pr.stepEnd : t;
    if (pr.buf) { var b = pr.buf; pr.buf = null; if (t - b.t <= E.CFG.BUFFER_MS + pr.sd && this.stepTo(b.dir, start)) return; }
    if (pr.hold) this.stepTo(pr.hold, start);
  };
  /* The server shows our pony about one round trip in the past. While walking it is fine as long as the
     server cell is one we entered recently (or the next one); at rest, once every input is acknowledged,
     the cells must be equal. Otherwise slide smoothly to the server position. */
  Online.prototype.reconcile = function (sp, t) {
    var pr = this.pred;
    if (!pr) { this.pred = { x: sp.x, y: sp.y, fx: sp.x, fy: sp.y, stepStart: 0, stepEnd: 0, buf: null, sd: sp.sd, dir: sp.d, hold: '' }; this.trail = [{ x: sp.x, y: sp.y, t: t }]; return; }
    pr.sd = sp.sd;
    if (!sp.a) { pr.x = pr.fx = sp.x; pr.y = pr.fy = sp.y; pr.stepEnd = 0; pr.buf = null; pr.hold = ''; return; }
    this.advance(t);
    var win = Math.max(450, 1.5 * (net.rtt || 120) + 3 * (net.jitter + net.rttVar) + 2 * sp.sd + 150), i;
    while (this.trail.length > 1 && t - this.trail[0].t > win) this.trail.shift();
    var ok = sp.x === pr.x && sp.y === pr.y;
    for (i = 0; !ok && i < this.trail.length; i++) ok = this.trail[i].x === sp.x && this.trail[i].y === sp.y;
    if (!ok && pr.hold) { var v = E.DIRS[pr.hold]; ok = sp.x === pr.x + v[0] && sp.y === pr.y + v[1]; } // server one step ahead
    // our newest press / release is not processed yet: the server may be one held step further; it undoes that
    // step when our message arrives (lag compensation in Game.php), so wait for the acknowledgement
    if (!ok && sp.q < this.seq && sp.el < sp.sd) for (i = -1; !ok && i < this.trail.length; i++) {
      var cx = i < 0 ? pr.x : this.trail[i].x, cy = i < 0 ? pr.y : this.trail[i].y;
      ok = sp.fx === cx && sp.fy === cy && Math.abs(sp.x - cx) + Math.abs(sp.y - cy) === 1;
    }
    if (!ok) { this.correct(sp, t); return; }
    var serverIdle = sp.el >= sp.sd && !sp.h, meIdle = t >= pr.stepEnd && !pr.buf && !pr.hold;
    if (serverIdle && meIdle && sp.q >= this.seq && (sp.x !== pr.x || sp.y !== pr.y)) this.correct(sp, t);
  };
  Online.prototype.predPos = function (t) {
    var pr = this.pred, prog = pr.stepEnd > pr.stepStart ? Math.max(0, Math.min(1, (t - pr.stepStart) / (pr.stepEnd - pr.stepStart))) : 1;
    return { rx: pr.fx + (pr.x - pr.fx) * prog, ry: pr.fy + (pr.y - pr.fy) * prog, prog: prog, moving: prog < 1 && (pr.x !== pr.fx || pr.y !== pr.fy) };
  };
  Online.prototype.correct = function (sp, t) {
    var pr = this.pred, c = this.predPos(t);
    pr.fx = c.rx; pr.fy = c.ry; pr.x = sp.x; pr.y = sp.y; pr.dir = sp.d;
    if (pr.buf && pr.buf.seq <= sp.q) pr.buf = null; // the server has already executed that press
    pr.stepStart = t; pr.stepEnd = t + Math.max(90, sp.el < sp.sd ? sp.sd - sp.el : 0);
    this.trail = [{ x: sp.x, y: sp.y, t: t }];
    this.corrections++;
    (this.corrLog || (this.corrLog = [])).push({ t: Math.round(t), sx: sp.x, sy: sp.y, el: sp.el, h: sp.h, q: sp.q, seq: this.seq, px: c.rx, py: c.ry });
    if (this.corrLog.length > 20) this.corrLog.shift();
  };
  /* key pressed: one step now (or after the current one) + keep walking while held */
  Online.prototype.onMove = function (d) {
    var sp = this.mine(), t = performance.now(), pr = this.pred;
    if (!pr || !sp || !sp.a || this.done || (this.snap.st !== 'playing' && this.snap.st !== 'countdown')) return;
    this.advance(t);
    var seq = ++this.seq;
    pr.hold = d;
    if (this.playing(t)) {
      if (t < pr.stepEnd) pr.buf = { dir: d, t: t, seq: seq };
      else if (!this.stepTo(d, t)) A.play('bump');
    }
    net.send({ t: 'move', d: d, s: seq, h: 1, x: pr.x, y: pr.y }); // the cell the press is executed from (server lag compensation)
  };
  /* held direction changed ('' = released): the pony stops on the next cell */
  Online.prototype.onHold = function (d) {
    var pr = this.pred; if (!pr || this.done) return;
    this.advance(performance.now());
    pr.hold = d || '';
    net.send({ t: 'hold', d: d || '', s: ++this.seq, x: pr.x, y: pr.y }); // where our pony stops / turns
  };
  /* Bomb: sent with the cell where we see our pony; shown and "ding"-ed right away when it surely fits. */
  Online.prototype.onBomb = function () {
    if (!this.canAct()) return;
    var t = performance.now(), c = this.predPos(t), x = Math.round(c.rx), y = Math.round(c.ry), s = this.snap, sp = this.mine(), n = this.ghosts.length, i, free = true;
    for (i = 0; i < s.bm.length; i++) { if (s.bm[i][3] === this.me) n++; if (s.bm[i][1] === x && s.bm[i][2] === y) free = false; }
    if (free && n < sp.b && !this.ghostAt(x, y) && s.g.charAt(y * E.W + x) === '0') {
      this.ghosts.push({ x: x, y: y, t: t, id: this.lastBombId + 1 + this.ghosts.length });
      this.dings++; A.play('bomb');
    }
    net.send({ t: 'bomb', x: x, y: y });
  };
  Online.prototype.surrender = function () { net.send({ t: 'surrender' }); };
  Online.prototype.onBlur = function () {}; // the controller already released the keys (onHold(''))
  Online.prototype.emote = function (id, e) { this.emos[id] = { e: e, t: performance.now() }; };
  Online.prototype.tick = function () {
    if (!this.snap) { this.view = null; return; }
    var t = performance.now(), pr = this.pred;
    this.advance(t);
    var age = this.age(t), keep = 1.6 * (net.rtt || 150) + 3 * net.jitter + 350;
    countdownSound(this, this.snap.sa - age);
    var v = buildView(this.snap, age, t, this.face, this.me, true);
    // ghost bombs the server never confirmed (bomb limit, someone was faster) fade away
    while (this.ghosts.length && t - this.ghosts[0].t > keep) { this.ghosts.shift(); if (this.dings > 0) this.dings--; }
    for (var g = 0; g < this.ghosts.length; g++) { var gh = this.ghosts[g]; v.bombs.push([gh.id, gh.x, gh.y, this.me, E.CFG.FUSE_MS - (t - gh.t), '']); }
    if (pr) for (var i = 0; i < v.players.length; i++) if (v.players[i].id === this.me && v.players[i].alive) {
      var c = this.predPos(t), f = this.face[this.me], p = v.players[i];
      if (pr.dir === 'left') f.left = true; else if (pr.dir === 'right') f.left = false;
      var key = pr.fx + ',' + pr.fy + '>' + pr.x + ',' + pr.y; if (c.moving && key !== f.pkey) { f.pkey = key; f.steps++; }
      p.rx = c.rx; p.ry = c.ry; p.moving = c.moving; p.faceLeft = f.left; p.phase = c.moving ? c.prog * 0.5 + (f.steps % 2) * 0.5 : t / 1600;
      p.dir = c.moving ? (pr.x > pr.fx ? 'right' : pr.x < pr.fx ? 'left' : pr.y > pr.fy ? 'down' : 'up') : (pr.dir || p.dir);
    }
    attachEmotes(v, this.emos, t);
    this.view = v;
    showLink(t);
  };
  /* connection badge (ping ± spread, coloured dot) and, when the link stays weak or silent, a banner over the field */
  var linkShown = '', warnSince = 0, okSince = 0, warnOn = false;
  function showLink(t) {
    var q = t === null ? '' : net.quality(t), j = Math.round(Math.max(net.jitter, net.rttVar)), bad = q === 'bad' || q === 'lost';
    var txt = !q ? '' : q === 'lost' ? '— мс' : net.rtt ? Math.round(net.rtt) + ' мс' + (j >= 10 ? ' ±' + j : '') : '';
    if (bad) { okSince = 0; if (!warnSince) warnSince = t; } else { warnSince = 0; if (!okSince) okSince = t; }
    if (!warnOn && bad && t - warnSince > (q === 'lost' ? 300 : 1500)) warnOn = true;
    if (warnOn && (!q || (!bad && t - okSince > 2000))) warnOn = false;
    var w = warnOn ? (q === 'lost' ? 'Нет ответа сервера…' : 'Слабая связь — пинг ' + Math.round(net.rtt) + ' мс') : '';
    var key = q + '|' + txt + '|' + w;
    if (key === linkShown) return;
    linkShown = key;
    var el = $('g-ping'); el.textContent = txt; el.className = 'ping' + (q ? ' q-' + q : '');
    el.title = 'Задержка до сервера туда-обратно и её разброс. Свои шаги и бомбы видны сразу, чужие пони сглаживаются.';
    var wn = $('g-netwarn'); wn.textContent = w; wn.classList.toggle('show', !!w);
  }

  function ensureNet() {
    var typed = ($('on-url').value || '').trim();
    if (net.connected) return Promise.resolve();
    if (connecting) return Promise.reject(new Error('busy'));
    var list = window.PWNet.candidates();
    if (typed && typed !== list[0]) list = [typed].concat(list.filter(function (u) { return u !== typed; }));
    connecting = true;
    var tried = [];
    function attempt(i) {
      var url = list[i]; tried.push(url);
      $('on-status').textContent = 'Подключение к ' + url + '…';
      return net.connect(url, nick).then(function () {
        connecting = false; $('on-url').value = url;
        settings.server = url === window.PWNet.defaultUrl() ? '' : url; saveSettings(); $('on-status').textContent = 'Подключено: ' + url;
      }, function (e) {
        var nickErr = e.message === 'nick_taken' || /занят|Ник/.test(e.message);
        if (!nickErr && i + 1 < list.length) return attempt(i + 1);
        connecting = false;
        var msg = nickErr ? e.message : 'Не удалось подключиться к серверу (' + tried.join(', ') + '). Проверь, что запущен php server/server.php, а на HTTPS-сайте путь …/ws проксируется на порт сервера (см. README → VPS).';
        if (!nickErr && location.protocol === 'https:' && /^ws:/.test(typed)) msg += ' Со страницы https:// браузер не пускает на ws:// — нужен wss:// через прокси.';
        $('on-status').textContent = msg; throw e;
      });
    }
    return attempt(0);
  }
  net.on('room', function (m) {
    if (!room || room.code !== m.code) { chat.clear(); lobbyEmos = {}; }
    room = m; renderLobby(); syncChat();
    if (m.state === 'lobby' && (current === 'online' || current === 'result' || current === 'game')) { if (match && match.mode === 'online') match = null; show('lobby'); }
    if (current === 'result' && match === null && m.state === 'result') updateAgain();
    if (current === 'result') updateAgain();
  });
  net.on('s', function (m) {
    if (!match || match.mode !== 'online' || match.gid !== m.gid) { match = new Online(m.gid); $('g-pause').classList.remove('show'); $('g-confirm').classList.remove('show'); show('game'); }
    match.onSnap(m);
  });
  net.on('result', function (m) {
    if (!match || match.mode !== 'online' || match.done) return;
    match.done = true;
    setTimeout(function () { finish(match, m.winner, { p: m.players }); }, 700);
  });
  net.on('error', function (m) { toast(m.msg || 'Ошибка'); if (current === 'online') $('on-status').textContent = m.msg || ''; });
  net.on('disconnect', function () { room = null; syncChat(); toast('Соединение с сервером потеряно'); if (match && match.mode === 'online') match = null; if (current !== 'menu' && current !== 'practice') show('online'); });

  /* ---------- room chat + smileys (lobby, game, results) ---------- */
  var chat = new window.PWChat({
    send: function (text) { net.send({ t: 'chat', text: text }); },
    emote: function (i) { sendEmote(i); },
    onFocus: function () { input.reset(true); } // typing never keeps the pony walking
  });
  var lobbyEmos = {};
  function chatMode() {
    if (!room || !net.connected) return '';
    if (current === 'lobby') return 'lobby';
    if (current === 'game' && match && match.mode === 'online') return 'game';
    if (current === 'result' && lastResult && lastResult.mode === 'online') return 'result';
    return '';
  }
  function syncChat() { chat.setMode(chatMode()); }
  function sendEmote(i) {
    if (current === 'game' && match && match.mode === 'practice') { match.emote(match.me, i); A.play('emo'); return; }
    if (net.connected && room) net.send({ t: 'emo', e: i });
  }
  /* keys outside text fields: Enter opens the chat (online), 1–8 = smiley above the pony */
  function chatKey(e) {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return false;
    var on = chat.mode !== '';
    if (on && (e.code === 'Enter' || e.code === 'NumpadEnter')) { e.preventDefault(); chat.focus(); return true; }
    if (e.code === 'Escape' && chat.pickerOpen()) { chat.closePicker(); return true; }
    var d = /^(?:Digit|Numpad)([1-8])$/.exec(e.code);
    if (d && (on || (current === 'game' && match))) { e.preventDefault(); sendEmote(+d[1] - 1); return true; }
    return false;
  }
  net.on('chat', function (m) {
    if (!room) return;
    chat.add(m, net.id);
    if (!m.sys && m.id !== net.id) A.play('chat');
  });
  net.on('chat_hist', function (m) { if (room && m.code === room.code) chat.history(m.list, net.id); });
  net.on('emo', function (m) {
    var p = room && room.players.filter(function (q) { return q.id === m.id; })[0];
    if (current === 'game' && match && match.mode === 'online') match.emote(m.id, m.e);
    else if (current === 'lobby') { lobbyEmos[m.id] = { e: m.e, t: performance.now() }; renderLobby(); }
    else if (p) chat.addEmote(p.nick, p.slot, m.e);
    A.play('emo');
  });

  function renderLobby() {
    if (!room) return;
    $('lb-code').textContent = room.code;
    var box = $('lb-slots'); box.innerHTML = '';
    var me = null;
    for (var s = 0; s < 4; s++) {
      var p = null; room.players.forEach(function (q) { if (q.slot === s) p = q; });
      var d = document.createElement('div'); d.className = 'slot' + (p ? '' : ' empty');
      if (p) {
        if (p.id === net.id) me = p;
        var c = document.createElement('canvas'); c.width = 112; c.height = 112; var x = c.getContext('2d'); x.scale(2, 2); S.drawPonyRig(x, 28, 53, 0.86, E.COLORS[s], { view: 'front', t: 0 });
        d.appendChild(c);
        var info = document.createElement('div');
        info.innerHTML = '<div class="nm"></div><div class="rd ' + (p.ready ? 'yes' : '') + '">' + (p.ready ? '✔ готов' : 'не готов') + (p.id === room.host ? ' · хозяин' : '') + '</div>';
        info.querySelector('.nm').textContent = p.nick + (p.id === net.id ? ' (вы)' : '');
        d.appendChild(info);
        var em = lobbyEmos[p.id], ago = em ? performance.now() - em.t : 1e9;
        if (ago < EMO_MS) { // smiley bubble over the card (continues its animation after a re-render)
          var bb = document.createElement('div'); bb.className = 'emo-bubble'; bb.textContent = window.PWChat.EMOTES[em.e];
          bb.style.animationDelay = (-Math.round(ago)) + 'ms'; d.appendChild(bb);
        }
      } else d.textContent = 'свободно';
      box.appendChild(d);
    }
    $('lb-ready').textContent = me && me.ready ? 'Не готов' : 'Готов';
    $('lb-ready').classList.toggle('on', !!(me && me.ready));
    $('lb-status').textContent = room.players.length < 2 ? 'Ждём соперников…' : (room.players.every(function (p) { return p.ready; }) ? 'Старт!' : 'Ждём готовности всех игроков');
  }

  /* ---------- results ---------- */
  var resultColor = 'pink', lastResult = null;
  function finish(m, winner, snap) {
    var me = m.me, players = snap.p, mine = null, others = [];
    players.forEach(function (p) { if (p.id === me) mine = p; else others.push(p.n); });
    var title, sub;
    if (winner === me) { title = 'Победа!'; sub = 'Вы выиграли игру.'; A.play('win'); }
    else if (winner === -1) { title = 'Ничья!'; sub = 'Победителя нет.'; A.play('lose'); }
    else { var wn = ''; players.forEach(function (p) { if (p.id === winner) wn = p.n; }); title = 'Поражение'; sub = 'Победила ' + wn + '.'; A.play('lose'); }
    var wp = null; players.forEach(function (p) { if (p.id === winner) wp = p; });
    resultColor = E.COLORS[(wp || mine || { s: 0 }).s];
    $('rs-title').textContent = title; $('rs-sub').textContent = sub;
    $('rs-opp').textContent = others.join(', ') || '—';
    var html = '<h3>Итоги раунда</h3><table><tr><th>Пони</th><th>Бомбы</th><th>Клумбы</th><th>Бонусы</th><th>Сбито</th></tr>';
    players.slice().sort(function (a, b) { return a.s - b.s; }).forEach(function (p) {
      html += '<tr class="' + (p.id === me ? 'me' : '') + '"><td>' + (p.id === winner ? '👑 ' : '') + esc(p.n) + '</td><td>' + p.st[0] + '</td><td>' + p.st[1] + '</td><td>' + p.st[2] + '</td><td>' + p.st[3] + '</td></tr>';
    });
    $('rs-board').innerHTML = html + '</table>';
    if (mine && stats.lastGid !== m.gid) {
      stats.lastGid = m.gid; stats.games++;
      if (winner === me) stats.wins++; else if (winner === -1) stats.draws++; else stats.losses++;
      stats.bombs += mine.st[0]; stats.flowers += mine.st[1]; stats.items += mine.st[2]; stats.kills += mine.st[3];
      if (m.mode === 'online') { stats.onlineGames++; if (winner === me) stats.onlineWins++; } else stats.practiceGames++;
      store.set('stats', stats);
    }
    lastResult = m;
    $('rs-again').disabled = false; $('rs-again').textContent = 'Играть снова';
    $('rs-ask').textContent = 'Хотите сыграть ещё раз?'; $('rs-ask').classList.remove('challenge');
    show('result'); drawBg('result', true);
    updateAgain();
  }
  function updateAgain() {
    if (!lastResult || lastResult.mode !== 'online' || !room) return;
    var votes = room.again || [], mine = votes.indexOf(net.id) >= 0;
    if (!mine && votes.length) { $('rs-ask').textContent = 'Соперник вызывает вас на реванш!'; $('rs-ask').classList.add('challenge'); }
    if (mine) { $('rs-again').disabled = true; $('rs-again').textContent = 'Ждём соперника…'; }
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- profile / settings ---------- */
  function fillProfile() {
    $('pf-nick').value = nick; $('pf-err').textContent = '';
    var rows = [['Всего игр', stats.games], ['Победы', stats.wins], ['Поражения', stats.losses], ['Ничьи', stats.draws],
      ['Процент побед', stats.games ? Math.round(stats.wins / stats.games * 100) + '%' : '—'], ['Онлайн-игр / побед', stats.onlineGames + ' / ' + stats.onlineWins],
      ['Бомб поставлено', stats.bombs], ['Клумб разрушено', stats.flowers], ['Бонусов собрано', stats.items], ['Соперников сбито', stats.kills]];
    $('pf-stats').innerHTML = rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>'; }).join('');
  }
  function segBind(id, get, set) {
    var el = $(id);
    el.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () { set(b.dataset.v); el.querySelectorAll('button').forEach(function (o) { o.classList.toggle('on', o === b); }); A.play('click'); });
    });
    el._sync = function () { var v = String(get()); el.querySelectorAll('button').forEach(function (o) { o.classList.toggle('on', o.dataset.v === v); }); };
  }
  function fillSettings() { $('st-sfx').value = settings.sfx; $('st-music').value = settings.music; ['st-scheme', 'st-grid', 'st-touch'].forEach(function (i) { $(i)._sync(); }); }
  segBind('st-scheme', function () { return settings.scheme; }, function (v) { settings.scheme = v; saveSettings(); });
  segBind('st-grid', function () { return settings.grid; }, function (v) { settings.grid = v; saveSettings(); });
  segBind('st-touch', function () { return settings.touch; }, function (v) { settings.touch = v; saveSettings(); });
  $('st-sfx').addEventListener('input', function () { settings.sfx = +this.value; saveSettings(); });
  $('st-sfx').addEventListener('change', function () { A.play('pickup'); });
  $('st-music').addEventListener('input', function () { settings.music = +this.value; saveSettings(); A.music(settings.music > 0); });
  var practiceOpts = { bots: 1, level: 1 };
  segBind('pr-bots', function () { return practiceOpts.bots; }, function (v) { practiceOpts.bots = +v; });
  segBind('pr-level', function () { return practiceOpts.level; }, function (v) { practiceOpts.level = +v; });

  /* ---------- legend (bonus pictures: js/assets.js ITEM_ART) ---------- */
  (function () {
    var items = [[0, 'Звёздочка цвета твоей пони — это бомба'], [1, 'Белая звёздочка: +1 бомба'], [2, 'Радуга: взрыв на клетку длиннее'], [3, 'Две подковы: шаг быстрее'],
      [6, 'Звёздочка с подковой: пинок — толкай звёздочки-бомбы'], [4, 'Пузырь с сердечком (редкий): защита от одного взрыва']];
    var box = $('legend');
    function draw() {
      box.innerHTML = '';
      items.forEach(function (it) {
        var d = document.createElement('div'), c = document.createElement('canvas'); c.width = 80; c.height = 80;
        var x = c.getContext('2d'); x.scale(2, 2);
        var star = it[0] === 0 && window.PWAssets && window.PWAssets.get('star_pink');
        if (star) x.drawImage(star, 1, 1, 38, 38); else if (it[0]) S.drawItem(x, it[0], 20, 20, 0, 18); else S.drawStar(x, 20, 21, 17, '#f41fe8', true);
        var s = document.createElement('span'); s.textContent = it[1]; d.appendChild(c); d.appendChild(s); box.appendChild(d);
      });
    }
    draw();
    if (window.PWAssets) window.PWAssets.onLoad(function (k) { if (k.indexOf('item_') === 0 || k === 'star_pink') draw(); });
  })();

  /* ---------- buttons ---------- */
  document.querySelectorAll('[data-go]').forEach(function (b) { b.addEventListener('click', function () { A.play('click'); show(b.dataset.go); }); });
  $('form-register').addEventListener('submit', function (e) {
    e.preventDefault(); var n = validNick($('reg-nick').value);
    if (!n) { $('reg-err').textContent = 'Ник: 2–16 символов (буквы, цифры, _ - .)'; return; }
    nick = n; store.set('nick', nick); A.unlock(); A.music(settings.music > 0); show('menu');
  });
  $('pf-save').addEventListener('click', function () {
    var n = validNick($('pf-nick').value);
    if (!n) { $('pf-err').textContent = 'Ник: 2–16 символов (буквы, цифры, _ - .)'; return; }
    nick = n; store.set('nick', nick); $('pf-err').textContent = ''; toast('Ник сохранён' + (net.connected ? ' (для онлайна переподключитесь)' : ''));
    if (net.connected) net.close();
  });
  $('pf-reset').addEventListener('click', function () { if (confirm('Сбросить всю статистику?')) { stats = defStats(); store.set('stats', stats); fillProfile(); } });
  $('pr-start').addEventListener('click', function () { A.play('click'); startPractice(); });
  function startPractice() { match = new Practice({ bots: practiceOpts.bots, level: practiceOpts.level }); $('g-pause').classList.remove('show'); $('g-confirm').classList.remove('show'); show('game'); }
  $('on-quick').addEventListener('click', function () { ensureNet().then(function () { net.send({ t: 'quick' }); }, function () {}); });
  $('on-create').addEventListener('click', function () { ensureNet().then(function () { net.send({ t: 'create' }); }, function () {}); });
  $('on-join').addEventListener('click', function () {
    var code = $('on-code').value.trim().toUpperCase(); if (code.length !== 4) { $('on-status').textContent = 'Код — 4 символа'; return; }
    ensureNet().then(function () { net.send({ t: 'join', code: code }); }, function () {});
  });
  $('on-code').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('on-join').click(); });
  $('lb-ready').addEventListener('click', function () { var me = room && room.players.filter(function (p) { return p.id === net.id; })[0]; net.send({ t: 'ready', v: !(me && me.ready) }); A.play('click'); });
  $('lb-leave').addEventListener('click', function () { net.send({ t: 'leave' }); room = null; show('online'); });
  $('g-surrender').addEventListener('click', function () { if (match && !match.done) { $('g-confirm').classList.add('show'); if (match.mode === 'practice') match.pause(); $('g-pause').classList.remove('show'); } });
  $('g-yes').addEventListener('click', function () { $('g-confirm').classList.remove('show'); if (match) { if (match.mode === 'practice') match.resume(); match.surrender(); } });
  $('g-no').addEventListener('click', function () { $('g-confirm').classList.remove('show'); if (match && match.mode === 'practice') match.resume(); });
  $('g-resume').addEventListener('click', function () { if (match && match.resume) match.resume(); });
  $('g-sound').addEventListener('click', function () { settings.muted = !settings.muted; saveSettings(); A.music(!settings.muted && settings.music > 0); });
  $('rs-again').addEventListener('click', function () {
    A.play('click');
    if (!lastResult) return;
    if (lastResult.mode === 'practice') startPractice();
    else { net.send({ t: 'again' }); $('rs-again').disabled = true; $('rs-again').textContent = 'Ждём соперника…'; }
  });
  $('rs-other').addEventListener('click', function () {
    A.play('click');
    if (lastResult && lastResult.mode === 'online' && net.connected) { net.send({ t: 'leave' }); room = null; match = null; show('online'); net.send({ t: 'quick' }); $('on-status').textContent = 'Ищем соперника…'; }
    else { match = null; show('online'); }
  });
  $('rs-menu').addEventListener('click', function () { A.play('click'); if (net.connected) { net.send({ t: 'leave' }); room = null; } match = null; show('menu'); });
  $('rs-howto').addEventListener('click', function () { A.play('click'); if (net.connected && lastResult && lastResult.mode === 'online') { net.send({ t: 'leave' }); room = null; } match = null; show('howto'); });
  document.querySelectorAll('#dpad button').forEach(function (b) {
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); input.virtualDown(b.dataset.a); }); // hold = keep walking
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { b.addEventListener(n, function () { input.virtualUp(b.dataset.a); }); });
  });
  document.addEventListener('pointerdown', function () { A.unlock(); if (!A.musicOn && settings.music > 0 && !settings.muted) A.music(true); }, { once: true });

  /* ---------- main loop ---------- */
  function frame() {
    if (match && current === 'game') {
      match.tick();
      if (match.view) renderer.draw(match.view, match.me);
    }
    requestAnimationFrame(frame);
  }
  window.addEventListener('resize', fit);
  applySettings(); fit();
  show(validNick(nick) ? 'menu' : 'register');
  requestAnimationFrame(frame);

  // test / debug hook (read-only access for automated tests)
  window.PW = { get match() { return match; }, get room() { return room; }, net: net, show: show, startPractice: startPractice, practiceOpts: practiceOpts, chat: chat, input: input, renderer: renderer };
})();
