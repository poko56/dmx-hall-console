import { hasProfile, profileOf, PROFILES } from './profiles';
import type { Cue, Effect, Fixture, FxType, Look, RGB, Scene, Settings, Show } from './types';
import { SCENE_SLOTS } from './types';

export const ROOM = { w: 15, d: 30, h: 10 };
/** ดวงที่ห่างผนังเวทีไม่ถึงนี้ = ทรัสเวที (หันออกหาคนดู) · ไกลกว่า = ทรัสหน้า (หันเข้าเวที) */
export const STAGE_Z = 5;
export const WARM: RGB = [255, 214, 160];

export const facing = (f: Fixture) => (f.z < STAGE_Z ? 1 : -1);
export const isStageTruss = (f: Fixture) => f.z < STAGE_Z;

let idSeq = 0;
export const newId = () => 's' + Date.now().toString(36) + (idSeq++).toString(36);

// ---------- ผังเริ่มต้น: ห้องจัดเลี้ยง 16 UNIT / 41 ดวง (ตามหน้า DMX Helper ย่อแนวกว้าง 24 → 15 ม.) ----------
const SX = ROOM.w / 24;
const RAW: [string, string, number, number, number, number, number, number, number, number][] = [
  // name, profile, address, count, spread, x, y, z, pan, tilt
  ['MH เวที ซ้าย', 'ga082', 1, 1, 0, -8.5, 6.2, 1.6, 10, -45],
  ['MH เวที ขวา', 'ga082', 17, 1, 0, 8.5, 6.2, 1.6, -10, -45],
  ['MH หน้า ซ้าย', 'ga082', 33, 1, 0, -8, 6.6, 11, 0, -50],
  ['MH หน้า กลาง', 'ga082', 49, 1, 0, 0, 6.6, 11, 0, -55],
  ['MH หน้า ขวา', 'ga082', 65, 1, 0, 8, 6.6, 11, 0, -50],
  ['COB เวที ซ้าย', 'spc103', 81, 2, 2.5, -6, 6.2, 1.6, 0, -60],
  ['COB เวที ขวา', 'spc103', 97, 2, 2.5, 6, 6.2, 1.6, 0, -60],
  ['COB หน้า ซ้ายนอก', 'spc103', 113, 2, 2.5, -9.5, 6.6, 11, 0, -48],
  ['COB หน้า ซ้ายใน', 'spc103', 129, 2, 2.5, -3.5, 6.6, 11, 0, -50],
  ['COB หน้า ขวาใน', 'spc103', 145, 2, 2.5, 3.5, 6.6, 11, 0, -50],
  ['COB หน้า ขวานอก', 'spc103', 161, 2, 2.5, 9.5, 6.6, 11, 0, -48],
  ['PAR เวที ซ้าย', 'spc540n2', 177, 4, 3, -4, 6.2, 1.6, 0, -62],
  ['PAR เวที ขวา', 'spc540n2', 193, 4, 3, 4, 6.2, 1.6, 0, -62],
  ['PAR หน้า ซ้าย', 'spc540n2', 209, 6, 5, -6, 6.6, 11, 0, -46],
  ['PAR หน้า ขวา', 'spc540n2', 225, 6, 5, 6, 6.6, 11, 0, -46],
  ['Molefay หน้า', 'spc105p', 241, 4, 19, 0, 6.6, 11, 0, -70],
];

export function defaultFixtures(): Fixture[] {
  return RAW.map(([name, profile, address, count, spread, x, y, z, pan, tilt], i) => ({
    id: i + 1, name, profile, address, count,
    spread: +(spread * SX).toFixed(2),
    x: +clamp(x * SX, -ROOM.w / 2 + 0.3, ROOM.w / 2 - 0.3).toFixed(2), y, z, pan, tilt,
  }));
}

const DEMO: [string, (f: Fixture) => boolean, RGB, number, FxType?][] = [
  ['ต้อนรับแขก', () => true, WARM, 0.8],
  ['เวทีแดง', f => isStageTruss(f), [255, 0, 0], 1],
  ['PAR น้ำเงิน', f => profileOf(f.profile).kind === 'par', [40, 90, 255], 1],
  ['COB ขาวเย็น', f => profileOf(f.profile).kind === 'cob', [200, 220, 255], 1],
  ['พิธีกร', f => profileOf(f.profile).kind === 'mole', WARM, 1],
  ['เต้นรำ', f => profileOf(f.profile).kind === 'par', [255, 0, 180], 1, 'rainbow'],
  ['ประกาศรางวัล', f => profileOf(f.profile).kind !== 'mh', [255, 190, 20], 1],
  ['ม่วงชมพู', f => ['par', 'cob'].includes(profileOf(f.profile).kind), [160, 60, 255], 0.9],
];

export function demoScenes(fixtures: Fixture[], fade = 2): Scene[] {
  return DEMO.map(([name, pick, c, i, fx]) => {
    const looks: Record<number, Look> = {};
    const ids = fixtures.filter(pick).map(f => f.id);
    for (const id of ids) looks[id] = { i, c: [...c] as RGB };
    const s: Scene = { id: newId(), name, fade, looks };
    if (fx) s.fx = { type: fx, bpm: 120, fixtures: ids };
    return s;
  });
}

export const DEFAULT_SETTINGS: Settings = {
  solo: false, fade: 2, board: 'esp32', port: '', autoConnect: true, sendUnverified: false,
};

export function defaultShow(): Show {
  const fixtures = defaultFixtures();
  const scenes: (Scene | null)[] = new Array(SCENE_SLOTS).fill(null);
  demoScenes(fixtures).forEach((s, i) => (scenes[i] = s));
  return { version: 2, name: 'ห้องจัดเลี้ยง', fixtures, scenes, cues: [], settings: { ...DEFAULT_SETTINGS } };
}

// ---------- ตรวจและซ่อมข้อมูลที่โหลดจากไฟล์ (ไฟล์เสีย/แก้มือ ต้องไม่ทำให้โปรแกรมพัง) ----------
export function clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
const num = (v: unknown, def: number, a = -1e9, b = 1e9) => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? clamp(n, a, b) : def;
};
const str = (v: unknown, def: string, max = 40) =>
  (typeof v === 'string' && v.trim() ? v.trim() : def).replace(/[\u0000-\u001f<>]/g, '').slice(0, max);
const rgb = (v: unknown): RGB | undefined =>
  Array.isArray(v) && v.length === 3 ? (v.map(x => Math.round(num(x, 0, 0, 255))) as RGB) : undefined;

function cleanLook(v: unknown): Look | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>, l: Look = {};
  if (o.i !== undefined) l.i = num(o.i, 0, 0, 1);
  const c = rgb(o.c); if (c) l.c = c;
  if (o.pan !== undefined) l.pan = num(o.pan, 0, -360, 360);
  if (o.tilt !== undefined) l.tilt = num(o.tilt, -90, -180, 90);
  return Object.keys(l).length ? l : null;
}

const FX: FxType[] = ['chase', 'wave', 'pulse', 'rainbow', 'strobe'];
function cleanFx(v: unknown, ids: Set<number>): Effect | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  if (!FX.includes(o.type as FxType)) return undefined;
  const fixtures = (Array.isArray(o.fixtures) ? o.fixtures : []).map(Number).filter(id => ids.has(id));
  return fixtures.length ? { type: o.type as FxType, bpm: num(o.bpm, 120, 20, 300), fixtures } : undefined;
}

export function cleanScene(v: unknown, ids: Set<number>, i: number): Scene | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const looks: Record<number, Look> = {};
  if (o.looks && typeof o.looks === 'object')
    for (const [k, lv] of Object.entries(o.looks as object)) {
      const id = Number(k), l = cleanLook(lv);
      if (ids.has(id) && l) looks[id] = l;
    }
  const s: Scene = { id: str(o.id, newId(), 30), name: str(o.name, `ซีน ${i + 1}`, 24), fade: num(o.fade, 2, 0, 60), looks };
  const fx = cleanFx(o.fx, ids); if (fx) s.fx = fx;
  return s;
}

export function cleanFixture(v: unknown, i: number): Fixture | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return {
    id: Math.round(num(o.id, i + 1, 1, 9999)),
    name: str(o.name, `UNIT ${i + 1}`),
    profile: hasProfile(String(o.profile)) ? String(o.profile) : PROFILES[0].id,
    address: Math.round(num(o.address, 1, 1, 512)),
    count: Math.round(num(o.count, 1, 1, 32)),
    spread: num(o.spread, 0, 0, ROOM.w),
    x: num(o.x, 0, -ROOM.w / 2, ROOM.w / 2), y: num(o.y, 6, 0, ROOM.h), z: num(o.z, 2, 0, ROOM.d),
    pan: num(o.pan, 0, -360, 360), tilt: num(o.tilt, -60, -90, 0),
  };
}

export function cleanShow(v: unknown): Show {
  if (!v || typeof v !== 'object') throw new Error('ไม่ใช่ไฟล์โชว์');
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.fixtures)) throw new Error('ไฟล์ไม่มีรายการไฟ (fixtures)');
  const fixtures: Fixture[] = [];
  const seen = new Set<number>();
  o.fixtures.forEach((f, i) => {
    const c = cleanFixture(f, i);
    if (!c) return;
    while (seen.has(c.id)) c.id++;
    seen.add(c.id); fixtures.push(c);
  });
  const ids = new Set(fixtures.map(f => f.id));
  const rawScenes = Array.isArray(o.scenes) ? o.scenes : [];
  const scenes = Array.from({ length: SCENE_SLOTS }, (_, i) => cleanScene(rawScenes[i], ids, i));
  const sceneIds = new Set(scenes.filter(Boolean).map(s => s!.id));
  const cues: Cue[] = (Array.isArray(o.cues) ? o.cues : [])
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object' && sceneIds.has(String((c as Cue).scene)))
    .map(c => (c.fade === undefined ? { scene: String(c.scene) } : { scene: String(c.scene), fade: num(c.fade, 2, 0, 60) }));
  const s = (o.settings && typeof o.settings === 'object' ? o.settings : {}) as Record<string, unknown>;
  const settings: Settings = {
    solo: !!s.solo,
    fade: num(s.fade, DEFAULT_SETTINGS.fade, 0, 60),
    board: s.board === 'uno' ? 'uno' : 'esp32',
    port: typeof s.port === 'string' ? s.port.slice(0, 200) : '',
    autoConnect: s.autoConnect === undefined ? true : !!s.autoConnect,
    sendUnverified: !!s.sendUnverified,
  };
  return { version: 2, name: str(o.name, 'โชว์', 60), fixtures, scenes, cues, settings };
}

// ---------- ตัวช่วยเรื่องผังไฟ ----------
export const channelCount = (f: Fixture) => profileOf(f.profile).channels.length;

/** คืนรายการ id ที่ address ทับกัน หรือเกินช่อง 512 */
export function addressProblems(fixtures: Fixture[], maxCh = 512): Map<number, string> {
  const out = new Map<number, string>();
  const owner = new Array<number>(maxCh + 2).fill(0);
  for (const f of fixtures) {
    const end = f.address + channelCount(f) - 1;
    if (end > maxCh) out.set(f.id, `ใช้ถึงช่อง ${end} เกิน ${maxCh}`);
    for (let ch = f.address; ch <= Math.min(end, maxCh); ch++) {
      if (owner[ch] && owner[ch] !== f.id) {
        out.set(f.id, `ช่อง ${ch} ทับกับ UNIT ${owner[ch]}`);
        if (!out.has(owner[ch])) out.set(owner[ch], `ช่อง ${ch} ทับกับ UNIT ${f.id}`);
      } else owner[ch] = f.id;
    }
  }
  return out;
}

/** address ว่างแรกที่ใส่ไฟจำนวน n ช่องได้ */
export function nextFreeAddress(fixtures: Fixture[], n: number, maxCh = 512): number {
  const used = new Array<boolean>(maxCh + 2).fill(false);
  for (const f of fixtures) for (let k = 0; k < channelCount(f); k++) used[f.address + k] = true;
  for (let a = 1; a + n - 1 <= maxCh; a++) {
    let ok = true;
    for (let k = 0; k < n && ok; k++) if (used[a + k]) ok = false;
    if (ok) return a;
  }
  return 1;
}

export interface Group { id: string; name: string; ids: number[] }
export function groupsOf(fixtures: Fixture[]): Group[] {
  const kinds = [...new Set(fixtures.map(f => profileOf(f.profile).kind))];
  const by = (id: string, name: string, f: (x: Fixture, i: number) => boolean): Group => ({ id, name, ids: fixtures.filter(f).map(x => x.id) });
  const KN: Record<string, string> = { par: 'PAR', cob: 'COB', mole: 'Molefay', mh: 'Beam', dimmer: 'Dimmer', rgb: 'RGB' };
  return [
    by('all', 'ทั้งหมด', () => true),
    ...kinds.map(k => by('k:' + k, KN[k] ?? k, x => profileOf(x.profile).kind === k)),
    by('stage', 'ทรัสเวที', x => isStageTruss(x)),
    by('front', 'ทรัสหน้า', x => !isStageTruss(x)),
    by('left', 'ซ้าย', x => x.x < -0.5),
    by('right', 'ขวา', x => x.x > 0.5),
    by('odd', 'คี่', (_, i) => i % 2 === 0),
    by('even', 'คู่', (_, i) => i % 2 === 1),
  ].filter(g => g.ids.length);
}
