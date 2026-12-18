// บันทึกโชว์อัตโนมัติ: เขียนไฟล์ชั่วคราวแล้วเปลี่ยนชื่อ (ไฟดับกลางคันไฟล์ไม่เสีย) + เก็บสำเนาก่อนหน้าไว้ 1 ชุด
import fs from 'node:fs';
import path from 'node:path';
import { cleanShow, defaultShow } from '../core/show';
import type { Show } from '../core/types';

export class Store {
  readonly file: string;
  readonly backup: string;
  private timer: NodeJS.Timeout | null = null;
  private latest: Show | null = null;

  constructor(dir: string, private log: (m: string) => void) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'show.json');
    this.backup = path.join(dir, 'show.backup.json');
  }

  load(): { show: Show; note: string } {
    for (const [f, note] of [[this.file, ''], [this.backup, 'ไฟล์โชว์ล่าสุดเสีย — เปิดจากสำเนาสำรองแทน']] as const) {
      try {
        if (!fs.existsSync(f)) continue;
        return { show: cleanShow(JSON.parse(fs.readFileSync(f, 'utf8'))), note };
      } catch (e) { this.log(`load ${f}: ${String(e)}`); }
    }
    return { show: defaultShow(), note: '' };
  }

  /** บันทึกแบบหน่วง 400 ms (รวมหลายการแก้ไขเป็นครั้งเดียว) */
  save(show: Show) {
    this.latest = show;
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 400);
  }

  flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const s = this.latest; if (!s) return;
    this.latest = null;
    try {
      if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.backup);
      writeAtomic(this.file, JSON.stringify(s));
    } catch (e) { this.log(`save: ${String(e)}`); }
  }
}

export function writeAtomic(file: string, data: string) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

export function readShowFile(file: string): Show {
  const raw = fs.readFileSync(file, 'utf8');
  if (raw.length > 20_000_000) throw new Error('ไฟล์ใหญ่ผิดปกติ');
  return cleanShow(JSON.parse(raw));
}
