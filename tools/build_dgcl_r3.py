"""
方向性SOG制御装置 DGCL-R3-J（屋外用・樹脂箱入り）の練習用モデルを Blender で組み立てる。

    blender --background --python tools/build_dgcl_r3.py
    blender models/dgcl-r3-j/dgcl-r3-j.blend --background --python tools/export_glb.py

寸法の根拠
- 外形図 EXMD-30094-A（エナジーサポート、2013/06/28 見直し、尺度 1:5）：
  - 屋根の幅 200、高さ 300、奥行 171（扉を含めた箱 130 ＋ 取付金具 41）
  - 箱の本体 幅 約158・奥行 約92、扉（深いふた）幅 約170・深さ 約38
  - 取付金具 幅 140・高さ 70、扉を開けた幅 約385、グロメット 2個（底面）
  - 銘板 約90×48（扉の下半分）、ちょうつがい 中心 z≒50・215、外装色 マンセル N4.0、総質量 約2.0kg
- 中の制御装置の前面：取扱説明書（過電流ロック形高圧気中開閉器 SOG）p.24 の図を実測（推定 ±2mm）。
  図の寸法（幅150×高さ198 の目盛り）で配置を書き、実物の大きさ（約140×192）に縮めて置く
- 端子台の並びと線の色：外形図の「端子台記号詳細図」
- メーカー名とロゴは入れていない（練習用の非公式モデルのため）

座標：原点は箱の本体の底面中央。正面（扉）が -Y、上が +Z。
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_kit as K  # noqa: E402
import bpy  # noqa: E402

OUT = os.path.join(K.REPO, "models", "dgcl-r3-j")
TEX = os.path.join(OUT, "textures")

BW, BD, BH = 158.0, 92.0, 282.0      # 箱の本体（屋根を除く）
DW, DT = 170.0, 38.0                 # 扉（深いふた）の幅と深さ
ROOF_W, ROOF_H, ROOF_DROP = 200.0, 18.0, 9.0   # 屋根（前に向かって下がる）
WALL = 3.0
Y_BACK = BD / 2                      # 本体の背面
Y_FRONT = -BD / 2                    # 本体の前面（扉の後ろ）
FIG_W, FIG_H = 150.0, 198.0          # 取扱説明書の図の目盛り
PW, PH = 140.0, 192.0                # 制御装置の前面パネル（実物）
PANEL_Y = 6.0                        # パネル面の位置
PANEL_Z = 150.0                      # パネル中心の高さ

C_BOX = "#626262"     # マンセル N4.0
C_PANEL = "#ecebe6"
C_INK = "#1b1b1b"

TERMS = [  # 記号, 線の色（外形図の端子台記号詳細図）
    ("Z1", "#d7322a"), ("Z2", "#1b1b1b"), ("Y1", "#ee8a1f"), ("T", "#9a9a9a"),
    ("P1", None), ("P2", None), ("Va", "#f2d22f"), ("Vb", "#2f62c4"), ("Vc", "#2f9d4f"),
    ("Bc", None), ("B1", None), ("B2", None), ("B3", None), ("Kt", "#7b4a26"), ("Lt", "#f4f4f4"),
]
TERM_X0, TERM_PITCH, TERM_Y = 9.0, 9.4, 182.0

# 前面パネルの部品（図の目盛りでのミリ。取扱説明書 p.24 の図から）
LED_POWER = (65.0, 64.0)
LED_DIAG = (81.0, 64.0)
TAP_IO = (16.5, 75.0)
TAP_VO = (41.0, 75.0)
TAP_T = (16.5, 104.0)
TEST_DGR = (64.0, 82.0)
TEST_SO = (82.0, 82.0)
DIAG_SW = (106.5, 85.0)
PHASE_SW = (119.5, 61.5)
FLAG_DGR = (139.0, 64.0)   # 窓の中心は (x-3, y+3)
FLAG_SO = (139.0, 100.0)
TAP_ANGLES = [-150, -116, -82, -48]   # 4タップの矢印の向き（画像の角度、-90 が真上）


def draw_panel():
    c = K.Canvas(FIG_W, FIG_H, 1024, bg=C_PANEL)
    c.rect(0.8, 0.8, FIG_W - 1.6, FIG_H - 1.6, stroke="#9a9a96", lw=0.4)
    c.text(FIG_W / 2, 23.0, 5.2, "方向性ＳＯＧ制御装置", w=6)
    c.text(5.0, 35.0, 2.0, "形　式：（練習用）", w=6, align="l")   # 実在の型番は入れない
    c.rect(60.0, 33.0, 22.0, 4.0, stroke=C_INK, lw=0.25)
    c.text(85.0, 35.0, 2.0, "製造番号", w=6, align="l")
    c.text(5.0, 42.0, 2.0, "定格制御電圧：AC100／110V，50／60Hz", w=6, align="l")
    c.text(85.0, 42.0, 2.0, "製造年月　20　年　月", w=6, align="l")

    # 整定タップ
    def tap(x, y, title, vals):
        if title:
            c.text(x, y - 15.0, 2.0, title, w=6)
        c.circle(x, y, 8.6, stroke=C_INK, lw=0.3)
        for a, v in zip(TAP_ANGLES, vals):
            r = math.radians(a)
            c.line(x + 9.0 * math.cos(r), y + 9.0 * math.sin(r), x + 10.6 * math.cos(r), y + 10.6 * math.sin(r),
                   stroke=C_INK, lw=0.3)
            c.text(x + 12.6 * math.cos(r), y + 12.4 * math.sin(r), 1.9, v, w=6)
    tap(*TAP_IO, "電流整定（A）", ["0.2", "0.3", "0.4", "0.6"])
    tap(*TAP_VO, "電圧整定（％）", ["2.0", "5.0", "7.5", "10.0"])
    tap(*TAP_T, "", ["0.2", "0.3", "0.4", "0.6"])
    c.text(TAP_T[0], TAP_T[1] + 13.0, 2.0, "時間整定（S）", w=6)
    c.rect(30.0, 86.5, 22.0, 7.0, stroke=C_INK, lw=0.25)
    c.text(41.0, 88.8, 1.5, "整定タップの位置は", w=6)
    c.text(41.0, 91.3, 1.5, "目盛に合せてください。", w=6)

    # 表示灯
    c.text(LED_POWER[0], LED_POWER[1] - 5.5, 2.0, "電源", w=6)
    c.text(LED_DIAG[0], LED_DIAG[1] - 5.5, 2.0, "自己診断", w=6)
    # 試験スイッチ
    c.text((TEST_DGR[0] + TEST_SO[0]) / 2, 71.0, 2.0, "試験スイッチ", w=6)
    c.text(TEST_DGR[0], 93.5, 2.0, "DGR", w=6)
    c.text(TEST_SO[0], 93.5, 2.0, "SO", w=6)
    c.text(DIAG_SW[0], 74.0, 2.0, "自己診断", w=6)
    c.text(DIAG_SW[0], 76.5, 2.0, "スイッチ", w=6)
    # 動作位相切替スイッチ
    c.text(PHASE_SW[0] - 2.0, 49.5, 1.8, "動作位相", w=6)
    c.text(PHASE_SW[0] - 2.0, 52.0, 1.8, "切替スイッチ", w=6)
    c.rect(PHASE_SW[0] - 8.0, 54.5, 13.0, 13.5, stroke=C_INK, lw=0.25)
    c.text(PHASE_SW[0] - 10.5, 61.3, 1.8, "遅れ", w=6, align="r")
    c.text(PHASE_SW[0] - 4.0, 58.0, 1.8, "30度", w=6)
    c.text(PHASE_SW[0] - 4.0, 65.0, 1.8, "60度", w=6)
    # 動作表示（窓の下に記号、右に復帰）
    c.text(FLAG_DGR[0] - 3.0, 51.0, 2.0, "動作表示", w=6)
    c.text(FLAG_DGR[0] - 6.0, FLAG_DGR[1] + 18.0, 2.0, "DGR", w=6)
    c.text(FLAG_DGR[0] + 3.5, FLAG_DGR[1] + 18.0, 1.8, "復帰", w=6)
    c.text(FLAG_SO[0] - 6.0, FLAG_SO[1] + 18.0, 2.0, "SO", w=6)
    c.text(FLAG_SO[0] + 3.5, FLAG_SO[1] + 18.0, 1.8, "復帰", w=6)

    # 注意書き（つまみの列の右、図では x≒34・y≒99 から）
    y = 100.0
    notes = [("動作試験時のご注意", True),
             ("・動作試験は試験スイッチを指先で確実に1〜3秒間押してください。", False),
             ("・自己診断を任意に実施させる場合は、自己診断スイッチを", False),
             ("　指先で確実に1〜3秒間押してください。", False),
             ("施工上のご注意", True),
             ("・制御電源は必ずP2を接地側にしてください。", False),
             ("・開閉器本体は必ずA種接地を実施してください。", False),
             ("警報接点容量", True),
             ("・AC250V 2A，DC100V 0.2A", False),
             ("閉路時間　DGR及びSO 約100ms", False),
             ("　　　　　自己診断 異常時連続閉路", False)]
    for t, head in notes:
        if head:
            c.rect(33.0, y - 1.4, len(t) * 1.6 + 1.0, 2.8, fill=C_INK)
            c.text(33.5, y, 1.5, t, color="#ffffff", w=6, align="l")
        else:
            c.text(33.5, y, 1.42, t, w=6, align="l")
        y += 2.9
    c.rect(100.0, 128.0, 45.0, 13.0, stroke=C_INK, lw=0.25)
    c.text(122.5, 130.0, 1.7, "自己診断ランプ表示", w=6)
    c.text(102.0, 133.5, 1.6, "消灯　正常", w=6, align="l")
    c.text(102.0, 136.3, 1.6, "点灯　自己診断異常", w=6, align="l")
    c.text(102.0, 139.1, 1.6, "点滅　トリップ回路異常", w=6, align="l")

    # 端子台の記号と線の色
    for i, (name, col) in enumerate(TERMS):
        x = TERM_X0 + i * TERM_PITCH
        c.rect(x - TERM_PITCH / 2, 152.0, TERM_PITCH, 7.0, stroke=C_INK, lw=0.25)
        c.text(x, 155.5, 2.2 if len(name) < 3 else 2.0, name, w=6)
        if col:
            c.rect(x - TERM_PITCH / 2 + 0.3, 159.3, TERM_PITCH - 0.6, 9.4, fill=col, stroke=C_INK, lw=0.15)
        else:
            c.rect(x - TERM_PITCH / 2, 159.0, TERM_PITCH, 10.0, stroke=C_INK, lw=0.25)
    c.text(TERM_X0 + 4.5 * TERM_PITCH, 164.0, 1.5, "(AC100/110V)", w=6)
    c.text(TERM_X0 + 9 * TERM_PITCH, 164.0, 1.5, "COM", w=6)
    c.text(TERM_X0 + 10 * TERM_PITCH, 164.0, 1.5, "DGR", w=6)
    c.text(TERM_X0 + 11 * TERM_PITCH, 164.0, 1.5, "SO", w=6)
    c.text(TERM_X0 + 12 * TERM_PITCH, 164.0, 1.3, "自己診断", w=6)
    c.text(FIG_W / 2, 195.5, 1.6, "練習用モデル（メーカー非公式）", color="#666", w=3)
    return c.save(os.path.join(TEX, "panel.png"))


def draw_nameplate():
    c = K.Canvas(90.0, 48.0, 640, bg="#f4f3ee")
    c.rect(0.8, 0.8, 88.4, 46.4, stroke="#333", lw=0.6)
    c.text(45.0, 15.0, 8.0, "方向性", w=6)
    c.text(45.0, 28.0, 8.0, "ＳＯＧ制御装置", w=6)
    c.text(45.0, 40.0, 3.6, "練習用モデル", w=6)   # 実在の型番は入れない
    return c.save(os.path.join(TEX, "nameplate.png"))


def hollow(name, w, d, h, at, wall, open_side, bevel, material):
    """片側（open_side='front' は -Y、'back' は +Y）が開いた箱"""
    outer = K.box(name, w, d, h, at=at, bevel=bevel, segs=3, material=material)
    sy = -1 if open_side == "front" else 1
    cut = K.box(name + "_cut", w - 2 * wall, d, h - 2 * wall, at=(at[0], at[1] + sy * wall, at[2] + wall),
                bevel=max(bevel - wall, 0.5), segs=3)
    mod = outer.modifiers.new("cut", "BOOLEAN")
    mod.operation, mod.object, mod.solver = "DIFFERENCE", cut, "EXACT"
    bpy.context.view_layer.objects.active = outer
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cut, do_unlink=True)
    return outer


def build():
    keep = K.arg_flag("--keep-textures")
    K.reset_scene()
    png = os.path.join(TEX, "panel.png")
    npng = os.path.join(TEX, "nameplate.png")
    if not (keep and os.path.exists(png) and os.path.exists(npng)):
        draw_panel()
        draw_nameplate()

    m_box = K.mat("resin_n40", C_BOX, 0.0, 0.55)
    m_box_in = K.mat("resin_inner", "#6b6b6b", 0.0, 0.7)
    m_sus = K.mat("stainless", "#c8cacc", 0.95, 0.45)
    m_rubber = K.mat("rubber", "#1c1c1c", 0.0, 0.85)
    m_black = K.mat("black_resin", "#161616", 0.0, 0.45)
    m_print = K.mat("unit_print", C_PANEL, 0.0, 0.75, image=png)
    m_unit_side = K.mat("unit_side", "#d9d9d4", 0.0, 0.6)
    m_plate = K.mat("nameplate", "#f4f3ee", 0.0, 0.6, image=npng)
    m_screw = K.mat("terminal_screw", "#c7c9cb", 1.0, 0.4)
    m_white = K.mat("white", "#f2f2ee", 0.0, 0.4)

    # ---- 箱の本体（前が開いた形） ----
    body = hollow("part_box", BW, BD, BH, (0, 0, 0), WALL, "front", 5, m_box)
    # 屋根（雨よけ）：左右に 21mm ずつ出る。前に向かって下がり、扉の前面とそろう
    roof_d = BD + DT
    roof = K.box("box_roof", ROOF_W, roof_d, ROOF_H, at=(0, Y_BACK - roof_d / 2, BH), bevel=3, segs=2, material=m_box)
    for v in roof.data.vertices:
        if v.co.z > ROOF_H * K.MM * 0.5:
            v.co.z -= ROOF_DROP * K.MM * (0.5 - v.co.y / (roof_d * K.MM))
    # 箱の中の背板（制御装置の取付板）
    back = K.box("box_back_plate", BW - 2 * WALL - 4, 2.0, BH - 30, at=(0, Y_BACK - WALL - 1.0, 15.0), material=m_box_in)
    K.join("part_box", [body, roof, back])
    # 箱の中の接地端子（外形図の開いた図、左下の「E」）
    K.join("part_earth_terminal", [
        K.box("e_base", 14.0, 6.0, 10.0, at=(-56.0, Y_BACK - WALL - 5.0, 30.0), material=m_black),
        K.cyl("e_screw", 2.8, 2.0, at=(-56.0, Y_BACK - WALL - 8.0, 35.0), axis="Y", material=m_screw, origin="center"),
    ])

    # 取付金具（背面、ステンレス、幅140・高さ70・出 41）
    bz = 175.0
    K.join("part_mount_bracket", [
        K.box("bk_web", 140.0, 3.0, 70.0, at=(0, Y_BACK + 41.0 - 1.5, bz - 35.0), material=m_sus),
        K.box("bk_l", 3.0, 41.0, 70.0, at=(-68.5, Y_BACK + 20.5, bz - 35.0), material=m_sus),
        K.box("bk_r", 3.0, 41.0, 70.0, at=(68.5, Y_BACK + 20.5, bz - 35.0), material=m_sus),
        K.box("bk_fl", 9.0, 3.0, 70.0, at=(-74.0, Y_BACK + 1.5, bz - 35.0), material=m_sus),
        K.box("bk_fr", 9.0, 3.0, 70.0, at=(74.0, Y_BACK + 1.5, bz - 35.0), material=m_sus),
    ])
    # グロメット（底面、ケーブルの引込口。外径 約38・内径 約24）
    for i, x in enumerate((-34.0, 34.0)):
        K.join(f"part_grommet__{i + 1}", [
            K.cyl(f"gr{i}_a", 19.0, 3.0, at=(x, -2.0, -3.0), material=m_rubber),
            K.cyl(f"gr{i}_b", 12.0, 6.0, at=(x, -2.0, -6.0), material=m_rubber),
        ])
    # 施錠用の耳（左側面、南京錠の穴つき）
    hasp = K.box("part_hasp", 15.0, 10.0, 49.0, at=(-BW / 2 - 7.5, Y_FRONT - 6.0, 115.0), bevel=2.0, material=m_box)
    hole = K.cyl("hasp_hole", 3.5, 20.0, at=(-BW / 2 - 9.0, Y_FRONT - 6.0, 140.0), axis="Y", origin="center")
    mod = hasp.modifiers.new("hole", "BOOLEAN")
    mod.operation, mod.object, mod.solver = "DIFFERENCE", hole, "EXACT"
    bpy.context.view_layer.objects.active = hasp
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(hole, do_unlink=True)

    # ---- 扉（深いふた。右側のちょうつがいで開く。いまは約115°開いた状態） ----
    hinge = K.group("part_door", at=(DW / 2, Y_FRONT, 0))
    dh = BH - 4.0
    door = hollow("part_door__shell", DW, DT, dh, (0, 0, 0), 3.0, "back", 5, m_box)
    door.parent = hinge
    door.location = ((-DW / 2) * K.MM, (-DT / 2) * K.MM, 2.0 * K.MM)
    # 扉の裏のパッキン（ふちだけ）
    gw, gh, gt = DW - 8, dh - 8, 4.0
    for nm, (gx, gz, sx, sz) in {"t": (0, gh - gt, gw, gt), "b": (0, 0, gw, gt),
                                  "l": (-(gw - gt) / 2, 0, gt, gh), "r": ((gw - gt) / 2, 0, gt, gh)}.items():
        K.box(f"part_door__gasket_{nm}", sx, 2.0, sz, at=(-DW / 2 + gx, -1.0, 6.0 + gz), material=m_rubber, parent=hinge)
    # 銘板（約 90×48、扉の下半分）
    plate = K.plane_uv("part_door__nameplate", 90.0, 48.0, (0, 0, 0), m_plate, parent=hinge)
    plate.rotation_euler.x = math.radians(90)
    plate.location = ((-DW / 2) * K.MM, (-DT - 0.3) * K.MM, 86.0 * K.MM)
    for i, z in enumerate((50.0, 215.0)):
        K.cyl(f"part_door__hinge{i + 1}", 4.0, 30.0, at=(1.0, -4.0, z), material=m_box, parent=hinge, origin="center")
    hinge.rotation_euler.z = math.radians(115)

    # ---- 制御装置（前面パネルの向きに回した親の下に置く） ----
    unit = K.group("part_control_unit", at=(0, PANEL_Y, PANEL_Z))
    unit.rotation_euler.x = math.radians(90)    # パネルの +Z（手前）→ 箱の -Y（扉側）
    kx, ky = PW / FIG_W, PH / FIG_H

    def Q(x, y, z=0.0):
        """図の目盛りでのミリ（左上原点）→ 親のローカル（x 右、y 上、z 手前）"""
        return ((x - FIG_W / 2) * kx, (FIG_H / 2 - y) * ky, z)

    K.slab_uv("part_control_unit__panel", PW, PH, 4.0, at=(0, 0, -4.0), top_material=m_print,
              side_material=m_unit_side, parent=unit)
    K.box("part_control_unit__body", PW - 10, PH - 20, 30.0, at=(0, 0, -34.0), material=m_unit_side, parent=unit)
    # 上の取付耳（1つ）と、下の取付耳（2つ）
    K.box("part_control_unit__ear_top", 30.0, 14.0, 1.5, at=(0, PH / 2 + 6.0, -4.0), material=m_sus, parent=unit)
    for i, x in enumerate((-40.0, 40.0)):
        K.box(f"part_control_unit__ear_bottom{i}", 22.0, 14.0, 1.5, at=(x, -(PH / 2 + 6.0), -4.0), material=m_sus, parent=unit)
    for i, (x, y) in enumerate(((4.5, 5.0), (FIG_W - 4.5, 5.0), (4.5, FIG_H - 5.0), (FIG_W - 4.5, FIG_H - 5.0))):
        K.cyl(f"part_control_unit__screw{i}", 2.0, 1.2, at=Q(x, y), material=m_screw, parent=unit)

    # 表示灯（LED 赤）
    for nm, (x, y) in (("power", LED_POWER), ("diag", LED_DIAG)):
        K.cyl(f"part_led_{nm}", 2.2, 1.8, at=Q(x, y), segs=20, bevel=0.6,
              material=K.mat(f"led_{nm}", "#6a1410", 0.0, 0.3), parent=unit)
    # 整定タップ（ロータリースイッチ。矢印の向きで整定値を示す）
    for nm, (x, y) in (("io", TAP_IO), ("vo", TAP_VO), ("time", TAP_T)):
        g = K.group(f"part_tap_{nm}", at=Q(x, y, 0), parent=unit)
        K.cyl(f"part_tap_{nm}__body", 7.2, 3.5, at=(0, 0, 0), material=m_black, parent=g, bevel=0.6)
        K.box(f"part_tap_{nm}__slot", 1.2, 10.5, 0.8, at=(0, 0, 3.2), material=K.mat("slot", "#000000", 0, 0.6), parent=g)
        K.box(f"part_tap_{nm}__arrow", 1.6, 5.0, 0.5, at=(0, 3.8, 3.6), material=m_white, parent=g)
        idx = {"io": 0, "vo": 1, "time": 0}[nm]    # 初期の整定（電流 0.2、電圧 5.0、時間 0.2）
        g.rotation_euler.z = math.radians(-(TAP_ANGLES[idx] + 90))
    # 試験スイッチ（四角い押しボタン）
    for nm, (x, y) in (("dgr", TEST_DGR), ("so", TEST_SO)):
        K.box(f"part_test_{nm}__frame", 12.5, 16.0, 2.0, at=Q(x, y), bevel=0.6, material=m_black, parent=unit)
        K.box(f"part_test_{nm}", 8.5, 12.0, 4.0, at=Q(x, y, 0.5), bevel=1.0, material=K.mat("btn_black", "#222", 0.0, 0.4), parent=unit)
    K.box("part_selfcheck_switch__frame", 11.0, 11.0, 1.5, at=Q(*DIAG_SW), bevel=0.5, material=m_black, parent=unit)
    K.box("part_selfcheck_switch", 8.0, 8.0, 3.5, at=Q(*DIAG_SW, 0.3), bevel=0.8, material=m_white, parent=unit)
    # 動作位相切替スイッチ（スライド。上＝遅れ30°、下＝遅れ60°）
    K.box("part_phase_switch__body", 4.5, 11.0, 1.5, at=Q(PHASE_SW[0] + 1.5, PHASE_SW[1]), material=m_black, parent=unit)
    K.box("part_phase_switch", 3.5, 4.0, 2.5, at=Q(PHASE_SW[0] + 1.5, PHASE_SW[1] - 3.0), material=m_white, parent=unit)
    # 動作表示器（磁気反転式。窓の中のフラグが橙色に変わる）と表示復帰スイッチ
    for nm, (x, y) in (("dgr", FLAG_DGR), ("so", FLAG_SO)):
        K.box(f"part_flag_{nm}__window", 15.0, 23.0, 3.0, at=Q(x - 3.0, y + 3.0), bevel=0.6, material=m_black, parent=unit)
        K.box(f"part_flag_{nm}", 7.5, 14.0, 3.2, at=Q(x - 3.0, y + 3.0), material=K.mat(f"flag_{nm}", "#2b2b2b", 0.0, 0.4), parent=unit)
        K.cyl(f"part_flag_reset__{nm}", 2.3, 3.0, at=Q(x + 7.0, y + 12.5), material=m_black, parent=unit)
    # 端子台（15端子）
    K.box("part_terminal_block__base", (TERM_PITCH * 15 + 4) * kx, 20.0, 6.0, at=Q(FIG_W / 2, TERM_Y), material=m_black, parent=unit)
    for i, (name, _) in enumerate(TERMS):
        x = TERM_X0 + i * TERM_PITCH
        K.box(f"part_terminal_block__wall{i}", 0.8, 20.0, 9.0, at=Q(x - TERM_PITCH / 2, TERM_Y), material=m_black, parent=unit)
        K.cyl(f"part_terminal_block__{name}", 3.0, 2.0, at=Q(x, TERM_Y, 6.0), segs=16, material=m_screw, parent=unit)

    # ---- 接続点 ----
    K.empty("port_mount", (0, Y_BACK + 41.0, 175.0), (-90, 0, 0), size=40)
    K.empty("port_control", (-34.0, -2.0, -6.0), (180, 0, 0), size=30)

    for ob in list(bpy.context.scene.objects):
        if ob.type == "MESH":
            K.shade_smooth_auto(ob)
    K.save_blend(os.path.join(OUT, "dgcl-r3-j.blend"))
    print("保存しました:", os.path.join(OUT, "dgcl-r3-j.blend"))


if __name__ == "__main__":
    build()
