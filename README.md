# DMX Hall Console

คอนโซลควบคุมไฟเวทีสำหรับห้องจัดเลี้ยง/ประชุม 15 × 30 × 10 ม. (ผัง 41 fixture / 16 UNIT ตามเว็บ DMX Helper สำหรับ KING KONG 256A)
ควบคุมด้วยจอยสติ๊ก คีย์บอร์ด และเมาส์ ส่งสัญญาณ DMX512 ผ่าน Arduino Uno + MAX485 หรือ ESP32 + โมดูล RS-485 3.3V

A gamepad-driven stage-light console for a banquet hall. Runs in the browser (Edge/Chrome), talks to an
Arduino Uno + MAX485 DMX interface over Web Serial.

## โครงสร้าง

```
dmx-hall-console/
├── desktop-app/   ← โปรแกรมเดสก์ท็อป Windows/Mac (ตัวหลัก)
├── web-app/       ← แอปเว็บรุ่นเดิม (เปิดในเบราว์เซอร์)
├── firmware/      ← เฟิร์มแวร์บอร์ด Arduino Uno / ESP32
├── case/          ← กล่องพิมพ์ 3D
└── docs/          ← แผนต่อสายและรายการซื้อของ
```

| ที่ | คืออะไร |
|---|---|
| `desktop-app/` | **โปรแกรมเดสก์ท็อป Windows/Mac (เวอร์ชัน 2, เขียนใหม่)** Electron + TypeScript, ระบบคุมไฟทำงานแยกจากหน้าจอ, ภาพ 3D, ซีน 80 ช่อง, Cue list — ดู `desktop-app/README.md` |
| `web-app/hall-sim.html` | ตัวแอปเว็บรุ่นเดิม (ไฟล์เดียว): ซิมห้อง 3D, จอย, ซีน 20 ช่อง, เอฟเฟกต์, ตัวช่วยทดสอบไฟ, ส่งออก DMX |
| `web-app/install/` | ชุดติดตั้งแอปเว็บแบบ Edge `--app` (`Install.ps1`; `index.html` คือสำเนาของ hall-sim) |
| `web-app/stage-sim.html` | ซิมเวทีรุ่นแรก |
| `firmware/dmx_bridge/` | เฟิร์มแวร์ Arduino Uno (`dmx_bridge.ino` + `DmxOutFast`) รับเฟรมจากคอมแล้วส่ง DMX ที่ขา D3 |
| `firmware/dmx_bridge_esp32/` | เฟิร์มแวร์ ESP32 (ไม่ต้องลงไลบรารี) ส่ง DMX 512 ช่องด้วย UART ฮาร์ดแวร์ ขา TX = GPIO17, DE/RE = GPIO4 (C3: 7/6) |
| `firmware/dmx_test_simple/` | สเก็ตช์ทดสอบ DMX แบบง่าย (DmxSimple) |
| `case/` | ไฟล์ 3D print เคส Uno และตัวสร้าง (`case_generator.py`) · `case/esp32/` กล่อง ESP32 (OpenSCAD + STL) |
| `docs/` | แผนต่อสาย MAX485/XLR และรายการซื้อของ |

## ฮาร์ดแวร์

```
คอม ──USB──▶ Arduino Uno (D3) ──▶ MAX485 (DI) ──A/B──▶ XLR (pin 3 = A/Data+, pin 2 = B/Data−, pin 1 = GND) ──▶ ไฟ
```

- MAX485: DE และ RE ต่อรวมกันเข้า 5V, RO ไม่ต่อ
- อย่าต่อเข้าสายเดียวกับคอนโซล KK256A โดยตรง ใช้ DMX merger/switch คั่น
- ESP32: ใช้โมดูล RS-485 แบบ 3.3V (MAX3485/SP3485) หรือแบบแยกกราวด์ (ADM2587E) ต่อ DI ← GPIO17, DE+RE ← GPIO4, VCC 3.3V
- Arduino: serial 57600 (ESP32: 115200), เฟรมไบนารี `0xA5, cmd, len, payload, checksum` (SET 0x01 / BLACKOUT 0x02 / PING 0x03)

## เริ่มใช้งาน

1. **แนะนำ:** ติดตั้งโปรแกรมเดสก์ท็อปจาก `desktop-app/` (ดูวิธี build ใน `desktop-app/README.md`)
   หรือใช้แอปเว็บรุ่นเดิม: เปิด `web-app/hall-sim.html` ใน Edge/Chrome หรือรัน `web-app/install/Install.ps1`
2. โหลดเฟิร์มแวร์ `firmware/dmx_bridge/dmx_bridge.ino` ลง Arduino Uno หรือ `firmware/dmx_bridge_esp32/dmx_bridge_esp32.ino` ลง ESP32
   (`arduino-cli compile --upload -p <พอร์ต> --fqbn esp32:esp32:esp32 firmware/dmx_bridge_esp32`)
3. เลือกบอร์ดในช่อง "บอร์ด" ให้ตรงกับที่ต่อ แล้วกดเชื่อมต่อในแอป แล้วใช้โหมดทดสอบ/ตัวช่วยทดสอบทีละดวง

## สถานะ

- ซิม คอนโซล ซีน การเล็ง Beam และโปรโตคอลผ่านการทดสอบด้วย Arduino จำลอง
- **ยังไม่ผ่านการทดสอบกับไฟจริง**: PAR ทดสอบ (P&Y 8 ช่อง) รับสัญญาณ DMX ได้ (ไฟสัญญาณ/จอนิ่ง) แต่ยังไม่ตอบสนองต่อช่องใด
  และตาราง Moving Head GA082 ยังไม่ได้ตรวจกับคู่มือจริง
- ไฟล์ Data Backup ของ KK256A เป็นรูปแบบเฉพาะ ยังสร้างไฟล์ให้บอร์ดโหลดตรง ๆ ไม่ได้
