// 電気機器ライブラリの一覧。catalog.json を読んで、分類の札とカードを並べる。
const $ = (s) => document.querySelector(s);
const esc = (t = '') => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const cat = await (await fetch('./catalog.json', { cache: 'no-cache' })).json();
let group = new URLSearchParams(location.search).get('g') || 'all';

function link(it) {
  if (it.model) return `./view.html?model=${encodeURIComponent(it.id)}`;
  if (it.device) return `./device/device.html?d=${encodeURIComponent(it.device)}`;
  return it.href || '';
}
function card(it) {
  const test = it.group === 'test' ? ' test' : '';
  const go = it.model ? '3D で見る' : it.device ? '各部の名前を見る' : it.group === 'meter' ? '学習ラボで見る' : it.group === 'test' ? '練習する' : '開く';
  const inner = `<span class="cat-k">${esc(it.tag)}</span><b>${esc(it.name)}${it.new ? '<i class="new">NEW</i>' : ''}</b>`
    + `<span>${esc(it.desc)}</span><small>使う場面：${esc(it.scene)}</small>`;
  if (it.soon) return `<div class="cat soon${test}" aria-disabled="true">${inner}<span class="cat-go">準備中</span></div>`;
  return `<a class="cat${test}" href="${esc(link(it))}">${inner}<span class="cat-go">${go} →</span></a>`;
}
function paint() {
  $('#chips').innerHTML = [['all', 'すべて'], ...cat.groups.map((g) => [g.id, g.name])]
    .map(([id, n]) => `<button data-g="${id}" class="${id === group ? 'active' : ''}">${esc(n)}</button>`).join('');
  const groups = cat.groups.filter((g) => group === 'all' || g.id === group);
  $('#list').innerHTML = (group === 'all' ? '<h1>機器一覧</h1><p class="muted">電気管理の現場で使う機器・測定器・試験器です。カードを押すと、3D の形と部品、点検の着眼点を見られます。</p>' : '')
    + groups.map((g) => `<h2>${esc(g.name)}</h2><p class="muted">${esc(g.note)}</p><div class="cat-grid">${cat.items.filter((i) => i.group === g.id).map(card).join('')}</div>`).join('');
}
$('#chips').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-g]');
  if (!b) return;
  group = b.dataset.g;
  const url = new URL(location.href);
  if (group === 'all') url.searchParams.delete('g'); else url.searchParams.set('g', group);
  history.replaceState(null, '', url);
  paint();
});
paint();
