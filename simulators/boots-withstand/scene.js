// 絶縁用ゴム長靴の耐電圧試験：3D の場面。
// 置くもの：マルチリレーテスタ（library/device/ipr-model.js）を机の上に、耐圧トランス（library/device/hvt-model.js）を絶縁シートの上に、
//   試験用水槽（ステンレス・がいしの支柱と支持棒・キャスター）に長靴 1 足を吊るす。水槽と試験器は接地端子へ。
// 水槽の形はメーカーの総合カタログの写真と寸法（水槽本体 610×410×600mm、全体の高さ 970mm）からの目安。長靴の形は推測。
// createScene(host) → { set(state), go(view), ok }
//   state：{ boots, water: 'none'|'ok'|'high', sheet, cords: { 名前: bool }, hvLead, tankEarth, sign,
//           ipr: マルチリレーテスタの状態（ipr-model の update にそのまま渡す）, mA, hvt: { range, adj },
//           flash: 'rim'|'hole'|null, rod: bool（放電棒を当てている） }。水はだんだん入り、つないだコードは少しずつのびて見える
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createIP3D } from '../../library/device/ipr-model.js';
import { createHVT } from '../../library/device/hvt-model.js';

const M = (c, r = 0.5, m = 0, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o });
const rbox = (w, h, d, r, mat) => new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
const cyl = (r1, r2, h, mat, seg = 28, open = false) => new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg, 1, open), mat);
const V = (x, y, z) => new T.Vector3(x, y, z);

// buildRig(root)：机・試験器・耐圧トランス・水槽・接地端子・コンセント・表示・コードを root（Group か Scene）の中に組む。
//   → { set(state), tick(), root, ends(コード名), preGrow(コード名) }。作業員さんのゲーム（games/sagyouin）からも使う。
export function buildRig(root) {
  // ---------- マルチリレーテスタ（机の上） ----------
  const tableTop = 0.7;
  const table = new T.Group(); table.position.set(-1.25, 0, -0.05); root.add(table);
  { const top = rbox(1.15, 0.03, 0.55, 0.01, M(0x9b7b55, 0.7)); top.position.y = tableTop - 0.015; table.add(top);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const leg = cyl(0.018, 0.018, tableTop - 0.03, M(0x555b60, 0.4, 0.6)); leg.position.set(sx * 0.52, (tableTop - 0.03) / 2, sz * 0.22); table.add(leg); } }
  const ip = createIP3D();
  const ipHolder = new T.Group(); ipHolder.position.copy(table.position); ipHolder.rotation.y = -Math.PI / 2; root.add(ipHolder);
  ipHolder.add(ip.group);
  ip.group.updateMatrixWorld(true);
  { const b = new T.Box3().setFromObject(ip.group); ipHolder.position.y = tableTop - b.min.y; }
  const ipAt = (which, x, y) => { root.updateMatrixWorld(true); return ip.group.localToWorld(ip.at(which, x, y)); };

  // ---------- 耐圧トランス（絶縁シートの上） ----------
  const sheet = new T.Mesh(new T.BoxGeometry(0.9, 0.006, 0.6), M(0x1c1e20, 0.9)); sheet.position.set(0.15, 0.003, 0); root.add(sheet);
  const hv = createHVT();
  const hvHolder = new T.Group(); hvHolder.position.set(0.15, 0.006, 0); root.add(hvHolder); hvHolder.add(hv.root);
  const hvAt = (k) => { root.updateMatrixWorld(true); return hv.root.localToWorld(hv.mount[k].clone()); };

  // ---------- 試験用水槽 ----------
  const tank = new T.Group(); tank.position.set(1.45, 0, -0.05); root.add(tank);
  const SS = M(0xc3c8cb, 0.28, 0.9), PORC = M(0xf0eee6, 0.25, 0.05), RUB = M(0x151617, 0.75);
  const TW = 0.61, TD = 0.41, TH = 0.6, CAS = 0.08, TOP = CAS + TH;
  { const wallMat = M(0xc3c8cb, 0.3, 0.9, { side: T.DoubleSide });
    const bottom = new T.Mesh(new T.BoxGeometry(TW, 0.01, TD), wallMat); bottom.position.y = CAS + 0.005; tank.add(bottom);
    // 手前の壁は、中が見えるように透かして描く（練習用の表し方）
    const cutMat = M(0xc3c8cb, 0.2, 0.6, { transparent: true, opacity: 0.22, depthWrite: false, side: T.DoubleSide });
    for (const [w, d, x, z, mat] of [[TW, 0.01, 0, TD / 2, cutMat], [TW, 0.01, 0, -TD / 2, wallMat], [0.01, TD, TW / 2, 0, wallMat], [0.01, TD, -TW / 2, 0, wallMat]]) {
      const wall = new T.Mesh(new T.BoxGeometry(w, TH, d), mat); wall.position.set(x, CAS + TH / 2, z); tank.add(wall); }
    const lip = new T.Mesh(new T.BoxGeometry(TW + 0.03, 0.012, 0.02), SS); lip.position.set(0, TOP, TD / 2 + 0.005); tank.add(lip);
    const lip2 = lip.clone(); lip2.position.z = -TD / 2 - 0.005; tank.add(lip2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = cyl(0.035, 0.035, 0.025, RUB); w.rotation.z = Math.PI / 2; w.position.set(sx * 0.25, 0.035, sz * 0.15); tank.add(w); }
    // がいしの支柱と支持棒（水槽の左右）
    for (const sx of [-1, 1]) {
      const base = rbox(0.06, 0.02, 0.06, 0.004, SS); base.position.set(sx * (TW / 2 + 0.05), TOP - 0.02, 0); tank.add(base);
      for (let i = 0; i < 4; i++) { const s = cyl(0.03, 0.03, 0.012, PORC); s.position.set(sx * (TW / 2 + 0.05), TOP + 0.01 + i * 0.045, 0); tank.add(s);
        const c = cyl(0.019, 0.019, 0.045, PORC); c.position.set(sx * (TW / 2 + 0.05), TOP + 0.03 + i * 0.045, 0); tank.add(c); }
    }
    const bar = cyl(0.012, 0.012, TW + 0.16, SS); bar.rotation.z = Math.PI / 2; bar.position.set(0, TOP + 0.2, 0); tank.add(bar);
    const cock = cyl(0.01, 0.01, 0.05, M(0xb38b2e, 0.3, 0.9)); cock.rotation.x = Math.PI / 2; cock.position.set(-TW / 2 + 0.06, CAS + 0.04, TD / 2 + 0.025); tank.add(cock);
    const et = cyl(0.01, 0.011, 0.014, M(0x2f8a4a, 0.5)); et.rotation.z = Math.PI / 2; et.position.set(TW / 2 + 0.008, CAS + 0.08, 0.12); tank.add(et);
  }
  const tankEarthPt = () => tank.localToWorld(V(TW / 2 + 0.016, CAS + 0.08, 0.12));
  // 外の水
  const waterMat = M(0x5aa6d6, 0.05, 0, { transparent: true, opacity: 0.38, depthWrite: false });
  const outer = new T.Mesh(new T.BoxGeometry(TW - 0.02, 1, TD - 0.02), waterMat); tank.add(outer);
  // 長靴 1 足（吊りひもで支持棒から吊るす）。筒の口を上に、底を水槽の底から少し浮かせる。
  const BOOT = { bottom: CAS + 0.06, shaft: 0.34, r: 0.058 };
  const BOOT_TOP = BOOT.bottom + 0.06 + BOOT.shaft;
  const bootMat = M(0x1a1b1d, 0.62, 0, { side: T.DoubleSide });
  const boots = new T.Group(); tank.add(boots);
  const innerWater = [], strings = [], bootG = [];
  for (const sx of [-1, 1]) {
    const b = new T.Group(); b.position.set(sx * 0.1, 0, 0); boots.add(b); bootG.push(b);
    const shaft = cyl(BOOT.r, BOOT.r * 0.92, BOOT.shaft, bootMat, 30, true); shaft.position.y = BOOT.bottom + 0.06 + BOOT.shaft / 2; b.add(shaft);
    const rim = new T.Mesh(new T.TorusGeometry(BOOT.r, 0.004, 8, 30), bootMat); rim.rotation.x = Math.PI / 2; rim.position.y = BOOT_TOP; b.add(rim);
    const foot = rbox(0.11, 0.09, 0.27, 0.035, bootMat); foot.position.set(0, BOOT.bottom + 0.045, 0.07); b.add(foot);
    const sole = rbox(0.115, 0.018, 0.28, 0.008, M(0x0e0f10, 0.8)); sole.position.set(0, BOOT.bottom + 0.009, 0.07); b.add(sole);
    const band = new T.Mesh(new T.CylinderGeometry(BOOT.r + 0.002, BOOT.r + 0.002, 0.03, 30, 1, true), M(0xd9b13b, 0.5, 0, { side: T.DoubleSide })); band.position.y = BOOT_TOP - 0.05; b.add(band);
    const iw = new T.Mesh(new T.CylinderGeometry(BOOT.r * 0.94, BOOT.r * 0.88, 1, 24), waterMat); b.add(iw); innerWater.push(iw);
    // 吊りひも（白い絶縁ひも）
    for (const sz of [-1, 1]) { const s = new T.Mesh(new T.CylinderGeometry(0.002, 0.002, TOP + 0.2 - BOOT_TOP, 6), M(0xf2f2ee, 0.8)); s.position.set(0, (TOP + 0.2 + BOOT_TOP) / 2, sz * BOOT.r * 0.9); b.add(s); strings.push(s); }
  }
  // 長靴の置き場所：外観を見る間（boots: 'look'）は水槽の手前の床、吊るしたら水槽の中。bootsAt(原点のワールド座標) で手に持たせて動かせる
  let bootsPose = null;
  function placeBoots() {
    if (bootsPose) { root.updateMatrixWorld(true); boots.position.copy(tank.worldToLocal(bootsPose.clone())); boots.visible = true; for (const sg of strings) sg.visible = false; return; }
    const look = S.boots === 'look';
    boots.position.set(0, look ? -BOOT.bottom : 0, look ? TD / 2 + 0.32 : 0);
    for (const sg of strings) sg.visible = !look;
  }
  function bootsAt(p) { bootsPose = p ? p.clone() : null; boots.visible = !!p || S.boots !== false; placeBoots(); }
  // 外観の不良（訓練）：ひび（白っぽく割れた細い線）・切り傷（まっすぐな裂け目）。flaw = { boot: 0|1, kind, ang, h }
  let flawMesh = null, flawKey = '';
  function buildFlaw(f) {
    const key = f ? JSON.stringify(f) : '';
    if (key === flawKey) return; flawKey = key;
    if (flawMesh) { flawMesh.parent.remove(flawMesh); flawMesh.traverse((o) => o.geometry?.dispose()); flawMesh = null; }
    if (!f) return;
    const g = new T.Group(), mat = M(0x9aa0a6, 0.7);
    const y0 = BOOT.bottom + 0.06 + BOOT.shaft * f.h, rr = BOOT.r * (1 - 0.08 * (1 - f.h)) + 0.0012;   // 筒は下が少し細い
    const onShaft = (a, y) => V(Math.sin(a) * rr, y, Math.cos(a) * rr);
    const path = (pts, w) => g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), pts.length * 6, w, 5), mat));
    let seed = Math.floor(Math.abs(f.ang) * 1e6) % 233280 + 1;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;   // 同じ不良は、いつも同じ形に
    if (f.kind === 'crack') {   // 横に走る不規則なひび（ゴムの劣化で白っぽく割れる）＋短い枝
      const pts = []; let y = y0;
      for (let i = 0; i <= 12; i++) { y += (rnd() - 0.5) * 0.004; pts.push(onShaft(f.ang - 0.3 + i * 0.05 + (rnd() - 0.5) * 0.015, y)); }
      path(pts, 0.0009);
      for (const k of [3, 7, 10]) { const q = pts[k], dy = (rnd() < 0.5 ? 1 : -1) * (0.006 + rnd() * 0.008), da = (rnd() - 0.5) * 0.06;
        path([q, onShaft(f.ang - 0.3 + k * 0.05 + da * 0.5, q.y + dy * 0.5), onShaft(f.ang - 0.3 + k * 0.05 + da, q.y + dy)], 0.0006); }
    } else {   // 切り傷：斜めのまっすぐな裂け目（ふちが少し開く）
      path([onShaft(f.ang - 0.12, y0 - 0.02), onShaft(f.ang + 0.12, y0 + 0.02)], 0.0016);
    }
    bootG[f.boot].add(g); flawMesh = g;
  }
  // 電極（高圧の導線の先。長靴の中の水に入れる金属の棒と、2 本をつなぐ横棒）
  const elec = new T.Group(); tank.add(elec);
  { const cross = cyl(0.006, 0.006, 0.24, SS); cross.rotation.z = Math.PI / 2; cross.position.set(0, BOOT_TOP + 0.08, 0); elec.add(cross);
    for (const sx of [-1, 1]) { const r = cyl(0.005, 0.005, 0.26, SS, 10); r.position.set(sx * 0.1, BOOT_TOP - 0.05, 0); elec.add(r);
      const p = rbox(0.03, 0.04, 0.004, 0.002, SS); p.position.set(sx * 0.1, BOOT_TOP - 0.18, 0); elec.add(p); } }
  const elecTop = () => tank.localToWorld(V(0, BOOT_TOP + 0.08, 0));
  // 光（閃絡・絶縁破壊）
  const spark = new T.PointLight('#9fd0ff', 0, 1.6); root.add(spark);
  const sparkBall = new T.Mesh(new T.SphereGeometry(0.03, 12, 10), new T.MeshBasicMaterial({ color: 0xd9f0ff, transparent: true, opacity: 0.9 })); sparkBall.visible = false; root.add(sparkBall);

  // ---------- 接地端子・コンセント・表示 ----------
  const gnd = new T.Group(); gnd.position.set(0.75, 0, 0.62); root.add(gnd);
  { const post = cyl(0.03, 0.035, 0.12, M(0x2f8a4a, 0.5)); post.position.y = 0.06; gnd.add(post);
    const cap = cyl(0.012, 0.012, 0.02, M(0xb9bec2, 0.3, 0.85)); cap.position.y = 0.13; gnd.add(cap); }
  const gndPt = () => gnd.localToWorld(V(0, 0.13, 0));
  const outlet = new T.Group(); outlet.position.set(-2.15, 0, -0.35); root.add(outlet);
  { const pole = rbox(0.1, 1.0, 0.1, 0.01, M(0xb7bcbf, 0.5)); pole.position.y = 0.5; outlet.add(pole);
    const box = rbox(0.14, 0.18, 0.06, 0.01, M(0xe9ebe7, 0.5)); box.position.set(0, 0.8, 0.07); outlet.add(box); }
  const outletPt = () => outlet.localToWorld(V(0, 0.76, 0.11));
  const sign = new T.Group(); sign.position.set(0.3, 0, 1.0); root.add(sign);
  { const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const g = cv.getContext('2d');
    g.fillStyle = '#f3c44e'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#c0261b'; g.fillRect(0, 0, 512, 80);
    g.fillStyle = '#fff'; g.font = 'bold 60px sans-serif'; g.textAlign = 'center'; g.fillText('危 険', 256, 62);
    g.fillStyle = '#1d2326'; g.font = 'bold 44px sans-serif'; g.fillText('耐電圧試験中', 256, 145); g.fillText('立入禁止', 256, 210);
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace;
    const board = new T.Mesh(new T.PlaneGeometry(0.4, 0.2), new T.MeshStandardMaterial({ map: tx, roughness: 0.6 })); board.position.set(1.05, 0.95, 0); sign.add(board);
    const st = cyl(0.012, 0.012, 0.85, M(0x666b6f, 0.4, 0.6)); st.position.set(1.05, 0.425, -0.01); sign.add(st);
    for (const x of [-1.9, 1.9]) { const cone = cyl(0.008, 0.09, 0.32, M(0xe8742c, 0.6)); cone.position.set(x, 0.16, 0); sign.add(cone); }
    const rope = new T.Mesh(new T.CylinderGeometry(0.006, 0.006, 3.8, 6), M(0xe8c22c, 0.6)); rope.rotation.z = Math.PI / 2; rope.position.y = 0.31; sign.add(rope); }

  // ---------- コード ----------
  const cordsGroup = new T.Group(); root.add(cordsGroup);
  const cordMat = (c) => M(c, 0.55);
  // つないだばかりのコードは、手元から先へ少しずつのびて見える（grow 0→1）
  let cordName = '';
  const grown = new Set();
  function tube(points, r, mat) {
    const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((q) => root.worldToLocal(q.clone()))), 48, r, 8), mat);
    m.userData.grow = grown.has(cordName) ? 1 : 0;
    m.geometry.setDrawRange(0, m.userData.grow ? Infinity : 0);
    cordsGroup.add(m); return m;
  }
  function sagCord(a, b, color, sag = 0.12, r = 0.005, lift = 0.05) {
    const m1 = a.clone().lerp(b, 0.33), m2 = a.clone().lerp(b, 0.66);
    const low = Math.max(0.01, Math.min(a.y, b.y) - sag);
    m1.y = Math.max(low, Math.min(a.y, b.y) - sag * 0.8); m2.y = m1.y;
    return tube([a, a.clone().add(V(0, lift, 0)), m1, m2, b.clone().add(V(0, lift, 0)), b], r, cordMat(color));
  }
  // 名前 → 作り方（両端の位置）
  const CORDS = {
    supply: () => sagCord(outletPt(), ipAt('p', 934, 70), 0x2d2f31, 0.8),                    // 電源クリップコード（コンセント → 電源抵抗部）
    supplyBlue: () => sagCord(outletPt(), hvAt('p120'), 0x2e57a8, 0.8, 0.004),               // 電源クリップコードの青（トランス部の 120V 端子の黒側）
    iprEarth: () => sagCord(ipAt('m', 862, 24), gndPt(), 0x2f8a4a, 0.8, 0.004),              // 接地コード（試験器 → 接地）
    pun: () => sagCord(ipAt('m', 255, 58), hvAt('pun'), 0x2d2f31, 0.75),                      // 耐圧コード
    c120: () => sagCord(hvAt('c120'), hvAt('p120'), 0x2d2f31, 0.25, 0.004),                   // 120V コード
    te: () => sagCord(hvAt('te'), hvAt('e'), 0xd9b13b, 0.3, 0.004),                           // TE コード
    hvtEarth: () => sagCord(hvAt('earth'), gndPt(), 0x2f8a4a, 0.3, 0.004),                    // EARTH コード
    tankEarth: () => sagCord(tankEarthPt(), gndPt(), 0x2f8a4a, 0.2, 0.004),                   // 水槽の接地
  };
  let built = '';
  function buildCords(st) {
    const key = JSON.stringify([st.cords, st.hvLead]);
    if (key === built) return; built = key;
    root.updateMatrixWorld(true);
    for (const c of [...cordsGroup.children]) { cordsGroup.remove(c); c.geometry.dispose(); }
    const now = new Set();
    for (const [k, on] of Object.entries(st.cords || {})) if (on && CORDS[k]) { cordName = k; CORDS[k](); now.add(k); }
    if (st.hvLead) {   // 高圧の導線は架空で、短く、まわりにふれないように
      cordName = 'hvLead'; now.add('hvLead');
      const a = hvAt('hv'), b = elecTop();
      tube([a, a.clone().add(V(0, 0.25, 0)), V((a.x + b.x) / 2, Math.max(a.y, b.y) + 0.35, (a.z + b.z) / 2), b.clone().add(V(0, 0.15, 0)), b], 0.0045, M(0xc0261b, 0.45));
    }
    grown.clear(); for (const k of now) grown.add(k);
  }

  let S = {}, flashT = 0;
  function set(st) {
    S = st;
    sheet.visible = !!st.sheet;
    boots.visible = st.boots !== false;
    // 外観を見る間（boots: 'look'）は、水槽の手前の床に立てて置く。吊るしたら水槽の中へ
    placeBoots();
    buildFlaw(st.flaw || null);
    lvGoal = st.water === 'high' ? BOOT_TOP - 0.004 : st.water === 'ok' ? BOOT_TOP - 0.075 : null;   // 'ok' の高さは見た目の目安（数値の根拠ではない）
    if (lvGoal === null) lvNow = null;
    elec.visible = !!st.hvLead && boots.visible;
    sign.visible = !!st.sign;
    buildCords(st);
    ip.update(st.ipr, 1);
    hv.set({ needle: (st.mA || 0) / ((st.hvt?.range === '50') ? 50 : 500), range: st.hvt?.range ?? '500', adj: st.hvt?.adj ?? 1 });
    rodG.visible = !!st.rod || !!rodPose; if (rodG.visible) buildRod();
    if (st.flash) flashT = performance.now();
  }
  // 水は、ホースで入れるようにだんだん上がる（毎秒 約 4cm。長靴の中も同じ高さで）
  let lvGoal = null, lvNow = null, lastTick = performance.now();
  const WATER_FLOOR = CAS + 0.012;
  function applyWater(dt) {
    if (lvGoal !== null) lvNow = lvNow === null ? WATER_FLOOR : Math.min(lvGoal, lvNow + 0.04 * dt);
    const on = lvNow !== null && lvNow > WATER_FLOOR + 0.001;
    outer.visible = on;
    if (on) { const h = lvNow - CAS - 0.01; outer.scale.y = h; outer.position.y = CAS + 0.01 + h / 2; }
    const ib = BOOT.bottom + 0.06, ion = on && boots.visible && lvNow > ib + 0.002;
    for (const iw of innerWater) { iw.visible = ion; if (ion) { const ih = lvNow - ib; iw.scale.y = ih; iw.position.y = ib + ih / 2; } }
  }
  // 放電棒（絶縁棒の先に金具、接地線で接地端子へ）。ふだんは電極に当てた形で置く。rodAt(先端, 向き) で手に持たせて動かせる
  const rodG = new T.Group(); rodG.visible = false; root.add(rodG);
  const rodBody = new T.Group(); rodG.add(rodBody);   // 先端が原点、+Y が持ち手の向き
  const ROD_L = 1.1;
  {
    const yc = (o, y) => { o.position.y = y; rodBody.add(o); };
    yc(cyl(0.014, 0.014, ROD_L, M(0xe0a526, 0.45)), ROD_L / 2 + 0.06);
    yc(cyl(0.018, 0.018, 0.3, M(0x26292b, 0.7)), ROD_L - 0.1);
    yc(cyl(0.04, 0.04, 0.012, M(0xc0261b, 0.5)), ROD_L - 0.27);
    const hook = new T.Mesh(new T.TorusGeometry(0.03, 0.005, 8, 20, Math.PI * 1.3), M(0xb9bec2, 0.3, 0.85)); hook.rotation.x = Math.PI / 2; yc(hook, 0.03);
    yc(cyl(0.008, 0.008, 0.09, M(0xb9bec2, 0.3, 0.85)), 0.08);
  }
  let rodLead = null, rodPose = null;   // rodPose：手に持っている間の { tip, dir }（ワールド座標）
  const leadMat = M(0x2f8a4a, 0.55);
  function placeRod() {
    root.updateMatrixWorld(true);
    const tipW = rodPose ? rodPose.tip : elecTop(), dirW = rodPose ? rodPose.dir : V(-0.35, 0.8, 0.5).normalize();
    const tip = root.worldToLocal(tipW.clone());
    const dir = dirW.clone().transformDirection(root.matrixWorld.clone().invert()).normalize();
    rodBody.position.copy(tip); rodBody.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
    if (rodLead) { rodG.remove(rodLead); rodLead.geometry.dispose(); }
    const a = tip.clone().addScaledVector(dir, 0.12), b = root.worldToLocal(gndPt());
    const m1 = a.clone().lerp(b, 0.4); m1.y = Math.max(0.05, Math.min(a.y, b.y) - 0.2);
    rodLead = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([a, a.clone().add(V(0, -0.05, 0.05)), m1, b.clone().add(V(0, 0.05, 0)), b]), 40, 0.005, 8), leadMat);
    rodG.add(rodLead);
  }
  function buildRod() { placeRod(); }
  /** 放電棒を手に持たせる（tip, dir はワールド座標。dir は先端から持ち手への向き）。null で置いた形に戻す */
  function rodAt(tip, dir) {
    rodPose = tip ? { tip: tip.clone(), dir: dir.clone().normalize() } : null;
    rodG.visible = !!tip || !!S.rod;
    if (rodG.visible) placeRod();
  }
  // 当てた瞬間の小さな火花（残っていた電荷）
  const spk = new T.Mesh(new T.SphereGeometry(0.03, 10, 8), new T.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0, depthWrite: false }));
  root.add(spk); let spkT = -1;
  function rodSpark(at) { root.updateMatrixWorld(true); spk.position.copy(root.worldToLocal(at.clone())); spkT = performance.now(); }
  function tick() {
    const tnow = performance.now(), dt = Math.min(0.1, (tnow - lastTick) / 1000); lastTick = tnow;
    applyWater(dt);
    if (spkT >= 0) { const k = (tnow - spkT) / 250; if (k > 1) { spkT = -1; spk.material.opacity = 0; } else { spk.material.opacity = 1 - k; spk.scale.setScalar(0.5 + 2.5 * k); } }
    for (const c of cordsGroup.children) if (c.userData.grow < 1) {
      c.userData.grow = Math.min(1, c.userData.grow + dt / 0.9);
      c.geometry.setDrawRange(0, Math.floor(c.userData.grow * 48) * 48);
    }
    // 計器の針は、状態が変わらないコマでも動かし続ける（遅れて追いかけて止まる）
    if (S.ipr) ip.update(S.ipr, 1);
    hv.set({});
    const since = performance.now() - flashT;
    if (S.flash && since < 900) {
      const p = tank.localToWorld(S.flash === 'rim' ? V(0.1 + BOOT.r, BOOT_TOP, 0) : V(-0.1, BOOT.bottom + 0.2, BOOT.r));
      root.worldToLocal(p); sparkBall.position.copy(p); sparkBall.visible = Math.random() > 0.3; spark.position.copy(p); spark.intensity = Math.random() * 6;
    } else { sparkBall.visible = false; spark.intensity = 0; }
  }
  // コードの両端（ワールド座標）。作業員さんのゲームが、手でつなぐ動きに使う
  function ends(k) {
    root.updateMatrixWorld(true);
    if (k === 'hvLead') return [hvAt('hv'), elecTop()];
    const pts = { supply: [outletPt(), ipAt('p', 934, 70)], iprEarth: [ipAt('m', 862, 24), gndPt()], pun: [ipAt('m', 255, 58), hvAt('pun')],
      c120: [hvAt('c120'), hvAt('p120')], te: [hvAt('te'), hvAt('e')], hvtEarth: [hvAt('earth'), gndPt()], tankEarth: [tankEarthPt(), gndPt()] }[k];
    return pts || null;
  }
  // 手で運んでつないだコードは、のびる表示をとばす
  function preGrow(k) { grown.add(k); if (k === 'supply') grown.add('supplyBlue'); }
  // 試験器（2 台）の真ん中と、水槽（長靴の口のあたり）のワールド座標
  function points() {
    root.updateMatrixWorld(true);
    return { bootsFloor: tank.localToWorld(V(0, -BOOT.bottom, TD / 2 + 0.32)), bootsHung: tank.localToWorld(V(0, 0, 0)), bootTop: BOOT_TOP, boots: boots.localToWorld(V(0, BOOT.bottom + 0.15, 0.03)), elec: elecTop(), ip: new T.Box3().setFromObject(ip.group).getCenter(V(0, 0, 0)), hv: new T.Box3().setFromObject(hv.root).getCenter(V(0, 0, 0)), tank: tank.localToWorld(V(0, BOOT_TOP - 0.05, 0)) };
  }
  return { set, tick, root, ends, preGrow, points, rodAt, bootsAt, spark: rodSpark };
}

export function createScene(host) {
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  host.append(renderer.domElement);
  const scene = new T.Scene();
  scene.background = new T.Color(0x2c343b);
  scene.environment = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new T.HemisphereLight('#eef6ff', '#59646a', 1.1));
  const sun = new T.DirectionalLight('#ffffff', 2); sun.position.set(2, 5, 4); scene.add(sun);
  const camera = new T.PerspectiveCamera(38, 16 / 9, 0.02, 40);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 0.3; controls.maxDistance = 7;

  // 床（作業場のコンクリート）
  const floor = new T.Mesh(new T.PlaneGeometry(8, 5), M(0x8d9293, 0.95)); floor.rotation.x = -Math.PI / 2; scene.add(floor);

  const rig = buildRig(scene);
  const set = rig.set;

  // ---------- 視点 ----------
  const VIEWS = {
    home: { p: [0.1, 2.1, 3.3], t: [0.05, 0.45, 0] },
    tester: { p: [-1.25, 1.55, 0.75], t: [-1.25, 0.72, -0.05] },
    trans: { p: [0.25, 1.15, 0.95], t: [0.15, 0.3, 0] },
    tank: { p: [1.6, 1.25, 1.75], t: [1.45, 0.5, -0.05] },
  };
  let fly = null;
  function go(name, now = false) {
    const v = VIEWS[name]; if (!v) return;
    if (now) { camera.position.set(...v.p); controls.target.set(...v.t); controls.update(); return; }
    fly = { t0: performance.now(), fp: camera.position.clone(), ft: controls.target.clone(), tp: V(...v.p), tt: V(...v.t) };
  }
  go('home', true);

  function resize() {
    const w = host.clientWidth, h = Math.round(w * 9 / 16);
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host); resize();

  renderer.setAnimationLoop(() => {
    if (fly) { const u = Math.min(1, (performance.now() - fly.t0) / 700), e = 1 - (1 - u) ** 3; camera.position.lerpVectors(fly.fp, fly.tp, e); controls.target.lerpVectors(fly.ft, fly.tt, e); if (u >= 1) fly = null; }
    rig.tick();
    controls.update(); renderer.render(scene, camera);
  });
  return { set, go, ok: true };
}
