// =============================================================
// 3D 表示：2558A（models/2558a/2558a.glb）と、被試験計器・リード
//   ・2558A のつまみ・スイッチ・ランプ・表示は sim.js の状態（S）を毎コマ読んで動かす
//   ・表示窓の数字は、窓の上に Canvas の板を重ねて描く（印刷の数字を隠す）
//   ・部品をクリック（タップ）すると onPick、つまみの上でホイールを回すと onWheel
//   ・計器は Three.js で作る（架空の盤用計器、110mm 角）
// =============================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { S, RANGES, FREQS, PRESETS, range, meter, fmtRange, outputReading } from './sim.js';

const DEG = Math.PI / 180;
const baseId = (name) => name.split('__')[0];

// ---- tools/build_2558a.py と合わせる値 ----
const WINDOWS = {   // 表示窓（説明書の図の px）
  freq: [90, 86, 428, 245], main: [480, 86, 1395, 245], deviation: [1445, 86, 1870, 245], output: [1950, 80, 2322, 245],
  'divider__n': [1155, 415, 1250, 495], 'divider__m': [1155, 586, 1250, 668],
};
const BUILT = { freq: 2, range: 7, tiltOutput: 14, tiltPreset: 14 };   // 作ったときの位置
const STEP = 22.5;
const SEG = '#ff3a22', SEG_DIM = '#3a1210', INK = '#e8e8e8', LED_OFF = '#3a3a3a';

export async function initView(host, { onPick, onWheel } = {}) {
  const gltf = await new GLTFLoader().loadAsync('../../models/2558a/2558a.glb');
  const canvasHost = host.querySelector('.stage-canvas');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  canvasHost.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3a4048');
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new THREE.DirectionalLight('#ffffff', 1.3);
  sun.position.set(0.4, 1.2, 0.8);
  scene.add(sun, new THREE.AmbientLight('#ffffff', 0.25));
  scene.add(gltf.scene);

  // 机
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.02, 0.8), new THREE.MeshStandardMaterial({ color: '#7a6a58', roughness: 0.8 }));
  desk.position.set(0.12, -0.01, 0.12);
  scene.add(desk);

  const N = {};
  gltf.scene.traverse((o) => { N[o.name] = o; });
  gltf.scene.updateMatrixWorld(true);
  const q0 = {}, p0 = {};
  for (const [k, o] of Object.entries(N)) { q0[k] = o.quaternion.clone(); p0[k] = o.position.clone(); }

  // ---- 表示窓に Canvas の板を重ねる ----
  const displays = {};
  for (const [key, px] of Object.entries(WINDOWS)) {
    const mesh = N[`part_display_${key}`];
    if (!mesh) continue;
    const bb = new THREE.Box3().setFromObject(mesh);
    const w = bb.max.x - bb.min.x, h = bb.max.y - bb.min.y;
    const cv = document.createElement('canvas');
    cv.width = Math.round(Math.min(1024, w * 9000));
    cv.height = Math.round(cv.width * h / w);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    plane.position.set((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.max.z + 0.0002);
    plane.name = `part_display_${key}__screen`;
    scene.add(plane);
    mesh.visible = false;
    displays[key] = { cv, ctx: cv.getContext('2d'), tex, px, last: '' };
  }

  // ---- ランプ ----
  const ledMat = {};
  for (const name of ['part_led_remote', 'part_led_high_voltage', 'part_led_sweep__up', 'part_led_sweep__down',
    'part_led_output__on', 'part_led_output__off', 'part_led_lo_to_earth']) {
    const o = N[name];
    if (!o || !o.isMesh) continue;
    o.material = new THREE.MeshStandardMaterial({ color: '#56605a', roughness: 0.3 });
    ledMat[name] = o.material;
  }
  const setLed = (name, on, col) => {
    const m = ledMat[name]; if (!m) return;
    m.color.set(on ? col : '#56605a');
    m.emissive.set(on ? col : '#000000');
    m.emissiveIntensity = on ? 1.6 : 0;
  };

  // ---- 計器（被試験器）と台 ----
  const meterG = new THREE.Group();
  meterG.position.set(0.40, 0, 0.16);
  meterG.rotation.y = -14 * DEG;
  scene.add(meterG);
  const gray = new THREE.MeshStandardMaterial({ color: '#8c9399', roughness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.45 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.12), gray);
  base.position.set(0, 0.0175, 0);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.05), black);
  body.position.set(0, 0.035 + 0.058, -0.01);
  meterG.add(base, body);
  const faceCv = document.createElement('canvas');
  faceCv.width = faceCv.height = 1024;
  const faceTex = new THREE.CanvasTexture(faceCv);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 8;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.096, 0.096), new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.6 }));
  face.position.set(0, 0.093, 0.0155);
  face.name = 'meter_face';
  meterG.add(face);
  const cover = new THREE.Mesh(new THREE.PlaneGeometry(0.098, 0.098), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, roughness: 0.05 }));
  cover.position.set(0, 0.093, 0.0175);
  meterG.add(cover);
  const PIV = new THREE.Vector3(0, 0.093 - 0.035, 0.0162);   // 針の軸
  const needleG = new THREE.Group();
  needleG.position.copy(PIV);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.0008, 0.052, 0.0004), new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.5 }));
  needle.position.y = 0.026 + 0.002;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.002, 20), black);
  hub.rotation.x = Math.PI / 2;
  needleG.add(needle, hub);
  meterG.add(needleG);
  // 計器の端子（台の前。赤＝k・＋、黒＝l・−）
  const termPos = {};
  for (const [k, x, col] of [['hi', 0.03, '#c3201b'], ['lo', -0.03, '#151515']]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 20), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }));
    t.rotation.x = Math.PI / 2;
    t.position.set(x, 0.018, 0.066);
    t.name = `meter_terminal_${k}`;
    meterG.add(t);
    termPos[k] = new THREE.Vector3(x, 0.018, 0.072);
  }
  let faceFor = '';
  const meterParts = [base, body, face, ...meterG.children];
  meterParts.forEach((o) => { o.userData.meter = true; });

  function drawFace() {
    const mt = meter();
    if (faceFor === mt.id) return;
    faceFor = mt.id;
    const c = faceCv.getContext('2d'), W = 1024;
    c.fillStyle = '#f7f5ee'; c.fillRect(0, 0, W, W);
    const s = W / 96;                     // mm → px
    const cx = W / 2, cy = (48 + 35) * s;  // 軸（顔の中心から 35mm 下）
    const R = 50 * s;
    const ang = (f) => (-90 + (f - 0.5) * 90) * DEG;
    c.strokeStyle = '#111'; c.lineWidth = 3;
    c.beginPath(); c.arc(cx, cy, R, ang(0), ang(1)); c.stroke();
    c.strokeStyle = '#b9c0c6'; c.lineWidth = 7;           // ミラー
    c.beginPath(); c.arc(cx, cy, R - 6 * s, ang(0), ang(1)); c.stroke();
    const n = Math.round(mt.fs / mt.minor);
    for (let i = 0; i <= n; i++) {
      const v = i * mt.minor, f = v / mt.fs, a = ang(f);
      const major = mt.majors.some((m) => Math.abs(m - v) < 1e-9);
      const mid = Math.abs(v / mt.sub - Math.round(v / mt.sub)) < 1e-9;
      const L = (major ? 7 : mid ? 4.5 : 2.8) * s;
      c.strokeStyle = '#111'; c.lineWidth = major ? 4 : 2.2;
      c.beginPath(); c.moveTo(cx + R * Math.cos(a), cy + R * Math.sin(a));
      c.lineTo(cx + (R + L) * Math.cos(a), cy + (R + L) * Math.sin(a)); c.stroke();
      if (major) {
        c.fillStyle = '#111'; c.font = `bold ${6.2 * s}px Helvetica, Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(v), cx + (R + 11 * s) * Math.cos(a), cy + (R + 11 * s) * Math.sin(a));
      }
    }
    c.fillStyle = '#111'; c.textAlign = 'center';
    c.font = `bold ${15 * s}px Helvetica, Arial, sans-serif`; c.fillText(mt.unit, cx, cy - 22 * s);
    c.font = `${4.2 * s}px Helvetica, Arial, sans-serif`;
    c.fillText(`AC  ${mt.cls}  60Hz`, cx, cy - 11 * s);
    c.font = `${3.6 * s}px "Hiragino Sans", sans-serif`;
    c.fillText("練習用（架空の計器）", cx, cy - 6 * s);
    faceTex.needsUpdate = true;
  }

  // ---- リード ----
  let leads = [], leadsFor = 'x';
  function updateLeads() {
    const key = `${S.wiring}`;
    if (key === leadsFor) return;
    leadsFor = key;
    leads.forEach((m) => { scene.remove(m); m.geometry.dispose(); });
    leads = [];
    if (!S.wiring) return;
    meterG.updateMatrixWorld(true);
    const kind = S.wiring === 'V' ? 'voltage' : 'current';
    for (const [k, col] of [['hi', '#c3201b'], ['lo', '#1a1a1a']]) {
      const port = N[`port_${kind}_${k}`];
      if (!port) continue;
      const a = port.getWorldPosition(new THREE.Vector3());
      const b = meterG.localToWorld(termPos[k].clone());
      const pts = [a, a.clone().add(new THREE.Vector3(0, -0.01, 0.05)),
        new THREE.Vector3((a.x + b.x) / 2, 0.006, Math.max(a.z, b.z) + 0.09 + (k === 'hi' ? 0.015 : 0)),
        b.clone().add(new THREE.Vector3(0, -0.005, 0.05)), b];
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, kind === 'current' ? 0.0035 : 0.0025, 10, false);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }));
      m.name = 'lead';
      scene.add(m);
      leads.push(m);
    }
  }

  // ---- カメラ ----
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 20);
  const box = new THREE.Box3().setFromObject(gltf.scene).expandByObject(meterG);
  const ctr = box.getCenter(new THREE.Vector3());
  const r = box.getSize(new THREE.Vector3()).length();
  camera.position.copy(ctr).add(new THREE.Vector3(0.05, 0.42, 1).normalize().multiplyScalar(r * 1.15));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(ctr).add(new THREE.Vector3(0, -0.02, 0.05));
  controls.enableDamping = true;
  controls.minDistance = 0.12;
  controls.maxDistance = r * 3;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.update();
  // 視点（横長 2:1 の画面で決めた位置。縦に近い画面では、そのぶん離れる）
  const VIEWS = {
    home: { pos: camera.position.clone(), target: controls.target.clone() },
    panel: { pos: new THREE.Vector3(-0.02, 0.12, 0.72), target: new THREE.Vector3(-0.02, 0.085, 0.2) },
    meter: { pos: meterG.localToWorld(new THREE.Vector3(0, 0.1, 0.3)), target: meterG.localToWorld(new THREE.Vector3(0, 0.09, 0.0)) },
  };
  function go(name) {
    const v = VIEWS[name], k = Math.max(1, 2.0 / camera.aspect);
    controls.target.copy(v.target);
    camera.position.copy(v.target).add(v.pos.clone().sub(v.target).multiplyScalar(name === 'meter' ? Math.max(1, 1.2 / camera.aspect) : k));
    controls.update();
  }

  let first = true;
  const resize = () => {
    const w = canvasHost.clientWidth;
    const h = Math.max(240, Math.round(w * (w < 700 ? 0.78 : 0.5)));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (first && w > 0) { first = false; go('home'); }
  };
  new ResizeObserver(resize).observe(canvasHost);
  resize();

  // ---- クリック・ホイール ----
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  const pickTargets = [gltf.scene, meterG];
  function hit(ev) {
    const rc = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects([...pickTargets, ...leads, ...Object.values(displays).map(() => null).filter(Boolean)], true);
    for (const h of hits) {
      if (h.object.name === 'lead') return { id: 'lead', name: 'lead' };
      if (h.object.userData.meter || h.object.parent?.userData.meter || h.object.name.startsWith('meter_')) return { id: 'meter', name: h.object.name };
      for (let o = h.object; o; o = o.parent) if (o.name.startsWith('part_')) return { id: baseId(o.name), name: o.name };
    }
    return null;
  }
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const h = hit(e);
    if (h && onPick) onPick(h.id, h.name);
  });
  renderer.domElement.addEventListener('wheel', (e) => {
    const h = hit(e);
    if (!h || !onWheel) return;
    if (onWheel(h.id, h.name, e.deltaY < 0 ? 1 : -1, e.shiftKey)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, { capture: true, passive: false });

  // ---- 回す ----
  const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  const turn = (name, deg) => { const o = N[name]; if (o) o.quaternion.copy(q0[name]).multiply(new THREE.Quaternion().setFromAxisAngle(Y, deg * DEG)); };
  const tilt = (name, deg) => { const o = N[name]; if (o) o.quaternion.copy(q0[name]).multiply(new THREE.Quaternion().setFromAxisAngle(X, deg * DEG)); };

  function updateParts() {
    const digit = (k) => Math.floor(S.counts / [1000, 100, 10, 1][k]) % 10;
    for (let k = 0; k < 4; k++) turn(`part_knob_main__${k + 1}`, -digit(k) * 36);
    turn('part_knob_deviation__1', -Math.trunc(S.dev / 20) * 18);
    turn('part_knob_deviation__2', -S.dev * 18);
    turn('part_knob_divider__n', -S.n * 24);
    turn('part_knob_divider__m', -S.m * 24);
    turn('part_dial_frequency', -(S.freq - BUILT.freq) * STEP);
    turn('part_dial_range', -(S.range - BUILT.range) * STEP);
    tilt('part_switch_output', (S.output ? -14 : 14) - BUILT.tiltOutput);
    tilt('part_switch_preset', [-14, -5, 5, 14][S.preset] - BUILT.tiltPreset);
    const pb = N.part_button_power;
    if (pb) pb.position.z = p0.part_button_power.z - (S.power ? 0.002 : 0);
    const on = S.power;
    const hv = on && (range().id === '300V' || range().id === '1000V');
    setLed('part_led_high_voltage', hv, '#ff2a1a');
    setLed('part_led_output__on', on && S.output, '#38e05a');
    setLed('part_led_output__off', on && !S.output, '#38e05a');
    setLed('part_led_lo_to_earth', on, '#38e05a');
    needleG.rotation.z = (0.5 - S.needle) * 90 * DEG;
  }

  // ---- 表示窓 ----
  function drawDisplays() {
    for (const [key, d] of Object.entries(displays)) {
      const sig = displaySig(key);
      if (sig === d.last) continue;
      d.last = sig;
      const { ctx: c, cv, px } = d;
      const kx = cv.width / (px[2] - px[0]), ky = cv.height / (px[3] - px[1]);
      const X = (x) => (x - px[0]) * kx, Yp = (y) => (y - px[1]) * ky;
      const mmk = kx * 5.52;    // 1mm の px
      c.fillStyle = '#0b0b0d'; c.fillRect(0, 0, cv.width, cv.height);
      const label = (x, y, s, t, col = INK, align = 'center') => {
        c.fillStyle = col; c.font = `bold ${s * mmk}px Helvetica, Arial, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, X(x), Yp(y));
      };
      const led = (x, y, onv, rr = 1.6) => { c.fillStyle = onv ? '#ff2a1a' : LED_OFF; c.beginPath(); c.arc(X(x), Yp(y), rr * mmk, 0, Math.PI * 2); c.fill(); };
      const seg = (x, y, s, t, align = 'center') => {
        c.font = `${s * mmk}px "DSEG7 Classic", "Courier New", monospace`; c.textAlign = align; c.textBaseline = 'middle';
        c.fillStyle = SEG; c.fillText(t, X(x), Yp(y));
      };
      const on = S.power;
      if (key === 'freq') {
        label(222, 99, 2.4, 'FREQUENCY / PHASE');
        label(408, 143, 2.4, '°'); label(412, 177, 2.4, 'Hz');
        const f = FREQS[S.freq];
        const txt = f === '400' ? '400.00' : f === '50' ? '50.000' : f === '60' ? '60.000' : f === 'SETUP' ? 'SEtUP' : '- - - -';
        led(378, 143, false); led(378, 177, on && ['50', '60', '400'].includes(f));
        if (on) seg(225, 162, 8.2, txt);
      } else if (key === 'main') {
        const r = range();
        const units = ['mV', 'V', 'mA', 'A'];
        units.forEach((u, i) => { led(1335, 100 + 33 * i, on && u === r.unit); label(1368, 100 + 33 * i, 2.6, u); });
        if (on) {
          const s = ((S.counts / r.counts) * r.fs * r.k).toFixed(r.dec).replace('.', '');
          const digits = s.padStart(5, ' ').slice(-5).split('');
          const dp = 5 - r.dec - 1;
          // 頭の 0 は消す（小数点の前の桁は残す）
          for (let i = 0; i < dp && digits[i] === '0'; i++) digits[i] = ' ';
          [515, 645, 850, 1060, 1270].forEach((x, i) => {
            if (digits[i] !== ' ') seg(x, 158, 15, digits[i]);
            if (i === dp) seg(x + 52, 158, 15, '.');
          });
        }
      } else if (key === 'deviation') {
        label(1598, 100, 2.4, 'DEVIATION');
        label(1494, 138, 2.6, '+'); label(1494, 182, 2.6, '−'); label(1705, 160, 2.4, '%');
        led(1470, 138, on && S.dev > 0); led(1470, 182, on && S.dev < 0);
        PRESETS.forEach((t, i) => { led(1748, 110 + 33 * i, on && S.preset === i, 1.4); label(1770, 110 + 33 * i, 2.2, t, INK, 'left'); });
        label(1832, 99, 2.4, 'PRESET');
        if (on) seg(1598, 163, 9, (Math.abs(S.dev) / 100).toFixed(2));
      } else if (key === 'output') {
        label(2066, 99, 2.4, 'OUTPUT');
        const r = range();
        ['mV', 'V', 'mA', 'A', 'Hz'].forEach((u, i) => { led(2200, 93 + 33.5 * i, on && u === r.unit, 1.4); label(2234, 93 + 33.5 * i, 2.4, u); });
        if (on) seg(2060, 160, 8.6, S.output ? fmtRange(outputReading()) : '- - - -');
      } else {
        const v = key.endsWith('n') ? S.n : S.m;
        if (on) seg((px[0] + px[2]) / 2, (px[1] + px[3]) / 2 + 2, 9, String(v).padStart(2, ' '));
      }
      d.tex.needsUpdate = true;
    }
  }
  let tick = 0;
  function displaySig(key) {
    const base = `${S.power}|${S.range}`;
    if (key === 'freq') return base + S.freq;
    if (key === 'main') return base + S.counts;
    if (key === 'deviation') return base + S.dev + '|' + S.preset;
    if (key === 'output') return base + S.output + '|' + (S.output ? Math.floor(tick / 15) : 0);
    return base + S.n + '|' + S.m;
  }

  let last = performance.now();
  const frameHooks = [];
  function loop(now) {
    const dt = (now - last) / 1000; last = now; tick++;
    frameHooks.forEach((f) => f(dt));
    drawFace();
    updateLeads();
    updateParts();
    drawDisplays();
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return { go, onFrame: (f) => frameHooks.push(f) };
}
