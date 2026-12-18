// bundle main + preload ด้วย esbuild (หน้าจอใช้ vite)
import { build } from 'esbuild';
const common = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', sourcemap: 'linked', logLevel: 'warning', external: ['electron', 'serialport'] };
await build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'out/main/main.js' });
await build({ ...common, entryPoints: ['src/preload/preload.ts'], outfile: 'out/preload/preload.js' });
console.log('main + preload built');
