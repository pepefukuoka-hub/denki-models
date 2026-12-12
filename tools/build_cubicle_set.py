"""
キュービクル（受電盤・変圧器盤）、VCB（固定形の真空遮断器）、短絡接地器具 の練習用モデルを Blender で組み立てる。

    python3 tools/make_cubicle_textures.py                 # 先に文字の画像を作る（Pillow）
    blender --background --python tools/build_cubicle_set.py
    （bpy モジュールなら python3 tools/build_cubicle_set.py でも動く）

できるもの（それぞれ .blend と、tools/export_glb.py の検査を通した .glb）
- models/vcb/vcb            固定形 VCB。入・切の押しボタン、開閉表示（入＝赤／切＝緑）、ばねの蓄勢表示、動作回数計
- models/cubicle/cubicle    屋外キュービクル。左＝受電盤（高圧母線 R・S・T、接地母線、VCB の台）、右＝変圧器盤
- models/earth-tool/earth-tool  短絡接地器具（電路側クランプ、接地側クランプ、リードの集合金具）、絶縁操作棒、検電器

寸法は一般的な例（特定の製品の外形図ではない）。メーカー名・型番は入れていない。
座標：原点は底面中央、正面は -Y、上は +Z（docs/modeling-rules.md）。単位はミリで書いて、メートルで置く。

ゲーム（games/sagyouin）で動かす部品
- VCB：part_button_close / part_button_open（押すと奥へ）、part_indicator_on / part_indicator_off（どちらかを見せる）、
       part_spring_charged / part_spring_discharged
- キュービクル：part_door_left / part_door_right（原点がちょうつがい。Z 軸まわりに回すと開く）
- 接地器具：part_clamp_line を 3 つ複製して R・S・T に、part_clamp_earth を接地母線に付ける。リード線はゲームで描く
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402,F401  （bpy を先に読み込むと、bpy モジュールでも bmesh が使える）
import blender_kit as K  # noqa: E402

M = os.path.join(K.REPO, "models")


def tex(model, name):
    return os.path.join(M, model, "textures", name)


def front_label(name, w, h, at, image_mat, parent=None):
    """正面（-Y）を向いた、画像を貼った板。at は板の中心（ミリ）"""
    ob = K.plane_uv(name, w, h, (0, 0, 0), image_mat, parent=parent)
    ob.rotation_euler = (math.radians(90), 0, 0)
    ob.location = tuple(v * K.MM for v in at)
    return ob


def reset():
    """シーンを空にする。マテリアルの使い回しの記録も消す（前のシーンのものは使えないため）"""
    K.reset_scene()
    K._MATS.clear()


def export(blend_path):
    """保存して、tools/export_glb.py の検査つきで .glb を書き出す"""
    K.save_blend(blend_path)
    sys.argv = [sys.argv[0], "--"]
    import importlib
    eg = importlib.import_module("export_glb")
    try:
        eg.main()
    except SystemExit as e:   # export_glb は最後に sys.exit する
        if e.code not in (0, None):
            raise


# =================================================================
# VCB（固定形、ばね操作）
# 外形 幅440 × 奥行420 × 高さ560（一般的な 7.2kV 600A 12.5kA クラスの大きさ）
# 前面（-Y）に操作機構の箱、上に 3 相の真空バルブ（絶縁筒）、背面へ一次・二次の端子
# =================================================================
VW, VD = 440.0, 420.0
MECH_D, MECH_H = 250.0, 330.0
Y_FRONT = -VD / 2                 # 前面 -210
POLE_X = (-150.0, 0.0, 150.0)
POLE_Y = 60.0
POLE_TOP = 540.0


def build_vcb():
    reset()
    gray = K.mat("vcb_gray", "#8f979d", metal=0.2, rough=0.55)
    dark = K.mat("vcb_dark", "#3a3f44", rough=0.6)
    panel = K.mat("vcb_panel", "#5b6268", rough=0.5)
    epoxy = K.mat("vcb_epoxy", "#9b5a32", rough=0.4)
    copper = K.mat("copper", "#c87533", metal=0.9, rough=0.3)
    steel = K.mat("steel", "#b9bfc5", metal=0.8, rough=0.35)
    red = K.mat("btn_red", "#d7261e", rough=0.35)
    green = K.mat("btn_green", "#1f9a4b", rough=0.35)

    # 台（ベースのチャンネル）
    base = [K.box("b%d" % i, 40, VD, 40, at=(sx * (VW / 2 - 20), 0, 0), material=gray) for i, sx in enumerate((-1, 1))]
    K.join("part_base", base)

    # 操作機構の箱（前寄り）
    mech_y = Y_FRONT + MECH_D / 2
    K.box("part_mechanism", VW, MECH_D, MECH_H - 40, at=(0, mech_y, 40), bevel=4, material=gray)
    # 前面の操作板（少し出っ張った濃い灰色の板）
    K.box("part_panel", VW - 40, 6, MECH_H - 80, at=(0, Y_FRONT - 3, 60), bevel=2, material=panel)
    fy = Y_FRONT - 6   # 操作板の表面

    # 押しボタン（原点はボタンの付け根。ゲームで +Y へ押し込む）
    for nm, x, m, img in (("close", -140, red, "btn_close.png"), ("open", -60, green, "btn_open.png")):
        g = K.group("part_button_" + nm, at=(x, fy, 200))
        K.cyl("part_button_%s__guard" % nm, 30, 10, at=(0, 0, 0), axis="Y", material=dark, parent=g, origin="center",
              segs=32).location = (0, -5 * K.MM, 0)
        K.cyl("part_button_%s__cap" % nm, 20, 16, at=(0, 0, 0), axis="Y", bevel=3, material=m, parent=g,
              origin="center", segs=32).location = (0, -14 * K.MM, 0)
        front_label("part_button_%s__label" % nm, 64, 32, (x, fy - 0.5, 260), K.mat("vcb_" + nm, image=tex("vcb", img)))

    # 開閉表示（窓の中の板。入＝赤、切＝緑。ゲームでどちらかを見せる）
    K.box("part_indicator_frame", 92, 8, 58, at=(70, fy - 2, 221), material=dark, origin="center")
    front_label("part_indicator_on", 76, 40, (70, fy - 6.5, 250), K.mat("vcb_ind_on", image=tex("vcb", "ind_on.png")))
    front_label("part_indicator_off", 76, 40, (70, fy - 6.4, 250), K.mat("vcb_ind_off", image=tex("vcb", "ind_off.png")))
    bpy.data.objects["part_indicator_on"].location.z = 250 * K.MM
    # ばねの蓄勢表示
    K.box("part_spring_frame", 92, 8, 58, at=(70, fy - 2, 141), material=dark, origin="center")
    front_label("part_spring_charged", 76, 40, (70, fy - 6.5, 170), K.mat("vcb_sp_c", image=tex("vcb", "spring_charged.png")))
    front_label("part_spring_discharged", 76, 40, (70, fy - 6.4, 170), K.mat("vcb_sp_d", image=tex("vcb", "spring_discharged.png")))
    # 動作回数計
    K.box("part_counter_frame", 84, 8, 34, at=(160, fy - 2, 233), material=dark, origin="center")
    front_label("part_counter", 72, 24, (160, fy - 6.5, 250), K.mat("vcb_counter", image=tex("vcb", "counter.png")))
    # 手動蓄勢ハンドルの差し込み口
    K.cyl("part_charge_socket", 18, 10, at=(160, fy - 5, 160), axis="Y", material=steel, origin="center")
    K.cyl("part_charge_socket__hole", 9, 12, at=(160, fy - 6, 160), axis="Y", material=dark, origin="center")
    # 銘板
    front_label("part_nameplate", 200, 100, (-60, fy - 0.5, 120), K.mat("vcb_nameplate", image=tex("vcb", "nameplate.png")))

    # 3 相の真空バルブ（絶縁筒）と端子
    for ph, x in zip("RST", POLE_X):
        K.cyl("part_pole__%s" % ph, 52, POLE_TOP - MECH_H, at=(x, POLE_Y, MECH_H), bevel=4, material=epoxy, segs=40)
        # ひだ（沿面距離をかせぐ）
        for k in range(3):
            K.cyl("part_pole__%s_shed%d" % (ph, k), 60, 10, at=(x, POLE_Y, MECH_H + 50 + k * 45), bevel=3,
                  material=epoxy, segs=40)
        # 一次（上・電源側）と二次（下・負荷側）の端子：背面（+Y）へ出る銅帯
        K.box("part_terminal_primary__%s" % ph, 40, 160, 10, at=(x, POLE_Y + 80, POLE_TOP - 20), material=copper)
        K.box("part_terminal_secondary__%s" % ph, 40, 160, 10, at=(x, POLE_Y + 80, MECH_H + 30), material=copper)
        K.empty("port_primary_%s" % ph, (x, POLE_Y + 160, POLE_TOP - 15), rot_deg=(-90, 0, 0))
        K.empty("port_secondary_%s" % ph, (x, POLE_Y + 160, MECH_H + 35), rot_deg=(-90, 0, 0))
    K.empty("port_mount", (0, 0, 0), rot_deg=(180, 0, 0))

    # 曲面だけなめらかに
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH" and ("pole" in ob.name or "button" in ob.name or "socket" in ob.name):
            K.shade_smooth_auto(ob)
    export(os.path.join(M, "vcb", "vcb.blend"))


# =================================================================
# キュービクル
# 外形 幅2400 × 奥行1400 × 高さ2300（ベース 100 を含む）。左＝受電盤（幅1000）、右＝変圧器盤（幅1400）
# =================================================================
CW, CD, CH = 2400.0, 1400.0, 2300.0
BASE_H = 100.0
WALL = 20.0
XL0, XL1 = -CW / 2, -200.0            # 受電盤の左右
XR0, XR1 = -200.0, CW / 2              # 変圧器盤の左右
CY_FRONT, CY_BACK = -CD / 2, CD / 2
VCB_AT = (-700.0, 0.0, 900.0)          # VCB を置く台の上面中央
BUS_Z = 1900.0                         # 高圧母線（前後方向に走る銅帯）の高さ
BUS_Y0, BUS_Y1 = -150.0, 600.0         # 母線の前端・後端
EARTH_Z, EARTH_Y = 320.0, -420.0       # 接地母線


def build_cubicle():
    reset()
    outer = K.mat("cub_outer", "#c9c6b6", rough=0.6)
    inner = K.mat("cub_inner", "#d9d7cf", rough=0.7)
    base_m = K.mat("cub_base", "#4a4d50", rough=0.7)
    copper = K.mat("copper", "#c87533", metal=0.9, rough=0.3)
    porcelain = K.mat("porcelain", "#e9e4d6", rough=0.3)
    black = K.mat("cable_black", "#1c1c1c", rough=0.6)
    steel = K.mat("steel", "#b9bfc5", metal=0.8, rough=0.35)
    earth_m = K.mat("earth_green", "#2f9d4f", rough=0.4)
    tr_m = K.mat("tr_gray", "#7f8a92", rough=0.5)
    red = K.mat("ph_red", "#d7261e")
    white = K.mat("ph_white", "#f4f4f4")
    blue = K.mat("ph_blue", "#2a5bd7")

    # ベース（チャンネル）
    K.box("part_base", CW, CD, BASE_H, at=(0, 0, 0), material=base_m)
    z0 = BASE_H
    hh = CH - BASE_H - 60      # 屋根の下までの高さ
    # 外箱（背面・側面・床・天井・仕切り）
    walls = [
        K.box("w_back", CW, WALL, hh, at=(0, CY_BACK - WALL / 2, z0), material=outer),
        K.box("w_left", WALL, CD, hh, at=(-CW / 2 + WALL / 2, 0, z0), material=outer),
        K.box("w_right", WALL, CD, hh, at=(CW / 2 - WALL / 2, 0, z0), material=outer),
        K.box("w_floor", CW, CD, WALL, at=(0, 0, z0), material=inner),
        K.box("w_ceil", CW, CD, WALL, at=(0, 0, z0 + hh - WALL), material=inner),
        K.box("w_mid", WALL, CD, hh, at=(XL1, 0, z0), material=inner),
        # 前面の枠（扉のまわり）
        K.box("f_top", CW, 40, 80, at=(0, CY_FRONT + 20, z0 + hh - 80), material=outer),
        K.box("f_bot", CW, 40, 60, at=(0, CY_FRONT + 20, z0), material=outer),
        K.box("f_mid", 60, 40, hh, at=(XL1, CY_FRONT + 20, z0), material=outer),
    ]
    K.join("part_enclosure", walls)
    # 屋根（前後に少しはみ出す、少し勾配）
    roof = K.box("part_roof", CW + 120, CD + 200, 60, at=(0, 0, CH - 60), bevel=6, material=outer)
    roof.rotation_euler = (math.radians(-1.5), 0, 0)
    # 換気口（側面のガラリ）
    louv = []
    for sx in (-1, 1):
        for k in range(6):
            louv.append(K.box("lv%d%d" % (sx, k), 8, 500, 14, at=(sx * (CW / 2 + 4), 0, 1500 + k * 40), material=outer))
    K.join("part_louver", louv)

    # ---- 扉（原点＝ちょうつがい。左扉は左端、右扉は右端） ----
    door_h = hh - 140
    sign_m = K.mat("cub_sign", image=tex("cubicle", "sign_danger.png"))

    def door(name, x_hinge, width, direction, plate_img):
        g = K.group(name, at=(x_hinge, CY_FRONT, z0 + 60))
        cx = direction * width / 2
        K.box(name + "__leaf", width - 10, 30, door_h, at=(cx, 15 - 30, 0), bevel=4, material=outer, parent=g)
        # 取っ手（ハンドル）と鍵
        hx = direction * (width - 90)
        K.box(name + "__handle", 30, 40, 220, at=(hx, -48, door_h / 2 - 110), bevel=6, material=steel, parent=g)
        K.cyl(name + "__lock", 14, 20, at=(hx, -40, door_h / 2 + 150), axis="Y", material=steel, parent=g, origin="center")
        # ちょうつがい
        for hz in (200, door_h - 300):
            K.cyl(name + "__hinge%d" % hz, 12, 100, at=(0, -16, hz), material=steel, parent=g)
        # 高圧危険の表示と銘板
        front_label(name + "__sign", 360, 180, (cx, -32, door_h - 300), sign_m, parent=g)
        front_label(name + "__plate", 300, 94, (cx, -32, door_h - 520),
                    K.mat("cub_" + plate_img, image=tex("cubicle", plate_img)), parent=g)
        return g

    door("part_door_left", XL0 + 30, (XL1 - XL0) - 50, 1, "plate_incoming.png")
    door("part_door_right", XR1 - 30, (XR1 - XR0) - 50, -1, "plate_transformer.png")

    # ---- 受電盤の中 ----
    # VCB の台
    stand = [
        K.box("st_top", 560, 560, 30, at=(VCB_AT[0], VCB_AT[1], VCB_AT[2] - 30), material=base_m),
    ]
    for sx in (-1, 1):
        for sy in (-1, 1):
            stand.append(K.box("st_leg%d%d" % (sx, sy), 40, 40, VCB_AT[2] - 30 - z0,
                               at=(VCB_AT[0] + sx * 250, VCB_AT[1] + sy * 250, z0), material=base_m))
    K.join("part_vcb_stand", stand)
    K.empty("port_vcb", VCB_AT, rot_deg=(0, 0, 0))

    # 高圧母線（前後に走る銅帯。前端に短絡接地のクランプを付ける）
    phase_m = {"R": red, "S": white, "T": blue}
    for ph, x in zip("RST", (VCB_AT[0] + px for px in POLE_X)):
        K.box("part_bus__%s" % ph, 50, BUS_Y1 - BUS_Y0, 10, at=(x, (BUS_Y0 + BUS_Y1) / 2, BUS_Z), material=copper)
        # 相の色（前端の近く）
        K.box("part_bus__%s_mark" % ph, 54, 40, 14, at=(x, BUS_Y0 + 90, BUS_Z - 2), material=phase_m[ph])
        # 支持がいし（天井から）
        for yy in (BUS_Y0 + 200, BUS_Y1 - 80):
            K.cyl("part_bus__%s_ins%d" % (ph, yy), 30, CH - 60 - WALL - (BUS_Z + 10) - z0 + z0, at=(x, yy, BUS_Z + 10),
                  material=porcelain, segs=24)
        # VCB の一次端子へ下りる銅帯（VCB の端子は背面 y=+220 付近）
        vy = VCB_AT[1] + POLE_Y + 160
        top_z = VCB_AT[2] + POLE_TOP - 15
        K.box("part_bus__%s_drop" % ph, 40, 10, BUS_Z - top_z, at=(x, vy, top_z), material=copper)
        K.box("part_bus__%s_link" % ph, 40, 30, 10, at=(x, vy, BUS_Z - 5), material=copper)
        # 引込ケーブル（天井の後ろから下りてくる）
        K.cyl("part_incoming_cable__%s" % ph, 22, CH - 80 - BUS_Z - z0 + 60, at=(x, BUS_Y1 - 30, BUS_Z), material=black, segs=20)
        K.cyl("part_incoming_cable__%s_head" % ph, 34, 140, at=(x, BUS_Y1 - 30, BUS_Z + 20), material=black, segs=20)
        # 負荷側（VCB の二次端子から変圧器盤へ）のケーブル
        sz = VCB_AT[2] + MECH_H + 35
        K.box("part_load_cable__%s" % ph, 26, 26, sz - z0 - 40, at=(x, vy + 80, z0 + 40), material=black)
        K.box("part_load_cable__%s_link" % ph, 30, 90, 10, at=(x, vy + 40, sz - 5), material=copper)
        # 短絡接地のクランプを付ける場所（母線の前端。矢印は手前へ）
        K.empty("port_bus_%s" % ph, (x, BUS_Y0 + 40, BUS_Z + 5), rot_deg=(90, 0, 0))
        # 検電する場所（母線の前端の少し奥）
        K.empty("port_detect_%s" % ph, (x, BUS_Y0 + 120, BUS_Z + 5), rot_deg=(90, 0, 0))

    # 接地母線（緑の帯）と接地線
    K.box("part_earth_bar", 600, 12, 50, at=(VCB_AT[0], EARTH_Y, EARTH_Z), material=copper)
    K.box("part_earth_bar__mark", 600, 14, 12, at=(VCB_AT[0], EARTH_Y, EARTH_Z + 50), material=earth_m)
    for bx in (-250, 250):
        K.box("part_earth_bar__ins%d" % (0 if bx < 0 else 1), 40, 100, 40, at=(VCB_AT[0] + bx, EARTH_Y + 56, EARTH_Z + 5), material=porcelain)
    K.cyl("part_earth_bar__wire", 10, EARTH_Z - z0, at=(VCB_AT[0] + 280, EARTH_Y, z0), material=earth_m, segs=12)
    K.empty("port_earth", (VCB_AT[0] - 200, EARTH_Y - 10, EARTH_Z + 25), rot_deg=(90, 0, 0))

    # ---- 変圧器盤の中（変圧器とケーブル） ----
    tx, ty = 500.0, 150.0
    K.box("part_transformer", 760, 480, 820, at=(tx, ty, z0 + 120), bevel=10, material=tr_m)
    K.box("part_transformer__stand", 700, 420, 120, at=(tx, ty, z0), material=base_m)
    fins = [K.box("fin%d" % k, 8, 120, 620, at=(tx - 330 + k * 60, ty - 300, z0 + 220), material=tr_m) for k in range(12)]
    K.join("part_transformer__fins", fins)
    for k, ph in enumerate("UVW"):
        K.cyl("part_transformer__hv_%s" % ph, 30, 160, at=(tx - 200 + k * 200, ty + 60, z0 + 940), material=porcelain, segs=24)
    for k in range(4):
        K.cyl("part_transformer__lv%d" % k, 24, 110, at=(tx - 240 + k * 160, ty - 120, z0 + 940), material=porcelain, segs=24)
    for k in range(3):
        x = tx - 200 + k * 200
        K.cyl("part_transformer__cable%d" % k, 18, CH - 80 - (z0 + 1100) - z0 + z0, at=(x, ty + 60, z0 + 1100), material=black, segs=16)
    K.empty("port_mount", (0, 0, 0), rot_deg=(180, 0, 0))

    for ob in bpy.context.scene.objects:
        if ob.type == "MESH" and ("ins" in ob.name or "cable" in ob.name or "hv_" in ob.name or "__lv" in ob.name):
            K.shade_smooth_auto(ob)
    export(os.path.join(M, "cubicle", "cubicle.blend"))


# =================================================================
# 短絡接地器具・絶縁操作棒・検電器
# 置き方：横に並べるだけ。ゲームでは名前で取り出して使う
# - part_clamp_line：原点＝あごの中心（母線を挟むところ）。リードは port_clamp_line_lead（下）から
# - part_clamp_earth：原点＝あごの中心
# - part_junction：リードの集合金具（R・S・T・E の 4 か所）
# - part_stick：絶縁操作棒（長さ 1500。原点＝握りの下端、先端は +Z）
# - part_detector：高圧検電器（原点＝取付部、先端は +Z）
# =================================================================
def build_earth_tool():
    reset()
    alu = K.mat("alu", "#c3c8cc", metal=0.85, rough=0.35)
    dark = K.mat("tool_dark", "#2b2b2b", rough=0.6)
    stick_m = K.mat("stick_orange", "#f08a1c", rough=0.45)
    guard_m = K.mat("guard_red", "#d7261e", rough=0.45)
    yellow = K.mat("det_yellow", "#f4d21f", rough=0.4)
    lamp = K.mat("det_lamp", "#ff3b30", rough=0.3, emit="#ff3b30")
    green = K.mat("earth_green", "#2f9d4f", rough=0.4)
    tag_m = K.mat("tool_tag", image=tex("earth-tool", "tag.png"))

    # 電路側クランプ（C 形のあごを、ねじで締める。下に操作棒を引っかける環）
    g = K.group("part_clamp_line", at=(0, 0, 0))
    K.box("part_clamp_line__back", 18, 30, 110, at=(0, 22, -60), bevel=3, material=alu, parent=g)     # 背骨
    K.box("part_clamp_line__jaw", 18, 52, 16, at=(0, 4, 10), bevel=3, material=alu, parent=g)        # 上のあご
    K.box("part_clamp_line__seat", 18, 40, 14, at=(0, 6, -46), bevel=3, material=alu, parent=g)      # 下の受け
    K.cyl("part_clamp_line__screw", 7, 70, at=(0, -2, -80), material=alu, parent=g, segs=16)
    K.cyl("part_clamp_line__eye", 16, 6, at=(0, -2, -96), axis="Y", material=alu, parent=g, origin="center")
    K.box("part_clamp_line__lug", 20, 20, 24, at=(0, 34, -78), material=alu, parent=g)
    K.empty("port_clamp_line_lead", (0, 40, -78), rot_deg=(180, 0, 0), parent=g)

    # 接地側クランプ（緑の握り、ねじ締め）
    g = K.group("part_clamp_earth", at=(300, 0, 0))
    K.box("part_clamp_earth__jaw", 30, 70, 14, at=(0, 0, 14), bevel=3, material=alu, parent=g)
    K.box("part_clamp_earth__back", 30, 16, 70, at=(0, 36, -30), bevel=3, material=alu, parent=g)
    K.box("part_clamp_earth__seat", 30, 70, 14, at=(0, 0, -30), bevel=3, material=alu, parent=g)
    K.cyl("part_clamp_earth__screw", 8, 70, at=(0, -10, -90), material=alu, parent=g, segs=16)
    K.cyl("part_clamp_earth__grip", 18, 70, at=(0, -10, -160), material=green, parent=g, segs=20)
    K.empty("port_clamp_earth_lead", (0, 44, -20), rot_deg=(-90, 0, 0), parent=g)

    # リードの集合金具（短絡接地中の札つき）
    g = K.group("part_junction", at=(600, 0, 0))
    K.box("part_junction__bar", 160, 30, 24, at=(0, 0, 0), bevel=3, material=alu, parent=g)
    for k, nm in enumerate(("R", "S", "T", "E")):
        x = -60 + k * 40
        K.cyl("part_junction__bolt_%s" % nm, 8, 16, at=(x, 0, 24), material=alu, parent=g, segs=12)
        K.empty("port_junction_%s" % nm, (x, 0, 34), rot_deg=(0, 0, 0), parent=g)
    tag = front_label("part_junction__tag", 120, 60, (0, -16, -50), tag_m, parent=g)
    tag.location = (0, -16 * K.MM, -50 * K.MM)

    # 絶縁操作棒（FRP、オレンジ。つばで握る範囲を分ける）
    g = K.group("part_stick", at=(900, 0, 0))
    K.cyl("part_stick__grip", 18, 500, at=(0, 0, 0), material=dark, parent=g, segs=20)
    K.cyl("part_stick__guard", 40, 16, at=(0, 0, 500), material=guard_m, parent=g, segs=24)
    K.cyl("part_stick__rod", 15, 960, at=(0, 0, 516), material=stick_m, parent=g, segs=20)
    K.cyl("part_stick__tip", 10, 30, at=(0, 0, 1476), material=alu, parent=g, segs=16)
    K.empty("port_stick_tip", (0, 0, 1506), parent=g)

    # 高圧検電器（黄色、先に表示灯）
    g = K.group("part_detector", at=(1100, 0, 0))
    K.cyl("part_detector__body", 22, 220, at=(0, 0, 0), material=yellow, parent=g, segs=24)
    K.cyl("part_detector__lamp", 23, 30, at=(0, 0, 150), material=lamp, parent=g, segs=24)
    K.cyl("part_detector__probe", 4, 80, at=(0, 0, 220), material=alu, parent=g, segs=12)
    K.empty("port_detector_tip", (0, 0, 300), parent=g)

    K.empty("port_mount", (0, 0, -200), rot_deg=(180, 0, 0))
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH" and ("stick" in ob.name or "detector" in ob.name or "screw" in ob.name or "grip" in ob.name):
            K.shade_smooth_auto(ob)
    export(os.path.join(M, "earth-tool", "earth-tool.blend"))


if __name__ == "__main__":
    which = [a for a in sys.argv[1:] if a in ("vcb", "cubicle", "earth-tool")] or ["vcb", "cubicle", "earth-tool"]
    if "vcb" in which:
        build_vcb()
    if "cubicle" in which:
        build_cubicle()
    if "earth-tool" in which:
        build_earth_tool()
