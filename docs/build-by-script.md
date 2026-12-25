# スクリプトで作るモデル（RDF-2A・DGCL-R3-J・2558A・盤用計器・発電機）

試験器や制御装置のように、箱に部品が並ぶ機器は、Blender の画面で手で作らず、Python スクリプトで組み立てています。
寸法を直したいときは、スクリプトの数字（ミリ）を変えて作り直すだけで済みます。

| 機器 | スクリプト | できるもの |
|---|---|---|
| RDF-2A型 GR・DGRリレーテスタ | `tools/build_rdf2a.py` | `models/rdf-2a/`（.blend・.glb・.json・textures/panel.png） |
| 方向性SOG制御装置 DGCL-R3-J | `tools/build_dgcl_r3.py` | `models/dgcl-r3-j/`（.blend・.glb・.json・textures/） |
| 交流標準電圧電流発生器 2558A | `tools/build_2558a.py` | `models/2558a/`（.blend・.glb・.json・textures/panel.png・rear.png） |
| 110角 盤用指示計器（試験台付き） | `tools/build_panel_meter.py` | `models/panel-meter/`（.blend・.glb・.json・textures/scale_5a.png・scale_150v.png） |
| 三相同期発電機（原理の模型） | `tools/build_generator.py` | `models/generator/`（.blend・.glb・.json・textures/nameplate.png）。回転子は Empty `part_rotor` の子（`simulators/generator` が three.js の z 軸まわりに回す） |

共通の道具は `tools/blender_kit.py`（箱・円柱・つまみ・枠・マテリアル・印刷面）です。

## 作り直す

リポジトリのいちばん上で実行します（Blender 4.2 で確認。Mac では `~/Applications/Blender.app/Contents/MacOS/Blender`）。

```
blender --background --python tools/build_rdf2a.py
blender models/rdf-2a/rdf-2a.blend --background --python tools/export_glb.py
```

- 1行目で .blend を作り、2行目でいつもの検査と .glb の書き出しをします。
- パネルの文字や目盛りの画像（textures/panel.png）は、`tools/draw2d.swift` で描くので **macOS（Xcode のコマンドラインツールの swiftc）** が要ります。
  - 形だけ直すときは `-- --keep-textures` を付けると、コミット済みの画像をそのまま使います（Windows でも動きます）。
- 確認用の画像は `tools/render_preview.py` で描けます（視点：persp／persp_l／rear／top／front）。

```
blender models/rdf-2a/rdf-2a.blend --background --python tools/render_preview.py -- /tmp/rdf.png top 1400
```

## 寸法の根拠

各スクリプトの先頭と、json の `notes` に書いています。

- RDF-2A：外形はメーカーの製品ページ。前面の配置は取扱説明書 第22版「1.4 各部の名称」の図を実測（図の 1px ≒ 0.465mm、±2mm 程度）。
- DGCL-R3-J：外形図 EXMD-30094-A（エナジーサポート）。中の制御装置の前面は、取扱説明書 p.24 の図から推定。
- 2558A：外形は取扱説明書 IM 2558A-01EN「16.7 外形図」（426×132×400mm、足 20mm、取っ手 13mm）。前面の配置は「1.1 Panel」の図を実測（5.52px ≒ 1mm、±2mm 程度）。前面は縦なので、パネルの部品はローカル座標（手前が +Z）で作ってから前へ向けている。
- 110角 盤用指示計器：架空の練習用。前面の枠 110×110mm・目盛り 90° は一般的な 110角計器の目安。目盛り板の割り付け（半径 50mm、指針の軸は中心から 35mm 下）は simulators/2558a と同じ。指針 `part_needle` は原点が軸で、回転は適用していない。

## シミュレータとの約束

`simulators/rdf-2a/view3d.js` は、部品の**名前**で動かしています。名前を変えるときは、両方を直します。

| 部品名 | シミュレータでの使い方 |
|---|---|
| `part_meter_*__needle` | 針。原点が回転の中心。Blender の Z 軸まわりに回す |
| `part_knob_voltage` / `_current` / `_phase` | つまみ。電圧・電流は 0 が左下（150°） |
| `part_switch_*`、`part_breaker_aux` | トグル・ロッカー。X 軸まわりに倒す（奥＝上の表示の側） |
| `part_key_*`、`part_led_*`、`part_lamp_polarity` | クリックで操作、光らせる |
| `part_counter__lcd` | この上に、カウンタの表示を重ねて描く |
| `part_tap_*`、`part_phase_switch`、`part_test_*`、`part_flag_*`、`part_door` | SOG 制御装置の整定・試験・表示・扉 |

## 印刷面の画像の大きさ

`modeling-rules.md` は「テクスチャは 1024px 以下」が目安ですが、RDF-2A のパネル（425mm）は文字が小さいので 2048px にしています（.glb で約 550KB）。
