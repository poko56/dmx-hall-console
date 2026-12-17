"""
เคส 3D print สำหรับกล่องส่ง DMX แบบไม่บัดกรี
  Arduino Uno R3 + breadboard 400 รู + โมดูล MAX485 + สาย DMX ที่ตัดครึ่ง

รัน:  python case_generator.py
ได้ไฟล์: case_body.stl (ตัวเคส), case_lid.stl (ฝา), case_clamp.stl (แผ่นหนีบสาย),
         case_layout.json (ตำแหน่งชิ้นส่วน ใช้ในหน้า preview)

หน่วยเป็นมิลลิเมตร · แก้ค่าด้านล่างแล้วรันใหม่ได้
ไฟล์ STL ประกอบจากรูปทรงปิดหลายชิ้นที่ซ้อนกัน (กล่อง/ท่อ) — slicer ทั่วไป (Cura, PrusaSlicer,
Bambu Studio, Orca) รวมให้เป็นชิ้นเดียวตอน slice
"""
import json, math, struct, os

# ---------------- ค่าที่ปรับได้ ----------------
WALL = 2.4          # ความหนาผนัง
FLOOR = 2.4         # ความหนาพื้น
LID_T = 2.4         # ความหนาฝา
IW, ID, IH = 160.0, 82.0, 40.0   # ขนาดช่องด้านใน กว้าง × ลึก × สูง

# Arduino Uno R3 (68.6 × 53.3 มม.) — ค่ามาตรฐานของบอร์ด ให้วัดบอร์ดจริงเทียบก่อนพิมพ์
UNO_W, UNO_D, PCB_T = 68.6, 53.3, 1.6
UNO_HOLES = [(14.0, 2.5), (15.3, 50.7), (66.1, 7.6), (66.1, 35.5)]   # รูยึดบนบอร์ด (จากมุมซ้ายล่าง)
USB_Y, USB_W, USB_H, USB_PROTRUDE = 38.1, 12.2, 11.0, 6.3            # ช่อง USB-B (กึ่งกลางแนว y)
DCJ_Y, DCJ_W, DCJ_H = 7.9, 9.0, 11.0                                  # แจ็คไฟ DC
STANDOFF_H, STANDOFF_OD, STANDOFF_ID = 6.0, 6.0, 2.6                  # เสายึด (สกรู M3 เกลียวปล่อย)
PORT_CLEAR = 1.5    # ระยะเผื่อรอบช่องพอร์ต

# breadboard 400 รู (ประมาณ 82 × 55 × 8.5) และโมดูล MAX485 (44 × 14)
BB_W, BB_D, BB_H = 82.0, 55.0, 8.5
MOD_W, MOD_D = 44.0, 14.0
FIT = 0.6           # ระยะเผื่อรอบชิ้นส่วนในกรอบวาง

# สาย DMX + ตัวหนีบสาย (strain relief) — วัดเส้นผ่านศูนย์กลางสายจริงแล้วแก้ CABLE_D ก่อนพิมพ์
CABLE_D = 6.0                   # เส้นผ่านศูนย์กลางสาย DMX
CABLE_Y = 15.0                  # ตำแหน่งสายตามแนวลึก (จากผนังหน้า ด้านนอก)
CABLE_Z = 22.0                  # ความสูงแกนกลางสาย
CLAMP_SQUEEZE = 0.5             # แผ่นหนีบกดสายลงกี่ มม. เมื่อขันจนแผ่นชนเสา (+ สันกันลื่นกดเพิ่ม 0.8 มม.)
TONGUE_SQUEEZE = 0.5            # ลิ้นของฝากดสายจากด้านบนกี่ มม.
CLAMP_DX = 9.0                  # ระยะจากผนังขวา (ด้านใน) ถึงกึ่งกลางตัวหนีบ
CLAMP_SPAN = 7.0                # ระยะจากแกนสายถึงเสาสกรูแต่ละข้าง
BAR_W, BAR_T = 8.0, 3.0         # แผ่นหนีบ: กว้าง (ตามแนวสาย) / หนา
POST_OD, POST_ID = 6.5, 2.6     # เสาสกรู M3 เกลียวปล่อย
NOTCH_W = CABLE_D + 0.6         # ช่องสายบนผนังขวา (เปิดจากขอบบนลงมาถึงใต้สาย)
LID_TOL, LIP_T, LIP_H = 0.25, 1.6, 4.0   # ฝาสวมแน่น: ระยะเผื่อ / ความหนาขอบ / ความลึกขอบ

# ---------------- ค่าที่คำนวณ ----------------
W, D, H = IW + 2 * WALL, ID + 2 * WALL, FLOOR + IH
UNO_X = WALL - 0.5 + USB_PROTRUDE          # ขอบซ้ายบอร์ด: หน้า USB อยู่ในผนังเล็กน้อย
UNO_Y = WALL + (ID - UNO_D) / 2 + 6        # ค่อนไปด้านหลัง เว้นที่ด้านหน้า
PCB_Z = FLOOR + STANDOFF_H                 # ใต้บอร์ด
BB_X = WALL + IW - 1.0 - BB_W
BB_Y = WALL + ID - 1.0 - BB_D
MOD_X = BB_X + 12
MOD_Y = WALL + 4.0
CAB_BOT, CAB_TOP = CABLE_Z - CABLE_D / 2, CABLE_Z + CABLE_D / 2
CLAMP_X = W - WALL - CLAMP_DX                 # กึ่งกลางตัวหนีบ (แกน x)
POST_TOP = CAB_TOP - CLAMP_SQUEEZE            # แผ่นหนีบวางบนเสา = ระยะบีบคงที่
TONGUE_BOT = CAB_TOP - TONGUE_SQUEEZE         # ปลายลิ้นฝา (พิกัดตัวเคส)

# ---------------- เครื่องมือสร้าง mesh ----------------
tris = []          # รายการสามเหลี่ยมของชิ้นที่กำลังสร้าง
solids = []        # [(ชื่อ, เริ่ม, จบ)] ไว้ตรวจว่าแต่ละรูปทรงปิดสนิท


def quad(a, b, c, d):            # a-b-c-d ทวนเข็มเมื่อมองจากด้านนอก
    tris.append((a, b, c)); tris.append((a, c, d))


def box(x0, y0, z0, x1, y1, z1, name='box'):
    s = len(tris)
    p = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
         (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    quad(p[0], p[3], p[2], p[1])   # ล่าง
    quad(p[4], p[5], p[6], p[7])   # บน
    quad(p[0], p[1], p[5], p[4])   # หน้า (y0)
    quad(p[1], p[2], p[6], p[5])   # ขวา
    quad(p[2], p[3], p[7], p[6])   # หลัง
    quad(p[3], p[0], p[4], p[7])   # ซ้าย
    solids.append((name, s, len(tris)))


def tube(cx, cy, z0, z1, ro, ri, n=40, name='tube'):
    s = len(tris)
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        o0 = (cx + ro * math.cos(a0), cy + ro * math.sin(a0)); o1 = (cx + ro * math.cos(a1), cy + ro * math.sin(a1))
        i0 = (cx + ri * math.cos(a0), cy + ri * math.sin(a0)); i1 = (cx + ri * math.cos(a1), cy + ri * math.sin(a1))
        quad((*o0, z0), (*o1, z0), (*o1, z1), (*o0, z1))      # ผิวนอก
        quad((*i1, z0), (*i0, z0), (*i0, z1), (*i1, z1))      # ผิวใน
        quad((*o0, z1), (*o1, z1), (*i1, z1), (*i0, z1))      # วงแหวนบน
        quad((*o1, z0), (*o0, z0), (*i0, z0), (*i1, z0))      # วงแหวนล่าง
    solids.append((name, s, len(tris)))


def slab_with_holes(axis, fixed0, fixed1, u0, u1, v0, v1, holes, name):
    """แผ่นผนังที่มีช่องสี่เหลี่ยม: axis='x' แผ่นตั้งฉากแกน x (u=y, v=z) · axis='y' (u=x, v=z)
    holes = [(u0,u1,v0,v1)] — แบ่งเป็นกล่องย่อยที่ไม่อยู่ในช่อง"""
    us = sorted({u0, u1, *[c for h in holes for c in h[:2] if u0 < c < u1]})
    vs = sorted({v0, v1, *[c for h in holes for c in h[2:] if v0 < c < v1]})
    for i in range(len(us) - 1):
        run = None
        for j in range(len(vs) - 1):
            cu, cv = (us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2
            inside = any(h[0] < cu < h[1] and h[2] < cv < h[3] for h in holes)
            if not inside and run is None: run = vs[j]
            if (inside or j == len(vs) - 2) and run is not None:
                top = vs[j] if inside else vs[j + 1]
                if axis == 'x': box(fixed0, us[i], run, fixed1, us[i + 1], top, name)
                else:           box(us[i], fixed0, run, us[i + 1], fixed1, top, name)
                run = None


def write_stl(path, triangles, title):
    with open(path, 'wb') as f:
        f.write(title.encode('ascii', 'replace')[:80].ljust(80, b' '))
        f.write(struct.pack('<I', len(triangles)))
        for a, b, c in triangles:
            ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
            vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
            nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
            l = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
            f.write(struct.pack('<12fH', nx / l, ny / l, nz / l, *a, *b, *c, 0))


def check_closed(triangles, solid_list):
    """ตรวจทุกรูปทรง: ทุกขอบใช้ 2 ครั้งในทิศตรงข้าม (ปิดสนิท) และปริมาตรเป็นบวก (ผิวหันออก)"""
    bad = []
    for name, s, e in solid_list:
        edges = {}
        vol = 0.0
        for a, b, c in triangles[s:e]:
            for p, q in ((a, b), (b, c), (c, a)):
                k = (tuple(round(x, 5) for x in p), tuple(round(x, 5) for x in q))
                edges[k] = edges.get(k, 0) + 1
            vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
        open_edges = sum(1 for (p, q), n in edges.items() if edges.get((q, p), 0) != n)
        if open_edges or vol <= 0: bad.append((name, open_edges, round(vol, 2)))
    return bad


# ================= ตัวเคส =================
# พื้น
box(0, 0, 0, W, D, FLOOR, 'floor')
# ผนังซ้าย: ช่อง USB-B และแจ็ค DC
z_port0 = PCB_Z - PORT_CLEAR
usb = (UNO_Y + USB_Y - USB_W / 2 - PORT_CLEAR, UNO_Y + USB_Y + USB_W / 2 + PORT_CLEAR, z_port0, PCB_Z + PCB_T + USB_H + PORT_CLEAR)
dcj = (UNO_Y + DCJ_Y - DCJ_W / 2 - PORT_CLEAR, UNO_Y + DCJ_Y + DCJ_W / 2 + PORT_CLEAR, z_port0, PCB_Z + PCB_T + DCJ_H + PORT_CLEAR)
slab_with_holes('x', 0, WALL, 0, D, FLOOR - 0.2, H, [usb, dcj], 'wall_left')
# ผนังขวา: ช่องสาย DMX เปิดจากขอบบนลงมาถึงใต้สาย (ปิดด้วยลิ้นของฝา)
cable = (CABLE_Y - NOTCH_W / 2, CABLE_Y + NOTCH_W / 2, CAB_BOT, H + 1)
slab_with_holes('x', W - WALL, W, 0, D, FLOOR - 0.2, H, [cable], 'wall_right')
# ผนังหน้า/หลัง (ระหว่างผนังซ้าย-ขวา)
box(WALL - 0.2, 0, FLOOR - 0.2, W - WALL + 0.2, WALL, H, 'wall_front')
box(WALL - 0.2, D - WALL, FLOOR - 0.2, W - WALL + 0.2, D, H, 'wall_back')
# เสายึด Uno (ท่อ ฝังลงพื้น 0.2 มม.)
for hx, hy in UNO_HOLES:
    tube(UNO_X + hx, UNO_Y + hy, FLOOR - 0.2, PCB_Z, STANDOFF_OD / 2, STANDOFF_ID / 2, name='standoff')
# กรอบวาง breadboard (มุม L 4 มุม สูง 3 มม.)
def corner_L(x, y, sx, sy, h=3.0, L=10.0, t=1.6, name='frame'):
    """มุม L ของกรอบวาง: (x,y) = มุมพื้นที่วาง (ขอบชิ้นส่วน + ระยะเผื่อ), sx/sy = ทิศเข้าหาชิ้นส่วน
    ขาของมุมแนบขอบชิ้นส่วนจากด้านนอก จึงไม่ล้ำเข้าไปในพื้นที่วาง"""
    xo, yo = x - sx * t, y - sy * t          # มุมด้านนอก
    box(min(xo, x + sx * L), min(yo, y), FLOOR - 0.2, max(xo, x + sx * L), max(yo, y), FLOOR + h, name)   # ขาแนวแกน x
    box(min(xo, x), min(yo, y + sy * L), FLOOR - 0.2, max(xo, x), max(yo, y + sy * L), FLOOR + h, name)   # ขาแนวแกน y
bx0, by0, bx1, by1 = BB_X - FIT, BB_Y - FIT, BB_X + BB_W + FIT, BB_Y + BB_D + FIT
corner_L(bx0, by0, 1, 1); corner_L(bx1, by0, -1, 1); corner_L(bx0, by1, 1, -1); corner_L(bx1, by1, -1, -1)
# กรอบวางโมดูล MAX485
mx0, my0, mx1, my1 = MOD_X - FIT, MOD_Y - FIT, MOD_X + MOD_W + FIT, MOD_Y + MOD_D + FIT
for (x, y, sx, sy) in ((mx0, my0, 1, 1), (mx1, my0, -1, 1), (mx0, my1, 1, -1), (mx1, my1, -1, -1)):
    corner_L(x, y, sx, sy, h=2.5, L=6.0, name='frame_mod')
# ตัวหนีบสาย: แท่นรองใต้สาย + เสาสกรู 2 ต้น (แผ่นหนีบพิมพ์แยก ขันสกรู M3 กดลงบนเสา)
box(CLAMP_X - BAR_W / 2, CABLE_Y - CABLE_D / 2 - 1.5, FLOOR - 0.2, CLAMP_X + BAR_W / 2, CABLE_Y + CABLE_D / 2 + 1.5, CAB_BOT, 'saddle')
for s in (-1, 1):
    tube(CLAMP_X, CABLE_Y + s * CLAMP_SPAN, FLOOR - 0.2, POST_TOP, POST_OD / 2, POST_ID / 2, name='clamp_post')

body_tris, body_solids = tris, solids
# ================= ฝา =================
tris, solids = [], []
box(0, 0, 0, W, D, LID_T, 'lid_plate')
# ขอบสวมด้านใน (กลับหัวตอนใช้งาน: พิมพ์โดยให้แผ่นฝาแนบฐาน ขอบชี้ขึ้น)
lx0, ly0 = WALL + LID_TOL, WALL + LID_TOL
lx1, ly1 = W - WALL - LID_TOL, D - WALL - LID_TOL
zl0, zl1 = LID_T - 0.2, LID_T + LIP_H
box(lx0, ly0, zl0, lx1, ly0 + LIP_T, zl1, 'lip')                     # ด้านหน้า
box(lx0, ly1 - LIP_T, zl0, lx1, ly1, zl1, 'lip')                     # ด้านหลัง
box(lx0, ly0, zl0, lx0 + LIP_T, ly1, zl1, 'lip')                     # ด้านซ้าย
box(lx1 - LIP_T, ly0, zl0, lx1, ly1, zl1, 'lip')                     # ด้านขวา
# ลิ้นปิดช่องสาย: อยู่ในแนวผนังขวา ยื่นลงมากดสายจากด้านบน
# ฝาพลิกรอบแกน x ตอนใช้งาน: y_ฝา = D - y_เคส, z_ฝา = (H + LID_T) - z_เคส
tw = NOTCH_W - 0.4
box(W - WALL + 0.2, D - CABLE_Y - tw / 2, LID_T - 0.2, W - 0.2, D - CABLE_Y + tw / 2, H + LID_T - TONGUE_BOT, 'tongue')
lid_tris, lid_solids = tris, solids

# ================= แผ่นหนีบสาย =================
tris, solids = [], []
HOLE = 3.4                                         # รูสกรู M3 (สี่เหลี่ยม 3.4 มม. สกรูผ่านได้)
BAR_L = 2 * CLAMP_SPAN + POST_OD + 1
y0b = -BAR_L / 2
def plate_with_square_holes(x0, y0, x1, y1, z0, z1, centers, hs, name):
    xs = sorted({x0, x1, *[c[0] + d * hs / 2 for c in centers for d in (-1, 1)]})
    ys = sorted({y0, y1, *[c[1] + d * hs / 2 for c in centers for d in (-1, 1)]})
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            cx, cy = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
            if any(abs(cx - c[0]) < hs / 2 and abs(cy - c[1]) < hs / 2 for c in centers): continue
            box(xs[i], ys[j], z0, xs[i + 1], ys[j + 1], z1, name)
plate_with_square_holes(0, y0b, BAR_W, -y0b, 0, BAR_T, [(BAR_W / 2, -CLAMP_SPAN), (BAR_W / 2, CLAMP_SPAN)], HOLE, 'bar')
# สันกันลื่น 2 เส้น (ด้านที่กดสาย — พิมพ์โดยให้สันชี้ขึ้น)
for xr in (BAR_W / 2 - 2.0, BAR_W / 2 + 2.0):
    box(xr - 0.6, -CABLE_D / 2 - 0.5, BAR_T - 0.2, xr + 0.6, CABLE_D / 2 + 0.5, BAR_T + 0.8, 'ridge')
bar_tris, bar_solids = tris, solids

# ================= ตรวจและเขียนไฟล์ =================
if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    for nm, T, S in (('case_body', body_tris, body_solids), ('case_lid', lid_tris, lid_solids),
                     ('case_clamp', bar_tris, bar_solids)):
        bad = check_closed(T, S)
        print(f'{nm}: {len(S)} solids, {len(T)} triangles, open/inverted solids: {bad or "none"}')
        write_stl(os.path.join(here, nm + '.stl'), T, f'DMX box {nm} (mm)')
    layout = dict(W=W, D=D, H=H, WALL=WALL, FLOOR=FLOOR, LID_T=LID_T,
                  uno=dict(x=UNO_X, y=UNO_Y, z=PCB_Z, w=UNO_W, d=UNO_D, t=PCB_T, usbY=USB_Y, usbW=USB_W, usbH=USB_H,
                           usbProtrude=USB_PROTRUDE, dcY=DCJ_Y, dcW=DCJ_W, dcH=DCJ_H, holes=UNO_HOLES),
                  bb=dict(x=BB_X, y=BB_Y, w=BB_W, d=BB_D, h=BB_H), mod=dict(x=MOD_X, y=MOD_Y, w=MOD_W, d=MOD_D),
                  cable=dict(y=CABLE_Y, z=CABLE_Z, d=CABLE_D, notchW=NOTCH_W),
                  clamp=dict(x=CLAMP_X, span=CLAMP_SPAN, postTop=POST_TOP, barW=BAR_W, barT=BAR_T, barL=BAR_L),
                  tongueBot=TONGUE_BOT, usbHole=usb, dcHole=dcj)
    json.dump(layout, open(os.path.join(here, 'case_layout.json'), 'w'), indent=1)
    lid_h = max(LID_T + LIP_H, H + LID_T - TONGUE_BOT)
    print(f'outer size body: {W:.1f} x {D:.1f} x {H:.1f} mm · lid: {W:.1f} x {D:.1f} x {lid_h:.1f} mm (incl. tongue)'
          f' · clamp: {BAR_W:.1f} x {BAR_L:.1f} x {BAR_T + 0.8:.1f} mm')
