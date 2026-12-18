// 作業員キャラクター（いらすとや風）を、Three.js の基本形状だけで組み立てる。
// 顔だけは、いらすとやのイラストから切り抜いた画像（faces/*.png）を頭の正面に貼る。
//
// 体の向き：ローカル +Z が正面、+Y が上。単位は m（身長 約1.55m のデフォルメ体型）。
// 関節（Group）を回して、歩き・走り・ジャンプ・バンザイの動きをつくる。

import * as THREE from 'three';

// いらすとやの絵から拾った色
export const COLORS = {
  suit: 0x5e96d1,      // 作業服の青
  suitDark: 0x3f74ad,  // 作業服の線・ポケット
  skin: 0xfcc89c,      // 肌
  cheek: 0xf7a98c,
  shoe: 0x22314d,      // 安全靴
  helmet: 0xffffff,    // ヘルメット
  helmetLine: 0xc9d1d9,
  cap: 0x5b93cf,       // 作業帽
  hairM: 0x2b2018,
  hairW: 0x4a3324,
  shirt: 0xffffff,
};

// 8人分の設定（ファイル名は faces/ の画像名と同じ）
export const CHARACTERS = [
  { id: 'helmet_man1', name: 'ヘルメット男性1', hat: 'helmet', woman: false },
  { id: 'helmet_man2', name: 'ヘルメット男性2', hat: 'helmet', woman: false },
  { id: 'helmet_woman1', name: 'ヘルメット女性1', hat: 'helmet', woman: true },
  { id: 'helmet_woman2', name: 'ヘルメット女性2', hat: 'helmet', woman: true },
  { id: 'man1', name: '作業帽男性1', hat: 'cap', woman: false },
  { id: 'man2', name: '作業帽男性2', hat: 'cap', woman: false, tuft: true },
  { id: 'woman1', name: '作業帽女性1', hat: 'cap', woman: true },
  { id: 'woman2', name: '作業帽女性2', hat: 'cap', woman: true },
];

// トゥーン用の3段階グラデーション（いらすとやっぽい、やわらかい影）
const gradientMap = (() => {
  const data = new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
})();

const matCache = new Map();
function toon(color) {
  if (!matCache.has(color)) matCache.set(color, new THREE.MeshToonMaterial({ color, gradientMap }));
  return matCache.get(color);
}
// 輪郭線用（裏面だけ描く、少し大きいコピー）
const outlineCache = new Map();
function outlineMat(color) {
  if (!outlineCache.has(color)) {
    const c = new THREE.Color(color).multiplyScalar(0.62);
    outlineCache.set(color, new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide }));
  }
  return outlineCache.get(color);
}

const texLoader = new THREE.TextureLoader();
const faceTexCache = new Map();
function faceTexture(id) {
  if (!faceTexCache.has(id)) {
    const t = texLoader.load(`./faces/${id}.png`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    faceTexCache.set(id, t);
  }
  return faceTexCache.get(id);
}

// メッシュを作って、輪郭線も付ける
function part(geo, color, { outline = 0.018, shadow = true } = {}) {
  const m = new THREE.Mesh(geo, toon(color));
  m.castShadow = shadow;
  if (outline > 0) {
    const o = new THREE.Mesh(geo, outlineMat(color));
    // 形の大きさに関係なく、だいたい同じ太さの線にする
    geo.computeBoundingSphere();
    const r = geo.boundingSphere.radius || 0.1;
    o.scale.setScalar(1 + outline / r);
    o.raycast = () => {};
    m.add(o);
  }
  return m;
}

// 上から下へ伸びる手足（pivot が関節、そこから -Y 方向に長さ len）
function limb(radius, len, color) {
  const g = new THREE.Group();
  const mesh = part(new THREE.CapsuleGeometry(radius, len, 4, 12), color);
  mesh.position.y = -len / 2;
  g.add(mesh);
  return g;
}

/**
 * 作業員を1人つくる
 * @param {object} def CHARACTERS の1件
 * @returns {{root:THREE.Group, def:object, anim:object, update:(dt:number, st:object)=>void}}
 */
export function createWorker(def) {
  const root = new THREE.Group();
  root.name = def.id;
  const s = def.woman ? 0.95 : 1.0;
  root.scale.setScalar(s);

  // 寸法
  const LEG_UP = 0.34, LEG_LO = 0.30, LEG_R = 0.085;
  const HIP_Y = LEG_UP + LEG_LO + 0.1;  // 足首から下の分も足す
  const ARM_UP = 0.26, ARM_LO = 0.22, ARM_R = 0.065;
  const HEAD_R = 0.25;

  // 腰（全体の上下動・前傾はここ）
  const hips = new THREE.Group();
  hips.position.y = HIP_Y;
  root.add(hips);

  // ---- 胴体 ----
  const torso = new THREE.Group();
  hips.add(torso);
  const body = part(new THREE.CapsuleGeometry(0.2, 0.3, 4, 16), COLORS.suit);
  body.scale.set(1.05, 1, 0.78);
  body.position.y = 0.3;
  torso.add(body);
  // 腰まわり（ズボン部分）
  const pelvis = part(new THREE.CylinderGeometry(0.2, 0.19, 0.16, 16), COLORS.suit);
  pelvis.scale.set(1.05, 1, 0.8);
  pelvis.position.y = 0.04;
  torso.add(pelvis);
  // ベルト線
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.008, 6, 32), toon(COLORS.suitDark));
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.05, 0.8, 1);
  belt.position.y = 0.12;
  torso.add(belt);
  // 胸ポケット2つ
  for (const sx of [-1, 1]) {
    const pk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.01), toon(COLORS.suitDark));
    pk.position.set(sx * 0.085, 0.42, 0.158);
    torso.add(pk);
    const pkIn = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.064, 0.012), toon(COLORS.suit));
    pkIn.position.set(sx * 0.085, 0.42, 0.161);
    torso.add(pkIn);
  }
  // 前のファスナー線
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.42, 0.01), toon(COLORS.suitDark));
  zip.position.set(0, 0.3, 0.158);
  torso.add(zip);
  // 襟元の白いシャツ（V字）
  const vShape = new THREE.Shape();
  vShape.moveTo(-0.06, 0.04); vShape.lineTo(0.06, 0.04); vShape.lineTo(0, -0.05); vShape.closePath();
  const shirt = new THREE.Mesh(new THREE.ShapeGeometry(vShape), toon(COLORS.shirt));
  shirt.position.set(0, 0.55, 0.155);
  shirt.rotation.x = -0.25;
  torso.add(shirt);
  // 襟
  for (const sx of [-1, 1]) {
    const col = part(new THREE.BoxGeometry(0.09, 0.05, 0.02), COLORS.suit, { outline: 0.008 });
    col.position.set(sx * 0.07, 0.56, 0.15);
    col.rotation.set(-0.3, 0, sx * -0.6);
    torso.add(col);
  }

  // ---- 頭 ----
  const neck = new THREE.Group();
  neck.position.y = 0.62;
  torso.add(neck);
  const head = new THREE.Group();
  head.position.y = HEAD_R * 0.92;
  neck.add(head);
  const skull = part(new THREE.SphereGeometry(HEAD_R, 32, 24), COLORS.skin, { outline: 0.014 });
  skull.scale.set(1.1, 0.98, 0.98);
  head.add(skull);
  // 顔（いらすとやの顔を貼る部分球）
  const faceGeo = new THREE.SphereGeometry(
    HEAD_R * 1.006, 32, 20,
    Math.PI / 2 - 0.78, 1.56,           // 横方向：正面（+Z）を中心に ±45°
    Math.PI * 0.36, Math.PI * 0.44,     // 縦方向：おでこ〜あご
  );
  const face = new THREE.Mesh(faceGeo, new THREE.MeshToonMaterial({
    map: faceTexture(def.id), gradientMap, transparent: true, depthWrite: false,
  }));
  face.scale.copy(skull.scale);
  face.renderOrder = 2;
  head.add(face);
  // 耳
  for (const sx of [-1, 1]) {
    const ear = part(new THREE.SphereGeometry(0.05, 12, 10), COLORS.skin, { outline: 0.008 });
    ear.scale.set(0.6, 1, 0.8);
    ear.position.set(sx * HEAD_R * 1.08, -0.02, 0);
    head.add(ear);
  }
  // 髪（帽子・ヘルメットの下から見える部分）
  const hairColor = def.woman ? COLORS.hairW : COLORS.hairM;
  const hair = part(new THREE.SphereGeometry(HEAD_R * 1.03, 28, 16,
    Math.PI / 2 + 0.95, Math.PI * 2 - 1.9,          // 顔の正面を空ける
    Math.PI * 0.2, Math.PI * (def.woman ? 0.52 : 0.4)), hairColor, { outline: 0 });
  hair.material = new THREE.MeshToonMaterial({ color: hairColor, gradientMap, side: THREE.DoubleSide });
  hair.scale.copy(skull.scale);
  head.add(hair);
  if (def.woman) {
    // 後ろでまとめた髪
    const bun = part(new THREE.SphereGeometry(0.08, 14, 12), hairColor, { outline: 0.01 });
    bun.position.set(0, -0.08, -HEAD_R * 1.0);
    head.add(bun);
  }

  if (def.hat === 'helmet') {
    // 保安帽（白）
    const shell = part(new THREE.SphereGeometry(HEAD_R * 1.14, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
      COLORS.helmet, { outline: 0.014 });
    shell.scale.set(1.1, 1.0, 1.08);
    shell.position.y = 0.05;
    head.add(shell);
    const brim = part(new THREE.CylinderGeometry(HEAD_R * 1.2, HEAD_R * 1.24, 0.03, 32), COLORS.helmet, { outline: 0.01 });
    brim.scale.set(1.1, 1, 1.12);
    brim.position.set(0, 0.05, 0.02);
    head.add(brim);
    // ひさし（前だけ少し長い）
    const visor = part(new THREE.CylinderGeometry(HEAD_R * 0.9, HEAD_R * 0.9, 0.025, 24, 1, false, -Math.PI / 2.6, Math.PI / 1.3),
      COLORS.helmet, { outline: 0.008 });
    visor.scale.set(1.1, 1, 0.55);
    visor.position.set(0, 0.045, HEAD_R * 0.95);
    head.add(visor);
    // 天頂のリブ
    const rib = new THREE.Mesh(new THREE.TorusGeometry(HEAD_R * 1.15, 0.012, 6, 32, Math.PI), toon(COLORS.helmetLine));
    rib.rotation.y = Math.PI / 2;
    rib.scale.set(1.08, 1.0, 1.1);
    rib.position.y = 0.05;
    head.add(rib);
    // あごひも
    const strap = new THREE.Mesh(new THREE.TorusGeometry(HEAD_R * 0.98, 0.006, 6, 32, Math.PI), toon(0x777f88));
    strap.rotation.z = Math.PI;
    strap.scale.set(1.1, 0.9, 1);
    strap.position.set(0, 0.03, 0.02);
    head.add(strap);
  } else {
    // 作業帽（青）
    const crown = part(new THREE.SphereGeometry(HEAD_R * 1.08, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
      COLORS.cap, { outline: 0.014 });
    crown.scale.set(1.1, 0.95, 1.05);
    crown.position.y = 0.04;
    head.add(crown);
    const band = part(new THREE.CylinderGeometry(HEAD_R * 1.1, HEAD_R * 1.1, 0.06, 32, 1, true), COLORS.cap, { outline: 0 });
    band.scale.set(1.1, 1, 1.05);
    band.position.y = 0.02;
    head.add(band);
    const peak = part(new THREE.CylinderGeometry(HEAD_R * 0.75, HEAD_R * 0.75, 0.02, 24, 1, false, -Math.PI / 2.4, Math.PI / 1.2),
      COLORS.cap, { outline: 0.008 });
    peak.scale.set(1.2, 1, 0.7);
    peak.position.set(0, 0.0, HEAD_R * 0.98);
    peak.rotation.x = 0.12;
    head.add(peak);
    const btn = part(new THREE.SphereGeometry(0.02, 8, 6), COLORS.suitDark, { outline: 0 });
    btn.position.y = HEAD_R * 1.08 * 0.95 + 0.04;
    head.add(btn);
    if (def.tuft) {
      // 前髪がぴょこっと出ている
      const tuft = part(new THREE.ConeGeometry(0.025, 0.07, 6), COLORS.hairM, { outline: 0.006 });
      tuft.position.set(0.03, 0.06, HEAD_R * 1.02);
      tuft.rotation.set(0.9, 0, -0.4);
      head.add(tuft);
    }
  }

  // ---- 腕 ----
  const arms = [];
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * 0.25, 0.53, 0);
    torso.add(shoulder);
    const upper = limb(ARM_R, ARM_UP - ARM_R, COLORS.suit);
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -ARM_UP;
    upper.add(elbow);
    const lower = limb(ARM_R * 0.95, ARM_LO - ARM_R, COLORS.suit);
    elbow.add(lower);
    // 手（いらすとやの手のひらっぽく、少し平たい）
    const hand = part(new THREE.SphereGeometry(0.06, 14, 10), COLORS.skin, { outline: 0.008 });
    hand.scale.set(0.9, 1.15, 0.6);
    hand.position.y = -ARM_LO - 0.02;
    elbow.add(hand);
    arms.push({ shoulder, elbow, sx, hand });
  }

  // ---- 脚 ----
  const legs = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.1, 0.02, 0);
    hips.add(hip);
    const thigh = limb(LEG_R, LEG_UP - LEG_R, COLORS.suit);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -LEG_UP;
    thigh.add(knee);
    const shin = limb(LEG_R * 0.92, LEG_LO - LEG_R, COLORS.suit);
    knee.add(shin);
    const ankle = new THREE.Group();
    ankle.position.y = -LEG_LO;
    knee.add(ankle);
    const shoe = part(new THREE.CapsuleGeometry(0.065, 0.1, 4, 10), COLORS.shoe, { outline: 0.008 });
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(1.15, 1, 0.75);
    shoe.position.set(0, -0.055, 0.04);
    ankle.add(shoe);
    legs.push({ hip, knee, ankle, sx });
  }

  // 足元の丸い影（直射の影が見えにくいときの補助）
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.01;
  root.add(blob);

  // ---- アニメーション ----
  const anim = {
    phase: 0,
    banzai: 0,        // 0〜1 の重み
    banzaiT: -1,      // バンザイ中の経過秒（-1 は停止）
    idleT: Math.random() * 10,
    lookYaw: 0,
    work: 0,         // 作業ポーズの重み 0〜1
    climb: 0,        // 昇柱ポーズの重み 0〜1
    climbPh: 0,      // 昇柱の手足の位相
  };

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  /**
   * st = { speed: 水平速度[m/s], grounded: bool, vy: 縦速度, work: 作業中なら true,
   *        climb: 電柱につかまっているなら上下の速さ[m/s]（止まっていれば 0）。つかまっていなければ undefined }
   */
  function update(dt, st) {
    const speed = st.speed;
    const walk = clamp01(speed / 1.2);
    const run = clamp01((speed - 2.0) / 2.0);
    // 1歩の長さ（m）で位相を進める
    const stride = lerp(1.1, 1.9, run);
    anim.phase += dt * speed * (Math.PI * 2) / stride;
    const ph = anim.phase;
    anim.idleT += dt;

    // バンザイ：3回あげる（約2.4秒）
    if (anim.banzaiT >= 0) {
      anim.banzaiT += dt;
      if (anim.banzaiT > 2.5) anim.banzaiT = -1;
    }
    const banzaiOn = anim.banzaiT >= 0;
    anim.banzai = lerp(anim.banzai, banzaiOn ? 1 : 0, 1 - Math.exp(-dt * 10));
    // 上げ下げのリズム（0.8秒周期）
    const pump = banzaiOn ? (0.5 - 0.5 * Math.cos((anim.banzaiT / 0.8) * Math.PI * 2)) : 1;

    const air = st.grounded ? 0 : 1;
    anim.work = lerp(anim.work, st.work ? 1 : 0, 1 - Math.exp(-dt * 6));
    const wk = anim.work;

    // 腰の上下と前傾
    const bob = walk * lerp(0.025, 0.07, run) * Math.abs(Math.sin(ph));
    const breathe = (1 - walk) * 0.006 * Math.sin(anim.idleT * 2.2);
    hips.position.y = HIP_Y + bob + breathe - run * 0.04 + (banzaiOn ? 0.02 * (1 - pump) : 0);
    torso.rotation.x = run * 0.28 + walk * 0.04 + air * -0.08;
    torso.rotation.y = walk * Math.sin(ph) * lerp(0.08, 0.18, run);

    // 首：止まっているときは、たまにキョロキョロ
    const lookTarget = walk < 0.1 && !banzaiOn ? Math.sin(anim.idleT * 0.5) * Math.max(0, Math.sin(anim.idleT * 0.23)) * 0.5 : 0;
    anim.lookYaw = lerp(anim.lookYaw, lookTarget, 1 - Math.exp(-dt * 3));
    neck.rotation.y = anim.lookYaw - torso.rotation.y * 0.7;
    neck.rotation.x = -torso.rotation.x * 0.6 + (banzaiOn ? -0.15 : 0);
    if (wk > 0.001) {
      // 作業中：少し前かがみで、手元をのぞきこむ
      torso.rotation.x = lerp(torso.rotation.x, 0.18, wk);
      neck.rotation.x = lerp(neck.rotation.x, 0.32, wk);
      neck.rotation.y = lerp(neck.rotation.y, Math.sin(anim.idleT * 0.7) * 0.25, wk);
    }

    // 脚
    for (const L of legs) {
      const p = ph + (L.sx < 0 ? 0 : Math.PI);
      const swing = Math.sin(p) * walk * lerp(0.45, 0.85, run);
      let knee = walk * lerp(0.12, 1.25, run) * Math.max(0, Math.cos(p)) + run * 0.2;
      let hipX = -swing;
      if (air) {  // ジャンプ中はひざを曲げる
        hipX = lerp(hipX, L.sx < 0 ? -0.6 : -0.1, 0.7);
        knee = lerp(knee, L.sx < 0 ? 0.9 : 0.5, 0.7);
      }
      L.hip.rotation.x = hipX;
      L.knee.rotation.x = knee;
      L.ankle.rotation.x = -knee * 0.35 + swing * 0.2;
      L.hip.rotation.z = 0;
    }

    // 腕（歩き → バンザイを重みで混ぜる）
    for (const A of arms) {
      const p = ph + (A.sx < 0 ? 0 : Math.PI);
      let sx = Math.sin(p) * walk * lerp(0.5, 0.95, run);   // 前後の振り
      let sz = A.sx * lerp(0.1, 0.2, run);                   // 少し外へ
      let el = -lerp(0.12, 1.4, run) * walk - 0.08;          // ひじ
      if (air) { sx = lerp(sx, -1.0, 0.5); sz = A.sx * 0.5; el = -0.4; }
      // バンザイの姿勢（真上より少し外に開く）
      const upX = -Math.PI * 0.97 * pump - 0.1 * (1 - pump);
      const upZ = A.sx * (0.42 * pump + 0.12);
      const upE = -0.05 - (1 - pump) * 0.25;
      const w = anim.banzai;
      A.shoulder.rotation.x = lerp(sx, upX, w);
      A.shoulder.rotation.z = lerp(sz, upZ, w);
      A.elbow.rotation.x = lerp(el, upE, w);
      if (wk > 0.001) {
        // 作業中：両手を前に出して、つまみやスイッチをいじる
        const t = anim.idleT * (A.sx < 0 ? 5.3 : 4.1);
        const jig = Math.sin(t) * 0.12 + Math.sin(t * 2.7) * 0.05;
        A.shoulder.rotation.x = lerp(A.shoulder.rotation.x, -1.05 + jig, wk);
        A.shoulder.rotation.z = lerp(A.shoulder.rotation.z, -A.sx * 0.28, wk);
        A.elbow.rotation.x = lerp(A.elbow.rotation.x, -0.55 - jig * 0.8, wk);
      }
    }

    // 昇柱：足場ボルトに片足ずつ、手は交互に上のボルトをつかむ
    anim.climb = lerp(anim.climb, st.climb !== undefined ? 1 : 0, 1 - Math.exp(-dt * 8));
    const cw = anim.climb;
    if (cw > 0.001) {
      anim.climbPh += dt * Math.abs(st.climb || 0) * (Math.PI * 2) / 0.9;
      const cp = anim.climbPh;
      hips.position.y = lerp(hips.position.y, HIP_Y, cw);
      torso.rotation.x = lerp(torso.rotation.x, 0.08, cw);
      torso.rotation.y = lerp(torso.rotation.y, 0, cw);
      neck.rotation.x = lerp(neck.rotation.x, st.work ? 0.1 : -0.3, cw);
      for (const L of legs) {
        const s = Math.sin(cp + (L.sx < 0 ? 0 : Math.PI));
        L.hip.rotation.x = lerp(L.hip.rotation.x, -0.55 - 0.45 * s, cw);
        L.knee.rotation.x = lerp(L.knee.rotation.x, 0.85 + 0.55 * s, cw);
        L.ankle.rotation.x = lerp(L.ankle.rotation.x, -0.3, cw);
      }
      if (!st.work) {
        for (const A of arms) {
          const s = Math.sin(cp + (A.sx < 0 ? Math.PI : 0));
          A.shoulder.rotation.x = lerp(A.shoulder.rotation.x, -2.0 - 0.45 * s, cw);
          A.shoulder.rotation.z = lerp(A.shoulder.rotation.z, -A.sx * 0.12, cw);
          A.elbow.rotation.x = lerp(A.elbow.rotation.x, -0.55 + 0.3 * s, cw);
        }
      }
    }
  }

  // ---- 墜落制止用器具（昇柱のときに着ける）----
  // フルハーネス：肩ベルト（背中で X）・胸ベルト・腿ベルト・背中の D 環。腰には U字つり用の胴ベルトと左右の D 環。
  // 形は一般的なフルハーネスの目安（特定の製品ではない）
  let harnessG = null;
  const harnessParts = {};
  function buildHarness() {
    const web = toon(0xf2b705), dark = toon(0x2b2b2b), metal = new THREE.MeshStandardMaterial({ color: 0xc9cdd1, roughness: 0.3, metalness: 0.85 });
    const g = new THREE.Group();
    const strap = (pts, r = 0.012) => {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), 24, r, 6), web);
      m.scale.set(1, 1, 1); g.add(m); return m;
    };
    // 肩ベルト：前の腰 → 肩 → 背中で交差 → 反対側の腰
    for (const sx of [-1, 1]) {
      strap([[sx * 0.09, 0.08, 0.165], [sx * 0.1, 0.3, 0.17], [sx * 0.11, 0.5, 0.135], [sx * 0.12, 0.6, 0.02], [sx * 0.1, 0.56, -0.12], [0, 0.42, -0.165], [-sx * 0.11, 0.24, -0.165], [-sx * 0.13, 0.08, -0.15]]);
    }
    // 胸ベルトとバックル
    strap([[-0.11, 0.4, 0.17], [0, 0.405, 0.18], [0.11, 0.4, 0.17]], 0.01);
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.015), dark); bk.position.set(0, 0.405, 0.185); g.add(bk);
    // 背中の D 環（ランヤードを掛ける）
    const dBack = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 8, 16), metal); dBack.position.set(0, 0.44, -0.18); g.add(dBack);
    harnessParts.back = dBack;
    // 胴ベルト（幅広）と左右の D 環（U字つりの胴綱を掛ける）
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.218, 0.214, 0.06, 28, 1, true), dark);
    waist.scale.set(1.05, 1, 0.82); waist.position.y = 0.1; g.add(waist);
    for (const sx of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 8, 16), metal);
      d.position.set(sx * 0.235, 0.1, 0.02); d.rotation.y = Math.PI / 2; g.add(d);
      harnessParts[sx < 0 ? 'left' : 'right'] = d;
    }
    torso.add(g);
    // 腿ベルト（脚の付け根）
    const legLoops = [];
    for (const L of legs) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.012, 6, 20), web);
      loop.rotation.x = Math.PI / 2; loop.position.y = -0.07; L.hip.add(loop); legLoops.push(loop);
    }
    harnessG = { g, legLoops };
  }
  function harness(on) {
    if (on && !harnessG) buildHarness();
    if (!harnessG) return;
    harnessG.g.visible = on;
    for (const l of harnessG.legLoops) l.visible = on;
  }

  function banzai() {
    anim.banzaiT = 0;
  }

  const hands = arms.map((A) => A.hand);   // 手（コードを持つ位置などに使う）
  return { root, def, anim, update, banzai, head, hands, harness, harnessParts };
}
