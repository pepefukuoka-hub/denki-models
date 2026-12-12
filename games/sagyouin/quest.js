// かんたん試験：DGR（SOG制御装置）の年次点検を、作業員さんを動かしながら流れで練習する
//
// 停電 → 安全措置 → 試験（動作電流値・動作時間）→ 復旧 の順に、黄色い矢印の場所へ行って作業する。
// 数値は simulators/rdf-2a/relays.js の エナジーサポート DGCL-R3-J（整定 Io 0.2A・Vo 5％・0.2秒）に合わせた。
// 練習用の簡略版。実際の作業は、各社の手順書・取扱説明書に従うこと。

import * as THREE from 'three';

const SET = { io: 0.2, vo: 190, time: 0.2 };          // 整定（Io[A]、Vo[V]、時間[s]）
const IO_TOL = 0.10;                                  // 動作電流値 ±10％
const TIME_LIM = { 130: [0.1, 0.3], 400: [0.1, 0.2] }; // 動作時間の管理値（整定0.2秒のとき）

/**
 * @param {object} api main.js から渡す操作
 *   scene, getPlayer(), hold(place), release(), toast(msg), allBanzai(), selectWorker(i), places{CUB,POLE,TABLE,CTRL}
 */
export function createQuest(api) {
  const card = document.getElementById('quest');
  let active = false;
  let step = 0;
  let atWork = false;       // その場所で作業中（カードに操作ボタンが出ている）
  let unit = null;          // 今回の継電器の個体差
  let rec = {};             // 記録

  // ---- 行き先の目印（黄色い矢印） ----
  const marker = new THREE.Group();
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 16), new THREE.MeshBasicMaterial({ color: 0xffb300 }));
  arrow.rotation.x = Math.PI;
  marker.add(arrow);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 32), new THREE.MeshBasicMaterial({ color: 0xffb300, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  marker.visible = false;
  api.scene.add(marker, ring);
  ring.visible = false;

  // ---- 音 ----
  let ac = null;
  function beep(freq = 880, dur = 0.12, type = 'square', vol = 0.08) {
    try {
      ac = ac || new AudioContext();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = freq; g.gain.value = vol;
      o.connect(g).connect(ac.destination);
      o.start(); o.stop(ac.currentTime + dur);
    } catch { /* 音が出なくても続ける */ }
  }

  // ---- 手順 ----
  // at：作業する場所（null は場所なし）、go：移動中に出す説明、todo：着いてから押すボタンの並び（順番どおり）
  const STEPS = [
    {
      at: null, title: 'はじめに',
      html: () => `これから、DGR（方向性SOG制御装置）の年次点検を<b>かんたんな流れ</b>で練習します。<br>
        被試験器：エナジーサポート DGCL-R3-J（整定 Io ${SET.io}A・Vo 5％＝${SET.vo}V・時間 ${SET.time}秒）<br>
        黄色い矢印の場所へ行って、作業ボタン（パソコンは <kbd>E</kbd>）を押してください。`,
    },
    {
      at: 'CUB', title: '主遮断器を切る',
      go: 'キュービクルへ行きます。まず負荷側の主遮断器（VCB）を切ってから、PASを開きます。',
      todo: ['VCBを「切」にする'],
      done: 'VCB 切。負荷電流を切ってから PAS を開く順番です。',
    },
    {
      at: 'POLE', title: 'PASを開いて、札を下げる',
      go: '電柱のPASへ。操作ひもで開きます。',
      todo: ['操作ひもを引いて PAS を「切」', '「操作禁止」の札を下げる'],
      done: 'PAS 切、表示器は「切（緑）」。開いた開閉器には、通電禁止の表示をします。',
      law: '労働安全衛生規則 第339条第1項第1号（開路した開閉器への施錠・通電禁止の表示）',
    },
    {
      at: 'CUB', title: '停電の確認と短絡接地',
      go: 'キュービクルへ戻って、停電作業の安全措置をします。',
      todo: ['検電器で無電圧を確認', '残留電荷を放電', '短絡接地器具を取り付け'],
      shuffle: true,
      done: '検電 → 放電 → 短絡接地。これで高圧側に触れても安全な状態です。',
      law: '労働安全衛生規則 第339条第1項第2号・第3号（残留電荷の放電、検電、短絡接地）',
    },
    {
      at: 'CTRL', title: '試験器をつなぐ',
      go: '電柱の下の制御装置（DGCL-R3-J）へ。試験器のコードをつなぎます。',
      todo: ['制御装置の試験端子に、試験器のコードをつなぐ'],
      done: '結線OK。試験器の電源は、つないでから入れます。',
    },
    {
      at: 'TABLE', title: '試験器の電源を入れる',
      go: '作業台の試験器（RDF-2A）へ。',
      todo: ['試験器の電源を入れる'],
      done: '電源 ON。電圧・電流の調整つまみが 0 になっていることも確認しておきます。',
    },
    { at: 'TABLE', title: '動作電流値試験', ui: 'io' },
    { at: 'TABLE', title: '動作時間試験', ui: 'time' },
    {
      at: 'TABLE', title: '試験器の電源を切る',
      go: '',
      todo: ['試験器の電源を切る'],
      done: '電源 OFF。外すのは電源を切ってから。',
    },
    {
      at: 'CTRL', title: 'コードを外して、表示を戻す',
      go: '制御装置へ。',
      todo: ['試験器のコードを外す', '制御装置の動作表示を復帰'],
      done: '表示を戻し忘れると、次に本当に動いたときに分からなくなります。',
    },
    {
      at: 'CUB', title: '短絡接地を外す',
      go: 'キュービクルへ。送電の前に、必ず接地を外します。',
      todo: ['短絡接地器具を外す', '中に人・工具が残っていないか確認'],
      done: '接地の外し忘れは、送電したとたんに短絡事故です。人と工具の確認も忘れずに。',
      law: '労働安全衛生規則 第339条第2項（通電する前に、感電の危険がないことと、短絡接地器具を外したことを確認）',
    },
    {
      at: 'POLE', title: 'PASを入れる',
      go: '電柱のPASへ。',
      todo: ['「操作禁止」の札を外す', '操作ひもを引いて PAS を「入」'],
      done: 'PAS 入、表示器は「入（赤）」。',
    },
    {
      at: 'CUB', title: '主遮断器を入れる（送電）',
      go: 'キュービクルへ。最後に VCB を入れて送電します。',
      todo: ['VCBを「入」にする'],
      done: '送電完了！',
    },
    { at: null, title: '記録と判定', ui: 'result' },
  ];

  // ---- 個体（毎回少し違う） ----
  function newUnit() {
    const r = (a, b) => a + Math.random() * (b - a);
    const bad = Math.random() < 0.12;   // たまに管理値を外れる個体
    unit = {
      pick: +(SET.io * r(0.95, 1.06)).toFixed(3),
      t130: bad ? +r(0.32, 0.38).toFixed(3) : +r(0.15, 0.26).toFixed(3),
      t400: +r(0.11, 0.17).toFixed(3),
    };
  }

  // ---- 画面 ----
  function render() {
    const s = STEPS[step];
    const n = `${step}/${STEPS.length - 1}`;
    let body = '';
    if (s.ui === 'io' && atWork) body = ioUi();
    else if (s.ui === 'time' && atWork) body = timeUi();
    else if (s.ui === 'result') body = resultUi();
    else if (s.html) body = `<p>${s.html()}</p><div class="qa"><button data-act="start">はじめる</button></div>`;
    else if (!atWork) body = `<p>${s.go || ''}</p><p class="qgo">➡ 黄色い矢印の場所へ行って、作業ボタンを押してください</p>`;
    else body = todoUi(s);
    card.innerHTML = `<div class="qh"><span>📋 かんたん試験 ${step ? n : ''}</span><b>${s.title}</b><button data-act="quit" title="やめる">✕</button></div>${body}`;
    card.hidden = false;
    if (s.ui === 'io' && atWork) bindIo();
    if (s.ui === 'time' && atWork) bindTime();
  }

  function todoUi(s) {
    if (!s._order) {
      s._order = s.todo.map((t, i) => ({ t, i }));
      if (s.shuffle) s._order.sort(() => Math.random() - 0.5);
      s._next = 0;
    }
    const btns = s._order.map(({ t, i }) => `<button data-todo="${i}" ${i < s._next ? 'disabled class="ok"' : ''}>${i < s._next ? '✔ ' : ''}${t}</button>`).join('');
    const doneMsg = s._next >= s.todo.length
      ? `<p class="qok">✅ ${s.done}</p>${s.law ? `<p class="qlaw">根拠：${s.law}</p>` : ''}<div class="qa"><button data-act="next">つぎへ ▶</button></div>` : '';
    return `<p>${s.shuffle && s._next === 0 ? '正しい順番で押してください。' : '順番に押してください。'}</p><div class="qt">${btns}</div>${doneMsg}`;
  }

  // 動作電流値試験：Vo を 150％ にして、Io をゆっくり上げ、動作した値を読む
  let io = { i: 0, op: false, timer: 0 };
  function ioUi() {
    const lim = [SET.io * (1 - IO_TOL), SET.io * (1 + IO_TOL)];
    return `<p>Vo を整定の150％（${Math.round(SET.vo * 1.5)}V）にして、Io を <b>ゆっくり</b> 上げます。継電器が動作（ランプ点灯）したときの電流を記録します。管理値 ${lim[0].toFixed(2)}〜${lim[1].toFixed(2)}A（整定 ±10％）</p>
      <div class="qmeter"><div>Vo <b>${Math.round(SET.vo * 1.5)}</b> V</div><div>Io <b id="qIo">${io.i.toFixed(3)}</b> A</div><div class="lamp ${io.op ? 'on' : ''}" id="qLamp">動作</div></div>
      <div class="qa"><button data-io="-0.01">▼ 0.01</button><button data-io="0.002" class="hold">▲ ゆっくり上げる（押し続け）</button><button data-io="0.01">▲ 0.01</button></div>
      <div class="qa"><button data-act="reset">0 に戻す</button><button data-act="recIo" ${io.op ? '' : 'disabled'}>この値を記録</button></div>
      ${rec.io != null ? `<p class="qok">記録：${rec.io.toFixed(3)} A → <b>${judgeIo(rec.io) ? '良' : '否'}</b></p><div class="qa"><button data-act="next">つぎへ ▶</button></div>` : ''}`;
  }
  const judgeIo = (v) => v >= SET.io * (1 - IO_TOL) - 1e-9 && v <= SET.io * (1 + IO_TOL) + 1e-9;
  function setIo(v) {
    io.i = Math.max(0, Math.min(0.5, +v.toFixed(3)));
    const was = io.op;
    io.op = io.i >= unit.pick;
    if (io.op && !was) { beep(1200, 0.25); io.at = io.i; }
    const e = document.getElementById('qIo'); if (e) e.textContent = io.i.toFixed(3);
    const l = document.getElementById('qLamp'); if (l) l.classList.toggle('on', io.op);
    const b = card.querySelector('[data-act="recIo"]'); if (b) b.disabled = !io.op;
  }
  function bindIo() {
    card.querySelectorAll('[data-io]').forEach((b) => {
      const d = +b.dataset.io;
      if (b.classList.contains('hold')) {
        const stop = () => clearInterval(io.timer);
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); stop(); io.timer = setInterval(() => setIo(io.i + d), 120); });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stop));
      } else b.addEventListener('click', () => setIo(io.i + d));
    });
  }

  // 動作時間試験：Io 130％・400％ を入れて START、動作までの時間を読む
  let tm = { running: false, show: null, pct: 130 };
  function timeUi() {
    const row = (p) => {
      const v = rec['t' + p];
      const [a, b] = TIME_LIM[p];
      return `<tr><td>${p}％（${(SET.io * p / 100).toFixed(2)}A）</td><td>${a}〜${b} 秒</td><td>${v != null ? v.toFixed(3) + ' 秒' : '—'}</td><td>${v != null ? `<b>${judgeT(p, v) ? '良' : '否'}</b>` : ''}</td></tr>`;
    };
    const both = rec.t130 != null && rec.t400 != null;
    return `<p>Vo 150％（${Math.round(SET.vo * 1.5)}V）のまま、Io を整定の130％と400％にして START。継電器が動作するまでの時間をカウンタで読みます。</p>
      <div class="qmeter"><div>カウンタ <b id="qT">${tm.show == null ? '0.000' : tm.show.toFixed(3)}</b> 秒</div><div class="lamp ${tm.show != null && !tm.running ? 'on' : ''}" id="qLamp2">動作</div></div>
      <div class="qa"><button data-t="130" ${tm.running ? 'disabled' : ''}>130％ で START</button><button data-t="400" ${tm.running ? 'disabled' : ''}>400％ で START</button></div>
      <table class="qtab"><tr><th>電流</th><th>管理値</th><th>測定</th><th>判定</th></tr>${row(130)}${row(400)}</table>
      ${both ? '<div class="qa"><button data-act="next">つぎへ ▶</button></div>' : ''}`;
  }
  const judgeT = (p, v) => v >= TIME_LIM[p][0] && v <= TIME_LIM[p][1];
  function bindTime() {
    card.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
      const p = +b.dataset.t;
      const target = p === 130 ? unit.t130 : unit.t400;
      tm.running = true; tm.show = 0; render();
      beep(660, 0.05);
      const t0 = performance.now();
      const slow = 4; // 見やすいように、表示はゆっくり進める（実際の時間の4倍かけて数える）
      const tick = () => {
        const t = (performance.now() - t0) / 1000 / slow;
        if (t >= target) {
          tm.running = false; tm.show = target; rec['t' + p] = target;
          beep(1200, 0.3); render();
          return;
        }
        tm.show = t;
        const e = document.getElementById('qT'); if (e) e.textContent = t.toFixed(3);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }));
  }

  function resultUi() {
    const items = [
      ['動作電流値', `${rec.io.toFixed(3)} A`, `${(SET.io * 0.9).toFixed(2)}〜${(SET.io * 1.1).toFixed(2)} A`, judgeIo(rec.io)],
      ['動作時間 130％', `${rec.t130.toFixed(3)} 秒`, `${TIME_LIM[130].join('〜')} 秒`, judgeT(130, rec.t130)],
      ['動作時間 400％', `${rec.t400.toFixed(3)} 秒`, `${TIME_LIM[400].join('〜')} 秒`, judgeT(400, rec.t400)],
    ];
    const allOk = items.every((x) => x[3]);
    return `<table class="qtab"><tr><th>項目</th><th>測定</th><th>管理値</th><th>判定</th></tr>${items.map((x) => `<tr><td>${x[0]}</td><td>${x[1]}</td><td>${x[2]}</td><td><b class="${x[3] ? '' : 'ng'}">${x[3] ? '良' : '否'}</b></td></tr>`).join('')}</table>
      <p>${allOk ? '🎉 すべて良。おつかれさまでした！' : '⚠ 否があります。設置者に報告して、制御装置の交換などを相談します（もう一度試験して再現するかも確認）。'}</p>
      <p class="qlaw">位相特性や連動試験もやるときは、DGR試験シミュレータ（作業台の黄色い丸）で練習できます。</p>
      <div class="qa"><button data-act="again">もう一回</button><button data-act="quit">おわる</button></div>`;
  }

  // ---- 進行 ----
  function placeOf(s) { return s.at ? api.places[s.at] : null; }
  function updateMarker() {
    const p = placeOf(STEPS[step]);
    marker.visible = ring.visible = !!p && !atWork;
    if (p) {
      marker.position.set(p.stand.x, 2.2, p.stand.z);
      ring.position.set(p.stand.x, 0.03, p.stand.z);
    }
  }
  function goStep(i) {
    step = i; atWork = false;
    const s = STEPS[step];
    if (s.todo) { s._order = null; }
    api.release();
    updateMarker();
    render();
    if (s.ui === 'result') { api.allBanzai(); beep(880, 0.15, 'sine'); setTimeout(() => beep(1320, 0.3, 'sine'), 180); }
  }
  function arrive() {
    const s = STEPS[step];
    atWork = true;
    api.hold(placeOf(s));
    updateMarker();
    if (s.ui === 'io') { io = { i: 0, op: false, timer: 0 }; }
    if (s.ui === 'time') { tm = { running: false, show: null }; }
    render();
  }

  card.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'start') {
      if (api.getPlayer().def.hat !== 'helmet') {
        api.selectWorker(0);
        api.toast('高圧の作業なので、保安帽（ヘルメット）の人に交代しました');
      }
      goStep(1);
    }
    if (act === 'next') goStep(step + 1);
    if (act === 'quit') stop();
    if (act === 'again') start();
    if (act === 'reset') setIo(0);
    if (act === 'recIo') { rec.io = io.i; beep(990, 0.08); render(); }
    if (b.dataset.todo != null) {
      const s = STEPS[step];
      const i = +b.dataset.todo;
      if (i === s._next) {
        s._next++;
        beep(990, 0.07, 'sine');
        render();
      } else {
        beep(200, 0.2, 'sawtooth');
        api.toast(`順番がちがいます。先に「${s.todo[s._next]}」`);
      }
    }
  });

  function start() {
    active = true;
    rec = {};
    newUnit();
    STEPS.forEach((s) => { s._order = null; });
    goStep(0);
  }
  function stop() {
    active = false;
    atWork = false;
    api.release();
    card.hidden = true;
    marker.visible = ring.visible = false;
  }

  return {
    start, stop,
    get active() { return active; },
    /** 作業ボタンに出す文字（近くにいないときは null） */
    hint(pos) {
      if (!active || atWork) return null;
      const p = placeOf(STEPS[step]);
      if (!p) return null;
      if (Math.hypot(p.stand.x - pos.x, p.stand.z - pos.z) > 1.3) return null;
      return `🔧 ${STEPS[step].title}（E）`;
    },
    press() { if (this.hint(api.getPlayer().root.position)) arrive(); },
    animate(t) { marker.position.y = 2.2 + Math.sin(t * 4) * 0.15; marker.rotation.y = t * 2; },
  };
}
