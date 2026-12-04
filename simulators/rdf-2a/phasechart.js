// =============================================================
// 位相特性の図（ベクトル図）を、試験器のつまみに合わせて動かす
//   ・赤い矢印 Vo：電圧つまみで長さが変わる（向きは基準＝右向き 0°）
//   ・青い矢印 Io：電流つまみで長さ、位相つまみで向きが変わる（上＝進み、下＝遅れ）
//   ・緑の扇形：動作する範囲の目安（整定の位相切替の管理値の真ん中）
//   ・オレンジの帯：位相特性試験の管理値（境目がこの帯に入れば良）
// 実際の個体の境目は出さない（答えになるため）。
// =============================================================
(() => {
  const SIM = window.SIM;
  if (!SIM) return;
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, parent, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    parent?.append(e);
    return e;
  };
  const DEG = Math.PI / 180;
  const W = 320, H = 300, CX = 150, CY = 150, R = 118;
  const P = (deg, r) => [CX + r * Math.cos(deg * DEG), CY - r * Math.sin(deg * DEG)];   // ＋＝進み（反時計回り）
  const sector = (a0, a1, r0, r1) => {
    const [x0, y0] = P(a0, r1), [x1, y1] = P(a1, r1), [x2, y2] = P(a1, r0), [x3, y3] = P(a0, r0);
    const big = Math.abs(a1 - a0) > 180 ? 1 : 0;
    return `M${x0} ${y0} A${r1} ${r1} 0 ${big} 0 ${x1} ${y1} L${x2} ${y2} A${r0} ${r0} 0 ${big} 1 ${x3} ${y3} Z`;
  };

  /** 図を作る。host に入れて、update() で毎回書き直す */
  function create(host, opts = {}) {
    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pc-svg', role: 'img', 'aria-label': '位相特性の図' }, host);
    const gStatic = mk('g', {}, svg), gLive = mk('g', {}, svg);
    const info = document.createElement('div');
    info.className = 'pc-info';
    host.append(info);
    let lastZone = '';

    function drawStatic(zone) {
      gStatic.replaceChildren();
      const lagMid = (zone.lag[0] + zone.lag[1]) / 2, leadMid = (zone.lead[0] + zone.lead[1]) / 2;
      // 動作域（目安）
      mk('path', { d: sector(-lagMid, leadMid, 0, R), fill: '#d8f3dc', stroke: 'none' }, gStatic);
      // 管理値の帯（遅れ側・進み側）
      mk('path', { d: sector(-zone.lag[1], -zone.lag[0], 0, R), fill: '#ffd9a8', opacity: 0.85 }, gStatic);
      mk('path', { d: sector(zone.lead[0], zone.lead[1], 0, R), fill: '#ffd9a8', opacity: 0.85 }, gStatic);
      // 目盛りの円と角度
      for (const r of [R * 0.5, R]) mk('circle', { cx: CX, cy: CY, r, fill: 'none', stroke: '#b8c0cc', 'stroke-width': 1 }, gStatic);
      for (let a = -180; a < 180; a += 30) {
        const [x, y] = P(a, R), [tx, ty] = P(a, R + 13);
        mk('line', { x1: CX, y1: CY, x2: x, y2: y, stroke: '#dde2ea', 'stroke-width': 1 }, gStatic);
        mk('text', { x: tx, y: ty + 4, 'font-size': 10, 'text-anchor': 'middle', fill: '#556' }, gStatic, `${Math.abs(a)}°`);
      }
      mk('text', { x: CX, y: 12, 'font-size': 11, 'text-anchor': 'middle', fill: '#2b63d0', 'font-weight': 700 }, gStatic, '↑ 進み（LEAD）');
      mk('text', { x: CX, y: H - 4, 'font-size': 11, 'text-anchor': 'middle', fill: '#c62828', 'font-weight': 700 }, gStatic, '↓ 遅れ（LAG）');
      const [lx, ly] = P(leadMid, R * 0.72), [gx, gy] = P(-lagMid, R * 0.72);
      mk('text', { x: lx, y: ly, 'font-size': 10, 'text-anchor': 'middle', fill: '#8a4b00' }, gStatic, `進み ${zone.lead[0]}〜${zone.lead[1]}°`);
      mk('text', { x: gx, y: gy, 'font-size': 10, 'text-anchor': 'middle', fill: '#8a4b00' }, gStatic, `遅れ ${zone.lag[0]}〜${zone.lag[1]}°`);
      const [zx, zy] = P((leadMid - lagMid) / 2, R * 0.38);
      mk('text', { x: zx, y: zy, 'font-size': 11, 'text-anchor': 'middle', fill: '#1b6b34', 'font-weight': 700 }, gStatic, '動作する範囲');
    }

    function arrow(g, deg, len, col, width, label, dim) {
      const [x, y] = P(deg, len);
      const op = dim ? 0.35 : 1;
      mk('line', { x1: CX, y1: CY, x2: x, y2: y, stroke: col, 'stroke-width': width, 'stroke-linecap': 'round', opacity: op }, g);
      const a = deg * DEG, s = 9 + width;
      const p1 = [x - s * Math.cos(a - 0.4), y + s * Math.sin(a - 0.4)], p2 = [x - s * Math.cos(a + 0.4), y + s * Math.sin(a + 0.4)];
      if (len > 6) mk('polygon', { points: `${x},${y} ${p1} ${p2}`, fill: col, opacity: op }, g);
      const [tx, ty] = P(deg, len + 14);
      mk('text', { x: tx, y: ty + 4, 'font-size': 13, 'font-weight': 700, 'text-anchor': 'middle', fill: col, opacity: op, 'paint-order': 'stroke', stroke: '#fff', 'stroke-width': 3 }, g, label);
    }

    function update() {
      const d = SIM.def(), t = SIM.taps(), T = SIM.S.tester;
      if (!d?.phaseSwitch) return;
      const zone = d.phaseSwitch.find((p) => p.id === t.phase) ?? d.phaseSwitch[0];
      if (zone.id + d.model !== lastZone) { drawStatic(zone); lastZone = zone.id + d.model; }
      gLive.replaceChildren();
      const tg = SIM.testTargets();
      const V = SIM.setV(), I = SIM.setI(), Pd = SIM.setP();
      const out = SIM.meterValues();
      const live = out.V > 0 || out.I > 0 || T.set || T.running;   // メーターが動いている（設定キー点灯中か出力中）
      // 長さ：整定の値が半径の半分（内側の円）になるように
      const lenV = Math.min(R, (V / tg.vset) * R * 0.5);
      const lenI = Math.min(R, (I / tg.io) * R * 0.5);
      const hot = T.lastKnob;
      arrow(gLive, 0, lenV, '#d32f2f', hot === 'v' ? 6 : 4, 'Vo', !live);
      arrow(gLive, Pd, lenI, '#2b63d0', hot === 'i' || hot === 'p' ? 6 : 4, 'Io', !live);
      // 位相の角度を弧で示す
      if (lenI > 10 && Math.abs(Pd) > 1) {
        const r = 30, [x0, y0] = P(0, r), [x1, y1] = P(Pd, r);
        mk('path', { d: `M${x0} ${y0} A${r} ${r} 0 ${Math.abs(Pd) > 180 ? 1 : 0} ${Pd > 0 ? 0 : 1} ${x1} ${y1}`, fill: 'none', stroke: '#2b63d0', 'stroke-width': 2, 'stroke-dasharray': '3 3' }, gLive);
      }
      mk('circle', { cx: CX, cy: CY, r: 4, fill: '#1d2430' }, gLive);
      // 動作域の中か（目安。実際の境目は個体ごとに少しずれる）
      const lagMid = (zone.lag[0] + zone.lag[1]) / 2, leadMid = (zone.lead[0] + zone.lead[1]) / 2;
      const inZone = Pd <= leadMid && Pd >= -lagMid;
      const enough = I >= tg.io && V >= tg.vset;
      const op = SIM.S.relay.latched;
      const ph = SIM.phaseText(Pd);
      info.innerHTML =
        `<div class="pc-row"><span class="pc-k" style="color:#d32f2f">■ 電圧つまみ</span>→ 赤い矢印の<b>長さ</b>：<b>${V.toFixed(0)} V</b>（整定 ${tg.vset.toFixed(0)} V で内側の円）</div>` +
        `<div class="pc-row"><span class="pc-k" style="color:#2b63d0">■ 電流つまみ</span>→ 青い矢印の<b>長さ</b>：<b>${I.toFixed(3)} A</b>（整定 ${tg.io} A で内側の円）</div>` +
        `<div class="pc-row"><span class="pc-k" style="color:#2b63d0">■ 位相つまみ</span>→ 青い矢印の<b>向き</b>：<b>${ph}</b>（左に回すと進み＝上、右に回すと遅れ＝下）</div>` +
        `<div class="pc-state ${op ? 'op' : inZone && enough ? 'in' : ''}">${op ? '制御装置が動作しました' : !live ? '出力していません（設定キーを点けるか START で矢印が濃くなります）' : inZone ? (enough ? '青い矢印が緑の範囲の中：大きさが足りれば動作します' : '向きは範囲の中。大きさ（電流・電圧）がまだ足りません') : '青い矢印が緑の範囲の外：動作しません'}</div>`;
    }
    update();
    const timer = setInterval(() => { if (host.isConnected && host.offsetParent !== null) update(); }, opts.interval ?? 120);
    return { update, stop: () => clearInterval(timer) };
  }

  window.PhaseChart = { create };

  // 試験器の下に「位相の図」を出す（開け閉めできる）
  if (SIM.ROLE !== 'relay') {
    const tester = document.querySelector('.tester');
    if (tester) {
      const det = document.createElement('details');
      det.className = 'phase-panel';
      det.innerHTML = '<summary>📐 位相の図（つまみを回すと矢印が動く）</summary>';
      const box = document.createElement('div');
      box.className = 'pc-box';
      det.append(box);
      tester.append(det);
      let chart = null;
      det.addEventListener('toggle', () => { if (det.open && !chart) chart = create(box); localStorage.setItem('rdf2a-phase-open', det.open ? '1' : ''); });
      if (localStorage.getItem('rdf2a-phase-open')) det.open = true;
    }
  }
})();
