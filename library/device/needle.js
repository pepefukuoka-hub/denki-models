// 指針形の計器の針の動き（可動コイル形）。2 次の遅れ：少し遅れて追いかけ、少し行き過ぎてから止まる。
// 目安：固有振動数 約 1Hz・減衰比 0.62（行き過ぎ 約 8%、1 秒ほどで落ち着く）。数値は見た目の目安。
// createNeedle() → { step(target, dt) → いまの値, value, reset(x) }
export function createNeedle({ hz = 1.0, zeta = 0.62, x = 0 } = {}) {
  const wn = 2 * Math.PI * hz;
  let v = 0;
  return {
    step(target, dt) {
      dt = Math.min(Math.max(dt, 0), 0.25);
      for (let t = 0; t < dt; t += 0.008) {
        const h = Math.min(0.008, dt - t);
        v += (wn * wn * (target - x) - 2 * zeta * wn * v) * h;
        x += v * h;
      }
      return x;
    },
    get value() { return x; },
    reset(x0 = 0) { x = x0; v = 0; },
  };
}
