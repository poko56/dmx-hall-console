import { useMemo, useRef } from 'react';
import { fromHex, shownColor, toHex } from '../../core/color';
import { panLimit, profileOf, TILT_MAX, TILT_MIN } from '../../core/profiles';
import { groupsOf, WARM } from '../../core/show';
import type { FxType, RGB } from '../../core/types';
import { cmd, sameArr, set, shallow, useApp } from '../store';
import { Group, Icon, Panel, Scrub, Slider } from '../ui';

const NONE: never[] = [];
const PRESETS: [string, RGB][] = [
  ['แดง', [255, 30, 30]], ['ส้ม', [255, 120, 20]], ['เหลือง', [255, 190, 20]], ['เขียว', [40, 255, 80]], ['ฟ้า', [40, 200, 255]],
  ['น้ำเงิน', [50, 90, 255]], ['ม่วง', [160, 60, 255]], ['ชมพู', [255, 60, 180]], ['ขาวนวล', WARM], ['ขาวเย็น', [200, 220, 255]], ['ขาว', [255, 255, 255]],
];
const FX: [FxType, string][] = [['chase', 'วิ่งไล่'], ['wave', 'คลื่น'], ['pulse', 'หายใจ'], ['rainbow', 'สายรุ้ง'], ['strobe', 'กระพริบ']];

export function Programmer() {
  const fixtures = useApp(s => s.show?.fixtures ?? NONE);
  const selected = useApp(s => s.frame?.selected ?? NONE, sameArr);
  const prog = useApp(s => s.frame?.prog ?? NONE, sameArr);
  const sel = useApp(s => s.frame?.sel ?? null, (a, b) => JSON.stringify(a) === JSON.stringify(b));
  const fx = useApp(s => s.frame?.progFx ?? null, (a, b) => a?.type === b?.type && a?.bpm === b?.bpm);
  const bpm = useApp(s => s.frame?.bpm ?? 120);
  const record = useApp(s => s.record);
  const aim = useApp(s => s.aim);
  const sendMH = useApp(s => s.show?.settings.sendUnverified ?? false);
  const groups = useMemo(() => groupsOf(fixtures), [fixtures]);
  const selSet = new Set(selected);
  const none = selected.length === 0;
  const hasMH = fixtures.some(f => selSet.has(f.id) && profileOf(f.profile).kind === 'mh');
  const pct = Math.round((sel?.i ?? 0) * 1000) / 10;
  const groupOn = (ids: number[]) => ids.length > 0 && ids.length === selected.length && ids.every(id => selSet.has(id));

  return (
    <Panel className="p-prog prog" tabs={[{ id: 'p', label: 'Programmer' }]}
      tools={<span className="dim">{selected.length ? <><b style={{ color: 'var(--blue-hi)' }}>{selected.length}</b> ชุดที่เลือก</> : 'ยังไม่เลือกไฟ'}</span>}>
      <div className="scroll">
        <Group className="fill" title={<><Icon n="layers" size={13} />เลือกไฟ</>}
          right={<><button className="lnk" onClick={() => cmd({ t: 'selectAll' })}>ทั้งหมด</button><button className="lnk" disabled={none} onClick={() => cmd({ t: 'selectNone' })}>ไม่เลือก</button></>}>
          <div className="chips">
            {groups.map(g => (
              <button key={g.id} className={'chip' + (groupOn(g.ids) ? ' on' : '')}
                onClick={e => cmd({ t: 'select', ids: g.ids, mode: e.shiftKey || e.metaKey || e.ctrlKey ? 'add' : 'set' })}>{g.name}</button>
            ))}
          </div>
          <FixtureGrid selSet={selSet} progSet={new Set(prog)} />
        </Group>

        <Group title={<><Icon n="sun" size={13} />ความสว่าง</>} disabled={none}>
          <div className="prop"><span>ระดับ</span><Slider value={pct} onChange={v => cmd({ t: 'intensity', v: v / 100 })} disabled={none} />
            <Scrub value={pct} min={0} max={100} step={0.5} digits={1} unit="%" disabled={none} onChange={v => cmd({ t: 'intensity', v: v / 100 })} /></div>
          <div className="quick">
            {[0, 25, 50, 75, 100].map(v => <button key={v} className="btn" onClick={() => cmd({ t: 'intensity', v: v / 100 })}>{v === 0 ? 'ดับ' : v === 100 ? 'เต็ม' : v + '%'}</button>)}
          </div>
        </Group>

        <Group title={<><Icon n="palette" size={13} />สี</>} disabled={none}
          right={sel && !none ? <span className="mono" style={{ color: 'var(--val)' }}><i className="chipc" style={{ background: toHex(sel.c) }} /> {toHex(sel.c).toUpperCase()}</span> : null}>
          <div className="swatches">
            {PRESETS.map(([name, c]) => (
              <button key={name} title={name} className={'sw' + (sel && toHex(sel.c) === toHex(c) ? ' on' : '')} style={{ background: toHex(c) }} onClick={() => cmd({ t: 'color', c })} />
            ))}
            <label className="sw custom" title="เลือกสีเอง">
              <input type="color" value={sel ? toHex(sel.c) : '#ffffff'} onChange={e => cmd({ t: 'color', c: fromHex(e.target.value) })} />
            </label>
          </div>
          <div className="prop"><span>เลื่อนเฉดสี</span>
            <div className="row"><button className="btn sm grow" onClick={() => cmd({ t: 'hueNudge', d: -20 })}>◀ −20°</button><button className="btn sm grow" onClick={() => cmd({ t: 'hueNudge', d: 20 })}>+20° ▶</button></div><span /></div>
        </Group>

        {(
          <Group title={<><Icon n="move" size={13} />ทิศ Beam</>} disabled={!hasMH}
            right={!hasMH ? <span className="dim">เลือกไฟ Beam ก่อน</span> : null}>
            {hasMH && !sendMH && <div className="note" title="ตารางช่องของ GA082 ยังไม่ยืนยัน — เปิดส่งได้ที่ เชื่อมต่อบอร์ด → ตั้งค่า">แสดงในภาพเท่านั้น ยังไม่ส่งสัญญาณจริง</div>}
            <div className="row pt">
              <span className="muted">Pan</span><Scrub value={Math.round(sel?.pan ?? 0)} min={-265} max={265} unit="°" disabled={!hasMH} onChange={v => cmd({ t: 'panTilt', pan: v, tilt: sel?.tilt ?? -45 })} />
              <span className="spacer" />
              <span className="muted">Tilt</span><Scrub value={Math.round(sel?.tilt ?? -45)} min={TILT_MIN} max={TILT_MAX} unit="°" disabled={!hasMH} onChange={v => cmd({ t: 'panTilt', pan: sel?.pan ?? 0, tilt: v })} />
            </div>
            <XYPad />
            <div className="aimbtns">
              <button className={'btn sm' + (aim ? ' on' : '')} onClick={() => set({ aim: !aim })} title="เล็งบนภาพ 3D: คลิกหรือลากบนพื้น"><Icon n="target" size={12} />เล็ง</button>
              <button className="btn sm" onClick={() => cmd({ t: 'aimPreset', p: 'center' })}>กลาง</button>
              <button className="btn sm" onClick={() => cmd({ t: 'aimPreset', p: 'floor' })}>หน้าเวที</button>
              <button className="btn sm" onClick={() => cmd({ t: 'aimPreset', p: 'fan' })}>กระจาย</button>
              <button className="btn sm" onClick={() => cmd({ t: 'aimPreset', p: 'home' })}>ค่าเดิม</button>
            </div>
          </Group>
        )}

        <Group title={<><Icon n="wave" size={13} />เอฟเฟกต์</>}
          right={fx ? <button className="lnk" style={{ color: '#ff8a8f' }} onClick={() => cmd({ t: 'fxStop' })}>หยุด</button> : null}>
          <div className="fxbtns">
            {FX.map(([t, name]) => (
              <button key={t} className={'btn' + (fx?.type === t ? ' on' : '')} disabled={none && !fx}
                onClick={() => (fx?.type === t ? cmd({ t: 'fxStop' }) : cmd({ t: 'fxStart', type: t }))}>{name}</button>
            ))}
          </div>
          <div className="prop"><span>จังหวะ</span>
            <button className="btn sm" onPointerDown={() => cmd({ t: 'tap' })}>TAP</button>
            <Scrub value={bpm} min={20} max={300} unit=" BPM" onChange={v => cmd({ t: 'bpm', v })} /></div>
        </Group>
      </div>
      <div className="progfoot">
        <button className={'btn rec' + (record ? ' on' : '')} disabled={!record && none && !prog.length}
          onClick={() => set({ record: !record, bottom: 'scenes' })}>
          <Icon n="rec" size={12} />{record ? 'คลิกช่องซีนที่จะบันทึก…' : 'บันทึกเป็นซีน'}
        </button>
        <button className="btn" disabled={!prog.length && !fx} onClick={() => { cmd({ t: 'clearProgrammer' }); set({ record: false }); }}>ล้าง</button>
      </div>
    </Panel>
  );
}

function FixtureGrid({ selSet, progSet }: { selSet: Set<number>; progSet: Set<number> }) {
  const fixtures = useApp(s => s.show?.fixtures ?? NONE);
  const lamps = useApp(s => (s.frame?.fx ?? []).map((x, k) => {
    const f = s.show?.fixtures[k];
    if (!f || x.i < 0.02) return '';
    const c = shownColor(profileOf(f.profile).kind, x.c);
    return `rgba(${c.map(Math.round).join(',')},${(0.35 + 0.65 * x.i).toFixed(2)})`;
  }), sameArr);
  const last = useRef<number | null>(null);
  const click = (id: number, k: number, e: React.MouseEvent) => {
    if (e.shiftKey && last.current !== null) {
      const a = Math.min(last.current, k), b = Math.max(last.current, k);
      cmd({ t: 'select', ids: fixtures.slice(a, b + 1).map(f => f.id), mode: 'add' });
    } else cmd({ t: 'select', ids: [id], mode: e.metaKey || e.ctrlKey ? 'toggle' : 'set' });
    last.current = k;
  };
  return (
    <div className="fixgrid">
      {fixtures.map((f, k) => (
        <button key={f.id} className={'fx' + (selSet.has(f.id) ? ' on' : '')} onClick={e => click(f.id, k, e)} title={`${f.name} · DMX ${f.address}`}>
          <i className="lamp" style={{ background: lamps[k] || '#2b2b2b' }} />
          <span>{f.name}</span>
          {progSet.has(f.id) && <i className="p" title="ถูกปรับใน programmer" />}
        </button>
      ))}
    </div>
  );
}

function XYPad() {
  const sel = useApp(s => (s.frame?.sel ? { pan: s.frame.sel.pan, tilt: s.frame.sel.tilt } : null), shallow);
  const lim = useApp(s => {
    const f = s.show?.fixtures.find(x => s.frame?.selected.includes(x.id) && profileOf(x.profile).kind === 'mh');
    return f ? panLimit(profileOf(f.profile)) : 265;
  });
  const ref = useRef<HTMLDivElement>(null);
  const span = Math.min(lim, 90);
  const move = (e: React.PointerEvent) => {
    if (!e.buttons) return;
    const r = ref.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    cmd({ t: 'panTilt', pan: (x * 2 - 1) * span, tilt: TILT_MAX - y * (TILT_MAX - TILT_MIN) });
  };
  const px = sel ? (Math.max(-span, Math.min(span, sel.pan)) / span + 1) / 2 : 0.5;
  const py = sel ? (TILT_MAX - sel.tilt) / (TILT_MAX - TILT_MIN) : 0.5;
  return (
    <div className="xy" ref={ref} onPointerDown={e => { (e.target as HTMLElement).setPointerCapture(e.pointerId); move(e); }} onPointerMove={move}>
      <span className="lab" style={{ left: 5, top: 3 }}>ไกล</span>
      <span className="lab" style={{ left: 5, bottom: 3 }}>ลงพื้น</span>
      <span className="lab" style={{ right: 5, top: 3 }}>±{span}°</span>
      <i className="knob" style={{ left: `${px * 100}%`, top: `${py * 100}%` }} />
    </div>
  );
}
