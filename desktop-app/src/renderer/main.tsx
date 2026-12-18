import { createRoot } from 'react-dom/client';
import { App } from './App';
import { installGamepad, installKeys } from './input';
import { get, set, toast, type Tab } from './store';
import './styles.css';
import '../core/api';

async function boot() {
  const api = window.api;
  const init = await api.init();
  set({ show: init.show, status: init.status, version: init.version, platform: init.platform });
  api.onFrame(frame => set({ frame }));
  api.onShow(show => set({ show }));
  api.onStatus(status => {
    const was = (window as unknown as { _st?: string })._st;
    (window as unknown as { _st?: string })._st = status.state;
    if (was && was !== status.state) {
      if (status.state === 'ready') toast(`เชื่อมต่อบอร์ดแล้ว · ${status.firmware || 'พร้อม'}`);
      if (status.state === 'lost') toast(status.error || 'การเชื่อมต่อบอร์ดขาด', 'err');
    }
    set({ status });
  });
  api.onMenu(async a => {
    if (a.startsWith('tab:')) set({ tab: a.slice(4) as Tab });
    else if (a === 'help') set({ help: true });
  });
  (window as unknown as { __dmx: unknown }).__dmx = get;   // ใช้ตรวจในการทดสอบอัตโนมัติ
  installKeys();
  installGamepad();
  if (init.note) toast(init.note, 'warn');
  createRoot(document.getElementById('root')!).render(<App />);
}

boot().catch(e => {
  document.body.innerHTML = `<pre style="color:#f88;padding:20px;white-space:pre-wrap">เริ่มหน้าจอไม่สำเร็จ\n${String(e?.stack ?? e)}</pre>`;
});
