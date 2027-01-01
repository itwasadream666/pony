/* Pony Wood Online — room chat with smileys: lobby (before the game), game and results. */
(function (root) {
  'use strict';
  // quick emotes: shown above the pony / on the lobby card (keys 1–8); the server only relays the index
  var EMOTES = ['😀', '😂', '😍', '😎', '😮', '😢', '😡', '👍'];
  var EMOJI = ('😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😛 😜 🤪 😎 🤩 🥳 😏 😒 😞 😢 😭 😤 😠 😡 ' +
    '🤯 😱 😨 🤔 🤗 🤭 🙄 😴 🥺 😈 👍 👎 👏 🙌 🙏 💪 ✌️ 🤞 👋 🤝 ❤️ 🧡 💛 💚 💙 💜 💖 💔 ✨ ⭐ ' +
    '🌟 🔥 💥 💣 🌸 🌼 🌺 🌈 ☀️ 🦄 🐴 🎉 🎈 🍀 🍭 🍰 🏆 👑 🎀 🙈').split(' ');
  var COLORS = ['pink', 'blue', 'yellow', 'mint'];
  var MAX_LEN = 140, MAX_DOM = 80, FADE_MS = 9000;

  function Chat(opts) {
    var self = this, $ = function (id) { return document.getElementById(id); };
    this.o = opts; this.mode = ''; this.me = 0;
    this.el = $('chat'); this.log = $('chat-log'); this.form = $('chat-form'); this.input = $('chat-input');
    this.picker = $('chat-picker'); this.quick = $('chat-quick');
    this.input.maxLength = MAX_LEN;
    // smiley picker: quick emotes (above the pony) + emoji to insert into the message
    function btn(parent, ch, title, fn) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = ch; if (title) b.title = title;
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); }); // keep the text cursor in the input
      b.addEventListener('click', function (e) { e.preventDefault(); fn(); });
      parent.appendChild(b); return b;
    }
    EMOTES.forEach(function (ch, i) {
      btn($('cp-quick'), ch, 'Над пони (клавиша ' + (i + 1) + ')', function () { self.o.emote(i); self.closePicker(); });
      btn(self.quick, ch, 'Смайлик над пони — клавиша ' + (i + 1), function () { self.o.emote(i); });
    });
    EMOJI.forEach(function (ch) { btn($('cp-all'), ch, '', function () { self.insert(ch); }); });
    $('chat-smile').addEventListener('pointerdown', function (e) { e.preventDefault(); });
    $('chat-smile').addEventListener('click', function () { self.togglePicker(); });
    this.form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = self.input.value.replace(/\s+/g, ' ').trim();
      if (text) { self.o.send(Array.from(text).slice(0, MAX_LEN).join('')); self.input.value = ''; } // never split an emoji
      if (self.mode === 'game' || !text) self.blur();
    });
    this.input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (self.pickerOpen()) self.closePicker(); else self.blur(); }
    });
    this.input.addEventListener('focus', function () { self.el.classList.add('open'); self.scroll(); if (self.o.onFocus) self.o.onFocus(); });
    this.input.addEventListener('blur', function () { self.el.classList.remove('open'); });
    document.addEventListener('pointerdown', function (e) { if (self.pickerOpen() && !self.el.contains(e.target)) self.closePicker(); });
    setInterval(function () { self.fade(); }, 500);
  }
  var P = Chat.prototype;

  /* '' (hidden) | 'lobby' | 'game' | 'result' */
  P.setMode = function (mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.el.className = 'chat' + (mode ? ' mode-' + mode : '');
    this.el.hidden = !mode;
    if (!mode || mode === 'game') { this.closePicker(); if (document.activeElement === this.input) this.input.blur(); }
    this.fade(); this.scroll();
  };
  P.isTyping = function () { return document.activeElement === this.input; };
  P.focus = function () { if (this.mode) this.input.focus(); };
  P.blur = function () { this.closePicker(); this.input.blur(); };
  P.pickerOpen = function () { return !this.picker.hidden; };
  P.togglePicker = function () { this.picker.hidden = !this.picker.hidden; };
  P.closePicker = function () { this.picker.hidden = true; };
  P.insert = function (ch) {
    var i = this.input, s = i.selectionStart == null ? i.value.length : i.selectionStart, e = i.selectionEnd == null ? s : i.selectionEnd;
    var v = i.value.slice(0, s) + ch + i.value.slice(e);
    if (v.length > MAX_LEN) return; // same unit as the input's maxlength (UTF-16), never more than the server's 140 characters
    i.value = v; i.focus(); var c = s + ch.length; try { i.setSelectionRange(c, c); } catch (err) {}
  };
  P.clear = function () { this.log.textContent = ''; };
  P.scroll = function () { this.log.scrollTop = this.log.scrollHeight; };
  P.fade = function () {
    var now = Date.now(), ms = this.log.children;
    for (var i = 0; i < ms.length; i++) if (!ms[i].classList.contains('old') && now - ms[i]._t > FADE_MS) ms[i].classList.add('old');
  };
  P._line = function (cls, nick, slot, text, ts) {
    var d = document.createElement('div'); d.className = 'msg ' + cls; d._t = Date.now();
    if (ts) { var dt = new Date(ts * 1000); d.title = ('0' + dt.getHours()).slice(-2) + ':' + ('0' + dt.getMinutes()).slice(-2); }
    if (nick !== null) {
      var b = document.createElement('b'); b.className = 'nk c-' + (COLORS[slot] || 'sys'); b.textContent = nick + ':';
      d.appendChild(b); d.appendChild(document.createTextNode(' '));
    }
    var s = document.createElement('span'); s.textContent = text; d.appendChild(s); // textContent: never HTML
    var stick = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 40;
    this.log.appendChild(d);
    while (this.log.children.length > MAX_DOM) this.log.removeChild(this.log.firstChild);
    if (stick) this.scroll();
    return d;
  };
  /* message from the server: {id, nick, slot, text, ts} or a system line {id:0, sys:1, text} */
  P.add = function (m, me) {
    if (m.sys) return this._line('sys', null, -1, m.text, m.ts);
    return this._line(m.id === me ? 'mine' : '', m.nick, m.slot, m.text, m.ts);
  };
  P.history = function (list, me) {
    this.clear();
    var self = this; (list || []).forEach(function (m) { var d = self.add(m, me); d._t = 0; d.classList.add('old'); });
    this.scroll();
  };
  P.addEmote = function (nick, slot, e) { if (EMOTES[e]) this._line('emo', nick, slot, EMOTES[e]); };

  Chat.EMOTES = EMOTES; Chat.EMOJI = EMOJI; Chat.MAX_LEN = MAX_LEN;
  root.PWChat = Chat;
})(this);
