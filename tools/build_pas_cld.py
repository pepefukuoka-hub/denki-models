"""
方向性過電流ロック形 高圧気中開閉器（VT内蔵形、SOG用 PAS）の練習用モデルを Blender で組み立てる。

    blender --background --python tools/build_pas_cld.py
    blender models/pas-cld/pas-cld.blend --background --python tools/export_glb.py

根拠（エナジーサポート「取扱説明書 過電流ロック形高圧気中開閉器 SOG」）
- p.3「開閉器の各部名称」：箱の側面に斜めの操作ハンドル（中央が軸、両端に操作ひもの環）、
  左右の側面からブッシング（ゴムの蛇腹カバー付き）と口出線、上に取付金具（U ボルト・六角ナット M12）、
  底の近くに制御線と接地端子（M8 ボルト）
- p.8：操作ハンドルに向かって左が電源側、右が負荷側。右のひも＝「入」（赤）、左のひも＝「切」（緑）
- p.22：トリップすると「指針」が「切」を示すが、ハンドルは「入」の位置のまま（ハンドル自由引外し）。
  「切」のひもを最後まで引くとリセットされ、ハンドルが「切」の位置になる
- 外形寸法は取扱説明書に載っていないため、p.3 の図の縦横比から決めた推測値（幅・奥行・高さ ±15%）

座標：原点は本体の底面中央。操作ハンドルの面が正面（-Y）、上が +Z。
電源側（左）が -X、負荷側（右）が +X。指針は背面（+Y）。
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_kit as K  # noqa: E402
import bpy  # noqa: E402

OUT = os.path.join(K.REPO, "models", "pas-cld")
TEX = os.path.join(OUT, "textures")

BX, BY = 310.0, 400.0          # 本体（上の箱）の幅（電源→負荷の向き）と奥行（推測）
LOW_H = 140.0                  # 下の箱の高さ
FL_Z, FL_H = 140.0, 14.0       # 上下の箱のつなぎのフランジ
TOP_Z = 400.0                  # 本体の上面
BUSH_Z = 285.0                 # ブッシングの高さ
BUSH_Y = (-125.0, 0.0, 125.0)  # 3相のブッシングの並び（R・S・T）
PIVOT_Z = 255.0                # 操作ハンドルの軸の高さ
HANDLE_L = 600.0               # 操作ハンドルの長さ（環の中心どうし）
HANDLE_IN = 28.0               # 「入」の角度（右の端が下がる）
POINTER_Z = 300.0              # 指針の軸の高さ（背面）
C_BODY = "#b4b8b6"             # 外箱（明るい灰色。推測）
C_INK = "#1b1b1b"


def draw_dial():
    """指針の目盛り板（背面）。見る人から左が「入」、右が「切」"""
    c = K.Canvas(140.0, 90.0, 700, bg="#2c2f33")
    c.rect(2, 2, 136, 86, stroke="#9aa0a6", lw=0.8, r=4)
    c.arc(70, 78, 50, -150, -30, stroke="#e8e8e8", lw=1.2)
    c.text(32, 40, 22, "入", color="#e0302a", w=9)
    c.text(108, 40, 22, "切", color="#2fa44f", w=9)
    c.text(70, 86.5, 4.0, "指針", color="#cfd3d6", w=6)
    return c.save(os.path.join(TEX, "dial.png"))


def draw_nameplate():
    c = K.Canvas(170.0, 90.0, 850, bg="#d9dbd6")
    c.rect(1.5, 1.5, 167, 87, stroke="#555", lw=0.6, r=2)
    c.text(85, 14, 7.2, "方向性過電流ロック形", w=8)
    c.text(85, 25, 7.2, "高圧気中開閉器（VT内蔵形）", w=8)
    rows = [("定格電圧", "7.2 kV"), ("定格電流", "200 A"), ("定格周波数", "50/60 Hz"),
            ("ロック電流値", "600±180 A"), ("準拠規格", "JIS C 4607")]
    for i, (k, v) in enumerate(rows):
        y = 40 + i * 9.0
        c.text(18, y, 5.0, k, align="l", w=6)
        c.text(95, y, 5.0, v, align="l", w=6)
    c.text(85, 85, 4.2, "練習用モデル（メーカー非公式）", color="#666", w=3)
    return c.save(os.path.join(TEX, "nameplate.png"))


def draw_rope_tags():
    """操作ハンドルの両端の近くに付ける「入」「切」の札"""
    c = K.Canvas(80.0, 40.0, 400, bg="#f2f2ee")
    c.rect(0, 0, 40, 40, fill="#d8322b")
    c.rect(40, 0, 40, 40, fill="#2e9d4e")
    c.text(20, 20, 26, "入", color="#ffffff", w=9)
    c.text(60, 20, 26, "切", color="#ffffff", w=9)
    return c.save(os.path.join(TEX, "tags.png"))


def torus(name, R, r, at, rot, material, parent=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=R * K.MM, minor_radius=r * K.MM, major_segments=32, minor_segments=10)
    ob = bpy.context.active_object
    ob.name = name
    ob.data.name = name
    ob.location = [v * K.MM for v in at]
    ob.rotation_euler = [math.radians(a) for a in rot]
    ob.data.materials.append(material)
    if parent is not None:
        ob.parent = parent
    return ob


def bellows(name, r_out, r_in, length, ridges, at, direction, material):
    """ゴムの蛇腹カバー（X 方向にのびる）"""
    parts = []
    step = length / ridges
    for i in range(ridges):
        x = at[0] + direction * (i * step)
        rr = r_out if i % 2 == 0 else r_in
        o = K.cyl(f"{name}_r{i}", rr, step, at=(x, at[1], at[2]), segs=28, material=material, axis="X", origin="center")
        o.location.x += direction * step / 2 * K.MM
        parts.append(o)
    return K.join(name, parts)


def build():
    keep = K.arg_flag("--keep-textures")
    K.reset_scene()
    paths = {n: os.path.join(TEX, n + ".png") for n in ("dial", "nameplate", "tags")}
    if not (keep and all(os.path.exists(p) for p in paths.values())):
        draw_dial()
        draw_nameplate()
        draw_rope_tags()

    m_body = K.mat("pas_body", C_BODY, 0.15, 0.45)
    m_dark = K.mat("pas_dark", "#5c6064", 0.2, 0.5)
    m_steel = K.mat("galvanized", "#9ea3a6", 0.85, 0.4)
    m_rubber = K.mat("rubber", "#1a1a1a", 0.0, 0.8)
    m_wire = K.mat("wire_black", "#111111", 0.0, 0.55)
    m_porc = K.mat("bushing_resin", "#3b3f44", 0.0, 0.35)
    m_handle = K.mat("handle", "#d7d9d6", 0.3, 0.4)
    m_dial = K.mat("dial_print", "#2c2f33", 0.0, 0.6, image=paths["dial"])
    m_plate = K.mat("nameplate_print", "#d9dbd6", 0.3, 0.5, image=paths["nameplate"])
    m_tags = K.mat("tags_print", "#f2f2ee", 0.0, 0.6, image=paths["tags"])
    m_pointer = K.mat("pointer", "#f4d23a", 0.0, 0.4)
    m_ctrl = K.mat("control_cable", "#2b2b2b", 0.0, 0.6)
    m_cu = K.mat("copper", "#c27a3a", 0.8, 0.35)

    # ---- 本体（下の箱・フランジ・上の箱・ふた） ----
    tank = K.join("part_tank", [
        K.box("t_low", BX - 30, BY - 30, LOW_H, at=(0, 0, 0), bevel=8, material=m_body),
        K.box("t_up", BX, BY, TOP_Z - FL_Z - FL_H, at=(0, 0, FL_Z + FL_H), bevel=12, material=m_body),
        K.box("t_rib_f", BX - 60, 6, TOP_Z - FL_Z - 60, at=(0, -BY / 2, FL_Z + 40), bevel=2, material=m_body),
    ])
    K.box("part_tank__flange", BX + 30, BY + 30, FL_H, at=(0, 0, FL_Z), bevel=3, material=m_body)
    K.box("part_tank__lid", BX + 16, BY + 16, 22, at=(0, 0, TOP_Z - 6), bevel=8, material=m_body)
    bolts = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            bolts.append(K.cyl(f"fb{sx}{sy}", 7, 26, at=(sx * (BX / 2 + 7), sy * (BY / 2 - 30), FL_Z - 6), segs=6, material=m_steel))
    for sx in (-1, 1):
        for y in (-100, 100):
            bolts.append(K.cyl(f"fbx{sx}{y}", 7, 26, at=(sx * (BX / 2 + 7), y, FL_Z - 6), segs=6, material=m_steel))
    K.join("part_tank__bolts", bolts)
    # 脚
    feet = [K.box(f"ft{i}", 40, BY - 50, 14, at=(x, 0, -14), bevel=2, material=m_dark) for i, x in enumerate((-BX / 2 + 40, BX / 2 - 40))]
    K.join("part_tank__feet", feet)

    # ---- 取付金具（上の U ボルトとナット） ----
    br = [K.box("br_base", 200, 120, 12, at=(0, 0, TOP_Z + 16), bevel=2, material=m_steel)]
    for sx in (-1, 1):
        br.append(K.box(f"br_side{sx}", 12, 120, 70, at=(sx * 70, 0, TOP_Z + 28), bevel=2, material=m_steel))
        for sy in (-1, 1):
            br.append(K.cyl(f"ub{sx}{sy}", 6, 150, at=(sx * 45, sy * 40, TOP_Z + 28), segs=12, material=m_steel))
            br.append(K.cyl(f"un{sx}{sy}", 11, 12, at=(sx * 45, sy * 40, TOP_Z + 28), segs=6, material=m_steel))
            br.append(K.cyl(f"un2{sx}{sy}", 11, 12, at=(sx * 45, sy * 40, TOP_Z + 160), segs=6, material=m_steel))
    br.append(K.box("br_clamp", 140, 120, 10, at=(0, 0, TOP_Z + 172), bevel=2, material=m_steel))
    K.join("part_mounting_bracket", br)

    # ---- ブッシング・ゴムカバー・口出線（左＝電源側 -X、右＝負荷側 +X） ----
    phases = "RST"
    for side, sx in (("primary", -1), ("secondary", 1)):
        for i, y in enumerate(BUSH_Y):
            n = (0 if side == "primary" else 3) + i + 1
            x0 = sx * BX / 2
            base = K.cyl(f"bb{n}", 48, 16, at=(x0, y, BUSH_Z), segs=36, material=m_body, axis="X", origin="center")
            base.location.x += sx * 8 * K.MM
            core = K.cyl(f"bc{n}", 26, 70, at=(x0, y, BUSH_Z), segs=28, material=m_porc, axis="X", origin="center")
            core.location.x += sx * 35 * K.MM
            K.join(f"part_bushing__{n}", [base, core])
            bellows(f"part_bushing_boot__{n}", 36, 31, 170, 12, (x0 + sx * 20, y, BUSH_Z), sx, m_rubber)
            # 口出線：横に出て、ゆるく下がる
            w1 = K.cyl(f"w1_{n}", 11, 220, at=(x0 + sx * 190, y, BUSH_Z), segs=16, material=m_wire, axis="X", origin="center")
            w1.location.x += sx * 110 * K.MM
            w2 = K.cyl(f"w2_{n}", 11, 260, at=(0, 0, 0), segs=16, material=m_wire, origin="center")
            w2.location = ((x0 + sx * 440) * K.MM, y * K.MM, (BUSH_Z - 95) * K.MM)
            w2.rotation_euler.y = math.radians(-sx * 40)
            K.join(f"part_lead_wire__{n}", [w1, w2])
            px = x0 + sx * 520
            K.empty(f"port_{side}_{phases[i]}", (px, y, BUSH_Z - 195), (0, 0, 0), size=30)

    # ---- 操作ハンドル（正面。中央が軸、Y 軸まわりに回る） ----
    yF = -BY / 2
    K.cyl("part_operating_handle__boss", 36, 24, at=(0, yF, PIVOT_Z), segs=32, material=m_dark, axis="Y", origin="center")
    hd = K.group("part_operating_handle", at=(0, yF - 30, PIVOT_Z))
    K.box("part_operating_handle__bar", HANDLE_L, 12, 44, at=(0, 0, 0), bevel=4, material=m_handle, parent=hd, origin="center")
    K.cyl("part_operating_handle__hub", 26, 30, at=(0, 6, 0), segs=24, material=m_steel, parent=hd, axis="Y", origin="center")
    for sx, nm in ((1, "close"), (-1, "open")):
        torus(f"part_operating_handle__ring_{nm}", 20, 5, (sx * (HANDLE_L / 2 + 12), 0, 0), (90, 0, 0), m_steel, parent=hd)
        K.empty(f"part_operating_handle__rope_{nm}", (sx * (HANDLE_L / 2 + 12), 0, -20), size=10, parent=hd, kind="PLAIN_AXES")
    hd.rotation_euler.y = math.radians(HANDLE_IN)   # 「入」の位置（右の端が下）
    # 操作ひもの札（ハンドルの下、本体の正面）
    yL = -(BY - 30) / 2   # 下の箱の正面
    tag = K.slab_uv("part_rope_tags", 80, 40, 1.5, at=(92, yL - 1, 50), top_material=m_tags, side_material=m_body)
    tag.rotation_euler.x = math.radians(90)
    # 銘板（下の箱の正面）
    np_ = K.slab_uv("part_nameplate", 170, 90, 1.5, at=(-45, yL - 1, 25), top_material=m_plate, side_material=m_steel)
    np_.rotation_euler.x = math.radians(90)

    # ---- 指針（背面。見る人から左が「入」） ----
    yB = BY / 2
    dial = K.slab_uv("part_position_indicator__dial", 140, 90, 2.0, at=(0, yB + 1, POINTER_Z + 3), top_material=m_dial, side_material=m_dark)
    dial.rotation_euler = (math.radians(90), 0, math.radians(180))
    K.box("part_position_indicator__hood", 160, 30, 6, at=(0, yB + 15, POINTER_Z + 50), bevel=2, material=m_body)
    pt = K.group("part_position_indicator", at=(0, yB + 6, POINTER_Z - 30))
    K.box("part_position_indicator__needle", 7, 3, 58, at=(0, 0, 0), bevel=1, material=m_pointer, parent=pt)
    K.cyl("part_position_indicator__cap", 7, 5, at=(0, 0, 0), segs=20, material=m_dark, parent=pt, axis="Y", origin="center")
    pt.rotation_euler.y = math.radians(-35)   # 見る人から左（+X）＝「入」

    # ---- 制御線・接地端子 ----
    K.join("part_control_cable", [
        K.cyl("cc_gland", 22, 30, at=(90, BY / 2 - 60, -30), segs=20, material=m_dark),
        K.cyl("cc_cable", 9, 420, at=(90, BY / 2 - 60, -450), segs=16, material=m_ctrl),
    ])
    K.empty("port_control", (90, BY / 2 - 60, -450), (180, 0, 0), size=30)
    K.join("part_ground_terminal", [
        K.box("gt_pad", 40, 6, 40, at=(BX / 2 - 15 - 2, BY / 2 - 40, 50), material=m_steel, origin="center"),
        K.cyl("gt_bolt", 6, 18, at=(BX / 2 - 15 + 4, BY / 2 - 40, 50), segs=6, material=m_steel, axis="X", origin="center"),
        K.cyl("gt_wire", 4, 300, at=(BX / 2 - 15 + 12, BY / 2 - 40, -250), segs=12, material=m_cu),
    ])
    K.empty("port_ground", (BX / 2 + 2, BY / 2 - 40, -250), (180, 0, 0), size=30)
    K.empty("port_mount", (0, 0, TOP_Z + 182), (0, 0, 0), size=40)

    for ob in list(bpy.context.scene.objects):
        if ob.type == "MESH":
            K.shade_smooth_auto(ob)
    os.makedirs(OUT, exist_ok=True)
    K.save_blend(os.path.join(OUT, "pas-cld.blend"))
    print("保存しました:", os.path.join(OUT, "pas-cld.blend"))


if __name__ == "__main__":
    build()
