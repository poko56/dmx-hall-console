/*
  DMX Bridge — Arduino Uno R3 (v2)
  --------------------------------
  รับค่าจากคอมผ่าน USB แล้วส่ง DMX ออกขา D3
  (D3 → MAX485 → XLR ตามแบบ nosolder-wiring / dmx-wiring-3d)

  ไม่ต้องติดตั้งไลบรารีเพิ่ม: ใช้ DmxOutFast.h/.cpp ในโฟลเดอร์นี้ (ฉบับแก้ของ DmxSimple)
  ที่ทำ BREAK ยาวตามมาตรฐาน DMX512-A และส่งได้เร็วขึ้นราวเท่าตัว
  ไฟล์ทั้ง 3 ต้องอยู่ในโฟลเดอร์ dmx_bridge เดียวกัน

  ส่งค่าได้ 2 แบบ
  1) จากหน้าเว็บ hall-sim.html (Web Serial) — ใช้เฟรมไบนารี:
       0xA5, cmd, len, payload[len], checksum
       checksum = (cmd + len + payload ทุกไบต์) & 0xFF
       cmd 0x01 SET      : payload = startHi, startLo, count, value[count]   (count 1..32)
       cmd 0x02 BLACKOUT : ไม่มี payload — ทุกช่อง = 0
       cmd 0x03 PING     : ตอบกลับเป็นข้อความ "PONG ..."
  2) จาก Serial Monitor (57600 baud, ลงท้ายบรรทัดด้วย Newline) — คำสั่งข้อความ:
       1=255        ตั้งช่อง 1 เป็น 255
       1-16=0       ตั้งช่อง 1 ถึง 16 เป็น 0
       b            ดับทุกช่อง (blackout)
       ping         ดูสถานะ
       help         แสดงวิธีใช้

  ความปลอดภัย: ถ้าหน้าเว็บส่งข้อมูลแล้วเงียบไปเกิน TIMEOUT_MS (เช่นปิดหน้าเว็บ/สายหลุด)
  จะดับไฟทั้งหมดเอง ส่วนคำสั่งจาก Serial Monitor จะไม่ดับเอง เพื่อให้ทดสอบทีละช่องได้สะดวก
*/
#include "DmxOutFast.h"

const uint8_t  DMX_PIN      = 3;      // ขาที่ต่อเข้าวงจรออปโต (ตามแบบ)
const uint16_t DMX_CHANNELS = 256;    // KING KONG 256A ใช้ 256 ช่อง
const uint32_t BAUD         = 57600;  // ต้องตรงกับหน้าเว็บ
const uint32_t TIMEOUT_MS   = 5000;   // 0 = ปิดการดับไฟอัตโนมัติ

const uint8_t SYNC         = 0xA5;
const uint8_t CMD_SET      = 0x01;
const uint8_t CMD_BLACKOUT = 0x02;
const uint8_t CMD_PING     = 0x03;
const uint8_t MAX_COUNT    = 32;               // ช่องต่อเฟรม (เฟรมเล็กกว่าบัฟเฟอร์ Serial 64 ไบต์)
const uint8_t MAX_PAYLOAD  = 3 + MAX_COUNT;

// ---------- state ----------
enum RxState : uint8_t { WAIT_SYNC, GET_CMD, GET_LEN, GET_PAYLOAD, GET_SUM };
RxState  rxState = WAIT_SYNC;
uint8_t  rxCmd, rxLen, rxPos, rxSum;
uint8_t  rxBuf[MAX_PAYLOAD];

char     line[24];
uint8_t  lineLen = 0;
bool     lineOverflow = false;

uint32_t framesOk = 0, framesBad = 0;
uint32_t lastHostRx = 0;
bool     hostMode = false;    // true เมื่อได้รับเฟรมไบนารีจากหน้าเว็บ
bool     isBlackout = true;

// ---------- DMX helpers ----------
void setChannel(uint16_t ch, uint8_t value) {
  if (ch >= 1 && ch <= DMX_CHANNELS) DmxOut.write(ch, value);
}

void blackout() {
  for (uint16_t ch = 1; ch <= DMX_CHANNELS; ch++) DmxOut.write(ch, 0);
  isBlackout = true;
}

void printStatus() {
  Serial.print(F("PONG DMX-BRIDGE v2 ch="));
  Serial.print(DMX_CHANNELS);
  Serial.print(F(" ok="));
  Serial.print(framesOk);
  Serial.print(F(" bad="));
  Serial.print(framesBad);
  Serial.print(F(" host="));
  Serial.print(hostMode ? F("web") : F("monitor"));
  Serial.print(F(" blackout="));
  Serial.println(isBlackout ? 1 : 0);
}

void printHelp() {
  Serial.println(F("คำสั่ง: 1=255 | 1-16=0 | b (blackout) | ping | help"));
}

// ---------- binary frames (จากหน้าเว็บ) ----------
void handleFrame() {
  bool ok = false;
  if (rxCmd == CMD_SET && rxLen >= 4) {
    uint16_t start = ((uint16_t)rxBuf[0] << 8) | rxBuf[1];
    uint8_t  count = rxBuf[2];
    if (count >= 1 && count <= MAX_COUNT && rxLen == 3 + count &&
        start >= 1 && (uint32_t)start + count - 1 <= DMX_CHANNELS) {
      for (uint8_t i = 0; i < count; i++) DmxOut.write(start + i, rxBuf[3 + i]);
      isBlackout = false;
      ok = true;
    }
  } else if (rxCmd == CMD_BLACKOUT && rxLen == 0) {
    blackout();
    ok = true;
  } else if (rxCmd == CMD_PING && rxLen == 0) {
    printStatus();
    ok = true;
  }
  if (ok) { framesOk++; hostMode = true; lastHostRx = millis(); }
  else    { framesBad++; }
}

// ---------- text commands (จาก Serial Monitor) ----------
// อ่านตัวเลขจาก s ที่ตำแหน่ง *i คืน -1 ถ้าไม่มีตัวเลข
long readNumber(const char *s, uint8_t *i) {
  long v = 0; bool any = false;
  while (s[*i] >= '0' && s[*i] <= '9') {
    v = v * 10 + (s[*i] - '0');
    if (v > 100000) return -1;
    (*i)++; any = true;
  }
  return any ? v : -1;
}

void handleLine(const char *s) {
  if (s[0] == 0) return;
  if (!strcmp(s, "b") || !strcmp(s, "blackout")) { blackout(); hostMode = false; Serial.println(F("OK blackout")); return; }
  if (!strcmp(s, "ping")) { printStatus(); return; }
  if (!strcmp(s, "help")) { printHelp(); return; }

  uint8_t i = 0;
  long a = readNumber(s, &i), b = a;
  if (s[i] == '-') { i++; b = readNumber(s, &i); }
  if (s[i] != '=') { Serial.println(F("ERR รูปแบบไม่ถูก พิมพ์ help")); return; }
  i++;
  long v = readNumber(s, &i);
  if (s[i] != 0 || a < 1 || b < a || b > DMX_CHANNELS || v < 0 || v > 255) {
    Serial.println(F("ERR ช่อง 1-256 ค่า 0-255"));
    return;
  }
  for (long ch = a; ch <= b; ch++) setChannel((uint16_t)ch, (uint8_t)v);
  hostMode = false;          // ทดสอบจาก Serial Monitor: ไม่ดับไฟอัตโนมัติ
  isBlackout = false;
  Serial.print(F("OK ")); Serial.print(a);
  if (b != a) { Serial.print('-'); Serial.print(b); }
  Serial.print('='); Serial.println(v);
}

void textByte(uint8_t c) {
  if (c == '\n' || c == '\r') {
    if (!lineOverflow) { line[lineLen] = 0; handleLine(line); }
    else Serial.println(F("ERR บรรทัดยาวเกิน"));
    lineLen = 0; lineOverflow = false;
  } else if (c != ' ') {
    if (lineLen < sizeof(line) - 1) line[lineLen++] = (char)c;
    else lineOverflow = true;
  }
}

// ---------- byte parser ----------
void rxByte(uint8_t c) {
  switch (rxState) {
    case WAIT_SYNC:
      if (c == SYNC) { rxState = GET_CMD; lineLen = 0; lineOverflow = false; }
      else textByte(c);
      break;
    case GET_CMD:
      rxCmd = c; rxSum = c; rxState = GET_LEN;
      break;
    case GET_LEN:
      rxLen = c; rxSum += c; rxPos = 0;
      if (rxLen > MAX_PAYLOAD) { framesBad++; rxState = WAIT_SYNC; }
      else rxState = (rxLen == 0) ? GET_SUM : GET_PAYLOAD;
      break;
    case GET_PAYLOAD:
      rxBuf[rxPos++] = c; rxSum += c;
      if (rxPos >= rxLen) rxState = GET_SUM;
      break;
    case GET_SUM:
      if (c == rxSum) handleFrame(); else framesBad++;
      rxState = WAIT_SYNC;
      break;
  }
}

void setup() {
  Serial.begin(BAUD);
  DmxOut.usePin(DMX_PIN);
  DmxOut.maxChannel(DMX_CHANNELS);
  blackout();                 // เริ่มต้นด้วยไฟดับทุกช่อง
  Serial.println(F("READY DMX-BRIDGE v2"));
}

void loop() {
  while (Serial.available() > 0) rxByte((uint8_t)Serial.read());

  if (TIMEOUT_MS && hostMode && !isBlackout && (millis() - lastHostRx > TIMEOUT_MS)) {
    blackout();
    Serial.println(F("TIMEOUT -> BLACKOUT"));
  }
}
