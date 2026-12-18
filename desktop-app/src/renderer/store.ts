// สถานะฝั่งหน้าจอ (เบามาก: ค่าจริงทั้งหมดอยู่ที่ main process)
import { useEffect, useRef, useState } from 'react';
import type { Command } from '../core/engine';
import type { LiveFrame, OutputStatus, RGB, Scene, Show } from '../core/types';

export type Tab = 'live' | 'patch' | 'output';

export interface Modal {
  title: string;
  detail?: string;
  /** มีค่า = แสดงช่องกรอก */
  value?: string;
  input?: 'text' | 'number';
  ok?: string;
  danger?: boolean;
  resolve: (v: string | null) => void;
}

export interface Menu { x: number; y: number; items: { label: string; danger?: boolean; disabled?: boolean; run: () => void }[] }

export interface State {
  show: Show | null;
  frame: LiveFrame | null;
  status: OutputStatus | null;
  tab: Tab;
  page: number;
  record: boolean;
  aim: boolean;
  bottom: 'scenes' | 'cues';
  toast: { text: string; id: number; kind: 'ok' | 'warn' | 'err' } | null;
  modal: Modal | null;
  menu: Menu | null;
  help: boolean;
  version: string;
  platform: string;
}

let state: State = {
  show: null, frame: null, status: null, tab: 'live', page: 0, record: false, aim: false, bottom: 'scenes',
  toast: null, modal: null, menu: null, help: false, version: '', platform: '',
};
const listeners = new Set<() => void>();

export const get = () => state;
export function set(p: Partial<State>) { state = { ...state, ...p }; for (const l of listeners) l(); }

/** อ่านค่าจาก store แล้ววาดใหม่เฉพาะเมื่อค่าที่เลือกเปลี่ยน */
export function useApp<T>(sel: (s: State) => T, eq: (a: T, b: T) => boolean = Object.is): T {
  const [v, setV] = useState(() => sel(state));
  const cur = useRef(v); cur.current = v;
  const selRef = useRef(sel); selRef.current = sel;
  useEffect(() => {
    const l = () => { const n = selRef.current(state); if (!eq(cur.current, n)) { cur.current = n; setV(() => n); } };
    listeners.add(l); l();
    return () => { listeners.delete(l); };
  }, []);
  return v;
}

export const shallow = <T,>(a: T, b: T): boolean => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};
export const sameArr = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

export const cmd = (c: Command) => window.api.send(c);

let toastId = 0;
export function toast(text: string, kind: 'ok' | 'warn' | 'err' = 'ok') {
  const id = ++toastId;
  set({ toast: { text, id, kind } });
  setTimeout(() => { if (state.toast?.id === id) set({ toast: null }); }, kind === 'ok' ? 2200 : 4000);
}

export function ask(m: Omit<Modal, 'resolve'>): Promise<string | null> {
  return new Promise(resolve => set({ modal: { ...m, resolve } }));
}
export async function confirmBox(title: string, detail: string, ok = 'ตกลง', danger = false) {
  return (await ask({ title, detail, ok, danger })) !== null;
}

/** สีตัวแทนของซีน (เฉลี่ยตามความสว่าง) */
export function sceneColor(s: Scene): RGB | null {
  let r = 0, g = 0, b = 0, w = 0;
  for (const l of Object.values(s.looks)) {
    const k = (l.i ?? 1) + 0.05;
    if (!l.c) continue;
    r += l.c[0] * k; g += l.c[1] * k; b += l.c[2] * k; w += k;
  }
  if (!w) return null;
  const c: RGB = [r / w, g / w, b / w];
  const m = Math.max(...c, 1);
  return c.map(v => (v / m) * 235 + 20) as RGB;
}
