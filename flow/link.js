/*
 * The board at the end of the USB cable, for the "flow" page (main/flow.h on the board).
 *   - Android Chrome: WebUSB. Requests go to the device itself, no interface is claimed, so the
 *     phone's own drivers (network, serial) are not in the way.
 *   - Chrome / Edge on a computer: Web Serial, the same questions as text lines.
 *   - The page as the board itself serves it (192.168.7.1/flow, tools/pack_web.py): a WebSocket back to the board.
 *     No internet and no permission needed.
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
    L.line = (text, ms = 1500) => turn(async () => {
      id = id % 65000 + 1;
      const o = await dev.controlTransferOut(setup(0x4B, id), enc.encode(text));
      if (o.status !== 'ok') { const e = new Error('refused'); e.old = true; throw e; }
      for (const until = Date.now() + ms; Date.now() < until; await sleep(2)) {
        const a = await dev.controlTransferIn(setup(0x4C, id), 255);
        if (a.status !== 'ok') throw new Error('answer ' + a.status);
        if (a.data && a.data.byteLength > 1 && a.data.getUint8(0) === 1)
          return JSON.parse(dec.decode(new Uint8Array(a.data.buffer, a.data.byteOffset + 1, a.data.byteLength - 1)).trim());
      }
      throw new Error('no answer');
    });
    L.feed = (from, hide) => turn(async () => {
      const a = await dev.controlTransferIn(setup(hide ? 0x4E : 0x4D, from), 255);
      if (a.status !== 'ok') throw new Error('feed ' + a.status);
      return new Uint8Array(a.data.buffer, a.data.byteOffset, a.data.byteLength);
    });
    return L;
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
      waiter = j => { clearTimeout(t); j ? ok(j) : no(new Error('gone')); };
      writer.write(enc.encode(text + '\n')).catch(e => { clearTimeout(t); waiter = null; no(e); });
    }));
    L.feed = async (from, hide) => {
      const r = await L.line('fw f ' + from + ' ' + (hide ? 1 : 0));
      if (!r.ok) throw new Error('feed');
      const u = new Uint8Array(r.h.length / 2);
      for (let i = 0; i < u.length; i++) u[i] = parseInt(r.h.substr(2 * i, 2), 16);
      return u;
    };
    return L;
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
      return dev ? usb(dev).catch(async e => { try { await dev.close(); } catch (e2) {} throw e; }) : null;
    }
    if (how === 'serial') {
      const port = pick ? await navigator.serial.requestPort({filters: [{usbVendorId: VID}]})
        : (await navigator.serial.getPorts()).find(p => p.getInfo().usbVendorId === VID);
      return port ? com(port) : null;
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
