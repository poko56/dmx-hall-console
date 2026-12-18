import { describe, expect, it } from 'vitest';
import { aimAt, beamDir, Engine } from '../src/core/engine';
import { profileOf } from '../src/core/profiles';
import { blackoutFrame, LineReader, parsePong, pingFrame, Scheduler, setFrame } from '../src/core/protocol';
import { addressProblems, cleanShow, defaultShow } from '../src/core/show';
import type { Show } from '../src/core/types';

const step = (e: Engine, sec: number) => { for (let t = 0; t < sec; t += 1 / 60) e.tick(1 / 60); };
const out = (e: Engine) => { const l = e.compose(); return { live: l, dmx: e.render(l) }; };
const fresh = (): { e: Engine; s: Show } => { const s = defaultShow(); return { e: new Engine(s), s }; };
const par = (s: Show) => s.fixtures.find(f => f.profile === 'spc540n2')!;
const mh = (s: Show) => s.fixtures.find(f => f.profile === 'ga082')!;

describe('protocol', () => {
  it('builds frames with checksum like the firmware', () => {
    expect([...pingFrame()]).toEqual([0xa5, 3, 0, 3]);
    expect([...blackoutFrame()]).toEqual([0xa5, 2, 0, 2]);
    const f = setFrame(300, [255, 1]);
    // A5 01 len=5 | 01 2C 02 FF 01 | (1+5+1+44+2+255+1)&FF
    expect([...f]).toEqual([0xa5, 1, 5, 1, 44, 2, 255, 1, (1 + 5 + 1 + 44 + 2 + 255 + 1) & 0xff]);
  });

  it('scheduler sends whole universe, then only changes, within bandwidth', () => {
    const sc = new Scheduler(57600, 256, 32);
    const dmx = new Uint8Array(513);
    let frames: Uint8Array[] = [], t = 0, bytes = 0;
    for (let k = 0; k < 30; k++) { t += 16; const f = sc.plan(dmx, t, 16); frames.push(...f); bytes += f.reduce((n, x) => n + x.length, 0); }
    expect(frames.length).toBe(8);                         // ครบ 256 ช่อง = 8 ก้อน
    expect(bytes / (30 * 16 / 1000)).toBeLessThan(57600 / 10);
    dmx[40] = 200;
    frames = sc.plan(dmx, t + 16, 16);
    expect(frames.length).toBe(1);
    expect(frames[0][3] << 8 | frames[0][4]).toBe(33);       // ก้อนที่มีช่อง 40 เริ่มที่ 33
    expect(frames[0][5]).toBe(32);
  });

  it('scheduler refreshes unchanged chunks every second', () => {
    const sc = new Scheduler(115200, 512, 64);
    const dmx = new Uint8Array(513);
    let t = 0;
    for (let k = 0; k < 20; k++) sc.plan(dmx, (t += 16), 16);
    expect(sc.plan(dmx, (t += 16), 16).length).toBe(0);
    let n = 0;
    for (let k = 0; k < 70; k++) n += sc.plan(dmx, (t += 16), 16).length;
    expect(n).toBeGreaterThanOrEqual(8);
  });

  it('reads reply lines and PONG', () => {
    const r = new LineReader();
    expect(r.push('READY DMX-BR')).toEqual([]);
    expect(r.push('IDGE v2\r\nPONG DMX-BRIDGE ESP32 v1 ch=512 ok=10 bad=2 host=web\n')).toEqual(['READY DMX-BRIDGE v2', 'PONG DMX-BRIDGE ESP32 v1 ch=512 ok=10 bad=2 host=web']);
    expect(parsePong('PONG DMX-BRIDGE ESP32 v1 ch=512 ok=10 bad=2 host=web')).toEqual({ firmware: 'DMX-BRIDGE ESP32 v1', channels: 512, ok: 10, bad: 2 });
  });
});

describe('engine', () => {
  it('default show patch has no address conflicts and fits 256 channels', () => {
    const s = defaultShow();
    expect(s.fixtures.length).toBe(16);
    expect(s.fixtures.reduce((n, f) => n + f.count, 0)).toBe(41);
    expect(addressProblems(s.fixtures, 256).size).toBe(0);
  });

  it('starts dark: everything 0', () => {
    const { e } = fresh();
    expect(out(e).dmx.every(v => v === 0)).toBe(true);
  });

  it('programmer sets PAR dimmer and color', () => {
    const { e, s } = fresh();
    const p = par(s);
    e.apply({ t: 'select', ids: [p.id] });
    e.apply({ t: 'intensity', v: 1 });
    e.apply({ t: 'color', c: [255, 0, 128] });
    const { dmx } = out(e);
    expect([...dmx.slice(p.address, p.address + 6)]).toEqual([255, 255, 0, 128, 0, 0]);
  });

  it('scene fades in over its fade time and out again', () => {
    const { e, s } = fresh();
    const p = par(s);
    e.apply({ t: 'sceneEdit', slot: 2, fade: 2 });           // 'PAR น้ำเงิน'
    e.apply({ t: 'sceneToggle', slot: 2 });
    step(e, 1);
    const mid = out(e).dmx[p.address];
    expect(mid).toBeGreaterThan(100); expect(mid).toBeLessThan(155);
    step(e, 1.2);
    expect(out(e).dmx[p.address]).toBe(255);
    e.apply({ t: 'sceneToggle', slot: 2 });
    step(e, 2.2);
    expect(out(e).dmx[p.address]).toBe(0);
  });

  it('grand master, blackout and flash', () => {
    const { e, s } = fresh();
    const p = par(s);
    e.apply({ t: 'sceneEdit', slot: 2, fade: 0 });
    e.apply({ t: 'sceneToggle', slot: 2 }); e.tick(0.02);
    e.apply({ t: 'gm', v: 0.5 });
    expect(out(e).dmx[p.address]).toBe(128);
    e.apply({ t: 'blackout', on: true });
    expect(out(e).dmx[p.address]).toBe(0);
    e.apply({ t: 'flash', on: true });
    expect(out(e).dmx[p.address]).toBe(0);                 // blackout ชนะ flash
    e.apply({ t: 'blackout', on: false });
    expect(out(e).dmx[p.address]).toBe(255);
  });

  it('records programmer into a scene and keeps the look on stage', () => {
    const { e, s } = fresh();
    const p = par(s);
    e.apply({ t: 'select', ids: [p.id] });
    e.apply({ t: 'intensity', v: 0.6 });
    e.apply({ t: 'color', c: [0, 255, 0] });
    const before = out(e).dmx.slice();
    e.apply({ t: 'sceneRecord', slot: 30 });
    expect(s.scenes[30]?.looks[p.id]).toEqual({ i: 0.6, c: [0, 255, 0] });
    expect(out(e).dmx).toEqual(before);                     // ไม่กระพริบหลังบันทึก
    e.apply({ t: 'sceneToggle', slot: 30 });
    step(e, 3);
    expect(out(e).dmx[p.address]).toBe(0);
  });

  it('cue list GO crossfades between scenes', () => {
    const { e, s } = fresh();
    e.apply({ t: 'cueAdd', slot: 2 });  // PAR น้ำเงิน
    e.apply({ t: 'cueAdd', slot: 4 });  // พิธีกร (Molefay)
    e.apply({ t: 'cueEdit', index: 0, fade: 0 });
    e.apply({ t: 'cueEdit', index: 1, fade: 0 });
    e.apply({ t: 'cueGo' }); e.tick(0.02);
    const p = par(s), m = s.fixtures.find(f => f.profile === 'spc105p')!;
    expect(out(e).dmx[p.address]).toBe(255);
    e.apply({ t: 'cueGo' }); e.tick(0.02);
    expect(out(e).dmx[p.address]).toBe(0);
    expect(out(e).dmx[m.address]).toBe(255);
    expect(e.frame(e.compose(), new Uint8Array(513)).cue).toBe(1);
  });

  it('unverified moving head stays at 0 until allowed', () => {
    const { e, s } = fresh();
    const m = mh(s);
    e.apply({ t: 'select', ids: [m.id] });
    e.apply({ t: 'intensity', v: 1 });
    expect(out(e).dmx.slice(m.address, m.address + 16).every(v => v === 0)).toBe(true);
    e.apply({ t: 'settings', patch: { sendUnverified: true } });
    const d = out(e).dmx;
    expect(d[m.address + 7]).toBe(255);                    // dimmer = ช่อง 8
    expect(d[m.address + 6]).toBe(255);                    // shutter open
  });

  it('aims moving head down at a point and never above -10° tilt', () => {
    const { s } = fresh();
    const m = mh(s);
    const a = aimAt(m, m.x, 0, m.z + 0.001);
    expect(a.tilt).toBeLessThan(-80);
    const d = beamDir(m, a.pan, a.tilt);
    expect(d[1]).toBeLessThan(-0.95);
    const up = aimAt(m, 0, 20, 0);
    expect(up.tilt).toBe(-10);
  });

  it('rejects broken show files safely', () => {
    expect(() => cleanShow(null)).toThrow();
    const s = cleanShow({ fixtures: [{ id: 1, profile: 'nope', address: 9999, x: 'a' }, null], scenes: [{ name: '<x>', looks: { 1: { i: 5, c: [999, -1, 3] }, 99: { i: 1 } } }], cues: [{ scene: 'missing' }] });
    expect(s.fixtures[0].address).toBe(512);
    expect(s.fixtures[0].profile).toBe('spc540n2');
    expect(s.scenes[0]?.name).toBe('x');
    expect(s.scenes[0]?.looks[1]).toEqual({ i: 1, c: [255, 0, 3] });
    expect(s.scenes[0]?.looks[99]).toBeUndefined();
    expect(s.cues.length).toBe(0);
    expect(s.scenes.length).toBe(80);
  });

  it('effects run on top of scenes', () => {
    const { e, s } = fresh();
    const pars = s.fixtures.filter(f => profileOf(f.profile).kind === 'par');
    e.apply({ t: 'select', ids: pars.map(f => f.id) });
    e.apply({ t: 'intensity', v: 1 });
    e.apply({ t: 'fxStart', type: 'chase' });
    const seen = new Set<string>();
    for (let k = 0; k < 60; k++) { e.tick(1 / 60); const d = out(e).dmx; seen.add(pars.map(p => d[p.address] > 200 ? 1 : 0).join('')); }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('survives garbage commands', () => {
    const { e } = fresh();
    const bad = [{ t: 'nope' }, { t: 'sceneToggle', slot: 999 }, { t: 'sceneMove', from: -1, to: 3 }, { t: 'cueJump', index: 50 },
      { t: 'color', c: [NaN, 1, 2] }, { t: 'gm', v: NaN }, { t: 'testChannel', channel: 9999, value: 1e9 }];
    for (const c of bad) e.apply(c as never);
    const { dmx } = out(e);
    expect(dmx.length).toBe(513);
    expect([...dmx].every(v => v >= 0 && v <= 255)).toBe(true);
  });
});
