/* Pony Wood Online — canvas renderer (960x720 logical, scaled to fit, HiDPI). */
(function (root) {
  'use strict';
  var S = root.PWSprites, E = root.PWEngine;
  var LW = 960, LH = 720, OX = 150, OY = 22, C = 60;
  var FONT = "'Trebuchet MS', 'Segoe UI', Arial, sans-serif";

  function Renderer(canvas) {
    this.cv = canvas; this.x = canvas.getContext('2d');
    this.bg = null; this.trees = []; this.flowers = []; this.portraits = {}; this.fences = {};
    this.particles = []; this.showGrid = false; this.quality = 'high';
    this.resize();
  }
  var R = Renderer.prototype;

  R.ensureAssets = function () {
    if (this.bg) return;
    this.bg = S.makeBackground(LW, LH, OX, OY, C * E.W, C * E.H);
    for (var i = 0; i < 4; i++) this.trees.push(S.makeTree(100 + i));
    for (var j = 0; j < 10; j++) this.flowers.push(S.makeFlowers(200 + j));
  };

  R.resize = function () {
    var dpr = Math.min(root.devicePixelRatio || 1, 2);
    var r = this.cv.getBoundingClientRect();
    var w = Math.max(320, Math.round(r.width * dpr)), h = Math.round(w * LH / LW);
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    this.k = w / LW;
  };

  R.portrait = function (color, blink) {
    var key = color + (blink ? 'b' : '');
    if (!this.portraits[key]) {
      var c = document.createElement('canvas'); c.width = 300; c.height = 320;
      var x = c.getContext('2d'); x.scale(2, 2); S.drawPortrait(x, 70, 112, 0.92, color, blink);
      this.portraits[key] = c;
    }
    return this.portraits[key];
  };
  R.fence = function (color) {
    if (!this.fences[color]) {
      var c = document.createElement('canvas'); c.width = 320; c.height = 160;
      var x = c.getContext('2d'); x.scale(2, 2); S.drawFence(x, 6, 4, 134, color);
      this.fences[color] = c;
    }
    return this.fences[color];
  };

  /* --- particles --- */
  R.fx = function (ev, now) {
    var cx, cy, i;
    if (ev.e === 'flower') {
      cx = OX + ev.x * C + 30; cy = OY + ev.y * C + 30;
      var cols = ['#ff5fae', '#c46be8', '#ffa94a', '#79aefc', '#ffffff', '#5fd23a'];
      for (i = 0; i < 16; i++) this.particles.push({ x: cx, y: cy, vx: (Math.random() - 0.5) * 0.28, vy: -Math.random() * 0.3 - 0.05, g: 0.0007, life: 700 + Math.random() * 400, t0: now, c: cols[i % cols.length], r: 2 + Math.random() * 2.5, kind: 'petal' });
    } else if (ev.e === 'pickup') {
      cx = OX + ev.x * C + 30; cy = OY + ev.y * C + 26;
      for (i = 0; i < 12; i++) { var a = i / 12 * Math.PI * 2; this.particles.push({ x: cx, y: cy, vx: Math.cos(a) * 0.12, vy: Math.sin(a) * 0.12, g: 0, life: 500, t0: now, c: '#fff6b0', r: 3, kind: 'spark' }); }
    } else if (ev.e === 'kick') { // dust puff where the hoof hits the bomb
      cx = OX + ev.x * C + 30; cy = OY + ev.y * C + 44;
      for (i = 0; i < 10; i++) this.particles.push({ x: cx, y: cy, vx: (Math.random() - 0.5) * 0.16, vy: -Math.random() * 0.08, g: 0, life: 420, t0: now, c: 'rgba(255,248,225,.9)', r: 3 + Math.random() * 3, kind: 'dust' });
    } else if (ev.e === 'die' || ev.e === 'surrender') {
      if (ev.x === undefined) return;
      cx = OX + ev.x * C + 30; cy = OY + ev.y * C + 20;
      for (i = 0; i < 18; i++) this.particles.push({ x: cx, y: cy, vx: (Math.random() - 0.5) * 0.22, vy: -Math.random() * 0.25, g: 0.0003, life: 900, t0: now, c: i % 2 ? '#ffe3f6' : '#fff8b0', r: 3, kind: 'spark' });
    }
  };

  function bedImage(gx, gy) {
    var A = root.PWAssets; if (!A) return null;
    if (gx % 2 === 0 && gy % 2 === 1) return A.get('bed_v');
    if (gx % 2 === 1) return A.get((gx + gy) % 4 === 0 ? 'bed_h2' : 'bed_h') || A.get('bed_h');
    return A.get('bed_x');
  }

  R.draw = function (v, me) {
    var A = root.PWAssets, field = A && A.get('field');
    if (!field) this.ensureAssets();
    var x = this.x, t = v.t;
    x.setTransform(this.k, 0, 0, this.k, 0, 0);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    // the trees of the bitmap garden are part of the background picture (they never change)
    x.drawImage(field || this.bg, 0, 0, LW, LH);
    var grid = v.grid, i, gx, gy, bed;

    // ground layer: flower beds, items
    for (i = 0; i < E.W * E.H; i++) {
      gx = i % E.W; gy = (i / E.W) | 0;
      if (grid[i] != 2) continue;
      if ((bed = bedImage(gx, gy))) x.drawImage(bed, OX + gx * C - 17, OY + gy * C - 17, 94, 94);
      else { this.ensureAssets(); x.drawImage(this.flowers[(gx * 7 + gy * 13) % this.flowers.length], OX + gx * C - 8, OY + gy * C - 8, 76, 76); }
    }
    if (this.showGrid) {
      x.strokeStyle = 'rgba(120,80,20,.18)'; x.lineWidth = 1;
      for (gx = 0; gx <= E.W; gx++) { x.beginPath(); x.moveTo(OX + gx * C, OY); x.lineTo(OX + gx * C, OY + E.H * C); x.stroke(); }
      for (gy = 0; gy <= E.H; gy++) { x.beginPath(); x.moveTo(OX, OY + gy * C); x.lineTo(OX + E.W * C, OY + gy * C); x.stroke(); }
    }
    for (i = 0; i < v.items.length; i++) { var it = v.items[i]; S.drawItem(x, it[1], OX + (it[0] % E.W) * C + 30, OY + ((it[0] / E.W) | 0) * C + 30, t + it[0] * 97); }
    // star bombs in the colour of the pony that placed them
    var colorOf = {}, alive = 0;
    for (i = 0; i < v.players.length; i++) { colorOf[v.players[i].id] = v.players[i].color; if (v.players[i].alive) alive++; }
    for (i = 0; i < v.bombs.length; i++) { var b = v.bombs[i]; S.drawBomb(x, OX + b[1] * C + 30, OY + b[2] * C + 28, b[4], t + b[0] * 131, colorOf[b[3]] || 'pink', !!b[5]); }
    for (i = 0; i < v.flames.length; i++) { var f = v.flames[i]; S.drawFlame(x, f[1], OX + (f[0] % E.W) * C, OY + ((f[0] / E.W) | 0) * C, f[2], E.CFG.FLAME_MS, t); }

    // rows: trees + ponies (depth sorted)
    // the last pony standing does a happy little hop
    var party = v.players.length > 1 && alive === 1 && v.status !== 'countdown';
    var ps = v.players.slice().sort(function (a, b) { return a.ry - b.ry; });
    for (i = 0; i < ps.length; i++) ps[i].celebrate = party && ps[i].alive;
    var pi = 0;
    for (gy = 0; gy < E.H; gy++) {
      if (!field) for (gx = 0; gx < E.W; gx++) if (grid[gy * E.W + gx] == 1) x.drawImage(this.trees[(gx + gy * 3) % this.trees.length], OX + gx * C - 10, OY + gy * C - 16, 80, 86);
      while (pi < ps.length && Math.floor(ps[pi].ry + 0.5) <= gy) { this.drawPlayer(ps[pi], t, me); pi++; }
    }
    while (pi < ps.length) { this.drawPlayer(ps[pi], t, me); pi++; }

    // particles
    for (i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i], age = t - p.t0;
      if (age > p.life || age < 0) { this.particles.splice(i, 1); continue; }
      var px = p.x + p.vx * age, py = p.y + p.vy * age + p.g * age * age;
      x.globalAlpha = 1 - age / p.life; x.fillStyle = p.c;
      if (p.kind === 'spark') S.star4(x, px, py, p.r * 1.4);
      else if (p.kind === 'dust') { x.beginPath(); x.arc(px, py, p.r * (1 + age / p.life), 0, 7); x.fill(); }
      else { x.beginPath(); x.ellipse(px, py, p.r, p.r * 0.6, age / 120, 0, 7); x.fill(); }
    }
    x.globalAlpha = 1;
    // smiley bubbles above the ponies (chat quick emotes)
    for (i = 0; i < v.players.length; i++) if (v.players[i].emo) this.drawEmote(v.players[i], t);
    this.drawPanel(v, t, me);
    this.drawHud(v, t);
  };

  /* ponies: animated rig (js/pony.js). Walking left/right -> side view, down -> front, up -> back.
     A pony hit by the rainbow sits down with a spring sticking out of its crown, then fades out. */
  var DEAD_SHOW = 5200, DEAD_FADE = 800, PONY_SC = 0.96;
  R.drawPlayer = function (p, t, me) {
    var x = this.x, cx = OX + p.rx * C + 30, cy = OY + p.ry * C + 56;
    if (!p.alive) {
      var ago = p.diedAgo;
      if (ago > DEAD_SHOW) return;
      x.save(); if (ago > DEAD_SHOW - DEAD_FADE) x.globalAlpha = Math.max(0, (DEAD_SHOW - ago) / DEAD_FADE);
      S.drawPonyRig(x, cx, cy, PONY_SC, p.color, { view: 'dead', t: t, deadAgo: ago });
      x.restore(); return;
    }
    var view = p.celebrate ? 'front' : p.dir === 'up' ? 'back' : p.dir === 'down' ? 'front' : 'side';
    var blink = !p.moving && ((t + p.slot * 1311) % 3400) < 140;
    this.footsteps(p, view, cx, cy, t);
    x.save();
    if (p.iv > 0 && Math.floor(t / 90) % 2) x.globalAlpha = 0.45;
    S.drawPonyRig(x, cx, cy, PONY_SC, p.color, { view: view, left: p.faceLeft, phase: p.celebrate ? t / 640 % 1 : p.phase, moving: p.moving || p.celebrate,
      t: t + p.slot * 977, blink: blink, hop: p.celebrate ? -Math.abs(Math.sin(t / 160)) * 9 : 0 });
    x.restore();
    if (p.shield) {
      x.save(); var g = x.createRadialGradient(cx - 6, cy - 34, 3, cx, cy - 26, 32);
      g.addColorStop(0, 'rgba(255,255,255,.05)'); g.addColorStop(0.8, 'rgba(200,230,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,.75)');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy - 26, 31 + Math.sin(t / 200) * 1.5, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.ellipse(cx - 14, cy - 44, 6, 3, -0.7, 0, 7); x.fill();
      x.restore();
    }
    if (p.id === me && p.marker) {
      x.save(); x.fillStyle = '#fff'; x.strokeStyle = '#d02a9c'; x.lineWidth = 3;
      var by = cy - 66 + Math.sin(t / 150) * 3;
      x.beginPath(); x.moveTo(cx - 9, by - 10); x.lineTo(cx + 9, by - 10); x.lineTo(cx, by); x.closePath(); x.stroke(); x.fill();
      x.restore();
    }
  };
  /* little dust puffs under the hooves while walking */
  R.footsteps = function (p, view, cx, cy, t) {
    var f = this.feet || (this.feet = {});
    if (!p.moving || this.quality === 'low') { f[p.id] = -1; return; }
    var n = Math.floor(p.phase * (view === 'side' ? 4 : 2));
    if (f[p.id] === undefined || f[p.id] < 0) { f[p.id] = n; return; }
    if (n === f[p.id]) return;
    f[p.id] = n;
    var side = view === 'side', dx = side ? (n % 2 ? 9 : -11) * (p.faceLeft ? -1 : 1) : (n % 2 ? 6 : -6);
    for (var i = 0; i < 2; i++) this.particles.push({ x: cx + dx + (Math.random() - 0.5) * 5, y: cy - 1, vx: (Math.random() - 0.5) * 0.03, vy: -0.012 - Math.random() * 0.012, g: 0,
      life: 340 + Math.random() * 120, t0: t, c: 'rgba(250,236,196,.75)', r: 1.6 + Math.random() * 1.4, kind: 'dust' });
  };

  var EMOJI_FONT = "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";
  R.drawEmote = function (p, t) {
    var x = this.x, age = p.emoAge, life = 2600;
    var cx = OX + p.rx * C + 30, cy = Math.max(30, OY + p.ry * C - 26);
    var pop = age < 160 ? 0.35 + 0.65 * Math.sin(age / 160 * Math.PI / 2) * 1.12 : age < 260 ? 1.12 - 0.12 * (age - 160) / 100 : 1;
    x.save();
    x.globalAlpha = age > life - 450 ? Math.max(0, (life - age) / 450) : 1;
    x.translate(cx, cy - Math.min(age, 600) * 0.012); x.scale(pop, pop);
    x.shadowColor = 'rgba(60,0,40,.35)'; x.shadowBlur = 6; x.shadowOffsetY = 2;
    x.fillStyle = '#fff'; S.roundRect(x, -23, -22, 46, 40, 15); x.fill();
    x.beginPath(); x.moveTo(-7, 16); x.lineTo(0, 27); x.lineTo(7, 16); x.closePath(); x.fill();
    x.shadowColor = 'transparent';
    x.strokeStyle = '#e64ec4'; x.lineWidth = 2.5; S.roundRect(x, -23, -22, 46, 40, 15); x.stroke();
    x.fillStyle = '#fff'; x.fillRect(-6, 15, 12, 4);
    x.beginPath(); x.moveTo(-7, 17); x.lineTo(0, 27); x.lineTo(7, 17); x.stroke();
    x.font = '26px ' + EMOJI_FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#000';
    x.fillText(p.emo, 0, -1);
    x.restore();
  };

  /* bonus badges on the portrait: shield + kick boot */
  function badges(x, p, rightX, topY, sc) {
    var k = 0;
    if (p.kick) { x.save(); x.translate(rightX - 2, topY + 16 * sc + k * 34 * sc); x.scale(sc * 0.82, sc * 0.82);
      S.drawItem(x, 6, 0, 0, 0, 15); x.restore(); k++; }
  }

  R.drawPanelImg = function (v, t, me) {
    var x = this.x, A = root.PWAssets, n = v.players.length, big = n <= 2;
    var sc = big ? 1 : 0.56, bh = big ? 292 : 172, pw = 153 * sc, ph = 273 * sc;
    var list = v.players.slice().sort(function (a, b) { return a.slot - b.slot; });
    for (var i = 0; i < list.length; i++) {
      var p = list[i], top = (big ? 8 : 4) + i * bh, im = A.get('portrait_' + p.color);
      x.save();
      if (!p.alive) { x.globalAlpha = 0.6; if ('filter' in x) x.filter = 'grayscale(1)'; }
      x.drawImage(im, -2, top, pw, ph);
      badges(x, p, pw - 20 * sc, top + 6 * sc, big ? 1 : 0.75);
      x.fillStyle = '#fff'; x.font = 'bold ' + (big ? 18 : 12) + 'px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineJoin = 'round'; x.strokeStyle = 'rgba(70,10,60,.75)'; x.lineWidth = big ? 4 : 3;
      var nm = p.name.length > 12 ? p.name.slice(0, 11) + '…' : p.name;
      nm += (p.id === me ? ' ★' : '');
      var tx = -2 + 66 * sc, ty = top + 236 * sc, maxw = 124 * sc, fs = big ? 18 : 12;
      while (fs > 9 && x.measureText(nm).width > maxw) { fs--; x.font = 'bold ' + fs + 'px ' + FONT; }
      x.strokeText(nm, tx, ty); x.fillText(nm, tx, ty);
      x.restore();
      var sy = top + ph + (big ? 10 : 7), ix = 16;
      x.save(); x.font = 'bold 13px ' + FONT; x.textAlign = 'left'; x.textBaseline = 'middle';
      var stats = [[1, p.b], [2, p.r], [3, p.sp]];
      for (var k = 0; k < stats.length; k++) {
        S.drawItem(x, stats[k][0], ix + k * 44, sy, 0, 9);
        x.fillStyle = '#fff'; x.strokeStyle = 'rgba(40,80,10,.8)'; x.lineWidth = 3; x.strokeText(stats[k][1], ix + k * 44 + 11, sy + 1); x.fillText(stats[k][1], ix + k * 44 + 11, sy + 1);
      }
      if (p.shield) S.drawItem(x, 4, ix + 3 * 44 - 4, sy, 0, 9);
      x.restore();
    }
  };

  R.drawPanel = function (v, t, me) {
    var A = root.PWAssets;
    if (A && v.players.every(function (p) { return A.get('portrait_' + p.color); })) return this.drawPanelImg(v, t, me);
    var x = this.x, n = v.players.length, big = n <= 2;
    var bh = big ? 292 : 168, sc = big ? 1 : 0.62;
    var list = v.players.slice().sort(function (a, b) { return a.slot - b.slot; });
    for (var i = 0; i < list.length; i++) {
      var p = list[i], top = 6 + i * bh;
      var blink = (Math.floor((t + p.slot * 1700) / 120) % 38) === 0;
      x.save();
      if (!p.alive) { x.globalAlpha = 0.55; if ('filter' in x) x.filter = 'grayscale(1)'; }
      var pw = 150 * sc, ph = 160 * sc;
      x.drawImage(this.portrait(p.color, blink), -4, top + (big ? 18 : 4), pw, ph);
      badges(x, p, pw - 18, top + (big ? 18 : 4), big ? 1 : 0.75);
      x.drawImage(this.fence(p.color), -6, top + (big ? 128 : 74), 160 * (big ? 1 : 0.95), 80 * (big ? 1 : 0.8));
      // name plate
      var py = top + (big ? 210 : 128), P = S.PALETTE[p.color];
      var bhh = big ? 50 : 36;
      if (!this.woodC) this.woodC = S.woodTexture(300, 80, '#6a3a26', false, 51);
      x.save(); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 8; x.shadowOffsetY = 3;
      x.fillStyle = '#4a2416'; x.fillRect(-4, py - 6, 148, bhh + 12); x.shadowColor = 'transparent';
      x.drawImage(this.woodC, -2, py - 4, 144, bhh + 8);
      var wg = x.createLinearGradient(0, py - 6, 0, py + bhh + 6); wg.addColorStop(0, 'rgba(255,220,180,.25)'); wg.addColorStop(0.5, 'rgba(0,0,0,0)'); wg.addColorStop(1, 'rgba(0,0,0,.4)');
      x.fillStyle = wg; x.fillRect(-4, py - 6, 148, bhh + 12);
      x.fillStyle = P.fence; x.fillRect(136, py - 10, 8, bhh + 18);
      x.restore();
      var g = x.createLinearGradient(0, py + 3, 0, py + bhh - 3); g.addColorStop(0, S.shade(P.plate, 0.55)); g.addColorStop(0.5, P.plate); g.addColorStop(1, P.fenceDark);
      x.fillStyle = g; S.roundRect(x, -12, py + 4, 140, bhh - 8, (bhh - 8) / 2.4); x.fill();
      x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 2; x.stroke();
      x.fillStyle = 'rgba(255,255,255,.25)'; S.roundRect(x, -8, py + 6, 130, (bhh - 8) * 0.4, 8); x.fill();
      x.fillStyle = '#fff'; x.font = 'bold ' + (big ? 17 : 14) + 'px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 3;
      var nm = p.name.length > 12 ? p.name.slice(0, 11) + '…' : p.name;
      x.fillText(nm + (p.id === me ? ' ★' : ''), 58, py + bhh / 2);
      x.shadowBlur = 0;
      x.restore();
      // bonuses
      var sy = py + (big ? 62 : 44), ix = 14;
      x.save(); x.font = 'bold 13px ' + FONT; x.textAlign = 'left'; x.textBaseline = 'middle';
      var stats = [[1, p.b], [2, p.r], [3, p.sp]];
      for (var k = 0; k < stats.length; k++) {
        S.drawItem(x, stats[k][0], ix + k * 44, sy, 0, 9);
        x.fillStyle = '#fff'; x.strokeStyle = 'rgba(40,80,10,.8)'; x.lineWidth = 3; x.strokeText(stats[k][1], ix + k * 44 + 11, sy + 1); x.fillText(stats[k][1], ix + k * 44 + 11, sy + 1);
      }
      if (p.shield) S.drawItem(x, 4, ix + 3 * 44 - 4, sy, 0, 9);
      x.restore();
    }
  };

  R.drawHud = function (v, t) {
    var x = this.x;
    // timer plank (bottom-left of the garden)
    if (v.timeLeft !== undefined) {
      var s = Math.max(0, Math.ceil(v.timeLeft / 1000)), txt = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
      x.save(); woodPlank(x, OX, 690, 92, 26);
      x.fillStyle = s <= 15 && Math.floor(t / 400) % 2 ? '#ffe36b' : '#fff'; x.font = 'bold 16px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('⏱ ' + txt, OX + 46, 703); x.restore();
    }
    if (v.status === 'countdown' && v.countdownLeft > 0) {
      var n = Math.ceil(v.countdownLeft / 1000), fr = (v.countdownLeft % 1000) / 1000;
      bubbleText(x, String(n), OX + C * E.W / 2, OY + C * E.H / 2, 90 + fr * 40, 1);
    } else if (v.goAgo !== undefined && v.goAgo < 800) {
      bubbleText(x, 'Вперёд!', OX + C * E.W / 2, OY + C * E.H / 2, 80, 1 - v.goAgo / 800);
    }
    if (v.banner) bubbleText(x, v.banner, OX + C * E.W / 2, OY + C * E.H / 2, 46, 1);
  };

  function woodPlank(x, X, Y, w, h) {
    var g = x.createLinearGradient(0, Y, 0, Y + h); g.addColorStop(0, '#b0614c'); g.addColorStop(1, '#6e3226');
    x.fillStyle = g; S.roundRect(x, X, Y, w, h, 5); x.fill();
    x.strokeStyle = 'rgba(60,20,10,.35)'; x.lineWidth = 1;
    for (var i = 1; i < 4; i++) { x.beginPath(); x.moveTo(X + 4, Y + i * h / 4); x.bezierCurveTo(X + w * 0.3, Y + i * h / 4 - 2, X + w * 0.6, Y + i * h / 4 + 2, X + w - 4, Y + i * h / 4); x.stroke(); }
  }
  function bubbleText(x, s, cx, cy, size, a) {
    x.save(); x.globalAlpha = Math.max(0, a); x.font = '900 ' + size + 'px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineJoin = 'round'; x.strokeStyle = '#7a1466'; x.lineWidth = size * 0.16; x.strokeText(s, cx, cy);
    x.strokeStyle = '#fff'; x.lineWidth = size * 0.08; x.strokeText(s, cx, cy);
    var g = x.createLinearGradient(0, cy - size / 2, 0, cy + size / 2); g.addColorStop(0, '#ffb3ef'); g.addColorStop(1, '#e02ab8');
    x.fillStyle = g; x.fillText(s, cx, cy); x.restore();
  }

  Renderer.LW = LW; Renderer.LH = LH; Renderer.OX = OX; Renderer.OY = OY; Renderer.C = C;
  root.PWRenderer = Renderer;
})(this);
