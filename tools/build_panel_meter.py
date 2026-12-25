"""
110角の盤用指示計器（交流電流計 0〜5A・2.5級・60Hz）を、試験台に付けた形で Blender で組み立てる。
計器の誤差試験シミュレータ（simulators/2558a）の「被試験器」。メーカーのない架空の練習用。

    blender --background --python tools/build_panel_meter.py
    blender models/panel-meter/panel-meter.blend --background --python tools/export_glb.py

形の考え方（架空の計器。寸法は一般的な 110角 盤用計器の目安）
- 前面の枠 110×110mm、目盛り板 96×96mm、目盛りは 90°（目盛りの半径 50mm）
- 指針の軸は目盛り板の中心から 35mm 下。指針は 0 で左上 45°、最大目盛りで右上 45°
- 盤の穴に差し込んで裏の端子（M4 程度のねじ）で配線する。ここでは試験しやすいように、
  小さな鋼板（盤の切れ端）を台に立てて計器を付け、裏の端子から台の前の端子（赤＝k・＋、黒＝l・−）まで配線した
- 目盛り板の文字は「AC 2.5 60Hz」「練習用（架空の計器）」。メーカー名は入れていない

座標：正面が -Y、上が +Z（ミリで考えて K の関数がメートルに直す）。原点は台の底面中央。
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_kit as K  # noqa: E402

OUT = os.path.join(K.REPO, "models", "panel-meter")
TEX = os.path.join(OUT, "textures")

# 台
BASE_W, BASE_D, BASE_H = 150.0, 120.0, 35.0
# 計器
MC = 93.0            # 計器の中心の高さ
BZ = 110.0           # 前面の枠
FACE = 96.0          # 目盛り板
Y_BEZ_F = -18.0      # 枠の前面
Y_BEZ_B = -8.0       # 枠の後ろ（ここに目盛り板の箱）
Y_FACE = -9.0        # 目盛り板の面
Y_GLASS = -16.5      # ガラス
Y_PLATE_F = 0.0      # 鋼板の前面
PLATE_T = 3.0
PIVOT_DZ = -35.0     # 指針の軸（目盛り板の中心から下へ）
R_SCALE = 50.0
TERM_X = 30.0        # 台の前の端子
TERM_Y = -42.0

METERS = {
    "5a": dict(fs=5, unit="A", majors=[0, 1, 2, 3, 4, 5], minor=0.1, sub=0.5),
    "150v": dict(fs=150, unit="V", majors=[0, 30, 60, 90, 120, 150], minor=5, sub=15),
}


def fmt(v):
    return str(int(v)) if abs(v - round(v)) < 1e-9 else f"{v:g}"


def draw_scale(key):
    """目盛り板（96×96mm）。シミュレータの目盛り（view3d.js の drawFace）と同じ割り付け"""
    m = METERS[key]
    c = K.Canvas(FACE, FACE, 1024, bg="#f7f5ee")
    cx, cy = FACE / 2, FACE / 2 - PIVOT_DZ
    ang = lambda f: -90 + (f - 0.5) * 90  # noqa: E731
    c.arc(cx, cy, R_SCALE, ang(0), ang(1), stroke="#111", lw=0.28)
    c.arc(cx, cy, R_SCALE - 6, ang(0), ang(1), stroke="#b9c0c6", lw=0.66)   # ミラー
    n = round(m["fs"] / m["minor"])
    for i in range(n + 1):
        v = i * m["minor"]
        a = math.radians(ang(v / m["fs"]))
        major = any(abs(x - v) < 1e-9 for x in m["majors"])
        mid = abs(v / m["sub"] - round(v / m["sub"])) < 1e-9
        L = 7 if major else 4.5 if mid else 2.8
        c.line(cx + R_SCALE * math.cos(a), cy + R_SCALE * math.sin(a),
               cx + (R_SCALE + L) * math.cos(a), cy + (R_SCALE + L) * math.sin(a),
               stroke="#111", lw=0.38 if major else 0.21)
        if major:
            c.text(cx + (R_SCALE + 10.5) * math.cos(a), cy + (R_SCALE + 10.5) * math.sin(a), 5.4, fmt(v), w=6)
    c.text(cx, cy - 22, 14.0, m["unit"], w=6)
    c.text(cx, cy - 11, 4.2, "AC   2.5   60Hz", w=3)
    c.text(cx, cy - 6, 3.6, "練習用（架空の計器）", w=3)
    return c.save(os.path.join(TEX, f"scale_{key}.png"))


def build():
    import bpy
    from mathutils import Vector

    keep = K.arg_flag("--keep-textures")
    K.reset_scene()
    pngs = {k: os.path.join(TEX, f"scale_{k}.png") for k in METERS}
    if not (keep and all(os.path.exists(p) for p in pngs.values())):
        for k in METERS:
            draw_scale(k)

    m_stand = K.mat("stand_paint", "#8c9399", 0.0, 0.6)
    m_plate = K.mat("plate_paint", "#c9ccc6", 0.1, 0.5)
    m_case = K.mat("case_black", "#151515", 0.0, 0.45)
    m_scale = K.mat("scale_print", "#f7f5ee", 0.0, 0.6, image=pngs["5a"])
    m_glass = K.mat("cover_glass", "#ffffff", 0.0, 0.05, alpha=0.08)
    m_needle = K.mat("needle_black", "#111111", 0.0, 0.5)
    m_brass = K.mat("brass", "#c9a54b", 1.0, 0.3)
    m_red = K.mat("red_resin", "#c3201b", 0.0, 0.4)
    m_black = K.mat("black_resin", "#1a1a1a", 0.0, 0.42)
    m_wire_r = K.mat("wire_red", "#b8231d", 0.0, 0.55)
    m_wire_b = K.mat("wire_black", "#202020", 0.0, 0.55)
    m_white = K.mat("label_white", "#f2f2f2", 0.0, 0.5)

    # ---- 試験台（台と鋼板） ----
    base = K.box("part_stand", BASE_W, BASE_D, BASE_H, at=(0, 0, 0), bevel=3, segs=3, material=m_stand)
    plate_h = 128.0
    plate = K.box("part_stand__plate", 140.0, PLATE_T, plate_h, at=(0, Y_PLATE_F + PLATE_T / 2, BASE_H),
                  bevel=1.0, material=m_plate)
    # 鋼板を支える三角の補強（左右）
    ribs = []
    for sx in (-1, 1):
        rib = K.box(f"part_stand__rib{'l' if sx < 0 else 'r'}", 3.0, 40.0, 40.0,
                    at=(sx * 66.0, Y_PLATE_F + PLATE_T + 20.0, BASE_H), material=m_plate)
        ribs.append(rib)

    # ---- 計器の前の枠（110角）。XY 面で作って起こす ----
    root = K.group("front_root", at=(0, 0, MC))
    root.rotation_euler.x = math.radians(90)   # ローカル +Z が手前（-Y）、+Y が上
    bezel = K.frame("part_case", BZ, BZ, Y_BEZ_B - Y_BEZ_F, (BZ - FACE) / 2, at=(0, 0, 0),
                    bevel=5.0, material=m_case)
    bezel.parent = root
    bezel.location = (0, 0, -Y_BEZ_B * K.MM)        # 枠の後ろ（Y_BEZ_B）から手前へ
    # 目盛り板の後ろの箱（枠の後ろから鋼板まで）
    box_back = K.box("part_case__box", BZ - 4, 100.0, Y_PLATE_F - Y_BEZ_B + 0.5, at=(0, 0, 0),
                     bevel=3.0, material=m_case, parent=root)
    box_back.location = (0, 0, -(Y_PLATE_F + 0.5) * K.MM)
    bpy.context.view_layer.update()
    for ob in list(bpy.context.scene.objects):
        if ob.parent == root:
            mw = ob.matrix_world.copy()
            ob.parent = None
            ob.matrix_world = mw
    bpy.data.objects.remove(root, do_unlink=True)

    # 鋼板の裏の胴（丸い）と、裏の端子
    Y_BACK = Y_PLATE_F + PLATE_T
    body = K.cyl("part_case__body", 46.0, 40.0, at=(0, Y_BACK, MC), segs=48, bevel=2.0,
                 material=m_case, axis="Y", origin="bottom")
    body.location.y = Y_BACK * K.MM   # 円柱は原点から +Y へ伸びる
    Y_REAR = Y_BACK + 40.0
    rear_studs = {}
    for k, sx in (("hi", 1), ("lo", -1)):
        x, z = sx * 22.0, MC - 18.0
        stud = K.cyl(f"part_terminal__{k}_stud", 2.0, 12.0, at=(x, Y_REAR + 6.0, z), segs=16,
                     material=m_brass, axis="Y", origin="center")
        nut = K.cyl(f"part_terminal__{k}_nut", 4.0, 3.0, at=(x, Y_REAR + 2.0, z), segs=6,
                    material=m_brass, axis="Y", origin="center")
        K.join(f"part_terminal__{k}", [stud, nut])
        rear_studs[k] = (x, Y_REAR + 8.0, z)
    # 裏の銘板（白）
    K.box("part_case__rear_label", 30.0, 0.6, 14.0, at=(0, Y_REAR + 0.3, MC + 10.0), material=m_white)

    # ---- 目盛り板・ガラス・零位調整器 ----
    scale = K.plane_uv("part_scale", FACE, FACE, at=(0, Y_FACE, MC), material=m_scale)
    scale.rotation_euler.x = math.radians(90)
    glass = K.plane_uv("part_case__glass", BZ - 12, BZ - 12, at=(0, Y_GLASS, MC), material=m_glass)
    glass.rotation_euler.x = math.radians(90)
    zero = K.join("part_zero_adjuster", [
        K.cyl("za_head", 4.0, 2.4, at=(0, Y_GLASS - 1.2, MC + PIVOT_DZ - 9.0), segs=24, bevel=0.6,
              material=m_black, axis="Y", origin="center"),
        K.box("za_slot", 5.0, 0.8, 0.9, at=(0, Y_GLASS - 2.5, MC + PIVOT_DZ - 9.0), origin="center",
              material=m_white),
    ])

    # ---- 指針（原点が軸。回すのは前後の軸＝-Y まわり） ----
    yp = Y_FACE - 1.2
    pz = MC + PIVOT_DZ
    needle = K.join("part_needle", [
        K.cyl("nd_hub", 3.5, 2.0, at=(0, 0, 0), segs=24, material=m_needle, axis="Y", origin="center"),
        K.box("nd_blade", 0.8, 0.4, 52.0, at=(0, 0, 2.0), material=m_needle),
        K.box("nd_tail", 2.4, 0.6, 9.0, at=(0, 0, -10.0), material=m_needle),
    ])
    needle.location = Vector((0, yp, pz)) * K.MM

    # ---- 台の前の端子（赤＝＋、黒＝−） ----
    posts = {}
    for k, sx, mt in (("hi", 1, m_red), ("lo", -1, m_black)):
        x = sx * TERM_X
        K.join(f"part_binding_post__{k}", [
            K.cyl(f"bp_{k}_base", 7.0, 4.0, at=(x, TERM_Y, BASE_H), segs=32, bevel=0.8, material=mt),
            K.cyl(f"bp_{k}_cap", 5.5, 10.0, at=(x, TERM_Y, BASE_H + 4.0), segs=24, bevel=1.0, material=mt),
            K.cyl(f"bp_{k}_tip", 2.0, 4.0, at=(x, TERM_Y, BASE_H + 14.0), segs=16, material=m_brass),
        ])
        posts[k] = (x, TERM_Y, BASE_H + 18.0)
    # 端子の名札（台の上面に印刷のかわりに小さな板）
    for k, sx in (("hi", 1), ("lo", -1)):
        K.box(f"part_stand__tag{k}", 14.0, 6.0, 0.4, at=(sx * TERM_X, TERM_Y - 13.0, BASE_H), material=m_white)

    # ---- 配線（裏の端子 → 台の中 → 前の端子）。見えるのは鋼板の裏だけ ----
    def tube(name, pts, r, mt):
        segs = []
        for i, (a, b) in enumerate(zip(pts[:-1], pts[1:])):
            va, vb = Vector(a), Vector(b)
            d = vb - va
            s = K.cyl(f"{name}_{i}", r, d.length + r, at=(0, 0, 0), segs=12, material=mt, origin="center")
            s.rotation_mode = "QUATERNION"
            s.rotation_quaternion = d.normalized().to_track_quat("Z", "Y")
            s.location = (va + vb) / 2 * K.MM
            segs.append(s)
        return K.join(name, segs)

    for k, mt in (("hi", m_wire_r), ("lo", m_wire_b)):
        sx, sy, sz = rear_studs[k]
        px, py, _ = posts[k]
        tube(f"part_wiring__{k}", [
            (sx, sy, sz), (sx, sy + 4.0, sz - 4.0), (sx, sy + 5.0, BASE_H + 6.0),
            (sx, sy + 5.0, BASE_H - 2.0),
        ], 1.4, mt)

    # ---- 接続点 ----
    for k in ("hi", "lo"):
        K.empty(f"port_{k}", posts[k], (0, 0, 0), size=20)
    K.empty("port_mount", (0, 0, 0), (180, 0, 0), size=40)

    for ob in list(bpy.context.scene.objects):
        if ob.type == "MESH" and not ob.name.startswith(("part_scale", "part_case__glass", "part_needle")):
            K.shade_smooth_auto(ob)
    # 回転・位置は適用しない（指針の原点＝軸をシミュレータで使う）。スケールは 1 のまま
    K.save_blend(os.path.join(OUT, "panel-meter.blend"))
    print("保存しました:", os.path.join(OUT, "panel-meter.blend"))


if __name__ == "__main__":
    build()
