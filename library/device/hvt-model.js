// 耐圧トランス（トランス部・トランス制御部の2台組）の形（電気機器ライブラリ。ロゴ・型名は入れない）。
// 参考：メーカー公開の取扱説明書（第5版）p5「各部の名称」の図。
//   トランス部：240×240×365mm の箱にキャスター（高さ 65mm）。上の面の左奥に 12000V 高圧出力端子、真ん中に銘板、
//     手前の左に 120V 端子 2 つ、右に E 端子。左右の側面にパッチン錠と取っ手。
//   トランス制御部：上の面の左奥に電流計（mA）、右奥に高圧端子用の空きスペース、右手前にコード収納ケース、
//     左手前の小さな盤に S.POINT ADJ.・電流計レンジ切換（500mA/50mA）・PUN コネクタ・120V コネクタ・アース端子・T.E 端子。
// 寸法：トランス部の 240×240×(365+65) は図の寸法。制御部の高さ、部品の大きさ・色は図からの目安（推測）。
// 面は上（+Y）、図の下の辺が手前（+Z）。
// createHVT() → { root, set(o), mount }
//   set({ needle: 0〜1（電流計の振れ）, range: '500'|'50', adj: 0〜1（S.POINT ADJ. の位置。0＝Min 1＝Max） })
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createNeedle } from './needle.js';

const M = (c, r = 0.5, m = 0, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
const rbox = (w, h, d, r, mat) => new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
const cyl = (r1, r2, h, mat, seg = 28) => new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg), mat);
const CASE = M(0xc9ccc4, 0.55, 0.2), PANEL = M(0xd8dad3, 0.6, 0.1), DARK = M(0x23272a, 0.5, 0.1);
const METAL = M(0xb9bec2, 0.3, 0.85), BLACK = M(0x16191b, 0.5), RUBBER = M(0x1d1f21, 0.85), RED = M(0xc23b2c, 0.5);
const PORC = M(0xf1efe6, 0.25, 0.05);

function textPlane(w, h, draw, px = 1600) {
  const cv = document.createElement('canvas'); cv.width = Math.round(w * px); cv.height = Math.round(h * px);
  const g = cv.getContext('2d'); draw(g, cv.width, cv.height);
  const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: tx, roughness: 0.7, transparent: true }));
  m.rotation.x = -Math.PI / 2; return m;
}
function label(parent, text, x, y, z, size = 0.012, w = 0.06) {
  const m = textPlane(w, size * 1.6, (g, W, H) => { g.fillStyle = '#1d2326'; g.font = `bold ${H * 0.62}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2); });
  m.position.set(x, y, z); parent.add(m); return m;
}
function terminal(parent, x, y, z, mat = BLACK) {   // ねじ締めの端子（頭金属）
  const g = new T.Group(); g.position.set(x, y, z); parent.add(g);
  const b = cyl(0.009, 0.01, 0.006, mat); b.position.y = 0.003; g.add(b);
  const k = cyl(0.006, 0.006, 0.012, METAL, 16); k.position.y = 0.01; g.add(k);
  return g;
}
function connector(parent, x, y, z, pins = 5) {   // 丸いコネクタ（ふた付きの受け口）
  const g = new T.Group(); g.position.set(x, y, z); parent.add(g);
  const r = cyl(0.014, 0.014, 0.006, METAL); r.position.y = 0.003; g.add(r);
  const f = cyl(0.011, 0.011, 0.007, DARK); f.position.y = 0.004; g.add(f);
  for (let i = 0; i < pins; i++) { const a = i / pins * Math.PI * 2, p = cyl(0.0012, 0.0012, 0.008, METAL, 8); p.position.set(Math.cos(a) * 0.006, 0.005, Math.sin(a) * 0.006); g.add(p); }
  return g;
}

export function createHVT() {
  const root = new T.Group(); root.name = '耐圧トランス';
  const mount = {};
  // ================= トランス部 =================
  const tr = new T.Group(); tr.name = 'トランス部'; tr.position.set(-0.17, 0, 0); root.add(tr);
  const CH = 0.065, BW = 0.24, BH = 0.365;
  const body = rbox(BW, BH, BW, 0.006, CASE); body.position.y = CH + BH / 2; tr.add(body);
  const top = CH + BH;
  const lid = rbox(BW - 0.012, 0.004, BW - 0.012, 0.002, PANEL); lid.position.y = top + 0.001; tr.add(lid);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {   // キャスター
    const c = new T.Group(); c.position.set(sx * 0.085, 0, sz * 0.085); tr.add(c);
    const fork = rbox(0.03, 0.03, 0.02, 0.003, METAL); fork.position.y = CH - 0.018; c.add(fork);
    const wheel = cyl(0.026, 0.026, 0.018, RUBBER); wheel.rotation.z = Math.PI / 2; wheel.position.set(0, 0.026, 0.008); c.add(wheel);
  }
  for (const sx of [-1, 1]) {   // 側面のパッチン錠・取っ手
    const h = new T.Mesh(new T.TorusGeometry(0.03, 0.005, 8, 20, Math.PI), METAL); h.rotation.set(0, Math.PI / 2, Math.PI); h.position.set(sx * (BW / 2 + 0.004), CH + 0.24, 0); tr.add(h);
    for (const sz of [-1, 1]) { const l = rbox(0.008, 0.03, 0.022, 0.002, METAL); l.position.set(sx * (BW / 2 + 0.003), CH + 0.3, sz * 0.045); tr.add(l); }
  }
  // 12000V 高圧出力端子（左奥）：がいしと端子金具
  const bush = new T.Group(); bush.position.set(-0.07, top + 0.003, -0.07); tr.add(bush);
  { const base = cyl(0.03, 0.032, 0.008, PANEL); base.position.y = 0.004; bush.add(base);
    for (let i = 0; i < 3; i++) { const s = cyl(0.022 - i * 0.002, 0.024 - i * 0.002, 0.01, PORC); s.position.y = 0.012 + i * 0.012; bush.add(s);
      const f = cyl(0.027 - i * 0.002, 0.027 - i * 0.002, 0.003, PORC); f.position.y = 0.018 + i * 0.012; bush.add(f); }
    const stud = cyl(0.005, 0.005, 0.022, METAL, 12); stud.position.y = 0.055; bush.add(stud);
    const nut = cyl(0.009, 0.009, 0.006, METAL, 6); nut.position.y = 0.06; bush.add(nut);
    const warn = textPlane(0.03, 0.026, (g, W, H) => { g.fillStyle = '#f3c44e'; g.beginPath(); g.moveTo(W / 2, 2); g.lineTo(W - 2, H - 2); g.lineTo(2, H - 2); g.closePath(); g.fill(); g.strokeStyle = '#1d2326'; g.lineWidth = W * 0.05; g.stroke(); g.fillStyle = '#1d2326'; g.font = `bold ${H * 0.55}px sans-serif`; g.textAlign = 'center'; g.fillText('⚡', W / 2, H * 0.82); });
    warn.position.set(0.055, 0.0035, 0); bush.add(warn); }
  mount.hv = new T.Vector3(-0.17 - 0.07, top + 0.06, -0.07);
  label(tr, '12000V', -0.07, top + 0.0035, -0.022, 0.009, 0.045);
  // 銘板（真ん中）
  const np = textPlane(0.064, 0.034, (g, W, H) => { g.fillStyle = '#eef0ec'; g.fillRect(0, 0, W, H); g.strokeStyle = '#555'; g.lineWidth = 3; g.strokeRect(2, 2, W - 4, H - 4); g.fillStyle = '#333'; g.font = `${H * 0.2}px sans-serif`; g.textAlign = 'left';
    ['耐圧トランス 5kVA', '一次 AC0〜120V', '二次 AC0〜12000V', '417mA 30分定格'].forEach((t, i) => g.fillText(t, W * 0.08, H * (0.27 + i * 0.21))); });
  np.position.set(0.03, top + 0.0035, -0.005); tr.add(np); mount.np = new T.Vector3(-0.17 + 0.03, top + 0.004, -0.005);
  // 120V 端子 2 つ（手前左）・E 端子（手前右）
  terminal(tr, -0.09, top + 0.003, 0.085); terminal(tr, -0.06, top + 0.003, 0.085, M(0x2e57a8, 0.5));
  terminal(tr, 0.085, top + 0.003, 0.085, M(0x2f8a4a, 0.5));
  label(tr, '120V', -0.075, top + 0.0035, 0.106, 0.009, 0.04); label(tr, 'E', 0.085, top + 0.0035, 0.106, 0.009, 0.02);
  mount.p120 = new T.Vector3(-0.17 - 0.075, top + 0.01, 0.085); mount.e = new T.Vector3(-0.17 + 0.085, top + 0.01, 0.085);
  label(tr, '手前', 0, CH + BH - 0.03, BW / 2 + 0.0005, 0.012, 0.04).rotation.set(0, 0, 0);

  // ================= トランス制御部 =================
  const cu = new T.Group(); cu.name = 'トランス制御部'; cu.position.set(0.17, 0, 0); root.add(cu);
  const UH = 0.15;   // 高さは推測
  const ub = rbox(BW, UH, BW, 0.006, CASE); ub.position.y = UH / 2; cu.add(ub);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const f = cyl(0.012, 0.013, 0.006, RUBBER); f.position.set(sx * 0.09, -0.003, sz * 0.09); cu.add(f); }
  cu.position.y = 0.006;
  const face = rbox(BW - 0.014, 0.004, BW - 0.014, 0.002, PANEL); face.position.y = UH + 0.001; cu.add(face);
  const U = UH + 0.003;
  // 電流計（左奥）
  const meterBox = rbox(0.14, 0.012, 0.11, 0.004, BLACK); meterBox.position.set(-0.035, U + 0.004, -0.045); cu.add(meterBox);
  const dialT = textPlane(0.128, 0.09, (g, W, H) => {
    g.fillStyle = '#f6f3e6'; g.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H * 0.95, r = W * 0.42; g.strokeStyle = '#222'; g.lineWidth = W * 0.006;
    g.beginPath(); g.arc(cx, cy, r, Math.PI * 1.22, Math.PI * 1.78); g.stroke();
    for (let i = 0; i <= 50; i++) { const a = Math.PI * (1.22 + 0.56 * i / 50), L = i % 10 ? r * 0.05 : r * 0.1;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * (r - L), cy + Math.sin(a) * (r - L)); g.stroke();
      if (i % 10 === 0) { g.fillStyle = '#222'; g.font = `${H * 0.09}px sans-serif`; g.textAlign = 'center'; g.fillText(String(i / 10 * 100), cx + Math.cos(a) * (r + W * 0.05), cy + Math.sin(a) * (r + W * 0.05)); } }
    g.fillStyle = '#222'; g.font = `bold ${H * 0.16}px sans-serif`; g.textAlign = 'center'; g.fillText('mA', cx, H * 0.62);
  });
  dialT.position.set(-0.035, U + 0.0106, -0.045); cu.add(dialT);
  const pivot = new T.Group(); pivot.position.set(-0.035, U + 0.012, -0.045 + 0.04); cu.add(pivot);
  const needle = new T.Mesh(new T.BoxGeometry(0.0012, 0.0008, 0.05), BLACK); needle.position.z = -0.025; pivot.add(needle);
  const glass = new T.Mesh(new T.PlaneGeometry(0.13, 0.095), new T.MeshPhysicalMaterial({ color: 0xdfeceb, transparent: true, opacity: 0.12, roughness: 0.1, depthWrite: false }));
  glass.rotation.x = -Math.PI / 2; glass.position.set(-0.035, U + 0.0125, -0.045); cu.add(glass);
  mount.meter = new T.Vector3(0.17 - 0.035, U + 0.012, -0.04);
  // 高圧端子用の空きスペース（右奥、斜線）
  const hatch = textPlane(0.06, 0.06, (g, W, H) => { g.fillStyle = '#d8dad3'; g.fillRect(0, 0, W, H); g.strokeStyle = '#7d8286'; g.lineWidth = W * 0.02; for (let i = -W; i < W * 2; i += W * 0.1) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + H, H); g.stroke(); } g.strokeRect(0, 0, W, H); });
  hatch.position.set(0.075, U + 0.0005, -0.06); cu.add(hatch);
  // コード収納ケース（右手前）
  const pocket = rbox(0.06, 0.02, 0.1, 0.008, M(0x3a3f42, 0.75)); pocket.position.set(0.075, U + 0.008, 0.04); cu.add(pocket);
  const flap = rbox(0.05, 0.004, 0.035, 0.003, M(0x2b2f31, 0.7)); flap.position.set(0.075, U + 0.019, 0.01); cu.add(flap);
  mount.pocket = new T.Vector3(0.17 + 0.075, U + 0.02, 0.01);
  // 左手前の小さな盤
  const sub = rbox(0.13, 0.004, 0.085, 0.002, M(0xe3e4de, 0.6)); sub.position.set(-0.04, U + 0.002, 0.065); cu.add(sub);
  const S = U + 0.004;
  const adj = new T.Group(); adj.position.set(-0.08, S, 0.06); cu.add(adj);   // S.POINT ADJ.（つまみ）
  { const ring = cyl(0.02, 0.02, 0.004, METAL); ring.position.y = 0.002; adj.add(ring);
    const knob = cyl(0.014, 0.015, 0.014, BLACK); knob.position.y = 0.011; adj.add(knob);
    const mark = new T.Mesh(new T.BoxGeometry(0.002, 0.001, 0.011), M(0xffffff, 0.4)); mark.position.set(0, 0.0185, -0.006); adj.add(mark); 
    const pick = new T.Mesh(new T.SphereGeometry(0.024, 8, 6), new T.MeshBasicMaterial()); pick.visible = false; pick.position.y = 0.01;   // 小さいつまみをさわりやすくする当たり判定
    pick.userData.rtControl = { which: 'hvt', hit: { k: 'rot', id: 'hvAdj' } }; adj.add(pick); }
  label(cu, 'S.POINT ADJ', -0.08, S + 0.0004, 0.089, 0.007, 0.075);
  mount.adj = new T.Vector3(0.17 - 0.08, S + 0.015, 0.06);
  const sw = new T.Group(); sw.position.set(-0.038, S, 0.05); cu.add(sw);   // 電流計レンジ切換（トグル）
  { const b = cyl(0.005, 0.005, 0.004, METAL, 12); b.position.y = 0.002; sw.add(b); }
  const lever = new T.Group(); lever.position.y = 0.004; sw.add(lever);
  { const l = cyl(0.0016, 0.0022, 0.016, METAL, 10); l.position.y = 0.008; lever.add(l); }
  label(cu, '500mA', -0.038, S + 0.0004, 0.036, 0.006, 0.03); label(cu, '50mA', -0.038, S + 0.0004, 0.065, 0.006, 0.03);
  mount.range = new T.Vector3(0.17 - 0.038, S + 0.01, 0.05);
  { const pick = new T.Mesh(new T.SphereGeometry(0.022, 8, 6), new T.MeshBasicMaterial()); pick.visible = false; pick.position.y = 0.008;   // 小さいトグルを押しやすくする当たり判定
    pick.userData.rtControl = { which: 'hvt', hit: { k: 'toggle', id: 'hvRange' } }; sw.add(pick); }
  connector(cu, -0.06, S, 0.088); label(cu, 'PUN', -0.06, S + 0.0004, 0.1045, 0.006, 0.02);
  connector(cu, -0.025, S, 0.088, 3); label(cu, '120V', -0.025, S + 0.0004, 0.1045, 0.006, 0.02);
  mount.pun = new T.Vector3(0.17 - 0.06, S + 0.008, 0.088); mount.c120 = new T.Vector3(0.17 - 0.025, S + 0.008, 0.088);
  terminal(cu, 0.005, S, 0.045, M(0x2f8a4a, 0.5)); label(cu, '⏚', 0.005, S + 0.0004, 0.06, 0.008, 0.02);
  terminal(cu, 0.005, S, 0.08); label(cu, 'T.E', 0.005, S + 0.0004, 0.095, 0.006, 0.02);
  mount.earth = new T.Vector3(0.17 + 0.005, S + 0.01, 0.045); mount.te = new T.Vector3(0.17 + 0.005, S + 0.01, 0.08);

  const nd = createNeedle();   // 針は少し遅れて追いかけ、少し行き過ぎて止まる
  let goal = 0, lastT = performance.now();
  function set(o) {
    const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (o.needle !== undefined) goal = Math.min(1.05, Math.max(0, o.needle));
    pivot.rotation.y = 0.88 - 1.76 * Math.min(1.05, Math.max(-0.02, nd.step(goal, dt)));   // 目盛の 0（左）〜いっぱい（右）
    if (o.range !== undefined) lever.rotation.x = o.range === '50' ? 0.45 : -0.45;
    if (o.adj !== undefined) adj.rotation.y = -2.4 + 4.8 * o.adj;   // 時計方向いっぱいで Min、反時計方向いっぱいで Max
    // 毎コマ呼ばれない画面（各部の名前など）でも、針が止まるまで動かす
    if (!queued && Math.abs(nd.value - goal) > 0.001) { queued = true; requestAnimationFrame(() => { queued = false; set({}); }); }
  }
  let queued = false;
  set({ needle: 0, range: '500', adj: 1 });
  return { root, set, mount };
}
