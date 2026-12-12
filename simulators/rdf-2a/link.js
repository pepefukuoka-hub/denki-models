// =============================================================
// 2台以上で使う：この端末＝試験器（計算もこちら）、ほかの端末（スマホ・パソコン）＝継電器（SOG制御装置）と開閉器（PAS）
//   ・通信は PeerJS（WebRTC。2台が直接つながる。最初の仲介だけ PeerJS の公開サーバーを使う。無料・登録なし）
//   ・試験器側：「2台で使う」→ QR コードを表示 → スマホのカメラで読む
//   ・継電器側：URL の ?role=relay&room=XXXXXX で開く
//   ・送るもの：継電器側 → 試験器側は「操作」（整定・試験スイッチ・復帰・開閉器）
//              試験器側 → 継電器側は「状態」（整定・動作表示・表示灯・開閉器・結線・メッセージ）
// =============================================================
(function () {
  'use strict';
  const SIM = window.SIM;
  const PEERJS = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const QRLIB = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
  const PREFIX = 'denki-dgrsim-';
  const $ = (id) => document.getElementById(id);

  const loadScript = (src) => new Promise((ok, ng) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => ng(new Error('読み込めません: ' + src));
    document.head.appendChild(s);
  });
  const newCode = () => {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // 読み間違えやすい字（0/O、1/I）は使わない
    let r = '';
    for (let i = 0; i < 6; i++) r += c[Math.floor(Math.random() * c.length)];
    return r;
  };
  const status = (text, cls = '') => {
    const el = $('link-status');
    el.hidden = false;
    el.textContent = text;
    el.className = 'link-status ' + cls;
  };

  // -------------------------------------------------------------
  // 試験器側（iPad）
  // -------------------------------------------------------------
  let hostPeer = null;
  const conns = new Set();

  async function startHost() {
    $('link-modal').hidden = false;
    if (hostPeer) return;
    $('link-body').textContent = '準備しています…';
    try {
      await Promise.all([loadScript(PEERJS), loadScript(QRLIB)]);
    } catch (e) {
      $('link-body').textContent = 'ネットにつながっていないため、2台で使う準備ができません。';
      return;
    }
    let code = sessionStorage.getItem('dgrsim-room') || newCode();
    const open = () => {
      hostPeer = new window.Peer(PREFIX + code);
      hostPeer.on('open', () => {
        sessionStorage.setItem('dgrsim-room', code);
        showQr(code);
        status('2台モード：ほかの端末を待っています（部屋 ' + code + '）');
      });
      hostPeer.on('connection', (c) => {
        c.on('open', () => {
          conns.add(c);
          document.body.classList.add('paired');
          status('2台モード：' + conns.size + '台（継電器・開閉器の画面）とつながっています', 'ok');
          $('link-modal').hidden = true;
          SIM.say('継電器・開閉器の画面とつながりました。整定・試験スイッチ・操作ひもは、そちらで操作します。');
          send(c, true);
        });
        c.on('data', (msg) => {
          if (msg && msg.act) SIM.applyRemote(msg);
          else if (msg && msg.hello) send(c, true);
        });
        c.on('close', () => {
          conns.delete(c);
          if (!conns.size) {
            document.body.classList.remove('paired');
            status('2台モード：接続が切れました（相手の端末でもう一度開けば、つながり直します）', 'warn');
          }
        });
      });
      hostPeer.on('error', (e) => {
        if (e.type === 'unavailable-id') {   // ほかの人と部屋の番号がぶつかった
          hostPeer.destroy(); hostPeer = null; code = newCode(); open();
        } else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') {
          status('2台モード：仲介サーバーにつながりません。ネットの接続を確かめてください。', 'warn');
        }
      });
      hostPeer.on('disconnected', () => { try { hostPeer.reconnect(); } catch (_) { /* 何もしない */ } });
    };
    open();

    // 状態が変わったら送る（0.1秒ごとに見る。変わらなくても 2秒ごとに送る）
    let last = '', lastAt = 0;
    setInterval(() => {
      if (!conns.size) return;
      const snap = SIM.sogSnapshot();
      const key = JSON.stringify(snap);
      const now = performance.now();
      if (key === last && now - lastAt < 2000) return;
      last = key; lastAt = now;
      for (const c of conns) if (c.open) c.send(snap);
    }, 100);
  }
  function send(c, force) { if (c.open) c.send(SIM.sogSnapshot()); }

  function showQr(code) {
    const url = new URL(location.href);
    url.search = '?role=relay&room=' + code;
    if (SIM.EMBED) url.search += '&full';   // ゲームから開いたとき：スマホは継電器（端子台の配線つき）を大きく出す
    url.hash = '';
    const qr = window.qrcode(0, 'M');
    qr.addData(url.toString());
    qr.make();
    const body = $('link-body');
    body.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'link-qr';
    box.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    const p1 = document.createElement('p');
    p1.textContent = 'カメラで読み取ると、その端末が継電器（SOG制御装置）と開閉器（PAS）の画面になります。パソコンは下のアドレスを開きます。何台でもつなげます。';
    const p2 = document.createElement('p');
    p2.className = 'link-code';
    p2.textContent = '部屋の番号：' + code;
    const a = document.createElement('a');
    a.href = url.toString(); a.textContent = url.toString(); a.target = '_blank';
    a.className = 'link-url';
    const p3 = document.createElement('p');
    p3.className = 'hint';
    p3.textContent = '計算はこの端末（試験器）でします。ほかの端末は表示と操作だけです。開閉器の音は、開閉器を表示している端末で鳴ります（最初に一度画面に触れると鳴るようになります）。同じ Wi-Fi につなぐと安定します。';
    body.append(p1, box, p2, a, p3);
  }

  // -------------------------------------------------------------
  // 継電器側（スマホ）
  // -------------------------------------------------------------
  async function startRelay(code) {
    status('試験器とつないでいます…（部屋 ' + code + '）');
    try {
      await loadScript(PEERJS);
    } catch (e) {
      status('ネットにつながっていないため、試験器とつなげません。', 'warn');
      return;
    }
    let peer = null, conn = null, retry = null;
    const connect = () => {
      clearTimeout(retry);
      if (!peer || peer.destroyed) {
        peer = new window.Peer();
        peer.on('open', connect);
        peer.on('error', (e) => {
          if (e.type === 'peer-unavailable') status('試験器が見つかりません。試験器の端末で「2台以上で使う」を開いたままにしてください。3秒後にもう一度つなぎます。', 'warn');
          else status('つながりません（' + e.type + '）。3秒後にもう一度つなぎます。', 'warn');
          retry = setTimeout(connect, 3000);
        });
        return;
      }
      if (peer.disconnected) { try { peer.reconnect(); } catch (_) { /* 何もしない */ } }
      conn = peer.connect(PREFIX + code, { reliable: true });
      conn.on('open', () => {
        status('試験器とつながっています（部屋 ' + code + '）', 'ok');
        SIM.setSend((m) => { if (conn && conn.open) conn.send(m); });
        conn.send({ hello: true });
      });
      conn.on('data', (snap) => { if (snap && snap.relayId) SIM.applySnapshot(snap); });
      conn.on('close', () => {
        SIM.setSend(null);
        status('試験器との接続が切れました。3秒後にもう一度つなぎます。', 'warn');
        retry = setTimeout(connect, 3000);
      });
    };
    connect();
  }

  // -------------------------------------------------------------
  // 起動
  // -------------------------------------------------------------
  const params = new URLSearchParams(location.search);
  if (SIM.ROLE === 'relay') {
    const code = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code) startRelay(code);
    else status('部屋の番号がありません。試験器の端末の「2台以上で使う」の QR コードから開いてください。', 'warn');
  } else {
    $('link-open').hidden = false;
    $('link-open').addEventListener('click', startHost);
    $('link-close').addEventListener('click', () => { $('link-modal').hidden = true; });
    // 開き直したとき（再読み込み）は、同じ部屋で待ち直す
    if (sessionStorage.getItem('dgrsim-room')) startHost().then(() => { $('link-modal').hidden = true; });
  }
})();
