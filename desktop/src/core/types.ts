// ชนิดข้อมูลหลักของโปรแกรม (ใช้ร่วมกันทั้ง main process และหน้าจอ)

export type RGB = [number, number, number];

/** ประเภทดวงไฟ — ใช้เลือกรูปทรงในภาพ 3D และกลุ่มอัตโนมัติ */
export type Kind = 'par' | 'cob' | 'mole' | 'mh' | 'dimmer' | 'rgb';

/** หน้าที่ของแต่ละช่อง DMX ในรุ่นไฟ */
export type Role =
  | 'dimmer' | 'red' | 'green' | 'blue' | 'white' | 'warm' | 'cool'
  | 'pan' | 'panFine' | 'tilt' | 'tiltFine' | 'strobe' | 'focus' | 'fixed';

export interface ChannelDef {
  role: Role;
  label: string;
  /** ค่าคงที่ของช่อง strobe/focus/fixed (ช่องอื่นคำนวณจากสถานะไฟ) */
  value?: number;
}

export interface Profile {
  id: string;
  name: string;
  kind: Kind;
  channels: ChannelDef[];
  /** มุมลำแสงเต็ม (องศา) ใช้วาดภาพ 3D */
  beam: number;
  /** ช่วงหมุนทั้งหมดของ Moving Head (องศา) */
  panRange?: number;
  tiltRange?: number;
  /** false = ตารางช่องยังไม่ได้เทียบคู่มือ: จะไม่ส่งค่าจริงจนกว่าจะเปิด "ส่งรุ่นที่ยังไม่ยืนยัน" */
  verified: boolean;
}

/** ไฟ 1 UNIT = 1 address (อาจมีหลายดวงต่อ address เดียวกัน) */
export interface Fixture {
  id: number;
  name: string;
  profile: string;
  address: number;
  /** จำนวนดวงที่ใช้ address เดียวกัน (ใช้วาดภาพเท่านั้น) */
  count: number;
  /** ระยะห่างระหว่างดวงแรกถึงดวงสุดท้าย (ม.) */
  spread: number;
  /** ตำแหน่ง (ม.): x = ซ้าย(-)/ขวา(+), y = ความสูง, z = ระยะจากผนังเวที */
  x: number; y: number; z: number;
  /** ทิศเริ่มต้น (องศา): tilt -90 = ส่องตรงลงพื้น */
  pan: number; tilt: number;
}

/** สถานะไฟของ 1 UNIT — ค่าที่ไม่ได้กำหนด = ไม่ยุ่ง (ใช้ค่าจากชั้นล่าง) */
export interface Look {
  /** ความสว่าง 0–1 */
  i?: number;
  /** สี RGB 0–255 */
  c?: RGB;
  pan?: number;
  tilt?: number;
}

export type FxType = 'chase' | 'wave' | 'pulse' | 'rainbow' | 'strobe';

export interface Effect {
  type: FxType;
  bpm: number;
  /** id ของไฟตามลำดับที่วิ่ง */
  fixtures: number[];
}

export interface Scene {
  id: string;
  name: string;
  /** เวลาเฟดเข้า/ออก (วินาที) */
  fade: number;
  looks: Record<number, Look>;
  fx?: Effect;
}

export interface Cue {
  scene: string;
  /** เวลาเฟด (ไม่กำหนด = ใช้ของซีน) */
  fade?: number;
}

export type BoardId = 'uno' | 'esp32';

export interface Settings {
  /** กดซีนใหม่แล้วซีนอื่นดับ */
  solo: boolean;
  /** เวลาเฟดเริ่มต้นของซีนที่บันทึกใหม่ */
  fade: number;
  board: BoardId;
  /** พอร์ตล่าสุดที่ใช้ (ไว้ต่ออัตโนมัติ) */
  port: string;
  autoConnect: boolean;
  /** ส่งค่าไปไฟรุ่นที่ตารางช่องยังไม่ยืนยัน (เช่น GA082) */
  sendUnverified: boolean;
}

export const SCENE_SLOTS = 80;   // 4 หน้า × 20 ปุ่ม
export const PAGE_SIZE = 20;

export interface Show {
  version: 2;
  name: string;
  fixtures: Fixture[];
  /** ช่องซีน SCENE_SLOTS ช่อง (null = ว่าง) */
  scenes: (Scene | null)[];
  cues: Cue[];
  settings: Settings;
}

// ---------- ข้อมูลสดที่ส่งให้หน้าจอ ----------

export interface LiveFixture { i: number; c: RGB; pan: number; tilt: number }

export type TestMode = 'off' | 'channel' | 'fixture';

export interface LiveFrame {
  /** ผลลัพธ์ของแต่ละ UNIT เรียงตาม show.fixtures */
  fx: LiveFixture[];
  /** ค่า DMX ช่อง 1–512 (index 0 ไม่ใช้) */
  dmx: Uint8Array;
  /** ระดับของแต่ละช่องซีน 0–1 */
  levels: number[];
  selected: number[];
  /** id ไฟที่ถูกปรับใน programmer */
  prog: number[];
  /** ค่าปัจจุบันของไฟดวงแรกที่เลือก (ก่อน master/เอฟเฟกต์) ใช้แสดงบนแถบปรับ */
  sel: LiveFixture | null;
  progFx: Effect | null;
  gm: number;
  blackout: boolean;
  flash: boolean;
  strobe: boolean;
  bpm: number;
  cue: number;
  test: { mode: TestMode; channel: number; value: number; fixture: number };
  /** ข้อผิดพลาดของลูปคุมไฟ (ควรเป็น 0) */
  errors: number;
}

// ---------- การเชื่อมต่อบอร์ด ----------

export interface PortInfo { path: string; label: string; likely: boolean }

export type OutputState = 'off' | 'connecting' | 'ready' | 'lost';

export interface OutputStatus {
  state: OutputState;
  board: BoardId;
  path: string;
  /** ข้อความล่าสุดจากบอร์ด */
  line: string;
  firmware: string;
  ok: number;
  bad: number;
  /** บอร์ดตอบ PING ล่าสุดกี่วินาทีที่แล้ว (-1 = ยังไม่เคยตอบ) */
  replyAge: number;
  bytesPerSec: number;
  error: string;
  autoReconnect: boolean;
}
