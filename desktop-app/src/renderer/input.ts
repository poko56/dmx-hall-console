// คีย์บอร์ดและจอยเกม → คำสั่ง
import { PAGE_SIZE, SCENE_SLOTS } from '../core/types';
import { cmd, get, set, toast } from './store';

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement;
  return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
};

export function installKeys() {
  const held = new Set<string>();
  addEventListener('keydown', e => {
    const s = get();
    if (s.modal || s.help) { if (e.key === 'Escape') set({ help: false }); return; }
    if (typing(e)) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod) {
      if (e.key.toLowerCase() === 'a' && s.tab === 'live') { e.preventDefault(); cmd({ t: 'selectAll' }); }
      return;
    }
    const code = e.code;
    if (e.repeat && !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    // ปลดโฟกัสปุ่มก่อน ไม่ให้ Space ไปกดปุ่มที่เพิ่งคลิกซ้ำ
    if (code === 'Space') { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.(); cmd({ t: e.shiftKey ? 'cueBack' : 'cueGo' }); return; }
    if (/^Digit\d$/.test(code) && s.tab === 'live') {
      const d = +code.slice(5), i = (d === 0 ? 9 : d - 1) + (e.shiftKey ? 10 : 0);
      const slot = s.page * PAGE_SIZE + i;
      if (s.record) { cmd({ t: 'sceneRecord', slot }); set({ record: false }); toast(`บันทึกซีน ${slot + 1} แล้ว`); }
      else cmd({ t: 'sceneToggle', slot });
      return;
    }
    switch (e.key.toLowerCase()) {
      case 'b': cmd({ t: 'blackout' }); break;
      case 'f': held.add('f'); cmd({ t: 'flash', on: true }); break;
      case 's': held.add('s'); cmd({ t: 'strobe', on: true }); break;
      case 'r': if (s.tab === 'live') set({ record: !s.record, bottom: 'scenes' }); break;
      case 'escape': if (s.aim) set({ aim: false }); else if (s.record) set({ record: false }); else cmd({ t: 'clearProgrammer' }); break;
      case '[': set({ page: (s.page + SCENE_SLOTS / PAGE_SIZE - 1) % (SCENE_SLOTS / PAGE_SIZE) }); break;
      case ']': set({ page: (s.page + 1) % (SCENE_SLOTS / PAGE_SIZE) }); break;
      case 'arrowleft': if (s.tab === 'live') { e.preventDefault(); cmd({ t: 'selectStep', d: -1 }); } break;
      case 'arrowright': if (s.tab === 'live') { e.preventDefault(); cmd({ t: 'selectStep', d: 1 }); } break;
      case 'arrowup': if (s.tab === 'live') { e.preventDefault(); cmd({ t: 'intensityNudge', d: 0.05 }); } break;
      case 'arrowdown': if (s.tab === 'live') { e.preventDefault(); cmd({ t: 'intensityNudge', d: -0.05 }); } break;
      case '?': set({ help: true }); break;
    }
  });
  addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    if (k === 'f' && held.delete('f')) cmd({ t: 'flash', on: false });
    if (k === 's' && held.delete('s')) cmd({ t: 'strobe', on: false });
  });
  // หน้าต่างเสียโฟกัสระหว่างกดค้าง → ปล่อย flash/strobe
  addEventListener('blur', () => {
    if (held.delete('f')) cmd({ t: 'flash', on: false });
    if (held.delete('s')) cmd({ t: 'strobe', on: false });
  });
}

// ---------- จอยเกม (Xbox/PlayStation layout มาตรฐาน) ----------
export function installGamepad() {
  const prev: boolean[] = [];
  let last = performance.now();
  const loop = () => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    const pad = [...(navigator.getGamepads?.() ?? [])].find(p => p && p.connected);
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
      const lx = dz(pad.axes[0] ?? 0), ly = dz(pad.axes[1] ?? 0), ry = dz(pad.axes[3] ?? 0);
      if (lx || ly) cmd({ t: 'panTiltNudge', dp: lx * 90 * dt, dt: -ly * 60 * dt });
      if (ry) cmd({ t: 'intensityNudge', d: -ry * 0.8 * dt });
      const b = pad.buttons.map(x => x.pressed);
      const edge = (i: number) => b[i] && !prev[i];
      if (edge(0)) cmd({ t: 'cueGo' });
      if (edge(1)) cmd({ t: 'cueBack' });
      if (b[2] !== prev[2]) cmd({ t: 'flash', on: !!b[2] });
      if (edge(3)) cmd({ t: 'blackout' });
      if (edge(4)) cmd({ t: 'selectStep', d: -1 });
      if (edge(5)) cmd({ t: 'selectStep', d: 1 });
      if (edge(14)) set({ page: Math.max(0, get().page - 1) });
      if (edge(15)) set({ page: Math.min(SCENE_SLOTS / PAGE_SIZE - 1, get().page + 1) });
      b.forEach((v, i) => (prev[i] = v));
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
