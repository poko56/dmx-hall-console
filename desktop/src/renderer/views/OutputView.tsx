import { useCallback, useEffect, useState } from 'react';
import { BOARDS } from '../../core/profiles';
import type { BoardId, PortInfo, TestMode } from '../../core/types';
import { cmd, confirmBox, shallow, toast, useApp } from '../store';
import { Panel } from '../ui';
import type { ReactNode } from 'react';

function Card({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) {
  return <Panel className="card" tabs={[{ id: 'c', label: title }]} tools={tools}><div className="pad-body">{children}</div></Panel>;
}

const STATE_TEXT = { off: 'ยังไม่เชื่อมต่อ', connecting: 'กำลังเชื่อมต่อ…', ready: 'พร้อมส่งสัญญาณ', lost: 'การเชื่อมต่อขาด' } as const;

export function OutputView() {
  return (
    <div className="page output">
      <div className="ocol"><Connect /><Status /><Settings /></div>
      <div className="ocol"><Test /><Monitor /><Wiring /></div>
    </div>
  );
}

function Connect() {
  const st = useApp(s => s.status);
  const settings = useApp(s => s.show?.settings);
  const [ports, setPorts] = useState<PortInfo[]>([]);
  const [path, setPath] = useState('');
  const [board, setBoard] = useState<BoardId>(settings?.board ?? 'esp32');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const list = await window.api.listPorts();
    setPorts(list);
    setPath(p => (list.some(x => x.path === p) ? p : list.find(x => x.path === settings?.port)?.path ?? list.find(x => x.likely)?.path ?? list[0]?.path ?? ''));
  }, [settings?.port]);
  useEffect(() => { void refresh(); const t = setInterval(refresh, 4000); return () => clearInterval(t); }, [refresh]);
  useEffect(() => { if (settings) setBoard(settings.board); }, [settings?.board]);
  const active = st && st.state !== 'off';

  return (
    <Card title="บอร์ด">
      <div className="seg">
        {(Object.keys(BOARDS) as BoardId[]).map(b => (
          <button key={b} className={board === b ? 'on' : ''} disabled={!!active} onClick={() => setBoard(b)}>
            {BOARDS[b].name} <span className="dim">· {BOARDS[b].channels} ช่อง</span>
          </button>
        ))}
      </div>
      <div className="row">
        <select className="grow" value={path} disabled={!!active} onChange={e => setPath(e.target.value)}>
          {ports.length === 0 && <option value="">ไม่พบพอร์ต — เสียบสาย USB</option>}
          {ports.map(p => <option key={p.path} value={p.path}>{p.likely ? '● ' : ''}{p.label}</option>)}
        </select>
        <button className="btn icon" title="ค้นหาพอร์ตใหม่" disabled={!!active} onClick={refresh}>↻</button>
      </div>
      <div className="row">
        {!active ? (
          <button className="btn primary grow" disabled={!path || busy} onClick={async () => { setBusy(true); await window.api.connect(path, board); setBusy(false); }}>เชื่อมต่อ</button>
        ) : (
          <button className="btn danger grow" onClick={async () => {
            if (st?.state === 'ready' && !(await confirmBox('ตัดการเชื่อมต่อ?', 'บอร์ดจะได้รับคำสั่งดับไฟทั้งหมดก่อนตัด', 'ตัดและดับไฟ', true))) return;
            await window.api.disconnect(); toast('ตัดการเชื่อมต่อแล้ว');
          }}>{st?.state === 'ready' ? 'ตัดการเชื่อมต่อ' : 'หยุดเชื่อมต่อ'}</button>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={settings?.autoConnect ?? true} onChange={e => cmd({ t: 'settings', patch: { autoConnect: e.target.checked } })} />
        เปิดโปรแกรมหรือเสียบสายแล้วต่อพอร์ตเดิมอัตโนมัติ
      </label>
      <div className="info">เฟิร์มแวร์: <b>{BOARDS[board].firmware}</b> · ความเร็ว {BOARDS[board].baud} baud<br />
        ถ้าเชื่อมต่อไม่ได้: ปิด Arduino IDE / Serial Monitor ก่อน เพราะใช้พอร์ตเดียวกัน</div>
    </Card>
  );
}

function Status() {
  const st = useApp(s => s.status, shallow);
  if (!st) return null;
  return (
    <Card title="สถานะ">
      <div className="state-big"><i className={'dot ' + st.state} />{STATE_TEXT[st.state]}</div>
      {st.error && <div className="err">{st.error}</div>}
      <div className="kv num">
        <span>บอร์ด</span><span>{BOARDS[st.board].name} {st.path && <span className="dim">· {st.path}</span>}</span>
        <span>เฟิร์มแวร์</span><span>{st.firmware || '—'}</span>
        <span>ตอบล่าสุด</span><span>{st.replyAge < 0 ? '—' : st.replyAge === 0 ? 'เมื่อสักครู่' : `${st.replyAge} วินาทีที่แล้ว`}</span>
        <span>เฟรมดี / เสีย</span><span>{st.ok} / <span style={{ color: st.bad ? 'var(--accent)' : undefined }}>{st.bad}</span></span>
        <span>ส่งข้อมูล</span><span>{st.bytesPerSec} ไบต์/วินาที</span>
        <span>ข้อความจากบอร์ด</span><span style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 12, wordBreak: 'break-all' }}>{st.line || '—'}</span>
      </div>
      <div className="info">บอร์ดดับไฟเองถ้าไม่ได้ยินโปรแกรมเกิน 5 วินาที (เช่น สายหลุด) · สายกลับมาโปรแกรมต่อใหม่และส่งค่าเดิมให้อัตโนมัติ</div>
    </Card>
  );
}

function Test() {
  const test = useApp(s => s.frame?.test, shallow);
  const fixtures = useApp(s => s.show?.fixtures ?? []);
  const mode = test?.mode ?? 'off';
  const setMode = (m: TestMode) => cmd({ t: 'test', mode: m });
  const ch = test?.channel ?? 1, val = test?.value ?? 0;
  return (
    <Card title="ทดสอบไฟ">
      <div className="seg">
        <button className={mode === 'off' ? 'on' : ''} onClick={() => setMode('off')}>ปิด (โชว์ปกติ)</button>
        <button className={mode === 'fixture' ? 'on' : ''} onClick={() => setMode('fixture')}>ทีละดวง</button>
        <button className={mode === 'channel' ? 'on' : ''} onClick={() => setMode('channel')}>ทีละช่อง</button>
      </div>
      {mode !== 'off' && <div className="note">โหมดทดสอบ: ค่าโชว์ถูกพักไว้ ไฟอื่นทั้งหมดเป็น 0 · ทดสอบกับไฟดวงเดียวก่อนเสมอ</div>}
      {mode === 'fixture' && (
        <>
          <select value={test?.fixture ?? 0} onChange={e => cmd({ t: 'testFixture', id: +e.target.value })}>
            <option value={0}>— เลือกไฟ —</option>
            {fixtures.map(f => <option key={f.id} value={f.id}>{f.name} · DMX {f.address}</option>)}
          </select>
          <div className="info">ไฟที่เลือกจะติดเต็มดวงสีขาว ใช้เช็กว่า address ตรงตัวไหน</div>
        </>
      )}
      {mode === 'channel' && (
        <>
          <div className="row">
            <span className="muted">ช่อง</span>
            <input type="number" min={1} max={512} value={ch} style={{ width: 80 }} onChange={e => cmd({ t: 'testChannel', channel: +e.target.value || 1, value: 0 })} />
            <button className="btn sm icon" onClick={() => cmd({ t: 'testChannel', channel: Math.max(1, ch - 1), value: 0 })}>◀</button>
            <button className="btn sm icon" onClick={() => cmd({ t: 'testChannel', channel: Math.min(512, ch + 1), value: 0 })}>▶</button>
            <span className="big">{val}</span>
          </div>
          <input type="range" min={0} max={255} value={val} style={{ ['--p' as string]: (val / 255) * 100 + '%' }} onChange={e => cmd({ t: 'testChannel', channel: ch, value: +e.target.value })} />
          <div className="row">
            {[0, 64, 128, 255].map(v => <button key={v} className="btn sm grow" onClick={() => cmd({ t: 'testChannel', channel: ch, value: v })}>{v}</button>)}
            <button className="btn sm" onClick={() => cmd({ t: 'testClear' })}>ล้างทุกช่อง</button>
          </div>
        </>
      )}
    </Card>
  );
}

function Settings() {
  const s = useApp(x => x.show?.settings, shallow);
  if (!s) return null;
  return (
    <Card title="ตั้งค่า">
      <label className="check"><input type="checkbox" checked={s.solo} onChange={e => cmd({ t: 'settings', patch: { solo: e.target.checked } })} />ทีละซีน: เปิดซีนใหม่แล้วซีนอื่นค่อย ๆ ดับ</label>
      <div className="row">
        <span>เวลาเฟดของซีนใหม่</span>
        <input type="number" min={0} max={60} step={0.5} defaultValue={s.fade} key={s.fade} style={{ width: 80 }}
          onBlur={e => cmd({ t: 'settings', patch: { fade: +e.target.value || 0 } })} />
        <span className="muted">วินาที</span>
      </div>
      <label className="check">
        <input type="checkbox" checked={s.sendUnverified} onChange={async e => {
          const on = e.target.checked;
          if (on && !(await confirmBox('ส่งค่าไปไฟรุ่นที่ยังไม่ยืนยันตารางช่อง?', 'เช่น Beam GA082 — ตารางช่องยังไม่ได้เทียบคู่มือ ไฟอาจหมุน/ทำงานผิดช่อง\nทดสอบทีละดวงก่อนใช้งานจริง', 'เปิดส่ง', true))) return;
          cmd({ t: 'settings', patch: { sendUnverified: on } });
        }} />
        ส่งค่าไปไฟรุ่นที่ตารางช่องยังไม่ยืนยัน (Beam GA082)
      </label>
    </Card>
  );
}

function Monitor() {
  const dmx = useApp(s => s.frame?.dmx ?? null);
  const max = useApp(s => BOARDS[s.status?.board ?? 'esp32'].channels);
  const [all, setAll] = useState(false);
  const n = all ? 512 : 256;
  return (
    <Card title="DMX Monitor · ค่าที่ส่งออกจริง" tools={<><button className="btn ghost sm" onClick={() => setAll(!all)}>{all ? 'แสดง 1–256' : 'แสดงครบ 512'}</button></>}>
      <div className="monitor">
        {Array.from({ length: n }, (_, i) => {
          const v = dmx ? dmx[i + 1] ?? 0 : 0;
          return [
            i % 32 === 0 ? <span key={'r' + i} className="rowlab">{i + 1}</span> : null,
            <div key={i} className={i + 1 > max ? 'limit' : ''} title={`ช่อง ${i + 1} = ${v}`}><i style={{ height: `${(v / 255) * 100}%` }} /><b>{v || ''}</b></div>,
          ];
        })}
      </div>
    </Card>
  );
}

function Wiring() {
  return (
    <Card title="การต่อสาย">
      <div className="row" style={{ alignItems: 'flex-start', gap: 30 }}>
        <div className="wiring">
          <span className="pin">1</span><span>GND (กราวด์) ← GND ของบอร์ด/MAX485</span>
          <span className="pin">2</span><span>Data − ← ขา B ของ MAX485</span>
          <span className="pin">3</span><span>Data + ← ขา A ของ MAX485</span>
        </div>
        <div className="info grow">
          <b>Arduino Uno</b>: D3 → DI ของ MAX485 (ต่อ DE+RE ไว้ที่ 5V = ส่งอย่างเดียว) · ใช้ 256 ช่อง · 57600 baud<br />
          <b>ESP32</b>: GPIO17 → DI · GPIO4 → DE+RE (ESP32-C3: GPIO7 / GPIO6) · ใช้ 512 ช่อง · 115200 baud<br />
          <span style={{ color: 'var(--accent)' }}>อย่าต่อบอร์ดเข้าสาย DMX เดียวกับคอนโซลของห้องโดยไม่มี merger/สวิตช์ และไม่ได้รับอนุญาตจากผู้ดูแลห้อง</span>
        </div>
      </div>
    </Card>
  );
}
