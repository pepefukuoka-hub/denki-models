// 絶縁用ゴム長靴の耐電圧試験：手順・操作・計算（画面なし）。練習ページ（app.js）と作業員さんのゲーム（games/sagyouin）で共通に使う。
// createBootsCore({ train, say(text, cls), onStep(step), onChange() }) → { st, sim, step, stepIdx, STEPS, do(i), act(a), knob(v), tick(now), hvNow(), result(), reset(train) }
// 構成：マルチリレーテスタ＋耐圧トランス（巻線比 1:100）。長靴は充電電流が小さいので、5kVA のスライダックは使わず、
//   マルチリレーテスタの電圧電流調整器で高圧を上げる構成（耐圧トランスの取扱説明書 第5版 p26：試験容量 2kVA 以下）。
// 数値の出典：
//   試験電圧・時間：メーカー総合カタログ（絶縁用保護具耐電圧試験器のページ）の表「労働省告示 第144号・労働安全衛生規則 第351条 解釈例規より抜粋」
//     絶縁用ゴム長靴：新品 20,000V、定期検査 10,000V、試験時間 1 分間。
//   電圧の上げ方：JIS T 8010 の解説（規定電圧の 75% まで速やかに、その後は毎秒 1,000V で上げ、規定電圧で 1 分間）。
//   沿面距離（口のふちから水面まで）：JIS T 8010 附属書A（参考）の表。数値はこのページでは扱わない。
//   長靴の静電容量（充電電流）と、不良品の破壊電圧、ふちの沿面閃絡の電圧は、練習用の架空の値。
const F = 60;                 // 電源周波数（倉敷は 60Hz）
const C_BOOTS = 240e-12;      // 長靴 1 足の静電容量（架空）
const TEST_V = 10000;         // 定期検査の試験電圧
const HOLD = 60;              // 1 分間
const TRIP_MA = 50;           // 遮断電流（S.POINT ADJ. を Min にしたとき 50mA）

export function createBootsCore({ train = false, say: sayCb = () => {}, onStep = () => {}, onChange = () => {} } = {}) {
let st, sim, stepIdx, log;
let lastMsgCls = '';
const say = (t, cls = '') => { lastMsgCls = cls; sayCb(t, cls); };
const changed = () => onChange();
function reset(train = false) {
  st = {
    boots: 'look', flaw: null, water: 'none', sheet: false, sign: false, cords: {}, hvLead: false,
    ipr: { power: false, started: false, path: 'SET', contact: 'TRIP', meter: 25, resistance: 2, knob: 0, earth: false, current: 0, elapsed: 0, operated: false, mode: 'OCR', vrange: '75', volt: 0 },
    mA: 0, hvt: { range: '50', adj: 0.5 }, glow: 0,   // 前に使ったままの位置（準備の手順で合わせる）
    flash: null,
  };
  sim = {
    voltChoice: null, polarityOk: !train || Math.random() > 0.4, cutoffSet: false, cleared: false,
    defect: train && Math.random() < 0.45,
    flaw: null, flawFound: false, missedFlaw: false, breakdownV: 6500 + Math.random() * 3000,
    hold: 0, holdDone: false, maxRate: 0, rateWarn: false, overV: false, tripped: null, discharged: false,
    hist: [], lastHV: 0, ff: 1,
    sup: 1 + (Math.random() - 0.5) * 0.01,   // 商用電源の電圧（定格に対する比）。ゆっくりゆらぐ
  };
  // 訓練：ときどき、目で見て分かる不良（ひび・切り傷）がある長靴がまざる。見落とすと、加圧の途中で絶縁破壊する
  if (train && Math.random() < 0.3) {
    // 向きは、2 本が向き合う内側（すき間が狭くて 3D では見えない）をさける
    const boot = Math.random() < 0.5 ? 0 : 1, inner = boot === 0 ? Math.PI / 2 : -Math.PI / 2;
    const ang = inner + Math.PI * (0.3 + Math.random() * 1.4);   // 内側の ±54° をのぞく
    sim.flaw = { boot, kind: Math.random() < 0.6 ? 'crack' : 'cut', ang, h: 0.15 + Math.random() * 0.7 };
    st.flaw = sim.flaw;
  }
  stepIdx = 0; log = [];
  say('外観点検から始めます。', '');
  changed();
}

const STEPS = [
  { id: 'look', title: '1. 長靴の外観を見る', view: 'tank',
    text: '試験の前に、長靴の表と中を目で見ます。傷、ひび、穴、ふくらみ、べたつき（劣化）、汚れがないかを確かめます。中に砂や水気があれば取り除きます。目で見て不良なら、試験をせずに使うのをやめます。',
    basis: '安衛則 第351条：絶縁用保護具は 6 か月以内ごとに 1 回、絶縁性能を自主検査する。',
    do: [
      { label: '傷・ひび・穴・劣化なし', run: () => {
        if (sim.flaw) { sim.missedFlaw = true; sim.defect = true; sim.breakdownV = 3500 + Math.random() * 3000; log.push('注意：外観の不良（' + (sim.flaw.kind === 'crack' ? 'ひび' : '切り傷') + '）を見落とした'); }
        else log.push('外観：異常なし');
        next();
      } },
      { label: '不良がある（試験せず、使うのをやめる）', run: () => {
        if (!sim.flaw) return wrong('もう一度よく見てください。この長靴には、傷・ひび・穴は見当たりません。');
        sim.flawFound = true; log.push('外観：' + (sim.flaw.kind === 'crack' ? 'ひび' : '切り傷') + 'あり → 試験せず使用禁止');
        finish();
      } },
    ] },
  { id: 'volt', title: '2. 試験電圧を決める', view: 'tank',
    text: '6.6kV の高圧の電路（3,500V を超え 7,000V 以下）で使う絶縁用ゴム長靴の、6 か月ごとの定期検査です。何ボルトを何分かけますか。',
    basis: '総合カタログの表（告示 第144号・安衛則 第351条 解釈例規より抜粋）：絶縁用ゴム長靴は、新品 20,000V、定期検査 10,000V、どちらも 1 分間。',
    do: [
      { label: '6,000V・1 分', run: () => wrong('6,000V は、低圧用（AC3000V 級など）の絶縁用ゴム手袋の定期検査の値です。高圧用の長靴ではありません。') },
      { label: '10,000V・1 分', run: () => { sim.voltChoice = 10000; log.push('試験電圧：10,000V・1 分間（定期検査）'); next(); } },
      { label: '20,000V・1 分', run: () => wrong('20,000V は新品のときの値です。定期検査は 10,000V。それに、この耐圧トランスは最大 12,000V なので出せません。') },
    ] },
  { id: 'area', title: '3. 試験の区画をつくる', view: 'home',
    text: '試験する場所をロープやカラーコーンで囲い、「危険・耐電圧試験中・立入禁止」の表示を出します。関係者以外が近づかないようにします。',
    basis: '耐圧トランスの取扱説明書 p15：試験区画に、危険区域であることを明示するなど、安全処置を講じる。',
    do: [{ label: '区画と表示を置く', run: () => { st.sign = true; next(); } }] },
  { id: 'sheet', title: '4. トランス部の下に絶縁シートを敷く', view: 'trans',
    text: 'トランス部は大地から絶縁して置きます。トランス部の箱（E 端子）は、制御部の電流計を通って接地へつながるので、箱が大地にふれていると電流計が正しく読めません。',
    basis: '耐圧トランスの取扱説明書 p16：トランス部は大地と絶縁した状態で使う（DC1000V で 1000MΩ 以上）。地面が濡れているときは絶縁シートを敷く。',
    do: [{ label: '絶縁シートを敷いて、トランス部を載せる', run: () => { st.sheet = true; next(); } }] },
  { id: 'water', title: '5. 長靴を吊るして、水を入れる', view: 'tank',
    text: '長靴を吊りひもで支持棒から吊るし、水槽と長靴の中に水道水を入れます。長靴の中と外の水が電極になるので、中と外の水面を同じ高さにします。口のふちから水面までは、ふちを伝って放電（沿面放電）しない距離をあけます。',
    basis: 'JIS T 8010（水中試験）：供試品の内外面に規定の沿面距離を保ち、内外の水位を同一にする。電極は供試品の内外の水（水道水）。沿面距離の目安は JIS T 8010 附属書A（参考）の表で確認する（このページでは数値を扱わない）。',
    do: [
      { label: '長靴を吊るす', run: () => { st.boots = true; say('長靴を吊るしました。次に水を入れます。'); } },
      { label: 'ふちから距離をあけて、中と外を同じ高さに', run: () => { if (st.boots !== true) return say('先に長靴を吊るします。', 'warn'); st.water = 'ok'; log.push('水位：ふちから距離をあけ、内外同じ高さ（JIS T 8010 附属書A の表で確認）'); next(); } },
      { label: 'ふちぎりぎりまで入れる', run: () => { if (st.boots !== true) return say('先に長靴を吊るします。', 'warn'); st.water = 'high'; log.push('水位：ふちぎりぎり'); next(); } },
    ] },
  { id: 'earth', title: '6. 接地をとる', view: 'home',
    text: '外側の水（水槽）と、2 台の試験器を接地します。マルチリレーテスタは接地コード、耐圧トランスの制御部は EARTH コード、水槽は接地端子から接地へ。',
    basis: '耐圧トランスの取扱説明書 p20・22：本器は対接地間に高電圧を出力する。EARTH コードと接地コードは必ず接地へ接続する。',
    do: [
      { label: '水槽を接地', run: () => cord('tankEarth') },
      { label: 'マルチリレーテスタを接地', run: () => cord('iprEarth') },
      { label: '制御部を接地（EARTH コード）', run: () => cord('hvtEarth') },
    ],
    ok: () => st.cords.tankEarth && st.cords.iprEarth && st.cords.hvtEarth, auto: true },
  { id: 'wire', title: '7. 試験器を結線する', view: 'trans',
    text: 'トランス部と制御部、マルチリレーテスタをつなぎます。最後に、電源クリップコードを AC100V へ。高圧の導線は、トランス部の 12000V 端子から長靴の中の電極へ、短く、まっすぐ、地面や物にふれないように架空で張ります。',
    basis: '耐圧トランスの取扱説明書 p17・21・26（試験容量 2kVA までの結線）。高圧の導線は付属しないので事前に用意する。',
    do: [
      { label: 'TE コード（T.E ↔ E）', run: () => cord('te') },
      { label: '120V コード', run: () => cord('c120') },
      { label: '耐圧コード（PUN ↔ PUN）', run: () => cord('pun') },
      { label: '電源クリップコード（AC100V）', run: () => { if (!st.cords.pun) return say('電源は最後につなぎます。先に試験器どうしをつなぎます。', 'warn'); st.cords.supply = true; st.cords.supplyBlue = true; changed(); } },
      { label: '高圧の導線（12000V → 電極）', run: () => { st.hvLead = true; changed(); } },
    ],
    ok: () => ['te', 'c120', 'pun', 'supply'].every((k) => st.cords[k]) && st.hvLead, auto: true },
  { id: 'set', title: '8. スイッチを準備の位置にする', view: 'tester',
    text: 'マルチリレーテスタ：試験項目 PUN、電流出力 TEST、接点構造 OFF、電圧位相 NORM、電圧計 150V（耐圧の目盛は 12kV/150）・OUTPUT、電流計 50A、OCR 出力電流 20Ω、GCR/DGR 0.5A、補助電源 OFF、電圧電流調整器 0。耐圧トランス：電流計 500mA、S.POINT ADJ. は反時計方向いっぱい。',
    basis: '耐圧トランスの取扱説明書 p18「試験準備」の表。',
    dial: true, ok: () => setItems().every((x) => x.ok), auto: true,
    do: [{ label: 'まとめて合わせる', run: () => { Object.assign(st.ipr, { mode: 'PUN', path: 'TEST', meter: 50, resistance: 20, vrange: '12kV/150', knob: 0 }); st.hvt = { range: '500', adj: 1 }; next(); } }] },
  { id: 'cutoff', title: '9. 遮断電流を決める', view: 'trans',
    text: '試験中に絶縁が破れたら、この電流で出力を止めます。設定は、充電電流の 150% くらいが目安ですが、長靴の充電電流は 1mA 前後と小さく、設定の最小（50mA）より小さいので、S.POINT ADJ. を時計方向いっぱい（Min）にします。スライダックなしの構成では、166mA 以下にするのが決まりです。',
    basis: '耐圧トランスの取扱説明書 p6（遮断設定 50〜417mA）・p19（設定のしかた：高圧端子を接地と短絡し、電流を流して合わせ、2〜3 回確かめる）・p26（2kVA までは 166mA 以下）。充電電流 1mA 前後は練習用の目安。',
    dial: true, ok: () => sim.cutoffSet, auto: true,
    do: [{ label: '時計方向いっぱい（Min・50mA）にする', run: () => { st.hvt.adj = 0; sim.cutoffSet = true; log.push('遮断電流：Min（50mA）'); next(); } }] },
  { id: 'clear', title: '10. 人が離れたことを確かめる', view: 'home',
    text: '区画の中に人がいないこと、高圧の導線や水槽にだれもふれていないことを確かめ、「これから加圧します」と声をかけます。',
    basis: '高圧の試験は、充電部に近づかないことが第一。',
    do: [{ label: '確認した・声をかけた', run: () => { sim.cleared = true; next(); } }] },
  { id: 'power', title: '11. 主電源を入れて、電源の極性を見る', view: 'tester', panel: true,
    text: '操作盤で主電源を入れます。POLARITY（電源極性）のランプが点けば、電源クリップコードの赤・青が正しくつながっています。点かなければ、主電源を切ってから赤と青を入れ替えます。',
    basis: '耐圧トランスの取扱説明書 p15・16：極性が逆のまま青コード（トランスの 120V 側）を接地側にふれさせると、電源が短絡して非常に危険。',
    ok: () => st.ipr.power && sim.polarityOk, auto: true },
  { id: 'up', title: '12. START を押して、電圧を上げる', view: 'tester', panel: true,
    text: 'カウンタを RESET してから START。電圧電流調整器を回して、7,500V（電圧計 75V）までは速やかに、そこからは毎秒 1,000V（電圧計で毎秒 10V）くらいで、10,000V（電圧計 100V）まで上げます。上げながら充電電流計（mA）を見ます。',
    basis: 'JIS T 8010 の解説：規定電圧の 75% まで速やかに上げ、以降は毎秒 1,000V で上げる。巻線比 1:100（電圧計の 100V が高圧側の 10,000V）。',
    ok: () => sim.hold > 0 || sim.tripped, auto: true },
  { id: 'hold', title: '13. 10,000V で 1 分間', view: 'tank', panel: true,
    text: '10,000V（電圧計 100V）のまま 1 分間保ちます。電圧が下がったら調整器で戻します。電流が急に増える、遮断する、音や光が出る（放電）などがないかを見ます。',
    basis: '総合カタログの表：試験時間 1 分間。',
    ok: () => sim.holdDone || sim.tripped, auto: true },
  { id: 'down', title: '14. 電圧を下げて、止める', view: 'tester', panel: true,
    text: '調整器をゆっくり 0 に戻してから STOP、主電源を切ります。高圧を出したまま急に STOP や主電源 OFF をすると、異常な電圧が出て被試験物を壊すことがあります。',
    basis: '耐圧トランスの取扱説明書 p21。',
    ok: () => !st.ipr.power && !st.ipr.started, auto: true },
  { id: 'disch', title: '15. 放電する', view: 'tank',
    text: '放電棒（接地棒）を電極と長靴の中の水に当てて、残っている電荷を放電してから、導線を外し、長靴にさわります。',
    basis: '耐圧トランスの取扱説明書 p21：短絡放電棒などで、電荷を完全に放電する。',
    do: [{ label: '放電棒で放電した', run: () => { sim.discharged = true; st.glow = 0; st.rod = true; next(); } }] },
  { id: 'end', title: '16. 片付けと記録', view: 'home',
    text: '長靴を取り出して水を抜き、よく乾かします。結果を記録して、3 年間保存します。',
    basis: '安衛則 第351条：自主検査の結果を記録し、3 年間保存する。',
    do: [{ label: '記録して終わる', run: () => { st.rod = false; finish(); } }] },
];

function cord(k) { st.cords[k] = true; changed(); }
function wrong(t) { say('ちがいます。' + t, 'bad'); }
function next() {
  st.flash = null;
  stepIdx = Math.min(STEPS.length - 1, stepIdx + 1);
  const s = STEPS[stepIdx];
  if (!/ok|bad/.test(lastMsgCls)) say(s.panel ? '操作盤で進めます。' : '', '');
  onStep(s);
  changed();
}
// 8. 準備の位置：盤面で合わせる項目（c は 3D の操作部）。説明にある接点構造・補助電源などは、この模型では動かない
const MODES = ['OCR', 'GCR', 'PUN', 'OVR', 'UVR', 'DGR'], METERS = [50, 25, 10, 5, 2.5, 1, 0.5, 0.25], RS = [0.5, 1, 2, 5, 10, 15, 20], VR = ['12kV/150', '75', '300', '750'];
function setItems() {
  const s = st.ipr;
  return [
    { c: 'mode', t: '試験項目 PUN', now: s.mode, ok: s.mode === 'PUN' },
    { c: 'ipPath', t: '電流出力 TEST', now: s.path, ok: s.path === 'TEST' },
    { c: 'ipMeter', t: '電流計 50A', now: s.meter + 'A', ok: s.meter === 50 },
    { c: 'ipResistance', t: 'OCR 出力電流 20Ω', now: s.resistance + 'Ω', ok: s.resistance === 20 },
    { c: 'vrange', t: '電圧計 12kV/150', now: s.vrange, ok: s.vrange === '12kV/150' },
    { c: 'ipKnob', t: '電圧電流調整器 0', now: Math.round(s.knob) + '%', ok: s.knob === 0 },
    { c: 'hvRange', t: '耐圧トランスの電流計 500mA', now: st.hvt.range + 'mA', ok: st.hvt.range === '500' },
    { c: 'hvAdj', t: 'S.POINT ADJ. 反時計方向いっぱい（Max）', now: st.hvt.adj === 1 ? 'Max' : st.hvt.adj === 0 ? 'Min' : '途中', ok: st.hvt.adj === 1 },
  ];
}
const nextOf = (list, v, d = 1) => list[(list.indexOf(v) + d + list.length) % list.length];
function cycle(id, d = 1) {
  const s = st.ipr, step = STEPS[stepIdx];
  if (!step.dial) return say('いまは切り換えません（試験の途中で切り換えると、出力や目盛がくるいます）。', 'warn');
  if (id === 'mode') s.mode = nextOf(MODES, s.mode, d);
  else if (id === 'ipPath') s.path = s.path === 'TEST' ? 'SET' : 'TEST';
  else if (id === 'ipMeter') s.meter = nextOf(METERS, s.meter, d);
  else if (id === 'ipResistance') s.resistance = nextOf(RS, s.resistance, d);
  else if (id === 'vrange') s.vrange = nextOf(VR, s.vrange, d);
  else if (id === 'hvAdj') {
    if (step.id === 'cutoff') { st.hvt.adj = 0; if (!sim.cutoffSet) { sim.cutoffSet = true; log.push('遮断電流：Min（50mA）'); say('S.POINT ADJ. を時計方向いっぱい（Min・50mA）にしました。', 'ok'); } }
    else st.hvt.adj = st.hvt.adj === 1 ? 0 : 1;
  }
  changed();
}
function hvNow() { return st.ipr.started && st.ipr.power ? st.ipr.knob * 1.2 * 100 * sim.sup : 0; }   // 調整器 0〜100% → 一次 0〜120V → 高圧 0〜12,000V（電源電圧のゆらぎぶん動く）
function act(a) {
  const s = st.ipr, step = STEPS[stepIdx];
  if (a.startsWith('cycle:')) return cycle(a.slice(6));
  if (a.startsWith('cycle-:')) return cycle(a.slice(7), -1);   // 反時計回り
  if (a === 'range' && step.dial) { st.hvt.range = st.hvt.range === '500' ? '50' : '500'; changed(); return; }
  if (!step.panel) return say('いまは操作盤を使う手順ではありません。手順を先に進めます。', 'warn');
  if (a === 'power') {
    if (!s.power) {
      if (s.knob > 0) return say('調整器を 0 にしてから主電源を入れます。', 'warn');
      s.power = true; s.earth = sim.polarityOk;
      say(sim.polarityOk ? 'POLARITY のランプが点きました。極性はよいです。' : 'POLARITY のランプが点きません。電源の極性が逆です。主電源を切って、赤と青を入れ替えます。', sim.polarityOk ? 'ok' : 'bad');
    } else {
      if (s.knob > 0) return say('調整器を 0 に戻してから主電源を切ります。', 'warn');
      if (s.started && hvNow() > 200) { say('高圧を出したまま主電源を切ってはいけません。調整器を 0 に戻してから STOP、そのあと主電源です。', 'bad'); log.push('注意：高圧のまま主電源を切ろうとした'); return; }
      s.power = false; s.started = false; s.earth = false;
    }
  } else if (a === 'swap') {
    if (s.power) return say('主電源を切ってから入れ替えます。', 'warn');
    sim.polarityOk = !sim.polarityOk; say('電源クリップコードの赤と青を入れ替えました。もう一度主電源を入れて、ランプを確かめます。');
  } else if (a === 'reset') { if (s.started) return say('STOP してから RESET します。', 'warn'); s.elapsed = 0; sim.hold = 0; }
  else if (a === 'start') {
    if (!s.power) return say('主電源が入っていません。', 'warn');
    if (!sim.polarityOk) return say('極性が逆のままです。先に直します。', 'bad');
    if (s.knob > 0) return say('調整器を 0 にしてから START します。', 'warn');
    if (stepIdx < STEPS.findIndex((x) => x.id === 'up')) next();
    s.started = true; sim.tripped = null; st.flash = null; say('START しました。調整器をゆっくり上げます。', 'ok');
  } else if (a === 'stop') {
    if (hvNow() > 200) { say('高圧を出したまま急に STOP してはいけません。調整器を 0 に戻してから STOP します。', 'bad'); log.push('注意：高圧のまま STOP しようとした'); return; }
    s.started = false;
  } else if (a === 'range') { st.hvt.range = st.hvt.range === '500' ? '50' : '500'; }
  else if (a === 'ff') { sim.ff = sim.ff === 1 ? 6 : 1; }
  changed();
}
function knob(v) {
  if (!STEPS[stepIdx].panel) { say('いまは操作盤を使う手順ではありません。手順を先に進めます。', 'warn'); return false; }
  v = Math.max(0, Math.min(100, v));
  st.ipr.knob = v < 0.5 ? 0 : v;   // 0 のそば（目盛で 0 に見える所）は 0 にする。わずかに残って主電源が切れない、をなくす
  return true;
}
let last = null;
function tick(now) {
  if (last === null) last = now;
  const dt = Math.min(0.2, (now - last) / 1000) * sim.ff; last = now;
  // 商用電源の電圧のゆらぎ（平均 1、標準偏差 約 0.6％、時定数 約 8 秒の不規則な動き）。保持中は調整器で戻す
  { const tau = 8, sig = 0.006, h = Math.min(dt, 0.5);
    sim.sup += (1 - sim.sup) * h / tau + sig * Math.sqrt(2 * h / tau) * (Math.random() * 2 - 1) * 1.73; }
  const s = st.ipr, hv = hvNow();
  // 上げる速さ（7,500V を超えてからの 1 秒あたり）
  sim.hist.push({ t: now, v: hv }); while (sim.hist.length && now - sim.hist[0].t > 1000) sim.hist.shift();
  if (hv > 7600 && sim.hist.length > 2 && !sim.holdDone) {
    const rate = (hv - sim.hist[0].v) / ((now - sim.hist[0].t) / 1000 || 1);
    if (rate > 1600) { sim.maxRate = Math.max(sim.maxRate, rate); if (!sim.rateWarn) { sim.rateWarn = true; log.push('注意：75% から上を速く上げすぎた'); } say(`上げるのが速すぎます（毎秒約 ${Math.round(rate / 100) * 100}V）。75% から上は毎秒 1,000V くらいで。`, 'warn'); }
  }
  if (hv > 10500 && !sim.overV) { sim.overV = true; log.push('注意：10,500V を超えた'); say('試験電圧を超えています。100V（10,000V）に戻します。', 'warn'); }
  // 絶縁破壊・沿面閃絡
  let fault = null;
  if (s.started && st.water === 'high' && hv > 5500) fault = 'rim';
  if (s.started && sim.defect && hv > sim.breakdownV) fault = 'hole';
  if (fault && !sim.tripped) {
    sim.tripped = fault; st.flash = fault; sim.flashAt = now; s.started = false; s.operated = true;
    log.push(fault === 'rim' ? `${Math.round(hv / 100) * 100}V で口のふちに沿って放電（沿面閃絡）・遮断` : `${Math.round(hv / 100) * 100}V で絶縁破壊・遮断`);
    say(fault === 'rim'
      ? 'バチッ！ 口のふちを伝って放電し（沿面閃絡）、遮断電流で出力が止まりました。長靴の不良ではなく、水面がふちに近すぎたためです。調整器を 0 に戻してから、手順を進めます（記録は「試験やり直し」）。'
      : 'バチッ！ 長靴に穴があいて電流が急に増え、遮断電流（50mA）で出力が止まりました。この長靴は不合格です。調整器を 0 に戻してから、手順を進めます。', 'bad');
  }
  // 電流と表示
  const mA = s.started ? 2 * Math.PI * F * C_BOOTS * hv * 1000 * 1.04 : 0;
  st.mA = Math.min(mA, 500); st.glow = s.started ? Math.min(1, hv / 10000) : 0;
  s.volt = s.started ? hv / 100 : 0; s.current = s.started ? (mA / 1000) * 100 * 1.6 + 0.4 * (hv / 10000) : 0;   // 一次電流（A）。励磁ぶんを足した目安
  // 1 分間（9,800〜10,300V の間だけ数える）
  if (s.started && hv >= 9800 && hv <= 10300 && !sim.holdDone) {
    sim.hold += dt; s.elapsed = sim.hold;
    if (sim.hold >= HOLD) { sim.holdDone = true; log.push('10,000V・1 分間：異常なし'); say('1 分間たちました。異常はありません。調整器を 0 に戻してから STOP、主電源を切ります。', 'ok'); }
  } else if (s.started && sim.hold > 0 && hv < 9800 && !sim.holdDone) { say('電圧が下がっています（電源電圧のゆらぎ）。調整器で 100V（10,000V）に戻します。時間はその間止まります。', 'warn'); }
  else if (s.started && sim.hold > 0 && hv > 10300 && hv <= 10500 && !sim.holdDone) { say('電圧が上がっています（電源電圧のゆらぎ）。調整器を少し戻して 100V（10,000V）に合わせます。時間はその間止まります。', 'warn'); }
  const step = STEPS[stepIdx];
  if (step.auto && step.ok?.()) next();
  if (st.flash && now - (sim.flashAt || 0) > 1000) st.flash = null;
}
let verdict = null;
function finish() {
  const bad = sim.tripped === 'hole', redo = sim.tripped === 'rim';
  verdict = sim.verdict = sim.flawFound ? '不合格（外観不良・試験せず使用禁止）' : bad ? '不合格（使用禁止・廃棄）' : redo ? '試験やり直し（水位を直して再試験）' : sim.holdDone ? '合格' : '判定できない（1 分間の加圧をしていない）';
  say(`終わりました。結果：${verdict}`, bad || sim.flawFound ? 'bad' : sim.holdDone ? 'ok' : 'warn');
  changed();
}
function result() {
  if (!verdict) return null;
  return { verdict, date: new Date().toLocaleDateString('ja-JP'), log: [...log], notes: log.filter((x) => x.startsWith('注意')) };
}
reset(train);
return {
  get st() { return st; }, get sim() { return sim; }, get step() { return STEPS[stepIdx]; }, get stepIdx() { return stepIdx; }, STEPS,
  do(i) { STEPS[stepIdx].do?.[i]?.run(); changed(); }, act, knob, setItems, tick, hvNow, result,
  reset(t = train) { train = t; verdict = null; last = null; reset(t); onStep(STEPS[0]); },
};
}
