// 作業員さんの広場に置く「絶縁用ゴム長靴の耐電圧試験」の作業場所。
// 3D は練習ページ（simulators/boots-withstand/scene.js の buildRig）をそのまま使う：
//   机の上のマルチリレーテスタ、絶縁シートの上の耐圧トランス、試験用水槽と長靴、接地端子、コンセント、区画のロープと表示。
// 試験の状態（boots-core の st）を 3D に映す。高圧が出ている間は回転灯が回る。
// createBootsArea({ scene, renderer, obstacles, at }) → { root, spot, guard, inArea(x, z), update(dt, st) }
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildRig } from '../../simulators/boots-withstand/scene.js';

// 練習ページを開く前の形（simulators/boots-withstand/app.js の reset() と同じ）
const IDLE = {
  boots: false, water: 'none', sheet: false, sign: false, cords: {}, hvLead: false,
  ipr: { power: false, started: false, path: 'SET', contact: 'TRIP', meter: 25, resistance: 2, knob: 0, earth: false, current: 0, elapsed: 0, operated: false, mode: 'OCR', vrange: '75', volt: 0 },
  mA: 0, hvt: { range: '500', adj: 1 }, glow: 0, flash: null,
};

export function createBootsArea({ scene, renderer, obstacles, at }) {
  const root = new THREE.Group();
  root.position.set(at.x, 0, at.z);
  scene.add(root);
  root.updateMatrixWorld(true);

  // 作業場のコンクリートの床（練習ページの床と同じ広さの目安）
  const pad = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.03, 2.6), new THREE.MeshLambertMaterial({ color: 0xb9bcbc }));
  pad.position.set(0, -0.012, 0.25);
  pad.receiveShadow = true;
  root.add(pad);

  const rig = buildRig(root);

  // 広場は環境マップなしなので、金属の部品が真っ黒にならないよう、この場所の部品にだけ映り込みを足す
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  function dress() {
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) if (m.isMeshStandardMaterial && !m.envMap) { m.envMap = env; m.envMapIntensity = 0.7; m.needsUpdate = true; }
    });
  }
  rig.set(IDLE);
  dress();

  // 回転灯（区画の表示板の上）。高圧が出ている間だけ回って光る
  const lamp = new THREE.Group();
  lamp.position.set(1.35, 1.1, 1.0);
  root.add(lamp);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.03, 16), new THREE.MeshLambertMaterial({ color: 0x333333 }));
  const domeMat = new THREE.MeshLambertMaterial({ color: 0xc0261b, emissive: 0xff2a10, emissiveIntensity: 0, transparent: true, opacity: 0.85 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
  dome.position.y = 0.015;
  const beam = new THREE.SpotLight(0xff3018, 0, 6, 0.5, 0.6);
  beam.position.y = 0.04;
  beam.target.position.set(1, 0.03, 0);
  lamp.add(base, dome, beam, beam.target);

  // ぶつかる物（机・耐圧トランス・水槽・コンセントの柱）。位置は buildRig の中の配置と合わせる
  for (const [x, z, w, d] of [[-1.25, -0.05, 1.15, 0.55], [0.15, 0, 0.66, 0.3], [1.45, -0.05, 0.75, 0.48], [-2.15, -0.35, 0.14, 0.14]]) {
    obstacles.push({ minX: at.x + x - w / 2, maxX: at.x + x + w / 2, minZ: at.z + z - d / 2, maxZ: at.z + z + d / 2 });
  }

  const W = (x, z) => new THREE.Vector3(at.x + x, 0, at.z + z);
  // 試験をする人は、机の手前（ロープの内側）に立つ
  const spot = {
    id: 'boots', name: '絶縁用ゴム長靴の耐電圧試験', sub: 'マルチリレーテスタ × 耐圧トランス',
    stand: W(-1.25, 0.58), lookAt: W(-1.25, -0.05),
    helmet: true,   // この場所は別のページを開かず、広場で試験する（boots-quest.js）
  };
  // 見張りの人は、ロープの外から水槽のほうを見る
  const guard = { stand: W(0.8, 1.55), lookAt: W(1.0, 0) };
  // ほかの人が入らない範囲（ロープの内側と、機器のまわり）
  const AREA = { minX: at.x - 2.5, maxX: at.x + 2.5, minZ: at.z - 0.75, maxZ: at.z + 1.2 };
  const inArea = (x, z) => x > AREA.minX && x < AREA.maxX && z > AREA.minZ && z < AREA.maxZ;

  let last = '', t = 0, hv = 0;
  function update(dt, st) {
    t += dt;
    if (st) {
      const key = JSON.stringify(st);
      if (key !== last) {
        last = key;
        rig.set(st);
        dress();   // コードは状態が変わるたびに作り直されるので、そのたびに足す
      }
      hv = st.ipr.started && st.ipr.power ? st.ipr.knob * 120 : 0;
    } else {
      hv = 0;
      if (last !== 'idle') { last = 'idle'; rig.set(IDLE); dress(); }
    }
    rig.tick();
    const on = hv > 200;
    lamp.rotation.y += on ? dt * 9 : 0;
    domeMat.emissiveIntensity = on ? 0.6 + 0.4 * Math.sin(t * 18) : 0;
    beam.intensity = on ? 18 : 0;
    return { hv, live: on };
  }

  return { root, spot, guard, inArea, update };
}
