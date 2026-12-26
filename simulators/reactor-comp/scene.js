// 3D：トランス・リアクトル（並列）・端末・長いケーブル。粒の動きは電流（ゆっくり見せた交流）。
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createUnit } from '../../library/device/tlr-model.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const mat = (c, r = 0.6, m = 0) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const WIRE = mat(0xb5532a, 0.5), SHEATH = [mat(0x8d3b34), mat(0xb9b9b2), mat(0x3e5f96)], EARTH = mat(0x2f8a4a), STAND = mat(0x59656d, 0.5, 0.4), RUB = mat(0x9a4430, 0.45);

export function createScene(host) {
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.toneMapping = T.NeutralToneMapping; host.append(renderer.domElement);
  const scene = new T.Scene(); scene.background = new T.Color(0x24313b);
  scene.environment = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new T.DirectionalLight('#fff', 1.4); sun.position.set(1, 4, 3); scene.add(sun);
  const floor = new T.Mesh(new T.PlaneGeometry(40, 40), mat(0x46525b, 0.95)); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; scene.add(floor);
  const camera = new T.PerspectiveCamera(36, 1, 0.05, 40), controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.minDistance = 0.8; controls.maxDistance = 12; controls.maxPolarAngle = 1.5;
  let moved = false; controls.addEventListener('start', () => { moved = true; });

  let group = null, key = '', flows = [], cur = { ic: 0, il: 0, net: 0, tr: 1 };
  const bead = new T.SphereGeometry(1, 12, 8);
  const glow = (c) => new T.MeshBasicMaterial({ color: c });
  const COL = { c: glow(0xff9a3d), l: glow(0x4cb4ff), t: glow(0xffffff) };

  const wire = (pts, r, m, seg = 24, curved = false) => {
    const path = curved ? new T.CatmullRomCurve3(pts, false, 'centripetal') : new T.CurvePath();
    if (!curved) for (let i = 1; i < pts.length; i++) path.add(new T.LineCurve3(pts[i - 1], pts[i]));
    group.add(new T.Mesh(new T.TubeGeometry(path, seg, r, 8), m)); return path;
  };
  const flow = (path, kind, share = 1, gap = 0.14) => {
    const len = path.getLength(), n = Math.min(120, Math.max(3, Math.round(len / gap))), mesh = new T.InstancedMesh(bead, COL[kind], n);
    mesh.frustumCulled = false; group.add(mesh); flows.push({ path, kind, share, n, len, mesh });
  };
  const cableLen = (len) => Math.min(14, Math.max(1, Math.ceil(len / 50)));   // 折り返しの数（50m ごとに 1 本、700m より上は同じ）

  function build(s, c) {
    if (group) { scene.remove(group); group.traverse((o) => { o.geometry?.dispose?.(); if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); } o.dispose?.(); }); }
    group = new T.Group(); scene.add(group); flows = [];
    const big = c.eq === '30', gap = big ? 0.72 : 0.42, busY = big ? 1.12 : 0.62;
    const units = c.l.flatMap((a, i) => Array(s.n[i]).fill(a));
    const kva = c.tr.find(([a]) => a === s.tr)[1];
    const tr = createUnit({ kind: 'tr', cls: c.eq, text: ['耐圧トランス', kva === '13kV' ? '13kV' : `30kV ${kva}`, `${s.tr}mA`] });
    const x0 = -0.35 - units.length * gap; tr.root.position.set(x0, 0, 0); group.add(tr.root);
    const pos = (u) => u.mount.hv.clone().add(u.root.position);
    const th = pos(tr), bz = th.z, end = V(0.35, busY, bz);
    const eY = 0.012, eb = V(0, eY, 0.45);
    wire([V(x0, eY, 0.45), V(0.6, eY, 0.45)], 0.008, EARTH, 2);
    const ground = (u) => { const e = u.mount.e.clone().add(u.root.position); wire([e, V(e.x, e.y, 0.32), V(e.x, eY, eb.z)], 0.005, EARTH, 12); };
    ground(tr);
    // 高圧の渡り線：トランス → リアクトル（並列） → 端末
    let from = V(x0, busY, bz);
    flow(wire([th, from], 0.007, WIRE, 2), 't');
    const xs = units.map((a, i) => {
      const u = createUnit({ kind: 'l', cls: c.eq, text: ['リアクトル', `${a}mA`, `${s.hz}Hz`] }); u.root.position.set(x0 + gap * (i + 1), 0, 0); group.add(u.root); ground(u);
      const h = pos(u), tap = V(h.x, busY, bz);
      flow(wire([from, tap], 0.007, WIRE, 2), 'seg' + i, 1);
      flow(wire([tap, h], 0.007, WIRE, 2), 'l', a / Math.max(1, units.reduce((p, q) => p + q, 0)));
      from = tap; return a;
    });
    flow(wire([from, end], 0.007, WIRE, 2), 'c');
    // 端末（3 心）と架台
    const ty = big ? 0.72 : 0.4, th2 = busY - ty, sp = big ? 0.24 : 0.14, r = big ? 0.026 : 0.018;
    const post = new T.Mesh(new T.BoxGeometry(0.05, ty, 0.05), STAND); post.position.set(0.55, ty / 2, bz - sp); group.add(post);
    const beam = new T.Mesh(new T.BoxGeometry(0.05, 0.05, sp * 2.6), STAND); beam.position.set(0.44, ty - 0.03, bz - sp); group.add(beam);
    const rows = cableLen(s.len), Lx = 1.7, rz = 0.26, off = [[0, 0], [0, r * 2], [r * 1.7, r]];
    for (let p = 0; p < 3; p++) {
      const z = bz - sp * p, hot = p < s.phases;
      const t = new T.Mesh(new T.CylinderGeometry(r * 0.9, r * 1.3, th2, 16), RUB); t.position.set(0.35, ty + th2 / 2, z); group.add(t);
      for (let i = 0; i < 4; i++) { const f = new T.Mesh(new T.CylinderGeometry(r * 1.2, r * 2.3, r * 0.6, 20), RUB); f.position.set(0.35, ty + th2 * (0.25 + i * 0.17), z); group.add(f); }
      if (hot && p) wire([V(0.35, busY, z + sp), V(0.35, busY, z)], 0.007, WIRE, 2);
      if (!hot) wire([V(0.35, busY, z), V(0.27, busY - 0.1, z), V(0.27, eY, z), V(0.27, eY, eb.z)], 0.005, EARTH, 30);
      const [dz, dy] = off[p], y = r + dy, zz = bz - sp + dz, pts = [V(0.35, ty, z), V(0.36, ty * 0.6, z), V(0.5, ty * 0.22, zz), V(0.75, y, zz)];
      for (let k = 0; k < rows; k++) {
        const R = k % 2 === 0, a = R ? 1.0 : 1.0 + Lx, b = R ? 1.0 + Lx : 1.0, zk = zz - k * rz;
        pts.push(V(a, y, zk), V((a + b) / 2, y, zk), V(b, y, zk));
        if (k < rows - 1) pts.push(V(b + (R ? 0.13 : -0.13), y, zk - rz / 2));
      }
      const path = wire(pts, r, SHEATH[p], 40 + rows * 46, true);
      if (hot) { const f = path; flow(f, 'cable', 1, 0.2); }
    }
    if (!moved) home(x0, rows, big);
  }
  let last = null;
  function home(x0, rows, big) {
    last = [x0, rows, big];
    const left = x0 - 0.35, right = 2.85, cx = (left + right) / 2, a = camera.aspect, w = right - left;
    const dist = Math.max(w / 2 / (Math.tan(18 * Math.PI / 180) * a) * 1.1, 2.6) + rows * 0.09;
    const t = V(cx, 0.3, -rows * 0.1); camera.position.set(cx - dist * 0.05, t.y + dist * 0.5, t.z + dist * 0.86); controls.target.copy(t); controls.update();
  }
  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (!moved && last) home(...last); }
  new ResizeObserver(resize).observe(host); resize();

  // 粒：位置＝もとの位置＋電流に比例した往復。大きさも電流に比例。リアクトルは逆向き。
  const m4 = new T.Matrix4(), q = new T.Quaternion();
  function draw(ms) {
    const s = Math.sin(ms / 1000 * 2), ref = Math.max(cur.ic, cur.il, cur.tr, 1);
    let acc = 0; const ls = flows.filter((f) => f.kind === 'l').map((f) => f.share * cur.il);
    for (const f of flows) {
      let i = cur.net, col = COL.t;
      if (f.kind === 'l') { i = -f.share * cur.il; col = COL.l; }
      else if (f.kind === 'c' || f.kind === 'cable') { i = cur.ic; col = COL.c; }
      else if (f.kind.startsWith('seg')) { const k = +f.kind.slice(3); acc = ls.slice(0, k).reduce((a, b) => a + b, 0); i = cur.net + acc; }
      const a = i / ref, size = Math.abs(i) < 1 ? 0 : (f.kind === 'cable' ? 0.03 : 0.013) + 0.018 * Math.abs(a);
      f.mesh.material = col;
      for (let k = 0; k < f.n; k++) {
        const u = (((k + 0.5) / f.n + a * s * 0.22 / f.len) % 1 + 1) % 1, p = f.path.getPointAt(u);
        if (f.kind === 'cable') p.y += 0.035;
        m4.compose(p, q, V(size, size, size)); f.mesh.setMatrixAt(k, m4);
      }
      f.mesh.instanceMatrix.needsUpdate = true;
    }
    controls.update(); renderer.render(scene, camera);
  }
  if (!new URLSearchParams(location.search).has('still')) renderer.setAnimationLoop(draw);
  return { draw, update(s, r, c) {
    const k = JSON.stringify([s.cls, s.phases, s.hz, s.tr, s.n, cableLen(s.len)]);
    if (k !== key) { key = k; build(s, c); }
    cur = { ic: r.ic, il: r.il, net: r.net, tr: s.tr };
  } };
}
