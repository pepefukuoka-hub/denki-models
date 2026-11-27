"""
Blenderの.blendから.glbを書き出し、モデリングのルールを検査するスクリプト。

使い方（リポジトリのいちばん上のフォルダで実行する）:

    blender models/pas/pas.blend --background --python tools/export_glb.py

オプションは「--」のうしろに書く:

    blender models/pas/pas.blend --background --python tools/export_glb.py -- --draco
    blender models/pas/pas.blend --background --python tools/export_glb.py -- --check-only
    blender models/pas/pas.blend --background --python tools/export_glb.py -- --strict

    --draco       Draco圧縮をかけて書き出す（ファイルが小さくなる）
    --check-only  検査だけして、書き出さない
    --strict      警告が1つでもあれば書き出さずに終了する（終了コード1）

書き出し先: .blendと同じフォルダに、同じ名前の.glb（pas.blend → pas.glb）
解説ファイル: 同じフォルダの同じ名前の.json（pas.blend → pas.json）

対象: Blender 4.x
"""

import json
import os
import re
import sys

import bpy
from mathutils import Vector

# ---------------------------------------------------------------
# 設定
# ---------------------------------------------------------------

# オブジェクト名に使ってよい文字（英数字とアンダースコアだけ）
NAME_PATTERN = re.compile(r"^[A-Za-z0-9_]+$")

# 同じ部品が複数あるときの区切り。part_bushing__1、part_bushing__R など
PART_SUFFIX_SEP = "__"

# スケールが1とみなす誤差
SCALE_TOLERANCE = 1e-4

# 原点の確認に使う誤差（メートル）
ORIGIN_Z_TOLERANCE = 0.01  # 底面が z=0 から1cm以上ずれていたら注意
ORIGIN_XY_RATIO = 0.10     # 中心が外形の10%以上ずれていたら注意


# ---------------------------------------------------------------
# 引数の読み取り
# ---------------------------------------------------------------

def parse_args():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    return {
        "draco": "--draco" in args,
        "check_only": "--check-only" in args,
        "strict": "--strict" in args,
    }


# ---------------------------------------------------------------
# 検査
# ---------------------------------------------------------------

class Report:
    """警告と注意をためておき、最後にまとめて表示する"""

    def __init__(self):
        self.warnings = []  # ルール違反。直すべきもの
        self.notices = []   # 念のための注意。意図どおりなら無視してよい

    def warn(self, msg):
        self.warnings.append(msg)

    def notice(self, msg):
        self.notices.append(msg)

    def print(self):
        print("")
        print("=" * 60)
        print(" 検査結果")
        print("=" * 60)
        if not self.warnings and not self.notices:
            print(" 問題は見つかりませんでした。")
        for m in self.warnings:
            print(" [警告] " + m)
        for m in self.notices:
            print(" [注意] " + m)
        print("-" * 60)
        print(f" 警告 {len(self.warnings)} 件 / 注意 {len(self.notices)} 件")
        print("=" * 60)
        print("")


def base_part_id(name):
    """part_bushing__R → part_bushing のように、区切りの前を取り出す"""
    return name.split(PART_SUFFIX_SEP, 1)[0]


def check_units(report):
    us = bpy.context.scene.unit_settings
    if us.system != "METRIC":
        report.warn(f"単位系がメートル法になっていません（今は {us.system}）。"
                    "シーンのプロパティ → 単位 → 単位系を「メートル法」にしてください。")
    if abs(us.scale_length - 1.0) > 1e-6:
        report.warn(f"単位のスケールが1.0ではありません（今は {us.scale_length}）。"
                    "1単位＝1メートルにするため、1.0にしてください。")


def check_names(report, objects):
    for obj in objects:
        if not NAME_PATTERN.match(obj.name):
            if re.search(r"\s", obj.name):
                why = "空白が入っています"
            elif re.search(r"[^\x00-\x7F]", obj.name):
                why = "日本語などの全角文字が入っています"
            elif "." in obj.name:
                why = "「.」が入っています（複製したときの .001 など）"
            else:
                why = "英数字とアンダースコア以外の文字が入っています"
            report.warn(f"オブジェクト名「{obj.name}」: {why}。")


def check_scale(report, objects):
    for obj in objects:
        if obj.type not in {"MESH", "EMPTY", "CURVE"}:
            continue
        s = obj.scale
        if any(abs(v - 1.0) > SCALE_TOLERANCE for v in s):
            report.warn(f"「{obj.name}」のスケールが (1,1,1) ではありません "
                        f"（今は {s.x:.4g}, {s.y:.4g}, {s.z:.4g}）。"
                        "Ctrl+A →「スケール」で適用してください。")


def check_ports_exist(report, objects):
    ports = [o for o in objects if o.type == "EMPTY" and o.name.startswith("port_")]
    if not ports:
        report.warn("port_ で始まるEmptyが1つもありません。接続点を置いてください。")
    for o in objects:
        if o.name.startswith("port_") and o.type != "EMPTY":
            report.warn(f"「{o.name}」は port_ で始まっていますが、Emptyではありません（今は {o.type}）。")
    return ports


def check_origin(report, objects):
    """メッシュ全体の外形から、原点が底面中央にあるかをざっくり確かめる"""
    meshes = [o for o in objects if o.type == "MESH"]
    if not meshes:
        report.warn("メッシュが1つもありません。")
        return
    xs, ys, zs = [], [], []
    for o in meshes:
        for corner in o.bound_box:
            w = o.matrix_world @ Vector(corner)
            xs.append(w.x)
            ys.append(w.y)
            zs.append(w.z)
    min_z = min(zs)
    if abs(min_z) > ORIGIN_Z_TOLERANCE:
        report.notice(f"全体の底面が z=0 にありません（いちばん下は z={min_z:.3f} m）。"
                      "原点は機器の底面中央に置くルールです。")
    w = max(xs) - min(xs)
    d = max(ys) - min(ys)
    cx = (max(xs) + min(xs)) / 2
    cy = (max(ys) + min(ys)) / 2
    if (w > 0 and abs(cx) > w * ORIGIN_XY_RATIO) or (d > 0 and abs(cy) > d * ORIGIN_XY_RATIO):
        report.notice(f"全体の中心が原点からずれています（中心 x={cx:.3f} m, y={cy:.3f} m）。"
                      "取付け金具などで意図的にずらしているなら問題ありません。")
    print(f" 外形: 幅(X) {w:.3f} m × 奥行(Y) {d:.3f} m × 高さ(Z) {max(zs) - min_z:.3f} m")


def check_json(report, objects, json_path):
    """jsonのparts.idとportsが、Blenderのオブジェクト名と合っているか"""
    if not os.path.exists(json_path):
        report.warn(f"解説のjsonが見つかりません: {json_path}")
        return
    try:
        with open(json_path, encoding="utf-8") as f:
            data = json.load(f)
    except json.JSONDecodeError as e:
        report.warn(f"jsonの書き方に誤りがあります（{e.lineno}行目 {e.colno}文字目）: {e.msg}")
        return

    names = {o.name for o in objects}
    empty_names = {o.name for o in objects if o.type == "EMPTY"}

    # --- parts ---
    part_ids = [p.get("id", "") for p in data.get("parts", [])]
    for pid in part_ids:
        hit = [n for n in names if n == pid or n.startswith(pid + PART_SUFFIX_SEP)]
        if not hit:
            report.warn(f"jsonの部品「{pid}」に当たるオブジェクトがBlenderにありません。")
    part_objs = {base_part_id(n) for n in names if n.startswith("part_")}
    for pid in sorted(part_objs - set(part_ids)):
        report.warn(f"Blenderの「{pid}」がjsonのpartsにありません（クリックしても解説が出ません）。")

    # --- ports ---
    port_ids = [p.get("id", "") for p in data.get("ports", [])]
    for pid in port_ids:
        if pid not in empty_names:
            report.warn(f"jsonのport「{pid}」に当たるEmptyがBlenderにありません。")
    blender_ports = {n for n in empty_names if n.startswith("port_")}
    for pid in sorted(blender_ports - set(port_ids)):
        report.warn(f"Blenderの「{pid}」がjsonのportsにありません。")

    # --- 名前のつけ方そのもの ---
    for pid in part_ids + port_ids:
        if not NAME_PATTERN.match(pid):
            report.warn(f"jsonのid「{pid}」に英数字とアンダースコア以外の文字が入っています。")

    # 部品名がついていないメッシュ（クリックしても何も出ない）
    for o in objects:
        if o.type == "MESH" and not o.name.startswith("part_"):
            if not any(p.name.startswith("part_") for p in iter_parents(o)):
                report.notice(f"メッシュ「{o.name}」は part_ で始まっていません。"
                              "ビューアでクリックしても解説は出ません。")


def iter_parents(obj):
    p = obj.parent
    while p is not None:
        yield p
        p = p.parent


# ---------------------------------------------------------------
# 書き出し
# ---------------------------------------------------------------

def draco_available():
    """Blender同梱のDracoライブラリが使えるかを確かめる"""
    try:
        from io_scene_gltf2.io.com.gltf2_io_draco_compression_extension import dll_exists
        return dll_exists(quiet=True)
    except Exception:
        # 確かめられないときは、使えるものとして進める
        return True


def export_glb(glb_path, draco):
    params = dict(
        filepath=glb_path,
        export_format="GLB",
        export_yup=True,            # glTFの決まりに合わせてY軸を上にする（-Yの正面は+Zになる）
        export_apply=True,          # モディファイアを適用した形で書き出す
        export_extras=True,         # カスタムプロパティも書き出す（将来用）
        export_cameras=False,
        export_lights=False,
        use_selection=False,        # 選択に関係なく全部書き出す（Emptyも含む）
        export_draco_mesh_compression_enable=draco,
    )
    if draco:
        params["export_draco_mesh_compression_level"] = 6
    bpy.ops.export_scene.gltf(**params)


# ---------------------------------------------------------------
# メイン
# ---------------------------------------------------------------

def main():
    opts = parse_args()
    blend_path = bpy.data.filepath
    if not blend_path:
        print("[エラー] .blendファイルを開いた状態で実行してください。")
        sys.exit(2)

    folder = os.path.dirname(blend_path)
    stem = os.path.splitext(os.path.basename(blend_path))[0]
    glb_path = os.path.join(folder, stem + ".glb")
    json_path = os.path.join(folder, stem + ".json")

    print("")
    print(f" Blender {bpy.app.version_string}")
    print(f" 対象  : {blend_path}")
    print(f" 解説  : {json_path}")

    # 書き出し対象は、今のシーンにあるオブジェクト
    objects = list(bpy.context.scene.objects)

    report = Report()
    check_units(report)
    check_names(report, objects)
    check_scale(report, objects)
    ports = check_ports_exist(report, objects)
    check_origin(report, objects)
    check_json(report, objects, json_path)
    print(f" port: {len(ports)} 個 / オブジェクト: {len(objects)} 個")
    report.print()

    if opts["check_only"]:
        print(" --check-only のため、書き出しはしません。")
        sys.exit(1 if report.warnings else 0)

    if opts["strict"] and report.warnings:
        print(" --strict のため、警告があるので書き出しを中止しました。")
        sys.exit(1)

    if opts["draco"] and not draco_available():
        print(" [注意] このBlenderではDracoライブラリが見つからないため、圧縮なしで書き出します。")
        opts["draco"] = False

    export_glb(glb_path, opts["draco"])
    size_kb = os.path.getsize(glb_path) / 1024
    print(f" 書き出しました: {glb_path}（{size_kb:.1f} KB、Draco圧縮: {'あり' if opts['draco'] else 'なし'}）")
    if report.warnings:
        print(" ※警告があります。上の内容を確認してください。")


if __name__ == "__main__":
    main()
