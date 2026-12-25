// 機器の3Dと、作業の動き（かんたん試験から呼ぶ）
//   キュービクル（models/cubicle, PF・S形）と PF付LBS（models/lbs-pf）：扉、低圧MCCBの入切、操作棒でLBSを入切
//   短絡接地器具（models/earth-tool）：検電器・放電・接地側→電路側の取付、外すときは逆の順
//   PAS（models/pas-cld）：操作ひも（環から約 1.5m。地上には届かない）を、伸縮式の操作棒（ひっかけ棒）で引く。ハンドルと指針、「操作禁止」の札。昇柱して操作ハンドルを手で入れる
//   SOG制御装置（models/dgcl-r3-j）の端子台と、試験器 RDF-2A（models/rdf-2a）をつなぐ試験コード
// どの動きも Promise を返す（終わるまで待てる）。カメラの寄りは rig.cam に入れて main.js が追いかける。

import * as THREE from 'three';
import { drawTerminal, TERMINALS } from '../../simulators/rdf-2a/sogwires.js';

const DEG = Math.PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

export function createRig({ scene, loader, obstacles, getPlayer, CUB_AT, POLE, TABLE }) {
  const rig = { cam: null, ready: false };
  const load = (url) => loader.loadAsync(url).then((g) => {
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g.scene;
  });
  const byName = (root) => { const n = {}; root.traverse((o) => { if (o.name && !n[o.name]) n[o.name] = o; }); return n; };
  const wpos = (o, out = new THREE.Vector3()) => { o.updateWorldMatrix(true, false); return o.getWorldPosition(out); };

  // ---------- 小さな動きの仕組み ----------
  const tweens = [];
  const tween = (dur, step) => new Promise((done) => tweens.push({ t: 0, dur, step, done }));
  const wait = (s) => tween(s, () => {});
  const everyFrame = [];   // 毎フレーム呼ぶもの（コードの形など）

  // ---------- 音 ----------
  let ac = null;
  const audio = () => { try { ac = ac || new AudioContext(); return ac; } catch { return null; } };
  function noise(dur, { vol = 0.25, lp = 1200, hp = 60 } = {}) {
    const a = audio(); if (!a) return;
    const n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const s = a.createBufferSource(); s.buffer = buf;
    const f1 = a.createBiquadFilter(); f1.type = 'lowpass'; f1.frequency.value = lp;
    const f2 = a.createBiquadFilter(); f2.type = 'highpass'; f2.frequency.value = hp;
    const g = a.createGain(); g.gain.value = vol;
    s.connect(f1).connect(f2).connect(g).connect(a.destination); s.start();
  }
  function tone(freq, dur, { type = 'square', vol = 0.07, slide = 0 } = {}) {
    const a = audio(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.linearRampToValueAtTime(freq + slide, a.currentTime + dur);
    g.gain.value = vol; g.gain.linearRampToValueAtTime(0, a.currentTime + dur);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur);
  }
  const sfx = {
    clunk: () => { noise(0.25, { vol: 0.5, lp: 900 }); tone(70, 0.15, { type: 'sine', vol: 0.3 }); },
    motor: () => tone(180, 1.4, { type: 'sawtooth', vol: 0.03, slide: 140 }),
    click: () => noise(0.05, { vol: 0.3, lp: 4000, hp: 800 }),
    beep: () => tone(2400, 0.09, { vol: 0.06 }),
    spark: () => noise(0.12, { vol: 0.35, lp: 8000, hp: 2000 }),
    pull: () => noise(0.4, { vol: 0.12, lp: 500 }),
    engine: () => { for (let i = 0; i < 6; i++) setTimeout(() => noise(0.12, { vol: 0.2, lp: 300 }), i * 110); },
  };
  rig.sfx = sfx;

  // ---------- カメラの寄り ----------
  // mark：画面に目印の輪を出す点（触っている所）。null なら出さない。棒を持っているときは棒の先に出す（rig.markPoint）
  const focusAt = (target, offset, mark = target) => { rig.cam = { target: target.clone(), pos: target.clone().add(offset), mark: mark && mark.clone() }; };
  rig.markPoint = () => (rig.cam ? (tool.stick?.visible && tipNow ? tipNow : rig.cam.mark) : null);
  rig.unfocus = () => { rig.cam = null; };

  // ---------- 作業員さんの手元 ----------
  function hand() {
    const p = getPlayer().root;
    const ry = p.rotation.y;
    return V(p.position.x + Math.sin(ry) * 0.3, p.position.y + 0.95, p.position.z + Math.cos(ry) * 0.3);
  }
  function restTip(len) {
    const p = getPlayer().root, ry = p.rotation.y, h = hand();
    return h.add(V(Math.sin(ry) * len * 0.35, len * 0.85, Math.cos(ry) * len * 0.35));
  }
  const UP = V(0, 1, 0);
  /** 棒の先を tip に。棒は手元から tip の方向にのばす（原点＝握りの下、先は +Y） */
  function poseStick(obj, len, tip) {
    const dir = tip.clone().sub(hand()).normalize();
    obj.position.copy(tip).addScaledVector(dir, -len);
    obj.quaternion.setFromUnitVectors(UP, dir);
  }

  // ---------- 線（たるませて描く） ----------
  const leadMats = {};
  const leadMat = (col) => (leadMats[col] ??= new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 }));
  /** a()→b() の間を、たるませた線で結ぶ。毎フレーム形を合わせる */
  function makeLead(a, b, { col = '#222', r = 0.006, sag = 0.3, via = null } = {}) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), leadMat(col));
    mesh.castShadow = true;
    scene.add(mesh);
    let key = '';
    const lead = {
      mesh, visible: true,
      update() {
        mesh.visible = lead.visible;
        if (!lead.visible) return;
        const A = a(), B = b();
        const k = A.toArray().concat(B.toArray()).map((x) => x.toFixed(3)).join(',');
        if (k === key) return;
        key = k;
        const pts = [A];
        if (via) via(A, B).forEach((p) => pts.push(p));
        else {
          const len = A.distanceTo(B);
          const s = Math.min(sag, len * 0.45);
          const m1 = A.clone().lerp(B, 0.33), m2 = A.clone().lerp(B, 0.66);
          m1.y = Math.min(m1.y, Math.min(A.y, B.y)) - s * 0.8; m2.y = Math.min(m2.y, Math.min(A.y, B.y)) - s * 0.8;
          pts.push(m1, m2);
        }
        pts.push(B);
        mesh.geometry.dispose();
        mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, r, 8, false);
      },
      remove() { scene.remove(mesh); mesh.geometry.dispose(); everyFrame.splice(everyFrame.indexOf(lead.update), 1); },
    };
    everyFrame.push(lead.update);
    return lead;
  }

  // =========================================================
  // キュービクル（PF・S形）：PF付LBS と 低圧の配線用遮断器（MCCB）
  // =========================================================
  let cub = null, C = {}, lbs = null, LB = {};
  const door = { left: 0, right: 0 };
  const lbsSt = { a: 0 };          // ブレードの角度（0＝入、55＝切）
  const LBS_OPEN = 55;
  const mccbSt = { a: 1 };         // 1＝入（レバー上）、0＝切（レバー下）
  const LEVER_ON = -0.5, LEVER_OFF = 0.5;   // レバーは前へ突き出している。X 軸まわりにマイナス＝先が上
  async function loadCubicle() {
    cub = await load('../../models/cubicle/cubicle.glb');
    cub.position.set(CUB_AT.x, CUB_AT.y, CUB_AT.z);
    scene.add(cub);
    cub.updateMatrixWorld(true);
    C = byName(cub);
    obstacles.push({ minX: CUB_AT.x - 1.22, maxX: CUB_AT.x + 1.22, minZ: CUB_AT.z - 0.72, maxZ: CUB_AT.z + 0.72 });
    lbs = await load('../../models/lbs-pf/lbs-pf.glb');
    const at = C.port_lbs ? C.port_lbs.position.clone() : V(-0.7, 1.05, -0.15);
    lbs.position.copy(at);
    cub.add(lbs);
    LB = byName(lbs);
    cub.updateMatrixWorld(true);
  }
  const cpos = (x, y, z) => cub.localToWorld(V(x, y, z));
  const portW = (name, fb) => (C[name] ? wpos(C[name]) : cpos(...fb));
  const hookW = () => (LB.port_hook ? wpos(LB.port_hook) : cpos(-0.7, 1.76, 0.2));

  rig.cubDoor = async (open) => {
    if (!cub) return;
    focusAt(cpos(0, 1.1, 0.6), V(1.2, 0.9, 3.6));
    sfx.click();
    const l0 = door.left, l1 = open ? -100 : 0, r0 = door.right, r1 = open ? 100 : 0;
    await tween(0.9, (k) => { door.left = l0 + (l1 - l0) * ease(k); });
    sfx.click();
    await tween(0.9, (k) => { door.right = r0 + (r1 - r0) * ease(k); });
    if (!open) sfx.clunk();
  };

  // 低圧の配線用遮断器（MCCB）：負荷を切ってから LBS を開く（入れるときは逆）
  const lvFocus = () => focusAt(cpos(0.55, 1.8, -0.5), V(0.2, 0.0, 1.95));
  rig.mccb = async (on, say) => {
    if (!cub) return;
    lvFocus();
    await wait(0.9);
    // 0＝動力主幹 1・2＝動力分岐 3＝電灯主幹 4〜6＝電灯分岐・予備。切は分岐→主幹、入は主幹→分岐
    const order = on ? [0, 3, 1, 2, 4, 5, 6] : [6, 5, 4, 2, 1, 3, 0];
    for (const k of order) {
      const lv = C['part_mccb_lever__' + k];
      if (!lv) continue;
      const a0 = on ? LEVER_OFF : LEVER_ON, a1 = on ? LEVER_ON : LEVER_OFF;
      await tween(0.16, (t) => { lv.rotation.x = a0 + (a1 - a0) * ease(t); });
      sfx.click();
      await wait(0.12);
    }
    mccbSt.a = on ? 1 : 0;
    say?.(on ? '低圧の配線用遮断器を、主幹→分岐の順に「入」' : '低圧の配線用遮断器を、分岐→主幹の順に「切」（負荷を切った）');
    await wait(0.6);
  };
  function setMccb() {
    for (let k = 0; k < 7; k++) { const lv = C['part_mccb_lever__' + k]; if (lv) lv.rotation.x = mccbSt.a ? LEVER_ON : LEVER_OFF; }
  }

  // PF付LBS：操作棒（フック棒）の先をフック環に掛けて、手前に引くと切・押し上げると入
  const lbsFocus = () => focusAt(cpos(-0.7, 1.5, 0.0), V(-0.3, 0.2, 2.0));
  rig.lbs = async (on, say) => {
    if (!lbs || !tool.stick) return;
    lbsFocus();
    stickOut(false);
    await wait(0.5);
    await moveTip(STICK, hookW(), 0.9);
    say?.('操作棒の先を、ブレードのフック環に掛けた');
    await wait(0.5);
    const a0 = lbsSt.a, a1 = on ? 0 : LBS_OPEN;
    const follow = () => { tipNow = hookW(); poseStick(tool.stick, STICK, tipNow); };
    everyFrame.push(follow);
    if (on) {
      await tween(0.35, (k) => { lbsSt.a = a0 + (a1 - a0) * k * k; });   // 一気に押し上げる
      sfx.clunk();
      const p = cpos(-0.7, 1.9, 0); spark(p);
    } else {
      await tween(0.45, (k) => { lbsSt.a = a0 + (a1 - a0) * ease(k); });
      sfx.clunk();
    }
    everyFrame.splice(everyFrame.indexOf(follow), 1);
    await wait(0.4);
    await moveTip(STICK, hookW().add(V(0, -0.15, 0.25)), 0.4);
    await moveTip(STICK, restTip(STICK), 0.6);
    stickIn();
  };
  rig.lookLbs = async () => { if (lbs) { focusAt(cpos(-0.7, 1.55, 0.0), V(-0.15, 0.05, 1.3)); await wait(1.6); } };
  rig.lookInside = async () => {
    if (!cub) return;
    const t0 = cpos(-0.8, 1.3, 0), t1 = cpos(0.5, 1.2, 0);
    rig.cam = { target: t0.clone(), pos: cpos(-0.1, 1.6, 2.6) };
    await tween(2.6, (k) => { rig.cam.target.copy(t0).lerp(t1, ease(k)); });
  };

  // =========================================================
  // 検電器・放電棒・短絡接地器具
  // =========================================================
  let tool = {};
  async function loadEarthTool() {
    const et = await load('../../models/earth-tool/earth-tool.glb');
    const N = byName(et);
    const take = (n) => { const o = N[n]; if (!o) return null; o.removeFromParent(); o.position.set(0, 0, 0); o.visible = false; scene.add(o); return o; };
    tool.stick = take('part_stick');
    tool.detector = take('part_detector');
    tool.clampEarth = take('part_clamp_earth');
    tool.junction = take('part_junction');
    const tpl = take('part_clamp_line');
    tool.clamps = {};
    for (const ph of ['R', 'S', 'T']) {
      const c = tpl.clone(true); c.visible = false; scene.add(c); tool.clamps[ph] = c;
    }
    scene.remove(tpl);
    // 検電器は棒の先につける
    if (tool.detector && tool.stick) {
      tool.stick.add(tool.detector);
      tool.detector.position.set(0, 1.506, 0);
      tool.detector.visible = true;
      const lamp = tool.detector.getObjectByName('part_detector__lamp');
      if (lamp && lamp.isMesh) { lamp.material = lamp.material.clone(); tool.lamp = lamp.material; }
      else if (lamp) { const m = lamp.getObjectByProperty('isMesh', true); if (m) { m.material = m.material.clone(); tool.lamp = m.material; } }
    }
  }
  const STICK = 1.506, DET = 1.806;
  const lampOn = (on) => { if (tool.lamp) { tool.lamp.emissive = new THREE.Color(on ? '#ff2a1a' : '#000'); tool.lamp.emissiveIntensity = on ? 3 : 0; } };
  const lp = (name) => {   // 端子の位置
    const fb = { port_bus_R: [-0.85, 1.905, 0.11], port_bus_S: [-0.7, 1.905, 0.11], port_bus_T: [-0.55, 1.905, 0.11],
      port_detect_R: [-0.85, 1.905, 0.03], port_detect_S: [-0.7, 1.905, 0.03], port_detect_T: [-0.55, 1.905, 0.03], port_earth: [-0.9, 0.345, 0.43] };
    return portW(name, fb[name]);
  };
  let tipNow = null;
  async function moveTip(len, to, dur) {
    const from = tipNow ? tipNow.clone() : restTip(len);
    await tween(dur, (k) => { tipNow = from.clone().lerp(to, ease(k)); poseStick(tool.stick, len, tipNow); });
  }
  function stickOut(withDetector) {
    tool.stick.visible = true;
    tool.detector.visible = withDetector;
    tipNow = restTip(withDetector ? DET : STICK);
    poseStick(tool.stick, withDetector ? DET : STICK, tipNow);
  }
  function stickIn() { tool.stick.visible = false; tipNow = null; }
  const busFocus = () => focusAt(cpos(-0.7, 1.45, 0.15), V(-0.6, 0.5, 2.6));

  rig.detect = async (say) => {
    if (!tool.stick) return;
    busFocus();
    stickOut(true);
    await wait(0.5);
    say('検電器の自己診断（テストボタン）：ピピッと鳴って光ればOK');
    for (let i = 0; i < 3; i++) { lampOn(true); sfx.beep(); await wait(0.18); lampOn(false); await wait(0.14); }
    for (const ph of ['R', 'S', 'T']) {
      const p = lp('port_detect_' + ph);
      await moveTip(DET, p, 0.7);
      await wait(0.7);
      say(`${ph}相：鳴らない・光らない → 無電圧`);
      await moveTip(DET, p.clone().add(V(0, -0.12, 0.2)), 0.35);
    }
    await moveTip(DET, restTip(DET), 0.6);
    stickIn();
  };

  // 放電：接地した放電棒の先を、各相に当てる
  rig.discharge = async (say) => {
    if (!tool.stick) return;
    busFocus();
    stickOut(false);
    const lead = makeLead(() => tool.stick.localToWorld(V(0, 1.35, 0)), () => lp('port_earth'), { col: '#2f8f46', r: 0.005, sag: 0.4 });
    say('放電棒の接地側を接地端子につないでから、先を各相に当てる');
    await wait(0.4);
    let first = true;
    for (const ph of ['R', 'S', 'T']) {
      const p = lp('port_bus_' + ph);
      await moveTip(STICK, p, 0.7);
      if (first) { spark(p); sfx.spark(); first = false; }
      await wait(0.5);
      await moveTip(STICK, p.clone().add(V(0, -0.12, 0.2)), 0.35);
    }
    say('ケーブルやコンデンサに残った電荷を、大地へ逃がした');
    await moveTip(STICK, restTip(STICK), 0.6);
    lead.remove();
    stickIn();
  };
  function spark(p) {
    const l = new THREE.PointLight('#9fd4ff', 6, 1.5);
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: '#e8f6ff' }));
    l.position.copy(p); s.position.copy(p);
    scene.add(l, s);
    setTimeout(() => { scene.remove(l, s); s.geometry.dispose(); }, 140);
  }

  // 短絡接地器具：接続金具（集合部）はLBSの前の空中にぶら下げる
  const JUNC = () => cpos(-0.7, 1.05, 0.56);
  let earthLead = null;
  const phaseLeads = {};
  const jport = (n) => { const o = tool.junction.getObjectByName('port_junction_' + n); return o ? wpos(o) : wpos(tool.junction); };
  const clampLeadPort = (c) => { const o = c.getObjectByName('port_clamp_line_lead'); return o ? wpos(o) : wpos(c); };

  rig.earthSide = async (attach, say) => {
    if (!tool.clampEarth) return;
    focusAt(cpos(-0.75, 0.7, 0.5), V(1.3, 0.6, 2.0));
    const ce = tool.clampEarth, J = tool.junction;
    const port = lp('port_earth');
    if (attach) {
      J.visible = true; J.position.copy(JUNC());
      ce.visible = true;
      const from = hand();
      earthLead = makeLead(() => { const o = ce.getObjectByName('port_clamp_earth_lead'); return o ? wpos(o) : wpos(ce); }, () => jport('E'), { col: '#2f8f46', r: 0.007, sag: 0.25 });
      await tween(0.9, (k) => { ce.position.copy(from).lerp(port, ease(k)); });
      sfx.click();
      say('接地側のクランプを、接地端子（接地母線）にしっかり締めた');
      await wait(0.6);
    } else {
      const to = hand();
      await tween(0.9, (k) => { ce.position.copy(port).lerp(to, ease(k)); });
      ce.visible = false; J.visible = false;
      earthLead?.remove(); earthLead = null;
      say('最後に接地側を外した');
      await wait(0.4);
    }
  };
  rig.lineSide = async (attach, say) => {
    if (!tool.stick) return;
    busFocus();
    stickOut(false);
    const order = attach ? ['R', 'S', 'T'] : ['T', 'S', 'R'];
    for (const ph of order) {
      const c = tool.clamps[ph], p = lp('port_bus_' + ph);
      const follow = () => { c.position.copy(tipNow); };
      if (attach) {
        c.visible = true;
        phaseLeads[ph] = makeLead(() => clampLeadPort(c), () => jport(ph), { col: '#b8742e', r: 0.006, sag: 0.15 });
        everyFrame.push(follow);
        await moveTip(STICK, p, 0.9);
        everyFrame.splice(everyFrame.indexOf(follow), 1);
        c.position.copy(p);
        sfx.click();
        say(`${ph}相に電路側クランプを掛けて締めた`);
        await wait(0.3);
        await moveTip(STICK, p.clone().add(V(0, -0.15, 0.25)), 0.4);
      } else {
        await moveTip(STICK, p, 0.8);
        sfx.click();
        everyFrame.push(follow);
        await moveTip(STICK, restTip(STICK), 0.9);
        everyFrame.splice(everyFrame.indexOf(follow), 1);
        c.visible = false;
        phaseLeads[ph]?.remove(); delete phaseLeads[ph];
        say(`${ph}相のクランプを外した`);
      }
    }
    await moveTip(STICK, restTip(STICK), 0.5);
    stickIn();
  };

  // =========================================================
  // PAS（操作ひも・ハンドル・指針・札）
  // =========================================================
  let pas = null, P = {};
  const pasSt = { h: 28, p: 35, closed: true };
  const pasGoal = { h: 28, p: 35 };   // 試験器シミュレータの PAS の状態（動きの途中でないときは、ここへ寄せる）
  let pasBusy = false;
  const ropes = {};
  let tagMesh = null;
  rig.attachPas = (model) => {
    pas = model; P = byName(model);
    const ropeMat = new THREE.MeshLambertMaterial({ color: '#f1efe6' });
    for (const [nm, col, dx] of [['close', '#d8322b', 0.05], ['open', '#2e9d4e', -0.05]]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6), ropeMat);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 12), new THREE.MeshLambertMaterial({ color: col }));
      grip.castShadow = true;
      scene.add(rope, grip);
      ropes[nm] = { rope, grip, ring: P['part_operating_handle__rope_' + nm], pull: 0, dx };
    }
    // 「操作禁止」の札
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 160);
    g.strokeStyle = '#d0021b'; g.lineWidth = 12; g.strokeRect(6, 6, 244, 148);
    g.fillStyle = '#d0021b'; g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('操作禁止', 128, 62);
    g.fillStyle = '#222'; g.font = 'bold 24px sans-serif'; g.fillText('作業中・投入するな', 128, 118);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    tagMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    tagMesh.visible = false;
    scene.add(tagMesh);
    everyFrame.push(updatePas);
  };
  const ROPE_LEN = 1.5;   // 操作ひもの長さ（環から握りまで）。地上には届かないので、地上からは操作棒で引く
  function updatePas() {
    if (!pas) return;
    if (!pasBusy) { pasSt.h += (pasGoal.h - pasSt.h) * 0.2; pasSt.p += (pasGoal.p - pasSt.p) * 0.2; }
    if (P.part_operating_handle) P.part_operating_handle.rotation.set(0, 0, -pasSt.h * DEG);
    if (P.part_position_indicator) P.part_position_indicator.rotation.set(0, 0, -pasSt.p * DEG);
    for (const r of Object.values(ropes)) {
      const top = r.ring ? wpos(r.ring) : V(POLE.x + r.dx, 7.3, POLE.z + 0.45);
      const gy = top.y - ROPE_LEN - 0.28 * Math.sin(Math.min(1, r.pull) * Math.PI);
      const bottom = V(top.x, gy, top.z);
      const len = top.y - gy;
      r.rope.scale.set(1, len, 1);
      r.rope.position.set(top.x, gy + len / 2, top.z);
      r.grip.position.set(top.x, gy - 0.07, top.z);
      void bottom;
    }
    // 「操作禁止」の札は、地上から見える電柱の目の高さに下げる（ひもの先は手が届かない）
    if (tagMesh) tagMesh.position.set(POLE.x, 1.85, POLE.z + 0.24);
  }
  // 伸縮式の操作棒（ひっかけ棒）：検電器の棒の形をのばして使う
  const HOOK_LEN = 4.9;
  const gripW = (r) => r.grip.position.clone().add(V(0, -0.08, 0));
  rig.pas = async (close) => {
    pasBusy = true;
    const r = ropes[close ? 'close' : 'open'];
    focusAt(V(POLE.x, 3.6, POLE.z + 0.4), V(3.6, -1.2, 7.2), r ? gripW(r) : null);   // 柱の全体（地上の人と PAS）を入れる。目印は操作ひもの握り
    let follow = null;
    if (tool.stick && r) {
      tool.stick.scale.set(1, HOOK_LEN / STICK, 1);
      tool.stick.visible = true; tool.detector.visible = false;
      tipNow = restTip(HOOK_LEN); poseStick(tool.stick, HOOK_LEN, tipNow);
      await wait(0.3);
      await moveTip(HOOK_LEN, gripW(r), 1.2);   // 先のかぎを、ひもの握りの下の輪に掛ける
      follow = () => { tipNow = gripW(r); poseStick(tool.stick, HOOK_LEN, tipNow); };
      everyFrame.push(follow);
      await wait(0.4);
    } else await wait(0.8);
    sfx.pull();
    await tween(0.5, (k) => { if (r) r.pull = k * 0.5; });
    // ハンドルが倒れ、指針が変わる（入＝赤、切＝緑）
    const h0 = pasSt.h, h1 = close ? 28 : -28, p0 = pasSt.p, p1 = close ? 35 : -35;
    sfx.clunk();
    await tween(0.25, (k) => { pasSt.h = h0 + (h1 - h0) * k; pasSt.p = p0 + (p1 - p0) * k; });
    pasSt.closed = close;
    pasGoal.h = h1; pasGoal.p = p1;
    pasBusy = false;
    await tween(0.5, (k) => { if (r) r.pull = 0.5 + k * 0.5; });
    if (r) r.pull = 0;
    if (follow) {
      everyFrame.splice(everyFrame.indexOf(follow), 1);
      await moveTip(HOOK_LEN, gripW(r).add(V(0, -0.3, 0.3)), 0.5);   // かぎを外す
      await moveTip(HOOK_LEN, restTip(HOOK_LEN), 0.7);
      stickIn(); tool.stick.scale.set(1, 1, 1);
    }
    focusAt(pas ? wpos(pas).add(V(0, 0.15, 0)) : V(POLE.x, 7.5, POLE.z), V(1.2, -0.4, 2.6));
    await wait(1.4);
  };
  /** 地上から PAS を見上げる（開放したのを見る） */
  rig.focusPas = () => focusAt(pas ? wpos(pas) : V(POLE.x, 7.4, POLE.z + 0.45), V(1.8, -1.2, 3.6));
  rig.tag = async (show) => {
    if (!tagMesh) return;
    focusAt(V(POLE.x, 1.6, POLE.z + 0.45), V(1.0, 0.3, 2.0));
    await wait(0.5);
    sfx.click();
    tagMesh.visible = show;
    await wait(0.8);
  };

  // =========================================================
  // 昇柱（足場ボルト・U字つり胴綱）と、PAS の操作ハンドルを手で操作
  // =========================================================
  // 電柱の −x 側（PAS の操作ハンドルの斜め後ろ）に取り付く。足の高さ top まで登る
  const CLIMB = { x: POLE.x - 0.5, z: POLE.z + 0.1, top: 6.45 };
  rig.CLIMB = CLIMB;
  rig.onPole = false;
  // U字つり胴ベルトの胴綱：腰の左右の D 環から、柱の裏を回す（局所の +z が電柱の向き。腰の高さに置く）
  let belt = null;
  function beltMesh() {
    if (belt) return belt;
    const d = Math.hypot(POLE.x - CLIMB.x, POLE.z - CLIMB.z), r = 0.19;   // 柱の中心まで・柱の太さ＋余裕
    const pts = [[-0.24, 0.02], [-0.25, 0.18], [-0.21, d - 0.1], [-r, d + 0.02], [-0.12, d + r - 0.03], [0, d + r + 0.01], [0.12, d + r - 0.03], [r, d + 0.02], [0.21, d - 0.1], [0.25, 0.18], [0.24, 0.02]]
      .map(([x, z]) => V(x, (z > d - 0.2 ? 0.12 : 0) + Math.min(z, d) * 0.12, z));   // 柱側を少し高く（体を預けて、後ろにもたれる形）
    belt = new THREE.Group();
    belt.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.011, 8), new THREE.MeshLambertMaterial({ color: '#1f1f1f' })));
    const hookMat = new THREE.MeshStandardMaterial({ color: '#c9cdd1', roughness: 0.3, metalness: 0.85 });
    for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.007, 8, 16, Math.PI * 1.5), hookMat); h.position.set(sx * 0.245, 0.03, 0.06); h.rotation.y = Math.PI / 2; belt.add(h); }
    belt.visible = false;
    scene.add(belt);
    return belt;
  }
  // ランヤード（背中の D 環 → ショックアブソーバ → 頭より上の足場ボルトに大フック）。昇り降りに合わせて掛けかえる
  // ボルトは main.js の足場ボルトと同じ並び（地上 1.8m から 0.45m おき、昇る側の左右に互い違い）
  let lanyard = null;
  const lanMat = new THREE.MeshLambertMaterial({ color: '#e0661b' });
  const metal = new THREE.MeshStandardMaterial({ color: '#c9cdd1', roughness: 0.3, metalness: 0.85 });
  const lanHook = new THREE.Group();
  {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 8, 20, Math.PI * 1.55), metal);
    ring.rotation.z = Math.PI * 0.72;
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.09, 8), metal); shank.position.y = -0.08;
    const gate = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.06, 0.012), new THREE.MeshLambertMaterial({ color: '#2b2f33' }));
    gate.position.set(0.035, -0.035, 0); gate.rotation.z = 0.5;
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.005, 6, 12), metal); eye.position.y = -0.135;
    lanHook.add(ring, shank, gate, eye);
  }
  lanHook.visible = false; scene.add(lanHook);
  const absorber = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, 0.04), new THREE.MeshLambertMaterial({ color: '#2d3136' }));
  absorber.visible = false; scene.add(absorber);
  const boltAway = Math.atan2(-0.5, 0.1);
  // 柱の上のほう（足場ボルトより上）は、柱に巻いたスリングに掛ける
  const sling = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.014, 6, 24), new THREE.MeshLambertMaterial({ color: '#2d3136' }));
  sling.rotation.x = Math.PI / 2; sling.visible = false; scene.add(sling);
  function boltHook(y) {
    const want = y + 2.7;   // 足元から 2.7m 上（頭より上）に掛ける
    const i = Math.floor((want - 1.8) / 0.45);
    if (i <= 11) {
      const k = Math.max(0, i), by = 1.8 + k * 0.45, ang = boltAway + (k % 2 ? 1 : -1) * 1.15;
      const r = 0.2 - 0.06 * (by / 11) + 0.05;   // 柱の表面から少し出たところ（ボルトの根元寄り）
      sling.visible = false;
      return { p: V(POLE.x + Math.sin(ang) * r, by, POLE.z + Math.cos(ang) * r), ang };
    }
    const sy = Math.min(9.3, want), ang = boltAway + 1.15, r = 0.2 - 0.06 * (sy / 11) + 0.02;
    sling.visible = true; sling.position.set(POLE.x, sy, POLE.z); sling.scale.setScalar((r) / 0.17);
    return { p: V(POLE.x + Math.sin(ang) * (r + 0.03), sy - 0.02, POLE.z + Math.cos(ang) * (r + 0.03)), ang };
  }
  function drawLanyard(pl, on) {
    if (lanyard) { scene.remove(lanyard); lanyard.geometry.dispose(); lanyard = null; }
    lanHook.visible = absorber.visible = !!on;
    if (!on) sling.visible = false;
    if (!on || !pl.harnessParts?.back) return;
    pl.root.updateMatrixWorld(true);
    const a = pl.harnessParts.back.getWorldPosition(V(0, 0, 0));
    const { p: hook, ang } = boltHook(pl.root.position.y);
    const eye = hook.clone().add(V(0, -0.14, 0));
    // ショックアブソーバ：D 環のすぐ上、背中にそって
    const toPole = V(POLE.x - CLIMB.x, 0, POLE.z - CLIMB.z).normalize();
    const s0 = a.clone().add(V(0, 0.09, 0)).addScaledVector(toPole, -0.03);
    absorber.position.copy(s0); absorber.rotation.set(0, faceYaw(POLE.x, POLE.z), 0);
    // 頭の横（ボルトの側）をとおして、たるみを少し持たせる
    const side = V(Math.sin(ang) - Math.sin(boltAway), 0, Math.cos(ang) - Math.cos(boltAway)).normalize();
    const top = a.clone().add(V(0, 0.5, 0)).addScaledVector(side, 0.46).addScaledVector(toPole, -0.08);   // ヘルメットのつばの外をとおす
    const mid = top.clone().lerp(eye, 0.5).addScaledVector(side, 0.12);
    const curve = new THREE.CatmullRomCurve3([a.clone().add(V(0, 0.16, 0)), a.clone().add(V(0, 0.28, 0)).addScaledVector(side, 0.22).addScaledVector(toPole, -0.08), top, mid, eye]);
    lanyard = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.014, 6), lanMat);
    scene.add(lanyard);
    lanHook.position.copy(hook); lanHook.rotation.set(0, ang + Math.PI / 2, 0);
  }
  const faceYaw = (x, z) => Math.atan2(x - CLIMB.x, z - CLIMB.z);
  function placeBelt(c) { const b = beltMesh(); b.position.set(c.pos.x, c.pos.y + 0.86, c.pos.z); b.rotation.y = faceYaw(POLE.x, POLE.z); }
  /** 柱の足元へ寄って、ハーネスを着け、胴綱とランヤードを掛ける */
  async function gearOn(pl, c) {
    const yawPole = faceYaw(POLE.x, POLE.z);
    const p0 = c.pos.clone();
    await tween(0.5, (k) => { c.pos.set(p0.x + (CLIMB.x - p0.x) * ease(k), 0, p0.z + (CLIMB.z - p0.z) * ease(k)); c.yaw = yawPole; });
    pl.harness?.(true);
    c.work = true; await wait(0.4); sfx.click();
    placeBelt(c); beltMesh().visible = true; await wait(0.3); sfx.click();
    drawLanyard(pl, true); await wait(0.3);
    c.work = false;
  }
  function gearOff(pl) {
    sfx.click(); beltMesh().visible = false; drawLanyard(pl, false); pl.harness?.(false);
  }
  /** 昇柱（up=true）・降柱（false）を自動で（かんたん試験の手順で使う） */
  rig.climb = async (up) => {
    const pl = getPlayer(); if (!pl) return;
    const yawPole = faceYaw(POLE.x, POLE.z);
    const c = pl.climb ?? { pos: pl.root.position.clone(), yaw: yawPole, rate: 0, work: false };
    pl.climb = c;
    const follow = () => {
      placeBelt(c); drawLanyard(pl, true);
      focusAt(V(POLE.x - 0.2, c.pos.y + 1.1, POLE.z + 0.1), V(-2.4, 0.4, 3.0), null);
    };
    if (up) await gearOn(pl, c); else { c.yaw = yawPole; c.work = false; }
    everyFrame.push(follow);
    const y0 = c.pos.y, y1 = up ? CLIMB.top : 0, dur = Math.abs(y1 - y0) / 1.3;
    c.rate = 1.3;
    await tween(dur, (k) => { c.pos.y = y0 + (y1 - y0) * k; });
    c.rate = 0;
    rig.onPole = up;
    everyFrame.splice(everyFrame.indexOf(follow), 1);
    if (!up) {
      await wait(0.2);
      gearOff(pl);
      pl.climb = null;
      pl.root.position.y = 0;
      await wait(0.3);
    } else await wait(0.3);
  };
  // ---- 自分で昇り降りする（かんたん試験の外。▲▼ボタン・W/S・スティックの上下） ----
  let man = null;
  rig.poleOn = async () => {
    const pl = getPlayer(); if (!pl || man) return;
    const c = { pos: pl.root.position.clone(), yaw: faceYaw(POLE.x, POLE.z), rate: 0, work: false };
    pl.climb = c;
    await gearOn(pl, c);
    man = { pl, c, dir: 0, f: null };
    man.f = (dt) => {
      const v = man.dir * 0.8;   // 昇り降りの速さ（m/s）
      c.pos.y = THREE.MathUtils.clamp(c.pos.y + v * dt, 0, CLIMB.top);
      c.rate = man.dir && c.pos.y > 0 && c.pos.y < CLIMB.top ? 1.1 : 0;
      if (man.dir) c.yaw = faceYaw(POLE.x, POLE.z);
      placeBelt(c); drawLanyard(pl, true);
    };
    everyFrame.push(man.f);
    rig.onPole = true;
  };
  rig.poleMove = (dir) => { if (man) man.dir = dir; };
  rig.poleY = () => (man ? man.c.pos.y : null);
  rig.poleTop = () => !!man && man.c.pos.y >= CLIMB.top - 0.05;
  rig.poleOff = async () => {
    if (!man || man.c.pos.y > 0.02) return false;
    const { pl } = man;
    everyFrame.splice(everyFrame.indexOf(man.f), 1);
    man.c.rate = 0; man.c.work = true; await wait(0.3);
    gearOff(pl); await wait(0.3);
    pl.climb = null; pl.root.position.y = 0;
    man = null; rig.onPole = false;
    return true;
  };
  /** 柱の上から PAS を見る（表示器・動作表示） */
  rig.lookPasTop = async (s = 1.2) => {
    const pl = getPlayer();
    const hp = P.part_operating_handle ? wpos(P.part_operating_handle) : V(POLE.x, 8.1, POLE.z + 0.68);
    if (pl?.climb) { pl.climb.yaw = faceYaw(hp.x, hp.z); pl.climb.work = true; }
    focusAt(pas ? wpos(pas).add(V(0, 0.1, 0.05)) : V(POLE.x, 7.5, POLE.z + 0.45), V(-0.9, 0.35, 1.5));
    await wait(s);
  };
  /** 操作ハンドルを手で引く（'reset'＝「切」側いっぱいでリセット、'close'＝「入」側で投入） */
  rig.pasHand = async (op) => {
    await rig.lookPasTop(0.6);
    pasBusy = true;
    const h0 = pasSt.h;
    if (op === 'reset') {
      sfx.pull();
      await tween(0.6, (k) => { pasSt.h = h0 + (-28 - h0) * ease(k); });
      sfx.click();
      pasGoal.h = -28; pasGoal.p = pasSt.p;
    } else {
      sfx.pull();
      await tween(0.45, (k) => { pasSt.h = h0 + (28 - h0) * ease(k); });
      sfx.clunk();
      const p0 = pasSt.p;
      await tween(0.25, (k) => { pasSt.p = p0 + (35 - p0) * k; });
      pasSt.closed = true;
      pasGoal.h = 28; pasGoal.p = 35;
    }
    pasBusy = false;
    await wait(0.8);
    const pl = getPlayer(); if (pl?.climb) pl.climb.work = false;
  };

  // =========================================================
  // 試験器シミュレータ（SIM）の状態を 3D に映す：PAS の開閉、DGR・SO の動作表示
  // =========================================================
  let simKey = '';
  const flagMat = {};
  rig.syncSim = (st) => {
    const key = [st.closed, st.needReset, st.gr, st.so].join();
    if (key === simKey) return;
    simKey = key;
    // トリップしたあと（要リセット）は、指針は「切」、ハンドルは「入」の位置のまま
    pasGoal.h = (st.closed || st.needReset) ? 28 : -28;
    pasGoal.p = st.closed ? 35 : -35;
    pasSt.closed = st.closed;
    for (const k of ['dgr', 'so']) {
      const o = D['part_flag_' + k]; if (!o) continue;
      o.traverse((m) => {
        if (!m.isMesh || !/flag_/.test(m.material.name)) return;
        if (!flagMat[k]) flagMat[k] = { off: m.material, on: m.material.clone() };
        flagMat[k].on.color.set('#ff7a00'); flagMat[k].on.emissive?.set('#5a2400');
        m.material = st[k === 'dgr' ? 'gr' : 'so'] ? flagMat[k].on : flagMat[k].off;
      });
    }
  };
  rig.pasState = () => ({ ...pasSt });

  // =========================================================
  // SOG制御装置の端子台と試験コード
  // =========================================================
  let dgcl = null, D = {}, tester = null, TS = {};
  const termG = new THREE.Group();
  const tpos = {};
  const dg = { door: 0 };
  let tvKey = '';
  let cordG = new THREE.Group();
  scene.add(cordG);
  rig.attachDgcl = (model) => {
    dgcl = model; D = byName(model);
    model.add(termG);
    model.updateMatrixWorld(true);
    for (const t of TERMINALS) {
      const o = D['part_terminal_block__' + t];
      if (o) tpos[t] = model.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    }
    everyFrame.push(() => { if (D.part_door) D.part_door.rotation.set(0, dg.door * DEG, 0); });
  };
  rig.attachTester = (model) => { tester = model; TS = byName(model); };

  // 試験器のまわり（接地棒・発電機）
  const extra = { earth: false, gen: false };
  let genObj = null, stake = null;
  rig.buildTableProps = () => {
    // 携帯発電機
    genObj = new THREE.Group();
    const red = new THREE.MeshLambertMaterial({ color: '#d0312d' }), blk = new THREE.MeshLambertMaterial({ color: '#2a2a2a' });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.32), blk); body.position.y = 0.2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.34), red); top.position.y = 0.4;
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96;
    const g = cv.getContext('2d'); g.fillStyle = '#d0312d'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('発電機', 128, 50);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.11), new THREE.MeshBasicMaterial({ map: tex })); label.position.set(0, 0.22, 0.161);
    genObj.add(body, top, label);
    for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45, 8), red); f.rotation.z = Math.PI / 2; f.position.set(0, 0.47, sx * 0.15); genObj.add(f); }
    genObj.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    genObj.position.set(TABLE.x + 1.0, 0, TABLE.z - 0.1);
    genObj.rotation.y = -0.5;
    scene.add(genObj);
    obstacles.push({ minX: genObj.position.x - 0.25, maxX: genObj.position.x + 0.25, minZ: genObj.position.z - 0.2, maxZ: genObj.position.z + 0.2 });
    // 接地棒（打ち込み）
    stake = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.25, 8), new THREE.MeshLambertMaterial({ color: '#b9bec4' }));
    rod.position.y = 0.1; stake.add(rod);
    stake.position.set(TABLE.x + 0.45, 0, TABLE.z + 0.55);
    scene.add(stake);
  };

  const PORT_OF = { aux: 'port_aux', volt: 'port_voltage', cur: 'port_current', trip: 'port_trip' };
  const BAND = { aux: '#dddddd', volt: '#d32f2f', cur: '#2e9e44', trip: '#f2c200' };
  const kindOf = (tag) => (tag.startsWith('補助') ? 'aux' : tag.startsWith('電圧') ? 'volt' : tag.startsWith('電流') ? 'cur' : 'trip');
  const testerPort = (name) => (TS[name] ? wpos(TS[name]) : (tester ? wpos(tester).add(V(0, 0.18, 0)) : V(TABLE.x, 0.9, TABLE.z)));

  /** 端子台と試験コードを、いまの結線（tv：SIM.terminalView()）どおりに描きなおす */
  rig.setTerminal = (tv) => {
    if (!dgcl || !tv) return;
    const key = JSON.stringify(tv) + JSON.stringify(extra);
    if (key === tvKey) return;
    tvKey = key;
    const ends = drawTerminal(THREE, termG, tpos, tv, { bottom: 0.012 });
    // 長いコード：クリップ2本を途中でまとめて、1本のケーブルで試験器のコネクタへ
    scene.remove(cordG); cordG.traverse((o) => o.geometry?.dispose());
    cordG = new THREE.Group(); scene.add(cordG);
    const groups = {};
    for (const e of ends) (groups[kindOf(e.tag)] ??= []).push({ ...e, w: dgcl.localToWorld(e.end.clone()) });
    const mat = (c) => leadMat(c);
    const tube = (pts, r, col) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, r, 8, false), mat(col)); m.castShadow = true; cordG.add(m); };
    const kinds = Object.keys(groups);
    kinds.forEach((k, i) => {
      const list = groups[k];
      const avg = list.reduce((s, e) => s.add(e.w), V(0, 0, 0)).multiplyScalar(1 / list.length);
      const J = avg.clone().add(V(0.02 * (i - 1.5), -0.22, 0.06));   // 分かれ目
      for (const e of list) tube([e.w, e.w.clone().lerp(J, 0.5).add(V(0, -0.02, 0)), J], 0.0022, e.col);
      const port = testerPort(PORT_OF[k]);
      const up = port.clone().add(V(0, 0.07, 0));
      const mid = J.clone().lerp(port, 0.5); mid.y = Math.min(J.y, port.y) - 0.35 - i * 0.04;
      tube([J, J.clone().add(V(0, -0.15, 0.05)), mid, up.clone().add(V(-0.05, 0.04, -0.1)), up, port.clone().add(V(0, 0.02, 0))], 0.0045, '#2d3238');
      // コネクタ（色の帯）
      const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.04, 14), mat('#3a3f45'));
      plug.position.copy(port).add(V(0, 0.02, 0)); cordG.add(plug);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.008, 14), mat(BAND[k]));
      band.position.copy(port).add(V(0, 0.032, 0)); cordG.add(band);
    });
    if (extra.earth && stake) {
      const port = testerPort('port_ground'), s = stake.position.clone().add(V(0, 0.2, 0));
      tube([port.clone().add(V(0, 0.02, 0)), port.clone().add(V(0.05, 0.06, 0.05)), port.clone().lerp(s, 0.5).add(V(0, -0.1, 0)), s], 0.003, '#2f8f46');
    }
    if (extra.gen && genObj) {
      const port = testerPort('port_ac_input'), s = genObj.localToWorld(V(-0.2, 0.25, 0.16));
      const mid = port.clone().lerp(s, 0.5); mid.y = 0.03;
      tube([port.clone().add(V(0, 0.02, 0)), port.clone().add(V(0.05, 0.08, -0.04)), mid, s], 0.004, '#1c1c1c');
    }
  };
  rig.setExtra = (patch) => { Object.assign(extra, patch); tvKey = ''; };

  rig.ctrlDoor = async (open) => {
    focusAt(rig.dgclCenter(), V(0.38, 0.12, 0.62));
    await wait(0.4);
    sfx.click();
    const a0 = dg.door, a1 = open ? 115 : 0;
    await tween(0.7, (k) => { dg.door = a0 + (a1 - a0) * ease(k); });
    await wait(0.3);
  };
  rig.ctrlDoorOpen = () => dg.door > 1;
  rig.dgclCenter = () => (dgcl ? new THREE.Box3().setFromObject(dgcl).getCenter(new THREE.Vector3()).add(V(0, -0.04, 0)) : V(POLE.x, 1.35, POLE.z + 0.4));
  rig.lookDgcl = async (s = 0.9) => { focusAt(rig.dgclCenter(), V(0.26, 0.06, 0.45)); await wait(s); };
  rig.lookCords = async (s = 1.2) => {
    const t = rig.dgclCenter().lerp(tester ? wpos(tester) : V(TABLE.x, 0.8, TABLE.z), 0.5);
    focusAt(t, V(1.3, 0.9, 2.3), null); await wait(s);
  };
  rig.lookTable = async (s = 1.0) => { focusAt(tester ? wpos(tester).add(V(0.3, 0, 0)) : V(TABLE.x, 0.8, TABLE.z), V(0.7, 0.9, 1.6)); await wait(s); };
  rig.startGen = async () => {
    if (!genObj) return;
    sfx.engine();
    const p0 = genObj.position.clone();
    await tween(0.8, (k) => { genObj.position.set(p0.x + (Math.random() - 0.5) * 0.006 * (1 - k * 0.6), p0.y, p0.z); });
    genObj.position.copy(p0);
    rig.genRunning = true;
  };
  rig.stopGen = () => { rig.genRunning = false; };

  // ---------- 毎フレーム ----------
  rig.update = (dt) => {
    for (const tw of tweens.slice()) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.step(k);
      if (k >= 1) { tweens.splice(tweens.indexOf(tw), 1); tw.done(); }
    }
    if (C.part_door_left) C.part_door_left.rotation.set(0, door.left * DEG, 0);
    if (C.part_door_right) C.part_door_right.rotation.set(0, door.right * DEG, 0);
    if (LB.part_blades) LB.part_blades.rotation.x = lbsSt.a * DEG;
    if (rig.genRunning && genObj) genObj.children[0].position.x = (Math.random() - 0.5) * 0.002;
    for (const f of everyFrame.slice()) f(dt);
  };

  /** はじめの状態に戻す（もう一回のとき） */
  rig.reset = () => {
    door.left = 0; door.right = 0; dg.door = 0;
    lbsSt.a = 0; mccbSt.a = 1; setMccb();
    pasSt.h = 28; pasSt.p = 35; pasSt.closed = true;
    pasGoal.h = 28; pasGoal.p = 35; pasBusy = false;
    simKey = '';
    if (belt) belt.visible = false;
    if (man) { everyFrame.splice(everyFrame.indexOf(man.f), 1); man.pl.harness?.(false); man = null; }
    drawLanyard(null, false);
    { const pl0 = getPlayer(); pl0?.harness?.(false); }
    rig.onPole = false;
    const pl = getPlayer(); if (pl?.climb) { pl.climb = null; pl.root.position.y = 0; }
    if (tagMesh) tagMesh.visible = false;
    for (const ph of Object.keys(phaseLeads)) { phaseLeads[ph].remove(); delete phaseLeads[ph]; }
    earthLead?.remove(); earthLead = null;
    for (const c of Object.values(tool.clamps ?? {})) c.visible = false;
    if (tool.clampEarth) tool.clampEarth.visible = false;
    if (tool.junction) tool.junction.visible = false;
    if (tool.stick) stickIn();
    extra.earth = extra.gen = false; rig.genRunning = false;
    tvKey = '';
    rig.cam = null;
  };

  rig.load = Promise.all([loadCubicle(), loadEarthTool()]).then(() => { setMccb(); rig.ready = true; }).catch((e) => console.warn('キュービクルの3Dを読み込めませんでした', e));
  return rig;
}
