import { useState } from 'react';
import { toHex } from '../../core/color';
import { PAGE_SIZE, SCENE_SLOTS, type RGB, type Scene } from '../../core/types';
import { ask, cmd, confirmBox, sameArr, sceneColor, set, toast, useApp } from '../store';
import { Icon, Panel } from '../ui';

const PAGES = SCENE_SLOTS / PAGE_SIZE;
const FX_NAME: Record<string, string> = { chase: 'วิ่งไล่', wave: 'คลื่น', pulse: 'หายใจ', rainbow: 'สายรุ้ง', strobe: 'กระพริบ' };

/** ภาพย่อของซีน: ไล่สีตามสีของไฟในซีน */
export function sceneThumb(s: Scene): string {
  const cols: RGB[] = [];
  for (const l of Object.values(s.looks)) if (l.c && (l.i ?? 1) > 0.05) cols.push(l.c);
  if (!cols.length) return '#2b2b2b';
  const uniq: string[] = [];
  for (const c of cols) { const h = toHex(c.map(v => Math.round(v / 32) * 32 - 1).map(v => Math.max(0, v)) as RGB); if (!uniq.includes(h)) uniq.push(h); }
  const pick = uniq.slice(0, 4).map(h => mute(h));
  if (pick.length === 1) return `radial-gradient(120% 140% at 50% 0%, ${pick[0]} 0%, ${dark(pick[0])} 100%)`;
  return `linear-gradient(120deg, ${pick.map((c, i) => `${c} ${(i / (pick.length - 1)) * 100}%`).join(', ')})`;
}
const mute = (h: string) => { const c = [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16)); return toHex(c.map(v => v * 0.78 + 20) as RGB); };
const dark = (h: string) => { const c = [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16)); return toHex(c.map(v => v * 0.25) as RGB); };

export function Bottom() {
  const tab = useApp(s => s.bottom);
  const cues = useApp(s => s.show?.cues.length ?? 0);
  const tabs = [{ id: 'scenes', label: 'ซีน' }, { id: 'cues', label: `ไทม์ไลน์คิว${cues ? ` (${cues})` : ''}` }];
  return (
    <Panel className="p-bottom" tabs={tabs} active={tab} onTab={id => set({ bottom: id as 'scenes' | 'cues', record: false })}
      tools={tab === 'scenes' ? <SceneTools /> : <span className="dim">Space = GO · Shift+Space = BACK</span>}>
      {tab === 'scenes' ? <ScenePads /> : <Timeline />}
    </Panel>
  );
}

function SceneTools() {
  const page = useApp(s => s.page);
  const solo = useApp(s => s.show?.settings.solo ?? false);
  const anyOn = useApp(s => (s.frame?.levels ?? []).some(v => v > 0));
  const pageHas = useApp(s => Array.from({ length: PAGES }, (_, p) => (s.frame?.levels ?? []).slice(p * PAGE_SIZE, p * PAGE_SIZE + PAGE_SIZE).some(v => v > 0)), sameArr);
  return (
    <>
      <div className="seg">
        {Array.from({ length: PAGES }, (_, p) => (
          <button key={p} className={page === p ? 'on' : ''} onClick={() => set({ page: p })} title={`ซีน ${p * PAGE_SIZE + 1}–${p * PAGE_SIZE + PAGE_SIZE}`}>
            {String.fromCharCode(65 + p)}{pageHas[p] && page !== p ? ' •' : ''}
          </button>
        ))}
      </div>
      <div className="sep" />
      <label className="check dim" title="เปิดซีนใหม่แล้วซีนอื่นค่อย ๆ ดับ">
        <input type="checkbox" checked={solo} onChange={e => cmd({ t: 'settings', patch: { solo: e.target.checked } })} />ทีละซีน
      </label>
      <button className="btn sm" disabled={!anyOn} onClick={() => cmd({ t: 'sceneReleaseAll' })}><Icon n="release" size={12} />ปล่อยทั้งหมด</button>
    </>
  );
}

// ---------------- ซีน (แบบ Project panel) ----------------
function ScenePads() {
  const page = useApp(s => s.page);
  const record = useApp(s => s.record);
  const scenes = useApp(s => s.show?.scenes.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE) ?? [], sameArr);
  const levels = useApp(s => (s.frame?.levels ?? []).slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE), sameArr);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const press = (slot: number, s: Scene | null) => {
    if (record) {
      cmd({ t: 'sceneRecord', slot });
      set({ record: false });
      toast(s ? `บันทึกทับซีน ${slot + 1} แล้ว` : `บันทึกซีน ${slot + 1} แล้ว — คลิกขวาเพื่อตั้งชื่อ`);
      return;
    }
    if (s) cmd({ t: 'sceneToggle', slot });
  };

  const menu = (e: React.MouseEvent, slot: number, s: Scene | null) => {
    e.preventDefault();
    if (!s) return;
    set({
      menu: {
        x: e.clientX, y: e.clientY, items: [
          { label: 'เปลี่ยนชื่อ…', run: async () => { const v = await ask({ title: 'ชื่อซีน', value: s.name, ok: 'บันทึก' }); if (v !== null) cmd({ t: 'sceneEdit', slot, name: v }); } },
          { label: `เวลาเฟด… (${s.fade} วิ)`, run: async () => { const v = await ask({ title: 'เวลาเฟดเข้า/ออก (วินาที)', value: String(s.fade), input: 'number', ok: 'บันทึก' }); if (v !== null && v.trim() !== '') cmd({ t: 'sceneEdit', slot, fade: +v }); } },
          { label: 'เพิ่มเข้าไทม์ไลน์คิว', run: () => { cmd({ t: 'cueAdd', slot }); toast(`เพิ่ม “${s.name}” เข้าไทม์ไลน์คิวแล้ว`); } },
          { label: 'บันทึกทับด้วยค่าที่ปรับอยู่', run: () => { cmd({ t: 'sceneRecord', slot }); toast('บันทึกทับแล้ว'); } },
          { label: 'ลบซีน', danger: true, run: async () => { if (await confirmBox(`ลบซีน “${s.name}”?`, 'ลบแล้วกู้คืนไม่ได้ และจะถูกเอาออกจากไทม์ไลน์คิวด้วย', 'ลบ', true)) cmd({ t: 'sceneDelete', slot }); } },
        ],
      },
    });
  };

  return (
    <div className={'pads' + (record ? ' recording' : '')}>
      {scenes.map((s, i) => {
        const slot = page * PAGE_SIZE + i, l = levels[i] ?? 0;
        const n = Object.keys(s?.looks ?? {}).length;
        const key = i < 10 ? (i === 9 ? '0' : String(i + 1)) : '';
        return (
          <button key={slot}
            className={'pad' + (!s ? ' empty' : '') + (l > 0 ? ' active' : '') + (over === slot ? ' drop' : '')}
            style={{ ['--th' as string]: s ? sceneThumb(s) : undefined, ['--l' as string]: l }}
            onClick={() => press(slot, s)} onContextMenu={e => menu(e, slot, s)}
            title={s ? `${s.name} · ${n} ชุด · เฟด ${s.fade} วิ${key ? ` · คีย์ ${key}` : ''}` : record ? 'บันทึกที่นี่' : 'ช่องว่าง'}
            draggable={!!s && !record}
            onDragStart={e => { setDrag(slot); e.dataTransfer.effectAllowed = 'move'; }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
            onDragOver={e => { if (drag !== null) { e.preventDefault(); setOver(slot); } }}
            onDragLeave={() => setOver(o => (o === slot ? null : o))}
            onDrop={e => { e.preventDefault(); if (drag !== null && drag !== slot) cmd({ t: 'sceneMove', from: drag, to: slot }); setDrag(null); setOver(null); }}
          >
            <div className="thumb">
              <span className="n">{String(slot + 1).padStart(2, '0')}</span>
              {s?.fx && <span className="fxb"><Icon n="bolt" size={9} />{FX_NAME[s.fx.type]}</span>}
              {l > 0 && <span className="pct">{Math.round(l * 100)}%</span>}
              {s && l > 0 && <i className="lvl" />}
            </div>
            <div className="cap">
              <span className="name">{s ? s.name : record ? '＋ บันทึกที่นี่' : 'ว่าง'}</span>
              {s && <span className="dur">{n}·{s.fade}s</span>}
            </div>
          </button>
        );
      })}
    </div>
  );
}

// ---------------- ไทม์ไลน์คิว ----------------
const CLIP_W = 150, GAP = 4;
function Timeline() {
  const show = useApp(s => s.show);
  const cur = useApp(s => s.frame?.cue ?? -1);
  const level = useApp(s => {
    const q = s.show?.cues[s.frame?.cue ?? -1]; if (!q || !s.show) return 0;
    const slot = s.show.scenes.findIndex(x => x?.id === q.scene);
    return Math.round((s.frame?.levels[slot] ?? 0) * 50) / 50;
  });
  const [pick, setPick] = useState('');
  if (!show) return null;
  const slotOf = (id: string) => show.scenes.findIndex(s => s?.id === id);
  const options = show.scenes.map((s, i) => (s ? { i, s } : null)).filter(Boolean) as { i: number; s: Scene }[];
  const total = Math.max(show.cues.length * (CLIP_W + GAP) + 160, 600);

  const clipMenu = (e: React.MouseEvent, i: number) => {
    e.preventDefault();
    const q = show.cues[i];
    set({
      menu: {
        x: e.clientX, y: e.clientY, items: [
          { label: 'ไปที่คิวนี้', run: () => cmd({ t: 'cueJump', index: i }) },
          { label: `เวลาเฟด… (${q.fade ?? 'ตามซีน'})`, run: async () => { const v = await ask({ title: 'เวลาเฟดของคิว (วินาที) — เว้นว่าง = ใช้ของซีน', value: q.fade === undefined ? '' : String(q.fade), input: 'number', ok: 'บันทึก' }); if (v !== null) cmd({ t: 'cueEdit', index: i, fade: v.trim() === '' ? null : +v }); } },
          { label: 'เลื่อนไปทางซ้าย', disabled: i === 0, run: () => cmd({ t: 'cueMove', from: i, to: i - 1 }) },
          { label: 'เลื่อนไปทางขวา', disabled: i === show.cues.length - 1, run: () => cmd({ t: 'cueMove', from: i, to: i + 1 }) },
          { label: 'ลบออกจากไทม์ไลน์', danger: true, run: () => cmd({ t: 'cueRemove', index: i }) },
        ],
      },
    });
  };

  return (
    <div className="tl">
      <div className="tl-tools">
        <select value={pick} onChange={e => setPick(e.target.value)} style={{ width: 220 }}>
          <option value="">— เลือกซีนที่จะเพิ่ม —</option>
          {options.map(({ i, s }) => <option key={i} value={i}>{String(i + 1).padStart(2, '0')}  {s.name}</option>)}
        </select>
        <button className="btn sm" disabled={pick === ''} onClick={() => cmd({ t: 'cueAdd', slot: +pick })}><Icon n="plus" size={12} />เพิ่มต่อท้าย</button>
        <span className="dim">คลิกคลิป = ไปคิวนั้น · คลิกขวา = เฟด/เลื่อน/ลบ · ความกว้างส่วนมืด = เวลาเฟด</span>
      </div>
      <div className="tl-body">
        <div className="tl-heads"><div>คิว</div><div className="trk">L1 · ไฟ</div></div>
        <div className="tl-lane">
          <div style={{ width: total, position: 'relative' }}>
            <div className="tl-ruler">
              {show.cues.map((_, i) => <span key={i} style={{ left: 8 + i * (CLIP_W + GAP) }}>{String(i + 1).padStart(2, '0')}</span>)}
            </div>
            <div className="tl-track">
              {show.cues.length === 0 && <div className="empty-note" style={{ padding: '22px 16px', textAlign: 'left' }}>ยังไม่มีคิว — เลือกซีนด้านบนแล้วกด “เพิ่มต่อท้าย” หรือคลิกขวาที่ซีน → เพิ่มเข้าไทม์ไลน์คิว</div>}
              {show.cues.map((q, i) => {
                const slot = slotOf(q.scene), s = show.scenes[slot];
                const fade = q.fade ?? s?.fade ?? 0;
                const c = s ? sceneColor(s) : null;
                return (
                  <div key={i} className={'clip' + (i === cur ? ' cur' : '')}
                    style={{ left: 8 + i * (CLIP_W + GAP), width: CLIP_W, ['--cc' as string]: c ? toHex(c.map(v => v * 0.55) as RGB) : '#3d5f8a' }}
                    onClick={() => cmd({ t: 'cueJump', index: i })} onContextMenu={e => clipMenu(e, i)} title={`${s?.name} · เฟด ${fade} วิ`}>
                    <div className="ramp" style={{ width: Math.min(CLIP_W * 0.6, fade * 14) }} />
                    <div className="ct">{s?.name ?? '—'}</div>
                    <div className="cm">{fade}s{q.fade !== undefined ? ' *' : ''} · ซีน {slot + 1}</div>
                  </div>
                );
              })}
            </div>
            {cur >= 0 && <div className="playhead" style={{ left: 8 + cur * (CLIP_W + GAP) + Math.min(CLIP_W * 0.6, ((show.cues[cur].fade ?? show.scenes[slotOf(show.cues[cur].scene)]?.fade ?? 0) * 14)) * level }} />}
          </div>
        </div>
      </div>
    </div>
  );
}
