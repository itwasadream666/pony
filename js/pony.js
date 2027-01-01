/* Pony Wood Online — animated pony rig (canvas vector art, no image files).
   Views: side (walking left/right, legs in a trot cycle), front (walking down, seen slightly from above),
   back (walking up: rump + tail that swings with every step), dead (sitting toy pony with a spring
   sticking out of the crown and a dishevelled mane). Feet stand on (cx, cy); ~58 px tall at sc = 1. */
(function (root) {
  'use strict';
  var S = root.PWSprites || (root.PWSprites = {});
  var TAU = Math.PI * 2;

  /* ---------- colours (sampled from the original pony sprites) ---------- */
  var PC = {
    pink:   { base: '#f41fe8', light: '#ff9af7', dark: '#b8079f', deep: '#6a0560', snout: '#ffa8f4', eye: '#1ea7e8', lid: '#ffb0f0' },
    blue:   { base: '#1f70f6', light: '#86bcff', dark: '#0a45c8', deep: '#05286f', snout: '#9cc8ff', eye: '#38c24c', lid: '#ff9be0' },
    yellow: { base: '#ffb316', light: '#ffde7a', dark: '#d07e00', deep: '#6e4200', snout: '#ffe09a', eye: '#2a9fe2', lid: '#ff9fd8' },
    mint:   { base: '#2fe2a0', light: '#a3f8d8', dark: '#14a874', deep: '#075c3f', snout: '#b0f7de', eye: '#3fb84a', lid: '#ffa6dc' }
  };
  var HAIR = ['#8d91a8', '#b2b6c8', '#d3d6e2', '#eceef5', '#ffffff'];
  var INK = '#1b1030';

  function hex(h) { var n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { var A = hex(a), B = hex(b); return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' + Math.round(A[1] + (B[1] - A[1]) * t) + ',' + Math.round(A[2] + (B[2] - A[2]) * t) + ')'; }
  function rgba(h, a) { var A = hex(h); return 'rgba(' + A[0] + ',' + A[1] + ',' + A[2] + ',' + a + ')'; }
  function rnd(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ---------- shading helpers ---------- */
  // glossy toy plastic: radial light from the upper left, soft dark rim, thin outline
  function bodyFill(x, P, cx, cy, rx, ry, k) {
    var g = x.createRadialGradient(cx - rx * 0.35, cy - ry * 0.5, Math.max(rx, ry) * 0.08, cx, cy, Math.max(rx, ry) * (k || 1.25));
    g.addColorStop(0, mix(P.base, P.light, 0.75)); g.addColorStop(0.45, P.base); g.addColorStop(1, P.dark);
    return g;
  }
  function ink(x, P, w) { x.strokeStyle = rgba(P.deep, 0.62); x.lineWidth = w || 0.9; x.lineJoin = 'round'; x.stroke(); }
  function shine(x, cx, cy, rx, ry, a, rot) {
    var g = x.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, 'rgba(255,255,255,' + a + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, rx, ry, rot || 0, 0, TAU); x.fill();
  }
  function ell(x, cx, cy, rx, ry, rot) { x.beginPath(); x.ellipse(cx, cy, rx, ry, rot || 0, 0, TAU); }

  /* ---------- hair: tapered locks (cubic bezier), drawn dark -> light ---------- */
  function bz(a, b, c, d, t) { var u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; }
  function lockPath(x, q) {
    var N = 7, L = [], R = [], k;
    for (k = 0; k <= N; k++) {
      var t = k / N, u = 1 - t, px = bz(q[0], q[2], q[4], q[6], t), py = bz(q[1], q[3], q[5], q[7], t);
      var dx = 3 * u * u * (q[2] - q[0]) + 6 * u * t * (q[4] - q[2]) + 3 * t * t * (q[6] - q[4]);
      var dy = 3 * u * u * (q[3] - q[1]) + 6 * u * t * (q[5] - q[3]) + 3 * t * t * (q[7] - q[5]);
      var dl = Math.sqrt(dx * dx + dy * dy) || 1, w = q[9] * 0.5 * (t < 0.25 ? 0.7 + t * 1.2 : 1 - (t - 0.25) / 0.75 * 0.88);
      L.push(px - dy / dl * w, py + dx / dl * w); R.push(px + dy / dl * w, py - dx / dl * w);
    }
    x.moveTo(L[0], L[1]);
    for (k = 1; k <= N; k++) x.lineTo(L[2 * k], L[2 * k + 1]);
    for (k = N; k >= 0; k--) x.lineTo(R[2 * k], R[2 * k + 1]);
    x.closePath();
  }
  // locks: [x0,y0,c1x,c1y,c2x,c2y,x1,y1,shade(0..4),width]
  function hair(x, locks, outline) {
    var c, i;
    if (outline) { // soft grey rim so white hair reads on the sand
      x.fillStyle = 'rgba(70,70,110,.35)'; x.beginPath();
      for (i = 0; i < locks.length; i++) { var q = locks[i]; lockPath(x, [q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], 0, q[9] + 1.3]); }
      x.fill();
    }
    for (c = 0; c < HAIR.length; c++) {
      x.fillStyle = HAIR[c]; x.beginPath();
      for (i = 0; i < locks.length; i++) if (locks[i][8] === c) lockPath(x, locks[i]);
      x.fill();
    }
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 0.45; x.lineCap = 'round'; x.beginPath();
    for (i = 0; i < locks.length; i++) { q = locks[i]; if (q[8] < 3 || q[9] < 2.2) continue; x.moveTo(q[0], q[1]); x.bezierCurveTo(q[2], q[3], q[4], q[5], q[0] + (q[6] - q[0]) * 0.7, q[1] + (q[7] - q[1]) * 0.7); }
    x.stroke();
  }
  function shadeOf(R, darkBias) { var v = R() - (darkBias || 0); return v < 0.12 ? 1 : v < 0.3 ? 2 : v < 0.6 ? 3 : 4; }
  // a fan of locks from a root line (r0 -> r1) to a tip line (t0 -> t1); bend = sideways bow of the middle
  function fan(R, n, r0, r1, t0, t1, bend, w0, w1, dark) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var u = n === 1 ? 0.5 : i / (n - 1), j = (R() - 0.5) * 0.18;
      var ax = r0[0] + (r1[0] - r0[0]) * u + (R() - 0.5) * 1.2, ay = r0[1] + (r1[1] - r0[1]) * u + (R() - 0.5) * 1.2;
      var bx = t0[0] + (t1[0] - t0[0]) * (u + j) + (R() - 0.5) * 2.4, by = t0[1] + (t1[1] - t0[1]) * (u + j) + (R() - 0.5) * 2.4;
      var mx = (ax + bx) / 2 + bend[0] * (0.7 + R() * 0.6), my = (ay + by) / 2 + bend[1] * (0.7 + R() * 0.6);
      out.push([ax, ay, ax + (mx - ax) * 0.9, ay + (my - ay) * 0.9, mx + (bx - mx) * 0.5, my + (by - my) * 0.5, bx, by, shadeOf(R, dark), w0 + R() * (w1 - w0)]);
    }
    return out;
  }
  // rotate the tips of a lock set around a pivot (tail sway, mane bounce): stronger towards the tip
  function swing(locks, px, py, ang, dx, dy) {
    if (!ang && !dx && !dy) return locks;
    var c = Math.cos(ang), s = Math.sin(ang), out = [];
    function rot(xx, yy, f) { var X = xx - px, Y = yy - py, a = ang * f, cc = Math.cos(a), ss = Math.sin(a); return [px + X * cc - Y * ss + dx * f, py + X * ss + Y * cc + dy * f]; }
    for (var i = 0; i < locks.length; i++) {
      var q = locks[i], a = rot(q[2], q[3], 0.35), b = rot(q[4], q[5], 0.7), e = rot(q[6], q[7], 1);
      out.push([q[0], q[1], a[0], a[1], b[0], b[1], e[0], e[1], q[8], q[9]]);
    }
    return out;
  }

  /* ---------- legs: two segments with round joints, outline + glossy stripe ---------- */
  function leg(x, P, hx, hy, ang, len, w, bend, far, front) {
    var l1 = len * 0.55, l2 = len * 0.45;
    var kx = hx + Math.sin(ang) * l1, ky = hy + Math.cos(ang) * l1;
    var a2 = ang + (front ? -bend : bend) * 0.9;
    var fx = kx + Math.sin(a2) * l2, fy = ky + Math.cos(a2) * l2;
    var col = far ? mix(P.base, P.dark, 0.55) : P.base, edge = far ? P.deep : rgba(P.deep, 0.75);
    x.lineCap = 'round'; x.lineJoin = 'round';
    x.strokeStyle = edge; x.lineWidth = w + 1.5; x.beginPath(); x.moveTo(hx, hy); x.lineTo(kx, ky); x.lineTo(fx, fy); x.stroke();
    x.strokeStyle = col; x.lineWidth = w; x.stroke();
    x.strokeStyle = far ? rgba(P.base, 0.5) : rgba(P.light, 0.85); x.lineWidth = w * 0.3;
    x.beginPath(); x.moveTo(hx - w * 0.18, hy + 1); x.lineTo(kx - w * 0.2, ky); x.lineTo(fx - w * 0.2, fy - 1.6); x.stroke();
    // hoof
    x.fillStyle = far ? P.deep : mix(P.dark, P.deep, 0.45);
    var ha = Math.atan2(fy - ky, fx - kx) - Math.PI / 2;
    x.save(); x.translate(fx, fy); x.rotate(ha);
    x.beginPath(); x.ellipse(0, 0.2, w * 0.56, 1.7, 0, 0, TAU); x.fill();
    x.restore();
    return [fx, fy];
  }

  /* ---------- eyes ---------- */
  function eye(x, P, ex, ey, s, look, blink, mirror) {
    x.save(); x.translate(ex, ey); x.scale(mirror ? -s : s, s);
    if (blink) {
      x.strokeStyle = INK; x.lineWidth = 0.9; x.lineCap = 'round';
      x.beginPath(); x.moveTo(-2.4, 0.3); x.quadraticCurveTo(0, 2, 2.4, 0.3); x.stroke();
      x.beginPath(); x.moveTo(2, 0.6); x.lineTo(3.2, -0.6); x.stroke();
      x.restore(); return;
    }
    x.fillStyle = rgba(P.lid, 0.55); ell(x, 0.4, -1.6, 3.1, 2.6); x.fill();       // eye shadow like the portraits
    x.fillStyle = '#fff'; ell(x, 0, 0, 2.5, 3.2); x.fill();
    x.fillStyle = INK; ell(x, look * 0.5, 0.25, 2.1, 2.9); x.fill();
    var g = x.createRadialGradient(look * 0.5, 1.5, 0.2, look * 0.5, 0.6, 2.2); g.addColorStop(0, mix(P.eye, '#ffffff', 0.45)); g.addColorStop(1, P.eye);
    x.fillStyle = g; ell(x, look * 0.5, 0.75, 1.55, 2.0); x.fill();
    x.fillStyle = INK; ell(x, look * 0.5, 0.6, 0.8, 1.15); x.fill();
    x.fillStyle = '#fff'; ell(x, look * 0.5 + 0.75, -0.9, 0.85, 0.95); x.fill();
    ell(x, look * 0.5 - 0.6, 1.5, 0.35, 0.35); x.fill();
    x.strokeStyle = INK; x.lineWidth = 0.75; x.lineCap = 'round';
    x.beginPath(); x.moveTo(-2.2, -1.6); x.quadraticCurveTo(0, -3.6, 2.4, -1.9); x.stroke();
    x.beginPath(); x.moveTo(1.6, -2.6); x.lineTo(2.7, -3.9); x.moveTo(2.3, -2.1); x.lineTo(3.6, -2.9); x.stroke();
    x.restore();
  }
  function dizzyEye(x, ex, ey, s, t, dir) {
    x.save(); x.translate(ex, ey); x.scale(s, s); x.rotate(t / 160 * dir);
    x.fillStyle = '#fff'; ell(x, 0, 0, 2.7, 2.9); x.fill();
    x.strokeStyle = INK; x.lineWidth = 0.7; x.lineCap = 'round'; x.beginPath();
    for (var i = 0; i <= 26; i++) { var a = i / 26 * TAU * 2.2, r = 0.25 + i / 26 * 2.1; if (i) x.lineTo(Math.cos(a) * r, Math.sin(a) * r); else x.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    x.stroke(); x.restore();
  }

  /* ---------- per colour + view hair sets (seeded: every pony keeps its own hairdo) ---------- */
  var cache = {};
  function hairSet(color, view) {
    var key = color + view;
    if (cache[key]) return cache[key];
    var R = rnd(view.length * 977 + color.length * 131 + 7), s = {};
    if (view === 'side') {
      s.tail = fan(R, 13, [-18.8, -26.5], [-17.6, -22.5], [-22.5, -3], [-31, -8.5], [-6, 1], 3.6, 6, 0);
      s.maneBack = fan(R, 8, [11, -53], [1, -31], [5, -38], [-5, -22], [-3, 0], 3.4, 5, 0.25);
      s.mane = fan(R, 15, [12, -55], [0, -31], [8, -35.5], [-5.5, -19], [-4, 2], 4.4, 7.2, 0);
      s.fore = fan(R, 5, [12.5, -56], [15.8, -55.5], [17, -47.5], [23, -50.5], [1.5, -2.5], 2.6, 3.8, -0.1);
    } else if (view === 'front') {
      s.tail = fan(R, 7, [5, -25], [7, -23], [15.5, -6], [19.5, -10], [3, 1], 3.2, 5, 0);
      s.maneL = fan(R, 6, [-5.5, -49], [-9.5, -41], [-12.5, -36], [-13.5, -27], [-3, 0], 3, 4.6, 0);
      s.maneR = fan(R, 6, [5.5, -49], [9.5, -41], [12.5, -36], [13.5, -27], [3, 0], 3, 4.6, 0);
      s.fore = fan(R, 7, [-4, -51.5], [4.5, -51.5], [-6.5, -42.5], [3.5, -43.5], [-2.2, 0.5], 2.6, 4.2, -0.1);
    } else if (view === 'back') {
      s.mane = fan(R, 9, [-5, -51], [5, -51], [-3.2, -33], [3.2, -33], [0, 0], 3.2, 4.8, 0);
      s.maneTop = fan(R, 5, [-3.5, -52], [3.5, -52], [-6.5, -43], [6.5, -43], [0, -1], 2.8, 4, -0.1);
      s.tail = fan(R, 12, [-2.3, -26], [2.3, -26], [-6, -1.5], [6, -1.5], [0, 0], 3.4, 5.6, 0);
    } else { // dead: dishevelled mane sticking out sideways
      s.spikesL = fan(R, 7, [-5, -46], [-7, -36], [-19, -50], [-18, -33], [-1, -3], 3, 4.4, 0);
      s.spikesR = fan(R, 7, [5, -46], [7, -36], [19, -50], [18, -33], [1, -3], 3, 4.4, 0);
      s.top = fan(R, 6, [-4, -48], [4, -48], [-9, -58], [9, -58], [0, -1], 2.6, 3.8, 0);
      s.fore = fan(R, 4, [-3, -48], [3, -48], [-6, -42], [2, -42], [0, 1], 2.4, 3.4, 0);
      s.tail = fan(R, 7, [8, -6], [9, -4], [21, -2], [23, 0.5], [2, -2], 3, 4.6, 0);
    }
    return (cache[key] = s);
  }

  /* ---------- views ---------- */
  function drawSide(x, P, st) {
    var H = hairSet(st.color, 'side'), ph = st.moving ? st.phase * 2 % 1 : 0, a = ph * TAU, t = st.t, mv = st.moving;
    var amp = mv ? 0.46 : 0, bob = mv ? -1.2 * (Math.cos(2 * a) + 1) / 2 : Math.sin(t / 700) * 0.35;
    var lift = function (q) { return mv ? Math.max(0, Math.cos(q)) * 0.6 : 0; };
    var A1 = amp * Math.sin(a), A2 = amp * Math.sin(a + Math.PI);
    // far legs (darker): far front moves with the near hind leg (diagonal pairs)
    leg(x, P, 11.5, -13.5 + bob, A2 * 0.9, 13.5 - bob * 0.6, 6.6, lift(a + Math.PI), true, true);
    leg(x, P, -9.5, -13.5 + bob, A1 * 0.9, 13.5 - bob * 0.6, 6.6, lift(a), true, false);
    x.save(); x.translate(0, bob);
    // tail (behind the body), swings with the gait
    var tsw = mv ? Math.sin(a) * 0.15 : Math.sin(t / 900) * 0.06;
    hair(x, swing(H.tail, -18, -25, tsw, 0, mv ? Math.cos(a * 2) * 0.9 : 0), true);
    hair(x, H.maneBack, false); // far side of the mane
    // neck (drawn first, the body covers its base)
    x.beginPath(); x.moveTo(1.5, -29.5); x.bezierCurveTo(4.5, -37, 7, -43, 9.6, -46.4); x.lineTo(19.4, -40.4);
    x.bezierCurveTo(19.5, -35.5, 18.5, -28.5, 15.5, -21); x.lineTo(1.5, -24); x.closePath();
    x.fillStyle = bodyFill(x, P, 11, -36, 10, 11, 1.3); x.fill(); ink(x, P);
    // body
    x.beginPath();
    x.moveTo(-19, -25.5);
    x.bezierCurveTo(-24.5, -22.5, -24.5, -12.5, -17.5, -10);
    x.bezierCurveTo(-9, -7.5, 6.5, -7.5, 12.5, -10);
    x.bezierCurveTo(19, -12.5, 20.8, -20.5, 17.8, -26.5);
    x.bezierCurveTo(15.5, -30, 9, -31.2, 2, -30.8);
    x.bezierCurveTo(-7, -30.6, -15.5, -29.2, -19, -25.5);
    x.closePath();
    x.fillStyle = bodyFill(x, P, -2, -20, 21, 12.5, 1.15); x.fill(); ink(x, P);
    x.save(); x.clip();
    shine(x, -12, -25.5, 7.5, 3.4, 0.62, -0.15); shine(x, 9, -24, 5, 2.8, 0.38, 0.2);
    // neck joins the chest without a seam
    x.fillStyle = bodyFill(x, P, 11, -36, 10, 11, 1.3); x.beginPath(); x.moveTo(1.5, -31.5); x.bezierCurveTo(6, -31, 12, -30, 16, -25); x.lineTo(17, -33); x.lineTo(2, -35); x.closePath(); x.fill();
    x.restore();
    x.restore();
    // near legs
    leg(x, P, 8.5, -13 + bob, A1, 13 - bob * 0.6, 7.4, lift(a), false, true);
    leg(x, P, -12.8, -13.5 + bob, A2, 13.5 - bob * 0.6, 7.6, lift(a + Math.PI), false, false);
    x.save(); x.translate(0, bob);
    // head (nods a little with the gait)
    var nod = mv ? Math.sin(2 * a) * 0.035 : Math.sin(t / 1100) * 0.02;
    // the head is a bit bigger than a real horse's (toy proportions)
    x.save(); x.translate(13, -43); x.rotate(nod); x.translate(-13, 43);
    x.translate(17, -42.5); x.scale(1.1, 1.1); x.translate(-18, 45);
    x.beginPath();
    x.moveTo(8, -47.5);
    x.bezierCurveTo(8, -55, 16, -58.5, 21.5, -54.5);
    x.bezierCurveTo(25, -52, 27, -49, 28.8, -46.2);
    x.bezierCurveTo(31.8, -43.5, 33.4, -40.5, 32.8, -37.8);
    x.bezierCurveTo(32.2, -34.4, 28.2, -33.4, 25, -33.9);
    x.bezierCurveTo(21, -34.4, 17.5, -36.4, 14.5, -38.4);
    x.bezierCurveTo(10.5, -41, 8, -43.4, 8, -47.5);
    x.closePath();
    x.fillStyle = bodyFill(x, P, 17, -46, 13, 11, 1.25); x.fill(); ink(x, P);
    x.save(); x.clip();
    x.fillStyle = rgba(P.snout, 0.55); ell(x, 28, -38.4, 6, 4.6, 0.25); x.fill();
    shine(x, 14.5, -52.5, 5, 2.6, 0.55, -0.3); shine(x, 29.5, -41, 2.6, 1.5, 0.6, 0.4);
    x.restore();
    x.fillStyle = rgba(P.deep, 0.8); ell(x, 30.6, -39.4, 1.25, 0.8, 0.6); x.fill();
    x.strokeStyle = rgba(P.deep, 0.75); x.lineWidth = 0.75; x.lineCap = 'round';
    x.beginPath(); x.moveTo(29.8, -35.6); x.quadraticCurveTo(28, -35, 26.3, -35.8); x.stroke();
    // ear
    x.beginPath(); x.moveTo(10.5, -53); x.quadraticCurveTo(9.5, -59, 11.5, -63.5); x.quadraticCurveTo(15.5, -59, 17, -54.5); x.closePath();
    x.fillStyle = bodyFill(x, P, 12, -58, 5, 6, 1.4); x.fill(); ink(x, P, 0.8);
    x.fillStyle = rgba(P.deep, 0.45); x.beginPath(); x.moveTo(11.8, -54.5); x.quadraticCurveTo(11.3, -58.5, 12.2, -61); x.quadraticCurveTo(14.4, -58, 15.2, -55.2); x.closePath(); x.fill();
    eye(x, P, 19.8, -46.8, 1.12, 0.6, st.blink, false);
    hair(x, H.fore, false);
    x.restore();
    // mane: a silky mass hanging over the near side of the neck, locks on top
    var mb = mv ? -bob * 0.5 : 0;
    x.beginPath();
    x.moveTo(12.6, -55.6);
    x.bezierCurveTo(8, -51, 4.5, -42, -0.5, -31.5);
    x.bezierCurveTo(-2.6, -27.5, -4.6, -23.5 + mb, -5.4, -19.5 + mb);
    x.bezierCurveTo(-0.5, -21 + mb, 4, -26, 6.5, -32);
    x.bezierCurveTo(9, -38, 11.5, -44, 14.6, -51);
    x.closePath();
    var mg = x.createLinearGradient(14, -56, -2, -22); mg.addColorStop(0, '#ffffff'); mg.addColorStop(0.6, '#e9ebf3'); mg.addColorStop(1, '#c2c6d6');
    x.fillStyle = mg; x.fill(); x.strokeStyle = 'rgba(70,70,110,.35)'; x.lineWidth = 1.1; x.stroke();
    hair(x, swing(H.mane, 6, -45, mv ? Math.sin(2 * a) * 0.05 : Math.sin(t / 1000) * 0.015, 0, mv ? -bob * 0.5 : 0), true);
    x.restore();
  }

  function drawFront(x, P, st) {
    var H = hairSet(st.color, 'front'), a = st.phase * TAU, t = st.t, mv = st.moving;
    // one front leg steps per cell: left on the first step, right on the second (the diagonal hind leg too)
    var sL = mv ? Math.max(0, Math.sin(a)) : 0, sR = mv ? Math.max(0, -Math.sin(a)) : 0;
    var bob = mv ? -1.1 * Math.abs(Math.sin(a)) : Math.sin(t / 700) * 0.35;
    var breath = mv ? 0 : Math.sin(t / 700) * 0.012;
    // hind legs (further away -> higher, darker); they move with the opposite front leg
    leg(x, P, -8.6, -15 + bob, 0.05, 12 - sR * 2.6, 6.2, sR * 0.6, true, false);
    leg(x, P, 8.6, -15 + bob, -0.05, 12 - sL * 2.6, 6.2, sL * 0.6, true, false);
    x.save(); x.translate(0, bob);
    hair(x, swing(H.tail, 6, -24, mv ? Math.sin(a) * 0.2 : Math.sin(t / 900) * 0.08, 0, 0), true);
    // body (chest + barrel seen from the front, slightly from above)
    x.save(); x.translate(0, -19); x.scale(1 + breath, 1 - breath); x.translate(0, 19);
    ell(x, 0, -19.5, 13.8, 11.2); x.fillStyle = bodyFill(x, P, 0, -20, 13.8, 11.2, 1.2); x.fill(); ink(x, P);
    x.save(); ell(x, 0, -19.5, 13.8, 11.2); x.clip(); shine(x, -5, -25, 6, 3.4, 0.55, -0.3); shine(x, 0, -14, 7, 4, 0.18, 0); x.restore();
    x.restore();
    x.restore();
    // front legs: the stepping leg lifts and bends towards us
    leg(x, P, -5.7, -12.5 + bob, -0.04, 12.5 - bob * 0.5 - sL * 3.4, 7.3, 0, false, true);
    leg(x, P, 5.7, -12.5 + bob, 0.04, 12.5 - bob * 0.5 - sR * 3.4, 7.3, 0, false, true);
    x.save(); x.translate(0, bob);
    // mane locks at both sides of the neck
    hair(x, swing(H.maneL, -6, -46, mv ? Math.sin(a) * 0.06 : 0, 0, 0), true);
    hair(x, swing(H.maneR, 6, -46, mv ? Math.sin(a) * 0.06 : 0, 0, 0), true);
    // ears
    [-1, 1].forEach(function (s) {
      x.beginPath(); x.moveTo(s * 3.5, -48.5); x.quadraticCurveTo(s * 7, -55, s * 9.4, -59); x.quadraticCurveTo(s * 10.8, -53, s * 10.2, -46.5); x.closePath();
      x.fillStyle = bodyFill(x, P, s * 7.5, -53, 5, 6, 1.4); x.fill(); ink(x, P, 0.8);
      x.fillStyle = rgba(P.deep, 0.42); x.beginPath(); x.moveTo(s * 5, -49.2); x.quadraticCurveTo(s * 7.6, -54, s * 9.1, -56.6); x.quadraticCurveTo(s * 9.8, -52.5, s * 9.3, -48.4); x.closePath(); x.fill();
    });
    // head
    var tilt = mv ? Math.sin(a) * 0.05 : Math.sin(t / 1300) * 0.03;
    x.save(); x.translate(0, -31); x.rotate(tilt); x.translate(0, 31);
    x.beginPath();
    x.moveTo(0, -52);
    x.bezierCurveTo(7.5, -52, 11.6, -47, 11.4, -41.5);
    x.bezierCurveTo(11.2, -37.5, 9.5, -35.5, 8.2, -33.5);
    x.bezierCurveTo(7.6, -30, 4.5, -28.8, 0, -28.8);
    x.bezierCurveTo(-4.5, -28.8, -7.6, -30, -8.2, -33.5);
    x.bezierCurveTo(-9.5, -35.5, -11.2, -37.5, -11.4, -41.5);
    x.bezierCurveTo(-11.6, -47, -7.5, -52, 0, -52);
    x.closePath();
    x.fillStyle = bodyFill(x, P, 0, -42, 12, 12, 1.2); x.fill(); ink(x, P);
    x.save(); x.clip();
    x.fillStyle = rgba(P.snout, 0.6); ell(x, 0, -32.6, 7, 4.6); x.fill();
    shine(x, -4.5, -48.5, 5, 2.8, 0.5, -0.35); shine(x, -2.5, -34.5, 2.6, 1.3, 0.55, 0);
    x.restore();
    x.fillStyle = rgba(P.deep, 0.8); ell(x, -2.6, -33.1, 1.1, 0.75, 0.5); x.fill(); ell(x, 2.6, -33.1, 1.1, 0.75, -0.5); x.fill();
    x.strokeStyle = rgba(P.deep, 0.8); x.lineWidth = 0.75; x.lineCap = 'round';
    x.beginPath(); x.moveTo(-2.6, -30.6); x.quadraticCurveTo(0, -29.4, 2.6, -30.6); x.stroke();
    eye(x, P, -5, -41.2, 1.05, 0.15, st.blink, true);
    eye(x, P, 5, -41.2, 1.05, -0.15, st.blink, false);
    hair(x, H.fore, false);
    x.restore();
    x.restore();
  }

  function drawBack(x, P, st) {
    var H = hairSet(st.color, 'back'), a = st.phase * TAU, t = st.t, mv = st.moving;
    var sL = mv ? Math.max(0, Math.sin(a)) : 0, sR = mv ? Math.max(0, -Math.sin(a)) : 0;
    var bob = mv ? -1.1 * Math.abs(Math.sin(a)) : Math.sin(t / 700) * 0.35;
    // front legs peek out below the belly (far)
    leg(x, P, -5, -13 + bob, 0, 10.5 - sR * 2.2, 5.8, 0, true, true);
    leg(x, P, 5, -13 + bob, 0, 10.5 - sL * 2.2, 5.8, 0, true, true);
    x.save(); x.translate(0, bob);
    // head from behind: ears + the back of the head, then the neck in front of it
    [-1, 1].forEach(function (s) {
      x.beginPath(); x.moveTo(s * 3, -48); x.quadraticCurveTo(s * 6.5, -54.5, s * 8.6, -58.5); x.quadraticCurveTo(s * 10.2, -52.5, s * 9.6, -46); x.closePath();
      x.fillStyle = bodyFill(x, P, s * 7, -52, 5, 6, 1.4); x.fill(); ink(x, P, 0.8);
    });
    ell(x, 0, -43, 9.8, 8.6); x.fillStyle = bodyFill(x, P, 0, -43.5, 10, 9, 1.3); x.fill(); ink(x, P);
    ell(x, 0, -32.5, 8.4, 6.4); x.fillStyle = bodyFill(x, P, 0, -34, 9, 7, 1.3); x.fill(); ink(x, P);
    hair(x, swing(H.mane, 0, -50, mv ? Math.sin(a) * 0.05 : 0, 0, 0), true);
    hair(x, H.maneTop, false);
    x.restore();
    // hind legs (near) — the rump covers their tops; the stepping leg lifts and shows its hoof
    var lv = Math.max(sL, sR), hs = sL > sR ? -1 : 1;
    leg(x, P, -7.4, -12 + bob, -0.03, 12 - bob * 0.5 - sL * 3.6, 7.6, 0, false, false);
    leg(x, P, 7.4, -12 + bob, 0.03, 12 - bob * 0.5 - sR * 3.6, 7.6, 0, false, false);
    if (lv > 0.05) { x.fillStyle = mix(P.deep, '#000000', 0.25); ell(x, hs * 7.4, -lv * 3.6 + bob + 0.4, 3.3, 1.2 + 1.2 * lv); x.fill(); }
    // rump
    x.save(); x.translate(0, bob);
    x.beginPath();
    x.moveTo(0, -30.5);
    x.bezierCurveTo(9.5, -30.5, 15.4, -26, 15.4, -18.5);
    x.bezierCurveTo(15.4, -11, 9.5, -7.5, 4, -8.2);
    x.quadraticCurveTo(1.5, -8.6, 0, -10);
    x.quadraticCurveTo(-1.5, -8.6, -4, -8.2);
    x.bezierCurveTo(-9.5, -7.5, -15.4, -11, -15.4, -18.5);
    x.bezierCurveTo(-15.4, -26, -9.5, -30.5, 0, -30.5);
    x.closePath();
    x.fillStyle = bodyFill(x, P, 0, -20, 15.4, 12, 1.2); x.fill(); ink(x, P);
    x.save(); x.clip();
    shine(x, -7.5, -21, 5.5, 4.4, 0.6, -0.5); shine(x, 7.5, -21, 5.5, 4.4, 0.42, 0.5);
    x.strokeStyle = rgba(P.deep, 0.4); x.lineWidth = 1; x.beginPath(); x.moveTo(0, -22); x.quadraticCurveTo(0.5, -15, 0, -10); x.stroke();
    x.restore();
    // tail: swings right / left with every step
    var sw = mv ? Math.sin(a) * 0.45 : Math.sin(t / 900) * 0.1;
    hair(x, swing(H.tail, 0, -26, sw, 0, 0), true);
    x.restore();
  }

  function drawSpring(x, bx, by, ang, len) {
    // a metal coil (helix seen from the side): back half of every turn darker, front half bright
    x.save(); x.translate(bx, by); x.rotate(ang);
    var turns = 4.5, w = 4.6, N = 72, i, pass;
    x.lineCap = 'round'; x.lineJoin = 'round';
    function pt(i) { var u = i / N, a = u * turns * TAU; return [Math.sin(a) * w, -u * len + Math.cos(a) * 1.5, Math.cos(a)]; }
    for (pass = 0; pass < 2; pass++) {
      for (var layer = 0; layer < 2; layer++) {
        x.strokeStyle = layer ? (pass ? '#f6f8fc' : '#8b93a6') : 'rgba(40,44,60,.85)';
        x.lineWidth = layer ? 1.7 : 2.9;
        x.beginPath();
        for (i = 0; i < N; i++) {
          var p0 = pt(i), p1 = pt(i + 1), front = (p0[2] + p1[2]) / 2 > 0;
          if (front !== !!pass) continue;
          x.moveTo(p0[0], p0[1]); x.lineTo(p1[0], p1[1]);
        }
        x.stroke();
      }
    }
    x.fillStyle = '#b8bfcd'; ell(x, 0, 1, 4.4, 1.6); x.fill();   // the spring sits in the crown
    x.restore();
  }
  function tinyStar(x, cx, cy, r, col) {
    x.fillStyle = col; x.beginPath();
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    x.closePath(); x.fill();
  }

  function drawDead(x, P, st) {
    var H = hairSet(st.color, 'dead'), ago = st.deadAgo || 0, t = st.t;
    // pop into the sitting pose: squash -> stretch -> settle
    var k = Math.min(1, ago / 420), sq = ago < 420 ? Math.sin(k * Math.PI * 2.5) * (1 - k) * 0.22 : 0;
    x.save(); x.scale(1 + sq, 1 - sq);
    x.fillStyle = 'rgba(40,40,0,.12)'; ell(x, 0, -0.5, 21, 4.6); x.fill();
    hair(x, H.tail, true);
    // hind quarters + folded hind legs
    ell(x, 0, -11.5, 15.5, 10.5); x.fillStyle = bodyFill(x, P, 0, -12, 16, 11, 1.2); x.fill(); ink(x, P);
    [-1, 1].forEach(function (s) {
      ell(x, s * 11.2, -7.5, 5.6, 6.2, s * 0.3); x.fillStyle = bodyFill(x, P, s * 11, -8, 6, 6, 1.3); x.fill(); ink(x, P);
      ell(x, s * 12.6, -2.2, 4.2, 2.6, s * 0.15); x.fillStyle = mix(P.dark, P.deep, 0.4); x.fill();
      x.fillStyle = mix(P.deep, '#000000', 0.25); ell(x, s * 12.9, -2.4, 2.6, 1.5, s * 0.15); x.fill();
    });
    // chest
    ell(x, 0, -22.5, 11, 11); x.fillStyle = bodyFill(x, P, 0, -23, 11, 11, 1.2); x.fill(); ink(x, P);
    x.save(); ell(x, 0, -22.5, 11, 11); x.clip(); shine(x, -4, -27, 5, 3, 0.5, -0.3); x.restore();
    // straight front legs
    leg(x, P, -4.6, -16, 0.02, 15.6, 6.2, 0, false, true);
    leg(x, P, 4.6, -16, -0.02, 15.6, 6.2, 0, false, true);
    // head: wobbles like a bobble-head toy
    var wob = Math.sin(ago / 95) * 0.2 * Math.exp(-ago / 900) + Math.sin(t / 420) * 0.05;
    x.save(); x.translate(0, -31); x.rotate(wob); x.translate(0, 31);
    hair(x, H.spikesL, true); hair(x, H.spikesR, true);
    [-1, 1].forEach(function (s) { // ears droop to the sides
      x.beginPath(); x.moveTo(s * 5, -47.5); x.quadraticCurveTo(s * 10.5, -52, s * 14.5, -51.5); x.quadraticCurveTo(s * 12, -46.5, s * 9.5, -44.6); x.closePath();
      x.fillStyle = bodyFill(x, P, s * 10, -49, 5, 4, 1.4); x.fill(); ink(x, P, 0.8);
    });
    x.beginPath();
    x.moveTo(0, -50.5);
    x.bezierCurveTo(7.4, -50.5, 11.3, -45.6, 11.1, -40.2);
    x.bezierCurveTo(10.9, -36.4, 9.3, -34.4, 8, -32.5);
    x.bezierCurveTo(7.4, -29.2, 4.4, -28, 0, -28);
    x.bezierCurveTo(-4.4, -28, -7.4, -29.2, -8, -32.5);
    x.bezierCurveTo(-9.3, -34.4, -10.9, -36.4, -11.1, -40.2);
    x.bezierCurveTo(-11.3, -45.6, -7.4, -50.5, 0, -50.5);
    x.closePath();
    x.fillStyle = bodyFill(x, P, 0, -41, 12, 12, 1.2); x.fill(); ink(x, P);
    x.save(); x.clip(); x.fillStyle = rgba(P.snout, 0.6); ell(x, 0, -31.8, 7, 4.5); x.fill(); shine(x, -4.5, -47, 5, 2.6, 0.45, -0.35); x.restore();
    x.fillStyle = rgba(P.deep, 0.8); ell(x, -2.5, -32.4, 1.05, 0.7, 0.5); x.fill(); ell(x, 2.5, -32.4, 1.05, 0.7, -0.5); x.fill();
    // wavy "oops" mouth
    x.strokeStyle = rgba(P.deep, 0.85); x.lineWidth = 0.8; x.lineCap = 'round';
    x.beginPath(); x.moveTo(-3, -29.9); x.quadraticCurveTo(-1.5, -31, 0, -29.9); x.quadraticCurveTo(1.5, -28.8, 3, -29.9); x.stroke();
    dizzyEye(x, -4.9, -40, 1, t, 1); dizzyEye(x, 4.9, -40, 1, t, -1);
    hair(x, H.top, true); hair(x, H.fore, false);
    // the spring: boing!
    var sa = Math.sin(ago / 70) * 0.55 * Math.exp(-ago / 700) + Math.sin(t / 260) * 0.07;
    var sl = 15 + Math.sin(ago / 55) * 5 * Math.exp(-ago / 500);
    drawSpring(x, 0.5, -49.5, sa, sl);
    x.restore();
    // dizzy stars circling over the head
    for (var i = 0; i < 3; i++) {
      var aa = t / 420 + i * TAU / 3, sx = Math.cos(aa) * 13, sy = -56 + Math.sin(aa) * 3.2;
      x.globalAlpha = 0.55 + 0.45 * (Math.sin(aa) + 1) / 2;
      tinyStar(x, sx, sy, 2.4 + (Math.sin(aa) + 1) * 0.5, i === 1 ? '#fff6a0' : '#ffd23a');
    }
    x.globalAlpha = 1;
    x.restore();
  }

  /* draw(x, cx, cy, sc, color, st) — st: { view, left, phase (0..1 = two steps), moving, t, blink, deadAgo } */
  function draw(x, cx, cy, sc, color, st) {
    var P = PC[color] || PC.pink;
    st.color = PC[color] ? color : 'pink';
    x.save(); x.translate(cx, cy); x.scale(sc, sc);
    if (st.view !== 'dead') { // ground shadow
      var sw = st.view === 'side' ? 21 : 15;
      x.fillStyle = 'rgba(50,40,0,.25)'; ell(x, 0, -0.5, sw, 4.2); x.fill();
    }
    if (st.hop) x.translate(0, st.hop);
    if (st.view === 'front') drawFront(x, P, st);
    else if (st.view === 'back') drawBack(x, P, st);
    else if (st.view === 'dead') drawDead(x, P, st);
    else { if (st.left) x.scale(-1, 1); drawSide(x, P, st); }
    x.restore();
  }

  root.PWPony = { draw: draw, COLORS: PC };
  // menus / lobby cards: an idle front-facing pony with the old call signature
  S.drawPonyRig = draw;
  S.drawPony = function (x, cx, cy, sc, colorName, faceLeft, phase, moving) {
    draw(x, cx, cy, sc / 1.12 * 1.05, colorName, { view: 'side', left: faceLeft, phase: phase || 0, moving: !!moving, t: 0 });
  };
})(this);
