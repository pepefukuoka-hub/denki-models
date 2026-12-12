// 電気機器ライブラリ：機器を1台だけ置いて「各部の名前」を見る画面（取扱説明書の各部名称の図のように、番号で示す）。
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
$('#title').textContent = DEVICE.name;

// ---- 3D ----
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
stage.prepend(renderer.domElement);
const labels = new CSS2DRenderer();
labels.domElement.className = 'pins';
stage.append(labels.domElement);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight('#e7f4ff', '#65747a', 1.2));
const sun = new THREE.DirectionalLight('#ffffff', 2.2); sun.position.set(2, 5, 4); scene.add(sun);
const camera = new THREE.PerspectiveCamera(32, 1, 0.005, 20);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const dev = await DEVICE.make();
scene.add(dev.root);
await dev.ready;
const home = DEVICE.camera;
function goHome() { camera.position.set(...home.pos); controls.target.set(...home.target); controls.update(); }
goHome();
controls.minDistance = home.min ?? 0.15; controls.maxDistance = home.max ?? 1.2;

// 番号の札
const pins = new Map();
DEVICE.parts.forEach((p, i) => {
  const el = document.createElement('button');
  el.className = 'pin'; el.type = 'button'; el.textContent = i + 1; el.title = p.name;
  el.addEventListener('click', () => select(p.id, true));
  const o = new CSS2DObject(el);
  o.position.set(...p.at);
  dev.root.add(o);
  pins.set(p.id, el);
});

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h); labels.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage); resize();

// 寄る（選んだ部品の方へ、なめらかに）
let fly = null;
function flyTo(p) {
  const t = new THREE.Vector3(...p.at).applyMatrix4(dev.root.matrixWorld);
  const dir = new THREE.Vector3(...(p.view ?? DEVICE.camera.dir ?? [0, 0.6, 1])).normalize();
  const dist = p.dist ?? DEVICE.camera.near ?? 0.22;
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

// ---- 右の欄 ----
let sel = null;
const st = { ...(DEVICE.initial ?? {}) };
function apply(o) { Object.assign(st, o); dev.set(DEVICE.show ? DEVICE.show(st) : st); }
apply({});

function select(pid, fromPin) {
  sel = pid;
  const p = DEVICE.parts.find((x) => x.id === pid);
  for (const [k, el] of pins) el.classList.toggle('on', k === pid);
  if (p) flyTo(p);
  paint();
  if (fromPin) $('#detail')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function paint() {
  const p = DEVICE.parts.find((x) => x.id === sel);
  const i = DEVICE.parts.indexOf(p);
  $('#panel').innerHTML = `
    <div class="kicker">機器を知る · 各部の名前</div>
    <h1>${esc(DEVICE.name)}</h1>
    <p class="lead">${esc(DEVICE.lead)}</p>
    ${p ? `<section id="detail" class="detail">
      <div class="dno">${i + 1}</div><h2>${esc(p.name)}</h2>
      <p><b>何をするところ：</b>${esc(p.what)}</p>
      ${p.how ? `<p><b>使い方：</b>${esc(p.how)}</p>` : ''}
      ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
      ${p.tries?.length ? `<div class="tries">${p.tries.map((t, k) => `<button data-try="${k}">${esc(t.label)}</button>`).join('')}</div><p class="say" id="say">${esc(p.tries.say0 ?? 'ボタンを押すと、3D の機器がそのとおりに動きます。')}</p>` : ''}
    </section>` : `<p class="muted">3D の番号か、下の一覧を押すと、その部分の説明が出ます。</p>`}
    <h3>各部の名前</h3>
    <ol class="parts">${DEVICE.parts.map((x) => `<li><button data-part="${x.id}" class="${x.id === sel ? 'on' : ''}">${esc(x.name)}</button></li>`).join('')}</ol>
    <div class="actions"><button id="home">全体を見る</button><button id="reset">最初の状態に戻す</button></div>
    <h3>試験・測定をする</h3>
    <p class="muted">${esc(DEVICE.test.text)}</p>
    <a class="go" href="${esc(DEVICE.test.href)}">${esc(DEVICE.test.label)} →</a>
    ${DEVICE.basis ? `<h3>根拠・目安</h3><ul class="basis">${DEVICE.basis.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
    <p class="muted small">形と数値は公開資料からの目安で作った練習用の模型です。実際の操作は、使う機器の取扱説明書に従ってください。</p>`;
}
$('#panel').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.part) select(b.dataset.part);
  else if (b.id === 'home') { fly = null; goHome(); }
  else if (b.id === 'reset') { for (const k of Object.keys(st)) delete st[k]; apply({ ...(DEVICE.initial ?? {}) }); paint(); }
  else if (b.dataset.try) {
    const p = DEVICE.parts.find((x) => x.id === sel), t = p.tries[+b.dataset.try];
    apply(typeof t.set === 'function' ? t.set(st) : t.set);
    if (t.after) setTimeout(() => apply(typeof t.after === 'function' ? t.after(st) : t.after), t.wait ?? 1200);
    const say = $('#say'); if (say) say.textContent = t.say;
  }
});
paint();
$('#status')?.remove();
