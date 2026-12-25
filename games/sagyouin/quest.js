// かんたん試験：DGR（SOG制御装置）の年次点検を、作業員さんを動かしながら流れで練習する
//
// 停電 → 安全措置 → 試験器の結線 → 試験（本物のシミュレータの試験器を上から操作）→ 復旧 の順に、
// 黄色い矢印の場所へ行って作業する。ボタンを押すと、3D の作業員さんが実際に機器を操作する（rig.js）。
// 試験の値と判定は simulators/rdf-2a（被試験器：エナジーサポート DGCL-R3-J）の記録から取る。
// 練習用の簡略版。実際の作業は、各社の手順書・取扱説明書に従うこと。

import * as THREE from 'three';

/**
 * @param {object} api main.js から渡す操作
 *   scene, rig, getPlayer(), hold(place), release(), toast(msg), allBanzai(), selectWorker(i), places{CUB,POLE,TABLE,CTRL}
 *   sim：{ reload(), get SIM, open(title), close(), isOpen, phone() }  試験器シミュレータ（iframe）
 */
export function createQuest(api) {
  const card = document.getElementById('quest');
  const rig = api.rig;
  let active = false;
  let step = 0;
  let atWork = false;       // その場所で作業中（カードに操作ボタンが出ている）
  let busy = false;         // 3D の作業の途中
  let poll = 0;             // 試験中の画面の更新
  const SIM = () => api.sim.SIM;
  const say = (m) => api.toast(m);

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

  // ---- シミュレータの結線を変えて、3D の端子台も描きなおす ----
  const syncTerm = () => { const S = SIM(); if (S) rig.setTerminal(S.terminalView()); };
  const wire = async (patch, look = 'dgcl') => {
    const S = SIM();
    if (look === 'dgcl') await rig.lookDgcl(0.5);
    else if (look === 'table') await rig.lookTable(0.5);
    else await rig.lookCords(0.5);
    if (S) S.setWiring(patch);
    rig.sfx.click();
    syncTerm();
    await new Promise((r) => setTimeout(r, 1100));
  };

  // ---- 手順 ----
  // at：作業する場所（null は場所なし）、go：移動中に出す説明、todo：着いてから押すボタン（順番どおり）
  // todo の act は 3D の作業（Promise）。ui:'sim' は試験器シミュレータを開いて操作する
  const STEPS = [
    {
      at: null, title: 'はじめに',
      html: () => `DGR（方向性SOG制御装置）の年次点検を、<b>流れで</b>練習します。<br>
        被試験器：エナジーサポート DGCL-R3-J（電柱の制御装置）／試験器：RDF-2A（作業台）<br>
        黄色い矢印の場所へ行って、作業ボタン（パソコンは <kbd>E</kbd>）を押してください。試験のところでは、試験器を上から見た画面で、本物と同じように操作します。`,
    },
    {
      at: 'CUB', title: '負荷を切って、PF付LBS を開く',
      go: 'キュービクル（PF・S形）へ行きます。低圧の負荷を切ってから、主遮断装置の LBS、最後に PAS の順で開きます。',
      todo: [
        { t: 'キュービクルの扉を開ける（受電盤・変圧器盤）', act: () => rig.cubDoor(true) },
        { t: '低圧の配線用遮断器（MCCB）を「切」', act: () => rig.mccb(false, say) },
        { t: '操作棒をフック環に掛けて、LBS を「切」', act: () => rig.lbs(false, say) },
        { t: '3相ともブレードが開いたのを目で確認', act: () => rig.lookLbs() },
      ],
      done: 'LBS 切。LBS は負荷電流は切れますが短絡電流は切れない（そこは PF の役目）。だから先に負荷を軽くしてから開きます。',
      law: 'PF・S形は JIS C 4620（キュービクル式高圧受電設備）で受電容量 300kVA 以下。主遮断装置は限流ヒューズ付の高圧交流負荷開閉器（JIS C 4605・JIS C 4604）',
    },
    {
      at: 'POLE', title: 'PAS を開いて、札を下げる',
      go: '電柱の PAS へ。操作ひもは地上まで届かないので、伸縮式の操作棒（ひっかけ棒）で引いて開きます。',
      todo: [
        { t: '操作棒のかぎで操作ひも（緑）を引いて PAS を「切」', act: async () => { await rig.pas(false); SIM()?.pasRope('open'); } },
        { t: '「操作禁止」の札を下げる', act: () => rig.tag(true) },
      ],
      done: 'PAS 切、表示器は「切（緑）」。開いた開閉器には、通電禁止の表示をします。',
      law: '労働安全衛生規則 第339条第1項第1号（開路した開閉器への施錠・通電禁止の表示）',
    },
    {
      at: 'CUB', title: '停電の確認と短絡接地',
      go: 'キュービクルへ戻って、停電作業の安全措置をします。',
      todo: [
        { t: '検電器で無電圧を確認（R・S・T）', act: () => rig.detect(say) },
        { t: '放電棒で残留電荷を放電', act: () => rig.discharge(say) },
        { t: '短絡接地：接地側を接地端子へ', act: () => rig.earthSide(true, say) },
        { t: '短絡接地：電路側を R・S・T へ', act: () => rig.lineSide(true, say) },
      ],
      shuffle: true,
      done: '検電 → 放電 → 短絡接地（接地側が先、電路側が後）。これで高圧側に触れても安全な状態です。',
      law: '労働安全衛生規則 第339条第1項第2号・第3号（残留電荷の放電、検電、短絡接地）',
    },
    {
      at: 'CTRL', title: '試験器のコードをつなぐ',
      go: '電柱の下の制御装置（DGCL-R3-J）へ。扉を開けて端子台に試験コードをつなぎます。',
      todo: [
        { t: '制御装置の扉を開ける', act: () => rig.ctrlDoor(true) },
        { t: '既設の P1・P2 を外してテープで絶縁', act: () => wire({ existingP: 'removed' }) },
        { t: '制御線 Va・Vb・Vc を外してテープ（単体試験）', act: () => wire({ pasCtl: 'removed' }) },
        { t: '補助電源：P1 に赤、P2 に黒', act: () => wire({ aux: 'ok' }, 'cords') },
        { t: '電流：Kt に青、Lt に黒', act: () => wire({ cur: 'ok' }, 'cords') },
        { t: '電圧：T に赤、Z2 に黒', act: () => wire({ volt: 'ok' }, 'cords') },
        { t: 'トリップ：Bc・B1 に黄', act: () => wire({ trip: 'B' }, 'cords') },
      ],
      done: '結線OK。既設の P1・P2 を外さずに補助電源をつなぐと、開閉器の内蔵VTが逆に昇圧され、高圧側に約6,600V が出ます（逆昇圧）。だから必ず先に外して絶縁します。',
      law: 'RDF-2A・SOG制御装置の取扱説明書（試験の結線：補助電源 → 電流 → 電圧 → トリップの順）',
    },
    {
      at: 'TABLE', title: '試験器の接地と電源',
      go: '作業台の試験器（RDF-2A）へ。停電中なので、電源は発電機からとります。',
      todo: [
        { t: '試験器の接地端子を接地棒へ', act: async () => { rig.setExtra({ earth: true }); await wire({ earth: 'yes' }, 'table'); } },
        { t: '発電機を始動して、試験器の電源入力へ', act: async () => { await rig.lookTable(0.3); await rig.startGen(); rig.setExtra({ gen: true }); await wire({ supply: 'generator' }, 'table'); } },
      ],
      done: '準備OK。ここから試験器の画面（上から見たところ）で、電源切換を「発電機」にして電源を入れます。',
    },
    { at: 'TABLE', title: '動作電流値試験', ui: 'sim', kind: 'io' },
    { at: 'TABLE', title: '動作時間試験（130％・400％）', ui: 'sim', kind: 'time' },
    { at: 'TABLE', title: '試験器を止める', ui: 'sim', kind: 'off' },
    {
      at: 'CTRL', title: 'コードを外して、元どおりに',
      go: '制御装置へ。つないだときと逆の順に戻します。',
      todo: [
        { t: '試験コードを外す（トリップ・電圧・電流・補助電源）', act: async () => { rig.setExtra({ earth: false, gen: false }); rig.stopGen(); await wire({ trip: 'none', volt: 'none', cur: 'none', aux: 'none' }, 'cords'); } },
        { t: '制御線 Va・Vb・Vc を元どおりにつなぐ', act: () => wire({ pasCtl: 'connected' }) },
        { t: '既設の P1・P2 を元どおりにつなぐ', act: () => wire({ existingP: 'connected' }) },
        { t: '動作表示を復帰する', act: async () => { await rig.lookDgcl(0.4); const S = SIM(); if (S) { S.sogResetFlags('gr'); S.sogResetFlags('so'); } rig.sfx.click(); await rig.lookDgcl(0.9); } },
        { t: '扉を閉める', act: () => rig.ctrlDoor(false) },
      ],
      done: '表示を戻し忘れると、次に本当に動いたときに分からなくなります。ねじの締め忘れもないか確認。',
    },
    {
      at: 'CUB', title: '短絡接地を外す',
      go: 'キュービクルへ。送電の前に、必ず接地を外します。',
      todo: [
        { t: '電路側（T・S・R）のクランプを外す', act: () => rig.lineSide(false, say) },
        { t: '接地側のクランプを外す', act: () => rig.earthSide(false, say) },
        { t: '中に人・工具が残っていないか確認', act: () => rig.lookInside() },
      ],
      done: '外すときは電路側が先、接地側が最後。接地の外し忘れは、送電したとたんに短絡事故です。',
      law: '労働安全衛生規則 第339条第2項（通電する前に、感電の危険がないことと、短絡接地器具を外したことを確認）',
    },
    {
      at: 'POLE', title: 'PAS を入れる（昇柱）',
      go: '電柱へ。PAS は柱に昇って、操作ハンドルを手で入れます。',
      todo: [
        { t: '「操作禁止」の札を外す', act: () => rig.tag(false) },
        { t: 'フルハーネスを着け、U字つり胴ベルトを掛けて昇柱', act: () => rig.climb(true) },
        { t: '表示器（指針）が「切」なのを確認', act: () => rig.lookPasTop(1.4) },
        { t: '操作ハンドルを「入」側へ引いて投入', act: async () => {
          const S = SIM();
          if (S?.S.pas.needReset) { await rig.pasHand('reset'); S.pasOp('reset'); }   // トリップのあとは「切」側でリセットしてから
          await rig.pasHand('close'); SIM()?.pasOp('close');
        } },
        { t: '表示器が「入（赤）」になったのを確かめて降柱', act: async () => { await rig.lookPasTop(1.0); await rig.climb(false); } },
      ],
      done: 'PAS 入、表示器は「入（赤）」。昇降は 3点支持（両手両足のうち3つは柱・ボルトに）で、胴ベルトは掛けたまま移動します。',
      law: '労働安全衛生規則 第518条第2項・第520条（高さ2m以上で作業床がないときは墜落制止用器具を使う）、第36条第41号（フルハーネスの特別教育）。墜落制止用器具の安全な使用に関するガイドライン（U字つり胴ベルトは作業姿勢を保つ器具。フルハーネス型と併用）',
    },
    {
      at: 'CUB', title: 'LBS を入れて、負荷を戻す',
      go: 'キュービクルへ。LBS を入れて送電し、低圧の負荷を戻します。',
      todo: [
        { t: '操作棒で LBS を一気に押し上げて「入」', act: () => rig.lbs(true, say) },
        { t: '3相ともブレードが入ったのを目で確認', act: () => rig.lookLbs() },
        { t: '低圧の配線用遮断器（MCCB）を「入」', act: () => rig.mccb(true, say) },
        { t: '扉を閉める', act: () => rig.cubDoor(false) },
      ],
      done: '送電完了！ LBS はゆっくり入れると接触部が荒れるので、ためらわずに一気に投入します。',
    },
    { at: null, title: '記録と判定', ui: 'result' },
  ];

  // ---- シミュレータの記録 ----
  const ITEMS = { io: '動作電流値', t130: '動作時間（130％）', t400: '動作時間（400％）' };
  const lastRec = (item) => {
    const S = SIM(); if (!S) return null;
    const r = S.S.records;
    for (let i = r.length - 1; i >= 0; i--) if (r[i].item === item) return r[i];
    return null;
  };

  // ---- 画面 ----
  function render() {
    const s = STEPS[step];
    const n = `${step}/${STEPS.length - 1}`;
    let body = '';
    if (s.ui === 'sim' && atWork) body = simUi(s);
    else if (s.ui === 'result') body = resultUi();
    else if (s.html) body = `<p>${s.html()}</p><div class="qa"><button data-act="start">はじめる</button></div>`;
    else if (!atWork) body = `<p>${s.go || (s.ui === 'sim' ? '作業台の試験器へ。' : '')}</p><p class="qgo">➡ 黄色い矢印の場所へ行って、作業ボタンを押してください</p>`;
    else body = todoUi(s);
    document.body.classList.toggle('qwork', active && atWork);
    document.body.classList.toggle('qbusy', active && busy);
    const keep = card.querySelector('.qbody')?.scrollTop || 0;   // 描き直しても、読んでいた位置のまま
    card.innerHTML = `<div class="qh"><span>📋 かんたん試験 ${step ? n : ''}</span><b>${s.title}</b><button data-act="quit" title="やめる">✕</button></div><div class="qbody">${body}</div>`;
    card.querySelector('.qbody').scrollTop = keep;
    card.hidden = false;
  }

  function todoUi(s) {
    if (!s._order) {
      s._order = s.todo.map((x, i) => ({ t: x.t, i }));
      if (s.shuffle) s._order.sort(() => Math.random() - 0.5);
      s._next = 0;
    }
    const btns = s._order.map(({ t, i }) => {
      const doneIt = i < s._next, doing = busy && i === s._next;
      return `<button data-todo="${i}" ${doneIt || busy ? 'disabled' : ''} class="${doneIt ? 'ok' : doing ? 'doing' : ''}">${doneIt ? '✔ ' : doing ? '⏳ ' : ''}${t}</button>`;
    }).join('');
    const doneMsg = s._next >= s.todo.length && !busy
      ? `<p class="qok">✅ ${s.done}</p>${s.law ? `<p class="qlaw">根拠：${s.law}</p>` : ''}<div class="qa"><button data-act="next">つぎへ ▶</button></div>` : '';
    return `<p>${s.shuffle && s._next === 0 ? '正しい順番で押してください。' : '順番に押してください。'}</p><div class="qt">${btns}</div>${doneMsg}`;
  }

  // ---- 試験器シミュレータで試験する ----
  function checks(kind) {
    const S = SIM();
    if (!S) return { list: [], done: false, recs: [] };
    const T = S.S.tester, tg = S.testTargets();
    const io = tg.io;
    const near = (a, b, r) => Math.abs(a - b) <= Math.abs(b) * r;
    const I = S.setI();
    const R = (b, t) => ({ ok: !!b, t });
    if (kind === 'io') {
      const rec = lastRec(ITEMS.io);
      return {
        list: [
          R(T.src === 'b' || rec, '電源切換スイッチを「発電機」'),
          R(T.power || rec, '電源スイッチ ON（極性確認ランプが点く）'),
          R(T.aux || rec, '補助電源出力 ON（制御装置の電源表示灯が点く）'),
          R(T.check === 'b' || rec, '動作確認スイッチを「接点確認」'),
          R(T.contact === 'a' || rec, '接点／電圧切換を「接点」'),
          R(S.vRange() === tg.vRange || rec, `電圧レンジ ${tg.vRange}V`),
          R(S.iRange() === tg.iRange || rec, `電流レンジ ${tg.iRange}A`),
          R(near(S.setV(), tg.vt, 0.05) || rec, `設定キーを点灯 → 電圧つまみで ${tg.vt.toFixed(0)}V（整定の150％）`),
          R(Math.abs(S.setP() - tg.ph) <= 5 || rec, `位相つまみを ${tg.phText}（${tg.angleText}）`),
          R(T.running || rec, '設定キーを消灯 → START'),
          R(rec, `電流つまみをゆっくり上げる → ブザーが鳴った電流が動作電流値（管理値 ${tg.ioLo.toFixed(3)}〜${tg.ioHi.toFixed(3)}A）`),
        ],
        done: !!rec, recs: rec ? [rec] : [],
        tip: `いまの出力：電流 ${I.toFixed(3)}A`,
      };
    }
    if (kind === 'time') {
      const r1 = lastRec(ITEMS.t130), r4 = lastRec(ITEMS.t400);
      return {
        list: [
          R(!S.S.relay.flags.gr || r1, '制御装置の動作表示を復帰しておく（スマホの継電器画面か、記録のあとで）'),
          R(T.check === 'a' || (r1 && r4), '動作確認スイッチを「トリップ」'),
          R(r1, `設定キーで電流 ${(io * 1.3).toFixed(2)}A（130％）に合わせて消灯 → START → カウンタを読む`),
          R(r4, `電流レンジを確かめて ${(io * 4).toFixed(2)}A（400％）にし、同じように START`),
        ],
        done: !!(r1 && r4), recs: [r1, r4].filter(Boolean),
        tip: `いまの設定：電流 ${I.toFixed(3)}A（整定の ${(I / io * 100).toFixed(0)}％）`,
      };
    }
    // off：出力 → つまみ → 補助電源 → 電源 の順に止める
    return {
      list: [
        R(!T.running, 'START／STOP で出力を止める（ランプ消灯）'),
        R(T.v === 0 && T.i === 0, '電圧・電流つまみを 0 に戻す'),
        R(!T.aux, '補助電源出力 OFF'),
        R(!T.power, '電源スイッチ OFF'),
      ],
      done: !T.running && !T.aux && !T.power, recs: [],
    };
  }
  const recRow = (r) => `<tr><td>${r.item}</td><td>${r.meas}</td><td>${r.limit}</td><td><b class="${r.judge === 'ng' ? 'ng' : ''}">${{ ok: '良', ng: '否' }[r.judge] ?? '—'}</b></td></tr>`;
  let lastSimHtml = '';
  function simInner(s) {
    const c = checks(s.kind);
    const first = c.list.findIndex((x) => !x.ok);
    const items = c.list.map((x, i) => `<li class="${x.ok ? 'ok' : i === first ? 'now' : ''}">${x.ok ? '✔' : i === first ? '▶' : '・'} ${x.t}</li>`).join('');
    const recs = c.recs.length ? `<table class="qtab"><tr><th>項目</th><th>測定</th><th>管理値</th><th>判定</th></tr>${c.recs.map(recRow).join('')}</table>` : '';
    const doneMsg = c.done ? `<p class="qok">✅ ${s.kind === 'off' ? '試験器を止めました。コードを外すのは、電源を切ってから。' : '記録しました。'}</p><div class="qa"><button data-act="next">つぎへ ▶</button></div>` : '';
    return `<ol class="qcheck">${items}</ol>${c.tip ? `<p class="qlaw">${c.tip}</p>` : ''}${recs}${doneMsg}`;
  }
  function simUi(s) {
    lastSimHtml = simInner(s);
    const head = s.kind === 'off' ? '試験器の画面で、出力 → 補助電源 → 電源の順に切ります。'
      : s.kind === 'io' ? '試験器を上から見た画面です。スイッチ・キーはクリック（タップ）、つまみはドラッグで回します。チェックは試験器の状態を見て自動でつきます。'
        : 'Vo は150％のまま。動作確認を「トリップ」にすると、継電器が動作したところで出力と時間計測が止まり、カウンタに動作時間が出ます。';
    return `<p>${head}</p>
      <div class="qa"><button data-act="simopen" class="sub">🖥 試験器の画面${api.sim.isOpen ? 'を前に' : 'を開く'}</button>${s.kind !== 'off' ? '<button data-act="phone" class="sub">📱 継電器をスマホで見る（QR）</button>' : ''}</div>
      <div id="qsimInner">${lastSimHtml}</div>
      ${SIM() ? '' : '<p class="ng">試験器の画面を読み込めませんでした。</p>'}
      <p class="qlaw"><a href="#" data-act="skip">（この手順をとばす）</a></p>`;
  }
  function startPoll(s) {
    clearInterval(poll);
    poll = setInterval(() => {
      if (!active || STEPS[step] !== s || !atWork) { clearInterval(poll); return; }
      const h = simInner(s);
      if (h === lastSimHtml) return;
      const wasDone = lastSimHtml.includes('data-act="next"');
      lastSimHtml = h;
      const box = document.getElementById('qsimInner');
      if (box) box.innerHTML = h;
      if (!wasDone && h.includes('data-act="next"')) beep(1320, 0.15, 'sine');
    }, 300);
  }

  function resultUi() {
    const rows = Object.values(ITEMS).map((it) => lastRec(it)).filter(Boolean);
    const allOk = rows.length === 3 && rows.every((r) => r.judge === 'ok');
    return `${rows.length ? `<table class="qtab"><tr><th>項目</th><th>測定</th><th>管理値</th><th>判定</th></tr>${rows.map(recRow).join('')}</table>` : '<p>（記録なし）</p>'}
      <p>${allOk ? '🎉 すべて良。おつかれさまでした！' : rows.length < 3 ? '取っていない項目があります。' : '⚠ 否があります。設置者に報告して、制御装置の交換などを相談します（もう一度試験して再現するかも確認）。'}</p>
      <p class="qlaw">動作電圧値・位相特性・慣性特性・連動試験もやるときは、DGR試験シミュレータ（作業台の黄色い丸）で練習できます。</p>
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
    const prev = STEPS[step];
    step = i; atWork = false; busy = false;
    const s = STEPS[step];
    if (s.todo) { s._order = null; }
    rig.unfocus();
    // 試験器の画面は、試験の手順の間だけ
    if (s.ui !== 'sim' && prev?.ui === 'sim') api.sim.close();
    // 作業台の手順が続くときは、その場にとどまる
    if (s.ui === 'sim' && prev?.at === 'TABLE' && prev !== s) { arrive(); return; }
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
    if (s.ui === 'sim') {
      api.sim.open(`${s.title}（RDF-2A × DGCL-R3-J）`);
      startPoll(s);
    }
    render();
  }

  async function doTodo(i) {
    const s = STEPS[step];
    if (busy || i < s._next) return;
    if (i !== s._next) {
      beep(200, 0.2, 'sawtooth');
      api.toast(`順番がちがいます。先に「${s.todo[s._next].t}」`);
      return;
    }
    busy = true; render();
    beep(990, 0.07, 'sine');
    try { await s.todo[i].act(); } catch (e) { console.warn(e); }
    if (!active || STEPS[step] !== s) return;
    s._next++;
    busy = false;
    render();
  }

  card.addEventListener('click', (e) => {
    const b = e.target.closest('button, a[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (b.tagName === 'A') e.preventDefault();
    if (act === 'start') {
      if (api.getPlayer().def.hat !== 'helmet') {
        api.selectWorker(0);
        api.toast('高圧の作業なので、保安帽（ヘルメット）の人に交代しました');
      }
      goStep(1);
    }
    if (act === 'next' || act === 'skip') goStep(step + 1);
    if (act === 'quit') stop();
    if (act === 'again') start();
    if (act === 'simopen') { api.sim.open(); render(); }
    if (act === 'phone') api.sim.phone();
    if (b.dataset.todo != null) doTodo(+b.dataset.todo);
  });

  function start() {
    active = true;
    STEPS.forEach((s) => { s._order = null; });
    rig.reset();
    // 試験器シミュレータを、まっさらな状態で読み込みなおす（試験器の接地はまだつないでいない）
    api.sim.reload().then(() => { const S = SIM(); if (S) { S.setWiring({ earth: 'no' }); syncTerm(); } });
    step = 0;
    goStep(0);
  }
  function stop() {
    active = false;
    atWork = false; busy = false;
    clearInterval(poll);
    api.release();
    api.sim.close();
    rig.unfocus();
    card.hidden = true;
    document.body.classList.remove('qwork', 'qbusy');
    marker.visible = ring.visible = false;
  }

  return {
    start, stop,
    get active() { return active; },
    get busy() { return busy; },
    /** いまやっている作業（画面の上に出す字幕）。動いていないときは null */
    get doing() { if (!active || !busy) return null; const s = STEPS[step]; return (s?.todo && s.todo[s._next]?.t) || s?.title || null; },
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
    syncTerm,
  };
}
