// ตัวส่งค่า DMX ออกบอร์ด Arduino/ESP32 ผ่าน USB serial
// ทำงานใน main process: หน้าจอค้าง/รีโหลด ไฟก็ยังออกต่อ
import { SerialPort } from 'serialport';
import { BOARDS } from '../core/profiles';
import { blackoutFrame, LineReader, parsePong, pingFrame, Scheduler } from '../core/protocol';
import type { BoardId, OutputStatus, PortInfo } from '../core/types';

// ชิป USB-serial ที่พบบ่อยบนบอร์ด Arduino/ESP32
const KNOWN_VID = new Set(['2341', '2a03', '1a86', '10c4', '0403', '303a', '067b', '1b4f', '239a']);

const PING_MS = 2000;        // ระหว่างทำงาน: ถามสถานะทุก 2 วินาที (บอร์ดตัดไฟเองถ้าเงียบ 5 วินาที)
const LOST_MS = 6500;        // บอร์ดไม่ตอบเกินนี้ = ขาดการเชื่อมต่อ
const BOOT_MS = { uno: 2200, esp32: 1200 } as const;   // เวลาบอร์ดรีเซ็ตหลังเปิดพอร์ต
const HELLO_GIVEUP_MS = 8000;
const RETRY_MS = 2000;

type Log = (msg: string) => void;

export class Output {
  status: OutputStatus = {
    state: 'off', board: 'esp32', path: '', line: '', firmware: '', ok: 0, bad: 0,
    replyAge: -1, bytesPerSec: 0, error: '', autoReconnect: false,
  };
  onStatus: (s: OutputStatus) => void = () => {};

  private port: SerialPort | null = null;
  private sched: Scheduler | null = null;
  private reader = new LineReader();
  private openedAt = 0;
  private lastReply = 0;
  private lastPing = 0;
  private pending = 0;          // ไบต์ที่สั่งเขียนแต่ยังไม่ออกจากพอร์ต
  private byteCount = 0;
  private byteWindow = 0;
  private retryTimer: NodeJS.Timeout | null = null;
  private gen = 0;              // เพิ่มทุกครั้งที่เปิด/ปิด กัน callback เก่ามาทับสถานะใหม่
  private lastPump = 0;

  constructor(private log: Log) {}

  async list(): Promise<PortInfo[]> {
    const ports = await SerialPort.list();
    return ports
      .filter(p => !/Bluetooth|debug-console|wlan-debug/i.test(p.path))
      .map(p => {
        const vid = (p.vendorId ?? '').toLowerCase();
        const likely = KNOWN_VID.has(vid) || /usb|wch|ch34|cp21|ftdi|arduino|silicon/i.test(`${p.manufacturer} ${p.path}`);
        const who = p.manufacturer ? p.manufacturer.replace(/\s*\(.*\)$/, '') : likely ? 'USB Serial' : 'Serial';
        return { path: p.path, label: `${who} — ${p.path}`, likely };
      })
      .sort((a, b) => Number(b.likely) - Number(a.likely) || a.path.localeCompare(b.path));
  }

  /** เปิดพอร์ตและรอให้บอร์ดตอบก่อนจึงเริ่มส่งไฟ */
  async connect(path: string, board: BoardId) {
    await this.close(false);
    this.cancelRetry();
    const g = ++this.gen;
    const b = BOARDS[board];
    this.set({ state: 'connecting', board, path, error: '', line: '', firmware: '', replyAge: -1, autoReconnect: true });
    this.log(`connect ${path} ${b.name} ${b.baud}`);
    const port = new SerialPort({ path, baudRate: b.baud, autoOpen: false });
    try {
      await new Promise<void>((res, rej) => port.open(e => (e ? rej(e) : res())));
    } catch (e) {
      if (g !== this.gen) return;
      this.set({ state: 'lost', error: friendlyError(e) });
      this.scheduleRetry();
      return;
    }
    if (g !== this.gen) { port.close(() => {}); return; }
    this.port = port;
    // ESP32: ปล่อยขา EN/IO0 (วงจร auto-reset) ให้บอร์ดบูตโหมดปกติ
    if (board === 'esp32') port.set({ dtr: false, rts: false }, () => {});
    // Uno 256 ช่องรับทีละ 32 · ESP32 512 ช่องรับได้ถึง 128 ใช้ก้อนละ 64
    // Uno ส่ง DMX แบบ bit-bang ระหว่างรับ serial: ใช้แบนด์วิดท์ไม่เกิน 65% เผื่อเวลาให้บอร์ด
    this.sched = new Scheduler(b.baud, b.channels, board === 'esp32' ? 64 : 32, board === 'esp32' ? 0.85 : 0.65);
    this.reader = new LineReader();
    this.openedAt = Date.now(); this.lastReply = 0; this.lastPing = 0; this.pending = 0;
    port.on('data', (d: Buffer) => { if (g === this.gen) this.onData(d); });
    port.on('error', e => { if (g === this.gen) this.log(`port error ${e.message}`); });
    port.on('close', (e?: Error & { disconnected?: boolean }) => {
      if (g !== this.gen) return;
      this.port = null; this.sched = null;
      this.log(`port closed ${e?.message ?? ''}`);
      this.set({ state: 'lost', error: 'สาย USB หลุด หรือบอร์ดถูกถอด — กำลังลองต่อใหม่' });
      this.scheduleRetry();
    });
  }

  /** ปิดพอร์ต (ส่งคำสั่งดับไฟก่อนถ้า blackout = true) */
  async disconnect(blackout = true) {
    this.cancelRetry();
    await this.close(blackout);
    this.set({ state: 'off', error: '', autoReconnect: false, replyAge: -1, bytesPerSec: 0 });
  }

  /** เรียกทุกรอบของลูปคุมไฟ */
  pump(dmx: Uint8Array) {
    const now = Date.now();
    const dt = this.lastPump ? now - this.lastPump : 16;
    this.lastPump = now;
    if (now - this.byteWindow >= 1000) {
      const replyAge = this.lastReply ? Math.round((now - this.lastReply) / 1000) : -1;
      this.set({ bytesPerSec: Math.round((this.byteCount * 1000) / Math.max(1, now - this.byteWindow)), replyAge });
      this.byteCount = 0; this.byteWindow = now;
    }
    const port = this.port, s = this.status;
    if (!port || !this.sched) return;

    if (s.state === 'connecting') {
      const since = now - this.openedAt;
      if (since > BOOT_MS[s.board] && now - this.lastPing > 1000) this.write(pingFrame(), now, true);
      if (since > HELLO_GIVEUP_MS && !s.error)
        this.set({ error: `บอร์ดยังไม่ตอบ — ตรวจว่าเลือกบอร์ด ${BOARDS[s.board].name} ถูกรุ่น และอัปโหลดเฟิร์มแวร์ ${BOARDS[s.board].firmware} แล้ว` });
      return;
    }
    if (s.state !== 'ready') return;

    if (now - this.lastReply > LOST_MS) {
      this.log('board stopped replying');
      this.set({ state: 'lost', error: 'บอร์ดหยุดตอบ — กำลังเชื่อมต่อใหม่' });
      const path = s.path, board = s.board;
      void this.close(false).then(() => { if (this.status.state === 'lost') this.scheduleRetry(path, board); });
      return;
    }
    if (now - this.lastPing > PING_MS) this.write(pingFrame(), now, true);
    // อย่าเขียนซ้อนถ้าพอร์ตยังระบายไม่หมด (กันคิวยาว → ไฟหน่วง)
    if (this.pending > this.sched.bytesPerSec * 0.05) return;
    const frames = this.sched.plan(dmx, now, dt);
    if (!frames.length) return;
    const total = frames.reduce((n, f) => n + f.length, 0);
    const buf = Buffer.allocUnsafe(total);
    let o = 0;
    for (const f of frames) { buf.set(f, o); o += f.length; }
    this.write(buf, now, false);
  }

  /** ปิดโปรแกรม: ดับไฟแล้วปิดพอร์ต (รอไม่เกิน ~0.6 วินาที) */
  async shutdown() { this.cancelRetry(); await this.close(true); }

  // ---------------- ภายใน ----------------
  private onData(d: Buffer) {
    for (const line of this.reader.push(d)) {
      const now = Date.now();
      const pong = parsePong(line);
      if (line.startsWith('READY') || pong) {
        this.lastReply = now;
        const patch: Partial<OutputStatus> = { line, replyAge: 0 };
        if (pong) Object.assign(patch, { firmware: pong.firmware, ok: pong.ok, bad: pong.bad });
        else patch.firmware = line.replace(/^READY\s*/, '');
        if (this.status.state !== 'ready') {
          patch.state = 'ready'; patch.error = '';
          this.sched?.invalidate();           // บอร์ดเพิ่งบูต: ส่งทั้ง universe ใหม่
          this.log(`ready: ${line}`);
        } else if (line.startsWith('READY')) {
          this.sched?.invalidate();           // บอร์ดรีเซ็ตเองกลางทาง
          this.log(`board rebooted: ${line}`);
        }
        this.set(patch);
      } else {
        if (/TIMEOUT/.test(line)) this.log(`board: ${line}`);
        this.set({ line });
      }
    }
  }

  private write(buf: Uint8Array, now: number, isPing: boolean) {
    const port = this.port; if (!port) return;
    if (isPing) this.lastPing = now;
    this.pending += buf.length; this.byteCount += buf.length;
    port.write(Buffer.from(buf.buffer, buf.byteOffset, buf.length), err => {
      this.pending = Math.max(0, this.pending - buf.length);
      if (err) this.log(`write error ${err.message}`);
    });
  }

  private async close(blackout: boolean) {
    const port = this.port;
    this.gen++;
    this.port = null; this.sched = null;
    if (!port) return;
    await withTimeout(new Promise<void>(res => {
      if (!port.isOpen) return res();
      if (blackout && this.status.state === 'ready') {
        port.write(Buffer.from(blackoutFrame()));
        port.drain(() => port.close(() => res()));
      } else port.close(() => res());
    }), 600);
  }

  private scheduleRetry(path = this.status.path, board = this.status.board) {
    this.cancelRetry();
    if (!this.status.autoReconnect || !path) return;
    this.retryTimer = setTimeout(async () => {
      this.retryTimer = null;
      if (this.status.state === 'off' || this.status.state === 'ready') return;
      try {
        const ports = await this.list();
        if (ports.some(p => p.path === path)) await this.connect(path, board);
        else this.scheduleRetry(path, board);
      } catch (e) { this.log(`retry ${String(e)}`); this.scheduleRetry(path, board); }
    }, RETRY_MS);
  }

  private cancelRetry() { if (this.retryTimer) clearTimeout(this.retryTimer); this.retryTimer = null; }

  private set(p: Partial<OutputStatus>) { Object.assign(this.status, p); this.onStatus({ ...this.status }); }
}

function withTimeout(p: Promise<void>, ms: number) {
  return Promise.race([p, new Promise<void>(r => setTimeout(r, ms))]);
}

function friendlyError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/Access denied|busy|Resource busy|EBUSY|cannot open/i.test(m)) return 'พอร์ตถูกโปรแกรมอื่นใช้อยู่ (ปิด Arduino IDE/Serial Monitor ก่อน)';
  if (/No such file|not found|ENOENT|File not found/i.test(m)) return 'ไม่พบพอร์ตนี้ — เสียบสาย USB แล้วกดรีเฟรช';
  if (/permission/i.test(m)) return 'ไม่มีสิทธิ์เปิดพอร์ต';
  return m;
}
