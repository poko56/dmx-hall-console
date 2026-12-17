/**
 * DmxOutFast — ฉบับแก้ของ DmxSimple (ดูรายละเอียดใน DmxOutFast.h)
 *
 * ต้นฉบับ: DmxSimple - A simple interface to DMX.
 * Copyright (c) 2008-2009 Peter Knight, Tinker.it! All rights reserved.
 */
#include <avr/io.h>
#include <avr/interrupt.h>
#include "Arduino.h"
#include "DmxOutFast.h"

#if !(defined(__AVR_ATmega168__) || defined(__AVR_ATmega168P__) || defined(__AVR_ATmega328P__))
#error "DmxOutFast รองรับเฉพาะ ATmega328P/168 (เช่น Arduino Uno, Nano)"
#endif

// ---------- ค่าที่แก้จากต้นฉบับ ----------
#define DMX_BREAK_US   100   // ต้นฉบับ: 11 × delayMicroseconds(8) ≈ 77 µs
#define DMX_MAB_US     16    // ต้นฉบับ: 12 µs
// break + MAB + start code (11 บิต) คิดเป็นจำนวนบิต DMX (4 µs/บิต)
#define DMX_RESET_BITS ((DMX_BREAK_US + DMX_MAB_US) / 4 + 11)
#define DMX_CPU_SHIFT  1     // งบเวลาต่อรอบ timer = BITS_PER_TIMER_TICK >> 1 (50%) · ต้นฉบับ >> 2 (25%)

#define TIMER2_INTERRUPT_ENABLE()  TIMSK2 |= _BV(TOIE2)
#define TIMER2_INTERRUPT_DISABLE() TIMSK2 &= ~_BV(TOIE2)
// Arduino ตั้ง Timer2 เป็น prescaler 64 แบบ phase-correct PWM → overflow ทุก 64×510 รอบ = 510 บิต DMX ที่ 16 MHz
#define BITS_PER_TIMER_TICK (F_CPU / 31372)

static volatile uint8_t dmxBuffer[DMXOUT_SIZE];
static uint16_t dmxMax = 16;
static uint8_t  dmxStarted = 0;
static uint16_t dmxState = 0;
static volatile uint8_t *dmxPort;
static uint8_t  dmxBit = 0;
static uint8_t  dmxPin = 3;

static void dmxBegin()
{
  dmxStarted = 1;
  dmxPort = portOutputRegister(digitalPinToPort(dmxPin));
  dmxBit = digitalPinToBitMask(dmxPin);
  digitalWrite(dmxPin, HIGH);          // สถานะว่างของ DMX = HIGH
  pinMode(dmxPin, OUTPUT);
  TIMER2_INTERRUPT_ENABLE();
}

static void dmxEnd()
{
  TIMER2_INTERRUPT_DISABLE();
  dmxStarted = 0;
  dmxMax = 0;
}

/** ส่ง 1 ไบต์ DMX (250 kbit/s, 8N2) แบบนับรอบคำสั่ง — คงไว้ตามต้นฉบับ */
static void dmxSendByte(volatile uint8_t value)
{
  uint8_t bitCount, delCount;
  __asm__ volatile (
    "cli\n"
    "ld __tmp_reg__,%a[dmxPort]\n"
    "and __tmp_reg__,%[outMask]\n"
    "st %a[dmxPort],__tmp_reg__\n"
    "ldi %[bitCount],11\n" // 11 bit intervals per transmitted byte
    "rjmp bitLoop%=\n"     // Delay 2 clock cycles.
  "bitLoop%=:\n"\
    "ldi %[delCount],%[delCountVal]\n"
  "delLoop%=:\n"
    "nop\n"
    "dec %[delCount]\n"
    "brne delLoop%=\n"
    "ld __tmp_reg__,%a[dmxPort]\n"
    "and __tmp_reg__,%[outMask]\n"
    "sec\n"
    "ror %[value]\n"
    "brcc sendzero%=\n"
    "or __tmp_reg__,%[outBit]\n"
  "sendzero%=:\n"
    "st %a[dmxPort],__tmp_reg__\n"
    "dec %[bitCount]\n"
    "brne bitLoop%=\n"
    "sei\n"
    :
      [bitCount] "=&d" (bitCount),
      [delCount] "=&d" (delCount)
    :
      [dmxPort] "e" (dmxPort),
      [outMask] "r" (~dmxBit),
      [outBit] "r" (dmxBit),
      [delCountVal] "M" (F_CPU/1000000-3),
      [value] "r" (value)
  );
}

/** ส่งสัญญาณ DMX ทีละช่วงในทุก overflow ของ Timer2 (เปิด interrupt อื่นได้ระหว่างไบต์) */
ISR(TIMER2_OVF_vect, ISR_NOBLOCK)
{
  TIMER2_INTERRUPT_DISABLE();          // กันไม่ให้ ISR นี้ซ้อนตัวเอง

  uint16_t bitsLeft = BITS_PER_TIMER_TICK >> DMX_CPU_SHIFT;
  while (1) {
    if (dmxState == 0) {
      // BREAK + MAB + start code
      if (bitsLeft < DMX_RESET_BITS) break;
      bitsLeft -= DMX_RESET_BITS;
      *dmxPort &= ~dmxBit;
      delayMicroseconds(DMX_BREAK_US);
      *dmxPort |= dmxBit;
      delayMicroseconds(DMX_MAB_US);
      dmxSendByte(0);
    } else {
      if (bitsLeft < 11) break;
      bitsLeft -= 11;
      dmxSendByte(dmxBuffer[dmxState - 1]);
    }
    dmxState++;
    if (dmxState > dmxMax) {
      dmxState = 0;
      break;
    }
  }

  TIMER2_INTERRUPT_ENABLE();
}

void DmxOutFastClass::usePin(uint8_t pin)
{
  bool restart = dmxStarted;
  if (restart) dmxEnd();
  dmxPin = pin;
  if (restart) dmxBegin();
}

void DmxOutFastClass::maxChannel(int channel)
{
  if (channel <= 0) { dmxEnd(); return; }
  dmxMax = (channel < DMXOUT_SIZE) ? channel : DMXOUT_SIZE;
  if (!dmxStarted) dmxBegin();
}

void DmxOutFastClass::write(int address, uint8_t value)
{
  if (!dmxStarted) dmxBegin();
  if (address > 0 && address <= DMXOUT_SIZE) {
    if ((unsigned)address > dmxMax) dmxMax = address;
    dmxBuffer[address - 1] = value;
  }
}

DmxOutFastClass DmxOut;
