// Program monitor (ภาพ 3D + ปุ่มเล่นคิว) และแผง Levels (มิเตอร์ + Master)
import { useRef, useState } from 'react';
import { KIND_NAME, profileOf } from '../../core/profiles';
import { cmd, sameArr, shallow, useApp } from '../store';
import { Icon, Panel, Scrub } from '../ui';
import { Stage3D, stageApi, type View } from './Stage3D';

const VIEW_NAME: [View, string][] = [['front', 'มุมหน้า'], ['top', 'มุมบน'], ['side', 'มุมข้าง'], ['stage', 'จากเวที']];

export function ProgramMonitor() {
  const name = useApp(s => s.show?.name ?? '');
  const cue = useApp(s => s.frame?.cue ?? -1);
  const cues = useApp(s => s.show?.cues.length ?? 0);
  const curName = useApp(s => {
    const q = s.show?.cues[s.frame?.cue ?? -1]; return q ? s.show!.scenes.find(x => x?.id === q.scene)?.name ?? '' : '';
  });
  const nextName = useApp(s => {
    const q = s.show?.cues[(s.frame?.cue ?? -1) + 1]; return q ? s.show!.scenes.find(x => x?.id === q.scene)?.name ?? '' : '';
  });
  const anyOn = useApp(s => (s.frame?.levels ?? []).some(v => v > 0));
  const st = useApp(s => ({ ready: s.status?.state === 'ready', bo: s.frame?.blackout ?? false, test: s.frame?.test.mode ?? 'off' }), shallow);
  const [view, setView] = useState<View>('front');
  const pad = (n: number) => String(Math.max(0, n)).padStart(2, '0');

  return (
    <Panel className="p-mon" tabs={[{ id: 'm', label: `Program: ${name}` }]}
      tools={<>
        <select value={view} onChange={e => { const v = e.target.value as View; setView(v); stageApi.view?.(v); }} title="มุมกล้อง">
          {VIEW_NAME.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select>
      </>}>
      <div className="stage-wrap" style={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}>
        <Stage3D />
        <div className="stage" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'transparent' }}>
          <div className="badge">
            {st.ready ? <span className="live">● OUTPUT</span> : <span>PREVIEW</span>}
            {st.bo && <span style={{ background: '#e34850', color: '#fff' }}>BLACKOUT</span>}
            {st.test !== 'off' && <span style={{ background: '#e8b931', color: '#000' }}>TEST</span>}
          </div>
        </div>
      </div>
      <CueBar />
      <div className="transport">
        <div className="tc">{cues ? `CUE ${pad(cue + 1)} / ${pad(cues)}` : 'CUE -- / --'}<small>{curName || (cues ? 'ยังไม่เริ่ม' : 'ยังไม่มีคิว')}</small></div>
        <div className="tbtns">
          <button className="tb" title="กลับคิวก่อนหน้า (Shift+Space)" disabled={cue <= 0} onClick={() => cmd({ t: 'cueBack' })}><Icon n="back" /></button>
          <button className="tb go" title="คิวถัดไป (Space)" disabled={!cues || cue >= cues - 1} onClick={() => cmd({ t: 'cueGo' })}><Icon n="play" />GO</button>
          <button className="tb" title="ปล่อยซีนทั้งหมด" disabled={!anyOn} onClick={() => cmd({ t: 'sceneReleaseAll' })}><Icon n="stop" /></button>
        </div>
        <div className="tright dim" style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
          {nextName ? <>ถัดไป: <span style={{ color: 'var(--text)', marginLeft: 4 }}>{nextName}</span></> : ''}
        </div>
      </div>
    </Panel>
  );
}

/** แถบความคืบหน้าของการเฟดคิวปัจจุบัน */
function CueBar() {
  const level = useApp(s => {
    const q = s.show?.cues[s.frame?.cue ?? -1]; if (!q || !s.show) return 0;
    const slot = s.show.scenes.findIndex(x => x?.id === q.scene);
    return Math.round((s.frame?.levels[slot] ?? 0) * 100) / 100;
  });
  return (
    <div className="cuebar" title="ความคืบหน้าการเฟดของคิวปัจจุบัน">
      {[0, 25, 50, 75].map(p => <span key={p} className="tick" style={{ left: `${p}%` }}>{p}%</span>)}
      <div className="fill" style={{ width: `${level * 100}%` }} />
      <div className="ph-line" style={{ left: `calc(${level * 100}% - 1px)` }} />
    </div>
  );
}

export function Levels() {
  const gm = useApp(s => s.frame?.gm ?? 1);
  const flash = useApp(s => s.frame?.flash ?? false);
  const strobe = useApp(s => s.frame?.strobe ?? false);
  const kinds = useApp(s => [...new Set((s.show?.fixtures ?? []).map(f => profileOf(f.profile).kind))], sameArr);
  const levels = useApp(s => kinds.map(k => {
    let m = 0;
    s.show?.fixtures.forEach((f, i) => { if (profileOf(f.profile).kind === k) m = Math.max(m, s.frame?.fx[i]?.i ?? 0); });
    return Math.round(m * 100) / 100;
  }), sameArr);
  const ref = useRef<HTMLDivElement>(null);
  const drag = (e: React.PointerEvent) => {
    if (!e.buttons) return;
    const r = ref.current!.getBoundingClientRect();
    cmd({ t: 'gm', v: Math.max(0, Math.min(1, 1 - (e.clientY - r.top - 4) / (r.height - 8))) });
  };
  const hold = (on: (v: boolean) => void) => ({
    onPointerDown: (e: React.PointerEvent) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); on(true); },
    onPointerUp: () => on(false), onPointerCancel: () => on(false), onLostPointerCapture: () => on(false),
  });

  return (
    <Panel className="p-lvl" tabs={[{ id: 'l', label: 'Levels' }]}>
      <div className="lvl">
        <div className="scale">{[100, 75, 50, 25, 0].map(v => <span key={v} style={{ top: `calc(4px + ${(100 - v) / 100} * (100% - 26px))` }}>{v}</span>)}</div>
        <div className="meters">
          {kinds.map((k, i) => (
            <div key={k} className="meter" title={`${KIND_NAME[k]}: ${Math.round(levels[i] * 100)}%`}>
              <div className="bar"><i style={{ height: `calc(${levels[i] * 100}% - 2px)`, ['--h' as string]: `${100 / Math.max(levels[i], 0.01)}%` }} /></div>
              <b>{(KIND_NAME[k] ?? k).slice(0, 4).toUpperCase()}</b>
            </div>
          ))}
        </div>
        <div className="gmfader" ref={ref} onPointerDown={e => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag(e); }} onPointerMove={drag}
          onDoubleClick={() => cmd({ t: 'gm', v: 1 })} onWheel={e => cmd({ t: 'gm', v: Math.max(0, Math.min(1, gm - Math.sign(e.deltaY) * 0.05)) })}
          title="Master: ลากขึ้นลง · ดับเบิลคลิก = 100%" style={{ marginBottom: 18 }}>
          <div className="track"><div className="fill" style={{ height: `${gm * 100}%` }} /></div>
          <div className="cap" style={{ bottom: `calc(4px + ${gm} * (100% - 8px))` }} />
        </div>
      </div>
      <div className="lvlfoot">
        <div className="gmrow"><span className="muted">Master</span><Scrub value={Math.round(gm * 100)} min={0} max={100} unit="%" onChange={v => cmd({ t: 'gm', v: v / 100 })} /></div>
        <button className={'btn' + (flash ? ' on' : '')} {...hold(v => cmd({ t: 'flash', on: v }))} title="กดค้าง (คีย์ F)">FLASH</button>
        <button className={'btn' + (strobe ? ' on' : '')} {...hold(v => cmd({ t: 'strobe', on: v }))} title="กดค้าง (คีย์ S)">STROBE</button>
      </div>
    </Panel>
  );
}

