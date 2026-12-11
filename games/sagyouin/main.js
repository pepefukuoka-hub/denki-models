// 作業員さんを3Dで歩かせる・走らせる
// 操作：WASD / 矢印キーで移動、Shift で走る、Space でジャンプ、B でバンザイ、1〜8 でキャラ切替
// スマホ：左下のスティックで移動（大きく倒すと走る）、右下のボタン

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWorker, CHARACTERS } from './character.js';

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

// キュービクル（高圧受電設備）
{
  const cub = addBox(3.2, 2.2, 1.4, -6, -6.3, 0xe7e2d3, { y: 0.05 });
  // 扉の線
  for (const dx of [-0.8, 0.8]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.9, 0.01), new THREE.MeshBasicMaterial({ color: 0x9b968a }));
    line.position.set(dx, 0, 0.705);
    cub.add(line);
  }
  // 「高圧危険」の黄色い表示
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffd200'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#111'; g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('高圧危険', 128, 66);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv) }));
  sign.position.set(0, 0.5, 0.71);
  cub.add(sign);
  // 屋根
  addBox(3.4, 0.08, 1.6, -6, -6.3, 0xbdb8aa, { y: 2.25, solid: false });
}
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
// 電柱（PASのモデルがあれば取り付ける）
{
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 11, 16), new THREE.MeshLambertMaterial({ color: 0xb8b4aa }));
  pole.position.set(4, 5.5, -7);
  pole.castShadow = true;
  scene.add(pole);
  obstacles.push({ minX: 3.8, maxX: 4.2, minZ: -7.2, maxZ: -6.8 });
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.1), new THREE.MeshLambertMaterial({ color: 0x777777 }));
  arm.position.set(4, 10.3, -7);
  scene.add(arm);
  new GLTFLoader().load('../../models/pas/pas.glb', (gltf) => {
    const pas = gltf.scene;
    pas.position.set(4, 7.6, -6.75);
    pas.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(pas);
  }, undefined, () => { /* 無くても動く */ });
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
const keys = new Set();
let runLock = false;
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); jump(); }
  if (e.code === 'KeyB') player.banzai();
  if (e.code === 'KeyM') allBanzai();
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
function updateRunBtn() { document.getElementById('btnRun').classList.toggle('on', runLock); }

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
  player = workers[i];
  player.ai.target = null;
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
  w.update(dt, { speed: sp, grounded: w.grounded, vy: w.vy });
}

function controlPlayer(dt) {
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
  const running = runLock || keys.has('ShiftLeft') || keys.has('ShiftRight') || (stick.active && mag > 0.92);
  const speed = mag < 0.05 ? 0 : (running ? RUN : WALK * Math.max(0.5, stick.active ? mag / 0.92 : 1));
  physics(player, dt, dir, speed);
}

function controlNpc(w, dt) {
  const ai = w.ai;
  const pos = w.root.position;
  let dir = new THREE.Vector3(), speed = 0;
  if (ai.target) {
    dir.set(ai.target.x - pos.x, 0, ai.target.z - pos.z);
    const d = dir.length();
    if (d < 0.4) {
      ai.target = null; ai.wait = 1 + Math.random() * 4;
      if (Math.random() < 0.25) w.banzai();
    } else {
      dir.divideScalar(d);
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
      ai.run = Math.random() < 0.2;
      ai.stuck = 0;
    }
  }
  physics(w, dt, dir, speed);
}

// ---------- 画面サイズ ----------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- ループ ----------
const clock = new THREE.Clock();
const lastTarget = new THREE.Vector3().copy(controls.target);
const speedEl = document.getElementById('speed');
function tick() {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  controlPlayer(dt);
  for (const w of workers) if (w !== player) controlNpc(w, dt);
  separateWorkers();

  // カメラは操作キャラを追いかける（ドラッグで回転、ホイール・ピンチで拡大）
  const p = player.root.position;
  const goal = new THREE.Vector3(p.x, p.y + 1.0, p.z);
  const next = lastTarget.clone().lerp(goal, 1 - Math.exp(-dt * 8));
  camera.position.add(next.clone().sub(lastTarget));
  controls.target.copy(next);
  lastTarget.copy(next);
  controls.update();

  // 影の範囲も追いかける
  sun.position.set(p.x + 8, 14, p.z + 6);
  sun.target.position.set(p.x, 0, p.z);

  const sp = Math.hypot(player.vel.x, player.vel.z);
  speedEl.textContent = `${(sp * 3.6).toFixed(1)} km/h ${sp > 2.2 ? '🏃 走る' : sp > 0.1 ? '🚶 歩く' : '🧍 止まる'}`;

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
tick();

// デバッグ・テスト用
window.GAME = { workers, get player() { return player; }, selectWorker, keys, stick, scene, camera };
