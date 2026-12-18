// ภาพ 3D ของห้อง: วาดจากค่าที่ออกจริง (ทุกเฟรมจาก main process) ไม่ผ่าน React
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { shownColor } from '../../core/color';
import { beamDir } from '../../core/engine';
import { profileOf } from '../../core/profiles';
import { ROOM } from '../../core/show';
import type { Fixture, Kind } from '../../core/types';
import { cmd, get, set, useApp } from '../store';

const STAGE = { w: 12, d: 4, h: 0.6 };

interface Lamp {
  fid: number; k: number; kind: Kind; beamDeg: number;
  pos: THREE.Vector3; body: THREE.Object3D; mount: THREE.Object3D; lens: THREE.MeshBasicMaterial;
  cone: THREE.Mesh; coneMat: THREE.ShaderMaterial; pool: THREE.Mesh; poolMat: THREE.ShaderMaterial; ring: THREE.Mesh;
}

export type View = 'front' | 'top' | 'side' | 'stage';
/** ให้แผงอื่นสั่งเปลี่ยนมุมกล้องได้ */
export const stageApi: { view?: (v: View) => void } = {};

const VIEWS = {
  front: { pos: [0, 7.5, 27], target: [0, 2.6, 3] },
  top: { pos: [0, 30, 13.5], target: [0, 0, 13] },
  side: { pos: [20, 8, 15], target: [0, 2.5, 8] },
  stage: { pos: [0, 2.2, 5.5], target: [0, 4.5, 18] },
} as const;

export function Stage3D() {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const aim = useApp(s => s.aim);
  const api = useRef<{ view: (v: keyof typeof VIEWS) => void } | null>(null);
  const ctl = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const el = box.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x0d0d0d);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0d0d0d, 30, 70);
    const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.12;
    controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 3; controls.maxDistance = 60;
    ctl.current = controls;
    const view = (v: keyof typeof VIEWS) => {
      camera.position.set(...(VIEWS[v].pos as unknown as [number, number, number]));
      controls.target.set(...(VIEWS[v].target as unknown as [number, number, number]));
      controls.update();
    };
    api.current = { view };
    stageApi.view = view;
    view('front');

    buildRoom(scene);
    const fixRoot = new THREE.Group(); scene.add(fixRoot);
    let lamps: Lamp[] = [];
    let builtKey = '';
    const hitTargets: THREE.Object3D[] = [];
    const floorTargets: THREE.Object3D[] = [];
    scene.traverse(o => { if (o.userData.floor) floorTargets.push(o); });

    const rebuild = (fixtures: Fixture[]) => {
      for (const o of [...fixRoot.children]) { fixRoot.remove(o); disposeDeep(o); }
      hitTargets.length = 0;
      lamps = [];
      fixtures.forEach((f, k) => {
        const p = profileOf(f.profile);
        for (let j = 0; j < f.count; j++) {
          const x = f.count > 1 ? f.x - f.spread / 2 + (f.spread * j) / (f.count - 1) : f.x;
          const lamp = makeLamp(f, k, p.kind, p.beam, new THREE.Vector3(x, f.y, f.z));
          fixRoot.add(lamp.body, lamp.mount, lamp.cone, lamp.pool, lamp.ring);
          const hit = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
          hit.position.copy(lamp.pos); hit.userData.fid = f.id; hit.userData.k = k;
          fixRoot.add(hit); hitTargets.push(hit);
          lamps.push(lamp);
        }
      });
    };

    // ---------- วาดทุกเฟรม ----------
    const dir = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0), q = new THREE.Quaternion();
    const col = new THREE.Color(), off = new THREE.Color(0x3a3d42), hit = new THREE.Vector3();
    let w = 0, h = 0;
    const loop = () => {
      const { show, frame } = get();
      if (show) {
        const key = JSON.stringify(show.fixtures);
        if (key !== builtKey) { builtKey = key; rebuild(show.fixtures); }
      }
      if (el.clientWidth !== w || el.clientHeight !== h) {
        w = el.clientWidth; h = el.clientHeight;
        renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
      }
      const sel = new Set(frame?.selected ?? []);
      for (const L of lamps) {
        const f = show?.fixtures[L.k], live = frame?.fx[L.k];
        if (!f) continue;
        const i = live?.i ?? 0;
        const c = shownColor(L.kind, live?.c ?? [255, 214, 160]);
        col.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
        const d = beamDir(f, live?.pan ?? f.pan, live?.tilt ?? f.tilt);
        dir.set(d[0], d[1], d[2]).normalize();
        q.setFromUnitVectors(down, dir);
        L.body.quaternion.copy(q);
        if (i > 0.01) L.lens.color.copy(col).multiplyScalar(0.35 + 0.65 * i); else L.lens.color.copy(off);
        L.ring.visible = sel.has(L.fid);
        L.ring.quaternion.copy(camera.quaternion);
        const { t: len, wall } = beamLength(L.pos, dir);
        const r = Math.max(0.05, len * Math.tan((L.beamDeg * Math.PI) / 360));
        L.cone.visible = i > 0.01;
        L.pool.visible = i > 0.01 && !wall;
        if (i > 0.01) {
          L.cone.position.copy(L.pos); L.cone.quaternion.copy(q); L.cone.scale.set(r, len, r);
          L.coneMat.uniforms.color.value.copy(col);
          L.coneMat.uniforms.k.value = i * (L.kind === 'mh' ? 0.5 : 0.2);
          hit.copy(L.pos).addScaledVector(dir, len);
          const tilt = Math.max(0.25, -dir.y);
          L.pool.position.set(hit.x, hit.y + 0.012, hit.z);
          L.pool.scale.set(r * 1.25, r * 1.25 / tilt, 1);
          L.pool.rotation.set(-Math.PI / 2, 0, -Math.atan2(dir.x, dir.z));
          L.poolMat.uniforms.color.value.copy(col);
          L.poolMat.uniforms.k.value = i * (L.kind === 'mh' ? 1 : 0.55) * Math.min(1, 6 / len);
        }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    renderer.setAnimationLoop(loop);

    // ---------- เมาส์ ----------
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let down0: { x: number; y: number } | null = null;
    // โหมดเล็ง: ปุ่มซ้ายกดค้างแล้วลาก = เป้าตามเมาส์ (ส่งไม่เกินเฟรมละครั้ง)
    let aimDrag = false, aimQueued: PointerEvent | null = null;
    const aimAt = (e: PointerEvent) => {
      const first = !aimQueued; aimQueued = e;
      if (!first) return;
      requestAnimationFrame(() => {
        const ev = aimQueued!; aimQueued = null;
        const p = pick(ev, floorTargets);
        if (p) cmd({ t: 'aim', x: p.point.x, y: p.point.y, z: p.point.z });
      });
    };
    const pick = (e: PointerEvent, targets: THREE.Object3D[]) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.intersectObjects(targets, false)[0];
    };
    const onDown = (e: PointerEvent) => {
      down0 = { x: e.clientX, y: e.clientY };
      if (get().aim && e.button === 0) { aimDrag = true; cv.setPointerCapture(e.pointerId); setTip(null); aimAt(e); }
    };
    const onUp = (e: PointerEvent) => {
      if (aimDrag) { aimDrag = false; down0 = null; return; }
      if (!down0 || Math.hypot(e.clientX - down0.x, e.clientY - down0.y) > 5) { down0 = null; return; }
      down0 = null;
      if (get().aim) {
        const p = pick(e, floorTargets);
        if (p) cmd({ t: 'aim', x: p.point.x, y: p.point.y, z: p.point.z });
        return;
      }
      const hit = pick(e, hitTargets);
      if (hit) cmd({ t: 'select', ids: [hit.object.userData.fid], mode: e.shiftKey || e.metaKey || e.ctrlKey ? 'toggle' : 'set' });
    };
    const onMove = (e: PointerEvent) => {
      if (aimDrag) { aimAt(e); return; }
      if (e.buttons) { setTip(null); return; }
      const hit = pick(e, hitTargets);
      const { show, frame } = get();
      if (hit && show) {
        const k = hit.object.userData.k as number, f = show.fixtures[k];
        const r = el.getBoundingClientRect();
        setTip({ x: e.clientX - r.left, y: e.clientY - r.top, text: `${f.name} · ${Math.round((frame?.fx[k]?.i ?? 0) * 100)}%` });
        renderer.domElement.style.cursor = get().aim ? 'crosshair' : 'pointer';
      } else { setTip(null); renderer.domElement.style.cursor = ''; }
    };
    const onDbl = (e: MouseEvent) => { if (!pick(e as PointerEvent, hitTargets) && !get().aim) cmd({ t: 'selectNone' }); };
    const cv = renderer.domElement;
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerleave', () => setTip(null));
    cv.addEventListener('dblclick', onDbl);

    return () => {
      renderer.setAnimationLoop(null);
      controls.dispose();
      scene.traverse(o => disposeDeep(o, false));
      renderer.dispose();
      cv.remove();
    };
  }, []);

  // ตอนเล็ง: ปุ่มซ้าย = ลากเป้า, ปุ่มขวา = หมุนกล้อง, ล้อ = ซูม
  useEffect(() => {
    const c = ctl.current; if (!c) return;
    c.mouseButtons = aim
      ? { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  }, [aim]);

  return (
    <div className={'stage' + (aim ? ' aiming' : '')} ref={box}>
      {aim && <div className="aimbar">คลิกหรือลากบนพื้นเพื่อเล็ง Beam ที่เลือก · คลิกขวาลาก = หมุนจอ · <a style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => set({ aim: false })}>เสร็จ</a></div>}
      {tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
      <div className="hint">{aim ? 'ลากซ้าย = ย้ายเป้า · ลากขวา = หมุน · ล้อ = ซูม' : 'คลิก = เลือก · Shift+คลิก = เพิ่ม · ดับเบิลคลิกที่ว่าง = ยกเลิก · ลาก = หมุน · ล้อ = ซูม'}</div>
    </div>
  );
}

// ---------------- ฉากห้อง ----------------
function buildRoom(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xb8c0d0, 0x2a2a2a, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 0.6); key.position.set(6, 14, 20); scene.add(key);

  const floorMat = new THREE.MeshStandardMaterial({ color: 0x34373c, roughness: 0.9 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, ROOM.d / 2); floor.userData.floor = true;
  scene.add(floor);
  const grid = new THREE.GridHelper(ROOM.d, ROOM.d, 0x41454c, 0x393c42);
  (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.5;
  grid.scale.set(ROOM.w / ROOM.d, 1, 1); grid.position.set(0, 0.003, ROOM.d / 2); scene.add(grid);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 1 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.h), wallMat);
  back.position.set(0, ROOM.h / 2, 0); back.userData.floor = true; scene.add(back);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(ROOM.w, ROOM.h, ROOM.d)), new THREE.LineBasicMaterial({ color: 0x3a3e46 }));
  edges.position.set(0, ROOM.h / 2, ROOM.d / 2); scene.add(edges);

  const stage = new THREE.Mesh(new THREE.BoxGeometry(STAGE.w, STAGE.h, STAGE.d), new THREE.MeshStandardMaterial({ color: 0x44484f, roughness: 0.7 }));
  stage.position.set(0, STAGE.h / 2, STAGE.d / 2); stage.userData.floor = true; scene.add(stage);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(STAGE.w, 0.04, 0.06), new THREE.MeshBasicMaterial({ color: 0x4a4f58 }));
  lip.position.set(0, STAGE.h, STAGE.d); scene.add(lip);

  const trussMat = new THREE.MeshStandardMaterial({ color: 0x5b6069, metalness: 0.6, roughness: 0.4 });
  for (const [y, z] of [[6.2, 1.6], [6.6, 11]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w - 0.4, 0.3, 0.3), trussMat);
    t.position.set(0, y + 0.3, z); scene.add(t);
  }
  // โต๊ะจัดเลี้ยง (ไว้ดูสัดส่วน)
  const tableMat = new THREE.MeshStandardMaterial({ color: 0x4a4e55, roughness: 0.8 });
  const tGeo = new THREE.CylinderGeometry(0.85, 0.85, 0.06, 24), legGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.72, 8);
  for (let row = 0; row < 5; row++) for (let col = -1; col <= 1; col++) {
    if (row === 0 && col === 0) continue;
    const g = new THREE.Group();
    const top = new THREE.Mesh(tGeo, tableMat); top.position.y = 0.75;
    const leg = new THREE.Mesh(legGeo, tableMat); leg.position.y = 0.36;
    g.add(top, leg); g.position.set(col * 4.4, 0, 9 + row * 3.9); scene.add(g);
  }
}

// ---------------- ดวงไฟ ----------------
const coneGeo = (() => {
  const g = new THREE.CylinderGeometry(0, 1, 1, 40, 1, true);
  g.translate(0, -0.5, 0);   // ยอดกรวยอยู่ที่จุดกำเนิด ชี้ลง -Y
  return g;
})();
const poolGeo = new THREE.CircleGeometry(1, 40);

const CONE_VS = `varying float vY; varying vec3 vN; varying vec3 vV;
void main(){ vY = -position.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const CONE_FS = `uniform vec3 color; uniform float k; varying float vY; varying vec3 vN; varying vec3 vV;
void main(){ float edge = pow(abs(dot(vN, vV)), 1.6); float fall = pow(1.0 - clamp(vY,0.0,1.0), 1.3) * 0.9 + 0.1; gl_FragColor = vec4(color * k * edge * fall, 1.0); }`;
const POOL_VS = `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const POOL_FS = `uniform vec3 color; uniform float k; varying vec2 vU;
void main(){ float d = distance(vU, vec2(0.5)) * 2.0; float a = smoothstep(1.0, 0.55, d); gl_FragColor = vec4(color * k * a, 1.0); }`;

const additive = (vs: string, fs: string) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color() }, k: { value: 0 } }, vertexShader: vs, fragmentShader: fs,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});

const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1c1d20, metalness: 0.5, roughness: 0.5 });
const yokeMat = new THREE.MeshStandardMaterial({ color: 0x3a3d43, metalness: 0.4, roughness: 0.6 });
const ringGeo = new THREE.RingGeometry(0.34, 0.42, 32);
const ringMat = new THREE.MeshBasicMaterial({ color: 0x4aa1ff, side: THREE.DoubleSide, depthTest: false, transparent: true });

function makeLamp(f: Fixture, k: number, kind: Kind, beamDeg: number, pos: THREE.Vector3): Lamp {
  const lens = new THREE.MeshBasicMaterial({ color: 0x2a2c30 });
  const body = new THREE.Group();
  body.position.copy(pos);
  // ตัวโคม: แกนยาวตามทิศลำแสง (-Y ในพิกัดของ body)
  const [w, len, lensR] =
    kind === 'mh' ? [0.26, 0.34, 0.09] : kind === 'mole' ? [0.5, 0.16, 0.2] : kind === 'cob' ? [0.3, 0.24, 0.13] : [0.22, 0.28, 0.1];
  const can = kind === 'mole'
    ? new THREE.Mesh(new THREE.BoxGeometry(w, len, w * 0.7), bodyMat)
    : new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2.2, len, 18), bodyMat);
  can.position.y = -len / 2 + 0.05;
  const face = new THREE.Mesh(kind === 'mole' ? new THREE.PlaneGeometry(w * 0.9, w * 0.6) : new THREE.CircleGeometry(lensR, 20), lens);
  face.rotation.x = Math.PI / 2; face.position.y = -len + 0.045;
  body.add(can, face);
  if (kind === 'mh') body.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), bodyMat));
  // ขาแขวน/ฐาน Moving Head ติดทรัส (ไม่หมุนตามลำแสง)
  const mount = kind === 'mh'
    ? new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.26), yokeMat)
    : new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), yokeMat);
  mount.position.copy(pos).add(new THREE.Vector3(0, kind === 'mh' ? 0.22 : 0.15, 0));
  const coneMat = additive(CONE_VS, CONE_FS);
  const cone = new THREE.Mesh(coneGeo, coneMat); cone.renderOrder = 2; cone.frustumCulled = false;
  const poolMat = additive(POOL_VS, POOL_FS);
  const pool = new THREE.Mesh(poolGeo, poolMat); pool.renderOrder = 1;
  const ring = new THREE.Mesh(ringGeo, ringMat); ring.position.copy(pos); ring.renderOrder = 3; ring.visible = false;
  return { fid: f.id, k, kind, beamDeg: Math.max(4, beamDeg), pos, body, mount, lens, cone, coneMat, pool, poolMat, ring };
}

/** ระยะจากดวงไฟถึงพื้น/เวที (wall = ไปชนผนังก่อน) */
function beamLength(p: THREE.Vector3, d: THREE.Vector3): { t: number; wall: boolean } {
  let t = 40, wall = true;
  if (d.y < -1e-3) {
    const ts = (STAGE.h - p.y) / d.y, xs = p.x + d.x * ts, zs = p.z + d.z * ts;
    t = Math.abs(xs) < STAGE.w / 2 && zs > 0 && zs < STAGE.d ? ts : -p.y / d.y;
    wall = false;
  }
  const walls = [
    d.z < -1e-3 ? -p.z / d.z : Infinity,
    d.z > 1e-3 ? (ROOM.d - p.z) / d.z : Infinity,
    Math.abs(d.x) > 1e-3 ? ((Math.sign(d.x) * ROOM.w) / 2 - p.x) / d.x : Infinity,
  ];
  const tw = Math.min(...walls);
  if (tw < t) { t = tw; wall = true; }
  return { t: Math.max(0.3, Math.min(t, 40)), wall };
}

function disposeDeep(o: THREE.Object3D, recurse = true) {
  const m = o as THREE.Mesh;
  if (m.geometry && m.geometry !== coneGeo && m.geometry !== poolGeo && m.geometry !== ringGeo) m.geometry.dispose();
  const mat = m.material as THREE.Material | undefined;
  if (mat && mat !== bodyMat && mat !== yokeMat && mat !== ringMat) mat.dispose();
  if (recurse) o.children.forEach(c => disposeDeep(c));
}
