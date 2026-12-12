// アナログ接地抵抗計の形（電気機器ライブラリ。学習ラボの模型を移したもの。ロゴ・型名は入れない）。
// 参考：メーカーの公開の取扱説明書の「各部の名称」の図。面の左上に測定端子 E・P・C、左に指示計（検流計・電圧計・電池チェック）、
//   その下に切換スイッチ（B・V・Ω）、右に目盛ダイヤル（0〜10〜100〜1000Ω の対数目盛）と上の指標、右下に押しボタン。
//   測り方は交流電位差計式：押しボタンを押しながら目盛ダイヤルを回して検流計の指針を ◇ に合わせ、指標の位置を読む。
// 寸法：かばんの寸法 約210×140×135mm は公表値。面の部品の位置・大きさ・色は図からの目安（推測）。
//   指針は真ん中（◇）が静止の位置、地電圧は ◇ から右へ 0〜30V、電池は右の青い帯（目盛の割り付けは推測）。
// 面は上（local +Y）。面の絵の上の端（local −Z）が端子の側。
// createEarthTester() → { root, set(o), term(k), mount, size, dialU, dialR }
//   set({ needle: −1〜1（0＝◇）, sw: 'B'|'V'|'O', press: bool, dial: Ω の値 })
//   term('E'|'P'|'C')：端子の頭（root の座標）
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const BW = 0.21, BL = 0.14, BH = 0.125;          // かばん（外形）
const FW = 0.196, FL = 0.126, FH = 0.121;         // 本体の面（かばんの口の中で少し下がる）
const V = (x, y, z) => new T.Vector3(x, y, z);
export const SW_POS = ['B', 'V', 'O'];
const DIAL_RANGE = 5.6;                            // 目盛の全周の角度（rad。約320°）
// 目盛ダイヤルの位置（0〜1）。0〜1Ω は等分、1〜1000Ω は対数（三桁対数目盛）
export const dialU = R => R <= 1 ? 0.1 * Math.max(0, R) : Math.min(1, 0.1 + 0.9 * Math.log10(R) / 3);
export const dialR = u => u <= 0.1 ? Math.max(0, u) / 0.1 : Math.pow(10, (Math.min(1, u) - 0.1) / 0.9 * 3);

export function createEarthTester() {
  const root = new T.Group(); root.name = 'earth-tester';
  const M = (c, r = 0.5, m = 0, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
  const rbox = (w, h, d, r, mat, seg = 4) => new T.Mesh(new RoundedBoxGeometry(w, h, d, seg, r), mat);
  const cyl = (r1, r2, h, mat, seg = 32) => new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg), mat);
  const tex = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4; return { cv, g: cv.getContext('2d'), tx }; };

  const BAG = M(0x1c1d1f, 0.78), STITCH = M(0x45464a, 0.8), METAL = M(0xb8bcc0, 0.3, 0.85);
  // ---------- かばん（黒い肩掛け。上のふたは後ろへ垂らす） ----------
  const BB = FH - 0.012;   // 箱の部分の高さ。その上は口のまわりの壁（面が見えるよう中は空ける）
  const bag = rbox(BW, BB, BL, 0.012, BAG); bag.position.y = BB / 2; root.add(bag);
  const WT = 0.007, WH = BH - BB + 0.006;
  for (const [w, d, x, z] of [[BW, WT, 0, BL / 2 - WT / 2], [BW, WT, 0, -BL / 2 + WT / 2], [WT, BL, BW / 2 - WT / 2, 0], [WT, BL, -BW / 2 + WT / 2, 0]]) { const wall = rbox(w, WH, d, 0.0025, BAG); wall.position.set(x, BB - 0.006 + WH / 2, z); root.add(wall); }
  for (const y of [0.02, BH - 0.02]) for (const s of [-1, 1]) { const st = new T.Mesh(new T.BoxGeometry(BW - 0.024, 0.0012, 0.0012), STITCH); st.position.set(0, y, s * (BL / 2 + 0.0003)); root.add(st); }
  for (const s of [-1, 1]) { const ring = new T.Mesh(new T.TorusGeometry(0.009, 0.0016, 8, 24), METAL); ring.rotation.y = Math.PI / 2; ring.position.set(s * (BW / 2 + 0.004), BH - 0.024, 0); root.add(ring);
    const tab = rbox(0.004, 0.024, 0.018, 0.0015, BAG); tab.position.set(s * (BW / 2 + 0.001), BH - 0.014, 0); root.add(tab); }
  const lid = new T.Group(); lid.position.set(0, BH - 0.002, -BL / 2 - 0.004); root.add(lid);
  { const p = rbox(BW + 0.004, 0.006, BL - 0.01, 0.003, BAG); p.position.set(0, 0, -(BL - 0.01) / 2); lid.add(p);
    const tabL = rbox(0.03, 0.004, 0.04, 0.0015, BAG); tabL.position.set(0, -0.004, -BL + 0.0); lid.add(tabL); }
  lid.rotation.x = -Math.PI / 2 - 0.06;   // 後ろへ垂らす
  // ---------- 面（Canvas の絵。200×130 mm に描く） ----------
  const panel = rbox(FW, 0.01, FL, 0.003, M(0x2a2d30, 0.6)); panel.position.y = FH - 0.005; root.add(panel);
  const PX = 6, ft = tex(200 * PX, 130 * PX);
  const face = new T.Mesh(new T.PlaneGeometry(FW - 0.004, FL - 0.004), new T.MeshStandardMaterial({ map: ft.tx, roughness: 0.62 }));
  face.rotation.x = -Math.PI / 2; face.position.set(0, FH + 0.0003, 0); root.add(face);
  const mmToM = (FW - 0.004) / 200;
  const fx = mm => -(FW - 0.004) / 2 + mm * mmToM, fz = mm => -(FL - 0.004) / 2 + mm / 130 * (FL - 0.004);
  const MW = { x: 10, y: 34, w: 72, h: 62 };          // 指示計の窓（mm）
  const PIV = { x: MW.x + MW.w / 2, y: MW.y + MW.h - 9 };
  const MR = 44, MA = 0.62;                          // 目盛の半径（mm）・振れの角度（片側 rad）
  const DC = { x: 145, y: 68 }, DR = 50;             // 目盛ダイヤルの中心・半径（mm）
  {
    const g = ft.g, s = v => v * ft.cv.width / 200;
    g.fillStyle = '#2c2f32'; g.fillRect(0, 0, ft.cv.width, ft.cv.height);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // 端子の枠と文字
    g.strokeStyle = '#8c9298'; g.lineWidth = s(0.6); g.beginPath(); g.roundRect(s(8), s(4), s(76), s(26), s(3)); g.stroke();
    g.fillStyle = '#eef0f0'; g.font = `bold ${s(5)}px sans-serif`; [['E', 22], ['P', 46], ['C', 70]].forEach(([t, x]) => g.fillText(t, s(x), s(26.5)));
    // 指示計の窓（白い目盛板）
    g.fillStyle = '#141618'; g.beginPath(); g.roundRect(s(MW.x - 2), s(MW.y - 2), s(MW.w + 4), s(MW.h + 4), s(3)); g.fill();
    g.fillStyle = '#f4f2ec'; g.beginPath(); g.roundRect(s(MW.x), s(MW.y), s(MW.w), s(MW.h), s(2)); g.fill();
    g.save(); g.beginPath(); g.rect(s(MW.x), s(MW.y), s(MW.w), s(MW.h)); g.clip();
    const cx = s(PIV.x), cy = s(PIV.y), pt = (r, a) => [cx + s(r) * Math.sin(a), cy - s(r) * Math.cos(a)];
    const arc = (r, a, b, col, w) => { g.strokeStyle = col; g.lineWidth = s(w); g.beginPath(); g.arc(cx, cy, s(r), -Math.PI / 2 + a, -Math.PI / 2 + b); g.stroke(); };
    arc(MR, -MA, MA, '#1c1c1c', 0.6);
    arc(MR - 2.6, MA * 0.72, MA * 0.95, '#3a6fd0', 4);                       // 電池の青い帯
    g.fillStyle = '#3a6fd0'; g.font = `bold ${s(3.4)}px sans-serif`; { const [x, y] = pt(MR - 9, MA * 0.84); g.save(); g.translate(x, y); g.rotate(MA * 0.84); g.fillText('BATT', 0, 0); g.restore(); }
    g.strokeStyle = '#c8221c'; g.fillStyle = '#c8221c';                          // 地電圧の赤い目盛（◇ から右へ 0〜30V、等分）
    for (let i = 0; i <= 30; i++) { const a = MA * i / 30, big = i % 10 === 0, mid = i % 5 === 0; g.lineWidth = s(big ? 0.8 : 0.45); const [x1, y1] = pt(MR, a), [x2, y2] = pt(MR + (big ? 4 : mid ? 3 : 1.8), a); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      if (big && i) { g.font = `bold ${s(4.6)}px sans-serif`; const [tx, ty] = pt(MR + 8, a); g.fillText(String(i), tx, ty); } }
    g.font = `bold ${s(4.4)}px sans-serif`; g.fillText('V', s(MW.x + MW.w - 6), s(MW.y + 6));
    g.strokeStyle = '#1c1c1c';                                                    // 検流計の小さな目盛（◇ の左右）
    for (let i = -6; i <= 6; i++) { if (!i) continue; const a = MA * i / 14; g.lineWidth = s(0.45); const [x1, y1] = pt(MR - 0.2, a), [x2, y2] = pt(MR - 2.6, a); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
    { const [x, y] = pt(MR + 4, 0); g.fillStyle = '#111'; g.beginPath(); g.moveTo(x, y - s(3.2)); g.lineTo(x + s(2.3), y); g.lineTo(x, y + s(3.2)); g.lineTo(x - s(2.3), y); g.closePath(); g.fill(); }
    g.lineWidth = s(0.35); g.beginPath(); g.moveTo(s(MW.x + 3), s(MW.y + MW.h - 17)); g.lineTo(s(MW.x + MW.w - 3), s(MW.y + MW.h - 17)); g.stroke();
    g.restore();
    const screw = (x, y, r = 2) => { g.fillStyle = '#a7adb2'; g.beginPath(); g.arc(s(x), s(y), s(r), 0, Math.PI * 2); g.fill(); g.strokeStyle = '#555'; g.lineWidth = s(0.4); g.beginPath(); g.moveTo(s(x - r * 0.7), s(y - r * 0.7)); g.lineTo(s(x + r * 0.7), s(y + r * 0.7)); g.moveTo(s(x + r * 0.7), s(y - r * 0.7)); g.lineTo(s(x - r * 0.7), s(y + r * 0.7)); g.stroke(); };
    screw(8, 115); screw(96, 115); screw(192, 6, 1.6); screw(192, 124, 1.6);
    // 切換スイッチの文字（左から B・V・Ω。並びは推測）
    g.fillStyle = '#eef0f0'; g.font = `bold ${s(5)}px sans-serif`; [['B', 32], ['V', 44], ['Ω', 56]].forEach(([t, x]) => g.fillText(t, s(x), s(105)));
    g.strokeStyle = '#8c9298'; g.lineWidth = s(0.5); g.beginPath(); g.roundRect(s(26), s(109), s(36), s(11), s(1.5)); g.stroke();
    // 押しボタンの左の札
    g.fillStyle = '#d9dcdc'; g.beginPath(); g.roundRect(s(160), s(109), s(15), s(7.5), s(1)); g.fill(); g.fillStyle = '#1c1c1c'; g.font = `bold ${s(3)}px sans-serif`; g.fillText('PUSH', s(167.5), s(112.9));
    g.fillStyle = '#1b1d1f'; g.beginPath(); g.arc(s(DC.x), s(DC.y), s(DR + 1.5), 0, Math.PI * 2); g.fill();   // ダイヤルの受け
    ft.tx.needsUpdate = true;
  }
  // 指示計：枠（立体）の上に、窓の部分の絵をもう一度貼り、ガラスをかぶせる
  { const fr = rbox((MW.w + 5) * mmToM, 0.003, (MW.h + 5) * mmToM, 0.0012, M(0x16181a, 0.5)); fr.position.set(fx(MW.x + MW.w / 2), FH + 0.0009, fz(MW.y + MW.h / 2)); root.add(fr);
    const pg = new T.PlaneGeometry(MW.w * mmToM, MW.h * mmToM); const uv = pg.attributes.uv;
    for (let i = 0; i < uv.count; i++) { uv.setX(i, (MW.x + uv.getX(i) * MW.w) / 200); uv.setY(i, 1 - (MW.y + (1 - uv.getY(i)) * MW.h) / 130); }
    const win = new T.Mesh(pg, new T.MeshStandardMaterial({ map: ft.tx, roughness: 0.6 })); win.rotation.x = -Math.PI / 2; win.position.set(fx(MW.x + MW.w / 2), FH + 0.0026, fz(MW.y + MW.h / 2)); root.add(win);
    const glass = new T.Mesh(new T.PlaneGeometry(MW.w * mmToM, MW.h * mmToM), new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.12, clearcoat: 1 }));
    glass.rotation.x = -Math.PI / 2; glass.position.set(fx(MW.x + MW.w / 2), FH + 0.0042, fz(MW.y + MW.h / 2)); root.add(glass); }
  // 指針（黒。軸は窓の中の下）
  const needle = new T.Group(); needle.position.set(fx(PIV.x), FH + 0.003, fz(PIV.y)); root.add(needle);
  { const len = (MR + 1.5) * mmToM, n = new T.Mesh(new T.BoxGeometry(0.00045, 0.0003, len * 0.55), M(0x111111, 0.4)); n.position.z = -len * 0.72; needle.add(n);
    const base = new T.Mesh(new T.BoxGeometry(0.0012, 0.0003, len * 0.45), M(0x111111, 0.4)); base.position.z = -len * 0.22; needle.add(base);
    const hub = cyl(0.0032, 0.0032, 0.0012, M(0x1a1a1a, 0.4), 20); needle.add(hub); }
  const setNeedle = f => { needle.rotation.y = -MA * Math.max(-1.05, Math.min(1.05, f)); };
  setNeedle(0);
  const zero = cyl(0.0022, 0.0022, 0.0012, M(0x9aa1a6, 0.35, 0.7), 20); zero.position.set(fx(PIV.x), FH + 0.0034, fz(MW.y + MW.h - 3.2)); root.add(zero);   // 零位調整ねじ
  { const sl = new T.Mesh(new T.BoxGeometry(0.003, 0.0006, 0.0005), M(0x222222)); sl.position.y = 0.0008; zero.add(sl); }
  // 測定端子（面の上に立つ、ねじ込みの端子。黒い樹脂の頭）
  const TERM = {};
  [['E', 22], ['P', 46], ['C', 70]].forEach(([k, x]) => {
    const g = new T.Group(); g.position.set(fx(x), FH, fz(14)); root.add(g);
    const base = cyl(0.0075, 0.0085, 0.004, M(0x141517, 0.5), 32); base.position.y = 0.002; g.add(base);
    const post = cyl(0.0022, 0.0022, 0.01, METAL, 16); post.position.y = 0.008; g.add(post);
    const head = cyl(0.0065, 0.0068, 0.009, M(0x18191b, 0.45), 32); head.position.y = 0.016; g.add(head);
    for (let i = 0; i < 16; i++) { const r = new T.Mesh(new T.BoxGeometry(0.0009, 0.008, 0.0012), M(0x101112, 0.5)); const a = i / 16 * Math.PI * 2; r.position.set(Math.cos(a) * 0.0066, 0.016, Math.sin(a) * 0.0066); r.rotation.y = -a; g.add(r); }
    const top = cyl(0.0045, 0.0045, 0.0006, M(0x2a2c2f, 0.35), 24); top.position.y = 0.0206; g.add(top);
    TERM[k] = V(fx(x), FH + 0.021, fz(14));
  });
  // 切換スイッチ（横に動くつまみ）
  const slide = rbox(0.0085, 0.006, 0.0078, 0.0015, M(0xd8dadb, 0.45)); slide.position.set(fx(44), FH + 0.003, fz(114.5)); root.add(slide);
  { const slot = new T.Mesh(new T.BoxGeometry(0.03, 0.0004, 0.0032), M(0x050505, 0.9)); slot.position.set(fx(44), FH + 0.0005, fz(114.5)); root.add(slot);
    const rib = new T.Mesh(new T.BoxGeometry(0.0012, 0.0012, 0.0074), M(0x9a9c9e, 0.5)); rib.position.y = 0.0034; slide.add(rib); }
  const SWX = { B: fx(32), V: fx(44), O: fx(56) };
  // 押しボタン（赤。押すと沈む）
  const btn = new T.Group(); btn.position.set(fx(184), FH, fz(112.7)); root.add(btn);
  { const ring = cyl(0.0078, 0.0082, 0.003, M(0xa9adb1, 0.3, 0.8), 36); ring.position.y = 0.0015; btn.add(ring);
    const cap = cyl(0.0058, 0.006, 0.006, M(0xb0201c, 0.4), 36); cap.position.y = 0.005; btn.add(cap); btn.userData.cap = cap; }
  // 目盛ダイヤル（回る円板と、まん中のつまみ）
  const dial = new T.Group(); dial.position.set(fx(DC.x), FH + 0.0012, fz(DC.y)); root.add(dial);
  const dt = tex(1024, 1024);
  { const g = dt.g, c = 512, k = 510 / DR;
    g.fillStyle = '#ecebe5'; g.beginPath(); g.arc(c, c, 511, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#1c1c1c'; g.fillStyle = '#1c1c1c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const ang = u => -u * DIAL_RANGE, P = (r, a) => [c + r * k * Math.sin(a), c - r * k * Math.cos(a)];
    const tick = (R, len, w) => { const a = ang(dialU(R)); const [x1, y1] = P(DR - 1, a), [x2, y2] = P(DR - 1 - len, a); g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    const lab = (R, t, r, sz) => { const a = ang(dialU(R)); const [x, y] = P(r, a); g.save(); g.translate(x, y); g.rotate(a); g.font = `bold ${sz * k}px sans-serif`; g.fillText(t, 0, 0); g.restore(); };
    for (let i = 0; i <= 10; i++) tick(i / 10, i % 5 ? 2.6 : 5, i % 5 ? 3 : 6);
    for (const d of [1, 10, 100]) for (let m = 1; m < 10.001; m = +(m + (m < 2 ? 0.1 : m < 5 ? 0.2 : 0.5)).toFixed(2)) { const R = d * m, big = Math.abs(m - Math.round(m)) < 1e-6, ten = m === 1 || m === 10;
      tick(R, ten ? 7.5 : big ? 5 : 2.6, ten ? 8 : big ? 5.5 : 3); }
    lab(0, '0', DR - 12, 6); lab(0.5, '0.5', DR - 11, 4.4);
    for (const R of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]) lab(R, String(R), DR - 13, [1, 10, 100, 1000].includes(R) ? 6.4 : 5.2);
    g.font = `bold ${5 * k}px sans-serif`; g.fillText('Ω', c, c + 28 * k);
    g.lineWidth = 5; g.beginPath(); g.arc(c, c, (DR - 19) * k, -Math.PI / 2 - DIAL_RANGE, -Math.PI / 2); g.stroke();
    dt.tx.needsUpdate = true; }
  { const disc = new T.Mesh(new T.CircleGeometry(DR * mmToM, 96), new T.MeshStandardMaterial({ map: dt.tx, roughness: 0.5 })); disc.rotation.x = -Math.PI / 2; dial.add(disc);
    const rim = new T.Mesh(new T.CylinderGeometry(DR * mmToM, DR * mmToM, 0.003, 96, 1, true), M(0xc9c8c1, 0.5)); rim.position.y = -0.0015; dial.add(rim);
    const knob = cyl(0.016, 0.0175, 0.014, M(0x17181a, 0.42), 48); knob.position.y = 0.007; dial.add(knob);
    for (let i = 0; i < 30; i++) { const r = new T.Mesh(new T.BoxGeometry(0.0013, 0.012, 0.0018), M(0x0e0f10, 0.5)); const a = i / 30 * Math.PI * 2; r.position.set(Math.cos(a) * 0.0168, 0.007, Math.sin(a) * 0.0168); r.rotation.y = -a; dial.add(r); }
    const top = cyl(0.0145, 0.0145, 0.0008, M(0x26282b, 0.35), 48); top.position.y = 0.0142; dial.add(top);
    const fin = rbox(0.004, 0.006, 0.022, 0.0015, M(0x17181a, 0.42)); fin.position.set(0, 0.0172, 0); dial.add(fin); }
  // 指標（ダイヤルの上の端に固定。透明の板に赤い線、ねじ2本）
  { const g = new T.Group(); g.position.set(fx(DC.x), FH + 0.0045, fz(DC.y - DR + 4)); root.add(g);
    const plate = rbox(0.017, 0.0016, 0.018, 0.001, new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, transparent: true, opacity: 0.3 })); g.add(plate);
    const line = new T.Mesh(new T.BoxGeometry(0.0006, 0.0004, 0.013), M(0xd01c18, 0.4)); line.position.set(0, 0.001, 0.002); g.add(line);
    const post = rbox(0.016, 0.005, 0.007, 0.001, M(0x1c1d1f, 0.45)); post.position.set(0, -0.0012, -0.008); g.add(post);
    for (const s of [-1, 1]) { const sc = cyl(0.0017, 0.0017, 0.0012, METAL, 16); sc.position.set(s * 0.0045, 0.0018, -0.008); g.add(sc); } }

  // 回す向きの案内（ダイヤルのまわりに浮かせた矢印。時計回り＝値が大きくなる。向きは教材の決め事で推測）
  const hint = new T.Group(); hint.position.set(fx(DC.x), FH + 0.03, fz(DC.y)); root.add(hint); hint.visible = false;
  { const r = (DR + 4) * mmToM, mat = new T.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.9, depthTest: false });
    const arc = new T.Mesh(new T.TorusGeometry(r, 0.0016, 8, 64, Math.PI * 1.1), mat); arc.rotation.x = -Math.PI / 2; arc.rotation.z = Math.PI * 0.2; arc.renderOrder = 6; hint.add(arc);
    // 矢じり（時計回りの先＝上から見て右回り）
    const a1 = -Math.PI * 0.2;   // 弧の終わり（上から見た角度。x＝cos、z＝−sin の向きで置く）
    const cone = new T.Mesh(new T.ConeGeometry(0.0045, 0.011, 16), mat); cone.renderOrder = 6;
    cone.position.set(Math.cos(a1) * r, 0, -Math.sin(a1) * r); cone.rotation.set(Math.PI / 2, 0, 0); cone.rotation.order = 'YXZ'; cone.rotation.y = a1 + Math.PI; hint.add(cone);
    const a0 = Math.PI * 0.9; const cone2 = cone.clone(); cone2.position.set(Math.cos(a0) * r, 0, -Math.sin(a0) * r); cone2.rotation.y = a0; hint.add(cone2); }   // 両端に矢じり（右回り＝大きく、左回り＝小さく）
  const st = { sw: 'O', press: false };
  function set(o = {}) {
    if ('needle' in o) setNeedle(o.needle);
    if ('sw' in o) { st.sw = o.sw; slide.position.x = SWX[o.sw] ?? SWX.O; }
    if ('press' in o) { st.press = !!o.press; btn.userData.cap.position.y = st.press ? 0.0028 : 0.005; }
    if ('dial' in o) dial.rotation.y = -dialU(o.dial) * DIAL_RANGE;
    if ('hint' in o) hint.visible = !!o.hint;
  }
  set({ sw: 'O', dial: 10 });
  const term = k => TERM[k].clone();
  const mount = { face: V(0, FH, 0), dial: dial.position.clone(), btn: btn.position.clone(), meter: V(fx(MW.x + MW.w / 2), FH, fz(MW.y + MW.h / 2)),
    sw: V(fx(44), FH + 0.006, fz(114.5)), zero: zero.position.clone(), index: V(fx(DC.x), FH + 0.005, fz(DC.y - DR + 4)) };   // ライブラリの「各部の名前」の部品の位置
  return { root, set, term, mount, size: { W: BW, L: BL, H: BH }, dialU, dialR, dial, btn, hint, DIAL_RANGE };
}
