/*
 * Asking the person to let this web page use the board (main/flow.h, "k new"): four digits typed on the
 * keyboard that is connected to the board say yes, or one press of its button (a case may cover that and the LED). Used by link.js, on pages from the
 * internet only. It draws over whatever page it is on and shares no style with it.
 */
'use strict';
window.KMGate = (() => {
  const CSS = `:host{all:initial}
.bg{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(10,12,18,.62);font:400 15px/1.5 system-ui,-apple-system,"Segoe UI","Malgun Gothic","Apple SD Gothic Neo",sans-serif;word-break:keep-all;color-scheme:light dark}
.c{--bg:#fff;--t:#14161c;--s:#666d7a;--l:#e4e7ed;--p:#f3f5f8;background:var(--bg);color:var(--t);width:min(400px,100%);max-height:100%;overflow:auto;box-sizing:border-box;border-radius:24px;padding:20px 20px 14px;text-align:center;box-shadow:0 18px 60px rgba(0,0,0,.35)}
@media(prefers-color-scheme:dark){.c{--bg:#191c22;--t:#f2f3f6;--s:#9ba2b0;--l:#2d323b;--p:#22262e}}
h2{font-size:19px;line-height:1.35;margin:6px 0 2px;letter-spacing:-.01em}p{margin:0;color:var(--s);font-size:13.5px}
svg.b{display:block;width:190px;height:96px;margin:0 auto}
.k{animation:k 1.4s ease-in-out infinite}@keyframes k{50%{fill:#8fb2ff}}
.hint{color:#c2410c}@media(prefers-color-scheme:dark){.hint{color:#ffa268}}
.or{display:flex;align-items:center;gap:10px;margin:14px 0 10px;color:var(--s);font-size:12.5px}.or:before,.or:after{content:"";flex:1;height:1px;background:var(--l)}
.d{display:flex;justify-content:center;gap:8px;margin-top:8px}.d i{width:40px;height:44px;display:grid;place-items:center;font-size:28px;font-weight:750;font-style:normal;line-height:1;border-bottom:3px solid var(--l)}.d i.ok{border-color:#1fae6a;color:#12945a}
.can{display:grid;grid-template-columns:auto 1fr;gap:3px 9px;text-align:left;margin:16px 0 4px;padding:11px 14px;border-radius:14px;background:var(--p);font-size:13px;color:var(--t)}.can b{font-weight:700}.y{color:#12945a}.n{color:#d8443f}
button{font-family:inherit;font-size:15px;font-weight:600;border:0;background:none;color:var(--s);padding:14px 20px;min-height:44px;cursor:pointer;border-radius:12px}button.go{background:#2d6bff;color:#fff;width:100%;margin-top:14px}button:focus-visible{outline:3px solid #2d6bff}
.done{width:64px;height:64px;margin:22px auto 12px;border-radius:50%;background:#1fae6a;display:grid;place-items:center}.done svg{width:36px;height:36px;fill:none;stroke:#fff;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
@media(max-height:430px){.c{width:min(640px,100%);display:grid;grid-template-columns:200px 1fr;column-gap:16px;padding:12px 16px 6px}.c>*{grid-column:2}.c>svg.b{grid-column:1;grid-row:1/span 4;align-self:center}.or{margin:8px 0 6px}.can{margin:8px 0 0;padding:7px 12px}.d i{height:38px}button{padding:8px;min-height:40px}}
@media(prefers-reduced-motion:reduce){.k{animation:none}}`;
  // a keyboard, its row of digits lit
  const cap = (x, y, w, c) => '<rect ' + (c ? 'class="k" ' : '') + 'x="' + x + '" y="' + y + '" width="' + w + '" height="13" rx="3.500" fill="' + (c || '#4b5265') + '"/>';
  const row = (x, y, n, c) => [...Array(n)].map((_, i) => cap(x + i * 16, y, 13, c)).join('');
  const ART = '<svg class="b" viewBox="0 0 190 96" fill="none"><rect x="8" y="8" width="174" height="80" rx="11" fill="#2b3040"/>' + row(17, 17, 10, '#2d6bff') + row(23, 33, 9) + row(29, 49, 8) + cap(17, 65, 21) + cap(41, 65, 101) + cap(145, 65, 28) + '</svg>';
  const esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c])), sleep = ms => new Promise(r => setTimeout(r, ms));

  /* resolves with {key, s}, or null when the person changed their mind */
  async function ask(L, all) {
    const host = document.createElement('div'), root = host.attachShadow({mode: 'open'});
    host.id = 'kmgate';
    root.innerHTML = '<style>' + CSS + '</style><div class="bg"><div class="c" role="dialog" aria-modal="true" aria-live="polite"></div></div>';
    const c = root.querySelector('.c'), nonce = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
    const btn = L.v && L.v.board === 'zero' ? 'B' : 'BOOT';
    let quit = false, again = null;
    const stop = () => { quit = true; if (again) again(); };
    const onKey = e => {
      if (e.key === 'Escape') stop();
      const p = c.querySelector('p.on');               // the board keeps these digits to itself: one that gets here is from another keyboard
      if (p && /^[0-9]$/.test(e.key)) { p.className = 'on hint'; p.textContent = '이 키보드는 보드에 연결된 키보드가 아니에요'; }
    };
    addEventListener('keydown', onKey);
    try {
      while (!quit) {
        const r = await L.line('fw k new ' + nonce + (all ? ' all' : ''));
        if (!r.ok) throw new Error('new');
        if ((await L.line('fw k')).done) { const k = await L.line('fw k get ' + nonce); if (k.ok) return k; }      // a new board, with nothing on it yet, says yes by itself
        if (!host.isConnected) (document.fullscreenElement || document.body).appendChild(host);
        c.innerHTML = ART + '<h2>키보드로 이 숫자를 치세요</h2><p class="on">보드에 연결된 키보드로 · 처음 한 번만</p>'
          + '<div class="d">' + [...r.code].map(d => '<i>' + esc(d) + '</i>').join('') + '</div>'
          + '<div class="or">또는 보드의 ' + btn + ' 버튼 한 번</div>'
          + '<div class="can"><b class="y">✓</b><span>' + (all ? '이 컴퓨터에서 보드의 모든 설정을 바꿔요' : '<b>' + esc(location.host) + '</b>에서 설정과 재미있는 기능을 써요</span><b class="n">✕</b><span>PIN과 Wi-Fi 비밀번호는 볼 수 없어요') + '</span></div><button>취소</button>';
        c.querySelector('button').onclick = stop;
        for (;;) {
          await sleep(150);
          if (quit) break;
          const s = await L.line('fw k');
          c.querySelectorAll('.d i').forEach((e, i) => e.classList.toggle('ok', s.done || i < s.n));
          if (s.done) {
            const k = await L.line('fw k get ' + nonce);
            if (!k.ok) break;
            c.innerHTML = '<div class="done"><svg viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg></div><h2>연결됐어요</h2><p>다음부터는 바로 열려요</p><div style="height:22px"></div>';
            await sleep(900);
            return k;
          }
          if (!s.wait) break;
        }
        if (quit) break;
        c.innerHTML = ART + '<h2>시간이 지났어요</h2><p>키보드도 버튼도 쓸 수 없으면<br>보드가 여는 화면(192.168.7.1)에서 설정하세요</p><button class="go">다시 하기</button><button>취소</button>';
        const [go, no] = c.querySelectorAll('button');
        await new Promise(ok => { again = ok; go.onclick = ok; no.onclick = stop; });
        again = null;
      }
      await L.line('fw k stop').catch(() => {});
      return null;
    } finally { removeEventListener('keydown', onKey); host.remove(); }
  }
  return {ask};
})();
