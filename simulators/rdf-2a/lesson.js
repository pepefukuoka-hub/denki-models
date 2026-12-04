// =============================================================
// 練習モード（はじめての人向けのチュートリアル）
//   写真（3Dモデルから描いた画像）を1枚ずつ見せて、光っているところをタップして進む。
//   タップした操作は、そのまま sim.js の状態（window.SIM）に反映する。
//   写真とタップする場所は tools/render_photos.py で作った photos/*.jpg・*.json。
// =============================================================
(() => {
  const SIM = window.SIM;
  if (!SIM || SIM.ROLE === 'relay') return;
  const S = SIM.S;
  const PHOTOS = ['sog_front', 'sog_panel', 'sog_terms', 'tester_top', 'tester_jacks', 'pas_front', 'pas_back', 'pas_back_on'];
  const PH = {};
  const KEY_SEEN = 'rdf2a-lesson-seen';

  // ---------- 小道具 ----------
  const NS = 'http://www.w3.org/2000/svg';
  function h(tag, attrs = {}, kids = []) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(kids)) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : String(c));
    return e;
  }
  function sv(tag, attrs = {}, parent = null, text = null) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) e.setAttribute(k, v);
    if (text !== null) e.textContent = text;
    if (parent) parent.append(e);
    return e;
  }
  const T = () => S.tester;
  const W = () => S.wiring;
  const tgt = () => SIM.testTargets();
  const fmt = (x, n = 0) => Number(x).toFixed(n);

  // ---------- 部品の名前（まちがえてタップしたときの説明に使う） ----------
  const NAME = {
    led_power: '電源表示灯', led_diag: '自己診断表示灯', test_dgr: 'DGR 試験スイッチ', test_so: 'SO 試験スイッチ',
    flag_dgr: 'DGR 動作表示器', flag_so: 'SO 動作表示器', reset_dgr: 'DGR の表示復帰ボタン', reset_so: 'SO の表示復帰ボタン',
    tap_io: '動作電流の整定タップ', tap_vo: '動作電圧の整定タップ', tap_time: '動作時間の整定タップ',
    phase_sw: '位相の切替スイッチ', selfcheck: '自己診断スイッチ', terminal_block: '端子台',
    jack_volt: '電圧出力のコネクタ（赤い輪）', jack_cur: '電流出力のコネクタ（緑の輪）', jack_trip: 'トリップ入力のコネクタ（黄色の輪）',
    jack_aux: '補助電源出力のコネクタ', jack_ac: '電源入力のコネクタ（AC100V）', earth: '接地端子',
    power: '電源スイッチ', polarity: '極性確認ランプ', sw_contact: '接点／電圧切換スイッチ', sw_check: '動作確認スイッチ',
    sw_source: '電源切換スイッチ', aux_breaker: '補助電源スイッチ',
    meter_v: '電圧計', meter_i: '電流計', meter_p: '位相計', knob_v: '電圧つまみ', knob_i: '電流つまみ', knob_p: '位相つまみ',
    key_vrange: '電圧レンジキー', key_irange: '電流レンジキー', key_set: '設定キー', key_inertia: '慣性キー',
    key_start: 'START／STOP キー', key_mode: 'MODE キー', key_hz: 'Hz キー', counter: 'カウンタ',
    ring_close: '「入」のひも（赤）', ring_open: '「切」のひも（緑）', handle: '操作ハンドル', indicator: '指針',
  };
  // 端子台の各端子が何の線か（SOG 取扱説明書 p.14〜17・p.30）
  const TERM = {
    Z1: 'Z1 は、開閉器の ZPD（零相電圧を取る装置）から来ている線です。',
    Z2: 'Z2 は、ZPD の接地側の線です。',
    Y1: 'Y1 は、ZPD の回路の端子です。',
    T: 'T は、試験用の電圧を入れる端子です。',
    P1: 'P1 は、開閉器の VT から来ている制御電源（AC100V）の線です。',
    P2: 'P2 は、開閉器の VT から来ている制御電源（AC100V）の線です。',
    Va: 'Va は、開閉器のトリップコイルへ行く制御線です。',
    Vb: 'Vb は、開閉器のトリップコイルへ行く制御線です。',
    Vc: 'Vc は、開閉器のトリップコイルへ行く制御線です。',
    Bc: 'Bc は、警報接点の共通端子です。',
    B1: 'B1 は、DGR が動いたときに Bc との間が閉じる警報接点です。',
    B2: 'B2 は、SO（過電流ロック）の警報接点です。',
    B3: 'B3 は、自己診断の警報接点です。',
    Kt: 'Kt は、開閉器の ZCT（零相電流を取る装置）から来ている線です。',
    Lt: 'Lt は、ZCT から来ている線です。',
  };
  const TERMS = Object.keys(TERM);

  // 試験器のコード：クリップの色と、つなぐ端子
  const CORD = {
    aux: { name: '補助電源コード', jack: 'jack_aux', clips: [['P1', '#d32f2f', '赤'], ['P2', '#222', '黒']] },
    volt: { name: '電圧コード', jack: 'jack_volt', clips: [['T', '#d32f2f', '赤（Vo）'], ['Z2', '#222', '黒（E）']] },
    cur: { name: '電流コード', jack: 'jack_cur', clips: [['Kt', '#2b63d0', '青（kt）'], ['Lt', '#222', '黒（lt）']] },
    trip: { name: 'トリップコード', jack: 'jack_trip', clips: [['Bc', '#f2c200', '黄'], ['B1', '#f2c200', '黄']] },
  };
  const CORD_OK = { aux: 'ok', volt: 'ok', cur: 'ok', trip: 'B' };

  // 練習モードの中だけで持つ状態（写真に描くため）
  const L = { off: new Set(), tape: new Set(), clips: {}, plugs: new Set(), measured: false };

  // 練習モードの途中の状態を sim.js に渡す（3D の端子台と、2台目の画面にも出る）
  function syncTerm() { S.term = { off: [...L.off], tape: [...L.tape], clips: { ...L.clips } }; }
  function cordsOnTerminals() {
    const m = {};
    for (const c of SIM.terminalView().clips) m[c.t] = { col: c.col, tag: c.tag };
    return m;
  }

  // =============================================================
  // 手順（章ごと）
  // =============================================================
  // step の項目
  //   photo: 写真の名前（関数でもよい）
  //   title, text: 見出しと説明（text は関数でもよい。HTML 可）
  //   why: 「なぜ？」の説明
  //   labels: { 部品: '名札' } 写真に名札を出す
  //   target: 光らせてタップさせる部品（配列なら全部）
  //   quiz: true なら光らせない（2回まちがえたら光らせる）
  //   act(key): 正しくタップしたときの操作。ok: 正解のときの一言
  //   wrong: { 部品: 'まちがえたときの説明' }
  //   done(): 終わったかどうか（なければタップで終わり。target も done もなければ説明だけ）
  //   widget: 'v' | 'i' | 'p' つまみ。choices: 絵の選択肢
  //   skip(): true ならとばす
  //   auto(): お手本（やってみせる）
  const CH = [];
  const ch = (title, setup, steps, now) => CH.push({ title, setup, steps, now });

  // ---------- 章ごとの「ここから始める」ときの状態 ----------
  function baseState() {
    if (T().running) SIM.press('start');
    if (T().aux) SIM.toggle('aux');
    if (T().power) SIM.toggle('power');
    Object.assign(T(), { v: 0, i: 0, p: 0, set: false, inertia: false, contact: 'a', check: 'b', src: 'a', vRange: 1, iRange: 0 });
    SIM.presetWiring('normal');
    SIM.setWiring({ earth: 'no' });
    Object.assign(S.pas, { closed: true, needReset: false, openAt: null });
    S.relay.flags.gr = false; S.relay.flags.so = false; S.relay.latched = false; S.relay.pending = null;
    L.off.clear(); L.tape.clear(); L.clips = {}; L.plugs.clear(); L.measured = false;
  }
  function stOpened() { baseState(); Object.assign(S.pas, { closed: false, needReset: true }); }
  function stWired() {
    stOpened();
    L.off = new Set(['P1', 'P2']); L.tape = new Set(['P1', 'P2']);
    SIM.setWiring({ existingP: 'removed', aux: 'ok', volt: 'ok', cur: 'ok', trip: 'B' });
  }
  function stPlugged() {
    stWired();
    L.plugs = new Set(['earth', 'jack_volt', 'jack_cur', 'jack_trip', 'jack_aux', 'jack_ac']);
    SIM.setWiring({ earth: 'yes', supply: 'generator' });
    T().src = 'b';
  }
  function stReady() { stPlugged(); SIM.toggle('power'); SIM.toggle('aux'); }
  const refresh = () => { SIM.renderSog(); SIM.render(); };

  const knobAuto = (key, val) => () => SIM.setKnob(key, val);
  const range = (list, val) => list.indexOf(val);

  // ---------- はじめに ----------
  ch('はじめに', baseState, [
    { photo: 'tester_top', title: 'この練習でやること',
      text: '高圧の受電設備の年次点検で、<b>地絡継電器（DGR）がちゃんと働くか</b>を、リレーテスタで確かめる試験を練習します。<br>写真を1枚ずつ見ながら、<b>光っているところをタップ</b>して進みます。' },
    { photo: 'pas_front', title: '① 開閉器（PAS）',
      text: '電柱の上にある開閉器です。構内で地絡が起きると自動で開いて、構内を電力会社の線から切り離します。地上からひもを引いて「入」「切」をします。',
      labels: { ring_close: '「入」のひも（赤）', ring_open: '「切」のひも（緑）' } },
    { photo: 'sog_front', title: '② SOG制御装置',
      text: '開閉器の頭脳にあたる箱です。電柱の下のほうに付いています。扉を開けると、上に操作面、下に<b>端子台</b>があります。試験器のコードは端子台につなぎます。',
      labels: { terminal_block: '端子台', test_dgr: '操作面' } },
    { photo: 'sog_panel', title: '② SOG制御装置の操作面',
      text: '操作面の拡大です。試験でさわるのは、この5か所です。',
      labels: { led_power: '電源表示灯', test_dgr: '試験スイッチ', flag_dgr: '動作表示器', reset_dgr: '復帰ボタン', tap_io: '整定タップ' } },
    { photo: 'tester_top', title: '③ リレーテスタ（試験器）',
      text: '制御装置に試験用の電圧と電流を入れて、<b>何アンペアで動くか、何秒で動くか</b>を測ります。左の大きな画面の試験器と同じものです。',
      labels: { jack_volt: '電圧', jack_cur: '電流', jack_trip: 'トリップ', jack_aux: '補助電源', knob_v: '電圧つまみ', knob_i: '電流つまみ', knob_p: '位相つまみ', key_start: 'START' } },
    { photo: 'tester_top', title: '試験の流れ',
      text: '<ol class="ls-flow"><li><b>止める</b>：開閉器を開いて、構内を停電させる</li><li><b>つなぐ</b>：制御装置の端子台と試験器をコードでつなぐ</li><li><b>測る</b>：動作電流、動作時間などを測る</li><li><b>戻す</b>：線を元に戻して、開閉器を入れる</li></ol>まちがえても大丈夫です。理由が出ます。わからないときは「お手本」を押すと、やってみせます。' },
    { photo: 'sog_front', title: 'もう1台あれば、制御装置の動きも見られます',
      text: 'パソコンでは、試験器の下に<b>制御装置と開閉器</b>の画面が出ています。スマホやタブレットがもう1台あれば、そちらに制御装置と開閉器を出して、<b>試験器を操作しながら、制御装置の表示灯や動作表示器、開閉器の動き</b>を横で見られます。<br>上の「<b>📱 2台で</b>」を押して、出てきた QR コードをもう1台で読みます。1台だけでも、そのまま続けられます。',
      extra: () => h('div', { class: 'ls-links' }, [h('button', { type: 'button', onclick: openLink }, '📱 2台で使う（QR コードを出す）')]) },
  ]);

  // ---------- 止める ----------
  ch('止める（停電させる）', baseState, [
    { photo: 'sog_panel', title: 'いまの状態を見る', target: 'led_power',
      text: 'いまは受電中です。制御装置の<b>電源表示灯</b>が点いていることを確かめます。光っている電源表示灯をタップしてください。',
      ok: '点いています。制御装置は、開閉器の中の VT から電気をもらっています。' },
    { photo: 'sog_panel', title: '動作表示器を見る', target: 'flag_dgr',
      text: '<b>DGR の動作表示器</b>が出ていないことも確かめます。整定タップの位置も記録しておきます。DGR の動作表示器をタップしてください。',
      ok: '出ていません。正常に受電しています。',
      why: '試験の前に整定値を記録しておくと、試験のあとに戻し忘れがないか確かめられます。' },
    { photo: 'sog_panel', title: '試験スイッチで開閉器を開く', target: ['test_dgr', 'test_so'], groupLabel: '試験スイッチ（DGR か SO）',
      text: '構内の関係者に停電の連絡をして、負荷を止めたら、<b>DGR の試験スイッチ</b>を押します。制御装置が動いて開閉器が開き、構内が停電します。',
      act: () => SIM.sogTest('gr'), done: () => !S.pas.closed,
      ok: '開閉器が開きました。構内は停電しています。',
      why: '試験スイッチで開くと、制御装置 → 制御線 → 開閉器のトリップコイルまで、つながって働くことも一緒に確かめられます。',
      auto: () => SIM.sogTest('gr') },
    { photo: () => S.pas.closed ? 'pas_back_on' : 'pas_back', title: '開閉器が「切」になったか見る', target: 'indicator',
      text: '開閉器の<b>指針が「切」</b>になったことを、地上から目で確かめます。指針をタップしてください。',
      ok: '指針は「切」です。' },
    { photo: 'sog_panel', title: '動作表示器を戻す', target: 'reset_dgr', labels: { reset_dgr: '復帰ボタン' },
      text: () => S.relay.flags.gr ? 'DGR の動作表示器が出ています（<b style="color:#e65c00">オレンジ</b>）。記録したら、すぐ右下の<b>復帰ボタン</b>をタップして戻します。' : 'DGR の動作表示器が戻りました（黒）。',
      act: () => SIM.sogResetFlags('gr'), done: () => !S.relay.flags.gr,
      ok: '表示を戻しました。', auto: () => SIM.sogResetFlags('gr') },
    { photo: 'sog_panel', title: '電源表示灯が消えた', labels: { led_power: '消えた' },
      text: '開閉器の中の VT は、<b>主接点より構内側</b>にあります。だから開閉器が開くと、制御装置の電源も切れます。ここからは、試験器の<b>補助電源</b>で制御装置を動かします。',
      why: 'SOG 取扱説明書 p.14〜17 の結線図では、VT と ZPD は開閉器の主接点の負荷側（構内側）、ZCT は電源側にあります。' },
    { photo: 'pas_front', title: '試験中は開閉器を入れない', labels: { ring_close: '引かない' },
      text: '試験が終わるまで、開閉器は入れません。「入」のひもは引かないように固定しておきます。' },
  ], '止める：開閉器を開いて停電させる');

  // ---------- 端子台をつなぐ ----------
  const termStep = (cord, idx, extra = {}) => {
    const c = CORD[cord], [term, col, lab] = c.clips[idx];
    const last = idx === c.clips.length - 1;
    return {
      photo: 'sog_terms', title: `${c.name}の${lab}クリップ`, quiz: true, target: term, clip: { col, lab: c.name + ' ' + lab },
      text: `${c.name}の<b style="color:${col === '#222' ? '#000' : col}">${lab}いクリップ</b>を、どの端子につなぎますか？ 端子をタップしてください。`.replace('黄い', '黄色い').replace('赤（Vo）い', '赤い（Vo）').replace('黒（E）い', '黒い（E）').replace('青（kt）い', '青い（kt）').replace('黒（lt）い', '黒い（lt）'),
      act: () => { L.clips[term] = { col, tag: c.name.replace('コード', '') + ' ' + lab }; if (last) { for (const [t2] of c.clips) delete L.clips[t2]; SIM.setWiring({ [cord]: CORD_OK[cord] }); } },
      done: () => last ? W()[cord] === CORD_OK[cord] : !!L.clips[term] || W()[cord] === CORD_OK[cord],
      auto: function () { this.act(); },
      ...extra,
    };
  };
  ch('つなぐ①　制御装置の端子台', stOpened, [
    { photo: 'sog_terms', title: '端子台を見る', labels: { P1: 'P1・P2 だけ外す' },
      text: '制御装置の端子台です。上に端子の名前が書いてあります。既設の線は、<b>ほとんどつないだまま</b>試験します。外すのは <b>P1 と P2 の2本だけ</b>です。' },
    { photo: 'sog_terms', title: 'P1 と P2 の線を外す', target: ['P1', 'P2'], need: true,
      text: '開閉器の VT から来ている <b>P1（黒）と P2（白）</b>の線を外します。P1 と P2 をタップしてください。',
      act: (k) => { L.off.add(k); if (L.off.has('P1') && L.off.has('P2')) SIM.setWiring({ existingP: 'removed' }); },
      done: () => W().existingP === 'removed',
      wrong: Object.fromEntries(TERMS.filter((t) => t !== 'P1' && t !== 'P2').map((t) => [t, TERM[t] + 'ここは外しません。'])),
      ok: 'P1 と P2 を外しました。',
      why: 'つないだまま試験器の補助電源（AC100V）を P1・P2 に入れると、VT が逆に昇圧して、構内の高圧側に<b>約6,600V</b>が出ます。停電させたつもりの高圧の線が、また充電されてしまいます。',
      auto: () => { L.off.add('P1'); L.off.add('P2'); SIM.setWiring({ existingP: 'removed' }); } },
    { photo: 'sog_terms', title: '外した線を絶縁する', target: ['P1', 'P2'], need: true,
      text: '外した線の先を、<b>1本ずつ</b>テープで巻いて絶縁します。外した P1 と P2 の線の先をタップしてください。',
      act: (k) => L.tape.add(k), done: () => L.tape.has('P1') && L.tape.has('P2'),
      ok: '2本とも絶縁しました。',
      why: '2本まとめて巻くと、中で先どうしが触れて短絡するおそれがあります。',
      auto: () => { L.tape.add('P1'); L.tape.add('P2'); } },
    termStep('aux', 0, { wrong: { P2: 'P2 には黒をつなぎます。赤は P1 です。' } }),
    termStep('aux', 1, { wrong: { P1: 'P1 には、もう赤がついています。黒は P2 です。' },
      why: '補助電源は、外した VT の代わりに、試験器から制御装置へ AC100V を送ります。赤と黒を逆にしても動きますが、決まりどおり赤を P1 にします。' }),
    termStep('volt', 0, { wrong: { Y1: 'Y1 ではありません。試験の電圧は T 端子から入れます。', Z1: 'Z1 は ZPD の線です。試験の電圧は T 端子から入れます。' } }),
    termStep('volt', 1, { wrong: { T: 'T には、もう赤がついています。', Z1: 'Z1 ではありません。黒は接地側の Z2 につなぎます。' },
      why: '黒（E）は接地側です。<b>必ず Z2（本体の接地）</b>につなぎます。どこにもつながないと、電圧が正しくかかりません。' }),
    termStep('cur', 0, { wrong: { Lt: 'Lt には黒をつなぎます。青は Kt です。' } }),
    termStep('cur', 1, { wrong: { Kt: 'Kt には、もう青がついています。' },
      why: '逆につなぐと、電流の向きが逆になり、位相が 180° ずれて動かなくなります。' }),
    { photo: 'sog_terms', title: 'トリップコードの黄色いクリップ', target: ['Bc', 'B1'], need: true, quiz: true, clip: { col: '#f2c200', lab: 'トリップコード 黄 ×2' },
      text: 'トリップコードの<b>黄色いクリップ2つ</b>を、DGR の警報接点につなぎます。どの2つの端子ですか？ 順にタップしてください。',
      act: (k) => { L.clips[k] = { col: '#f2c200', tag: 'トリップ 黄' }; if (L.clips.Bc && L.clips.B1) { delete L.clips.Bc; delete L.clips.B1; SIM.setWiring({ trip: 'B' }); } },
      done: () => W().trip === 'B',
      wrong: { B2: 'B2 は SO（過電流ロック）の接点です。DGR は B1 です。', B3: 'B3 は自己診断の接点です。DGR は B1 です。', Va: 'Va–Vc は開閉器のトリップコイルへの制御線です。今回は警報接点の Bc・B1 を使います。', Vc: 'Va–Vc は開閉器のトリップコイルへの制御線です。今回は警報接点の Bc・B1 を使います。' },
      ok: 'つなぎました。',
      why: 'B1–Bc は DGR が動いたときに閉じる警報接点です。試験器はここが閉じたのを見て、動いたことと時間を測ります。',
      auto: () => { delete L.clips.Bc; delete L.clips.B1; SIM.setWiring({ trip: 'B' }); } },
    { photo: 'sog_terms', title: '端子台はこれで完成',
      text: 'P1・P2 だけ外して、補助電源・電圧・電流・トリップの4本のコードをつなぎました。<b>Z1・Z2・Y1・T・Va・Vb・Vc・Kt・Lt の既設の線は、つないだまま</b>です。' },
  ], 'つなぐ：制御装置の端子台');

  // ---------- 試験器側をつなぐ ----------
  const jackStep = (key, title, text, wrong = {}, extra = {}) => ({
    photo: 'tester_jacks', title, text, target: key, quiz: true,
    act: () => L.plugs.add(key), done: () => L.plugs.has(key), auto: () => L.plugs.add(key), wrong, ...extra,
  });
  const SUPPLY = [
    { v: 'generator', icon: '⛽', label: '発電機（900VA以上）', ok: true, msg: '正解です。構内は停電しているので、発電機から取るのが基本です。' },
    { v: 'outlet', icon: '🔌', label: '構外の別のコンセント', ok: true, msg: '使えます。停電していない別の電源なら大丈夫です。' },
    { v: 'load', icon: '🏭', label: '構内のコンセント', ok: false, msg: '構内は停電しているので、電気が来ていません（活線連動試験のときだけ使います）。' },
    { v: 'vt', icon: '⚡', label: '制御装置の P1・P2', ok: false, msg: '開閉器の VT は小さく（定格 25VA）、試験器（数百VA）の電源には使えません。VT を焼いてしまいます。' },
  ];
  ch('つなぐ②　試験器側', stWired, [
    jackStep('earth', 'アースをつなぐ', 'まず緑の<b>アースコード</b>を、試験器の<b>接地端子</b>につなぎます。どこですか？ タップしてください。（反対側は接地極につなぎます。）',
      {}, { act: () => { L.plugs.add('earth'); SIM.setWiring({ earth: 'yes' }); }, done: () => W().earth === 'yes', auto: () => { L.plugs.add('earth'); SIM.setWiring({ earth: 'yes' }); },
        why: '試験器の箱を接地して、もしもの漏電のときに感電しないようにします。アースは最初につなぎ、最後に外します。' }),
    jackStep('jack_volt', '電圧コードのプラグ', '電圧コードのプラグを、試験器のどこにさしますか？ タップしてください。',
      { jack_cur: 'そこは電流です。電圧は赤い輪のコネクタです。', jack_trip: 'そこはトリップです。電圧は赤い輪のコネクタです。' }),
    jackStep('jack_cur', '電流コードのプラグ', '電流コードのプラグをさします。どこですか？',
      { jack_volt: 'そこは電圧です。電流は緑の輪のコネクタです。', jack_trip: 'そこはトリップです。電流は緑の輪のコネクタです。' }),
    jackStep('jack_trip', 'トリップコードのプラグ', 'トリップコードのプラグをさします。どこですか？',
      { jack_volt: 'そこは電圧です。トリップは黄色い輪のコネクタです。', jack_cur: 'そこは電流です。トリップは黄色い輪のコネクタです。' }),
    jackStep('jack_aux', '補助電源コードのプラグ', '補助電源コードのプラグをさします。どこですか？',
      { jack_ac: 'そこは試験器そのものの電源（入力）です。補助電源は、その左の「補助電源」のコネクタです。' }),
    { photo: 'tester_jacks', title: '試験器の電源はどこから取る？', choices: SUPPLY,
      text: '試験器そのものの電源（AC100V）を、どこから取りますか？ 選んでください。',
      done: () => ['generator', 'outlet'].includes(W().supply) && L.supplyChosen,
      auto: () => { L.supplyChosen = true; SIM.setWiring({ supply: 'generator' }); } },
    jackStep('jack_ac', '電源コードのプラグ', '電源コードのプラグを、試験器の<b>電源入力</b>にさします。どこですか？',
      { jack_aux: 'そこは補助電源の出力です。電源入力は右のコネクタです。' }),
    { photo: 'tester_jacks', title: '電源切換スイッチを「発電機」に', target: 'sw_source', skip: () => W().supply !== 'generator',
      text: () => `発電機を使うときは、<b>電源切換スイッチ</b>を「発電機」にします。いま：<b>${T().src === 'b' ? '発電機' : '商用電源'}</b>`,
      act: () => { if (T().src !== 'b') SIM.toggle('src'); }, done: () => T().src === 'b', auto: () => { if (T().src !== 'b') SIM.toggle('src'); },
      why: '「発電機」にすると、停電検知を止めて、発電機の波形の乱れを許すようになります（リレーテスタ 取扱説明書）。発電機のときは、補助電源の P2 側を接地します。' },
  ], 'つなぐ：試験器側');

  // ---------- 試験器の準備 ----------
  ch('試験器の準備', stPlugged, [
    { photo: 'tester_top', title: '電源を入れる', target: 'power',
      text: 'つまみが全部 0 になっていることを確かめてから、試験器の<b>電源スイッチ</b>を入れます。',
      act: () => { if (!T().power) SIM.toggle('power'); }, done: () => T().power, auto: () => { if (!T().power) SIM.toggle('power'); } },
    { photo: 'tester_top', title: '極性確認ランプを見る', target: 'polarity',
      text: '<b>極性確認ランプ</b>が点いたか見ます。点いていたらタップしてください。',
      ok: '点いています。電源の向きは正しいです。', why: '点かないときは、電源プラグを逆向きにさし直します。' },
    { photo: 'tester_top', title: '補助電源を入れる', target: 'aux_breaker',
      text: '<b>補助電源スイッチ</b>を入れます。制御装置に AC100V が送られます。',
      act: () => { if (!T().aux) SIM.toggle('aux'); }, done: () => T().aux, auto: () => { if (!T().aux) SIM.toggle('aux'); } },
    { photo: 'sog_panel', title: '制御装置の電源表示灯を見る', target: 'led_power',
      text: '制御装置の<b>電源表示灯</b>が点いたか見ます。点いていたらタップしてください。',
      done: () => SIM.sogLamps().power, ok: '点きました。補助電源が正しく来ています。' },
  ], '試験器の準備');

  // ---------- 動作電流値試験 ----------
  const rangeStep = (kind) => {
    const isV = kind === 'v';
    return {
      photo: 'tester_top', title: isV ? '電圧レンジを合わせる' : '電流レンジを合わせる', target: isV ? 'key_vrange' : 'key_irange',
      text: () => `<b>${isV ? '電圧' : '電流'}レンジキー</b>を押して、<b>${isV ? tgt().vRange + 'V' : tgt().iRange + 'A'}</b>レンジにします。押すたびに切り換わります。<br>いま：<b>${isV ? SIM.vRange() + 'V' : SIM.iRange() + 'A'}</b>`,
      act: () => SIM.press(isV ? 'vrange' : 'irange'), repeat: true,
      done: () => isV ? SIM.vRange() === tgt().vRange : SIM.iRange() === tgt().iRange,
      auto: () => { for (let n = 0; n < 4 && !(isV ? SIM.vRange() === tgt().vRange : SIM.iRange() === tgt().iRange); n++) SIM.press(isV ? 'vrange' : 'irange'); },
      why: isV ? '合わせる電圧より少し大きいレンジにすると、メーターが読みやすくなります。' : '動作する電流より少し大きいレンジにします。',
    };
  };
  const setKey = (on) => ({
    photo: 'tester_top', title: on ? '設定キーを点ける' : '設定キーを消す', target: 'key_set',
    text: on ? '<b>設定キー</b>を押して点けます。点いている間は、制御装置に出さずに、メーターで値を合わせられます。'
      : 'もう一度<b>設定キー</b>を押して消します。',
    act: () => { if (T().set !== on) SIM.press('set'); }, done: () => T().set === on, auto: () => { if (T().set !== on) SIM.press('set'); },
  });
  const swStep = (key, want, title, labOf) => ({
    photo: 'tester_top', title, target: key,
    text: () => `<b>${NAME[key]}</b>を「${labOf(want)}」にします。タップで切り換わります。<br>いま：<b>${labOf(T()[key === 'sw_contact' ? 'contact' : 'check'])}</b>`,
    act: () => { const f = key === 'sw_contact' ? 'contact' : 'check'; if (T()[f] !== want) SIM.toggle(f); },
    done: () => T()[key === 'sw_contact' ? 'contact' : 'check'] === want,
    auto: function () { this.act(); },
  });
  const contactLab = (v) => (v === 'a' ? '接点' : '電圧');
  const checkLab = (v) => (v === 'a' ? 'トリップ' : '接点確認');
  const near = (x, y, tol) => Math.abs(x - y) <= tol;
  const vKnob = { photo: 'tester_top', title: '電圧を合わせる', widget: 'v', labels: { knob_v: '電圧つまみ', meter_v: '電圧計' },
    text: () => `<b>電圧つまみ</b>を回して、電圧計を <b>${fmt(tgt().vt)}V</b>（整定 ${fmt(tgt().vset)}V の150％）に合わせます。下のつまみで回せます。`,
    done: () => T().set && near(SIM.meterValues().V, tgt().vt, tgt().vt * 0.02), auto: () => SIM.setKnob('v', tgt().vt / SIM.vRange()) };
  const pKnob = { photo: 'tester_top', title: '位相を合わせる', widget: 'p', labels: { knob_p: '位相つまみ', meter_p: '位相計' },
    text: () => `<b>位相つまみ</b>で、位相計を <b>${tgt().phText}</b>に合わせます（${tgt().angleText}）。`,
    done: () => T().set && near(SIM.meterValues().P, tgt().ph, 2), auto: () => SIM.setKnob('p', tgt().ph / 190) };
  const startStep = { photo: 'tester_top', title: 'START を押す', target: 'key_start',
    text: '<b>START／STOP キー</b>を押して、出力を始めます。', act: () => { if (!T().running) SIM.press('start'); },
    done: () => T().running, auto: () => { if (!T().running) SIM.press('start'); } };
  const lastRec = (kind, base) => S.records.slice(base).reverse().find((r) => r.kind === kind && !r.noOutput);
  const zeroStop = { photo: 'tester_top', title: 'つまみを 0 に戻して止める', widget: 'zero', target: 'key_start',
    text: '電流と電圧のつまみを <b>0</b> に戻して、<b>START／STOP キー</b>で出力を止めます。',
    act: () => { if (T().running) SIM.press('start'); },
    done: () => !T().running && T().i === 0 && T().v === 0,
    auto: () => { SIM.setKnob('i', 0); SIM.setKnob('v', 0); if (T().running) SIM.press('start'); } };
  const resetFlag = { photo: 'sog_panel', title: '動作表示器を戻す', target: 'reset_dgr', labels: { reset_dgr: '復帰ボタン' },
    text: () => S.relay.flags.gr ? '制御装置が動いたので、DGR の動作表示器が出ています（<b style="color:#e65c00">オレンジ</b>）。記録したら、すぐ右下の<b>復帰ボタン</b>で戻します。' : 'DGR の動作表示器が戻りました（黒）。',
    act: () => SIM.sogResetFlags('gr'), done: () => !S.relay.flags.gr, auto: () => SIM.sogResetFlags('gr') };

  ch('測る①　動作電流値試験', stReady, [
    { photo: 'tester_top', title: '動作電流値試験とは',
      text: () => `整定の電流（いまは <b>${tgt().io}A</b>）で、ちゃんと動くかを測ります。電圧を整定の150％（<b>${fmt(tgt().vt)}V</b>）かけたまま、電流をゆっくり上げて、<b>動いたときの電流</b>を読みます。<br>管理値：<b>${fmt(tgt().ioLo, 3)}〜${fmt(tgt().ioHi, 3)}A</b>（整定の ±10％）`,
      why: 'SOG 取扱説明書 p.31 の試験条件と管理値です。' },
    swStep('sw_contact', 'a', '接点／電圧切換を「接点」に', contactLab),
    swStep('sw_check', 'b', '動作確認を「接点確認」に', checkLab),
    rangeStep('v'), rangeStep('i'),
    setKey(true), vKnob, pKnob, setKey(false), startStep,
    { photo: 'tester_top', title: '電流をゆっくり上げる', widget: 'i', labels: { knob_i: '電流つまみ', meter_i: '電流計' },
      enter: (st) => { st.base = S.records.length; },
      text: (st) => {
        const r = lastRec('ccheck', st.base);
        if (r) return `ブザーが鳴りました。動作電流は <b>${fmt(r.I, 3)}A</b>。判定：<b class="${r.judge === 'ok' ? 'ls-good' : 'ls-bad'}">${r.judge === 'ok' ? '良' : '否'}</b>（管理値 ${fmt(tgt().ioLo, 3)}〜${fmt(tgt().ioHi, 3)}A）<br>記録は「記録・判定」タブにも残ります。`;
        return '<b>電流つまみ</b>を、ゆっくり上げます。ブザーが「ピー」と鳴ったときの電流計の値が<b>動作電流</b>です。▶ を少しずつ押すと確実です。';
      },
      done: (st) => !!lastRec('ccheck', st.base),
      auto: () => { const io = tgt().io; let x = 0; const id = setInterval(() => { x += io * 0.01; SIM.setKnob('i', x / SIM.iRange()); if (x > io * 1.3 || S.records.length && S.records[S.records.length - 1].kind === 'ccheck') clearInterval(id); }, 120); } },
    zeroStop, resetFlag,
  ], '動作電流値試験（何Aで動くか）');

  // ---------- 動作時間試験 ----------
  const iKnob130 = { photo: 'tester_top', title: '電流を 130％ に合わせる', widget: 'i', labels: { knob_i: '電流つまみ', meter_i: '電流計' },
    text: () => `<b>電流つまみ</b>で、電流計を <b>${fmt(tgt().io * 1.3, 2)}A</b>（整定の130％）に合わせます。`,
    done: () => T().set && near(SIM.meterValues().I, tgt().io * 1.3, tgt().io * 0.02), auto: () => SIM.setKnob('i', tgt().io * 1.3 / SIM.iRange()) };
  ch('測る②　動作時間試験', () => { stReady(); }, [
    { photo: 'tester_top', title: '動作時間試験とは',
      text: '電流を一気に入れて、制御装置が<b>何秒で動くか</b>を測ります。試験器は、トリップコードの接点が閉じた時間でカウンタを止めます。整定の 130％ と 400％ で測ります。ここでは 130％ をやります。' },
    swStep('sw_check', 'a', '動作確認を「トリップ」に', checkLab),
    swStep('sw_contact', 'a', '接点／電圧切換が「接点」か確かめる', contactLab),
    rangeStep('v'), { ...rangeStep('i'), done: () => SIM.iRange() === tgt().iRange130,
      text: () => `<b>電流レンジキー</b>で <b>${tgt().iRange130}A</b>レンジにします。いま：<b>${SIM.iRange()}A</b>`,
      auto: () => { for (let n = 0; n < 3 && SIM.iRange() !== tgt().iRange130; n++) SIM.press('irange'); } },
    setKey(true), vKnob, pKnob, iKnob130, setKey(false),
    { ...startStep, title: 'START を押して時間を測る', enter: (st) => { st.base = S.records.length; },
      text: (st) => {
        const r = lastRec('trip', st.base);
        if (r) return `制御装置が動いて、カウンタが止まりました。動作時間は <b>${fmt(r.time * 1000)} ms</b>。判定：<b class="${r.judge === 'ok' ? 'ls-good' : 'ls-bad'}">${r.judge === 'ok' ? '良' : '否'}</b>（${r.limit}）`;
        return '<b>START／STOP キー</b>を押します。制御装置が動くと、出力とカウンタが自動で止まります。';
      },
      done: (st) => !!lastRec('trip', st.base) },
    zeroStop, resetFlag,
    { photo: 'tester_top', title: 'ほかの試験',
      text: '400％の動作時間、動作電圧値、慣性特性、位相特性の試験も、同じ流れです。合わせる値と手順は、右の「<b>手順ガイド</b>」タブにまとめてあります。図つきの手順書もあります。',
      extra: () => h('div', { class: 'ls-links' }, [
        h('button', { type: 'button', onclick: () => { minimize(true); document.querySelector('[data-tab=guide]')?.click(); } }, '手順ガイドを開く'),
        h('a', { href: 'procedure.html', target: '_blank' }, '📘 手順書（図つき）'),
      ]) },
  ], '動作時間試験（130％で何秒で動くか）');

  // ---------- 戻す ----------
  ch('戻す', () => { stReady(); }, [
    { photo: 'tester_top', title: '補助電源を切る', target: 'aux_breaker',
      text: '試験が終わったら、まず<b>補助電源スイッチ</b>を切ります。',
      act: () => { if (T().running) SIM.press('start'); if (T().aux) SIM.toggle('aux'); }, done: () => !T().aux, auto: () => { if (T().aux) SIM.toggle('aux'); } },
    { photo: 'tester_top', title: '電源を切る', target: 'power',
      text: '試験器の<b>電源スイッチ</b>を切ります。',
      act: () => { if (T().power) SIM.toggle('power'); }, done: () => !T().power, auto: () => { if (T().power) SIM.toggle('power'); } },
    { photo: 'sog_terms', title: 'コードを外す', target: () => Object.keys(cordsOnTerminals()), need: true,
      text: '端子台から、試験器のコードを外します。<b>クリップをタップ</b>すると外れます。',
      act: (k) => { for (const [cord, c] of Object.entries(CORD)) if (c.clips.some(([t]) => t === k)) SIM.setWiring({ [cord]: 'none' }); },
      done: () => ['aux', 'volt', 'cur', 'trip'].every((k) => W()[k] === 'none'),
      auto: () => SIM.setWiring({ aux: 'none', volt: 'none', cur: 'none', trip: 'none' }) },
    { photo: 'sog_terms', title: 'VT の抵抗を測る', target: ['P1', 'P2'], need: true,
      text: '元に戻す前に、外していた <b>P1 と P2 の線の間の抵抗</b>をテスタで測ります。P1 と P2 の線をタップしてください。',
      act: () => {}, ok: '約 6Ω でした。0Ω（短絡）ではないので大丈夫です。',
      why: 'P1–P2 の間は開閉器の VT の巻線で、約 6Ω です。0Ω なら線が短絡していて、そのままつなぐと VT を傷めます。P1 と接地の間も 0Ω でないことを確かめます（SOG 取扱説明書 p.34・p.35）。' },
    { photo: 'sog_terms', title: 'P1 と P2 を元に戻す', target: ['P1', 'P2'], need: true,
      text: 'テープを外して、<b>P1（黒）と P2（白）</b>を元の端子につなぎます。ねじの締め付けも確かめます。タップしてください。',
      act: (k) => { L.off.delete(k); L.tape.delete(k); if (!L.off.size) SIM.setWiring({ existingP: 'connected' }); },
      done: () => W().existingP === 'connected',
      auto: () => { L.off.clear(); L.tape.clear(); SIM.setWiring({ existingP: 'connected' }); } },
    { photo: 'tester_jacks', title: '試験器のコードとアースを外す', target: 'earth',
      text: '試験器のコードを片づけて、最後に<b>アース</b>を外します。接地端子をタップしてください。',
      act: () => { L.plugs.clear(); SIM.setWiring({ earth: 'no' }); }, done: () => W().earth === 'no', auto: () => { L.plugs.clear(); SIM.setWiring({ earth: 'no' }); } },
    { photo: 'sog_panel', title: '整定と表示を確かめる', target: 'tap_io',
      text: '整定タップが、試験の前に記録した値のままか確かめます。動作表示器も出ていないことを確かめます。整定タップをタップしてください。',
      act: () => { S.relay.flags.gr = false; S.relay.flags.so = false; refresh(); }, ok: '整定は元のまま、表示も出ていません。' },
    { photo: 'pas_front', title: '開閉器をリセットする', target: 'ring_open',
      text: '開閉器は、トリップしたあとそのままでは入りません。先に<b>「切」のひも（緑）</b>を最後まで引いて、リセットします。',
      act: () => SIM.pasRope('open'), done: () => !S.pas.needReset || S.pas.closed, auto: () => SIM.pasRope('open'),
      wrong: { ring_close: 'トリップのあとは、「入」を引いても入りません。先に「切」のひもでリセットします。' } },
    { photo: 'pas_front', title: '開閉器を入れる', target: 'ring_close',
      text: '関係者に連絡してから、<b>「入」のひも（赤）</b>を引いて開閉器を入れます。',
      act: () => SIM.pasRope('close'), done: () => S.pas.closed, auto: () => SIM.pasRope('close') },
    { photo: () => S.pas.closed ? 'pas_back_on' : 'pas_back', title: '指針が「入」になったか見る', target: 'indicator',
      text: '開閉器の<b>指針が「入」</b>になったことを確かめます。指針をタップしてください。', ok: '指針は「入」です。' },
    { photo: 'sog_panel', title: '電源表示灯を見て終わり', target: 'led_power',
      text: '制御装置の<b>電源表示灯</b>が点いたことを確かめます（VT から電気が来た）。構内の受電を確かめて、関係者に連絡したら終わりです。',
      done: () => SIM.sogLamps().power, ok: 'おつかれさまでした！ これで試験は終わりです。' },
  ], '戻す：線を戻して開閉器を入れる');

  // =============================================================
  // 画面
  // =============================================================
  const FLAT = [];
  CH.forEach((c, ci) => c.steps.forEach((s, si) => FLAT.push({ ...s, ci, si })));
  let cur = 0, st = FLAT[0], miss = 0, okShown = false;
  let btnAgain, elNow, root, elHead, elBar, elPhoto, elImg, elSvg, gLive, gSpots, elTitle, elText, elWidget, elFb, elWhy, elExtra, btnPrev, btnNext, btnAuto, elMenu;

  function build() {
    root = h('aside', { class: 'lesson', id: 'lesson', hidden: true, 'aria-label': '練習モード' });
    elHead = h('div', { class: 'ls-ch' });
    const btnMenu = h('button', { type: 'button', class: 'ls-ico', title: '目次', onclick: () => { elMenu.hidden = !elMenu.hidden; } }, '目次');
    const btnMin = h('button', { type: 'button', class: 'ls-ico', title: '小さくする', onclick: () => minimize() }, '＿');
    const btnClose = h('button', { type: 'button', class: 'ls-ico', title: '閉じる', onclick: close }, '✕');
    const btnRestart = h('button', { type: 'button', class: 'ls-ico', title: '最初からやり直す', onclick: restart }, '↺ 最初から');
    const btnLink = h('button', { type: 'button', class: 'ls-ico', title: 'スマホなどもう1台に、制御装置と開閉器を出す', onclick: openLink }, '📱 2台で');
    elBar = h('i');
    elMenu = h('div', { class: 'ls-menu', hidden: true }, CH.map((c, ci) => h('button', { type: 'button', onclick: () => jump(ci) }, `${ci + 1}. ${c.title}`)));
    elImg = h('img', { alt: '' });
    elSvg = document.createElementNS(NS, 'svg');
    gSpots = sv('g'); gLive = sv('g');
    elSvg.append(gLive, gSpots);
    elPhoto = h('div', { class: 'ls-photo' }, [elImg, elSvg]);
    elNow = h('div', { class: 'ls-now' });
    elTitle = h('h3', { class: 'ls-title' });
    elText = h('div', { class: 'ls-text' });
    elWidget = h('div', { class: 'ls-widget' });
    elExtra = h('div');
    elFb = h('div', { class: 'ls-fb', role: 'status', 'aria-live': 'polite' });
    elWhy = h('details', { class: 'ls-why' });
    btnPrev = h('button', { type: 'button', class: 'ls-prev', onclick: () => go(cur - 1) }, '◀ もどる');
    btnAuto = h('button', { type: 'button', class: 'ls-auto', onclick: doAuto }, 'お手本');
    btnAgain = h('button', { type: 'button', class: 'ls-again', onclick: restart }, '↺ 最初から');
    btnNext = h('button', { type: 'button', class: 'ls-next' }, 'つぎへ ▶');   // 押したときの動きは tick() で決める
    root.append(
      h('div', { class: 'ls-top', onclick: (e) => { if (root.classList.contains('min') && e.target === e.currentTarget) minimize(false); } }, [elHead, btnLink, btnRestart, btnMenu, btnMin, btnClose]),
      h('div', { class: 'ls-bar' }, elBar), elMenu,
      h('div', { class: 'ls-body' }, [elNow, elPhoto, elTitle, elText, elWidget, elExtra, elFb, elWhy]),
      h('div', { class: 'ls-nav' }, [btnPrev, btnAuto, btnAgain, btnNext]),
    );
    document.body.append(root);
    const opener = h('button', { type: 'button', id: 'lesson-open', class: 'lesson-open', onclick: open }, '🎓 はじめての練習');
    document.querySelector('.top-ctrl')?.prepend(opener);
  }

  let started = false;
  function open() {
    if (!started) { started = true; CH[0].setup(); refresh(); enter(); }
    root.hidden = false; document.body.classList.add('lesson-on'); minimize(false); localStorage.setItem(KEY_SEEN, '1'); show(); }
  function restart() { jump(0); }
  function openLink() { const b = document.getElementById('link-open'); if (b) b.click(); }
  function close() { S.term = null; root.hidden = true; document.body.classList.remove('lesson-on'); }
  function minimize(v) { root.classList.toggle('min', v === undefined ? !root.classList.contains('min') : v); }
  function jump(ci) {
    elMenu.hidden = true;
    CH[ci].setup?.(); refresh();
    cur = FLAT.findIndex((s) => s.ci === ci);
    enter();
  }
  function go(i) {
    if (i < 0 || i >= FLAT.length) return;
    const dir = i > cur ? 1 : -1;
    cur = i;
    while (FLAT[cur].skip?.() && cur + dir >= 0 && cur + dir < FLAT.length) cur += dir;
    // もどるときは、その章の始めの状態から（あとの手順で状態が進んでいるため）
    if (dir < 0 && FLAT[cur].ci !== st.ci) { CH[FLAT[cur].ci].setup?.(); refresh(); cur = FLAT.findIndex((s) => s.ci === FLAT[cur].ci); }
    enter();
  }
  function enter() {
    st = FLAT[cur];
    st._ok = false; st._got = new Set(); miss = 0; okShown = false;
    st.enter?.(st);
    elFb.textContent = ''; elFb.className = 'ls-fb';
    show();
  }

  const targets = () => { const t = typeof st.target === 'function' ? st.target() : st.target; return t ? [].concat(t) : []; };
  const isDone = () => (st.done ? st.done(st) : st._ok);
  const isAction = () => !!(targets().length || st.done || st.choices);

  function show() {
    const c = CH[st.ci];
    elHead.textContent = `${st.ci + 1}. ${c.title}`;
    elNow.hidden = !c.now;
    elNow.className = 'ls-now' + (c.title.startsWith('測る') ? ' test' : '');
    elNow.innerHTML = c.now ? `いまやっていること：<b>${c.now}</b>` : '';
    elBar.style.width = `${((cur + 1) / FLAT.length) * 100}%`;
    elTitle.textContent = st.title;
    elWhy.hidden = !st.why;
    elWhy.replaceChildren(h('summary', {}, 'なぜ？'), h('div', { html: st.why || '' }));
    elExtra.replaceChildren(st.extra ? st.extra() : '');
    buildWidget();
    drawSpots();
    tick();
  }

  // ---------- 写真とタップする場所 ----------
  function photoName() { return typeof st.photo === 'function' ? st.photo() : st.photo; }
  let lastPhoto = null;
  function drawSpots() {
    const name = photoName(), m = PH[name];
    if (!m) return;
    if (lastPhoto !== name) { elImg.src = `photos/${name}.jpg`; lastPhoto = name; }
    elSvg.setAttribute('viewBox', `0 0 ${m.w} ${m.h}`);
    gSpots.replaceChildren();
    const tg = targets();
    const fs = m.w * 0.03;
    const showT = !st.quiz || miss >= 2;
    const tappable = isAction() && !st.choices;
    for (const [k, p] of Object.entries(m.spots)) {
      const x = p.x * m.w, y = p.y * m.h;
      const r = Math.min(m.w * 0.07, Math.max(m.w * 0.028, Math.max(p.w * m.w, p.h * m.h) * 0.55));
      const isT = tg.includes(k) && !(st.need && st._got.has(k));
      if (tappable) {
        const hit = sv('circle', { cx: x, cy: y, r: Math.max(r, m.w * 0.032), class: 'ls-hit', 'data-k': k }, gSpots);
        hit.addEventListener('click', (e) => { e.stopPropagation(); tap(k); });
      }
      if (isT && showT) sv('circle', { cx: x, cy: y, r, class: 'ls-ring' }, gSpots);
      const firstT = tg.find((t) => !(st.need && st._got.has(t)));
      const lab = st.labels?.[k] ?? (isT && showT && !TERM[k] && k === firstT ? (tg.length > 1 && st.groupLabel ? st.groupLabel : NAME[k]) : null);
      if (lab) {
        if (!isT) sv('circle', { cx: x, cy: y, r: r * 0.8, class: 'ls-mark' }, gSpots);
        label(gSpots, x, y, r, lab, fs, m, k.startsWith('reset_'));
      }
    }
  }
  function label(g, x, y, r, text, fs, m, side = false) {
    const above = y - r - fs * 1.6 > 0;
    let ty = above ? y - r - fs * 0.6 : y + r + fs * 1.3;
    const t = sv('text', { x, y: ty, 'font-size': fs, class: 'ls-lab', 'text-anchor': 'middle' }, null, text);
    const wEst = [...text].reduce((a, ch) => a + (ch.charCodeAt(0) < 0x2000 ? 0.58 : 1.0), 0) * fs;
    let tx = Math.min(Math.max(x, wEst / 2 + 6), m.w - wEst / 2 - 6);
    if (side) {
      // 下に出して、上の動作表示器に重ねない（右にはみ出すなら左へ寄せる）
      ty = Math.min(y + r + fs * 1.3, m.h - fs * 0.4);
      tx = Math.min(x, m.w - wEst / 2 - 6);
      t.setAttribute('y', ty);
    }
    t.setAttribute('x', tx);
    sv('rect', { x: tx - wEst / 2 - fs * 0.3, y: ty - fs * 1.0, width: wEst + fs * 0.6, height: fs * 1.35, rx: fs * 0.3, class: 'ls-labbg' }, g);
    g.append(t);
  }

  function tap(k) {
    if (!isAction() || st.choices) return;
    const tg = targets();
    if (tg.includes(k) && !(st.need && st._got.has(k))) {
      st._got.add(k);
      st.act?.(k);
      const all = !st.need || tg.every((t) => st._got.has(t));
      if (all) st._ok = true;
      if (st.repeat) fb('good', '○ 押しました。');
      else if (!all || (st.done && !st.done(st))) fb('good', '○ つぎもタップしてください。');
      else fb('good', '○ ' + (st.ok || 'できました。'));
      okShown = all;
      refresh();
      drawSpots();
      tick();
      return;
    }
    if (st.need && st._got.has(k)) { fb('good', 'そこはもう済んでいます。'); return; }
    miss++;
    const msg = st.wrong?.[k] ?? (TERM[k] ?? `そこは${NAME[k] ?? 'ちがう場所'}です。`);
    fb('bad', '× ' + msg + (miss >= 2 && st.quiz ? '　正しい場所を光らせました。' : ''));
    if (miss === 2 && st.quiz) drawSpots();
    elPhoto.classList.remove('shake'); void elPhoto.offsetWidth; elPhoto.classList.add('shake');
  }
  function fb(cls, text) { elFb.className = 'ls-fb ' + cls; elFb.textContent = text; }
  function doAuto() {
    if (st.choices) { st.auto?.(); fb('good', '発電機を選びました。'); tick(); return; }
    if (st.auto) st.auto.call(st);
    else for (const t of targets()) { st._got.add(t); st.act?.(t); }
    st._ok = true;
    refresh(); drawSpots(); tick();
  }

  // ---------- つまみ・選択肢 ----------
  let pcNow = null;
  function buildWidget() {
    pcNow?.stop(); pcNow = null;
    elWidget.replaceChildren();
    if (st.choices) {
      elWidget.append(h('div', { class: 'ls-choices' }, st.choices.map((c) => h('button', {
        type: 'button', class: 'ls-choice', onclick: (e) => {
          elWidget.querySelectorAll('.ls-choice').forEach((b) => b.classList.remove('good', 'bad'));
          e.currentTarget.classList.add(c.ok ? 'good' : 'bad');
          if (c.ok) { L.supplyChosen = true; SIM.setWiring({ supply: c.v }); fb('good', '○ ' + c.msg); }
          else { L.supplyChosen = false; fb('bad', '× ' + c.msg); }
          tick();
        },
      }, [h('span', { class: 'ls-icon' }, c.icon), h('span', {}, c.label)]))));
      return;
    }
    if (!st.widget) return;
    if (st.widget === 'zero') {
      elWidget.append(h('div', { class: 'ls-knob' }, [
        h('button', { type: 'button', onclick: () => SIM.setKnob('i', 0) }, '電流つまみを 0 に'),
        h('button', { type: 'button', onclick: () => SIM.setKnob('v', 0) }, '電圧つまみを 0 に'),
      ]));
      return;
    }
    const key = st.widget;
    const isP = key === 'p';
    const read = h('div', { class: 'ls-read' });
    // 位相は p＞0 が進み。右へなぞる／▶ で時計方向（遅れ）に回す
    const dirOf = (d) => (isP ? -d : d);
    let fine = key === 'i';                    // 電流は「細かく」から始める（動作値を探すため）
    const PER_PX = () => (fine ? 0.00025 : 0.0015) * (isP ? 2 : 1);
    const fill = h('i'), mark = h('b');
    const jog = h('div', { class: 'ls-jog', role: 'slider', tabindex: 0, 'aria-label': NAME['knob_' + key] }, [fill, mark, h('span', {}, '◀ ここを左右になぞって回す ▶')]);
    let drag = null;
    jog.addEventListener('pointerdown', (e) => { e.preventDefault(); try { jog.setPointerCapture(e.pointerId); } catch (_) { /* 取れなくても動かす */ } drag = e.clientX; jog.classList.add('on'); });
    jog.addEventListener('pointermove', (e) => {
      if (drag === null) return;
      const dx = e.clientX - drag; drag = e.clientX;
      SIM.setKnob(key, T()[key] + dirOf(dx) * PER_PX());
    });
    const end = () => { drag = null; jog.classList.remove('on'); };
    jog.addEventListener('pointerup', end); jog.addEventListener('pointercancel', end);
    jog.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { SIM.nudge(key, dirOf(1)); e.preventDefault(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { SIM.nudge(key, dirOf(-1)); e.preventDefault(); }
    });
    // ボタン：押すと少し、押したままだと続けて動く（長く押すと速くなる）
    const hold = (lab, d) => {
      const b = h('button', { type: 'button' }, lab);
      let timer = null, n = 0;
      const stepOnce = () => { const k = (fine ? 1 : 5) * (n > 15 ? 4 : 1); for (let j = 0; j < k; j++) SIM.nudge(key, dirOf(d)); n++; };
      const stop = () => { clearInterval(timer); timer = null; };
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); n = 0; stepOnce(); stop(); timer = setInterval(stepOnce, 90); });
      b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop); b.addEventListener('pointerleave', stop);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };
    const bFine = h('button', { type: 'button', class: 'ls-mode' });
    const showMode = () => { bFine.innerHTML = fine ? 'いまは<b>細かく</b>動きます（押すと大きく）' : 'いまは<b>大きく</b>動きます（押すと細かく）'; };
    bFine.addEventListener('click', () => { fine = !fine; showMode(); });
    showMode();
    elWidget.append(h('div', { class: 'ls-knob' }, [
      read,
      jog,
      h('div', { class: 'ls-fine' }, [hold(isP ? '◀ 進み' : '◀ 下げる', -1), hold(isP ? '遅れ ▶' : '上げる ▶', 1)]),
      bFine,
    ]));
    const pos = () => (isP ? (1 - T().p) / 2 : T()[key]);   // 帯の上の位置（0〜1、右が時計方向）
    // 位相の図：つまみを回すと矢印が動く
    if (window.PhaseChart) {
      const pcBox = h('div', { class: 'pc-box pc-small' });
      elWidget.append(h('details', { class: 'pc-in-lesson', open: true }, [h('summary', {}, '📐 位相の図（いまのつまみの位置）'), pcBox]));
      pcNow = window.PhaseChart.create(pcBox);
    }
    st._read = () => {
      const mv = SIM.meterValues();
      const v = { v: `${fmt(mv.V, 1)} V`, i: `${fmt(mv.I, 3)} A`, p: SIM.phaseText(mv.P) }[key];
      const set = { v: `${fmt(SIM.setV(), 1)} V`, i: `${fmt(SIM.setI(), 3)} A`, p: SIM.phaseText(SIM.setP()) }[key];
      read.innerHTML = `${{ v: '電圧計', i: '電流計', p: '位相計' }[key]}：<b>${v}</b>` + (mv.V || mv.I || T().set || T().running ? '' : `<small>（メーターは設定キーか出力中だけ動きます。つまみの位置：${set}）</small>`);
      const x = Math.max(0, Math.min(1, pos()));
      fill.style.width = (isP ? 0 : x * 100) + '%';
      mark.style.left = x * 100 + '%';
    };
  }

  // ---------- 写真の上に、いまの状態を描く ----------
  function drawLive() {
    const name = photoName(), m = PH[name];
    gLive.replaceChildren();
    if (!m) return;
    const sp = m.spots, X = (k) => sp[k].x * m.w, Y = (k) => sp[k].y * m.h, fs = m.w * 0.024;
    if (name === 'sog_front' || name === 'sog_panel') {
      const lp = SIM.sogLamps();
      if (lp.power) sv('circle', { cx: X('led_power'), cy: Y('led_power'), r: m.w * 0.012, class: 'ls-glow-g' }, gLive);
      for (const f of ['dgr', 'so']) {
        const k = 'flag_' + f;
        if (!sp[k]) continue;
        const on = S.relay.flags[f === 'dgr' ? 'gr' : 'so'];
        const fw = sp[k].w * m.w * 0.95, fh = sp[k].h * m.h * 0.8;
        sv('rect', { x: X(k) - fw / 2, y: Y(k) - fh / 2, width: fw, height: fh, rx: 4, fill: on ? '#ff7a00' : '#1b1b1b', stroke: on ? '#fff' : '#555', 'stroke-width': 3, style: 'pointer-events:none' }, gLive);
        sv('text', { x: X(k), y: Y(k) - fs * 0.9, 'font-size': fs * 0.85, fill: on ? '#fff' : '#9aa', 'text-anchor': 'middle', 'font-weight': 700, 'writing-mode': 'tb', style: 'pointer-events:none' }, gLive, on ? '動作' : '復帰');
      }
    }
    if (name === 'sog_terms') {
      const wr = m.w * 0.011;
      const tv = SIM.terminalView();
      for (const [t, col] of Object.entries(tv.wires)) {
        if (!sp[t]) continue;
        const x = X(t), y = Y(t);
        if (tv.off.includes(t)) {
          const dx = ['P1', 'Va'].includes(t) ? -m.w * 0.035 : t === 'Vb' ? 0 : m.w * 0.035;
          const path = `M${x + dx} ${m.h} C${x + dx} ${y + m.h * 0.3} ${x + dx * 1.6} ${y + m.h * 0.2} ${x + dx * 1.3} ${y + m.h * 0.12}`;
          sv('path', { d: path, stroke: '#555', 'stroke-width': wr + 4, fill: 'none', 'stroke-linecap': 'round' }, gLive);
          sv('path', { d: path, stroke: col, 'stroke-width': wr, fill: 'none', 'stroke-linecap': 'round' }, gLive);
          const ex = x + dx * 1.3, ey = y + m.h * 0.12;
          if (tv.tape.includes(t)) sv('rect', { x: ex - wr * 1.1, y: ey - wr * 0.6, width: wr * 2.2, height: wr * 2.6, rx: wr * 0.5, fill: '#2b2b2b', stroke: '#888', 'stroke-width': 2 }, gLive);
          else sv('circle', { cx: ex, cy: ey, r: wr * 0.5, fill: '#c98b2b' }, gLive);
          // 外した線もタップできるように、タップの当たりを線の先にも置く
          const hit = sv('circle', { cx: ex, cy: ey, r: m.w * 0.03, class: 'ls-hit' }, gLive);
          hit.addEventListener('click', (e) => { e.stopPropagation(); tap(t); });
          continue;
        }
        const yb = y + m.h * 0.04;
        sv('path', { d: `M${x} ${m.h} L${x} ${yb}`, stroke: '#555', 'stroke-width': wr + 4, fill: 'none' }, gLive);
        sv('path', { d: `M${x} ${m.h} L${x} ${yb}`, stroke: col, 'stroke-width': wr, fill: 'none' }, gLive);
      }
      Object.entries(cordsOnTerminals()).forEach(([t, c], n) => {
        if (!sp[t]) return;
        const x = X(t), y = Y(t), u = m.w;
        const g = sv('g', { transform: `translate(${x} ${y}) rotate(-12)` }, gLive);
        sv('path', { d: `M0 ${u * 0.1} C 0 ${u * 0.2} ${u * 0.025} ${u * 0.25} ${u * 0.03} ${m.h}`, stroke: '#333', 'stroke-width': wr + 3, fill: 'none' }, g);
        sv('path', { d: `M0 ${u * 0.1} C 0 ${u * 0.2} ${u * 0.025} ${u * 0.25} ${u * 0.03} ${m.h}`, stroke: c.col, 'stroke-width': wr, fill: 'none' }, g);
        sv('rect', { x: -u * 0.011, y: u * 0.012, width: u * 0.022, height: u * 0.09, rx: u * 0.005, fill: c.col, stroke: '#fff', 'stroke-width': 2 }, g);
        sv('rect', { x: -u * 0.008, y: -u * 0.018, width: u * 0.016, height: u * 0.034, rx: 2, fill: '#c0c4c8', stroke: '#555', 'stroke-width': 1.5 }, g);
        sv('text', { x: 0, y: u * (0.14 + (n % 2) * 0.045), 'font-size': fs * 0.75, class: 'ls-tag', 'text-anchor': 'middle' }, g, c.tag);
      });
      if (st.clip && !isDone()) {
        // 手に持っているクリップ（右下）
        const g = sv('g', { transform: `translate(${m.w * 0.9} ${m.h * 0.78}) rotate(-25)` }, gLive);
        sv('rect', { x: -m.w * 0.016, y: -m.h * 0.12, width: m.w * 0.032, height: m.h * 0.26, rx: 6, fill: st.clip.col, stroke: '#fff', 'stroke-width': 3 }, g);
        sv('rect', { x: -m.w * 0.011, y: -m.h * 0.2, width: m.w * 0.022, height: m.h * 0.09, rx: 3, fill: '#c0c4c8', stroke: '#555', 'stroke-width': 2 }, g);
        label(gLive, m.w * 0.86, m.h * 0.98, 0, st.clip.lab, fs, m);
      }
    }
    if (name === 'tester_jacks' || name === 'tester_top') {
      const plugged = new Set(L.plugs);
      for (const [k, c] of Object.entries(CORD)) if (W()[k] === CORD_OK[k] && L.plugs.has(c.jack)) plugged.add(c.jack);
      const col = { jack_volt: '#d32f2f', jack_cur: '#2e9e44', jack_trip: '#f2c200', jack_aux: '#888', jack_ac: '#333', earth: '#2e9e44' };
      for (const k of plugged) {
        if (!sp[k]) continue;
        const x = X(k), y = Y(k), r = Math.min(m.w * 0.03, Math.max(sp[k].w * m.w, sp[k].h * m.h) * 0.3);
        sv('path', { d: `M${x} ${y} C ${x} ${y - m.h * 0.2} ${x + m.w * 0.02} ${-m.h * 0.1} ${x + m.w * 0.03} ${-10}`, stroke: '#1d1d1d', 'stroke-width': r * 0.55, fill: 'none' }, gLive);
        sv('circle', { cx: x, cy: y, r: k === 'earth' ? r * 0.7 : r, fill: '#2a2a2a', stroke: col[k], 'stroke-width': r * 0.25 }, gLive);
      }
      const badge = (k, text, on) => {
        if (!sp[k]) return;
        const x = X(k), y = Y(k) + Math.max(sp[k].h * m.h * 0.6, m.h * 0.04) + fs;
        const wEst = [...text].reduce((a, ch) => a + (ch.charCodeAt(0) < 0x2000 ? 0.55 : 0.92), 0) * fs;
        sv('rect', { x: x - wEst / 2 - 4, y: y - fs, width: wEst + 8, height: fs * 1.3, rx: 4, fill: on ? '#0b7a3e' : '#333', opacity: 0.9 }, gLive);
        sv('text', { x, y: y, 'font-size': fs * 0.9, fill: '#fff', 'text-anchor': 'middle', 'font-weight': 700 }, gLive, text);
      };
      badge('power', T().power ? '入' : '切', T().power);
      badge('aux_breaker', T().aux ? '入' : '切', T().aux);
      badge('sw_contact', contactLab(T().contact), false);
      badge('sw_check', checkLab(T().check), false);
      badge('sw_source', T().src === 'b' ? '発電機' : '商用', false);
      if (SIM.testerOn() && W().plug === 'ok' && sp.polarity) sv('circle', { cx: X('polarity'), cy: Y('polarity'), r: m.w * 0.012, class: 'ls-glow-o' }, gLive);
      if (name === 'tester_top') {
        badge('key_vrange', SIM.vRange() + 'V', false);
        badge('key_irange', SIM.iRange() + 'A', false);
        if (T().set) sv('circle', { cx: X('key_set'), cy: Y('key_set'), r: m.w * 0.018, class: 'ls-glow-o' }, gLive);
        if (T().running) sv('circle', { cx: X('key_start'), cy: Y('key_start'), r: m.w * 0.024, class: 'ls-glow-g' }, gLive);
      }
    }
  }

  // ---------- 毎回の更新 ----------
  function tick() {
    if (!root || root.hidden || !st) return;
    syncTerm();
    elText.innerHTML = typeof st.text === 'function' ? st.text(st) : st.text;
    st._read?.();
    drawLive();
    const pn = photoName();
    if (pn !== lastPhoto && PH[pn]) drawSpots();
    const done = isDone();
    if (done && st.done && !okShown) { okShown = true; if (st.ok && !elFb.textContent.includes(st.ok)) fb('good', '○ ' + st.ok); else if (!elFb.textContent) fb('good', '○ できました。'); }
    const action = isAction();
    btnNext.disabled = action && !done;
    btnNext.classList.toggle('ready', !action || done);
    btnNext.textContent = cur === FLAT.length - 1 ? 'おわり' : 'つぎへ ▶';
    if (cur === FLAT.length - 1 && (!action || done)) btnNext.onclick = close; else btnNext.onclick = () => go(cur + 1);
    btnPrev.disabled = cur === 0;
    btnAuto.hidden = !action || done;
    btnAgain.hidden = cur !== FLAT.length - 1;
  }

  // ---------- はじめる ----------
  function init() {
    // タップする場所は photos/spots.js（tools/make_lesson_spots.py で作る）。ファイルを直接開いたときも読める
    const all = window.LESSON_PHOTOS || {};
    for (const n of PHOTOS) if (all[n]) PH[n] = all[n];
    if (PHOTOS.some((n) => !PH[n])) { console.warn('練習モードの写真の情報が足りません', PHOTOS.filter((n) => !PH[n])); return; }
    build();
    st = FLAT[0];
    setInterval(tick, 250);
    if (!localStorage.getItem(KEY_SEEN) && !new URLSearchParams(location.search).has('nolesson')) open();
  }
  window.LESSON = { open, close, jump, go: (i) => { cur = i; enter(); }, get cur() { return cur; }, get step() { return st; }, L, FLAT };
  init();
})();
