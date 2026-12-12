"""
7.2kV 電動ばね操作・固定形（主回路端子 背面水平）の真空遮断器を、練習用のモデルとして Blender で組み立てる。
特定の製品の再現ではない（題材にした製品の控えは、非公開のリポジトリに置いている）。

    python3 tools/make_cubicle_textures.py      # 先に文字の画像を作る
    python3 tools/build_vcb_ms.py              # bpy モジュール（または blender --background --python）

寸法と動きのもと（メーカーの公開カタログを読んで、自分の言葉でまとめた目安）
- 定格の目安：7.2/3.6kV 600A 12.5kA、投入電流 31.5kA、遮断 3サイクル、開極 0.03秒、閉極 0.05秒、
  接点ギャップ 8mm、接触ワイプ 3mm、機械的寿命・負荷開閉寿命 10,000回、質量 約33kg
- 外形：表面板 365×310、取付パネル（3.2）から前へ約20、パネルの後ろ約450（機構部 約122＋主回路部）、
  主回路端子は背面水平・相間 120、上下の端子の間 143（下の端子の高さ 129）、端子は φ14 穴
- 構造：前面に電動ばね操作機構、背面に主回路充電部。電動機で投入ばねを蓄勢 → 投入コイルで投入キャッチが外れ、
  投入ばねの力で投入（同時に開路ばねを蓄勢）→ リミットスイッチで電動機が回り、すぐ次の投入に備えて蓄勢（3〜4秒）。
  引外しは引外しコイルで引外しキャッチが外れ、開路ばねの力で開く。点検・停電時は、蓄勢ハンドルで蓄勢
  （ばね状態表示が黄色になったら止める）、投入レバー・引外しレバーで操作
- 機構の中の部品の並び（投入ばね・開路ばね・ワイプばね・絶縁ロッド・真空バルブ）は、同じメーカーの別の形式の構造図も見て推定

座標：原点は底面の中央・取付パネルの位置（y=0）、正面は -Y、上は +Z。単位はミリで書いて、メートルで置く。
動く部品（ビューアの「操作」で動かす。models/vcb-ms/vcb-ms.json の mechanism）
- part_vi_moving__R/S/T（可動接触子・可動通電軸）：上へ 8mm で投入
- part_rod__R/S/T（絶縁ロッド）：上へ 11mm（ワイプ 3mm ぶん、ワイプばねが縮む）
- part_pole_shaft（主軸）・part_out_shaft（機構の出力軸）：X 軸まわりに回る。part_link（連結棒）は前後に動く
- part_closing_spring（投入ばね、原点＝上の固定端）・part_opening_spring__L/R（開路ばね、原点＝上の固定端）：Y（上下）に伸び縮み
- part_cam / part_ratchet / part_motor_pinion：X 軸まわりに回る
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402,F401
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402
import blender_kit as K  # noqa: E402
from build_cubicle_set import front_label, reset, export, tex, M  # noqa: E402

PH = (("R", -120.0), ("S", 0.0), ("T", 120.0))   # 相間 120（正面から見て左が R）
VI_Y = 220.0          # 真空バルブの軸（パネルから奥へ）
UP_Z, LO_Z = 272.0, 129.0   # 上・下の主回路端子の中心の高さ（差 143）
BACK_Y = 450.0        # 端子の後ろの端
POLE_SHAFT = (250.0, 45.0)  # 主軸（y, z）
MECH_SHAFT = (105.0, 45.0)  # 機構の出力軸（y, z）
CAM = (60.0, 120.0)         # カム軸（y, z）


def T(name):
    return K.mat("ms_" + name.replace(".png", ""), image=tex("vcb-ms", name))


def helix(name, r, wire, turns, length, at, material, parent=None, down=False, segs=10, steps_per_turn=24):
    """コイルばね（Z 方向）。原点は片方の端（down=True なら上の端で、下へ伸びる）"""
    bm = bmesh.new()
    n = int(turns * steps_per_turn)
    rings = []
    for i in range(n + 1):
        t = i / n
        a = 2 * math.pi * turns * t
        c = Vector((r * math.cos(a), r * math.sin(a), (-1 if down else 1) * length * t)) * K.MM
        tan = Vector((-r * math.sin(a) * 2 * math.pi * turns, r * math.cos(a) * 2 * math.pi * turns,
                      (-1 if down else 1) * length)).normalized()
        nrm = Vector((math.cos(a), math.sin(a), 0))
        bin_ = tan.cross(nrm).normalized()
        ring = []
        for k in range(segs):
            b = 2 * math.pi * k / segs
            p = c + (nrm * math.cos(b) + bin_ * math.sin(b)) * wire * K.MM
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for i in range(n):
        for k in range(segs):
            a, b = rings[i][k], rings[i][(k + 1) % segs]
            c, d = rings[i + 1][(k + 1) % segs], rings[i + 1][k]
            bm.faces.new((a, b, c, d))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    ob = K._obj_from_bm(name, bm, material, parent)
    ob.location = Vector(at) * K.MM
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def gear(name, r, w, teeth, at, material, parent=None, axis="X"):
    """歯車（軸は X）。歯は小さい箱"""
    parts = [K.cyl(name + "_body", r - 4, w, at=(0, 0, 0), axis=axis, material=material, origin="center", segs=40)]
    for k in range(teeth):
        a = 2 * math.pi * k / teeth
        tb = K.box(name + "_t%d" % k, w, 6, 7, at=(0, 0, 0), material=material, origin="center")
        tb.rotation_euler = (a, 0, 0)
        tb.location = Vector((0, -(r - 1) * math.sin(a), (r - 1) * math.cos(a))) * K.MM
        bpy.context.view_layer.update()
        parts.append(tb)
    for p in parts:
        bpy.context.view_layer.objects.active = p
        p.select_set(True)
    for p in parts[1:]:
        # 回転を形に焼きこむ
        bpy.ops.object.select_all(action="DESELECT")
        p.select_set(True)
        bpy.context.view_layer.objects.active = p
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=False)
    ob = K.join(name, parts)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    ob.location = Vector(at) * K.MM
    if parent is not None:
        ob.parent = parent
        ob.location = Vector(at) * K.MM
    return ob


def build():
    reset()
    bpy.context.scene.cursor.location = (0, 0, 0)
    black = K.mat("ms_plate", "#1d1f22", rough=0.45)
    silver = K.mat("ms_silver", "#b9bec3", metal=0.85, rough=0.35)
    zinc = K.mat("ms_zinc", "#c9b45a", metal=0.7, rough=0.4)          # 機構の板（有色クロメートめっき）
    steel = K.mat("ms_steel", "#8d949a", metal=0.8, rough=0.35)
    spring_m = K.mat("ms_spring", "#3a3f44", metal=0.8, rough=0.35)
    epoxy = K.mat("ms_epoxy", "#6f7476", rough=0.45)                  # 絶縁フレーム（エポキシ樹脂）
    tube_m = K.mat("ms_tube", "#a7adb0", rough=0.4)                   # 絶縁筒
    barrier_m = K.mat("ms_barrier", "#cfd3cf", rough=0.6)
    copper = K.mat("ms_copper", "#c87533", metal=0.9, rough=0.3)
    plated = K.mat("ms_plated", "#d6d9dc", metal=0.9, rough=0.25)     # 銀めっきの導体
    ceramic = K.mat("ms_ceramic", "#ece9e0", rough=0.3)
    shield_m = K.mat("ms_shield", "#c4c8cc", metal=0.9, rough=0.25)
    contact_m = K.mat("ms_contact", "#a55a2a", metal=0.8, rough=0.35)  # 接点（銅クロム）
    coil_m = K.mat("ms_coil", "#b5652c", metal=0.6, rough=0.4)
    dark = K.mat("ms_dark", "#202326", rough=0.5)
    red = K.mat("ms_red", "#d7261e", rough=0.4)
    green = K.mat("ms_green", "#2f9d4f", rough=0.4)
    white = K.mat("ms_white", "#f1f1ec", rough=0.4)

    # =============================================================
    # 正面：取付枠と表面板（取付パネル y=0〜-3.2 の前）
    # =============================================================
    K.box("part_mount_flange", 400, 4, 330, at=(0, -5.2, 0), bevel=2, material=silver)
    for i, (x, z) in enumerate(((-160, 22), (160, 22), (-160, 226), (160, 226))):
        K.cyl("part_mount_flange__bolt%d" % i, 8, 8, at=(x, -11, z + 20), axis="Y", material=steel, segs=6, origin="center")
    pz0 = 10.0
    K.box("part_front_plate", 365, 6, 310, at=(0, -14, pz0), bevel=3, material=black)
    fy = -17.2   # 表面板の前の面
    front_label("part_nameplate", 150, 82, (45, fy - 0.3, pz0 + 250), T("nameplate.png"))
    front_label("part_caution", 64, 64, (128, fy - 0.3, pz0 + 165), T("caution.png"))
    # 開閉表示（窓と、奥の旗）
    K.frame("part_ind_window", 48, 4, 30, 4, at=(-25, fy - 2, pz0 + 262), material=steel)
    front_label("part_ind_window__lbl", 60, 15, (-25, fy - 0.3, pz0 + 248), T("lbl_ind.png"))
    front_label("part_ind_on", 40, 23, (-25, fy + 1.0, pz0 + 277), T("ind_on.png"))
    front_label("part_ind_off", 40, 23, (-25, fy + 0.8, pz0 + 277), T("ind_off.png"))
    # ばね状態表示
    K.frame("part_spr_window", 40, 4, 28, 4, at=(30, fy - 2, pz0 + 160), material=steel)
    front_label("part_spr_window__lbl", 60, 15, (30, fy - 0.3, pz0 + 148), T("lbl_spr.png"))
    front_label("part_spr_charged", 32, 20, (30, fy + 1.0, pz0 + 174), T("spr_charged.png"))
    front_label("part_spr_discharged", 32, 20, (30, fy + 0.8, pz0 + 174), T("spr_discharged.png"))
    # 投入レバー・引外しレバー（右へ押す）
    for nm, z, lbl in (("part_close_lever", 175, "lbl_close.png"), ("part_trip_lever", 95, "lbl_trip.png")):
        g = K.group(nm, at=(-105, fy, pz0 + z))
        K.box(nm + "__guide", 54, 4, 22, at=(8, -1, -11), bevel=2, material=dark)
        K.box(nm + "__knob", 18, 14, 18, at=(0, -9, -9), bevel=4, material=K.mat("ms_knob", "#2e3236", rough=0.4), parent=g)
        front_label(nm + "__lbl", 44, 22, (-105, fy - 0.3, pz0 + z - 24), T(lbl))
    # 蓄勢ハンドルの取付穴と、ハンドル（L 字、表面板のクリップに保管）
    K.cyl("part_charge_socket", 16, 8, at=(20, fy - 1, pz0 + 50), axis="Y", material=steel, segs=24, origin="center")
    K.cyl("part_charge_socket__hole", 9, 9, at=(20, fy - 1.5, pz0 + 50), axis="Y", material=dark, segs=6, origin="center")
    front_label("part_charge_socket__lbl", 76, 23, (20, fy - 0.3, pz0 + 22), T("lbl_handle.png"))
    hd = K.mat("ms_handle", "#c7ccd1", metal=0.85, rough=0.3)
    K.cyl("part_charge_handle", 7, 130, at=(-148, fy - 14, pz0 + 95), material=hd, segs=16)
    K.cyl("part_charge_handle__arm", 7, 40, at=(-148, fy - 14, pz0 + 225), axis="X", material=hd, segs=16, origin="center")
    K.cyl("part_charge_handle__grip", 11, 60, at=(-148, fy - 14, pz0 + 105), material=K.mat("ms_grip", "#1b1b1b", rough=0.7), segs=16)
    for z in (130, 205):
        K.box("part_charge_handle__clip%d" % z, 22, 12, 10, at=(-148, fy - 6, pz0 + z), material=steel)
    # 操作回数計
    K.box("part_counter", 46, 22, 20, at=(115, fy + 1, pz0 + 40), material=dark)
    front_label("part_counter__digits", 40, 13, (115, fy - 0.3, pz0 + 50), T("counter.png"))
    front_label("part_counter__lbl", 54, 13, (115, fy - 0.3, pz0 + 32), T("lbl_counter.png"))
    # 注油孔のふた（表面板を外さずに注油できる）
    K.cyl("part_front_plate__oilcap", 6, 3, at=(-40, fy - 1, pz0 + 120), axis="Y", material=red, segs=16, origin="center")

    # =============================================================
    # 本体の枠（側板・底のチャンネル）
    # =============================================================
    for i, sx in enumerate((-1, 1)):
        K.box("part_side_frame__%d" % i, 3, 360, 300, at=(sx * 193.5, 180, 10), material=silver)
        K.box("part_base__%d" % i, 40, 470, 10, at=(sx * 170, 235, 0), material=silver)
        for k, y in enumerate((122, 440)):
            K.cyl("part_base__%d_hole%d" % (i, k), 4.5, 11, at=(sx * 170, y, 0), material=dark, segs=12)
    K.box("part_base__front", 380, 30, 10, at=(0, 15, 0), material=silver)
    # 接地端子（左の側板の後ろ）
    K.box("part_earth_terminal", 10, 30, 24, at=(-200, 330, 40), material=green)
    K.cyl("part_earth_terminal__screw", 5, 8, at=(-205, 330, 52), axis="X", material=steel, segs=12, origin="center")

    # =============================================================
    # 電動ばね操作機構（パネルのすぐ後ろ、y=0〜122）
    # =============================================================
    for i, x in enumerate((-150, 150)):
        K.box("part_mech_frame__%d" % i, 4, 112, 270, at=(x, 62, 20), material=zinc)
    K.box("part_mech_frame__top", 304, 112, 4, at=(0, 62, 290), material=zinc)
    # カム軸・カム・ラチェット歯車
    cy, cz = CAM
    K.cyl("part_cam_shaft", 8, 300, at=(-150, cy, cz), axis="X", material=steel, segs=16, origin="center")
    K.box("part_cam_shaft__fix", 1, 1, 1, at=(0, cy, cz))   # 形の都合（消す）
    bpy.data.objects.remove(bpy.data.objects["part_cam_shaft__fix"], do_unlink=True)
    cam = K.group("part_cam", at=(-40, cy, cz))
    K.cyl("part_cam__disk", 30, 16, at=(-8, 0, 0), axis="X", material=steel, segs=32, parent=cam, origin="center")
    lobe = K.box("part_cam__lobe", 16, 34, 40, at=(0, 0, 18), bevel=8, material=steel, parent=cam, origin="center")
    K.cyl("part_cam__roller_pin", 5, 24, at=(-12, 0, 40), axis="X", material=steel, segs=12, parent=cam, origin="center")
    # 投入ばねのクランク（カム軸の左端）
    K.box("part_cam__crank", 10, 14, 50, at=(-60, 0, 20), bevel=3, material=steel, parent=cam, origin="center")
    gear("part_ratchet", 55, 12, 36, (40, cy, cz), steel)
    K.cyl("part_ratchet__pawl", 4, 40, at=(25, cy - 30, cz + 50), axis="X", material=zinc, segs=10, origin="center")

    # 投入ばね（圧縮ばね。上の固定端から下へ。蓄勢で縮む）と下の受け
    sx_, sy_ = -100.0, 50.0
    K.box("part_mech_frame__springtop", 60, 50, 6, at=(sx_, sy_, 280), material=zinc)
    helix("part_closing_spring", 20, 4, 8, 120, (sx_, sy_, 280), spring_m, down=True)
    K.cyl("part_closing_spring__guide", 6, 140, at=(sx_, sy_, 150), material=steel, segs=12)
    seat = K.group("part_closing_seat", at=(sx_, sy_, 160))
    K.cyl("part_closing_seat__plate", 26, 6, at=(0, 0, -6), material=zinc, segs=24, parent=seat)
    K.box("part_closing_seat__rod", 10, 10, 40, at=(0, 0, -46), material=steel, parent=seat)

    # 蓄勢用の電動機（下の右）と小歯車、蓄勢ハンドルの軸
    mx = 95.0
    K.cyl("part_motor", 32, 80, at=(mx, cy, 50), axis="X", material=K.mat("ms_motor", "#3b4248", metal=0.4, rough=0.4), segs=32, origin="center")
    K.cyl("part_motor__endcap", 26, 8, at=(mx + 44, cy, 50), axis="X", material=dark, segs=24, origin="center")
    K.box("part_motor__gearbox", 36, 60, 60, at=(mx - 58, cy, 20), bevel=4, material=zinc)
    front_label("part_motor__lbl", 50, 19, (mx, cy - 32.5, 50), T("lbl_motor.png"))
    gear("part_motor_pinion", 12, 10, 12, (40, cy, cz - 55 - 12), steel)
    K.cyl("part_charge_shaft", 7, 70, at=(20, -8, pz0 + 50), axis="Y", material=steel, segs=16)
    K.cyl("part_charge_shaft__bevel", 14, 10, at=(20, 62, pz0 + 50), axis="Y", r2=8, material=steel, segs=20)

    # 投入コイル・投入キャッチ（左上）、引外しコイル・引外しキャッチ（右上）
    for nm, x in (("close", -45), ("trip", 55)):
        K.box("part_%s_coil" % nm, 40, 40, 44, at=(x, 25, 225), bevel=3, material=zinc)
        K.cyl("part_%s_coil__winding" % nm, 15, 40, at=(x, 25, 227), material=coil_m, segs=24)
        pl = K.group("part_%s_plunger" % nm, at=(x, 25, 225))
        K.cyl("part_%s_plunger__rod" % nm, 5, 30, at=(0, 0, -30), material=steel, segs=12, parent=pl)
        K.cyl("part_%s_plunger__head" % nm, 8, 4, at=(0, 0, -34), material=steel, segs=12, parent=pl)
        ct = K.group("part_%s_catch" % nm, at=(x, 45, 175))
        K.box("part_%s_catch__arm" % nm, 8, 46, 10, at=(0, 16, -5), bevel=2, material=zinc, parent=ct)
        K.box("part_%s_catch__hook" % nm, 8, 10, 18, at=(0, 36, -18), bevel=2, material=zinc, parent=ct)
    # リミットスイッチ（投入ばねの蓄勢完了で電動機を止める）
    K.box("part_limit_switch", 26, 18, 40, at=(-100, 105, 175), bevel=2, material=dark)
    K.cyl("part_limit_switch__roller", 6, 8, at=(-100, 95, 180), axis="X", material=steel, segs=12, origin="center")

    # 出力軸（機構）→ 連結棒 → 主軸（主回路側）
    oy, oz = MECH_SHAFT
    osh = K.group("part_out_shaft", at=(0, oy, oz))
    K.cyl("part_out_shaft__axle", 8, 300, at=(-150, 0, 0), axis="X", material=steel, segs=16, parent=osh, origin="center")
    K.box("part_out_shaft__lever", 12, 12, 36, at=(-60, 0, -32), bevel=3, material=zinc, parent=osh)
    K.box("part_out_shaft__spring_arm_L", 12, 10, 40, at=(-120, 0, 0), bevel=3, material=zinc, parent=osh)
    K.box("part_out_shaft__spring_arm_R", 12, 10, 40, at=(120, 0, 0), bevel=3, material=zinc, parent=osh)
    # 開路ばね（引張りばね 2 本。上の固定端から下へ。投入で伸びる）
    for side, x in (("L", -120), ("R", 120)):
        helix("part_opening_spring__%s" % side, 9, 2.2, 12, 60, (x, oy, 160), spring_m, down=True, segs=8)
        K.box("part_mech_frame__hook_%s" % side, 10, 14, 8, at=(x, oy, 160), material=zinc)
    py_, pz_ = POLE_SHAFT
    lk = K.group("part_link", at=(-60, (oy + py_) / 2, 15))
    K.box("part_link__bar", 10, py_ - oy, 10, at=(0, 0, -5), bevel=2, material=zinc, parent=lk)
    for k, y in enumerate((-(py_ - oy) / 2, (py_ - oy) / 2)):
        K.cyl("part_link__pin%d" % k, 5, 20, at=(-10, y, 0), axis="X", material=steel, segs=12, parent=lk, origin="center")

    # 補助スイッチ（2a2b）・端子台・配線（上）
    K.box("part_aux_switch", 80, 50, 40, at=(70, 60, 294), bevel=3, material=dark)
    for k in range(4):
        K.cyl("part_aux_switch__sc%d" % k, 4, 4, at=(40 + k * 20, 60, 336), material=steel, segs=10)
    K.box("part_terminal_block", 110, 30, 24, at=(-75, 30, 294), bevel=2, material=K.mat("ms_tb", "#3d4046", rough=0.5))
    for k in range(10):
        K.cyl("part_terminal_block__sc%d" % k, 3.5, 4, at=(-124 + k * 11, 30, 318), material=steel, segs=10)
    K.cyl("part_wiring", 9, 210, at=(-140, 80, 80), material=K.mat("ms_harness", "#2b2b2b", rough=0.7), segs=12)
    K.cyl("part_wiring__top", 9, 120, at=(-140, 80, 290), axis="X", material=K.mat("ms_harness"), segs=12)

    # =============================================================
    # 主回路（背面）：絶縁フレーム・相間バリヤ・真空バルブ・ワイプばね・絶縁ロッド・主軸・端子
    # =============================================================
    K.box("part_ins_frame", 370, 50, 250, at=(0, 328, 70), bevel=6, material=epoxy)
    # 真空バルブの上下を支える受け（エポキシ）
    K.box("part_pole_support__top", 360, 110, 16, at=(0, 255, 282), bevel=4, material=epoxy)
    K.box("part_pole_support__bot", 360, 150, 14, at=(0, 230, 143), bevel=4, material=epoxy)
    for i, x in enumerate((-60, 60)):
        K.box("part_barrier__%d" % i, 4, 170, 250, at=(x, 220, 40), material=barrier_m)
    pys, pzs = POLE_SHAFT
    psh = K.group("part_pole_shaft", at=(0, pys, pzs))
    K.cyl("part_pole_shaft__axle", 9, 360, at=(-180, 0, 0), axis="X", material=steel, segs=16, parent=psh, origin="center")
    K.box("part_pole_shaft__drive", 12, 12, 36, at=(-60, 0, -32), bevel=3, material=zinc, parent=psh)
    for ph, x in PH:
        K.box("part_pole_shaft__lever_%s" % ph, 12, 36, 12, at=(x, -15, -6), bevel=3, material=zinc, parent=psh)
        K.cyl("part_pole_shaft__brg_%s" % ph, 16, 20, at=(x + 30, 0, 0), axis="X", material=epoxy, segs=20, parent=psh, origin="center")

    for ph, x in PH:
        # 真空バルブ（セラミックの外囲器・端板・アークシールド・固定接触子）
        K.cyl("part_vi_endplate__%s_bot" % ph, 34, 4, at=(x, VI_Y, 156), material=silver, segs=36)
        K.cyl("part_vi_envelope__%s" % ph, 33, 86, at=(x, VI_Y, 160), material=ceramic, segs=40)
        K.cyl("part_vi_endplate__%s_top" % ph, 34, 4, at=(x, VI_Y, 246), material=silver, segs=36)
        K.cyl("part_vi_shield__%s" % ph, 28, 46, at=(x, VI_Y, 180), material=shield_m, segs=36)
        front_label("part_vi_envelope__%s_lbl" % ph, 40, 20, (x, VI_Y - 33.5, 228), T("lbl_vi.png"))
        K.cyl("part_fixed_contact__%s" % ph, 22, 7, at=(x, VI_Y, 205), material=contact_m, segs=32)
        K.cyl("part_fixed_contact__%s_stem" % ph, 10, 56, at=(x, VI_Y, 212), material=copper, segs=20)
        # 可動側（接触子＋通電軸＋可とう導体の締付け）：投入で上へ 8mm
        mv = K.group("part_vi_moving__%s" % ph, at=(x, VI_Y, 125))
        K.cyl("part_vi_moving__%s_contact" % ph, 22, 8, at=(0, 0, 64), material=contact_m, segs=32, parent=mv)
        K.cyl("part_vi_moving__%s_stem" % ph, 9, 64, at=(0, 0, 0), material=copper, segs=20, parent=mv)
        K.box("part_vi_moving__%s_clamp" % ph, 30, 30, 13, at=(0, 0, 10), bevel=2, material=plated, parent=mv)
        # ベローズ（下の端板から上へ。投入で伸びる）
        bl = K.group("part_bellows__%s" % ph, at=(x, VI_Y, 162))
        rings = []
        for k in range(8):
            rings.append(K.cyl("bw%s%d" % (ph, k), 15 if k % 2 == 0 else 12, 2.5, at=(0, 0, k * 2.5), material=shield_m, segs=24))
        bw = K.join("part_bellows__%s_body" % ph, rings)
        bw.parent = bl
        # 可とう導体（可動軸の締付け → 下の端子）
        K.box("part_flex__%s" % ph, 34, 28, 6, at=(x, VI_Y + 26, 138), bevel=2, material=copper)
        # ワイプばね（接圧ばね）：原点は下の端（ロッドの上の受け）。投入で 3mm 縮む
        helix("part_wipe_spring__%s" % ph, 13, 2.6, 5, 30, (x, VI_Y, 95), spring_m, segs=8)
        # 絶縁ロッド（エポキシ、ひだ付き）：投入で上へ 11mm
        rd = K.group("part_rod__%s" % ph, at=(x, VI_Y, 45))
        K.cyl("part_rod__%s_body" % ph, 11, 46, at=(0, 0, 4), material=epoxy, segs=20, parent=rd)
        for k in range(3):
            K.cyl("part_rod__%s_shed%d" % (ph, k), 17, 4, at=(0, 0, 12 + k * 11), material=epoxy, segs=20, parent=rd)
        K.cyl("part_rod__%s_seat" % ph, 16, 4, at=(0, 0, 50), material=zinc, segs=20, parent=rd)
        K.box("part_rod__%s_clevis" % ph, 20, 14, 14, at=(0, 0, -6), bevel=2, material=zinc, parent=rd)
        # 主回路の導体と端子（背面水平。φ14 穴）・絶縁筒
        K.box("part_upper_conductor__%s" % ph, 40, BACK_Y - (VI_Y - 20), 10, at=(x, (BACK_Y + VI_Y - 20) / 2, UP_Z - 5), material=plated)
        K.box("part_lower_conductor__%s" % ph, 40, BACK_Y - (VI_Y + 25), 10, at=(x, (BACK_Y + VI_Y + 25) / 2, LO_Z - 5), material=plated)
        for nm, z in (("upper", UP_Z), ("lower", LO_Z)):
            K.cyl("part_%s_conductor__%s_hole" % (nm, ph), 7, 11, at=(x, BACK_Y - 15, z - 5.5), material=dark, segs=16)
            K.cyl("part_terminal_tube__%s_%s" % (ph, nm), 32, 80, at=(x, 353, z), axis="Y", material=tube_m, segs=32, origin="center")
            K.cyl("part_terminal_tube__%s_%s_in" % (ph, nm), 26, 82, at=(x, 352, z), axis="Y", material=dark, segs=32, origin="center")
        K.empty("port_primary_%s" % ph, (x, BACK_Y, UP_Z), rot_deg=(-90, 0, 0))
        K.empty("port_secondary_%s" % ph, (x, BACK_Y, LO_Z), rot_deg=(-90, 0, 0))
    # 絶縁筒は内側の黒が少し飛び出さないように、前の位置に合わせる
    for ob in list(bpy.context.scene.objects):
        if ob.name.startswith("part_terminal_tube__") and ob.name.endswith("_in"):
            ob.location.y += 0.002
    K.empty("port_mount", (0, 0, 0), rot_deg=(180, 0, 0))

    for ob in bpy.context.scene.objects:
        if ob.type == "MESH" and any(k in ob.name for k in ("envelope", "endplate", "shield", "contact", "stem", "tube", "rod__", "axle", "motor", "coil", "winding", "bellows", "handle", "socket")):
            K.shade_smooth_auto(ob)
    export(os.path.join(M, "vcb-ms", "vcb-ms.blend"))


if __name__ == "__main__":
    build()
