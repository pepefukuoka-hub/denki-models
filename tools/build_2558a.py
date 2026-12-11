"""
2558A型 交流標準電圧電流発生器（練習用モデル）を Blender で組み立てる。

    blender --background --python tools/build_2558a.py
    blender models/2558a/2558a.blend --background --python tools/export_glb.py

寸法の根拠
- 外形 426(W)×132(H)×400(D)mm、約20kg（取扱説明書 IM 2558A-01EN「16.6 一般仕様」「16.7 外形図」）
  - 足の高さ 20mm、左右の取っ手の出っぱり 各13mm、前面のつまみの出っぱり 24.5mm、背面の出っぱり 32mm（16.7）
- 前面の配置：取扱説明書「1.1 Panel / Front Panel」の図を 8 倍で描いて実測
  （図の 5.52px ≒ 1mm、パネルの左上が px(22, 20)）。ずれは ±2mm 程度
- 背面の配置：16.7 の背面図（Rear view）を実測
- 色：カタログ Bulletin 2558A-01JA の表紙写真（本体は薄い水色がかったグレー、上段と帯は水色、表示窓は黒、
  つまみは明るいグレー、電流端子は黒、電圧端子は黒（LO）と赤（HI））
- メーカーのロゴと型番は前面に入れていない（練習用の非公式モデルのため）

座標：前面パネルは「パネルの座標」（左上原点、右が +x、下が +y、単位 mm）で考え、
Blender では、正面が -Y、上が +Z になるように置く。
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_kit as K  # noqa: E402

OUT = os.path.join(K.REPO, "models", "2558a")
TEX = os.path.join(OUT, "textures")

W, H, D = 426.0, 132.0, 400.0   # 本体の外形
FOOT = 20.0                      # 足の高さ
ZC = FOOT + H / 2                # 前面パネルの中心の高さ
YF = -D / 2                      # 前面の位置

# 色（カタログの写真から）
C_BODY = "#c4cfd8"
C_PANEL = "#e6e9eb"
C_BAND = "#a7c0da"
C_BAND_D = "#7e9ec2"
C_INK = "#1d2430"
C_BLUE_TXT = "#2a4f86"
C_LED_ON = "#ff2a1a"
C_LED_OFF = "#3a3a3a"
C_SEG = "#ff3a22"


# ---------------------------------------------------------------
# 図のピクセル → パネルのミリ
# ---------------------------------------------------------------
KPX = 5.52           # 図の px / mm
OX, OY = 22.0, 20.0  # パネルの左上（px）


def mm(px, py):
    return ((px - OX) / KPX, (py - OY) / KPX)


def L(px, py, z=0.0):
    """図の px → 前面パネルのローカル座標（mm。中心原点、右 +x、上 +y、手前 +z）"""
    x, y = mm(px, py)
    return (x - W / 2, H / 2 - y, z)


def world(local):
    """前面パネルのローカル座標 → Blender の座標（mm）"""
    x, y, z = local
    return (x, YF - z, ZC + y)


# ---------------------------------------------------------------
# 各部の位置（図の px）
# ---------------------------------------------------------------
WINDOWS = {   # 表示窓（黒）: (x0, y0, x1, y1)
    "freq": (90, 86, 428, 245),
    "main": (480, 86, 1395, 245),
    "deviation": (1445, 86, 1870, 245),
    "output": (1950, 80, 2322, 245),
}
DIV_WIN = {"n": (1155, 415, 1250, 495), "m": (1155, 586, 1250, 668)}   # 出力分割の表示（分子 n・分母 m）
MAIN_KNOBS = [640, 850, 1060, 1270]      # 主設定ダイヤル（y=287）
SMALL_KNOBS = {   # 名前: (px, py)
    "part_knob_variable": (340, 288),
    "part_knob_deviation__1": (1500, 288),
    "part_knob_deviation__2": (1675, 288),
    "part_knob_divider__n": (1338, 455),
    "part_knob_divider__m": (1338, 627),
}
DIAL_FREQ = (340, 560)
DIAL_RANGE = (850, 560)
FREQ_POS = ["SETUP", "50", "60", "400", "VAR", "EXT1", "EXT2(PHASE)", "MIN", "MAX"]
RANGE_POS = [("50", "A"), ("10", "A"), ("1", "A"), ("100", "mA"), ("100", "mV"),
             ("1", "V"), ("10", "V"), ("100", "V"), ("300", "V"), ("1000", "V")]
STEP = 22.5          # ダイヤルの1ノッチ（度）
FREQ_SET = 2         # 60 Hz
RANGE_SET = 7        # 100 V

SWEEP = (1550, 445)
OUTPUT_SW = (1550, 612)
CURSOR_SW = (172, 288)
PRESET_SW = (1832, 160)
POWER = (118, 660)
V_TERM = {"lo": (1982, 402), "hi": (2087, 402)}
I_TERM = {"lo": (1895, 543), "hi": (2172, 543)}
PANEL_LEDS = {   # 明るいパネルの上にあるランプ: 名前: (px, py, 色, 点灯)
    "part_led_remote": (1900, 288, "#2fbf4a", False),
    "part_led_high_voltage": (2087, 288, "#ff2a1a", False),
    "part_led_sweep__up": (1467, 405, "#2fbf4a", False),
    "part_led_sweep__down": (1640, 488, "#2fbf4a", False),
    "part_led_output__on": (1467, 572, "#2fbf4a", False),
    "part_led_output__off": (1467, 655, "#2fbf4a", True),
    "part_led_lo_to_earth": (1710, 614, "#2fbf4a", False),
}


# ---------------------------------------------------------------
# パネル印刷
# ---------------------------------------------------------------

def seg_text(c, px, py, s, text, align="c"):
    x, y = mm(px, py)
    c.text(x, y, s, text, color=C_SEG, w=6, align=align)


def led(c, px, py, on, r=1.6):
    x, y = mm(px, py)
    c.circle(x, y, r, fill=C_LED_ON if on else C_LED_OFF)


def label(c, px, py, s, text, color=C_INK, w=6, align="c"):
    x, y = mm(px, py)
    c.text(x, y, s, text, color=color, w=w, align=align)


def rect_px(c, x0, y0, x1, y1, **kw):
    a, b = mm(x0, y0)
    e, f = mm(x1, y1)
    c.rect(a, b, e - a, f - b, **kw)


def draw_dial_scale(c, center, labels, sub=None):
    """ダイヤルのまわりの目盛り（小さな四角）と文字。labels は STEP ごと、180°（左）から時計回り"""
    cx, cy = mm(*center)
    for i, t in enumerate(labels):
        a = math.radians(180 + STEP * i)
        r0 = 13.6
        c.line(cx + r0 * math.cos(a), cy + r0 * math.sin(a),
               cx + (r0 + 3.0) * math.cos(a), cy + (r0 + 3.0) * math.sin(a), stroke="#7e9ec2", lw=1.3)
        rt = 20.5 + (1.5 if len(t) > 3 else 0)
        tx, ty = cx + rt * math.cos(a), cy + rt * math.sin(a)
        if len(t) > 5:   # EXT2(PHASE) は右へ
            c.text(tx - 2.0, ty, 2.3, t, color=C_INK, w=6, align="l")
        else:
            c.text(tx, ty, 2.5, t, color=C_INK, w=6)
    c.arc(cx, cy, 12.3, 180 - 4, 180 + STEP * (len(labels) - 1) + 4, stroke="#7e9ec2", lw=1.1)


def draw_panel():
    c = K.Canvas(W, H, 2048, bg=C_PANEL)
    # 枠の内側の線
    c.rect(1.2, 1.2, W - 2.4, H - 2.4, stroke="#b9c2ca", lw=0.4)

    # --- 上段の水色の帯と表示窓 ---
    rect_px(c, 58, 70, 2322, 345, fill=C_BAND, r=1.2)
    for k, (x0, y0, x1, y1) in WINDOWS.items():
        rect_px(c, x0, y0, x1, y1, fill="#0b0b0d", r=0.6)
    # 周波数・位相
    label(c, 222, 99, 2.4, "FREQUENCY / PHASE", color="#e8e8e8")
    seg_text(c, 225, 162, 8.2, "60.000")
    led(c, 378, 143, False)
    led(c, 378, 177, True)
    label(c, 408, 143, 2.4, "°", color="#e8e8e8")
    label(c, 412, 177, 2.4, "Hz", color="#e8e8e8")
    label(c, 172, 228, 2.4, "◀ ▶", color=C_INK)
    label(c, 340, 228, 2.4, "VARIABLE", color=C_INK)
    # 主設定（5桁。100 V レンジで 100.00 V）
    for px, ch in zip([515, 645, 850, 1060, 1270], ["1", "0", "0.", "0", "0"]):
        seg_text(c, px + (8 if ch.endswith(".") else 0), 158, 15.0, ch)
    for i, (u, on) in enumerate([("mV", False), ("V", True), ("mA", False), ("A", False)]):
        y = 100 + 33 * i
        led(c, 1335, y, on)
        label(c, 1368, y, 2.6, u, color="#e8e8e8")
    # 偏差・プリセット
    label(c, 1598, 100, 2.4, "DEVIATION", color="#e8e8e8")
    led(c, 1470, 138, False)
    led(c, 1470, 182, False)
    label(c, 1494, 138, 2.6, "+", color="#e8e8e8")
    label(c, 1494, 182, 2.6, "−", color="#e8e8e8")
    seg_text(c, 1598, 163, 9.0, "0.00")
    label(c, 1705, 160, 2.4, "%", color="#e8e8e8")
    for i, (t, on) in enumerate([("5%", False), ("2%", False), ("0", False), ("OFF", True)]):
        y = 110 + 33 * i
        led(c, 1748, y, on, r=1.4)
        label(c, 1770, y, 2.2, t, color="#e8e8e8", align="l")
    label(c, 1832, 99, 2.4, "PRESET", color="#e8e8e8")
    # 出力値
    label(c, 2066, 99, 2.4, "OUTPUT", color="#e8e8e8")
    seg_text(c, 2060, 160, 8.6, "100.00")
    for i, (u, on) in enumerate([("mV", False), ("V", True), ("mA", False), ("A", False), ("Hz", False)]):
        y = 93 + 33.5 * i
        led(c, 2200, y, on, r=1.4)
        label(c, 2234, y, 2.4, u, color="#e8e8e8")
    # 型名（実在の型番とロゴは入れない）
    label(c, 70, 50, 2.8, "AC VOLTAGE CURRENT STANDARD", color=C_BLUE_TXT, align="l")
    label(c, 560, 50, 2.4, "交流標準電圧電流発生器（練習用モデル）", color=C_BLUE_TXT, w=6, align="l")

    # --- 区切りの帯（各部の名前） ---
    for (x0, y0, x1, y1, t) in [(58, 358, 605, 382, "FREQUENCY"), (640, 358, 1060, 382, "RANGE"),
                                (1095, 358, 1412, 382, "OUTPUT DIVIDER"), (1448, 358, 1655, 382, "SWEEP"),
                                (1448, 525, 1655, 548, "OUTPUT"), (1670, 690, 2322, 716, "OUTPUT")]:
        rect_px(c, x0, y0, x1, y1, fill=C_BAND, r=1.0)
        label(c, (x0 + x1) / 2, (y0 + y1) / 2, 2.6, t, color="#ffffff")

    # --- 周波数ダイヤル・レンジダイヤル ---
    draw_dial_scale(c, DIAL_FREQ, FREQ_POS)
    label(c, 540, 535, 2.3, "FREQUENCY", align="c")
    label(c, 540, 551, 2.3, "METER", align="c")
    draw_dial_scale(c, DIAL_RANGE, [p for p, _ in RANGE_POS])
    label(c, 695, 498, 2.6, "A")
    label(c, 785, 405, 2.4, "mA")
    label(c, 850, 396, 2.4, "mV")
    label(c, 1003, 498, 2.6, "V")
    # 電源
    label(c, 118, 590, 2.8, "POWER", color=C_BLUE_TXT)
    label(c, 118, 612, 2.0, "■ OFF   ▬ ON", color=C_BLUE_TXT)

    # --- 出力分割 ---
    rect_px(c, 1120, 400, 1392, 690, fill=C_BAND, r=1.0)
    for k, (x0, y0, x1, y1) in DIV_WIN.items():
        rect_px(c, x0, y0, x1, y1, fill="#0b0b0d", r=0.4)
        seg_text(c, (x0 + x1) / 2, (y0 + y1) / 2 + 2, 9.0, "10")
        label(c, 1140, (y0 + y1) / 2, 2.6, k, color="#ffffff")
    rect_px(c, 1128, 532, 1276, 550, fill=C_INK)
    label(c, 1095, 542, 3.0, "×")

    # --- スイープ・出力スイッチの枠 ---
    rect_px(c, 1448, 384, 1655, 505, fill="#f4f6f7", stroke=C_BAND_D, lw=0.5, r=1.0)
    label(c, 1497, 407, 2.3, "UP", align="c")
    label(c, 1605, 407, 2.3, "HOLD")
    label(c, 1497, 488, 2.3, "HOLD")
    label(c, 1605, 488, 2.3, "DOWN")
    label(c, 1497, 447, 2.6, "▲▼")
    label(c, 1605, 447, 2.6, "▲▼")
    rect_px(c, 1448, 552, 1640, 680, fill="#f4f6f7", stroke=C_BAND_D, lw=0.5, r=1.0)
    label(c, 1497, 572, 2.3, "ON")
    label(c, 1497, 655, 2.3, "OFF")
    label(c, 1497, 613, 2.6, "▲▼")
    label(c, 1607, 655, 2.3, "LOCAL")
    # LO TO EARTH
    label(c, 1710, 566, 2.2, "LO TO")
    label(c, 1710, 580, 2.2, "EARTH")
    label(c, 1930, 288, 2.4, "REMOTE", color="#ffffff", align="l")
    label(c, 2117, 288, 2.4, "HIGH VOLTAGE", color="#ffffff", align="l")

    # --- 出力端子まわり（結線の図と注意） ---
    lx, ly = mm(1800, 404)
    hx, _ = mm(1800, 640)
    c.line(lx, ly, mm(1945, 404)[0], ly, stroke=C_INK, lw=0.35)       # 電圧 LO へ
    c.line(lx, ly, lx, mm(1800, 640)[1], stroke=C_INK, lw=0.35)
    c.line(lx, mm(1800, 543)[1], mm(1840, 543)[0], mm(1800, 543)[1], stroke=C_INK, lw=0.35)   # 電流 LO へ
    label(c, 1960, 345, 2.4, "LO")
    label(c, 2110, 345, 2.4, "HI")
    label(c, 2215, 400, 2.8, "⚠ VOLTAGE", align="l")
    label(c, 2215, 420, 1.9, "1500 V ~  2 A ~ MAX", align="l")
    label(c, 2035, 489, 2.2, "72 A ~ MAX")
    label(c, 2035, 583, 2.8, "⚠ CURRENT")
    label(c, 2035, 653, 2.2, "15 V ~ MAX")
    label(c, 1785, 610, 1.9, "12 Vpk MAX", align="l")
    c.line(mm(1800, 640)[0], mm(1800, 640)[1], mm(1800, 668)[0], mm(1800, 668)[1], stroke=C_INK, lw=0.35)
    gx, gy = mm(1800, 668)
    for i, wdt in enumerate((4.0, 2.6, 1.2)):
        c.line(gx - wdt / 2, gy + i * 1.0, gx + wdt / 2, gy + i * 1.0, stroke=C_INK, lw=0.35)

    return c.save(os.path.join(TEX, "panel.png"))


def draw_rear():
    """背面の銘板（端子の名前と定格）。背面から見た向きで描く"""
    c = K.Canvas(W, H, 1024, bg=C_BODY)
    c.rect(36.0, 14.0, 316.0 - 36.0, 116.0 - 14.0, stroke="#7f8b95", lw=0.4)
    c.text(280.0, 36.0, 1.8, "ETHERNET", w=6)
    c.text(304.0, 36.0, 1.8, "USB", w=6)
    c.text(339.0, 36.0, 1.8, "⚠ EXT OSC INPUT", w=6)
    c.text(375.0, 36.0, 1.8, "OSC OUTPUT", w=6)
    c.text(255.0, 76.0, 1.8, "GP-IB", w=6)
    c.text(312.0, 84.0, 1.8, "⚠ 100-120 V / 200-240 V AC  200 VA MAX  50/60 Hz", w=6)
    c.text(360.0, 102.0, 1.8, "練習用モデル（メーカー非公式）", w=6)
    return c.save(os.path.join(TEX, "rear.png"))


# ---------------------------------------------------------------
# 立体
# ---------------------------------------------------------------

def build():
    import bpy
    keep = K.arg_flag("--keep-textures")
    K.reset_scene()
    png = os.path.join(TEX, "panel.png")
    rear_png = os.path.join(TEX, "rear.png")
    if not (keep and os.path.exists(png) and os.path.exists(rear_png)):
        draw_panel()
        draw_rear()

    m_body = K.mat("body_paint", C_BODY, 0.0, 0.55)
    m_frame = K.mat("frame_resin", "#aab8c4", 0.0, 0.5)
    m_foot = K.mat("foot_resin", "#a9bfd3", 0.0, 0.6)
    m_print = K.mat("panel_print", C_PANEL, 0.0, 0.5, image=png)
    m_rear_print = K.mat("rear_print", C_BODY, 0.0, 0.55, image=rear_png)
    m_glass = K.mat("display_glass", "#1a0c0c", 0.0, 0.45, alpha=0.18)
    m_knob = K.mat("knob_grey", "#dfe2e4", 0.0, 0.38)
    m_knob_d = K.mat("knob_skirt", "#c9ced2", 0.0, 0.45)
    m_black = K.mat("black_resin", "#141414", 0.0, 0.42)
    m_red = K.mat("red_resin", "#c3201b", 0.0, 0.38)
    m_chrome = K.mat("chrome", "#e4e6e8", 1.0, 0.15)
    m_brass = K.mat("brass", "#c9a54b", 1.0, 0.3)
    m_blue = K.mat("power_blue", "#1f5fa6", 0.0, 0.35)
    m_grille = K.mat("fan_grille", "#2b2f33", 0.3, 0.6)
    m_dark = K.mat("connector_dark", "#2a2a2a", 0.0, 0.6)
    m_white = K.mat("mark_white", "#f2f2f2", 0.0, 0.4)

    # 前面パネルの子をまとめる親（最後に外す）。ローカル +Z が手前（-Y）、+Y が上
    root = K.group("front_root", at=(0, YF, ZC))
    root.rotation_euler.x = math.radians(90)

    def at(px, py, z=0.0):
        return L(px, py, z)

    def sub(name, s):
        # 子の名前。part_xxx__1 → part_xxx__1_s、part_xxx → part_xxx__s（解説はどれも part_xxx）
        return f"{name}_{s}" if "__" in name else f"{name}__{s}"

    # ---- 本体 ----
    body = K.box("part_body", W - 6, D - 3, H - 2, at=(0, 1.5, FOOT + 1), bevel=4, segs=3, material=m_body)
    # 前の枠（ベゼル）。パネルより 2mm 出る
    bezel = K.frame("part_body__bezel", W, H, 5.0, 4.0, at=(0, 0, -3.0), bevel=3.0, material=m_frame)
    bezel.parent = root   # 枠は原点で作ってから親に付ける（ブーリアンを同じ座標でするため）
    # 上面の通気孔（16.7 の上面図）
    vent = K.box("part_body__vent", 107.0, 24.0, 0.6, at=(4.0, 125.0, FOOT + H), material=m_grille)
    # 足（前後左右 4つ。底から 20mm）
    feet = []
    for sx in (-1, 1):
        for y0, y1 in ((-190.0, -137.0), (111.0, 164.0)):
            fy = (y0 + y1) / 2
            feet.append(K.box(f"part_body__foot_{'l' if sx < 0 else 'r'}{int(fy)}", 44.0, y1 - y0, FOOT + 2,
                              at=(sx * 175.0, fy, 0), bevel=2.0, material=m_foot))
            for k in range(-3, 4):   # 縦のみぞ
                feet.append(K.box(f"part_body__foot_rib{sx}{int(fy)}{k}", 2.0, y1 - y0 + 1.0, FOOT - 3,
                                  at=(sx * 175.0 + k * 5.5, fy, 1.5), material=m_frame))
    K.join("part_body__feet", feet)

    # 左右の取っ手（16.7：出っぱり 13mm、前から 58〜355mm、高さ 57〜91mm）
    for sx, nm in ((-1, "l"), (1, "r")):
        y0, y1 = YF + 58.0, YF + 355.0
        x = sx * (W / 2 + 6.5)
        parts = [
            K.box(f"hd_{nm}_bar", 9.0, y1 - y0 - 50, 26.0, at=(sx * (W / 2 + 8.5), (y0 + y1) / 2, 61.0), bevel=3.5, material=m_frame),
            K.box(f"hd_{nm}_end0", 13.0, 30.0, 34.0, at=(x, y0 + 15, 57.0), bevel=4.0, material=m_frame),
            K.box(f"hd_{nm}_end1", 13.0, 30.0, 34.0, at=(x, y1 - 15, 57.0), bevel=4.0, material=m_frame),
        ]
        K.join(f"part_handle__{nm}", parts)

    # 背面の角の保護（出っぱり 32mm）
    guards = []
    for sx in (-1, 1):
        for zz in (FOOT + 16.0, FOOT + H - 16.0):
            guards.append(K.cyl(f"rg_{sx}_{int(zz)}", 12.0, 32.0, at=(sx * (W / 2 - 20.0), D / 2, zz), axis="Y",
                                material=m_foot, origin="bottom"))
            for k in range(12):
                a = 2 * math.pi * k / 12
                guards.append(K.box(f"rg_rib_{sx}_{int(zz)}_{k}", 2.0, 30.0, 2.0,
                                    at=(sx * (W / 2 - 20.0) + 12.0 * math.cos(a), D / 2 + 16.0, zz - 1.0 + 12.0 * math.sin(a)),
                                    material=m_frame))
    K.join("part_body__rear_guard", guards)

    # ---- 前面パネル（印刷つき） ----
    K.slab_uv("part_panel", W - 4.0, H - 4.0, 2.0, at=(0, 0, -2.0), top_material=m_print, side_material=m_body,
              parent=root, uv=(2.0 / W, 2.0 / H, 1 - 2.0 / W, 1 - 2.0 / H))

    # 表示窓のガラス（印刷の上に薄い板）
    for k, (x0, y0, x1, y1) in list(WINDOWS.items()) + [("div_" + n, v) for n, v in DIV_WIN.items()]:
        cx, cy, _ = at((x0 + x1) / 2, (y0 + y1) / 2)
        name = f"part_display_{k}".replace("div_", "divider__")
        K.box(name, (x1 - x0) / KPX, (y1 - y0) / KPX, 0.6, at=(cx, cy, 0.05), material=m_glass, parent=root)

    # ---- 主設定ダイヤル 4つ（左から 1〜4） ----
    def knob(name, px, py, r, h, skirt=True):
        g = K.group(name, at=at(px, py), parent=root)
        if skirt:
            K.cyl(sub(name, "skirt"), r + 1.5, 2.5, at=(0, 0, 0), material=m_knob_d, parent=g)
        K.knurled_knob(sub(name, "cap"), r, h, (0, 0, 2.5 if skirt else 0), m_knob, parent=g, ridges=20, depth=0.7,
                       top_r=r * 0.9)
        return g

    for i, px in enumerate(MAIN_KNOBS):
        knob(f"part_knob_main__{i + 1}", px, 287, 10.3, 15.0)
    for name, (px, py) in SMALL_KNOBS.items():
        r = 7.0 if "divider" in name or "variable" in name else 7.2
        knob(name, px, py, r, 12.0)

    # ---- 周波数ダイヤル・レンジダイヤル（指標つき。ノッチ STEP 度） ----
    def dial(name, center, pos):
        g = knob(name, center[0], center[1], 10.8, 17.0)
        K.box(sub(name, "index"), 1.6, 8.0, 0.6, at=(0, 5.0, 19.5), material=m_black, parent=g)
        a = 180 + STEP * pos                       # 画像の角度（y 下向き）
        # 指標は +Y（画像の上 = -90°）を向けて作ったので、-a-90 だけ回す
        g.rotation_euler.z = math.radians(-a - 90)
        return g

    dial("part_dial_frequency", DIAL_FREQ, FREQ_SET)
    dial("part_dial_range", DIAL_RANGE, RANGE_SET)

    # ---- スイッチ ----
    def paddle(name, px, py, w, h, tilt_deg, frame_w, frame_h):
        cx, cy, _ = at(px, py)
        K.box(f"{name}__frame", frame_w, frame_h, 1.6, at=(cx, cy, 0), bevel=0.6, material=m_black, parent=root)
        g = K.group(name, at=(cx, cy, 1.6), parent=root)
        K.box(f"{name}__paddle", w, h, 5.0, at=(0, 0, -1.0), bevel=1.0, material=m_black, parent=g)
        for k in range(3):   # すべり止めの横みぞ
            K.box(f"{name}__rib{k}", w - 1.0, 0.6, 0.4, at=(0, (k - 1) * 2.4, 4.0), material=K.mat("rib_grey", "#4a4a4a", 0, 0.5), parent=g)
        g.rotation_euler.x = math.radians(tilt_deg)
        return g

    paddle("part_switch_sweep", *SWEEP, 8.0, 13.0, 0, 11.0, 17.0)          # 中立（HOLD）
    paddle("part_switch_output", *OUTPUT_SW, 8.0, 13.0, 14, 11.0, 17.0)    # 下（OFF）に倒した状態
    paddle("part_switch_preset", *PRESET_SW, 7.0, 12.0, 14, 10.0, 16.0)
    # カーソルスイッチ（左右に倒す）
    cx, cy, _ = at(*CURSOR_SW)
    K.box("part_switch_cursor__frame", 15.0, 10.0, 1.6, at=(cx, cy, 0), bevel=0.6, material=m_black, parent=root)
    g = K.group("part_switch_cursor", at=(cx, cy, 1.6), parent=root)
    K.box("part_switch_cursor__paddle", 12.0, 7.5, 4.0, at=(0, 0, -1.0), bevel=0.8, material=m_black, parent=g)
    for k in range(3):
        K.box(f"part_switch_cursor__rib{k}", 0.6, 6.5, 0.4, at=((k - 1) * 2.6, 0, 3.0), material=K.mat("rib_grey", "#4a4a4a", 0, 0.5), parent=g)

    # 電源スイッチ（押しボタン）
    cx, cy, _ = at(*POWER)
    K.cyl("part_button_power__ring", 7.4, 1.5, at=(cx, cy, 0), material=m_frame, parent=root)
    K.cyl("part_button_power", 5.8, 6.0, at=(cx, cy, 1.5), bevel=1.2, material=m_blue, parent=root)

    # ---- ランプ ----
    for name, (px, py, col, on) in PANEL_LEDS.items():
        cx, cy, _ = at(px, py)
        K.cyl(f"{name}__bezel", 2.8, 1.2, at=(cx, cy, 0), segs=24, material=m_chrome, parent=root)
        m = K.mat(f"led_{name}", col if on else "#56605a", 0.0, 0.25, emit=col if on else None)
        K.cyl(name, 1.9, 2.4, at=(cx, cy, 0.4), segs=24, bevel=0.6, material=m, parent=root)

    # ---- 出力端子 ----
    # 電圧端子（安全端子。LO 黒・HI 赤）
    for k, (px, py) in V_TERM.items():
        cx, cy, _ = at(px, py)
        col = m_red if k == "hi" else m_black
        K.join(f"part_terminal_voltage__{k}", [
            K.cyl(f"vt_{k}_base", 8.2, 2.0, at=(cx, cy, 0), material=col, parent=root),
            K.cyl(f"vt_{k}_body", 6.8, 9.0, at=(cx, cy, 2.0), bevel=0.8, material=col, parent=root),
            K.cyl(f"vt_{k}_hole", 3.4, 9.3, at=(cx, cy, 2.0), segs=24, material=m_dark, parent=root),
            K.cyl(f"vt_{k}_pin", 2.0, 9.4, at=(cx, cy, 2.0), segs=24, material=m_brass, parent=root),
        ])
    # 電流端子（大きいバインディングポスト。全レンジ共通）
    for k, (px, py) in I_TERM.items():
        cx, cy, _ = at(px, py)
        K.join(f"part_terminal_current__{k}", [
            K.cyl(f"it_{k}_base", 11.5, 3.0, at=(cx, cy, 0), material=m_black, parent=root),
            K.cyl(f"it_{k}_stud", 4.0, 6.0, at=(cx, cy, 3.0), material=m_brass, parent=root),
            K.knurled_knob(f"it_{k}_knob", 10.5, 15.5, (cx, cy, 9.0), m_black, parent=root, ridges=16, depth=0.8, top_r=9.0),
        ])

    # ---- 背面 ----
    # 背面の座標：背面図の左上からの mm（背面から見て左＝Blender の +X）
    def R(x, z_from_top, out=0.0):
        return (W / 2 - x, D / 2 + out, FOOT + H - z_from_top)

    K.box("part_rear_plate", W - 30.0, 0.8, H - 18.0, at=(0, D / 2 + 0.2, FOOT + 9.0), material=m_body)
    # 印刷（ラベル）：背面から見た向き。slab の上面を +Y に向ける
    rp = K.group("rear_root", at=(0, D / 2 + 1.0, ZC))
    rp.rotation_euler.x = math.radians(90)
    rp.rotation_euler.z = math.radians(180)
    K.slab_uv("part_rear_plate__label", W - 32.0, H - 20.0, 0.2, at=(0, 0, 0), top_material=m_rear_print,
              side_material=m_body, parent=rp, uv=(16.0 / W, 10.0 / H, 1 - 16.0 / W, 1 - 10.0 / H))
    # ファン（吸気口）2つ
    for i, x in enumerate((93.0, 182.0)):
        X, Y, Z = R(x, 68.0)
        fan = K.cyl(f"part_rear_fan__{i + 1}", 45.0, 2.0, at=(X, Y, Z), axis="Y", segs=8, material=m_grille)
        fan.rotation_euler.y = math.radians(22.5)
    # Ethernet・USB
    X, Y, Z = R(280.0, 25.0)
    K.box("part_rear_ethernet", 14.0, 6.0, 12.0, at=(X, Y, Z - 6.0), bevel=0.5, material=m_chrome)
    X, Y, Z = R(304.0, 25.0)
    K.box("part_rear_usb", 9.0, 6.0, 9.0, at=(X, Y, Z - 4.5), bevel=0.5, material=m_chrome)
    # GP-IB（オプション）
    X, Y, Z = R(255.0, 47.0)
    K.box("part_rear_gpib", 12.0, 7.0, 52.0, at=(X, Y, Z - 26.0), bevel=1.5, material=m_chrome)
    # 同期運転用の BNC（EXT OSC INPUT ×2、OSC OUTPUT ×2）
    for i, x in enumerate((330.0, 348.0, 366.0, 384.0)):
        X, Y, Z = R(x, 25.0)
        nm = "part_rear_bnc_in" if i < 2 else "part_rear_bnc_out"
        K.join(f"{nm}__{i % 2 + 1}", [
            K.cyl(f"bnc{i}_nut", 6.5, 2.0, at=(X, Y, Z), axis="Y", segs=6, material=m_chrome, origin="bottom"),
            K.cyl(f"bnc{i}_body", 4.8, 11.0, at=(X, Y, Z), axis="Y", material=m_chrome, origin="bottom"),
            K.cyl(f"bnc{i}_pin", 1.6, 11.2, at=(X, Y, Z), axis="Y", segs=16, material=m_dark, origin="bottom"),
        ])
    # 電源インレット
    X, Y, Z = R(295.0, 95.0)
    K.join("part_rear_inlet", [
        K.box("in_frame", 36.0, 3.0, 24.0, at=(X, Y, Z - 12.0), bevel=2.0, material=m_black),
        K.box("in_hole", 26.0, 3.4, 15.0, at=(X, Y, Z - 7.5), bevel=3.0, material=m_dark),
    ])

    # ---- 親を外す（見た目はそのまま） ----
    for ob in list(bpy.context.scene.objects):
        if ob.parent in (root, rp):
            mw = ob.matrix_world.copy()
            ob.parent = None
            ob.matrix_world = mw
    bpy.data.objects.remove(root, do_unlink=True)
    bpy.data.objects.remove(rp, do_unlink=True)

    # ---- 接続点（port） ----
    for k, (px, py) in V_TERM.items():
        K.empty(f"port_voltage_{k}", world(at(px, py, 11.0)), (90, 0, 0), size=25)
    for k, (px, py) in I_TERM.items():
        K.empty(f"port_current_{k}", world(at(px, py, 24.5)), (90, 0, 0), size=25)
    X, Y, Z = R(295.0, 87.0, 3.0)
    K.empty("port_ac_input", (X, Y, Z), (-90, 0, 0), size=25)
    X, Y, Z = R(339.0, 25.0, 11.0)
    K.empty("port_sync_in", (X, Y, Z), (-90, 0, 0), size=20)
    X, Y, Z = R(375.0, 25.0, 11.0)
    K.empty("port_sync_out", (X, Y, Z), (-90, 0, 0), size=20)
    K.empty("port_mount", (0, 0, 0), (180, 0, 0), size=40)

    for ob in list(bpy.context.scene.objects):
        if ob.type == "MESH":
            K.shade_smooth_auto(ob)

    K.save_blend(os.path.join(OUT, "2558a.blend"))
    print("保存しました:", os.path.join(OUT, "2558a.blend"))


if __name__ == "__main__":
    build()
