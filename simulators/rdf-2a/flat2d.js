// 平面の表示（3D と同じパネル印刷の上に、部品を実物の位置で描く）
// 部品の位置・大きさは tools/build_rdf2a.py・tools/build_dgcl_r3.py と同じ値（単位 mm）。
// 状態は sim.js（window.SIM）から読み、操作も SIM の関数で行う。
(() => {
  const SIM = window.SIM;
  const MODELS = '../../models/';
  const NS = 'http://www.w3.org/2000/svg';
  const DEG = Math.PI / 180;

  /** SVG の要素を作る */
  function s(tag, attrs = {}, children = []) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined) continue;
      if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
    }
    for (const c of children) if (c) e.appendChild(c);
    return e;
  }
  const title = (t) => s('title', { text: t });
  /** クリックできる部品にする（小さな部品は見えない当たり判定を広げる） */
  function clickable(g, fn, hit) {
    g.classList.add('f2-hit');
    if (hit) g.insertBefore(s('rect', { x: hit[0], y: hit[1], width: hit[2], height: hit[3], fill: 'transparent' }), g.firstChild);
    g.addEventListener('click', (e) => { e.preventDefault(); fn(); });
    return g;
  }
  /** ギザ付きの円（つまみ・ヒューズ） */
  function knurl(r, n, depth, fill) {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const rr = i % 2 ? r - depth : r;
      pts.push(`${(rr * Math.cos(a)).toFixed(2)},${(rr * Math.sin(a)).toFixed(2)}`);
    }
    return s('polygon', { points: pts.join(' '), fill });
  }
  const defs = () => s('defs', {}, [
    s('radialGradient', { id: 'f2-black', cx: '40%', cy: '35%', r: '70%' }, [
      s('stop', { offset: '0%', 'stop-color': '#5a5a5a' }), s('stop', { offset: '60%', 'stop-color': '#1d1d1d' }), s('stop', { offset: '100%', 'stop-color': '#0b0b0b' })]),
    s('radialGradient', { id: 'f2-chrome', cx: '35%', cy: '30%', r: '75%' }, [
      s('stop', { offset: '0%', 'stop-color': '#ffffff' }), s('stop', { offset: '45%', 'stop-color': '#b9bdc2' }), s('stop', { offset: '100%', 'stop-color': '#6b7076' })]),
    s('radialGradient', { id: 'f2-brass', cx: '35%', cy: '30%', r: '75%' }, [
      s('stop', { offset: '0%', 'stop-color': '#fff3c4' }), s('stop', { offset: '50%', 'stop-color': '#c9a24a' }), s('stop', { offset: '100%', 'stop-color': '#7a5a1c' })]),
    s('linearGradient', { id: 'f2-key', x1: 0, y1: 0, x2: 0, y2: 1 }, [
      s('stop', { offset: '0%', 'stop-color': '#ffffff' }), s('stop', { offset: '100%', 'stop-color': '#d6d4cc' })]),
    s('linearGradient', { id: 'f2-glass', x1: 0, y1: 0, x2: 1, y2: 1 }, [
      s('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': 0.35 }), s('stop', { offset: '40%', 'stop-color': '#ffffff', 'stop-opacity': 0.05 }),
      s('stop', { offset: '100%', 'stop-color': '#ffffff', 'stop-opacity': 0 })]),
    s('filter', { id: 'f2-shadow', x: '-30%', y: '-30%', width: '160%', height: '160%' }, [
      s('feDropShadow', { dx: 0.8, dy: 1.2, stdDeviation: 0.9, 'flood-color': '#000', 'flood-opacity': 0.45 })]),
    s('filter', { id: 'f2-glow', x: '-150%', y: '-150%', width: '400%', height: '400%' }, [
      s('feGaussianBlur', { stdDeviation: 1.4, result: 'b' }),
      s('feMerge', {}, [s('feMergeNode', { in: 'b' }), s('feMergeNode', { in: 'SourceGraphic' })])]),
  ]);

  // ===========================================================
  // RDF-2A 試験器
  // ===========================================================
  const W = 425, D = 302;
  const CONN = {
    voltage: [42.8, 40.7, 21.5, '#d23a2e', 7, '電圧出力／総合端子'], current: [112.5, 40.7, 21.5, '#2e9c5a', 5, '電流出力'],
    trip: [180.9, 40.7, 21.5, '#e4b821', 4, 'トリップ入力'], aux: [245.0, 36.0, 16.0, null, 3, '補助電源出力'],
    ac_input: [355.7, 36.0, 16.0, null, 3, '電源入力'],
  };
  const FUSES = [[42.8, 75.4], [111.6, 75.4], [355.7, 76.3]];
  const TOGGLES = { contact: [160.0, 75.4, '接点／電圧'], check: [200.9, 75.4, '動作確認（トリップ／接点確認）'], src: [320.9, 76.3, '電源切換（商用電源／発電機）'] };
  const METERS = { v: [32.6, 96.7, 146.0, 153.1], i: [155.8, 96.7, 269.2, 153.1], p: [279.5, 96.7, 392.9, 153.1] };
  const METER_SWING = 47, METER_R = 44;
  const KNOBS = { v: [87.0, 244.2, '電圧設定'], i: [175.3, 244.2, '電流設定'], p: [265.0, 244.2, '位相設定（時計方向＝LAG）'] };
  const KEYS = { vrange: [42.3, 268.3, 12.5, '電圧レンジ'], irange: [131.1, 268.3, 12.5, '電流レンジ'], inertia: [319.5, 268.7, 17.0, '慣性'], set: [345.0, 268.7, 17.0, '設定'] };
  const START = [378.5, 268.7, 11.5];
  const LCD = [324.0, 210.4, 380.0, 224.8];
  const CKEYS = { hz: [330.6, 'Hz'], left: [345.0, '▲／◀'], up: [359.0, '▲'], mode: [372.5, 'MODE'] };
  const VLEDS = [['1000', 234.0], ['500', 239.1], ['250', 244.2], ['25', 249.3]];
  const ILEDS = [['2.5', 244.2], ['0.5', 249.3]];
  const ZERO = [[89.3, 184.5], [212.0, 184.5], [335.7, 184.5]];

  function buildTester(host) {
    const svg = s('svg', { viewBox: `0 0 ${W} ${D}`, class: 'f2-svg', role: 'img', 'aria-label': 'RDF-2A の前面パネル' });
    svg.appendChild(defs());
    svg.appendChild(s('image', { href: MODELS + 'rdf-2a/textures/panel.png', x: 0, y: 0, width: W, height: D, preserveAspectRatio: 'none' }));
    const ref = {};

    // コネクタ
    for (const [, [x, y, r, ring, pins, name]] of Object.entries(CONN)) {
      const g = s('g', { transform: `translate(${x} ${y})`, filter: 'url(#f2-shadow)' }, [title(name)]);
      g.appendChild(s('circle', { r, fill: ring ?? '#8d9095' }));
      g.appendChild(s('circle', { r: r * 0.8, fill: 'url(#f2-chrome)' }));
      g.appendChild(s('circle', { r: r * 0.58, fill: '#151515' }));
      for (let i = 0; i < pins; i++) {
        const a = (i / pins) * Math.PI * 2 - Math.PI / 2, rr = pins > 3 ? r * 0.33 : r * 0.28;
        g.appendChild(s('circle', { cx: rr * Math.cos(a), cy: rr * Math.sin(a), r: r * 0.07, fill: 'url(#f2-brass)' }));
      }
      if (pins === 7) g.appendChild(s('circle', { r: r * 0.07, fill: 'url(#f2-brass)' }));
      svg.appendChild(g);
    }
    // ヒューズ
    for (const [x, y] of FUSES) {
      const g = s('g', { transform: `translate(${x} ${y})`, filter: 'url(#f2-shadow)' }, [title('ヒューズ')]);
      g.appendChild(s('circle', { r: 7.5, fill: 'url(#f2-chrome)' }));
      g.appendChild(knurl(6.2, 18, 0.5, 'url(#f2-black)'));
      g.appendChild(s('rect', { x: -3.5, y: -0.6, width: 7, height: 1.2, fill: '#000' }));
      svg.appendChild(g);
    }
    // 接地端子・パネルのねじ・零位調整
    svg.appendChild(s('g', { transform: 'translate(320.9 23.1)', filter: 'url(#f2-shadow)' }, [title('接地端子'),
      s('circle', { r: 5, fill: 'url(#f2-brass)' }), knurl(4.3, 14, 0.4, 'url(#f2-brass)'), s('circle', { r: 1.6, fill: '#6b5420' })]));
    for (const [x, y] of [[401.8, 195.6], ...ZERO]) {
      svg.appendChild(s('g', { transform: `translate(${x} ${y})` }, [s('circle', { r: 2.6, fill: 'url(#f2-chrome)' }), s('rect', { x: -1.8, y: -0.3, width: 3.6, height: 0.6, fill: '#555' })]));
    }
    // トグルスイッチ（奥＝上が a 側）
    ref.toggles = {};
    for (const [k, [x, y, name]] of Object.entries(TOGGLES)) {
      const lever = s('g', {}, [
        s('line', { x1: 0.6, y1: 0.8, x2: 0.6, y2: -10.2, stroke: '#000', 'stroke-width': 3.4, 'stroke-linecap': 'round', opacity: 0.35 }),
        s('line', { x1: 0, y1: 0, x2: 0, y2: -11, stroke: '#4d5257', 'stroke-width': 3.6, 'stroke-linecap': 'round' }),
        s('line', { x1: 0, y1: 0, x2: 0, y2: -11, stroke: '#c9cdd2', 'stroke-width': 2.6, 'stroke-linecap': 'round' }),
        s('line', { x1: 0, y1: 0, x2: 0, y2: -11, stroke: '#eef0f2', 'stroke-width': 1.0, 'stroke-linecap': 'round', opacity: 0.8 }),
        s('circle', { cx: 0, cy: -11, r: 2.4, fill: 'url(#f2-chrome)', stroke: '#3d4247', 'stroke-width': 0.5 })]);
      const g = s('g', { transform: `translate(${x} ${y})` }, [title(name + '（クリックで切り換え）'),
        s('polygon', { points: [0, 1, 2, 3, 4, 5].map((i) => `${4.6 * Math.cos(i * Math.PI / 3)},${4.6 * Math.sin(i * Math.PI / 3)}`).join(' '), fill: 'url(#f2-chrome)', filter: 'url(#f2-shadow)' }),
        s('circle', { r: 3, fill: '#9ca1a7' }), lever]);
      svg.appendChild(clickable(g, () => SIM.toggle(k), [-9, -16, 18, 32]));
      ref.toggles[k] = lever;
    }
    // 補助電源のブレーカー（5A）
    ref.aux = s('rect', { x: -4, y: -5.5, width: 8, height: 11, rx: 1.2, fill: 'url(#f2-key)', stroke: '#888', 'stroke-width': 0.3 });
    svg.appendChild(clickable(s('g', { transform: 'translate(245 76.3)', filter: 'url(#f2-shadow)' }, [title('補助電源出力のブレーカー（クリックで ON／OFF）'),
      s('rect', { x: -8.5, y: -8.5, width: 17, height: 17, rx: 1.5, fill: 'url(#f2-black)' }), ref.aux]), () => SIM.toggle('aux')));
    // 極性確認ランプ
    ref.pol = s('circle', { r: 3.6, fill: '#3a1405' });
    svg.appendChild(s('g', { transform: 'translate(320.9 47.6)' }, [title('極性確認ランプ'), s('circle', { r: 5.2, fill: 'url(#f2-chrome)' }), ref.pol]));
    // 電源スイッチ（ロッカー。上の「－」側を押し込むと ON）
    ref.powerTop = s('rect', { x: -8, y: -13.5, width: 16, height: 13.5, rx: 1.5, fill: '#2a2a2a' });
    ref.powerBot = s('rect', { x: -8, y: 0, width: 16, height: 13.5, rx: 1.5, fill: '#2a2a2a' });
    svg.appendChild(clickable(s('g', { transform: 'translate(391.5 53.2)', filter: 'url(#f2-shadow)' }, [title('電源スイッチ（クリックで ON／OFF）'),
      s('rect', { x: -10.75, y: -16.2, width: 21.5, height: 32.4, rx: 2, fill: '#0e0e0e' }), ref.powerTop, ref.powerBot,
      s('rect', { x: -0.6, y: -10, width: 1.2, height: 6, fill: '#f2f2f2' }),
      s('circle', { cx: 0, cy: 7, r: 2.4, fill: 'none', stroke: '#f2f2f2', 'stroke-width': 0.9 })]), () => SIM.toggle('power')));

    // メーター（針は面の中だけに描き、枠で下を隠す）
    ref.needles = {};
    for (const [k, [x0, y0, x1, y1]] of Object.entries(METERS)) {
      const cx = (x0 + x1) / 2, cy = y1 + 3;
      const clip = s('clipPath', { id: `f2-clip-${k}` }, [s('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0 })]);
      svg.appendChild(clip);
      const needle = s('g', {}, [
        s('line', { x1: 0, y1: 0, x2: 0, y2: -(METER_R + 3), stroke: '#111', 'stroke-width': 0.7 }),
        s('line', { x1: 0, y1: -(METER_R - 6), x2: 0, y2: -(METER_R + 3), stroke: '#c0221a', 'stroke-width': 0.8 })]);
      const holder = s('g', { transform: `translate(${cx} ${cy})` }, [needle]);
      svg.appendChild(s('g', { 'clip-path': `url(#f2-clip-${k})` }, [holder,
        s('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: 'url(#f2-glass)' })]));
      // 枠（下側は 9mm で針の軸を隠す）
      svg.appendChild(s('path', {
        d: `M${x0 - 3},${y0 - 3}H${x1 + 3}V${y1 + 9}H${x0 - 3}Z M${x0},${y0}V${y1}H${x1}V${y0}Z`,
        fill: '#1a1a1a', 'fill-rule': 'evenodd', filter: 'url(#f2-shadow)' }));
      svg.appendChild(s('rect', { x: cx - 6, y: y1 + 2.5, width: 12, height: 3, rx: 1.5, fill: '#2c2c2c' }));
      ref.needles[k] = needle;
    }

    // レンジ表示 LED
    const led = (x, y) => s('circle', { cx: x, cy: y, r: 1.6, fill: '#4a0d09' });
    ref.vleds = Object.fromEntries(VLEDS.map(([v, y]) => [v, led(41.9, y)]));
    ref.ileds = Object.fromEntries(ILEDS.map(([v, y]) => [v, led(131.1, y)]));
    for (const e of [...Object.values(ref.vleds), ...Object.values(ref.ileds)]) svg.appendChild(e);

    // キー
    ref.keys = {};
    for (const [k, [x, y, sz, name]] of Object.entries(KEYS)) {
      const face = s('rect', { x: -sz / 2, y: -sz / 2, width: sz, height: sz, rx: 1.5, fill: 'url(#f2-key)', stroke: '#9a988f', 'stroke-width': 0.3 });
      const g = s('g', { transform: `translate(${x} ${y})`, filter: 'url(#f2-shadow)' }, [title(name + 'キー'),
        s('rect', { x: -sz / 2 - 1.5, y: -sz / 2 - 1.5, width: sz + 3, height: sz + 3, rx: 1.8, fill: '#151515' }), face]);
      svg.appendChild(clickable(g, () => SIM.press(k)));
      ref.keys[k] = face;
    }
    ref.keys.start = s('circle', { r: START[2], fill: 'url(#f2-key)', stroke: '#9a988f', 'stroke-width': 0.3 });
    svg.appendChild(clickable(s('g', { transform: `translate(${START[0]} ${START[1]})`, filter: 'url(#f2-shadow)' }, [title('START／STOP'),
      s('circle', { r: START[2] + 2, fill: 'url(#f2-chrome)' }), ref.keys.start]), () => SIM.press('start')));
    // カウンタ（液晶と小さいキー）
    const [lx0, ly0, lx1, ly1] = LCD;
    svg.appendChild(s('rect', { x: lx0 - 1.5, y: ly0 - 1.5, width: lx1 - lx0 + 3, height: ly1 - ly0 + 3, rx: 0.8, fill: '#121212' }));
    ref.lcdBg = s('rect', { x: lx0, y: ly0, width: lx1 - lx0, height: ly1 - ly0, fill: '#7d876f' });
    ref.lcdMain = s('text', { x: lx1 - 2, y: ly0 + 9.4, 'text-anchor': 'end', 'font-size': 9.5, 'font-family': 'ui-monospace, Menlo, Consolas, monospace', 'font-weight': 700, fill: '#1d2418' });
    ref.lcdInd = ['PLL', 'msec', 'SEC', 'Hz', 'INERTIA'].map((t, i) => s('text', { x: lx0 + 2 + i * 10.6, y: ly1 - 1.2, 'font-size': 2.3, 'font-weight': 700, fill: '#1d2418', text: t }));
    svg.appendChild(s('g', {}, [ref.lcdBg, ref.lcdMain, ...ref.lcdInd]));
    for (const [k, [x, name]] of Object.entries(CKEYS)) {
      svg.appendChild(clickable(s('g', { transform: `translate(${x} 238.2)`, filter: 'url(#f2-shadow)' }, [title(name + ' キー'),
        s('rect', { x: -4, y: -4, width: 8, height: 8, rx: 1.2, fill: 'url(#f2-key)', stroke: '#888', 'stroke-width': 0.3 })]), () => SIM.press(k), [-6, -6, 12, 12]));
    }

    // つまみ（ドラッグ・ホイールで回す）
    ref.knobs = {};
    for (const [k, [x, y, name]] of Object.entries(KNOBS)) {
      const rot = s('g', {}, [
        knurl(21, 36, 0.6, '#161616'),
        s('circle', { r: 19.2, fill: '#202020' }),
        s('rect', { x: -0.45, y: -21, width: 0.9, height: 4, fill: '#f4f4f4' }),
        knurl(16.5, 14, 1.6, 'url(#f2-black)'),
        s('circle', { r: 14.6, fill: 'url(#f2-black)' }),
        s('rect', { x: -0.7, y: -14, width: 1.4, height: 9, rx: 0.5, fill: '#f4f4f4' })]);
      const g = s('g', { transform: `translate(${x} ${y})`, filter: 'url(#f2-shadow)', class: 'f2-knob' }, [title(name + '（ドラッグ・ホイールで回す。Shift で細かく）'), rot]);
      svg.appendChild(g);
      ref.knobs[k] = rot;
      knobDrag(g, k);
    }
    host.appendChild(svg);
    return ref;
  }

  /** つまみの操作（3D と同じ：右・上へドラッグで時計方向） */
  function knobDrag(g, key) {
    const span = key === 'p' ? 2 : 1, sign = key === 'p' ? -1 : 1;
    let drag = null;
    g.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, v0: SIM.S.tester[key] };
      g.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    g.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = drag.y - e.clientY;
      SIM.setKnob(key, drag.v0 + sign * (dx + dy) * (e.shiftKey ? 0.1 : 1) * span / 360);
    });
    const end = () => { drag = null; };
    g.addEventListener('pointerup', end);
    g.addEventListener('pointercancel', end);
    g.addEventListener('wheel', (e) => {
      e.preventDefault();
      SIM.setKnob(key, SIM.S.tester[key] + sign * (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 0.0005 : 0.004) * span);
    }, { passive: false });
  }

  const knobAngle = (key, v) => (key === 'p' ? -v * SIM.KNOB_ANGLE / 2 : -SIM.KNOB_ANGLE / 2 + v * SIM.KNOB_ANGLE);
  const cls = (id) => document.getElementById(id)?.classList;

  function updateTester(ref, cur, dt, extra) {
    const t = SIM.S.tester, mv = SIM.meterValues();
    const target = { v: mv.V / mv.vFull, i: mv.I / mv.iFull, p: 0.5 - mv.P / 380 };
    if (!cur.nd) cur.nd = { v: SIM.makeNeedle(cur.v), i: SIM.makeNeedle(cur.i), p: SIM.makeNeedle(cur.p) };   // 可動コイル形の針の動き
    for (const k of ['v', 'i', 'p']) {
      cur[k] = Math.min(1.04, Math.max(-0.03, cur.nd[k].step(target[k], dt)));
      ref.needles[k].setAttribute('transform', `rotate(${((cur[k] - 0.5) * 2 * METER_SWING).toFixed(2)})`);
      ref.knobs[k].setAttribute('transform', `rotate(${knobAngle(k, t[k]).toFixed(2)})`);
    }
    for (const [k, lever] of Object.entries(ref.toggles)) lever.setAttribute('transform', t[k] === 'a' ? '' : 'scale(1 -1)');
    ref.aux.setAttribute('y', t.aux ? -7.5 : -3.5);
    ref.powerTop.setAttribute('fill', t.power ? '#111' : '#333');
    ref.powerBot.setAttribute('fill', t.power ? '#333' : '#111');
    const blinkOn = Math.floor(performance.now() / 250) % 2 === 0;
    const lit = (id) => { const c = cls(id); return c?.contains('blink') ? blinkOn : !!c?.contains('on'); };
    const keyLit = (face, on, color) => { face.setAttribute('fill', on ? color : 'url(#f2-key)'); on ? face.setAttribute('filter', 'url(#f2-glow)') : face.removeAttribute('filter'); };
    keyLit(ref.keys.set, lit('k-set'), '#ffc35c');
    keyLit(ref.keys.inertia, lit('k-inertia'), '#ffc35c');
    keyLit(ref.keys.start, lit('k-start'), '#8dff7c');
    const ledSet = (e, on, color = '#ff2a1a', dim = '#4a0d09') => { e.setAttribute('fill', on ? color : dim); on ? e.setAttribute('filter', 'url(#f2-glow)') : e.removeAttribute('filter'); };
    ledSet(ref.pol, cls('lamp-pol')?.contains('on'), '#ffa126', '#3a1405');
    for (const [v, e] of Object.entries(ref.vleds)) ledSet(e, mv.on && Number(v) === mv.vFull);
    for (const [v, e] of Object.entries(ref.ileds)) ledSet(e, mv.on && Number(v) === mv.iFull);
    // 液晶（sim.js が書いた文字をそのまま写す）
    const off = cls('lcd')?.contains('off');
    ref.lcdBg.setAttribute('fill', off ? '#7d876f' : '#b9c9a0');
    const main = off ? '' : document.getElementById('lcd-main').textContent.trim();
    if (ref.lcdMain.textContent !== main) ref.lcdMain.textContent = main;
    ['ind-pll', 'ind-ms', 'ind-sec', 'ind-hz', 'ind-in'].forEach((id, i) => ref.lcdInd[i].setAttribute('opacity', !off && cls(id)?.contains('on') ? 1 : 0.1));
    // 数値表示・スイッチの状態
    extra.digital.hidden = !SIM.S.assist;
    if (SIM.S.assist) {
      const txt = `電圧 ${mv.V.toFixed(mv.vFull < 100 ? 2 : 1)}V ／ 電流 ${mv.I.toFixed(3)}A ／ 位相 ${
        Math.abs(mv.P) < 0.5 ? '0°' : (mv.P > 0 ? `進み${mv.P.toFixed(0)}°` : `遅れ${(-mv.P).toFixed(0)}°`)}`;
      if (extra.digital.textContent !== txt) extra.digital.textContent = txt;
    }
    const sw = '電源 ' + (t.power ? 'ON' : 'OFF') + '　｜　接点／電圧：' + (t.contact === 'a' ? '接点' : '電圧')
      + '　｜　動作確認：' + (t.check === 'a' ? 'トリップ' : '接点確認') + '　｜　電源切換：' + (t.src === 'a' ? '商用電源' : '発電機')
      + '　｜　補助電源 ' + (t.aux ? 'ON' : 'OFF');
    if (extra.sw.textContent !== sw) extra.sw.textContent = sw;
  }

  // ===========================================================
  // DGCL-R3-J SOG制御装置（取扱説明書 p.24 の図の目盛り 150×198）
  // ===========================================================
  const FW = 150, FH = 198, K = 1.05;   // K：実物の mm → 図の目盛り（おおよそ）
  const LED_POWER = [65.0, 64.0], LED_DIAG = [81.0, 64.0];
  const TAPS = { io: [16.5, 75.0, '動作電流整定タップ'], vo: [41.0, 75.0, '動作電圧整定タップ'], time: [16.5, 104.0, '動作時間整定タップ'] };
  const TEST = { gr: [64.0, 82.0, 'DGR 試験スイッチ'], so: [82.0, 82.0, 'SO 試験スイッチ'] };
  const DIAG_SW = [106.5, 85.0], PHASE_SW = [119.5, 61.5];
  const FLAGS = { gr: [139.0, 64.0, 'DGR'], so: [139.0, 100.0, 'SO'] };
  const TAP_ANGLES = [-150, -116, -82, -48];
  const TERMS = ['Z1', 'Z2', 'Y1', 'T', 'P1', 'P2', 'Va', 'Vb', 'Vc', 'Bc', 'B1', 'B2', 'B3', 'Kt', 'Lt'];
  const TERM_X0 = 9.0, TERM_PITCH = 9.4, TERM_Y = 182.0;

  function buildSog(host) {
    const svg = s('svg', { viewBox: `0 0 ${FW} ${FH}`, class: 'f2-svg', role: 'img', 'aria-label': 'SOG制御装置の前面パネル' });
    svg.appendChild(defs());
    svg.appendChild(s('image', { href: MODELS + 'dgcl-r3-j/textures/panel.png', x: 0, y: 0, width: FW, height: FH, preserveAspectRatio: 'none' }));
    const ref = {};
    // 取付ねじ
    for (const [x, y] of [[4.5, 5], [FW - 4.5, 5], [4.5, FH - 5], [FW - 4.5, FH - 5]]) {
      svg.appendChild(s('g', { transform: `translate(${x} ${y})` }, [s('circle', { r: 2.2, fill: 'url(#f2-chrome)' }), s('line', { x1: -1.4, y1: 0, x2: 1.4, y2: 0, stroke: '#555', 'stroke-width': 0.4 }), s('line', { x1: 0, y1: -1.4, x2: 0, y2: 1.4, stroke: '#555', 'stroke-width': 0.4 })]));
    }
    // 表示灯
    const led = ([x, y], name) => { const e = s('circle', { cx: x, cy: y, r: 2.3 * K, fill: '#3a0a08' }); svg.appendChild(s('g', {}, [title(name), s('circle', { cx: x, cy: y, r: 3.2 * K, fill: '#1a1a1a' }), e])); return e; };
    ref.power = led(LED_POWER, '電源表示灯');
    ref.diag = led(LED_DIAG, '自己診断表示灯');
    // 整定タップ（クリックで次の値へ）
    ref.taps = {};
    for (const [k, [x, y, name]] of Object.entries(TAPS)) {
      const rot = s('g', {}, [
        s('rect', { x: -0.65, y: -5.5, width: 1.3, height: 11, fill: '#000' }),
        s('rect', { x: -0.85, y: -6.6, width: 1.7, height: 5.2, fill: '#f4f4f4' })]);
      svg.appendChild(clickable(s('g', { transform: `translate(${x} ${y})`, filter: 'url(#f2-shadow)' }, [title(name + '（クリックで次のタップへ）'),
        s('circle', { r: 7.6, fill: 'url(#f2-black)' }), rot]), () => SIM.sogCycle(k)));
      ref.taps[k] = rot;
    }
    // 試験スイッチ
    for (const [k, [x, y, name]] of Object.entries(TEST)) {
      svg.appendChild(clickable(s('g', { transform: `translate(${x} ${y})`, filter: 'url(#f2-shadow)' }, [title(name + '（押すとトリップ出力。開閉器が開く）'),
        s('rect', { x: -6.6, y: -8.4, width: 13.2, height: 16.8, rx: 1, fill: '#0c0c0c' }),
        s('rect', { x: -4.5, y: -6.3, width: 9, height: 12.6, rx: 1.2, fill: 'url(#f2-black)', stroke: '#444', 'stroke-width': 0.3 })]), () => SIM.sogTest(k)));
    }
    // 自己診断スイッチ
    svg.appendChild(clickable(s('g', { transform: `translate(${DIAG_SW[0]} ${DIAG_SW[1]})`, filter: 'url(#f2-shadow)' }, [title('自己診断スイッチ'),
      s('rect', { x: -5.8, y: -5.8, width: 11.6, height: 11.6, rx: 0.8, fill: '#0c0c0c' }),
      s('rect', { x: -4.2, y: -4.2, width: 8.4, height: 8.4, rx: 1, fill: 'url(#f2-key)' })]),
      () => SIM.say('自己診断スイッチ：自己診断を任意に動かします（このシミュレータでは結果は常に正常）。')));
    // 動作位相切替スイッチ（上＝遅れ30°、下＝遅れ60°）
    ref.phase = s('rect', { x: -1.85, y: -5.2, width: 3.7, height: 4.2, rx: 0.5, fill: 'url(#f2-key)' });
    svg.appendChild(clickable(s('g', { transform: `translate(${PHASE_SW[0] + 1.5} ${PHASE_SW[1]})`, filter: 'url(#f2-shadow)' }, [title('動作位相切替スイッチ（クリックで切り換え）'),
      s('rect', { x: -2.4, y: -5.8, width: 4.8, height: 11.6, rx: 0.6, fill: '#0c0c0c' }), ref.phase]), () => SIM.sogCycle('phase'), [-6, -9, 12, 18]));
    // 動作表示器と表示復帰スイッチ
    ref.flags = {};
    for (const [k, [x, y, name]] of Object.entries(FLAGS)) {
      const flag = s('rect', { x: -3.9, y: -7.3, width: 7.8, height: 14.6, fill: '#2b2b2b' });
      svg.appendChild(s('g', { transform: `translate(${x - 3} ${y + 3})` }, [title(name + ' 動作表示器（動作すると橙色）'),
        s('rect', { x: -7.8, y: -12, width: 15.6, height: 24, rx: 1, fill: '#0c0c0c', filter: 'url(#f2-shadow)' }), flag,
        s('rect', { x: -7, y: -11.2, width: 14, height: 22.4, fill: 'url(#f2-glass)' })]));
      svg.appendChild(clickable(s('g', { transform: `translate(${x + 7} ${y + 12.5})`, filter: 'url(#f2-shadow)' }, [title(name + ' 表示復帰スイッチ'),
        s('circle', { r: 2.5, fill: 'url(#f2-black)' })]), () => SIM.sogResetFlags(k), [-4, -4, 8, 8]));
      ref.flags[k] = flag;
    }
    // 端子台
    const bw = TERM_PITCH * 15 + 4;
    svg.appendChild(s('rect', { x: FW / 2 - bw / 2, y: TERM_Y - 10, width: bw, height: 20, rx: 1, fill: '#161616', filter: 'url(#f2-shadow)' }));
    ref.terms = {};
    TERMS.forEach((n, i) => {
      const x = TERM_X0 + i * TERM_PITCH;
      svg.appendChild(s('rect', { x: x - TERM_PITCH / 2 - 0.4, y: TERM_Y - 10, width: 0.8, height: 20, fill: '#050505' }));
      const ring = s('circle', { cx: x, cy: TERM_Y, r: 4.1, fill: 'none', stroke: '#ffd400', 'stroke-width': 1.2, opacity: 0 });
      svg.appendChild(s('g', {}, [title(n + ' 端子'), s('circle', { cx: x, cy: TERM_Y, r: 3.1, fill: 'url(#f2-chrome)' }),
        s('line', { x1: x - 2, y1: TERM_Y, x2: x + 2, y2: TERM_Y, stroke: '#555', 'stroke-width': 0.5 }),
        s('line', { x1: x, y1: TERM_Y - 2, x2: x, y2: TERM_Y + 2, stroke: '#555', 'stroke-width': 0.5 }), ring]));
      ref.terms[n] = ring;
    });
    host.appendChild(svg);
    return ref;
  }

  function updateSog(ref) {
    const d = SIM.def(), t = SIM.taps(), R = SIM.S.relay, lamps = SIM.sogLamps();
    const blinkOn = Math.floor(performance.now() / 400) % 2 === 0;
    const ledSet = (e, on) => { e.setAttribute('fill', on ? '#ff3a22' : '#3a0a08'); on ? e.setAttribute('filter', 'url(#f2-glow)') : e.removeAttribute('filter'); };
    ledSet(ref.power, lamps.power);
    ledSet(ref.diag, lamps.diag === 'blink' ? blinkOn : !!lamps.diag);
    const tapRot = (k, list, v) => { const i = list.indexOf(v); if (i >= 0) ref.taps[k].setAttribute('transform', `rotate(${TAP_ANGLES[i] + 90})`); };
    tapRot('io', d.ioTaps, t.io);
    tapRot('vo', d.voTaps, t.vo);
    tapRot('time', d.timeTaps, t.time);
    ref.phase.setAttribute('y', t.phase === 'lag60' ? 1.0 : -5.2);
    for (const k of ['gr', 'so']) ref.flags[k].setAttribute('fill', R.flags[k] ? '#f08a1c' : '#2b2b2b');
    // 試験器のクリップをつないでいる端子（sim.js の端子台表示と同じ）
    const used = new Set([...document.querySelectorAll('#sog .terminal-strip span.used')].map((e) => e.textContent));
    for (const [n, ring] of Object.entries(ref.terms)) ring.setAttribute('opacity', used.has(n) ? 1 : 0);
  }

  // ===========================================================
  // 開閉器（PAS）：操作ハンドルの面（正面）と、背面の指針
  //   tools/build_pas_cld.py と同じ寸法（mm）。原点は本体の底面中央、上が −y（画面の上）
  // ===========================================================
  const HANDLE_IN = 28, POINTER = 35;
  function buildPas(host) {
    // 表示範囲：x −560〜560、高さ −620〜600（mm）。画面では y を反転
    const svg = s('svg', { viewBox: '-560 -620 1120 1080', class: 'f2-svg f2-pas', role: 'img', 'aria-label': '開閉器（PAS）' });
    svg.appendChild(defs());
    svg.appendChild(s('linearGradient', { id: 'f2-sky', x1: 0, y1: 0, x2: 0, y2: 1 }, [
      s('stop', { offset: '0%', 'stop-color': '#a9c4dc' }), s('stop', { offset: '100%', 'stop-color': '#dfe9f1' })]));
    svg.appendChild(s('rect', { x: -560, y: -620, width: 1120, height: 1080, fill: 'url(#f2-sky)' }));
    const Y = (z) => -z;   // 高さ → 画面の y
    const ref = {};
    const root = s('g', {});
    svg.appendChild(root);
    // 腕金と取付金具
    root.appendChild(s('rect', { x: -540, y: Y(600), width: 1080, height: 40, fill: '#8d9296', stroke: '#6b7074' }));
    root.appendChild(s('rect', { x: -100, y: Y(590), width: 200, height: 12, fill: '#9ea3a6' }));
    for (const x of [-45, 45]) root.appendChild(s('rect', { x: x - 6, y: Y(575), width: 12, height: 150, fill: '#9ea3a6' }));
    root.appendChild(s('rect', { x: -100, y: Y(428), width: 200, height: 12, fill: '#9ea3a6' }));
    // 口出線とゴムカバー（左＝電源、右＝負荷）
    for (const sx of [-1, 1]) {
      root.appendChild(s('path', { d: `M${sx * 175},${Y(285)} L${sx * 400},${Y(285)} L${sx * 540},${Y(130)}`, fill: 'none', stroke: '#111', 'stroke-width': 22, 'stroke-linejoin': 'round' }));
      for (let i = 0; i < 12; i++) {
        const x0 = sx * (175 + i * 14);
        root.appendChild(s('rect', { x: Math.min(x0, x0 + sx * 14), y: Y(285) - (i % 2 ? 31 : 36), width: 14, height: (i % 2 ? 62 : 72), rx: 3, fill: i % 2 ? '#141414' : '#262626' }));
      }
      root.appendChild(s('text', { x: sx * 400, y: Y(330), 'text-anchor': 'middle', 'font-size': 34, fill: '#334', text: sx < 0 ? '電源側' : '負荷側' }));
    }
    // 本体
    root.appendChild(s('rect', { x: -140, y: Y(140), width: 280, height: 140, rx: 8, fill: '#a9adab' }));
    root.appendChild(s('rect', { x: -170, y: Y(154), width: 340, height: 14, rx: 3, fill: '#9ca09e' }));
    root.appendChild(s('rect', { x: -155, y: Y(400), width: 310, height: 246, rx: 12, fill: '#b4b8b6', stroke: '#8f9391', 'stroke-width': 2 }));
    root.appendChild(s('rect', { x: -163, y: Y(416), width: 326, height: 22, rx: 8, fill: '#b9bdbb', stroke: '#8f9391', 'stroke-width': 2 }));
    root.appendChild(s('rect', { x: -130, y: Y(115), width: 170, height: 90, fill: '#d9dbd6', stroke: '#777', 'stroke-width': 2 }));
    root.appendChild(s('text', { x: -45, y: Y(80), 'text-anchor': 'middle', 'font-size': 18, fill: '#333', text: '銘板（練習用）' }));
    root.appendChild(s('rect', { x: 52, y: Y(90), width: 40, height: 40, fill: '#d8322b' }));
    root.appendChild(s('rect', { x: 92, y: Y(90), width: 40, height: 40, fill: '#2e9d4e' }));
    root.appendChild(s('text', { x: 72, y: Y(58), 'text-anchor': 'middle', 'font-size': 28, 'font-weight': 700, fill: '#fff', text: '入' }));
    root.appendChild(s('text', { x: 112, y: Y(58), 'text-anchor': 'middle', 'font-size': 28, 'font-weight': 700, fill: '#fff', text: '切' }));
    // 制御線
    root.appendChild(s('line', { x1: 90, y1: Y(0), x2: 90, y2: Y(-560), stroke: '#2b2b2b', 'stroke-width': 18 }));
    // 操作ハンドル（軸は高さ 255）
    const PZ = 255, L = 300;
    const hd = s('g', {}, [
      s('rect', { x: -L, y: -22, width: 2 * L, height: 44, rx: 10, fill: '#d7d9d6', stroke: '#9b9e9b', 'stroke-width': 3 }),
      s('circle', { cx: -L - 12, cy: 0, r: 20, fill: 'none', stroke: '#8c9196', 'stroke-width': 9 }),
      s('circle', { cx: L + 12, cy: 0, r: 20, fill: 'none', stroke: '#8c9196', 'stroke-width': 9 }),
      s('circle', { r: 26, fill: 'url(#f2-chrome)' })]);
    const hdHolder = s('g', { transform: `translate(0 ${Y(PZ)})` }, [hd]);
    root.appendChild(hdHolder);
    // 操作ひもと握り（クリックで引く）
    ref.ropes = {};
    for (const [nm, col, label] of [['close', '#d8322b', '「入」のひも'], ['open', '#2e9d4e', '「切」のひも']]) {
      const line = s('line', { stroke: '#f1efe6', 'stroke-width': 7 });
      const grip = s('rect', { width: 40, height: 90, rx: 14, fill: col, stroke: '#0005', 'stroke-width': 3 });
      const g = s('g', {}, [title(label + '（クリックで引く）'), line, grip]);
      root.appendChild(clickable(g, () => SIM.pasRope(nm)));
      ref.ropes[nm] = { line, grip, pull: 0 };
    }
    // 背面の指針（右上の小窓）
    const ptr = s('g', {}, [s('rect', { x: -6, y: -150, width: 12, height: 150, rx: 4, fill: '#f4d23a' }), s('circle', { r: 16, fill: '#5c6064' })]);
    svg.appendChild(s('g', { transform: 'translate(370 -500) scale(0.82)' }, [
      s('rect', { x: -200, y: -130, width: 400, height: 260, rx: 14, fill: '#2c2f33', stroke: '#fff', 'stroke-width': 6 }),
      s('text', { x: -195 + 14, y: -96, 'font-size': 28, fill: '#cfd3d6', text: '背面の指針' }),
      s('text', { x: -105, y: 10, 'text-anchor': 'middle', 'font-size': 78, 'font-weight': 700, fill: '#e0302a', text: '入' }),
      s('text', { x: 105, y: 10, 'text-anchor': 'middle', 'font-size': 78, 'font-weight': 700, fill: '#2fa44f', text: '切' }),
      s('g', { transform: 'translate(0 110)' }, [ptr])]));
    host.appendChild(svg);
    Object.assign(ref, { hd, ptr, root, PZ, L, hAng: HANDLE_IN, pAng: POINTER, shake: 0, prev: null });
    return ref;
  }
  function updatePas(ref, dt) {
    const P = SIM.S.pas;
    const prev = ref.prev ?? { closed: P.closed, needReset: P.needReset };
    if (prev.closed && !P.closed && P.needReset) ref.shake = 0.35;
    if ((prev.closed && !P.closed && !P.needReset) || (!P.closed && prev.needReset && !P.needReset)) ref.ropes.open.pull = 1;
    if (!prev.closed && P.closed) ref.ropes.close.pull = 1;
    ref.prev = { closed: P.closed, needReset: P.needReset };
    const hGoal = (P.closed || P.needReset) ? HANDLE_IN : -HANDLE_IN;
    const pGoal = P.closed ? -POINTER : POINTER;   // 画面：入＝左に傾く
    ref.hAng += (hGoal - ref.hAng) * Math.min(1, dt * (hGoal > ref.hAng ? 22 : 7));
    ref.pAng += (pGoal - ref.pAng) * Math.min(1, dt * 30);
    ref.hd.setAttribute('transform', `rotate(${ref.hAng.toFixed(2)})`);   // 画面の時計回り＝右の端が下がる＝「入」
    ref.ptr.setAttribute('transform', `rotate(${ref.pAng.toFixed(2)})`);
    ref.shake = Math.max(0, ref.shake - dt);
    ref.root.setAttribute('transform', ref.shake > 0 ? `translate(${((Math.random() - 0.5) * 14).toFixed(1)} ${((Math.random() - 0.5) * 8).toFixed(1)})` : '');
    const a = ref.hAng * DEG;
    for (const [nm, sx] of [['close', 1], ['open', -1]]) {
      const r = ref.ropes[nm];
      r.pull = Math.max(0, r.pull - dt * 2.5);
      const rx = sx * (ref.L + 12) * Math.cos(a), ry = -ref.PZ + sx * (ref.L + 12) * Math.sin(a) + 20;
      const gy = 380 + 50 * Math.sin(Math.min(1, r.pull) * Math.PI);
      r.line.setAttribute('x1', rx); r.line.setAttribute('y1', ry); r.line.setAttribute('x2', rx); r.line.setAttribute('y2', gy);
      r.grip.setAttribute('x', rx - 20); r.grip.setAttribute('y', gy);
    }
  }

  // ===========================================================
  // 組み立て
  // ===========================================================
  function init() {
    const tester = document.querySelector('.tester .panel');
    const tHost = document.createElement('div');
    tHost.className = 'flat2d flat-tester';
    tHost.innerHTML = '<div class="f2-case"></div><div class="stage-digital f2-digital" hidden></div><div class="stage-switches f2-switches"></div>'
      + '<div class="stage-nudge"><span>微調整</span>'
      + '<span>電圧 <button type="button" data-nudge="v:-1">◀</button><button type="button" data-nudge="v:1">▶</button></span>'
      + '<span>電流 <button type="button" data-nudge="i:-1">◀</button><button type="button" data-nudge="i:1">▶</button></span>'
      + '<span>位相 <button type="button" data-nudge="p:1" title="進み（LEAD）へ">◀進み</button><button type="button" data-nudge="p:-1" title="遅れ（LAG）へ">遅れ▶</button></span></div>';
    tester.parentNode.insertBefore(tHost, tester);
    const tRef = buildTester(tHost.querySelector('.f2-case'));
    const extra = { digital: tHost.querySelector('.f2-digital'), sw: tHost.querySelector('.f2-switches') };
    tHost.querySelector('.f2-case').appendChild(extra.digital);   // 数値表示はパネルの左下に重ねる
    tHost.querySelectorAll('[data-nudge]').forEach((b) => {
      const [key, dir] = b.dataset.nudge.split(':');
      let timer = null;
      const once = () => SIM.nudge(key, Number(dir));
      b.addEventListener('pointerdown', () => { once(); timer = setInterval(once, 80); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => clearInterval(timer)));
    });

    const sHost = document.createElement('div');
    sHost.className = 'flat2d flat-sog';
    sHost.innerHTML = '<div class="f2-sogcase"></div>';
    document.getElementById('col-sog').appendChild(sHost);
    const pHost = document.createElement('div');
    pHost.className = 'flat2d flat-pas';
    document.getElementById('col-pas').appendChild(pHost);
    const pRef = buildPas(pHost);
    const sRef = buildSog(sHost.querySelector('.f2-sogcase'));
    document.body.classList.add('flat2d-ok');

    const cur = { v: 0, i: 0, p: 0.5 };
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (tHost.offsetParent !== null) updateTester(tRef, cur, dt, extra);
      if (sHost.offsetParent !== null) updateSog(sRef);
      if (pHost.offsetParent !== null) updatePas(pRef, dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  init();
})();
