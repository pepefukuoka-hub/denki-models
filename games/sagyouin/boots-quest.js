// 長靴の耐電圧試験を、おさんぽの広場でそのまま行う（別のページは開かない）。
// 手順と計算は練習ページと同じ simulators/boots-withstand/boots-core.js。3D は広場の作業場所（boots-area.js）に映す。
// 手順ごとに、作業員さんが机の試験器・耐圧トランス・水槽・区画の表示の前へ歩いて行って作業する。
// 見張りの人（main.js）はロープの外に立つ。高圧が出ている間は回転灯が回り、近くの人は止まって見守る。
import * as THREE from 'three';
import { createBootsCore } from '../../simulators/boots-withstand/boots-core.js';
import { createBootsSound } from '../../simulators/boots-withstand/boots-sound.js';

const esc = (t = '') => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * @param api { area: createBootsArea の戻り値, at: {x,z}, hold(place), release(), toast(msg), allBanzai(), getGuard(), onEnd(),
 *              playerPos(): 作業員さんの位置, hand(): 手の位置（ワールド）, camera, canvas }
 */
export function createBootsQuest(api) {
  const card = document.getElementById('bq');
  const A = api.at;
  const P = (x, z) => new THREE.Vector3(A.x + x, 0, A.z + z);
  // 作業する場所（area の中の配置と合わせる：机 x-1.25、耐圧トランス x0.15、水槽 x1.45、表示 x1.35 z1.0）
  const PLACES = {
    tester: { stand: P(-1.95, 0.55), lookAt: P(-1.35, -0.05) },   // 机の左手前から横向きに操作する（カメラから試験器が隠れないように）
    trans: { stand: P(0.15, 0.55), lookAt: P(0.15, 0) },
    tank: { stand: P(1.45, 0.6), lookAt: P(1.45, -0.05) },
    sign: { stand: P(1.05, 0.62), lookAt: P(1.35, 1.0) },
    look: { stand: P(0.95, 0.8), lookAt: P(1.45, 0.5) },   // 水槽の手前の床に立てた長靴を、横から見る
    home: { stand: P(-0.6, 0.62), lookAt: P(0.8, 0) },
  };
  // 手順ごとの立つ場所（view は練習ページのカメラの名前）。操作盤の手順（1 分間の保持も）は、調整器を持てるよう試験器の前にいる
  const placeOf = (s) => (s.id === 'look' ? 'look' : s.id === 'area' ? 'sign' : s.panel ? 'tester' : s.id === 'earth' ? 'tank' : s.view === 'tester' ? 'tester' : s.view === 'trans' ? 'trans' : s.view === 'tank' ? 'tank' : 'home');
  // カメラ（練習ページの視点を広場の位置へずらしたもの）
  const VIEWS = {   // 作業員さんの頭で機器が隠れないよう、斜め上から（右のカードに隠れないよう、見る物は画面の左寄りに）
    home: { p: [0.9, 3.1, 4.4], t: [0.6, 0.4, 0] },
    tester: { p: [-0.1, 2.0, 1.95], t: [-0.95, 0.65, -0.05] },
    trans: { p: [1.05, 1.75, 1.7], t: [0.45, 0.3, 0] },
    tank: { p: [2.75, 2.0, 2.2], t: [1.8, 0.5, -0.05] },
  };
  const camOf = (name) => { const v = VIEWS[name] || VIEWS.home; return { pos: P(v.p[0], v.p[2]).setY(v.p[1]), target: P(v.t[0], v.t[2]).setY(v.t[1]) }; };

  let active = false, follow = true, view = 'home', msg = { t: '', cls: '' }, train = false, ended = false;
  const core = createBootsCore({
    say: (t, cls) => { msg = { t, cls }; },
    onStep: (s) => { if (active) goStep(s); },
    onChange: () => { if (active) paint(); },
  });

  function goStep(s) {
    view = s.view;
    if (s.dial || s.id === 'power') lookHv = false;   // 準備の手順と、操作盤の最初は、決まった寄り方から
    api.hold(PLACES[placeOf(s)]);
    if (s.id === 'clear') {
      const g = api.getGuard();
      api.toast(g ? `見張りの${g.def.name}さん：「区画の中、人はいません。ロープの外、よし！」` : '区画の中に人がいないのを確かめます');
    }
  }

  // ---- 手でコードをつなぐ：片方の端へ歩いて差し込み、コードを手に持って、もう片方の端まで運んでつなぐ ----
  // 電源クリップコードは、試験器の側を先につないで、コンセントは最後（つなぐ順番の基本）
  const CORD_OF = { earth: ['tankEarth', 'iprEarth', 'hvtEarth'], wire: ['te', 'c120', 'pun', 'supply', 'hvLead'] };
  const FROM_B = { supply: true };
  const carryMat = new THREE.MeshStandardMaterial({ color: 0x2d2f31, roughness: 0.55 });
  const CARRY_COLOR = { tankEarth: 0x2f8a4a, iprEarth: 0x2f8a4a, hvtEarth: 0x2f8a4a, te: 0xd9b13b, hvLead: 0xc0261b };
  let carry = null, job = null;
  const standFor = (pt) => {   // 端の手前に立つ（机・トランス・水槽にぶつからない線まで下がる）
    const z = Math.min(A.z + 0.95, Math.max(A.z + 0.55, pt.z + 0.45));
    return { stand: new THREE.Vector3(pt.x, 0, z), lookAt: new THREE.Vector3(pt.x, 0, pt.z) };
  };
  // 放電：放電棒を持って水槽の前へ行き、先の金具を電極に当てる（当てた瞬間に小さな火花）。当てたまま少し待ってから置く
  function startDisch() {
    const pt = api.area.rig.points();
    job = { kind: 'disch', i: 0, a: pt.elec, b: pt.elec, phase: 'go1', t: 0 };
    view = 'tank';
    api.hold(standFor(pt.elec));
    msg = { t: '放電棒を持って、水槽へ行きます', cls: '' };
    paint();
    return true;
  }
  function rodFromHand(tip) {   // 手から先端へ：持ち手が手の所に来る向き
    const h = api.hand();
    return { tip, dir: h.clone().sub(tip).normalize() };
  }
  function stepDisch(dt) {
    const rig = api.area.rig, h = api.hand(), p = api.playerPos();
    const g = standFor(job.a).stand;
    // ふだんの持ち方：手から前・下へ 1m ほど
    const fwd = job.a.clone().sub(h).setY(0).normalize();
    const restTip = h.clone().addScaledVector(fwd, 0.75).add(new THREE.Vector3(0, -0.55, 0));
    if (job.phase === 'go1') {
      const r = rodFromHand(restTip); rig.rodAt(r.tip, r.dir);
      if (Math.hypot(p.x - g.x, p.z - g.z) < 0.14 || job.t > 10) { job.phase = 'reach'; job.t = 0; msg = { t: '放電棒の先を電極に当てます', cls: '' }; paint(); }
    } else if (job.phase === 'reach') {
      const k = Math.min(1, job.t / 0.9), e = k * k * (3 - 2 * k);
      const tip = restTip.clone().lerp(job.a, e);
      const r = rodFromHand(tip); rig.rodAt(r.tip, r.dir);
      if (k >= 1) { job.phase = 'touch'; job.t = 0; rig.spark(job.a); snd.click(); msg = { t: 'パチッ。残っていた電荷を放電しています（当てたまま）', cls: '' }; paint(); }
    } else if (job.phase === 'touch') {
      const r = rodFromHand(job.a); rig.rodAt(r.tip, r.dir);
      if (job.t > 1.6) {
        job = null; rig.rodAt(null);
        core.do(0);   // 放電棒は電極に当てた形で置いておく
        msg = { t: '', cls: '' };
        paint();
        return;
      }
    }
  }
  // 区画の向きに合わせたベクトル（区画のローカル座標 → ワールドの向き）
  const localV = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(api.area.root.getWorldQuaternion(new THREE.Quaternion()));
  // 吊るす：床に立てた長靴を持ち上げて水槽へ運び、上から下ろして支持棒に吊るす
  function startHang() {
    const pt = api.area.rig.points();
    job = { kind: 'hang', i: 0, a: pt.bootsFloor.clone().add(new THREE.Vector3(0, 0.25, 0)), b: pt.bootsHung.clone().add(new THREE.Vector3(0, pt.bootTop, 0)), pt, phase: 'go1', t: 0 };
    view = 'tank';
    api.hold(standFor(job.a));
    msg = { t: '長靴を取りに行きます', cls: '' };
    paint();
    return true;
  }
  function stepHang() {
    const rig = api.area.rig, pt = job.pt, h = api.hand(), p = api.playerPos();
    const carryO = h.clone().add(new THREE.Vector3(0, -pt.bootTop - 0.02, 0));   // 口のあたり（吊りひも）を手に持つ
    const near = (q) => { const g = standFor(q).stand; return Math.hypot(p.x - g.x, p.z - g.z) < 0.14; };
    const ease = (k) => k * k * (3 - 2 * k);
    if (job.phase === 'go1') {
      if (near(job.a) || job.t > 10) { job.phase = 'pick'; job.t = 0; msg = { t: '長靴を持ち上げます', cls: '' }; paint(); }
    } else if (job.phase === 'pick') {
      const k = ease(Math.min(1, job.t / 0.7)); rig.bootsAt(pt.bootsFloor.clone().lerp(carryO, k));
      if (k >= 1) { job.phase = 'go2'; job.t = 0; api.hold(standFor(job.b)); msg = { t: '水槽へ運びます', cls: '' }; paint(); }
    } else if (job.phase === 'go2') {
      rig.bootsAt(carryO);
      if (near(job.b) || job.t > 12) { job.phase = 'lower'; job.t = 0; job.from = carryO.clone(); msg = { t: '上から下ろして、吊りひもを支持棒に掛けます', cls: '' }; paint(); }
    } else if (job.phase === 'lower') {
      // 水槽のふちを越えるよう、いったん上げてから真上へ、そこから下ろす
      const k = Math.min(1, job.t / 1.4), over = pt.bootsHung.clone().add(new THREE.Vector3(0, 0.45, 0));
      const q = k < 0.5 ? job.from.clone().lerp(over, ease(k / 0.5)) : over.clone().lerp(pt.bootsHung, ease((k - 0.5) / 0.5));
      rig.bootsAt(q);
      if (k >= 1) { job = null; rig.bootsAt(null); core.do(0); msg = { t: '', cls: '' }; paint(); }
    }
  }
  function startJob(i) {
    if (core.step.id === 'disch' && i === 0) return startDisch();
    if (core.step.id === 'water' && i === 0 && core.st.boots !== true) return startHang();
    const s = core.step, key = CORD_OF[s.id]?.[i];
    if (!key || job) return false;
    const st = core.st;
    const done = key === 'hvLead' ? st.hvLead : st.cords[key];
    if (done || (key === 'supply' && !st.cords.pun)) return false;   // つないである・順番ちがい → いつもどおり（注意の文を出す）
    const e = api.area.rig.ends(key); if (!e) return false;
    const [a, b] = FROM_B[key] ? [e[1], e[0]] : e;
    job = { i, key, a, b, phase: 'go1', t: 0 };
    // カメラ：両端が同じ機器のまわりなら、その機器の視点。離れていれば全体
    const zone = (q) => { const x = q.x - A.x; return x < -1.9 ? 'outlet' : x < -0.6 ? 'tester' : x < 0.6 ? 'trans' : 'tank'; };
    view = zone(a) === zone(b) && VIEWS[zone(a)] ? zone(a) : 'home';
    api.hold(standFor(a));
    msg = { t: `${s.do[i].label}：手でつなぎに行きます`, cls: '' };
    paint();
    return true;
  }
  function cancelJob() { if (job?.kind === 'disch') api.area.rig.rodAt(null); if (job?.kind === 'hang') api.area.rig.bootsAt(null); job = null; showCarry(null); }
  function showCarry(pts) {
    if (carry) { api.area.root.remove(carry); carry.geometry.dispose(); carry = null; }
    if (!pts) return;
    const L = pts.map((q) => api.area.root.worldToLocal(q.clone()));
    carry = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(L), 24, 0.005, 6), carryMat);
    api.area.root.add(carry);
  }
  function stepJob(dt) {
    if (!job) return;
    job.t += dt;
    if (job.kind === 'disch') return stepDisch(dt);
    if (job.kind === 'hang') return stepHang();
    const p = api.playerPos();
    const at = (pt) => { const g = standFor(pt).stand; return Math.hypot(p.x - g.x, p.z - g.z) < 0.14; };
    if (job.phase === 'go1' && (at(job.a) || job.t > 10)) { job.phase = 'plug1'; job.t = 0; }
    else if (job.phase === 'plug1' && job.t > 0.7) { job.phase = 'go2'; job.t = 0; api.hold(standFor(job.b)); }
    else if (job.phase === 'go2' && (at(job.b) || job.t > 12)) { job.phase = 'plug2'; job.t = 0; }
    else if (job.phase === 'plug2' && job.t > 0.7) {
      const { i, key } = job;
      cancelJob();
      api.area.rig.preGrow(key);
      core.do(i);
      if (core.step.id === 'earth' || core.step.id === 'wire') { view = core.step.view; api.hold(PLACES[placeOf(core.step)]); }
      msg = { t: '', cls: '' };
      paint();
      return;
    }
    // 持っているコード：差した端から手まで、少したるませて
    if (job.phase === 'go2' || job.phase === 'plug2') {
      const h = job.phase === 'plug2' ? job.b : api.hand();
      const a = job.a, m = a.clone().lerp(h, 0.5);
      m.y = Math.max(0.02, Math.min(a.y, h.y) - 0.25);
      carryMat.color.setHex(CARRY_COLOR[job.key] ?? 0x2d2f31);
      showCarry([a, a.clone().add(new THREE.Vector3(0, 0.04, 0)), m, h]);
    }
  }

  // ---- 試験器を 3D で直接さわる：主電源・START・STOP・RESET はクリック、調整器はつかんで回す（ホイールでも）、mA レンジはトグル ----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const ACT = { ipPower: 'power', ipStart: 'start', ipStop: 'stop', ipReset: 'reset', hvRange: 'range',
    mode: 'cycle:mode', ipPath: 'cycle:ipPath', ipMeter: 'cycle:ipMeter', ipResistance: 'cycle:ipResistance', vrange: 'cycle:vrange', hvAdj: 'cycle:hvAdj' };   // 切換スイッチは、さわるたびに次の位置へ
  let drag = null;
  function pick(e) {
    const cv = api.canvas, r = cv.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, api.camera);
    for (const h of ray.intersectObject(api.area.root, true)) {
      for (let o = h.object; o; o = o.parent) {
        const c = o.userData.rtControl;
        if (c && (ACT[c.hit.id] || c.hit.id === 'ipKnob')) return { id: c.hit.id, obj: o, point: h.point };
      }
      if (h.object.visible) return null;   // 手前に別の物がある
    }
    return null;
  }
  const can3D = () => active && (core.step.panel || core.step.dial) && !job;
  const knobAngle = (e) => {   // 調整器の中心から見たポインタの角度（度）
    const c = drag.center, r = api.canvas.getBoundingClientRect();
    return Math.atan2(e.clientY - r.top - c.y, e.clientX - r.left - c.x) * 180 / Math.PI;
  };
  function knobRadiusPx(obj) {   // 調整器のつまみが画面で何 px に見えているか（半径）
    const b = new THREE.Box3().setFromObject(obj), r = api.canvas.getBoundingClientRect();
    const c = b.getCenter(new THREE.Vector3()), rad = b.getSize(new THREE.Vector3()).length() / 2 * 0.6;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(api.camera.quaternion).multiplyScalar(rad).add(c);
    const p0 = c.project(api.camera), p1 = right.project(api.camera);
    return Math.hypot((p1.x - p0.x) / 2 * r.width, (p1.y - p0.y) / 2 * r.height);
  }
  function screenOf(obj) {
    const v = obj.getWorldPosition(new THREE.Vector3()).project(api.camera), r = api.canvas.getBoundingClientRect();
    return { x: (v.x + 1) / 2 * r.width, y: (1 - v.y) / 2 * r.height };
  }
  api.canvas.addEventListener('pointerdown', (e) => {
    if (!can3D()) return;
    const c = pick(e); if (!c) return;
    e.stopImmediatePropagation(); e.preventDefault();   // カメラの回転（OrbitControls）に渡さない
    snd.resume();
    if (c.id === 'ipKnob') {
      drag = { id: e.pointerId, center: screenOf(c.obj) };
      drag.a = knobAngle(e); drag.x = e.clientX; drag.y = e.clientY;
            drag.rad = knobRadiusPx(c.obj);
      api.canvas.setPointerCapture(e.pointerId);
      follow = true;
      return;
    }
    snd.click();
    let a = ACT[c.id];
    // 回す切換スイッチは、つまみの右側をさわると時計回り、左側なら反時計回りに 1 段
    if (a.startsWith('cycle:') && !['ipPath', 'hvAdj'].includes(c.id)) { const q = screenOf(c.obj), r = api.canvas.getBoundingClientRect(); if (e.clientX - r.left < q.x) a = 'cycle-:' + c.id; }
    core.act(a);
    paint();
  }, true);
  api.canvas.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.id) {
      // 中心から離れていれば回す角度で、近ければ上・右へ引いた量で（小さく見えていても回せるように）
      const r = api.canvas.getBoundingClientRect(), rx = e.clientX - r.left - drag.center.x, ry = e.clientY - r.top - drag.center.y;
      const a = knobAngle(e);
      // 指の動きが、つまみのまわりを回る向きなら「回した角度」で（時計回りで上がる。280° で 0→100%）、
      // そうでなければ（中心のそば・まっすぐ引く）「上・右へ引いた量」で（4px で 1%）。小さく見えていても回せるように
      const mx = e.clientX - drag.x, my = e.clientY - drag.y, rr = Math.hypot(rx, ry);
      let dk = (mx - my) * 0.25;
      if (rr > Math.max(22, drag.rad * 0.6)) {
        const tx = -ry / rr, ty = rx / rr;   // 時計回りの向き（画面は y が下向き）
        const along = mx * tx + my * ty, radial = (mx * rx + my * ry) / rr;
        if (Math.abs(along) > Math.abs(radial)) { let d = a - drag.a; d = ((d + 540) % 360) - 180; dk = d / 2.8; }
      }
      drag.a = a; drag.x = e.clientX; drag.y = e.clientY;
      core.knob(Math.max(0, Math.min(100, core.st.ipr.knob + dk)));   // 調整器は 280° で 0→100%
      meters();
      return;
    }
    if (!can3D() || e.pointerType !== 'mouse') { api.canvas.style.cursor = ''; return; }
    const c = pick(e);
    api.canvas.style.cursor = c ? (c.id === 'ipKnob' ? 'grab' : 'pointer') : '';
  });
  const endDrag = (e) => { if (drag && e.pointerId === drag.id) { drag = null; paint(); } };
  api.canvas.addEventListener('pointerup', endDrag);
  api.canvas.addEventListener('pointercancel', endDrag);
  api.canvas.addEventListener('wheel', (e) => {
    if (!can3D()) return;
    const c = pick(e); if (!c || c.id !== 'ipKnob') return;
    e.preventDefault(); e.stopImmediatePropagation();
    core.knob(Math.max(0, Math.min(100, core.st.ipr.knob + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 5 : 1))));
    meters();
  }, { passive: false, capture: true });

  // ---- 音：トランスのうなり・コロナの音・遮断のブザー（練習ページと同じ） ----
  const snd = createBootsSound();
  let lastTrip = null;

  // ---- 画面 ----
  function paint() {
    const s = core.step, st = core.st, sim = core.sim, r = core.result();
    const steps = core.STEPS.map((x, i) => `<li class="${i < core.stepIdx ? 'ok' : i === core.stepIdx ? 'now' : ''}">${esc(x.title)}</li>`).join('');
    const keep = card.querySelector('.bqbody')?.scrollTop || 0;   // 描き直しても、読んでいた位置のまま
    card.innerHTML = `<div class="qh"><b>🥾 長靴の耐電圧試験</b>
        <select id="bqMode" title="練習：毎回合格する長靴／訓練：不良品や逆極性がまざる"><option value="practice"${train ? '' : ' selected'}>練習</option><option value="training"${train ? ' selected' : ''}>訓練</option></select>
        <button data-bq="cam">${follow ? '🎥 自由に見る' : '🎥 手元を見る'}</button><button data-bq="quit">やめる</button></div><div class="bqbody">
      <details class="bqtxt"${txtOpen(s) ? ' open' : ''}><summary><b>${esc(s.title)}</b></summary><p>${esc(s.text)}</p><p class="qlaw">根拠：${esc(s.basis)}</p></details>
      ${s.do ? `<div class="qa">${s.do.map((d, i) => `<button data-do="${i}"${job ? ' disabled' : ''}>${esc(d.label)}</button>`).join('')}</div>` : ''}
      ${s.id === 'look' ? `<p class="qlaw">👀 ドラッグで回り込み、${phone() ? '＋・ピンチ・2 回タップ' : '＋・ホイール・ダブルクリック'}で寄って、筒の表・うら・つま先・かかとまで見ます。${train ? '訓練では、ひびや切り傷のある長靴がまざります。' : ''}</p>` : ''}
      ${s.panel ? panelHtml() : s.dial ? dialHtml() : ''}
      ${msg.t ? `<p class="bqmsg ${msg.cls}">${esc(msg.t)}</p>` : ''}
      ${r ? resultHtml(r) : ''}
      <details><summary>手順（${core.stepIdx + 1}/${core.STEPS.length}）</summary><ul class="qcheck">${steps}</ul></details></div>`;
    card.querySelector('.bqbody').scrollTop = keep;
    void st; void sim;
    meters();
  }
  // 手順の説明と根拠：スマホは、操作盤の手順とコードを運んでいる間は閉じておく（3D を広く見せる）。開け閉めは手順ごとに覚える
  const txtState = {};
  let guideOpen = true;  // 操作のてびき（折りたたみ）を開いておくか
  let lookHv = false;     // 操作盤の手順で、アップにする先を耐圧トランス（mA レンジ・電流計）にするか
  let showBtns = false;   // スマホ：操作盤のボタンと調整器のスライダーを出すか（3D で直接さわれるので、ふだんはしまう）
  const phone = () => innerWidth <= 640;
  const txtOpen = (s) => txtState[s.id] ?? !(phone() && (s.panel || s.dial || job || s.id === 'look'));
  card.addEventListener('click', (e) => {   // 人がタップしたときだけ覚える（描き直しの open では覚えない）
    const sm = e.target.closest('details.bqtxt > summary');
    if (sm) txtState[core.step.id] = !sm.parentElement.open;
    const gs = e.target.closest('details.bqguide > summary');
    if (gs) guideOpen = !gs.parentElement.open;
  });
  // 8. 準備の位置・9. 遮断電流：盤面のつまみ・スイッチを 3D でさわって合わせる
  function dialHtml() {
    return `<details class="bqguide" open><summary>🧭 合わせる所 <span id="bqGuideN"></span></summary><ol class="qcheck" id="bqGuideL"></ol></details>
      <div class="qa"><button data-bq="look" class="sub">${lookHv ? '👀 試験器を見る' : '👀 耐圧トランスを見る'}</button></div>
      <p class="qlaw">黄色い輪の所をさわって合わせます。回す切換スイッチは、つまみの右側をさわると時計回り、左側だと反時計回りに 1 段（▶ が次の所。合うと ✔）。${phone() ? '＋ か 2 回タップで寄れます。' : '左下の ＋ かダブルクリックで寄れます。'}耐圧トランスの所が次になると、そちらへ寄ります。ボタンの「まとめて合わせる」でも進めます。</p>`;
  }
  function panelHtml() {
    return `<div class="qmeter bqm"><span>電圧計 <b id="bqV">0.0</b> V</span><span>高圧 <b id="bqKV">0.00</b> kV</span><span>充電電流 <b id="bqMA">0.00</b> mA</span><span>1 分間 <b id="bqT">0.0</b> 秒</span></div>
      <div class="bqbar"><i id="bqBar"></i></div>
      <div class="qa bqlamps"><span class="lamp" id="bqLP">主電源</span><span class="lamp" id="bqLO">POLARITY</span><span class="lamp" id="bqLS">START</span></div>
      <details class="bqguide"${guideOpen ? ' open' : ''}><summary>🧭 操作のてびき <span id="bqGuideN"></span></summary><ol class="qcheck" id="bqGuideL"></ol></details>
      <div class="qa"><button data-act="swap" class="sub">赤青入替（電源クリップ）</button><button data-act="ff" class="sub" id="bqFF">早送り ×6</button><button data-bq="look" class="sub">${lookHv ? '👀 試験器を見る' : '👀 耐圧トランスを見る'}</button>${phone() ? `<button data-bq="btns" class="sub">${showBtns ? '🔘 ボタンをしまう' : '🔘 ボタンでも操作'}</button>` : ''}</div>
      <p class="qlaw">主電源から加圧・1 分間・止めるまで、続けて操作できます（てびきの ▶ と黄色い輪が次の操作）。${phone() ? '寄り方：右の ＋ か、ピンチ。2 回タップした所にぐっと寄ります（⟲ で元に戻る）。スイッチ・ボタンはタップ、調整器はつかんで時計回り（上に引いても）。' : '試験器は画面の 3D で直接さわれます：主電源・START・STOP・RESET・mA レンジはクリック、調整器はつかんで時計回りに回す（ホイールでも）。寄り方：左下の ＋、ホイール、またはダブルクリックした所に寄る（⟲ で元に戻る）。ドラッグで回り込み。'}</p>
      <div class="bqctl"${phone() && !showBtns ? ' hidden' : ''}>
      <div class="qa">
        <button data-act="power" class="sub">主電源</button>
        <button data-act="reset" class="sub">RESET</button><button data-act="start">START</button><button data-act="stop" class="sub">STOP</button>
        <button data-act="range" class="sub" id="bqRange">mA 500</button>
      </div>
      <div class="bqknob"><span>電圧電流調整器 <b id="bqK">0</b>%</span>
        <input id="bqKnob" type="range" min="0" max="100" step="0.5" value="0">
        <div class="qa"><button data-k="-5" class="sub">−5</button><button data-k="-1" class="sub">−1</button><button data-k="1" class="sub">＋1</button><button data-k="5" class="sub">＋5</button><button data-k="zero" class="sub">0 に戻す</button></div>
      </div>
      </div>`;
  }
  function resultHtml(r) {
    return `<table class="qtab"><tr><th>検査日</th><td>${r.date}</td></tr><tr><th>品名</th><td>絶縁用ゴム長靴（高圧用）1 足</td></tr>
      <tr><th>試験</th><td>水中試験（JIS T 8010）交流 10,000V・1 分間</td></tr><tr><th>結果</th><td><b class="${r.verdict === '合格' ? '' : 'ng'}">${esc(r.verdict)}</b></td></tr></table>
      <ul class="qcheck">${r.log.map((x) => `<li class="${x.startsWith('注意') ? 'now' : 'ok'}">${esc(x)}</li>`).join('')}</ul>
      <p class="qlaw">記録は 3 年間保存する（安衛則 第351条）。</p>
      <div class="qa"><button data-bq="again">もう一度</button><button data-bq="quit" class="sub">終わる</button></div>`;
  }
  const $ = (id) => document.getElementById(id);
  // 操作のてびき：いまの試験器の状態から、上から順に「済み／次／これから」を出す。c は 3D の目印にする操作部
  function guideItems() {
    if (core.step.id === 'set') return core.setItems().map((x) => ({ c: x.c, ok: x.ok, t: x.ok ? x.t : `${x.t}　いま ${x.now}` }));
    if (core.step.id === 'cutoff') return [{ c: 'hvAdj', t: 'S.POINT ADJ. を時計方向いっぱい（Min・50mA）', ok: core.sim.cutoffSet }];
    const st = core.st, s = st.ipr, sim = core.sim, hv = core.hvNow(), v = (s.volt || 0).toFixed(0);
    const end = sim.holdDone || !!sim.tripped, run = s.started || sim.hold > 0 || end;
    return [
      { t: '調整器が 0 なのを見て、主電源を入れる', c: 'ipPower', ok: s.power || end },
      s.power && !sim.polarityOk
        ? { t: 'POLARITY が点かない → 主電源を切って「赤青入替」、入れ直す', c: 'ipPower', ok: false }
        : { t: 'POLARITY（電源極性）のランプが点くのを見る', c: null, ok: (s.power && sim.polarityOk) || end },
      { t: 'RESET（1 分間のカウンタを 0 に）', c: 'ipReset', ok: run },
      { t: 'START（START ランプが点く）', c: 'ipStart', ok: run },
      { t: `調整器を時計回り：電圧計 75V（7,500V）までは速やかに　いま ${v}V`, c: 'ipKnob', ok: hv >= 7400 || sim.hold > 0 || end },
      { t: `そこからは毎秒 10V くらいで 100V（10,000V）まで　いま ${v}V`, c: 'ipKnob', ok: sim.hold > 0 || end },
      { t: sim.tripped ? '遮断して止まりました（加圧おわり）' : `100V のまま 1 分間。小窓で長靴を見る　あと ${Math.max(0, 60 - sim.hold).toFixed(0)} 秒`, c: null, ok: end },
      { t: '調整器をゆっくり 0 に戻す', c: 'ipKnob', ok: end && s.knob === 0 },
      { t: 'STOP', c: 'ipStop', ok: end && s.knob === 0 && !s.started },
      { t: '主電源を切る', c: 'ipPower', ok: end && !s.power && !s.started },
    ];
  }
  const CTRL_ACT = { ipPower: 'power', ipReset: 'reset', ipStart: 'start', ipStop: 'stop' };
  let guideHtml = '', guideNext = null;
  const ctrlObj = {};
  function ctrlPos(id) {
    if (!ctrlObj[id]) api.area.root.traverse((o) => { const c = o.userData.rtControl; if (c && c.hit.id === id && !ctrlObj[id]) ctrlObj[id] = o; });
    return ctrlObj[id] ? ctrlObj[id].getWorldPosition(new THREE.Vector3()) : null;
  }
  function guide() {
    const it = guideItems(), n = it.findIndex((x) => !x.ok);
    guideNext = n < 0 ? null : it[n];
    const h = it.map((x, i) => `<li class="${x.ok ? 'ok' : i === n ? 'now' : ''}">${x.ok ? '✔' : i === n ? '▶' : '・'} ${esc(x.t)}</li>`).join('');
    if (h !== guideHtml) {
      guideHtml = h; const l = $('bqGuideL'); if (l) l.innerHTML = h;
      const nn = $('bqGuideN'); if (nn) nn.textContent = guideNext ? '— 次：' + guideNext.t.split('　')[0] : core.step.dial ? '— ぜんぶ合いました' : '— 加圧の操作はおわり';
      card.querySelectorAll('button.hint').forEach((b) => b.classList.remove('hint'));
      const a = guideNext && CTRL_ACT[guideNext.c];
      if (a) card.querySelector(`button[data-act="${a}"]`)?.classList.add('hint');
      card.querySelector('.bqknob')?.classList.toggle('hint', guideNext?.c === 'ipKnob');
    }
  }
  function meters() {
    if (!active || !(core.step.panel || core.step.dial)) return;
    if ($('bqGuideL') && !$('bqGuideL').firstChild) guideHtml = '';
    guide();
    const st = core.st, s = st.ipr, sim = core.sim, hv = core.hvNow();
    const set = (id, v) => { const e = $(id); if (e) e.textContent = v; };
    set('bqV', (s.volt || 0).toFixed(1)); set('bqKV', (hv / 1000).toFixed(2)); set('bqMA', (st.mA || 0).toFixed(2));
    set('bqT', sim.hold.toFixed(1)); set('bqK', Math.round(s.knob)); set('bqRange', 'mA ' + st.hvt.range); set('bqFF', sim.ff === 1 ? '早送り ×6' : '早送り中');
    const k = $('bqKnob'); if (k && document.activeElement !== k) k.value = s.knob;
    const bar = $('bqBar'); if (bar) bar.style.width = Math.min(100, sim.hold / 60 * 100) + '%';
    $('bqLP')?.classList.toggle('on', s.power); $('bqLO')?.classList.toggle('on', s.power && sim.polarityOk); $('bqLS')?.classList.toggle('on', s.started);
  }
  card.addEventListener('pointerdown', () => snd.resume());
  card.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    snd.click();
    if (b.dataset.do) { if (job) return; if (!startJob(+b.dataset.do)) core.do(+b.dataset.do); }
    else if (b.dataset.act) core.act(b.dataset.act);
    else if (b.dataset.k) core.knob(b.dataset.k === 'zero' ? 0 : core.st.ipr.knob + +b.dataset.k);
    else if (b.dataset.bq === 'quit') stop();
    else if (b.dataset.bq === 'again') restart();
    else if (b.dataset.bq === 'cam') { follow = !follow; paint(); return; }
    else if (b.dataset.bq === 'look') { lookHv = !lookHv; paint(); return; }
    else if (b.dataset.bq === 'btns') { showBtns = !showBtns; paint(); return; }
    paint();
  });
  card.addEventListener('input', (e) => { if (e.target.id === 'bqKnob') { core.knob(+e.target.value); meters(); } });
  card.addEventListener('change', (e) => { if (e.target.id === 'bqMode') { train = e.target.value === 'training'; restart(); } });
  // パソコン：試験中は ↑↓ で調整器（Shift で 5%）
  addEventListener('keydown', (e) => {
    if (!active || !core.step.panel || e.target.tagName === 'INPUT') return;
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); core.knob(core.st.ipr.knob + (e.code === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 5 : 1)); meters(); }
  });

  function restart() {
    cancelJob();
    ended = false; msg = { t: '', cls: '' };
    core.reset(train);
    paint();
  }
  function start() {
    lookHv = false;
    if (active) return;
    snd.resume();
    active = true; ended = false; follow = true;
    card.hidden = false;
    document.body.classList.add('qwork');
    restart();
    goStep(core.step);
  }
  function stop() {
    if (!active) return;
    if (core.hvNow() > 200) { msg = { t: '高圧が出ています。調整器を 0 に戻して STOP、主電源を切ってからやめます。', cls: 'bad' }; paint(); return; }
    active = false;
    cancelJob();
    card.hidden = true;
    document.body.classList.remove('qwork');
    api.release();
    api.onEnd();
  }

  let lastVerdict = null, ui = 0;
  function update(dt, now) {
    if (active) { core.tick(now); stepJob(dt); }
    snd.update(active ? core.hvNow() : 0, active && core.st.ipr.started);
    if (active && core.sim.tripped !== lastTrip) { if (core.sim.tripped) snd.trip(); lastTrip = core.sim.tripped; }
    const r = api.area.update(dt, active ? core.st : null);
    if (active) {
      if ((ui += dt) > 0.1) { ui = 0; meters(); }
      const v = core.result()?.verdict ?? null;
      if (v !== lastVerdict) {
        lastVerdict = v;
        if (v && !ended) {
          ended = true;
          if (v === '合格') { api.toast('長靴の耐電圧試験：合格！'); api.allBanzai(); }
          else api.toast(`長靴の耐電圧試験：${v}`);
          api.release();
        }
      }
    }
    return r;
  }

  return {
    start, stop, update,
    get active() { return active; },
    get cam() {
      if (!(active && follow && !ended)) return null;
      if (core.step.id === 'look' && !job) {   // 外観：長靴に寄って、自分で回り込み・拡大して見る
        const pt = api.area.rig.points();
        return { inspect: true, key: 'look', target: pt.boots, pos: pt.boots.clone().add(new THREE.Vector3(0.15, 0.42, 0.8)), mark: null };
      }
      if (core.step.dial && !job) {
        // 準備の位置・遮断電流：試験器（または耐圧トランス）に寄る。てびきの「次」が耐圧トランスなら、そちらへ
        const pt = api.area.rig.points(), mk = guideNext?.c ? ctrlPos(guideNext.c) : null;
        const hv = (guideNext?.c || '').startsWith('hv') !== lookHv;
        return hv ? { inspect: true, key: 'dial-hv', target: pt.hv, pos: pt.hv.clone().add(new THREE.Vector3(0.05, 0.75, 0.75)), mark: mk, markScale: 0.45 }
          : { inspect: true, key: 'dial', target: pt.ip, pos: pt.ip.clone().add(phone() ? new THREE.Vector3(0.05, 0.85, 0.7) : new THREE.Vector3(0.05, 0.95, 0.9)), mark: mk, markScale: 0.45 };
      }
      if (core.step.panel && !job) {
        // 操作盤の手順：試験器に寄って、自分で回り込み・拡大しながら直接さわる。小窓は水槽（長靴）を映す
        const pt = api.area.rig.points();
        if (lookHv) return { inspect: true, key: 'panel-hv', target: pt.hv, pos: pt.hv.clone().add(new THREE.Vector3(0.05, 0.75, 0.75)), mark: null,
          pipView: { target: pt.tank, pos: pt.tank.clone().add(new THREE.Vector3(0.9, 0.55, 1.1)), label: '水槽（長靴）' } };
        const mk = guideNext?.c ? ctrlPos(guideNext.c) : null;   // 目印：てびきの「次」の操作部
        return { inspect: true, key: 'panel', target: pt.ip, pos: pt.ip.clone().add(phone() ? new THREE.Vector3(0.05, 0.85, 0.7) : new THREE.Vector3(0.05, 0.95, 0.9)), mark: mk, markScale: 0.45,
          pipView: { target: pt.tank, pos: pt.tank.clone().add(new THREE.Vector3(0.9, 0.55, 1.1)), label: '水槽（長靴）' } };
      }
      if (job?.kind === 'hang') {   // 吊るす：横から。取りに行く間は床の長靴、運んでからは水槽
        const at = job.phase === 'go1' || job.phase === 'pick' ? job.a : job.b;
        // カメラは、見る所をはさんで作業員さんの向こう側（少し斜め）から。手前を作業員さんがふさがない
        const pp = api.playerPos(), away = at.clone().sub(pp).setY(0);
        if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
        away.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.9);
        return { target: at.clone().add(new THREE.Vector3(0, -0.1, 0)), pos: at.clone().addScaledVector(away, 1.5).add(new THREE.Vector3(0, 0.8, 0)), mark: job.phase === 'go1' ? at : null, leftBias: true };
      }
      if (job?.kind === 'disch') {   // 放電：横から（作業員さんが手前をふさがない向き）、電極と放電棒の先が見えるように
        return { target: job.a.clone().add(new THREE.Vector3(0, -0.05, 0)), pos: job.a.clone().add(localV(1.0, 0.45, 0.35)), mark: job.a, leftBias: true };
      }
      const c = camOf(view);
      c.leftBias = true;   // この視点は、もとから見る物を左寄りにしてある
      c.mark = job ? (job.kind === 'disch' ? job.a : job.kind === 'hang' ? (job.phase === 'go1' || job.phase === 'pick' ? job.a : job.b) : job.phase === 'go1' || job.phase === 'plug1' ? job.a : job.b) : null;   // 目印：いまつなぐ端子
      return c;
    },
    core,
    get job() { return job; },
    /** 画面の上に出す字幕（いまの作業） */
    get caption() {
      if (!active || ended) return null;
      if (job?.kind === 'disch') return job.phase === 'go1' ? '放電棒を持って水槽へ' : '放電棒の先を電極に当てて放電';
      if (job?.kind === 'hang') return { go1: '長靴を取りに行く', pick: '長靴を持ち上げる', go2: '長靴を水槽へ運ぶ', lower: '長靴を下ろして吊るす' }[job.phase];
      if (job) return `${core.step.do[job.i].label}：${job.phase.startsWith('go') ? '端子へ歩いて' : '差し込んで'}つないでいます`;
      return core.step.title;
    },
  };
}
