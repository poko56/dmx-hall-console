# DMX Hall Console

คอนโซลควบคุมไฟเวทีสำหรับห้องจัดเลี้ยง/ประชุม 15 × 30 × 10 ม. (ผัง 41 fixture / 16 UNIT ตามเว็บ DMX Helper สำหรับ KING KONG 256A)
ควบคุมด้วยจอยสติ๊ก คีย์บอร์ด และเมาส์ ส่งสัญญาณ DMX512 ผ่าน Arduino Uno + โมดูล MAX485

A gamepad-driven stage-light console for a banquet hall. Runs in the browser (Edge/Chrome), talks to an
Arduino Uno + MAX485 DMX interface over Web Serial.

## โครงสร้าง

| ที่ | คืออะไร |
|---|---|
| `hall-sim.html` | ตัวแอปทั้งหมด (ไฟล์เดียว): ซิมห้อง 3D, จอย, ซีน 20 ช่อง, เอฟเฟกต์, ตัวช่วยทดสอบไฟ, ส่งออก DMX |
| `app/` | ชุดติดตั้งแอปแบบ Edge `--app` (`Install.ps1`; `index.html` คือสำเนาของ hall-sim) |
| `dmx_bridge/` | เฟิร์มแวร์ Arduino Uno (`dmx_bridge.ino` + `DmxOutFast`) รับเฟรมจากเว็บแล้วส่ง DMX ที่ขา D3 |
| `case/` | ไฟล์ 3D print เคสและตัวสร้าง (`case_generator.py`) |
| `docs/` | แผนต่อสาย MAX485/XLR และรายการซื้อของ |
| `stage-sim.html` | ซิมเวทีรุ่นแรก |

## ฮาร์ดแวร์

```
คอม ──USB──▶ Arduino Uno (D3) ──▶ MAX485 (DI) ──A/B──▶ XLR (pin 3 = A/Data+, pin 2 = B/Data−, pin 1 = GND) ──▶ ไฟ
```

- MAX485: DE และ RE ต่อรวมกันเข้า 5V, RO ไม่ต่อ
- อย่าต่อเข้าสายเดียวกับคอนโซล KK256A โดยตรง ใช้ DMX merger/switch คั่น
- Arduino: serial 57600, เฟรมไบนารี `0xA5, cmd, len, payload, checksum` (SET 0x01 / BLACKOUT 0x02 / PING 0x03)

## เริ่มใช้งาน

1. เปิด `hall-sim.html` ใน Edge/Chrome หรือรัน `app/Install.ps1` เพื่อติดตั้งเป็นแอป
2. โหลดเฟิร์มแวร์ `dmx_bridge/dmx_bridge.ino` ลง Arduino Uno (ต้องมีไลบรารีของบอร์ด AVR)
3. กดเชื่อมต่อ Arduino ในแอป แล้วใช้โหมดทดสอบ/ตัวช่วยทดสอบทีละดวง

## สถานะ

- ซิม คอนโซล ซีน การเล็ง Beam และโปรโตคอลผ่านการทดสอบด้วย Arduino จำลอง
- **ยังไม่ผ่านการทดสอบกับไฟจริง**: PAR ทดสอบ (P&Y 8 ช่อง) รับสัญญาณ DMX ได้ (ไฟสัญญาณ/จอนิ่ง) แต่ยังไม่ตอบสนองต่อช่องใด
  และตาราง Moving Head GA082 ยังไม่ได้ตรวจกับคู่มือจริง
- ไฟล์ Data Backup ของ KK256A เป็นรูปแบบเฉพาะ ยังสร้างไฟล์ให้บอร์ดโหลดตรง ๆ ไม่ได้
