// 長靴の耐電圧試験を、おさんぽの広場でそのまま行う（別のページは開かない）。
// 手順と計算は練習ページと同じ simulators/boots-withstand/boots-core.js。3D は広場の作業場所（boots-area.js）に映す。
// 手順ごとに、作業員さんが机の試験器・耐圧トランス・水槽・区画の表示の前へ歩いて行って作業する。
// 見張りの人（main.js）はロープの外に立つ。高圧が出ている間は回転灯が回り、近くの人は止まって見守る。
import * as THREE from 'three';
import { createBootsCore } from '../../simulators/boots-withstand/boots-core.js';

const esc = (t = '') => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * @param api { area: createBootsArea の戻り値, at: {x,z}, hold(place), release(), toast(msg), allBanzai(), getGuard(), onEnd() }
 */
export function createBootsQuest(api) {
  const card = document.getElementById('bq');
  const A = api.at;
  const P = (x, z) => new THREE.Vector3(A.x + x, 0, A.z + z);
  // 作業する場所（area の中の配置と合わせる：机 x-1.25、耐圧トランス x0.15、水槽 x1.45、表示 x1.35 z1.0）
  const PLACES = {
    tester: { stand: P(-1.25, 0.58), lookAt: P(-1.25, -0.05) },
    trans: { stand: P(0.15, 0.55), lookAt: P(0.15, 0) },
    tank: { stand: P(1.45, 0.6), lookAt: P(1.45, -0.05) },
    sign: { stand: P(1.05, 0.62), lookAt: P(1.35, 1.0) },
    home: { stand: P(-0.6, 0.62), lookAt: P(0.8, 0) },
  };
  // 手順ごとの立つ場所（view は練習ページのカメラの名前）
  const placeOf = (s) => (s.id === 'area' ? 'sign' : s.id === 'earth' ? 'tank' : s.view === 'tester' ? 'tester' : s.view === 'trans' ? 'trans' : s.view === 'tank' ? 'tank' : 'home');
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
    say: (t, cls) => { msg = { t, cls }; if (cls === 'bad' && t.startsWith('バチッ')) zap(); },
    onStep: (s) => { if (active) goStep(s); },
    onChange: () => { if (active) paint(); },
  });

  function goStep(s) {
    view = s.view;
    api.hold(PLACES[placeOf(s)]);
    if (s.id === 'clear') {
      const g = api.getGuard();
      api.toast(g ? `見張りの${g.def.name}さん：「区画の中、人はいません。ロープの外、よし！」` : '区画の中に人がいないのを確かめます');
    }
  }

  // ---- 音（バチッ） ----
  let ac = null;
  function zap() {
    try {
      ac = ac || new AudioContext();
      const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * 0.25, ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.04));
      const g = ac.createGain(); g.gain.value = 0.5; n.buffer = b; n.connect(g).connect(ac.destination); n.start();
    } catch { /* 音が出なくても続ける */ }
  }

  // ---- 画面 ----
  function paint() {
    const s = core.step, st = core.st, sim = core.sim, r = core.result();
    const steps = core.STEPS.map((x, i) => `<li class="${i < core.stepIdx ? 'ok' : i === core.stepIdx ? 'now' : ''}">${esc(x.title)}</li>`).join('');
    card.innerHTML = `<div class="qh"><b>🥾 長靴の耐電圧試験</b>
        <select id="bqMode" title="練習：毎回合格する長靴／訓練：不良品や逆極性がまざる"><option value="practice"${train ? '' : ' selected'}>練習</option><option value="training"${train ? ' selected' : ''}>訓練</option></select>
        <button data-bq="cam">${follow ? '🎥 自由に見る' : '🎥 手元を見る'}</button><button data-bq="quit">やめる</button></div>
      <p><b>${esc(s.title)}</b><br>${esc(s.text)}</p>
      ${s.do ? `<div class="qa">${s.do.map((d, i) => `<button data-do="${i}">${esc(d.label)}</button>`).join('')}</div>` : ''}
      ${s.panel ? panelHtml() : ''}
      ${msg.t ? `<p class="bqmsg ${msg.cls}">${esc(msg.t)}</p>` : ''}
      ${r ? resultHtml(r) : ''}
      <p class="qlaw">根拠：${esc(s.basis)}</p>
      <details><summary>手順（${core.stepIdx + 1}/${core.STEPS.length}）</summary><ul class="qcheck">${steps}</ul></details>`;
    void st; void sim;
    meters();
  }
  function panelHtml() {
    return `<div class="qmeter bqm"><span>電圧計 <b id="bqV">0.0</b> V</span><span>高圧 <b id="bqKV">0.00</b> kV</span><span>充電電流 <b id="bqMA">0.00</b> mA</span><span>1 分間 <b id="bqT">0.0</b> 秒</span></div>
      <div class="bqbar"><i id="bqBar"></i></div>
      <div class="qa bqlamps"><span class="lamp" id="bqLP">主電源</span><span class="lamp" id="bqLO">POLARITY</span><span class="lamp" id="bqLS">START</span></div>
      <div class="qa">
        <button data-act="power" class="sub">主電源</button><button data-act="swap" class="sub">赤青入替</button>
        <button data-act="reset" class="sub">RESET</button><button data-act="start">START</button><button data-act="stop" class="sub">STOP</button>
        <button data-act="range" class="sub" id="bqRange">mA 500</button><button data-act="ff" class="sub" id="bqFF">早送り ×6</button>
      </div>
      <div class="bqknob"><span>電圧電流調整器 <b id="bqK">0</b>%</span>
        <input id="bqKnob" type="range" min="0" max="100" step="0.5" value="0">
        <div class="qa"><button data-k="-5" class="sub">−5</button><button data-k="-1" class="sub">−1</button><button data-k="1" class="sub">＋1</button><button data-k="5" class="sub">＋5</button><button data-k="zero" class="sub">0 に戻す</button></div>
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
  function meters() {
    if (!active || !core.step.panel) return;
    const st = core.st, s = st.ipr, sim = core.sim, hv = core.hvNow();
    const set = (id, v) => { const e = $(id); if (e) e.textContent = v; };
    set('bqV', (s.volt || 0).toFixed(1)); set('bqKV', (hv / 1000).toFixed(2)); set('bqMA', (st.mA || 0).toFixed(2));
    set('bqT', sim.hold.toFixed(1)); set('bqK', Math.round(s.knob)); set('bqRange', 'mA ' + st.hvt.range); set('bqFF', sim.ff === 1 ? '早送り ×6' : '早送り中');
    const k = $('bqKnob'); if (k && document.activeElement !== k) k.value = s.knob;
    const bar = $('bqBar'); if (bar) bar.style.width = Math.min(100, sim.hold / 60 * 100) + '%';
    $('bqLP')?.classList.toggle('on', s.power); $('bqLO')?.classList.toggle('on', s.power && sim.polarityOk); $('bqLS')?.classList.toggle('on', s.started);
  }
  card.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.do) core.do(+b.dataset.do);
    else if (b.dataset.act) core.act(b.dataset.act);
    else if (b.dataset.k) core.knob(b.dataset.k === 'zero' ? 0 : core.st.ipr.knob + +b.dataset.k);
    else if (b.dataset.bq === 'quit') stop();
    else if (b.dataset.bq === 'again') restart();
    else if (b.dataset.bq === 'cam') { follow = !follow; paint(); return; }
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
    ended = false; msg = { t: '', cls: '' };
    core.reset(train);
    paint();
  }
  function start() {
    if (active) return;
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
    card.hidden = true;
    document.body.classList.remove('qwork');
    api.release();
    api.onEnd();
  }

  let lastVerdict = null, ui = 0;
  function update(dt, now) {
    if (active) core.tick(now);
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
    get cam() { return active && follow && !ended ? camOf(view) : null; },
    core,
  };
}
