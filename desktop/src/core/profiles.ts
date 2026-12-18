import type { BoardId, Profile } from './types';

// ตารางช่องของไฟในห้อง — คัดลอกจากหน้า DMX Helper (ยังไม่ได้เทียบคู่มือผู้ผลิต)
export const PROFILES: Profile[] = [
  {
    id: 'spc540n2', name: 'Nightsun SPC540N2 · PAR RGB 8ch', kind: 'par', beam: 25, verified: true,
    channels: [
      { role: 'dimmer', label: 'Dimmer' }, { role: 'red', label: 'Red' }, { role: 'green', label: 'Green' },
      { role: 'blue', label: 'Blue' }, { role: 'fixed', label: '—' }, { role: 'strobe', label: 'Strobe', value: 0 },
      { role: 'fixed', label: 'Macro' }, { role: 'fixed', label: 'Speed' },
    ],
  },
  {
    id: 'spc103', name: 'Nightsun SPC103 · COB ขาว 8ch', kind: 'cob', beam: 45, verified: true,
    channels: [
      { role: 'dimmer', label: 'Dimmer' }, { role: 'warm', label: 'Warm 1' }, { role: 'cool', label: 'Cool 2' },
      { role: 'warm', label: 'Warm 3' }, { role: 'cool', label: 'Cool 4' }, { role: 'strobe', label: 'Strobe', value: 0 },
      { role: 'fixed', label: 'Macro' }, { role: 'fixed', label: 'Speed' },
    ],
  },
  {
    id: 'spc105p', name: 'Nightsun SPC105P · Molefay 12ch', kind: 'mole', beam: 55, verified: true,
    channels: [
      { role: 'dimmer', label: 'Dimmer' },
      { role: 'cool', label: 'Cool 1' }, { role: 'warm', label: 'Warm 1' }, { role: 'cool', label: 'Cool 2' }, { role: 'warm', label: 'Warm 2' },
      { role: 'cool', label: 'Cool 3' }, { role: 'warm', label: 'Warm 3' }, { role: 'cool', label: 'Cool 4' }, { role: 'warm', label: 'Warm 4' },
      { role: 'strobe', label: 'Strobe', value: 0 }, { role: 'fixed', label: 'Macro' }, { role: 'fixed', label: 'Speed' },
    ],
  },
  {
    id: 'ga082', name: 'Nightsun GA082 · Beam 16ch (Mode 2)', kind: 'mh', beam: 6, panRange: 540, tiltRange: 270, verified: false,
    channels: [
      { role: 'pan', label: 'Pan' }, { role: 'panFine', label: 'Pan fine' }, { role: 'tilt', label: 'Tilt' }, { role: 'tiltFine', label: 'Tilt fine' },
      { role: 'fixed', label: 'Speed' }, { role: 'fixed', label: 'Color' }, { role: 'strobe', label: 'Strobe', value: 255 },
      { role: 'dimmer', label: 'Dimmer' }, { role: 'fixed', label: 'Gobo' }, { role: 'fixed', label: 'Gobo rot' },
      { role: 'fixed', label: 'Prism' }, { role: 'fixed', label: 'Prism rot' }, { role: 'focus', label: 'Focus', value: 128 },
      { role: 'fixed', label: 'Frost' }, { role: 'fixed', label: 'Macro' }, { role: 'fixed', label: 'Reset' },
    ],
  },
  { id: 'dim1', name: 'Dimmer 1ch', kind: 'dimmer', beam: 40, verified: true, channels: [{ role: 'dimmer', label: 'Dimmer' }] },
  {
    id: 'rgb3', name: 'RGB 3ch', kind: 'rgb', beam: 30, verified: true,
    channels: [{ role: 'red', label: 'Red' }, { role: 'green', label: 'Green' }, { role: 'blue', label: 'Blue' }],
  },
  {
    id: 'drgb4', name: 'Dimmer + RGB 4ch', kind: 'rgb', beam: 30, verified: true,
    channels: [{ role: 'dimmer', label: 'Dimmer' }, { role: 'red', label: 'Red' }, { role: 'green', label: 'Green' }, { role: 'blue', label: 'Blue' }],
  },
  {
    id: 'rgbw4', name: 'RGBW 4ch', kind: 'rgb', beam: 30, verified: true,
    channels: [{ role: 'red', label: 'Red' }, { role: 'green', label: 'Green' }, { role: 'blue', label: 'Blue' }, { role: 'white', label: 'White' }],
  },
];

const BY_ID = new Map(PROFILES.map(p => [p.id, p]));
export const profileOf = (id: string): Profile => BY_ID.get(id) ?? PROFILES[0];
export const hasProfile = (id: string) => BY_ID.has(id);

export const KIND_NAME: Record<string, string> = { par: 'PAR', cob: 'COB', mole: 'Molefay', mh: 'Beam', dimmer: 'Dimmer', rgb: 'RGB' };

export interface Board { id: BoardId; name: string; firmware: string; baud: number; channels: number }
export const BOARDS: Record<BoardId, Board> = {
  uno: { id: 'uno', name: 'Arduino Uno', firmware: 'dmx_bridge', baud: 57600, channels: 256 },
  esp32: { id: 'esp32', name: 'ESP32', firmware: 'dmx_bridge_esp32', baud: 115200, channels: 512 },
};

/** Moving Head: ห้ามเงยเกือบแนวนอน (ไม่ยิงเข้าตาคน) */
export const TILT_MIN = -89, TILT_MAX = -10;
export const panLimit = (p: Profile) => Math.max(10, (p.panRange ?? 540) / 2 - 5);
