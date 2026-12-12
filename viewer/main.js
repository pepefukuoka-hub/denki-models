// =============================================================
// 電気機器3Dモデル集 ビューア
//   ・models.json の一覧から機器を選ぶ
//   ・glbを読み込んで OrbitControls で回して見る
//   ・部品をクリック／タップすると、jsonの解説をサイドパネルに出す
//   ・portの位置にマーカーを出す（オン／オフ切り替え）
//   ・glbがまだ無いときは、jsonをもとに仮の箱を表示する
// =============================================================

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getPorts, isPortName } from './ports.js';
import { createMechanism } from '../lib/mechanism.js';

// Dracoの展開プログラムの場所（importmapのThree.jsと同じバージョンにする）
const DRACO_DECODER_PATH = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/';

// 同じ部品が複数あるときの区切り（tools/export_glb.py と同じ）
const PART_SUFFIX_SEP = '__';

// 選んだ部品の光らせ方
const HIGHLIGHT_COLOR = new THREE.Color(0xe07a00);
const HIGHLIGHT_INTENSITY = 0.6;

// クリックとドラッグを見分けるしきい値（ピクセル）
const CLICK_TOLERANCE_PX = 6;

// -------------------------------------------------------------
// 画面の部品
// -------------------------------------------------------------
const $view = document.getElementById('view');
const $panel = document.getElementById('panel');
const $status = document.getElementById('status');
const $select = document.getElementById('model-select');
const $togglePorts = document.getElementById('toggle-ports');
const $resetView = document.getElementById('reset-view');

// -------------------------------------------------------------
// Three.js の準備
// -------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
$view.prepend(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
Object.assign(labelRenderer.domElement.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none' });
$view.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(document.body.dataset.catalog ? 0x1b2d38 : 0x2a2f36);
// 金属の部品（めっき・ステンレス）が黒くならないよう、周りの景色の映り込みを入れる
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1000);
camera.position.set(1.2, 1.0, 1.8);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(3, 5, 4);
scene.add(sun);

// 床の目盛り：1マス10cm、全体で4m
const grid = new THREE.GridHelper(4, 40, 0x888888, 0x444444);
scene.add(grid);

const loader = new GLTFLoader();
const draco = new DRACOLoader();
draco.setDecoderPath(DRACO_DECODER_PATH);
loader.setDRACOLoader(draco);

// -------------------------------------------------------------
// いま表示している機器の状態
// -------------------------------------------------------------
const state = {
  entry: null,       // models.json の1件
  info: null,        // 機器のjson（pas.jsonなど）
  root: null,        // 読み込んだモデル
  isPlaceholder: false,
  partsById: new Map(),
  selectedPartId: null,
  portGroup: null,   // portマーカーをまとめたグループ
  homeView: null,    // 「視点を戻す」用
  mech: null,        // 中の動き（json の mechanism があるとき）
};
const clock = new THREE.Clock();

// -------------------------------------------------------------
// 起動
// -------------------------------------------------------------
init().catch((err) => {
  console.error(err);
  setStatus('読み込みに失敗しました：' + err.message);
});

async function init() {
  // ライブラリ（library/view.html）から使うときは、catalog.json の 3D の機器を並べる
  const catalogUrl = document.body.dataset.catalog;
  const models = catalogUrl
    ? (await fetchJson(catalogUrl)).items.filter((x) => x.model).map((x) => ({
      id: x.id, name: x.name, title: x.name, rename: x.rename ?? {}, library: true,
      json: `../models/${x.model}/${x.model}.json`, glb: `../models/${x.model}/${x.model}.glb`,
    }))
    : ((await fetchJson('./models.json')).models ?? []);
  if (models.length === 0) throw new Error('models.json に機器がありません');

  for (const m of models) {
    $select.append(el('option', { value: m.id }, m.name ?? m.id));
  }

  // URLの ?model=pas で最初に開く機器を選べる
  const wanted = new URLSearchParams(location.search).get('model');
  const first = models.find((m) => m.id === wanted) ?? models[0];
  $select.value = first.id;

  $select.addEventListener('change', () => {
    const m = models.find((x) => x.id === $select.value);
    const url = new URL(location.href);
    url.searchParams.set('model', m.id);
    history.replaceState(null, '', url);
    loadModel(m);
    document.dispatchEvent(new CustomEvent('viewer:model', { detail: m }));
  });
  $togglePorts.addEventListener('change', () => {
    if (state.portGroup) state.portGroup.visible = $togglePorts.checked;
  });
  $resetView.addEventListener('click', resetView);

  setupPicking();
  new ResizeObserver(onResize).observe($view);
  onResize();
  renderer.setAnimationLoop(render);

  await loadModel(first);
  document.dispatchEvent(new CustomEvent('viewer:model', { detail: first }));
}

function render() {
  const dt = Math.min(clock.getDelta(), 0.1);
  state.mech?.update(dt);
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

function onResize() {
  const w = $view.clientWidth;
  const h = $view.clientHeight;
  if (w === 0 || h === 0) return;
  renderer.setSize(w, h);
  labelRenderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// -------------------------------------------------------------
// 機器の読み込み
// -------------------------------------------------------------
async function loadModel(entry) {
  setStatus('読み込み中…');
  clearModel();
  state.entry = entry;

  // 解説のjson
  try {
    state.info = await fetchJson(entry.json);
  } catch (err) {
    console.warn(err);
    state.info = { id: entry.id, name: entry.name, parts: [], ports: [] };
    setStatus('解説のjsonを読み込めませんでした');
  }
  if (entry.library) state.info = hideProductNames(state.info, entry.rename);
  state.partsById = new Map((state.info.parts ?? []).map((p) => [p.id, p]));

  // 3Dモデル（無ければ仮の箱）
  let root;
  try {
    const gltf = await loader.loadAsync(entry.glb);
    root = gltf.scene;
    state.isPlaceholder = false;
    setStatus('');
  } catch (err) {
    console.info('glbが読み込めないため、仮の箱を表示します:', err?.message ?? err);
    root = buildPlaceholder(state.info);
    state.isPlaceholder = true;
    setStatus('glbがまだ無いため、仮の箱を表示しています');
  }

  prepareMaterials(root);
  state.root = root;
  scene.add(root);

  buildPortMarkers(root);
  fitCamera(root);
  state.mech = state.info.mechanism ? createMechanism(root, state.info.mechanism) : null;
  renderPanel();
}

function clearModel() {
  state.mech = null;
  if (state.root) {
    scene.remove(state.root);
    disposeTree(state.root);
  }
  if (state.portGroup) {
    // CSS2DObjectのラベルは、要素をDOMから外しておく
    state.portGroup.traverse((o) => o.isCSS2DObject && o.element.remove());
    scene.remove(state.portGroup);
    disposeTree(state.portGroup);
  }
  state.root = null;
  state.portGroup = null;
  state.selectedPartId = null;
}

function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach((m) => m.dispose());
  });
}

/** 部品ごとに光らせられるよう、マテリアルを複製しておく（同じマテリアルを共有していることがあるため） */
function prepareMaterials(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material = o.material.map((m) => m.clone());
    else o.material = o.material.clone();
    forEachMaterial(o, (m) => {
      if (m.emissive) m.userData.baseEmissive = m.emissive.clone();
      if ('emissiveIntensity' in m) m.userData.baseEmissiveIntensity = m.emissiveIntensity;
    });
  });
}

function forEachMaterial(mesh, fn) {
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(fn);
}

// -------------------------------------------------------------
// 仮の箱（glbが無いとき）
//   座標はglTFに書き出したあとと同じ：+Y 上、+Z 正面、原点は底面中央
// -------------------------------------------------------------
function buildPlaceholder(info) {
  const root = new THREE.Group();
  root.name = 'placeholder';
  const W = 0.5, H = 0.35, D = 0.4; // 本体の寸法（m）

  const parts = info.parts ?? [];
  const colors = [0x8a9199, 0x4f7cac, 0xc98b2b, 0x5a9e6f, 0xa65d8c, 0x7d6bb3, 0xb0574b, 0x3f9aa6];

  // 1つ目の部品を本体の箱にする
  if (parts.length > 0) {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(W, H, D),
      new THREE.MeshStandardMaterial({ color: colors[0], roughness: 0.6 }),
    );
    body.name = parts[0].id;
    body.position.y = H / 2;
    root.add(body);
  }

  // 残りの部品は、正面の手前に小さな箱を並べる
  const rest = parts.slice(1);
  const step = 0.09;
  rest.forEach((p, i) => {
    const cube = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.06, 0.06),
      new THREE.MeshStandardMaterial({ color: colors[(i + 1) % colors.length], roughness: 0.5 }),
    );
    cube.name = p.id;
    cube.position.set((i - (rest.length - 1) / 2) * step, 0.03, D / 2 + 0.08);
    root.add(cube);
  });

  // portは、種類と相から仮の位置と向きを決める
  const phaseX = { R: -0.15, S: 0, T: 0.15 };
  const up = new THREE.Vector3(0, 1, 0);
  let otherIndex = 0;
  for (const port of info.ports ?? []) {
    const obj = new THREE.Object3D();
    obj.name = port.id;
    let pos, dir;
    const x = phaseX[port.phase] ?? 0;
    if (port.side === 'primary')        { pos = [x, H, 0.1];          dir = [0, 1, 0]; }
    else if (port.side === 'secondary') { pos = [x, H, -0.1];         dir = [0, 1, 0]; }
    else if (port.type === 'ground')    { pos = [-W / 2, 0.03, D / 2]; dir = [0, 0, 1]; }
    else if (port.type === 'mount')     { pos = [0, H * 0.7, -D / 2]; dir = [0, 0, -1]; }
    else if (port.type === 'control')   { pos = [-W / 2, H / 2, 0];   dir = [-1, 0, 0]; }
    else { pos = [W / 2, 0.05 + 0.06 * otherIndex++, 0]; dir = [1, 0, 0]; }
    obj.position.set(...pos);
    obj.quaternion.setFromUnitVectors(up, new THREE.Vector3(...dir));
    root.add(obj);
  }
  return root;
}

// -------------------------------------------------------------
// portマーカー
// -------------------------------------------------------------
function buildPortMarkers(root) {
  const group = new THREE.Group();
  group.name = 'port_markers';
  group.visible = $togglePorts.checked;

  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).length() || 1;
  const radius = Math.max(size * 0.012, 0.006);
  const arrowLen = Math.max(size * 0.08, 0.04);

  const colorOf = (id) => {
    const info = (state.info.ports ?? []).find((p) => p.id === id);
    switch (info?.type) {
      case 'high_voltage': return 0xff3b30;
      case 'low_voltage': return 0xffcc00;
      case 'ground': return 0x34c759;
      case 'control': return 0x5ac8fa;
      case 'mount': return 0xaaaaaa;
      default: return 0xffffff;
    }
  };

  for (const port of getPorts(root)) {
    const color = colorOf(port.id);
    // 機器に隠れても見えるよう、奥行きの判定をしない
    const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 });
    const dot = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), mat);
    dot.position.copy(port.position);
    dot.renderOrder = 10;
    group.add(dot);

    const arrow = new THREE.ArrowHelper(port.direction, port.position, arrowLen, color, arrowLen * 0.3, arrowLen * 0.18);
    arrow.traverse((o) => { if (o.material) { o.material.depthTest = false; o.material.transparent = true; } o.renderOrder = 10; });
    group.add(arrow);

    const label = el('div', { class: 'port-label' }, port.id.replace(/^port_/, ''));
    const labelObj = new CSS2DObject(label);
    labelObj.position.copy(port.position).addScaledVector(port.direction, arrowLen * 1.2);
    group.add(labelObj);
  }

  state.portGroup = group;
  scene.add(group);
}

// -------------------------------------------------------------
// カメラ
// -------------------------------------------------------------
function fitCamera(root) {
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length();
  const dist = size / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.1;

  // 正面（+Z）の右上から見下ろす
  const dir = new THREE.Vector3(0.6, 0.5, 1).normalize();
  state.homeView = {
    position: center.clone().addScaledVector(dir, dist),
    target: center,
  };
  camera.near = Math.max(size / 1000, 0.001);
  camera.far = size * 100 + 10;
  camera.updateProjectionMatrix();
  resetView();
}

function resetView() {
  if (!state.homeView) return;
  camera.position.copy(state.homeView.position);
  controls.target.copy(state.homeView.target);
  controls.update();
}

// -------------------------------------------------------------
// クリック／タップで部品を選ぶ
// -------------------------------------------------------------
function setupPicking() {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let down = null;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || !state.root) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > CLICK_TOLERANCE_PX) return; // 回しただけ

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster.intersectObject(state.root, true);
    for (const hit of hits) {
      const id = partIdOf(hit.object);
      if (id) { selectPart(id); return; }
    }
    selectPart(null); // 何もないところ
  });
}

/**
 * オブジェクトから、jsonの部品IDを探す。
 * 自分 → 親 → その親 … の順に名前を見て、
 * 「part_bushing」そのもの、または「part_bushing__R」のような名前ならpart_bushingとみなす。
 */
function partIdOf(obj) {
  for (let o = obj; o && o !== state.root.parent; o = o.parent) {
    const name = o.name ?? '';
    if (state.partsById.has(name)) return name;
    const base = name.split(PART_SUFFIX_SEP)[0];
    if (state.partsById.has(base)) return base;
  }
  return null;
}

function selectPart(id) {
  state.selectedPartId = id;
  // 光らせる
  state.root.traverse((o) => {
    if (!o.isMesh) return;
    const on = id !== null && partIdOf(o) === id;
    forEachMaterial(o, (m) => {
      if (!m.emissive) return;
      if (on) {
        m.emissive.copy(HIGHLIGHT_COLOR);
        m.emissiveIntensity = HIGHLIGHT_INTENSITY;
      } else {
        m.emissive.copy(m.userData.baseEmissive ?? new THREE.Color(0x000000));
        m.emissiveIntensity = m.userData.baseEmissiveIntensity ?? 1;
      }
    });
  });
  renderPanel();
  // パネルの中だけをスクロールして、選んだ部品の解説を見せる（ページ全体は動かさない）
  const detail = id && $panel.querySelector('.part-detail');
  if (detail) $panel.scrollTo({ top: detail.offsetTop - $panel.offsetTop - 40, behavior: 'smooth' });
}

// -------------------------------------------------------------
// サイドパネル
// -------------------------------------------------------------
function renderPanel() {
  const info = state.info ?? {};
  const parts = info.parts ?? [];
  const selected = state.partsById.get(state.selectedPartId);
  const out = [];

  out.push(el('div', { class: 'category' }, info.category ?? ''));
  // ライブラリでは画面の名前を catalog.json の名前（製品名を出さない）にする
  out.push(el('h2', {}, state.entry?.title ?? info.name ?? info.id ?? ''));
  if (info.summary) out.push(el('p', {}, info.summary));
  if (state.mech) {
    out.push(el('h3', {}, '操作（中の動き）'));
    out.push(state.mech.element);
  }

  // 選んだ部品
  out.push(el('h3', {}, '選んだ部品'));
  if (selected) {
    out.push(el('div', { class: 'part-detail' }, [
      el('div', { class: 'label' }, selected.name ?? selected.id),
      el('div', {}, selected.description ?? ''),
      selected.inspection ? el('div', {}, [el('strong', {}, '点検のポイント：'), selected.inspection]) : null,
    ]));
  } else {
    out.push(el('p', { class: 'empty' }, '3Dの部品をクリック（タップ）するか、下の一覧から選んでください。'));
  }

  // 部品一覧
  if (parts.length) {
    out.push(el('h3', {}, '部品'));
    out.push(el('ul', {}, parts.map((p) =>
      el('li', {}, el('button', {
        class: 'part-link' + (p.id === state.selectedPartId ? ' active' : ''),
        type: 'button',
        onclick: () => selectPart(p.id),
      }, p.name ?? p.id)),
    )));
  }

  // 点検
  const insp = info.inspection ?? {};
  if (insp.monthly?.length) {
    out.push(el('h3', {}, '月次点検の着眼点'));
    out.push(el('ul', {}, insp.monthly.map((t) => el('li', {}, t))));
  }
  if (insp.annual?.length) {
    out.push(el('h3', {}, '年次点検の着眼点'));
    out.push(el('ul', {}, insp.annual.map((t) => el('li', {}, t))));
  }

  // 根拠
  if (info.standards?.length) {
    out.push(el('h3', {}, '関係する法令・規格'));
    out.push(el('ul', {}, info.standards.map((t) => el('li', {}, t))));
  }

  // 接続点
  if (info.ports?.length) {
    out.push(el('h3', {}, '接続点（port）'));
    out.push(el('table', {}, [
      el('tr', {}, ['ID', '種類', '相', '側'].map((t) => el('th', {}, t))),
      ...info.ports.map((p) => el('tr', {}, [
        el('td', {}, el('code', {}, p.id)),
        el('td', {}, p.type ?? ''),
        el('td', {}, p.phase ?? ''),
        el('td', {}, p.side ?? ''),
      ])),
    ]));
  }

  if (info.notes) {
    out.push(el('h3', {}, '実務メモ'));
    out.push(el('p', {}, info.notes));
  }

  if (state.isPlaceholder) {
    out.push(el('p', { class: 'empty' }, '※いまは仮の箱です。glbを書き出すと実際の形に変わります。'));
  }

  $panel.replaceChildren(...out.filter(Boolean));
}

// -------------------------------------------------------------
// 小さな道具
// -------------------------------------------------------------
/**
 * ライブラリでは製品名・形式を画面に出さない（利用者の方針 2026-12-12）。
 * rename の言い換えをすべての文字に当て、notes の「出典：…」は外す（出典の控えは非公開の側にある）。
 */
function hideProductNames(info, rename = {}) {
  const fix = (t) => {
    for (const [a, b] of Object.entries(rename)) t = t.split(a).join(b);
    return t;
  };
  const walk = (v) => typeof v === 'string' ? fix(v)
    : Array.isArray(v) ? v.map(walk)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
  const out = walk(info);
  if (typeof out.notes === 'string') out.notes = out.notes.replace(/出典：[^。]*(。|$)/g, '').trim();
  return out;
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url} を読み込めません（${res.status}）`);
  return res.json();
}

function setStatus(text) {
  $status.textContent = text;
  $status.style.display = text ? '' : 'none';
}

/**
 * DOMの要素を作る。文字は textContent として入れるので、jsonにHTMLが入っていても安全。
 * el('p', {class:'x'}, ['文字', el('b', {}, '太字')])
 */
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c === null || c === undefined) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

// 開発用：ブラウザのコンソールから window.viewer.getPorts(window.viewer.state.root) で確かめられる
window.viewer = { state, getPorts, isPortName, scene, camera };
