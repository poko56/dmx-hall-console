import { useMemo, useState } from 'react';
import { hsv, toHex } from '../../core/color';
import { BOARDS, KIND_NAME, PROFILES, profileOf } from '../../core/profiles';
import { addressProblems, channelCount } from '../../core/show';
import type { Fixture } from '../../core/types';
import { cmd, confirmBox, set, toast, useApp } from '../store';
import { Icon, Panel } from '../ui';

type NumKey = 'address' | 'count' | 'spread' | 'x' | 'y' | 'z' | 'pan' | 'tilt';
const COLS: [NumKey, string, number, string][] = [
  ['count', 'ดวง', 1, 'จำนวนดวงที่ต่อ address เดียวกัน'],
  ['spread', 'กว้าง ม.', 0.1, 'ระยะดวงแรกถึงดวงสุดท้าย'],
  ['x', 'X ม.', 0.1, 'ซ้าย (−) / ขวา (+) จากกลางห้อง'],
  ['y', 'สูง ม.', 0.1, 'ความสูงจากพื้น'],
  ['z', 'ระยะ ม.', 0.1, 'ระยะจากผนังหลังเวที'],
  ['pan', 'Pan°', 1, 'ทิศซ้าย-ขวาเริ่มต้น'],
  ['tilt', 'Tilt°', 1, '−90 = ส่องตรงลงพื้น'],
];

export function Patch() {
  const show = useApp(s => s.show);
  const board = useApp(s => s.show?.settings.board ?? 'esp32');
  const [add, setAdd] = useState(PROFILES[0].id);
  const maxCh = BOARDS[board].channels;
  const problems = useMemo(() => addressProblems(show?.fixtures ?? [], 512), [show?.fixtures]);
  if (!show) return null;
  const over = show.fixtures.filter(f => f.address + channelCount(f) - 1 > maxCh);
  const upd = (f: Fixture, patch: Partial<Fixture>) => cmd({ t: 'fixtureUpdate', id: f.id, patch });

  return (
    <div className="page patch">
      <Panel tabs={[{ id: 'p', label: `Patch · ${show.fixtures.length} ชุด · ${show.fixtures.reduce((n, f) => n + f.count, 0)} ดวง` }]}
        tools={<>
          <select value={add} onChange={e => setAdd(e.target.value)} style={{ width: 260, height: 22 }}>
            {PROFILES.map(p => <option key={p.id} value={p.id}>{p.name}{p.verified ? '' : ' (ยังไม่ยืนยันช่อง)'}</option>)}
          </select>
          <button className="btn sm on" onClick={() => { cmd({ t: 'fixtureAdd', profile: add }); toast('เพิ่มไฟแล้ว — address ตั้งเป็นช่องว่างถัดไปให้อัตโนมัติ'); }}><Icon n="plus" size={12} />เพิ่มไฟ</button>
          <button className="btn sm" onClick={async () => {
            if (await confirmBox('คืนผังไฟเริ่มต้นของห้อง?', 'ผังไฟปัจจุบันจะถูกแทนที่ (ซีนที่บันทึกไว้ยังอยู่ แต่ค่าของไฟที่ไม่มีแล้วจะหายไป)', 'คืนค่าเริ่มต้น', true)) cmd({ t: 'patchReset' });
          }}>คืนผังเริ่มต้น</button>
        </>}>
      {over.length > 0 && (
        <div className="note" style={{ margin: 8 }}>
          บอร์ด {BOARDS[board].name} ส่งได้ {maxCh} ช่อง — {over.map(f => f.name).join(', ')} ใช้ช่องเกินจึงจะไม่ได้รับสัญญาณ
          {board === 'uno' && ' (ESP32 ส่งได้ 512 ช่อง)'}
        </div>
      )}
      <div className="scroll">
      <table className="patch">
        <thead>
          <tr>
            <th>#</th><th>ชื่อ</th><th>รุ่น / ตารางช่อง</th><th>DMX</th><th>ช่องที่ใช้</th>
            {COLS.map(([k, label, , tip]) => <th key={k} title={tip}>{label}</th>)}
            <th />
          </tr>
        </thead>
        <tbody>
          {show.fixtures.map(f => {
            const p = profileOf(f.profile), n = p.channels.length, bad = problems.get(f.id);
            return (
              <tr key={f.id} className={bad ? 'bad' : ''}>
                <td className="dim num">{f.id}</td>
                <td><TextCell value={f.name} onCommit={v => upd(f, { name: v })} /></td>
                <td>
                  <select value={f.profile} onChange={e => upd(f, { profile: e.target.value })}>
                    {PROFILES.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </td>
                <td><NumCell value={f.address} step={1} onCommit={v => upd(f, { address: v })} /></td>
                <td className="num" style={{ whiteSpace: 'nowrap' }}>
                  {f.address}–{f.address + n - 1} <span className="dim">({n}ch)</span>{' '}
                  {!p.verified && <span className="tag warn" title="ตารางช่องยังไม่ได้เทียบคู่มือ — ไม่ส่งค่าจริงจนกว่าจะเปิดในหน้าเชื่อมต่อ">ยังไม่ยืนยัน</span>}
                  {bad && <span className="tag bad" title={bad}>{bad}</span>}
                </td>
                {COLS.map(([k, , step]) => (
                  <td key={k}><NumCell value={f[k]} step={step} disabled={(k === 'spread' && f.count < 2)} onCommit={v => upd(f, { [k]: v })} /></td>
                ))}
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn sm ghost" title="ส่องดวงนี้ดวงเดียวเต็มดวง" onClick={() => { cmd({ t: 'testFixture', id: f.id }); cmd({ t: 'test', mode: 'fixture' }); set({ tab: 'output' }); }}>ทดสอบ</button>{' '}
                  <button className="btn ghost sm icon" title="ลบ" onClick={async () => { if (await confirmBox(`ลบ “${f.name}”?`, 'ค่าของไฟนี้ในทุกซีนจะถูกลบด้วย', 'ลบ', true)) cmd({ t: 'fixtureRemove', id: f.id }); }}>✕</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      </Panel>
      <Panel tabs={[{ id: 'm', label: `แผนผังช่อง DMX 1–512${board === 'uno' ? ' · จาง = เกินที่ Uno ส่งได้' : ''}` }]}
        tools={<span className="dim">สีเดียวกัน = ไฟชุดเดียวกัน · กรอบแดง = ช่องทับกัน</span>}>
        <div style={{ padding: 8 }}><AddressMap fixtures={show.fixtures} maxCh={maxCh} /></div>
      </Panel>
    </div>
  );
}

function AddressMap({ fixtures, maxCh }: { fixtures: Fixture[]; maxCh: number }) {
  const cells = useMemo(() => {
    const owner: { f: Fixture; k: number; n: number }[][] = Array.from({ length: 513 }, () => []);
    fixtures.forEach((f, k) => { for (let i = 0; i < channelCount(f); i++) if (f.address + i <= 512) owner[f.address + i].push({ f, k, n: i }); });
    return owner;
  }, [fixtures]);
  return (
    <div className="dmxmap">
      {Array.from({ length: 512 }, (_, i) => {
        const ch = i + 1, o = cells[ch], first = o[0];
        const color = first ? toHex(hsv((first.k * 137.5) % 360, 0.55, 0.85)) : undefined;
        const role = first ? profileOf(first.f.profile).channels[first.n]?.label : '';
        return (
          <div key={ch} className={(o.length > 1 ? 'over ' : '') + (ch > maxCh ? 'limit' : '')} style={{ background: color }}
            title={first ? `ช่อง ${ch}: ${o.map(x => `${x.f.name} · ${role}`).join(' / ')}` : `ช่อง ${ch} ว่าง`}>
            {first && first.n === 0 ? first.f.id : ch % 32 === 1 && !first ? ch : ''}
          </div>
        );
      })}
    </div>
  );
}

function TextCell({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  return <input type="text" defaultValue={value} key={value}
    onBlur={e => { if (e.target.value.trim() && e.target.value !== value) onCommit(e.target.value); else e.target.value = value; }}
    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { (e.target as HTMLInputElement).value = value; (e.target as HTMLInputElement).blur(); } }} />;
}

function NumCell({ value, step, disabled, onCommit }: { value: number; step: number; disabled?: boolean; onCommit: (v: number) => void }) {
  const shown = Math.round(value * 100) / 100;
  return <input type="number" defaultValue={shown} key={value} step={step} disabled={disabled}
    onBlur={e => { const v = parseFloat(e.target.value); if (Number.isFinite(v) && v !== shown) onCommit(v); else e.target.value = String(shown); }}
    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}

export const kindName = (id: string) => KIND_NAME[profileOf(id).kind];
