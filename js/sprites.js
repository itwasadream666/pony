/* Pony Wood Online — procedural HD sprites (redrawn after the 2010 original). */
(function (root) {
  'use strict';
  var CELL = 60, SS = 2; // sprites are rendered at 2x for crisp HiDPI output

  var PALETTE = {
    pink:   { body: '#e43fc9', light: '#ff9cec', dark: '#9c1c88', fence: '#f04fd0', fenceDark: '#a3248f', plate: '#ff5fdc', eye: '#2f9c6a' },
    blue:   { body: '#3f73e6', light: '#9cc0ff', dark: '#22409e', fence: '#4f86f0', fenceDark: '#2a4aa8', plate: '#5f8fff', eye: '#3a7f2a' },
    yellow: { body: '#f0b92a', light: '#ffe58a', dark: '#b07a0c', fence: '#f2b632', fenceDark: '#a8740e', plate: '#ffc845', eye: '#6b3fa0' },
    mint:   { body: '#2fc69c', light: '#94f2d6', dark: '#12876a', fence: '#36cfa3', fenceDark: '#168a6b', plate: '#3fdcb0', eye: '#b0306f' }
  };

  function mk(w, h) { var c = document.createElement('canvas'); c.width = w * SS; c.height = h * SS; var x = c.getContext('2d'); x.scale(SS, SS); return { c: c, x: x }; }
  function rnd(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function blade(x, px, py, len, ang, col, w) {
    x.strokeStyle = col; x.lineWidth = w || 1.4; x.lineCap = 'round';
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(ang) * len * 0.3, py - len * 0.6, px + Math.cos(ang) * len, py - Math.sin(ang) * len); x.stroke();
  }
  function daisy(x, cx, cy, r, col, center) {
    x.save(); x.translate(cx, cy);
    for (var i = 0; i < 6; i++) {
      x.rotate(Math.PI / 3);
      var g = x.createRadialGradient(0, -r * 0.6, 0, 0, -r * 0.6, r * 0.7);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, col); g.addColorStop(1, shade(col, -0.25));
      x.fillStyle = g; x.beginPath(); x.ellipse(0, -r * 0.62, r * 0.36, r * 0.55, 0, 0, Math.PI * 2); x.fill();
    }
    x.fillStyle = center || '#ffd23a'; x.beginPath(); x.arc(0, 0, r * 0.32, 0, Math.PI * 2); x.fill();
    x.fillStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.arc(-r * 0.1, -r * 0.1, r * 0.12, 0, Math.PI * 2); x.fill();
    x.restore();
  }
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function f(v) { return Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt))); }
    return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }
  function grassPatch(x, w, h, r, base, seed, density) {
    // fuzzy square of grass (like the patches under trees / flowers in the original)
    var R = rnd(seed);
    x.fillStyle = base; roundRect(x, 4, 4, w - 8, h - 8, 10); x.fill();
    var cols = [shade(base, -0.25), shade(base, 0.25), shade(base, -0.1), shade(base, 0.4)];
    for (var i = 0; i < density; i++) {
      var edge = R() < 0.55, px, py;
      if (edge) { var side = (R() * 4) | 0, u = R(); px = side < 2 ? u * w : (side === 2 ? 2 + R() * 6 : w - 2 - R() * 6); py = side >= 2 ? u * h : (side === 0 ? 4 + R() * 6 : h - 1 - R() * 4); }
      else { px = 6 + R() * (w - 12); py = 8 + R() * (h - 10); }
      blade(x, px, py, 4 + R() * 7, Math.PI / 2 + (R() - 0.5) * 1.6, cols[(R() * 4) | 0], 1 + R() * 0.8);
    }
  }
  function roundRect(x, a, b, w, h, r) {
    x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
  }

  /* ---------- TREE (indestructible bush) ---------- */
  function makeTree(seed) {
    var s = mk(CELL, CELL + 10), x = s.x, R = rnd(seed);
    x.translate(0, 10);
    grassPatch(x, CELL, CELL, 10, '#3e9f2b', seed, 120);
    // roots
    x.fillStyle = '#7a2f22';
    for (var i = 0; i < 5; i++) { x.beginPath(); x.ellipse(18 + i * 6, 47 + R() * 2, 4, 2.2, (R() - 0.5), 0, Math.PI * 2); x.fill(); }
    x.fillStyle = '#9c4130'; x.fillRect(27, 38, 6, 10);
    // shadow
    x.fillStyle = 'rgba(20,60,10,.35)'; x.beginPath(); x.ellipse(30, 44, 22, 7, 0, 0, Math.PI * 2); x.fill();
    // crown
    var cx = 30, cy = 22, r = 21;
    for (var k = 0; k < 22; k++) {
      var a = k / 22 * Math.PI * 2, rr = r - 2 + R() * 3;
      x.fillStyle = '#2f8f1c'; x.beginPath(); x.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.92, 5.5, 0, Math.PI * 2); x.fill();
    }
    var g = x.createRadialGradient(cx - 7, cy - 9, 2, cx, cy, r + 2);
    g.addColorStop(0, '#d6ff8c'); g.addColorStop(0.35, '#7ee83a'); g.addColorStop(0.8, '#3fbf22'); g.addColorStop(1, '#2a8d18');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    // leaf texture
    for (var j = 0; j < 70; j++) {
      var aa = R() * Math.PI * 2, d = Math.sqrt(R()) * (r - 3), lx = cx + Math.cos(aa) * d, ly = cy + Math.sin(aa) * d;
      var lit = (lx - cx) + (ly - cy) < -6;
      x.strokeStyle = lit ? 'rgba(235,255,170,.55)' : 'rgba(30,110,20,.45)'; x.lineWidth = 1.2;
      x.beginPath(); x.arc(lx, ly, 2 + R() * 2, Math.PI * (0.9 + R() * 0.3), Math.PI * (1.9 + R() * 0.3)); x.stroke();
    }
    x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.ellipse(cx - 7, cy - 10, 7, 4, -0.5, 0, Math.PI * 2); x.fill();
    return s.c;
  }

  /* ---------- FLOWER BED (destructible) ---------- */
  var FLOWER_COLS = ['#ff5fae', '#c46be8', '#ffa94a', '#79aefc', '#ffffff', '#f04fd0', '#ffd0e8'];
  function makeFlowers(seed) {
    var s = mk(CELL, CELL + 6), x = s.x, R = rnd(seed * 7 + 3);
    x.translate(0, 6);
    grassPatch(x, CELL, CELL, 10, '#4fb534', seed + 11, 90);
    var spots = [[14, 14], [32, 11], [48, 16], [20, 30], [40, 30], [12, 46], [30, 46], [48, 45]];
    for (var i = 0; i < spots.length; i++) {
      var p = spots[i], px = p[0] + (R() - 0.5) * 5, py = p[1] + (R() - 0.5) * 5;
      x.strokeStyle = '#2f8a20'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (R() - 0.5) * 3, py + 8); x.stroke();
      x.fillStyle = '#58c43a'; x.beginPath(); x.ellipse(px + 3, py + 6, 3, 1.4, 0.5, 0, Math.PI * 2); x.fill();
    }
    for (var j = 0; j < spots.length; j++) {
      var q = spots[j];
      daisy(x, q[0] + (R() - 0.5) * 5, q[1] + (R() - 0.5) * 5 - 2, 6.5 + R() * 1.8, FLOWER_COLS[(R() * FLOWER_COLS.length) | 0]);
    }
    return s.c;
  }

  /* ---------- BACKGROUND (grass + sand garden) ---------- */
  function makeBackground(W, H, OX, OY, GW, GH, treeCells) {
    var s = mk(W, H), x = s.x, R = rnd(2010);
    var g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#62c83a'); g.addColorStop(1, '#4fb52c');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    var gc = ['#3f9f25', '#7fdc4a', '#56bd33', '#8fe85c', '#3a9020'];
    for (var i = 0; i < 9000; i++) blade(x, R() * W, R() * H, 4 + R() * 8, Math.PI / 2 + (R() - 0.5) * 1.4, gc[(R() * 5) | 0], 1 + R());
    // clovers + daisies + mushrooms around the garden
    for (var k = 0; k < 160; k++) {
      var px = R() * W, py = R() * H;
      if (px > OX - 14 && px < OX + GW + 14 && py > OY - 14 && py < OY + GH + 14) continue;
      var t = R();
      if (t < 0.45) daisy(x, px, py, 3.5 + R() * 2, R() < 0.7 ? '#ffffff' : '#ffe0f0');
      else if (t < 0.8) { x.fillStyle = '#2f8f1e'; for (var c = 0; c < 3; c++) { x.beginPath(); x.arc(px + Math.cos(c * 2.1) * 3, py + Math.sin(c * 2.1) * 3, 3, 0, Math.PI * 2); x.fill(); } }
      else { x.fillStyle = '#f7f1e3'; x.fillRect(px - 1.2, py, 2.4, 4); x.fillStyle = '#e0322a'; x.beginPath(); x.arc(px, py, 4, Math.PI, 0); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(px - 1.5, py - 2, 0.9, 0, 7); x.arc(px + 1.6, py - 1.4, 0.8, 0, 7); x.fill(); }
    }
    if (!GW) return s.c;
    // sand
    x.save();
    x.shadowColor = 'rgba(60,90,20,.45)'; x.shadowBlur = 10;
    var sg = x.createLinearGradient(0, OY, 0, OY + GH);
    sg.addColorStop(0, '#f6dc96'); sg.addColorStop(1, '#efcc7c');
    x.fillStyle = sg; roundRect(x, OX - 4, OY - 4, GW + 8, GH + 8, 46); x.fill();
    x.restore();
    for (var n = 0; n < 2600; n++) {
      var sx = OX + R() * GW, sy = OY + R() * GH;
      x.fillStyle = R() < 0.5 ? 'rgba(200,150,70,.25)' : 'rgba(255,245,210,.4)';
      x.fillRect(sx, sy, 1 + R() * 2, 1 + R() * 1.5);
    }
    // grass overhanging the sand edge
    for (var e = 0; e < 900; e++) {
      var side = (R() * 4) | 0, u = R(), ex, ey;
      if (side === 0) { ex = OX + u * GW; ey = OY - 2 + R() * 5; } else if (side === 1) { ex = OX + u * GW; ey = OY + GH + 6 - R() * 5; }
      else if (side === 2) { ex = OX - 2 + R() * 6; ey = OY + u * GH; } else { ex = OX + GW + 2 - R() * 6; ey = OY + u * GH; }
      blade(x, ex, ey, 4 + R() * 7, Math.PI / 2 + (R() - 0.5) * 1.6, gc[(R() * 5) | 0], 1 + R());
    }
    return s.c;
  }

  /* ---------- PONY (in-game, side view) ---------- */
  function drawPony(x, cx, cy, sc, colorName, faceLeft, phase, moving) {
    var P = PALETTE[colorName] || PALETTE.pink;
    x.save(); x.translate(cx, cy); x.scale(faceLeft ? -sc : sc, sc);
    var bob = moving ? Math.abs(Math.sin(phase * Math.PI * 2)) * -2.2 : Math.sin(phase * Math.PI * 2) * 0.4;
    // shadow
    x.fillStyle = 'rgba(30,50,10,.28)'; x.beginPath(); x.ellipse(0, 1, 16, 4.5, 0, 0, Math.PI * 2); x.fill();
    x.translate(0, bob);
    var sw = moving ? Math.sin(phase * Math.PI * 2) * 4 : 0;
    function leg(lx, off, back) {
      x.fillStyle = back ? P.dark : P.body;
      roundRect(x, lx - 2.6 + off, -13, 5.2, 13 + (off > 0 && moving ? -1.5 : 0), 2.4); x.fill();
      x.fillStyle = '#f3e3ff'; roundRect(x, lx - 2.8 + off, -3 + (off > 0 && moving ? -1.5 : 0), 5.6, 3, 1.4); x.fill();
    }
    leg(-9, -sw, true); leg(8, sw, true);
    // tail
    x.fillStyle = '#e9eefc'; x.beginPath(); x.moveTo(-14, -19);
    x.bezierCurveTo(-26, -22, -27, -8, -20, -3); x.bezierCurveTo(-22, -10, -19, -14, -13, -14); x.fill();
    x.strokeStyle = '#c7d0ee'; x.lineWidth = 1; x.beginPath(); x.moveTo(-15, -17); x.quadraticCurveTo(-23, -15, -20, -6); x.stroke();
    // body
    var bg = x.createLinearGradient(0, -27, 0, -9); bg.addColorStop(0, P.light); bg.addColorStop(0.45, P.body); bg.addColorStop(1, P.dark);
    x.fillStyle = bg; x.beginPath(); x.ellipse(-1, -17, 15, 9.5, 0, 0, Math.PI * 2); x.fill();
    leg(-5, sw, false); leg(12, -sw, false);
    // neck + head
    x.fillStyle = P.body; x.beginPath(); x.moveTo(5, -23); x.quadraticCurveTo(9, -34, 13, -36); x.lineTo(18, -30); x.quadraticCurveTo(14, -22, 12, -15); x.fill();
    var hg = x.createRadialGradient(13, -37, 1, 15, -33, 11); hg.addColorStop(0, P.light); hg.addColorStop(1, P.body);
    x.fillStyle = hg; x.beginPath(); x.ellipse(15, -33, 8.5, 7.5, 0.2, 0, Math.PI * 2); x.fill();
    x.fillStyle = shade(P.light, 0.3); x.beginPath(); x.ellipse(22, -29, 5.6, 4.6, 0.3, 0, Math.PI * 2); x.fill();
    x.fillStyle = P.dark; x.beginPath(); x.arc(24.5, -29.5, 0.9, 0, 7); x.fill();
    // ear
    x.fillStyle = P.body; x.beginPath(); x.moveTo(11, -38); x.lineTo(12, -47); x.lineTo(16, -39); x.fill();
    x.fillStyle = P.light; x.beginPath(); x.moveTo(12.2, -39); x.lineTo(12.6, -44.5); x.lineTo(14.6, -39.5); x.fill();
    // eye
    x.fillStyle = '#fff'; x.beginPath(); x.ellipse(17, -34, 2.8, 3.4, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = P.eye; x.beginPath(); x.ellipse(17.6, -33.6, 2, 2.6, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#111'; x.beginPath(); x.arc(17.9, -33.4, 1.1, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(18.4, -34.6, 0.7, 0, 7); x.fill();
    x.strokeStyle = '#222'; x.lineWidth = 0.9; x.beginPath(); x.moveTo(14.5, -37); x.quadraticCurveTo(17, -38.6, 19.8, -36.8); x.stroke();
    x.fillStyle = 'rgba(255,120,170,.45)'; x.beginPath(); x.ellipse(19, -29.5, 2.4, 1.3, 0, 0, 7); x.fill();
    // mane
    var mg = x.createLinearGradient(0, -46, 0, -20); mg.addColorStop(0, '#ffffff'); mg.addColorStop(1, '#d4dcf5');
    x.fillStyle = mg; x.beginPath(); x.moveTo(9, -42);
    x.bezierCurveTo(16, -46, 20, -42, 18, -38); x.bezierCurveTo(15, -40, 13, -39, 12, -36);
    x.bezierCurveTo(10, -30, 8, -24, 3, -21); x.bezierCurveTo(4, -26, 2, -30, 4, -34); x.bezierCurveTo(5, -38, 6, -41, 9, -42); x.fill();
    x.strokeStyle = '#bcc6e8'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(9, -38); x.quadraticCurveTo(7, -30, 4, -24); x.stroke();
    x.restore();
  }

  /* ---------- PORTRAIT (big pony head on the side panel / menus) ---------- */
  function drawPortrait(x, cx, cy, sc, colorName, blink) {
    var P = PALETTE[colorName] || PALETTE.pink;
    x.save(); x.translate(cx, cy); x.scale(sc, sc);
    // back mane (flowing tapered strands)
    var mg = x.createLinearGradient(-60, -80, 30, 70); mg.addColorStop(0, '#ffffff'); mg.addColorStop(0.55, '#f1f3fc'); mg.addColorStop(1, '#c3cbe8');
    var back = [[-4, -76, -58, -40, -66, 40, 34], [-10, -70, -50, -10, -50, 76, 30], [-14, -60, -36, 10, -36, 84, 26], [0, -78, -70, -64, -82, 6, 26]];
    back.forEach(function (b) { strand(x, b[0], b[1], b[2], b[3], b[4], b[5], b[6], mg); });
    // neck
    var ng = x.createLinearGradient(-30, 0, 30, 0); ng.addColorStop(0, P.dark); ng.addColorStop(0.6, P.body); ng.addColorStop(1, P.light);
    x.fillStyle = ng; x.beginPath(); x.moveTo(-28, -10); x.bezierCurveTo(-34, 30, -30, 60, -26, 80); x.lineTo(30, 80); x.bezierCurveTo(26, 50, 22, 20, 16, 0); x.closePath(); x.fill();
    // head
    var hg = x.createRadialGradient(-2, -44, 6, 8, -28, 60); hg.addColorStop(0, P.light); hg.addColorStop(0.45, P.body); hg.addColorStop(1, P.dark);
    x.fillStyle = hg; x.beginPath(); x.moveTo(-30, -40);
    x.bezierCurveTo(-30, -70, 0, -78, 18, -62); x.bezierCurveTo(32, -50, 44, -30, 52, -14);
    x.bezierCurveTo(58, -2, 56, 12, 44, 16); x.bezierCurveTo(30, 20, 14, 14, 4, 6);
    x.bezierCurveTo(-14, -4, -30, -16, -30, -40); x.fill();
    // muzzle
    var mz = x.createRadialGradient(44, 2, 2, 42, 2, 18); mz.addColorStop(0, shade(P.light, 0.35)); mz.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = mz; x.beginPath(); x.ellipse(42, 2, 17, 13, 0.3, 0, 7); x.fill();
    x.fillStyle = P.dark; x.beginPath(); x.ellipse(50, -1, 2.6, 1.8, 0.5, 0, 7); x.fill();
    x.strokeStyle = P.dark; x.lineWidth = 1.6; x.lineCap = 'round'; x.beginPath(); x.moveTo(34, 11); x.quadraticCurveTo(40, 14, 46, 12); x.stroke();
    // ear
    x.fillStyle = P.body; x.beginPath(); x.moveTo(-14, -60); x.bezierCurveTo(-20, -84, -10, -100, -2, -104); x.bezierCurveTo(2, -88, 4, -72, 2, -62); x.fill();
    x.fillStyle = P.light; x.beginPath(); x.moveTo(-10, -64); x.bezierCurveTo(-12, -80, -6, -92, -3, -96); x.bezierCurveTo(-1, -84, 0, -74, -2, -64); x.fill();
    // eye
    x.save(); x.translate(10, -38); x.rotate(0.15);
    if (blink) { x.strokeStyle = '#1b1b1b'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(-11, 1); x.quadraticCurveTo(0, 7, 12, 1); x.stroke(); }
    else {
      x.fillStyle = '#fff'; x.beginPath(); x.ellipse(0, 0, 12, 10, 0, 0, 7); x.fill();
      var ig = x.createRadialGradient(2, 2, 1, 2, 1, 9); ig.addColorStop(0, shade(P.eye, 0.5)); ig.addColorStop(0.7, P.eye); ig.addColorStop(1, shade(P.eye, -0.5));
      x.fillStyle = ig; x.beginPath(); x.ellipse(2, 1, 8, 8.6, 0, 0, 7); x.fill();
      x.fillStyle = '#0d0d0d'; x.beginPath(); x.ellipse(3, 1, 3.6, 5, 0, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.beginPath(); x.arc(5, -3, 2.6, 0, 7); x.fill(); x.beginPath(); x.arc(-1, 5, 1.2, 0, 7); x.fill();
      x.strokeStyle = '#151515'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(-13, -1); x.quadraticCurveTo(-2, -13, 13, -4); x.stroke();
      x.lineWidth = 1.6; for (var l = 0; l < 3; l++) { x.beginPath(); x.moveTo(6 + l * 3.5, -8 + l * 1.4); x.lineTo(10 + l * 4.2, -13 + l * 1.6); x.stroke(); }
    }
    x.restore();
    x.fillStyle = 'rgba(255,90,160,.35)'; x.beginPath(); x.ellipse(24, -14, 8, 4.5, 0.2, 0, 7); x.fill();
    // forelock + front strands falling over the forehead / neck
    var front = [[2, -80, -24, -70, -30, -30, 26], [10, -80, -6, -76, -16, -40, 20], [20, -76, 22, -82, 26, -52, 18], [-6, -74, -34, -40, -26, 30, 24], [6, -78, 34, -76, 40, -58, 14]];
    front.forEach(function (b) { strand(x, b[0], b[1], b[2], b[3], b[4], b[5], b[6], mg); });
    x.strokeStyle = 'rgba(160,170,215,.55)'; x.lineWidth = 1.2;
    front.concat(back).forEach(function (b) { x.beginPath(); x.moveTo(b[0], b[1] + 4); x.quadraticCurveTo(b[2] + 3, b[3], b[4] + 2, b[5] - 6); x.stroke(); });
    x.restore();
  }

  function strand(x, x0, y0, cx, cy, x1, y1, w, fill) {
    x.fillStyle = fill; x.beginPath(); x.moveTo(x0 - w / 2, y0);
    x.quadraticCurveTo(cx - w / 2, cy, x1, y1); x.quadraticCurveTo(cx + w / 2, cy, x0 + w / 2, y0);
    x.quadraticCurveTo(x0, y0 - w * 0.4, x0 - w / 2, y0); x.fill();
  }

  /* Fence (behind the portraits) */
  function drawFence(x, X, Y, w, colorName) {
    var P = PALETTE[colorName] || PALETTE.pink;
    x.save(); x.lineCap = 'round';
    function rail(y0, lift) {
      x.strokeStyle = P.fenceDark; x.lineWidth = 9; x.beginPath(); x.moveTo(X - 6, Y + y0 + 2); x.quadraticCurveTo(X + w * 0.55, Y + y0 - lift + 2, X + w + 6, Y + y0 + 18 + 2); x.stroke();
      x.strokeStyle = P.fence; x.lineWidth = 7; x.beginPath(); x.moveTo(X - 6, Y + y0); x.quadraticCurveTo(X + w * 0.55, Y + y0 - lift, X + w + 6, Y + y0 + 18); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(X - 4, Y + y0 - 2); x.quadraticCurveTo(X + w * 0.55, Y + y0 - lift - 2, X + w + 4, Y + y0 + 16); x.stroke();
    }
    for (var i = 0; i < 6; i++) {
      var px = X + 6 + i * (w - 6) / 5, top = Y + 6 - Math.sin(i / 5 * Math.PI) * 14 + i * 2;
      x.fillStyle = P.fenceDark; roundRect(x, px - 4, top, 9, Y + 64 - top, 3); x.fill();
      x.fillStyle = P.fence; roundRect(x, px - 4, top, 7, Y + 64 - top, 3); x.fill();
    }
    rail(10, 22); rail(40, 14);
    x.restore();
  }

  /* ---------- ITEMS ---------- */
  function drawStar(x, cx, cy, r, col, face) {
    x.save(); x.translate(cx, cy);
    x.beginPath();
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.52 : r; x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    x.closePath();
    var g = x.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r); g.addColorStop(0, shade(col, 0.6)); g.addColorStop(0.6, col); g.addColorStop(1, shade(col, -0.3));
    x.fillStyle = g; x.lineJoin = 'round'; x.strokeStyle = shade(col, -0.4); x.lineWidth = 1.4; x.fill(); x.stroke();
    if (face) {
      x.fillStyle = '#2a1a30'; x.beginPath(); x.ellipse(-r * 0.2, -r * 0.05, r * 0.08, r * 0.13, 0, 0, 7); x.ellipse(r * 0.2, -r * 0.05, r * 0.08, r * 0.13, 0, 0, 7); x.fill();
      x.strokeStyle = '#2a1a30'; x.lineWidth = 1.2; x.beginPath(); x.arc(0, r * 0.12, r * 0.16, 0.2, Math.PI - 0.2); x.stroke();
      x.fillStyle = 'rgba(255,100,150,.5)'; x.beginPath(); x.arc(-r * 0.38, r * 0.12, r * 0.09, 0, 7); x.arc(r * 0.38, r * 0.12, r * 0.09, 0, 7); x.fill();
    }
    x.restore();
  }
  function drawCloud(x, cx, cy, r, alpha) {
    x.save(); x.globalAlpha = alpha === undefined ? 1 : alpha;
    var pts = [[-0.9, 0.15, 0.55], [-0.45, -0.25, 0.65], [0.15, -0.4, 0.7], [0.7, -0.1, 0.6], [0.95, 0.25, 0.45], [0.2, 0.3, 0.6], [-0.4, 0.35, 0.55]];
    x.fillStyle = 'rgba(150,170,210,.5)';
    pts.forEach(function (p) { x.beginPath(); x.arc(cx + p[0] * r, cy + p[1] * r + 2, p[2] * r, 0, 7); x.fill(); });
    pts.forEach(function (p) {
      var g = x.createRadialGradient(cx + p[0] * r - p[2] * r * 0.3, cy + p[1] * r - p[2] * r * 0.4, 1, cx + p[0] * r, cy + p[1] * r, p[2] * r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#e4ebfa'); x.fillStyle = g;
      x.beginPath(); x.arc(cx + p[0] * r, cy + p[1] * r, p[2] * r, 0, 7); x.fill();
    });
    x.restore();
  }
  var RAINBOW = ['#ff3b3b', '#ff9a2e', '#ffe53b', '#4fd94a', '#3ab8ff', '#4a5cff', '#b04aff'];
  function drawRainbowIcon(x, cx, cy, r) {
    x.save(); x.lineWidth = r * 0.16;
    for (var i = 0; i < RAINBOW.length; i++) { x.strokeStyle = RAINBOW[i]; x.beginPath(); x.arc(cx, cy + r * 0.35, r - i * r * 0.13, Math.PI * 1.05, Math.PI * 1.95); x.stroke(); }
    x.restore();
    drawCloud(x, cx - r * 0.7, cy + r * 0.35, r * 0.32); drawCloud(x, cx + r * 0.7, cy + r * 0.35, r * 0.32);
  }
  function drawHorseshoe(x, cx, cy, r) {
    x.save(); x.translate(cx, cy);
    var g = x.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#fff3a6'); g.addColorStop(0.5, '#f0b82a'); g.addColorStop(1, '#a8700c');
    x.strokeStyle = '#8a5a08'; x.lineWidth = r * 0.5; x.lineCap = 'round';
    x.beginPath(); x.arc(0, -r * 0.05, r * 0.62, Math.PI * 0.78, Math.PI * 2.22); x.stroke();
    x.strokeStyle = g; x.lineWidth = r * 0.36; x.beginPath(); x.arc(0, -r * 0.05, r * 0.62, Math.PI * 0.78, Math.PI * 2.22); x.stroke();
    x.fillStyle = '#7a4c06'; for (var i = 0; i < 6; i++) { var a = Math.PI * (0.9 + i * 0.24); x.beginPath(); x.arc(Math.cos(a) * r * 0.62, -r * 0.05 + Math.sin(a) * r * 0.62, r * 0.05, 0, 7); x.fill(); }
    x.restore();
  }
  /* kick bonus: a pink high-top boot with a little star and motion lines */
  function drawBoot(x, cx, cy, r) {
    x.save(); x.translate(cx, cy); var k = r / 16; x.scale(k, k); x.rotate(-0.1);
    x.lineCap = 'round'; x.strokeStyle = 'rgba(255,255,255,.95)'; x.lineWidth = 2.2;
    [[-21, -5, -14], [-23, 1, -14], [-21, 7, -14]].forEach(function (l) { x.beginPath(); x.moveTo(l[0], l[1]); x.lineTo(l[2], l[1]); x.stroke(); });
    x.beginPath();
    x.moveTo(-9, -15); x.lineTo(4, -15); x.lineTo(4.5, -3);
    x.quadraticCurveTo(14, -2.5, 17, 4); x.quadraticCurveTo(18.5, 9, 14, 10);
    x.lineTo(-9, 10); x.quadraticCurveTo(-12, 9.5, -11, 3); x.closePath();
    var g = x.createLinearGradient(0, -15, 0, 10); g.addColorStop(0, '#ffb0e6'); g.addColorStop(0.55, '#f04fbf'); g.addColorStop(1, '#b8168c');
    x.fillStyle = g; x.lineJoin = 'round'; x.strokeStyle = '#7a1466'; x.lineWidth = 1.6; x.fill(); x.stroke();
    x.fillStyle = '#fff'; roundRect(x, -11.5, 8, 30, 5.5, 2.6); x.fill(); x.strokeStyle = '#7a1466'; x.lineWidth = 1.2; x.stroke();
    x.fillStyle = '#fff3a6'; roundRect(x, -10, -18, 15.5, 5.5, 2.5); x.fill(); x.strokeStyle = '#a8700c'; x.stroke();
    x.strokeStyle = '#fff'; x.lineWidth = 1.4;
    for (var i = 0; i < 3; i++) { x.beginPath(); x.moveTo(-1 + i * 1.2, -10 + i * 3.5); x.lineTo(5 + i * 1.6, -9 + i * 3.5); x.stroke(); }
    x.restore();
    drawStar(x, cx - r * 0.18, cy + r * 0.02, r * 0.26, '#fff36b', false);
  }
  function drawItem(x, type, cx, cy, t) {
    var bob = Math.sin(t / 260) * 2.5;
    x.save();
    var glow = x.createRadialGradient(cx, cy, 2, cx, cy, 24); glow.addColorStop(0, 'rgba(255,255,220,.75)'); glow.addColorStop(1, 'rgba(255,255,220,0)');
    x.fillStyle = glow; x.beginPath(); x.arc(cx, cy, 24, 0, 7); x.fill();
    x.restore();
    cy += bob;
    if (type === 1) drawStar(x, cx, cy, 16, '#ff5fc8', true);
    else if (type === 2) drawStar(x, cx, cy, 16, '#58a8ff', true);
    else if (type === 3) drawHorseshoe(x, cx, cy, 16);
    else if (type === 4) drawStar(x, cx, cy, 16, '#f4f6ff', true);
    else if (type === 5) drawRainbowIcon(x, cx, cy, 17);
    else if (type === 6) drawBoot(x, cx, cy, 16);
  }

  /* ---------- BOMB ---------- */
  function drawBomb(x, cx, cy, fuseLeft, t) {
    var urgency = 1 - Math.min(1, fuseLeft / 2400);
    var pulse = 1 + Math.sin(t / (110 - urgency * 70)) * (0.04 + urgency * 0.07);
    x.save(); x.translate(cx, cy + 4);
    x.fillStyle = 'rgba(20,40,10,.35)'; x.beginPath(); x.ellipse(0, 13, 14, 4, 0, 0, 7); x.fill();
    x.scale(pulse, pulse);
    var g = x.createRadialGradient(-5, -6, 1, 0, 0, 15); g.addColorStop(0, '#6a5a8a'); g.addColorStop(0.35, '#2a2240'); g.addColorStop(1, '#0a0812');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 14, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.ellipse(-5, -7, 4, 2.4, -0.6, 0, 7); x.fill();
    x.fillStyle = '#3b3352'; roundRect(x, -4, -17, 8, 5, 1.5); x.fill();
    x.strokeStyle = '#a8865a'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -17); x.quadraticCurveTo(5, -24, 9, -21); x.stroke();
    var sp = 3 + Math.random() * 3;
    x.fillStyle = '#fff6a0'; x.beginPath(); x.arc(9, -21, sp * 0.6, 0, 7); x.fill();
    x.strokeStyle = '#ffb02e'; x.lineWidth = 1.2;
    for (var i = 0; i < 6; i++) { var a = Math.random() * 7; x.beginPath(); x.moveTo(9, -21); x.lineTo(9 + Math.cos(a) * sp * 1.6, -21 + Math.sin(a) * sp * 1.6); x.stroke(); }
    x.restore();
  }

  /* ---------- RAINBOW EXPLOSION ---------- */
  function drawFlame(x, kind, X, Y, left, total, t) {
    var life = Math.max(0, Math.min(1, left / total));
    var a = life > 0.25 ? 1 : life / 0.25;
    var grow = Math.min(1, (1 - life) / 0.12 + 0.2);
    x.save(); x.globalAlpha = a;
    var band = 34 * grow, sw = band / RAINBOW.length, cx = X + 30, cy = Y + 30;
    var horiz = kind === 'h' || kind === 'l' || kind === 'r';
    var vert = kind === 'v' || kind === 'u' || kind === 'd';
    var shimmer = Math.sin(t / 60) * 1.2;
    if (kind === 'c') {
      drawBands(x, X, cy, 60, band, true, shimmer); drawBands(x, Y, cx, 60, band, false, shimmer);
      drawCloud(x, cx, cy, 14 * grow + 2);
      sparkle(x, cx, cy, t);
    } else if (horiz) {
      var x0 = X, x1 = X + 60;
      if (kind === 'l') x0 = X + 18; if (kind === 'r') x1 = X + 42;
      drawBands(x, x0, cy, x1 - x0, band, true, shimmer);
      if (kind === 'l') drawCloud(x, X + 18, cy, 13 * grow + 2); if (kind === 'r') drawCloud(x, X + 42, cy, 13 * grow + 2);
    } else if (vert) {
      var y0 = Y, y1 = Y + 60;
      if (kind === 'u') y0 = Y + 18; if (kind === 'd') y1 = Y + 42;
      drawBands(x, y0, cx, y1 - y0, band, false, shimmer);
      if (kind === 'u') drawCloud(x, cx, Y + 18, 13 * grow + 2); if (kind === 'd') drawCloud(x, cx, Y + 42, 13 * grow + 2);
    }
    x.restore();
    function drawBands(x, p0, mid, len, bandW, h, sh) {
      var s = bandW / RAINBOW.length;
      for (var i = 0; i < RAINBOW.length; i++) {
        x.fillStyle = RAINBOW[i];
        if (h) x.fillRect(p0, mid - bandW / 2 + i * s + sh * 0.3, len, s + 0.6);
        else x.fillRect(mid - bandW / 2 + i * s + sh * 0.3, p0, s + 0.6, len);
      }
      x.fillStyle = 'rgba(255,255,255,.28)';
      if (h) x.fillRect(p0, mid - bandW / 2, len, bandW * 0.22); else x.fillRect(mid - bandW / 2, p0, bandW * 0.22, len);
    }
    function sparkle(x, cx, cy, t) {
      x.fillStyle = '#fffbe0';
      for (var i = 0; i < 5; i++) { var ang = t / 300 + i * 1.256, rr = 22 + Math.sin(t / 90 + i) * 4; star4(x, cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, 3.5); }
    }
  }
  function star4(x, cx, cy, r) { x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r * 0.3, cy - r * 0.3); x.lineTo(cx + r, cy); x.lineTo(cx + r * 0.3, cy + r * 0.3); x.lineTo(cx, cy + r); x.lineTo(cx - r * 0.3, cy + r * 0.3); x.lineTo(cx - r, cy); x.lineTo(cx - r * 0.3, cy - r * 0.3); x.closePath(); x.fill(); }

  root.PWSprites = {
    CELL: CELL, PALETTE: PALETTE, RAINBOW: RAINBOW, makeTree: makeTree, makeFlowers: makeFlowers, makeBackground: makeBackground,
    drawPony: drawPony, drawPortrait: drawPortrait, drawFence: drawFence, drawItem: drawItem, drawBomb: drawBomb,
    drawFlame: drawFlame, drawCloud: drawCloud, drawStar: drawStar, drawHorseshoe: drawHorseshoe, drawRainbowIcon: drawRainbowIcon, drawBoot: drawBoot,
    roundRect: roundRect, star4: star4, shade: shade
  };
})(this);
