import type { RGB } from './types';

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpRGB = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** สัดส่วนขาวอุ่น (1) ↔ ขาวเย็น (0) ของสี RGB สำหรับไฟขาว 2 โทน */
export const warmth = ([r, , b]: RGB) => Math.max(0, Math.min(1, 0.5 + (r - b) / 510));

export function hsv(h: number, s = 1, v = 1): RGB {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

export function toHsv([r, g, b]: RGB): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx / 255];
}

export function rotateHue(c: RGB, deg: number): RGB {
  const [h, s, v] = toHsv(c);
  return hsv(h + deg, s < 0.05 ? 0.85 : s, v || 1);
}

/** สีที่ไฟรุ่นนั้นออกได้จริง: ไฟขาว 2 โทนแสดงเป็นขาวอุ่น↔ขาวเย็น */
export function shownColor(kind: string, c: RGB): RGB {
  if (kind === 'cob' || kind === 'mole') {
    const w = warmth(c);
    return lerpRGB([205, 225, 255], [255, 205, 140], w);
  }
  if (kind === 'mh' || kind === 'dimmer') return [255, 250, 240];
  return c;
}

export const toHex = (c: RGB) => '#' + c.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
export const fromHex = (h: string): RGB => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) || 0) as RGB;
