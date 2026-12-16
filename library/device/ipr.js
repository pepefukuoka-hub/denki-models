// マルチリレーテスタ（計器操作部・電源抵抗部の2台組）の「各部の名前」。
// 形は ipr-model.js（非常用発電機シミュレータから移したもの）。部品の位置は盤面の絵の座標（1000×734）から取る。
// 出典：メーカー公開の取扱説明書（第14版）p3・p8〜11・p17〜21、耐圧トランスの取扱説明書（第5版）p3〜8・p15〜26。
import { createIP3D } from './ipr-model.js';

let M = null;
// 盤面の座標 → 部品の位置。m＝計器操作部、p＝電源抵抗部
const P = (which, x, y) => (m) => { const v = m.at(which, x, y); return [v.x, v.y, v.z]; };

export const DEVICE = {
  id: 'ipr',
  category: '試験器',
  name: 'マルチリレーテスタ',
  lead: '過電流（OCR）・地絡（GCR・DGR）・過電圧・不足電圧の継電器を、1台で試験する試験器です。上が計器操作部、下が電源抵抗部で、2台を SC・RC のコードでつないで使います。別売の耐圧トランスをつなぐと、絶縁耐力試験（耐圧試験）の電源にもなります。3D の部品か右の一覧を押すと、その部分が光って、何をするところかが出ます。',
  make: async () => {
    M = createIP3D();
    // 机の上の高さに置いてある模型を、床（グリッド）の上に下ろす
    const { Box3 } = await import('three');
    M.group.updateMatrixWorld(true);
    M.group.position.y = -new Box3().setFromObject(M.group).min.y;
    DEVICE.parts.forEach((p) => { if (p.from) p.at = p.from(M); });
    return { root: M.group, ready: Promise.resolve(), set: (o) => { M.update(o, 1); } };
  },
  initial: { power: false, started: false, path: 'SET', contact: 'TRIP', meter: 25, resistance: 2, knob: 0, earth: false, current: 0, elapsed: 0, operated: false, mode: 'OCR', vrange: '12kV/150', volt: 0 },
  camera: { pos: [1.25, 1.05, 0], target: [-0.02, 0.06, 0], dir: [1, 1.4, 0], near: 0.2, min: 0.2, max: 2.5 },
  parts: [
    // ---------- 電源抵抗部 ----------
    { id: 'power', name: '主電源スイッチ（MAIN POWER）', from: P('p', 934, 469),
      what: '試験器全体の電源を入れる・切るスイッチ。左の赤いランプが主電源の表示。',
      how: '電圧電流調整器が 0 になっているのを確かめてから入れる。終わったら、調整器を 0 に戻し、STOP を押してから切る。',
      tries: [
        { label: '入れる', set: (s) => ({ power: true, earth: true }), say: '主電源ランプが点きました。POLARITY のランプは、電源の極性が合っていると点きます。' },
        { label: '切る', set: { power: false, started: false, current: 0, knob: 0, volt: 0 }, say: '主電源を切りました。切る前に調整器を 0 に戻すのが決まりです。' },
      ] },
    { id: 'polarity', name: '電源極性ランプ（POLARITY）', from: P('p', 860, 28),
      what: '使う電源（AC100V）の極性が正しいかを確かめるランプ。',
      how: '電源クリップコードの赤をライン側、青を接地側につなぐ。極性を逆にしたまま青側を接地に触れさせると、電源が短絡して危ない。',
      note: '耐圧試験でも、電源クリップコードの青線の接地側・非接地側を取り違えると短絡につながる（耐圧トランスの説明書 p15・16）。' },
    { id: 'line', name: '電源入力（AC LINE INPUT）', from: P('p', 934, 70),
      what: '試験器の電源（AC100V・最大2kVA）を入れるコネクタ。',
      how: '電源クリップコードで、現場の AC100V につなぐ。発電機を使うときは容量に余裕を持たせる。' },
    { id: 'reg', name: '電圧電流調整器（VOLTAGE REGULATOR）', from: P('p', 506, 478), r: 0.05,
      what: '出力の電流・電圧を、0 から少しずつ上げるための大きなつまみ。耐圧試験で 5kVA のスライダックを使わないときは、このつまみで高圧を上げる。',
      how: '必ず 0 から始めて、計器を見ながらゆっくり回す。最大は 20A まで（耐圧トランスの説明書 p26）。',
      tries: [
        { label: '0 に戻す', set: { knob: 0, current: 0, volt: 0 }, say: '調整器を 0 に戻しました。START の前と、試験の終わりはここに戻します。' },
        { label: '半分まで上げる', set: (s) => ({ knob: 50, current: s.started && s.mode !== 'PUN' ? 4.8 : 0, volt: s.started && s.mode === 'PUN' ? 60 : 0 }), say: 'START を押していないと出力は出ません。押してあれば、計器の針がふれます。' },
      ] },
    { id: 'start', name: 'START・STOP ボタン', from: P('p', 118, 656), r: 0.04,
      what: 'START で試験の出力を出し、STOP で止める。START の右のランプは、出力中に点く。',
      how: '主電源を入れ、調整器が 0 なのを確かめてから START。終わりは、調整器を 0 に戻してから STOP。',
      note: '高圧を出したまま急に STOP や主電源 OFF をすると、異常電圧で被試験物を壊すことがある（耐圧トランスの説明書 p21）。',
      tries: [
        { label: 'START', set: (s) => (s.power ? { started: true, elapsed: 0, operated: false } : {}), say: '主電源が入っていれば、出力を出せる状態になります（ランプが点く）。入っていなければ何も起きません。' },
        { label: 'STOP', set: { started: false, current: 0, volt: 0 }, say: '出力を止めました。' },
      ] },
    { id: 'ocrrange', name: 'OCR 出力電流切換（OCR CT RANGE）', from: P('p', 110, 510),
      what: 'OCR 試験の電流の大きさに合わせて、中の抵抗（0.5〜20Ω）を切り換える。抵抗が小さいほど大きな電流が出る。',
      how: '0.5Ω で 30秒 50A・連続 20A、2Ω で 30秒 25A・連続 10A、20Ω で 30秒 6A・連続 3A（第14版 p10）。試験する電流に合う、なるべく大きい抵抗を選ぶ。耐圧試験のときは 20Ω にしておく。',
      tries: [
        { label: '0.5Ω', set: { resistance: 0.5 }, say: '0.5Ω：30秒なら 50A、連続なら 20A まで。' },
        { label: '2Ω', set: { resistance: 2 }, say: '2Ω：30秒なら 25A、連続なら 10A まで。' },
        { label: '20Ω', set: { resistance: 20 }, say: '20Ω：30秒なら 6A、連続なら 3A まで。耐圧試験の準備ではこの位置。' },
      ] },
    { id: 'gcrrange', name: 'GCR・DGR 電流切換と保護ヒューズ', from: P('p', 130, 346), r: 0.04,
      what: '地絡の試験電流のレンジ（0.5A／2.4A）を切り換える。右は 3A の保護ヒューズ。',
      how: 'ZCT の一次側に流す試験電流に合わせる。耐圧試験のときは 0.5A にしておく。' },
    { id: 'vadj', name: '電圧要素の調整器と切換（VOLT ADJ.・OVR/UVR/DGR）', from: P('p', 865, 651), r: 0.04,
      what: '過電圧・不足電圧・地絡方向の試験で使う電圧を、別に調整するつまみと、その切換。',
      how: 'OVR・UVR・DGR の試験のときだけ使う。ほかの試験では切換を OFF にしておく（OFF では調整器が効かない）。' },
    { id: 'aux', name: '補助電源（AUX. POWER）', from: P('p', 910, 270), r: 0.05,
      what: '静止形の継電器の電源や、遮断器を動かす電源を出す。AC100V・DC24・48・110V を選べる。',
      how: 'つなぐときは補助電源のスイッチを切っておく。試験の出力を止めても、補助電源は出たままなので注意。' },
    { id: 'psc', name: 'SC・RC コネクタ（電源抵抗部）', from: P('p', 70, 130), r: 0.05,
      what: '計器操作部とつなぐコードの口。SC と RC の 2 本でつなぐ。',
      how: '2 台を並べて、SC は SC、RC は RC につなぐ。' },
    // ---------- 計器操作部 ----------
    { id: 'mode', name: '試験項目切換（TEST MODE）', from: P('m', 910, 647),
      what: '何の試験をするかを選ぶ。OCR・GCR・PUN（耐圧）・OVR・UVR・DGR の 6 つ。',
      how: '出力を止めてから切り換える。耐圧試験は PUN にする。',
      tries: [
        { label: 'OCR', set: { mode: 'OCR' }, say: 'OCR：過電流継電器の試験。電流は OCR のコネクタから出ます。' },
        { label: 'PUN（耐圧）', set: { mode: 'PUN' }, say: 'PUN：耐圧試験。PUN のコネクタから耐圧トランスへ一次電圧を送ります。START すると PUN のランプが点きます。' },
        { label: 'DGR', set: { mode: 'DGR' }, say: 'DGR：地絡方向継電器の試験。電流（GCR/DGR.A）と電圧（DGR.V）の両方を使います。' },
      ] },
    { id: 'conn', name: '出力・トリップのコネクタ（上の段）', from: P('m', 305, 58), r: 0.12,
      what: '左から EARTH SIDE、OVR/UVR/DGR.V（電圧）、PUN（耐圧トランスへ）、GCR/DGR.A（地絡電流）、OCR（過電流）、TRIP.T（継電器の動作を受ける）。下のランプは、使っている出力の表示。',
      how: '試験の種類に合わせて、付属のコードをつなぐ。PUN は耐圧コードで耐圧トランスの制御部につなぐ。' },
    { id: 'pun', name: 'PUN コネクタとランプ', from: P('m', 255, 90),
      what: '別売の耐圧トランスへ一次電圧（AC0〜120V）を送り、遮断回路をつなぐ口。下のランプは耐圧試験中に点く。',
      how: '耐圧コードで、耐圧トランスの制御部の PUN コネクタにつなぐ。試験項目切換を PUN にする。' },
    { id: 'am', name: '電流計と電流計レンジ（AM METER）', from: P('m', 182, 646),
      what: '左上の電流計（0.5級）と、そのレンジ切換（0.25〜50A の 8 レンジ）。',
      how: '目盛の 3 分の 2 あたりで読めるレンジを選ぶ。出力中は切り換えない。耐圧試験では一次電流の確認に使い、20A を超えないようにする。',
      tries: [
        { label: '25A', set: { meter: 25 }, say: '25A レンジ：OCR 試験でよく使うレンジ。' },
        { label: '50A', set: { meter: 50 }, say: '50A レンジ：耐圧試験の準備ではこの位置（耐圧トランスの説明書 p18）。' },
      ] },
    { id: 'vm', name: '電圧計と電圧計レンジ（VOLT METER）', from: P('m', 615, 646),
      what: '右上の電圧計（V と kV の目盛）と、そのレンジ切換（75・150・300・750V、耐圧用の 12kV/150）。',
      how: '耐圧試験では、耐圧トランスの一次電圧を読む。トランスの巻線比は 1:100 なので、電圧計の 100V が高圧側の 10,000V。',
      tries: [
        { label: '12kV/150 で 100V', set: { mode: 'PUN', vrange: '12kV/150', volt: 100 }, say: '針が 100V：耐圧トランスの高圧側は約 10,000V です（巻線比 1:100）。' },
        { label: '0 に戻す', set: { volt: 0 }, say: '電圧を下げました。' },
      ] },
    { id: 'path', name: '電流出力切換（CURRENT OUTPUT：TEST・SET）', from: P('m', 904, 344),
      what: 'SET は中の 0.25Ω の疑似負荷に流して電流を合わせる位置、TEST は継電器へ電流を流す位置。',
      how: 'SET で電流を合わせてから TEST にする。継電器の負担で電流が変わるので、TEST にしてからも電流計を見る。耐圧試験では TEST にしておく。',
      tries: [
        { label: 'SET', set: { path: 'SET' }, say: 'SET：疑似負荷で電流を合わせます。継電器には流れません。' },
        { label: 'TEST', set: { path: 'TEST' }, say: 'TEST：継電器へ電流を流します。' },
      ] },
    { id: 'contact', name: '接点構造切換（CONTACT MODE）', from: P('m', 904, 485),
      what: '継電器の動作をどう受けるかを選ぶ。TRIP 側は動作したら出力を止める、C.CHECK 側は出力を続けたまま知らせる。',
      how: '無電圧接点は a/b、OCR の電流引外しは AC.CT、電圧がある接点は AC.DC.V。出力中は切り換えない。耐圧試験では OFF。',
      tries: [
        { label: 'TRIP', set: { contact: 'TRIP' }, say: 'TRIP：動作時間を測るときの位置。動作したら出力が止まります。' },
        { label: 'C.CHECK', set: { contact: 'CHECK' }, say: 'C.CHECK：動作値・復帰値を見るときの位置。出力は止まりません。' },
      ] },
    { id: 'rt', name: 'R相・T相切換と電圧位相反転', from: P('m', 752, 625), r: 0.04,
      what: '上：OCR の出力相と、トリップを受ける相の切換（R／T）。下：DGR の電圧を同相（NORM）か逆相（REV）にする切換。',
      how: 'DGR の試験では NORM で動作、REV で不動作を確かめる。出力中は切り換えない。' },
    { id: 'counter', name: 'カウンタ（時間計）と RESET', from: P('m', 715, 120), r: 0.05,
      what: '継電器の動作時間を表示する。mSEC・SEC・Hz を切り換えられる。耐圧試験では、試験の経過時間を見るのに使う。',
      how: '試験の前に RESET で 0 に戻す。' },
    { id: 'earth', name: 'アース端子', from: P('m', 862, 24),
      what: '試験器の箱を接地する端子。',
      how: '付属の接地コード（緑）で接地につなぐ。耐圧試験では、試験器と耐圧トランスの両方を必ず接地する。' },
  ],
  test: {
    text: '別売の耐圧トランス（12kV・巻線比 1:100）と耐圧コードをつなぐと、PUN の位置で絶縁耐力試験ができます。被試験物の充電電流が 166mA 以下（2kVA 以下）なら、5kVA のスライダックなしで、この試験器の調整器で高圧を上げられます。耐圧トランスとほかのオプションは、下のボタンから見られます。',
    label: '耐圧トランス（オプション）を見る', href: './device.html?d=hvt',
  },
  basis: [
    '取扱説明書（第14版）p10・11：入力 AC100V・最大2kVA、電流計 0.25〜50A（0.5級）、電圧計 75〜750V（0.5級）、OCR 出力は 0.5Ω で 30秒 50A・連続 20A',
    '耐圧トランスの取扱説明書（第5版）p6：トランス部 AC0〜12,000V・417mA・5kVA・30分定格、巻線比 1:100、充電電流計 0〜50/500mA',
    '耐圧トランスの取扱説明書（第5版）p26：試験容量 2kVA 以下（充電電流 166mA 以下）なら、5kVA スライダックを使わずに本器の調整器で試験できる（調整器は最大 20A）',
  ],
};
