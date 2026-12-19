"""
三相同期発電機（回転界磁形・突極形・2極）の原理学習用モデルを、スクリプトで組み立てる。

    blender --background --python tools/build_generator.py
    blender models/generator/generator.blend --background --python tools/export_glb.py

できるもの：models/generator/generator.blend（.glb は export_glb.py で書き出す）

- 特定の製品ではない、原理を見るための練習用の模型。寸法はおおよそ（定格 数十 kVA 級の大きさの目安）。
- 実機（非常用発電機など）の多くは 4 極・ブラシレス励磁だが、原理を見やすくするため
  2 極の突極形回転子と、歯に巻いた集中巻の固定子コイル（U・V・W 各 2 個）にしている。
  界磁への直流はスリップリングとブラシで送る形にした。
- 座標：原点は台床の底面中央、正面は -Y（反結合側。スリップリングとブラシがある。結合側の継手は背面 +Y）、上は +Z。軸は Y 方向。
- 角度 φ は、正面（-Y 側）から見て、+X（右）から反時計回りに測る。
    固定子の歯：U = 90°・270°、V = 210°・30°、W = 330°・150°
    回転子：N 極 = 0°、S 極 = 180°（はじめの位置）
  回転子が正面から見て反時計回りに回ると、N 極は U → V → W の順に歯の前を通る（相回転 U→V→W）。
- 回転子の部品は Empty「part_rotor」（軸の中心）の子にしてある。シミュレータは part_rotor を
  three.js の z 軸（Blender の -Y）まわりに回す。
- 透かすときに関係ない部品まで透けないよう、マテリアルは透かす単位ごとに分けている。
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_kit as K  # noqa: E402

MM = K.MM
OUT = os.path.join(K.REPO, "models", "generator")

# ---- 寸法（ミリ） ----
ZC = 330.0          # 軸の高さ
BASE_H = 60.0
R_FRAME_O, R_FRAME_I = 250.0, 222.0
L_FRAME = 420.0     # 固定子枠の長さ（y -210〜210）
T_BRACKET = 24.0
R_CORE_O, R_YOKE_I = 221.0, 176.0
L_CORE = 280.0
R_TOOTH_TIP = 108.0  # 歯の先（内径）
TOOTH_W = 60.0
SHOE_HALF = 22.0     # 歯の先の広がり（片側の角度）
R_POLE = 102.0       # 回転子の外径（空げき 6mm）
POLE_HALF = 38.0
POLE_W = 58.0
L_ROTOR = 262.0
R_SHAFT = 30.0

TEETH = {"U": (90.0, 270.0), "V": (210.0, 30.0), "W": (330.0, 150.0)}
PHASE_COL = {"U": "#d8432f", "V": "#e9e4d6", "W": "#2f63c8"}   # 赤・白・青


def radial(ob, phi):
    """ローカル（+Z＝外向き、+X＝接線、Y＝軸方向、原点＝軸の中心）で作った形を、角度 φ の位置へ回す"""
    m = Matrix.Translation((0, 0, ZC * MM)) @ Matrix.Rotation(math.radians(90.0 - phi), 4, "Y")
    ob.matrix_world = m @ ob.matrix_world
    return ob


def sector(name, r_out, r_in, a0, a1, y0, y1, material, segs=None):
    """軸（Y）まわりの扇形の柱。a0〜a1 は φ（度）。r_in=0 なら中までつまった扇（円柱）"""
    full = abs(a1 - a0) >= 359.9
    n = segs or max(8, int(abs(a1 - a0) / 360.0 * 96))
    bm = bmesh.new()
    angs = [math.radians(a0 + (a1 - a0) * i / n) for i in range(n + (0 if full else 1))]

    def ring(r, y):
        return [bm.verts.new((r * MM * math.cos(a), y * MM, ZC * MM + r * MM * math.sin(a))) for a in angs]

    of, ob_ = ring(r_out, y0), ring(r_out, y1)
    m = len(angs)
    rng = range(m) if full else range(m - 1)
    if r_in > 0:
        inf, inb = ring(r_in, y0), ring(r_in, y1)
        for i in rng:
            j = (i + 1) % m
            bm.faces.new((of[i], of[j], ob_[j], ob_[i]))
            bm.faces.new((inf[j], inf[i], inb[i], inb[j]))
            bm.faces.new((of[j], of[i], inf[i], inf[j]))
            bm.faces.new((ob_[i], ob_[j], inb[j], inb[i]))
        if not full:
            bm.faces.new((of[0], inf[0], inb[0], ob_[0]))
            bm.faces.new((ob_[-1], inb[-1], inf[-1], of[-1]))
    else:
        cf = bm.verts.new((0, y0 * MM, ZC * MM))
        cb = bm.verts.new((0, y1 * MM, ZC * MM))
        for i in rng:
            j = (i + 1) % m
            bm.faces.new((of[i], of[j], ob_[j], ob_[i]))
            bm.faces.new((of[j], of[i], cf))
            bm.faces.new((ob_[i], ob_[j], cb))
        if not full:
            bm.faces.new((cf, of[0], ob_[0], cb))
            bm.faces.new((cb, ob_[-1], of[-1], cf))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return K._obj_from_bm(name, bm, material)


def ycyl(name, r, y0, y1, material, x=0.0, z=None, segs=48, bevel=0.0):
    """Y 軸向きの円柱（y0〜y1）"""
    z = ZC if z is None else z
    return K.cyl(name, r, y1 - y0, at=(x, y0, z), axis="Y", segs=segs, bevel=bevel, material=material)


def build():
    K.reset_scene()

    # ---- マテリアル（透かす単位ごとに分ける） ----
    m_base = K.mat("base_steel", "#4a5560", 0.3, 0.6)
    m_frame = K.mat("frame_paint", "#5f8a7a", 0.2, 0.45)           # 外枠（緑灰の塗装）
    m_bracket = K.mat("bracket_paint", "#5f8a7a", 0.2, 0.45)
    m_cover = K.mat("cover_paint", "#5f8a7a", 0.2, 0.45)
    m_tbox = K.mat("tbox_paint", "#56796c", 0.2, 0.45)
    m_vent = K.mat("vent_dark", "#1d2428", 0.1, 0.8)
    m_core = K.mat("stator_core", "#7d858c", 0.75, 0.38)           # 積層鉄心
    m_rcore = K.mat("rotor_core", "#8a9096", 0.75, 0.35)
    m_poleN = K.mat("pole_N", "#c0392b", 0.55, 0.4)                # 学習用に N 極は赤
    m_poleS = K.mat("pole_S", "#2b62b0", 0.55, 0.4)                # S 極は青
    m_field = K.mat("field_copper", "#c8773a", 0.85, 0.32)
    m_coil = {p: K.mat(f"coil_{p}", c, 0.35, 0.4) for p, c in PHASE_COL.items()}
    m_shaft = K.mat("shaft_steel", "#b9c0c6", 0.9, 0.25)
    m_brass = K.mat("slip_brass", "#c9a54a", 0.9, 0.3)
    m_ins = K.mat("insulator", "#2b2b2b", 0.0, 0.6)
    m_carbon = K.mat("brush_carbon", "#26272a", 0.1, 0.8)
    m_bearing = K.mat("bearing_steel", "#a7adb3", 0.9, 0.3)
    m_fan = K.mat("fan_alu", "#9aa3aa", 0.8, 0.35)
    m_coupling = K.mat("coupling_steel", "#6c747b", 0.8, 0.4)
    m_term = K.mat("terminal_brass", "#d1a94c", 0.9, 0.3)
    m_board = K.mat("terminal_board", "#e2dccb", 0.0, 0.7)
    m_green = K.mat("ground_green", "#2e8b3e", 0.2, 0.5)

    # ---- 台床と足 ----
    K.box("part_base", 520.0, 760.0, BASE_H, at=(0, 0, 0), bevel=4.0, material=m_base)
    feet = []
    for i, y in enumerate((-150.0, 150.0)):
        feet.append(K.box(f"foot_{i}", 440.0, 70.0, ZC - R_FRAME_O * 0.82 - BASE_H + 20.0,
                          at=(0, y, BASE_H), bevel=3.0, material=m_frame))
    K.join("part_foot", feet)

    # ---- 固定子枠（外枠）と冷却リブ・つり金具 ----
    frame_parts = [sector("frame_shell", R_FRAME_O, R_FRAME_I, 0, 360, -L_FRAME / 2, L_FRAME / 2, m_frame, segs=96)]
    for k in range(12):
        phi = k * 30.0 + 15.0
        if 240.0 < phi < 300.0:   # 下（足の側）は付けない
            continue
        rib = K.box(f"rib_{k}", 10.0, L_FRAME - 30.0, 22.0, at=(0, 0, R_FRAME_O - 2.0), material=m_frame, origin="bottom")
        radial(rib, phi)
        frame_parts.append(rib)
    for x in (-110.0, 110.0):    # つり金具
        eye = K.cyl(f"eye_{x}", 22.0, 12.0, at=(x, -6.0, ZC + R_FRAME_O + 30.0), axis="Y", segs=32, material=m_frame)
        frame_parts.append(eye)
        frame_parts.append(K.box(f"eyeb_{x}", 30.0, 12.0, 30.0, at=(x, 0, ZC + R_FRAME_O + 2.0), material=m_frame))
    K.join("part_frame", frame_parts)

    # ---- エンドブラケット（前・後）と軸受 ----
    for side, s in (("front", -1), ("rear", 1)):
        y_in = s * L_FRAME / 2
        y_out = y_in + s * T_BRACKET
        parts = [sector(f"br_{side}", R_FRAME_O, 0, 0, 360, min(y_in, y_out), max(y_in, y_out), m_bracket, segs=96)]
        hy0, hy1 = sorted((y_out, y_out + s * 55.0))
        parts.append(ycyl(f"br_hub_{side}", 72.0, hy0, hy1, m_bracket, segs=48, bevel=3.0))
        K.join(f"part_end_bracket__{side}", parts)
        # 通風口（外側の面に黒い窓）
        vents = []
        for k in range(8):
            phi = k * 45.0 + 22.5
            vy = y_out + s * 0.6
            v = K.box(f"vent_{side}_{k}", 50.0, 1.6, 70.0, at=(0, vy, 160.0), material=m_vent, origin="center")
            radial(v, phi)
            vents.append(v)
        K.join(f"part_end_bracket__vents_{side}", vents)
        by0, by1 = sorted((y_in - s * 10.0, y_out + s * 40.0))
        K.join(f"part_bearing__{side}", [sector(f"brg_{side}", 50.0, R_SHAFT + 1.0, 0, 360, by0, by1, m_bearing, segs=48)])

    # ---- 固定子鉄心（継鉄＋歯 6 本） ----
    core = [sector("yoke", R_CORE_O, R_YOKE_I, 0, 360, -L_CORE / 2, L_CORE / 2, m_core, segs=96)]
    for ph, angs in TEETH.items():
        for phi in angs:
            body = K.box(f"tooth_{ph}_{phi}", TOOTH_W, L_CORE, R_YOKE_I + 4.0 - (R_TOOTH_TIP + 10.0),
                         at=(0, 0, R_TOOTH_TIP + 10.0), material=m_core)
            radial(body, phi)
            core.append(body)
            core.append(sector(f"shoe_{ph}_{phi}", R_TOOTH_TIP + 14.0, R_TOOTH_TIP, phi - SHOE_HALF, phi + SHOE_HALF,
                               -L_CORE / 2, L_CORE / 2, m_core))
    stator = K.join("part_stator_core", core)

    # ---- 固定子コイル（電機子巻線。歯ごとの集中巻） ----
    for ph, angs in TEETH.items():
        for i, phi in enumerate(angs, start=1):
            c = K.frame(f"part_coil_{ph}__{i}", TOOTH_W + 4.0 + 2 * 17.0, L_CORE + 4.0 + 2 * 17.0, 44.0, 17.0,
                        at=(0, 0, R_TOOTH_TIP + 18.0), bevel=10.0, material=m_coil[ph])
            radial(c, phi)

    # ---- 回転子（part_rotor の子） ----
    rotor = K.group("part_rotor", at=(0, 0, ZC))
    rotor_parts = []
    rotor_parts.append(ycyl("part_rotor_core", 52.0, -L_ROTOR / 2 + 6, L_ROTOR / 2 - 6, m_rcore, segs=48))
    for pole, phi, m in (("N", 0.0, m_poleN), ("S", 180.0, m_poleS)):
        body = K.box(f"pole_body_{pole}", POLE_W, L_ROTOR, 44.0, at=(0, 0, 46.0), material=m)
        radial(body, phi)
        shoe = sector(f"pole_shoe_{pole}", R_POLE, R_POLE - 13.0, phi - POLE_HALF, phi + POLE_HALF,
                      -L_ROTOR / 2, L_ROTOR / 2, m)
        rotor_parts.append(K.join(f"part_rotor_pole__{pole}", [body, shoe]))
        fc = K.frame(f"part_field_coil__{pole}", POLE_W + 4.0 + 2 * 10.0, L_ROTOR + 4.0 + 2 * 10.0, 24.0, 10.0,
                     at=(0, 0, 54.0), bevel=6.0, material=m_field)
        radial(fc, phi)
        rotor_parts.append(fc)
    y_shaft0, y_shaft1 = -L_FRAME / 2 - T_BRACKET - 150.0, L_FRAME / 2 + T_BRACKET + 175.0
    rotor_parts.append(ycyl("part_shaft", R_SHAFT, y_shaft0, y_shaft1, m_shaft, segs=40, bevel=2.0))
    # 冷却ファン（結合側＝背面の内側）
    fan = [ycyl("fan_hub", 48.0, 168.0, 190.0, m_fan, segs=32)]
    for k in range(8):
        b = K.box(f"fan_blade_{k}", 8.0, 22.0, 150.0, at=(0, 179.0, 40.0), material=m_fan, origin="bottom")
        radial(b, k * 45.0)
        b.matrix_world = b.matrix_world @ Matrix.Rotation(math.radians(20), 4, "Z")
        fan.append(b)
    rotor_parts.append(K.join("part_fan", fan))
    # 継手（結合側＝背面の軸端。エンジンにつなぐ）
    y_c = y_shaft1
    rotor_parts.append(K.join("part_coupling", [
        ycyl("cp_hub", 62.0, y_c - 85.0, y_c - 20.0, m_coupling, segs=48, bevel=3.0),
        ycyl("cp_flange", 85.0, y_c - 22.0, y_c, m_coupling, segs=48, bevel=3.0),
    ]))
    # スリップリング（反結合側＝正面の外。界磁へ直流を送る）
    y_s = -(L_FRAME / 2 + T_BRACKET + 62.0)
    for i in range(2):
        y0 = y_s - i * 26.0 - 14.0
        rotor_parts.append(ycyl(f"part_slip_ring__{i + 1}", 44.0, y0, y0 + 14.0, m_brass, segs=48, bevel=1.5))
    rotor_parts.append(ycyl("part_slip_ring_insulator", 38.0, y_s - 48.0, y_s + 6.0, m_ins, segs=48))
    bpy.context.view_layer.update()   # 作ったばかりの部品の位置を確定させてから親を付ける
    for ob in rotor_parts:
        mw = ob.matrix_world.copy()
        ob.parent = rotor
        ob.matrix_parent_inverse = rotor.matrix_world.inverted()
        ob.matrix_world = mw

    # ---- ブラシ（固定） ----
    for i in range(2):
        y0 = y_s - i * 26.0 - 7.0
        K.box(f"part_brush__{i + 1}", 16.0, 12.0, 26.0, at=(0, y0, ZC + 44.0), material=m_carbon, origin="bottom")
    K.box("part_brush_holder", 60.0, 70.0, 18.0, at=(0, y_s - 20.0, ZC + 44.0 + 26.0), bevel=2.0, material=m_ins)
    # スリップリングのカバー
    yc0 = -(L_FRAME / 2 + T_BRACKET + 55.0)
    K.join("part_slip_ring_cover", [
        sector("cov_shell", 110.0, 104.0, 0, 360, yc0 - 95.0, yc0, m_cover, segs=64),
        sector("cov_end", 110.0, 0, 0, 360, yc0 - 101.0, yc0 - 95.0, m_cover, segs=64),
    ])

    # ---- 端子箱（上） ----
    tb_z = ZC + R_FRAME_O - 12.0
    K.box("part_terminal_box", 240.0, 170.0, 130.0, at=(0, 40.0, tb_z), bevel=5.0, material=m_tbox)
    K.box("part_terminal_board", 200.0, 120.0, 10.0, at=(0, 40.0, tb_z + 50.0), material=m_board)
    for k, x in zip("UVW", (-65.0, 0.0, 65.0)):
        K.join(f"part_terminal__{k}", [
            K.cyl(f"term_{k}_stud", 7.0, 34.0, at=(x, 40.0, tb_z + 60.0), segs=24, material=m_term),
            K.cyl(f"term_{k}_nut", 12.0, 8.0, at=(x, 40.0, tb_z + 72.0), segs=6, material=m_term),
            K.cyl(f"term_{k}_tag", 16.0, 2.0, at=(x, 40.0, tb_z + 60.0), segs=32, material=m_coil[k]),
        ])
    # 銘板（端子箱の正面）
    cv = K.Canvas(170.0, 64.0, 680, bg="#e8e4d8")
    cv.rect(2, 2, 166, 60, stroke="#333333", lw=0.6, r=2)
    cv.text(85, 13, 7.5, "三相同期発電機（練習用モデル）", "#111111", w=8)
    cv.text(85, 27, 5.6, "回転界磁形　2極　50Hz　3000 min⁻¹", "#222222")
    cv.text(85, 39, 5.6, "相回転 U → V → W（正面から反時計回り）", "#222222")
    cv.text(85, 51, 5.0, "原理を見るための模型。特定の製品ではありません", "#444444")
    png = cv.save(os.path.join(OUT, "textures", "nameplate.png"))
    m_np = K.mat("nameplate_print", image=png, rough=0.5)
    np_root = K.group("np_root", at=(0, 40.0 - 85.0 - 0.5, tb_z + 65.0))
    np_root.rotation_euler.x = math.radians(90)
    K.slab_uv("part_nameplate", 170.0, 64.0, 1.0, at=(0, 0, 0), top_material=m_np, side_material=m_board, parent=np_root)
    bpy.context.view_layer.update()
    for ob in list(np_root.children):
        mw = ob.matrix_world.copy()
        ob.parent = None
        ob.matrix_world = mw
    bpy.data.objects.remove(np_root, do_unlink=True)

    # 接地端子（台床の右前）
    gx, gy = 230.0, -330.0
    K.join("part_ground_terminal", [
        K.box("gt_plate", 40.0, 40.0, 4.0, at=(gx, gy, BASE_H), material=m_green),
        K.cyl("gt_bolt", 7.0, 18.0, at=(gx, gy, BASE_H + 4.0), segs=6, material=m_term),
    ])

    # ---- 接続点（port） ----
    for k, x in zip("UVW", (-65.0, 0.0, 65.0)):
        K.empty(f"port_output_{k}", (x, 40.0, tb_z + 80.0), (0, 0, 0), size=40)
    K.empty("port_ground", (gx, gy, BASE_H + 22.0), (0, 0, 0), size=30)
    K.empty("port_drive", (0, y_shaft1, ZC), (-90, 0, 0), size=60)     # エンジンへ（背面 +Y）
    K.empty("port_mount", (0, 0, 0), (180, 0, 0), size=60)

    for ob in list(bpy.context.scene.objects):
        if ob.type == "MESH":
            K.shade_smooth_auto(ob)

    K.save_blend(os.path.join(OUT, "generator.blend"))
    print("保存しました:", os.path.join(OUT, "generator.blend"))


if __name__ == "__main__":
    build()
