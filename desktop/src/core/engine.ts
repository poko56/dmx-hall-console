// แกนคุมไฟ: รวมซีน + programmer + เอฟเฟกต์ + master → ค่า DMX
// ไม่พึ่ง Electron/หน้าจอ จึงทดสอบได้ด้วย unit test และทำงานต่อได้แม้หน้าจอค้าง
import { hsv, lerp, lerpRGB, rotateHue, warmth } from './color';
import { panLimit, profileOf, TILT_MAX, TILT_MIN } from './profiles';
import { cleanFixture, clamp, defaultFixtures, demoScenes, facing, nextFreeAddress, channelCount, newId, WARM, ROOM } from './show';
import type { Effect, Fixture, FxType, LiveFixture, LiveFrame, Look, RGB, Scene, Settings, Show, TestMode } from './types';
import { SCENE_SLOTS } from './types';

export type Command =
  | { t: 'select'; ids: number[]; mode?: 'set' | 'add' | 'toggle' }
  | { t: 'selectAll' } | { t: 'selectNone' } | { t: 'selectStep'; d: number }
  | { t: 'intensity'; v: number } | { t: 'intensityNudge'; d: number }
  | { t: 'color'; c: RGB } | { t: 'hueNudge'; d: number }
  | { t: 'panTilt'; pan: number; tilt: number } | { t: 'panTiltNudge'; dp: number; dt: number }
  | { t: 'aim'; x: number; y: number; z: number } | { t: 'aimPreset'; p: 'center' | 'floor' | 'fan' | 'home' }
  | { t: 'clearProgrammer' }
  | { t: 'fxStart'; type: FxType } | { t: 'fxStop' } | { t: 'bpm'; v: number } | { t: 'tap' }
  | { t: 'sceneRecord'; slot: number } | { t: 'sceneToggle'; slot: number } | { t: 'sceneRelease'; slot: number }
  | { t: 'sceneReleaseAll' } | { t: 'sceneEdit'; slot: number; name?: string; fade?: number }
  | { t: 'sceneDelete'; slot: number } | { t: 'sceneMove'; from: number; to: number } | { t: 'sceneLoadDemo' }
  | { t: 'cueAdd'; slot: number } | { t: 'cueRemove'; index: number } | { t: 'cueMove'; from: number; to: number }
  | { t: 'cueEdit'; index: number; fade: number | null }
  | { t: 'cueGo' } | { t: 'cueBack' } | { t: 'cueJump'; index: number }
  | { t: 'gm'; v: number } | { t: 'blackout'; on?: boolean } | { t: 'flash'; on: boolean } | { t: 'strobe'; on: boolean }
  | { t: 'fixtureAdd'; profile: string } | { t: 'fixtureUpdate'; id: number; patch: Partial<Fixture> }
  | { t: 'fixtureRemove'; id: number } | { t: 'patchReset' }
  | { t: 'settings'; patch: Partial<Settings> } | { t: 'showName'; name: string }
  | { t: 'test'; mode: TestMode } | { t: 'testChannel'; channel: number; value: number } | { t: 'testFixture'; id: number }
  | { t: 'testClear' };

interface Full { i: number; c: RGB; pan: number; tilt: number }

export class Engine {
  show: Show;
  /** เรียกเมื่อข้อมูลโชว์เปลี่ยน (ให้บันทึกไฟล์/อัปเดตหน้าจอ) */
  onShowChange: () => void = () => {};

  private level = new Float64Array(SCENE_SLOTS);
  private target = new Float64Array(SCENE_SLOTS);
  private rate = new Float64Array(SCENE_SLOTS).fill(Infinity);
  /** ลำดับซีนที่เปิด (ตัวหลังทับตัวหน้า) */
  private order: number[] = [];
  private prog = new Map<number, Look>();
  private progFx: Effect | null = null;
  private selected = new Set<number>();
  private time = 0;
  private bpm = 120;
  private taps: number[] = [];
  private gm = 1;
  private blackout = false;
  private flash = false;
  private strobe = false;
  private cue = -1;
  private test = { mode: 'off' as TestMode, channel: 1, value: 0, fixture: 0, values: new Uint8Array(513) };
  errors = 0;

  constructor(show: Show) { this.show = show; }

  // ================= เวลา =================
  tick(dt: number) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.25);
    this.time += dt;
    for (const s of this.order) {
      const tg = this.target[s], r = this.rate[s];
      const step = r === Infinity ? 1 : r * dt;
      this.level[s] = tg > this.level[s] ? Math.min(tg, this.level[s] + step) : Math.max(tg, this.level[s] - step);
    }
    this.order = this.order.filter(s => this.level[s] > 0 || this.target[s] > 0);
  }

  // ================= รวมชั้นต่าง ๆ =================
  private baseOf(f: Fixture): Full { return { i: 0, c: [...WARM] as RGB, pan: f.pan, tilt: f.tilt }; }

  /** ซีน (ตามลำดับเปิด) + programmer — ยังไม่รวมเอฟเฟกต์/master */
  layered(): Full[] {
    const fixtures = this.show.fixtures;
    const out = fixtures.map(f => this.baseOf(f));
    const isMH = fixtures.map(f => profileOf(f.profile).kind === 'mh');
    for (const s of this.order) {
      const sc = this.show.scenes[s], L = this.level[s];
      if (!sc || L <= 0) continue;
      fixtures.forEach((f, k) => {
        const l = sc.looks[f.id]; if (!l) return;
        const o = out[k];
        if (l.i !== undefined) o.i = lerp(o.i, l.i, L);
        if (l.c) o.c = lerpRGB(o.c, l.c, L);
        if (isMH[k] && l.pan !== undefined) o.pan = lerp(o.pan, l.pan, L);
        if (isMH[k] && l.tilt !== undefined) o.tilt = lerp(o.tilt, l.tilt, L);
      });
    }
    fixtures.forEach((f, k) => {
      const l = this.prog.get(f.id); if (!l) return;
      const o = out[k];
      if (l.i !== undefined) o.i = l.i;
      if (l.c) o.c = [...l.c] as RGB;
      if (isMH[k] && l.pan !== undefined) o.pan = l.pan;
      if (isMH[k] && l.tilt !== undefined) o.tilt = l.tilt;
    });
    return out;
  }

  private activeFx(): { fx: Effect; w: number }[] {
    const list: { fx: Effect; w: number }[] = [];
    for (const s of this.order) { const sc = this.show.scenes[s]; if (sc?.fx && this.level[s] > 0) list.push({ fx: sc.fx, w: this.level[s] }); }
    if (this.progFx) list.push({ fx: this.progFx, w: 1 });
    return list;
  }

  /** ค่าที่ออกจริงของแต่ละ UNIT (รวมเอฟเฟกต์ master blackout แฟลช สโตรบ) */
  compose(): LiveFixture[] {
    const fixtures = this.show.fixtures;
    const out = this.layered();
    const index = new Map(fixtures.map((f, k) => [f.id, k]));
    for (const { fx, w } of this.activeFx()) {
      const N = fx.fixtures.length, p = this.time * fx.bpm / 60;
      fx.fixtures.forEach((id, j) => {
        const k = index.get(id); if (k === undefined) return;
        const o = out[k];
        if (fx.type === 'rainbow') { o.c = lerpRGB(o.c, hsv(p * 45 + (j * 360) / N), w); return; }
        let m = 1;
        if (fx.type === 'chase') { const d = (((p - j) % N) + N) % N; m = d < 1 ? 1 : Math.max(0.04, 1 - (d - 1) * 0.9); }
        else if (fx.type === 'wave') m = 0.5 + 0.5 * Math.cos(2 * Math.PI * (p / 4 - j / N));
        else if (fx.type === 'pulse') m = 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(Math.PI * p));
        else if (fx.type === 'strobe') m = (p * 2) % 1 < 0.4 ? 1 : 0;
        o.i *= 1 + (m - 1) * w;
      });
    }
    const strobeOn = (this.time * 10) % 1 < 0.5;
    return out.map(o => {
      let i = o.i * this.gm;
      if (this.flash) i = 1;
      if (this.strobe && !strobeOn) i = 0;
      if (this.blackout) i = 0;
      return { i: clamp(i, 0, 1), c: o.c.map(v => clamp(v, 0, 255)) as RGB, pan: o.pan, tilt: o.tilt };
    });
  }

  // ================= แปลงเป็นค่า DMX =================
  render(live: LiveFixture[]): Uint8Array {
    const t = this.test;
    if (t.mode === 'channel') return t.values.slice();
    const dmx = new Uint8Array(513);
    this.show.fixtures.forEach((f, k) => {
      const p = profileOf(f.profile);
      if (!p.verified && !this.show.settings.sendUnverified) return;      // รุ่นที่ตารางช่องยังไม่ยืนยัน = 0 ทั้งหมด
      if (t.mode === 'fixture') {
        if (f.id === t.fixture) writeFixture(dmx, f, { i: 1, c: [255, 255, 255], pan: f.pan, tilt: f.tilt });
        return;
      }
      writeFixture(dmx, f, live[k]);
    });
    return dmx;
  }

  frame(live: LiveFixture[], dmx: Uint8Array): LiveFrame {
    let sel: LiveFixture | null = null;
    if (this.selected.size) {
      const k = this.show.fixtures.findIndex(f => this.selected.has(f.id));
      if (k >= 0) { const x = this.layered()[k]; sel = { i: x.i, c: x.c.map(Math.round) as RGB, pan: x.pan, tilt: x.tilt }; }
    }
    return {
      sel,
      fx: live, dmx,
      levels: Array.from(this.level, v => Math.round(v * 100) / 100),
      selected: [...this.selected], prog: [...this.prog.keys()], progFx: this.progFx,
      gm: this.gm, blackout: this.blackout, flash: this.flash, strobe: this.strobe, bpm: this.bpm, cue: this.cue,
      test: { mode: this.test.mode, channel: this.test.channel, value: this.test.value, fixture: this.test.fixture },
      errors: this.errors,
    };
  }

  // ================= คำสั่งจากหน้าจอ/จอย/คีย์บอร์ด =================
  apply(c: Command): void {
    const S = this.show;
    switch (c.t) {
      // ----- เลือกไฟ -----
      case 'select': {
        const ids = c.ids.filter(id => S.fixtures.some(f => f.id === id));
        if (!c.mode || c.mode === 'set') this.selected = new Set(ids);
        else for (const id of ids) {
          if (c.mode === 'add') this.selected.add(id);
          else if (this.selected.has(id)) this.selected.delete(id); else this.selected.add(id);
        }
        return;
      }
      case 'selectAll': this.selected = new Set(S.fixtures.map(f => f.id)); return;
      case 'selectNone': this.selected.clear(); return;
      case 'selectStep': {
        const ids = S.fixtures.map(f => f.id); if (!ids.length) return;
        const cur = this.selected.size === 1 ? ids.indexOf([...this.selected][0]) : -1;
        const n = cur < 0 ? (c.d > 0 ? 0 : ids.length - 1) : (cur + Math.sign(c.d) + ids.length) % ids.length;
        this.selected = new Set([ids[n]]); return;
      }

      // ----- programmer -----
      case 'intensity': for (const id of this.selected) this.progSet(id, { i: clamp(c.v, 0, 1) }); return;
      case 'intensityNudge': {
        const cur = this.currentOf();
        for (const id of this.selected) this.progSet(id, { i: clamp((cur.get(id)?.i ?? 0) + c.d, 0, 1) });
        return;
      }
      case 'color': for (const id of this.selected) this.progSet(id, { c: c.c.map(v => clamp(Math.round(v), 0, 255)) as RGB }); return;
      case 'hueNudge': {
        const cur = this.currentOf();
        for (const id of this.selected) { const x = cur.get(id); if (x) this.progSet(id, { c: rotateHue(x.c, c.d) }); }
        return;
      }
      case 'panTilt': for (const f of this.selectedMH()) this.progSet(f.id, limitAim(f, c.pan, c.tilt)); return;
      case 'panTiltNudge': {
        const cur = this.currentOf();
        for (const f of this.selectedMH()) { const x = cur.get(f.id)!; this.progSet(f.id, limitAim(f, x.pan + c.dp, x.tilt + c.dt)); }
        return;
      }
      case 'aim': for (const f of this.selectedMH()) this.progSet(f.id, aimAt(f, c.x, c.y, c.z)); return;
      case 'aimPreset': {
        const mh = this.selectedMH().sort((a, b) => a.x - b.x);
        mh.forEach((f, j) => {
          if (c.p === 'home') this.progSet(f.id, { pan: f.pan, tilt: f.tilt });
          else if (c.p === 'center') this.progSet(f.id, aimAt(f, 0, 0, 2));
          else if (c.p === 'floor') this.progSet(f.id, aimAt(f, 0, 0, 7));
          else { const hw = ROOM.w / 2 - 2; this.progSet(f.id, aimAt(f, mh.length > 1 ? -hw + (2 * hw * j) / (mh.length - 1) : 0, 0, 2)); }
        });
        return;
      }
      case 'clearProgrammer': this.prog.clear(); this.progFx = null; return;

      // ----- เอฟเฟกต์ -----
      case 'fxStart': {
        const ids = S.fixtures.filter(f => this.selected.has(f.id)).map(f => f.id);
        if (ids.length) this.progFx = { type: c.type, bpm: this.bpm, fixtures: ids };
        return;
      }
      case 'fxStop': this.progFx = null; return;
      case 'bpm': this.setBpm(c.v); return;
      case 'tap': {
        const now = this.time;
        if (this.taps.length && now - this.taps[this.taps.length - 1] > 2) this.taps = [];
        this.taps.push(now); if (this.taps.length > 6) this.taps.shift();
        if (this.taps.length >= 2) this.setBpm(60 / ((this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1)));
        return;
      }

      // ----- ซีน -----
      case 'sceneRecord': return this.record(c.slot);
      case 'sceneToggle': {
        if (!S.scenes[c.slot]) return;
        if (this.target[c.slot] > 0) this.release(c.slot);
        else this.activate(c.slot);
        return;
      }
      case 'sceneRelease': this.release(c.slot); return;
      case 'sceneReleaseAll': for (const s of [...this.order]) this.release(s); this.cue = -1; return;
      case 'sceneEdit': {
        const s = S.scenes[c.slot]; if (!s) return;
        if (c.name !== undefined) s.name = (c.name.trim() || s.name).replace(/[<>]/g, '').slice(0, 24);
        if (c.fade !== undefined && Number.isFinite(c.fade)) s.fade = clamp(c.fade, 0, 60);
        return this.changed();
      }
      case 'sceneDelete': {
        const s = S.scenes[c.slot]; if (!s) return;
        this.level[c.slot] = this.target[c.slot] = 0; this.order = this.order.filter(x => x !== c.slot);
        S.scenes[c.slot] = null; S.cues = S.cues.filter(q => q.scene !== s.id);
        return this.changed();
      }
      case 'sceneMove': {
        if (!inSlot(c.from) || !inSlot(c.to) || c.from === c.to) return;
        const a = S.scenes[c.from], b = S.scenes[c.to];
        S.scenes[c.to] = a; S.scenes[c.from] = b;
        for (const arr of [this.level, this.target, this.rate]) { const x = arr[c.from]; arr[c.from] = arr[c.to]; arr[c.to] = x; }
        this.order = this.order.map(s => (s === c.from ? c.to : s === c.to ? c.from : s));
        return this.changed();
      }
      case 'sceneLoadDemo': {
        demoScenes(S.fixtures, S.settings.fade).forEach((s, i) => { if (i < SCENE_SLOTS) { this.release(i, 0); S.scenes[i] = s; } });
        return this.changed();
      }

      // ----- Cue list -----
      case 'cueAdd': { const s = S.scenes[c.slot]; if (!s) return; S.cues.push({ scene: s.id }); return this.changed(); }
      case 'cueRemove': if (S.cues[c.index]) { S.cues.splice(c.index, 1); if (this.cue >= S.cues.length) this.cue = S.cues.length - 1; this.changed(); } return;
      case 'cueMove': {
        if (!S.cues[c.from] || c.to < 0 || c.to >= S.cues.length) return;
        const [q] = S.cues.splice(c.from, 1); S.cues.splice(c.to, 0, q); return this.changed();
      }
      case 'cueEdit': { const q = S.cues[c.index]; if (!q) return; if (c.fade === null) delete q.fade; else q.fade = clamp(c.fade, 0, 60); return this.changed(); }
      case 'cueGo': return this.cueJump(this.cue + 1);
      case 'cueBack': return this.cueJump(this.cue - 1);
      case 'cueJump': return this.cueJump(c.index);

      // ----- master -----
      case 'gm': this.gm = clamp(c.v, 0, 1); return;
      case 'blackout': this.blackout = c.on ?? !this.blackout; return;
      case 'flash': this.flash = !!c.on; return;
      case 'strobe': this.strobe = !!c.on; return;

      // ----- ผังไฟ -----
      case 'fixtureAdd': {
        const p = profileOf(c.profile);
        const id = Math.max(0, ...S.fixtures.map(f => f.id)) + 1;
        const front = S.fixtures.filter(f => f.z >= 5);
        S.fixtures.push({
          id, name: `${p.kind === 'mh' ? 'Beam' : p.kind.toUpperCase()} ${id}`, profile: p.id,
          address: nextFreeAddress(S.fixtures, p.channels.length), count: 1, spread: 0,
          x: 0, y: front[0]?.y ?? 6.6, z: front[0]?.z ?? 11, pan: 0, tilt: p.kind === 'mh' ? -55 : -60,
        });
        return this.changed();
      }
      case 'fixtureUpdate': {
        const k = S.fixtures.findIndex(f => f.id === c.id); if (k < 0) return;
        const merged = cleanFixture({ ...S.fixtures[k], ...c.patch, id: c.id }, k);
        if (merged) S.fixtures[k] = merged;
        return this.changed();
      }
      case 'fixtureRemove': {
        S.fixtures = S.fixtures.filter(f => f.id !== c.id);
        for (const s of S.scenes) if (s) { delete s.looks[c.id]; if (s.fx) { s.fx.fixtures = s.fx.fixtures.filter(x => x !== c.id); if (!s.fx.fixtures.length) delete s.fx; } }
        this.prog.delete(c.id); this.selected.delete(c.id);
        if (this.progFx) { this.progFx.fixtures = this.progFx.fixtures.filter(x => x !== c.id); if (!this.progFx.fixtures.length) this.progFx = null; }
        return this.changed();
      }
      case 'patchReset': {
        S.fixtures = defaultFixtures();
        const ids = new Set(S.fixtures.map(f => f.id));
        for (const s of S.scenes) if (s) for (const k of Object.keys(s.looks)) if (!ids.has(+k)) delete s.looks[+k];
        this.prog.clear(); this.progFx = null; this.selected.clear();
        return this.changed();
      }

      // ----- ตั้งค่า -----
      case 'settings': Object.assign(S.settings, sanitizeSettings(c.patch)); return this.changed();
      case 'showName': S.name = (c.name.trim() || S.name).slice(0, 60); return this.changed();

      // ----- ทดสอบ -----
      case 'test': this.test.mode = c.mode; return;
      case 'testChannel': {
        const ch = Math.round(clamp(c.channel, 1, 512)), v = Math.round(clamp(c.value, 0, 255));
        this.test.channel = ch; this.test.value = v; this.test.values[ch] = v; return;
      }
      case 'testFixture': if (S.fixtures.some(f => f.id === c.id)) this.test.fixture = c.id; return;
      case 'testClear': this.test.values.fill(0); this.test.value = 0; return;
    }
  }

  /** เปลี่ยนโชว์ทั้งชุด (เปิดไฟล์) */
  load(show: Show) {
    this.show = show;
    this.level.fill(0); this.target.fill(0); this.order = [];
    this.prog.clear(); this.progFx = null; this.selected.clear(); this.cue = -1;
    this.changed();
  }

  // ================= ภายใน =================
  private changed() { try { this.onShowChange(); } catch { this.errors++; } }

  private setBpm(v: number) { if (Number.isFinite(v)) { this.bpm = Math.round(clamp(v, 20, 300)); if (this.progFx) this.progFx.bpm = this.bpm; } }

  private progSet(id: number, l: Look) { this.prog.set(id, { ...(this.prog.get(id) ?? {}), ...l }); }

  private currentOf(): Map<number, Full> {
    const lay = this.layered();
    return new Map(this.show.fixtures.map((f, k) => [f.id, lay[k]]));
  }

  private selectedMH() { return this.show.fixtures.filter(f => this.selected.has(f.id) && profileOf(f.profile).kind === 'mh'); }

  private activate(slot: number, fade?: number) {
    const s = this.show.scenes[slot]; if (!s) return;
    const f = fade ?? s.fade;
    if (this.show.settings.solo) for (const o of this.order) if (o !== slot) this.release(o, f);
    this.order = this.order.filter(x => x !== slot); this.order.push(slot);
    this.target[slot] = 1; this.rate[slot] = f > 0 ? 1 / f : Infinity;
  }

  private release(slot: number, fade?: number) {
    if (!inSlot(slot)) return;
    const f = fade ?? this.show.scenes[slot]?.fade ?? 0;
    this.target[slot] = 0; this.rate[slot] = f > 0 ? 1 / f : Infinity;
    if (f <= 0) this.level[slot] = 0;
  }

  private cueJump(index: number) {
    const cues = this.show.cues;
    if (!cues.length || index < 0 || index >= cues.length) return;
    const q = cues[index], slot = this.show.scenes.findIndex(s => s?.id === q.scene);
    if (slot < 0) return;
    const fade = q.fade ?? this.show.scenes[slot]!.fade;
    for (const o of this.order) if (o !== slot) this.release(o, fade);
    this.activate(slot, fade);
    this.cue = index;
  }

  private record(slot: number) {
    if (!inSlot(slot)) return;
    const S = this.show;
    const ids = this.prog.size ? [...this.prog.keys()] : [...this.selected];
    if (!ids.length) return;
    const cur = this.currentOf();
    const looks: Record<number, Look> = {};
    for (const f of S.fixtures) {
      if (!ids.includes(f.id)) continue;
      const x = cur.get(f.id)!;
      const l: Look = { i: round3(x.i), c: x.c.map(v => Math.round(v)) as RGB };
      if (profileOf(f.profile).kind === 'mh') { l.pan = round3(x.pan); l.tilt = round3(x.tilt); }
      looks[f.id] = l;
    }
    const old = S.scenes[slot];
    const s: Scene = { id: old?.id ?? newId(), name: old?.name ?? `ซีน ${slot + 1}`, fade: old?.fade ?? S.settings.fade, looks };
    if (this.progFx) {
      const fx = { ...this.progFx, fixtures: this.progFx.fixtures.filter(id => looks[id]) };
      if (fx.fixtures.length) s.fx = fx;
    }
    S.scenes[slot] = s;
    // เปิดซีนใหม่ทันทีแล้วล้าง programmer: ภาพบนเวทีไม่กระโดด
    this.order = this.order.filter(x => x !== slot); this.order.push(slot);
    this.level[slot] = this.target[slot] = 1; this.rate[slot] = s.fade > 0 ? 1 / s.fade : Infinity;
    this.prog.clear(); this.progFx = null;
    this.changed();
  }
}

// ---------- ฟังก์ชันช่วย ----------
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const inSlot = (s: number) => Number.isInteger(s) && s >= 0 && s < SCENE_SLOTS;

function sanitizeSettings(p: Partial<Settings>): Partial<Settings> {
  const o: Partial<Settings> = {};
  if (p.solo !== undefined) o.solo = !!p.solo;
  if (p.fade !== undefined && Number.isFinite(p.fade)) o.fade = clamp(p.fade, 0, 60);
  if (p.board === 'uno' || p.board === 'esp32') o.board = p.board;
  if (typeof p.port === 'string') o.port = p.port.slice(0, 200);
  if (p.autoConnect !== undefined) o.autoConnect = !!p.autoConnect;
  if (p.sendUnverified !== undefined) o.sendUnverified = !!p.sendUnverified;
  return o;
}

export function limitAim(f: Fixture, pan: number, tilt: number): { pan: number; tilt: number } {
  const lim = panLimit(profileOf(f.profile));
  return { pan: clamp(pan, -lim, lim), tilt: clamp(tilt, TILT_MIN, TILT_MAX) };
}

/** มุม pan/tilt ที่ทำให้ Beam ชี้ไปที่จุด (x,y,z) — เลือกมุมใกล้ตำแหน่งเดิมเพื่อไม่ให้หัวหมุนอ้อม */
export function aimAt(f: Fixture, x: number, y: number, z: number) {
  const dx = x - f.x, dy = y - f.y, dz = z - f.z, sign = facing(f);
  let pan = (Math.atan2(dx, sign * dz) * 180) / Math.PI;
  const tilt = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
  while (pan - f.pan > 180) pan -= 360;
  while (pan - f.pan < -180) pan += 360;
  return limitAim(f, pan, tilt);
}

/** ทิศลำแสงในพิกัดห้อง (ใช้วาดภาพ 3D) */
export function beamDir(f: Fixture, pan: number, tilt: number): [number, number, number] {
  const pr = (pan * Math.PI) / 180, tr = (-tilt * Math.PI) / 180, s = facing(f);
  return [Math.sin(pr) * Math.cos(tr), -Math.sin(tr), s * Math.cos(pr) * Math.cos(tr)];
}

/** เขียนค่าทุกช่องของ 1 UNIT ลงบัฟเฟอร์ DMX */
export function writeFixture(dmx: Uint8Array, f: Fixture, o: { i: number; c: RGB; pan: number; tilt: number }) {
  const p = profileOf(f.profile);
  const hasDim = p.channels.some(ch => ch.role === 'dimmer');
  // มีช่อง dimmer: สีเต็มแล้วให้ dimmer คุมความสว่าง · ดับสนิท = ทุกช่องเป็น 0 (กันไฟบางโหมดที่ไม่สน dimmer)
  const k = hasDim ? (o.i > 0 ? 1 : 0) : o.i;
  let [r, g, b] = o.c;
  let w = 0;
  if (p.channels.some(ch => ch.role === 'white')) { w = Math.min(r, g, b); r -= w; g -= w; b -= w; }
  const wt = warmth(o.c);
  let pan16 = 32768, tilt16 = 32768;
  if (p.kind === 'mh') {
    const a = limitAim(f, o.pan, o.tilt);
    pan16 = Math.round(clamp(0.5 + a.pan / (p.panRange ?? 540), 0, 1) * 65535);
    tilt16 = Math.round(clamp(0.5 + (a.tilt + 90) / (p.tiltRange ?? 270), 0, 1) * 65535);
  }
  p.channels.forEach((ch, n) => {
    const a = f.address + n; if (a < 1 || a > 512) return;
    let v = 0;
    switch (ch.role) {
      case 'dimmer': v = o.i * 255; break;
      case 'red': v = r * k; break;
      case 'green': v = g * k; break;
      case 'blue': v = b * k; break;
      case 'white': v = w * k; break;
      case 'warm': v = 255 * Math.min(1, 2 * wt) * k; break;
      case 'cool': v = 255 * Math.min(1, 2 * (1 - wt)) * k; break;
      case 'pan': v = pan16 >> 8; break;
      case 'panFine': v = pan16 & 255; break;
      case 'tilt': v = tilt16 >> 8; break;
      case 'tiltFine': v = tilt16 & 255; break;
      case 'focus': v = ch.value ?? 128; break;
      default: v = ch.value ?? 0;
    }
    dmx[a] = Math.round(clamp(v, 0, 255));
  });
}

export { channelCount };
