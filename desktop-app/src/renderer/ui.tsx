// ชิ้นส่วนหน้าจอที่ใช้ซ้ำ: แผง (panel) ไอคอน ค่าแบบลากปรับ (scrub)
import { useRef, useState, type ReactNode } from 'react';

// ---------------- ไอคอน (เส้น 1.5px, กรอบ 16×16) ----------------
const P: Record<string, ReactNode> = {
  play: <path d="M5 3.5v9l7.5-4.5z" fill="currentColor" stroke="none" />,
  back: <><path d="M4 3.5v9" /><path d="M12 3.5v9L5.5 8z" fill="currentColor" stroke="none" /></>,
  stop: <rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" stroke="none" />,
  rec: <circle cx="8" cy="8" r="4.5" fill="currentColor" stroke="none" />,
  cube: <><path d="M8 1.8 14 5v6l-6 3.2L2 11V5z" /><path d="M2 5l6 3.2L14 5M8 8.2v6" /></>,
  grid: <><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></>,
  plug: <><path d="M6 2v3M10 2v3" /><path d="M4 5h8v2.5a4 4 0 0 1-8 0z" /><path d="M8 11.5V14" /></>,
  menu: <path d="M3 4.5h10M3 8h10M3 11.5h10" />,
  chev: <path d="M5 6.5 8 9.5l3-3" />,
  bolt: <path d="M9 1.8 3.5 9H8l-1 5.2L12.5 7H8z" fill="currentColor" stroke="none" />,
  target: <><circle cx="8" cy="8" r="5.5" /><circle cx="8" cy="8" r="2" /><path d="M8 0.8v2.4M8 12.8v2.4M0.8 8h2.4M12.8 8h2.4" /></>,
  plus: <path d="M8 3v10M3 8h10" />,
  x: <path d="M4 4l8 8M12 4l-8 8" />,
  up: <path d="M4.5 9.5 8 6l3.5 3.5" />,
  down: <path d="M4.5 6.5 8 10l3.5-3.5" />,
  refresh: <><path d="M13 8a5 5 0 1 1-1.5-3.6" /><path d="M13 2.5v3h-3" /></>,
  sun: <><circle cx="8" cy="8" r="2.8" /><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M3.4 12.6l1.3-1.3M11.3 4.7l1.3-1.3" /></>,
  layers: <><path d="M8 2 14 5.2 8 8.4 2 5.2z" /><path d="M2 8.2l6 3.2 6-3.2M2 11l6 3.2 6-3.2" /></>,
  list: <path d="M5.5 4.5H13M5.5 8H13M5.5 11.5H13M3 4.5h.01M3 8h.01M3 11.5h.01" />,
  eye: <><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z" /><circle cx="8" cy="8" r="2" /></>,
  release: <><path d="M3 13 13 3" /><circle cx="8" cy="8" r="5.5" /></>,
  palette: <><path d="M8 1.8a6.2 6.2 0 1 0 0 12.4c1 0 1.2-.8.8-1.5-.5-.8 0-1.7 1-1.7h1.6a2.8 2.8 0 0 0 2.8-2.8C14.2 4.6 11.4 1.8 8 1.8z" /><circle cx="5" cy="7" r=".8" fill="currentColor" /><circle cx="8" cy="4.8" r=".8" fill="currentColor" /><circle cx="11" cy="7" r=".8" fill="currentColor" /></>,
  move: <><path d="M8 1.5v13M1.5 8h13" /><path d="M6 3.5 8 1.5l2 2M6 12.5l2 2 2-2M3.5 6 1.5 8l2 2M12.5 6l2 2-2 2" /></>,
  wave: <path d="M1.5 8c1.6-4 3.2-4 4.8 0s3.2 4 4.8 0 2.4-3 3.4-1.5" />,
};
export function Icon({ n, size = 16 }: { n: keyof typeof P | string; size?: number }) {
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {P[n]}
    </svg>
  );
}

// ---------------- แผง ----------------
export interface TabDef { id: string; label: ReactNode }
export function Panel({ tabs, active, onTab, tools, className, children }: {
  tabs: TabDef[]; active?: string; onTab?: (id: string) => void; tools?: ReactNode; className?: string; children: ReactNode;
}) {
  const cur = active ?? tabs[0]?.id;
  return (
    <section className={'panel ' + (className ?? '')}>
      <header className="ph">
        <nav className="ptabs">
          {tabs.map(t => (
            <button key={t.id} className={'ptab' + (t.id === cur ? ' on' : '')} onClick={() => onTab?.(t.id)}>{t.label}</button>
          ))}
        </nav>
        <div className="ptools">{tools}</div>
      </header>
      <div className="pbody">{children}</div>
    </section>
  );
}

/** หัวข้อย่อยพับได้ แบบ Effect Controls */
export function Group({ title, right, children, open: open0 = true, disabled, className }: { title: ReactNode; right?: ReactNode; children: ReactNode; open?: boolean; disabled?: boolean; className?: string }) {
  const [open, setOpen] = useState(open0);
  return (
    <div className={'grp' + (disabled ? ' off' : '') + (className ? ' ' + className : '') + (open ? '' : ' closed')}>
      <div className="grp-h" onClick={() => setOpen(!open)}>
        <span className={'tw' + (open ? ' open' : '')}><Icon n="chev" size={12} /></span>
        <span className="grp-t">{title}</span>
        <span className="grp-r" onClick={e => e.stopPropagation()}>{right}</span>
      </div>
      {open && <div className="grp-b">{children}</div>}
    </div>
  );
}

// ---------------- ค่าแบบลากปรับ (ลากซ้าย-ขวา หรือคลิกเพื่อพิมพ์) ----------------
export function Scrub({ value, min, max, step = 1, digits = 0, unit = '', disabled, onChange, title }: {
  value: number; min: number; max: number; step?: number; digits?: number; unit?: string; disabled?: boolean;
  onChange: (v: number) => void; title?: string;
}) {
  const [edit, setEdit] = useState(false);
  const drag = useRef<{ x: number; v: number; moved: boolean } | null>(null);
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  if (edit) {
    return <input className="scrub-in" autoFocus type="number" defaultValue={value.toFixed(digits)} step={step}
      onBlur={e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) onChange(clamp(v)); setEdit(false); }}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEdit(false); }} />;
  }
  return (
    <span className={'scrub' + (disabled ? ' dis' : '')} title={title ?? 'ลากซ้าย-ขวาเพื่อปรับ · คลิกเพื่อพิมพ์'}
      onPointerDown={e => { if (disabled) return; (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, v: value, moved: false }; }}
      onPointerMove={e => {
        const d = drag.current; if (!d) return;
        const dx = e.clientX - d.x; if (Math.abs(dx) > 2) d.moved = true;
        if (d.moved) onChange(clamp(Math.round((d.v + dx * step * (e.shiftKey ? 10 : 1)) / step) * step));
      }}
      onPointerUp={() => { const d = drag.current; drag.current = null; if (d && !d.moved && !disabled) setEdit(true); }}>
      {disabled ? '—' : value.toFixed(digits)}{!disabled && unit && <i>{unit}</i>}
    </span>
  );
}

/** แถบเลื่อนที่ระบายสีตามค่า */
export function Slider({ value, min = 0, max = 100, onChange, disabled }: { value: number; min?: number; max?: number; onChange: (v: number) => void; disabled?: boolean }) {
  const p = ((value - min) / (max - min)) * 100;
  return <input type="range" min={min} max={max} value={value} disabled={disabled} style={{ ['--p' as string]: p + '%' }} onChange={e => onChange(+e.target.value)} />;
}
