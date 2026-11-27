// =============================================================
// 接続点（port）を扱う関数
// 将来の組み立て機能（assemblies/*.json）から使う想定で、main.jsとは分けておく。
//
// 座標の決まり（glTFに書き出したあと＝Three.jsの中）
//   ・+Y が上、+Z が機器の正面（Blenderの -Y 正面がここで +Z になる）
//   ・portの向き：Emptyのローカル +Y 方向
//     （BlenderでEmptyの「単一の矢印」が指すローカル +Z が、書き出すと +Y になる）
// =============================================================

import * as THREE from 'three';

/** portのローカルの向き（Three.jsの中では +Y） */
export const PORT_LOCAL_DIRECTION = new THREE.Vector3(0, 1, 0);

/** 名前が port_ で始まるか */
export function isPortName(name) {
  return typeof name === 'string' && name.startsWith('port_');
}

/**
 * モデルの中のportを全部取り出す。
 * @param {THREE.Object3D} root  読み込んだモデルのいちばん上
 * @returns {Array<{id:string, object:THREE.Object3D, position:THREE.Vector3,
 *                  quaternion:THREE.Quaternion, direction:THREE.Vector3}>}
 *   position・quaternion・direction はワールド座標
 */
export function getPorts(root) {
  root.updateWorldMatrix(true, true);
  const ports = [];
  root.traverse((obj) => {
    if (!isPortName(obj.name)) return;
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    obj.matrixWorld.decompose(position, quaternion, scale);
    const direction = PORT_LOCAL_DIRECTION.clone().applyQuaternion(quaternion).normalize();
    ports.push({ id: obj.name, object: obj, position, quaternion, direction });
  });
  return ports;
}

/** idを指定して1つだけ取り出す。見つからなければ null */
export function getPort(root, id) {
  return getPorts(root).find((p) => p.id === id) ?? null;
}

/**
 * 組み立て用（将来）：movingRoot を動かして、movingPortId を fixedPort に重ねる。
 * 向きは「向かい合わせ」にする（出ていく方向が逆向きになる）。
 * 軸まわりのねじれは考えない簡単な版。
 *
 * @param {THREE.Object3D} movingRoot  動かす機器（シーン直下に置いてあること）
 * @param {string} movingPortId        動かす機器のport名
 * @param {{position:THREE.Vector3, direction:THREE.Vector3}} fixedPort  相手のport（getPortの結果）
 */
export function snapPortTo(movingRoot, movingPortId, fixedPort) {
  const moving = getPort(movingRoot, movingPortId);
  if (!moving) throw new Error(`port が見つかりません: ${movingPortId}`);

  // 1) 向きを合わせる：movingの向きを、fixedの逆向きへ回す
  const target = fixedPort.direction.clone().negate();
  const turn = new THREE.Quaternion().setFromUnitVectors(moving.direction, target);
  movingRoot.quaternion.premultiply(turn);
  movingRoot.updateWorldMatrix(true, true);

  // 2) 位置を合わせる：回したあとのportの位置が、fixedの位置に来るよう平行移動
  const after = getPort(movingRoot, movingPortId);
  movingRoot.position.add(fixedPort.position.clone().sub(after.position));
  movingRoot.updateWorldMatrix(true, true);
}

/**
 * 組み立て定義の "port_secondary_{phase}" のような書き方を、相ごとに展開する。
 * expandPortName('port_secondary_{phase}', 'R') → 'port_secondary_R'
 */
export function expandPortName(pattern, phase) {
  return phase ? pattern.replaceAll('{phase}', phase) : pattern;
}
