// โปรโตคอลบอร์ดสะพาน DMX (เหมือนกันทั้ง Uno และ ESP32)
//   เฟรม: 0xA5, cmd, len, payload[len], checksum   checksum = (cmd + len + payload) & 0xFF
//   0x01 SET      payload = startHi, startLo, count, value[count]
//   0x02 BLACKOUT payload ว่าง
//   0x03 PING     payload ว่าง → บอร์ดตอบข้อความ "PONG ..."
// บอร์ดดับไฟเองถ้าไม่ได้รับเฟรมเกิน 5 วินาที

export const SYNC = 0xa5, CMD_SET = 0x01, CMD_BLACKOUT = 0x02, CMD_PING = 0x03;

export function frame(cmd: number, payload: ArrayLike<number> = []): Uint8Array {
  const out = new Uint8Array(payload.length + 4);
  out[0] = SYNC; out[1] = cmd; out[2] = payload.length;
  let sum = cmd + payload.length;
  for (let i = 0; i < payload.length; i++) { out[3 + i] = payload[i]; sum += payload[i]; }
  out[out.length - 1] = sum & 0xff;
  return out;
}

export function setFrame(start: number, values: ArrayLike<number>): Uint8Array {
  const p = new Uint8Array(values.length + 3);
  p[0] = start >> 8; p[1] = start & 0xff; p[2] = values.length;
  for (let i = 0; i < values.length; i++) p[3 + i] = values[i];
  return frame(CMD_SET, p);
}

export const blackoutFrame = () => frame(CMD_BLACKOUT);
export const pingFrame = () => frame(CMD_PING);

/**
 * เลือกว่าจะส่งช่องไหนในรอบนี้ โดยไม่ส่งเกินความเร็วสาย serial
 * - แบ่ง universe เป็นก้อน (chunk) ละ `chunk` ช่อง
 * - ก้อนที่ค่าเปลี่ยนได้ส่งก่อน (ก้อนที่รอนานสุดก่อน)
 * - เหลือแบนด์วิดท์ → ส่งก้อนที่ไม่ได้ส่งนานเกิน `refreshMs` ซ้ำ (กันค่าหายถ้าบอร์ดรีเซ็ต/สัญญาณรบกวน)
 * - ใช้ token bucket: เติมตามเวลา จำกัดไม่ให้คิวในสายยาว (ไฟตอบสนองไว ไม่หน่วง)
 */
export class Scheduler {
  readonly channels: number;
  readonly chunk: number;
  private sent: Int16Array;          // ค่าล่าสุดที่ส่งไปแล้ว (-1 = ยังไม่เคยส่ง)
  private lastSent: Float64Array;    // เวลาที่ส่งก้อนนั้นล่าสุด (ms)
  private tokens = 0;
  readonly bytesPerSec: number;
  refreshMs = 1000;

  constructor(baud: number, channels: number, chunk: number, load = 0.85) {
    this.channels = channels;
    this.chunk = chunk;
    this.sent = new Int16Array(channels + 1).fill(-1);
    this.lastSent = new Float64Array(Math.ceil(channels / chunk));
    // 8N1 = 10 บิตต่อไบต์ · ใช้แค่สัดส่วน load ของสาย ให้บอร์ดประมวลผลทัน
    this.bytesPerSec = (baud / 10) * load;
  }

  /** ลืมค่าที่ส่งแล้วทั้งหมด → รอบถัดไปส่งใหม่ทั้ง universe */
  invalidate() { this.sent.fill(-1); this.lastSent.fill(0); }

  /** dmx: index 1..channels · คืนเฟรมที่ควรเขียนลงพอร์ตในรอบนี้ */
  plan(dmx: Uint8Array, now: number, dtMs: number): Uint8Array[] {
    const cap = Math.max(this.frameSize(this.chunk) * 2, this.bytesPerSec * 0.04);
    this.tokens = Math.min(cap, this.tokens + (this.bytesPerSec * dtMs) / 1000);
    const n = this.lastSent.length;
    const dirty: number[] = [], stale: number[] = [];
    for (let k = 0; k < n; k++) {
      const a = k * this.chunk + 1, b = Math.min(this.channels, a + this.chunk - 1);
      let changed = false;
      for (let ch = a; ch <= b; ch++) if (this.sent[ch] !== (dmx[ch] ?? 0)) { changed = true; break; }
      if (changed) dirty.push(k);
      else if (now - this.lastSent[k] >= this.refreshMs) stale.push(k);
    }
    const byAge = (x: number, y: number) => this.lastSent[x] - this.lastSent[y];
    dirty.sort(byAge); stale.sort(byAge);
    const out: Uint8Array[] = [];
    for (const k of [...dirty, ...stale]) {
      const a = k * this.chunk + 1, b = Math.min(this.channels, a + this.chunk - 1);
      const size = this.frameSize(b - a + 1);
      if (this.tokens < size) break;
      this.tokens -= size;
      const vals = new Uint8Array(b - a + 1);
      for (let ch = a; ch <= b; ch++) { vals[ch - a] = dmx[ch] ?? 0; this.sent[ch] = vals[ch - a]; }
      this.lastSent[k] = now;
      out.push(setFrame(a, vals));
    }
    return out;
  }

  /** ไบต์ของเฟรม SET ที่มี count ช่อง */
  frameSize(count: number) { return count + 7; }
}

/** ตัดข้อความที่บอร์ดตอบกลับเป็นบรรทัด */
export class LineReader {
  private buf = '';
  push(chunk: Uint8Array | string): string[] {
    this.buf += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
    if (this.buf.length > 4096) this.buf = this.buf.slice(-1024);
    const parts = this.buf.split(/\r?\n/);
    this.buf = parts.pop() ?? '';
    return parts.map(s => s.trim()).filter(Boolean);
  }
}

export interface Pong { firmware: string; channels: number; ok: number; bad: number }
export function parsePong(line: string): Pong | null {
  if (!line.startsWith('PONG')) return null;
  const kv = Object.fromEntries([...line.matchAll(/(\w+)=(\S+)/g)].map(m => [m[1], m[2]]));
  const firmware = line.replace(/^PONG\s+/, '').split(/\s+\w+=/)[0].trim();
  return { firmware, channels: Number(kv.ch) || 0, ok: Number(kv.ok) || 0, bad: Number(kv.bad) || 0 };
}
