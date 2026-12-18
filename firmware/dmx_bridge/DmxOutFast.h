/**
 * DmxOutFast — ฉบับแก้ของ DmxSimple สำหรับ Arduino Uno (ATmega328P)
 *
 * ต้นฉบับ: DmxSimple - A simple interface to DMX.
 * Copyright (c) 2008-2009 Peter Knight, Tinker.it! All rights reserved.
 *
 * สำเนาแก้ไขเพื่อใช้ส่วนตัวในโปรเจกต์นี้เท่านั้น (ต้นฉบับไม่ได้ระบุสัญญาอนุญาต — ไม่ควรเผยแพร่ต่อ)
 * สิ่งที่แก้จากต้นฉบับ (ดู DmxOutFast.cpp):
 *   - BREAK ยาว ~100 µs (ต้นฉบับวัดได้ ~77 µs ต่ำกว่ามาตรฐาน DMX512-A ที่กำหนด ≥ 88/92 µs)
 *   - MAB ~16 µs (ต้นฉบับ ~12.8 µs)
 *   - ใช้ CPU 50% แทน 25% → ส่ง 256 ช่องได้ราว 40+ เฟรม/วินาที (ต้นฉบับ ~20)
 *   - รองรับเฉพาะ ATmega328P/168 · บัฟเฟอร์ 256 ช่องเพื่อประหยัด RAM
 */
#ifndef DmxOutFast_h
#define DmxOutFast_h

#include <inttypes.h>

#define DMXOUT_SIZE 256

class DmxOutFastClass
{
  public:
    void maxChannel(int);
    void write(int, uint8_t);
    void usePin(uint8_t);
};
extern DmxOutFastClass DmxOut;

#endif
