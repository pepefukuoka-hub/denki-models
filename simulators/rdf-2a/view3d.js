// =============================================================
// 3D 表示：RDF-2A型の前面パネルと、方向性SOG制御装置 DGCL-R3-J
//   ・モデルは models/ の .glb（Blender の tools/build_*.py で作ったもの）
//   ・部品をクリック／タップして操作。つまみはドラッグ・ホイールで回す
//   ・針・ランプ・カウンタ・動作表示器は sim.js の状態（window.SIM）を毎コマ読んで動かす
//   ・file:// で開いたときなど、読み込めなければ平面の表示のまま
// =============================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { drawTerminal, TERMINALS } from './sogwires.js';

const SIM = window.SIM;
const MODELS = '../../models/';
const DEG = Math.PI / 180;

// ---- Blender の作り（tools/build_rdf2a.py）と合わせる値 ----
const METER_SWING = 47;          // 針の振れ（中心から左右）
const KNOB_ZERO = 150;           // 電圧・電流つまみの 0 の向き（度、反時計回り）
const TOGGLE_TILT = 22;          // トグルスイッチの倒れ（度）
const TAP_ANGLES = [-150, -116, -82, -48];   // SOG の整定タップの矢印（tools/build_dgcl_r3.py）

const baseId = (name) => name.split('__')[0];
const V0 = (x, y, z) => new THREE.Vector3(x, y, z);

/** glb を読み込んで、カメラ・操作・光をそろえた「舞台」をつくる */
async function makeStage(host, glbUrl, jsonUrl, view) {
  const [gltf, info] = await Promise.all([
    new GLTFLoader().loadAsync(glbUrl),
    fetch(jsonUrl).then((r) => r.json()).catch(() => ({ parts: [] })),
  ]);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  host.querySelector('.stage-canvas').appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3a4048');
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new THREE.DirectionalLight('#ffffff', 1.4);
  sun.position.set(0.4, 1.2, 0.8);
  scene.add(sun, new THREE.AmbientLight('#ffffff', 0.25));
  scene.add(gltf.scene);

  const nodes = {};
  gltf.scene.traverse((o) => { nodes[o.name] = o; });
  const parts = Object.fromEntries((info.parts ?? []).map((p) => [p.id, p]));
  Object.assign(parts, view.extraParts ?? {});   // モデルにない部品（操作ひもなど）の説明

  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 20);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  const r = size.length();
  camera.position.copy(ctr).add(new THREE.Vector3(...view.dir).normalize().multiplyScalar(r * view.dist));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(ctr).add(new THREE.Vector3(...(view.targetOffset ?? [0, 0, 0])));
  controls.enableDamping = true;
  controls.minDistance = r * 0.35;
  controls.maxDistance = r * 3;
  controls.maxPolarAngle = view.maxPolar ?? Math.PI * 0.49;
  controls.update();
  const home = { pos: camera.position.clone(), target: controls.target.clone() };

  const resize = () => {
    const w = host.querySelector('.stage-canvas').clientWidth;
    const full = host.classList.contains('stage-full');
    // ゲームの中：画面の高さから、下のスイッチ・微調整の欄を引いた分
    const extra = SIM.EMBED ? [...host.children].filter((c) => !c.classList.contains('stage-canvas')).reduce((s, c) => s + c.offsetHeight, 0) : 0;
    const h = full ? Math.max(200, (SIM.EMBED ? window.innerHeight : (host.parentElement?.clientHeight || window.innerHeight)) - 2 - extra) : Math.round(w * view.aspect);
    renderer.setSize(w, h, false);   // 大きさは CSS（幅100％）に任せる
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(host);
  window.addEventListener('resize', resize);
  resize();

  // 光る部品は、マテリアルを個別にする
  const own = (o) => {
    if (!o) return null;
    const mesh = o.isMesh ? o : o.getObjectByProperty('isMesh', true);
    if (mesh && !mesh.userData.ownMat) { mesh.material = mesh.material.clone(); mesh.userData.ownMat = true; }
    return mesh?.material ?? null;
  };

  // ---- クリック・ホバー ----
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pick = (e) => {
    const rc = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const hit of ray.intersectObjects(gltf.scene.children, true)) {
      if (!hit.object.userData.hitbox && hit.object.material?.transparent && hit.object.material.opacity < 0.5) continue;   // メーターのカバーは素通り
      // 名前が part_ のいちばん近い親までさかのぼる。操作できる部品を優先する
      let o = hit.object, found = null;
      while (o) {
        if (o.name?.startsWith('part_')) {
          const id = baseId(o.name);
          if (!found) found = { obj: o, id };
          if (view.actions[id] || view.drag?.[id]) return { obj: o, id, point: hit.point };
        }
        o = o.parent;
      }
      if (found) return { ...found, point: hit.point };
    }
    return null;
  };
  const tip = host.querySelector('.stage-tip');
  // 説明は 3D の絵の下に出す（絵の枠の外へ移す。全画面のときは CSS で絵の上に重ねる）
  if (tip && tip.parentElement?.classList.contains('stage-canvas')) tip.parentElement.after(tip);
  const showTip = (id) => {
    const p = parts[id];
    if (!p) { tip.hidden = true; return; }
    tip.hidden = false;
    tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: p.name }),
      Object.assign(document.createElement('span'), { textContent: p.description }));
  };

  let drag = null;
  const el = renderer.domElement;
  let tipTimer = null;
  el.addEventListener('pointerdown', (e) => {
    const h = pick(e);
    clearTimeout(tipTimer);
    if (!h) { tip.hidden = true; return; }
    tipTimer = setTimeout(() => { tip.hidden = true; }, 8000);
    showTip(h.id);
    if (view.drag?.[h.id]) {
      drag = { id: h.id, x: e.clientX, y: e.clientY, v0: view.drag[h.id].get(), moved: false };
      controls.enabled = false;
      el.setPointerCapture(e.pointerId);
      e.preventDefault();
    } else if (view.actions[h.id]) {
      drag = { click: h.id, obj: h.obj, x: e.clientX, y: e.clientY };
    }
  });
  el.addEventListener('pointermove', (e) => {
    if (drag?.v0 !== undefined) {
      const d = view.drag[drag.id];
      const dx = e.clientX - drag.x, dy = drag.y - e.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
      d.set(drag.v0 + d.sign * (dx + dy) * (e.shiftKey ? 0.1 : 1) * d.span / 360);
      return;
    }
    const h = pick(e);
    el.style.cursor = h && (view.actions[h.id] || view.drag?.[h.id]) ? 'pointer' : '';
  });
  const end = (e) => {
    if (drag?.click && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) view.actions[drag.click](drag.obj);
    drag = null;
    controls.enabled = true;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', () => { drag = null; controls.enabled = true; });
  // ホイール：つまみの上ならつまみを回す（画面の拡大はしない）
  el.addEventListener('wheel', (e) => {
    const h = pick(e);
    if (!h || !view.drag?.[h.id]) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const d = view.drag[h.id];
    d.set(d.get() + d.sign * (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 0.0005 : 0.004) * d.span);
  }, { passive: false, capture: true });

  host.querySelector('.stage-home')?.addEventListener('click', () => {
    camera.position.copy(home.pos); controls.target.copy(home.target); controls.update();
  });

  // 小さな部品（トグルスイッチなど）に、見えない大きめの当たり判定を付ける
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  for (const [name, size] of Object.entries(view.hitboxes ?? {})) {
    const o = nodes[name];
    if (!o) continue;
    const hb = new THREE.Mesh(new THREE.BoxGeometry(...size), hitMat);
    hb.userData.hitbox = true;
    hb.position.y = size[1] / 2;
    o.add(hb);
  }
  const lookAt = (pos, target) => { camera.position.copy(pos); controls.target.copy(target); controls.update(); };
  return { host, renderer, scene, camera, controls, nodes, own, root: gltf.scene, view, update: null, render: null, home, lookAt, resize };
}

// -------------------------------------------------------------
// RDF-2A
// -------------------------------------------------------------
async function setupTester(host) {
  const T = () => SIM.S.tester;
  const press = (k) => () => SIM.press(k);
  const toggle = (k) => () => SIM.toggle(k);
  const knob = (key) => ({
    get: () => T()[key], set: (v) => SIM.setKnob(key, v),
    span: key === 'p' ? 2 : 1, sign: key === 'p' ? -1 : 1,     // 位相：時計方向＝遅れ（p が減る）
  });
  const view = {
    dir: [0.0, 1.3, 0.8], dist: 1.22, aspect: 0.74, targetOffset: [0, -0.01, 0.0],
    hitboxes: {   // 見えない当たり判定の大きさ（m、部品の座標で。glTF は Y が上）
      part_switch_contact: [0.016, 0.024, 0.016], part_switch_check: [0.016, 0.024, 0.016],
      part_switch_source: [0.016, 0.024, 0.016], part_breaker_aux: [0.02, 0.012, 0.02],
      part_switch_power: [0.024, 0.01, 0.034],
    },
    actions: {
      part_key_vrange: press('vrange'), part_key_irange: press('irange'), part_key_set: press('set'),
      part_key_inertia: press('inertia'), part_key_start: press('start'), part_key_hz: press('hz'),
      part_key_left: press('left'), part_key_up: press('up'), part_key_mode: press('mode'),
      part_switch_power: toggle('power'), part_switch_source: toggle('src'), part_breaker_aux: toggle('aux'),
      part_switch_contact: toggle('contact'), part_switch_check: toggle('check'),
    },
    drag: { part_knob_voltage: knob('v'), part_knob_current: knob('i'), part_knob_phase: knob('p') },
  };
  // ゲームの中：机の上の試験器を真上に近いところから見下ろす（実際に操作するときの目線）
  if (SIM.EMBED) { Object.assign(view, { dir: [0.0, 2.6, 0.55], dist: 0.92, targetOffset: [0, -0.01, 0.012] }); host.classList.add('stage-full'); }
  const st = await makeStage(host, MODELS + 'rdf-2a/rdf-2a.glb', MODELS + 'rdf-2a/rdf-2a.json', view);
  const N = st.nodes;
  if (SIM.EMBED) {
    // パネル全体がちょうど画面に入る距離にする（画面の向きが変わったときも）
    const bb = new THREE.Box3().setFromObject(st.root);
    const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    const dir = new THREE.Vector3(...view.dir).normalize();
    const fit = () => {
      st.resize();
      if (!(st.camera.aspect > 0) || !isFinite(st.camera.aspect)) { requestAnimationFrame(fit); return; }   // まだ表示前
      const t = Math.tan(st.camera.fov * Math.PI / 360);
      const d = Math.max((sz.z * 0.5 * 1.04) / t, (sz.x * 0.5 * 1.03) / (t * st.camera.aspect)) + sz.y * 0.5;
      const tgt = c.clone().add(new THREE.Vector3(0, 0, 0.01));
      st.home.pos.copy(tgt).addScaledVector(dir, d); st.home.target.copy(tgt);
      st.lookAt(st.home.pos, st.home.target);
      st.controls.maxDistance = d * 1.6;
    };
    fit();
    window.addEventListener('resize', () => requestAnimationFrame(fit));
  }

  // カウンタの液晶：キャンバスを貼った板を、液晶の上に重ねる
  const lcdMesh = N.part_counter__lcd;
  const lcdCanvas = document.createElement('canvas');
  lcdCanvas.width = 512; lcdCanvas.height = 132;
  const lcdTex = new THREE.CanvasTexture(lcdCanvas);
  lcdTex.colorSpace = THREE.SRGBColorSpace;
  if (lcdMesh) {
    lcdMesh.geometry.computeBoundingBox();
    const bb = lcdMesh.geometry.boundingBox;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(bb.max.x - bb.min.x, bb.max.z - bb.min.z),
      new THREE.MeshBasicMaterial({ map: lcdTex, toneMapped: false }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set((bb.max.x + bb.min.x) / 2, bb.max.y + 0.0003, (bb.max.z + bb.min.z) / 2);
    lcdMesh.add(plane);
  }
  let lcdKey = '';
  const drawLcd = () => {
    const main = document.getElementById('lcd-main').textContent.trim();
    const off = document.getElementById('lcd').classList.contains('off');
    const inds = ['ind-pll', 'ind-ms', 'ind-sec', 'ind-hz', 'ind-in'].map((id) => document.getElementById(id).classList.contains('on'));
    const key = [main, off, ...inds].join('|');
    if (key === lcdKey) return;
    lcdKey = key;
    const c = lcdCanvas.getContext('2d');
    c.fillStyle = off ? '#7d876f' : '#b9c9a0';
    c.fillRect(0, 0, 512, 132);
    if (off) { lcdTex.needsUpdate = true; return; }
    c.fillStyle = '#1d2418';
    c.font = 'bold 84px ui-monospace, Menlo, Consolas, monospace';
    c.textAlign = 'right'; c.textBaseline = 'middle';
    c.fillText(main, 492, 56);
    c.font = 'bold 20px sans-serif'; c.textAlign = 'left';
    ['PLL', 'msec', 'SEC', 'Hz', 'INERTIA'].forEach((t, i) => {
      c.globalAlpha = inds[i] ? 1 : 0.12;
      c.fillText(t, 16 + i * 94, 116);
    });
    c.globalAlpha = 1;
    lcdTex.needsUpdate = true;
  };

  // 光る部品
  const glow = (name, color) => ({ m: st.own(N[name]), on: new THREE.Color(color), dim: null });
  const lamps = {
    set: glow('part_key_set', '#ffb43a'), inertia: glow('part_key_inertia', '#ffb43a'), start: glow('part_key_start', '#7cff6a'),
    pol: glow('part_lamp_polarity', '#ff9a1a'),
  };
  const vleds = Object.fromEntries(['1000', '500', '250', '25'].map((v) => [v, glow(`part_led_vrange__${v}`, '#ff2a1a')]));
  const ileds = { 2.5: glow('part_led_irange__25', '#ff2a1a'), 0.5: glow('part_led_irange__05', '#ff2a1a') };
  const setGlow = (g, on, k = 1) => {
    if (!g?.m) return;
    g.m.emissive.copy(on ? g.on : new THREE.Color(0));
    g.m.emissiveIntensity = on ? 2.6 * k : 0;
    // LED・ランプは、消えているときは暗く沈んだ色に（キーは元の色のまま）
    if (g.dim) g.m.color.copy(on ? g.on : g.dim);
  };
  for (const g of [lamps.pol, ...Object.values(vleds), ...Object.values(ileds)]) if (g?.m) g.dim = new THREE.Color('#2a0806');

  const needles = { v: N.part_meter_voltage__needle, i: N.part_meter_current__needle, p: N.part_meter_phase__needle };
  const knobs = { v: N.part_knob_voltage, i: N.part_knob_current, p: N.part_knob_phase };
  const cur = { v: 0, i: 0, p: 0.5 };
  const nd = { v: SIM.makeNeedle(0), i: SIM.makeNeedle(0), p: SIM.makeNeedle(0.5) };   // 可動コイル形の針の動き
  const digital = host.querySelector('.stage-digital');
  const swLine = host.querySelector('.stage-switches');

  st.update = (dt) => {
    const S = SIM.S, t = S.tester, mv = SIM.meterValues();
    // 針（少し遅れて追いかけ、少し行き過ぎて止まる）
    const target = { v: mv.V / mv.vFull, i: mv.I / mv.iFull, p: 0.5 - mv.P / 380 };
    for (const k of ['v', 'i', 'p']) {
      cur[k] = Math.min(1.04, Math.max(-0.03, nd[k].step(target[k], dt)));
      // 回転は 3 軸とも決める（Blender で回して書き出した分が、読み込んだ回転の x・z に残るため）
      if (needles[k]) needles[k].rotation.set(0, -(cur[k] - 0.5) * 2 * METER_SWING * DEG, 0);
    }
    if (knobs.v) knobs.v.rotation.set(0, (KNOB_ZERO - t.v * SIM.KNOB_ANGLE) * DEG, 0);
    if (knobs.i) knobs.i.rotation.set(0, (KNOB_ZERO - t.i * SIM.KNOB_ANGLE) * DEG, 0);
    if (knobs.p) knobs.p.rotation.set(0, (t.p * SIM.KNOB_ANGLE / 2) * DEG, 0);   // 反時計方向＝進み
    const tilt = (n, a) => { if (N[n]) N[n].rotation.set((a ? -TOGGLE_TILT : TOGGLE_TILT) * DEG, 0, 0); };
    tilt('part_switch_contact', t.contact === 'a');
    tilt('part_switch_check', t.check === 'a');
    tilt('part_switch_source', t.src === 'a');
    if (N.part_switch_power) N.part_switch_power.rotation.set((t.power ? -8 : 8) * DEG, 0, 0);
    if (N.part_breaker_aux) N.part_breaker_aux.rotation.set((t.aux ? -10 : 10) * DEG, 0, 0);
    // スイッチの状態（3D では小さくて読みにくいので文字でも出す）
    const sw = '電源 ' + (t.power ? 'ON' : 'OFF') + '　｜　接点／電圧：' + (t.contact === 'a' ? '接点' : '電圧')
      + '　｜　動作確認：' + (t.check === 'a' ? 'トリップ' : '接点確認') + '　｜　電源切換：' + (t.src === 'a' ? '商用電源' : '発電機')
      + '　｜　補助電源 ' + (t.aux ? 'ON' : 'OFF');
    if (swLine && swLine.textContent !== sw) swLine.textContent = sw;
    // ランプ（sim.js が付けた 2D 側の状態をそのまま使う）
    const blinkOn = Math.floor(performance.now() / 250) % 2 === 0;
    const lampState = (id) => { const c = document.getElementById(id).classList; return c.contains('blink') ? blinkOn : c.contains('on'); };
    setGlow(lamps.set, lampState('k-set'), 0.6);
    setGlow(lamps.inertia, lampState('k-inertia'), 0.6);
    setGlow(lamps.start, lampState('k-start'), 0.6);
    setGlow(lamps.pol, document.getElementById('lamp-pol').classList.contains('on'));
    for (const [v, g] of Object.entries(vleds)) setGlow(g, mv.on && Number(v) === mv.vFull);
    for (const [v, g] of Object.entries(ileds)) setGlow(g, mv.on && Number(v) === mv.iFull);
    drawLcd();
    digital.hidden = !S.assist;
    if (S.assist) {
      digital.textContent = `電圧 ${mv.V.toFixed(mv.vFull < 100 ? 2 : 1)}V ／ 電流 ${mv.I.toFixed(3)}A ／ 位相 ${
        Math.abs(mv.P) < 0.5 ? '0°' : (mv.P > 0 ? `進み${mv.P.toFixed(0)}°` : `遅れ${(-mv.P).toFixed(0)}°`)}`;
    }
  };

  // 微調整ボタン（3D 表示の下）
  host.querySelectorAll('[data-nudge]').forEach((b) => {
    const [key, dir] = b.dataset.nudge.split(':');
    let timer = null;
    const once = () => SIM.nudge(key, Number(dir));
    b.addEventListener('pointerdown', () => { once(); timer = setInterval(once, 80); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => clearInterval(timer)));
  });

  // ---- つないだコード：結線（SIM.S.wiring）どおりに、コネクタにプラグとケーブルを出す ----
  const plugG = new THREE.Group();
  st.root.add(plugG);
  st.root.updateMatrixWorld(true);
  const pmat = {};
  const pm = (c) => (pmat[c] ??= new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }));
  const PLUGS = [   // [結線のキー, つないだと見る条件, コネクタ, 帯の色, ケーブルの向き]
    ['volt', (w) => w.volt !== 'none', 'port_voltage', '#d32f2f'],
    ['cur', (w) => w.cur !== 'none', 'port_current', '#2e9e44'],
    ['trip', (w) => w.trip !== 'none', 'port_trip', '#f2c200'],
    ['aux', (w) => w.aux !== 'none', 'port_aux', '#dddddd'],
    ['ac', (w) => w.supply !== 'none', 'port_ac_input', '#1c1c1c'],
    ['earth', (w) => w.earth === 'yes', 'port_ground', '#2f8f46'],
  ];
  let plugKey = '';
  const buildPlugs = () => {
    const w = SIM.S.wiring;
    const on = PLUGS.filter(([, f]) => f(w));
    const key = on.map((x) => x[0]).join(',');
    if (key === plugKey) return;
    plugKey = key;
    plugG.children.slice().forEach((c) => { c.geometry?.dispose(); plugG.remove(c); });
    for (const [k, , port, band] of on) {
      const o = N[port]; if (!o) continue;
      const p = st.root.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
      const add = (geo, col, y) => { const m = new THREE.Mesh(geo, pm(col)); m.position.set(p.x, p.y + y, p.z); plugG.add(m); return m; };
      if (k === 'earth') {   // 接地端子：ワニ口と緑の線
        add(new THREE.CylinderGeometry(0.003, 0.003, 0.012, 10), '#b9bec4', 0.006);
      } else {
        add(new THREE.CylinderGeometry(0.0105, 0.0105, 0.03, 18), '#3a3f45', 0.015);
        add(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 18), band, 0.026);
      }
      // ケーブル：上へ出て、奥（制御装置のほう）へ
      const r = k === 'earth' ? 0.0022 : 0.0035;
      const pts = [V0(p.x, p.y + 0.03, p.z), V0(p.x, p.y + 0.07, p.z - 0.01), V0(p.x + 0.01, p.y + 0.09, p.z - 0.08), V0(p.x + 0.02, p.y + 0.05, p.z - 0.25)];
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, r, 8, false), pm(k === 'earth' ? '#2f8f46' : k === 'ac' ? '#1c1c1c' : '#2d3238'));
      plugG.add(m);
    }
  };
  const upd0 = st.update;
  st.update = (dt) => { upd0(dt); buildPlugs(); };
  return st;
}

// -------------------------------------------------------------
// DGCL-R3-J
// -------------------------------------------------------------
async function setupSog(host) {
  let doorOpen = true;
  const view = {
    dir: [-0.3, 0.3, 1.0], dist: 1.25, aspect: 0.95, targetOffset: [0.04, 0.0, 0],
    maxPolar: Math.PI * 0.75,
    actions: {
      part_tap_io: () => SIM.sogCycle('io'), part_tap_vo: () => SIM.sogCycle('vo'),
      part_tap_time: () => SIM.sogCycle('time'), part_phase_switch: () => SIM.sogCycle('phase'),
      part_test_dgr: () => SIM.sogTest('gr'), part_test_so: () => SIM.sogTest('so'),
      part_flag_reset: (o) => SIM.sogResetFlags(o?.name?.endsWith('__so') ? 'so' : 'gr'),
      part_selfcheck_switch: () => SIM.say('自己診断スイッチ：自己診断を任意に動かします（このシミュレータでは結果は常に正常）。'),
      part_door: () => { doorOpen = !doorOpen; },
    },
  };
  const st = await makeStage(host, MODELS + 'dgcl-r3-j/dgcl-r3-j.glb', MODELS + 'dgcl-r3-j/dgcl-r3-j.json', view);
  const N = st.nodes;
  // 「継電器だけ大きく」：画面いっぱいに出して、操作面と端子台が正面から見えるようにする
  const fullBtn = document.createElement('button');
  fullBtn.type = 'button'; fullBtn.className = 'stage-full-btn'; fullBtn.textContent = '⛶ 継電器だけ大きく';
  host.querySelector('.stage-canvas').append(fullBtn);
  const box0 = new THREE.Box3().setFromObject(N.part_control_unit__panel ?? st.root);
  const pc = box0.getCenter(new THREE.Vector3());
  const setFull = (on) => {
    document.body.classList.toggle('sog-full', on);
    host.classList.toggle('stage-full', on);
    fullBtn.textContent = on ? '✕ もとの大きさに戻す' : '⛶ 継電器だけ大きく';
    requestAnimationFrame(() => {
      st.resize();
      if (on) {
        // 操作面（幅約0.14m）と端子台の下の線まで（高さ約0.26m）が入る距離にする
        const fov = st.camera.fov * Math.PI / 180, asp = st.camera.aspect;
        const halfH = 0.14, halfW = 0.09;
        const d = Math.max(halfH / Math.tan(fov / 2), halfW / (Math.tan(fov / 2) * asp)) * 1.02;
        const tgt = V0(pc.x, pc.y - 0.03, pc.z);
        st.lookAt(V0(tgt.x, tgt.y + 0.01, tgt.z + d), tgt);
      } else st.lookAt(st.home.pos, st.home.target);
    });
  };
  fullBtn.addEventListener('click', () => setFull(!document.body.classList.contains('sog-full')));
  if (new URLSearchParams(location.search).has('full')) setTimeout(() => setFull(true), 300);
  const led = (n) => ({ m: st.own(N[n]), on: new THREE.Color('#ff3a22'), dim: new THREE.Color('#2a0806') });
  const leds = { power: led('part_led_power'), diag: led('part_led_diag') };
  const flags = { gr: st.own(N.part_flag_dgr), so: st.own(N.part_flag_so) };
  const flagOff = new THREE.Color('#2b2b2b'), flagOn = new THREE.Color('#f08a1c');
  const sw0 = N.part_phase_switch?.position.clone();
  let doorAng = 115;

  // ---- 端子台の線とワニ口クリップ（SIM.terminalView() の状態どおりに作り直す） ----
  const wireG = new THREE.Group();
  st.root.add(wireG);
  st.root.updateMatrixWorld(true);
  const tpos = {};   // 端子のねじの位置（モデルの座標）
  for (const t of TERMINALS) {
    const o = N['part_terminal_block__' + t];
    if (o) tpos[t] = st.root.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
  }
  const BOTTOM = 0.012;   // 箱の底（線の出口）の高さ
  let lastKey = '';
  const buildWires = () => {
    const tv = SIM.terminalView();
    const key = JSON.stringify(tv);
    if (key === lastKey) return;
    lastKey = key;
    drawTerminal(THREE, wireG, tpos, tv, { bottom: BOTTOM });
  };
  buildWires();

  st.update = (dt) => {
    const d = SIM.def(), t = SIM.taps(), R = SIM.S.relay;
    const lamps = SIM.sogLamps();
    const blinkOn = Math.floor(performance.now() / 400) % 2 === 0;
    const set = (g, on) => { if (g.m) { g.m.emissive.copy(on ? g.on : new THREE.Color(0)); g.m.emissiveIntensity = on ? 3 : 0; g.m.color.copy(on ? g.on : g.dim); } };
    set(leds.power, lamps.power);
    set(leds.diag, lamps.diag === 'blink' ? blinkOn : !!lamps.diag);
    for (const k of ['gr', 'so']) if (flags[k]) { flags[k].color.copy(R.flags[k] ? flagOn : flagOff); flags[k].emissive.copy(R.flags[k] ? flagOn : flagOff).multiplyScalar(R.flags[k] ? 0.25 : 0); }
    const tapRot = (n, list, v) => { const i = list.indexOf(v); if (N[n] && i >= 0) N[n].rotation.set(0, -(TAP_ANGLES[i] + 90) * DEG, 0); };
    tapRot('part_tap_io', d.ioTaps, t.io);
    tapRot('part_tap_vo', d.voTaps, t.vo);
    tapRot('part_tap_time', d.timeTaps, t.time);
    if (sw0 && N.part_phase_switch) N.part_phase_switch.position.set(sw0.x, sw0.y, sw0.z + (t.phase === 'lag60' ? 0.006 : 0));
    const goal = doorOpen ? 115 : 0;
    doorAng += (goal - doorAng) * Math.min(1, dt * 6);
    if (N.part_door) N.part_door.rotation.set(0, doorAng * DEG, 0);
    buildWires();
  };
  return st;
}

// -------------------------------------------------------------
// 開閉器（PAS）
// -------------------------------------------------------------
const HANDLE_IN = 28, POINTER = 35;   // tools/build_pas_cld.py と同じ角度（度）
async function setupPas(host) {
  const view = {
    dir: [-0.42, -0.18, 1.0], dist: 1.45, aspect: 0.95, targetOffset: [0, 0.0, 0],
    maxPolar: Math.PI * 0.95,
    actions: { part_rope_close: () => SIM.pasRope('close'), part_rope_open: () => SIM.pasRope('open') },
    extraParts: {
      part_rope_close: { name: '操作ひも「入」（赤い握り）', description: '引くと開閉器が入る。トリップしたあとは、先に「切」のひもでリセットしないと入らない（取扱説明書 p.22）。' },
      part_rope_open: { name: '操作ひも「切」（緑の握り）', description: '引くと開閉器が切れる。トリップしたあとは、最後までしっかり引いてリセットする（ハンドルが「切」の位置になる）。' },
    },
  };
  const st = await makeStage(host, MODELS + 'pas-cld/pas-cld.glb', MODELS + 'pas-cld/pas-cld.json', view);
  const N = st.nodes;
  st.scene.background = new THREE.Color('#9fb7cc');   // 空

  // 操作ひも（ハンドルの両端の環から真下へ。下に握り）
  const GRIP_Y = -0.42;
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#f1efe6', roughness: 0.9 });
  const ropes = {};
  for (const [nm, col] of [['close', '#d8322b'], ['open', '#2e9d4e']]) {
    const g = new THREE.Group(); g.name = 'part_rope_' + nm;
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 8), ropeMat);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.09, 16), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }));
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.09), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.userData.hitbox = true;
    g.add(rope, grip, hit);
    st.root.add(g);
    ropes[nm] = { rope, grip, hit, ring: N['part_operating_handle__rope_' + nm], pull: 0 };
  }
  // 指針を写す小さいカメラ（背面）
  const ptr = N.part_position_indicator;
  const inset = new THREE.PerspectiveCamera(30, 1.5, 0.01, 10);
  const handle = N.part_operating_handle;
  const pas = SIM.S.pas;
  let hAng = HANDLE_IN, pAng = POINTER, shake = 0;
  let prev = { closed: pas.closed, needReset: pas.needReset };
  const wp = new THREE.Vector3();

  st.update = (dt) => {
    const P = SIM.S.pas;
    // 状態の変化：トリップでは指針だけが「切」へ。ハンドルは「入」の位置のまま（ハンドル自由引外し）
    if (prev.closed && !P.closed && P.needReset) shake = 0.35;
    if (prev.closed !== P.closed && !P.closed && !P.needReset) ropes.open.pull = 1;
    if (!prev.closed && P.closed) ropes.close.pull = 1;
    if (!P.closed && prev.needReset && !P.needReset) ropes.open.pull = 1;
    prev = { closed: P.closed, needReset: P.needReset };
    const hGoal = (P.closed || P.needReset) ? HANDLE_IN : -HANDLE_IN;
    const pGoal = P.closed ? POINTER : -POINTER;
    hAng += (hGoal - hAng) * Math.min(1, dt * (hGoal > hAng ? 22 : 7));   // 入はばねで速く、リセットはゆっくり
    pAng += (pGoal - pAng) * Math.min(1, dt * 30);
    // Blender の Y 軸まわり ＝ glTF の -Z 軸まわり
    if (handle) handle.rotation.set(0, 0, -hAng * DEG);
    if (ptr) ptr.rotation.set(0, 0, -pAng * DEG);   // 背面から見て左（入）・右（切）。向きは画面で確かめた
    shake = Math.max(0, shake - dt);
    st.root.position.set(shake > 0 ? (Math.random() - 0.5) * 0.006 * shake / 0.35 : 0, shake > 0 ? (Math.random() - 0.5) * 0.004 : 0, 0);
    // ひもは環から真下へ。引いたときは握りが少し下がる
    for (const r of Object.values(ropes)) {
      if (!r.ring) continue;
      r.ring.getWorldPosition(wp); st.root.worldToLocal(wp);
      r.pull = Math.max(0, r.pull - dt * 2.5);
      const gy = GRIP_Y - 0.05 * Math.sin(Math.min(1, r.pull) * Math.PI);
      const len = wp.y - gy;
      r.rope.scale.set(1, len, 1);
      r.rope.position.set(wp.x, gy + len / 2, wp.z);
      r.grip.position.set(wp.x, gy - 0.045, wp.z);
      r.hit.position.copy(r.grip.position);
    }
  };
  st.render = () => {
    const r = st.renderer, size = r.getSize(new THREE.Vector2());
    r.setScissorTest(false);
    r.setViewport(0, 0, size.x, size.y);
    r.render(st.scene, st.camera);
    if (!ptr) return;
    // 右上に、背面の指針を写す
    const w = Math.round(size.x * 0.36), h = Math.round(w * 0.7), x = size.x - w - 6, y = size.y - h - 44;   // 「視点」ボタンの下
    ptr.parent.getWorldPosition(wp);
    const c = ptr.getWorldPosition(new THREE.Vector3());
    inset.aspect = w / h; inset.updateProjectionMatrix();
    inset.position.set(c.x, c.y + 0.03, c.z - 0.42);
    inset.lookAt(c.x, c.y + 0.035, c.z);
    r.setScissorTest(true);
    r.setScissor(x - 2, y - 2, w + 4, h + 4); r.setViewport(x - 2, y - 2, w + 4, h + 4);
    r.setClearColor('#ffffff'); r.clear();
    r.setScissor(x, y, w, h); r.setViewport(x, y, w, h);
    r.setClearColor('#2b3036'); r.clear();
    const bg = st.scene.background; st.scene.background = null;
    r.render(st.scene, inset);
    st.scene.background = bg;
    r.setScissorTest(false);
  };
  st.kind = 'pas';
  return st;
}

// -------------------------------------------------------------
// 起動
// -------------------------------------------------------------
const stages = [];
window.SIM3D = { stages, THREE };   // 確認用
const tHost = document.getElementById('t3d');
const sHost = document.getElementById('s3d');
const pHost = document.getElementById('p3d');
const toggleBtn = document.getElementById('view-toggle');

function setMode(mode) {
  if (SIM.EMBED) mode = '3d';   // ゲームの中はいつも 3D（保存もしない）
  document.body.classList.toggle('mode3d', mode === '3d');
  toggleBtn.textContent = mode === '3d' ? '平面の表示にする' : '3D の表示にする';
  if (!SIM.EMBED) localStorage.setItem('rdf2a-view', mode);
}

(async () => {
  try {
    if (location.protocol === 'file:') throw new Error('file');
    if (SIM.ROLE !== 'relay') stages.push(await setupTester(tHost));   // スマホ（継電器側）では試験器を出さない
    if (!SIM.EMBED) {   // ゲームの中では、制御装置と開閉器はゲームの3Dで見せる
      stages.push(await setupSog(sHost));
      stages.push(await setupPas(pHost));
    }
    toggleBtn.hidden = false;
    document.body.dataset.v3d = 'ok';
    toggleBtn.addEventListener('click', () => setMode(document.body.classList.contains('mode3d') ? '2d' : '3d'));
    setMode(localStorage.getItem('rdf2a-view') ?? '3d');
  } catch (e) {
    console.warn('3D 表示を使わずに続けます:', e);
    document.body.dataset.v3d = 'fail';
    document.body.classList.remove('mode3d');
    const note = document.getElementById('view-note');
    if (note) {
      note.hidden = false;
      note.textContent = location.protocol === 'file:'
        ? '3D の表示は、GitHub Pages など Web サーバー経由で開いたときに出ます（ファイルを直接開いたときは平面の表示）。'
        : '3D のモデルを読み込めなかったので、平面の表示で続けます。';
    }
    return;
  }
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const is3d = document.body.classList.contains('mode3d');
    for (const st of stages) {
      if (!is3d || st.host.offsetParent === null) continue;   // 見えていないときは描かない
      // SOG は DGCL-R3-J のときだけ
      if (st.host === sHost && SIM.S.relayId !== 'es-dgcl-r3') continue;
      st.update(dt);
      st.controls.update();
      if (st.render) st.render(); else st.renderer.render(st.scene, st.camera);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
})();
