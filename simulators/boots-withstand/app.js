// 絶縁用ゴム長靴の耐電圧試験 練習用シミュレータ：画面（手順と計算は boots-core.js）。
// 構成：マルチリレーテスタ＋耐圧トランス（巻線比 1:100）。長靴は充電電流が小さいので、5kVA のスライダックは使わず、
//   マルチリレーテスタの電圧電流調整器で高圧を上げる構成（耐圧トランスの取扱説明書 第5版 p26：試験容量 2kVA 以下）。
// 数値の出典：
//   試験電圧・時間：メーカー総合カタログ（絶縁用保護具耐電圧試験器のページ）の表「労働省告示 第144号・労働安全衛生規則 第351条 解釈例規より抜粋」
//     絶縁用ゴム長靴：新品 20,000V、定期検査 10,000V、試験時間 1 分間。
//   電圧の上げ方：JIS T 8010 の解説（規定電圧の 75% まで速やかに、その後は毎秒 1,000V で上げ、規定電圧で 1 分間）。
//   沿面距離（口のふちから水面まで）：JIS T 8010 附属書A（参考）の表。数値はこのページでは扱わない。
//   長靴の静電容量（充電電流）と、不良品の破壊電圧、ふちの沿面閃絡の電圧は、練習用の架空の値。
import { createScene } from './scene.js';
import { createBootsCore } from './boots-core.js';
import { createBootsSound } from './boots-sound.js';

const $ = (s) => document.querySelector(s);
const esc = (t = '') => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const HOLD = 60;

function say(t, cls = '') { const m = $('#msg'); m.textContent = t; m.className = 'msg ' + cls; }
let scene = null, core = null;
core = createBootsCore({
  train: $('#mode').value === 'training',
  say,
  onStep: (s) => scene?.go(s.view),
  onChange: () => { if (core) paint(); },
});

function finish() {
  const r = core.result(); if (!r) { $('#result').innerHTML = ''; return; }
  $('#result').innerHTML = `<h3>記録</h3><table><tr><th>検査日</th><td>${r.date}</td></tr>
    <tr><th>品名</th><td>絶縁用ゴム長靴（高圧用）1 足</td></tr><tr><th>試験方法</th><td>水中試験（JIS T 8010）</td></tr>
    <tr><th>試験電圧・時間</th><td>交流 10,000V・1 分間（定期検査）</td></tr><tr><th>結果</th><td><b>${esc(r.verdict)}</b></td></tr></table>
    <ul>${r.log.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${r.notes.length ? `<p class="warnbox">手順の注意が ${r.notes.length} 件ありました。</p>` : ''}
    <p class="small">記録は 3 年間保存する（安衛則 第351条）。</p>`;
}

// ---------------- 画面 ----------------
function paint() {
  const s = core.step, i0 = core.stepIdx;
  $('#step').innerHTML = `<h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>
    ${s.do ? `<div class="acts">${s.do.map((d, i) => `<button type="button" data-do="${i}">${esc(d.label)}</button>`).join('')}</div>` : ''}
    <p class="basis"><b>根拠：</b>${esc(s.basis)}</p>`;
  $('#steps').innerHTML = core.STEPS.map((x, i) => `<li class="${i < i0 ? 'done' : i === i0 ? 'now' : ''}">${esc(x.title.replace(/^\d+\.\s*/, ''))}</li>`).join('');
  $('#panel').classList.toggle('off', !s.panel);
  finish();
  render();
}
function render() {
  const st = core.st, sim = core.sim, s = st.ipr, hv = core.hvNow();
  $('#o-volt').textContent = (s.volt || 0).toFixed(1);
  $('#o-kv').textContent = (hv / 1000).toFixed(2);
  $('#o-ma').textContent = (st.mA || 0).toFixed(2);
  $('#o-range').textContent = st.hvt.range + 'mA';
  $('#o-time').textContent = sim.hold.toFixed(1);
  $('#o-knob').textContent = Math.round(s.knob);
  $('#knob').value = s.knob;
  $('#l-power').classList.toggle('on', s.power);
  $('#l-pol').classList.toggle('on', s.power && sim.polarityOk);
  $('#l-start').classList.toggle('on', s.started);
  $('#b-ff').textContent = sim.ff === 1 ? '早送り ×6' : '早送り中（×6）';
  $('#bar').style.width = Math.min(100, sim.hold / HOLD * 100) + '%';
  scene?.set(st);
}
const snd = createBootsSound();   // トランスのうなり・コロナの音・遮断のブザー
addEventListener('pointerdown', () => snd.resume());
let lastTrip = null;
function loop(now) {
  core.tick(now); render();
  snd.update(core.hvNow(), core.st.ipr.started);
  if (core.sim.tripped !== lastTrip) { if (core.sim.tripped) snd.trip(); lastTrip = core.sim.tripped; }
  requestAnimationFrame(loop);
}

// ---------------- はじめる ----------------
try { scene = createScene($('#stage-canvas')); } catch (e) { console.error(e); $('#stage-fail').hidden = false; }
$('#stage').addEventListener('click', (e) => { const b = e.target.closest('button[data-go]'); if (b) scene?.go(b.dataset.go); });
$('#step').addEventListener('click', (e) => { const b = e.target.closest('button[data-do]'); if (b) core.do(+b.dataset.do); });
$('#panel').addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b) core.act(b.dataset.act); });
const knob = (v) => { core.knob(v); render(); };
$('#knob').addEventListener('input', (e) => knob(+e.target.value));
for (const [id, d] of [['k-up', 1], ['k-up5', 5], ['k-dn', -1], ['k-dn5', -5]]) $('#' + id).addEventListener('click', () => knob(core.st.ipr.knob + d));
$('#k-zero').addEventListener('click', () => knob(0));
$('#restart').addEventListener('click', () => { core.reset($('#mode').value === 'training'); scene?.go('home'); paint(); });
$('#mode').addEventListener('change', () => $('#restart').click());
paint(); requestAnimationFrame(loop);
// テスト用
window.BOOTS = { get st() { return core.st; }, get sim() { return core.sim; }, get step() { return core.step.id; }, act: (a) => core.act(a), knob, do: (i) => core.do(i) };
