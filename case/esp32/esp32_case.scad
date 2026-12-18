// กล่องส่ง DMX แบบ ESP32 — ทรงสี่เหลี่ยม ลบคมขอบ
// ฝาครอบสี่เหลี่ยม ปิดทึบ + ลายหกเหลี่ยมแกะ (ไม่ทะลุ) + ป้ายเฉียงชิ้นแยก (พิมพ์สีตัด)
// + เส้นร่องหักมุมด้านข้าง + ฐานหดเข้าใต้กล่อง (ดูเหมือนลอย) · สกรูซ่อนใต้กล่อง
// แผงหลัง: รูลอดสาย DMX (มีจุดรัดเคเบิลไทร์ข้างใน) + โมดูล USB-C ยึดสกรู M2 + น็อตฝังใน
//
// ส่งออกเป็น STL:
//   openscad -D 'PART="cover"' -o esp32_case_cover.stl esp32_case.scad
//   openscad -D 'PART="base"'  -o esp32_case_base.stl  esp32_case.scad
//   openscad -D 'PART="badge"' -o esp32_case_badge.stl esp32_case.scad
// ภาพประกอบ: PART="assembly" | "exploded" | "open"
//
// หน่วยเป็นมิลลิเมตร · วัดบอร์ด สาย DMX และโมดูล USB-C ของจริงแล้วแก้ค่าด้านล่างก่อนพิมพ์
PART = "assembly";

// ---------------- ขนาดฝาครอบ ----------------
W = 120; D = 72; H = 44;              // ยาว × ลึก × สูง (ไม่รวมฐานใต้กล่อง)
WALL = 2.4; TOP_T = 2.4; BASE_T = 3;
C = 2;                                // ลบคมมุมแนวตั้ง (ทรงสี่เหลี่ยม)
CT = 2;                               // ลบคมขอบบน 45°
TOL = 0.25;
PLINTH = 4;                           // ฐานหดเข้าใต้กล่อง (สูง)
EDGE_R = 0;                           // ตัดเหลี่ยมมุมแนวตั้งเพิ่ม (0 = ไม่ตัด)
EB = 0.8;                             // ลบคมขอบล่าง
EB_MID = 0;                           // ลบคมรอยต่อผนัง→ขอบเอียง (0 = ไม่มี)
EB_TOP = 0;                           // ลบคมขอบหน้าบนเพิ่ม (0 = ไม่มี)

// ---------------- ESP32 DevKit ----------------
// DevKitC 38 ขา ≈ 54.4 × 27.9 · DOIT 30 ขา ≈ 51.5 × 28.3 → ตั้ง ESP_L ตามบอร์ดจริง (+0.5)
ESP_L = 55; ESP_W = 28.5; PCB_T = 1.6;
ESP_RAISE = 18;
ESP_YC = 44;
BLOCK_W = 14;
USB_GAP = 30;                         // ที่ว่างหน้าช่อง micro-USB ของบอร์ด (หัวสายที่ต่อไปโมดูล USB-C)

// ---------------- โมดูล RS-485 ----------------
MOD_L = 44; MOD_W = 15; MOD_X = 55; MOD_Y = 6;   // ขั้ว A/B หันไปทางแผงหลัง
FIT = 0.6;

// ---------------- แผงหลัง: สาย DMX ----------------
CABLE_D = 5.7;                        // เส้นผ่านศูนย์กลางสาย DMX (วัดจริง)
CABLE_HOLE = CABLE_D + 0.5;
CABLE_Y = 22; CABLE_Z = 14;           // ตำแหน่งรูลอดสาย (วัดจากผิวหน้า / ใต้ฝาครอบ)
TIE_W = 3.8; TIE_H = 1.8;             // ช่องร้อยเคเบิลไทร์ (ไทร์กว้างไม่เกิน 3.6 มม.)

// ---------------- แผงหลัง: โมดูล USB-C ยึดสกรู (วัดจากรูป) ----------------
TC_PLATE = [19, 6.5]; TC_T = 1.2;     // แผ่นหน้าโมดูล กว้าง × สูง, หนา
TC_HOLE_DX = 15.3; TC_SCREW = 2.3;    // ระยะรูสกรู, รู M2
TC_SLOT = [11, 5];                    // ช่องทะลุให้ตัวช่องเสียบ + แผ่นวงจรด้านหลัง
TC_Y = 50; TC_Z = 29;                 // กึ่งกลางโมดูล
NUT_AF = 4.3; NUT_DEPTH = 2;          // ช่องฝังน็อต M2 ด้านใน
PAD_T = 3;                            // แผ่นหนาเสริมด้านในรอบโมดูล

// ---------------- สกรูและยาง ----------------
BOSS = 12;                            // ระยะเสาสกรูจากขอบนอก
BOSS_D = 8; BOSS_HOLE = 2.6;
SCREW_D = 3.4; CSK_D = 6.6;
FOOT_D = 10.5; FOOT_DEPTH = 1;

// ---------------- ลวดลาย ----------------
PANEL_INSET = 0.8;
GROOVE = 1.4; GROOVE_D = 0.7;
LINE = [[16, 29], [80, 29], [94, 15], [104, 15]];   // เส้นร่องด้านข้าง (x, z)
HEX = 5; HEX_PITCH = 6.4;
GRILL = [66, 16, 102, 56];            // พื้นที่ลายหกเหลี่ยม x0 y0 x1 y1
GRILL_DEPTH = 0.8;                    // แกะลึก (ไม่ทะลุ กล่องปิดทึบ)
BADGE_C = [36, 36]; BADGE = [44, 22]; BADGE_SLANT = 6; BADGE_T = 1.2; BADGE_TOL = 0.15;
FONT = "Liberation Sans:style=Bold";

$fn = 64;

// ---------------- ค่าที่คำนวณ ----------------
FLOOR = BASE_T;
ESP_X1 = W - WALL - USB_GAP;          // ปลายด้าน micro-USB
ESP_X0 = ESP_X1 - ESP_L;              // ปลายด้านเสาอากาศ
ESP_Y0 = ESP_YC - ESP_W / 2;
ESP_Z0 = FLOOR + ESP_RAISE;
ZB = H - CT - WALL * (sqrt(2) - 1);              // ผนังในเริ่มเอียง
TOP_IN = CT - TOP_T + WALL * sqrt(2);             // ระยะหดของเพดานด้านใน
BOSSES = [for (x = [BOSS, W - BOSS]) for (y = [BOSS, D - BOSS]) [x, y]];
FEET = [for (x = [24, W - 24]) for (y = [17, D - 17]) [x, y]];

module oct(w = W, d = D, c = C) polygon([[c, 0], [w - c, 0], [w, c], [w, d - c], [w - c, d], [c, d], [0, d - c], [0, c]]);
module slab(z, inset, h = 0.01) translate([0, 0, z]) linear_extrude(h) offset(delta = EDGE_R, chamfer = true) offset(delta = -(inset + EDGE_R)) oct();
// ผิวนอก: ลบคมขอบล่าง · ผนังตรง · เหลี่ยมรอยต่อ · เอียง 45° · ลบคมขอบบน
module outer() hull() {
  slab(0, EB); slab(EB, 0, H - CT - EB_MID - EB);
  slab(H - CT + EB_MID, EB_MID); slab(H - EB_TOP, CT - EB_TOP); slab(H - 0.01, CT + EB_TOP);
}
module inner() hull() { slab(-1, WALL, ZB + 1); slab(H - TOP_T - 0.01, TOP_IN); }
module txt(t, s, h = 1, sp = 1.1) linear_extrude(h) text(t, size = s, font = FONT, halign = "center", valign = "center", spacing = sp);
module cham_rect(w, h, c) polygon([[c, 0], [w - c, 0], [w, c], [w, h - c], [w - c, h], [c, h], [0, h - c], [0, c]]);
module badge_shape(grow = 0) offset(delta = grow) translate([-BADGE[0] / 2 - BADGE_SLANT / 2, -BADGE[1] / 2])
  polygon([[0, 0], [BADGE[0], 0], [BADGE[0] + BADGE_SLANT, BADGE[1]], [BADGE_SLANT, BADGE[1]]]);

// แผงเว้าหัว-ท้าย (end 0 = หน้า, 1 = แผงหลัง)
module end_panel(end) {
  pw = D - 2 * C - 2; ph = H - CT - 4;
  translate([end == 0 ? -1 : W - PANEL_INSET, (D - pw) / 2, 2.5]) rotate([90, 0, 90]) linear_extrude(PANEL_INSET + 1) cham_rect(pw, ph, 5);
}
// เส้นร่องตามจุด (x, z) บนผนังหน้า (side 0) หรือหลัง (side 1)
module groove_line(pts, side) {
  y = side == 0 ? -1 : D - GROOVE_D;
  for (i = [0 : len(pts) - 2]) hull() for (p = [pts[i], pts[i + 1]])
    translate([p[0] - GROOVE / 2, y, p[1] - GROOVE / 2]) cube([GROOVE, GROOVE_D + 1, GROOVE]);
}
module grill() {
  rows = floor((GRILL[3] - GRILL[1]) / (HEX_PITCH * 0.866));
  for (r = [0 : rows]) for (x = [GRILL[0] + (r % 2) * HEX_PITCH / 2 : HEX_PITCH : GRILL[2]])
    translate([x, GRILL[1] + r * HEX_PITCH * 0.866, H - GRILL_DEPTH]) rotate([0, 0, 30]) cylinder(d = HEX, h = GRILL_DEPTH + 1, $fn = 6);
}

module cover() {
  difference() {
    intersection() {
      outer();
      union() {
        difference() { outer(); inner(); }
        for (b = BOSSES) translate([b[0], b[1], FLOOR]) cylinder(d = BOSS_D, h = H);
        // แท่งกันบอร์ดยก: กดตรงส่วนเสาอากาศของโมดูล (ไม่ใช่ฝาโลหะ) เว้น ~1 มม.
        hz = ESP_Z0 + PCB_T + 0.8 + 1.0;
        translate([ESP_X0 + 3, ESP_YC, hz]) cylinder(d = 5, h = H);
        // แผ่นหนาเสริมด้านในรอบโมดูล USB-C (มีช่องฝังน็อต)
        translate([W - WALL - PAD_T, TC_Y - (TC_HOLE_DX + 10) / 2, TC_Z - 5]) cube([PAD_T + 0.5, TC_HOLE_DX + 10, 10]);
      }
    }
    for (b = BOSSES) translate([b[0], b[1], FLOOR - 1]) cylinder(d = BOSS_HOLE, h = 14);
    end_panel(0); end_panel(1);
    // รูลอดสาย DMX + ลบมุมด้านนอก
    translate([W - WALL - 1, CABLE_Y, CABLE_Z]) rotate([0, 90, 0]) cylinder(d = CABLE_HOLE, h = WALL + 2);
    translate([W - PANEL_INSET - 1.01, CABLE_Y, CABLE_Z]) rotate([0, 90, 0]) cylinder(d1 = CABLE_HOLE, d2 = CABLE_HOLE + 2.2, h = 1.1);
    // โมดูล USB-C: ร่องวางแผ่นหน้า + ช่องทะลุ + รูสกรู + ช่องฝังน็อต
    px0 = W - PANEL_INSET;
    translate([px0 - TC_T, TC_Y - TC_PLATE[0] / 2 - 0.2, TC_Z - TC_PLATE[1] / 2 - 0.2]) cube([TC_T + 1, TC_PLATE[0] + 0.4, TC_PLATE[1] + 0.4]);
    translate([W - WALL - PAD_T - 1, TC_Y - TC_SLOT[0] / 2, TC_Z - TC_SLOT[1] / 2]) cube([WALL + PAD_T + 2, TC_SLOT[0], TC_SLOT[1]]);
    for (sy = [-1, 1]) {
      translate([W - WALL - PAD_T - 1, TC_Y + sy * TC_HOLE_DX / 2, TC_Z]) rotate([0, 90, 0]) cylinder(d = TC_SCREW, h = WALL + PAD_T + 2);
      translate([W - WALL - PAD_T - 0.01, TC_Y + sy * TC_HOLE_DX / 2, TC_Z]) rotate([0, 90, 0]) rotate([0, 0, 30]) cylinder(d = NUT_AF / cos(30), h = NUT_DEPTH, $fn = 6);
    }
    for (s = [0, 1]) for (dz = [0, -3.2]) groove_line([for (p = LINE) [p[0], p[1] + dz]], s);
    grill();
    translate([BADGE_C[0], BADGE_C[1], H - BADGE_T]) linear_extrude(BADGE_T + 1) badge_shape(BADGE_TOL);
    // ตัวอักษรบนแผงหลัง
    px = W - PANEL_INSET - 0.6;
    translate([px, CABLE_Y, CABLE_Z + 9]) rotate([90, 0, 90]) txt("DMX OUT", 3.2);
    translate([px, TC_Y, TC_Z - 8.5]) rotate([90, 0, 90]) txt("USB-C", 3.2);
    // ตัวอักษรบนแผงหน้า
    ux = PANEL_INSET + 0.6;
    translate([ux, D / 2, H / 2 + 4]) rotate([90, 0, -90]) txt("DMX BRIDGE", 4.4);
    translate([ux, D / 2, H / 2 - 4]) rotate([90, 0, -90]) txt("ESP32 · 512 CH", 3);
  }
}

module badge() {
  difference() {
    hull() { linear_extrude(BADGE_T - 0.4) badge_shape(); linear_extrude(BADGE_T) badge_shape(-0.4); }   // ลบคมขอบบนป้าย
    translate([0, 2.8, BADGE_T - 0.6]) txt("DMX", 8.5, 1, 1.15);
    translate([0, -6, BADGE_T - 0.6]) txt("BRIDGE  ·  512 CH", 2.8, 1, 1.1);
  }
}

module base() {
  difference() {
    union() {
      linear_extrude(BASE_T) offset(delta = -(WALL + TOL)) oct();
      // ฐานหดเข้าใต้กล่อง (ขอบเอียงเข้า)
      hull() { slab(-0.01, 1.2, 0.01); slab(-PLINTH, 1.2 + PLINTH); }
      // แท่นรอง ESP32: ปลาย micro-USB / ปลายเสาอากาศ + ขอบกันเลื่อน (รับแรงตอนเสียบสาย)
      translate([ESP_X1 - 6, ESP_YC - BLOCK_W / 2, 0]) cube([6, BLOCK_W, ESP_Z0]);
      translate([ESP_X0 - 0.5, ESP_YC - BLOCK_W / 2, 0]) cube([6.5, BLOCK_W, ESP_Z0]);
      translate([ESP_X0 - 3.5, ESP_YC - BLOCK_W / 2, 0]) cube([3, BLOCK_W, ESP_Z0 + 3]);
      // จุดรัดเคเบิลไทร์ สาย DMX
      difference() {
        translate([W - WALL - 12, CABLE_Y - 5.5, 0]) cube([5, 11, CABLE_Z - CABLE_D / 2 - 0.4]);
        translate([W - WALL - 12 + (5 - TIE_W) / 2, CABLE_Y - 7, BASE_T + 2.5]) cube([TIE_W, 14, TIE_H]);
      }
      translate([MOD_X - 1.2, MOD_Y - 1.2, 0]) difference() {
        cube([MOD_L + FIT + 2.4, MOD_W + FIT + 2.4, BASE_T + 3]);
        translate([1.2, 1.2, BASE_T]) cube([MOD_L + FIT, MOD_W + FIT, 10]);
      }
    }
    for (b = BOSSES) {
      translate([b[0], b[1], -PLINTH - 1]) cylinder(d = SCREW_D, h = PLINTH + BASE_T + 2);
      translate([b[0], b[1], -PLINTH - 0.01]) cylinder(d1 = CSK_D, d2 = SCREW_D, h = (CSK_D - SCREW_D) / 2);
    }
    for (f = FEET) translate([f[0], f[1], -PLINTH - 0.01]) cylinder(d = FOOT_D, h = FOOT_DEPTH);
    translate([W / 2, D / 2, -PLINTH - 0.01]) mirror([1, 0, 0]) txt("DMX BRIDGE · ESP32", 4, 0.6);
  }
}

// ---------------- ชิ้นส่วนจำลองสำหรับภาพประกอบ ----------------
module parts() {
  color("#1f6f43") translate([ESP_X0, ESP_Y0, ESP_Z0]) cube([ESP_L - 0.5, ESP_W - 0.6, PCB_T]);
  color("#2a2a2a") translate([ESP_X0, ESP_Y0 + 5, ESP_Z0 + PCB_T]) cube([25.5, 18, 0.8]);   // แผ่นโมดูล WROOM (ส่วนเสาอากาศอยู่ปลาย)
  color("#c8c8c8") translate([ESP_X0 + 7, ESP_Y0 + 6, ESP_Z0 + PCB_T + 0.8]) cube([17, 16, 2.4]);
  color("#999") translate([ESP_X1 - 6, ESP_YC - 4, ESP_Z0 + PCB_T]) cube([6, 8, 3]);
  color("#222") for (s = [0, 1]) translate([ESP_X0 + 4, ESP_Y0 + 1 + s * (ESP_W - 3.6), ESP_Z0 - 2.5]) cube([ESP_L - 6, 2.5, 2.5]);
  color("#333") translate([ESP_X1, ESP_YC - 5, ESP_Z0 + PCB_T - 0.5]) cube([12, 10, 6]);     // หัว micro-USB
  color("#b33") translate([MOD_X + FIT / 2, MOD_Y + FIT / 2, BASE_T]) cube([MOD_L, MOD_W, PCB_T]);
  color("#36c") translate([MOD_X + MOD_L - 9, MOD_Y + 2, BASE_T + PCB_T]) cube([8, 11, 9]);
}
module back_parts() {
  // โมดูล USB-C
  color("#e8e8ec") translate([W - PANEL_INSET - TC_T, TC_Y - TC_PLATE[0] / 2, TC_Z - TC_PLATE[1] / 2]) cube([TC_T, TC_PLATE[0], TC_PLATE[1]]);
  color("#b8a26a") translate([W - PANEL_INSET - 0.2, TC_Y, TC_Z]) rotate([0, 90, 0]) hull() for (s = [-1, 1]) translate([0, s * 2.9, 0]) cylinder(d = 3.8, h = 0.4);
  color("#111") translate([W - PANEL_INSET, TC_Y, TC_Z]) rotate([0, 90, 0]) hull() for (s = [-1, 1]) translate([0, s * 2.6, 0]) cylinder(d = 3.0, h = 0.3);
  color("#2456a8") translate([W - WALL - PAD_T - 9, TC_Y - 3.5, TC_Z - 0.8]) cube([10, 7, 1.6]);
  color("#ccc") for (s = [-1, 1]) translate([W - PANEL_INSET, TC_Y + s * TC_HOLE_DX / 2, TC_Z]) rotate([0, 90, 0]) cylinder(d = 3.6, h = 1);
  // สาย DMX
  color("#151515") translate([W - WALL - 16, CABLE_Y, CABLE_Z]) rotate([0, 90, 0]) cylinder(d = CABLE_D, h = 40);
}
module feet_part() color("#111") for (f = FEET) translate([f[0], f[1], -PLINTH - 1.5]) cylinder(d = 10, h = 2.5);
module badge_at() translate([BADGE_C[0], BADGE_C[1], H - BADGE_T]) badge();

COVER_C = "#1c1e22"; BASE_C = "#2c2f35"; ACCENT = "#2d8ceb";
if (PART == "cover") translate([0, D, H]) rotate([180, 0, 0]) cover();   // ด้านบนวางลงฐานพิมพ์
else if (PART == "base") translate([0, 0, PLINTH]) base();
else if (PART == "badge") badge();
else if (PART == "exploded") { color(BASE_C) base(); parts(); feet_part(); translate([0, 0, 45]) { color(COVER_C) cover(); back_parts(); translate([0, 0, 18]) color(ACCENT) badge_at(); } }
else if (PART == "open") { color(BASE_C) base(); parts(); feet_part(); }
else if (PART != "none") { color(BASE_C) base(); color(COVER_C) cover(); color(ACCENT) badge_at(); parts(); back_parts(); feet_part(); }
