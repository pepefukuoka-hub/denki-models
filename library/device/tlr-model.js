// 耐圧トランスと補償リアクトル（30kV 級・13kV 級）の形（電気機器ライブラリ。ロゴ・型名は入れない）。
// 寸法（幅×奥行×高さ mm）はメーカーの製品ページの値：
//   30kV 級リアクトル 300mA：460×320×600（約 68kg）／30kV 級トランス 5kVA：380×380×800（約 98kg）
//   13kV 級リアクトル：200×200×345（約 18.5kg）／13kV 級トランス：200×200×340（約 17kg）
// ブッシングの大きさ・端子の並び・色と、ほかの容量の寸法は推測。
// createUnit({ kind:'tr'|'l', cls:'30'|'13', text:[…] }) → { root, mount }。mount は root の中の位置。
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const M = (c, r = 0.5, m = 0) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const MAT = { tr: M(0xc9ccc4, 0.5, 0.2), l: M(0x9fb4bd, 0.5, 0.2), lid: M(0x7c868b, 0.5, 0.4), metal: M(0xb9bec2, 0.3, 0.85),
  porc: M(0x8a4b32, 0.25, 0.05), black: M(0x16191b, 0.5), green: M(0x2f8a4a, 0.5), white: M(0xe8e8e2, 0.5), rubber: M(0x1d1f21, 0.85) };
export const SIZE = { tr30: [0.38, 0.38, 0.8], l30: [0.46, 0.32, 0.6], tr13: [0.2, 0.2, 0.34], l13: [0.2, 0.2, 0.345] };

export function textFace(w, h, lines, o = {}) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * h / w);
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.fillStyle = o.bg ?? '#eef0ec'; g.fillRect(0, 0, W, H);
  if (o.border !== false) { g.strokeStyle = '#555'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6); }
  g.fillStyle = o.color ?? '#23292c'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const s = H / (lines.length + 0.5);
  lines.forEach((t, i) => { g.font = `bold ${s * 0.72}px sans-serif`; g.fillText(t, W / 2, s * (i + 0.75), W * 0.92); });
  const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
  return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: tx, roughness: 0.7 }));
}

export function createUnit({ kind, cls = '30', text }) {
  const [W, D, H] = SIZE[kind + cls], big = cls === '30', k = big ? 1 : 0.55;
  const root = new T.Group(), mount = {};
  const add = (geo, mat, x, y, z) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); root.add(m); return m; };
  const cyl = (r1, r2, h, mat, x, y, z, seg = 28) => add(new T.CylinderGeometry(r1, r2, h, seg), mat, x, y, z);
  const foot = 0.03 * k, bushH = 0.26 * (big ? (kind === 'tr' ? 1.15 : 0.85) : 0.42), tank = H - foot - bushH;
  const top = foot + tank;
  add(new RoundedBoxGeometry(W * 0.94, tank, D * 0.94, 3, 0.012 * k), MAT[kind], 0, foot + tank / 2, 0);
  add(new T.BoxGeometry(W, 0.014 * k, D), MAT.lid, 0, top, 0);
  for (const s of [-1, 1]) {
    add(new T.BoxGeometry(0.04 * k, foot, D * 0.9), MAT.rubber, s * W * 0.36, foot / 2, 0);
    const h = add(new T.TorusGeometry(0.045 * k, 0.008 * k, 8, 20, Math.PI), MAT.metal, s * W * 0.47, top - 0.09 * k, 0); h.rotation.y = Math.PI / 2;
  }
  // 高圧ブッシング（奥）
  const bz = -D * 0.16, y0 = top + 0.007 * k, body = bushH - 0.045 * k;
  cyl(0.024 * k, 0.03 * k, body, MAT.porc, 0, y0 + body / 2, bz);
  const n = big ? 6 : 3;
  for (let i = 0; i < n; i++) cyl(0.028 * k, 0.05 * k, 0.012 * k, MAT.porc, 0, y0 + body * (i + 0.6) / n, bz);
  cyl(0.008 * k, 0.008 * k, 0.034 * k, MAT.metal, 0, y0 + body + 0.015 * k, bz, 12);
  cyl(0.015 * k, 0.015 * k, 0.009 * k, MAT.metal, 0, y0 + body + 0.018 * k, bz, 6);
  mount.hv = new T.Vector3(0, y0 + body + 0.024 * k, bz);
  // 低圧側の端子（手前のふたの上）
  const term = (key, name, x, mat) => {
    const z = D * 0.33, y = top + 0.007 * k;
    cyl(0.013 * k, 0.015 * k, 0.014 * k, mat, x, y + 0.007 * k, z); cyl(0.007 * k, 0.007 * k, 0.02 * k, MAT.metal, x, y + 0.022 * k, z, 12);
    const l = textFace(0.034 * k, 0.02 * k, [name], { border: false }); l.rotation.x = -Math.PI / 2; l.position.set(x, y + 0.001, z + 0.028 * k); root.add(l);
    mount[key] = new T.Vector3(x, y + 0.024 * k, z);
  };
  if (kind === 'tr') { term('u', 'U', -W * 0.36, MAT.black); term('v', 'V', -W * 0.18, MAT.black); }
  term('l', 'L', W * 0.14, MAT.white); term('e', 'E', W * 0.34, MAT.green);
  // 封印栓（空気抜き）
  cyl(0.012 * k, 0.012 * k, 0.02 * k, MAT.metal, -W * 0.36, top + 0.016 * k, -D * 0.3, 6);
  mount.plug = new T.Vector3(-W * 0.36, top + 0.026 * k, -D * 0.3);
  // 銘板（正面）
  const pw = W * 0.6, np = textFace(pw, pw * 0.5, text); np.position.set(0, foot + tank * 0.56, D * 0.47 + 0.001); root.add(np);
  mount.np = np.position.clone();
  mount.tank = new T.Vector3(W * 0.4, foot + tank * 0.2, D * 0.47);
  return { root, mount, size: [W, D, H] };
}
