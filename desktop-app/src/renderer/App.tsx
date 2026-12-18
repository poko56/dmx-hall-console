import { Fragment, useEffect, useRef } from 'react';
import { BOARDS } from '../core/profiles';
import { Levels, ProgramMonitor } from './components/Master';
import { Programmer } from './components/Programmer';
import { Bottom } from './components/Scenes';
import { ask, cmd, set, shallow, useApp, type Tab } from './store';
import { Icon } from './ui';
import { OutputView } from './views/OutputView';
import { Patch } from './views/Patch';

const TABS: [Tab, string, string][] = [['live', 'ควบคุมไฟ', 'sun'], ['patch', 'ผังไฟ', 'grid'], ['output', 'เชื่อมต่อบอร์ด', 'plug']];
const PILL = { off: 'ยังไม่ต่อบอร์ด', connecting: 'กำลังเชื่อมต่อ…', ready: 'ส่งสัญญาณอยู่', lost: 'การเชื่อมต่อขาด' } as const;

export function App() {
  const tab = useApp(s => s.tab);
  const platform = useApp(s => s.platform);
  const name = useApp(s => s.show?.name ?? '');
  const st = useApp(s => (s.status ? { state: s.status.state, board: s.status.board } : null), shallow);
  const blackout = useApp(s => s.frame?.blackout ?? false);
  const test = useApp(s => s.frame?.test.mode ?? 'off');
  const errors = useApp(s => s.frame?.errors ?? 0);

  return (
    <div className="app">
      <header className={'top' + (platform === 'darwin' ? ' mac' : '')}>
        <div className="brand">
          <i className="logo">DMX</i>
          <b>Hall Console</b>
          <span className="show" title="คลิกเพื่อเปลี่ยนชื่อโชว์" onClick={async () => { const v = await ask({ title: 'ชื่อโชว์', value: name, ok: 'บันทึก' }); if (v) cmd({ t: 'showName', name: v }); }}>{name}</span>
        </div>
        <nav className="ws">
          {TABS.map(([id, label, icon]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => set({ tab: id })}><Icon n={icon} size={14} />{label}</button>)}
        </nav>
        <div className="topr">
          {errors > 0 && <span className="errtag" title="ลูปคุมไฟเจอข้อผิดพลาดแต่ยังทำงานต่อ — ดูไฟล์ log">⚠ {errors}</span>}
          {st && (
            <button className="conn" onClick={() => set({ tab: 'output' })} title="ไปหน้าเชื่อมต่อบอร์ด">
              <i className={'dot ' + st.state} />
              <span>{st.state === 'off' ? PILL.off : `${BOARDS[st.board].name} · ${PILL[st.state]}`}</span>
            </button>
          )}
          <button className={'bo' + (blackout ? ' on' : '')} onClick={() => cmd({ t: 'blackout' })} title="คีย์ B">BLACKOUT</button>
        </div>
      </header>
      <div className="work">
        {test !== 'off' && (
          <div className="banner">
            <b>โหมดทดสอบทำงานอยู่</b> — ไฟออกตามหน้าทดสอบ ไม่ใช่ตามโชว์
            <button className="btn sm" onClick={() => cmd({ t: 'test', mode: 'off' })}>กลับโชว์ปกติ</button>
          </div>
        )}
        <main>
          {/* ภาพ 3D ไม่ถูกทำลายเมื่อสลับแท็บ (สร้างใหม่ช้า) */}
          <div className="live" style={{ display: tab === 'live' ? undefined : 'none' }}>
            <Programmer />
            <ProgramMonitor />
            <Bottom />
            <Levels />
          </div>
          {tab === 'patch' && <Patch />}
          {tab === 'output' && <OutputView />}
        </main>
      </div>
      <Overlays />
    </div>
  );
}

function Overlays() {
  const t = useApp(s => s.toast);
  const modal = useApp(s => s.modal);
  const menu = useApp(s => s.menu);
  const help = useApp(s => s.help);
  return (
    <>
      {t && <div key={t.id} className={'toast ' + t.kind}><Icon n={t.kind === 'ok' ? 'eye' : 'bolt'} size={14} />{t.text}</div>}
      {modal && <ModalBox />}
      {menu && (
        <div className="scrim" style={{ background: 'transparent' }} onMouseDown={() => set({ menu: null })} onContextMenu={e => { e.preventDefault(); set({ menu: null }); }}>
          <div className="ctx" style={{ left: Math.min(menu.x, innerWidth - 210), top: Math.min(menu.y, innerHeight - menu.items.length * 34 - 12) }} onMouseDown={e => e.stopPropagation()}>
            {menu.items.map(it => <button key={it.label} className={it.danger ? 'danger' : ''} disabled={it.disabled} onClick={() => { set({ menu: null }); it.run(); }}>{it.label}</button>)}
          </div>
        </div>
      )}
      {help && <Help />}
    </>
  );
}

function ModalBox() {
  const m = useApp(s => s.modal)!;
  const input = useRef<HTMLInputElement>(null);
  const done = (v: string | null) => { set({ modal: null }); m.resolve(v); };
  useEffect(() => { input.current?.select(); }, []);
  return (
    <div className="scrim" onMouseDown={() => done(null)}>
      <form className="modal" onMouseDown={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); done(m.value !== undefined ? input.current!.value : ''); }}
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } }}>
        <h3>{m.title}</h3>
        {m.detail && <p>{m.detail}</p>}
        {m.value !== undefined && <input ref={input} autoFocus type={m.input ?? 'text'} step="any" defaultValue={m.value} maxLength={60} />}
        <div className="actions">
          <button type="button" className="btn pill" onClick={() => done(null)}>ยกเลิก</button>
          <button type="submit" className={'btn ' + (m.danger ? 'danger solid' : 'cta')} autoFocus={m.value === undefined}>{m.ok ?? 'ตกลง'}</button>
        </div>
      </form>
    </div>
  );
}

const KEYS: [string, string][] = [
  ['Space', 'GO (คิวถัดไป)'], ['Shift + Space', 'BACK (คิวก่อนหน้า)'], ['1 … 0', 'เปิด/ปิดซีน 1–10 ของหน้านี้'], ['Shift + 1 … 0', 'ซีน 11–20'],
  ['[  ]', 'เปลี่ยนหน้าซีน'], ['B', 'Blackout'], ['F (กดค้าง)', 'Flash เต็มดวง'], ['S (กดค้าง)', 'Strobe'],
  ['R', 'บันทึกเป็นซีน'], ['Esc', 'ล้าง programmer / ยกเลิก'], ['Ctrl/⌘ + A', 'เลือกไฟทั้งหมด'],
  ['← →', 'เลือกไฟดวงก่อน/ถัดไป'], ['↑ ↓', 'ความสว่าง ±5%'], ['Ctrl/⌘ + 1 2 3', 'สลับหน้า ควบคุม / ผังไฟ / บอร์ด'],
  ['จอยเกม', 'ก้านซ้าย = ทิศ Beam · ก้านขวา = ความสว่าง · A = GO · B = BACK · X = Flash · Y = Blackout · LB/RB = เลือกไฟ'],
];

function Help() {
  return (
    <div className="scrim" onMouseDown={() => set({ help: false })}>
      <div className="modal help" onMouseDown={e => e.stopPropagation()}>
        <h3>คีย์ลัด</h3>
        <div className="keys">{KEYS.map(([k, v]) => <Fragment key={k}><span><kbd>{k}</kbd></span><span>{v}</span></Fragment>)}</div>
        <div className="actions"><button className="btn" onClick={() => set({ help: false })}>ปิด</button></div>
      </div>
    </div>
  );
}
