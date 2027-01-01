/* Pony Wood Online — bitmap art (assets/img). Every image is optional: until it is loaded
   (or if it fails) the procedural art is used.
   Bonus icons: change ITEM_ART below to swap pictures (file names are in LIST). */
(function (root) {
  'use strict';
  var BASE = 'assets/img/';
  var LIST = {
    field: 'field_bg.jpg', menu: 'menu_bg.jpg', plain: 'plain_bg.jpg',
    bed_v: 'bed_v.png', bed_h: 'bed_h.png', bed_h2: 'bed_h2.png', bed_x: 'bed_x.png',
    // pony_*.png (the old bitmap ponies) stay in assets/img but are no longer loaded: js/pony.js draws the ponies
    portrait_pink: 'portrait_pink.png', portrait_blue: 'portrait_blue.png', portrait_yellow: 'portrait_yellow.png', portrait_mint: 'portrait_mint.png',
    // bonuses (round badges) and the star bombs in the colour of every pony
    item_bomb: 'item_bomb.png', item_range: 'item_range.png', item_speed: 'item_speed.png', item_kick: 'item_kick.png', item_shield: 'item_shield.png',
    star_pink: 'star_pink.png', star_blue: 'star_blue.png', star_yellow: 'star_yellow.png', star_mint: 'star_mint.png'
  };
  /* engine item type -> picture: 1 +1 bomb, 2 +1 blast length, 3 speed, 4 shield (rare), 6 kick */
  var ITEM_ART = { 1: 'item_bomb', 2: 'item_range', 3: 'item_speed', 4: 'item_shield', 6: 'item_kick' };
  var A = { img: {}, listeners: [], loaded: 0, total: 0, ITEM_ART: ITEM_ART };
  A.get = function (name) {
    var im = A.img[name];
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  };
  A.onLoad = function (fn) { A.listeners.push(fn); };
  if (typeof Image !== 'undefined') {
    Object.keys(LIST).forEach(function (k) {
      var im = new Image();
      A.total++;
      im.onload = function () { A.loaded++; A.listeners.forEach(function (fn) { try { fn(k); } catch (e) {} }); };
      im.onerror = function () { A.loaded++; };
      im.decoding = 'async';
      im.src = BASE + LIST[k];
      A.img[k] = im;
    });
  }
  var S = root.PWSprites;
  if (!S) { root.PWAssets = A; return; }

  /* bonus = round badge: soft glow, gentle bob, white rim and a sparkle running around it */
  var procItem = S.drawItem;
  S.drawItem = function (x, type, cx, cy, t, r) {
    var im = A.get(ITEM_ART[type]);
    if (!im) return procItem.call(this, x, type, cx, cy, t);
    r = r || 21;
    var still = r < 20, bob = still ? 0 : Math.sin(t / 300) * 1.8;
    x.save();
    if (!still) {
      var gl = x.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 1.45);
      gl.addColorStop(0, 'rgba(255,255,210,.55)'); gl.addColorStop(1, 'rgba(255,255,210,0)');
      x.fillStyle = gl; x.beginPath(); x.arc(cx, cy, r * 1.45, 0, 7); x.fill();
      x.fillStyle = 'rgba(60,40,0,.22)'; x.beginPath(); x.ellipse(cx, cy + r + 3, r * 0.75, 3.2, 0, 0, 7); x.fill();
    }
    cy += bob;
    x.shadowColor = 'rgba(40,30,0,.35)'; x.shadowBlur = r * 0.3; x.shadowOffsetY = r * 0.08;
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, r + 1.6, 0, 7); x.fill();
    x.shadowColor = 'transparent';
    x.drawImage(im, cx - r, cy - r, r * 2, r * 2);
    x.strokeStyle = 'rgba(255,214,90,.95)'; x.lineWidth = 1.1; x.beginPath(); x.arc(cx, cy, r + 1.9, 0, 7); x.stroke();
    if (!still) { // sparkle travelling along the rim
      var a = t / 520 + type, sx = cx + Math.cos(a) * (r + 1), sy = cy + Math.sin(a) * (r + 1), s = 3.4 + Math.sin(t / 120) * 0.8;
      x.fillStyle = 'rgba(255,255,255,.95)'; S.star4(x, sx, sy, s);
    }
    x.restore();
  };

  /* bomb = a star in the colour of its owner: pulses faster and flashes before the blast,
     sparks circle around it like a fuse, spins while it slides after a kick */
  var procBomb = S.drawBomb;
  S.drawBomb = function (x, cx, cy, fuseLeft, t, color, sliding) {
    var im = A.get('star_' + (color || 'pink'));
    if (!im) return procBomb.call(this, x, cx, cy, fuseLeft, t);
    var u = 1 - Math.min(1, Math.max(0, fuseLeft) / 2400);
    var w = Math.sin(t / (130 - u * 85)), pulse = 1 + w * (0.045 + u * 0.08);
    var R = 23;
    x.save(); x.translate(cx, cy + 3);
    x.fillStyle = 'rgba(40,30,0,.28)'; x.beginPath(); x.ellipse(0, R * 0.78, R * 0.68, 4, 0, 0, 7); x.fill();
    x.scale(pulse * (1 + w * 0.025), pulse * (1 - w * 0.025));
    if (sliding) x.rotate(t / 70);
    else x.rotate(Math.sin(t / 260) * 0.06);
    x.drawImage(im, -R, -R, R * 2, R * 2);
    if (u > 0.62) { // flashing brighter and brighter
      var f = (Math.sin(t / (60 - u * 30)) + 1) / 2 * (u - 0.62) / 0.38;
      x.globalAlpha = f * 0.75; x.globalCompositeOperation = 'lighter'; x.drawImage(im, -R, -R, R * 2, R * 2);
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    }
    x.restore();
    // fuse sparks circling the star
    x.save();
    for (var i = 0; i < 2; i++) {
      var a = t / (210 - u * 120) + i * Math.PI, sx = cx + Math.cos(a) * 19, sy = cy + 1 + Math.sin(a) * 9 - 4;
      x.fillStyle = i ? '#fff7b0' : '#ffffff'; S.star4(x, sx, sy, 3 + u * 2 + Math.sin(t / 50 + i) * 0.8);
    }
    x.restore();
  };
  root.PWAssets = A;
})(this);
