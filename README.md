# 電気機器3Dモデル集（denki-models）

高圧受電設備の電気機器（PAS、VCB、LBS、変圧器、OCR・DGR盤など）を、Blenderで1台ずつ3Dモデルにして、解説を付けてWebで見られるようにするリポジトリです。
将来は、機器どうしを接続点（port）でつないで、キュービクルや受電設備全体を組み立てられるようにします。

使うのは無料のツールだけです：Blender、Git（Git LFS）、GitHub、GitHub Pages、Three.js。

---

## フォルダ構成

```
denki-models/
├─ models/              機器ごとのフォルダ
│   └─ pas/
│       ├─ pas.blend    Blenderの元データ（Git LFSで管理）
│       ├─ pas.glb      Web表示用（普通のGitで管理）
│       └─ pas.json     解説とメタデータ
├─ simulators/          試験器の練習用シミュレータ
│   └─ rdf-2a/          DGR試験（RDF-2A型リレーテスタ × 方向性SOG制御装置）
├─ viewer/              Three.jsのビューア（GitHub Pagesで公開）
│   ├─ index.html
│   ├─ main.js          画面と操作
│   ├─ ports.js         接続点を扱う関数（将来の組み立て機能でも使う）
│   └─ models.json      表示する機器の一覧
├─ assemblies/          組み立て定義（将来用。今は例だけ）
│   └─ example-cubicle.json
├─ tools/
│   └─ export_glb.py    Blenderから.glbを書き出し、ルールを検査する
├─ docs/
│   ├─ modeling-rules.md    モデリングのルール
│   └─ how-to-add-model.md  新しい機器を追加する手順
├─ .gitattributes       .blendだけをLFSに入れる設定
├─ .gitignore
└─ .nojekyll            GitHub Pagesで余計な変換をさせないための空ファイル
```

今は `pas.blend` と `pas.glb` はまだありません。glbが無い間、ビューアはjsonをもとに **仮の箱** を表示します。

---

## 練習用シミュレータ

- [DGR試験 練習用シミュレータ](simulators/rdf-2a/)：RDF-2A型リレーテスタの操作で、エナジーサポート・戸上電機の方向性SOG制御装置を試験する練習ができる。`simulators/rdf-2a/index.html` を直接開いても動く。詳しくは [simulators/rdf-2a/README.md](simulators/rdf-2a/README.md)。
- [計器の誤差試験 練習用シミュレータ](simulators/2558a/)：2558A型 交流標準電圧電流発生器で、盤用の電流計・電圧計の誤差試験（上昇・下降、2.5級の判定）を練習できる。http:// で開く。詳しくは [simulators/2558a/README.md](simulators/2558a/README.md)。
- [発電機の原理](simulators/generator/)：三相同期発電機（回転界磁形）の模型を、外枠・鉄心を透かして中を見ながら回す。三相の波形、回転速度と周波数、界磁電流と電圧の関係を確かめる。http:// で開く。3D は `models/generator`（`tools/build_generator.py` で生成）。
- [長いケーブルの耐圧試験（補償リアクトル）](simulators/reactor-comp/)：ケーブルの長さ・太さから充電電流を出し、補償リアクトルの台数でトランスの分担がどう変わるかを見る。http:// で開く。詳しくは [simulators/reactor-comp/README.md](simulators/reactor-comp/README.md)。
- [絶縁用ゴム長靴の耐電圧試験 練習用シミュレータ](simulators/boots-withstand/)：マルチリレーテスタ＋耐圧トランスで、長靴を水槽に吊るして交流 10,000V を 1 分間かける定期自主検査を、外観点検から記録まで練習できる。沿面距離の数値は扱わない（JIS T 8010 附属書Aで確認）。http:// で開く。詳しくは [simulators/boots-withstand/README.md](simulators/boots-withstand/README.md)。

---

## ビューアをローカルで動かす

ブラウザは、ファイルを直接開く（file://）とjsonやglbを読み込めません。簡単なWebサーバーを立てて開きます。

1. リポジトリの **いちばん上のフォルダ**（`denki-models/`）で、次を実行します。

   ```bash
   python -m http.server 8000
   ```

   Windowsで `python` が見つからないときは `py -m http.server 8000` を試します。

2. ブラウザで http://localhost:8000/viewer/ を開きます。
3. 止めるときは、ターミナルで `Ctrl + C`。

- `viewer/` の中ではなく、いちばん上のフォルダで立ち上げます。ビューアが `../models/` を読みに行くためです。
- Three.jsはインターネット上のCDNから読み込むので、ネットにつながっている必要があります。
- スマホで確かめるときは、PCと同じWi-Fiにつないで `http://<PCのIPアドレス>:8000/viewer/` を開きます。
- URLに `?model=pas` を付けると、その機器を開いた状態で表示します。

### ビューアの使い方

- ドラッグ（1本指）：回す　／　右ドラッグ（2本指）：平行移動　／　ホイール（ピンチ）：拡大縮小
- 部品をクリック（タップ）：サイドパネルに解説を表示
- 「接続点」のチェック：portのマーカーの表示・非表示
- 「視点を戻す」：最初の見え方に戻す

---

## 機器を追加・更新する

[docs/how-to-add-model.md](docs/how-to-add-model.md) に、BlenderでPASを作るところから書いています。
ルールは [docs/modeling-rules.md](docs/modeling-rules.md) にまとめています。

書き出しと検査は、このコマンド1つです。

```bash
blender models/pas/pas.blend --background --python tools/export_glb.py
```

---

## GitHubへのpushとPagesの公開

### はじめに一度だけ

1. Git LFSを入れます。
   - Windows：Git for Windowsに最初から入っています。
   - Mac：`brew install git-lfs`
   - Raspberry Pi / Linux：`sudo apt install git-lfs`
   - 入れたら一度だけ `git lfs install` を実行します。

2. GitHubで新しいリポジトリを作ります。
   - 右上の「＋」→「New repository」
   - Repository name：`denki-models`
   - Public を選ぶ（無料プランでGitHub Pagesを使うには公開リポジトリにする）
   - 「Add a README」などのチェックは **全部外す**（ここにあるファイルとぶつからないように）

3. このフォルダで、最初のコミットをしてpushします。`<ユーザー名>` は自分のGitHubのユーザー名に置き換えます。

   ```bash
   git add .
   git commit -m "最初の構成"
   git remote add origin https://github.com/<ユーザー名>/denki-models.git
   git push -u origin main
   ```

### GitHub Pagesを公開する

1. GitHubのリポジトリの「Settings」→ 左の「Pages」を開きます。
2. 「Build and deployment」の Source を「**Deploy from a branch**」にします。
3. Branch を「**main**」、フォルダを「**/ (root)**」にして「Save」。
4. 1〜2分待つと公開されます。URLは次のとおりです。

   ```
   https://<ユーザー名>.github.io/denki-models/viewer/
   ```

   リポジトリ全体を公開するので、ビューアから `../models/` のjsonとglbを読めます。

### 2回目からの更新

```bash
git add .
git commit -m "変更の内容"
git push
```

pushすると、数分でPagesにも反映されます。表示が古いときは、ブラウザで強制再読み込みします（`Ctrl + Shift + R`）。

### Git LFSについての注意

- `.blend` だけがLFSに入ります（`.gitattributes` で設定済み）。`git lfs ls-files` で確かめられます。
- **`.glb` はLFSに入れません。** GitHub PagesはLFSのファイルの中身を配信せず、「ポインタ」と呼ばれる短いテキストを返してしまうためです。
- GitHubのLFSは、無料の範囲に保存容量と転送量の上限があります。上限の値は変わることがあるので、GitHubのドキュメント（Git LFSの課金のページ）で確かめてください。`.blend` は保存のたびに新しい版が増えるので、大きなテクスチャを入れないようにすると長持ちします。
- 普通のファイルも、1つ100MBを超えるとGitHubに入れられません。glbは数MB以内を目安にします（Draco圧縮も使えます）。

---

## 組み立て（将来の予定）

`assemblies/example-cubicle.json` に、組み立て定義の形の例を置いています。

- `instances`：使う機器（同じ機器を何台でも置ける）
- `connections`：「どの機器のどのportを、どの機器のどのportにつなぐか」
  - `mode: "rigid"`：portどうしを重ねるように機器を動かす（取付け面など）
  - `mode: "cable"`：位置は動かさず、portの間を線で結ぶ（ケーブル接続など）
  - `phases` と `{phase}` を使うと、R・S・Tの3相を1行で書ける

ビューア側では、`viewer/ports.js` に次の関数を用意しています。

- `getPorts(root)`：モデルの中のportの位置と向き（ワールド座標）を全部取り出す
- `getPort(root, id)`：1つだけ取り出す
- `snapPortTo(movingRoot, portId, fixedPort)`：機器を動かして、portを相手のportに向かい合わせで重ねる
- `expandPortName('port_secondary_{phase}', 'R')`：組み立て定義の書き方を展開する
