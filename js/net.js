/* Pony Wood Online — WebSocket client. */
(function (root) {
  'use strict';
  function Net() { this.ws = null; this.handlers = {}; this.rtt = 0; this.rttVar = 0; this._ping = null; this.connected = false; this._resetClock(); }
  /* Server clock: every snapshot / pong carries the server time. (receive time - server time) = clock difference +
     travel time; its minimum over the last ~12 s is the fastest path. serverNow(t) = t - offset, so the age of a
     snapshot no longer depends on how late it arrived (network jitter), only on when it was made. */
  Net.prototype._resetClock = function () { this.offset = null; this._mins = []; this._mb = -1; this.jitter = 0; this.lastMsg = 0; };
  Net.prototype.clockSample = function (srv, t) {
    if (typeof srv !== 'number' || !isFinite(srv)) return;
    var d = t - srv, b = Math.floor(t / 1000), m = this._mins;
    if (b !== this._mb) { this._mb = b; m.push(d); if (m.length > 12) m.shift(); }
    else if (d < m[m.length - 1]) m[m.length - 1] = d;
    var o = m[0]; for (var i = 1; i < m.length; i++) if (m[i] < o) o = m[i];
    this.offset = o;
    this.jitter += ((d - o) - this.jitter) * 0.08; // average extra delay of the arriving messages
  };
  Net.prototype.serverNow = function (t) { return this.offset === null ? null : t - this.offset; };
  /* connection quality for the HUD: 'good' | 'ok' | 'bad' | 'lost' */
  Net.prototype.quality = function (t) {
    if (!this.connected) return 'lost';
    if (this.lastMsg && t - this.lastMsg > 1500) return 'lost';
    var r = this.rtt, j = Math.max(this.jitter, this.rttVar);
    return r > 260 || j > 70 ? 'bad' : r > 140 || j > 35 ? 'ok' : 'good';
  };
  Net.prototype.on = function (t, fn) { this.handlers[t] = fn; return this; };
  Net.prototype.emit = function (t, m) { if (this.handlers[t]) this.handlers[t](m); };
  // Server address priority: settings field > window.PW_SERVER (js/config.js) > same folder as the page (/pony/ws) > :8080
  Net.candidates = function () {
    var l = root.location, out = [];
    function add(u) { if (u && out.indexOf(u) < 0) out.push(u); }
    if (root.PW_SERVER) add(String(root.PW_SERVER));
    if (l && (l.protocol === 'http:' || l.protocol === 'https:')) {
      var wsp = l.protocol === 'https:' ? 'wss://' : 'ws://', dir = l.pathname.replace(/[^/]*$/, '');
      add(wsp + l.host + dir + 'ws');              // https://site/pony/ -> wss://site/pony/ws (reverse proxy)
      if (dir !== '/') add(wsp + l.host + '/ws');
      if (l.protocol === 'http:') add('ws://' + l.hostname + ':8080/ws'); // direct to php server (plain http only)
    } else add('ws://localhost:8080/ws');
    return out;
  };
  Net.defaultUrl = function () { return Net.candidates()[0]; };
  Net.prototype.connect = function (url, nick) {
    var self = this;
    this.close();
    return new Promise(function (resolve, reject) {
      var ws, done = false;
      try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
      self.ws = ws; self._resetClock(); self.rtt = 0; self.rttVar = 0;
      var to = setTimeout(function () { if (!done) { done = true; try { ws.close(); } catch (e) {} reject(new Error('timeout')); } }, 5000);
      ws.onopen = function () { ws.send(JSON.stringify({ t: 'hello', nick: nick, v: 1 })); };
      ws.onmessage = function (ev) {
        var m, t = performance.now(); try { m = JSON.parse(ev.data); } catch (e) { return; }
        self.lastMsg = t;
        if (m.t === 's') self.clockSample(m.now, t);
        if (m.t === 'welcome' && !done) { done = true; clearTimeout(to); self.connected = true; self.id = m.id; self._startPing(); resolve(m); }
        if (m.t === 'error' && !done) { done = true; clearTimeout(to); reject(new Error(m.msg || m.code)); }
        if (m.t === 'pong' && typeof m.c === 'number') {
          var r = t - m.c; // smoothed round trip + its variation (like TCP's SRTT / RTTVAR)
          if (!self.rtt) { self.rtt = r; self.rttVar = r / 4; } else { self.rttVar += (Math.abs(r - self.rtt) - self.rttVar) * 0.25; self.rtt += (r - self.rtt) * 0.2; }
          self.clockSample(m.srv, t);
        }
        self.emit(m.t, m);
      };
      ws.onerror = function () { if (!done) { done = true; clearTimeout(to); reject(new Error('connect')); } };
      ws.onclose = function () {
        var was = self.connected; self.connected = false; self._stopPing();
        if (!done) { done = true; clearTimeout(to); reject(new Error('closed')); }
        if (was && self.ws === ws) self.emit('disconnect', {});
      };
    });
  };
  Net.prototype.send = function (o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); };
  Net.prototype._startPing = function () { var s = this; this._stopPing(); s.send({ t: 'ping', c: performance.now() }); this._ping = setInterval(function () { s.send({ t: 'ping', c: performance.now() }); }, 1000); };
  Net.prototype._stopPing = function () { if (this._ping) clearInterval(this._ping); this._ping = null; };
  Net.prototype.close = function () { this._stopPing(); if (this.ws) { var w = this.ws; this.ws = null; this.connected = false; try { w.close(); } catch (e) {} } };
  root.PWNet = Net;
})(this);
