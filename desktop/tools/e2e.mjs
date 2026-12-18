// ทดสอบทั้งระบบ: เปิดโปรแกรมจริง + บอร์ดจำลอง แล้วกดปุ่มบนหน้าจอผ่าน DevTools Protocol
//   node tools/e2e.mjs   (ต้อง npm run build ก่อน)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dmx-e2e-'));
const dumpFile = path.join(tmp, 'board.json');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); if (!ok) failures++; };

// ---- บอร์ดจำลอง ----
const board = spawn('python3', [path.resolve('tools/fake_board.py'), dumpFile]);
const ptyPath = await new Promise(r => board.stdout.once('data', d => r(String(d).trim())));
console.log('fake board at', ptyPath);
const boardState = () => JSON.parse(fs.readFileSync(dumpFile, 'utf8'));

// ---- โปรแกรม ----
const electron = (await import('electron')).default;
// DMX_APP=ไฟล์โปรแกรมที่ build แล้ว (ทดสอบตัวติดตั้งจริง) ไม่ใส่ = รันจากโค้ด
const app = spawn(process.env.DMX_APP || electron, [...(process.env.DMX_APP ? [] : ['.']), '--remote-debugging-port=9333'], { env: { ...process.env, DMX_USERDATA: path.join(tmp, 'ud'), DMX_NO_CONFIRM: '1' }, stdio: 'ignore' });
let ws;
for (let k = 0; k < 60 && !ws; k++) {
  await sleep(300);
  try {
    const pages = await (await fetch('http://127.0.0.1:9333/json')).json();
    const page = pages.find(p => p.type === 'page');
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
  } catch { /* ยังไม่พร้อม */ }
}
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let seq = 0; const waiting = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); });
async function ev(expr) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } }));
  const m = await new Promise(r => waiting.set(id, r));
  if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? 'eval error');
  return m.result?.result?.value;
}
async function until(expr, ms = 8000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return true; await sleep(100); }
  return false;
}
const appDmx = async () => ev('Array.from(window.__dmx().frame.dmx)');
const key = (k, type = 'keydown', code) => ev(`dispatchEvent(new KeyboardEvent('${type}', { key: '${k}', code: '${code ?? k}', bubbles: true }))`);

try {
  check('หน้าจอโหลด', await until('!!window.__dmx && !!window.__dmx().frame && document.querySelectorAll(".pad").length === 20'));

  await ev(`window.api.connect(${JSON.stringify(ptyPath)}, 'esp32')`);
  check('เชื่อมต่อบอร์ดจำลอง', await until('window.__dmx().status.state === "ready"', 6000), await ev('window.__dmx().status.firmware'));
  check('ไฟเริ่มต้นดับทั้งหมด', (await appDmx()).every(v => v === 0));

  // กดซีน "เวทีแดง" (ปุ่มที่ 2) บนหน้าจอ
  await ev('document.querySelectorAll(".pad")[1].click()');
  // รอจนเฟดจบจริง (เครื่องช้าอาจเกิน 2 วิ) แทนการรอเวลาตายตัว
  await until('(d => d[177] === 255 && d[179] === 0)(window.__dmx().frame.dmx)', 8000);
  const d1 = await appDmx();
  check('ซีนเวทีแดง: PAR เวทีซ้าย dimmer+red = 255', d1[177] === 255 && d1[178] === 255 && d1[179] === 0, `[${d1.slice(177, 181)}]`);
  await sleep(400);
  const b1 = boardState();
  const diff1 = d1.findIndex((v, i) => i > 0 && b1.dmx[i] !== v);
  check('ค่าที่บอร์ดได้รับตรงกับโปรแกรมทั้ง 512 ช่อง', diff1 < 0, diff1 < 0 ? `ok=${b1.ok} bad=${b1.bad}` : `ช่อง ${diff1}: app ${d1[diff1]} board ${b1.dmx[diff1]}`);
  check('ไม่มีเฟรมเสีย', b1.bad === 0, `bad=${b1.bad}`);

  // เลือกไฟจากรายการ + แถบความสว่าง + สี
  await ev('[...document.querySelectorAll(".fx")].find(b => b.textContent.includes("PAR หน้า ซ้าย")).click()');
  await ev('[...document.querySelectorAll(".sw")].find(b => b.title === "เขียว").click()');
  await ev(`(() => { const r = document.querySelector('.prog input[type=range]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, '60'); r.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(300);
  const d2 = await appDmx();
  check('Programmer: PAR หน้าซ้าย 60% สีเขียว', d2[209] === 153 && d2[210] === 40 && d2[211] === 255, `[${d2.slice(209, 213)}]`);

  // บันทึกเป็นซีนใหม่ลงช่อง 9
  await ev('[...document.querySelectorAll(".progfoot .btn")][0].click()');
  await sleep(100);
  await ev('document.querySelectorAll(".pad")[8].click()');
  check('บันทึกซีนลงช่อง 9', await until('!!window.__dmx().show.scenes[8] && window.__dmx().show.scenes[8].looks[14]?.i === 0.6', 3000));
  check('บันทึกแล้วภาพไม่กระโดด', (await appDmx())[209] === 153);

  // คลิกขวา → เปลี่ยนชื่อซีนผ่านกล่องข้อความ
  await ev(`document.querySelectorAll('.pad')[8].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 600 }))`);
  check('เมนูคลิกขวาขึ้น', await until('!!document.querySelector(".ctx")', 2000));
  await ev(`[...document.querySelectorAll('.ctx button')].find(b => b.textContent.startsWith('เปลี่ยนชื่อ')).click()`);
  check('กล่องตั้งชื่อขึ้น', await until('!!document.querySelector(".modal input")', 2000));
  await ev(`(() => { const i = document.querySelector('.modal input'); i.value = 'ทดสอบเขียว'; document.querySelector('.modal').requestSubmit(); })()`);
  check('เปลี่ยนชื่อซีนแล้ว', await until('window.__dmx().show.scenes[8].name === "ทดสอบเขียว" && document.querySelectorAll(".pad")[8].textContent.includes("ทดสอบเขียว")', 2000));

  // Master 50%
  await ev(`window.api.send({ t: 'gm', v: 0.5 })`);
  await sleep(200);
  check('Master 50%', (await appDmx())[177] === 128, String((await appDmx())[177]));
  await ev(`window.api.send({ t: 'gm', v: 1 })`);

  // คีย์ B = blackout
  await key('b', 'keydown', 'KeyB');
  await sleep(500);
  const b2 = boardState();
  check('คีย์ B → blackout ถึงบอร์ด', b2.dmx[177] === 0 && b2.dmx[209] === 0);
  await key('b', 'keydown', 'KeyB');
  await sleep(500);
  check('ปิด blackout → ไฟกลับมา', boardState().dmx[177] === 255);

  // Cue list
  await ev(`window.api.send({ t: 'sceneReleaseAll' })`);
  await ev(`window.api.send({ t: 'cueAdd', slot: 0 })`); await ev(`window.api.send({ t: 'cueAdd', slot: 4 })`);
  await sleep(100);
  await key(' ', 'keydown', 'Space');
  check('Space = GO คิว 1', await until('window.__dmx().frame.cue === 0', 2000));
  await key(' ', 'keydown', 'Space');
  check('Space = GO คิว 2', await until('window.__dmx().frame.cue === 1', 2000));
  await sleep(2600);
  const d3 = await appDmx();
  check('คิว 2 (พิธีกร): Molefay ติด, PAR ดับ', d3[241] === 255 && d3[177] === 0, `mole=${d3[241]} par=${d3[177]}`);

  // โหมดทดสอบทีละช่อง
  await ev(`window.api.send({ t: 'test', mode: 'channel' })`);
  await ev(`window.api.send({ t: 'testChannel', channel: 5, value: 200 })`);
  await sleep(400);
  const b3 = boardState();
  check('ทดสอบทีละช่อง: ช่อง 5 = 200 อื่น ๆ 0', b3.dmx[5] === 200 && b3.dmx.filter((v, i) => i && i !== 5 && v).length === 0);
  await ev(`window.api.send({ t: 'test', mode: 'off' })`);

  // บอร์ดหยุดตอบ → โปรแกรมรู้ตัว แล้วต่อใหม่ได้
  board.kill('SIGUSR1');
  check('บอร์ดหยุดตอบ → สถานะ "ขาดการเชื่อมต่อ"', await until('window.__dmx().status.state === "lost"', 9000), await ev('window.__dmx().status.error'));
  board.kill('SIGUSR2');
  await ev(`window.api.connect(${JSON.stringify(ptyPath)}, 'esp32')`);
  check('ต่อใหม่ได้', await until('window.__dmx().status.state === "ready"', 6000));
  await sleep(600);
  const d4 = await appDmx(), b4 = boardState();
  check('ต่อใหม่แล้วบอร์ดได้ค่าครบทุกช่อง', d4.every((v, i) => !i || b4.dmx[i] === v));

  // หน้าจอพัง → main process ยังส่งไฟต่อ
  const before = boardState().ok;
  await ev('setTimeout(() => { while (true) {} }, 0); 1');
  await sleep(1500);
  check('หน้าจอค้าง แต่บอร์ดยังได้รับข้อมูล', boardState().ok > before, `${before} → ${boardState().ok}`);
  ws.close();
  // ต่อ CDP ใหม่ไม่ได้ระหว่างค้าง: ปิดโปรแกรมทั้งก้อน แล้วดูว่าบอร์ดได้รับคำสั่งดับไฟ
  const bo = boardState().blackout;
  app.kill('SIGTERM');
  await sleep(2500);
  check('ปิดโปรแกรม → ส่งคำสั่งดับไฟ', boardState().blackout > bo, `blackout ${bo} → ${boardState().blackout}`);
} catch (e) {
  failures++; console.error(e);
} finally {
  try { app.kill('SIGKILL'); } catch { }
  board.kill();
  console.log(failures ? `\n${failures} รายการไม่ผ่าน` : '\nผ่านทั้งหมด');
  process.exit(failures ? 1 : 0);
}
