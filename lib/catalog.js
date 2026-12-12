// 電気機器ライブラリの目録（library/catalog.json）を、ゲームやシミュレータから使うための小さな道具。
// 例：const cat = await loadCatalog(new URL('../../library/catalog.json', import.meta.url));
//     const vcb = cat.get('vcb-ms');   // { name, model, glb, json, mechanism を持つ json の住所 … }
// 画面に出す名前は目録の name を使う（製品名・形式は出さない）。

export async function loadCatalog(url = new URL('../library/catalog.json', import.meta.url)) {
  const base = new URL('.', url);
  const data = await (await fetch(url)).json();
  const items = data.items.map((it) => ({
    ...it,
    glb: it.model ? new URL(`../models/${it.model}/${it.model}.glb`, base).href : null,
    json: it.model ? new URL(`../models/${it.model}/${it.model}.json`, base).href : null,
  }));
  const byId = new Map(items.map((it) => [it.id, it]));
  return {
    groups: data.groups,
    items,
    get: (id) => byId.get(id),
    inGroup: (g) => items.filter((it) => it.group === g),
  };
}
