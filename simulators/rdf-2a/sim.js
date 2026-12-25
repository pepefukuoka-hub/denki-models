// =============================================================
// DGR試験 練習用シミュレータ 本体
//   ・RDF-2A型リレーテスタの前面パネルの操作（取扱説明書 第22版の各部の機能どおり）
//   ・方向性SOG制御装置の模擬（relays.js の値）
//   ・結線の確認と、危険な結線の警告
//   ・試験結果の記録と管理値での判定
// 時間の単位は秒、電圧はV、電流はA、位相は度（進み＋／遅れ－）
// =============================================================
'use strict';

// -------------------------------------------------------------
// 試験器の仕様（取扱説明書 1.5）
// -------------------------------------------------------------
const V_RANGES = [25, 250, 500, 1000];
const I_RANGES = [0.5, 2.5];
const PHASE_MAX = 190;                 // 位相計 進み190°～遅れ190°
const KNOB_ANGLE = 300;                // つまみの回転範囲（度）
const ERROR_DELAY = 0.09;              // エラー検出の遅れ（説明書：約90ms）
const EC_OP_LEVEL = { 0.5: 0.02, 2.5: 0.1 }; // 電流開放エラーの検出レベル

// -------------------------------------------------------------
// 状態
// -------------------------------------------------------------
const S = {
  relayId: 'es-dgcl-r3',
  mode: 'practice',
  assist: true,
  site: { freq: 60 },
  tester: {
    power: false,
    src: 'a',            // a=商用電源, b=発電機
    aux: false,
    contact: 'a',        // a=接点, b=電圧
    check: 'b',          // a=トリップ, b=接点確認
    vRange: 1, iRange: 0,
    v: 0, i: 0, p: 0,    // つまみ位置 v,i: 0..1, p: -1..1（＋＝進み）
    set: false,
    inertia: false, inertiaMs: 50, inertiaDigit: 1, inertiaResult: null,
    hz: 'PLL', hzEdit: false,
    counterMode: 'msec',
    running: false, tStart: 0, counter: null, // counter: 表示する秒
    error: null, errorSince: null,
    dead: false,         // 内部故障（VTから電源を取った等）
    detected: false,     // トリップ入力の検出状態（前回）
  },
  wiring: {
    earth: 'yes',
    supply: 'outlet',    // outlet / generator / load / vt
    plug: 'ok',          // ok / rev
    existingP: 'connected',
    aux: 'none',         // none / ok / rev
    cur: 'none',         // none / ok / rev
    volt: 'none',        // none / ok / float / rev / y1
    trip: 'none',        // none / B / V
    pasCtl: 'connected', // connected / removed
    hv: 'live',          // dead / live（最初は受電中＝配電線は活線、開閉器は入）
    cap: 'off',          // off / on（負荷側の高圧進相コンデンサ）
  },
  relay: null,           // 個体（makeUnit）
  pas: { closed: true, needReset: false, openAt: null },
  sogOnAt: null,         // SOG制御装置に制御電源が加わった時刻
  records: [],
  hazards: new Set(),
  term: null,            // 練習モードの途中の端子台の状態 { off:[], tape:[], clips:{端子:{col,tag}} }。null なら結線から決める
};

let NOW = 0;                 // シミュレーション時刻（秒）
// 2台で使うとき：?role=relay の端末（スマホ）は継電器の表示と操作だけ。計算は試験器側（iPad）でする
const ROLE = new URLSearchParams(location.search).get('role') === 'relay' ? 'relay' : 'main';
// ゲーム（games/sagyouin）の中で開くとき：?embed=game。試験器だけを画面いっぱいに、上から見る
const EMBED = new URLSearchParams(location.search).get('embed') === 'game' && ROLE !== 'relay';
if (EMBED) document.body.classList.add('embed-game');
let REMOTE = null;           // 継電器側：試験器から届いた最新の状態
let SEND = null;             // 継電器側：操作を試験器へ送る関数（link.js が入れる）
/** 継電器側なら、操作を試験器へ送って true を返す（自分では実行しない） */
function remoteAct(name, ...args) {
  if (ROLE !== 'relay') return false;
  if (SEND) SEND({ act: name, args });
  else say('試験器（iPad）とつながっていません。', 'warn');
  return true;
}
let audio = null;

// -------------------------------------------------------------
// 便利関数
// -------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rnd = (a, b) => a + Math.random() * (b - a);
const fmt = (x, d = 3) => (x === null || x === undefined || Number.isNaN(x)) ? '—' : Number(x).toFixed(d);
/** 指針形の計器の針（可動コイル形）：2 次の遅れで、少し遅れて追いかけ、少し行き過ぎて止まる（約 1Hz・減衰比 0.62。library/device/needle.js と同じ） */
function makeNeedle(x = 0, hz = 1.0, zeta = 0.62) {
  const wn = 2 * Math.PI * hz; let v = 0;
  return {
    step(target, dt) {
      dt = Math.min(Math.max(dt, 0), 0.25);
      for (let t = 0; t < dt; t += 0.008) { const h = Math.min(0.008, dt - t); v += (wn * wn * (target - x) - 2 * zeta * wn * v) * h; x += v * h; }
      return x;
    },
    get value() { return x; },
    reset(x0 = 0) { x = x0; v = 0; },
  };
}
function normDeg(d) { d = ((d + 180) % 360 + 360) % 360 - 180; return d === -180 ? 180 : d; }
function el(tag, attrs = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) {
    if (c === null || c === undefined || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}
function def() { return RELAYS[S.relayId]; }
function taps() { return S.relay.taps; }

// -------------------------------------------------------------
// 個体をつくる（ばらつきと不良）
// -------------------------------------------------------------
const DEFECTS = {
  none:      '不良なし',
  io_high:   '動作電流値が高い（感度低下）',
  vo_low:    '動作電圧値が低い（電圧要素の不良）',
  phase:     '位相特性が遅れ側にずれている',
  slow:      '動作時間が長い',
  inertia:   '慣性特性不良（短時間の入力で動作する）',
  no_output: '動作表示は出るが、警報接点・トリップ出力が出ない',
  io_low:    '動作電流値が低い（感度過大。構内の小さな漏れで不要動作する）',
  phase_lead:'位相特性が進み側にずれている',
  vo_reverse:'零相電圧の入力の極性が逆（内部配線の誤り。逆方向の地絡で動作する）',
  no_reset:  '動作表示器が復帰しない（表示器の機構不良）',
  intermittent: '内部の出力接点の接触不良（ときどき動作しない）',
};

function makeUnit() {
  const d = def();
  const wide = S.mode === 'training';
  const spread = (w) => rnd(-w, w);
  // 位相の境界：管理値の範囲の中央付近
  const ph = d.phaseSwitch;
  const unit = {
    ioF: 1 + spread(wide ? 0.06 : 0.03),
    voF: 1 + spread(wide ? 0.15 : 0.07),
    lagU: spread(wide ? 0.6 : 0.3),     // 境界の位置（管理値の幅に対する割合、-1..1）
    leadU: spread(wide ? 0.6 : 0.3),
    timeU: spread(wide ? 0.6 : 0.3),
    defect: 'none',
  };
  if (wide && Math.random() < 0.5) {
    const keys = Object.keys(DEFECTS).filter((k) => k !== 'none');
    unit.defect = keys[Math.floor(Math.random() * keys.length)];
  }
  if (unit.defect === 'io_high') unit.ioF = rnd(1.15, 1.25);
  if (unit.defect === 'vo_low') unit.voF = rnd(0.55, 0.68);
  if (unit.defect === 'phase') { unit.lagU = rnd(1.6, 2.2); unit.leadU = rnd(-2.2, -1.6); }
  if (unit.defect === 'io_low') unit.ioF = rnd(0.76, 0.85);
  if (unit.defect === 'phase_lead') { unit.lagU = rnd(-2.2, -1.6); unit.leadU = rnd(1.1, 1.4); }   // 進み側の境界は 180° を越えない程度に
  const prev = S.relay?.taps;
  const t = prev && S.relay?.id === S.relayId ? { ...prev } : { ...d.defaults };
  return {
    id: S.relayId, unit, taps: t,
    flags: { gr: false, so: false },
    pending: null,        // { start, top }
    latched: false,       // 動作後、条件が外れるまで再動作しない
    contactUntil: -1,     // 警報接点が閉じている時刻まで
    contactFrom: -1,
    opCount: 0,
    voDead: false,        // 電圧要素の焼損
    lastOpDuringRun: null,
  };
}

/** この個体の実際の動作値など */
function unitValues() {
  const d = def(), t = taps(), u = S.relay.unit;
  const ph = d.phaseSwitch.find((p) => p.id === t.phase) ?? d.phaseSwitch[0];
  const mid = (r) => (r[0] + r[1]) / 2, half = (r) => (r[1] - r[0]) / 2;
  // 周波数が合っていないと誤差が大きくなる（説明書の注意）
  const hzOk = S.tester.hz === 'PLL' || Number(S.tester.hz) === S.site.freq;
  const hzF = hzOk ? 1 : 1.12;
  return {
    ipk: t.io * u.ioF * hzF,
    vpk: voVolts(d, t.vo) * u.voF * hzF,
    lag: mid(ph.lag) + u.lagU * half(ph.lag),     // 遅れ側の境界（度、正の数）
    lead: mid(ph.lead) + u.leadU * half(ph.lead), // 進み側の境界
    zone: ph,
    hzOk,
  };
}

/** 動作時間（秒）。m = 入力電流 ÷ 整定電流 */
function operateTime(m) {
  const d = def(), t = taps(), u = S.relay.unit;
  let t130, t400;
  const r130 = timeLimits(d, t.time, 130), r400 = timeLimits(d, t.time, 400);
  if (d.tolerance.time) {
    const mid = (r) => (r[0] + r[1]) / 2, q = (r) => (r[1] - r[0]) / 4;
    t130 = mid(r130) + u.timeU * q(r130);
    t400 = mid(r400) + u.timeU * q(r400);
  } else {
    t130 = t.time * (1 + u.timeU * 0.08);
    t400 = t.time * (1 + u.timeU * 0.08) - 0.01;
  }
  let top;
  if (m <= 1.3) top = t130 + (1.3 - m) / 0.3 * 0.06;
  else if (m >= 4) top = t400;
  else {
    const k = (Math.log(4) - Math.log(m)) / (Math.log(4) - Math.log(1.3));
    top = t400 + (t130 - t400) * k;
  }
  if (u.defect === 'slow') top *= 1.6;
  top = Math.max(top, 0.07);
  if (u.defect === 'inertia' && m >= 2) top = 0.035;
  return top + rnd(-0.004, 0.004);
}

// -------------------------------------------------------------
// 試験器の出力
// -------------------------------------------------------------
function vRange() { return V_RANGES[S.tester.vRange]; }
function iRange() { return I_RANGES[S.tester.iRange]; }
function setV() { return vRange() * S.tester.v; }
function setI() { return iRange() * S.tester.i; }
function setP() { return S.tester.p * PHASE_MAX; } // ＋＝進み

/** 試験器そのものに電源が来ているか */
function testerSupplied() {
  const w = S.wiring;
  if (w.supply === 'vt') return !S.tester.dead && w.hv === 'live' && S.pas.closed === true;
  if (w.supply === 'load') return w.hv === 'live' && S.pas.closed;
  return true;
}
function testerOn() { return S.tester.power && testerSupplied() && !S.tester.dead; }

/** 慣性試験のときは出力時間を区切る */
function outputActive() {
  const T = S.tester;
  if (!testerOn() || !T.running || T.set || T.error) return false;
  if (T.inertia && NOW - T.tStart > T.inertiaMs / 1000) return false;
  return true;
}
function outV() { return outputActive() ? setV() : 0; }
/** つまみ・レンジを変えた時刻と、そのときの設定値の履歴（新しい順に最大300件） */
const HIST = [];
function noteSetting() {
  HIST.unshift({ t: performance.now() / 1000, I: setI(), V: setV(), P: setP() });
  if (HIST.length > 300) HIST.length = 300;
}
/** 時刻 t（秒）のときの設定値。画面の書き換えが遅くても、動作した瞬間の値を記録できる */
function settingAt(t) {
  const h = HIST.find((x) => x.t <= t + 1e-6);
  return h ? { I: h.I, V: h.V, P: h.P } : { I: setI(), V: setV(), P: setP() };
}
function outI() { return outputActive() ? setI() : 0; }

// -------------------------------------------------------------
// SOG制御装置への入力
// -------------------------------------------------------------
function sogPowered() {
  const w = S.wiring, T = S.tester;
  const byAux = w.aux !== 'none' && T.aux && testerOn() && w.existingP === 'removed';
  const byVt = w.existingP === 'connected' && w.hv === 'live' && S.pas.closed === true && !S.vtBurnt;  // 内蔵VTは主接点の負荷側
  return byAux || byVt;
}

/** 制御装置が受ける Io・Vo（大きさと位相） */
function relayInputs() {
  const w = S.wiring;
  let io = 0, ioPh = setP();
  if (w.cur === 'ok') io = outI();
  if (w.cur === 'rev') { io = outI(); ioPh += 180; }
  // 電圧
  let vx = 0, vy = 0;
  const v = outV();
  if (w.volt === 'ok') vx = v;
  else if (w.volt === 'rev') vx = -v;
  else if (w.volt === 'float') vx = v * 0.03;   // 接地側が浮いていると、ほとんど加わらない
  // 活線のときの残留電圧（配電線の不平衡）
  if (w.hv === 'live' && S.pas.closed) {
    vx += S.residual.mag * Math.cos(S.residual.ang * Math.PI / 180);
    vy += S.residual.mag * Math.sin(S.residual.ang * Math.PI / 180);
  }
  const vo = Math.hypot(vx, vy);
  const voPh = Math.atan2(vy, vx) * 180 / Math.PI;
  return { io, vo, phase: normDeg(ioPh - voPh) };
}

/**
 * 動作の条件。位相の境界は四角ではなく、本物の方向要素のように角を丸める：
 *  - 動作域の大部分（境界の手前 10％まで）では感度が平らで、そこから境界に近づくほど動作に要る電流が増える
 *    （Io 必要値 ＝ 動作電流 ×（1 ＋ K・f）、f ＝ ((d − 0.9) ÷ 0.1)²、d は真ん中からの離れ（境界で 1））。試験位相角での動作電流値は変わらない。
 *  - K は、位相特性の試験条件（Io＝規定の試験電流、Vo＝整定の 150％）で、境界がこの個体の境界（unitValues の lag・lead）にちょうど来るように決める。
 *    だから試験条件どおりなら管理値どおりに測れ、電流を大きくすると境界が少し外へ、小さくすると内へ動く。
 *  - 零相電圧が整定ぎりぎりのときは、方向の判別が鈍くなって動作域が狭くなる（150％のときを基準）。
 *  形（境界の手前 10％・2 乗・電圧の効き方）は、管理値のふるまいに合わせた練習用の近似。
 */
function relayCondition(inp) {
  if (!sogPowered() || S.relay.voDead) return false;
  const uv = unitValues();
  if (inp.io < uv.ipk || inp.vo < uv.vpk) return false;
  const c = (uv.lead - uv.lag) / 2, hw = (uv.lead + uv.lag) / 2;      // 動作域の真ん中と半分の幅（度）
  const kv = clamp((inp.vo / uv.vpk - 1) / 0.5, 0, 1.2);              // 150％で 1
  const ph = S.relay.unit.defect === 'vo_reverse' ? inp.phase + 180 : inp.phase;   // 零相電圧が逆に入ると、動作域が 180° 反対へ
  const d = Math.abs(normDeg(ph - c)) / hw / (0.6 + 0.4 * kv);
  if (d > 1.35) return false;                                         // 逆方向側：電流をいくら増やしても動かない
  const ioRef = def().test.phaseTest?.ioA ?? uv.ipk * 10;
  const K = Math.max(0.5, ioRef / uv.ipk - 1);
  const f = Math.max(0, (d - 0.9) / 0.1) ** 2;
  return inp.io >= uv.ipk * (1 + K * f);
}

// -------------------------------------------------------------
// 1コマ分の計算
// -------------------------------------------------------------
function step(now) {
  NOW = now;
  const T = S.tester, R = S.relay, w = S.wiring;

  // ---- 電流開放エラー（EC OP）----
  if (outputActive() && w.cur === 'none' && setI() >= EC_OP_LEVEL[iRange()]) {
    if (T.errorSince === null) T.errorSince = now;
    if (now - T.errorSince >= ERROR_DELAY) raiseError('EC OP', '電流出力回路が開路です。電流コードの接続、電流保護ヒューズ（F2）、コードの断線を確認してください。');
  } else T.errorSince = null;

  // ---- 制御装置 ----
  const pw = sogPowered();
  if (pw && S.sogOnAt === null) S.sogOnAt = now;
  if (!pw) S.sogOnAt = null;
  const inp = relayInputs();
  const cond = relayCondition(inp);
  if (cond && !R.latched) {
    if (!R.pending) {
      // 条件が揃った時刻。急変（START）のときは START の時刻から数える
      const start = (T.running && now - T.tStart < 0.05) ? T.tStart : now;
      R.pending = { start, top: operateTime(inp.io / taps().io) };
      // 接触不良：ときどき出力接点が閉じない（条件が外れて、もう一度かかるまで動作しない）
      if (R.unit.defect === 'intermittent' && Math.random() < 0.35) R.pending.top = Infinity;
    }
    const tOp = R.pending.start + R.pending.top;
    if (now >= tOp) relayOperate(tOp);
  } else if (!cond) {
    R.pending = null;
    R.latched = false;
  }

  // ---- 開閉器の開放 ----
  if (S.pas.openAt !== null && now >= S.pas.openAt) {
    const tOpen = S.pas.openAt;
    S.pas.openAt = null;
    S.pas.closed = false;
    S.pas.needReset = true;
    beep(180, 0.06, 'square');
    say(w.hv === 'live' ? '開閉器（PAS）が開放しました。構内は停電しています。開閉器内蔵VTは主接点より負荷側にあるので、SOG制御装置の電源も切れました（電源表示灯が消灯）。' : '開閉器（PAS）が開放しました。', 'warn');
    // 活線で負荷側から試験器の電源を取っているとき：停電検知
    if (w.supply === 'load' && T.power) {
      const decay = w.cap === 'on' ? rnd(0.12, 0.3) : rnd(0.015, 0.035);
      powerLoss(tOpen + decay);
    }
    renderSog();
  }

  // ---- 試験器のトリップ入力 ----
  const det = tripDetected(now);
  if (det && T.inertia && T.running) T.inertiaDetected = true;
  if (det && !T.detected) onTripDetected(det.time ?? now);
  T.detected = !!det;

  // ---- 慣性試験の終了 ----
  if (T.running && T.inertia && now - T.tStart >= T.inertiaMs / 1000) {
    if (now - T.tStart >= T.inertiaMs / 1000 + 0.15) finishInertia();
  }

  // 接点確認：閉じている間「ピー」
  continuousBeep(testerOn() && T.check === 'b' && !!det);
  pasSound();
  relaySound();
}

function relayOperate(tOp) {
  const R = S.relay, d = def(), w = S.wiring;
  R.pending = null;
  R.latched = true;
  R.opCount++;
  R.flags.gr = true;
  R.lastOp = tOp;
  if (S.tester.running) R.lastOpDuringRun = tOp;
  if (R.unit.defect !== 'no_output') {
    const tp = d.tripPoints.find((p) => p.id === w.trip) ?? d.tripPoints[0];
    R.contactFrom = tOp;
    R.contactUntil = tOp + (tp?.pulse ?? 0.1);
    // Va–Vc（トリップ出力）は PAS制御線が付いていればPASを開放させる
    if (w.pasCtl === 'connected' && S.pas.closed && S.pas.openAt === null) {
      S.pas.openAt = tOp + rnd(0.05, 0.085);
    }
  }
  renderSog();
}

/** 試験器のトリップ入力が「動作」を検出しているか。{time} を返す */
function tripDetected(now) {
  const T = S.tester, R = S.relay, w = S.wiring;
  if (!testerOn()) return null;
  if (w.trip === 'none') return null;
  const tp = def().tripPoints.find((p) => p.id === w.trip);
  if (!tp) return null;
  const closed = now >= R.contactFrom && now <= R.contactUntil && R.contactFrom >= 0;
  if (!closed) return null;
  // 接点／電圧切換スイッチが合っていないと検出できない
  if (tp.kind === 'contact' && T.contact !== 'a') return null;
  if (tp.kind === 'voltage' && T.contact !== 'b') return null;
  return { time: R.contactFrom };
}

function onTripDetected(t) {
  const T = S.tester;
  if (T.check === 'a') {
    // トリップ：出力と時間計測を止める
    if (T.running && !T.inertia) {
      T.counter = t - T.tStart;
      T.running = false;
      sfx('relay');   // 出力を切る
      beepTrip();
      addRecord({ kind: 'trip', time: T.counter });
      say(`継電器が動作しました。動作時間 ${(T.counter * 1000).toFixed(0)} ms`, '');
    } else beepTrip();
  } else {
    // 接点確認：出力は止めない
    if (!T.inertia) {
      const at = settingAt(t);
      addRecord({ kind: 'ccheck', noOutput: !outputActive(), I: outputActive() ? at.I : 0, V: outputActive() ? at.V : 0, P: at.P });
    }
  }
  render();
}

/** 活線連動：開閉器の開放で試験器の電源がなくなる */
function powerLoss(t) {
  const T = S.tester;
  T.lostAt = t;
  if (T.src === 'a') {
    if (T.running) {
      T.counter = t - T.tStart;
      T.running = false;
      addRecord({ kind: 'trip', time: T.counter, link: true });
      say(`停電検知でカウンタが止まりました：${(T.counter * 1000).toFixed(0)} ms（継電器＋開閉器＋電圧減衰を含む）`, '');
    }
  } else {
    T.running = false;
    T.counter = null;
    say('電源切換が「発電機」のため停電検知が働かず、時間が取れませんでした。活線連動試験は「商用電源」側にします。', 'err');
  }
  render();
}

function finishInertia() {
  const T = S.tester, R = S.relay;
  T.running = false;
  // 判定は試験器のトリップ入力で決まる（取扱説明書 3.3.5 NOTE）。トリップコードの外れや接点／電圧の選び違いでも
  // 「合格」と出てしまうので、制御装置の動作表示器も必ず見る
  const operated = !!T.inertiaDetected;
  const relayOp = R.lastOpDuringRun !== null && R.lastOpDuringRun >= T.tStart;
  T.inertiaResult = operated ? 'fail' : 'pass';
  addRecord({ kind: 'inertia', operated, relayOp });
  if (operated) say('慣性特性：トリップ入力を検出しました（慣性キー点滅＝不合格）', 'err');
  else if (relayOp) say('慣性キーは点灯（合格）ですが、制御装置の動作表示器が出ています。トリップコードの結線や接点／電圧の切換を確かめてください。', 'warn');
  else say('慣性特性：継電器は動作しませんでした（慣性キー点灯＝合格）。制御装置の動作表示器も出ていないことを確かめます。');
  render();
}

function raiseError(code, msg) {
  const T = S.tester;
  T.error = code;
  T.running = false;
  beep(880, 0.4);
  say(`エラー ${code}：${msg}`, 'err');
  render();
}

// -------------------------------------------------------------
// 危険な結線・操作のチェック
// -------------------------------------------------------------
function checkHazards() {
  const w = S.wiring, T = S.tester;
  // 既設P1・P2を外さずに補助電源を加えた
  if (w.aux !== 'none' && w.existingP === 'connected' && T.aux && testerOn()) {
    hazard('backfeed', '逆昇圧の危険',
      '開閉器から来ている既設のP1・P2を外さずに補助電源を加えました。開閉器内蔵VTが逆に昇圧され、高圧の主回路に約6600Vが出ます。停電作業中でも、作業者が感電するおそれがあり大変危険です。<br><br>必ず既設のP1・P2を制御装置の端子から外し、外した線は絶縁テープで絶縁してから補助電源をつなぎます。<br><small>（RDF-2A 取扱説明書 3.2.1・3.3.1 の警告、各SOGメーカーの取扱説明書）</small>');
    T.aux = false;
    if (w.hv === 'live') S.vtBurnt = true;
    render();
  }
  // 補助電源のクリップを逆（赤→P2）。プラグも逆なら極性はそろう
  if (w.aux === 'rev' && T.aux && testerOn() && w.plug === 'ok') {
    hazard('auxrev', '補助電源の極性が逆',
      '補助電源コードの赤クリップ（P1＝LINE）を P2 に、黒クリップ（P2＝EARTH）を P1 につないでいます。P2 側が接地されていると、電源が完全短絡して大変危険です（RDF-2A 取扱説明書 2.1）。また、正しい極性でないと正常なデータが得られないことがあります（SOG 取扱説明書 p.30「P2 に接地側を接続」）。<br><br>赤→P1、黒→P2 につなぎ直します。');
    T.aux = false;
  }
  // 活線連動試験でトリップコードを使っている
  if (w.hv === 'live' && w.supply === 'load' && w.trip !== 'none' && T.power && !S.hazards.has('linktrip')) {
    S.hazards.add('linktrip');
    say('注意：活線連動試験では、トリップコードを絶対に使いません（RDF-2A 取扱説明書 3.2.6 の警告）。停電検知で時間を取ります。', 'warn');
  }
  // PAS内蔵VTから試験器の電源を取った
  if (w.supply === 'vt' && T.power && w.hv === 'live') {
    hazard('vt', '内蔵VTから電源を取っている',
      '開閉器内蔵VTの定格負担は25VAしかありません。試験器（最大約200VA、補助電源込みで約700VA）の電源には使えず、VTを焼損するおそれがあります。<br><br>試験器の電源は別に用意します（900VA以上が目安）。');
    S.tester.dead = true;
    S.vtBurnt = true;
    T.power = false;
    render();
  }
  // 補助電源のP1・P2から試験器の電源を取る（説明書の警告）は、選択肢を用意しない
  // 電圧コードをY1（センサ入力）につないだ
  if (w.volt === 'y1' && outV() > 5) {
    hazard('y1', '電圧要素の入力端子を間違えた',
      'Y1は開閉器内のZPD（零相電圧検出器）からのセンサ入力です。数十mVの信号が入る端子に試験電圧を加えたため、制御装置の電圧検出回路を壊しました。<br><br>試験電圧は、テスト端子（T）と本体接地（またはZ2）の間に加えます。');
    S.relay.voDead = true;
  }
  // 試験器を接地していない
  if (w.earth === 'no' && T.power && !S.hazards.has('earth')) {
    S.hazards.add('earth');
    say('注意：試験器の接地端子がアースにつながっていません（説明書 3.1「本器の設置」）。', 'warn');
  }
  // 極性が逆
  if (w.plug === 'rev' && T.power && T.aux && w.aux === 'ok') {
    hazard('pol', '電源の極性が逆',
      '極性確認ランプが消えたまま補助電源を出しています。補助電源の P1・P2 の極性が逆になり、P2 側が接地されていると、電源が完全短絡して大変危険です（RDF-2A 取扱説明書 2.1）。<br><br>電源プラグの差込みを逆にして、極性確認ランプが点くことを確かめます。');
    T.aux = false;
  }
}

function hazard(key, title, html) {
  if (S.hazards.has(key)) return;
  S.hazards.add(key);
  beep(440, 0.6, 'sawtooth');
  addRecord({ kind: 'hazard', text: title });
  showModal('⚠ ' + title, html);
}

// -------------------------------------------------------------
// 記録と判定
// -------------------------------------------------------------
function addRecord(r) {
  const d = def(), t = taps();
  const rec = {
    no: S.records.length + 1,
    when: new Date().toLocaleTimeString('ja-JP'),
    model: d.model,
    taps: { ...t },
    I: setI(), V: setV(), P: setP(),
    knob: S.tester.runKnob ?? null,
    ...r,
  };
  classify(rec);
  S.records.push(rec);
  renderRecords();
}

function classify(rec) {
  const d = def(), t = rec.taps;
  const vset = voVolts(d, t.vo);
  const okRange = (x, lo, hi) => x >= lo - 1e-9 && x <= hi + 1e-9;
  const zone = d.phaseSwitch.find((p) => p.id === t.phase) ?? d.phaseSwitch[0];
  rec.cond = `Io ${fmt(rec.I, 3)}A ／ Vo ${fmt(rec.V, 1)}V ／ ${phaseText(rec.P)}`;
  if (rec.kind === 'hazard') { rec.item = '危険な結線・操作'; rec.meas = rec.text; rec.limit = '—'; rec.judge = 'ng'; return; }
  if (rec.kind === 'inertia') {
    rec.item = '慣性特性';
    rec.meas = `${S.tester.inertiaMs}ms通電 → ${rec.operated ? '動作' : '不動作'}`;
    rec.limit = '不動作（JIS：400％を0.05秒）';
    if (!rec.operated && rec.relayOp) rec.note = '制御装置は動作していた（トリップ入力の結線・接点／電圧を確認）';
    const pct = rec.I / t.io * 100;
    rec.judge = rec.operated ? 'ng' : 'ok';
    if (Math.abs(pct - 400) > 40) rec.note = (rec.note ? rec.note + '。' : '') + `試験電流が整定値の${pct.toFixed(0)}％（規定は400％）`;
    return;
  }
  if (rec.kind === 'trip') {
    const pct = rec.I / t.io * 100;
    const near = [130, 400].find((p) => Math.abs(pct - p) / p <= 0.08);
    rec.item = `動作時間${near ? `（${near}％）` : ''}${rec.link ? '・連動' : ''}`;
    rec.meas = `${(rec.time * 1000).toFixed(0)} ms`;
    if (!near) { rec.limit = '—'; rec.judge = 'na'; rec.note = `試験電流が整定値の${pct.toFixed(0)}％。130％か400％に合わせる`; return; }
    const lim = timeLimits(d, t.time, near, rec.link);
    if (!lim) { rec.limit = '—'; rec.judge = 'na'; return; }
    rec.limit = `${lim[0].toFixed(2)}～${lim[1].toFixed(2)} 秒${rec.link ? '（連動 +0.1秒）' : ''}`;
    rec.judge = okRange(rec.time, lim[0], lim[1]) ? 'ok' : 'ng';
    checkTestVoltage(rec, vset);
    return;
  }
  // 接点確認での動作値。試験項目は「最後に回したつまみ」で決め、決まらないときだけ値から推定する
  const m = rec.I / t.io;
  const want = d.test.phaseAngle();
  const knob = rec.knob;
  if (rec.noOutput) {
    rec.item = '動作（試験器の出力なし。試験スイッチなど）'; rec.meas = '—'; rec.limit = '—'; rec.judge = 'na'; return;
  }
  // 試験項目は、START のあと出力中に回したつまみで決める。位相特性は電流 1000％（m≧5）、
  // 戸上の代わりの条件（130％）は位相つまみで探したときだけ
  let item = null, why = '';
  if (!knob) why = 'START の直後に動作した（つまみでゆっくり上げて動作値を探していない）';
  else if (m >= 5 || knob === 'p') {
    if (Math.abs(rec.P - want) <= 8) why = '位相が試験位相角のままで動作した（位相の境界を探していない）';
    else item = 'phase';
  } else if (knob === 'i') item = 'io';
  else if (knob === 'v') item = 'vo';
  if (item === 'phase') {
    rec.item = rec.P >= 0 ? '位相特性（進み側）' : '位相特性（遅れ側）';
    rec.meas = phaseText(rec.P);
    const r = rec.P >= 0 ? zone.lead : zone.lag;
    rec.limit = `${rec.P >= 0 ? '進み' : '遅れ'} ${r[0]}～${r[1]}°`;
    rec.judge = okRange(Math.abs(rec.P), r[0], r[1]) ? 'ok' : 'ng';
    checkTestVoltage(rec, vset);
    const ioA = d.test.phaseTest.ioA;
    if (Math.abs(rec.I - ioA) / ioA > 0.1) rec.note = (rec.note ? rec.note + '。' : '') + `試験電流は ${ioA}A が規定（流せないときはメーカーの条件に従う）`;
  } else if (item === 'io') {
    rec.item = '動作電流値';
    rec.meas = `${fmt(rec.I, 3)} A`;
    const lo = t.io * (1 - d.tolerance.io), hi = t.io * (1 + d.tolerance.io);
    rec.limit = `${fmt(lo, 3)}～${fmt(hi, 3)} A（整定 ${t.io}A ±${d.tolerance.io * 100}％）`;
    rec.judge = okRange(rec.I, lo, hi) ? 'ok' : 'ng';
    checkTestVoltage(rec, vset);
    checkTestPhase(rec);
  } else if (item === 'vo') {
    rec.item = '動作電圧値';
    rec.meas = `${fmt(rec.V, 1)} V`;
    // このシミュレータの結線は T端子入力だけなので、T端子の管理値で判定する
    const tol = d.tolerance.voT;
    const lo = vset * (1 - tol), hi = vset * (1 + tol);
    rec.limit = `${lo.toFixed(0)}～${hi.toFixed(0)} V（${t.vo}％＝${vset}V ±${tol * 100}％、T端子入力）`;
    rec.judge = okRange(rec.V, lo, hi) ? 'ok' : 'ng';
    const ioWant = t.io * d.test.voTest.ioPct / 100;
    if (Math.abs(rec.I - ioWant) / ioWant > 0.08) rec.note = `試験電流は整定の${d.test.voTest.ioPct}％（${ioWant.toFixed(2)}A）が規定`;
    checkTestPhase(rec);
  } else {
    rec.item = '動作（試験項目を判別できない）';
    rec.meas = rec.cond;
    rec.limit = '—';
    rec.judge = 'na';
    rec.note = why || '出力中に回したつまみから、試験項目を決められなかった';
  }
}
function checkTestVoltage(rec, vset) {
  const want = vset * 1.5;
  if (Math.abs(rec.V - want) / want > 0.05) rec.note = (rec.note ? rec.note + '。' : '') + `試験電圧は整定の150％（${want.toFixed(0)}V）が規定`;
}
function checkTestPhase(rec) {
  const want = def().test.phaseAngle();
  if (Math.abs(rec.P - want) > 5) rec.note = (rec.note ? rec.note + '。' : '') + `位相は ${def().test.phaseAngleText()} で行う`;
}
function phaseText(p) {
  if (Math.abs(p) < 0.5) return '0°';
  return p > 0 ? `進み${p.toFixed(0)}°` : `遅れ${(-p).toFixed(0)}°`;
}

// -------------------------------------------------------------
// 音
// -------------------------------------------------------------
function ac() {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } }
  if (audio?.state === 'suspended') audio.resume();
  return audio;
}
function beep(freq = 2000, dur = 0.08, type = 'square', delay = 0) {
  const a = ac(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq; g.gain.value = 0.05;
  o.connect(g); g.connect(a.destination);
  const t0 = a.currentTime + delay;
  o.start(t0); o.stop(t0 + dur);
}
// ---- 効果音（Web Audio で合成。音のファイルは使わない） ----
let noiseBuf = null;
function noiseSrc(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const n = a.createBufferSource(); n.buffer = noiseBuf; return n;
}
/** 雑音を短く鳴らす（打撃・クリック） */
function hit({ t0 = 0, dur = 0.04, type = 'bandpass', freq = 3000, q = 1, gain = 0.3, out = null } = {}) {
  const a = audio; if (!a) return;
  const n = noiseSrc(a), f = a.createBiquadFilter(), g = a.createGain();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const t = a.currentTime + t0;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  n.connect(f); f.connect(g); g.connect(out || a.destination);
  n.start(t, Math.random() * 0.5); n.stop(t + dur + 0.02);
}
/** 減衰する音（金属の響き・低い衝撃） */
function ring({ t0 = 0, dur = 0.3, freq = 1000, f2 = null, gain = 0.1, type = 'sine', out = null } = {}) {
  const a = audio; if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  const t = a.currentTime + t0;
  o.frequency.setValueAtTime(freq, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g); g.connect(out || a.destination); o.start(t); o.stop(t + dur + 0.02);
}
/**
 * 大きな音用の出口（ひずみ → 圧縮 → スピーカー、と屋外の響き）。
 * スマホの小さいスピーカーでも迫力が出るように、少しひずませて音圧を上げる。
 */
let bigBus = null;
function big() {
  const a = audio; if (!a) return null;
  if (bigBus) return bigBus;
  const inp = a.createGain();
  const sh = a.createWaveShaper(), curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2); }
  sh.curve = curve; sh.oversample = '2x';
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 4; comp.ratio.value = 10; comp.attack.value = 0.001; comp.release.value = 0.3;
  const mk = a.createGain(); mk.gain.value = 1.5;
  inp.connect(sh); sh.connect(comp); comp.connect(mk); mk.connect(a.destination);
  // 屋外の響き：周りの建物からの反射（2.5秒で消える残響）＋ 遠くの壁からのはね返り（0.3秒後）
  const len = Math.floor(a.sampleRate * 2.5), ir = a.createBuffer(2, len, a.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) { const t = i / a.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.6) * (t < 0.012 ? t / 0.012 : 1); }
  }
  const cv = a.createConvolver(); cv.buffer = ir;
  const rvLp = a.createBiquadFilter(); rvLp.type = 'lowpass'; rvLp.frequency.value = 2600;
  const rv = a.createGain(); rv.gain.value = 0.45;
  inp.connect(rvLp); rvLp.connect(cv); cv.connect(rv); rv.connect(comp);
  const dl = a.createDelay(1); dl.delayTime.value = 0.31;
  const dlLp = a.createBiquadFilter(); dlLp.type = 'lowpass'; dlLp.frequency.value = 900;
  const dg = a.createGain(); dg.gain.value = 0.3;
  inp.connect(dl); dl.connect(dlLp); dlLp.connect(dg); dg.connect(comp);
  bigBus = inp; return inp;
}
/**
 * アークの「バチバチ・ジジジ」：細かいパルスがランダムに出る雑音。
 * 交流なので電流が 0 になるたび（60Hz なら 8.3ms ごと）に弱まる。dur 秒・強さ gain
 */
function sizzle({ t0 = 0, dur = 0.12, gain = 0.8, out }) {
  const a = audio; if (!a) return;
  const sr = a.sampleRate, n = Math.floor(sr * dur), buf = a.createBuffer(1, n, sr), d = buf.getChannelData(0);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.004) * Math.exp(-t / (dur * 0.45));          // 立ち上がり → 消えていく
    const ac60 = Math.pow(Math.abs(Math.sin(2 * Math.PI * 60 * t)), 0.6);      // 電流の山で強く、0 で途切れる
    if (Math.random() < 0.035 * ac60) v = (Math.random() * 2 - 1) * 1.0;        // パチッという小さな放電
    v *= 0.82;                                                                  // すぐ消える
    d[i] = (v + (Math.random() * 2 - 1) * 0.25 * ac60) * env;                  // ＋シャーという放電の雑音
  }
  const src = a.createBufferSource(); src.buffer = buf;
  const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
  const g = a.createGain(); g.gain.value = gain;
  src.connect(hp); hp.connect(g); g.connect(out || a.destination);
  src.start(a.currentTime + t0);
}
/** アークのうなり「ジーッ」：電源周波数の2倍（120Hz）で、倍音の多い音 */
function buzz({ t0 = 0, dur = 0.12, gain = 0.4, out }) {
  const a = audio; if (!a) return;
  const o = a.createOscillator(), bp = a.createBiquadFilter(), g = a.createGain();
  o.type = 'square'; o.frequency.value = 120;
  bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.7;
  const t = a.currentTime + t0;
  g.gain.setValueAtTime(0.0005, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(bp); bp.connect(g); g.connect(out || a.destination); o.start(t); o.stop(t + dur + 0.02);
}
/** 「バチッ」：接点が離れた瞬間（触れた瞬間）の鋭い放電音 */
function crack({ t0 = 0, gain = 1.2, out }) {
  hit({ t0, type: 'highpass', freq: 2500, q: 0.6, dur: 0.012, gain, out });
  hit({ t0, freq: 5200, q: 0.8, dur: 0.02, gain: gain * 0.6, out });
  hit({ t0: t0 + 0.001, type: 'lowpass', freq: 900, dur: 0.03, gain: gain * 0.5, out });
}
/**
 * 電気が来ているときの開閉（負荷電流を切る・入れる）。
 * 開閉器はばねで一気に開き（速断式）、接点の間に出たアークを消弧室で冷やして消す。
 * 音は「ばねの機構のバチン」＋「放電のバチッ」＋数サイクルの「ジジッ」というアーク。爆発のような低い音は出さない。
 */
function liveBang(kind) {
  const o = big(); if (!o) return;
  const lv = kind === 'trip' ? 1 : kind === 'open' ? 0.85 : 0.8;
  if (kind === 'close') {
    // 投入：接点が近づいたところで先に放電（先行アーク）→ 接触
    crack({ t0: 0, gain: 1.1 * lv, out: o });
    sizzle({ t0: 0, dur: 0.035, gain: 0.9 * lv, out: o });
    buzz({ t0: 0, dur: 0.03, gain: 0.3 * lv, out: o });
  } else {
    // 開放：接点が離れた瞬間に「バチッ」、消えるまでの数サイクル「ジジジッ」
    const arcDur = kind === 'trip' ? 0.09 : 0.07;
    crack({ t0: 0.006, gain: 1.4 * lv, out: o });
    sizzle({ t0: 0.006, dur: arcDur, gain: 1.1 * lv, out: o });
    buzz({ t0: 0.006, dur: arcDur, gain: 0.45 * lv, out: o });
    crack({ t0: 0.006 + arcDur * 0.6, gain: 0.6 * lv, out: o });   // 消える直前の再点弧
  }
  // ばねの機構が動いて止まる「バチン・ガチャ」（金属の打撃音）
  const tm = kind === 'close' ? 0.03 : 0;
  hit({ t0: tm, freq: 2400, q: 1.2, dur: 0.035, gain: 0.7 * lv, out: o });
  hit({ t0: tm, type: 'lowpass', freq: 350, q: 0.7, dur: 0.12, gain: 0.7 * lv, out: o });
  [[0.045, 1800, 0.35], [0.08, 2600, 0.2], [0.13, 2100, 0.1]].forEach(([t, f, g]) =>
    hit({ t0: tm + t, freq: f, q: 1.5, dur: 0.025, gain: g * lv, out: o }));
  // 鉄の箱の短い響き
  [[620, 0.06], [1340, 0.04], [2210, 0.025]].forEach(([f, g], i) =>
    ring({ t0: tm + 0.004, freq: f, dur: 0.45 - i * 0.1, gain: g * lv, out: o }));
  try { navigator.vibrate?.(kind === 'trip' ? [60, 30, 40] : 50); } catch {}
}
const SFX = {
  key: () => { hit({ freq: 4200, q: 2, dur: 0.02, gain: 0.25 }); hit({ t0: 0.04, freq: 2800, q: 2, dur: 0.02, gain: 0.12 }); },
  toggle: () => { hit({ freq: 2600, q: 1.5, dur: 0.03, gain: 0.5 }); ring({ freq: 950, dur: 0.05, gain: 0.05 }); },
  rocker: () => { hit({ freq: 1100, q: 1, dur: 0.05, gain: 0.55 }); hit({ t0: 0.01, freq: 3200, q: 2, dur: 0.02, gain: 0.2 }); },
  relay: () => { hit({ freq: 3600, q: 3, dur: 0.015, gain: 0.35 }); hit({ t0: 0.007, freq: 1700, q: 2, dur: 0.025, gain: 0.25 }); },
  sogSwitch: () => { hit({ freq: 2000, q: 1.2, dur: 0.03, gain: 0.35 }); },
  tap: () => { hit({ freq: 1500, q: 2, dur: 0.03, gain: 0.3 }); hit({ t0: 0.03, freq: 2400, q: 2, dur: 0.015, gain: 0.15 }); },
  // 開閉器のトリップ（ばねで一気に開く「バンッ」）
  pasTrip: () => {
    hit({ type: 'lowpass', freq: 380, q: 0.7, dur: 0.4, gain: 1.2 });
    hit({ freq: 2300, q: 0.7, dur: 0.1, gain: 0.7 });
    ring({ freq: 170, f2: 55, dur: 0.3, gain: 0.55 });
    [1240, 1830, 2710, 3900].forEach((f, i) => ring({ freq: f, dur: 0.7 - i * 0.1, gain: 0.06 / (i + 1) }));
    hit({ t0: 0.085, type: 'lowpass', freq: 260, dur: 0.22, gain: 0.45 });
  },
  // 投入（「ガシャン」。トリップより重い）
  pasClose: () => {
    hit({ type: 'lowpass', freq: 300, q: 0.8, dur: 0.45, gain: 1.2 });
    hit({ freq: 1600, q: 0.6, dur: 0.14, gain: 0.6 });
    ring({ freq: 130, f2: 45, dur: 0.35, gain: 0.6 });
    [980, 1520, 2380].forEach((f, i) => ring({ t0: 0.01, freq: f, dur: 0.6, gain: 0.05 / (i + 1) }));
    hit({ t0: 0.11, type: 'lowpass', freq: 220, dur: 0.2, gain: 0.4 });
  },
  // 手動で切る（トリップより少し軽い）
  pasOpen: () => {
    hit({ type: 'lowpass', freq: 420, q: 0.7, dur: 0.3, gain: 0.9 });
    hit({ freq: 2000, q: 0.7, dur: 0.08, gain: 0.5 });
    ring({ freq: 190, f2: 60, dur: 0.25, gain: 0.4 });
    [1240, 1830].forEach((f, i) => ring({ freq: f, dur: 0.5, gain: 0.04 / (i + 1) }));
  },
  // リセット（ハンドルを「切」側まで引く。ばねを蓄える「ギッ…カチン」）
  pasReset: () => {
    for (let i = 0; i < 5; i++) hit({ t0: i * 0.07, freq: 1300 + i * 120, q: 3, dur: 0.025, gain: 0.18 });
    hit({ t0: 0.4, freq: 2600, q: 1.5, dur: 0.05, gain: 0.5 });
    ring({ t0: 0.4, freq: 1450, dur: 0.25, gain: 0.04 });
  },
};
SFX.pasTripLive = () => liveBang('trip');
SFX.pasOpenLive = () => liveBang('open');
SFX.pasCloseLive = () => liveBang('close');
function sfx(name) { if (audio && audio.state === 'running') SFX[name]?.(); }   // 画面に触れる前は鳴らさない

/** 開閉器の状態が変わったら音を出す。音は開閉器を表示している端末で鳴らす */
let pasPrev = null;
function pasSound() {
  const P = S.pas;
  const cur = { closed: P.closed, needReset: P.needReset };
  const prev = pasPrev; pasPrev = cur;
  if (!prev || (ROLE !== 'relay' && document.body.classList.contains('paired'))) return;
  // 配電線に電気が来ているときは、電流を切る・入れる大きな音（アーク付き）
  const live = S.wiring.hv === 'live' ? 'Live' : '';
  if (prev.closed && !cur.closed) sfx((cur.needReset ? 'pasTrip' : 'pasOpen') + live);
  else if (!prev.closed && cur.closed) sfx('pasClose' + live);
  else if (!cur.closed && prev.needReset && !cur.needReset) sfx('pasReset');
}
/** 制御装置の出力リレーの音（動作表示が出たとき） */
let flagPrev = null;
function relaySound() {
  const f = S.relay.flags, cur = (f.gr ? 1 : 0) + (f.so ? 2 : 0);
  const prev = flagPrev; flagPrev = cur;
  if (prev === null || (ROLE !== 'relay' && document.body.classList.contains('paired'))) return;
  if ((cur & ~prev) !== 0) sfx('relay');
}
function beepTrip() { beep(2200, 0.07); beep(2200, 0.07, 'square', 0.12); } // ピピッ
let contOsc = null;
function continuousBeep(on) {
  const a = audio;
  if (on && !contOsc && a) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'square'; o.frequency.value = 2000; g.gain.value = 0.04;
    o.connect(g); g.connect(a.destination); o.start();
    contOsc = o;
  } else if (!on && contOsc) { contOsc.stop(); contOsc = null; }
}

// -------------------------------------------------------------
// 試験器の操作
// -------------------------------------------------------------
function say(text, cls = '') { const m = $('message'); m.textContent = text; m.className = 'message ' + cls; }

function press(name) {
  ac();
  const T = S.tester;
  sfx('key');
  if (!testerOn() && name !== 'power') { beep(300, 0.05); say('試験器の電源が入っていません。', 'warn'); return; }
  switch (name) {
    case 'vrange':
      if (T.running) { beep(300, 0.1); say('出力中はレンジを変えられません。', 'warn'); return; }
      T.vRange = (T.vRange + V_RANGES.length - 1) % V_RANGES.length; // 1000→500→250→25 の順
      noteSetting();
      break;
    case 'irange':
      if (T.running) { beep(300, 0.1); say('出力中はレンジを変えられません。', 'warn'); return; }
      T.iRange = (T.iRange + 1) % I_RANGES.length;
      noteSetting();
      break;
    case 'set':
      if (T.running) { beep(300, 0.1); return; }
      T.set = !T.set; T.error = null;
      say(T.set ? '設定モード：継電器には出力せずに、メーターで出力値を合わせられます。' : '設定モードを解除しました。');
      break;
    case 'inertia':
      if (T.running) return;
      T.inertia = !T.inertia; T.inertiaResult = null; T.hzEdit = false;
      say(T.inertia ? `慣性モード：出力時間 ${T.inertiaMs} ms。◀で桁移動、▲で数値を変更。` : '慣性モードを解除しました。');
      break;
    case 'hz':
      if (T.running) return;
      T.hzEdit = !T.hzEdit;
      say(T.hzEdit ? '出力周波数の設定：▲／◀キーで PLL → 50Hz → 60Hz と切り換わります（実機はキーを離して約1秒で確定）。' : `出力周波数：${T.hz === 'PLL' ? 'PLL（電源同期）' : T.hz + 'Hz'}`);
      break;
    case 'left':
      if (T.hzEdit) { T.hz = { PLL: '50', 50: '60', 60: 'PLL' }[T.hz]; }
      else if (T.inertia) { T.inertiaDigit = (T.inertiaDigit + 1) % 4; }
      break;
    case 'up':
      if (T.hzEdit) { T.hz = { PLL: '50', 50: '60', 60: 'PLL' }[T.hz]; break; }
      if (T.inertia && !T.running) {
        const p = 10 ** T.inertiaDigit;
        const digit = Math.floor(T.inertiaMs / p) % 10;
        T.inertiaMs += (digit === 9 ? -9 * p : p);
        if (T.inertiaMs < 1) T.inertiaMs = 1;
      }
      break;
    case 'mode':
      T.hzEdit = false;
      T.counterMode = { msec: 'SEC', SEC: 'Hz', Hz: 'msec' }[T.counterMode];
      break;
    case 'start':
      // 出力を止めると継電器は復帰する（次の計算を待たずに戻す。画面の書き換えが遅いときの取りこぼし防止）
      if (T.running) { T.counter = performance.now() / 1000 - T.tStart; T.running = false; S.relay.latched = false; S.relay.pending = null; sfx('relay'); say('出力を停止しました。'); break; }
      if (T.error) T.error = null;
      T.set = false; // 設定キー点灯中にSTARTを押すと設定モードを解除して出力
      T.hzEdit = false;
      if (['ok', 'rev'].includes(S.wiring.volt) && S.wiring.hv === 'live' && S.pas.closed && S.residual.mag >= 50) {
        raiseError('EV VV', S.wiring.supply === 'load'
          ? '電圧コードに外部から AC50V以上が加わっていて、試験を始められません（取扱説明書 1.5.3）。残留電圧が大きく活線連動試験ができないので、停電で試験します。'
          : '電圧コードに外部から AC50V以上が加わっていて、試験を始められません（取扱説明書 1.5.3）。配電線の残留電圧が大きいときは、開閉器を開放して試験します（メーカーの注意事項）。');
        break;
      }
      if (tripDetected(NOW)) {
        beep(300, 0.2);
        say('トリップ入力が閉じたままです（制御装置の警報接点が閉じている）。接点が開いてから START を押します。', 'warn');
        break;
      }
      if (S.wiring.hv === 'live' && S.pas.closed && S.wiring.pasCtl === 'connected' && S.wiring.supply !== 'load') {
        say('注意：開閉器が入ったまま（受電中）試験を始めました。制御装置が動作すると開閉器が開き、構内が停電します。活線連動試験でなければ、先に試験スイッチで開閉器を開放します。', 'warn');
      }
      if (T.inertia && T.check === 'b') say('慣性特性試験は、動作確認スイッチを「トリップ」にして行います（取扱説明書 3.3.5）。', 'warn');
      T.runKnob = null;
      S.relay.latched = false; S.relay.pending = null;
      T.running = true; T.tStart = performance.now() / 1000; T.counter = 0; T.inertiaResult = null; T.inertiaDetected = false;
      S.relay.lastOpDuringRun = null;
      sfx('relay');   // 出力リレー
      checkHazards();
      say(T.inertia ? `慣性特性試験：${T.inertiaMs} ms だけ出力します。` : '出力を開始しました。');
      break;
  }
  render();
}

function toggle(name) {
  sfx(name === 'power' ? 'rocker' : 'toggle');
  const T = S.tester;
  if (name === 'power') {
    T.power = !T.power;
    if (!T.power) { T.running = false; T.set = false; T.hzEdit = false; T.counter = null; T.error = null; }
    else { T.dead = false; T.onAt = performance.now() / 1000; say(S.wiring.plug === 'ok' ? '電源が入りました。極性確認ランプを確認します。' : '電源が入りました。極性確認ランプが点きません。'); }
  } else if (name === 'src') { T.src = T.src === 'a' ? 'b' : 'a'; }
  else if (name === 'aux') { T.aux = !T.aux; if (T.aux && !testerOn()) say('試験器の電源が入っていないので、補助電源は出ません。', 'warn'); }
  else if (name === 'contact') { T.contact = T.contact === 'a' ? 'b' : 'a'; }
  else if (name === 'check') { T.check = T.check === 'a' ? 'b' : 'a'; }
  checkHazards();
  render();
}

// -------------------------------------------------------------
// つまみ
// -------------------------------------------------------------
function setupKnob(id, key, min, max) {
  const k = $(id);
  let drag = null;
  // 位相は p＞0 が進み。つまみを時計方向に回すと遅れ（取扱説明書 3.3.6）なので、操作の向きを反転する
  const sign = key === 'p' ? -1 : 1;
  const apply = (val) => {
    S.tester[key] = clamp(val, min, max);
    S.tester.lastKnob = key;
    if (outputActive()) S.tester.runKnob = key;   // 出力中に回したつまみ＝探している試験項目
    noteSetting();
    checkHazards();
    render();
  };
  k.addEventListener('pointerdown', (e) => {
    ac(); k.setPointerCapture(e.pointerId);
    drag = { y: e.clientY, x: e.clientX, v: S.tester[key] };
  });
  k.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = drag.y - e.clientY, dx = e.clientX - drag.x;
    const span = max - min;
    // 上または右へドラッグで時計方向。Shiftで細かく
    const gain = (e.shiftKey ? 0.1 : 1) * span / 400;
    apply(drag.v + sign * (dy + dx) * gain);
  });
  const end = () => { drag = null; };
  k.addEventListener('pointerup', end);
  k.addEventListener('pointercancel', end);
  k.addEventListener('wheel', (e) => {
    e.preventDefault();
    const span = max - min;
    const stepV = (e.shiftKey ? 0.0005 : 0.004) * span;
    apply(S.tester[key] + sign * (e.deltaY < 0 ? stepV : -stepV));
  }, { passive: false });
  k.addEventListener('keydown', (e) => {
    const span = max - min;
    const stepV = (e.shiftKey ? 0.0005 : 0.004) * span;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { apply(S.tester[key] + sign * stepV); e.preventDefault(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { apply(S.tester[key] - sign * stepV); e.preventDefault(); }
    if (e.key === '0' || e.key === 'Home') { apply(key === 'p' ? 0 : 0); e.preventDefault(); }
  });
}
function knobAngle(key) {
  const v = S.tester[key];
  if (key === 'p') return -v * KNOB_ANGLE / 2;         // 中央が0°。反時計方向＝進み（LEAD）、時計方向＝遅れ（LAG）
  return -KNOB_ANGLE / 2 + v * KNOB_ANGLE;
}

// 微調整ボタン（目盛りの1/500ずつ、長押しで連続）
function setupFine() {
  document.querySelectorAll('[data-fine]').forEach((b) => {
    const [key, dir] = b.dataset.fine.split(':');
    let timer = null;
    const once = () => {
      const span = key === 'p' ? 2 : 1;
      S.tester[key] = clamp(S.tester[key] + Number(dir) * span / (key === 'p' ? 380 : 500), key === 'p' ? -1 : 0, 1);
      S.tester.lastKnob = key;
      if (outputActive()) S.tester.runKnob = key;
      noteSetting();
      checkHazards();
      render();
    };
    b.addEventListener('pointerdown', () => { ac(); once(); timer = setInterval(once, 80); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => clearInterval(timer)));
  });
}

// -------------------------------------------------------------
// メーター描画
// -------------------------------------------------------------
function drawMeter(canvas, { value, full, min = 0, labels, unit, center = false, leftText, rightText }) {
  const c = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  c.clearRect(0, 0, W, H);
  const cx = W / 2, cy = H - 18, r = 140;
  const a0 = Math.PI * 1.22, a1 = Math.PI * 1.78;
  const ang = (x) => a0 + (a1 - a0) * (x - min) / (full - min);
  c.strokeStyle = '#222'; c.fillStyle = '#222'; c.lineWidth = 1;
  // 目盛り（50等分）
  const div = center ? 76 : 50;
  for (let i = 0; i <= div; i++) {
    const x = min + (full - min) * i / div;
    const a = ang(x);
    const major = center ? (i % 10 === 8 || i === 38 || i % 10 === 3) : i % 5 === 0;
    const len = (center ? (i === 38 ? 16 : i % 2 === 0 ? 9 : 5) : (i % 10 === 0 ? 16 : major ? 10 : 6));
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    c.lineTo(cx + Math.cos(a) * (r - len), cy + Math.sin(a) * (r - len));
    c.stroke();
  }
  c.beginPath(); c.arc(cx, cy, r, a0, a1); c.stroke();
  c.font = '12px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const [x, t] of labels) {
    const a = ang(x);
    c.fillText(t, cx + Math.cos(a) * (r - 28), cy + Math.sin(a) * (r - 28));
  }
  c.font = 'bold 13px sans-serif';
  c.fillText(unit, cx, cy - 48);
  if (leftText) { c.font = '11px sans-serif'; c.fillText(leftText, 30, 28); c.fillText(rightText, W - 30, 28); }
  // 針
  const v = clamp(value, min - (full - min) * 0.02, full + (full - min) * 0.02);
  const a = ang(v);
  c.strokeStyle = '#c00'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4)); c.stroke();
  c.fillStyle = '#333'; c.beginPath(); c.arc(cx, cy, 6, 0, Math.PI * 2); c.fill();
}

function meterLabels(full) {
  const out = [];
  for (let i = 0; i <= 5; i++) {
    const x = full * i / 5;
    out.push([x, full >= 100 ? String(Math.round(x)) : String(+x.toFixed(2))]);
  }
  return out;
}

// -------------------------------------------------------------
// 画面の更新
// -------------------------------------------------------------
// 平面（canvas）の計器の針。値は満目盛に対する割合で動かす
const CANVAS_NEEDLE = { v: makeNeedle(), i: makeNeedle(), p: makeNeedle(0.5) };
let canvasNeedleT = performance.now() / 1000;
function drawMeters() {
  const mv = meterValues();
  const now = performance.now() / 1000, dt = Math.min(0.1, now - canvasNeedleT); canvasNeedleT = now;
  const v = CANVAS_NEEDLE.v.step(mv.V / mv.vFull, dt), i = CANVAS_NEEDLE.i.step(mv.I / mv.iFull, dt), p = CANVAS_NEEDLE.p.step(0.5 - mv.P / (2 * PHASE_MAX), dt);
  drawMeter($('m-v'), { value: v * vRange(), full: vRange(), labels: meterLabels(vRange()), unit: `AC ${vRange()}V` });
  drawMeter($('m-a'), { value: i * iRange(), full: iRange(), labels: meterLabels(iRange()), unit: `AC ${iRange()}A` });
  // 位相計：左が進み（LEAD）、右が遅れ（LAG）
  drawMeter($('m-p'), {
    value: (p - 0.5) * 2 * PHASE_MAX, full: PHASE_MAX, min: -PHASE_MAX, center: true, unit: 'φ',
    labels: [[-180, '180'], [-90, '90'], [0, '0'], [90, '90'], [180, '180']],
    leftText: 'LEAD', rightText: 'LAG',
  });
}
function render() {
  const T = S.tester;
  const on = testerOn();
  const shown = on && (T.set || outputActive());
  const V = shown ? setV() : 0, I = shown ? setI() : 0, P = shown ? setP() : 0;

  drawMeters();
  $('d-v').textContent = S.assist ? `${V.toFixed(vRange() < 100 ? 2 : 1)}V` : '';
  $('d-a').textContent = S.assist ? `${I.toFixed(3)}A` : '';
  $('d-p').textContent = S.assist ? phaseText(P) : '';

  // レンジLED
  $('v-range').replaceChildren(...V_RANGES.slice().reverse().map((r) => el('span', { class: V_RANGES[T.vRange] === r && on ? 'on' : '' }, `${r}V`)));
  $('i-range').replaceChildren(...I_RANGES.slice().reverse().map((r) => el('span', { class: I_RANGES[T.iRange] === r && on ? 'on' : '' }, `${r}A`)));
  document.querySelectorAll('#sr-v [data-r]').forEach((b) => b.classList.toggle('on', on && Number(b.dataset.r) === V_RANGES[T.vRange]));
  document.querySelectorAll('#sr-i [data-r]').forEach((b) => b.classList.toggle('on', on && Number(b.dataset.r) === I_RANGES[T.iRange]));

  // つまみ
  for (const [id, key] of [['kn-v', 'v'], ['kn-i', 'i'], ['kn-p', 'p']]) {
    $(id).querySelector('.cap').style.transform = `rotate(${knobAngle(key)}deg)`;
  }

  // キーのランプ
  const lamp = (id, cls) => { const b = $(id); b.classList.remove('on', 'blink'); if (cls) b.classList.add(cls); };
  const inWin = T.running && (!T.inertia || NOW - T.tStart <= T.inertiaMs / 1000);
  lamp('k-set', on && (T.set || (T.inertia && inWin)) ? 'on' : null);
  lamp('k-start', on && inWin ? 'on' : null);
  lamp('k-inertia', on && T.inertia ? (T.inertiaResult === 'fail' ? 'blink' : 'on') : null);

  // スイッチ
  for (const [id, key] of [['sw-contact', 'contact'], ['sw-check', 'check'], ['sw-src', 'src']]) {
    const b = $(id); const v = T[key];
    b.textContent = v === 'a' ? b.dataset.a : b.dataset.b;
    b.classList.toggle('b', v === 'b');
  }
  const ax = $('sw-aux'); ax.textContent = T.aux ? 'ON' : 'OFF'; ax.classList.toggle('b', T.aux);
  const pw = $('sw-power'); pw.textContent = T.power ? 'ON' : 'OFF'; pw.classList.toggle('b', T.power);
  $('lamp-pol').classList.toggle('on', on && S.wiring.plug === 'ok' && S.wiring.supply !== 'generator');

  renderLcd();
}

function renderLcd() {
  const T = S.tester, on = testerOn();
  // 停電しても表示は約60秒保持される（説明書 1.5.2 表示器バックアップ時間）
  const backup = !on && T.power && T.lostAt && NOW - T.lostAt < 60 && T.counter !== null && (T.lostAt - (T.onAt ?? 0)) >= 30;
  $('lcd').classList.toggle('off', !on && !backup);
  let main = '';
  if (backup) main = T.counterMode === 'SEC' ? T.counter.toFixed(2) : String(Math.floor(T.counter * 1000));
  else if (on) {
    if (T.error) main = T.error;
    else if (T.hzEdit) main = T.hz === 'PLL' ? 'PLL' : `${T.hz}`;
    else if (T.inertia && !T.running && T.counter === 0) main = String(T.inertiaMs);
    else if (T.inertia && !T.running && T.inertiaResult === null) main = String(T.inertiaMs);
    else {
      const t = T.running ? (performance.now() / 1000 - T.tStart) : (T.counter ?? 0);
      if (T.counterMode === 'msec') main = String(Math.min(99999, Math.floor(t * 1000)));
      else if (T.counterMode === 'SEC') main = Math.min(999.99, t).toFixed(2);
      else main = String(Math.min(99999, Math.floor(t * freqOut())));
    }
  }
  $('lcd-main').textContent = main || ' ';
  const ind = (id, b) => $(id).classList.toggle('on', on && b);
  ind('ind-pll', T.hz === 'PLL');
  ind('ind-ms', T.counterMode === 'msec' || T.inertia);
  ind('ind-sec', T.counterMode === 'SEC');
  ind('ind-hz', T.counterMode === 'Hz' || T.hzEdit);
  ind('ind-in', T.inertia);
}
function freqOut() { return S.tester.hz === 'PLL' ? (S.wiring.supply === 'generator' ? 60.4 : S.site.freq) : Number(S.tester.hz); }

// ---- SOG制御装置 ----
/** SOG制御装置の表示灯（名前 → true／false／'blink'） */
function sogLampStates() {
  if (ROLE === 'relay') return REMOTE?.lampStates ?? {};
  const uv = unitValues(), powered = sogPowered(), inp = relayInputs();
  return {
    '電源表示灯': powered,
    '自己診断表示灯': sogLamps().diag,   // トリップ回路異常＝点滅（説明書 p.25、電源を加えて約10秒後から）
    '微地絡検出・自己診断異常表示灯': powered && S.wiring.pasCtl === 'removed',
    'Io表示灯': powered && inp.io >= uv.ipk,
    'Vo表示灯': powered && inp.vo >= uv.vpk,
  };
}

function renderSog() {
  const d = def(), t = taps(), R = S.relay;
  const tapBox = (title, list, key, fmtv) => el('div', { class: 'tap' }, [
    el('div', { class: 'tap-title' }, title),
    el('div', { class: 'tap-values' }, list.map((v) => el('button', {
      type: 'button', class: t[key] === v ? 'sel' : '',
      onclick: () => sogSetTap(key, v),
    }, fmtv(v)))),
  ]);
  const children = [
    el('div', { class: 'sog-name' }, [d.title, el('small', {}, `出典：${d.source}`)]),
    el('div', { class: 'sog-grid' }, [
      tapBox('動作電流整定（A）', d.ioTaps, 'io', (v) => v.toFixed(1)),
      tapBox('動作電圧整定（％）', d.voTaps, 'vo', (v) => `${v}（${voVolts(d, v)}V）`),
      tapBox('動作時間整定（秒）', d.timeTaps, 'time', (v) => v.toFixed(1)),
      d.phaseSwitch.length > 1
        ? tapBox('動作位相切替（Φo）', d.phaseSwitch.map((p) => p.id), 'phase', (id) => d.phaseSwitch.find((p) => p.id === id).label)
        : el('div', { class: 'tap' }, [el('div', { class: 'tap-title' }, '動作位相'), el('div', {}, d.phaseSwitch[0].label)]),
    ]),
  ];
  // 表示灯
  const lampOn = sogLampStates();
  children.push(el('div', { class: 'sog-lamps' }, d.panel.lamps.map((n) => el('span', { class: 'sog-lamp' }, [el('i', { class: lampOn[n] === 'blink' ? 'blink' : (lampOn[n] ? 'on' : '') }), n]))));
  children.push(el('div', { class: 'sog-flags' }, [
    el('div', { class: 'flag' }, [el('b', { class: R.flags.gr ? 'on' : '' }), d.panel.flags[0]]),
    el('div', { class: 'flag' }, [el('b', { class: R.flags.so ? 'on' : '' }), d.panel.flags[1]]),
  ]));
  children.push(el('div', { class: 'sog-buttons' }, [
    el('button', { type: 'button', onclick: () => sogTest('gr') }, d.panel.tests[0]),
    el('button', { type: 'button', onclick: () => sogTest('so') }, d.panel.tests[1]),
    el('button', { type: 'button', onclick: () => sogResetFlags() }, d.panel.reset),
  ]));
  // 端子台（使っている端子に色）
  const used = new Set();
  const w = S.wiring;
  if (w.aux !== 'none') { used.add('P1'); used.add('P2'); }
  if (w.cur !== 'none') { used.add('Kt'); used.add('Lt'); }
  if (w.volt === 'ok' || w.volt === 'rev' || w.volt === 'float') { used.add('T'); if (w.volt !== 'float') used.add('Z2'); }
  if (w.volt === 'y1') used.add('Y1');
  if (w.trip === 'B') { used.add('Bc'); used.add('B1'); }
  if (w.trip === 'V') { used.add('Va'); used.add('Vc'); }
  children.push(el('div', { class: 'term-label' }, [el('small', {}, '端子台（黄色＝試験器のクリップをつないでいる端子）')]));
  children.push(el('div', { class: 'terminal-strip' }, d.terminals.map((n) => el('span', { class: used.has(n) ? 'used' : '' }, n))));
  $('sog').replaceChildren(el('div', { class: 'sog-box' }, children));

  // 開閉器
  const P = S.pas;
  const badge = $('pas-badge');
  if (badge) {
    badge.textContent = P.closed ? '指針：入' : (P.needReset ? '指針：切（トリップ。要リセット）' : '指針：切');
    badge.className = 'pas-badge ' + (P.closed ? 'on' : 'off');
  }
  $('pas').replaceChildren(
    el('div', {}, [el('strong', {}, '開閉器（PAS）'), '　', el('span', { class: 'pas-state ' + (P.closed ? 'closed' : 'open') }, P.closed ? '入' : '切（開放）')]),
    el('div', { class: 'sog-buttons' }, [
      el('button', { type: 'button', disabled: P.closed || !P.needReset, onclick: () => pasOp('reset') }, '操作ハンドル「切」側を引く（リセット）'),
      el('button', { type: 'button', disabled: P.closed || P.needReset, onclick: () => pasOp('close') }, '操作ハンドル「入」側を引く（投入）'),
      ...(!P.closed && (S.relay.flags.gr || S.relay.flags.so) ? [el('p', { class: 'hint' }, '動作表示器が出たままです。表示を確かめて記録し、表示復帰してから投入します。')] : []),
      el('button', { type: 'button', disabled: !P.closed, onclick: () => pasOp('open') }, '手動で開放'),
    ]),
    el('p', { class: 'hint' }, S.wiring.pasCtl === 'connected'
      ? 'PAS制御線（Va・Vb・Vc）がつながっているので、制御装置が動作すると開閉器が開放します。'
      : 'PAS制御線（Va・Vb・Vc）を外しているので、制御装置が動作しても開閉器は開放しません。'),
  );
}

/** SOG表示の状態をまとめた文字列（変わったときだけ描き直すため） */
function sogKey() {
  const uv = unitValues(), inp = relayInputs(), p = sogPowered();
  return [p, inp.io >= uv.ipk, inp.vo >= uv.vpk, S.relay.flags.gr, S.relay.flags.so, S.pas.closed, S.pas.needReset, sogLamps().diag].join();
}

function sogTest(which) {
  localSfx('sogSwitch');
  if (remoteAct('sogTest', which)) return;
  const R = S.relay;
  if (!sogPowered()) { say('制御装置に制御電源が来ていません（電源表示灯が消えています）。', 'warn'); return; }
  if (which === 'gr') R.flags.gr = true; else R.flags.so = true;
  const tp = def().tripPoints.find((p) => p.id === S.wiring.trip) ?? def().tripPoints[0];
  if (R.unit.defect !== 'no_output') {
    R.contactFrom = NOW + 0.05; R.contactUntil = NOW + 0.05 + tp.pulse;
    if (S.wiring.pasCtl === 'connected' && S.pas.closed) S.pas.openAt = NOW + 0.1;
  }
  say(`${which === 'gr' ? '地絡' : '過電流'}の試験スイッチを操作しました。`);
  renderSog();
}

// ---- 結線 ----
const WIRING_ITEMS = [
  { key: 'hv', label: '① 高圧の状態', opts: [
    ['dead', '停電（区分開閉器の一次側を停電させての試験）'],
    ['live', '活線（PAS投入・受電中のまま試験）'],
  ], hint: '活線では配電線の残留電圧が試験電圧に重なり、動作値がずれることがある。' },
  { key: 'earth', label: '② 試験器の接地（2573形アースコード）', opts: [['yes', '接地端子 → 接地回路'], ['no', 'つないでいない']] },
  { key: 'supply', label: '③ 試験器の電源（2571形電源コード）', opts: [
    ['outlet', '別のAC100Vコンセント（商用）'],
    ['generator', '発電機（900VA以上）'],
    ['load', '開閉器の負荷側のコンセント（活線連動試験用）'],
    ['vt', 'SOG制御装置のP1・P2（開閉器内蔵VT）'],
  ], hint: '内蔵VTは定格負担25VA。試験器の電源には使えない。' },
  { key: 'plug', label: '　 電源プラグの向き', opts: [['ok', '極性確認ランプが点く向き'], ['rev', '逆向き（ランプが消えたまま）']] },
  { key: 'existingP', label: '④ 開閉器から来ている既設のP1・P2（内蔵VT）', opts: [
    ['connected', '端子台につないだまま'],
    ['removed', '端子台から外して絶縁テープで絶縁'],
  ], hint: '補助電源を使うときは必ず外す。外さずに補助電源を加えると逆昇圧で主回路に約6600Vが出る。' },
  { key: 'aux', label: '⑤ 補助電源コード（2572形）', opts: [
    ['none', 'つながない（活線でVTから制御電源を取る）'],
    ['ok', '赤クリップ→P1、黒クリップ→P2'],
    ['rev', '赤クリップ→P2、黒クリップ→P1'],
  ] },
  { key: 'cur', label: '⑥ 電流コード（2574形）', opts: [
    ['none', 'つながない'],
    ['ok', '青クリップ（kt）→Kt、黒クリップ（lt）→Lt'],
    ['rev', '青クリップ（kt）→Lt、黒クリップ（lt）→Kt（逆）'],
  ] },
  { key: 'volt', label: '⑦ 電圧コード（2575形）', opts: [
    ['none', 'つながない'],
    ['ok', '赤クリップ（Vo）→T、黒クリップ（E）→Z2・本体接地'],
    ['rev', '赤クリップ（Vo）→Z2、黒クリップ（E）→T（逆）'],
    ['float', '赤クリップ（Vo）→T、黒クリップ（E）はどこにもつながない'],
    ['y1', '赤クリップ（Vo）→Y1、黒クリップ（E）→Z2'],
  ], hint: '電圧要素の接地側は、必ず本体接地（またはZ2）につなぐ。' },
  { key: 'trip', label: '⑧ トリップコード（2576形）', opts: () => [['none', 'つながない'], ...def().tripPoints.map((p) => [p.id, p.label])],
    hint: '警報接点は無電圧接点 → 接点／電圧切換を「接点」。Va–Vcはトリップ出力（DC約140V） → 「電圧」。' },
  { key: 'pasCtl', label: '⑨ PAS制御線 Va・Vb・Vc（開閉器のトリップコイルへ）', opts: [
    ['connected', 'つないだまま（制御装置が動作すると開閉器が開く＝連動）'],
    ['removed', '外して絶縁（制御装置だけの単体試験）'],
  ] },
  { key: 'cap', label: '⑩ 開閉器の負荷側の高圧進相コンデンサ', opts: [['off', '切り離してある'], ['on', 'つながっている']],
    hint: '活線連動で時間を測るとき、コンデンサが残っていると電圧がゆっくり下がり、時間が長く出る。' },
];

function renderWiring() {
  const w = S.wiring;
  const rows = WIRING_ITEMS.map((it) => {
    const opts = typeof it.opts === 'function' ? it.opts() : it.opts;
    const sel = el('select', { onchange: (e) => { w[it.key] = e.target.value; onWiringChange(it.key); } },
      opts.map(([v, t]) => el('option', { value: v, selected: w[it.key] === v }, t)));
    const danger = (it.key === 'existingP' && w.existingP === 'connected' && w.aux !== 'none')
      || (it.key === 'supply' && w.supply === 'vt') || (it.key === 'volt' && (w.volt === 'y1' || w.volt === 'float' || w.volt === 'rev'));
    return el('div', { class: 'wire-row' + (danger ? ' danger' : '') }, [el('label', {}, it.label), sel, it.hint ? el('div', { class: 'hint' }, it.hint) : null]);
  });
  $('wiring').replaceChildren(
    el('div', { class: 'sog-buttons' }, [
      el('button', { type: 'button', onclick: () => presetWiring('normal') }, '運用中（試験前）の状態に戻す'),
      el('button', { type: 'button', onclick: () => presetWiring('unit') }, '単体試験の結線にする（開閉器を開放したあと）'),
      el('button', { type: 'button', onclick: () => presetWiring('link') }, '活線連動試験の結線にする'),
      el('button', { type: 'button', onclick: () => presetWiring('none') }, '全部外す'),
    ]),
    el('p', { class: 'hint' }, '結線は自分で選んでください。ボタンは確認用の見本です。危ない組み合わせは赤く表示します。'),
    ...rows,
  );
}

function presetWiring(kind) {
  const w = S.wiring;
  if (kind === 'normal') {
    Object.assign(w, { hv: 'live', earth: 'yes', supply: 'outlet', plug: 'ok', existingP: 'connected', aux: 'none', cur: 'none', volt: 'none', trip: 'none', pasCtl: 'connected', cap: 'off' });
    say('運用中（受電中）の状態です。試験の前に、SOG制御装置の試験スイッチ（DGR か SO）を押して開閉器を開放します。');
  }
  if (kind === 'unit') {
    if (S.pas.closed && w.hv === 'live') say('先に開閉器を開放します（SOG制御装置の試験スイッチ）。開閉器が入ったままだと、試験中に構内が停電します。', 'warn');
    Object.assign(w, { earth: 'yes', supply: 'outlet', plug: 'ok', existingP: 'removed', aux: 'ok', cur: 'ok', volt: 'ok', trip: 'B', pasCtl: 'removed', cap: 'off' });
  }
  if (kind === 'link') Object.assign(w, { hv: 'live', earth: 'yes', supply: 'load', plug: 'ok', existingP: 'connected', aux: 'none', cur: 'ok', volt: 'ok', trip: 'none', pasCtl: 'connected', cap: 'off' });
  if (kind === 'none') Object.assign(w, { aux: 'none', cur: 'none', volt: 'none', trip: 'none', existingP: 'connected', pasCtl: 'connected' });
  newResidual();
  onWiringChange();
}

function onWiringChange(key) {
  const w = S.wiring;
  if (key === 'hv' || !S.residual) newResidual();
  if (w.supply === 'generator' && S.tester.src === 'a') say('発電機を使うときは、電源切換スイッチを「発電機」にします（停電検知を無効にし、波形の歪みを許容）。補助電源の P2 側を接地します。', 'warn');
  checkHazards();
  renderWiring(); renderSog(); render(); renderGuide();
}
function newResidual() {
  S.residual = S.wiring.hv === 'live' ? { mag: rnd(5, S.mode === 'training' ? 60 : 25), ang: rnd(-180, 180) } : { mag: 0, ang: 0 };
}

// ---- 手順ガイド ----
const GUIDE_ITEMS = {
  open: '① 試験の前に開閉器を開放',
  io: '動作電流値試験',
  vo: '動作電圧値試験',
  time: '動作時間試験（130％・400％）',
  inertia: '慣性特性試験',
  phase: '位相特性試験',
  link: '活線連動試験',
  restore: '試験後の復旧（開閉器の投入）',
};
let guideSel = 'open';

function renderGuide() {
  const d = def(), t = taps();
  const vset = voVolts(d, t.vo);
  const ph = d.test.phaseAngle();
  const vrangeFor = (v) => V_RANGES.find((r) => r >= v * 1.05) ?? 1000;
  const irangeFor = (i) => I_RANGES.find((r) => r >= i * 1.05) ?? 2.5;
  const vt = vset * 1.5;
  const it130 = t.io * 1.3, it400 = t.io * 4;
  const ioForVo = t.io * d.test.voTest.ioPct / 100;
  const lim130 = timeLimits(d, t.time, 130), lim400 = timeLimits(d, t.time, 400);
  const zone = d.phaseSwitch.find((p) => p.id === t.phase) ?? d.phaseSwitch[0];

  const target = el('div', { class: 'guide-target' }, [
    el('strong', {}, `いまの整定：Io ${t.io}A ／ Vo ${t.vo}％（${vset}V） ／ 動作時間 ${t.time}秒 ／ ${zone.label}`),
    el('table', {}, [
      el('tr', {}, [el('th', {}, '試験'), el('th', {}, '試験器に合わせる値'), el('th', {}, '管理値')]),
      el('tr', {}, [el('td', {}, '動作電流'), el('td', {}, `Vo ${vt.toFixed(0)}V（${vrangeFor(vt)}Vレンジ）・${d.test.phaseAngleText()}、電流を徐々に上げる（${irangeFor(t.io * 1.2)}Aレンジ）`), el('td', {}, `${(t.io * 0.9).toFixed(3)}～${(t.io * 1.1).toFixed(3)}A`)]),
      el('tr', {}, [el('td', {}, '動作電圧'), el('td', {}, `Io ${ioForVo.toFixed(2)}A（${d.test.voTest.ioPct}％）・位相は同上、電圧を徐々に上げる`), el('td', {}, `${(vset * (1 - d.tolerance.voT)).toFixed(0)}～${(vset * (1 + d.tolerance.voT)).toFixed(0)}V（T端子入力）`)]),
      el('tr', {}, [el('td', {}, '動作時間'), el('td', {}, `Vo ${vt.toFixed(0)}V、Io ${it130.toFixed(2)}A（130％）と ${it400.toFixed(2)}A（400％、${irangeFor(it400)}Aレンジ）`), el('td', {}, `130％：${lim130 ? lim130.map((x) => x.toFixed(2)).join('～') : '—'}秒／400％：${lim400 ? lim400.map((x) => x.toFixed(2)).join('～') : '—'}秒（単体）`)]),
      el('tr', {}, [el('td', {}, '慣性特性'), el('td', {}, `Vo ${vt.toFixed(0)}V、Io ${it400.toFixed(2)}A（400％）を 50ms`), el('td', {}, '動作しないこと')]),
      el('tr', {}, [el('td', {}, '位相特性'), el('td', {}, `Vo ${vt.toFixed(0)}V、Io ${d.test.phaseTest.ioA}A（2.5Aレンジ）`), el('td', {}, `遅れ${zone.lag[0]}～${zone.lag[1]}°、進み${zone.lead[0]}～${zone.lead[1]}°`)]),
    ]),
    el('small', {}, '※この表は Io・Vo の整定がいまの値のときの目安。JIS C 4609 は整定を最小にして試験する項目がある。メーカーの試験条件表に従う。'),
  ]);

  const steps = guideSteps(guideSel, { vt, it130, it400, ioForVo, vset, ph, d, t, vrangeFor, irangeFor });
  $('guide').replaceChildren(
    el('h3', {}, '試験値の目安'), target,
    el('h3', {}, '手順'),
    el('div', { class: 'sog-buttons' }, Object.entries(GUIDE_ITEMS).map(([k, v]) => el('button', { type: 'button', class: k === guideSel ? 'sel' : '', onclick: () => { guideSel = k; renderGuide(); } }, v))),
    el('ol', { class: 'guide-steps' }, steps.map((s) => el('li', {}, s))),
    el('h3', {}, '現場のコツ（RDF-2A 取扱説明書 4.3 Q&A から）'),
    el('div', { class: 'caution' }, 'PASの試験で、電圧と電流の極性を両方とも反転させて測ると、残留電圧のおおよその大きさが分かる（反転前後の動作値の差）。'),
    el('div', { class: 'caution' }, '活線連動試験では、設備の漏れ電流が試験電流に重なるため、動作値が低く出ることがある。'),
    el('div', { class: 'caution' }, '停電状態での連動試験（CB連動）は、トリップコードを開閉器の主回路接点の状態が分かる所にかけて、開閉器が開いた時刻を検出する（3.3.7）。'),
    el('h3', {}, `${d.maker}の注意事項`),
    ...d.cautions.map((c) => el('div', { class: 'caution' }, c)),
  );
}

function guideSteps(kind, p) {
  const { vt, it130, it400, ioForVo, ph, d, vrangeFor, irangeFor } = p;
  const prep = [
    '［準備］電源スイッチOFF、電圧・電流つまみを0、位相つまみを0°、補助電源出力OFFにする。',
    '［結線］「結線」タブで、既設P1・P2を外す → 補助電源 → 電流 → 電圧 → トリップの順につなぐ。',
    '電源スイッチをON。極性確認ランプが点くことを確認する（点かなければプラグを逆に）。',
    'Hzキーで出力周波数を確認（通常はPLL）。',
    '補助電源出力をON。SOG制御装置の電源表示灯が点くことを確認する。',
  ];
  const phaseStep = `設定キーを押して点灯させ、位相計を見ながら位相つまみを ${phaseText(ph)} に合わせる（${d.test.phaseAngleText()}）。`;
  switch (kind) {
    case 'open': return [
      '［いまの状態］受電中。開閉器は「入」、SOG制御装置は開閉器内蔵VTから制御電源を受けている（電源表示灯が点灯）。既設のP1・P2と、開閉器への制御線 Va・Vb・Vc はつないだまま。',
      '動作表示器が出ていないこと、整定タップの位置（協議した値）を確かめて記録する。',
      '構内の停電の段取りを済ませる（関係者への連絡、負荷の停止）。',
      `SOG制御装置の試験スイッチ（${d.panel.tests[0]} か ${d.panel.tests[1]}）を指先で確実に押す。トリップ出力で開閉器が開放し、構内が停電する。開閉器のトリップ回路（制御線・トリップコイル）が働くことの確認にもなる。`,
      '開閉器の表示が「切」になったことを地上から確かめる。動作表示器が出ていることも確かめてから、表示を復帰する。',
      '開閉器は試験が終わるまで投入しない（操作ハンドルの「切」側を引いてリセットしておく）。',
      '開閉器内蔵VTは主接点より負荷側（構内側）にあるので、開閉器が開くと制御装置の電源表示灯も消える。既設のP1・P2はVTとつながったままなので、補助電源を使う前に端子台から外し、1本ずつテープで絶縁する（外さないと内蔵VTが逆に昇圧され、構内の高圧側に約6,600Vが出る）。',
      '開閉器を開放させない単体試験なら Va・Vb・Vc も外す（自己診断表示灯が点滅するが異常ではない）。',
      'ここから「結線」タブで試験の結線をして、動作電流値試験から進める。',
    ];
    case 'io': return [...prep,
      '接点／電圧切換をトリップ接点に合わせる（警報接点なら「接点」）。動作確認スイッチを「接点確認」にする。',
      `電流レンジを ${irangeFor(p.t.io * 1.2)}A、電圧レンジを ${vrangeFor(vt)}V にする。`,
      `設定キーを点灯させ、電圧つまみで ${vt.toFixed(0)}V（整定の150％）に合わせる。`,
      phaseStep, '設定キーを押して消灯させる。',
      'START／STOPを押して出力を始める（ランプ点灯）。',
      '電流つまみを時計方向にゆっくり回し、ブザーが「ピー」と鳴ったときの電流計を読む＝動作電流値。',
      '（正確に取るには）一度ブザーが止まるまで電流を下げ、もう一度ゆっくり上げる。',
      '電流・電圧・位相つまみを0に戻し、START／STOPで停止。制御装置の動作表示を復帰する。'];
    case 'vo': return [...prep,
      '動作確認スイッチを「接点確認」にする。',
      `電圧レンジを整定電圧に合うレンジ（${vrangeFor(p.vset * 1.3)}V）、電流レンジを ${irangeFor(ioForVo)}A にする。`,
      `設定キーを点灯させ、電流つまみで ${ioForVo.toFixed(2)}A（${d.test.voTest.ioPct}％）に合わせる。`,
      phaseStep, '設定キーを押して消灯させる。',
      'START／STOPで出力を始め、電圧つまみをゆっくり上げる。ブザーが鳴ったときの電圧計を読む＝動作電圧値。',
      'つまみを0に戻して停止。動作表示を復帰する。'];
    case 'time': return [...prep,
      '動作確認スイッチを「トリップ」にする。MODEキーでカウンタをmsecにする。',
      `電圧レンジ ${vrangeFor(vt)}V、電流レンジ ${irangeFor(it130)}A にする。`,
      `設定キーを点灯させ、電圧 ${vt.toFixed(0)}V、電流 ${it130.toFixed(2)}A（130％）、位相 ${phaseText(ph)} に合わせる。`,
      '設定キーを消灯させ、START／STOPを押す。継電器が動作すると出力と計測が止まり「ピピッ」と鳴る。カウンタの値が動作時間。',
      '電流つまみを0に戻し、制御装置の動作表示を復帰する。',
      `電流レンジを ${irangeFor(it400)}A にし、設定キーで ${it400.toFixed(2)}A（400％）に合わせて同じように測る。`,
      'つまみを0に戻し、補助電源OFF、電源OFF、動作表示を復帰する。'];
    case 'inertia': return [...prep,
      '動作確認スイッチを「トリップ」にする。',
      '慣性キーを押して点灯させ、カウンタが「50」（ms）であることを確認する。',
      `電圧レンジ ${vrangeFor(vt)}V、電流レンジ ${irangeFor(it400)}A にする。`,
      `設定キーを点灯させ、電圧 ${vt.toFixed(0)}V、電流 ${it400.toFixed(2)}A（400％）、位相 ${phaseText(ph)} に合わせて消灯させる。`,
      'START／STOPを押す。50ms後に設定キーとSTARTのランプが消える。',
      '継電器が動作していないことを確認する（慣性キー点灯＝合格、点滅＝不合格）。',
      '慣性キーを押して消灯させ、つまみを0に戻す。'];
    case 'phase': return [...prep,
      '動作確認スイッチを「接点確認」にする。',
      `電圧レンジ ${vrangeFor(vt)}V、電流レンジ 2.5A にする。`,
      `設定キーを点灯させ、電圧 ${vt.toFixed(0)}V、電流 ${d.test.phaseTest.ioA}A に合わせる。位相つまみを反時計方向に回して LEAD 180° にする。`,
      '設定キーを消灯させ、START／STOPで出力を始める。',
      '位相つまみを時計方向（LAG方向）にゆっくり回し、ブザーが鳴った位相を読む＝進み側の動作位相角。',
      'START／STOPで停止。設定キーを点灯させ、位相つまみを LAG 180° に合わせる。動作表示を復帰し、設定キーを消灯。',
      'START／STOPで出力し、位相つまみを反時計方向（LEAD方向）にゆっくり回し、ブザーが鳴った位相を読む＝遅れ側の動作位相角。',
      'つまみを0に戻して停止。動作表示を復帰する。'];
    case 'link': return [
      '「結線」タブで「活線連動試験の結線にする」を参考に結線する（トリップコードと補助電源コードは使わない。制御電源は開閉器内蔵VTから）。',
      '試験器の電源は、開閉器の負荷側のコンセントから取る。負荷側の高圧進相コンデンサは切り離しておく。',
      '開閉器を投入し、電源切換スイッチを「商用電源」にする（停電検知を使うため）。',
      '電源ON。動作確認スイッチを「トリップ」、カウンタをmsecにする。',
      `設定キーで電圧 ${vt.toFixed(0)}V、電流 ${it130.toFixed(2)}A（130％）、位相 ${phaseText(ph)} に合わせて消灯。`,
      'START／STOPを押す。制御装置が動作して開閉器が開き、所内の停電でカウンタが止まる。この値が動作時間（開閉器と電圧減衰の時間を含む）。',
      d.linkMode === 'both' ? `管理値は、単体の管理値（下限・上限とも）に ${d.linkAdd} 秒を足した値。` : `管理値は、単体の管理値の上限に ${d.linkAdd} 秒を足した値。`,
      '動作表示を確かめて記録し、表示を復帰する。開閉器をリセット（操作ハンドル「切」側）・投入して、400％でも同じように測る。'];
    case 'restore': return [
      '試験器の出力を止め、電源スイッチを切る。試験器のコード（電流・電圧・補助電源・トリップ）を端子台から外す。',
      '外していた既設のP1・P2と、PAS制御線 Va・Vb・Vc を元どおりにつなぐ（ねじの締め付けを確認）。',
      '整定タップが協議した値に戻っていることを確かめる（試験で変えていたら戻す）。',
      '動作表示器が出ていたら、記録してから表示復帰スイッチで復帰する。表示が出たままでは投入しない。',
      '開閉器の操作ハンドルの「切」側を引いてリセットしてから、「入」側を引いて投入する。',
      '開閉器の表示が「入」になったこと、SOG制御装置の電源表示灯が点灯したこと（内蔵VTから制御電源が来た）を確かめる。',
      '自己診断表示灯が消えていることを確かめる。構内の受電を確認し、関係者に連絡する。'];
  }
  return [];
}

// ---- 記録 ----
function renderRecords() {
  const rows = S.records.map((r) => el('tr', {}, [
    el('td', {}, String(r.no)),
    el('td', {}, r.when),
    el('td', {}, r.item),
    el('td', {}, `${r.model} Io${r.taps.io}A Vo${r.taps.vo}% T${r.taps.time}s`),
    el('td', {}, r.cond),
    el('td', {}, r.meas),
    el('td', {}, r.limit),
    el('td', { class: r.judge }, { ok: '良', ng: '否', na: '—' }[r.judge] ?? '—'),
    el('td', {}, r.note ?? ''),
  ]));
  $('records').replaceChildren(...[
    S.records.length === 0 ? el('p', { class: 'hint' }, 'まだ記録がありません。継電器が動作すると、そのときの値をここに記録して管理値で判定します。') : null,
    el('table', { class: 'rec' }, [
      el('tr', {}, ['No', '時刻', '試験項目', '整定', '試験器の出力', '測定値', '管理値', '判定', '備考'].map((h) => el('th', {}, h))),
      ...rows,
    ]),
  ].filter(Boolean));
}

function renderAnswer() {
  const uv = unitValues(), u = S.relay.unit, d = def(), t = taps();
  const box = $('answer');
  box.hidden = false;
  box.replaceChildren(
    el('strong', {}, 'この個体の実際の値（いまの整定で）'),
    el('ul', {}, [
      el('li', {}, `動作電流値：${uv.ipk.toFixed(3)} A（整定 ${t.io}A）`),
      el('li', {}, `動作電圧値：${uv.vpk.toFixed(1)} V（整定 ${voVolts(d, t.vo)}V）`),
      el('li', {}, `動作位相：遅れ ${uv.lag.toFixed(0)}° ～ 進み ${uv.lead.toFixed(0)}°`),
      el('li', {}, `動作時間：130％で約 ${(operateTime(1.3) * 1000).toFixed(0)} ms、400％で約 ${(operateTime(4) * 1000).toFixed(0)} ms`),
      el('li', {}, `仕込んだ不良：${DEFECTS[u.defect]}`),
      !uv.hzOk ? el('li', {}, '※出力周波数が制御電源の周波数と違うため、動作値に誤差が出ています。') : null,
      S.wiring.hv === 'live' ? el('li', {}, `※活線のため残留電圧 約${S.residual.mag.toFixed(0)}V が重なっています。`) : null,
    ]),
  );
}

function exportCsv() {
  const head = ['No', '時刻', '試験項目', '機種', 'Io整定A', 'Vo整定%', '時間整定s', '出力電流A', '出力電圧V', '位相deg(進み+)', '測定値', '管理値', '判定', '備考'];
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const lines = [head.map(q).join(',')].concat(S.records.map((r) => [r.no, r.when, r.item, r.model, r.taps.io, r.taps.vo, r.taps.time, fmt(r.I, 3), fmt(r.V, 1), fmt(r.P, 0), r.meas, r.limit, { ok: '良', ng: '否' }[r.judge] ?? '', r.note].map(q).join(',')));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `dgr-test-${Date.now()}.csv` });
  document.body.append(a); a.click(); a.remove();
}

function showModal(title, html) {
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = html; // 中身はこのファイル内の固定文だけ
  $('modal').hidden = false;
}

// -------------------------------------------------------------
// 起動
// -------------------------------------------------------------
function resetUnit() {
  document.body.classList.toggle('relay-other', S.relayId !== 'es-dgcl-r3');
  S.relay = makeUnit();
  S.pas = { closed: true, needReset: false, openAt: null };
  newResidual();
  renderSog(); renderGuide(); renderWiring(); render();
  $('answer').hidden = true;
}

function init() {
  // 音：スマホ・iPad は画面に触れたあとでないと鳴らせないので、最初のタッチで準備する
  document.addEventListener('pointerdown', () => ac(), { capture: true });
  const rs = $('relay-select');
  for (const [id, d] of Object.entries(RELAYS)) rs.append(el('option', { value: id }, `${d.maker} ${d.model}`));
  rs.value = S.relayId;
  rs.addEventListener('change', () => { S.relayId = rs.value; S.relay = null; resetUnit(); say(`被試験器を ${def().title} にしました。`); });
  $('mode-select').addEventListener('change', (e) => { S.mode = e.target.value; resetUnit(); say(S.mode === 'training' ? '訓練モード：個体のばらつきが大きく、不良が入っていることがあります。' : '練習モード：ほぼ規定どおりの個体です。'); });
  $('new-unit').addEventListener('click', () => { resetUnit(); say('新しい個体に替えました。'); });
  $('assist').addEventListener('change', (e) => { S.assist = e.target.checked; render(); });

  $('k-vrange').addEventListener('click', () => press('vrange'));
  $('k-irange').addEventListener('click', () => press('irange'));
  // 3D の下のレンジボタン：選んだレンジになるまで、レンジキーを押したのと同じにする
  const rangeBtns = (host, list, key, unit) => list.slice().reverse().forEach((r) => {
    const b = el('button', { type: 'button', 'data-r': r }, `${r}${unit}`);
    b.addEventListener('click', () => {
      for (let k = 0; k < list.length; k++) {
        const now = list[key === 'vrange' ? S.tester.vRange : S.tester.iRange];
        if (now === r) break;
        press(key);
        if (list[key === 'vrange' ? S.tester.vRange : S.tester.iRange] === now) break;   // 押せなかった（電源・出力中）
      }
      render();
    });
    host.appendChild(b);
  });
  if ($('sr-v')) { rangeBtns($('sr-v'), V_RANGES, 'vrange', 'V'); rangeBtns($('sr-i'), I_RANGES, 'irange', 'A'); }
  $('k-set').addEventListener('click', () => press('set'));
  $('k-inertia').addEventListener('click', () => press('inertia'));
  $('k-start').addEventListener('click', () => press('start'));
  $('k-hz').addEventListener('click', () => press('hz'));
  $('k-left').addEventListener('click', () => press('left'));
  $('k-up').addEventListener('click', () => press('up'));
  $('k-mode').addEventListener('click', () => press('mode'));
  $('sw-power').addEventListener('click', () => toggle('power'));
  $('sw-src').addEventListener('click', () => toggle('src'));
  $('sw-aux').addEventListener('click', () => toggle('aux'));
  $('sw-contact').addEventListener('click', () => toggle('contact'));
  $('sw-check').addEventListener('click', () => toggle('check'));
  setupKnob('kn-v', 'v', 0, 1);
  setupKnob('kn-i', 'i', 0, 1);
  setupKnob('kn-p', 'p', -1, 1);
  setupFine();

  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tab-body').forEach((x) => x.classList.toggle('active', x.id === 'tab-' + b.dataset.tab));
    if (b.dataset.tab === 'sog') renderSog();
  }));
  $('rec-clear').addEventListener('click', () => { S.records = []; renderRecords(); });
  $('rec-csv').addEventListener('click', exportCsv);
  $('rec-print').addEventListener('click', () => window.print());
  $('rec-answer').addEventListener('click', renderAnswer);
  $('modal-close').addEventListener('click', () => { $('modal').hidden = true; });

  resetUnit();
  renderRecords();
  if (ROLE === 'relay') {
    document.body.classList.add('role-relay');
    $('tab-sog').prepend($('message'));   // 試験器の欄は隠すので、メッセージは継電器の画面の上に出す
    say('試験器（iPad）とつないでいます…');
    return;   // 計算のループは動かさない
  }
  say('いまは受電中（運用中）の状態です。試験の前に、SOG制御装置の試験スイッチ（DGR か SO）を押して開閉器を開放します（手順ガイド ①）。');

  let lastSog = 0, lastSogKey = '';
  let simT = performance.now() / 1000;
  const loop = () => {
    const now = performance.now() / 1000;
    // 2ms 刻みで進める。画面の書き換えが遅くても（3D 表示の重いパソコンなど）、短い接点の閉路を見逃さない
    if (now - simT > 3) simT = now - 3;   // 3秒より長く止まっていた（タブを隠したなど）ときは追いかけない
    while (simT < now) { simT = Math.min(now, simT + 0.002); step(simT); }
    renderLcd();
    if (S.tester.running || S.tester.set) render();
    else if (!document.hidden && $('m-v')?.offsetParent) drawMeters();   // 針が止まるまで動かす
    if (now - lastSog > 0.1) {
      lastSog = now;
      const k = sogKey();
      if (k !== lastSogKey && $('tab-sog').classList.contains('active')) { lastSogKey = k; renderSog(); }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

/** メーターの表示値（2D・3D 共通） */
function meterValues() {
  const T = S.tester, on = testerOn();
  const shown = on && (T.set || outputActive());
  return { V: shown ? setV() : 0, I: shown ? setI() : 0, P: shown ? setP() : 0, vFull: vRange(), iFull: iRange(), on };
}
/** つまみを動かす（3D 表示から使う） */
function setKnob(key, val) {
  const lim = key === 'p' ? [-1, 1] : [0, 1];
  S.tester[key] = clamp(val, lim[0], lim[1]);
  S.tester.lastKnob = key;
  if (outputActive()) S.tester.runKnob = key;
  noteSetting();
  checkHazards();
  render();
}
function nudge(key, dir) { setKnob(key, S.tester[key] + dir * (key === 'p' ? 2 / 380 : 1 / 500)); }
/** SOG制御装置の整定・操作（3D 表示から使う） */
function sogCycle(key) {
  localSfx(key === 'phase' ? 'sogSwitch' : 'tap');
  if (remoteAct('sogCycle', key)) return;
  const d = def(), t = taps();
  const list = { io: d.ioTaps, vo: d.voTaps, time: d.timeTaps, phase: d.phaseSwitch.map((p) => p.id) }[key];
  if (!list || list.length < 2) return;
  t[key] = list[(list.indexOf(t[key]) + 1) % list.length];
  S.relay.pending = null;
  say(`整定を変えました：${{ io: '動作電流', vo: '動作電圧', time: '動作時間', phase: '動作位相' }[key]} → ${key === 'phase' ? d.phaseSwitch.find((p) => p.id === t[key]).label : t[key]}`);
  renderSog(); renderGuide();
}
function sogResetFlags(which) {
  localSfx('sogSwitch');
  if (remoteAct('sogResetFlags', which)) return;
  if (S.relay.unit.defect === 'no_reset' && S.relay.flags.gr && (!which || which === 'gr')) {
    if (which !== 'gr') S.relay.flags.so = false;
    say('復帰ボタンを押しましたが、DGR の動作表示器が戻りません。', 'warn'); renderSog(); return;
  }
  if (!which || which === 'gr') S.relay.flags.gr = false;
  if (!which || which === 'so') S.relay.flags.so = false;
  say(`${which === 'gr' ? 'DGR ' : which === 'so' ? 'SO ' : ''}動作表示器を復帰しました。`); renderSog();
}
function sogLamps() {
  if (ROLE === 'relay') return REMOTE?.lamps ?? { power: false, diag: false };
  const powered = sogPowered();
  const diagReady = powered && S.sogOnAt !== null && NOW - S.sogOnAt >= 10;
  return { power: powered, diag: diagReady && S.wiring.pasCtl === 'removed' ? 'blink' : false };
}

function sogSetTap(key, v) {
  if (remoteAct('sogSetTap', key, v)) return;
  const d = def();
  const list = { io: d.ioTaps, vo: d.voTaps, time: d.timeTaps, phase: d.phaseSwitch.map((p) => p.id) }[key];
  if (!list || !list.includes(v)) return;
  taps()[key] = v; S.relay.pending = null;
  renderSog(); renderGuide();
}
/** 操作ひもを引く（右＝「入」、左＝「切」。取扱説明書 p.22） */
function pasRope(which) {
  if (remoteAct('pasRope', which)) return;
  const P = S.pas;
  if (which === 'close') {
    if (P.closed) { say('開閉器はもう「入」です。'); return; }
    if (P.needReset) { say('「入」のひもを引いても入りません。トリップしたあとは、先に「切」のひもを最後まで引いてリセットします（指針は「切」、ハンドルは「入」の位置のまま）。', 'warn'); return; }
    pasOp('close');
  } else {
    if (P.closed) pasOp('open');
    else if (P.needReset) pasOp('reset');
    else say('開閉器はもう「切」です（リセット済み）。');
  }
}
function pasOp(op) {
  if (remoteAct('pasOp', op)) return;
  const P = S.pas;
  if (op === 'reset' && !P.closed && P.needReset) { P.needReset = false; say('操作ハンドルの「切」側を引いてリセットしました。'); }
  if (op === 'close' && !P.closed && !P.needReset) {
    const f = S.relay.flags;
    if (f.gr || f.so) {
      // 現場の手順：動作表示の確認・記録 → 表示復帰 → ハンドル「切」側でリセット → 投入
      say(`まだ投入できません。${f.gr && f.so ? 'DGR と SO' : f.gr ? 'DGR' : 'SO'} の動作表示器が出たままです。動作表示を確かめて記録し、表示復帰スイッチで復帰してから投入します。`, 'warn');
      renderSog(); render();
      return;
    }
    P.closed = true;
    say('開閉器を投入しました。');
    // 地絡・過電流の条件が残ったまま投入すると、制御装置が再び動作して開閉器が開く
    if (sogPowered() && relayCondition(relayInputs())) {
      S.relay.latched = false; S.relay.pending = null;
      say('開閉器を投入しましたが、制御装置が動作する条件（試験電流・電圧）が残っています。再び動作して開放します。', 'warn');
    }
  }
  if (op === 'open' && P.closed) { P.closed = false; P.needReset = false; say('開閉器を手動で開放しました。'); }
  pasSound();
  renderSog(); render();
}

// ---- 2台で使う（link.js から使う） ----
/** 試験器側：継電器側（スマホ）へ送る状態 */
function sogSnapshot() {
  const m = $('message');
  return {
    relayId: S.relayId, taps: { ...taps() }, flags: { ...S.relay.flags },
    pas: { closed: S.pas.closed, needReset: S.pas.needReset },
    wiring: { ...S.wiring }, term: S.term, lamps: sogLamps(), lampStates: sogLampStates(),
    msg: m.textContent, msgCls: m.className,
  };
}
/** 試験器側：継電器側から届いた操作を実行する */
const REMOTE_ACTS = { sogTest, sogCycle, sogResetFlags, sogSetTap, pasOp, pasRope };
let fromRemote = false;
function applyRemote(msg) {
  const f = REMOTE_ACTS[msg?.act];
  if (!f) return;
  fromRemote = true;
  try { f(...(msg.args ?? [])); } finally { fromRemote = false; }
}
/** 押した端末だけで鳴らす（もう1台から届いた操作では鳴らさない） */
function localSfx(name) { if (!fromRemote) sfx(name); }
/** 継電器側：届いた状態を画面に反映する */
function applySnapshot(snap) {
  const changedRelay = snap.relayId !== S.relayId;
  REMOTE = snap;
  if (changedRelay) {
    S.relayId = snap.relayId;
    S.relay = makeUnit();
    document.body.classList.toggle('relay-other', S.relayId !== 'es-dgcl-r3');
  }
  Object.assign(S.relay.taps, snap.taps);
  Object.assign(S.relay.flags, snap.flags);
  Object.assign(S.pas, snap.pas);
  Object.assign(S.wiring, snap.wiring);
  S.term = snap.term ?? null;
  const m = $('message');
  if (m.textContent !== snap.msg) { m.textContent = snap.msg; m.className = snap.msgCls; }
  pasSound();
  relaySound();
  renderSog();
}

// ---- 端子台の見た目（3D・練習モード・継電器側の画面で共通） ----
/** 既設の線の色（端子の色札に合わせる。P1 は黒、P2 は白：SOG 取扱説明書 p.30） */
const TERM_WIRE = { Z1: '#d32f2f', Z2: '#222222', Y1: '#ef7d1a', T: '#9a9a9a', P1: '#222222', P2: '#f4f4f4', Va: '#f2d000', Vb: '#2b63d0', Vc: '#2e9e44', Kt: '#8a4b20', Lt: '#f4f4f4' };
/** 試験器のコードのクリップ：結線の選び方ごとに、どの端子に何色を挟むか */
const CLIP_MAP = {
  aux: { ok: [['P1', '#d32f2f', '補助電源 赤'], ['P2', '#222222', '補助電源 黒']], rev: [['P2', '#d32f2f', '補助電源 赤'], ['P1', '#222222', '補助電源 黒']] },
  volt: { ok: [['T', '#d32f2f', '電圧 赤（Vo）'], ['Z2', '#222222', '電圧 黒（E）']], rev: [['Z2', '#d32f2f', '電圧 赤（Vo）'], ['T', '#222222', '電圧 黒（E）']],
    float: [['T', '#d32f2f', '電圧 赤（Vo）']], y1: [['Y1', '#d32f2f', '電圧 赤（Vo）'], ['Z2', '#222222', '電圧 黒（E）']] },
  cur: { ok: [['Kt', '#2b63d0', '電流 青（kt）'], ['Lt', '#222222', '電流 黒（lt）']], rev: [['Lt', '#2b63d0', '電流 青（kt）'], ['Kt', '#222222', '電流 黒（lt）']] },
  trip: { B: [['Bc', '#f2c200', 'トリップ 黄'], ['B1', '#f2c200', 'トリップ 黄']], V: [['Va', '#f2c200', 'トリップ 黄'], ['Vc', '#f2c200', 'トリップ 黄']] },
};
/** いまの端子台：外してある線・テープを巻いた線・挟んであるクリップ */
function terminalView() {
  const w = S.wiring, off = new Set(), tape = new Set(), clips = [];
  if (S.term) { S.term.off.forEach((t) => off.add(t)); S.term.tape.forEach((t) => tape.add(t)); }
  else if (w.existingP === 'removed') ['P1', 'P2'].forEach((t) => { off.add(t); tape.add(t); });
  if (w.pasCtl === 'removed') ['Va', 'Vb', 'Vc'].forEach((t) => { off.add(t); tape.add(t); });
  for (const [k, m] of Object.entries(CLIP_MAP)) for (const [t, col, tag] of (m[w[k]] ?? [])) clips.push({ t, col, tag });
  if (S.term) for (const [t, c] of Object.entries(S.term.clips)) if (!clips.some((x) => x.t === t)) clips.push({ t, col: c.col, tag: c.tag });
  return { wires: TERM_WIRE, off: [...off], tape: [...tape], clips };
}

/** 練習モード（lesson.js）用：いまの整定で試験器に合わせる値 */
function testTargets() {
  const d = def(), t = taps();
  const vset = voVolts(d, t.vo), vt = vset * 1.5;
  const ph = d.test.phaseAngle();
  return {
    vset, vt, io: t.io, ph, phText: phaseText(ph), angleText: d.test.phaseAngleText(),
    vRange: V_RANGES.find((r) => r >= vt * 1.05) ?? 1000,
    iRange: I_RANGES.find((r) => r >= t.io * 1.2 * 1.05) ?? 2.5,
    iRange130: I_RANGES.find((r) => r >= t.io * 1.3 * 1.05) ?? 2.5,
    ioLo: t.io * 0.9, ioHi: t.io * 1.1,
  };
}
/** 練習モード用：結線をまとめて変える（危ない組み合わせの警告も出る） */
function setWiring(patch) { Object.assign(S.wiring, patch); onWiringChange(); }

// 3D 表示・テスト用
window.SIM = { terminalView, testTargets, setWiring, vRange, iRange, phaseText, setV, setI, setP, S, press, toggle, presetWiring, unitValues, operateTime, step, def, taps, render, renderSog, say,
  meterValues, makeNeedle, setKnob, nudge, sogTest, sogCycle, sogResetFlags, sogSetTap, pasOp, pasRope, sfx, sogLamps, sogPowered, testerOn, KNOB_ANGLE,
  ROLE, EMBED, sogSnapshot, applyRemote, applySnapshot, setSend: (f) => { SEND = f; } };

init();
