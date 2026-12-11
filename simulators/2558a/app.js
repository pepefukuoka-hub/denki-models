// =============================================================
// 画面：操作盤・拡大鏡・案内・記録表。3D（view3d.js）は読み込めたときだけ
// =============================================================
import * as SIM from './sim.js';
const { S } = SIM;
window.SIM = SIM;   // 確かめる用（コンソールから状態を見られる）
const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------
// 操作
// ---------------------------------------------------------------
function act(code) {
  const [k, v] = code.split(':');
  const d = Number(v);
  if (k === 'freq') SIM.turnFreq(d);
  else if (k === 'range') SIM.turnRange(d);
  else if (k.startsWith('main')) SIM.turnMain(Number(k.slice(4)), d);
  else if (k === 'n' || k === 'm') SIM.turnDivider(k, d);
  else if (k.startsWith('dev')) SIM.turnDev(Number(k.slice(3)), d);
}

// 押し続けると続けて回る
document.querySelectorAll('[data-act]').forEach((b) => {
  let t1 = null, t2 = null;
  const stop = () => { clearTimeout(t1); clearInterval(t2); t1 = t2 = null; };
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    act(b.dataset.act);
    t1 = setTimeout(() => { t2 = setInterval(() => act(b.dataset.act), 85); }, 420);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stop));
});
$('#b-power').addEventListener('click', SIM.togglePower);
$('#b-output').addEventListener('click', SIM.toggleOutput);
$('#b-preset').addEventListener('click', SIM.cyclePreset);
$('#b-rec').addEventListener('click', SIM.record);
document.querySelectorAll('[data-wire]').forEach((b) => b.addEventListener('click', () => SIM.setWiring(b.dataset.wire || null)));
$('#meter-select').addEventListener('change', (e) => SIM.setMeter(e.target.value));
$('#mode-select').addEventListener('change', (e) => SIM.setMode(e.target.value));
$('#new-unit').addEventListener('click', () => { SIM.newUnit(); SIM.say('計器を別の個体に替えました（記録は消えました）。'); });
$('#b-clear').addEventListener('click', SIM.clearRecords);
$('#b-answer').addEventListener('click', () => { $('#rec-table').classList.toggle('show-ans'); renderTable(); });

// FREQUENCY・RANGE は、選べる位置を全部ボタンで並べる（押すとダイヤルがそこまで回る）
const pick = (host, label, i, fn, data) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label; b.dataset[data] = i;
  b.addEventListener('click', () => fn(i));
  host.appendChild(b);
};
SIM.FREQS.forEach((f, i) => pick($('#freq-picks'), /^\d+$/.test(f) ? `${f}Hz` : f, i, SIM.setFreq, 'freq'));
SIM.RANGES.forEach((r, i) => pick($(`#range-picks-${r.kind}`), r.id, i, SIM.setRange, 'range'));

// スマホでは 3D を上に固定するので、操作盤へ飛ぶときに隠れないよう、固定部分の高さを覚えておく
const pin = document.querySelector('.pin');
new ResizeObserver(() => {
  const fixed = getComputedStyle(pin).position === 'sticky' && window.innerWidth < 1000;
  document.documentElement.style.setProperty('--pin-h', fixed ? `${pin.offsetHeight}px` : '0px');
}).observe(pin);

// ---------------------------------------------------------------
// 表示
// ---------------------------------------------------------------
const PRESET_TXT = { '5%': '5%', '2%': '2%', '0': '0', 'OFF': 'OFF' };
function renderCtrl() {
  const r = SIM.range(), mt = SIM.meter();
  document.querySelectorAll('[data-freq]').forEach((b) => b.classList.toggle('on', Number(b.dataset.freq) === S.freq));
  document.querySelectorAll('[data-range]').forEach((b) => b.classList.toggle('on', Number(b.dataset.range) === S.range));
  $('#o-main').textContent = `${SIM.fmtRange(SIM.mainValue())} ${r.unit}`;
  $('#o-div').textContent = `${S.n} / ${S.m}（${(S.n / S.m * 100).toFixed(1)}%）`;
  $('#o-dev').textContent = `${S.dev > 0 ? '+' : S.dev < 0 ? '−' : ''}${(Math.abs(S.dev) / 100).toFixed(2)} %`;
  $('#b-preset').textContent = PRESET_TXT[SIM.PRESETS[S.preset]];
  if ($('#meter-select').value !== S.meterId) $('#meter-select').value = S.meterId;
  if ($('#mode-select').value !== S.mode) $('#mode-select').value = S.mode;
  $('#b-power').classList.toggle('on', S.power);
  $('#b-output').classList.toggle('on', S.output);
  $('#b-output').textContent = S.output ? 'ON → OFF にする' : 'OFF → ON にする';
  document.querySelectorAll('[data-wire]').forEach((b) => b.classList.toggle('on', (b.dataset.wire || null) === S.wiring));
  $('#ctrl').classList.toggle('off', !S.power);
  $('#t-meter').textContent = `${mt.name}／許容差 ±${mt.cls}%（最大目盛りに対して）`;
}

let lastMsg = -1;
function renderMsg() {
  if (S.msgSerial === lastMsg || !S.msg) return;
  lastMsg = S.msgSerial;
  const el = $('#msg');
  el.textContent = S.msg.text;
  el.className = `msg ${S.msg.level}`;
}

// ---- いまやること ----
function steps() {
  const mt = SIM.meter(), r = SIM.range();
  const recUp = SIM.POINTS.every((p) => S.rec[p + 'up']);
  const recDn = SIM.POINTS.every((p) => S.rec[p + 'down']);
  const j = SIM.judge();
  return [
    ['結線：出力 OFF のまま、計器を ' + mt.terms + ' へ（赤＝HI、黒＝LO）', S.wiring === mt.kind],
    ['POWER を入れる（実機は約30分ウォームアップ）', S.power],
    ['FREQUENCY を計器の定格 60Hz に', SIM.FREQS[S.freq] === '60'],
    [`RANGE を ${mt.range} に（最大目盛り ${mt.fs}${mt.unit} 以上で、いちばん近いレンジ）`, r.kind === mt.kind && r.fs >= mt.fs],
    [`主設定を計器の最大目盛り ${mt.fs}${mt.unit} に（ダイヤル 1〜4）`, r.kind === mt.kind && Math.abs(SIM.mainValue() - mt.fs) < mt.fs * 1e-6],
    ['出力分割を m=5 に（n=1〜5 で 20% きざみ）。n は 0 に下げておく', S.m === 5],
    ['PRESET を 2%（または 5%）に', S.preset <= 1],
    ['OUTPUT を ON に', S.output || (recUp && recDn)],
    ['上昇：n を 1→5 と上げ、各点で偏差ダイヤルを回して針を目盛り線に合わせ「記録」（行き過ぎたら n を一つ下げてやり直す）', recUp],
    ['下降：100% は偏差を − 側へ回して針をいったん目盛りの上へ出し、上から合わせて「記録」。続けて n を 5→1 と下げて同じように', recDn],
    ['OUTPUT を OFF にして、判定を見る（答え合わせもできる）', j.done && !S.output],
  ];
}
function renderGuide() {
  const list = steps();
  const cur = list.findIndex(([, ok]) => !ok);
  const html = list.map(([t, ok], i) => `<li class="${ok ? 'done' : i === cur ? 'cur' : ''}">${t}</li>`).join('');
  const el = $('#guide');
  if (el.innerHTML !== html) el.innerHTML = html;
}

// ---- 記録表 ----
let tableSig = '';
function renderTable() {
  const mt = SIM.meter();
  const ans = $('#rec-table').classList.contains('show-ans');
  const sig = JSON.stringify(S.rec) + ans + S.meterId + JSON.stringify(S.unit) + S.freq;
  if (sig === tableSig) return;
  tableSig = sig;
  const cell = (r) => (r ? `<td class="${Math.abs(r.val) > mt.cls ? 'ng' : ''}">${r.val >= 0 ? '+' : ''}${r.val.toFixed(2)}</td>` : '<td class="empty">—</td>');
  const a = (p, d) => { const v = SIM.trueErr(p, d); return `<td class="ans">${v >= 0 ? '+' : ''}${v.toFixed(2)}</td>`; };
  $('#rec-table tbody').innerHTML = SIM.POINTS.map((p) =>
    `<tr><th>${p}%（${+(mt.fs * p / 100).toFixed(2)}${mt.unit}）</th>${cell(S.rec[p + 'up'])}${cell(S.rec[p + 'down'])}${ans ? a(p, 'up') + a(p, 'down') : '<td class="ans"></td><td class="ans"></td>'}</tr>`).join('');
  const j = SIM.judge();
  const el = $('#judge');
  if (!j.done) { el.className = 'judge'; el.textContent = `記録 ${j.n} / 10 点。誤差は「最大目盛りに対する％」。＋は計器が高く指している。`; }
  else {
    el.className = `judge ${j.pass ? 'pass' : 'fail'}`;
    el.textContent = `最大の誤差 ${j.max.toFixed(2)}%（許容差 ±${j.cls}%）→ ${j.pass ? '合格' : '不合格（交換・修理）'}`;
  }
  if (ans) el.textContent += `　／　この計器は${S.unit.bad ? '不良の個体でした' : '規定内の個体でした'}（上昇と下降の差 約${(S.unit.h).toFixed(2)}% は軸受けの引っかかり）`;
}

// ---- 拡大鏡 ----
const loupe = $('#loupe'), lc = loupe.getContext('2d');
function renderLoupe() {
  const W = loupe.width, H = loupe.height, mt = SIM.meter();
  const mark = SIM.markFrac();
  const center = Number.isFinite(mark) ? mark * 100 : Math.max(0, S.needle * 100);
  const span = 1.5;                       // 左右 ±1.5%
  const k = W / (2 * span);
  const X = (pct) => W / 2 + (pct - center) * k;
  lc.fillStyle = '#f7f5ee'; lc.fillRect(0, 0, W, H);
  // ミラー
  lc.fillStyle = '#c9d0d6'; lc.fillRect(0, H * 0.46, W, H * 0.12);
  // 目盛り（計器の細目盛り）
  const minorPct = mt.minor / mt.fs * 100;
  for (let p = Math.ceil((center - span) / minorPct) * minorPct; p <= center + span + 1e-9; p += minorPct) {
    const v = p / 100 * mt.fs;
    const major = mt.majors.some((m) => Math.abs(m - v) < 1e-6);
    lc.strokeStyle = '#111'; lc.lineWidth = major ? 7 : 4;
    lc.beginPath(); lc.moveTo(X(p), 0); lc.lineTo(X(p), H * (major ? 0.42 : 0.3)); lc.stroke();
    lc.fillStyle = '#111'; lc.font = 'bold 22px Helvetica, Arial'; lc.textAlign = 'center';
    lc.fillText(`${+v.toFixed(2)}${mt.unit}`, X(p), H * 0.95);
  }
  // 合わせる目盛り（いまの校正点）
  if (Number.isFinite(mark)) {
    lc.strokeStyle = '#2563eb'; lc.lineWidth = 3; lc.setLineDash([10, 6]);
    lc.beginPath(); lc.moveTo(X(center), 0); lc.lineTo(X(center), H * 0.8); lc.stroke(); lc.setLineDash([]);
  }
  // 細かい目安（0.1% ごと）
  lc.strokeStyle = '#9aa3ab'; lc.lineWidth = 1;
  for (let p = Math.ceil((center - span) * 10) / 10; p <= center + span; p += 0.1) {
    lc.beginPath(); lc.moveTo(X(p), H * 0.8); lc.lineTo(X(p), H * 0.86); lc.stroke();
  }
  // 針
  const nx = X(S.needle * 100);
  lc.strokeStyle = 'rgba(0,0,0,.18)'; lc.lineWidth = 6;
  lc.beginPath(); lc.moveTo(nx + 5, 0); lc.lineTo(nx + 5, H * 0.75); lc.stroke();
  lc.strokeStyle = '#c81e1e'; lc.lineWidth = 4;
  lc.beginPath(); lc.moveTo(nx, 0); lc.lineTo(nx, H * 0.75); lc.stroke();
  const foot = $('#loupe-foot');
  let t = '';
  if (!S.power || !S.output) t = '出力が出ていないので、針は 0 の近くです。';
  else if (SIM.meterInput() <= 0) t = '計器に何も入っていません（結線・レンジを確かめる）。';
  else if (Number.isFinite(mark)) {
    const off = (S.needle - mark) * 100;
    t = `校正点 ${(mark * mt.fs).toFixed(mt.fs < 10 ? 2 : 1)}${mt.unit}（${(mark * 100).toFixed(1)}%）。`;
    if ($('#assist').checked) t += `　針のずれ ${off >= 0 ? '+' : ''}${off.toFixed(2)}%`;
    if (Math.abs(off) > 20) t += '　針が目盛りから大きく外れています。主設定・レンジ・n/m を確かめる';
    else t += Math.abs(off) <= 0.06 ? '　✔ 重なっています' : off > 0 ? '　→ 針が右（高い）：偏差を＋へ' : '　← 針が左（低い）：偏差を−へ';
  }
  if (foot.textContent !== t) foot.textContent = t;
}

// ---------------------------------------------------------------
// 3D
// ---------------------------------------------------------------
let partsInfo = {};
fetch('../../models/2558a/2558a.json').then((r) => r.json()).then((j) => { partsInfo = Object.fromEntries(j.parts.map((p) => [p.id, p])); }).catch(() => {});

function flash(part) {
  const g = document.querySelector(`.grp[data-part="${part}"]`);
  if (!g) return;
  g.classList.remove('flash'); void g.offsetWidth; g.classList.add('flash');
  if (window.innerWidth < 1000) g.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
// 部品の説明は、3D に重ねず、3D の下のお知らせ欄に出す
function tip(html) {
  const el = $('#msg');
  el.innerHTML = html;
  el.className = 'msg tip';
}
function onPick(id, name) {
  const acts = {
    part_button_power: SIM.togglePower, part_switch_output: SIM.toggleOutput, part_switch_preset: SIM.cyclePreset,
    part_terminal_voltage: () => SIM.setWiring('V'), part_terminal_current: () => SIM.setWiring('I'),
  };
  if (acts[id]) { acts[id](); flash(id === 'part_terminal_voltage' || id === 'part_terminal_current' ? 'wiring' : id); return; }
  if (id === 'meter') { tip(`<b>${SIM.meter().name}</b><br>被試験計器（架空）。台の前の端子に、赤＝HI、黒＝LO のリードをつなぐ。`); return; }
  if (id === 'lead') { tip('<b>測定リード</b><br>2558A の端子と計器をつなぐ。つなぎ替えは出力 OFF で。'); return; }
  const p = partsInfo[id];
  if (p) tip(`<b>${p.name}</b><br>${p.description}${p.inspection ? `<br><span class="tip-insp">${p.inspection}</span>` : ''}`);
  flash(id);
}
function onWheel(id, name, d, fine) {
  let m;
  if ((m = name.match(/part_knob_main__(\d)/))) SIM.turnMain(Number(m[1]) - 1, d);
  else if ((m = name.match(/part_knob_deviation__(\d)/))) SIM.turnDev(Number(m[1]) - 1, d);
  else if ((m = name.match(/part_knob_divider__([nm])/))) SIM.turnDivider(m[1], d);
  else if (id === 'part_dial_frequency') SIM.turnFreq(d);
  else if (id === 'part_dial_range') SIM.turnRange(d);
  else return false;
  return true;
}

let view = null;
import('./view3d.js')
  .then((m) => m.initView($('#stage'), { onPick, onWheel }))
  .then((v) => { view = v; })
  .catch((e) => { console.error(e); $('#stage-fail').hidden = false; $('#stage').classList.add('failed'); });
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => view && view.go(b.dataset.go)));

// ---------------------------------------------------------------
// まわす
// ---------------------------------------------------------------
let last = performance.now();
function frame(now) {
  SIM.step((now - last) / 1000);
  last = now;
  renderCtrl(); renderMsg(); renderGuide(); renderTable(); renderLoupe();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
