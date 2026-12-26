import { CLASSES, solve, recommend } from './calc.js';
const $ = (s) => document.querySelector(s);
const st = { cls: 22, sq: 100, len: 50, phases: 1, hz: 60, tr: 167, n: [0, 0, 0], volt: 100 };
let scene3d = null;
const mA = (x) => `${Math.round(x).toLocaleString('ja-JP')} mA`;

const LESSONS = [
  [{ len: 50, n: [0, 0, 0] }, (r) => `充電電流は 約 ${mA(r.ic)}。トランスは 167mA まで出せるので、リアクトルなしで試験できます。`],
  [{ len: 200, n: [0, 0, 0] }, (r) => `長さが 4 倍なら充電電流も 4 倍、約 ${mA(r.ic)}。トランスの 167mA を大きく超えて、このままでは試験できません。`],
  [{ len: 200, n: [0, 0, 1] }, (r) => `300mA のリアクトルは、28.75kV では 約 ${mA(r.il)}。その分を肩代わりして、トランスは 約 ${mA(r.it)}。かなり減りましたが、167mA にはわずかに収まりません。`],
  [{ len: 200, n: [1, 0, 1] }, (r) => `150mA を足すと、トランスは 約 ${mA(r.it)} まで下がります。ケーブルに流れる充電電流は 約 ${mA(r.ic)} のまま変わりません。`],
  [{ len: 50, n: [1, 0, 1] }, (r) => `入れすぎです。リアクトルの電流が余って、トランスに 約 ${mA(r.it)} 流れます。短いケーブルでは外します。`],
];

const opts = (id, list, key) => {
  $(id).innerHTML = list.map(([v, t]) => `<button data-v="${v}" class="${st[key] === v ? 'on' : ''}" aria-pressed="${st[key] === v}">${t}</button>`).join('');
  $(id).onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    st[key] = +b.dataset.v;
    if (key === 'cls') { const c = CLASSES[st.cls]; st.n = [0, 0, 0]; st.tr = c.tr[1][0]; if (!c.cable[st.sq]) st.sq = 100; }
    $('#recsay').textContent = ''; draw();
  };
};

function draw() {
  const c = CLASSES[st.cls], r = solve(st, c.vt * st.volt / 100), full = solve(st);
  opts('#cls', [[22, '22kV'], [6, '6.6kV']], 'cls');
  opts('#sq', Object.keys(c.cable).map((k) => [+k, k]), 'sq');
  opts('#ph', [[1, '1 相ずつ'], [3, '3 相一括']], 'phases');
  opts('#hz', [[60, '60Hz'], [50, '50Hz']], 'hz');
  opts('#tr', c.tr.map(([a, k]) => [a, `${a}mA（${k}）`]), 'tr');
  $('#len').value = st.len; $('#lenv').textContent = `${st.len} m`;
  const total = st.n.reduce((a, b) => a + b, 0);
  $('#ls').innerHTML = c.l.map((a, i) => `<div class="cnt"><span>${a}mA</span><button data-i="${i}" data-d="-1" aria-label="${a}mA を減らす" ${st.n[i] ? '' : 'disabled'}>−</button><b>${st.n[i]} 台</b><button data-i="${i}" data-d="1" aria-label="${a}mA を増やす" ${total < 4 ? '' : 'disabled'}>＋</button></div>`).join('');
  $('#volt').value = st.volt; $('#kv').textContent = `${r.v.toFixed(2)} kV`;
  $('#kvn').textContent = st.volt === 100 ? `試験電圧（${c.um}kV × ${c.k}）を 10 分間` : `試験電圧 ${c.vt}kV の ${st.volt}%`;
  const max = Math.max(full.ic, full.il, full.it, st.tr) * 1.05;
  for (const [k, v] of [['c', r.ic], ['l', r.il], ['t', r.it]]) { $('#b' + k).style.width = `${v / max * 100}%`; $('#n' + k).textContent = mA(v); }
  $('#lim').style.left = `${st.tr / max * 100}%`;
  const j = $('#judge'), over = r.rate > 1;
  j.className = over ? 'ng' : r.rate > 0.9 ? 'edge' : 'ok';
  j.textContent = over ? (r.net < 0 ? `入れすぎ：トランスが定格 ${st.tr}mA を超える` : `容量不足：トランスが定格 ${st.tr}mA を超える`)
    : r.rate > 0.9 ? `ぎりぎり：定格 ${st.tr}mA の ${Math.round(r.rate * 100)}%` : `試験できる：定格 ${st.tr}mA の ${Math.round(r.rate * 100)}%`;
  $('#calc').innerHTML = `<ul>
    <li>静電容量：${c.cable[st.sq]}μF/km × ${st.len / 1000}km${st.phases === 3 ? ' × 3 相' : ''} ＝ ${r.uF.toFixed(3)}μF</li>
    <li>充電電流：2π × ${st.hz}Hz × ${r.uF.toFixed(3)}μF × ${r.v.toFixed(2)}kV ＝ <b style="color:var(--c)">${mA(r.ic)}</b></li>
    <li>リアクトル：${total ? c.l.map((a, i) => (st.n[i] ? `${a}mA × ${st.n[i]}台` : '')).filter(Boolean).join(' ＋ ') : 'なし'}${total ? `、${c.lv}kV での値を ${r.v.toFixed(2)}kV に換算` : ''} ＝ <b style="color:var(--l)">${mA(r.il)}</b></li>
    <li>差し引き ${mA(r.net)}、損失分 ${mA(r.loss)}</li>
    <li>トランス：√(差し引き² ＋ 損失分²) ＝ <b>${mA(r.it)}</b>（${r.kva.toFixed(1)}kVA）</li></ul>`;
  phasor(r, max);
  scene3d?.update(st, r, c);
}

function phasor(r, max) {
  const cv = $('#phasor'), w = cv.clientWidth, h = 190, d = Math.min(devicePixelRatio || 1, 2);
  if (!w) return;
  cv.width = w * d; cv.height = h * d; const g = cv.getContext('2d'); g.scale(d, d);
  const k = (h / 2 - 20) / max, y0 = h / 2;
  const arrow = (x, y, x2, y2, col) => {
    const L = Math.hypot(x2 - x, y2 - y); if (L < 1.5) return;
    const a = Math.atan2(y2 - y, x2 - x), s = Math.min(8, L);
    g.strokeStyle = g.fillStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
    g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - s * Math.cos(a - 0.45), y2 - s * Math.sin(a - 0.45)); g.lineTo(x2 - s * Math.cos(a + 0.45), y2 - s * Math.sin(a + 0.45)); g.fill();
  };
  g.strokeStyle = '#3b4c5e'; g.lineWidth = 1; g.beginPath(); g.moveTo(8, y0); g.lineTo(w - 8, y0); g.stroke();
  g.font = '12px sans-serif'; g.textAlign = 'center';
  const X = [w * 0.17, w * 0.47, w * 0.77];
  arrow(X[0], y0, X[0], y0 - r.ic * k, '#ff9a3d'); arrow(X[1], y0, X[1] + r.loss * k, y0 + r.il * k, '#4cb4ff'); arrow(X[2], y0, X[2] + r.loss * k, y0 - r.net * k, '#f4f4f4');
  [['充電電流', '#ff9a3d'], ['リアクトル', '#4cb4ff'], ['合計＝トランス', '#f4f4f4']].forEach(([t, c], i) => { g.fillStyle = c; g.fillText(t, X[i], i === 0 ? y0 + 18 : i === 1 ? y0 - 10 : r.net >= 0 ? y0 + 18 : y0 - 10); });
}

$('#ls').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st.n[+b.dataset.i] += +b.dataset.d; $('#recsay').textContent = ''; draw(); };
$('#len').oninput = (e) => { st.len = +e.target.value; $('#recsay').textContent = ''; draw(); };
$('#volt').oninput = (e) => { st.volt = +e.target.value; draw(); };
$('#rec').onclick = () => {
  const n = recommend(st), c = CLASSES[st.cls];
  if (n) { st.n = n; st.volt = 100; const t = n.reduce((a, b) => a + b, 0); $('#recsay').textContent = t ? `${c.l.map((a, i) => (n[i] ? `${a}mA を ${n[i]} 台` : '')).filter(Boolean).join('、')}で、定格の 9 割以下に収まります。` : 'リアクトルなしで、定格の 9 割以下に収まります。'; }
  else $('#recsay').textContent = '4 台まででは収まりません。トランスを大きくするか、1 相ずつにするか、分けて試験します。';
  draw();
};
$('#lesson').onclick = (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const [set, say] = LESSONS[+b.dataset.les];
  Object.assign(st, { cls: 22, sq: 100, phases: 1, hz: 60, tr: 167, volt: 100 }, set, { n: [...set.n] });
  document.querySelectorAll('#lesson button').forEach((x) => x.classList.toggle('on', x === b));
  $('#say').textContent = say(solve(st)); $('#recsay').textContent = ''; draw();
};
addEventListener('resize', draw);
draw();
import('./scene.js').then((m) => { scene3d = m.createScene($('#view')); $('#load').remove(); draw(); window.SIM = { st, draw, scene3d }; })
  .catch((e) => { console.error(e); $('#load').textContent = '3D を読み込めませんでした。下の計算だけで使えます。'; });
