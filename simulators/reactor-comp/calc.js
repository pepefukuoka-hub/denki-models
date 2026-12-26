// 充電電流と補償の計算（画面なし）。電流は mA、電圧は kV。
export const CLASSES = {
  22: { name: '22kV', um: 23, k: 1.25, vt: 28.75, lv: 30, eq: '30',
    // 1 心あたり μF/km。寸法からの計算値（導体外径、絶縁体厚 7.0mm、内部半導電層 約 1mm、比誘電率 2.3）
    cable: { 60: 0.18, 100: 0.21, 150: 0.24, 200: 0.26, 250: 0.28, 325: 0.31 },
    tr: [[50, '1.5kVA'], [167, '5kVA'], [250, '7.5kVA']], l: [150, 200, 300] },
  6: { name: '6.6kV', um: 6.9, k: 1.5, vt: 10.35, lv: 10.35, eq: '13',
    // 1 心あたり μF/km。電線メーカーのカタログの参考値
    cable: { 22: 0.27, 38: 0.32, 60: 0.37, 100: 0.45, 150: 0.52, 200: 0.51, 250: 0.55, 325: 0.61 },
    tr: [[150, '13kV'], [200, '13kV'], [300, '13kV'], [500, '13kV']], l: [100, 200, 300] },
};
export const LOSS = 0.1;   // リアクトルの損失（容量の 1 割程度。同じ向きにならず打ち消せない）
// s = { cls, sq, len, phases, hz, tr（トランスの定格 mA）, n: [台数, …] }
export function solve(s, kv) {
  const c = CLASSES[s.cls], v = kv ?? c.vt;
  const uF = c.cable[s.sq] * s.len / 1000 * s.phases;
  const ic = 2 * Math.PI * s.hz * uF * v;                         // μF × kV = mA
  const il = s.n.reduce((a, n, i) => a + n * c.l[i], 0) * v / c.lv;
  const loss = il * LOSS, net = ic - il, it = Math.hypot(net, loss);
  return { v, uF, ic, il, loss, net, it, kva: v * it / 1000, rate: it / s.tr };
}
// トランスの 9 割以下に収まる組み合わせのうち、台数が最も少なく、次に電流が小さいもの
export function recommend(s, max = 4) {
  let best = null;
  for (let a = 0; a <= max; a++) for (let b = 0; b <= max - a; b++) for (let d = 0; d <= max - a - b; d++) {
    const n = [a, b, d], r = solve({ ...s, n }), t = a + b + d;
    if (r.rate <= 0.9 && (!best || t < best.t || (t === best.t && r.it < best.it))) best = { n, t, it: r.it };
  }
  return best?.n ?? null;
}
