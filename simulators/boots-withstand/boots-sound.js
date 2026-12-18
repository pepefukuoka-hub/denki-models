// 長靴の耐電圧試験の音（Web Audio で合成。音のファイルは使わない）。
//   耐圧トランスのうなり：電源 60Hz の鉄心の磁わいで 120Hz（と 240Hz）。大きさは電圧の 2 乗くらい。
//   コロナの音：高い電圧（約 8kV から）で、電極や導線の先からジーという細かい音。
//   遮断：試験器のブザー（ブー）と、放電のバチッ。
// 大きさ・音色は練習用の目安。最初に画面に触れてから鳴る（ブラウザの決まり）。
// createBootsSound() → { resume(), update(hv, on), trip(), click() }
export function createBootsSound() {
  let ac = null, hum = null, hum2 = null, humG = null, cor = null, corG = null, master = null;
  function init() {
    if (ac) return;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
      humG = ac.createGain(); humG.gain.value = 0; humG.connect(master);
      hum = ac.createOscillator(); hum.type = 'sine'; hum.frequency.value = 120; hum.connect(humG); hum.start();
      const g2 = ac.createGain(); g2.gain.value = 0.35; g2.connect(humG);
      hum2 = ac.createOscillator(); hum2.type = 'triangle'; hum2.frequency.value = 240; hum2.connect(g2); hum2.start();
      // コロナ：白色雑音を高い音だけ通す
      const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.02 ? 1 : 0.35);
      cor = ac.createBufferSource(); cor.buffer = buf; cor.loop = true;
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3500;
      corG = ac.createGain(); corG.gain.value = 0;
      cor.connect(hp).connect(corG).connect(master); cor.start();
    } catch { ac = null; }
  }
  const ramp = (g, v) => { if (g) g.gain.setTargetAtTime(v, ac.currentTime, 0.08); };
  return {
    resume() { init(); if (ac?.state === 'suspended') ac.resume(); },
    update(hv, on) {
      if (!ac || ac.state !== 'running') return;
      const x = on ? Math.min(1.3, hv / 10000) : 0;
      ramp(humG, on ? 0.008 + 0.06 * x * x : 0);
      ramp(corG, on ? 0.05 * Math.max(0, Math.min(1, (hv - 8000) / 3000)) ** 2 : 0);
    },
    trip() {
      if (!ac || ac.state !== 'running') return;
      const t = ac.currentTime;
      // バチッ
      const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.03));
      const ng = ac.createGain(); ng.gain.value = 0.8; n.buffer = b; n.connect(ng).connect(master); n.start(t);
      // ブザー（ブー）
      const o = ac.createOscillator(), og = ac.createGain(); o.type = 'square'; o.frequency.value = 420;
      og.gain.setValueAtTime(0, t + 0.1); og.gain.linearRampToValueAtTime(0.07, t + 0.12); og.gain.setValueAtTime(0.07, t + 1.1); og.gain.linearRampToValueAtTime(0, t + 1.15);
      o.connect(og).connect(master); o.start(t + 0.1); o.stop(t + 1.2);
    },
    click() {
      if (!ac || ac.state !== 'running') return;
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = 1800; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.04);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.05);
    },
  };
}
