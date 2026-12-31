/*
 * The setup page on the web site: main/web/index.html, the very page the board serves, with this in front of it
 * (tools/build_site.cjs). It talks to the board through ../../flow/link.js. There is a copy per firmware version,
 * setup/<version>/, and a board of another version is sent on to its own.
 */
'use strict';
window.KMWeb = (() => {
  const HERE = (/\/setup\/(\d+(?:\.\d+){1,3})\//.exec(location.pathname) || [])[1] || '';
  const $ = id => document.getElementById(id), up = p => new URL('../../' + p, location.href).href;
  let L = null, go = null, busy = false, leaving = false;

  /* the page for this version: true = it is on its way there */
  function moved(ver) {
    if (leaving) return true;
    if (!HERE || !ver || ver === HERE) return false;
    leaving = true;
    fetch(up('setup/versions.json'), {cache: 'no-store'}).then(r => r.json()).then(list => {
      location.replace(list.includes(ver) ? up('setup/' + ver + '/') + location.hash : up('update/'));      // no page for it here: a newer firmware has one
    }).catch(() => { leaving = false; });
    return true;
  }
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
  const T = {
    kind: 'web', moved,
    dead: () => !L || L.dead,
    status: async () => { if (!L || L.dead) throw new Error('gone'); const s = await L.line('fw a a=status', 3000); if (!s.fw) throw new Error(s.err || 'status'); return s; },
    cmd: q => L ? L.line('fw a ' + q, 3000) : Promise.reject(new Error('gone')),
    async text(str, now, kr, to) {
      const u8 = new TextEncoder().encode(str);
      for (let at = 0; at === 0 || at < u8.length; at += 1500) {
        const r = await L.line('fw t ' + at + ' ' + [...u8.subarray(at, at + 1500)].map(b => b.toString(16).padStart(2, '0')).join(''), 3000);
        if (!r.ok) return r;
      }
      return L.line('fw t = ' + (kr ? 1 : 0) + ' ' + to + ' ' + (now == null ? -2 : now), 3000);
    },
    async fw(blob, onPct) {
      const u8 = new Uint8Array(await blob.arrayBuffer()), v = await L.line('fw v', 2000);
      let r = await L.line('fw b ' + u8.length, 5000);
      for (let at = 0; r.ok && at < u8.length;) {
        r = await L.line('fw d ' + at + ' ' + b64(u8.subarray(at, at + v.max)), 8000);
        if (r.ok && !(r.at > at)) return {ok: false, err: 'seq'};
        if (r.ok) { at = r.at; onPct(Math.round(at / u8.length * 100)); }
      }
      return r.ok ? L.line('fw e', 20000) : r;
    },
    async reopen() {
      if (busy || (L && !L.dead)) return false;
      busy = true;
      try { if (L) await L.close(); L = await KMLink.open(false); return !!L; } catch (e) { return false; } finally { busy = false; }
    }
  };
  async function connect(pick) {
    if (busy) return;
    busy = true;
    const say = t => { $('serialMsg').innerHTML = t || '&nbsp;'; };
    try {
      const l = await KMLink.open(pick);
      if (!l) { if (pick) say(''); return; }
      if (!l.ask) { await l.close(); say('이 보드는 먼저 <a href="' + up('update/') + '">업데이트</a>해야 여기서 설정할 수 있어요'); return; }
      L = l;
      if (moved(l.v.fw)) return;
      $('connect').classList.add('hidden');
      const g = go; go = null;
      if (g) g(T);
    } catch (e) {
      if (pick) say(e.name === 'NotFoundError' ? '목록에서 KM Bridge를 골라 주세요' : '보드를 열지 못했어요. 이 보드를 쓰는 다른 화면을 닫고 다시 해 보세요');
    } finally { busy = false; }
  }
  function start(cb) {
    go = cb;
    $('connect').classList.remove('hidden');
    $('connectArt').innerHTML = usbArt();
    if (!KMLink.how) {
      $('serialMsg').textContent = '갤럭시 폰이나 컴퓨터의 Chrome에서 열어 주세요';
      $('btnSerial').classList.add('hidden');
      return;
    }
    $('btnSerial').textContent = '보드 연결';
    $('btnSerial').onclick = () => connect(true);
    KMLink.watch('disconnect', e => { if (L && (!e.device || e.device === L.dev)) L.dead = true; });
    KMLink.watch('connect', () => setTimeout(() => { if (go) connect(false); }, 400));
    addEventListener('pagehide', () => { if (L) L.close(); });
    connect(false);
  }
  return {start, moved};
})();
