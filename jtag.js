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
  async run() {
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
