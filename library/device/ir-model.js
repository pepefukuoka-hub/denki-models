// ir-model.js — デジタル絶縁抵抗計の外観（電気機器ライブラリ。学習ラボの模型を移したもの）。
// 形は公開の製品写真・取扱説明書の図から読んだ目安。パネルの文字・液晶は Canvas で描く。ロゴ・形名・認証マークは入れない。数値の表示は教材の模擬。
// makeInsulationTester() → { root, set(状態), probe(), clip(), plug(k), ready }。root の原点は底の中心、正面は +Z、単位 m（実寸）。
//   状態：range（'Ω'|'OFF'|'V'|50|125|250|500|1000）、text（液晶の数字）、unit（'MΩ'|'V'|'Ω'）、over（＞を付ける）、hv（高電圧の印と赤い表示灯）、
//         press（MEASURE キーの右側を押している）、lock（キーを引き起こした＝連続測定）、pass（PASS の印）、leads（true＝リード線を取り出している＝収納の束を消す）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
// 形・陰影・部品の位置は ./ir/ のファイル（学習ラボの Blender の出力をそのまま移した）
const DIR = new URL('./ir/', import.meta.url);
const GLB_URL = new URL('insulation-tester.glb', DIR).href;
const AO_URI = new URL('ao.jpg', DIR).href;
const MOUNT = await (await fetch(new URL('mount.json', DIR))).json();

export const IRM = MOUNT;
const PX = 10;                                    // デカール：1mm＝10px
const LAY = MOUNT.lay;
// ロータリースイッチの目盛の向き（写真から。右＝0°、反時計回り）
export const KNOB_ANG = { 'Ω': 206.6, OFF: 182, V: 161, 50: 139.7, 125: 119, 250: 92.8, 500: 68, 1000: 50 };

const mk = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); draw(c, w, h); const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.cv = cv; t.userData.draw = draw; return t; };
const redraw = t => { const cv = t.userData.cv, c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); t.userData.draw(c, cv.width, cv.height); t.needsUpdate = true; };
const INK = '#eceee8', SANS = '"Helvetica Neue",Arial,sans-serif';
const txt = (c, s, x, y, px, { w = 'bold', a = 'center', col = INK } = {}) => { c.font = `${w} ${px}px ${SANS}`; c.fillStyle = col; c.textAlign = a; c.textBaseline = 'middle'; c.fillText(s, x, y); };

// ---------- 左の灰色の面：LOCK・形名・レンジの目盛 ----------
function drawLeft(c) {
  const [u0, v0] = LAY.left, P = (u, v) => [(u - u0) * PX, (v - v0) * PX];
  c.lineCap = 'round';
  // LOCK（矢印）
  let [x, y] = P(31.8, 2.9); c.strokeStyle = INK; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x - 6, y + 9); c.quadraticCurveTo(x - 4, y - 4, x + 10, y - 6); c.stroke();
  c.beginPath(); c.moveTo(x + 10, y - 6); c.lineTo(x + 3, y - 11); c.moveTo(x + 10, y - 6); c.lineTo(x + 4, y + 1); c.stroke();
  txt(c, 'LOCK', ...P(37.5, 2.7), 21);
  // 形名
  txt(c, 'INSULATION TESTER', ...P(8.5, 43.4), 30, { a: 'left' });   // 形名は入れない
  c.lineWidth = 2; c.beginPath(); c.moveTo(...P(8, 47.4)); c.lineTo(...P(54, 47.4)); c.stroke();
  // レンジの目盛（文字と点）
  const K = LAY.knob, L = [['Ω', 206.6, 24.5, 38], ['OFF', 182, 22.0, 25], ['V', 161, 21.0, 29], ['50V', 139.7, 21.0, 25], ['125V', 119, 21.6, 25], ['250V', 92.8, 21.4, 27], ['500V', 68, 22.6, 22, true], ['1000V', 50, 24.2, 20, true]];
  for (const [s, a, r, px, box] of L) {
    const ra = a * Math.PI / 180, [tx, ty] = P(K[0] + r * Math.cos(ra), K[1] - r * Math.sin(ra));
    const [dx, dy] = P(K[0] + 18.6 * Math.cos(ra), K[1] - 18.6 * Math.sin(ra)); c.fillStyle = INK; c.beginPath(); c.arc(dx, dy, 3.2, 0, 7); c.fill();
    if (box) { c.font = `bold ${px}px ${SANS}`; const w = c.measureText(s).width + 14; c.fillStyle = INK; c.beginPath(); c.roundRect(tx - w / 2, ty - px * 0.62, w, px * 1.24, 5); c.fill(); txt(c, s, tx, ty + 1, px, { col: '#3b3e42' }); }
    else txt(c, s, tx, ty, px);
  }
  // 200mA CONTINUITY（Ω から引いた線）
  const [ox, oy] = P(15.6, 82.2); c.lineWidth = 2; c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox, oy + 52); c.quadraticCurveTo(ox, oy + 66, ox + 14, oy + 66); c.lineTo(ox + 30, oy + 66); c.stroke();
  txt(c, '200mA CONTINUITY', ...P(37.6, 89.3), 23, { w: '600' });
}

// ---------- 黒い板：端子名・液晶の枠・ボタンの名前 ----------
function drawBlack(c) {
  const [u0, v0] = LAY.black, P = (u, v) => [(u - u0) * PX, (v - v0) * PX];
  c.strokeStyle = INK; c.lineWidth = 2.6;
  // 端子名（上面の端子の並びと同じ）：EARTH ─ 600V ─ LINE、注意の印
  let [x, y] = P(94, 2.4); c.beginPath(); c.roundRect(x, y, 13.5 * PX, 4.6 * PX, 5); c.stroke(); txt(c, 'EARTH', x + 6.75 * PX, y + 2.4 * PX, 30);
  [x, y] = P(124.5, 2.4); c.fillStyle = INK; c.beginPath(); c.roundRect(x, y, 14.2 * PX, 4.6 * PX, 5); c.fill(); txt(c, 'LINE', x + 7.1 * PX, y + 2.4 * PX, 30, { col: '#0e0f10' });
  c.lineWidth = 3.4; c.beginPath(); c.moveTo(...P(107.5, 4.7)); c.lineTo(...P(124.5, 4.7)); c.stroke(); txt(c, '600V', ...P(116, 3.3), 22);
  [x, y] = P(110.6, 6.6); c.lineWidth = 2; c.strokeRect(x, y, 12.2 * PX, 4.4 * PX); txt(c, '⚠', x + 2.2 * PX, y + 2.2 * PX, 26); txt(c, '>600V', x + 7.6 * PX, y + 2.3 * PX, 22, { col: '#e8742a' });
  c.strokeStyle = INK; c.beginPath(); c.moveTo(x + 4.4 * PX, y + 4.2 * PX); c.lineTo(x + 11.6 * PX, y + 0.3 * PX); c.stroke();
  const tri = (u, v, col, fill) => { const [a, b] = P(u, v); c.beginPath(); c.moveTo(a, b - 22); c.lineTo(a + 21, b + 16); c.lineTo(a - 21, b + 16); c.closePath(); c.lineWidth = 2.4; if (fill) { c.fillStyle = col; c.fill(); } else { c.strokeStyle = col; c.stroke(); } txt(c, fill ? 'ϟ' : '!', a, b + 3, 22, { col: fill ? '#0e0f10' : col }); };
  tri(143.3, 4.8, INK, false); tri(149.6, 4.8, '#e8742a', true);
  // 液晶の外の白い枠
  [x, y] = P(63.4, 11.5); const [x2, y2] = P(149.1, 55.0); c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.roundRect(x, y, x2 - x, y2 - y, 18); c.stroke();
  // 横線（中央はロゴを入れないで、線だけ）
  c.lineWidth = 2.2; c.beginPath(); c.moveTo(...P(63.4, 60.6)); c.lineTo(...P(149.1, 60.6)); c.stroke();
  // ボタンの名前
  const B = LAY.btn;
  txt(c, 'LIGHT', ...P(B.light[0], 69.6), 26); txt(c, '0Ω ADJ', ...P(B.zero[0], 69.6), 26); txt(c, 'COMP', ...P(B.comp[0], 69.6), 26);
  txt(c, 'ϟ', ...P(B.led[0], 76.6), 30);
  [x, y] = P(B.release[0] - 7.6, 64.8); c.lineWidth = 2; c.fillStyle = INK; c.beginPath(); c.roundRect(x, y, 15.2 * PX, 2.8 * PX, 4); c.fill(); txt(c, '500V/1000V', x + 7.6 * PX, y + 1.45 * PX, 19, { col: '#0e0f10' });
  c.strokeRect(x, y + 2.8 * PX, 15.2 * PX, 2.6 * PX); txt(c, 'RELEASE', x + 7.6 * PX, y + 4.15 * PX, 19);
}

// ---------- MEASURE キーの面（点の凹凸と刻印） ----------
function drawKey(c, w, h) {
  c.fillStyle = '#d6d0c2'; c.fillRect(0, 0, w, h);
  const dots = (x0, y0, nx, ny) => { for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = x0 + i * 24, y = y0 + j * 22; c.fillStyle = '#ebe6da'; c.beginPath(); c.arc(x - 1.5, y - 1.5, 5.5, 0, 7); c.fill(); c.fillStyle = '#b9b4a6'; c.beginPath(); c.arc(x + 1.5, y + 1.5, 5.5, 0, 7); c.fill(); c.fillStyle = '#d0cabb'; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); } };
  dots(w / 2 - 60, 40, 6, 3); dots(w / 2 - 60, h - 84, 6, 3);
  c.font = `600 44px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#ece7dc'; c.fillText('⚠ MEASURE', w / 2 - 1.5, h / 2 - 1.5); c.fillStyle = '#97917f'; c.fillText('⚠ MEASURE', w / 2 + 1.5, h / 2 + 1.5); c.fillStyle = '#c6c0b0'; c.fillText('⚠ MEASURE', w / 2, h / 2);
}

// ---------- 液晶（7セグメントの模擬） ----------
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '', L: 'fed', o: 'gcde', P: 'abfge', E: 'afged', r: 'eg', n: 'ceg', d: 'bcdeg' };
function seg7(c, ch, x, y, w, h, col) {
  const t = w * 0.17, s = SEG[ch] ?? '', k = 0.08 * w;   // 少し斜め
  const S = { a: [[0, 0], [w, 0]], b: [[w, 0], [w, h / 2]], c: [[w, h / 2], [w, h]], d: [[0, h], [w, h]], e: [[0, h / 2], [0, h]], f: [[0, 0], [0, h / 2]], g: [[0, h / 2], [w, h / 2]] };
  c.strokeStyle = col; c.lineWidth = t; c.lineCap = 'round';
  for (const q of s) { const [[x1, y1], [x2, y2]] = S[q], sk = v => (1 - v / h) * k; const g = t * 0.55, hz = y1 === y2;
    c.beginPath(); c.moveTo(x + x1 + sk(y1) + (hz ? g : 0), y + y1 + (hz ? 0 : g)); c.lineTo(x + x2 + sk(y2) - (hz ? g : 0), y + y2 - (hz ? 0 : g)); c.stroke(); }
}
function drawLcd(c, w, h, st) {
  const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, st.light ? '#c9e3f0' : '#b4bcb1'); bg.addColorStop(1, st.light ? '#b6d6e6' : '#a7afa3'); c.fillStyle = bg; c.fillRect(0, 0, w, h);
  if (st.range === 'OFF') return;
  const ink = '#23314a';
  // 上の列：PASS・COMP・電池
  if (st.pass) { c.strokeStyle = ink; c.lineWidth = 3; c.strokeRect(88, 10, 82, 34); txt(c, 'PASS', 129, 28, 28, { col: ink }); }
  txt(c, 'COMP', 222, 28, 26, { col: st.comp ? ink : 'rgba(35,49,74,.0)' });
  c.strokeStyle = ink; c.lineWidth = 3; c.strokeRect(w - 92, 14, 52, 26); c.fillStyle = ink; c.fillRect(w - 40, 21, 6, 12); for (let i = 0; i < 3; i++) c.fillRect(w - 87 + i * 16, 19, 12, 16);
  // 数字（4桁、右寄せ）
  const s = String(st.text ?? '').slice(-5), digits = s.replace('.', ''), dot = s.indexOf('.');
  const dw = 84, dh = 150, gap = 26, x0 = 98, y0 = 74;
  if (st.over) { c.strokeStyle = ink; c.lineWidth = 9; c.beginPath(); c.moveTo(40, 120); c.lineTo(72, 148); c.lineTo(40, 176); c.stroke(); }
  const pad = 4 - digits.length; let k = 0;
  for (let i = 0; i < 4; i++) { const ch = i < pad ? ' ' : digits[k++]; seg7(c, ch, x0 + i * (dw + gap), y0, dw, dh, ink); }
  if (dot > 0) { const i = pad + dot - 1; c.fillStyle = ink; c.beginPath(); c.arc(x0 + i * (dw + gap) + dw + gap / 2, y0 + dh, 7, 0, 7); c.fill(); }
  // 単位・高電圧の印
  txt(c, st.unit || '', w - 58, 210, 52, { col: ink });
  if (st.hv) txt(c, 'ϟ', w - 50, 120, 70, { col: ink });
}

// ---------- 材質 ----------
const DEF = {
  case: { c: 0x35373a, r: 0.62 }, case2: { c: 0x35383b, r: 0.66 }, tray: { c: 0x232528, r: 0.85 }, bump: { c: 0x2a2c2f, r: 0.9 },
  black: { c: 0x0e0f10, r: 0.32 }, ivory: { c: 0xdcd6c8, r: 0.48 }, keyiv: { c: 0xd6d0c2, r: 0.5 }, panelg: { c: 0x55585c, r: 0.6 }, lgreyd: { c: 0x75787b, r: 0.6 }, ivoryd: { c: 0xc4bfb0, r: 0.5 }, blue: { c: 0x4f8bdc, r: 0.32 }, greyk: { c: 0x9da5ad, r: 0.42 },
  ledred: { c: 0x6a0c0c, r: 0.2 }, holeblk: { c: 0x050505, r: 0.9 }, steel: { c: 0xd5d8db, r: 0.25, m: 0.9 },
  lgrey: { c: 0x8e9194, r: 0.55 }, lred: { c: 0xd8322a, r: 0.42 }, lblack: { c: 0x1b1c1d, r: 0.45 }, wred: { c: 0xd23a2c, r: 0.48 }, wblack: { c: 0x18191a, r: 0.5 }, clipblk: { c: 0x17181a, r: 0.5 },
};
const decal = t => new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.02, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
let loading = null;
function load() {
  if (loading) return loading;
  const TL = new THREE.TextureLoader(); const ao = TL.load(AO_URI); ao.flipY = false; ao.channel = 1; ao.colorSpace = THREE.NoColorSpace;
  const cache = {};
  const material = (name, cls, lm) => {
    const key = name + '|' + cls + (lm ? '' : '|n'); if (cache[key]) return cache[key];
    let m;
    if (name === 'acryl') m = new THREE.MeshPhysicalMaterial({ color: 0xf4f8fa, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false });
    else { const d = DEF[name] || { c: 0xff00ff }; m = new THREE.MeshStandardMaterial({ color: d.c, roughness: d.r ?? 0.5, metalness: d.m ?? 0 }); if (cls === 'big' && lm) { m.aoMap = ao; m.aoMapIntensity = 1.0; } if (cls === 'small' && lm) m.vertexColors = true; }
    m.name = key; return (cache[key] = m);
  };
  return (loading = new Promise(res => {
    new GLTFLoader().load(GLB_URL, gltf => {
      const T = {};
      for (const r of gltf.scene.children) {
        const grp = new THREE.Group(); T[r.name] = grp;
        for (const o of [...r.children]) {
          if (!o.isMesh) continue; const [, name, cls] = o.name.split('|'); o.userData.mat = name; o.userData.cls = cls;
          o.material = cls === 'decal' ? null : material(name, cls, cls === 'big' ? !!o.geometry.attributes.uv1 : !!o.geometry.attributes.color);
          if (cls === 'decal') o.renderOrder = 2; if (cls === 'glass') o.renderOrder = 3; grp.add(o);
        }
      }
      res(T);
    }, undefined, e => console.error('insulation-tester', e));
  }));
}

/** 絶縁抵抗計を1台つくる */
export function makeInsulationTester() {
  const root = new THREE.Group(); root.name = 'insulation-tester';
  const st = { range: 500, text: '', unit: 'MΩ', over: false, hv: false, press: false, lock: false, pass: false, comp: false, light: false, leads: false };
  const lcdTex = mk(640, 312, (c, w, h) => drawLcd(c, w, h, st)); const lcdMat = decal(lcdTex); lcdMat.transparent = false;
  const DM = { irleft: decal(mk(560, 920, drawLeft)), irblack: decal(mk(991, 844, drawBlack)), irkey: decal(mk(400, 300, drawKey)), irlcd: lcdMat };
  DM.irkey.transparent = false;
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x6a0c0c, roughness: 0.2, emissive: 0xff2010, emissiveIntensity: 0 });
  let knob = null, key = null, keyPiv = null, tray = null; let keyA = 0, keyTok = 0; const own = g => { g.traverse(o => { if (!o.isMesh) return; if (o.userData.cls === 'decal') o.material = DM[o.userData.mat]; if (o.userData.mat === 'ledred') o.material = ledMat; }); return g; };
  const ready = load().then(T => {
    root.add(own(T.ir.clone(true))); root.add(own(T.ir_plugs.clone(true)));
    tray = own(T.ir_tray.clone(true)); root.add(tray);
    knob = own(T.ir_knob.clone(true)); knob.position.set(...MOUNT.ir_knob); root.add(knob);
    // 測定キー：右の縁が支点。右側を押すと測定、左を引き起こすと右の縁がくぼみへ押し込まれたままになり連続測定（取扱説明書の操作表・製品写真から。支点の細部は推測）
    const KW = 0.040; keyPiv = new THREE.Group(); keyPiv.position.set(MOUNT.ir_key[0] + KW / 2, MOUNT.ir_key[1], MOUNT.ir_key[2]); root.add(keyPiv);
    key = own(T.ir_key.clone(true)); key.position.set(-KW / 2, 0, 0); keyPiv.add(key);
    apply(); return T;
  });
  let lastLcd = '';
  function apply() {
    if (!knob) return;
    knob.rotation.z = ((KNOB_ANG[st.range] ?? 68) - 90) * Math.PI / 180;
    const tA = st.lock ? 1.36 : 0;   // 起こす＝約78°（角度は写真からの目安）。押す＝キーが少し沈む
    keyPiv.position.z = MOUNT.ir_key[2] - (st.press || st.lock ? 0.0012 : 0);
    if (Math.abs(tA - keyA) > 1e-4) { const tok = ++keyTok, from = keyA, t0 = performance.now(), step = () => { if (tok !== keyTok) return; const u = Math.min(1, (performance.now() - t0) / 260); keyA = from + (tA - from) * (1 - (1 - u) ** 3); keyPiv.rotation.y = keyA; if (u < 1) requestAnimationFrame(step); }; step(); }
    tray.visible = !st.leads;
    ledMat.emissiveIntensity = st.hv ? 2.2 : 0; ledMat.color.setHex(st.hv ? 0xff3020 : 0x6a0c0c);
    const sig = JSON.stringify([st.range, st.text, st.unit, st.over, st.hv, st.pass, st.comp, st.light]); if (sig !== lastLcd) { lastLcd = sig; redraw(lcdTex); }
  }
  /** 取り出したリード線の先（テストピン・ワニ口）を1つ複製する。原点＝先端、柄は +Y */
  const part = name => { const g = new THREE.Group(); ready.then(T => { const s = own(T[name].clone(true)); for (const c of [...s.children]) g.add(c); }); return g; };
  return { root, state: st, ready, set(o) { Object.assign(st, o); apply(); }, probe: () => part('ir_probe'), clip: () => part('ir_clip'), plug: k => new THREE.Vector3(...MOUNT.plug[k]), mount: MOUNT };
}
