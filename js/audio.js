/* Pony Wood Online — synthesized sound effects & music (WebAudio, no files needed). */
(function (root) {
  'use strict';
  var A = { ctx: null, sfxVol: 0.7, musicVol: 0.35, muted: false, musicOn: false, _musicTimer: null, _gain: null, _mgain: null };
  function ctx() {
    if (!A.ctx) {
      var AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null;
      A.ctx = new AC(); A._gain = A.ctx.createGain(); A._gain.connect(A.ctx.destination);
      A._mgain = A.ctx.createGain(); A._mgain.connect(A.ctx.destination); A.apply();
    }
    if (A.ctx.state === 'suspended') A.ctx.resume();
    return A.ctx;
  }
  A.apply = function () {
    if (!A.ctx) return;
    A._gain.gain.value = A.muted ? 0 : A.sfxVol;
    A._mgain.gain.value = A.muted ? 0 : A.musicVol * 0.5;
  };
  function tone(f, t0, dur, type, vol, f2, dest) {
    var c = A.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || A._gain); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noise(t0, dur, vol, freq) {
    var c = A.ctx, len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    var s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.value = freq || 1200; g.gain.value = vol;
    s.buffer = buf; s.connect(f); f.connect(g); g.connect(A._gain); s.start(t0);
  }
  // small bell: inharmonic partials, instant attack, exponential ring-out ("дзинь")
  function bell(f, t0, dur, vol) {
    var c = A.ctx, parts = [[1, 1], [2.01, 0.42], [2.76, 0.28], [5.4, 0.1]];
    parts.forEach(function (pp) {
      var o = c.createOscillator(), g = c.createGain(), d = dur / Math.sqrt(pp[0]);
      o.type = 'sine'; o.frequency.setValueAtTime(f * pp[0], t0);
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol * pp[1], t0 + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g); g.connect(A._gain); o.start(t0); o.stop(t0 + d + 0.05);
    });
  }
  // cartoon spring "boing": pitch wobbles up and down and settles
  function boing(t0, dur, vol) {
    var c = A.ctx, o = c.createOscillator(), g = c.createGain(), n = 64, curve = new Float32Array(n);
    for (var i = 0; i < n; i++) { var u = i / (n - 1); curve[i] = 230 + 260 * u + Math.sin(u * 46) * 150 * (1 - u); }
    o.type = 'triangle'; o.frequency.setValueCurveAtTime(curve, t0, dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(A._gain); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  A.play = function (name) {
    var c = ctx(); if (!c || A.muted) return; var t = c.currentTime;
    switch (name) {
      case 'click': tone(660, t, 0.07, 'triangle', 0.25); break;
      case 'bomb': bell(1975, t, 0.42, 0.2); break;
      case 'boom': noise(t, 0.45, 0.6, 900); tone(140, t, 0.4, 'sine', 0.5, 50);
        [1047, 1319, 1568, 2093].forEach(function (f, i) { tone(f, t + 0.04 + i * 0.04, 0.25, 'triangle', 0.08); }); break;
      case 'pickup': [784, 988, 1175, 1568].forEach(function (f, i) { tone(f, t + i * 0.05, 0.15, 'square', 0.08); }); break;
      case 'shield': tone(1400, t, 0.3, 'triangle', 0.2, 700); break;
      case 'die': boing(t, 0.62, 0.3); [523, 440, 349].forEach(function (f, i) { tone(f, t + 0.5 + i * 0.1, 0.18, 'triangle', 0.12); }); break;
      case 'count': tone(880, t, 0.15, 'square', 0.12); break;
      case 'go': tone(1320, t, 0.3, 'square', 0.14); break;
      case 'win': [523, 659, 784, 1047, 784, 1047].forEach(function (f, i) { tone(f, t + i * 0.12, 0.25, 'triangle', 0.25); }); break;
      case 'lose': [392, 370, 349, 330].forEach(function (f, i) { tone(f, t + i * 0.18, 0.3, 'sine', 0.25); }); break;
      case 'bump': tone(120, t, 0.06, 'sine', 0.15); break;
      case 'kick': noise(t, 0.09, 0.35, 2600); tone(420, t, 0.14, 'triangle', 0.28, 190); break;
      case 'chat': tone(1175, t, 0.07, 'sine', 0.12); tone(1568, t + 0.07, 0.1, 'sine', 0.1); break;
      case 'emo': tone(880, t, 0.08, 'triangle', 0.14, 1400); break;
    }
  };
  var MEL = [72, 76, 79, 76, 74, 77, 81, 77, 72, 76, 79, 84, 83, 79, 74, 0, 69, 72, 76, 72, 71, 74, 79, 74, 72, 76, 79, 76, 72, 0, 0, 0];
  var BASS = [48, 48, 53, 53, 45, 45, 55, 55];
  A.music = function (on) {
    A.musicOn = on;
    if (A._musicTimer) { clearInterval(A._musicTimer); A._musicTimer = null; }
    if (!on) return;
    var c = ctx(); if (!c) return;
    var step = 0, beat = 0.22, next = c.currentTime + 0.1;
    function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
    A._musicTimer = setInterval(function () {
      while (next < c.currentTime + 0.5) {
        var m = MEL[step % MEL.length]; if (m) tone(mtof(m), next, beat * 0.9, 'triangle', 0.09, 0, A._mgain);
        if (step % 4 === 0) tone(mtof(BASS[(step / 4) % BASS.length]), next, beat * 3.5, 'sine', 0.12, 0, A._mgain);
        next += beat; step++;
      }
    }, 120);
  };
  A.unlock = function () { ctx(); };
  root.PWAudio = A;
})(this);
