// SOG制御装置（DGCL-R3-J）の端子台の線とワニ口クリップを描く
// view3d.js（シミュレータの3D）と games/sagyouin（ゲーム）で共通に使う。
//   tv：SIM.terminalView() の形 { wires:{端子:色}, off:[外した線], tape:[テープを巻いた線], clips:[{t,col,tag}] }
//   tpos：端子のねじの位置（group と同じ座標系、glTF：Y が上、正面が +Z）
// 戻り値：クリップのコードの先（group の座標）。ゲームはここから試験器までコードを延ばす

export const TERMINALS = ['Z1', 'Z2', 'Y1', 'T', 'P1', 'P2', 'Va', 'Vb', 'Vc', 'Bc', 'B1', 'B2', 'B3', 'Kt', 'Lt'];

export function drawTerminal(THREE, group, tpos, tv, { bottom = 0.012, tail = true } = {}) {
  group.children.slice().forEach((c) => { c.geometry?.dispose(); group.remove(c); });
  const matCache = group.userData.matCache ??= {};
  const mat = (col, metal = false) => (matCache[col + metal] ??= new THREE.MeshStandardMaterial({ color: col, roughness: metal ? 0.3 : 0.55, metalness: metal ? 0.9 : 0.0 }));
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const tube = (pts, r, col) => {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, r, 10, false), mat(col));
    group.add(m); return m;
  };
  const box = (w, h, d, col, metal, pos, rotX = 0, parent = group) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(col, metal));
    m.position.copy(pos); m.rotation.x = rotX; parent.add(m); return m;
  };
  const BOTTOM = bottom;
  const WR = 0.0016;
  for (const [t, col] of Object.entries(tv.wires)) {
    const p = tpos[t]; if (!p) continue;
    if (tv.off.includes(t)) {
      // 外した線：端子から離して横に曲げ、先にテープ（または裸の銅線）
      const side = ['P1', 'Va'].includes(t) ? -1 : t === 'Vb' ? 0 : 1;
      const end = V(p.x + side * 0.012, p.y - 0.022, p.z + 0.02);
      tube([V(p.x, BOTTOM, p.z + 0.004), V(p.x, p.y - 0.05, p.z + 0.008), V(end.x, end.y - 0.012, end.z - 0.004), end], WR, col);
      if (tv.tape.includes(t)) {
        const tp = new THREE.Mesh(new THREE.CylinderGeometry(WR * 1.9, WR * 1.9, 0.009, 12), mat('#1a1a1a'));
        tp.position.copy(end); group.add(tp);
      } else {
        const cu = new THREE.Mesh(new THREE.CylinderGeometry(WR * 0.7, WR * 0.7, 0.005, 8), mat('#c47a2c', true));
        cu.position.set(end.x, end.y + 0.003, end.z); group.add(cu);
      }
      continue;
    }
    // つないである線：ねじの下の圧着端子から下へ
    box(0.005, 0.008, 0.0012, '#c8ccd0', true, V(p.x, p.y - 0.002, p.z + 0.0025));
    tube([V(p.x, p.y - 0.006, p.z + 0.003), V(p.x, p.y - 0.02, p.z + 0.006), V(p.x, p.y - 0.045, p.z + 0.007), V(p.x, BOTTOM, p.z + 0.004)], WR, col);
  }
  // ワニ口クリップ：あごでねじの頭を上下から挟み、絶縁カバーとコードが手前下へ出る
  const ends = [];
  tv.clips.forEach((c, n) => {
    const p = tpos[c.t]; if (!p) return;
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z + 0.0035);
    g.rotation.x = 0.75;              // あごは端子に、カバーとコードは手前下へ
    group.add(g);
    box(0.0055, 0.0011, 0.012, '#b9bec4', true, V(0, 0.0022, 0.006), 0.18, g);
    box(0.0055, 0.0011, 0.012, '#b9bec4', true, V(0, -0.0022, 0.006), -0.18, g);
    for (let k = 0; k < 3; k++) {   // あごのぎざぎざ（歯）
      box(0.0055, 0.0008, 0.0007, '#9aa0a6', true, V(0, 0.0013, 0.0015 + k * 0.0018), 0, g);
      box(0.0055, 0.0008, 0.0007, '#9aa0a6', true, V(0, -0.0013, 0.0015 + k * 0.0018), 0, g);
    }
    box(0.0075, 0.0075, 0.02, c.col, false, V(0, 0, 0.021), 0, g);            // 絶縁カバー（色）
    box(0.0078, 0.0016, 0.006, c.col, false, V(0, 0.0046, 0.009), 0, g);      // 押さえるところ
    const end = new THREE.Vector3(0, 0, 0.031).applyEuler(g.rotation).add(g.position);
    const sway = (n % 2 ? 1 : -1) * 0.01;
    const tailEnd = V(end.x + sway * 2, BOTTOM - 0.1, end.z + 0.09);
    if (tail) tube([end, V(end.x, end.y - 0.02, end.z + 0.015), V(end.x + sway, BOTTOM - 0.02, end.z + 0.05), tailEnd], WR * 1.15, c.col);
    ends.push({ ...c, end: tail ? tailEnd : end, clipEnd: end });
  });
  return ends;
}
