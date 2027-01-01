/* Pony Wood Online — painterly HD art (scenery, ponies, portraits, menu scenes).
   Everything is painted procedurally on canvas at 2x and cached, so there are no image files. */
(function (root) {
  'use strict';
  var S = root.PWSprites;
  var SS = 2;

  /* ---------- helpers ---------- */
  function rnd(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function mk(w, h, ss) { ss = ss || SS; var c = document.createElement('canvas'); c.width = Math.round(w * ss); c.height = Math.round(h * ss); var x = c.getContext('2d'); x.scale(ss, ss); return { c: c, x: x }; }
  function hex2(h) { var n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { var A = hex2(a), B = hex2(b); return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' + Math.round(A[1] + (B[1] - A[1]) * t) + ',' + Math.round(A[2] + (B[2] - A[2]) * t) + ')'; }
  function rgba(h, a) { var A = hex2(h); return 'rgba(' + A[0] + ',' + A[1] + ',' + A[2] + ',' + a + ')'; }
  var shade = S.shade, roundRect = S.roundRect;

  // batched blades: grouped by colour so 30k strokes cost a few dozen stroke() calls
  // blades are spread over 5 interleaved layers so light and dark colours mix naturally
  function Blades() { this.g = {}; this.n = 0; }
  Blades.prototype.add = function (col, w, x0, y0, x1, y1, cx, cy) {
    var k = ((this.n++ * 7) % 5) + '|' + col + '|' + w.toFixed(1), a = this.g[k] || (this.g[k] = []); a.push(x0, y0, cx, cy, x1, y1);
  };
  Blades.prototype.draw = function (x, order) {
    var keys = Object.keys(this.g);
    keys.sort(function (a, b) { var A = a.split('|'), B = b.split('|'); return (A[0] - B[0]) || (order ? order.indexOf(A[1]) - order.indexOf(B[1]) : 0); });
    x.lineCap = 'round';
    for (var i = 0; i < keys.length; i++) {
      var p = keys[i].split('|'), a = this.g[keys[i]]; x.strokeStyle = p[1]; x.lineWidth = +p[2]; x.beginPath();
      for (var j = 0; j < a.length; j += 6) { x.moveTo(a[j], a[j + 1]); x.quadraticCurveTo(a[j + 2], a[j + 3], a[j + 4], a[j + 5]); }
      x.stroke();
    }
  };
  function bladeAt(B, R, cols, px, py, len, lean, w) {
    var ang = -Math.PI / 2 + lean, ex = px + Math.cos(ang) * len, ey = py + Math.sin(ang) * len;
    var cx = px + Math.cos(ang) * len * 0.5 - lean * len * 0.25, cy = py + Math.sin(ang) * len * 0.55;
    B.add(cols[(R() * cols.length) | 0], w, px, py, ex, ey, cx, cy);
  }
  function soft(x, cx, cy, r, col, a) {
    var g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
    x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  function wobblyRect(x, X, Y, w, h, r, amp, R, step) {
    // rounded rectangle with a hand-painted, noisy outline
    var pts = [], per = 2 * (w + h - 4 * r) + 2 * Math.PI * r, n = Math.max(24, Math.round(per / (step || 6)));
    var ph1 = R() * 6, ph2 = R() * 6;
    for (var i = 0; i < n; i++) {
      var d = i / n * per, px, py, nx, ny, L1 = w - 2 * r, L2 = h - 2 * r, q = Math.PI * r / 2;
      if (d < L1) { px = X + r + d; py = Y; nx = 0; ny = -1; }
      else if ((d -= L1) < q) { var a = -Math.PI / 2 + d / r; px = X + w - r + Math.cos(a) * r; py = Y + r + Math.sin(a) * r; nx = Math.cos(a); ny = Math.sin(a); }
      else if ((d -= q) < L2) { px = X + w; py = Y + r + d; nx = 1; ny = 0; }
      else if ((d -= L2) < q) { a = d / r; px = X + w - r + Math.cos(a) * r; py = Y + h - r + Math.sin(a) * r; nx = Math.cos(a); ny = Math.sin(a); }
      else if ((d -= q) < L1) { px = X + w - r - d; py = Y + h; nx = 0; ny = 1; }
      else if ((d -= L1) < q) { a = Math.PI / 2 + d / r; px = X + r + Math.cos(a) * r; py = Y + h - r + Math.sin(a) * r; nx = Math.cos(a); ny = Math.sin(a); }
      else if ((d -= q) < L2) { px = X; py = Y + h - r - d; nx = -1; ny = 0; }
      else { d -= L2; a = Math.PI + d / r; px = X + r + Math.cos(a) * r; py = Y + r + Math.sin(a) * r; nx = Math.cos(a); ny = Math.sin(a); }
      var o = (Math.sin(i * 0.9 + ph1) * 0.5 + Math.sin(i * 2.3 + ph2) * 0.3 + (R() - 0.5) * 0.6) * amp;
      pts.push([px + nx * o, py + ny * o, nx, ny]);
    }
    x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
    for (i = 1; i <= n; i++) { var p0 = pts[i - 1], p1 = pts[i % n]; x.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2); }
    x.closePath();
    return pts;
  }

  var GRASS = ['#1f6614', '#2a7d1a', '#368f1f', '#43a326', '#52b52d', '#62c434', '#76d23e', '#8ade4c', '#a2e862'];
  var TUFT_W, TUFT = ['#0e440a', '#14580d', '#1b6c12', '#238217', '#2d971d', '#3aa824', '#4fb92f', '#6cc842', '#8fd65e'];

  TUFT_W = [TUFT[0], TUFT[1], TUFT[1], TUFT[2], TUFT[2], TUFT[3], TUFT[3], TUFT[3], TUFT[4], TUFT[4], TUFT[5], TUFT[6]];
  /* lush grass texture over a rectangle (optionally limited by a test) */
  function paintGrass(x, X, Y, w, h, R, opt) {
    opt = opt || {};
    var cols = opt.cols || GRASS, dens = opt.density || 0.11, B = new Blades(), n = Math.round(w * h * dens);
    var lmin = opt.lmin || 5, lmax = opt.lmax || 12;
    for (var i = 0; i < n; i++) {
      var px = X + R() * w, py = Y + R() * h;
      if (opt.test && !opt.test(px, py)) continue;
      bladeAt(B, R, cols, px, py, lmin + R() * (lmax - lmin), (R() - 0.5) * (opt.lean || 0.9), 0.7 + R() * 1.1);
    }
    B.draw(x, cols);
  }

  /* ---------- decorations on the meadow ---------- */
  function daisy(x, cx, cy, r, petal, center, R) {
    var n = 8 + ((R() * 4) | 0);
    x.save(); x.translate(cx, cy); x.rotate(R() * 6);
    x.fillStyle = 'rgba(10,50,0,.25)'; x.beginPath(); x.ellipse(1, 1.5, r * 1.05, r * 0.9, 0, 0, 7); x.fill();
    for (var i = 0; i < n; i++) {
      x.rotate(Math.PI * 2 / n);
      var g = x.createLinearGradient(0, 0, 0, -r); g.addColorStop(0, shade(petal, -0.25)); g.addColorStop(0.5, petal); g.addColorStop(1, shade(petal, 0.4));
      x.fillStyle = g; x.beginPath(); x.ellipse(0, -r * 0.55, r * 0.22, r * 0.5, 0, 0, 7); x.fill();
    }
    var cg = x.createRadialGradient(-r * 0.1, -r * 0.1, 0, 0, 0, r * 0.3); cg.addColorStop(0, '#fff3a0'); cg.addColorStop(0.6, center); cg.addColorStop(1, shade(center, -0.35));
    x.fillStyle = cg; x.beginPath(); x.arc(0, 0, r * 0.3, 0, 7); x.fill();
    x.restore();
  }
  function clover(x, cx, cy, r, R) {
    x.save(); x.translate(cx, cy); x.rotate(R() * 6);
    for (var i = 0; i < 3; i++) {
      x.rotate(Math.PI * 2 / 3);
      var g = x.createRadialGradient(0, -r * 0.5, 0, 0, -r * 0.5, r * 0.7); g.addColorStop(0, '#3fae2c'); g.addColorStop(1, '#1d6a14');
      x.fillStyle = g; x.beginPath(); x.moveTo(0, 0);
      x.bezierCurveTo(-r * 0.9, -r * 0.3, -r * 0.7, -r * 1.15, 0, -r * 0.8); x.bezierCurveTo(r * 0.7, -r * 1.15, r * 0.9, -r * 0.3, 0, 0); x.fill();
      x.strokeStyle = 'rgba(190,240,160,.55)'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(0, -r * 0.1); x.lineTo(0, -r * 0.7); x.stroke();
    }
    x.restore();
  }
  function mushroom(x, cx, cy, r) {
    x.save(); x.translate(cx, cy);
    x.fillStyle = 'rgba(10,50,0,.3)'; x.beginPath(); x.ellipse(0, 1, r, r * 0.35, 0, 0, 7); x.fill();
    x.fillStyle = '#f4eedd'; roundRect(x, -r * 0.28, -r * 0.9, r * 0.56, r * 0.95, r * 0.2); x.fill();
    var g = x.createRadialGradient(-r * 0.3, -r * 1.3, 0, 0, -r, r * 1.1); g.addColorStop(0, '#ff8a6a'); g.addColorStop(0.5, '#e4261c'); g.addColorStop(1, '#8e0f0a');
    x.fillStyle = g; x.beginPath(); x.ellipse(0, -r * 0.85, r, r * 0.62, 0, Math.PI, 0); x.closePath(); x.fill();
    x.fillStyle = '#fff'; [[-0.45, -1.05, 0.16], [0.15, -1.25, 0.14], [0.5, -0.95, 0.12], [-0.05, -0.95, 0.1]].forEach(function (d) { x.beginPath(); x.arc(d[0] * r, d[1] * r, d[2] * r, 0, 7); x.fill(); });
    x.restore();
  }

  /* ---------- FLOWER (5 round petals, like the beds of the original) ---------- */
  var FLOWER_COLS = [['#ff6fa8', '#c72a6c'], ['#ffb347', '#d0741a'], ['#ffffff', '#c9c2d8'], ['#c46be8', '#7a2aa8'], ['#78aef5', '#3a6ac8'], ['#ff8fc8', '#d0408c'], ['#ffd84a', '#c7951a']];
  function flower(x, cx, cy, r, ci, R) {
    var c = FLOWER_COLS[ci], rot = R() * 6;
    x.save(); x.translate(cx, cy); x.rotate(rot);
    x.fillStyle = 'rgba(0,40,0,.32)'; x.beginPath(); x.arc(1.2, 2.2, r * 1.02, 0, 7); x.fill();
    for (var i = 0; i < 5; i++) {
      var a = i / 5 * Math.PI * 2, px = Math.cos(a) * r * 0.5, py = Math.sin(a) * r * 0.5;
      var g = x.createRadialGradient(px * 0.3, py * 0.3, r * 0.05, px, py, r * 0.62);
      g.addColorStop(0, shade(c[0], 0.55)); g.addColorStop(0.55, c[0]); g.addColorStop(1, c[1]);
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r * 0.52, 0, 7); x.fill();
      x.strokeStyle = rgba(c[1], 0.55); x.lineWidth = 0.6; x.stroke();
    }
    var cg = x.createRadialGradient(-r * 0.08, -r * 0.08, 0, 0, 0, r * 0.32);
    cg.addColorStop(0, '#fff7b0'); cg.addColorStop(0.5, '#ffcf3a'); cg.addColorStop(1, '#c8780c');
    x.fillStyle = cg; x.beginPath(); x.arc(0, 0, r * 0.3, 0, 7); x.fill();
    x.fillStyle = 'rgba(140,70,0,.6)';
    for (i = 0; i < 6; i++) { var b = i * 1.05 + rot; x.beginPath(); x.arc(Math.cos(b) * r * 0.16, Math.sin(b) * r * 0.16, r * 0.04, 0, 7); x.fill(); }
    x.restore();
  }
  function leaf(x, cx, cy, len, ang, R) {
    x.save(); x.translate(cx, cy); x.rotate(ang);
    var g = x.createLinearGradient(0, -len * 0.3, 0, len * 0.3); g.addColorStop(0, '#5fc23a'); g.addColorStop(1, '#1f7016');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.5, -len * 0.34, len, 0); x.quadraticCurveTo(len * 0.5, len * 0.34, 0, 0); x.fill();
    x.strokeStyle = 'rgba(200,255,170,.45)'; x.lineWidth = 0.5; x.beginPath(); x.moveTo(1, 0); x.lineTo(len * 0.85, 0); x.stroke();
    x.restore();
  }

  /* destructible flower bed: grass tuft + cluster of 6 flowers.  Sprite: 76x76 centred on the cell. */
  function makeFlowers(seed) {
    var W = 76, s = mk(W, W), x = s.x, R = rnd(seed * 7919 + 3);
    var o = 8; // cell starts at (8,8)
    // small patch of grass + leaves under the flowers (the sandy path stays visible around it)
    soft(x, o + 30, o + 32, 30, '#1b6a12', 0.75);
    x.save(); x.beginPath(); x.ellipse(o + 30, o + 33, 25, 22, 0, 0, 7); x.clip();
    paintGrass(x, o, o + 6, 60, 56, R, { cols: TUFT_W, density: 0.45, lmin: 4, lmax: 9 });
    x.restore();
    // fringe blades spilling over the path
    var B = new Blades();
    for (var i = 0; i < 46; i++) {
      var a0 = R() * Math.PI * 2, px = o + 30 + Math.cos(a0) * 24, py = o + 34 + Math.sin(a0) * 21;
      bladeAt(B, R, TUFT_W, px, py, 4 + R() * 6, Math.cos(a0) * 0.8, 0.8 + R() * 0.7);
    }
    B.draw(x, TUFT);
    // leaves + flowers (2 rows of 3, slightly jittered like the original beds)
    for (i = 0; i < 9; i++) leaf(x, o + 8 + R() * 44, o + 12 + R() * 40, 7 + R() * 5, R() * 6, R);
    var cells = [[0.22, 0.3], [0.52, 0.24], [0.8, 0.34], [0.3, 0.66], [0.6, 0.62], [0.84, 0.76]];
    var used = [], ci0 = (R() * 7) | 0;
    for (i = 0; i < cells.length; i++) {
      if (i >= 6) continue;
      var ci = (ci0 + i * 3 + ((R() * 2) | 0)) % 7;
      flower(x, o + cells[i][0] * 60 + (R() - 0.5) * 5, o + cells[i][1] * 60 + (R() - 0.5) * 4 - 2, 7.6 + R() * 1.4, ci, R);
    }
    return s.c;
  }

  /* ---------- TREE (lime bush with red-brown roots).  Sprite 80x86, cell centre at (40,46) ---------- */
  function makeTree(seed) {
    var s = mk(80, 86), x = s.x, R = rnd(seed * 104729 + 11), cx = 40, cy = 35, r = 25.5;
    // shadow on the tuft
    x.save(); x.fillStyle = 'rgba(0,30,0,.32)'; x.beginPath(); x.ellipse(cx + 4, 64, 24, 7, 0, 0, 7); x.fill(); x.restore();
    // roots (red-brown, spreading out under the crown like in the original)
    x.save(); x.translate(cx, 60);
    for (var i = 0; i < 7; i++) {
      var a = (i / 6 - 0.5) * 2.6 + (R() - 0.5) * 0.25, len = 11 + R() * 8, ex = Math.sin(a) * len, ey = 5 + Math.cos(a) * 3 + R() * 2;
      var rg0 = x.createLinearGradient(0, -4, ex, ey); rg0.addColorStop(0, '#a8483a'); rg0.addColorStop(1, '#5e1f18');
      x.fillStyle = rg0; x.beginPath(); x.moveTo(-3.5, -5); x.quadraticCurveTo(ex * 0.45, ey * 0.2 - 1, ex, ey);
      x.quadraticCurveTo(ex * 0.45 + 1.5, ey * 0.2 + 2.5, 3.5, -5); x.closePath(); x.fill();
    }
    var tg = x.createLinearGradient(-6, 0, 6, 0); tg.addColorStop(0, '#5a1e18'); tg.addColorStop(0.5, '#b05242'); tg.addColorStop(1, '#5a1e18');
    x.fillStyle = tg; roundRect(x, -5, -12, 10, 12, 3); x.fill();
    x.restore();
    // crown silhouette: bumpy circle
    x.save();
    x.beginPath();
    var n = 26;
    for (i = 0; i <= n; i++) {
      var aa = i / n * Math.PI * 2, rr = r * (1 + Math.sin(aa * 7 + seed) * 0.025 + (R() - 0.5) * 0.05) * (aa > 0.2 && aa < 2.9 ? 0.97 : 1);
      var px = cx + Math.cos(aa) * rr, py = cy + Math.sin(aa) * rr * 0.96;
      if (i === 0) x.moveTo(px, py); else { var am = (i - 0.5) / n * Math.PI * 2; x.quadraticCurveTo(cx + Math.cos(am) * rr * 1.05, cy + Math.sin(am) * rr * 1.01, px, py); }
    }
    x.closePath();
    x.shadowColor = 'rgba(0,40,0,.55)'; x.shadowBlur = 6; x.shadowOffsetY = 3;
    var g = x.createRadialGradient(cx - 9, cy - 11, 2, cx, cy, r * 1.15);
    g.addColorStop(0, '#d8ff7a'); g.addColorStop(0.28, '#9dff2e'); g.addColorStop(0.65, '#5fe414'); g.addColorStop(1, '#2fa608');
    x.fillStyle = g; x.fill(); x.shadowColor = 'transparent';
    x.clip();
    // leafy scribble texture
    var L = new Blades(), lc = ['#2b9a06', '#3fb80a', '#58d212', '#76ec1e', '#9cff3a', '#c4ff70'];
    for (i = 0; i < 900; i++) {
      var ang = R() * Math.PI * 2, dd = Math.sqrt(R()) * r, lx = cx + Math.cos(ang) * dd, ly = cy + Math.sin(ang) * dd;
      var light = ((cx - lx) * 0.6 + (cy - ly) * 0.8) / r; // -1..1 light from top-left
      var k = Math.max(0, Math.min(5, Math.round(2.6 + light * 2.2 + (R() - 0.5) * 1.6)));
      var la = R() * Math.PI * 2, ll = 2 + R() * 2.6;
      L.add(lc[k], 0.7 + R() * 0.7, lx, ly, lx + Math.cos(la) * ll, ly + Math.sin(la) * ll, lx + Math.cos(la + 1) * ll * 0.6, ly + Math.sin(la + 1) * ll * 0.6);
    }
    L.draw(x, lc);
    // rim shading + specular
    var rg = x.createRadialGradient(cx - 6, cy - 8, r * 0.5, cx, cy, r * 1.05); rg.addColorStop(0, 'rgba(0,60,0,0)'); rg.addColorStop(1, 'rgba(0,70,0,.4)');
    x.fillStyle = rg; x.fillRect(0, 0, 80, 86);
    soft(x, cx - 9, cy - 12, 10, '#f6ffc0', 0.35);
    x.restore();
    return s.c;
  }

  /* ---------- GARDEN BACKGROUND: meadow, sandy paths, grass tufts under the trees ---------- */
  function makeBackground(W, H, OX, OY, GW, GH) {
    var s = mk(W, H), x = s.x, R = rnd(20100917), C = 60, NX = Math.round(GW / C) || 0, NY = Math.round(GH / C) || 0;
    // 1. meadow
    var bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#47a827'); bg.addColorStop(1, '#3c9a22');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    for (var i = 0; i < 70; i++) soft(x, R() * W, R() * H, 30 + R() * 70, R() < 0.5 ? '#7fd448' : '#24751a', 0.25);
    var hide = NX ? function (px, py) { return !(px > OX + 30 && px < OX + GW - 30 && py > OY + 34 && py < OY + GH - 26); } : null; // grass under the sand is never visible
    paintGrass(x, -10, -10, W + 20, H + 30, R, { density: 0.16, lmin: 5, lmax: 13, test: hide });
    if (!NX) { // menu meadow: no garden
      decorate(x, W, H, R, function () { return true; }, 1.6);
      return s.c;
    }
    // 2. sandy garden
    var SX = OX + 6, SY = OY + 8, SW = GW - 12, SH = GH - 14;
    x.save();
    x.shadowColor = 'rgba(40,60,0,.55)'; x.shadowBlur = 8; x.shadowOffsetY = 2;
    wobblyRect(x, SX, SY, SW, SH, 46, 3.5, R, 7);
    var sg = x.createLinearGradient(0, SY, 0, SY + SH); sg.addColorStop(0, '#f2cf82'); sg.addColorStop(1, '#e6bd6c');
    x.fillStyle = sg; x.fill(); x.shadowColor = 'transparent';
    x.clip();
    for (i = 0; i < 260; i++) soft(x, SX + R() * SW, SY + R() * SH, 6 + R() * 26, R() < 0.55 ? '#fbe3a6' : '#c99a4e', 0.28);
    // grain + pebbles
    var gd = new Path2D(), gl = new Path2D();
    for (i = 0; i < 9000; i++) (R() < 0.5 ? gd : gl).rect(SX + R() * SW, SY + R() * SH, 0.8 + R(), 0.8 + R());
    x.fillStyle = 'rgba(150,100,40,.28)'; x.fill(gd); x.fillStyle = 'rgba(255,245,210,.45)'; x.fill(gl);
    for (i = 0; i < 160; i++) { var px = SX + R() * SW, py = SY + R() * SH; x.fillStyle = R() < 0.5 ? '#c3a070' : '#a88a66'; x.beginPath(); x.ellipse(px, py, 1 + R() * 1.6, 0.8 + R(), R() * 3, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(px - 0.6, py - 0.8, 0.8, 0.6); }
    x.restore();
    // grass fringe over the outer edge of the path
    var B = new Blades();
    for (i = 0; i < 2600; i++) {
      var side = (R() * 4) | 0, u = R(), bx, by, lean;
      if (side === 0) { bx = SX + 20 + u * (SW - 40); by = SY + R() * 8; lean = (R() - 0.5) * 0.8; }
      else if (side === 1) { bx = SX + 20 + u * (SW - 40); by = SY + SH + 3 + R() * 4; lean = (R() - 0.5) * 0.8; }
      else if (side === 2) { bx = SX - 2 + R() * 6; by = SY + 20 + u * (SH - 30); lean = 0.6 + R() * 0.4; }
      else { bx = SX + SW + 2 - R() * 6; by = SY + 20 + u * (SH - 30); lean = -0.6 - R() * 0.4; }
      bladeAt(B, R, GRASS.slice(2), bx, by, 5 + R() * 9, lean, 0.7 + R() * 0.9);
    }
    B.draw(x, GRASS);
    // 3. tufts of tall grass under every tree (odd/odd cells)
    for (var gy = 1; gy < NY; gy += 2) for (var gx = 1; gx < NX; gx += 2) tuft(x, OX + gx * C + 30, OY + gy * C + 30, R);
    // 4. meadow decorations outside the garden
    decorate(x, W, H, R, function (px, py) { return px < SX - 8 || px > SX + SW + 8 || py < SY - 8 || py > SY + SH + 8; }, 1);
    return s.c;
  }
  function tuft(x, cx, cy, R) {
    var hw = 47, X = cx - hw, Y = cy - hw + 2;
    x.save();
    x.shadowColor = 'rgba(90,60,10,.45)'; x.shadowBlur = 7; x.shadowOffsetY = 2;
    wobblyRect(x, X, Y, hw * 2, hw * 2, 20, 3, R, 6);
    var g = x.createRadialGradient(cx, cy + 6, 6, cx, cy, hw * 1.2); g.addColorStop(0, '#0f4a0a'); g.addColorStop(1, '#2a8a1a');
    x.fillStyle = g; x.fill(); x.shadowColor = 'transparent';
    x.clip();
    paintGrass(x, X - 6, Y, hw * 2 + 12, hw * 2 + 12, R, { cols: TUFT_W, density: 0.36, lmin: 7, lmax: 16, lean: 0.6 });
    x.restore();
    // ragged edge: long blades sticking out over the sand
    var B = new Blades();
    for (var i = 0; i < 150; i++) {
      var side = (R() * 4) | 0, u = R(), bx, by, lean;
      if (side === 0) { bx = X + 8 + u * (hw * 2 - 16); by = Y + 5 + R() * 5; lean = (R() - 0.5) * 0.9; }
      else if (side === 1) { bx = X + 8 + u * (hw * 2 - 16); by = Y + hw * 2 + 1 + R() * 3; lean = (R() - 0.5) * 0.9; }
      else if (side === 2) { bx = X + 2 + R() * 5; by = Y + 10 + u * (hw * 2 - 12); lean = -0.5 - R() * 0.5; }
      else { bx = X + hw * 2 - 2 - R() * 5; by = Y + 10 + u * (hw * 2 - 12); lean = 0.5 + R() * 0.5; }
      bladeAt(B, R, TUFT_W, bx, by, 6 + R() * 10, lean, 0.8 + R() * 0.9);
    }
    B.draw(x, TUFT);
  }
  function decorate(x, W, H, R, ok, mult) {
    var i, px, py;
    for (i = 0; i < 120 * mult; i++) { px = R() * W; py = R() * H; if (ok(px, py)) clover(x, px, py, 4 + R() * 3, R); }
    var B = new Blades();
    for (i = 0; i < 900 * mult; i++) { px = R() * W; py = R() * H; if (ok(px, py)) bladeAt(B, R, GRASS.slice(4), px, py, 6 + R() * 8, (R() - 0.5) * 1, 0.8 + R() * 0.8); }
    B.draw(x, GRASS);
    for (i = 0; i < 90 * mult; i++) { px = R() * W; py = R() * H; if (ok(px, py)) daisy(x, px, py, 3.5 + R() * 2.5, '#ffffff', '#ffcc33', R); }
    for (i = 0; i < 26 * mult; i++) { px = R() * W; py = R() * H; if (ok(px, py)) daisy(x, px, py, 2.6 + R() * 1.4, R() < 0.5 ? '#ff9ad2' : '#9cc4ff', '#ffd84a', R); }
    for (i = 0; i < 34 * mult; i++) { px = R() * W; py = R() * H; if (ok(px, py)) mushroom(x, px, py, 3 + R() * 2.5); }
  }


  /* ---------- MANE strands ---------- */
  var MANE = ['#ffffff', '#f3f3f8', '#e2e2ec', '#cbcbd8', '#a9a9bc', '#7f7f96'];
  function bez(a, b, c, d, t) { var u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; }
  function strands(x, list, wmul) {
    // list: [x0,y0,c1x,c1y,c2x,c2y,x1,y1,colourIndex,width]  -> tapered filled locks (painterly hair)
    wmul = wmul || 1;
    for (var ci = MANE.length - 1; ci >= 0; ci--) {
      x.fillStyle = MANE[ci]; x.beginPath();
      for (var i = 0; i < list.length; i++) {
        var q = list[i]; if (q[8] !== ci) continue;
        var N = 9, L = [], Rr = [];
        for (var k = 0; k <= N; k++) {
          var t = k / N, px = bez(q[0], q[2], q[4], q[6], t), py = bez(q[1], q[3], q[5], q[7], t);
          var t2 = Math.min(1, t + 0.02), dx = bez(q[0], q[2], q[4], q[6], t2) - bez(q[0], q[2], q[4], q[6], Math.max(0, t2 - 0.04)), dy = bez(q[1], q[3], q[5], q[7], t2) - bez(q[1], q[3], q[5], q[7], Math.max(0, t2 - 0.04));
          var dl = Math.sqrt(dx * dx + dy * dy) || 1, w = q[9] * wmul * 0.5 * (t < 0.15 ? 0.6 + t / 0.15 * 0.4 : 1 - (t - 0.15) / 0.85 * 0.92);
          L.push([px - dy / dl * w, py + dx / dl * w]); Rr.push([px + dy / dl * w, py - dx / dl * w]);
        }
        x.moveTo(L[0][0], L[0][1]);
        for (k = 1; k <= N; k++) x.lineTo(L[k][0], L[k][1]);
        for (k = N; k >= 0; k--) x.lineTo(Rr[k][0], Rr[k][1]);
        x.closePath();
      }
      x.fill();
    }
    // fine shine lines on the light locks
    x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 0.5 * wmul; x.lineCap = 'round'; x.beginPath();
    for (i = 0; i < list.length; i++) { q = list[i]; if (q[8] > 1 || q[9] < 2) continue; x.moveTo(q[0], q[1]); x.bezierCurveTo(q[2], q[3], q[4], q[5], q[0] + (q[6] - q[0]) * 0.8, q[1] + (q[7] - q[1]) * 0.8); }
    x.stroke();
  }
  function maneCol(R, dark) { var v = R(); return v < 0.32 ? 0 : v < 0.55 ? 1 : v < 0.72 ? 2 : v < 0.85 ? 3 : v < 0.95 ? 4 : (dark ? 5 : 4); }

  /* ---------- PONY (in-game, side view, chunky shetland like the original) ---------- */
  var ponyCache = {};
  function ponyStrands(seed) {
    if (ponyCache[seed]) return ponyCache[seed];
    var R = rnd(seed), mane = [], tail = [], fore = [], i;
    for (i = 0; i < 26; i++) { // mane along the neck crest: poll (10,-55) -> withers (-5,-33)
      var u = i / 25, sx = 10 - u * 15 + (R() - 0.5) * 2, sy = -56 + u * 23 + (R() - 0.5) * 2, len = 9 + R() * 8;
      mane.push([sx, sy, sx - 3 - R() * 3, sy + len * 0.35, sx - 4 - R() * 4, sy + len * 0.7, sx - 3 - R() * 5, sy + len, maneCol(R, true), 2.6 + R() * 2.4]);
    }
    for (i = 0; i < 9; i++) { var fx = 11 + R() * 5; fore.push([fx, -57, fx + 4, -57 + R() * 2, fx + 6 + R() * 3, -53, fx + 6 + R() * 4, -48 + R() * 3, maneCol(R), 2 + R() * 1.6]); }
    for (i = 0; i < 18; i++) { var tx = -16 - R() * 3, ty = -30 + R() * 3; tail.push([tx, ty, tx - 8 - R() * 3, ty + 2, tx - 9 - R() * 4, ty + 12, tx - 5 - R() * 6, ty + 23 + R() * 5, maneCol(R, true), 2.6 + R() * 2.6]); }
    return (ponyCache[seed] = { mane: mane, tail: tail, fore: fore });
  }
  function drawPony(x, cx, cy, sc, colorName, faceLeft, phase, moving) {
    var P = S.PALETTE[colorName] || S.PALETTE.pink, st = ponyStrands(colorName.length * 31 + 7);
    var sw = moving ? Math.sin(phase * Math.PI * 2) : 0, bob = moving ? -Math.abs(Math.sin(phase * Math.PI * 2)) * 1.6 : 0;
    x.save(); x.translate(cx, cy); x.scale((faceLeft ? -1 : 1) * sc * 0.8, sc * 0.8);
    // ground shadow
    x.fillStyle = 'rgba(20,40,0,.32)'; x.beginPath(); x.ellipse(0, 0, 21, 4.5, 0, 0, 7); x.fill();
    function leg(lx, top, swing, far) {
      var g = x.createLinearGradient(lx - 4, 0, lx + 4, 0);
      g.addColorStop(0, far ? shade(P.body, -0.45) : shade(P.body, -0.2)); g.addColorStop(0.5, far ? shade(P.body, -0.3) : P.body); g.addColorStop(1, far ? shade(P.body, -0.5) : shade(P.body, -0.3));
      x.fillStyle = g; x.beginPath();
      x.moveTo(lx - 4, top); x.lineTo(lx + 4, top); x.lineTo(lx + 3.3 + swing, -3); x.lineTo(lx - 3.3 + swing, -3); x.closePath(); x.fill();
      // fluffy fetlock + hoof
      x.fillStyle = far ? '#c9c9d6' : '#f4f4fa'; x.beginPath(); x.ellipse(lx + swing, -3.2, 4.4, 2.6, 0, 0, 7); x.fill();
      x.fillStyle = far ? '#4a3a40' : '#6a5058'; roundRect(x, lx + swing - 3.6, -2.2, 7.2, 2.6, 1); x.fill();
    }
    x.translate(0, bob);
    leg(-9.5, -18, -sw * 2.6, true); leg(14, -18, sw * 2.6, true);
    // tail
    x.save(); x.translate(0, 0); strands(x, st.tail); x.restore();
    // body + neck
    x.beginPath();
    x.moveTo(-15, -31); x.bezierCurveTo(-22, -30, -22, -17, -16, -14);
    x.bezierCurveTo(-6, -11, 6, -11, 13, -14); x.bezierCurveTo(18, -17, 19, -25, 17.5, -31);
    x.bezierCurveTo(18, -37, 17, -43, 15, -46); x.lineTo(7, -50);
    x.bezierCurveTo(4, -41, 0, -34, -6, -33); x.bezierCurveTo(-10, -32.5, -13, -32, -15, -31); x.closePath();
    var bg = x.createLinearGradient(0, -34, 0, -11); bg.addColorStop(0, S.art.mix(P.body, P.light, 0.35)); bg.addColorStop(0.45, P.body); bg.addColorStop(1, shade(P.body, -0.32));
    x.fillStyle = bg; x.fill(); x.strokeStyle = rgba(P.dark, 0.55); x.lineWidth = 0.7; x.stroke();
    x.save(); x.clip(); soft(x, -11, -26, 9, '#ffffff', 0.32); soft(x, 11, -26, 8, '#ffffff', 0.25); soft(x, 0, -10, 14, P.dark, 0.35); x.restore();
    leg(-14, -17, sw * 2.6, false); leg(10, -17, -sw * 2.6, false);
    // head
    x.beginPath();
    x.moveTo(9, -53); x.bezierCurveTo(13, -58.5, 22, -57.5, 26, -51); x.bezierCurveTo(29, -47, 32.5, -43, 32.5, -39.5);
    x.bezierCurveTo(32.5, -35.5, 28.5, -34.2, 25, -35.2); x.bezierCurveTo(21, -36.4, 15, -38, 11.5, -41.5); x.bezierCurveTo(8.5, -44.5, 7.5, -50, 9, -53); x.closePath();
    var hg = x.createLinearGradient(10, -57, 26, -35); hg.addColorStop(0, S.art.mix(P.body, P.light, 0.45)); hg.addColorStop(0.6, P.body); hg.addColorStop(1, shade(P.body, -0.25));
    x.fillStyle = hg; x.fill(); x.strokeStyle = rgba(P.dark, 0.55); x.lineWidth = 0.7; x.stroke();
    x.save(); x.clip(); soft(x, 29, -38.5, 6, '#ffffff', 0.35); soft(x, 14, -41, 6, P.dark, 0.3); x.restore();
    // ear
    x.fillStyle = P.body; x.beginPath(); x.moveTo(11, -54); x.lineTo(10.5, -63); x.lineTo(16.5, -56); x.closePath(); x.fill();
    x.fillStyle = shade(P.body, -0.3); x.beginPath(); x.moveTo(12, -55); x.lineTo(11.6, -60.5); x.lineTo(15, -56); x.closePath(); x.fill();
    // eye, nostril, mouth
    x.fillStyle = '#1c1426'; x.beginPath(); x.ellipse(20.5, -47.5, 2.3, 2.7, 0.2, 0, 7); x.fill();
    x.fillStyle = P.eye; x.beginPath(); x.ellipse(20.8, -47.1, 1.5, 1.8, 0.2, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(21.3, -48.3, 0.8, 0, 7); x.fill();
    x.strokeStyle = '#1c1426'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(17.6, -49.5); x.quadraticCurveTo(20.5, -51.5, 23.5, -49.4); x.stroke();
    x.beginPath(); x.moveTo(22.5, -50.3); x.lineTo(24.5, -52); x.moveTo(21, -50.8); x.lineTo(22.2, -53); x.stroke();
    x.fillStyle = rgba(P.dark, 0.85); x.beginPath(); x.ellipse(30.6, -39.6, 1.2, 0.8, 0.6, 0, 7); x.fill();
    x.strokeStyle = rgba(P.dark, 0.7); x.lineWidth = 0.6; x.beginPath(); x.moveTo(30, -36); x.quadraticCurveTo(28, -35.6, 26.5, -36.2); x.stroke();
    // mane + forelock on top
    strands(x, st.mane); strands(x, st.fore);
    x.restore();
  }

  /* ---------- PORTRAIT: painted 3/4 head with long silver mane ---------- */
  var portraitStrands = {};
  function greyCol(R) { var v = R(); return v < 0.22 ? 0 : v < 0.42 ? 1 : v < 0.6 ? 2 : v < 0.76 ? 3 : v < 0.9 ? 4 : 5; }
  function headStrands(seed) {
    if (portraitStrands[seed]) return portraitStrands[seed];
    var R = rnd(seed), back = [], fore = [], side = [], i;
    for (i = 0; i < 80; i++) { // long mane flowing down the back/left of the neck
      var u = R(), sx = 54 - u * 26 + (R() - 0.5) * 8, sy = 4 + u * 80 + (R() - 0.5) * 6, ey = 168 + R() * 10;
      var ex = sx - 20 - R() * 40, bend = 10 + R() * 18;
      back.push([sx, sy, sx - bend, sy + (ey - sy) * 0.3, ex + bend * 1.3, sy + (ey - sy) * 0.62, ex, ey, greyCol(R), 5 + R() * 8]);
    }
    for (i = 0; i < 30; i++) { // forelock: arcs over the forehead and falls beside the eye
      var a = R(), fx = 46 + R() * 18, fy = 6 + R() * 10;
      var tx = 80 + a * 46 + (R() - 0.5) * 6, ty = 42 + a * 22 + R() * 18;
      fore.push([fx, fy, fx + 22 + R() * 12, fy - 14 - R() * 6, tx - 6 - R() * 6, ty - 34 - R() * 8, tx, ty, greyCol(R) > 3 ? 3 : greyCol(R), 4 + R() * 5]);
    }
    for (i = 0; i < 20; i++) { // locks hanging behind the eye
      var hx = 52 + R() * 20, hy = 12 + R() * 10;
      side.push([hx, hy, hx + 6 + R() * 6, hy + 18, hx + R() * 8, hy + 44, hx - 6 + R() * 12, hy + 64 + R() * 30, greyCol(R), 3.5 + R() * 4]);
    }
    return (portraitStrands[seed] = { back: back, fore: fore, side: side });
  }
  function hairShadow(x, list, col) {
    x.save(); x.translate(2.5, 3.5); var keep = MANE.slice(); for (var i = 0; i < MANE.length; i++) MANE[i] = col; strands(x, list); for (i = 0; i < MANE.length; i++) MANE[i] = keep[i]; x.restore();
  }
  var EYESHADOW = { pink: ['#ffcf4a', '#3fc8b8'], blue: ['#ff7ad0', '#b04fe0'], yellow: ['#7ad0ff', '#4f7fe0'], mint: ['#ff9ad8', '#ff5f9e'] };
  var IRIS = { pink: ['#a9dbe8', '#2f6c8a'], blue: ['#b8f0a0', '#2f8a3a'], yellow: ['#d8b8ff', '#6a3fb0'], mint: ['#ffc0d8', '#b0306f'] };
  function drawHead(x, colorName, blink) {
    // local 150x160 box, facing right
    var P = S.PALETTE[colorName] || S.PALETTE.pink, st = headStrands(91 + colorName.length * 13);
    var light = S.art.mix(P.body, '#ffffff', 0.45), dark = shade(P.body, -0.38);
    // volume of the back mane
    x.beginPath(); x.moveTo(58, 4); x.bezierCurveTo(30, 0, 8, 40, 4, 90); x.bezierCurveTo(0, 130, -10, 160, -14, 172); x.lineTo(40, 172); x.bezierCurveTo(30, 120, 36, 60, 58, 4); x.closePath();
    var mg = x.createLinearGradient(0, 20, 50, 160); mg.addColorStop(0, '#f4f4fa'); mg.addColorStop(0.6, '#c4c4d4'); mg.addColorStop(1, '#8a8aa2'); x.fillStyle = mg; x.fill();
    strands(x, st.back);
    // ear (behind forelock)
    x.beginPath(); x.moveTo(48, 36); x.bezierCurveTo(36, 22, 33, 6, 37, -2); x.bezierCurveTo(48, 6, 60, 18, 66, 30); x.closePath();
    var eg = x.createLinearGradient(36, 0, 62, 30); eg.addColorStop(0, light); eg.addColorStop(1, P.body); x.fillStyle = eg; x.fill();
    x.beginPath(); x.moveTo(50, 31); x.bezierCurveTo(42, 21, 40, 10, 41, 4); x.bezierCurveTo(48, 11, 55, 19, 59, 27); x.closePath();
    x.fillStyle = shade(P.body, -0.25); x.fill();
    // head + neck
    x.beginPath();
    x.moveTo(50, 30); x.bezierCurveTo(72, 20, 97, 33, 108, 55); x.bezierCurveTo(118, 72, 129, 86, 134, 98);
    x.bezierCurveTo(139, 109, 135, 122, 123, 124); x.bezierCurveTo(113, 126, 105, 122, 99, 118);
    x.bezierCurveTo(89, 122, 77, 122, 69, 116); x.bezierCurveTo(64, 130, 66, 148, 72, 162);
    x.lineTo(26, 162); x.bezierCurveTo(26, 120, 34, 66, 50, 30); x.closePath();
    var hg = x.createRadialGradient(92, 62, 6, 80, 90, 90); hg.addColorStop(0, light); hg.addColorStop(0.45, P.body); hg.addColorStop(1, dark);
    x.fillStyle = hg; x.fill();
    x.save(); x.clip();
    // painterly fur strokes following the head
    var R = rnd(777 + colorName.length), i;
    x.lineCap = 'round';
    for (i = 0; i < 260; i++) {
      var px = 30 + R() * 108, py = 24 + R() * 136, a = 0.9 + (R() - 0.5) * 0.5, l = 5 + R() * 9;
      x.strokeStyle = R() < 0.5 ? rgba('#ffffff', 0.07 + R() * 0.08) : rgba(P.dark, 0.06 + R() * 0.08); x.lineWidth = 0.8 + R() * 1.2;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
    }
    soft(x, 84, 96, 22, '#ffffff', 0.22);          // cheek
    soft(x, 112, 64, 16, '#ffffff', 0.3);          // nose bridge
    soft(x, 126, 106, 15, '#ffffff', 0.3);         // muzzle
    soft(x, 118, 117, 14, P.dark, 0.25);
    soft(x, 72, 132, 34, P.dark, 0.55);            // shadow under the jaw
    soft(x, 40, 120, 40, P.dark, 0.35);
    x.restore();
    x.strokeStyle = rgba(P.dark, 0.5); x.lineWidth = 1.1;
    x.beginPath(); x.moveTo(99, 118); x.bezierCurveTo(89, 122, 77, 122, 69, 116); x.stroke();
    // nostril + mouth
    x.save(); x.translate(124, 108); x.rotate(0.55);
    var ng = x.createRadialGradient(0, 0, 0, 0, 0, 4); ng.addColorStop(0, '#3a0f2c'); ng.addColorStop(1, rgba(P.dark, 0.6));
    x.fillStyle = ng; x.beginPath(); x.ellipse(0, 0, 4.2, 2.4, 0, 0, 7); x.fill(); x.restore();
    x.strokeStyle = rgba('#3a0f2c', 0.55); x.lineWidth = 1.2; x.beginPath(); x.moveTo(126, 121); x.quadraticCurveTo(116, 123, 108, 119); x.stroke();
    // eye
    var es = EYESHADOW[colorName] || EYESHADOW.pink, ir = IRIS[colorName] || IRIS.pink;
    x.save();
    var sg = x.createLinearGradient(74, 54, 100, 60); sg.addColorStop(0, rgba(es[0], 0.85)); sg.addColorStop(1, rgba(es[1], 0.75));
    x.fillStyle = sg; x.beginPath(); x.moveTo(72, 64); x.quadraticCurveTo(84, 46, 102, 58); x.quadraticCurveTo(88, 58, 74, 66); x.fill();
    x.restore();
    if (blink) {
      x.strokeStyle = '#1c0f22'; x.lineWidth = 2.4; x.beginPath(); x.moveTo(73, 66); x.quadraticCurveTo(86, 72, 99, 62); x.stroke();
    } else {
      x.save();
      x.beginPath(); x.moveTo(73, 66); x.quadraticCurveTo(84, 54, 99, 61); x.quadraticCurveTo(91, 74, 76, 70); x.closePath();
      x.fillStyle = '#f4f0ff'; x.fill(); x.clip();
      var ig = x.createRadialGradient(86, 62, 1, 87, 65, 8); ig.addColorStop(0, ir[0]); ig.addColorStop(0.6, S.art.mix(ir[0], ir[1], 0.5)); ig.addColorStop(1, ir[1]);
      x.fillStyle = ig; x.beginPath(); x.arc(87, 65, 7.6, 0, 7); x.fill();
      x.fillStyle = '#10101a'; x.beginPath(); x.ellipse(88, 65, 3.6, 4.2, 0, 0, 7); x.fill();
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(70, 52, 34, 8);
      x.fillStyle = '#fff'; x.beginPath(); x.arc(90.5, 61.5, 2.1, 0, 7); x.fill(); x.beginPath(); x.arc(84.5, 68.5, 1, 0, 7); x.fill();
      x.restore();
      x.strokeStyle = '#1c0f22'; x.lineWidth = 2.6; x.lineCap = 'round';
      x.beginPath(); x.moveTo(72, 66.5); x.quadraticCurveTo(84, 53, 100, 61); x.stroke();
      x.lineWidth = 1.5;
      [[92, 56, 98, 49, 104, 49], [96, 58, 103, 53, 108, 54], [88, 55.5, 92, 47, 97, 45], [99, 60, 105, 58, 109, 60]].forEach(function (l) { x.beginPath(); x.moveTo(l[0], l[1]); x.quadraticCurveTo(l[2], l[3], l[4], l[5]); x.stroke(); });
      x.strokeStyle = rgba(P.dark, 0.6); x.lineWidth = 0.9; x.beginPath(); x.moveTo(77, 71); x.quadraticCurveTo(88, 75, 97, 66); x.stroke();
    }
    hairShadow(x, st.side, 'rgba(60,0,50,.16)'); strands(x, st.side);
    hairShadow(x, st.fore, 'rgba(60,0,50,.2)'); strands(x, st.fore);
  }
  function drawPortrait(x, cx, cy, sc, colorName, blink) {
    x.save(); x.translate(cx, cy); x.scale(sc, sc); x.translate(-70, -112);
    drawHead(x, colorName, blink);
    x.restore();
  }

  /* ---------- FENCE in front of the portrait (glossy painted rails) ---------- */
  function tube(x, pts, w, P) {
    x.lineCap = 'round'; x.lineJoin = 'round';
    var layers = [[w + 2.5, rgba(P.fenceDark, 0.9)], [w, P.fence], [w * 0.55, S.art.mix(P.fence, '#ffffff', 0.35)], [w * 0.2, 'rgba(255,255,255,.85)']];
    for (var l = 0; l < layers.length; l++) {
      x.strokeStyle = layers[l][1]; x.lineWidth = layers[l][0]; x.beginPath();
      var off = l >= 2 ? -w * 0.18 : 0;
      x.moveTo(pts[0][0], pts[0][1] + off);
      for (var i = 1; i < pts.length; i++) {
        var p = pts[i]; if (p.length === 4) x.quadraticCurveTo(p[0], p[1] + off, p[2], p[3] + off); else x.lineTo(p[0], p[1] + off);
      }
      x.stroke();
    }
  }
  function drawFence(x, X, Y, w, colorName) {
    var P = S.PALETTE[colorName] || S.PALETTE.pink, k = w / 134;
    x.save(); x.translate(X, Y); x.scale(k, k);
    x.fillStyle = 'rgba(0,30,0,.25)'; x.fillRect(0, 70, 140, 6);
    var posts = [6, 34, 62, 90, 118];
    for (var i = 0; i < posts.length; i++) { var top = 14 + Math.max(0, (posts[i] - 30)) * 0.42; tube(x, [[posts[i], top], [posts[i], 72]], 6, P); }
    tube(x, [[0, 52], [134, 58]], 7, P);
    tube(x, [[-6, 22], [20, 4, 46, 14], [90, 40, 136, 44]], 8, P);
    x.restore();
  }


  /* ---------- BIG PONY (menu): full body, painted, head shared with the portraits ---------- */
  function drawBigPony(x, colorName) {
    var P = S.PALETTE[colorName] || S.PALETTE.pink, R = rnd(4242 + colorName.length);
    var light = S.art.mix(P.body, '#ffffff', 0.42), dark = shade(P.body, -0.4);
    function legShape(x0, y0, x1, y1, w0, w1, far) {
      var g = x.createLinearGradient(x0 - w0 / 2, 0, x0 + w0 / 2, 0);
      g.addColorStop(0, far ? shade(P.body, -0.55) : dark); g.addColorStop(0.45, far ? shade(P.body, -0.3) : P.body); g.addColorStop(1, far ? shade(P.body, -0.6) : shade(P.body, -0.45));
      x.fillStyle = g; x.beginPath();
      x.moveTo(x0 - w0 / 2, y0); x.bezierCurveTo(x0 - w0 / 2 - 6, y0 + (y1 - y0) * 0.4, x1 - w1 / 2, y1 - 60, x1 - w1 / 2, y1);
      x.lineTo(x1 + w1 / 2, y1); x.bezierCurveTo(x1 + w1 / 2, y1 - 60, x0 + w0 / 2 + 4, y0 + (y1 - y0) * 0.4, x0 + w0 / 2, y0); x.closePath(); x.fill();
      var vg = x.createLinearGradient(0, y0, 0, y1); vg.addColorStop(0, rgba(P.dark, 0.55)); vg.addColorStop(0.35, rgba(P.dark, 0)); vg.addColorStop(0.75, 'rgba(255,255,255,.08)'); vg.addColorStop(1, rgba(P.dark, 0.25));
      x.fillStyle = vg; x.fill();
      // feathered fetlock (fluffy hair over the hoof)
      var L = [];
      for (var i = 0; i < 26; i++) { var a = (R() - 0.5) * 2.2, sx = x1 + (R() - 0.5) * w1 * 0.8, sy = y1 - 40 - R() * 20; L.push([sx, sy, sx + a * 8, sy + 18, sx + a * 18, sy + 34, sx + a * 26 + (R() - 0.5) * 8, y1 + 8 + R() * 10, far ? 3 + ((R() * 3) | 0) : greyCol(R), 6 + R() * 7]); }
      var keep = MANE.slice();
      MANE[0] = S.art.mix(P.body, '#ffffff', 0.75); MANE[1] = S.art.mix(P.body, '#ffffff', 0.6); MANE[2] = S.art.mix(P.body, '#ffffff', 0.45); MANE[3] = light; MANE[4] = P.body; MANE[5] = dark;
      strands(x, L); for (i = 0; i < 6; i++) MANE[i] = keep[i];
    }
    // ground shadow
    x.fillStyle = 'rgba(20,50,0,.35)'; x.beginPath(); x.ellipse(170, 500, 230, 26, 0, 0, 7); x.fill();
    legShape(118, 300, 128, 488, 52, 30, true);
    legShape(250, 300, 258, 488, 48, 30, true);
    // tail with a ribbon
    var T = [];
    for (var i = 0; i < 46; i++) { var sx = 10 + R() * 18, sy = 200 + R() * 26; T.push([sx, sy, sx - 50 - R() * 30, sy + 30, sx - 40 - R() * 40, sy + 160, sx - 30 - R() * 50, 430 + R() * 50, greyCol(R), 7 + R() * 9]); }
    strands(x, T);
    legShape(46, 300, 46, 492, 70, 34, false);
    legShape(300, 300, 308, 492, 56, 34, false);
    // body + neck
    x.beginPath();
    x.moveTo(240, 40); x.bezierCurveTo(200, 90, 170, 160, 120, 180); x.bezierCurveTo(80, 185, 40, 182, 10, 200);
    x.bezierCurveTo(-30, 222, -36, 300, 0, 330); x.bezierCurveTo(20, 345, 50, 350, 70, 345); x.lineTo(95, 345);
    x.bezierCurveTo(150, 362, 230, 362, 270, 345); x.bezierCurveTo(322, 330, 346, 290, 336, 245);
    x.bezierCurveTo(326, 200, 300, 170, 282, 140); x.lineTo(272, 128); x.closePath();
    var bg = x.createRadialGradient(150, 220, 20, 160, 260, 230); bg.addColorStop(0, light); bg.addColorStop(0.5, P.body); bg.addColorStop(1, dark);
    x.fillStyle = bg; x.fill();
    x.save(); x.clip();
    x.lineCap = 'round';
    for (i = 0; i < 900; i++) {
      var px = -30 + R() * 380, py = 40 + R() * 320, a = 1.2 + (R() - 0.5) * 0.6, l = 8 + R() * 14;
      x.strokeStyle = R() < 0.5 ? rgba('#ffffff', 0.03 + R() * 0.05) : rgba(P.dark, 0.03 + R() * 0.05); x.lineWidth = 1 + R() * 1.8;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
    }
    soft(x, 40, 240, 70, '#ffffff', 0.28); soft(x, 290, 230, 60, '#ffffff', 0.25); soft(x, 180, 200, 80, '#ffffff', 0.15);
    soft(x, 170, 360, 120, P.dark, 0.5); soft(x, 300, 330, 50, P.dark, 0.35); soft(x, 210, 120, 50, P.dark, 0.2);
    soft(x, 285, 255, 45, '#ffffff', 0.22); soft(x, 10, 255, 55, '#ffffff', 0.22);
    x.strokeStyle = rgba(P.dark, 0.1); x.lineWidth = 10; x.shadowColor = rgba(P.dark, 0.35); x.shadowBlur = 16;
    x.beginPath(); x.moveTo(245, 205); x.bezierCurveTo(255, 250, 270, 290, 300, 312); x.stroke();
    x.beginPath(); x.moveTo(60, 205); x.bezierCurveTo(70, 250, 66, 290, 50, 320); x.stroke(); x.shadowColor = 'transparent';
    x.restore();
    // ribbon bow on the tail
    x.save(); x.translate(18, 214); x.rotate(-0.3);
    var rb = x.createLinearGradient(-40, -20, 40, 20); rb.addColorStop(0, '#9ff5e0'); rb.addColorStop(0.5, '#3fd8b6'); rb.addColorStop(1, '#1f9c84');
    x.fillStyle = rb;
    x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(-30, -40, -62, -16, -46, 8); x.bezierCurveTo(-36, 22, -14, 12, 0, 0); x.fill();
    x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(26, -42, 60, -22, 46, 6); x.bezierCurveTo(36, 20, 14, 12, 0, 0); x.fill();
    x.beginPath(); x.moveTo(-4, 4); x.quadraticCurveTo(-20, 40, -36, 70); x.lineTo(-22, 74); x.quadraticCurveTo(-6, 40, 4, 6); x.fill();
    x.beginPath(); x.moveTo(4, 4); x.quadraticCurveTo(10, 40, 4, 80); x.lineTo(18, 78); x.quadraticCurveTo(20, 40, 8, 4); x.fill();
    x.fillStyle = 'rgba(255,255,255,.45)'; x.beginPath(); x.ellipse(-30, -14, 10, 4, -0.6, 0, 7); x.fill(); x.beginPath(); x.ellipse(32, -16, 10, 4, 0.6, 0, 7); x.fill();
    x.fillStyle = '#1f9c84'; x.beginPath(); x.arc(0, 2, 8, 0, 7); x.fill();
    x.restore();
    // head (shared painter) + mane along the crest
    // head painted offscreen; the bottom of its neck fades out so it blends into the body
    var hb = mk(170, 190), hx = hb.x; hx.translate(10, 10); drawHead(hx, colorName, false);
    hx.setTransform(SS, 0, 0, SS, 0, 0); hx.globalCompositeOperation = 'destination-out';
    var fg = hx.createLinearGradient(0, 120, 0, 172); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, 'rgba(0,0,0,1)');
    hx.fillStyle = fg; hx.fillRect(0, 120, 170, 70);
    x.drawImage(hb.c, 172 - 15.5, -86 - 15.5, 170 * 1.55, 190 * 1.55);
    var M = [];
    for (i = 0; i < 60; i++) { var u = R(), cx0 = 240 - u * 100, cy0 = 30 + u * 140; M.push([cx0, cy0, cx0 - 24, cy0 + 24, cx0 - 30 - R() * 26, cy0 + 70, cx0 - 40 - R() * 34, cy0 + 110 + R() * 60, greyCol(R), 10 + R() * 12]); }
    strands(x, M);
  }

  /* ---------- painted forest scene (menus) ---------- */
  var sceneCache = {};
  function forest(x, W, H, R) {
    // dreamy background painted at low resolution and upscaled -> soft focus like the original artwork
    var lo = mk(W / 4, H / 4, 1), l = lo.x;
    l.scale(0.25, 0.25);
    var g = l.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#d9f0b8'); g.addColorStop(0.45, '#a6d870'); g.addColorStop(0.7, '#6cbc38'); g.addColorStop(1, '#3f9a22');
    l.fillStyle = g; l.fillRect(0, 0, W, H);
    soft(l, W * 0.62, H * 0.3, 380, '#fffbe0', 0.9);
    for (var i = 0; i < 40; i++) soft(l, R() * W, R() * H * 0.55, 60 + R() * 120, R() < 0.5 ? '#4f9a30' : '#86c858', 0.45);
    // far trunks
    for (i = 0; i < 7; i++) { var tx = 120 + R() * 760, tw = 16 + R() * 26; l.fillStyle = rgba('#8a7a5a', 0.35); l.fillRect(tx, 0, tw, H * 0.6); }
    // stream
    l.fillStyle = 'rgba(200,245,240,.9)'; l.beginPath(); l.moveTo(560, 330); l.bezierCurveTo(640, 360, 600, 420, 760, 460); l.bezierCurveTo(880, 500, 900, 520, 960, 520);
    l.lineTo(960, 640); l.bezierCurveTo(860, 600, 700, 560, 640, 480); l.bezierCurveTo(600, 420, 560, 380, 540, 335); l.closePath(); l.fill();
    soft(l, 760, 500, 90, '#ffffff', 0.6);
    // big trunks left & right
    var tg = l.createLinearGradient(0, 0, 230, 0); tg.addColorStop(0, '#5a2c22'); tg.addColorStop(0.55, '#a8604c'); tg.addColorStop(1, '#6a3428');
    l.fillStyle = tg; l.beginPath(); l.moveTo(0, 0); l.lineTo(250, 0); l.bezierCurveTo(200, 120, 190, 260, 210, 420); l.lineTo(0, 440); l.closePath(); l.fill();
    var tg2 = l.createLinearGradient(830, 0, 960, 0); tg2.addColorStop(0, '#6a3428'); tg2.addColorStop(0.5, '#a0604a'); tg2.addColorStop(1, '#5a2c22');
    l.fillStyle = tg2; l.beginPath(); l.moveTo(860, 0); l.lineTo(960, 0); l.lineTo(960, 420); l.bezierCurveTo(900, 400, 880, 300, 880, 200); l.bezierCurveTo(880, 120, 870, 60, 860, 0); l.fill();
    // canopy
    for (i = 0; i < 26; i++) soft(l, R() * W, R() * 90, 80 + R() * 80, R() < 0.5 ? '#3f8a26' : '#7cc04a', 0.6);
    // meadow
    for (i = 0; i < 40; i++) soft(l, R() * W, H * 0.6 + R() * H * 0.4, 60 + R() * 90, R() < 0.5 ? '#8ad84a' : '#3f9a22', 0.5);
    x.drawImage(lo.c, 0, 0, W, H);
    // bokeh + light rays
    x.save(); x.globalCompositeOperation = 'lighter';
    for (i = 0; i < 9; i++) { var rx = 420 + i * 70 + R() * 40; var rg = x.createLinearGradient(rx, 0, rx - 160, H); rg.addColorStop(0, 'rgba(255,250,210,.12)'); rg.addColorStop(1, 'rgba(255,250,210,0)'); x.fillStyle = rg; x.beginPath(); x.moveTo(rx, 0); x.lineTo(rx + 30 + R() * 30, 0); x.lineTo(rx - 120, H); x.lineTo(rx - 190, H); x.closePath(); x.fill(); }
    for (i = 0; i < 40; i++) soft(x, R() * W, R() * H, 6 + R() * 22, R() < 0.6 ? '#fffbe0' : '#ffd0f0', 0.25 + R() * 0.25);
    x.restore();
    // sharper foreground grass along the bottom
    paintGrass(x, -10, H - 120, W + 20, 140, R, { density: 0.1, lmin: 10, lmax: 26, lean: 1 });
    for (i = 0; i < 18; i++) { var fx = R() * W, fy = H - 10 - R() * 90; flower(x, fx, fy, 5 + R() * 3, (R() * 7) | 0, R); }
  }
  function drawLogo(x, X, Y, k) {
    x.save(); x.translate(X, Y); x.scale(k, k); x.rotate(-0.05);
    var font = "italic 900 118px Georgia, 'Times New Roman', serif";
    function word(t, wx, wy) {
      x.font = font; x.lineJoin = 'round'; x.textBaseline = 'alphabetic';
      x.shadowColor = 'rgba(80,0,60,.45)'; x.shadowBlur = 16; x.shadowOffsetY = 8;
      x.strokeStyle = '#ffffff'; x.lineWidth = 22; x.strokeText(t, wx, wy); x.shadowColor = 'transparent';
      x.strokeStyle = '#8a1470'; x.lineWidth = 10; x.strokeText(t, wx, wy);
      var g = x.createLinearGradient(0, wy - 90, 0, wy + 10); g.addColorStop(0, '#ffe2f8'); g.addColorStop(0.35, '#ff8ee0'); g.addColorStop(0.75, '#e03ab8'); g.addColorStop(1, '#a8168a');
      x.fillStyle = g; x.fillText(t, wx, wy);
      x.save(); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(wx, wy - 92, 600, 34); x.restore();
    }
    word('Pony', 0, 100); word('Wood', 110, 210);
    // smiling star (like the original logo)
    x.save(); x.translate(330, 40); x.rotate(0.2);
    S.drawStar(x, 0, 0, 52, '#ff5fc8', true);
    x.restore();
    x.font = "bold 30px 'Trebuchet MS', Arial, sans-serif"; x.textAlign = 'center';
    x.lineWidth = 7; x.strokeStyle = '#8a1470'; x.strokeText('O N L I N E', 300, 262); x.fillStyle = '#fff'; x.fillText('O N L I N E', 300, 262);
    x.restore();
  }
  function makeScene(kind, colorName) {
    var key = kind + ':' + colorName;
    if (sceneCache[key]) return sceneCache[key];
    var W = 960, H = 720, s = mk(W, H), x = s.x, R = rnd(kind === 'menu' ? 2010 : 777);
    forest(x, W, H, R);
    if (kind === 'menu') {
      x.save(); x.translate(-10, 196); x.scale(1.02, 1.02); drawBigPony(x, colorName || 'pink'); x.restore();
      drawLogo(x, 548, 22, 0.78);
    } else if (kind === 'result') {
      x.save(); x.translate(10, 420); x.scale(2.0, 2.0); drawHead(x, colorName || 'pink', false); x.restore();
    } else {
      x.fillStyle = 'rgba(255,240,250,.12)'; x.fillRect(0, 0, W, H);
    }
    return (sceneCache[key] = s.c);
  }

  /* ---------- wood textures for the signpost buttons and boards (CSS backgrounds) ---------- */
  function woodTexture(w, h, base, vertical, seed) {
    var s = mk(w, h, 1), x = s.x, R = rnd(seed || 5);
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (var i = 0; i < 18; i++) soft(x, R() * w, R() * h, 20 + R() * 60, R() < 0.5 ? '#ffffff' : '#000000', 0.06);
    x.lineCap = 'round';
    for (i = 0; i < 70; i++) {
      var y0 = R() * h, amp = 1 + R() * 3, ph = R() * 6, f = 0.004 + R() * 0.01;
      x.strokeStyle = R() < 0.6 ? 'rgba(60,15,10,' + (0.12 + R() * 0.25) + ')' : 'rgba(255,220,200,' + (0.06 + R() * 0.12) + ')';
      x.lineWidth = 0.6 + R() * 1.6; x.beginPath();
      for (var t = 0; t <= w; t += 8) { var yy = y0 + Math.sin(t * f + ph) * amp * 3 + Math.sin(t * f * 3.1 + ph) * amp; if (t === 0) x.moveTo(t, yy); else x.lineTo(t, yy); }
      x.stroke();
    }
    for (i = 0; i < 3; i++) { var kx = R() * w, ky = R() * h; x.strokeStyle = 'rgba(50,10,5,.35)'; x.lineWidth = 1.2; x.beginPath(); x.ellipse(kx, ky, 8 + R() * 6, 2.5 + R() * 2, 0, 0, 7); x.stroke(); x.fillStyle = 'rgba(50,10,5,.35)'; x.beginPath(); x.ellipse(kx, ky, 3, 1.2, 0, 0, 7); x.fill(); }
    if (!vertical) return s.c;
    var v = mk(h, w, 1); v.x.translate(h, 0); v.x.rotate(Math.PI / 2); v.x.drawImage(s.c, 0, 0); return v.c;
  }
  function installCssTextures() {
    var de = document.documentElement.style;
    de.setProperty('--wood', 'url(' + woodTexture(512, 96, '#a0584a', false, 11).toDataURL('image/jpeg', 0.85) + ')');
    de.setProperty('--wood-v', 'url(' + woodTexture(360, 48, '#8e4a3c', true, 23).toDataURL('image/jpeg', 0.85) + ')');
    de.setProperty('--wood-board', 'url(' + woodTexture(600, 300, '#9a6a44', false, 37).toDataURL('image/jpeg', 0.85) + ')');
  }

  S.drawBigPony = drawBigPony; S.makeScene = makeScene; S.drawLogo = drawLogo; S.woodTexture = woodTexture; S.installCssTextures = installCssTextures;
  S.drawPony = drawPony; S.drawPortrait = drawPortrait; S.drawHead = drawHead; S.drawFence = drawFence; S.strands = strands;
  S.makeFlowers = makeFlowers; S.makeTree = makeTree; S.makeBackground = makeBackground;
  S.art = { rnd: rnd, mk: mk, mix: mix, rgba: rgba, Blades: Blades, bladeAt: bladeAt, paintGrass: paintGrass, soft: soft, wobblyRect: wobblyRect, daisy: daisy, clover: clover, mushroom: mushroom, flower: flower, leaf: leaf, GRASS: GRASS, TUFT: TUFT };
})(this);
