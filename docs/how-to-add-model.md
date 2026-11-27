# 新しい機器を追加する手順

最初の1台として、PASを例に説明します。ほかの機器も同じ流れです。
ルールの細かい内容は [modeling-rules.md](modeling-rules.md) を見てください。

---

## 全体の流れ

1. 外形図を用意する
2. Blenderで新しいファイルを作り、単位を設定する
3. 本体と部品を作り、名前を付ける
4. 接続点（port）のEmptyを置く
5. スケールを適用して保存する
6. jsonに部品とportを書く
7. スクリプトで検査と書き出しをする
8. ビューアで確かめる
9. Gitに記録する

---

## 1. 外形図を用意する

- メーカーのカタログや取扱説明書から、外形寸法図を用意します。
- 次の寸法をメモしておきます。
  - 本体の幅・奥行き・高さ
  - ブッシングの位置（相間の距離、電源側と負荷側の距離）と高さ
  - 操作ハンドル、開閉表示器、接地端子、制御ケーブルの出口、取付金具の位置

## 2. Blenderの準備

1. Blender（4.x）を起動して、「全般」で新しいファイルを作ります。
2. 最初からある立方体、カメラ、ライトは消してかまいません。
3. 右側の「シーンのプロパティ」→「単位」を次のようにします。
   - 単位系：メートル法
   - 単位のスケール：1.000
   - 長さ：ミリメートル（外形図がmmなら、この方が入力しやすい）
4. すぐに `models/pas/pas.blend` という名前で保存します。
   - 保存先は、このリポジトリの `models/pas/` フォルダです。

## 3. 本体と部品を作る

### 本体ケース

1. 追加 → メッシュ → 立方体。
2. N キーでサイドバーを出し、「アイテム」タブの寸法に、外形図の幅（X）、奥行き（Y）、高さ（Z）を入れます。
3. 底面が床（Z=0）に乗るように、位置のZを「高さの半分」にします。位置のXとYは0です。
4. `Ctrl + A` →「スケール」で適用します。
5. 名前を `part_tank` にします（アウトライナーで名前をダブルクリック）。

### 正面の向き

- テンキーの1（フロント視点）で見えている面が正面です。正面は -Y 側です。
- 操作ハンドルや開閉表示器など、地上から見る面を正面にします。

### ほかの部品

同じように作って、名前を付けます。jsonの `parts` と同じ名前にします。

| 部品 | 名前の例 | 作り方のヒント |
|---|---|---|
| ブッシング（6本） | `part_bushing__1` 〜 `part_bushing__6` | 円柱で作り、1本できたら `Shift + D` で複製して移動 |
| 口出し線 | `part_lead_wire__1` 〜 | 細い円柱、またはカーブに太さを付けて、最後にメッシュに変換 |
| 操作ハンドル | `part_operating_handle` | 細長い立方体の組み合わせ |
| 開閉表示器 | `part_position_indicator` | 薄い板。入・切の色は、あとでマテリアルで分ける |
| 制御ケーブル | `part_control_cable` | 円柱。先端はケーブルの出口まで |
| 接地端子 | `part_ground_terminal` | 小さな立方体 |
| 取付金具 | `part_mounting_bracket` | 立方体の組み合わせ |

- 複製すると `.001` が付くので、必ず `__1` などに付け直します。
- 同じ部品が複数あるときは、アンダースコア2つ（`__`）のうしろに番号や相を付けます。jsonには `part_bushing` を1つ書けば、全部に同じ解説が出ます。
- 細かい形は省いてかまいません。まず箱と円柱で全体をそろえ、あとから少しずつ形を良くしていく方が続けやすいです。

### 原点を確かめる

- 原点（オレンジの点）がワールドの原点、つまり本体の底面中央にあることを確かめます。
- 各部品の原点は、どこにあってもかまいません。全体として「底面中央がワールドの原点」になっていれば大丈夫です。

## 4. 接続点（port）を置く

1. 3Dカーソルを置きたい位置に動かします（`Shift + 右クリック`、または N キー →「ビュー」タブ →「3Dカーソル」に数値を入れる）。
2. 追加 → エンプティ → **単一の矢印**。
3. 名前を付けて、矢印を「ケーブルが出ていく方向」に回します。

PASの例：

| 名前 | 置く場所 | 回転（X, Y, Z） |
|---|---|---|
| `port_primary_R` / `_S` / `_T` | 電源側ブッシングの先端 | 0°, 0°, 0°（上向き） |
| `port_secondary_R` / `_S` / `_T` | 負荷側ブッシングの先端 | 0°, 0°, 0°（上向き） |
| `port_control` | 制御ケーブルの先端 | 180°, 0°, 0°（下向き） |
| `port_ground` | 接地端子 | 接地線を出す向き。下なら 180°, 0°, 0° |
| `port_mount` | 取付金具の、電柱に当たる面 | 電柱の方向。背面なら -90°, 0°, 0° |

- ブッシングの向きが斜めのときは、矢印もブッシングの軸に合わせて傾けます。
- Emptyのサイズ（プロパティ → エンプティ → サイズ）は、見やすい大きさに変えてかまいません。スケールは触りません。
- 部品とEmptyを親子にしなくてもかまいません。

## 5. スケールを適用して保存する

1. `A` キーで全部を選びます。
2. `Ctrl + A` →「スケール」。
3. `Ctrl + S` で保存します。

## 6. jsonを書く

`models/pas/pas.json` を開いて、次を合わせます。

- `parts[].id`：Blenderの部品名（`__` より前の部分）
- `ports[].id`：BlenderのEmptyの名前
- `ports[].type`：`high_voltage`、`low_voltage`、`ground`、`control`、`mount` のどれか（ビューアのマーカーの色が変わります）

解説の本文（`description`、`inspection`、`standards`、`notes`）は、あとからいつでも書き直せます。jsonだけ直したときは、書き出しをやり直す必要はありません。

## 7. 検査と書き出し

ターミナル（WindowsはPowerShell）で、リポジトリのいちばん上のフォルダに移動して実行します。

**Windows** の例：

```powershell
& "C:\Program Files\Blender Foundation\Blender 4.2\blender.exe" models/pas/pas.blend --background --python tools/export_glb.py
```

**Mac** の例：

```bash
/Applications/Blender.app/Contents/MacOS/Blender models/pas/pas.blend --background --python tools/export_glb.py
```

**Linux / Raspberry Pi**（blenderにパスが通っている場合）：

```bash
blender models/pas/pas.blend --background --python tools/export_glb.py
```

- 最後に「検査結果」が出ます。警告があれば、Blenderで直して保存し、もう一度実行します。
- 検査だけしたいときは、最後に ` -- --check-only` を付けます。
- Draco圧縮をかけたいときは ` -- --draco` を付けます。
- 成功すると `models/pas/pas.glb` ができます。

## 8. ビューアで確かめる

```bash
python -m http.server 8000
```

ブラウザで http://localhost:8000/viewer/ を開きます。

- 仮の箱ではなく、作った形が出ればOKです。
- 部品をクリックして、解説が出るか確かめます。
- 「接続点」にチェックを入れて、矢印の位置と向きが合っているか確かめます。
  - 赤：高圧、黄：低圧、緑：接地、水色：制御、灰色：取付け
- ブラウザの表示が古いままのときは、`Ctrl + Shift + R`（Macは `Cmd + Shift + R`）で再読み込みします。

## 9. Gitに記録する

```bash
git add models/pas/
git commit -m "PASのモデルを追加"
git push
```

- `.blend` は自動でGit LFSに入ります。`git lfs ls-files` で一覧に出ていれば大丈夫です。
- `.blend1`（Blenderのバックアップ）は `.gitignore` で除外しているので、コミットされません。

---

## 2台目以降の機器を追加するとき

1. `models/` の下に、機器のidでフォルダを作ります。idは英小文字と数字とアンダースコア（例：`vcb`、`lbs`、`transformer_3ph`）。
2. `models/pas/pas.json` をコピーして `models/<id>/<id>.json` にし、中身を書き換えます。
3. Blenderで `models/<id>/<id>.blend` を作ります（上の2〜5と同じ）。
4. 書き出します。

   ```
   blender models/<id>/<id>.blend --background --python tools/export_glb.py
   ```

5. `viewer/models.json` に1件追加します。

   ```json
   {
     "id": "vcb",
     "name": "VCB（真空遮断器）",
     "json": "../models/vcb/vcb.json",
     "glb": "../models/vcb/vcb.glb"
   }
   ```

6. ビューアで確かめて、コミットします。

glbを作る前にjsonと `models.json` だけ追加しても、ビューアは仮の箱で表示します。解説を先に書いておくこともできます。
