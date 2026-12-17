// ทดสอบด้วยไลบรารีมาตรฐาน DmxSimple: ส่ง 255 เข้าทุกช่อง 1-512 ผ่านขา D3
#include <DmxSimple.h>

void setup() {
  DmxSimple.usePin(3);
  DmxSimple.maxChannel(512);
  for (int ch = 1; ch <= 512; ch++) DmxSimple.write(ch, 255);
}

void loop() {
}
