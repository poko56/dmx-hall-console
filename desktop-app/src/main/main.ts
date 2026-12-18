// DMX Hall Console — main process
// ลูปคุมไฟ + การส่งออกบอร์ดอยู่ที่นี่ทั้งหมด หน้าจอเป็นแค่ตัวแสดงผล/ส่งคำสั่ง
import { app, BrowserWindow, dialog, ipcMain, Menu, powerMonitor, powerSaveBlocker, shell, type MenuItemConstructorOptions } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Engine, type Command } from '../core/engine';
import { defaultShow } from '../core/show';
import type { BoardId, Show } from '../core/types';
import { Output } from './output';
import { readShowFile, Store, writeAtomic } from './store';

const TICK_MS = 1000 / 60;      // ลูปคุมไฟ 60 รอบ/วินาที
const UI_EVERY = 2;             // ส่งภาพสดให้หน้าจอทุก 2 รอบ (30 fps)
const SHOW_EXT = 'dmxshow';

// DMX_USERDATA=โฟลเดอร์ สำหรับทดสอบโดยไม่ยุ่งกับโชว์จริง
if (process.env.DMX_USERDATA) app.setPath('userData', process.env.DMX_USERDATA);
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// ---------------- log ----------------
const logDir = path.join(app.getPath('userData'), 'logs');
fs.mkdirSync(logDir, { recursive: true });
const logFile = path.join(logDir, 'app.log');
function log(msg: string) {
  const line = `${new Date().toISOString()} ${msg}\n`;
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1_000_000) fs.renameSync(logFile, logFile + '.1');
    fs.appendFileSync(logFile, line);
  } catch { /* เขียน log ไม่ได้ก็ไม่เป็นไร */ }
  if (!app.isPackaged) process.stdout.write(line);
}
process.on('uncaughtException', e => log(`uncaught ${e.stack ?? e}`));
process.on('unhandledRejection', e => log(`unhandled ${String(e)}`));

// ---------------- สถานะหลัก ----------------
const store = new Store(path.join(app.getPath('userData'), 'show'), log);
const loaded = store.load();
const engine = new Engine(loaded.show);
const output = new Output(log);
let win: BrowserWindow | null = null;
let showDirty = true;
let userDisconnected = false;
let quitting = false;

engine.onShowChange = () => { showDirty = true; store.save(engine.show); };
output.onStatus = s => {
  if (win && !win.isDestroyed()) win.webContents.send('status', s);
};

// ---------------- ลูปคุมไฟ ----------------
let last = performance.now();
let n = 0;
let lastDmx: Uint8Array = new Uint8Array(513);
setInterval(() => {
  const now = performance.now();
  const dt = (now - last) / 1000;
  last = now;
  try {
    engine.tick(dt);
    const live = engine.compose();
    lastDmx = engine.render(live);
    if (++n % UI_EVERY === 0 && win && !win.isDestroyed() && win.isVisible() && !win.isMinimized())
      win.webContents.send('frame', engine.frame(live, lastDmx));
  } catch (e) {
    // ห้ามลูปหยุด: ส่งค่าเดิมต่อ แล้วบันทึกข้อผิดพลาด
    engine.errors++;
    if (engine.errors < 20 || engine.errors % 600 === 0) log(`engine ${(e as Error).stack ?? e}`);
  }
  try { output.pump(lastDmx); } catch (e) { log(`output ${(e as Error).stack ?? e}`); }
  if (showDirty && win && !win.isDestroyed()) { showDirty = false; win.webContents.send('show', engine.show); }
}, TICK_MS);

// ต่อบอร์ดอัตโนมัติ: เปิดโปรแกรมแล้วเจอพอร์ตเดิม หรือเสียบสายทีหลัง
setInterval(async () => {
  const st = engine.show.settings;
  if (output.status.state !== 'off' || userDisconnected || !st.autoConnect || !st.port) return;
  try { if ((await output.list()).some(p => p.path === st.port)) await output.connect(st.port, st.board); } catch { /* ลองใหม่รอบหน้า */ }
}, 3000);

// ---------------- หน้าต่าง ----------------
function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 700,
    backgroundColor: '#1b1d21', show: false, title: 'DMX Hall Console',
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 18 } } : {}),
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false,
      backgroundThrottling: false,
    },
  });
  win.once('ready-to-show', () => { win?.show(); if (process.env.DMX_SHOT) shot(); });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));

  // ห้ามเปิดลิงก์/หน้าอื่นในหน้าต่างโปรแกรม
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_w, _p, cb) => cb(false));

  // หน้าจอพัง → เปิดใหม่เอง (ไฟยังออกต่อตามปกติ)
  win.webContents.on('render-process-gone', (_e, d) => {
    log(`renderer gone: ${d.reason}`);
    if (!quitting) setTimeout(() => { if (win && !win.isDestroyed()) { showDirty = true; win.webContents.reload(); } }, 800);
  });
  win.on('unresponsive', () => log('window unresponsive'));

  win.on('close', e => {
    if (quitting) return;
    e.preventDefault();
    void requestQuit();
  });
  win.on('session-end', () => void requestQuit(true));   // Windows: ออกจากระบบ/ปิดเครื่อง
  win.on('closed', () => { win = null; });
}

/** ถ่ายภาพหน้าจอสำหรับทดสอบอัตโนมัติ: DMX_SHOT=ไฟล์.png [DMX_TAB=patch|output] */
function shot() {
  const file = process.env.DMX_SHOT!;
  setTimeout(async () => {
    if (process.env.DMX_TAB) win?.webContents.send('menu', 'tab:' + process.env.DMX_TAB);
    // DMX_CMDS='[{"t":"sceneToggle","slot":0}]' สำหรับทดสอบภาพ
    if (process.env.DMX_CMDS) for (const c of JSON.parse(process.env.DMX_CMDS) as Command[]) engine.apply(c);
    await new Promise(r => setTimeout(r, 1500));
    const img = await win!.webContents.capturePage();
    fs.writeFileSync(file, img.toPNG());
    log(`shot saved ${file}`);
    void requestQuit(true);
  }, Number(process.env.DMX_SHOT_WAIT ?? 2500));
}

// ---------------- เมนู ----------------
function menu() {
  const send = (a: string) => () => win?.webContents.send('menu', a);
  const mac = process.platform === 'darwin';
  const tpl: MenuItemConstructorOptions[] = [
    ...(mac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'ไฟล์', submenu: [
        { label: 'โชว์ใหม่', accelerator: 'CmdOrCtrl+N', click: () => void newShow() },
        { label: 'เปิดไฟล์โชว์…', accelerator: 'CmdOrCtrl+O', click: () => void openShow() },
        { label: 'บันทึกเป็นไฟล์…', accelerator: 'CmdOrCtrl+S', click: () => void saveShowAs() },
        { type: 'separator' },
        { label: 'เปิดโฟลเดอร์ log', click: () => void shell.openPath(logDir) },
        { type: 'separator' },
        mac ? { role: 'close', label: 'ปิดหน้าต่าง' } : { role: 'quit', label: 'ออก' },
      ],
    },
    { label: 'แก้ไข', submenu: [{ role: 'undo', label: 'เลิกทำ' }, { role: 'redo', label: 'ทำซ้ำ' }, { type: 'separator' }, { role: 'cut', label: 'ตัด' }, { role: 'copy', label: 'คัดลอก' }, { role: 'paste', label: 'วาง' }, { role: 'selectAll', label: 'เลือกทั้งหมด' }] },
    {
      label: 'มุมมอง', submenu: [
        { label: 'ควบคุมไฟ', accelerator: 'CmdOrCtrl+1', click: send('tab:live') },
        { label: 'ผังไฟ / Patch', accelerator: 'CmdOrCtrl+2', click: send('tab:patch') },
        { label: 'การเชื่อมต่อบอร์ด', accelerator: 'CmdOrCtrl+3', click: send('tab:output') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'เต็มจอ' },
        { role: 'resetZoom', label: 'ขนาดปกติ' }, { role: 'zoomIn', label: 'ขยาย' }, { role: 'zoomOut', label: 'ย่อ' },
        ...(app.isPackaged ? [] : [{ type: 'separator' as const }, { role: 'reload' as const }, { role: 'toggleDevTools' as const }]),
      ],
    },
    { label: 'ช่วยเหลือ', submenu: [{ label: 'คีย์ลัด', click: send('help') }, { label: `เวอร์ชัน ${app.getVersion()}`, enabled: false }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

// ---------------- ไฟล์โชว์ ----------------
const filters = [{ name: 'DMX Show', extensions: [SHOW_EXT] }];

async function openShow(): Promise<string> {
  if (!win) return '';
  const r = await dialog.showOpenDialog(win, { title: 'เปิดไฟล์โชว์', filters: [...filters, { name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return '';
  try {
    const show = readShowFile(r.filePaths[0]);
    show.settings = { ...show.settings, port: engine.show.settings.port, board: engine.show.settings.board };
    engine.load(show);
    log(`opened ${r.filePaths[0]}`);
    return `เปิด “${show.name}” แล้ว`;
  } catch (e) {
    await dialog.showMessageBox(win, { type: 'error', message: 'เปิดไฟล์ไม่ได้', detail: (e as Error).message });
    return '';
  }
}

async function saveShowAs(): Promise<string> {
  if (!win) return '';
  const r = await dialog.showSaveDialog(win, { title: 'บันทึกโชว์', defaultPath: `${engine.show.name}.${SHOW_EXT}`, filters });
  if (r.canceled || !r.filePath) return '';
  try { writeAtomic(r.filePath, JSON.stringify(engine.show, null, 1)); return `บันทึกไฟล์ ${path.basename(r.filePath)} แล้ว`; }
  catch (e) { await dialog.showMessageBox(win, { type: 'error', message: 'บันทึกไม่ได้', detail: (e as Error).message }); return ''; }
}

async function newShow(): Promise<string> {
  if (!win) return '';
  const r = await dialog.showMessageBox(win, {
    type: 'warning', buttons: ['เริ่มโชว์ใหม่', 'ยกเลิก'], defaultId: 1, cancelId: 1,
    message: 'เริ่มโชว์ใหม่?', detail: 'ซีนและผังไฟปัจจุบันจะถูกแทนที่ด้วยค่าเริ่มต้น (บันทึกเป็นไฟล์ไว้ก่อนถ้าต้องการเก็บ)',
  });
  if (r.response !== 0) return '';
  const s: Show = defaultShow();
  s.settings = { ...s.settings, port: engine.show.settings.port, board: engine.show.settings.board, autoConnect: engine.show.settings.autoConnect };
  engine.load(s);
  return 'เริ่มโชว์ใหม่แล้ว';
}

// ---------------- IPC ----------------
ipcMain.handle('init', () => ({
  show: engine.show, status: output.status, version: app.getVersion(), platform: process.platform, note: loaded.note,
}));
ipcMain.on('cmd', (_e, c: Command) => {
  if (!c || typeof c !== 'object' || typeof (c as { t?: unknown }).t !== 'string') return;
  try { engine.apply(c); } catch (e) { engine.errors++; log(`cmd ${JSON.stringify(c).slice(0, 200)} ${(e as Error).stack}`); }
});
ipcMain.handle('ports', () => output.list().catch(e => { log(`list ${e}`); return []; }));
ipcMain.handle('connect', async (_e, p: string, board: BoardId) => {
  if (typeof p !== 'string' || (board !== 'uno' && board !== 'esp32')) return;
  userDisconnected = false;
  engine.apply({ t: 'settings', patch: { port: p, board } });
  await output.connect(p, board);
});
ipcMain.handle('disconnect', async () => { userDisconnected = true; await output.disconnect(true); });
ipcMain.handle('openShow', openShow);
ipcMain.handle('saveShowAs', saveShowAs);
ipcMain.handle('newShow', newShow);

// ---------------- วงจรชีวิตโปรแกรม ----------------
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  powerSaveBlocker.start('prevent-app-suspension');   // กัน OS พักโปรแกรม (App Nap) ระหว่างงาน
  // ปิดเครื่อง/ออกจากระบบ: ดับไฟแล้วปิดโดยไม่ถาม
  powerMonitor.on('shutdown', () => void requestQuit(true));
  menu();
  createWindow();
  log(`start v${app.getVersion()} ${process.platform} ${process.arch}`);
});
app.on('activate', () => { if (!win) createWindow(); });
app.on('window-all-closed', () => void requestQuit());

/** ถามก่อนปิดถ้ากำลังส่งไฟอยู่ (ปิดหน้าต่าง / ⌘Q / Alt+F4) */
let asking = false;
async function requestQuit(force = false) {
  if (quitting || asking) return;
  if (!force && !process.env.DMX_NO_CONFIRM && win && !win.isDestroyed() && output.status.state === 'ready') {
    asking = true;
    const r = await dialog.showMessageBox(win, {
      type: 'question', buttons: ['ปิดโปรแกรมและดับไฟ', 'ยกเลิก'], defaultId: 1, cancelId: 1,
      message: 'ปิดโปรแกรม?', detail: 'ไฟที่เปิดอยู่ทั้งหมดจะดับ',
    });
    asking = false;
    if (r.response !== 0) return;
  }
  quitting = true;
  store.flush();
  // ดับไฟแล้วปิดทันที (ไม่รอหน้าจอ เผื่อหน้าจอค้าง)
  await output.shutdown().catch(() => {});
  log('quit');
  app.exit(0);
}
app.on('before-quit', e => { if (!quitting) { e.preventDefault(); void requestQuit(); } });
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.on(sig, () => void requestQuit(true));
