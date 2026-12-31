/*
 * The board at the end of the USB cable, for the "flow" page (main/flow.h on the board).
 *   - Android Chrome: WebUSB. Requests go to the device itself, no interface is claimed, so the
 *     phone's own drivers (network, serial) are not in the way.
 *   - Chrome / Edge on a computer: Web Serial, the same questions as text lines.
 *   - The page as the board itself serves it (192.168.7.1/flow, tools/pack_web.py): a WebSocket back to the board.
 *     No internet and no permission needed.
 * From 1.5.0 the board lets a web page in only after a press of its button (gate.js draws that); the page keeps a key to
 * come back with, and what it asks for carries the number it got that time (main/flow.h).
 * What comes back stays in this page: its security policy (connect-src 'none', on the board only the board) lets it send nothing.
 */
'use strict';
window.KMLink = (() => {
  const VID = 0x303A, KEY = 0x4D4B;
  const android = /Android/i.test(navigator.userAgent);
  const how = document.documentElement.dataset.board ? 'net' : android && navigator.usb ? 'usb' : navigator.serial ? 'serial' : navigator.usb ? 'usb' : '';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const enc = new TextEncoder(), dec = new TextDecoder();

  /* one question at a time, whoever asks */
  function serial1() {
    let last = Promise.resolve();
    return fn => { const p = last.then(fn, fn); last = p.catch(() => {}); return p; };
  }

  async function usb(dev) {
    try { await dev.open(); } catch (e) { await sleep(700); await dev.open(); }
    const setup = (request, value) => ({requestType: 'vendor', recipient: 'device', request, value, index: KEY});
    const turn = serial1();
    let id = Math.floor(Math.random() * 60000);
    const L = {kind: 'usb', dead: false, dev, close: () => { L.dead = true; return dev.close().catch(() => {}); }};
    const get = async (request, value, index, n) => {
      const a = await dev.controlTransferIn({requestType: 'vendor', recipient: 'device', request, value, index}, n);
      if (a.status !== 'ok') { if (L.ask) L.dead = true; throw new Error(request + ' ' + a.status); }      // the number counts no more
      return new Uint8Array(a.data.buffer, a.data.byteOffset, a.data.byteLength);
    };
    L.line = (text, ms = 1500) => turn(async () => {
      text = L.sign(text); id = id % 65000 + 1;
      const o = await dev.controlTransferOut(setup(0x4B, id), enc.encode(text));
      if (o.status !== 'ok') { const e = new Error('refused'); e.old = true; throw e; }
      for (const until = Date.now() + ms; Date.now() < until; await sleep(2)) {
        const a = await dev.controlTransferIn(setup(0x4C, id), 255);
        if (a.status !== 'ok') throw new Error('answer ' + a.status);
        if (!a.data || a.data.byteLength < 2 || a.data.getUint8(0) !== 1) continue;
        const j = JSON.parse(dec.decode(new Uint8Array(a.data.buffer, a.data.byteOffset + 1, a.data.byteLength - 1)).trim());
        if (!j.long) return L.told(j);
        const all = new Uint8Array(j.long);
        for (let at = 0; at < all.length;) { const part = await get(0x4F, at, L.num, Math.min(2048, all.length - at)); if (!part.length) throw new Error('short'); all.set(part, at); at += part.length; }
        return JSON.parse(dec.decode(all));
      }
      throw new Error('no answer');
    });
    L.feed = (from, hide) => turn(() => L.ask ? get(hide ? 0x51 : 0x50, from, L.num, 255) : get(hide ? 0x4E : 0x4D, from, KEY, 255));
    return signed(L);
  }

  async function com(port) {
    await port.open({baudRate: 115200});
    try { await port.setSignals({dataTerminalReady: true}); } catch (e) {}
    const writer = port.writable.getWriter(), reader = port.readable.getReader(), turn = serial1();
    const L = {kind: 'serial', dead: false, port};
    let buf = '', waiter = null;
    L.close = async () => {
      L.dead = true;
      try { await reader.cancel(); } catch (e) {}
      try { reader.releaseLock(); } catch (e) {}
      try { writer.releaseLock(); await port.close(); } catch (e) {}
    };
    (async () => {
      const td = new TextDecoder();
      try {
        for (;;) {
          const {value, done} = await reader.read();
          if (done) break;
          buf += td.decode(value, {stream: true});
          for (let i; (i = buf.indexOf('\n')) >= 0;) {
            const line = buf.slice(0, i), at = line.indexOf('@@');
            buf = buf.slice(i + 1);
            if (at < 0 || !waiter) continue;        // the board's own log lines come along here
            let j = null;
            try { j = JSON.parse(line.slice(at + 2)); } catch (e) { continue; }
            const w = waiter; waiter = null; w(j);
          }
        }
      } catch (e) { /* unplugged */ }
      L.dead = true;
      if (waiter) waiter(null);
    })();
    L.line = (text, ms = 1500) => turn(() => new Promise((ok, no) => {
      if (L.dead) return no(new Error('gone'));
      const t = setTimeout(() => { waiter = null; no(new Error('no answer')); }, ms);
      waiter = j => { clearTimeout(t); j ? ok(L.told(j)) : no(new Error('gone')); };
      writer.write(enc.encode(L.sign(text) + '\n')).catch(e => { clearTimeout(t); waiter = null; no(e); });
    }));
    L.feed = async (from, hide) => {
      const r = await L.line('fw f ' + from + ' ' + (hide ? 1 : 0));
      if (!r.ok) throw new Error('feed');
      const u = new Uint8Array(r.h.length / 2);
      for (let i = 0; i < u.length; i++) u[i] = parseInt(r.h.substr(2 * i, 2), 16);
      return u;
    };
    return signed(L);
  }

  /* a board from 1.5.0: every line carries the number, except asking to be let in and sending a firmware */
  function signed(L) {
    L.ask = false; L.num = 0;
    L.sign = t => L.num && !/^fw ([vbex]\b|d \d+ )/.test(t) ? 'fw @' + L.num.toString(16).padStart(4, '0') + t.slice(2) : t;
    L.told = j => { if (L.num && j.ok === false && j.err === 'key') L.dead = true; return j; };       // unplugged meanwhile, or forgotten: open again
    return L;
  }
  const KEYS = 'flow.keys';
  const keys = () => { try { return JSON.parse(localStorage.getItem(KEYS)) || []; } catch (e) { return []; } };
  async function enter(L, pick) {
    let v = null;
    for (let k = 0; k < 2 && !v; k++) v = await L.line('fw v', 2000).catch(e => { if (e.old) return {}; if (k) throw e; return null; });
    L.v = v;
    if (!v.ask) return L;                                     // before 1.5.0: whoever is on the cable is in
    L.ask = true;
    const take = r => { L.num = parseInt(r.s, 16); return L; };
    for (const k of keys()) { const r = await L.line('fw k ' + k); if (r.ok && r.s) return take(r); }
    if (pick && window.KMGate) {
      const r = await KMGate.ask(L);
      if (r && r.key) {
        try { localStorage.setItem(KEYS, JSON.stringify([r.key].concat(keys()).slice(0, 4))); } catch (e) {}
        return take(r);
      }
    }
    await L.close();
    return null;
  }

  function net() {
    return new Promise((ok, no) => {
      const ws = new WebSocket('ws://' + location.host + '/flow/ws'), turn = serial1();
      const L = {kind: 'net', dead: false, close: () => { L.dead = true; try { ws.close(); } catch (e) {} }};
      let waiter = null;
      const end = () => { L.dead = true; no(new Error('gone')); if (waiter) waiter(null); };
      const slow = setTimeout(() => { L.close(); end(); }, 4000);
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => { clearTimeout(slow); ok(L); };
      ws.onclose = ws.onerror = () => { clearTimeout(slow); end(); };
      ws.onmessage = e => { const w = waiter; waiter = null; if (w) w(e.data); };
      const ask = (text, ms) => turn(() => new Promise((yes, no2) => {
        if (L.dead) return no2(new Error('gone'));
        /* an answer that comes too late would be taken for the next one: start over */
        const t = setTimeout(() => { waiter = null; L.close(); no2(new Error('no answer')); }, ms);
        waiter = d => { clearTimeout(t); d === null ? no2(new Error('gone')) : yes(d); };
        ws.send(text);
      }));
      L.line = (text, ms = 3000) => ask(text.replace(/^fw /, ''), ms).then(JSON.parse);
      L.feed = (from, hide) => ask('f ' + from + ' ' + (hide ? 1 : 0), 3000).then(d => new Uint8Array(d));
    });
  }

  /* pick: ask the person (needs their tap). Otherwise only a board that was allowed before; null = none there */
  async function open(pick) {
    if (how === 'net') return net();
    if (how === 'usb') {
      const dev = pick ? await navigator.usb.requestDevice({filters: [{vendorId: VID}]})
        : (await navigator.usb.getDevices()).find(d => d.vendorId === VID);
      return dev ? usb(dev).then(L => enter(L, pick).catch(async e => { await L.close(); throw e; })).catch(async e => { try { await dev.close(); } catch (e2) {} throw e; }) : null;
    }
    if (how === 'serial') {
      const port = pick ? await navigator.serial.requestPort({filters: [{usbVendorId: VID}]})
        : (await navigator.serial.getPorts()).find(p => p.getInfo().usbVendorId === VID);
      return port ? com(port).then(L => enter(L, pick).catch(async e => { await L.close(); throw e; })) : null;
    }
    return null;
  }

  /* entries of one answer: {what, slot, key, mods, lang, hidden} */
  function parse(u) {
    if (u.length < 8 || u[0] !== 1 || u.length < 8 + 4 * u[6]) return null;
    const list = [];
    for (let i = 0; i < u[6]; i++) {
      const o = 8 + 4 * i;
      list.push({what: u[o] >> 4, slot: u[o] & 15, key: u[o + 1], mods: u[o + 2], lang: u[o + 3] & 3, hidden: !!(u[o + 3] & 4)});
    }
    const m = 8 + 4 * u[6], mouse = u[1] & 8 && u.length >= m + 6 ? {x: u[m] | u[m + 1] << 8, y: u[m + 2] | u[m + 3] << 8, w: u[m + 4], b: u[m + 5]} : null;
    return {mouse, open: !!(u[1] & 1), wait: !!(u[1] & 2), down: !!(u[1] & 4), active: u[2], digits: u[3], next: u[4] | u[5] << 8, list};
  }

  const watch = (on, fn) => {
    if (how === 'net') { if (on === 'connect') setInterval(fn, 2000); return; }       // nothing tells: try again and again
    const h = how === 'usb' ? navigator.usb : how === 'serial' ? navigator.serial : null; if (h) h.addEventListener(on, fn); };
  return {how, android, open, parse, watch, sleep};
})();
