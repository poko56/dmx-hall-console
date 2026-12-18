#!/usr/bin/env python3
"""บอร์ดจำลอง: เปิด pseudo-terminal แล้วตอบโปรโตคอลแบบเดียวกับเฟิร์มแวร์ dmx_bridge (ใช้ทดสอบโปรแกรมโดยไม่มีบอร์ดจริง)
   python3 tools/fake_board.py dump.json   → พิมพ์ path ของพอร์ต · kill -USR1 = หยุดตอบ (จำลองบอร์ดค้าง) · kill -USR2 = ตอบต่อ"""
import json, os, select, signal, sys, time, tty

dump = sys.argv[1] if len(sys.argv) > 1 else 'fake_board.json'
master, slave = os.openpty()
tty.setraw(slave)
print(os.ttyname(slave), flush=True)
dmx = [0] * 513
st = {'ok': 0, 'bad': 0, 'set': 0, 'blackout': 0, 'ping': 0, 'bytes': 0, 'silent': False}
signal.signal(signal.SIGUSR1, lambda *a: st.__setitem__('silent', True))
signal.signal(signal.SIGUSR2, lambda *a: st.__setitem__('silent', False))
buf = bytearray()
last_dump = 0

def handle(cmd, payload):
    if cmd == 1 and len(payload) >= 4:
        start = payload[0] << 8 | payload[1]; count = payload[2]
        if 1 <= count <= 128 and len(payload) == 3 + count and start >= 1 and start + count - 1 <= 512:
            dmx[start:start + count] = payload[3:]; st['set'] += 1; return True
    elif cmd == 2 and not payload:
        for i in range(1, 513): dmx[i] = 0
        st['blackout'] += 1; return True
    elif cmd == 3 and not payload:
        st['ping'] += 1
        if not st['silent']:
            os.write(master, f"PONG DMX-BRIDGE FAKE v1 ch=512 ok={st['ok']} bad={st['bad']} host=web\n".encode())
        return True
    return False

while True:
    r, _, _ = select.select([master], [], [], 0.05)
    if r:
        try: data = os.read(master, 4096)
        except OSError: data = b''
        st['bytes'] += len(data); buf += data
        while True:
            i = buf.find(0xA5)
            if i < 0: buf.clear(); break
            del buf[:i]
            if len(buf) < 4: break
            cmd, ln = buf[1], buf[2]
            if len(buf) < 4 + ln: break
            payload = bytes(buf[3:3 + ln]); cs = buf[3 + ln]
            if (cmd + ln + sum(payload)) & 0xFF == cs and handle(cmd, payload): st['ok'] += 1; del buf[:4 + ln]
            else: st['bad'] += 1; del buf[:1]
    if time.time() - last_dump > 0.1:
        last_dump = time.time()
        tmp = dump + '.tmp'
        with open(tmp, 'w') as f: json.dump({**st, 'dmx': dmx}, f)
        os.replace(tmp, dump)
