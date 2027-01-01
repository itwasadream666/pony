/*
 * GridInput — keyboard / touch controller with hold-to-walk.
 *  - Uses KeyboardEvent.code, so WASD works with Russian / any layout.
 *  - Pressing a direction calls onMove(dir): one step right away (or right after
 *    the current one) and the pony keeps walking while the key is held.
 *  - Several held keys: the newest wins; releasing it falls back to the previous
 *    one (onHold(dir)); releasing the last one calls onHold('') and the pony
 *    stops on the next cell. A short tap is exactly one cell.
 *  - Auto-repeat keydown events never add steps.
 *  - A lost keyup (alt-tab, focus loss) can never leave the pony walking:
 *    everything is released on blur / visibilitychange / pagehide.
 *  - onKey(e) (optional) sees every key first, e.g. to open the chat.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PWInput = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  var WASD = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
  var BOMB = { Space: 1, Enter: 1, NumpadEnter: 1 };
  var STALE_MS = 700; // a non-repeat keydown of a "held" key after this long = the keyup was lost
  function noop() {}

  function GridInput(opts) {
    this.onMove = opts.onMove || noop;
    this.onHold = opts.onHold || noop;
    this.onBomb = opts.onBomb || noop;
    this.onReset = opts.onReset || noop;
    this.onKey = opts.onKey || null;
    this.scheme = opts.scheme || function () { return 'both'; };
    this.clock = opts.clock || function () { return Date.now(); };
    this.enabled = false;
    this.pressed = {};
    this.lastDown = {};
    this.stack = [];   // held direction sources (key codes or 'pad:dir'), newest last
    this.dirOf = {};
    this.holding = ''; // direction currently reported as held
    this._bound = false;
  }

  GridInput.prototype.action = function (code) {
    var s = this.scheme();
    if ((s === 'both' || s === 'arrows') && ARROWS[code]) return ARROWS[code];
    if ((s === 'both' || s === 'wasd') && WASD[code]) return WASD[code];
    if (BOMB[code]) return 'bomb';
    return null;
  };

  GridInput.prototype.isTyping = function (t) {
    if (!t || !t.tagName) return false;
    var n = t.tagName.toLowerCase();
    return n === 'input' || n === 'textarea' || n === 'select' || t.isContentEditable;
  };

  GridInput.prototype.heldDir = function () { return this.stack.length ? this.dirOf[this.stack[this.stack.length - 1]] : ''; };
  GridInput.prototype._sync = function () {
    var d = this.heldDir();
    if (d !== this.holding) { this.holding = d; if (this.enabled) this.onHold(d); }
  };
  GridInput.prototype._press = function (src, dir) {
    var i = this.stack.indexOf(src); if (i >= 0) this.stack.splice(i, 1);
    this.stack.push(src); this.dirOf[src] = dir; this.holding = dir;
    if (this.enabled) this.onMove(dir); // a press = one step + hold
  };
  GridInput.prototype._release = function (src) {
    var i = this.stack.indexOf(src); if (i < 0) return;
    this.stack.splice(i, 1); delete this.dirOf[src];
    this._sync();
  };

  /* Returns true if the event produced an action. */
  GridInput.prototype.keydown = function (e) {
    if (this.isTyping(e.target)) return false;
    if (this.onKey && this.onKey(e)) return false;
    var a = this.action(e.code);
    if (!a) return false;
    if (e.preventDefault) e.preventDefault();
    var now = this.clock();
    if (e.repeat) { this.lastDown[e.code] = now; return false; }
    if (this.pressed[e.code] && now - this.lastDown[e.code] < STALE_MS) { this.lastDown[e.code] = now; return false; }
    this.pressed[e.code] = true;
    this.lastDown[e.code] = now;
    if (a === 'bomb') { if (this.enabled) this.onBomb(); return this.enabled; }
    this._press(e.code, a);
    return this.enabled;
  };

  GridInput.prototype.keyup = function (e) {
    delete this.pressed[e.code];
    delete this.lastDown[e.code];
    this._release(e.code);
  };

  /* Release everything (focus loss). quiet = do not call onReset (e.g. chat opened). */
  GridInput.prototype.reset = function (quiet) {
    this.pressed = {}; this.lastDown = {}; this.stack = []; this.dirOf = {};
    this._sync();
    if (!quiet) this.onReset();
  };

  /* Touch / mouse D-pad: press and hold like a key. */
  GridInput.prototype.virtualDown = function (a) {
    if (a === 'bomb') { if (this.enabled) this.onBomb(); return; }
    this._press('pad:' + a, a);
  };
  GridInput.prototype.virtualUp = function (a) { if (a !== 'bomb') this._release('pad:' + a); };
  GridInput.prototype.virtual = GridInput.prototype.virtualDown;

  GridInput.prototype.attach = function (win, doc) {
    if (this._bound) return;
    var self = this;
    this._bound = true;
    win.addEventListener('keydown', function (e) { self.keydown(e); }, true);
    win.addEventListener('keyup', function (e) { self.keyup(e); }, true);
    win.addEventListener('blur', function () { self.reset(); });
    win.addEventListener('pagehide', function () { self.reset(); });
    if (doc) doc.addEventListener('visibilitychange', function () { if (doc.hidden) self.reset(); });
  };

  return { GridInput: GridInput, ARROWS: ARROWS, WASD: WASD };
});
