/*
 * The closed box a page made by somebody else runs in: a frame of its own origin ("sandbox", scripts only) that has no
 * internet, no USB, no other window and no storage. All it can do is ask the page around it (index.html), which gives
 * it only what the person said yes to. Also used by tools/check_app.cjs, to check a page before it is taken up.
 */
'use strict';
(function (out) {
  const BADTAG = 'iframe|frame|frameset|object|embed|fencedframe|portal|link|base';

  /* Runs first in the box. The frame's policy stops requests; what it does not stop is WebRTC, name look-ups through
   * <link>, and a frame in the frame that would have both again. So those are taken away, in every way to make one. */
  function guard() {
    const no = () => { throw new TypeError('not allowed here'); }, gone = (o, k) => { try { Object.defineProperty(o, k, {value: undefined, writable: false, configurable: false}); } catch (e) {} };
    ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCIceTransport', 'RTCDtlsTransport'].forEach(k => gone(window, k));
    const BAD = /^(?:.*:)?(iframe|frame|frameset|object|embed|fencedframe|portal|link|script|base|meta)$/i,
      TAG = /<[/\s]*(?:[^\s<>/]*:)?(iframe|frame|frameset|object|embed|fencedframe|portal|link|script|base|meta)/i, D = Document.prototype;
    const test = RegExp.prototype.test, run = Reflect.apply, is = (re, s) => run(test, re, [s]);
    [['createElement', 0], ['createElementNS', 1]].forEach(([k, at]) => {
      const old = D[k], f = function (a, b, c) { if (at) b = String(b); else a = String(a); if (is(BAD, at ? b : a)) no(); return at ? run(old, this, [a, b, c]) : run(old, this, [a, b]); };
      Object.defineProperty(D, k, {value: f, writable: false, configurable: false});
    });
    if (!window.trustedTypes) no();
    const SRC = /srcdoc/i;
    trustedTypes.createPolicy('default', {createHTML: (s, t, sink) => is(SRC, sink || '') || is(TAG, s) ? no() : s, createScript: no, createScriptURL: no});
  }

  /* window.KM: what the page in the box can use (site/make shows it to people) */
  function kit() {
    const on = {}, wait = {}, post = m => parent.postMessage(Object.assign({km: 1}, m), '*');
    let id = 0, go;
    const files = {}, urls = {};
    const tell = (k, e) => (on[k] || []).forEach(f => { try { f(e); } catch (x) { console.error(x); post({a: 'error', text: String(x && x.message || x)}); } });
    const call = (a, v) => new Promise((ok, bad) => { wait[++id] = [ok, bad]; post({a, id, v}); });
    const KM = window.KM = {
      ready: new Promise(r => { go = r; }), board: false, can: {}, devices: [], active: -1, saved: null,
      on(k, f) { (on[k] = on[k] || []).push(f); return KM; },
      save(v) { KM.saved = v; return call('save', JSON.stringify(v)); },
      bytes: n => files[n] && files[n].data.slice(0),
      file(n) { return files[n] ? urls[n] = urls[n] || URL.createObjectURL(new Blob([files[n].data], {type: files[n].type})) : ''; },
      switchTo: slot => call('switch', slot),
      draw: (lines, size) => call('draw', {lines, size}),
      stopDrawing: () => call('stop'),
      /* a picture to show off: canvas.toDataURL(). The person sees it first and sends or keeps it themselves */
      share: (picture, name) => call('share', {picture, name})
    };
    addEventListener('message', e => {
      const m = e.data;
      if (e.source !== parent || !m || m.km !== 1) return;
      if (m.a === 'init') { Object.assign(files, m.files); Object.assign(KM, m.state); go(KM); tell('ready', KM); }
      else if (m.a === 'state') { const was = KM.active; Object.assign(KM, m.state); tell('devices', KM.devices); if (was !== KM.active) tell('device', KM.devices.find(d => d.slot === KM.active) || null); }
      else if (m.a === 'ev') m.list.forEach(x => tell(x[0], x[1]));
      else if (m.a === 're' && wait[m.id]) { const w = wait[m.id]; delete wait[m.id]; m.err ? w[1](new Error(m.err)) : w[0](m.v); }
    });
    /* no board there: the keyboard and the mouse of this very page, to try it */
    const kind = c => c === 'Enter' || c === 'NumpadEnter' ? 'enter' : c === 'Backspace' ? 'back' : c === 'Space' ? 'space' : 'key';
    addEventListener('keydown', e => {
      if (KM.board || e.repeat) return;
      if (KM.can.taps || KM.can.keys) tell('tap', {kind: kind(e.code), slot: KM.active});
      if (KM.can.keys) tell('key', {code: e.code, char: e.key.length === 1 && e.key.charCodeAt(0) < 127 ? e.key : '', korean: false, jamo: '', hidden: false, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, win: e.metaKey, caps: e.getModifierState('CapsLock'), slot: KM.active});
    }, true);
    addEventListener('pointermove', e => { if (!KM.board && KM.can.mouse && (e.movementX || e.movementY)) tell('mouse', {dx: e.movementX, dy: e.movementY, wheel: 0, buttons: e.buttons}); }, true);
    addEventListener('pointerdown', e => { if (!KM.board && KM.can.mouse) tell('click', {button: [1, 3, 2][e.button] || e.button + 1, slot: KM.active}); }, true);
    addEventListener('error', e => post({a: 'error', text: String(e.message || 'error') + (e.lineno ? ' (' + e.lineno + ')' : '')}));
    addEventListener('DOMContentLoaded', () => post({a: 'hello'}));
  }

  const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data: blob:; connect-src blob: data:; form-action 'none'; base-uri 'none'; require-trusted-types-for 'script'; trusted-types default";
  const doc = html => '<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + CSP + '"><meta http-equiv="x-dns-prefetch-control" content="off">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><script>(' + guard + ')();(' + kit + ')();</' + 'script>' + html;

  /* what a page may ask for, and how the person is told (never on the list: PIN, settings, typing text, firmware) */
  const WANTS = {
    taps: ['키를 치는 때', '어떤 키인지는 몰라요'],
    keys: ['치는 글자 모두', '비밀번호를 치면 그것도 보여요', 1],
    mouse: ['마우스 움직임과 누름', '화면은 볼 수 없어요'],
    devices: ['기기 이름, 지금 쓰는 기기', ''],
    switch: ['쓰는 기기 바꾸기', ''],
    draw: ['PC 마우스로 그리기', '그릴 때마다 먼저 물어봐요', 1]
  };
  const EXT = {png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', json: 'application/json', txt: 'text/plain', glb: 'model/gltf-binary', bin: 'application/octet-stream', woff2: 'font/woff2'};
  const type = n => EXT[(/\.([a-z0-9]+)$/.exec(n) || [])[1]] || '', NAME = /^[\w-]+(\.[\w-]+)*$/;
  const str = (v, n) => typeof v === 'string' && v.trim() && v.length <= n;
  /* what is wrong with it, [] = nothing. files: {name: size} */
  function wrong(app, html, files) {
    const bad = [], say = t => bad.push(t);
    if (!app || typeof app !== 'object') return ['app.json을 읽을 수 없어요'];
    if (!str(app.name, 20)) say('name: 이름, 20자까지');
    if (!str(app.say, 40)) say('say: 한 줄 소개, 40자까지');
    if (!str(app.by, 30)) say('by: 만든 사람, 30자까지');
    if (!Array.isArray(app.wants) || app.wants.some(w => !Object.prototype.hasOwnProperty.call(WANTS, w))) say('wants: ' + Object.keys(WANTS).join(', ') + ' 가운데에서');
    const list = app.files === undefined ? [] : app.files;
    if (!Array.isArray(list) || list.some(f => typeof f !== 'string' || !NAME.test(f) || !type(f))) say('files: 그림·소리 파일 이름 목록');
    else { list.forEach(f => { if (files && !(f in files)) say(f + ' 파일이 없어요'); }); if (files && list.reduce((a, f) => a + (files[f] || 0), 0) > 20e6) say('파일은 모두 합쳐 20MB까지'); }
    if (app.art !== undefined && !(typeof app.art === 'string' && /\.(png|jpg|webp|svg)$/.test(app.art) && NAME.test(app.art) && (!files || app.art in files))) say('art: 대표 그림 파일 이름 (png, jpg, webp, svg)');
    if (typeof html !== 'string' || !html.trim()) say('app.html이 비어 있어요');
    else {
      if (html.length > 2e6) say('app.html은 2MB까지');
      const t = new RegExp('<[/\\s]*(' + BADTAG + ')\\b', 'i').exec(html); if (t) say('<' + t[1] + '>는 쓸 수 없어요');
      if (/<meta[^>]+http-equiv/i.test(html)) say('<meta http-equiv>는 쓸 수 없어요');
      if (/<script[^>]+src\s*=/i.test(html)) say('스크립트는 app.html 안에 넣어 주세요');
    }
    return bad;
  }
  /* not wrong, but somebody has to look at it before it is taken up */
  function odd(html) {
    return [[/RTC(Peer|Data|Ice)|webkitRTC/i, 'WebRTC'], [/https?:\/\/(?!www\.w3\.org\/)[^\s"'\`<]+/i, '인터넷 주소'], [/\b(eval|Function)\s*\(/, 'eval'], [/\batob\s*\(/, 'atob'], [/fromCharCode/, 'fromCharCode'], [/\\x[0-9a-f]{2}\\x|\\u00[0-7][0-9a-f]\\u00/i, '숨긴 글자'],
      [/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource|WebTransport)\b/, '인터넷 요청'], [/\b(parent|top|opener)\s*[.[]|postMessage/, '바깥 창'], [/\bon(message)\b|["']message["']/, 'message'], [/[^\n]{3000}/, '아주 긴 줄']]
      .filter(x => x[0].test(html)).map(x => x[1] + ': ' + x[0].exec(html)[0].slice(0, 60));
  }
  out.KMBox = {doc, WANTS, type, wrong, odd};
  if (typeof module !== 'undefined') module.exports = out.KMBox;
})(typeof window === 'undefined' ? {} : window);
