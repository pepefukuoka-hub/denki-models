// 電気機器ライブラリ：機器を1台だけ置いて「各部の名前」を見る画面。
// 見た目は 3D ビューア（library/view.html・viewer/main.js）とそろえる：
//   全面の3D（床のグリッド）、部品は 3D を押すか右の一覧から選ぶと光り、名前の札と説明が出る。
// device.html?d=ir（絶縁抵抗計）／er（接地抵抗計）。機器ごとの中身は ./<d>.js（DEVICE を export）。
// 試験・測定の手順の練習は別の画面（学習ラボ）。ここでは「このボタンは何をするか」だけを見る。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = (s) => document.querySelector(s);
const esc = (t = '') => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = new URLSearchParams(location.search).get('d') || 'ir';
const { DEVICE } = await import(`./${id}.js`);
document.title = `${DEVICE.name}｜各部の名前｜電気機器ライブラリ`;

// 上の選択：ライブラリの中で「各部の名前」の画面を持つ機器
fetch('../catalog.json').then((r) => r.json()).then((cat) => {
  const sel = $('#dev-select');
  for (const it of cat.items.filter((x) => x.device)) {
    const o = document.createElement('option');
    o.value = it.device; o.textContent = it.name; o.selected = it.device === id;
    sel.append(o);
  }
  sel.addEventListener('change', () => { location.search = '?d=' + sel.value; });
}).catch(() => { $('#dev-select').hidden = true; });

// ---- 3D ----
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
stage.prepend(renderer.domElement);
const labels = new CSS2DRenderer();
labels.domElement.className = 'tags';
stage.append(labels.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2d38);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight('#e7f4ff', '#65747a', 1.2));
const sun = new THREE.DirectionalLight('#ffffff', 2.2); sun.position.set(2, 5, 4); scene.add(sun);
const camera = new THREE.PerspectiveCamera(32, 1, 0.005, 20);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const dev = await DEVICE.make();
scene.add(dev.root);
await dev.ready;
dev.root.updateMatrixWorld(true);
// 床のグリッド（機器の底に合わせる。ビューアと同じ色）
{
  const box = new THREE.Box3().setFromObject(dev.root);
  const grid = new THREE.GridHelper(DEVICE.pick?.grid ?? 1.2, 48, 0x888888, 0x444444);
  grid.position.y = box.min.y - 0.0005;
  scene.add(grid);
}
const home = DEVICE.camera;
function goHome() { camera.position.set(...home.pos); controls.target.set(...home.target); controls.update(); }
goHome();
controls.minDistance = home.min ?? 0.15; controls.maxDistance = home.max ?? 1.2;

// ---- 部品と 3D のメッシュを結びつける（部品の位置 at のそばにある小さなメッシュ） ----
const partAt = new Map(DEVICE.parts.map((p) => [p.id, new THREE.Vector3(...p.at).applyMatrix4(dev.root.matrixWorld)]));
const meshPart = new Map();
dev.root.traverse((o) => {
  if (!o.isMesh) return;
  const b = new THREE.Box3().setFromObject(o), size = b.getSize(new THREE.Vector3());
  if (Math.max(size.x, size.y, size.z) > (DEVICE.pick?.size ?? 0.07)) return;   // ケースなど大きなものは、どの部品にもしない
  const c = b.getCenter(new THREE.Vector3());
  let best = null, bd = Infinity;
  for (const p of DEVICE.parts) {
    const d = c.distanceTo(partAt.get(p.id));
    if (d < (p.r ?? 0.022) && d < bd) { bd = d; best = p.id; }
  }
  if (best) {
    meshPart.set(o, best);
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
  }
});
const HL = new THREE.Color(0xe07a00);
let lit = [];   // 光らせているマテリアル（元の色を覚えておく）
function highlight(pid) {
  for (const { m, e, i } of lit) { m.emissive.copy(e); m.emissiveIntensity = i; }
  lit = [];
  if (!pid) return;
  for (const [o, p] of meshPart) {
    if (p !== pid) continue;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m.emissive) continue;
      lit.push({ m, e: m.emissive.clone(), i: m.emissiveIntensity });
      m.emissive.copy(HL); m.emissiveIntensity = 0.6;
    }
  }
}
// 選んだ部品の名前の札
const tagEl = document.createElement('div'); tagEl.className = 'tag';
const tag = new CSS2DObject(tagEl); tag.visible = false; scene.add(tag);

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h); labels.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage); resize();

// 3D を押して部品を選ぶ（回しただけのときは選ばない）
{
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null;
    if (moved > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObject(dev.root, true)[0];
    if (!hit) { select(null); return; }
    let pid = meshPart.get(hit.object) ?? null;
    if (!pid) {   // 当たった所にいちばん近い部品（近ければ）
      let bd = DEVICE.pick?.near ?? 0.02;
      for (const [k, v] of partAt) { const d = v.distanceTo(hit.point); if (d < bd) { bd = d; pid = k; } }
    }
    select(pid, false);
  });
}

// 寄る（選んだ部品の方へ、なめらかに）
let fly = null;
function flyTo(p) {
  const t = partAt.get(p.id).clone();
  const dir = new THREE.Vector3(...(p.view ?? DEVICE.camera.dir ?? [0, 0.6, 1])).normalize();
  const dist = (p.dist ?? DEVICE.camera.near ?? 0.22) * 1.5;   // 寄りすぎない（まわりの部品も見える）
  fly = { t0: performance.now(), fromP: camera.position.clone(), fromT: controls.target.clone(), toT: t, toP: t.clone().add(dir.multiplyScalar(dist)) };
}
renderer.setAnimationLoop(() => {
  if (fly) {
    const u = Math.min(1, (performance.now() - fly.t0) / 600), e = 1 - (1 - u) ** 3;
    camera.position.lerpVectors(fly.fromP, fly.toP, e); controls.target.lerpVectors(fly.fromT, fly.toT, e);
    if (u >= 1) fly = null;
  }
  controls.update();
  renderer.render(scene, camera); labels.render(scene, camera);
});
$('#reset-view').addEventListener('click', () => { fly = null; goHome(); });

// ---- 右の欄 ----
let sel = null;
const st = { ...(DEVICE.initial ?? {}) };
function apply(o) { Object.assign(st, o); dev.set(DEVICE.show ? DEVICE.show(st) : st); }
apply({});

function select(pid, fly3d = true) {
  sel = pid;
  const p = DEVICE.parts.find((x) => x.id === pid);
  highlight(p ? pid : null);
  tag.visible = !!p;
  if (p) { tagEl.textContent = p.name; tag.position.copy(partAt.get(pid)); if (fly3d) flyTo(p); }
  paint();
  const d = p && $('#panel .part-detail');
  if (d) $('#panel').scrollTo({ top: d.offsetTop - $('#panel').offsetTop - 40, behavior: 'smooth' });
}

function paint() {
  const p = DEVICE.parts.find((x) => x.id === sel);
  $('#panel').innerHTML = `
    <div class="category">${esc(DEVICE.category ?? '測定器')} · 各部の名前</div>
    <h2>${esc(DEVICE.name)}</h2>
    <p>${esc(DEVICE.lead)}</p>
    <h3>選んだ部品</h3>
    ${p ? `<div class="part-detail">
      <div class="label">${esc(p.name)}</div>
      <p><b>何をするところ：</b>${esc(p.what)}</p>
      ${p.how ? `<p><b>使い方：</b>${esc(p.how)}</p>` : ''}
      ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
      ${p.tries?.length ? `<div class="mech-actions">${p.tries.map((t, k) => `<button data-try="${k}">${esc(t.label)}</button>`).join('')}</div><p class="mech-say" id="say">ボタンを押すと、3D の機器がそのとおりに動きます。</p>` : ''}
    </div>` : `<p class="empty">3Dの部品をクリック（タップ）するか、下の一覧から選んでください。</p>`}
    <h3>部品</h3>
    <ul>${DEVICE.parts.map((x) => `<li><button class="part-link ${x.id === sel ? 'active' : ''}" data-part="${x.id}">${esc(x.name)}</button></li>`).join('')}</ul>
    <div class="row"><button id="reset">最初の状態に戻す</button></div>
    <h3>試験・測定をする</h3>
    <p>${esc(DEVICE.test.text)}</p>
    <a class="go" href="${esc(DEVICE.test.href)}">${esc(DEVICE.test.label)} →</a>
    ${DEVICE.basis ? `<h3>根拠・目安</h3><ul class="basis">${DEVICE.basis.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
    <p class="small">形と数値は公開資料からの目安で作った練習用の模型です。実際の操作は、使う機器の取扱説明書に従ってください。</p>`;
}
$('#panel').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.part) select(b.dataset.part);
  else if (b.id === 'reset') { for (const k of Object.keys(st)) delete st[k]; apply({ ...(DEVICE.initial ?? {}) }); select(null); fly = null; goHome(); }
  else if (b.dataset.try) {
    const p = DEVICE.parts.find((x) => x.id === sel), t = p.tries[+b.dataset.try];
    apply(typeof t.set === 'function' ? t.set(st) : t.set);
    if (t.after) setTimeout(() => apply(typeof t.after === 'function' ? t.after(st) : t.after), t.wait ?? 1200);
    const say = $('#say'); if (say) say.textContent = t.say;
  }
});
paint();
$('#status')?.remove();
// テスト用
window.DEVICE_VIEW = { select, meshPart, DEVICE };
