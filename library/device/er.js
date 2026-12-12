// 接地抵抗計（アナログ・電位差計式）の「各部の名前」。位置は模型の er-model.js の mount と term から。
import { createEarthTester } from './er-model.js';

let M = null;
export const DEVICE = {
  id: 'er',
  name: '接地抵抗計（アナログ）',
  lead: '接地極と大地の間の抵抗を、補助の接地棒 2 本を使って測る測定器です（3 極法）。3D の部品か右の一覧を押すと、その部分が光って、何をするところかが出ます。',
  make: async () => { M = createEarthTester(); const pos = (v, dy = 0.012) => [v.x, v.y + dy, v.z];
    // 部品の位置は模型から取る
    DEVICE.parts.forEach((p) => { if (p.from) p.at = p.from(M, pos); });
    return { root: M.root, ready: Promise.resolve(), set: (o) => M.set(o) };
  },
  initial: { sw: 'O', press: false, dial: 10, needle: 0 },
  camera: { pos: [0.02, 0.42, 0.3], target: [0, 0.11, 0], dir: [0, 1, 0.55], near: 0.2, min: 0.15, max: 1 },
  parts: [
    { id: 'term', name: '測定端子 E・P・C', from: (m, pos) => pos(m.term('P'), 0.006),
      what: 'リード線をつなぐ端子。E は測る接地極、P は電位を見る補助の接地棒、C は電流を流す補助の接地棒へ。',
      how: '測る接地極から一直線に、P を 5〜10m、そこから C をさらに 5〜10m の所に打ち込む。リード線は E＝緑、P＝黄、C＝赤が多い。',
      note: '測る接地線は、接地端子盤で機器側から切り離してから測る（ほかの接地とつながったままだと正しく測れない）。' },
    { id: 'meter', name: '指示計（検流計・電圧計・電池）', from: (m, pos) => pos(m.mount.meter, 0.008),
      what: '1 本の針で、測定中は検流計（◇ が釣り合いの位置）、V では地電圧、B では電池の具合を示す。',
      how: '抵抗を測るときは、押しボタンを押しながら針が ◇ に来るように目盛ダイヤルを回す。',
      tries: [{ label: '釣り合った', set: { needle: 0 }, say: '針が ◇（真ん中）：釣り合いました。このときの目盛ダイヤルの値を読みます。' }, { label: '釣り合っていない', set: { needle: 0.55 }, say: '針が右にふれる：まだ釣り合っていません。ダイヤルを回して ◇ に戻します。' }] },
    { id: 'zero', name: '零位調整ねじ', from: (m, pos) => pos(m.mount.zero, 0.006),
      what: '電源を入れていないときの針の位置を、目盛に合わせるねじ。',
      how: '使う前に、針が決まった位置にあるかを見る。ずれていればマイナスドライバーで合わせる。' },
    { id: 'sw', name: '切換スイッチ（B・V・Ω）', from: (m, pos) => pos(m.mount.sw, 0.006),
      what: 'B＝電池の確認、V＝地電圧の確認、Ω＝接地抵抗の測定。',
      how: '測る前に B で電池、V で地電圧を確かめてから Ω にする。',
      tries: [
        { label: 'B（電池）', set: { sw: 'B', press: false, needle: 0.82 }, say: 'B：針が右の青い帯に入れば電池は使えます。入らなければ電池を替えます。' },
        { label: 'V（地電圧）', set: { sw: 'V', press: false, needle: 0.08 }, say: 'V：地電圧を見ます。押しボタンは押しません。高いと正しく測れないので、目安を超えたら原因（ほかの機器の漏れ電流など）を見ます。' },
        { label: 'Ω（測定）', set: { sw: 'O', press: false, needle: 0 }, say: 'Ω：接地抵抗を測る位置です。押しボタンを押しながらダイヤルを回します。' },
      ] },
    { id: 'btn', name: '押しボタン（測定）', from: (m, pos) => pos(m.mount.btn, 0.012),
      what: '押している間だけ、測るための電流を流す。',
      how: 'Ω の位置で押したまま、目盛ダイヤルを回して針を ◇ に合わせる。離すと止まる。',
      tries: [{ label: '押す', set: { sw: 'O', press: true, needle: 0.45 }, say: '押すと針がふれます（まだ釣り合っていない）。押したままダイヤルを回します。' }, { label: '離す', set: { press: false, needle: 0 }, say: '離すと電流が止まり、針は戻ります。' }] },
    { id: 'dial', name: '目盛ダイヤル', from: (m, pos) => pos(m.mount.dial, 0.022),
      what: '回して検流計を釣り合わせる。釣り合ったときに指標の下にある目盛が、接地抵抗の値（Ω）。',
      how: '0〜1Ω は等しい目盛、その先は 1〜1000Ω の対数の目盛。大きく回してから、◇ の近くで細かく合わせる。',
      tries: [
        { label: '8Ω に合わせる', set: { press: true, dial: 8, needle: 0 }, say: '8Ω で釣り合い：A種（10Ω 以下）なら良です。' },
        { label: '60Ω に合わせる', set: { press: true, dial: 60, needle: 0 }, say: '60Ω：D種（100Ω 以下）なら良、A種なら不良です。' },
        { label: '離す', set: { press: false, needle: 0 }, say: '読み終わったら押しボタンを離します。' },
      ] },
    { id: 'index', name: '指標（赤い線）', from: (m, pos) => pos(m.mount.index, 0.006),
      what: 'ダイヤルの目盛を読むための線。この線の下の目盛を読む。',
      how: '真上から見て読む（斜めから読むとずれる）。' },
  ],
  test: { text: 'キュービクルの接地端子盤で A種・B種・D種の接地を切り離し、補助の接地棒を打って 3 極法で測る練習は、学習ラボで行います。', label: '接地抵抗の測定を練習する', href: 'https://pepefukuoka-hub.github.io/work/power-quality-lab/#er' },
  basis: [
    '電気設備技術基準の解釈 第17条：A種 10Ω 以下、B種 150/I Ω 以下（I は高圧側の1線地絡電流。混触時に 1 秒を超え 2 秒以内に遮断するなら 300/I、1 秒以内なら 600/I）、C種 10Ω 以下、D種 100Ω 以下（地絡時に 0.5 秒以内に遮断するなら C種 500Ω・D種 500Ω）',
  ],
};
