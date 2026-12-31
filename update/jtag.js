/*
 * The debug port (JTAG) that is built into the ESP32-S3, over WebUSB.
 *
 * A new board shows two things on its USB plug: a serial port and this. Many
 * phones keep every serial port to themselves (their cdc_acm driver), and then
 * a page cannot reach it; nobody claims the debug port, so a page can.
 *
 * Wire format: ESP32-S3 Technical Reference Manual, "USB Serial/JTAG Controller".
 * The OUT pipe takes 4-bit commands, high half first:
 *   0 cap tms tdi   one clock (cap: keep TDO)     1010  flush the kept bits
 *   11 r1 r0        repeat the last command (r << 2n) more times, n: repeats so far
 */
const CPU_IR = {pwrctl: 0x08, pwrstat: 0x09, nar: 0x1C, idcode: 0x1E}, BYPASS = 0x1F;
export const REG = {ocdid: 0x40, dcrclr: 0x42, dcrset: 0x43, dsr: 0x44, ddr: 0x45, ddrexec: 0x46, dir0exec: 0x47, dir0: 0x48};

export class Jtag {
  constructor(dev) { this.dev = dev; this.n = []; this.last = -1; this.count = 0; this.bits = 0; this.ir = -1; this.want = []; this.tms = 2; this.tdi = 1; }
  /* takes only the debug interface; throws when that is not possible */
  async open() {
    const d = this.dev;
    if (!d.opened) await d.open();
    if (!d.configuration) await d.selectConfiguration(1);
    const i = d.configuration.interfaces.find(x => x.alternates[0].interfaceClass === 255);
    if (!i) throw new Error('no debug interface');
    const ep = dir => i.alternates[0].endpoints.find(e => e.direction === dir && e.type === 'bulk').endpointNumber;
    this.itf = i.interfaceNumber; this.in = ep('in'); this.out = ep('out');
    await d.claimInterface(this.itf);
  }
  async close() { try { await this.dev.close(); } catch (e) {} }

  /* ---- clocks */
  put() {
    if (!this.count) return;
    this.n.push(this.last);
    for (let k = this.count - 1; k > 0; k >>= 2) this.n.push(12 | (k & 3));
    this.count = 0;
  }
  clk(tms, tdi, cap) {
    const c = (cap ? 4 : 0) | (tdi ? this.tdi : 0) | (tms ? this.tms : 0);
    if (c !== this.last || this.count === 1024) { this.put(); this.last = c; }
    this.count++;
    if (cap) this.bits++;
  }
  /* send what is queued; the kept bits come back as bytes, first bit lowest */
  run() {
    let t; const late = new Promise((ok, no) => { t = setTimeout(() => no(new Error('debug port: no answer')), 8000); });
    return Promise.race([this.run1(), late]).finally(() => clearTimeout(t));
  }
  async run1() {
    this.put(); this.last = -1;
    const need = Math.ceil(this.bits / 8);
    if (need) this.n.push(10);
    if (this.n.length & 1) this.n.push(10);
    const u = new Uint8Array(this.n.length / 2);
    for (let i = 0; i < u.length; i++) u[i] = this.n[2 * i] << 4 | this.n[2 * i + 1];
    this.n = []; this.bits = 0;
    const got = new Uint8Array(need);
    const read = async () => {
      for (let at = 0; at < need;) {
        const r = await this.dev.transferIn(this.in, 64);
        if (r.status !== 'ok') throw new Error('debug port in: ' + r.status);
        const b = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
        got.set(b.subarray(0, need - at), at); at += b.length;
      }
    };
    const rd = read(); rd.catch(() => {});
    for (let at = 0; at < u.length; at += 16384) {
      const r = await this.dev.transferOut(this.out, u.slice(at, at + 16384));
      if (r.status !== 'ok') throw new Error('debug port out: ' + r.status);
    }
    await rd;
    const want = this.want; this.want = [];
    return want.map(([bit, len]) => { let v = 0; for (let i = 0; i < len; i++) v += (got[bit + i >> 3] >> (bit + i & 7) & 1) * 2 ** i; return v; });
  }

  /* ---- the two cores are one chain: the first one's bits come out first, the second is kept in "bypass" (one bit) */
  reset() { for (let i = 0; i < 6; i++) this.clk(1, 0); this.clk(0, 0); this.ir = -1; }
  setIr(v) {
    if (this.ir === v) return;
    this.ir = v;
    this.clk(1, 0); this.clk(1, 0); this.clk(0, 0); this.clk(0, 0);
    for (let i = 0, x = v | BYPASS << 5; i < 10; i++) this.clk(i === 9, x >> i & 1);
    this.clk(1, 0); this.clk(0, 0);
  }
  /* len bits of v; read: they are an answer (run() returns them in order) */
  dr(len, v, read) {
    this.clk(1, 0); this.clk(0, 0); this.clk(0, 0);
    if (read) this.want.push([this.bits, len]);
    for (let i = 0; i < len; i++) this.clk(0, v >>> i & 1, read);
    this.clk(1, 0); this.clk(1, 0); this.clk(0, 0);
  }
  write(reg, v) { this.setIr(CPU_IR.nar); this.dr(8, reg << 1 | 1); this.dr(32, v); }
  read(reg) { this.setIr(CPU_IR.nar); this.dr(8, reg << 1); this.dr(32, 0, true); }
  power(v) { this.setIr(CPU_IR.pwrctl); this.dr(8, v); }

  /* who is there: [IDCODE, debug module id]; 0x120034E5 is the ESP32-S3 */
  async id() {
    this.reset();
    this.setIr(CPU_IR.idcode); this.dr(32, 0, true);
    this.power(0x07); this.power(0x87);
    this.read(REG.ocdid);
    const r = await this.run();
    if (r[0] === 0x120034E5 || this.tms === 1) return r;
    this.tms = 1; this.tdi = 2;       // the two are written down both ways round: ask the chip
    const r2 = await this.id();
    return r2[0] === 0x120034E5 ? r2 : r.concat(r2);
  }
}

/* ---------------------------------------------------------------- the chip through its debug port */
const DDR = 104, BOX = 0x3FC8A000, BUF = 0x3FC90000, STEP = 0x10000;
const rsr = (sr, a) => 0x030000 | sr << 8 | a << 4, wsr = (sr, a) => 0x130000 | sr << 8 | a << 4;
const RTC = 0x60008000;
const words = u8 => { const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), o = []; for (let i = 0; i < u8.length; i += 4) o.push(v.getUint32(i, true)); return o; };
const wait = ms => new Promise(r => setTimeout(r, ms));

export class S3 {
  constructor(jtag) { this.j = jtag; }
  exec(ins) { this.j.write(REG.dir0exec, ins); }
  async dsr() { this.j.read(REG.dsr); return (await this.j.run())[0]; }
  async until(what, ms, ok) {
    for (const end = Date.now() + ms; ;) { const s = await this.dsr(); if (ok(s)) return s; if (Date.now() > end) throw new Error(what + ' ' + s.toString(16)); await wait(2); }
  }
  /* a wrong or missed instruction shows here */
  async check(what) {
    const s = await this.dsr();
    if (s & 0xA) { this.j.write(REG.dsr, 0xF); await this.j.run(); throw new Error(what + ' ' + s.toString(16)); }
  }
  async halt() {
    const j = this.j;
    j.reset(); j.power(0x07); j.power(0x87);
    j.write(REG.dcrset, 0x1); j.write(REG.dsr, 0xFFFFFFFF);
    if (!(await this.dsr() & 0x10)) j.write(REG.dcrset, 0x3);       // (asked twice, it would stop again right after starting)
    await this.until('stop', 1500, s => s & 0x10);
    j.write(REG.dcrclr, 0x2);
    // its watchdogs would restart it: RTC (off), "super" (fed by itself)
    await this.poke([[RTC + 0xB0, 0x50D83AA1], [RTC + 0x98, 0], [RTC + 0xB0, 0], [RTC + 0xB8, 0x8F1D312A]]);
    const swd = (await this.load(RTC + 0xB4, 1))[0];
    await this.poke([[RTC + 0xB4, (swd | 0x80000000) >>> 0], [RTC + 0xB8, 0]]);
  }
  async poke(list) { for (const [a, v] of list) await this.store(a, [v]); }
  async store(addr, list) {
    const j = this.j;
    j.write(REG.ddr, addr); this.exec(rsr(DDR, 3)); j.write(REG.dir0, 0x0070F0 | 3 << 8);     // sddr32.p a3
    for (const v of list) j.write(REG.ddrexec, v);
    await this.check('store');
  }
  async load(addr, n) {
    const j = this.j;
    j.write(REG.ddr, addr); this.exec(rsr(DDR, 3)); this.exec(0x0070E0 | 3 << 8);              // lddr32.p a3
    for (let i = 0; i < n; i++) j.read(i < n - 1 ? REG.ddrexec : REG.ddr);
    const r = await j.run();
    await this.check('load');
    return r;
  }
  set(sr, v) { this.j.write(REG.ddr, v); this.exec(rsr(DDR, 3)); this.exec(wsr(sr, 3)); }
  /* start at pc with interrupts off */
  go(pc) {
    this.set(72, 0); this.exec(0x002010); this.set(73, 1); this.exec(0x002010);     // register window 0 (rsync)
    this.set(182, pc); this.set(198, 0x00040023);                                   // EPC6, EPS6
    this.exec(0xF1E000);                                                            // rfdo
  }
  /* restart the chip: down: into its download mode, else into what is in the flash. The second is done by its watchdog:
   * only so does it look at the BOOT pin again (a board plugged in with BOOT held would stay in download mode) */
  async restart(down) {
    await this.poke([[RTC + 0x12C, down ? 1 : 0]]);
    if (!down) {
      await this.poke([[RTC + 0xB0, 0x50D83AA1], [RTC + 0x9C, 10000], [RTC + 0x98, 0xD0000102], [RTC + 0xB0, 0]]);
      this.j.write(REG.dcrclr, 0x1); return void await this.j.run().catch(() => {});      // no debugger any more
    }
    this.j.write(REG.ddr, RTC); this.exec(rsr(DDR, 3)); this.j.write(REG.dir0, 0x0070F0 | 3 << 8);
    this.j.write(REG.ddrexec, 0x80000000 | this.opt0);
    await this.j.run().catch(() => {});
  }
  /* whatever is running now: stop it, and have the chip start again in its own download mode */
  async download(again) {
    await this.halt();
    this.opt0 = (await this.load(RTC, 1))[0] & 0x7FFFFFFF;
    await this.restart(true); await wait(300);
    // the plug may have gone and come back meanwhile: then it has to be opened again
    try { await this.halt(); }
    catch (e) { if (!again) throw e; await this.j.close(); this.j = await again(); await this.halt(); }
  }

  /* ---- the flash, by the little program (jtag_stub.js) */
  async begin(stub) {
    this.stub = stub;
    const code = Uint8Array.from(atob(stub.code), c => c.charCodeAt(0)), w = words(code);
    await this.store(stub.at, w);
    const back = await this.load(stub.at, w.length);
    if (back.some((v, i) => v !== w[i])) throw new Error('program not stored');
    const id = (await this.op(1, 0, 0x1000000, 0, 3000))[0];
    return {id, size: 2 ** (id >> 16 & 0xFF)};
  }
  async op(op, addr, len, buf, ms) {
    await this.store(BOX, [op, addr, len, buf, 0xFFFF]);
    this.go(this.stub.start);
    await this.j.run();
    await wait(1);
    await this.until('op ' + op, ms, s => s & 0x10);
    const r = await this.load(BOX + 16, 5);
    if (r[0]) throw new Error('op ' + op + ' at ' + addr.toString(16) + ': ' + r[0].toString(16));
    return r.slice(1);
  }
  async readFlash(addr, len) { await this.op(3, addr, len, BUF, 3000); const w = await this.load(BUF, len / 4), u = new Uint8Array(len), v = new DataView(u.buffer); w.forEach((x, i) => v.setUint32(4 * i, x, true)); return u; }
  /* data at addr (a multiple of 4 KB); told: bytes done so far */
  async writeFlash(addr, data, told) {
    for (let at = 0; at < data.length;) {
      const n = Math.min(STEP - (addr + at) % STEP, data.length - at), part = data.subarray(at, at + n);
      if (part.every(b => b === 0xFF)) await this.op(5, addr + at, n + 4095 & ~4095, 0, 8000);
      else { const u = new Uint8Array(n + 3 & ~3).fill(0xFF); u.set(part); await this.store(BUF, words(u)); await this.op(2, addr + at, u.length, BUF, 8000); }
      at += n; if (told) told(at);
    }
  }
  async md5(addr, len) { const r = await this.op(4, addr, len, BUF, 20000), u = new Uint8Array(16), v = new DataView(u.buffer); r.forEach((x, i) => v.setUint32(4 * i, x, true)); return Array.from(u, b => ('0' + b.toString(16)).slice(-2)).join(''); }
}

/* MD5 (RFC 1321): the chip's ROM can do it, a browser cannot */
export function md5(u8) {
  const K = Array.from({length: 64}, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const n = u8.length, m = new Uint8Array((n + 72 >> 6) * 64), v = new DataView(m.buffer), w = new Int32Array(16);
  m.set(u8); m[n] = 0x80; v.setUint32(m.length - 8, n * 8 >>> 0, true); v.setUint32(m.length - 4, Math.floor(n / 2 ** 29), true);
  let a = 0x67452301, b = 0xEFCDAB89 | 0, c = 0x98BADCFE | 0, d = 0x10325476;
  for (let at = 0; at < m.length; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getInt32(at + 4 * i, true);
    let A = a, B = b, C = c, D = d;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4, f = r === 0 ? B & C | ~B & D : r === 1 ? D & B | ~D & C : r === 2 ? B ^ C ^ D : C ^ (B | ~D), g = [i, 5 * i + 1, 3 * i + 5, 7 * i][r] & 15;
      const x = A + f + K[i] + w[g] | 0, s = S[4 * r + (i & 3)];
      A = D; D = C; C = B; B = B + (x << s | x >>> 32 - s) | 0;
    }
    a = a + A | 0; b = b + B | 0; c = c + C | 0; d = d + D | 0;
  }
  v.setInt32(0, a, true); v.setInt32(4, b, true); v.setInt32(8, c, true); v.setInt32(12, d, true);
  return Array.from(m.subarray(0, 16), x => ('0' + x.toString(16)).slice(-2)).join('');
}
