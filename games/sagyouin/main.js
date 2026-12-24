// 作業員さんを3Dで歩かせる・走らせる
// 操作：WASD / 矢印キーで移動、Shift で走る、Space でジャンプ、B でバンザイ、1〜8 でキャラ切替
// スマホ：左下のスティックで移動（大きく倒すと走る）、右下のボタン

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWorker, CHARACTERS } from './character.js';
import { createQuest } from './quest.js';
import { createRig } from './rig.js';
import { createBootsArea } from './boots-area.js';
import { createBootsQuest } from './boots-quest.js';

const WALK = 1.6;    // 歩く速さ [m/s]
const RUN = 4.8;     // 走る速さ [m/s]
const GRAVITY = 14;
const JUMP_V = 4.6;
const WORLD = 28;    // 歩ける範囲（±m）
const BODY_R = 0.32; // 当たり判定の半径

// ---------- 基本 ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe3ff);
scene.fog = new THREE.Fog(0xbfe3ff, 30, 70);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
camera.position.set(0, 3.2, 6.5);

const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.enableDamping = true;
controls.minDistance = 2.5;
controls.maxDistance = 18;
controls.maxPolarAngle = Math.PI * 0.49;
controls.target.set(0, 1, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(8, 14, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -14; sc.right = sc.top = 14; sc.near = 1; sc.far = 50;
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// ---------- 地面と小物 ----------
const obstacles = []; // {minX,maxX,minZ,maxZ}
function addBox(w, h, d, x, z, color, { y = 0, solid = true, ry = 0 } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y + h / 2, z);
  m.rotation.y = ry;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  if (solid) obstacles.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return m;
}

// 芝生（少しまだらにする）
{
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#8cc56b'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = Math.random() < 0.5 ? '#7fb85f' : '#9bd27a';
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 3);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(30, 30);
  tex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshLambertMaterial({ map: tex }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
}
// コンクリートの基礎と通路
addBox(7, 0.05, 5, -6, -6, 0xcfcfc8, { solid: false });
addBox(2.2, 0.03, 18, 0, 3, 0xd9d6cc, { solid: false });

// キュービクル（PF・S形の高圧受電設備）は rig.js で models/cubicle と models/lbs-pf を置く
const CUB_AT = { x: -6, y: 0.05, z: -6.3 };
// フェンス
{
  const mat = new THREE.MeshLambertMaterial({ color: 0x7a8a7a });
  const fenceLines = [[-9.4, -8.4, -2.6, -8.4], [-9.4, -8.4, -9.4, -3.6], [-2.6, -8.4, -2.6, -3.6], [-9.4, -3.6, -7.2, -3.6], [-4.8, -3.6, -2.6, -3.6]];
  for (const [x1, z1, x2, z2] of fenceLines) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const w = Math.abs(x2 - x1) > 0.01 ? len : 0.05, d = Math.abs(z2 - z1) > 0.01 ? len : 0.05;
    addBox(w, 1.5, d, (x1 + x2) / 2, (z1 + z2) / 2, 0x9fb0a0).material = new THREE.MeshLambertMaterial({ color: 0x9fb0a0, transparent: true, opacity: 0.45 });
    for (let t = 0; t <= 1.0001; t += 1 / Math.max(1, Math.round(len / 1.2))) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 8), mat);
      post.position.set(x1 + (x2 - x1) * t, 0.8, z1 + (z2 - z1) * t);
      post.castShadow = true;
      scene.add(post);
    }
  }
}
// ---------- 作業する場所（機器の3Dモデルとシミュレータ） ----------
// models/ の .glb は実寸（1単位＝1m、正面が +Z）。底面を台の上に、正面を作業員側に向けて置く。
const gltfLoader = new GLTFLoader();
function placeModel(url, { x, y, z, ry = 0, fallback }) {
  return new Promise((resolve) => gltfLoader.load(url, (gltf) => {
    const m = gltf.scene;
    m.rotation.y = ry;
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // 底面の中心を (x, y, z) に合わせる
    const box = new THREE.Box3().setFromObject(m);
    const c = box.getCenter(new THREE.Vector3());
    m.position.set(x - c.x, y - box.min.y, z - c.z);
    scene.add(m);
    resolve(m);
  }, undefined, () => { if (fallback) scene.add(fallback()); resolve(null); }));
}
const fallbackBox = (w, h, d, x, y, z, color) => () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y + h / 2, z);
  return m;
};
// 作業台（折りたたみ机）
function table(x, z, w = 1.2, d = 0.6, h = 0.72, color = 0xe9e4d8) {
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), new THREE.MeshLambertMaterial({ color }));
  top.position.set(x, h - 0.02, z);
  top.castShadow = top.receiveShadow = true;
  scene.add(top);
  const legMat = new THREE.MeshLambertMaterial({ color: 0x8a8f96 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, h - 0.04, 8), legMat);
    leg.position.set(x + sx * (w / 2 - 0.06), (h - 0.04) / 2, z + sz * (d / 2 - 0.06));
    leg.castShadow = true;
    scene.add(leg);
  }
  obstacles.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return h;
}

// 電柱：上に方向性PAS（VT内蔵）、下にSOG制御装置。横の作業台にRDF-2A
const POLE = { x: 4, z: -7 };
{
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 11, 16), new THREE.MeshLambertMaterial({ color: 0xb8b4aa }));
  pole.position.set(POLE.x, 5.5, POLE.z);
  pole.castShadow = true;
  scene.add(pole);
  obstacles.push({ minX: POLE.x - 0.25, maxX: POLE.x + 0.25, minZ: POLE.z - 0.25, maxZ: POLE.z + 0.25 });
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.1), new THREE.MeshLambertMaterial({ color: 0x777777 }));
  arm.position.set(POLE.x, 10.3, POLE.z);
  scene.add(arm);
  placeModel('../../models/pas-cld/pas-cld.glb', { x: POLE.x, y: 7.4, z: POLE.z + 0.45,
    fallback: fallbackBox(0.56, 0.36, 0.34, POLE.x, 7.4, POLE.z + 0.45, 0x8d9499) }).then((m) => m && rig.attachPas(m));
  // 制御装置の取付板と本体（胸の高さ）
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.6, 0.03), new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }));
  plate.position.set(POLE.x, 1.45, POLE.z + 0.22);
  scene.add(plate);
  placeModel('../../models/dgcl-r3-j/dgcl-r3-j.glb', { x: POLE.x, y: 1.15, z: POLE.z + 0.36,
    fallback: fallbackBox(0.3, 0.4, 0.2, POLE.x, 1.15, POLE.z + 0.36, 0xd8d8d0) }).then((m) => {
    if (!m) return;
    rig.attachDgcl(m);
    rig.setTerminal(DEFAULT_TERMINAL);   // ふだん（受電中）の端子台：既設の線がつながっている
  });
  // 足場ボルト（地上 1.8m から上。昇る側の左右に互い違い）
  {
    const boltMat = new THREE.MeshLambertMaterial({ color: 0x8f969c });
    const away = Math.atan2(-0.5, 0.1);   // 電柱から昇る人の側へ向かう角度（rig.CLIMB と合わせる）
    for (let i = 0, y = 1.8; y < 7.0; i++, y += 0.45) {
      const a = away + (i % 2 ? 1 : -1) * 1.15;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 6), boltMat);
      const r = 0.2 - 0.06 * (y / 11) + 0.1;
      bolt.position.set(POLE.x + Math.sin(a) * r, y, POLE.z + Math.cos(a) * r);
      bolt.rotation.set(Math.PI / 2, a, 0, 'YXZ');
      bolt.castShadow = true;
      scene.add(bolt);
    }
  }
  // 制御線（電柱に沿って下りてくる）
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 5.6, 6), new THREE.MeshLambertMaterial({ color: 0x222222 }));
  cable.position.set(POLE.x + 0.12, 4.4, POLE.z + 0.2);
  scene.add(cable);
  // 作業台とRDF-2A
  const h = table(POLE.x + 1.1, POLE.z + 0.9, 1.0, 0.6);
  placeModel('../../models/rdf-2a/rdf-2a.glb', { x: POLE.x + 1.1, y: h, z: POLE.z + 0.9,
    fallback: fallbackBox(0.45, 0.2, 0.32, POLE.x + 1.1, h, POLE.z + 0.9, 0x6a737d) }).then((m) => m && rig.attachTester(m));
}
const TABLE = { x: POLE.x + 1.1, z: POLE.z + 0.9 };
// 既設の線の色（simulators/rdf-2a/sim.js の TERM_WIRE と同じ）
const DEFAULT_TERMINAL = {
  wires: { Z1: '#d32f2f', Z2: '#222222', Y1: '#ef7d1a', T: '#9a9a9a', P1: '#222222', P2: '#f4f4f4', Va: '#f2d000', Vb: '#2b63d0', Vc: '#2e9e44', Kt: '#8a4b20', Lt: '#f4f4f4' },
  off: [], tape: [], clips: [],
};
// 機器の3Dと作業の動き（キュービクル・PF付LBS・短絡接地器具・PASのひも・試験コード）
const rig = createRig({ scene, loader: gltfLoader, obstacles, getPlayer: () => player, CUB_AT, POLE, TABLE });
rig.buildTableProps();
// 事務所の前の机：2558A
const DESK = { x: 11.5, z: -8.4 };
{
  const h = table(DESK.x, DESK.z, 1.4, 0.7, 0.72, 0xd9c7a3);
  placeModel('../../models/2558a/2558a.glb', { x: DESK.x, y: h, z: DESK.z,
    fallback: fallbackBox(0.43, 0.15, 0.4, DESK.x, h, DESK.z, 0x9aa3ad) });
}

// 絶縁用ゴム長靴の耐電圧試験の作業場所（マルチリレーテスタ・耐圧トランス・試験用水槽）
const BOOTS_AT = { x: 11.5, z: 1.2 };
const bootsArea = createBootsArea({ scene, renderer, obstacles, at: BOOTS_AT });

// 作業場所の一覧：ここに近づくと「作業する」が出る
const SPOTS = [
  {
    id: 'dgr', name: 'DGR（地絡方向継電器）試験', sub: 'RDF-2A × DGCL-R3-J',
    stand: new THREE.Vector3(POLE.x + 0.75, 0, POLE.z + 1.55), lookAt: new THREE.Vector3(POLE.x + 0.6, 0, POLE.z + 0.4),
    url: '../../simulators/rdf-2a/index.html', helmet: true,
  },
  {
    id: 'meter', name: '計器の誤差試験', sub: '2558A 交流標準電圧電流発生器',
    stand: new THREE.Vector3(DESK.x, 0, DESK.z + 0.85), lookAt: new THREE.Vector3(DESK.x, 0, DESK.z),
    url: '../../simulators/2558a/index.html', helmet: false,
  },
  bootsArea.spot,
];
// 地面に作業場所の印（黄色い丸）
for (const sp of SPOTS) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.4, 32), new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.85 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(sp.stand.x, 0.02, sp.stand.z);
  scene.add(ring);
  sp.ring = ring;
}

// カラーコーン
function cone(x, z) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.6, 16), new THREE.MeshLambertMaterial({ color: 0xff5a1f }));
  body.position.y = 0.34;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 0.12, 16), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  stripe.position.y = 0.4;
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.4), new THREE.MeshLambertMaterial({ color: 0x333333 }));
  base.position.y = 0.025;
  g.add(body, stripe, base);
  g.traverse((o) => { o.castShadow = true; });
  g.position.set(x, 0, z);
  scene.add(g);
  obstacles.push({ minX: x - 0.2, maxX: x + 0.2, minZ: z - 0.2, maxZ: z + 0.2 });
}
[[2, 2], [2, 4], [2, 6], [-2, 2], [-2, 4], [-2, 6], [6, 3], [7, 4.5]].forEach(([x, z]) => cone(x, z));
// 木
function tree(x, z, s = 1) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 1.4 * s, 8), new THREE.MeshLambertMaterial({ color: 0x8a5a3b }));
  trunk.position.set(x, 0.7 * s, z);
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.9 * s, 14, 10), new THREE.MeshLambertMaterial({ color: 0x4f9b4a }));
  leaf.position.set(x, 1.9 * s, z);
  trunk.castShadow = leaf.castShadow = true;
  scene.add(trunk, leaf);
  obstacles.push({ minX: x - 0.2 * s, maxX: x + 0.2 * s, minZ: z - 0.2 * s, maxZ: z + 0.2 * s });
}
[[10, -4, 1.2], [12, 6, 1], [-12, 4, 1.3], [-10, 10, 1], [8, 12, 1.1], [-14, -10, 1.2], [14, -12, 1]].forEach((t) => tree(...t));
// 事務所の建物
{
  const b = addBox(6, 3, 4, 9, -12, 0xf2efe6);
  const roof = addBox(6.4, 0.2, 4.4, 9, -12, 0x6d7f95, { y: 3, solid: false });
  void roof;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2), new THREE.MeshLambertMaterial({ color: 0x8aa0b8 }));
  door.position.set(-1, -0.5, 2.01);
  b.add(door);
  for (const wx of [0.8, 2.0]) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.7), new THREE.MeshLambertMaterial({ color: 0xbfe0ff }));
    win.position.set(wx, 0.3, 2.01);
    b.add(win);
  }
}
// 段差（ジャンプして乗れる台）
const platforms = [];
function platform(w, h, d, x, z, color) {
  const m = addBox(w, h, d, x, z, color, { solid: false });
  platforms.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: h });
  return m;
}
platform(2, 0.4, 2, -5, 5, 0xc8b28a);
platform(1.6, 0.8, 1.6, -7.2, 6.4, 0xb89e72);
platform(1.2, 1.2, 1.2, -8.8, 8, 0xa88c5f);

function groundHeight(x, z) {
  let h = 0;
  for (const p of platforms) {
    if (x > p.minX - 0.1 && x < p.maxX + 0.1 && z > p.minZ - 0.1 && z < p.maxZ + 0.1) h = Math.max(h, p.top);
  }
  return h;
}

// ---------- キャラクター ----------
let bootsGuard = null, bootsLive = false;   // 長靴の試験の見張りの人・高圧が出ているか
const workers = CHARACTERS.map((def, i) => {
  const w = createWorker(def);
  const a = (i / CHARACTERS.length) * Math.PI * 2;
  w.root.position.set(Math.cos(a) * 4 + 1, 0, Math.sin(a) * 4 + 2);
  w.root.rotation.y = Math.random() * Math.PI * 2;
  w.vel = new THREE.Vector3();
  w.vy = 0;
  w.grounded = true;
  w.ai = { target: null, wait: Math.random() * 3 };
  scene.add(w.root);
  return w;
});
let player = workers[0];
player.root.position.set(0, 0, 3);
player.root.rotation.y = Math.PI;

// ---------- 入力 ----------
let working = null;      // 作業中の場所（SPOTS の1件）
let nearSpot = null;     // 近くにある作業場所
const keys = new Set();
let runLock = true;  // はじめから走る（Shift を押している間は歩く）
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (e.code === 'KeyE') { if (quest.active && !working) quest.press(); else toggleWork(); }
  if (e.code === 'Escape' && !(working && working.quest)) stopWork();
  if (working) return;
  if (e.code === 'KeyB') player.banzai();
  if (e.code === 'KeyM') allBanzai();
  if (e.code === 'Space') { e.preventDefault(); jump(); }
  if (e.code === 'KeyR') { runLock = !runLock; updateRunBtn(); }
  if (/^Digit[1-8]$/.test(e.code)) selectWorker(Number(e.code.slice(5)) - 1);
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

function jump() {
  if (player.grounded) { player.vy = JUMP_V; player.grounded = false; }
}
function allBanzai() {
  workers.forEach((w, i) => setTimeout(() => w.banzai(), i * 60));
}

// スマホ用スティック
const stick = { x: 0, y: 0, active: false, id: null };
{
  const base = document.getElementById('stick');
  const knob = document.getElementById('knob');
  const R = 50;
  const move = (e) => {
    const r = base.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > R) { dx *= R / len; dy *= R / len; }
    stick.x = dx / R; stick.y = dy / R;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  base.addEventListener('pointerdown', (e) => {
    stick.active = true; stick.id = e.pointerId; base.setPointerCapture(e.pointerId); move(e); e.preventDefault();
  });
  base.addEventListener('pointermove', (e) => { if (stick.active && e.pointerId === stick.id) move(e); });
  const end = (e) => {
    if (e.pointerId !== stick.id) return;
    stick.active = false; stick.x = stick.y = 0; knob.style.transform = '';
  };
  base.addEventListener('pointerup', end);
  base.addEventListener('pointercancel', end);
}
const tapBtn = (id, fn) => document.getElementById(id).addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
tapBtn('btnJump', jump);
tapBtn('btnBanzai', () => player.banzai());
tapBtn('btnAll', allBanzai);
tapBtn('btnRun', () => { runLock = !runLock; updateRunBtn(); });
function updateRunBtn() {
  const b = document.getElementById('btnRun');
  b.classList.toggle('on', runLock);
  b.textContent = runLock ? '走る' : '歩く';
}
updateRunBtn();

// キャラ選択
const charBar = document.getElementById('chars');
CHARACTERS.forEach((def, i) => {
  const b = document.createElement('button');
  b.title = `${i + 1}：${def.name}`;
  b.innerHTML = `<img src="./faces/${def.id}.png" alt="${def.name}"><span>${i + 1}</span>`;
  b.addEventListener('click', () => selectWorker(i));
  charBar.appendChild(b);
});
function selectWorker(i) {
  if (!workers[i]) return;
  if (working && working.quest) { toast('作業中は交代できません'); return; }
  if (player && (player.climb || rig.onPole)) { toast('柱の上にいます。降りてから交代してください'); return; }
  if (working) stopWork();
  player = workers[i];
  player.ai.target = null;
  if (bootsGuard === player) bootsGuard = null;
  [...charBar.children].forEach((b, j) => b.classList.toggle('on', j === i));
  document.getElementById('who').textContent = CHARACTERS[i].name;
}
selectWorker(0);

// ヘルプの開閉（スマホは最初は閉じておく）
if (matchMedia('(pointer: coarse)').matches) document.getElementById('help').classList.add('hide');
document.getElementById('helpBtn').addEventListener('click', () => document.getElementById('help').classList.toggle('hide'));

// ---------- 移動・当たり判定 ----------
function collide(pos) {
  for (const o of obstacles) {
    const cx = Math.max(o.minX, Math.min(pos.x, o.maxX));
    const cz = Math.max(o.minZ, Math.min(pos.z, o.maxZ));
    const dx = pos.x - cx, dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < BODY_R * BODY_R) {
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2), push = BODY_R - d;
        pos.x += (dx / d) * push; pos.z += (dz / d) * push;
      } else {
        pos.x += BODY_R; // 箱の中に入り込んだとき
      }
    }
  }
  pos.x = Math.max(-WORLD, Math.min(WORLD, pos.x));
  pos.z = Math.max(-WORLD, Math.min(WORLD, pos.z));
}
function separateWorkers() {
  for (let i = 0; i < workers.length; i++) {
    for (let j = i + 1; j < workers.length; j++) {
      const a = workers[i].root.position, b = workers[j].root.position;
      if (Math.abs(a.y - b.y) > 1) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = BODY_R * 1.9;
      if (d < min && d > 1e-6) {
        const p = (min - d) / 2, nx = dx / d, nz = dz / d;
        // 操作中のキャラはあまり押されないようにする
        const wa = workers[i] === player ? 0.2 : 1, wb = workers[j] === player ? 0.2 : 1;
        a.x -= nx * p * wa; a.z -= nz * p * wa;
        b.x += nx * p * wb; b.z += nz * p * wb;
      }
    }
  }
}

const tmpF = new THREE.Vector3(), tmpR = new THREE.Vector3(), want = new THREE.Vector3();

function physics(w, dt, wantDir, wantSpeed) {
  // 加減速
  const target = want.copy(wantDir).multiplyScalar(wantSpeed);
  const accel = w.grounded ? 12 : 3;
  w.vel.x += (target.x - w.vel.x) * Math.min(1, accel * dt);
  w.vel.z += (target.z - w.vel.z) * Math.min(1, accel * dt);
  const pos = w.root.position;
  pos.x += w.vel.x * dt;
  pos.z += w.vel.z * dt;
  collide(pos);
  // 向き（進む方向へなめらかに回る）
  const sp = Math.hypot(w.vel.x, w.vel.z);
  if (sp > 0.15) {
    const yaw = Math.atan2(w.vel.x, w.vel.z);
    let d = yaw - w.root.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    w.root.rotation.y += d * Math.min(1, dt * 12);
  }
  // 縦方向
  const gh = groundHeight(pos.x, pos.z);
  w.vy -= GRAVITY * dt;
  pos.y += w.vy * dt;
  if (pos.y <= gh) {
    // 高い段には横から入れない（0.45m以上はジャンプが必要）
    if (gh - pos.y > 0.45 && w.grounded) {
      pos.x -= w.vel.x * dt; pos.z -= w.vel.z * dt;
      pos.y = groundHeight(pos.x, pos.z);
    } else {
      pos.y = gh;
    }
    w.vy = 0;
    w.grounded = true;
  } else if (pos.y - gh > 0.05) {
    w.grounded = false;
  }
  w.update(dt, { speed: sp, grounded: w.grounded, vy: w.vy, work: !!w.working });
}

function controlPlayer(dt) {
  if (player.climb) {
    // 電柱につかまっている（昇柱・降柱・柱上の作業）：位置は rig が決める
    const c = player.climb;
    player.root.position.copy(c.pos);
    let d = Math.atan2(Math.sin(c.yaw - player.root.rotation.y), Math.cos(c.yaw - player.root.rotation.y));
    player.root.rotation.y += d * Math.min(1, dt * 8);
    player.vel.set(0, 0, 0); player.vy = 0; player.grounded = true;
    player.update(dt, { speed: 0, grounded: true, vy: 0, work: !!c.work, climb: c.rate });
    return;
  }
  if (working && working.boots) {
    // 長靴の試験：次の作業の場所まで歩いて行き、着いたら機器のほうを向いて作業する
    const p = player.root.position;
    const to = new THREE.Vector3(working.stand.x - p.x, 0, working.stand.z - p.z);
    const d = to.length();
    if (d > (player.working ? 0.45 : 0.1)) {   // 着いたら少し押されても作業を続ける
      player.working = false;
      physics(player, dt, to.divideScalar(d), d > 0.5 ? WALK : WALK * 0.6);
      return;
    }
    player.working = true;
    const yaw = Math.atan2(working.lookAt.x - p.x, working.lookAt.z - p.z);
    let dy = Math.atan2(Math.sin(yaw - player.root.rotation.y), Math.cos(yaw - player.root.rotation.y));
    player.root.rotation.y += dy * Math.min(1, dt * 8);
    player.vel.set(0, 0, 0);
    physics(player, dt, new THREE.Vector3(), 0);
    return;
  }
  if (working) {
    // 作業中：立ち位置にとどまり、機器のほうを向く
    const p = player.root.position;
    p.x += (working.stand.x - p.x) * Math.min(1, dt * 6);
    p.z += (working.stand.z - p.z) * Math.min(1, dt * 6);
    const yaw = Math.atan2(working.lookAt.x - p.x, working.lookAt.z - p.z);
    let d = Math.atan2(Math.sin(yaw - player.root.rotation.y), Math.cos(yaw - player.root.rotation.y));
    player.root.rotation.y += d * Math.min(1, dt * 8);
    player.vel.set(0, 0, 0);
    physics(player, dt, new THREE.Vector3(), 0);
    return;
  }
  let ix = 0, iz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  let mag = Math.min(1, Math.hypot(ix, iz));
  if (stick.active) { ix = stick.x; iz = -stick.y; mag = Math.min(1, Math.hypot(ix, iz)); }
  // カメラの向きを基準にする
  camera.getWorldDirection(tmpF); tmpF.y = 0; tmpF.normalize();
  tmpR.crossVectors(tmpF, camera.up).normalize();
  const dir = new THREE.Vector3().addScaledVector(tmpF, iz).addScaledVector(tmpR, ix);
  if (dir.lengthSq() > 1e-6) dir.normalize();
  const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const running = (runLock !== shift) || (stick.active && mag > 0.92);
  const speed = mag < 0.05 ? 0 : (running ? RUN : WALK * Math.max(0.5, stick.active ? mag / 0.92 : 1));
  physics(player, dt, dir, speed);
}

// 長靴の試験の間のほかの人の動き：見張りの人はロープの外に立つ。高圧が出ている間は、近くの人は止まって見守る
function faceTo(w, target, dt) {
  const p = w.root.position;
  const yaw = Math.atan2(target.x - p.x, target.z - p.z);
  const d = Math.atan2(Math.sin(yaw - w.root.rotation.y), Math.cos(yaw - w.root.rotation.y));
  w.root.rotation.y += d * Math.min(1, dt * 6);
}
function controlNpc(w, dt) {
  const ai = w.ai;
  const pos = w.root.position;
  let dir = new THREE.Vector3(), speed = 0;
  if (w === bootsGuard) {
    const g = bootsArea.guard;
    const d = Math.hypot(g.stand.x - pos.x, g.stand.z - pos.z);
    const via = bootsArea.routeTo(pos, g.stand);   // 区画の中は通らず、角を回って行く
    dir.set(via.x - pos.x, 0, via.z - pos.z);
    if (d > 0.25) { dir.normalize(); speed = d > 3 ? RUN * 0.8 : WALK; physics(w, dt, dir, speed); bootsArea.pushOut(pos); }
    else { physics(w, dt, new THREE.Vector3(), 0); faceTo(w, g.lookAt, dt); }
    return;
  }
  // ロープの内側には入らない（入っていたら外へ出る）
  if (bootsArea.inArea(pos.x, pos.z) && !(ai.target && !bootsArea.inArea(ai.target.x, ai.target.z))) {
    ai.target = bootsArea.exitPoint(pos); ai.target.y = 0; ai.run = false; ai.stuck = 0;
  }
  if (bootsLive && !ai.target && Math.hypot(pos.x - BOOTS_AT.x, pos.z - BOOTS_AT.z) < 6) {
    physics(w, dt, dir, 0);
    faceTo(w, new THREE.Vector3(BOOTS_AT.x + 1.45, 0, BOOTS_AT.z), dt);
    return;
  }
  if (ai.target) {
    const inNow = bootsArea.inArea(pos.x, pos.z);
    const via = inNow ? ai.target : bootsArea.routeTo(pos, ai.target);   // 区画の中は通らない
    dir.set(via.x - pos.x, 0, via.z - pos.z);
    const d = Math.hypot(ai.target.x - pos.x, ai.target.z - pos.z);
    if (d < 0.4) {
      ai.target = null; ai.wait = 1 + Math.random() * 4;
      if (Math.random() < 0.25) w.banzai();
    } else {
      dir.normalize();
      speed = ai.run ? RUN * 0.8 : WALK * 0.85;
    }
    ai.stuck = (ai.stuck || 0) + dt;
    if (ai.stuck > 8) ai.target = null;
  } else {
    ai.wait -= dt;
    if (ai.wait <= 0) {
      // 近くに目的地をつくる。ときどき操作中のキャラの近くに集まる
      const base = Math.random() < 0.3 ? player.root.position : pos;
      ai.target = new THREE.Vector3(base.x + (Math.random() - 0.5) * 10, 0, base.z + (Math.random() - 0.5) * 10);
      ai.target.x = Math.max(-WORLD + 2, Math.min(WORLD - 2, ai.target.x));
      ai.target.z = Math.max(-WORLD + 2, Math.min(WORLD - 2, ai.target.z));
      if (bootsArea.inArea(ai.target.x, ai.target.z)) ai.target.z = BOOTS_AT.z + 2.4 + Math.random() * 2;
      ai.run = Math.random() < 0.2;
      ai.stuck = 0;
    }
  }
  const wasIn = bootsArea.inArea(pos.x, pos.z);
  physics(w, dt, dir, speed);
  // ロープの区画は、ほかの人には壁（外から入りそうになったら、ロープに沿ってすべる）
  if (!wasIn) bootsArea.pushOut(pos);
}

// ---------- 作業（シミュレータを開く） ----------
const hintBtn = document.getElementById('workHint');
const panel = document.getElementById('workPanel');
const frames = {};       // 場所ごとの iframe（閉じても状態を残す）
let toastTimer = 0;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}
function findNearSpot() {
  const p = player.root.position;
  let best = null, bd = 1.6;
  for (const sp of SPOTS) {
    const d = Math.hypot(sp.stand.x - p.x, sp.stand.z - p.z);
    if (d < bd) { bd = d; best = sp; }
  }
  return best;
}
function toggleWork() { if (working && working.quest) return; if (working) stopWork(); else if (nearSpot) startWork(nearSpot); }
function startWork(sp) {
  if (player.climb || rig.onPole) { toast('柱の上にいます。降りてから作業してください'); return; }
  if (sp.helmet && player.def.hat !== 'helmet') {
    toast('高圧の機器のそばの作業です。保安帽（ヘルメット）の人に交代してください（1〜4）');
    return;
  }
  if (sp.id === 'boots') {   // 長靴の試験は、広場でそのまま行う
    if (quest.active) { toast('かんたん試験の途中です。先に終わらせてください'); return; }
    pickGuard();
    bq.start();
    return;
  }
  working = sp;
  player.working = true;
  player.ai.target = null;
  document.getElementById('workTitle').textContent = `${sp.name}（${sp.sub}）`;
  document.getElementById('workWho').src = `./faces/${player.def.id}.png`;
  for (const [id, f] of Object.entries(frames)) f.hidden = id !== sp.id;
  if (qsim.frame) qsim.frame.hidden = true;
  document.body.classList.remove('qsim');
  if (!frames[sp.id]) {
    const f = document.createElement('iframe');
    f.src = sp.url;
    f.title = sp.name;
    f.allow = 'fullscreen; autoplay';
    // シミュレータの中で Esc を押しても作業をやめられるようにする（同じサイトなので中に手を入れられる）
    f.addEventListener('load', () => {
      try { f.contentWindow.addEventListener('keydown', (e) => { if (e.key === 'Escape') stopWork(); }); } catch { /* 別サイトなら何もしない */ }
    });
    document.getElementById('workBody').appendChild(f);
    frames[sp.id] = f;
  }
  // 作業員さんが作業するのを少し見せてから開く
  setTimeout(() => {
    if (working !== sp) return;
    panel.classList.add('show');
    frames[sp.id].focus();
  }, 700);
  keys.clear();
}
// 長靴の試験を始めたら、近くのもう 1 人を見張りにつける（区画に人を入れない）
function pickGuard() {
  if (bootsGuard && bootsGuard !== player) return;
  let best = null, bd = Infinity;
  for (const w of workers) {
    if (w === player) continue;
    const d = w.root.position.distanceTo(bootsArea.guard.stand);
    if (d < bd) { bd = d; best = w; }
  }
  bootsGuard = best;
  if (best) { best.ai.target = null; toast(`${best.def.name}さんが見張りにつきます。区画に人を入れません`); }
}
function stopWork() {
  if (!working || working.quest) return;
  working = null;
  player.working = false;
  panel.classList.remove('show');
  canvas.focus();
}
hintBtn.addEventListener('click', () => {
  if (quest.active && !working) quest.press();
  else if (working && !working.quest) panel.classList.add('show');
  else toggleWork();
});

// ---------- かんたん試験 ----------
// 作業する場所（立つ位置と、向く先）
const PLACES = {
  CUB: { stand: new THREE.Vector3(CUB_AT.x - 0.2, 0, CUB_AT.z + 1.2), lookAt: new THREE.Vector3(CUB_AT.x - 0.7, 0, CUB_AT.z) }, // キュービクル（受電盤の区画）の前
  POLE: { stand: new THREE.Vector3(POLE.x - 0.75, 0, POLE.z + 0.55), lookAt: new THREE.Vector3(POLE.x, 0, POLE.z) }, // 電柱（PASの操作ひも）
  CTRL: { stand: new THREE.Vector3(POLE.x - 0.4, 0, POLE.z + 0.9), lookAt: new THREE.Vector3(POLE.x, 0, POLE.z + 0.3) },        // 制御装置の前
  TABLE: SPOTS[0],                                                                                    // 試験器の作業台
};
// 試験器シミュレータ（かんたん試験の試験の手順で、試験器だけを上から見る画面にして開く）
const SIM_URL = '../../simulators/rdf-2a/index.html?embed=game&nolesson';
const qsim = {
  frame: null,
  get SIM() { try { return this.frame?.contentWindow?.SIM ?? null; } catch { return null; } },
  get isOpen() { return panel.classList.contains('show') && !!this.frame && !this.frame.hidden; },
  reload() {
    if (!this.frame) {
      const f = document.createElement('iframe');
      f.title = '試験器 RDF-2A';
      f.allow = 'fullscreen; autoplay';
      f.hidden = true;
      document.getElementById('workBody').appendChild(f);
      this.frame = f;
    }
    const f = this.frame;
    return new Promise((resolve) => {
      f.addEventListener('load', () => {
        try { f.contentWindow.addEventListener('keydown', (e) => { if (e.key === 'Escape') panel.classList.remove('show'); }); } catch { /* 何もしない */ }
        resolve();
      }, { once: true });
      f.src = SIM_URL + '&t=' + Date.now();
    });
  },
  open(title) {
    if (!this.frame) return;
    for (const f of Object.values(frames)) f.hidden = true;
    this.frame.hidden = false;
    if (title) document.getElementById('workTitle').textContent = title;
    document.getElementById('workWho').src = `./faces/${player.def.id}.png`;
    document.body.classList.add('qsim');
    panel.classList.add('show');
    this.frame.focus();
  },
  close() {
    document.body.classList.remove('qsim');
    if (this.frame) this.frame.hidden = true;
    if (!working || working.quest) panel.classList.remove('show');
  },
  /** スマホで継電器側を開く QR（シミュレータの「2台以上で使う」） */
  phone() {
    this.open();
    try { this.frame.contentWindow.document.getElementById('link-open').click(); } catch { toast('試験器の画面が開けません'); }
  },
};
const quest = createQuest({
  scene, rig, sim: qsim, places: PLACES, toast, allBanzai, selectWorker,
  getPlayer: () => player,
  hold(place) {
    if (working && !working.quest) stopWork();
    working = { stand: place.stand, lookAt: place.lookAt, quest: true };
    player.working = true;
    player.ai.target = null;
    keys.clear();
  },
  release() {
    if (working && working.quest) { working = null; player.working = false; }
  },
});
// ---------- 長靴の耐電圧試験（広場でそのまま行う） ----------
const bq = createBootsQuest({
  area: bootsArea, at: BOOTS_AT, toast, allBanzai,
  getGuard: () => bootsGuard,
  hold(place) {
    working = { stand: place.stand, lookAt: place.lookAt, quest: true, boots: true };
    player.working = false;   // 新しい場所へは、近くても歩いてきちんと立ち直す
    player.ai.target = null;
    keys.clear();
  },
  release() {
    if (working && working.boots) { working = null; player.working = false; }
  },
  onEnd() { if (!bootsLive) bootsGuard = null; },
  camera, canvas: renderer.domElement,
  playerPos: () => player.root.position,
  hand: () => { const h = player.hands[1]; h.updateWorldMatrix(true, false); return h.getWorldPosition(new THREE.Vector3()); },
});
document.getElementById('questBtn').addEventListener('click', () => {
  if (bq.active) { toast('長靴の試験の途中です。先に終わらせてください'); return; }
  if (!quest.active && (rig.onPole || player.climb)) { toast('柱の上にいます。降りてから始めてください'); return; }
  if (quest.active) { quest.stop(); return; }
  document.getElementById('help').classList.add('hide');
  quest.start();
});

// ---------- SOG制御装置の試験スイッチ（電柱の近くなら、いつでも押せる） ----------
// 試験器シミュレータ（qsim）の中の制御装置を動かし、PAS の開放・動作表示を 3D に映す
const sogBtn = document.getElementById('sogBtn');
const sogPanel = document.getElementById('sogPanel');
const sogStEl = document.getElementById('sogSt');
let sogBusy = false, sogLoading = null, doorLook = false, sogCap = null, sogInspect = null;   // doorLook：扉を開けて中を見ている（パネルを閉じるか歩くと戻る）
const nearPole = () => {
  const p = player.root.position;
  return Math.hypot(p.x - POLE.x, p.z - (POLE.z + 0.4)) < 2.2;
};
function sogEnsure() {
  if (qsim.SIM) return Promise.resolve(qsim.SIM);
  sogLoading = sogLoading || qsim.reload().then(() => { sogLoading = null; return qsim.SIM; });
  return sogLoading;
}
/** シミュレータのループが止まっている（画面を隠した iframe など）ときに、時刻を進めておく */
function sogNudge(S) {
  try {
    if (S.S.pas.openAt === null) return;
    const now = qsim.frame.contentWindow.performance.now() / 1000;
    if (now > S.S.pas.openAt + 0.25) S.step(now);   // ループが動いていれば、その前に開放している
  } catch { /* 何もしない */ }
}
function sogRender() {
  const S = qsim.SIM;
  if (!S) { sogStEl.textContent = '制御装置を準備しています…'; return; }
  const P = S.S.pas, f = S.S.relay.flags, lamp = S.sogLamps();
  sogStEl.innerHTML = `電源表示灯：${lamp.power ? '<span class="on">● 点灯</span>' : '○ 消灯'}<br>`
    + `動作表示：DGR ${f.gr ? '<span class="on">出</span>' : '―'}　SO ${f.so ? '<span class="on">出</span>' : '―'}<br>`
    + `PAS：${P.closed ? '<span class="on">入（赤）</span>' : P.needReset ? '切（トリップ・要リセット）' : '切'}`;
  const busy = sogBusy || (quest.active && document.body.classList.contains('qbusy'));
  const onPole = rig.onPole, free = !quest.active;   // かんたん試験の途中は、扉・試験器・昇柱は試験の手順で
  for (const b of sogPanel.querySelectorAll('button[data-sog]')) {
    const k = b.dataset.sog;
    b.disabled = busy || ((k.startsWith('test') || k.startsWith('reset')) && onPole)   // 柱の上からは制御装置のスイッチに手が届かない
      || (k === 'reset:gr' && !f.gr) || (k === 'reset:so' && !f.so)
      || ((k === 'door' || k === 'tester' || k === 'climb') && (!free || onPole))
      || ((k === 'pole:open' || k === 'pole:close') && !rig.poleTop())   // ハンドルは上まで昇ってから
      || (k === 'pole:open' && !P.closed) || (k === 'pole:close' && P.closed)
      || (k === 'pole:down' && (rig.poleY() ?? 0) > 0.02);
  }
  sogPanel.querySelector('[data-sog="door"]').textContent = rig.ctrlDoorOpen() ? '🚪 扉を閉める' : '🚪 扉を開ける';
  sogPanel.querySelector('[data-sog="climb"]').hidden = onPole;
  document.getElementById('poleOps').hidden = !onPole;
  if (onPole) document.getElementById('poleY').textContent = `足の高さ ${(rig.poleY() ?? 0).toFixed(1)} m${rig.poleTop() ? '（作業位置）' : ''}`;
}
// 昇り降りのボタン（押している間）
let holdDir = 0;
for (const b of sogPanel.querySelectorAll('[data-hold]')) {
  const on = (e) => { e.preventDefault(); holdDir = +b.dataset.hold; b.setPointerCapture?.(e.pointerId); };
  const off = () => { holdDir = 0; };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
}
sogBtn.addEventListener('click', () => { sogPanel.hidden = false; sogBtn.hidden = true; sogEnsure().then(sogRender); sogRender(); });
document.getElementById('sogClose').addEventListener('click', () => { sogPanel.hidden = true; });
sogPanel.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-sog]');
  if (!b || b.disabled || sogBusy) return;
  const [op, k] = b.dataset.sog.split(':');
  const S = await sogEnsure();
  if (!S) { toast('制御装置の準備ができていません'); return; }
  sogBusy = true; sogCap = b.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim(); sogRender();
  try {
    if (op === 'test') {
      await rig.lookDgcl(0.5);
      if (!S.sogPowered()) toast('制御装置に電源が来ていません（電源表示灯が消灯）。PAS が切だと内蔵VTからの電源も切れます');
      S.sogTest(k);
      rig.sfx.click();
      await new Promise((r) => setTimeout(r, 400));
      sogNudge(S);
      if (!S.S.pas.closed) {
        await new Promise((r) => setTimeout(r, 300));
        rig.focusPas?.();
      }
      await new Promise((r) => setTimeout(r, 900));
    } else if (op === 'reset') {
      await rig.lookDgcl(0.4);
      S.sogResetFlags(k); rig.sfx.click();
      await new Promise((r) => setTimeout(r, 700));
    } else if (op === 'door') {
      await rig.ctrlDoor(!rig.ctrlDoorOpen());
      doorLook = rig.ctrlDoorOpen();
      if (doorLook) {
        const c = rig.dgclCenter();
        sogInspect = { inspect: true, key: 'sog' + Date.now(), target: c, pos: c.clone().add(new THREE.Vector3(0.3, 0.1, 0.55)), mark: null };
        toast('扉を開けました。画面をドラッグで回り込み、ピンチ（ホイール）で寄って見られます');
      }
    } else if (op === 'tester') {
      doorLook = false; sogPanel.hidden = true;
      qsim.open('試験器 RDF-2A（何もつながずに、さわってみる）');
    } else if (op === 'climb') {
      doorLook = false;
      if (player.def.hat !== 'helmet') { toast('昇柱は保安帽（ヘルメット）の人に交代してください（1〜4）'); return; }
      await rig.poleOn();
      toast('フルハーネスを着けて、U字つりの胴綱とランヤードを掛けました。▲ で昇ります');
    } else if (op === 'pole') {
      if (k === 'open') {
        await rig.pasHand('reset'); S.pasOp('open');
        toast('操作ハンドルの「切」側を引いて、PAS を開放しました（構内は停電）');
      } else if (k === 'close') {
        const f = S.S.relay.flags;
        if (f.gr || f.so) { toast(`先に ${f.gr && f.so ? 'DGR と SO' : f.gr ? 'DGR' : 'SO'} の動作表示を記録して、降りて表示復帰してください`); return; }
        if (S.S.pas.needReset) { await rig.pasHand('reset'); S.pasOp('reset'); }
        await rig.pasHand('close'); S.pasOp('close');
        await rig.lookPasTop(0.8);
        toast(S.S.pas.closed ? 'PAS を入れました（表示器「入」）' : 'PAS が入りませんでした');
      } else if (k === 'down') {
        if (!(await rig.poleOff())) toast('地面まで降りてから外します');
      }
    }
  } finally {
    sogBusy = false; sogCap = null; rig.unfocus(); sogRender();
  }
});

document.getElementById('workClose').addEventListener('click', () => { if (document.body.classList.contains('qsim')) panel.classList.remove('show'); else stopWork(); });
document.getElementById('workMin').addEventListener('click', () => panel.classList.toggle('show'));

// ---------- 画面サイズ ----------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- 作業中の見せ方（スマホの縦画面でも、何をしているか分かるように） ----------
// ・縦画面は横の視野が狭いので、作業の視点を少し引いて画角を広げる。見る物は、下のカードより上の真ん中へ寄せる
// ・触っている所に黄色い輪の目印。画面の上に「いま」の字幕。寄っている間は、左上に全体の小窓（どこで作業しているか）
const capEl = document.getElementById('nowCap');
const pipEl = document.getElementById('pip');
// 寄って見る視点（inspect）の補助：＋－ボタンで寄る・離れる、⟲ で元の見え方、2 回タップ（ダブルクリック）した所へ寄る
const zoomEl = document.getElementById('zoomBtns');
let focusGo = null, curCamGo = null, lastTap = null;
function zoomBy(f) {
  const off = camera.position.clone().sub(controls.target);
  const d = THREE.MathUtils.clamp(off.length() * f, controls.minDistance, controls.maxDistance);
  focusGo = { target: controls.target.clone(), pos: controls.target.clone().add(off.setLength(d)), t: 0 };
}
zoomEl.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  e.preventDefault();
  if (b.dataset.z === 'in') zoomBy(0.6);
  else if (b.dataset.z === 'out') zoomBy(1 / 0.6);
  else { inspKey = null; focusGo = null; return; }
  inspT = Math.max(inspT, 1.3);   // 最初の寄り方からやり直す
});
canvas.addEventListener('pointerdown', (e) => {
  if (!curCamGo?.inspect || !e.isPrimary) return;
  const now = performance.now();
  if (!(lastTap && now - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30)) { lastTap = { t: now, x: e.clientX, y: e.clientY }; return; }
  lastTap = null;
  const r = canvas.getBoundingClientRect();
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const hit = rc.intersectObjects(scene.children, true).find((h) => h.object.visible && h.object.isMesh && !(h.object.material?.transparent && h.object.material.opacity < 0.5));
  if (!hit) return;
  const d = Math.min(0.4, camera.position.distanceTo(controls.target));
  inspT = Math.max(inspT, 1.3);   // 寄っていく途中でも、そこで止めて寄る
  focusGo = { target: hit.point.clone(), pos: hit.point.clone().add(camera.position.clone().sub(hit.point).setLength(d)), t: 0 };
});
const pipLabel = pipEl.querySelector('span');
const pipCam = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
camera.layers.enable(1); pipCam.layers.enable(2);
function ringSprite(color, lw) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'); g.strokeStyle = color; g.lineWidth = lw; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6;
  g.beginPath(); g.arc(64, 64, 64 - lw, 0, Math.PI * 2); g.stroke();
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true }));
  sp.renderOrder = 999; sp.visible = false; scene.add(sp); return sp;
}
const markMain = ringSprite('#ffd400', 10); markMain.layers.set(1);
const markPip = ringSprite('#ff3b1f', 16); markPip.layers.set(2);
let viewShift = 0, viewShiftX = 0;
function workView(camGo, dt) {
  const W = innerWidth, H = innerHeight, aspect = W / H, phone = W <= 640;
  // 画角：縦画面は少し広く
  const fov = camGo && aspect < 1 ? 60 : 50;
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // 見る物を、カードに隠れない所の真ん中へ（スマホは下のカードより上、パソコンは右のカードより左）
  let want = 0, wantX = 0;
  if (camGo) {
    const cards = [document.getElementById('quest'), document.getElementById('bq')].filter((c) => c && !c.hidden && c.offsetHeight);
    if (phone) {
      const card = cards.find((c) => getComputedStyle(c).bottom !== 'auto' && c.getBoundingClientRect().bottom > H - 20);
      const top = 96, bottom = card ? card.getBoundingClientRect().top : H;
      want = Math.max(0, H / 2 - (top + bottom) / 2);
    } else {
      const card = cards.find((c) => { const r = c.getBoundingClientRect(); return r.right > W - 30 && r.left > W * 0.4 && r.height > H * 0.3; });
      if (card && !camGo.leftBias) wantX = Math.max(0, W / 2 - card.getBoundingClientRect().left / 2);   // leftBias：もとから左寄りに決めた視点
    }
  }
  viewShift += (want - viewShift) * Math.min(1, dt * 4);
  viewShiftX += (wantX - viewShiftX) * Math.min(1, dt * 4);
  if (Math.abs(viewShift) > 0.5 || Math.abs(viewShiftX) > 0.5) camera.setViewOffset(W, H, viewShiftX, viewShift, W, H); else if (camera.view?.enabled) camera.clearViewOffset();
  if (!camGo) return { pos: null };
  // 縦画面は引く（横の幅が見えるように。引きすぎない）
  // 引き方は、寄った視点ほど大きく（全体を見る視点は、そのまま）
  const d = camGo.pos.distanceTo(camGo.target);
  const f = aspect < 1 ? 1 + (Math.min(1.9, Math.sqrt(1.5 / aspect)) - 1) * THREE.MathUtils.clamp((4 - d) / 2.5, 0, 1) : 1;
  return { pos: camGo.target.clone().add(camGo.pos.clone().sub(camGo.target).multiplyScalar(f)) };
}
// カメラと見ている所の間に入った人は、半透明にする（寄った視点で手前をふさがないように）
const segPt = new THREE.Vector3(), tmpA = new THREE.Vector3();
function setFade(w, on) {
  if (w.faded === on) return;
  w.faded = on;
  w.root.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.userData.baseMat) {
      o.userData.baseMat = o.material;
      const f = o.material.clone(); f.transparent = true; f.opacity = 0.28; f.depthWrite = false;
      o.userData.fadeMat = f;
    }
    o.material = on ? o.userData.fadeMat : o.userData.baseMat;
    o.castShadow = !on;
  });
}
function fadeOccluders(camGo) {
  // 寄って見る視点は、回り込み・拡大で見る所が動くので controls.target で。手前の腕もふさぐので、少し広めに
  const insp = !!camGo?.inspect;
  const tg = camGo ? (insp ? controls.target : camGo.target) : null, c = camera.position;
  const line = tg ? new THREE.Line3(c, tg) : null, len = tg ? c.distanceTo(tg) : 0;
  const near = insp ? 0.55 : 0.42, close = insp ? 1.0 : 0.75;
  for (const w of workers) {
    let hide = false;
    if (line) for (const h of insp ? [0.9, 1.15, 1.4, 1.8] : [0.9, 1.4, 1.8]) {
      tmpA.copy(w.root.position).y += h;
      line.closestPointToPoint(tmpA, true, segPt);
      if (segPt.distanceTo(tmpA) < near && c.distanceTo(segPt) < len - 0.15) { hide = true; break; }
      if (c.distanceTo(tmpA) < close) { hide = true; break; }   // カメラのすぐそば（手や頭が画面いっぱいに入る）
    }
    setFade(w, hide);
  }
}
function caption() {
  return quest.doing || bq.caption || (sogBusy ? sogCap : null);
}
let capT = '';
function renderPip(camGo, dt) {
  const t = performance.now() / 1000;
  // 字幕
  const c = caption();
  if (c !== capT) { capT = c; capEl.textContent = c ? `いま：${c}` : ''; capEl.hidden = !c; }
  // 目印
  if (!camGo) { markMain.visible = markPip.visible = false; pipEl.hidden = true; return; }
  const mk = rig.cam ? rig.markPoint() : camGo.mark;   // 触っている所（なければ目印なし）
  const tg = mk || camGo.target;
  const pulse = 1 + 0.15 * Math.sin(t * 6);
  markMain.visible = markPip.visible = !!mk;
  if (mk) { markMain.position.copy(mk); markMain.scale.setScalar(0.16 * (camGo.markScale ?? 1) * pulse * Math.max(0.6, camera.position.distanceTo(mk) / 1.5)); markMain.material.opacity = 0.8; }
  // 全体の小窓：作業員さんと見ている所が両方入るように、少し上から
  const W = innerWidth, H = innerHeight, size = Math.round(Math.min(W, H) * (W <= 640 ? 0.34 : 0.22));
  const pv = camGo.pipView;
  pipLabel.textContent = pv ? pv.label : '全体';
  if (pv) {   // 決まった所を映す（長靴の試験の水槽など）
    pipCam.position.copy(pv.pos); pipCam.lookAt(pv.target); markPip.visible = false;
  } else {
    const pp = player.root.position;
    const mid = pp.clone().add(new THREE.Vector3(0, 1, 0)).lerp(tg, 0.5);
    const span = Math.max(2.5, pp.distanceTo(tg) + 2);
    const dir = camera.position.clone().sub(tg).setY(0);   // いまの視点と同じ向きから
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize();
    pipCam.position.copy(mid).addScaledVector(dir, span * 1.6).add(new THREE.Vector3(0, span * 0.9, 0));
    pipCam.lookAt(mid);
    if (mk) { markPip.position.copy(mk); markPip.scale.setScalar(span * 0.16 * (camGo.markScale ?? 1) * pulse); }
  }
  const x = 8, top = W <= 640 ? 100 + (capEl.hidden ? 0 : capEl.offsetHeight + 8) : 110;   // スマホは字幕の下
  pipEl.hidden = false;
  pipEl.style.cssText = `left:${x}px;top:${top}px;width:${size}px;height:${size}px`;
  renderer.setScissorTest(true);
  renderer.setScissor(x, H - top - size, size, size);
  renderer.setViewport(x, H - top - size, size, size);
  renderer.render(scene, pipCam);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, W, H);
}

// ---------- ループ ----------
const clock = new THREE.Clock();
const lastTarget = new THREE.Vector3().copy(controls.target);
const speedEl = document.getElementById('speed');
let camSaved = null, camBack = 0, sogT = 0, inspKey = null, inspT = 0;
function tick() {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  controlPlayer(dt);
  for (const w of workers) if (w !== player) controlNpc(w, dt);
  separateWorkers();

  rig.update(dt);
  // 長靴の試験：状態を 3D に映す（回転灯・見張り・見守り）
  {
    const r = bq.update(dt, performance.now());
    bootsLive = r.live;
    if (!bootsLive && bootsGuard && !bq.active) bootsGuard = null;
  }
  if (quest.active) quest.syncTerm();
  // 試験器シミュレータの PAS・動作表示を 3D に映す。電柱の近くでは SOG の試験スイッチを出す
  {
    const S = qsim.SIM;
    if (S?.S?.pas) {
      sogNudge(S);
      rig.syncSim({ closed: S.S.pas.closed, needReset: S.S.pas.needReset, gr: S.S.relay.flags.gr, so: S.S.relay.flags.so });
    }
    const near = (nearPole() || rig.onPole) && !(quest.active && player.climb) && !(working && !working.quest);
    sogBtn.hidden = !near || !sogPanel.hidden || panel.classList.contains('show');
    if (!near && !sogBusy) sogPanel.hidden = true;
    if (!sogPanel.hidden && (sogT += dt) > 0.2) { sogT = 0; sogRender(); }
    if (doorLook && !sogBusy && (sogPanel.hidden || player.vel.lengthSq() > 0.01 || !rig.ctrlDoorOpen())) { doorLook = false; sogInspect = null; }
    // 自分で昇り降り：▲▼ボタン・W/S・↑↓・スティックの上下
    if (rig.onPole && rig.poleY() !== null) {
      let d = holdDir;
      if (keys.has('KeyW') || keys.has('ArrowUp')) d = 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) d = -1;
      if (stick.active && Math.abs(stick.y) > 0.4) d = stick.y < 0 ? 1 : -1;
      rig.poleMove(sogBusy ? 0 : d);
    }
  }

  // カメラは操作キャラを追いかける（ドラッグで回転、ホイール・ピンチで拡大）
  // 作業の動きの間は、手元に寄る（rig.cam）。終わったら元の距離に戻る
  const p = player.root.position;
  const goal = new THREE.Vector3(p.x, p.y + 1.0, p.z);
  const k = 1 - Math.exp(-dt * 3.5);
  const camGo = rig.cam || bq.cam || (doorLook ? sogInspect : null);
  controls.minDistance = camGo || camSaved ? 0.12 : 2.5;   // 作業の手元を寄って見るときは近づける
  controls.maxDistance = camGo?.inspect ? 3 : 18;
  const view = workView(camGo, dt);
  curCamGo = camGo;
  zoomEl.hidden = !camGo?.inspect;
  if (!camGo?.inspect) focusGo = null;
  if (camGo && camGo.inspect) {
    // 寄って見る：まず寄って、そのあとは自分で回り込み・拡大できる（ドラッグ・ピンチ・ホイール）
    if (!camSaved) camSaved = camera.position.clone().sub(controls.target);
    if (inspKey !== camGo.key) { inspKey = camGo.key; inspT = 0; }
    inspT += dt;
    if (inspT < 1.3) {
      focusGo = null;
      camera.position.lerp(view.pos, k * 1.6);
      controls.target.lerp(camGo.target, k * 1.6);
      controls.enabled = false;
    } else {
      controls.enabled = true;
      if (focusGo) {   // ＋－ボタン・2 回タップで寄る
        const kf = 1 - Math.exp(-dt * 7);
        camera.position.lerp(focusGo.pos, kf); controls.target.lerp(focusGo.target, kf);
        if ((focusGo.t += dt) > 0.8) focusGo = null;
      }
    }
    camBack = 0;
  } else if (camGo) {
    inspKey = null;
    if (!camSaved) camSaved = camera.position.clone().sub(controls.target);
    camera.position.lerp(view.pos, k);
    controls.target.lerp(camGo.target, k);
    camBack = 0;
    controls.enabled = false;
  } else if (camSaved) {
    // 元の位置へ戻る
    controls.target.lerp(goal, k);
    camera.position.lerp(goal.clone().add(camSaved), k);
    camBack += dt;
    if (camBack > 1.2) { camSaved = null; lastTarget.copy(controls.target); }
    controls.enabled = true;
  } else {
    const next = lastTarget.clone().lerp(goal, 1 - Math.exp(-dt * 8));
    camera.position.add(next.clone().sub(lastTarget));
    controls.target.copy(next);
    lastTarget.copy(next);
    controls.enabled = true;
  }
  controls.update();

  // 影の範囲も追いかける
  sun.position.set(p.x + 8, 14, p.z + 6);
  sun.target.position.set(p.x, 0, p.z);

  quest.animate(performance.now() / 1000);
  const qh = quest.active && !working ? quest.hint(p) : null;
  if (quest.active) {
    hintBtn.hidden = !qh;
    if (qh) hintBtn.textContent = qh;
  } else if (bq.active) {
    hintBtn.hidden = true;
  } else {
    nearSpot = working ? working : findNearSpot();
    hintBtn.hidden = !nearSpot || panel.classList.contains('show') || !sogPanel.hidden;
    if (nearSpot) hintBtn.textContent = working ? `📋 ${working.name}の画面を開く` : `🔧 ${nearSpot.name}をする（E）`;
  }
  for (const s2 of SPOTS) s2.ring.material.opacity = 0.55 + 0.35 * Math.sin(performance.now() / 300);

  const sp = Math.hypot(player.vel.x, player.vel.z);
  speedEl.textContent = working ? '🔧 作業中' : `${(sp * 3.6).toFixed(1)} km/h ${sp > 2.2 ? '🏃 走る' : sp > 0.1 ? '🚶 歩く' : '🧍 止まる'}`;

  fadeOccluders(camGo);
  renderer.render(scene, camera);
  for (const w of workers) if (w.faded) setFade(w, false);   // 全体の小窓では、ふつうに見せる
  renderPip(camGo, dt);
  requestAnimationFrame(tick);
}
tick();

// デバッグ・テスト用
window.GAME = { bootsArea, bq, get bootsGuard() { return bootsGuard; }, frames, quest, rig, qsim, sogEnsure, PLACES, SPOTS, startWork, stopWork, get working() { return working; }, workers, get player() { return player; }, selectWorker, keys, stick, scene, camera };
