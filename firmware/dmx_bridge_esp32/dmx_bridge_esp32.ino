/*
  DMX Bridge — ESP32 (v1)
  -----------------------
  รับค่าจากคอมผ่าน USB แล้วส่ง DMX512 ออกทาง UART ฮาร์ดแวร์ (250 kbit/s, 8N2)
  ไม่ต้องติดตั้งไลบรารีเพิ่ม · ใช้ได้กับ ESP32 / ESP32-S2 / S3 / C3 (Arduino core 2.x หรือ 3.x)

  ต่อวงจร (แนะนำโมดูล RS-485 แบบ 3.3V หรือแบบแยกกราวด์ เช่น MAX3485, SP3485, ADM2587E)
    ESP32 GPIO DMX_TX_PIN ─▶ DI
    ESP32 GPIO DMX_EN_PIN ─▶ DE + RE (ต่อรวมกัน) · หรือต่อ DE+RE เข้า 3.3V แล้วตั้ง DMX_EN_PIN = -1
    3.3V / GND            ─▶ VCC / GND ของโมดูล
    A ─▶ XLR pin 3 (Data+) · B ─▶ XLR pin 2 (Data−) · GND ─▶ XLR pin 1
  ⚠ บอร์ด WROVER (มี PSRAM) ใช้ GPIO16/17 ไม่ได้ ให้เปลี่ยน DMX_TX_PIN เป็นขาอื่น เช่น 25
  ⚠ ESP32-C3: ค่าเริ่มต้นใช้ TX = GPIO7, DE/RE = GPIO6 (GPIO20/21 เป็นขา USB-serial ห้ามใช้)

  โปรโตคอลเหมือน dmx_bridge (Uno) ทุกอย่าง ต่างแค่ความเร็วพอร์ต (BAUD) และจำนวนช่อง
  1) จากหน้าเว็บ hall-sim.html (Web Serial) — เฟรมไบนารี:
       0xA5, cmd, len, payload[len], checksum
       checksum = (cmd + len + payload ทุกไบต์) & 0xFF
       cmd 0x01 SET      : payload = startHi, startLo, count, value[count]   (count 1..MAX_COUNT)
       cmd 0x02 BLACKOUT : ไม่มี payload — ทุกช่อง = 0
       cmd 0x03 PING     : ตอบกลับเป็นข้อความ "PONG ..."
  2) จาก Serial Monitor (BAUD, ลงท้ายบรรทัดด้วย Newline):
       1=255 | 1-16=0 | b (blackout) | ping | help

  ความปลอดภัย: ถ้าหน้าเว็บส่งข้อมูลแล้วเงียบไปเกิน TIMEOUT_MS จะดับไฟทั้งหมดเอง
  (คำสั่งจาก Serial Monitor ไม่ดับเอง เพื่อให้ทดสอบทีละช่องได้สะดวก)
*/
#include <Arduino.h>

// ---------- ค่าที่ปรับได้ ----------
#if defined(CONFIG_IDF_TARGET_ESP32C3)
const int      DMX_TX_PIN   = 7;      // ESP32-C3 ไม่มี GPIO17
const int      DMX_EN_PIN   = 6;
#else
const int      DMX_TX_PIN   = 17;     // ขา TX ของ DMX → DI ของโมดูล RS-485
const int      DMX_EN_PIN   = 4;      // ขา DE/RE (-1 = ไม่ใช้ ต่อ DE/RE เข้า 3.3V เอง)
#endif
const uint16_t DMX_CHANNELS = 512;
const uint32_t BAUD         = 115200; // ต้องตรงกับที่เลือกในหน้าเว็บ (บอร์ด: ESP32)
const uint32_t TIMEOUT_MS   = 5000;   // 0 = ปิดการดับไฟอัตโนมัติ

// ---------- DMX timing ----------
// BREAK ทำโดยส่งไบต์ 0x00 ที่ความเร็ว 90000 baud (8N2):
//   start + 8 data bit = 9 × 11.1 µs ≈ 100 µs (LOW) แล้ว stop 2 บิต ≈ 22 µs (MAB)
// มาตรฐาน DMX512-A: BREAK ≥ 88 µs, MAB ≥ 8 µs
const uint32_t DMX_BAUD       = 250000;
const uint32_t DMX_BREAK_BAUD = 90000;
const uint32_t DMX_MIN_FRAME_US = 23000;   // เว้นจังหวะ ~44 เฟรม/วินาที (ไฟบางรุ่นไม่ชอบเฟรมถี่เกิน)

// ---------- protocol ----------
const uint8_t SYNC         = 0xA5;
const uint8_t CMD_SET      = 0x01;
const uint8_t CMD_BLACKOUT = 0x02;
const uint8_t CMD_PING     = 0x03;
const uint8_t MAX_COUNT    = 128;              // รับได้มากกว่า Uno (32) — แอปส่งทีละ 32 ก็ใช้ได้
const uint8_t MAX_PAYLOAD  = 3 + MAX_COUNT;

HardwareSerial DmxSerial(1);                   // UART1 มีในทุกรุ่นของ ESP32

// ---------- state ----------
static uint8_t dmxData[1 + DMX_CHANNELS];      // [0] = start code (0), [1..] = ช่อง 1..
static uint8_t txFrame[1 + DMX_CHANNELS];      // สำเนาที่ task ส่งออก
static portMUX_TYPE dmxMux = portMUX_INITIALIZER_UNLOCKED;
static volatile uint32_t dmxFrames = 0;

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

// ---------- DMX output task ----------
void dmxTask(void *) {
  for (;;) {
    uint32_t t0 = micros();

    portENTER_CRITICAL(&dmxMux);
    memcpy(txFrame, dmxData, sizeof(txFrame));
    portEXIT_CRITICAL(&dmxMux);
    txFrame[0] = 0;                            // start code = 0 (dimmer data)

    // BREAK + MAB
    DmxSerial.updateBaudRate(DMX_BREAK_BAUD);
    DmxSerial.write((uint8_t)0);
    DmxSerial.flush();                         // รอจนส่งออกครบ (รวม stop bit)
    // start code + ข้อมูลทุกช่อง
    DmxSerial.updateBaudRate(DMX_BAUD);
    DmxSerial.write(txFrame, sizeof(txFrame));
    DmxSerial.flush();
    dmxFrames++;

    // พักแบบคืน CPU ให้ task อื่นเสมอ (ห้ามใช้ delayMicroseconds: เป็น busy-wait
    // ทำให้ loop()/watchdog ไม่ได้ทำงาน บอร์ดค้างตั้งแต่บูต)
    uint32_t used = micros() - t0;
    uint32_t waitMs = used < DMX_MIN_FRAME_US ? (DMX_MIN_FRAME_US - used + 999) / 1000 : 1;
    vTaskDelay(pdMS_TO_TICKS(waitMs) ? pdMS_TO_TICKS(waitMs) : 1);
  }
}

// ---------- DMX helpers ----------
void setChannel(uint16_t ch, uint8_t value) {
  if (ch >= 1 && ch <= DMX_CHANNELS) {
    portENTER_CRITICAL(&dmxMux);
    dmxData[ch] = value;
    portEXIT_CRITICAL(&dmxMux);
  }
}

void setChannels(uint16_t start, const uint8_t *values, uint16_t count) {
  portENTER_CRITICAL(&dmxMux);
  memcpy(&dmxData[start], values, count);
  portEXIT_CRITICAL(&dmxMux);
}

void blackout() {
  portENTER_CRITICAL(&dmxMux);
  memset(&dmxData[1], 0, DMX_CHANNELS);
  portEXIT_CRITICAL(&dmxMux);
  isBlackout = true;
}

void printStatus() {
  Serial.printf("PONG DMX-BRIDGE ESP32 v1 ch=%u ok=%lu bad=%lu host=%s blackout=%d dmxframes=%lu\n",
                DMX_CHANNELS, (unsigned long)framesOk, (unsigned long)framesBad,
                hostMode ? "web" : "monitor", isBlackout ? 1 : 0, (unsigned long)dmxFrames);
}

void printHelp() {
  Serial.printf("คำสั่ง: 1=255 | 1-16=0 | b (blackout) | ping | help  (ช่อง 1-%u)\n", DMX_CHANNELS);
}

// ---------- binary frames (จากหน้าเว็บ) ----------
void handleFrame() {
  bool ok = false;
  if (rxCmd == CMD_SET && rxLen >= 4) {
    uint16_t start = ((uint16_t)rxBuf[0] << 8) | rxBuf[1];
    uint8_t  count = rxBuf[2];
    if (count >= 1 && count <= MAX_COUNT && rxLen == 3 + count &&
        start >= 1 && (uint32_t)start + count - 1 <= DMX_CHANNELS) {
      setChannels(start, &rxBuf[3], count);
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
  if (!strcmp(s, "b") || !strcmp(s, "blackout")) { blackout(); hostMode = false; Serial.println("OK blackout"); return; }
  if (!strcmp(s, "ping")) { printStatus(); return; }
  if (!strcmp(s, "help")) { printHelp(); return; }

  uint8_t i = 0;
  long a = readNumber(s, &i), b = a;
  if (s[i] == '-') { i++; b = readNumber(s, &i); }
  if (s[i] != '=') { Serial.println("ERR รูปแบบไม่ถูก พิมพ์ help"); return; }
  i++;
  long v = readNumber(s, &i);
  if (s[i] != 0 || a < 1 || b < a || b > DMX_CHANNELS || v < 0 || v > 255) {
    Serial.printf("ERR ช่อง 1-%u ค่า 0-255\n", DMX_CHANNELS);
    return;
  }
  for (long ch = a; ch <= b; ch++) setChannel((uint16_t)ch, (uint8_t)v);
  hostMode = false;          // ทดสอบจาก Serial Monitor: ไม่ดับไฟอัตโนมัติ
  isBlackout = false;
  if (b != a) Serial.printf("OK %ld-%ld=%ld\n", a, b, v);
  else        Serial.printf("OK %ld=%ld\n", a, v);
}

void textByte(uint8_t c) {
  if (c == '\n' || c == '\r') {
    if (!lineOverflow) { line[lineLen] = 0; handleLine(line); }
    else Serial.println("ERR บรรทัดยาวเกิน");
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
  Serial.setRxBufferSize(1024);               // ต้องตั้งก่อน begin
  Serial.begin(BAUD);

  if (DMX_EN_PIN >= 0) { pinMode(DMX_EN_PIN, OUTPUT); digitalWrite(DMX_EN_PIN, HIGH); }  // โหมดส่ง
  DmxSerial.setTxBufferSize(1024);
  DmxSerial.begin(DMX_BAUD, SERIAL_8N2, -1, DMX_TX_PIN);
  blackout();                                  // เริ่มต้นด้วยไฟดับทุกช่อง

  // แยกไปคอร์ 0 (รุ่นคอร์เดียวอย่าง C3 ก็ใช้ได้) ความสำคัญ 2: สูงกว่า loop() แต่ไม่แย่ง watchdog
  xTaskCreatePinnedToCore(dmxTask, "dmx", 4096, nullptr, 2, nullptr, 0);
  delay(50);
  Serial.println("READY DMX-BRIDGE ESP32 v1");
}

void loop() {
  int n = Serial.available();
  if (n > 0) {
    while (n-- > 0) rxByte((uint8_t)Serial.read());
  } else {
    delay(1);
  }

  if (TIMEOUT_MS && hostMode && !isBlackout && (millis() - lastHostRx > TIMEOUT_MS)) {
    blackout();
    Serial.println("TIMEOUT -> BLACKOUT");
  }
}
