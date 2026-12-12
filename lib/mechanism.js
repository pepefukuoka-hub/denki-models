// =============================================================
// 機器の「中の動き」を、機器の json の mechanism から動かす（ビューアとゲームで共通）
//
// mechanism の形（例：models/vcb-ms/vcb-ms.json）
//   initial : はじめの状態の名前
//   states  : { 名前: { label, pose: { ノード名: { pos:[mm], rot:[度], scale:[倍], show:true/false } } } }
//             pos・rot・scale は、読み込んだときの形（rest）からの差。軸は three.js（x 右・y 上・z 手前）
//             pose に書いていないノードは rest に戻る
//   actions : [{ id, label, from: { 今の状態: 終わったあとの状態 }, steps: [
//               { to: 状態名 | "$"（終わったあとの状態） | { 今の状態: 状態名 }, dur: 秒, wait: 秒,
//                 spin: { ノード名: [度,度,度] }（足していく回転。歯車・カムなど）, ease: "out", say: "説明" } ] }]
//   views   : [{ label, parts: [部品ID], opacity: 0（隠す）〜1 }]  チェックで見え方を変える
//
// 使い方
//   const mech = createMechanism(root, info.mechanism, { say: (text) => ... });
//   panel.append(mech.element);   // 操作ボタンと見え方のチェック
//   毎フレーム mech.update(dt);
//   mech.run('close') でも動かせる（ゲームから）。mech.state で今の状態
// =============================================================

import * as THREE from 'three';

const SEP = '__';
const MM = 0.001;
const DEG = Math.PI / 180;

export function createMechanism(root, def, { say = () => {} } = {}) {
  const states = def.states ?? {};
  const nodes = new Map();          // 名前 → { obj, rest }
  const spinOf = new Map();         // 名前 → THREE.Vector3（度）
  const tweens = [];

  // pose・spin に出てくるノードの rest を控える
  const names = new Set();
  for (const s of Object.values(states)) Object.keys(s.pose ?? {}).forEach((n) => names.add(n));
  for (const a of def.actions ?? []) for (const st of a.steps ?? []) Object.keys(st.spin ?? {}).forEach((n) => names.add(n));
  for (const n of names) {
    const obj = root.getObjectByName(n);
    if (!obj) { console.warn('mechanism: ノードが見つかりません', n); continue; }
    nodes.set(n, {
      obj,
      rest: { pos: obj.position.clone(), rot: obj.rotation.clone(), scale: obj.scale.clone(), visible: obj.visible },
    });
    spinOf.set(n, new THREE.Vector3());
  }

  // ---- 形の計算 ----
  function target(poseName) {
    const pose = states[poseName]?.pose ?? {};
    const out = new Map();
    for (const [n, { rest }] of nodes) {
      const p = pose[n] ?? {};
      out.set(n, {
        pos: rest.pos.clone().add(new THREE.Vector3(...(p.pos ?? [0, 0, 0])).multiplyScalar(MM)),
        rot: new THREE.Vector3(rest.rot.x, rest.rot.y, rest.rot.z).add(new THREE.Vector3(...(p.rot ?? [0, 0, 0])).multiplyScalar(DEG)),
        scale: rest.scale.clone().multiply(new THREE.Vector3(...(p.scale ?? [1, 1, 1]))),
        visible: p.show ?? rest.visible,
      });
    }
    return out;
  }
  const cur = new Map();            // 名前 → { pos, rot(Vector3 ラジアン), scale, visible }
  function apply() {
    for (const [n, { obj }] of nodes) {
      const c = cur.get(n);
      const sp = spinOf.get(n);
      obj.position.copy(c.pos);
      obj.rotation.set(c.rot.x + sp.x * DEG, c.rot.y + sp.y * DEG, c.rot.z + sp.z * DEG);
      obj.scale.copy(c.scale);
      obj.visible = c.visible;
    }
  }
  function snap(poseName) {
    for (const [n, t] of target(poseName)) cur.set(n, t);
    apply();
  }

  const ease = {
    inOut: (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
    out: (k) => 1 - Math.pow(1 - k, 3),
    linear: (k) => k,
  };
  function tween(dur, step) {
    return new Promise((done) => {
      if (dur <= 0) { step(1); done(); return; }
      tweens.push({ t: 0, dur, step, done });
    });
  }
  const wait = (s) => tween(s, () => {});

  async function moveTo(poseName, dur, spin, easeName) {
    const from = new Map([...cur].map(([n, c]) => [n, { pos: c.pos.clone(), rot: c.rot.clone(), scale: c.scale.clone(), visible: c.visible }]));
    const to = target(poseName);
    const spin0 = new Map([...spinOf].map(([n, v]) => [n, v.clone()]));
    const f = ease[easeName] ?? ease.inOut;
    await tween(dur, (k) => {
      const e = f(k);
      for (const [n, a] of from) {
        const b = to.get(n);
        cur.set(n, {
          pos: a.pos.clone().lerp(b.pos, e),
          rot: a.rot.clone().lerp(b.rot, e),
          scale: a.scale.clone().lerp(b.scale, e),
          visible: e < 0.5 ? a.visible : b.visible,
        });
      }
      for (const [n, d] of Object.entries(spin ?? {})) {
        const s = spinOf.get(n);
        if (s) s.copy(spin0.get(n)).add(new THREE.Vector3(...d).multiplyScalar(k));   // 回転は一定の速さ
      }
      apply();
    });
  }

  // ---- 操作 ----
  const mech = { state: def.initial ?? Object.keys(states)[0], busy: false };
  snap(mech.state);

  mech.can = (id) => {
    const a = (def.actions ?? []).find((x) => x.id === id);
    return !!a && !mech.busy && a.from?.[mech.state] !== undefined;
  };
  mech.run = async (id) => {
    if (!mech.can(id)) return false;
    const a = def.actions.find((x) => x.id === id);
    const start = mech.state, end = a.from[start];
    mech.busy = true; refresh();
    for (const st of a.steps ?? []) {
      if (st.wait) await wait(st.wait);
      let to = st.to ?? '$';
      if (typeof to === 'object') to = to[start];
      if (to === '$') to = end;
      if (st.say) say(st.say);
      await moveTo(to, st.dur ?? 0.3, st.spin, st.ease);
    }
    mech.state = end;
    mech.busy = false; refresh();
    return true;
  };
  mech.reset = () => {
    tweens.length = 0;
    for (const v of spinOf.values()) v.set(0, 0, 0);
    mech.state = def.initial ?? Object.keys(states)[0];
    mech.busy = false;
    snap(mech.state);
    refresh();
  };
  mech.update = (dt) => {
    for (const tw of tweens.slice()) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.step(k);
      if (k >= 1) { tweens.splice(tweens.indexOf(tw), 1); tw.done(); }
    }
  };

  // ---- 見え方（カバーを外す・透かす） ----
  const baseOf = (name) => (name ?? '').split(SEP)[0];
  function setView(v, on) {
    const ids = new Set(v.parts ?? []);
    root.traverse((o) => {
      if (!ids.has(baseOf(o.name))) return;
      o.traverse((m) => {
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (!mat.userData.view0) mat.userData.view0 = { transparent: mat.transparent, opacity: mat.opacity, depthWrite: mat.depthWrite };
          const o0 = mat.userData.view0;
          if (on && v.opacity > 0) { mat.transparent = true; mat.opacity = v.opacity; mat.depthWrite = false; }
          else { mat.transparent = o0.transparent; mat.opacity = o0.opacity; mat.depthWrite = o0.depthWrite; }
          mat.needsUpdate = true;
        }
        m.userData.viewHidden = on && !(v.opacity > 0);
        m.visible = !m.userData.viewHidden;
      });
    });
  }

  // ---- 画面（ボタンとチェック） ----
  const box = document.createElement('div');
  box.className = 'mech';
  const head = document.createElement('div');
  head.className = 'mech-state';
  const btns = document.createElement('div');
  btns.className = 'mech-actions';
  const note = document.createElement('p');
  note.className = 'mech-say';
  note.textContent = 'ボタンを押すと、中の部品が動きます。';
  const buttons = (def.actions ?? []).map((a) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = a.label ?? a.id;
    b.addEventListener('click', () => mech.run(a.id));
    btns.append(b);
    return [a.id, b];
  });
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'mech-reset';
  reset.textContent = '最初に戻す';
  reset.addEventListener('click', () => mech.reset());
  btns.append(reset);
  const views = document.createElement('div');
  views.className = 'mech-views';
  for (const v of def.views ?? []) {
    const lab = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.addEventListener('change', () => setView(v, cb.checked));
    lab.append(cb, ' ', v.label);
    views.append(lab);
  }
  box.append(head, btns, note, views);
  const sayInner = say;
  // 説明は画面の欄にも出す
  // eslint-disable-next-line no-param-reassign
  function refresh() {
    head.textContent = '今の状態：' + (states[mech.state]?.label ?? mech.state);
    for (const [id, b] of buttons) b.disabled = !mech.can(id);
    reset.disabled = mech.busy;
  }
  mech.element = box;
  mech.say = (t) => { note.textContent = t; sayInner(t); };
  // run の中の say を欄に向ける
  say = mech.say;
  refresh();
  return mech;
}
