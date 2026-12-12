"""
キュービクル（受電盤・変圧器盤）、VCB（固定形の真空遮断器）、短絡接地器具 の練習用モデルを Blender で組み立てる。

    python3 tools/make_cubicle_textures.py                 # 先に文字の画像を作る（Pillow）
    blender --background --python tools/build_cubicle_set.py
    （bpy モジュールなら python3 tools/build_cubicle_set.py でも動く）

できるもの（それぞれ .blend と、tools/export_glb.py の検査を通した .glb）
- models/vcb/vcb            固定形 VCB。入・切の押しボタン、開閉表示（入＝赤／切＝緑）、ばねの蓄勢表示、動作回数計
- models/lbs-pf/lbs-pf      PF付 LBS（高圧交流負荷開閉器＋限流ヒューズ）。3 相のブレードを連結棒でつなぎ、フック環を操作棒で引いて開く
- models/cubicle/cubicle    屋外キュービクル（PF・S形）。左＝受電盤（引込ケーブル・ケーブルヘッド → VCT → PF付LBS、接地母線）、
                            右＝変圧器盤（三相変圧器、高圧カットアウト経由の単相変圧器、低圧配電盤の配線用遮断器）
- models/earth-tool/earth-tool  短絡接地器具（電路側クランプ、接地側クランプ、リードの集合金具）、絶縁操作棒、検電器

寸法は一般的な例（特定の製品の外形図ではない）。メーカー名・型番は入れていない。
座標：原点は底面中央、正面は -Y、上は +Z（docs/modeling-rules.md）。単位はミリで書いて、メートルで置く。

ゲーム（games/sagyouin）で動かす部品
- VCB：part_button_close / part_button_open（押すと奥へ）、part_indicator_on / part_indicator_off（どちらかを見せる）、
       part_spring_charged / part_spring_discharged
- LBS：part_blades（原点がちょうつがいの軸。X 軸まわりに +55° 回すと開く）、port_hook（フック環）
- キュービクル：part_mccb_lever__0〜6（配線用遮断器のレバー。X 軸まわりに回すと切）、part_door_left / part_door_right（原点がちょうつがい。Z 軸まわりに回すと開く）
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
# PF付 LBS（高圧交流負荷開閉器・限流ヒューズ付き）3 極、フック棒で操作する形
# 外形 幅640 × 奥行380 × 高さ930（一般的な 7.2kV 200A クラスの大きさ。特定製品の外形図ではない）
# 背面（+Y）の鋼製の枠から、相ごとに がいし が手前へ出る。手前の面に
#   上：固定接触子と消弧室（一次端子は上）／中：ブレード（下のちょうつがいで前へ倒れて開く）／下：限流ヒューズ（PF）と二次端子
# 3 相のブレードは、手前の絶縁の連結棒でつながっていて、中央のフック環を操作棒で引くと 3 相いっしょに開く
# =================================================================
LBS_PX = (-200.0, 0.0, 200.0)
LBS_Y = -60.0                     # 充電部の面（手前）
LBS_HINGE_Z = 470.0               # ブレードのちょうつがいの高さ
LBS_BLADE = 320.0                 # ブレードの長さ
LBS_TOP_Z = 898.0                 # 一次端子（銅帯）の上面
LBS_OPEN_DEG = 55.0               # 開いたときの角度（ゲームでは X 軸まわりに +55°）


def build_lbs():
    reset()
    steel = K.mat("lbs_steel", "#7d868c", metal=0.5, rough=0.5)
    epoxy = K.mat("lbs_epoxy", "#8a5a33", rough=0.35)          # エポキシ樹脂のがいし（茶）
    chute = K.mat("lbs_chute", "#26292c", rough=0.6)            # 消弧室
    copper = K.mat("lbs_copper", "#c87533", metal=0.9, rough=0.3)
    silver = K.mat("lbs_silver", "#c9ced3", metal=0.9, rough=0.25)
    tie = K.mat("lbs_tie", "#d9822b", rough=0.45)               # 絶縁の連結棒
    pf_m = K.mat("lbs_pf", "#efe8d2", rough=0.35)
    red = K.mat("lbs_red", "#c62828", rough=0.4)
    barrier_m = K.mat("lbs_barrier", "#4b4f52", rough=0.7)
    black = K.mat("lbs_black", "#151515", rough=0.5)

    # ---- 背面の枠（取付枠）：柱 2 本と横の形鋼 3 段 ----
    fr = [K.box("fr_post%d" % i, 40, 50, 930, at=(sx * 300, 175, 0), material=steel) for i, sx in enumerate((-1, 1))]
    for z in (80.0, 420.0, 760.0):
        fr.append(K.box("fr_ch%d" % int(z), 640, 50, 50, at=(0, 175, z), material=steel))
    fr.append(K.box("fr_base", 640, 60, 70, at=(0, 170, 0), material=steel))
    K.join("part_frame", fr)
    front_label("part_nameplate", 180, 70, (0, 138, 35), K.mat("lbs_name", image=tex("lbs-pf", "nameplate.png")))

    # ---- 操作機構（右側の箱。ばねで速く入切する） ----
    K.box("part_mechanism", 90, 150, 240, at=(360, 120, 380), bevel=6, material=steel)
    K.cyl("part_mechanism__shaft", 12, 720, at=(-360, LBS_Y + 40, LBS_HINGE_Z), axis="X", material=silver, segs=16)

    for ph, x in zip("RST", LBS_PX):
        # がいし（上・ちょうつがい・ヒューズの下）
        for nm, z in (("top", 800.0), ("mid", LBS_HINGE_Z), ("low", 115.0)):
            K.cyl("part_insulator__%s_%s" % (ph, nm), 28, 170, at=(x, -20, z), axis="Y", material=epoxy, segs=24)
            for k in range(3):   # ひだ
                K.cyl("part_insulator__%s_%s_r%d" % (ph, nm, k), 36, 10, at=(x, 20 + k * 40, z), axis="Y", material=epoxy, segs=24)
        # 上：固定接触子と消弧室、一次端子
        K.box("part_chute__%s" % ph, 74, 90, 130, at=(x, LBS_Y, 760), bevel=6, material=chute)
        K.box("part_primary__%s" % ph, 44, 130, 8, at=(x, LBS_Y + 20, 890), material=copper)
        K.box("part_primary__%s_mark" % ph, 46, 20, 10, at=(x, LBS_Y - 15, 889), material=K.mat("lbs_ph_" + ph, {"R": "#d7261e", "S": "#f4f4f4", "T": "#2a5bd7"}[ph]))
        # ちょうつがいの台
        K.box("part_hinge__%s" % ph, 64, 60, 50, at=(x, LBS_Y, LBS_HINGE_Z - 35), material=silver)
        # 下：限流ヒューズ（PF）。上の口金・筒・下の口金・ストライカ（溶断すると赤いピンが出る）
        K.cyl("part_pf__%s_cap_top" % ph, 34, 30, at=(x, LBS_Y, 400), material=silver, segs=32)
        K.cyl("part_pf__%s" % ph, 32, 230, at=(x, LBS_Y, 170), material=pf_m, segs=32)
        K.cyl("part_pf__%s_band" % ph, 32.6, 14, at=(x, LBS_Y, 362), material=red, segs=32)
        K.cyl("part_pf__%s_cap_bot" % ph, 34, 30, at=(x, LBS_Y, 140), material=silver, segs=32)
        front_label("part_pf__%s_label" % ph, 46, 46, (x, LBS_Y - 33, 270), K.mat("lbs_pf_label", image=tex("lbs-pf", "pf_label.png")))
        K.cyl("part_pf_striker__%s" % ph, 7, 14, at=(x, LBS_Y, 126), material=red, segs=16)
        # 下の口金の台と二次端子
        K.box("part_secondary__%s" % ph, 60, 50, 40, at=(x, LBS_Y, 100), material=silver)
        K.box("part_secondary__%s_bar" % ph, 40, 210, 8, at=(x, LBS_Y + 105, 60), material=copper)
        # ポート：一次・二次の端子、短絡接地のクランプを掛ける所・検電する所（一次端子の手前）
        K.empty("port_primary_%s" % ph, (x, LBS_Y + 80, LBS_TOP_Z), rot_deg=(-90, 0, 0))
        K.empty("port_secondary_%s" % ph, (x, LBS_Y + 205, 64), rot_deg=(-90, 0, 0))
        K.empty("port_earth_%s" % ph, (x, LBS_Y - 30, LBS_TOP_Z), rot_deg=(90, 0, 0))
        K.empty("port_detect_%s" % ph, (x, LBS_Y + 10, LBS_TOP_Z), rot_deg=(90, 0, 0))

    # 相間の絶縁バリア
    for i, bx in enumerate((-100.0, 100.0)):
        K.box("part_barrier__%d" % i, 6, 230, 800, at=(bx, -35, 90), material=barrier_m)

    # ---- ブレード（3 相まとめて回る。原点＝ちょうつがいの軸、閉じた状態で真上へ） ----
    g = K.group("part_blades", at=(0, LBS_Y, LBS_HINGE_Z))
    for ph, x in zip("RST", LBS_PX):
        for sx in (-1, 1):
            K.box("part_blades__%s_%d" % (ph, sx + 1), 6, 30, LBS_BLADE - 10, at=(x + sx * 12, 0, 0), material=copper, parent=g)
        K.box("part_blades__%s_tip" % ph, 34, 30, 24, at=(x, 0, LBS_BLADE - 24), material=silver, parent=g)
        K.box("part_blades__%s_tiebracket" % ph, 18, 34, 22, at=(x, -24, 210), material=silver, parent=g)
    K.cyl("part_blades__tie", 13, 470, at=(-235, -42, 221), axis="X", material=tie, parent=g, segs=20)
    # フック環（操作棒を掛ける）
    K.box("part_blades__hook_stem", 14, 40, 14, at=(0, -70, 214), material=silver, parent=g)
    K.cyl("part_blades__hook", 24, 8, at=(0, -96, 238), axis="Y", material=silver, parent=g, segs=24, origin="center")
    K.cyl("part_blades__hook_hole", 15, 9, at=(0, -96, 238), axis="Y", material=black, parent=g, segs=20, origin="center")
    K.empty("port_hook", (0, -96, 238), rot_deg=(90, 0, 0), parent=g)

    K.empty("port_mount", (0, 175, 0), rot_deg=(180, 0, 0))
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH" and ("insulator" in ob.name or "pf" in ob.name or "tie" in ob.name or "hook" in ob.name or "shaft" in ob.name):
            K.shade_smooth_auto(ob)
    export(os.path.join(M, "lbs-pf", "lbs-pf.blend"))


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
LBS_AT = (-700.0, 150.0, 1050.0)       # PF付LBS の取付位置（LBS の原点＝枠の下の中央）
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

    # ---- 受電盤の中（PF・S形：引込ケーブル → VCT → PF付LBS → 変圧器盤へ） ----
    lx, ly, lz = LBS_AT
    # LBS の取付枠（床から天井までの形鋼 2 本と横の受け）
    mount = [K.box("mt_post%d" % i, 50, 40, hh - 2 * WALL, at=(lx + sx * 345, ly + 220, z0 + WALL), material=base_m)
             for i, sx in enumerate((-1, 1))]
    for z in (lz, lz + 760):
        mount.append(K.box("mt_beam%d" % int(z), 740, 40, 50, at=(lx, ly + 220, z), material=base_m))
    K.join("part_lbs_mount", mount)
    K.empty("port_lbs", LBS_AT, rot_deg=(0, 0, 0))

    # VCT（取引用の計器用変成器。床の奥。上に高圧端子 6 本：手前＝電源側 S、奥＝負荷側 L）
    vx, vy, vh = lx, 500.0, 420.0
    K.box("part_vct", 520, 300, vh, at=(vx, vy, z0 + WALL), bevel=8, material=tr_m)
    front_label("part_vct__plate", 260, 100, (vx, vy - 152, z0 + WALL + 250), K.mat("cub_plate_vct", image=tex("cubicle", "plate_vct.png")))
    vtop = z0 + WALL + vh
    px = [lx + p for p in LBS_PX]
    for ph, x in zip("RST", px):
        for row, yy in (("S", vy - 70), ("L", vy + 70)):
            K.cyl("part_vct__%s%s" % (row, ph), 22, 110, at=(x, yy, vtop), material=porcelain, segs=20)
            for k in range(3):
                K.cyl("part_vct__%s%s_r%d" % (row, ph, k), 30, 8, at=(x, yy, vtop + 20 + k * 28), material=porcelain, segs=20)
    btop = vtop + 110
    # 引込ケーブル（床から立ち上がり、ケーブルヘッドで端末処理 → VCT の電源側へ）
    for i, (ph, x) in enumerate(zip("RST", px)):
        cx, cy = XL0 + 90 + i * 70, 560.0
        hz = 900.0 + i * 40
        K.cyl("part_incoming_cable__%s" % ph, 22, 700 - z0, at=(cx, cy, z0), material=black, segs=20)
        K.cyl("part_incoming_cable__%s_head" % ph, 30, 140, at=(cx, cy, 700), r2=20, material=black, segs=20)
        for k in range(3):
            K.cyl("part_incoming_cable__%s_skirt%d" % (ph, k), 34, 8, at=(cx, cy, 760 + k * 26), material=K.mat("rubber_gray", "#9aa0a6", rough=0.8), segs=20)
        K.cyl("part_incoming_cable__%s_up" % ph, 10, hz - 840, at=(cx, cy, 840), material=K.mat("kip_white", "#e9e7df", rough=0.6), segs=12)
        K.cyl("part_incoming_cable__%s_run" % ph, 10, x - cx, at=(cx, cy, hz), axis="X", material=K.mat("kip_white"), segs=12)
        K.cyl("part_incoming_cable__%s_run2" % ph, 10, cy - (vy - 70), at=(x, vy - 70, hz), axis="Y", material=K.mat("kip_white"), segs=12)
        K.cyl("part_incoming_cable__%s_down" % ph, 10, hz - btop, at=(x, vy - 70, btop), material=K.mat("kip_white"), segs=12)
    # VCT の負荷側 → LBS の一次端子（奥を上って、上から手前へ）
    ptop = lz + LBS_TOP_Z
    for ph, x in zip("RST", px):
        K.cyl("part_lbs_feed__%s_up" % ph, 10, ptop + 20 - btop, at=(x, vy + 70, btop), material=K.mat("kip_white"), segs=12)
        K.cyl("part_lbs_feed__%s_run" % ph, 10, (vy + 70) - (ly + LBS_Y + 80), at=(x, ly + LBS_Y + 80, ptop + 20), axis="Y", material=K.mat("kip_white"), segs=12)
        K.box("part_lbs_feed__%s_lug" % ph, 34, 40, 14, at=(x, ly + LBS_Y + 80, ptop), material=copper)
        # 短絡接地のクランプを掛ける所・検電する所＝LBS の一次端子の手前（受電側）
        K.empty("port_bus_%s" % ph, (x, ly + LBS_Y - 30, ptop), rot_deg=(90, 0, 0))
        K.empty("port_detect_%s" % ph, (x, ly + LBS_Y + 10, ptop), rot_deg=(90, 0, 0))

    # LBS の二次端子 → 変圧器盤への母線（仕切りを抜けて、変圧器の高圧端子へ）
    tx, ty = 400.0, 230.0                     # 三相変圧器
    hv_x = {"R": tx + 200, "S": tx, "T": tx - 200}
    bus_z = {"R": 1420.0, "S": 1360.0, "T": 1300.0}
    by = ly + LBS_Y + 205                     # 二次端子の奥の位置
    sec_z = lz + 64
    tr_top = z0 + 120 + 820
    phase_m = {"R": red, "S": white, "T": blue}
    for ph, x in zip("RST", px):
        z = bus_z[ph]
        K.box("part_bus__%s_up" % ph, 30, 8, z - sec_z, at=(x, by, sec_z), material=copper)
        K.box("part_bus__%s" % ph, hv_x[ph] - x + 15, 8, 30, at=((x + hv_x[ph]) / 2, by, z - 15), material=copper)
        K.box("part_bus__%s_mark" % ph, 60, 12, 34, at=(x + 120, by, z - 17), material=phase_m[ph])
        K.box("part_bus__%s_down" % ph, 30, 8, z - (tr_top + 160), at=(hv_x[ph], by, tr_top + 160), material=copper)
        # 母線の支持がいし（仕切りの右）
        K.cyl("part_bus__%s_ins" % ph, 22, 90, at=(XL1 + 60, by + 8, z - 15), axis="Y", material=porcelain, segs=20)

    # 接地母線（緑の帯）と接地端子の表示
    K.box("part_earth_bar", 600, 12, 50, at=(lx, EARTH_Y, EARTH_Z), material=copper)
    K.box("part_earth_bar__mark", 600, 14, 12, at=(lx, EARTH_Y, EARTH_Z + 50), material=earth_m)
    for bx in (-250, 250):
        K.box("part_earth_bar__ins%d" % (0 if bx < 0 else 1), 40, 100, 40, at=(lx + bx, EARTH_Y + 56, EARTH_Z + 5), material=porcelain)
    K.cyl("part_earth_bar__wire", 10, EARTH_Z - z0, at=(lx + 280, EARTH_Y, z0), material=earth_m, segs=12)
    front_label("part_earth_bar__plate", 260, 50, (lx, EARTH_Y - 8, EARTH_Z + 110), K.mat("cub_plate_earth", image=tex("cubicle", "plate_earth.png")))
    K.empty("port_earth", (lx - 200, EARTH_Y - 10, EARTH_Z + 25), rot_deg=(90, 0, 0))

    # ---- 変圧器盤の中：三相変圧器・単相変圧器（高圧カットアウト経由）・低圧配電盤 ----
    K.box("part_transformer", 640, 480, 820, at=(tx, ty, z0 + 120), bevel=10, material=tr_m)
    K.box("part_transformer__stand", 600, 420, 120, at=(tx, ty, z0), material=base_m)
    fins = [K.box("fin%d" % k, 8, 120, 620, at=(tx - 270 + k * 60, ty - 300, z0 + 220), material=tr_m) for k in range(10)]
    K.join("part_transformer__fins", fins)
    front_label("part_transformer__plate", 220, 95, (tx + 150, ty - 362, z0 + 720), K.mat("cub_plate_tr3", image=tex("cubicle", "plate_tr3.png")))
    for ph in "RST":
        K.cyl("part_transformer__hv_%s" % ph, 30, 160, at=(hv_x[ph], by, tr_top), material=porcelain, segs=24)
    lv_x = [tx - 240 + k * 160 for k in range(4)]
    for k, x in enumerate(lv_x):
        K.cyl("part_transformer__lv%d" % k, 24, 110, at=(x, ty - 140, tr_top), material=porcelain, segs=24)
        if k < 3:   # 低圧ケーブル（上の配電盤へ）
            K.cyl("part_lv_cable__3_%d" % k, 16, 1700 - (tr_top + 110), at=(x, ty - 140, tr_top + 110), material=black, segs=14)
            K.cyl("part_lv_cable__3_%d_run" % k, 16, 640 - (ty - 140), at=(x, ty - 140, 1700), axis="Y", material=black, segs=14)

    t1x, t1y = 950.0, 350.0
    t1_top = z0 + 100 + 600
    K.box("part_transformer1", 380, 300, 600, at=(t1x, t1y, z0 + 100), bevel=8, material=tr_m)
    K.box("part_transformer1__stand", 340, 260, 100, at=(t1x, t1y, z0), material=base_m)
    front_label("part_transformer1__plate", 180, 78, (t1x, t1y - 152, z0 + 520), K.mat("cub_plate_tr1", image=tex("cubicle", "plate_tr1.png")))
    pcz = 1150.0
    for k, x in enumerate((t1x - 90, t1x + 90)):
        K.cyl("part_transformer1__hv%d" % k, 24, 110, at=(x, t1y, t1_top), material=porcelain, segs=20)
        K.cyl("part_transformer1__lv%d" % k, 20, 90, at=(x, t1y + 100, t1_top), material=porcelain, segs=20)
        # 高圧カットアウト（PC）：白い磁器の箱。中に筒形のヒューズ
        K.box("part_pc%d" % k, 90, 120, 230, at=(x, t1y, pcz), bevel=10, material=porcelain)
        K.box("part_pc%d__lid" % k, 70, 14, 150, at=(x, t1y - 66, pcz + 40), bevel=4, material=K.mat("pc_lid", "#f6f3ea", rough=0.3))
        K.cyl("part_pc%d__wire_dn" % k, 9, pcz - (t1_top + 110), at=(x, t1y, t1_top + 110), material=K.mat("kip_white"), segs=12)
    # PC の取付枠
    K.box("part_pc_mount", 300, 30, 400, at=(t1x, t1y + 75, pcz - 80), material=base_m)
    # PC の電源側：R 母線と T 母線からの分岐
    K.box("part_pc_tap__R", t1x - 90 - hv_x["R"] + 15, 8, 30, at=((t1x - 90 + hv_x["R"]) / 2, by, bus_z["R"] - 15), material=copper)
    K.cyl("part_pc_tap__R_dn", 9, bus_z["R"] - 30 - (pcz + 230), at=(t1x - 90, t1y, pcz + 230), material=K.mat("kip_white"), segs=12)
    K.cyl("part_pc_tap__R_run", 9, t1y - by, at=(t1x - 90, by, bus_z["R"] - 30), axis="Y", material=K.mat("kip_white"), segs=12)
    K.cyl("part_pc_tap__T_up", 9, 1520 - bus_z["T"], at=(hv_x["T"], t1y, bus_z["T"] - 15), material=K.mat("kip_white"), segs=12)
    K.box("part_pc_tap__T_link", 20, t1y - by, 10, at=(hv_x["T"], (t1y + by) / 2, bus_z["T"] - 20), material=copper)
    K.cyl("part_pc_tap__T_run", 9, t1x + 90 - hv_x["T"], at=(hv_x["T"], t1y, 1520), axis="X", material=K.mat("kip_white"), segs=12)
    K.cyl("part_pc_tap__T_dn", 9, 1520 - (pcz + 230), at=(t1x + 90, t1y, pcz + 230), material=K.mat("kip_white"), segs=12)
    for k, x in enumerate((t1x - 90, t1x + 90)):
        K.cyl("part_lv_cable__1_%d" % k, 14, 1720 - (t1_top + 90), at=(x, t1y + 100, t1_top + 90), material=black, segs=14)
        K.cyl("part_lv_cable__1_%d_run" % k, 14, 640 - (t1y + 100), at=(x, t1y + 100, 1720), axis="Y", material=black, segs=14)

    # 低圧配電盤（奥の壁の上。配線用遮断器 MCCB が並ぶ）
    panel_y = CY_BACK - WALL - 20
    K.box("part_lv_panel", 1100, 20, 500, at=(500, panel_y, 1650), material=K.mat("lv_panel", "#b9bcb4", rough=0.6))
    front_label("part_lv_panel__plate", 300, 56, (500, panel_y - 12, 2105), K.mat("cub_plate_lv", image=tex("cubicle", "plate_lv.png")))
    mccb_m = K.mat("mccb", "#2b2e31", rough=0.5)
    tog_m = K.mat("mccb_toggle", "#f2f2ee", rough=0.4)
    for k in range(7):
        big = k == 0
        w, h = (110, 190) if big else (80, 140)
        x = 70 + k * 135
        K.box("part_mccb__%d" % k, w, 70, h, at=(x, panel_y - 45, 1780), bevel=4, material=mccb_m)
        # レバー（入＝上、切＝下。ゲームでは X 軸まわりに倒す）
        lg = K.group("part_mccb_lever__%d" % k, at=(x, panel_y - 80, 1780 + h / 2))
        K.box("part_mccb_lever__%d_bar" % k, 18 if big else 14, 14, 34, at=(0, -7, 0), material=tog_m, parent=lg)
    # 低圧の母線（配電盤の裏へ入るところ）
    K.box("part_lv_bus", 1000, 30, 40, at=(500, panel_y - 20, 1690), material=copper)
    K.empty("port_mount", (0, 0, 0), rot_deg=(180, 0, 0))

    for ob in bpy.context.scene.objects:
        if ob.type == "MESH" and ("ins" in ob.name or "cable" in ob.name or "hv" in ob.name or "__lv" in ob.name or "vct__" in ob.name or "feed" in ob.name or "tap" in ob.name):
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
    which = [a for a in sys.argv[1:] if a in ("vcb", "lbs", "cubicle", "earth-tool")] or ["vcb", "lbs", "cubicle", "earth-tool"]
    if "vcb" in which:
        build_vcb()
    if "lbs" in which:
        build_lbs()
    if "cubicle" in which:
        build_cubicle()
    if "earth-tool" in which:
        build_earth_tool()
