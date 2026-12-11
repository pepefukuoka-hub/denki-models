// =============================================================
// 2558A型 交流標準電圧電流発生器 × 指示計器の誤差試験（練習用）
//   ・2558A の動き：取扱説明書 IM 2558A-01EN 1.2・5章・6章・16.1 とカタログ Bulletin 2558A-01JA
//       出力 ＝ 主設定 × n/m ＋（主設定 × −偏差）（カタログ「出力値のディジタル表示」の式）
//   ・計器（被試験器）は架空。個体ごとに誤差と「引っかかり（上昇・下降の差）」がばらつく
//   ・画面（app.js）と 3D（view3d.js）は、ここの S（状態）を読むだけ
// =============================================================

// ---- RANGE ダイヤル（左＝50A から時計回り。tools/build_2558a.py の RANGE_POS と同じ順） ----
export const RANGES = [
  { id: '50A', kind: 'I', fs: 50, unit: 'A', k: 1, dec: 2, counts: 5000 },
  { id: '10A', kind: 'I', fs: 10, unit: 'A', k: 1, dec: 3, counts: 10000 },
  { id: '1A', kind: 'I', fs: 1, unit: 'A', k: 1, dec: 4, counts: 10000 },
  { id: '100mA', kind: 'I', fs: 0.1, unit: 'mA', k: 1000, dec: 2, counts: 10000 },
  { id: '100mV', kind: 'V', fs: 0.1, unit: 'mV', k: 1000, dec: 2, counts: 10000 },
  { id: '1V', kind: 'V', fs: 1, unit: 'V', k: 1, dec: 4, counts: 10000 },
  { id: '10V', kind: 'V', fs: 10, unit: 'V', k: 1, dec: 3, counts: 10000 },
  { id: '100V', kind: 'V', fs: 100, unit: 'V', k: 1, dec: 2, counts: 10000 },
  { id: '300V', kind: 'V', fs: 300, unit: 'V', k: 1, dec: 1, counts: 3000 },
  { id: '1000V', kind: 'V', fs: 1000, unit: 'V', k: 1, dec: 1, counts: 10000 },
];
export const FREQS = ['SETUP', '50', '60', '400', 'VAR', 'EXT1', 'EXT2(PHASE)', 'MIN', 'MAX'];
export const PRESETS = ['5%', '2%', '0', 'OFF'];
const DIAL_STEP = [1000, 100, 10, 1];      // 主設定ダイヤル 1〜4 の1目盛り（カウント）

// ---- 被試験計器（架空。キュービクルの盤用計器を机の上で試験する想定） ----
export const METERS = {
  A5: {
    id: 'A5', name: '交流電流計 0〜5A（2.5級・60Hz）', short: '電流計 5A', kind: 'I', fs: 5, unit: 'A', cls: 2.5,
    majors: [0, 1, 2, 3, 4, 5], minor: 0.1, sub: 0.5, range: '10A', terms: '電流端子（CURRENT）',
  },
  V150: {
    id: 'V150', name: '交流電圧計 0〜150V（2.5級・60Hz）', short: '電圧計 150V', kind: 'V', fs: 150, unit: 'V', cls: 2.5,
    majors: [0, 30, 60, 90, 120, 150], minor: 5, sub: 15, range: '300V', terms: '電圧端子（VOLTAGE）',
  },
};
export const POINTS = [20, 40, 60, 80, 100];   // 試験点（％）。m=5 にすると n=1〜5 で出る

// ---------------------------------------------------------------
// 状態
// ---------------------------------------------------------------
export const S = {
  meterId: 'A5',
  mode: 'practice',      // practice：合格する個体が多い／training：不合格が混じる
  wiring: null,          // null：つないでいない／'V'：電圧端子／'I'：電流端子
  power: false,
  freq: 2,               // FREQS の番号（60Hz）
  range: 7,              // RANGES の番号（100V）
  counts: 10000,         // 主設定（カウント）
  m: 10, n: 10,          // 出力分割
  dev: 0,                // 偏差（0.01% 単位、±2000）
  preset: 3,             // PRESETS の番号（OFF）
  output: false,
  lastDir: 'up',         // 最後に n を動かした向き
  approach: 'up',        // 針が最後に動いた向き（上昇・下降の記録はこれで決める）
  needle: 0, needleV: 0, // 計器の針（最大目盛りに対する割合）と速さ
  outShown: 0,           // OUTPUT 表示（測った値。すこし遅れて落ち着く）
  rec: {},               // 記録 { '20up': {val, off}, ... }
  unit: null,            // 計器の個体（誤差のくせ）
  msg: null,             // いちばん新しいお知らせ { text, level }
  msgSerial: 0,
  overload: false,
  powerOnAt: 0,
};

const listeners = new Set();
export const onChange = (f) => listeners.add(f);
function changed() { listeners.forEach((f) => f(S)); }
export function say(text, level = 'info') { S.msg = { text, level }; S.msgSerial++; changed(); }

export const range = () => RANGES[S.range];
export const meter = () => METERS[S.meterId];

// ---------------------------------------------------------------
// 計器の個体（誤差のくせ）
// ---------------------------------------------------------------
function rnd(a, b) { return a + Math.random() * (b - a); }

export function newUnit() {
  // E(t) = a·t + b·sin(πt) + c·sin(2πt)（最大目盛りに対する ％）。最大の大きさを M にそろえる
  let a = rnd(-1, 1), b = rnd(-1, 1), c = rnd(-0.6, 0.6);
  let peak = 0;
  for (let i = 2; i <= 10; i++) {
    const t = i / 10;
    peak = Math.max(peak, Math.abs(a * t + b * Math.sin(Math.PI * t) + c * Math.sin(2 * Math.PI * t)));
  }
  const bad = S.mode === 'training' && Math.random() < 0.45;
  const M = bad ? rnd(2.8, 4.2) : rnd(0.5, S.mode === 'training' ? 2.2 : 1.8);
  const s = M / (peak || 1);
  S.unit = { a: a * s, b: b * s, c: c * s, h: rnd(0.12, 0.4), bad };
  S.rec = {};
  S.needle = 0; S.needleV = 0;
}

/** 計器の誤差（最大目盛りに対する割合）。上昇・下降の差（引っかかり）はここに入れない */
export function meterErr(t) {
  const u = S.unit;
  let e = u.a * t + u.b * Math.sin(Math.PI * t) + u.c * Math.sin(2 * Math.PI * t);
  const f = FREQS[S.freq];
  if (f === '50') e -= 0.3 * t;          // 定格（60Hz）からずれると、すこし低く指す
  if (f === '400') e -= 6.0 * t;         // 可動鉄片形は周波数が高いと大きく低く指す
  return e / 100;
}

// ---------------------------------------------------------------
// 2558A の値
// ---------------------------------------------------------------
export const mainValue = () => (S.counts / range().counts) * range().fs;      // SI 単位（A・V）
export function setValue() {
  const v = mainValue() * S.n / S.m - mainValue() * S.dev / 10000;
  return Math.max(0, Math.min(v, range().fs * 1.44));
}
/** いま計器に入っている値（最大目盛りに対する割合） */
export function meterInput() {
  if (!S.power || !S.output) return 0;
  const r = range(), mt = meter();
  if (S.wiring !== mt.kind || r.kind !== mt.kind) return 0;
  return setValue() / mt.fs;
}

/** 表示の数字（主設定・出力値）。単位はレンジどおり */
export function fmtRange(vSI) {
  const r = range();
  return (vSI * r.k).toFixed(r.dec);
}

// ---------------------------------------------------------------
// 操作
// ---------------------------------------------------------------
function needPower() {
  if (!S.power) { say('POWER が切れています。まず POWER を入れます。', 'warn'); return false; }
  return true;
}

export function togglePower() {
  if (S.power && S.output) { S.output = false; }
  S.power = !S.power;
  if (S.power) {
    S.powerOnAt = performance.now();
    say('POWER を入れました。実機は約30分ウォームアップしてから試験します（練習ではすぐ使えます）。');
  } else say('POWER を切りました。');
  changed();
}

export function turnFreq(d) {
  if (!needPower()) return;
  S.freq = Math.max(0, Math.min(FREQS.length - 1, S.freq + d));
  const f = FREQS[S.freq];
  if (!['50', '60', '400'].includes(f)) say(`FREQUENCY：${f}。練習では 50・60・400Hz だけ動きます（出力は止まります）。`, 'warn');
  else if (f !== '60') say(`FREQUENCY：${f}Hz。計器の定格は 60Hz です。定格の周波数で試験します。`, 'warn');
  else say('FREQUENCY：60Hz');
  if (!['50', '60', '400'].includes(f) && S.output) { S.output = false; }
  changed();
}

export function turnRange(d) {
  if (!needPower()) return;
  const old = range();
  const ratio = S.counts / old.counts;
  S.range = Math.max(0, Math.min(RANGES.length - 1, S.range + d));
  const r = range();
  S.counts = Math.round(ratio * r.counts);   // 主設定は、レンジに対する割合のまま（取扱説明書 5.3）
  let t = `RANGE：${r.id}（主設定はレンジに対する割合のまま → ${fmtRange(mainValue())} ${r.unit}）`;
  const wasOn = S.output;
  if (wasOn) { S.output = false; t += '。出力中にレンジを変えたので、出力が自動で切れました'; }
  if (r.id === '300V' || r.id === '1000V') t += '。HIGH VOLTAGE ランプが点きます（出力 OFF でも）';
  say(t + '。', wasOn ? 'warn' : 'info');
  changed();
}

export function setFreq(i) { if (i !== S.freq) turnFreq(i - S.freq); }
export function setRange(i) { if (i !== S.range) turnRange(i - S.range); }

export function turnMain(k, d) {
  if (!needPower()) return;
  const max = Math.round(range().counts * 1.2);
  const v = S.counts + d * DIAL_STEP[k];
  if (v < 0 || v > max) { say(v > max ? '主設定はレンジの 120% までです。足りないときはレンジを上げます。' : '主設定は 0 より下げられません。', 'warn'); return; }
  S.counts = v;
  changed();
}

export function turnDivider(which, d) {
  if (!needPower()) return;
  if (which === 'm') {
    const m = Math.max(4, Math.min(15, S.m + d));
    if (m === S.m) return;
    S.m = m; S.n = m;   // m を回すと n は m に戻る（取扱説明書 1.2）
    S.lastDir = 'down';
  } else {
    const n = Math.max(0, Math.min(S.m, S.n + d));
    if (n === S.n) return;
    S.lastDir = n > S.n ? 'up' : 'down';
    S.n = n;
    // PRESET：n を変えると、校正点の手前の値から出す（上げるときは低め、下げるときは高め）
    const p = PRESETS[S.preset];
    if (p !== 'OFF') {
      const pv = p === '0' ? 0 : parseFloat(p) * 100;
      S.dev = S.lastDir === 'up' ? pv : -pv;
    }
  }
  changed();
}

export function turnDev(k, d) {
  if (!needPower()) return;
  const step = k === 0 ? 20 : 1;     // ダイヤル1：0.1% の桁を 2 ずつ（0.2%）、ダイヤル2：0.01%
  S.dev = Math.max(-2000, Math.min(2000, S.dev + d * step));
  changed();
}

export function cyclePreset() {
  if (!needPower()) return;
  S.preset = (S.preset + 1) % PRESETS.length;
  const p = PRESETS[S.preset];
  say(p === 'OFF' ? 'PRESET：OFF（n を変えても偏差はそのまま）'
    : `PRESET：${p}（n を上げると −${p === '0' ? '0' : p} の手前から、下げると上から出る）`);
  changed();
}

export function toggleOutput() {
  if (!needPower()) return;
  if (S.output) { S.output = false; say('OUTPUT：OFF'); changed(); return; }
  if (!['50', '60', '400'].includes(FREQS[S.freq])) { say('FREQUENCY を 50・60・400Hz のどれかにします。', 'warn'); return; }
  S.output = true;
  const why = loadFault();
  if (why) { S.output = false; say(why, 'bad'); changed(); return; }
  const r = range(), mt = meter();
  if (S.wiring === null) say('OUTPUT：ON。ただし計器がつながっていません。', 'warn');
  else if (S.wiring !== r.kind) say(`OUTPUT：ON。いまのレンジ（${r.id}）は${r.kind === 'V' ? '電圧' : '電流'}なので、${S.wiring === 'V' ? '電圧' : '電流'}端子からは何も出ていません。`, 'warn');
  else if (setValue() > mt.fs * 1.2) say('OUTPUT：ON。計器の最大目盛りを大きく超えています。すぐ OFF にしてください（主設定とレンジを確かめる）。', 'bad');
  else say('OUTPUT：ON');
  changed();
}

/** 負荷の異常（取扱説明書 4章：異常な負荷を検出すると出力を切る） */
function loadFault() {
  const r = range(), mt = meter();
  if (r.kind === 'I' && S.wiring !== 'I') return '電流端子に何もつながっていない（開放）ので、出せる電圧（約15V）を超えて出力が切れました。電流レンジでは、先に電流端子へ計器をつなぎます。';
  if (r.kind === 'I' && mt.kind === 'V') return '電流端子に電圧計（抵抗が大きい）をつないだので、電流を流せず出力が切れました。電圧計は電圧端子へ。';
  if (r.kind === 'V' && S.wiring === 'V' && mt.kind === 'I') return '電圧端子に電流計（ほぼ短絡）をつないだので、過負荷を検出して出力が切れました。電流計は電流端子へ。実機でも計器を傷めるおそれがあります。';
  return null;
}

export function setWiring(w) {
  if (S.output) {
    S.output = false;
    S.wiring = w;
    say('⚠ 出力 ON のまま結線を変えようとしました。出力を切ってからつなぎ替えます（出力を OFF にしました）。', 'bad');
    changed();
    return;
  }
  S.wiring = w;
  if (w) {
    const mt = meter();
    const ok = w === mt.kind;
    say(ok ? `${mt.short}を${w === 'V' ? '電圧' : '電流'}端子（LO 黒・HI 赤）につなぎました。`
      : `${mt.short}を${w === 'V' ? '電圧' : '電流'}端子につなぎました。……この計器はそこでよいでしょうか。`, ok ? 'info' : 'warn');
  } else say('リードを外しました。');
  changed();
}

export function setMeter(id) {
  if (S.output) { S.output = false; }
  S.meterId = id;
  S.wiring = null;
  newUnit();
  say(`被試験計器：${meter().name}。リードは外れています。`);
  changed();
}

export function setMode(m) { S.mode = m; newUnit(); say(m === 'training' ? '訓練：不合格の計器が混じります。' : '練習：合格する計器が多めです。'); changed(); }

// ---------------------------------------------------------------
// 記録・判定
// ---------------------------------------------------------------
export const markFrac = () => (S.power && S.output ? (mainValue() * S.n / S.m) / meter().fs : NaN);

export function record() {
  const mt = meter();
  if (!S.power || !S.output) { say('出力が出ていません。OUTPUT を ON にして、針を目盛りに合わせてから記録します。', 'warn'); return; }
  if (meterInput() <= 0) { say('計器に何も入っていません。結線とレンジを確かめます。', 'warn'); return; }
  if (Math.abs(mainValue() - mt.fs) > mt.fs * 1e-6) {
    say(`主設定が計器の最大目盛り（${mt.fs}${mt.unit}）になっていません。主設定＝最大目盛りにすると、偏差の値がそのまま「最大目盛りに対する誤差（％）」になります。`, 'warn');
    return;
  }
  const pct = Math.round(S.n / S.m * 1000) / 10;
  if (!POINTS.includes(pct)) { say(`いまは ${pct}% の点です。表は 20% きざみなので、m=5 にして n=1〜5 で出します。`, 'warn'); return; }
  const off = (S.needle - pct / 100) * 100;     // 針と目盛り線のずれ（％）
  if (Math.abs(off) > 0.06) {
    say(`針が目盛り線に合っていません（拡大鏡を見て、偏差ダイヤルで合わせます）。${Math.abs(off) > 0.5 ? '' : '　あとすこし。'}`, 'warn');
    return;
  }
  if (Math.abs(S.needleV) > 0.002) { say('針がまだ動いています。止まってから記録します。', 'warn'); return; }
  // 上昇・下降は、針が最後にどちらから来て止まったかで決まる（軸受けの引っかかりがあるため）
  const dir = S.approach;
  const key = pct + dir;
  const val = S.dev / 100;
  const again = S.rec[key] ? '（前の記録を書き換えました）' : '';
  S.rec[key] = { val, off };
  let t = `${pct}%（${dir === 'up' ? '上昇' : '下降'}）：誤差 ${val >= 0 ? '+' : ''}${val.toFixed(2)}% を記録しました${again}。`;
  const expected = pct === 100 && dir === 'down' ? 'down' : S.lastDir;   // 100% の下降は、偏差で上へ出してから戻す
  if (dir !== expected) {
    t += dir === 'down'
      ? '　針が上から戻って止まったので「下降」の値です。上昇は、目盛りの手前から行き過ぎないように合わせます。'
      : '　針が下から上がって止まったので「上昇」の値です。';
  }
  say(t, dir === expected ? 'ok' : 'warn');
  changed();
}

export function clearRecords() { S.rec = {}; say('記録を消しました。'); changed(); }

/** 答え（その点で針を合わせたときの、本当の誤差） */
export function trueErr(pct, dir) {
  const t = pct / 100;
  const h = S.unit.h / 100 / 2;
  return (meterErr(t) + (dir === 'up' ? -h : h)) * 100;
}

export function judge() {
  const mt = meter();
  const vals = [];
  for (const p of POINTS) for (const d of ['up', 'down']) { const r = S.rec[p + d]; if (r) vals.push(r.val); }
  if (vals.length < POINTS.length * 2) return { done: false, n: vals.length };
  const max = Math.max(...vals.map(Math.abs));
  return { done: true, max, pass: max <= mt.cls, cls: mt.cls };
}

// ---------------------------------------------------------------
// 時間の進み（針・出力表示）
// ---------------------------------------------------------------
export function step(dt) {
  // 画面がカクついても針が遅れないよう、細かく刻んで進める（最大 0.25 秒ぶん）
  let rest = Math.min(Math.max(dt, 0), 0.25);
  while (rest > 1e-6) { const h = Math.min(rest, 0.02); step1(h); rest -= h; }
}

function step1(dt) {
  const mt = meter();
  const t = meterInput();
  // 針：ばね＋ダンパ。軸受けの引っかかりで、ずれが h/2 以内なら止まったまま
  const q = t + meterErr(Math.min(t, 1.3));
  const h = S.unit.h / 100 / 2;
  const diff = q - S.needle;
  let target = S.needle;
  if (Math.abs(diff) > h) target = q - Math.sign(diff) * h;
  const k = 38, c = 2 * 1.0 * Math.sqrt(k);   // 盤用計器は制動がよく効く（行き過ぎない）
  const acc = k * (target - S.needle) - c * S.needleV;
  S.needleV += acc * dt;
  S.needle += S.needleV * dt;
  if (Math.abs(target - S.needle) < 1e-5 && Math.abs(S.needleV) < 1e-4) S.needleV = 0;
  if (Math.abs(S.needleV) > 0.0005) S.approach = S.needleV > 0 ? 'up' : 'down';
  // 止め（ストッパ）
  if (S.needle > 1.08) { S.needle = 1.08; S.needleV = 0; }
  if (S.needle < -0.02) { S.needle = -0.02; S.needleV = 0; }
  const over = t > 1.2;
  if (over !== S.overload) {
    S.overload = over;
    if (over) say(`⚠ 計器に最大目盛りの ${Math.round(t * 100)}% が入っています。針が振り切れています。出力を下げるか OFF に。`, 'bad');
  }
  // OUTPUT 表示：測った値。すこし遅れて、最後の桁がゆらぐ
  const target2 = S.power && S.output ? setValue() : 0;
  S.outShown += (target2 - S.outShown) * Math.min(1, dt * 6);
}

export function outputReading() {
  const r = range();
  const res = r.fs / r.counts;
  const noise = S.output ? (Math.random() - 0.5) * res * 1.2 : 0;
  return Math.max(0, S.outShown + noise);
}

newUnit();
