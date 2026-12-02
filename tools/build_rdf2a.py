"""
RDF-2A型 GR・DGRリレーテスタ（練習用モデル）を Blender で組み立てる。

    blender --background --python tools/build_rdf2a.py
    blender models/rdf-2a/rdf-2a.blend --background --python tools/export_glb.py

寸法の根拠
- 外形 425(W)×302(D)×171(H)mm（ムサシインテック製品ページ。カタログ p.28 は H175mm・約10kg）
- 前面パネルの配置：取扱説明書 第22版「1.4 各部の名称」（p.8）の図を実測し、425mm に換算
  （図の 1px ≒ 0.465mm）。ずれは ±2mm 程度
- 色・形：製品写真（ケースは明るいグレー、青い帯、黒いローレットつまみ、色リング付きコネクタ）
- メーカーのロゴは入れていない（練習用の非公式モデルのため）。目盛りの段の分け方は推定

座標：パネル図の左上（奥・左）からのミリ (x, y) を、Blender の (X, Y) に直して置く。
正面（取っ手の側）が -Y、パネル面が +Z。
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_kit as K  # noqa: E402

OUT = os.path.join(K.REPO, "models", "rdf-2a")
TEX = os.path.join(OUT, "textures")

W, D = 425.0, 302.0          # 外形
FOOT = 4.0                   # ゴム足
RIM_TOP = 150.0              # ケースのふち（アルミ枠）の上端
PZ = 146.0                   # パネル面の高さ
PANEL = (5.1, 5.1, 420.4, 297.4)  # パネルの範囲（x0, y0, x1, y1）

# 色（製品写真から）
C_PANEL = "#cfd2ca"
C_CASE = "#b5b3a8"
C_BLUE = "#2f56a6"
C_ORANGE = "#e0892b"
C_INK = "#1d1d1d"


def P(x, y, z=PZ):
    """パネル図のミリ座標 → Blender のミリ座標"""
    return (x - W / 2, D / 2 - y, z)


# ---------------------------------------------------------------
# 各部の位置（取扱説明書 1.4 の図から。単位 mm、左上原点）
# ---------------------------------------------------------------
CONN = {   # 名前: (x, y, 外半径, リングの色, ピン数, 種類)
    "voltage": (42.8, 40.7, 21.5, "#d23a2e", 7, "big"),     # ⑦ 電圧出力／総合端子（写真では赤のリング）
    "current": (112.5, 40.7, 21.5, "#2e9c5a", 5, "big"),    # ⑨ 電流出力（緑リング）
    "trip": (180.9, 40.7, 21.5, "#e4b821", 4, "big"),       # ⑪ トリップ入力（黄リング）
    "aux": (245.0, 36.0, 16.0, None, 3, "small"),           # ⑭ 補助電源出力
    "ac_input": (355.7, 36.0, 16.0, None, 3, "small"),      # ① 電源入力
}
FUSES = {"f1": (42.8, 75.4, "F1"), "f2": (111.6, 75.4, "F2"), "f3": (355.7, 76.3, "F3")}
TOGGLES = {  # 名前: (x, y, 奥側の表示, 手前側の表示)
    "contact": (160.0, 75.4),   # ⑫ 接点／電圧
    "check": (200.9, 75.4),     # ⑬ 動作確認（トリップ／接点確認）
    "source": (320.9, 76.3),    # ⑤ 電源切換（商用電源／発電機）
}
METERS = {  # 名前: (x0, y0, x1, y1)
    "voltage": (32.6, 96.7, 146.0, 153.1),    # ㉘
    "current": (155.8, 96.7, 269.2, 153.1),   # ㉙
    "phase": (279.5, 96.7, 392.9, 153.1),     # ㉚
}
KNOBS = {"voltage": (87.0, 244.2), "current": (175.3, 244.2), "phase": (265.0, 244.2)}  # ⑳㉒㉓
KEYS = {  # 名前: (x, y, 一辺)
    "vrange": (42.3, 268.3, 12.5),    # ⑲
    "irange": (131.1, 268.3, 12.5),   # ㉑
    "inertia": (319.5, 268.7, 17.0),  # ⑱
    "set": (345.0, 268.7, 17.0),      # ⑰
}
START = (378.5, 268.7, 11.5)          # ⑯
COUNTER = (312.5, 203.5, 391.5, 246.5)
LCD = (324.0, 210.4, 380.0, 224.8)
CKEYS = {"hz": 330.6, "left": 345.0, "up": 359.0, "mode": 372.5}  # ㉔〜㉗（y=238.2）
VLEDS = [("1000", 234.0), ("500", 239.1), ("250", 244.2), ("25", 249.3)]
ILEDS = [("2.5", 244.2), ("0.5", 249.3)]
ZERO = {"voltage": (89.3, 184.5), "current": (212.0, 184.5), "phase": (335.7, 184.5)}  # ㉛


# ---------------------------------------------------------------
# メーターの目盛り
# ---------------------------------------------------------------
METER_SWING = 47.0   # 針の振れ（中心から左右に何度）
METER_R = 44.0       # 目盛りの半径


def meter_pivot(name):
    x0, y0, x1, y1 = METERS[name]
    return ((x0 + x1) / 2, y1 + 3.0)


def meter_angle(f):
    """0〜1 → 画像上の角度（-90 が真上）"""
    return -90 + (f - 0.5) * 2 * METER_SWING


def draw_meter(c, name):
    x0, y0, x1, y1 = METERS[name]
    cx, cy = meter_pivot(name)
    c.rect(x0, y0, x1 - x0, y1 - y0, fill="#fbfbf7")
    R = METER_R

    def pt(r, f):
        a = math.radians(meter_angle(f))
        return cx + r * math.cos(a), cy + r * math.sin(a)

    a0, a1 = meter_angle(0), meter_angle(1)
    # ミラー（読み取りの視差をなくす鏡の帯）
    c.arc(cx, cy, R - 4.6, a0, a1, stroke="#b9c0c6", lw=0.9)
    c.arc(cx, cy, R, a0, a1, stroke=C_INK, lw=0.28)

    def scale(rows):
        # rows: [(目盛りの最大, 主目盛りの数, 細目盛りの分割, 数字の半径, 書式, 表示)]
        for full, major, minor, r_txt, fmt, label in rows:
            n = major * minor
            for i in range(n + 1):
                f = i / n
                big = i % minor == 0
                mid = (minor % 2 == 0) and (i % (minor // 2) == 0)
                L = 3.2 if big else (2.2 if mid else 1.4)
                xa, ya = pt(R, f)
                xb, yb = pt(R + L, f)
                if r_txt > R:
                    c.line(xa, ya, xb, yb, stroke=C_INK, lw=0.22 if big else 0.15)
                if big:
                    tx, ty = pt(r_txt, f)
                    c.text(tx, ty, 2.3 if r_txt > R else 2.0, fmt(full * i / n), color=C_INK, w=3)
            if label:
                tx, ty = pt(r_txt, 1.0)
                c.text(tx + 4.2, ty, 1.7, label, color="#444", w=3, align="l")

    if name == "voltage":
        scale([(25, 5, 10, R + 6.0, lambda v: f"{v:g}", "25V/250V"),
               (100, 5, 1, R - 9.0, lambda v: f"{v:g}", "500V/1000V")])
        c.text(cx, y1 - 13, 7.5, "V", w=3)
        c.text(cx, y1 - 6.5, 1.8, "AC  CLASS 1.0", color="#555", w=3)
    elif name == "current":
        scale([(0.5, 5, 10, R + 6.0, lambda v: f"{v:g}", "0.5A"),
               (2.5, 5, 1, R - 9.0, lambda v: f"{v:g}", "2.5A")])
        c.text(cx, y1 - 13, 7.5, "A", w=3)
        c.text(cx, y1 - 6.5, 1.8, "AC  CLASS 1.0", color="#555", w=3)
    else:
        # 位相計：左＝進み（LEAD）190°、中央 0°、右＝遅れ（LAG）190°
        n = 38
        for i in range(n + 1):
            f = i / n
            deg = abs(-190 + 10 * i)
            big = deg % 30 == 0 or deg == 190
            xa, ya = pt(R, f)
            xb, yb = pt(R + (3.2 if big else 1.6), f)
            c.line(xa, ya, xb, yb, stroke=C_INK, lw=0.22 if big else 0.15)
            if deg in (0, 30, 60, 90, 120, 150, 180) and big:
                tx, ty = pt(R + 6.0, f)
                c.text(tx, ty, 2.2, str(deg), w=3)
        xa, ya = pt(R + 3.5, 0.5)
        c.line(cx, cy - R + 8, xa, ya, stroke="#c0302b", lw=0.3)
        c.text(cx - 34, y1 - 9, 2.3, "LEAD", w=6)
        c.text(cx + 34, y1 - 9, 2.3, "LAG", w=6)
        c.text(cx, y1 - 13, 7.0, "φ", w=3)
        c.text(cx, y1 - 6.5, 1.8, "±190°  ±3°", color="#555", w=3)


# ---------------------------------------------------------------
# パネル印刷
# ---------------------------------------------------------------

def draw_panel():
    c = K.Canvas(W, D, 2048, bg=C_CASE)
    x0, y0, x1, y1 = PANEL
    c.rect(x0, y0, x1 - x0, y1 - y0, fill=C_PANEL)
    c.rect(x0 + 1.5, y0 + 1.5, x1 - x0 - 3, y1 - y0 - 3, stroke="#9fa39c", lw=0.35)

    # --- 上段：コネクタまわりの表示 ---
    lab = dict(w=6, color=C_INK)
    c.text(42.8, 12.2, 2.4, "⚠HV 電圧出力／総合端子", **lab)
    c.text(42.8, 15.6, 1.7, "VOLTAGE / TOTAL.T", w=3)
    c.text(112.5, 12.2, 2.4, "電流出力", **lab)
    c.text(112.5, 15.6, 1.7, "CURRENT", w=3)
    c.text(180.9, 12.2, 2.4, "トリップ入力", **lab)
    c.text(180.9, 15.6, 1.7, "TRIP.T", w=3)
    c.text(245.0, 12.2, 2.4, "補助電源", **lab)
    c.text(245.0, 15.6, 1.7, "AUX.POWER", w=3)
    c.text(355.7, 12.2, 2.4, "電源入力", **lab)
    c.text(355.7, 15.6, 1.7, "AC  INPUT", w=3)
    c.text(391.5, 12.2, 2.4, "電源", **lab)
    c.text(391.5, 15.6, 1.7, "POWER", w=3)
    c.text(391.5, 32.0, 2.6, "ON", w=6)
    c.text(391.5, 75.0, 2.6, "OFF", w=6)
    # 接地の注意ラベル（黄色）
    c.rect(274.0, 17.5, 57.0, 18.0, fill="#f3d23c", stroke="#222", lw=0.3, r=1.2)
    c.text(292.0, 23.0, 2.6, "⚠ 注意", w=6)
    c.text(292.0, 29.5, 2.0, "必ず接地して下さい", w=6)
    c.circle(320.9, 23.1, 7.5, fill="#e8e8e2", stroke="#222", lw=0.25)
    c.text(320.9, 33.2, 1.8, "⏚", w=6)
    # 極性確認
    c.text(320.9, 54.5, 2.2, "極性確認", **lab)
    c.text(320.9, 57.6, 1.6, "POLARITY", w=3)
    # 電源切換
    c.text(320.9, 64.5, 2.2, "商用電源", **lab)
    c.text(320.9, 67.6, 1.5, "POWER SOURCE", w=3)
    c.text(302.0, 74.2, 2.2, "電源切換", **lab)
    c.text(302.0, 77.2, 1.4, "POWER", w=3)
    c.text(302.0, 79.4, 1.4, "CHANGEOVER", w=3)
    c.text(320.9, 85.0, 2.2, "発電機", **lab)
    c.text(320.9, 88.0, 1.5, "GENERATOR", w=3)
    # 接点／電圧、動作確認
    c.text(160.0, 63.0, 2.2, "接点", **lab)
    c.text(160.0, 66.0, 1.5, "CONTACT", w=3)
    c.text(144.0, 73.6, 2.0, "a/b接点", **lab)
    c.text(144.0, 76.6, 2.0, "自動検出", **lab)
    c.text(160.0, 85.0, 2.2, "電圧", **lab)
    c.text(160.0, 88.0, 1.5, "VOLTAGE", w=3)
    c.text(200.9, 63.0, 2.2, "トリップ", **lab)
    c.text(200.9, 66.0, 1.5, "TRIP", w=3)
    c.text(200.9, 85.0, 2.2, "接点確認", **lab)
    c.text(200.9, 88.0, 1.5, "C.CHECK", w=3)
    c.text(245.0, 64.5, 2.6, "5A", w=6)
    for k, (x, y, name) in FUSES.items():
        c.text(x, y + 11.5, 2.4, name, w=6)

    # --- メーター ---
    for name in METERS:
        draw_meter(c, name)

    # --- 青い帯と型名 ---
    c.rect(x0, 160.0, x1 - x0, 10.5, fill=C_BLUE)
    c.poly([(x0, 170.5), (216.0, 170.5), (177.0, 212.0), (x0, 212.0)], fill=C_BLUE)
    c.poly([(216.0, 170.5), (x1, 170.5), (x1, 171.5), (216.9, 171.5), (178.0, 213.0), (177.0, 212.0)], fill=C_ORANGE)
    c.text(24.0, 200.5, 15.0, "2251", color="#ffffff", w=6, align="l")
    c.line(70.5, 191.0, 70.5, 209.0, stroke="#ffffff", lw=0.6)
    c.text(73.0, 196.3, 4.4, "GR・DGRリレーテスタ", color="#ffffff", w=6, align="l")
    c.text(73.0, 205.0, 6.6, "RDF-2A", color="#ffffff", w=6, align="l")
    c.text(16.0, 178.5, 2.2, "練習用モデル（メーカー非公式）", color="#cfdcff", w=3, align="l")

    # --- 下段：つまみまわり ---
    for name, (x, y) in KNOBS.items():
        if name != "phase":
            # 0 の位置と回す向きの矢印
            a0 = 120               # つまみの回転範囲 300°（左下 0 → 時計回り → 右下 最大）。画像の角度は y 下向き
            c.arc(x, y, 25.5, a0, a0 + 300, stroke="#555", lw=0.3)
            ax, ay = x + 25.5 * math.cos(math.radians(a0 + 300)), y + 25.5 * math.sin(math.radians(a0 + 300))
            c.poly([(ax, ay), (ax - 1.0, ay - 2.4), (ax + 1.8, ay - 1.1)], fill="#555")
            zx, zy = x + 28.5 * math.cos(math.radians(a0)), y + 28.5 * math.sin(math.radians(a0))
            c.text(zx, zy, 2.6, "0", w=6)
        else:
            c.arc(x, y, 25.5, -90 - 150, -90 + 150, stroke="#555", lw=0.3)
            c.line(x, y - 23.5, x, y - 28.5, stroke=C_INK, lw=0.4)
            c.text(x - 30.5, y - 9.5, 2.2, "進み", **lab)
            c.text(x - 30.5, y - 6.5, 1.6, "LEAD", w=3)
            c.text(x + 30.5, y - 9.5, 2.2, "遅れ", **lab)
            c.text(x + 30.5, y - 6.5, 1.6, "LAG", w=3)
    c.text(87.0, 280.5, 2.2, "電圧設定", **lab)
    c.text(87.0, 283.6, 1.6, "VOLTAGE", w=3)
    c.text(175.3, 280.5, 2.2, "電流設定", **lab)
    c.text(175.3, 283.6, 1.6, "CURRENT", w=3)
    c.text(265.0, 280.5, 2.2, "位相設定", **lab)
    c.text(265.0, 283.6, 1.6, "PHASE", w=3)
    for v, y in VLEDS:
        c.text(46.0, y, 2.0, f"{v}V", w=6, align="l")
    for v, y in ILEDS:
        c.text(135.0, y, 2.0, f"{v}A", w=6, align="l")
    c.text(42.3, 280.5, 2.2, "電圧レンジ", **lab)
    c.text(42.3, 283.6, 1.6, "V-RANGE", w=3)
    c.text(131.1, 280.5, 2.2, "電流レンジ", **lab)
    c.text(131.1, 283.6, 1.6, "A-RANGE", w=3)
    c.text(319.5, 283.0, 2.2, "☼慣性", **lab)
    c.text(319.5, 286.0, 1.6, "INERTIA", w=3)
    c.text(345.0, 283.0, 2.2, "☼設定", **lab)
    c.text(345.0, 286.0, 1.6, "SET", w=3)
    c.text(378.5, 284.0, 2.6, "☼START／STOP", w=6)

    # カウンタの枠と、キーの表示
    cx0, cy0, cx1, cy1 = COUNTER
    c.rect(cx0, cy0, cx1 - cx0, cy1 - cy0, fill="#3d5fb0", r=1.0)
    c.text(330.6, 231.0, 1.9, "Hz", color="#fff", w=6)
    c.text(345.0, 231.0, 1.9, "▲／◀", color="#fff", w=6)
    c.text(359.0, 231.0, 1.6, "INERTIA▲", color="#fff", w=6)
    c.text(372.5, 231.0, 1.9, "MODE", color="#fff", w=6)
    return c.save(os.path.join(TEX, "panel.png"))


# ---------------------------------------------------------------
# 立体
# ---------------------------------------------------------------

def build():
    keep = K.arg_flag("--keep-textures")
    K.reset_scene()
    png = os.path.join(TEX, "panel.png")
    if not (keep and os.path.exists(png)):
        draw_panel()

    m_case = K.mat("case_paint", C_CASE, 0.0, 0.55)
    m_alu = K.mat("aluminium", "#c9ccd0", 0.9, 0.32)
    m_chrome = K.mat("chrome", "#e4e6e8", 1.0, 0.15)
    m_black = K.mat("black_resin", "#151515", 0.0, 0.45)
    m_rubber = K.mat("rubber", "#1b1b1b", 0.0, 0.85)
    m_white = K.mat("key_white", "#ecebe6", 0.0, 0.4)
    m_print = K.mat("panel_print", C_PANEL, 0.0, 0.5, image=png)
    m_glass = K.mat("meter_cover", "#ffffff", 0.0, 0.02, alpha=0.05)
    m_needle = K.mat("needle", "#141414", 0.0, 0.5)
    m_lcd = K.mat("lcd", "#a9b79a", 0.0, 0.3)
    m_led = K.mat("led_red", "#7a1610", 0.0, 0.3)
    m_lamp = K.mat("lamp_amber", "#b36a12", 0.0, 0.25)
    m_insert = K.mat("connector_insert", "#2a2a2a", 0.0, 0.6)
    m_pin = K.mat("pin_brass", "#c9a54b", 1.0, 0.3)

    # ---- ケース ----
    body = K.box("part_case", W - 2, D - 2, RIM_TOP - 6 - FOOT, at=(0, 0, FOOT), bevel=8, segs=4,
                 material=m_case, vertical_bevel_only=True)
    rim = K.frame("part_case__rim", W, D, 7.0, 5.0, at=(0, 0, RIM_TOP - 7), bevel=9, material=m_alu)
    bottom_band = K.box("part_case__band", W, D, 6.0, at=(0, 0, FOOT), bevel=9, segs=4, material=m_alu,
                        vertical_bevel_only=True)
    feet = [K.cyl(f"part_case__foot{i}", 9, FOOT, at=(sx * (W / 2 - 30), sy * (D / 2 - 30), 0), material=m_rubber)
            for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1)))]
    K.join("part_case", [body, rim, bottom_band] + feet)

    # パネル（印刷つき）。ケースのふちより 4mm 下
    x0, y0, x1, y1 = PANEL
    pw, pd = x1 - x0, y1 - y0
    pcx, pcy, _ = P((x0 + x1) / 2, (y0 + y1) / 2)
    K.slab_uv("part_panel", pw, pd, 3.0, at=(pcx, pcy, PZ - 3.0), top_material=m_print, side_material=m_case,
              uv=(x0 / W, 1 - y1 / D, x1 / W, 1 - y0 / D))

    # ---- コネクタ ----
    for name, (x, y, r, ring, pins, kind) in CONN.items():
        X, Y, Z = P(x, y)
        parts = []
        if ring:
            parts.append(K.cyl(f"c_{name}_ring", r, 1.6, at=(X, Y, Z), material=K.mat(f"ring_{name}", ring, 0.0, 0.4)))
        flange = r * (0.80 if kind == "big" else 1.0)
        parts.append(K.box(f"c_{name}_flange", flange * 1.9, flange * 1.9, 1.5, at=(X, Y, Z + (1.6 if ring else 0)),
                           bevel=flange * 0.5, segs=4, material=m_chrome, vertical_bevel_only=True))
        body_r = flange * 0.70
        parts.append(K.cyl(f"c_{name}_shell", body_r, 9.0, at=(X, Y, Z + 2.5), material=m_chrome, bevel=0.6))
        parts.append(K.cyl(f"c_{name}_insert", body_r * 0.78, 9.4, at=(X, Y, Z + 2.5), material=m_insert))
        for i in range(pins):
            a = 2 * math.pi * i / max(pins - (1 if pins >= 6 else 0), 1)
            rr = body_r * 0.42 if not (pins >= 6 and i == pins - 1) else 0
            parts.append(K.cyl(f"c_{name}_pin{i}", 1.0, 1.0, at=(X + rr * math.cos(a), Y + rr * math.sin(a), Z + 11.8),
                               segs=12, material=m_pin))
        # 取付ねじ
        for sy in range(3):
            a = math.radians(90 + 120 * sy)
            parts.append(K.cyl(f"c_{name}_screw{sy}", 1.4, 0.8, at=(X + flange * 0.78 * math.cos(a), Y + flange * 0.78 * math.sin(a), Z + 3.0 if ring else Z + 1.4),
                               segs=12, material=m_chrome))
        K.join(f"part_connector_{name}", parts)

    # ---- ヒューズ ----
    for k, (x, y, _) in FUSES.items():
        X, Y, Z = P(x, y)
        ring = K.cyl(f"fz_{k}_ring", 7.8, 2.0, at=(X, Y, Z), material=m_chrome)
        cap = K.knurled_knob(f"fz_{k}_cap", 6.2, 9.0, (X, Y, Z + 2.0), m_black, ridges=18, depth=0.5)
        K.join(f"part_fuse__{k}", [ring, cap])

    # ---- トグルスイッチ（親 Empty を軸にして傾ける） ----
    for name, (x, y) in TOGGLES.items():
        X, Y, Z = P(x, y)
        pivot = K.group(f"part_switch_{name}", at=(X, Y, Z + 5.0))
        nut = K.cyl(f"part_switch_{name}__nut", 4.6, 3.0, at=(0, 0, -5.0), segs=6, material=m_chrome, parent=pivot)
        bush = K.cyl(f"part_switch_{name}__bushing", 3.0, 2.0, at=(0, 0, -2.0), material=m_chrome, parent=pivot)
        lever = K.cyl(f"part_switch_{name}__lever", 1.6, 13.0, at=(0, 0, 0), r2=1.1, material=m_chrome, parent=pivot)
        tip = K.cyl(f"part_switch_{name}__tip", 2.0, 2.0, at=(0, 0, 12.5), material=m_chrome, parent=pivot)
        pivot.rotation_euler.x = math.radians(-22)   # 奥側（a）に倒した状態

    # パネルの止めねじ（図 1.4 の ⊕）
    X, Y, Z = P(401.8, 195.6)
    K.cyl("part_panel__screw", 2.6, 0.8, at=(X, Y, Z), segs=16, material=m_chrome)
    # ---- 補助電源出力のブレーカー（5A） ----
    X, Y, Z = P(245.0, 76.3)
    K.box("part_breaker_aux__frame", 17.0, 17.0, 2.5, at=(X, Y, Z), bevel=0.8, material=m_black)
    brk = K.group("part_breaker_aux", at=(X, Y, Z + 2.5))   # レバーは X 軸まわりに倒す（奥＝ON）
    K.box("part_breaker_aux__lever", 8.0, 11.0, 5.0, at=(0, 0, -1.0), bevel=1.0, material=m_white, parent=brk)
    brk.rotation_euler.x = math.radians(10)   # OFF（手前に倒れた状態）
    # ---- 接地端子 ----
    X, Y, Z = P(320.9, 23.1)
    K.join("part_earth_terminal", [
        K.cyl("et_base", 5.0, 3.0, at=(X, Y, Z), material=m_pin),
        K.knurled_knob("et_knob", 4.3, 7.0, (X, Y, Z + 3.0), m_pin, ridges=14, depth=0.4),
    ])
    # ---- 極性確認ランプ ----
    X, Y, Z = P(320.9, 47.6)
    K.cyl("part_lamp_polarity__bezel", 5.2, 2.0, at=(X, Y, Z), material=m_chrome)
    K.cyl("part_lamp_polarity", 3.6, 3.6, at=(X, Y, Z + 1.0), material=m_lamp, bevel=1.0)
    # ---- 電源スイッチ（ロッカー） ----
    X, Y, Z = P(391.5, 53.2)
    K.box("part_switch_power__frame", 21.5, 32.4, 3.0, at=(X, Y, Z), bevel=1.0, material=m_black)
    rocker = K.group("part_switch_power", at=(X, Y, Z + 3.0))
    K.box("part_switch_power__rocker", 16.0, 27.0, 4.0, at=(0, 0, -1.5), bevel=1.2, material=m_black, parent=rocker)
    K.box("part_switch_power__mark_on", 1.2, 6.0, 0.3, at=(0, 7.0, 2.5), material=m_white, parent=rocker)    # 「－」（ON）
    K.cyl("part_switch_power__mark_off", 2.4, 0.3, at=(0, -7.0, 2.5), segs=20, material=m_white, parent=rocker)  # 「○」（OFF）
    rocker.rotation_euler.x = math.radians(-8)   # OFF（手前側を押し込んだ状態）

    # ---- メーター（枠・カバー・針） ----
    for name, (mx0, my0, mx1, my1) in METERS.items():
        X, Y, Z = P((mx0 + mx1) / 2, (my0 + my1) / 2)
        w, d = mx1 - mx0, my1 - my0
        frame = []
        t = 1.8
        frame.append(K.box(f"mf_{name}_t", w + 2 * t, t, 3.5, at=(X, Y + d / 2 + t / 2, Z), material=m_black))
        tb = 9.0   # 下の枠は太く（針の回転中心を隠す）
        frame.append(K.box(f"mf_{name}_b", w + 2 * t, tb, 3.5, at=(X, Y - d / 2 - tb / 2, Z), material=m_black))
        frame.append(K.box(f"mf_{name}_l", t, d, 3.5, at=(X - w / 2 - t / 2, Y, Z), material=m_black))
        frame.append(K.box(f"mf_{name}_r", t, d, 3.5, at=(X + w / 2 + t / 2, Y, Z), material=m_black))
        K.join(f"part_meter_{name}", frame)
        K.box(f"part_meter_{name}__cover", w, d, 0.8, at=(X, Y, Z + 2.7), material=m_glass)
        # 針：原点が回転の中心（Blender の Z 軸まわりに回す）。0 のときの向きで置く
        px, py = meter_pivot(name)
        PX, PY, _ = P(px, py)
        needle = K.group(f"part_meter_{name}__needle", at=(PX, PY, Z + 1.6))
        f0 = 0.5 if name == "phase" else 0.0
        ang = math.radians(-(meter_angle(f0) + 90))   # 画像の角度 → Blender の Z 回転（反時計回りが正）
        needle.rotation_euler.z = ang
        K.box(f"part_meter_{name}__needle_body", 0.45, METER_R + 0.5, 0.3, at=(0, (METER_R + 0.5) / 2 + 3.5, 0),
              material=m_needle, parent=needle)
        K.box(f"part_meter_{name}__needle_tail", 1.2, 4.0, 0.3, at=(0, 1.5, 0), material=m_needle, parent=needle)
        # 零位調整ねじ
        zx, zy = ZERO[name]
        ZX, ZY, _ = P(zx, zy)
        K.join(f"part_zero_adjust__{name}", [
            K.cyl(f"za_{name}", 3.0, 1.2, at=(ZX, ZY, Z), material=m_black),
            K.box(f"za_{name}_slot", 4.4, 0.7, 0.4, at=(ZX, ZY, Z + 1.0), material=m_chrome),
        ])

    # ---- カウンタ（表示器とキー） ----
    cx0, cy0, cx1, cy1 = COUNTER
    X, Y, Z = P((cx0 + cx1) / 2, (cy0 + cy1) / 2)
    K.slab_uv("part_counter", cx1 - cx0, cy1 - cy0, 1.2, at=(X, Y, Z), top_material=m_print,
              side_material=K.mat("counter_bezel", "#3d5fb0", 0.0, 0.45), uv=(cx0 / W, 1 - cy1 / D, cx1 / W, 1 - cy0 / D))
    lx0, ly0, lx1, ly1 = LCD
    X, Y, _ = P((lx0 + lx1) / 2, (ly0 + ly1) / 2)
    K.box("part_counter__lcd_frame", lx1 - lx0 + 3, ly1 - ly0 + 3, 1.8, at=(X, Y, Z), material=m_black)
    K.box("part_counter__lcd", lx1 - lx0, ly1 - ly0, 0.4, at=(X, Y, Z + 1.8), material=m_lcd)
    for k, x in CKEYS.items():
        X, Y, _ = P(x, 238.2)
        K.box(f"part_key_{k}", 8.0, 8.0, 3.2, at=(X, Y, Z + 1.2), bevel=1.0, material=m_white)

    # ---- レンジキー・慣性キー・設定キー（光るキー） ----
    for k, (x, y, s) in KEYS.items():
        X, Y, Z = P(x, y)
        K.box(f"part_key_{k}__bezel", s + 3, s + 3, 2.0, at=(X, Y, Z), bevel=0.6, material=m_black)
        K.box(f"part_key_{k}", s, s, 5.0, at=(X, Y, Z), bevel=1.0, material=K.mat(f"key_{k}", "#e9e8e2", 0.0, 0.35))
    X, Y, Z = P(START[0], START[1])
    K.cyl("part_key_start__ring", START[2] + 2.0, 2.5, at=(X, Y, Z), material=m_chrome)
    K.cyl("part_key_start", START[2], 6.0, at=(X, Y, Z), bevel=1.5, material=K.mat("key_start", "#efeee9", 0.0, 0.3))

    # レンジ表示 LED
    for v, y in VLEDS:
        X, Y, Z = P(41.9, y)
        K.cyl(f"part_led_vrange__{v}", 1.6, 1.6, at=(X, Y, Z), segs=16, material=K.mat(f"led_v{v}", "#7a1610", 0, 0.3))
    for v, y in ILEDS:
        X, Y, Z = P(131.1, y)
        K.cyl(f"part_led_irange__{v.replace('.', '')}", 1.6, 1.6, at=(X, Y, Z), segs=16,
              material=K.mat(f"led_i{v}", "#7a1610", 0, 0.3))

    # ---- つまみ（原点が回転の中心。指標は 0 の位置 = 左下 150°） ----
    for name, (x, y) in KNOBS.items():
        X, Y, Z = P(x, y)
        g = K.group(f"part_knob_{name}", at=(X, Y, Z))
        K.knurled_knob(f"part_knob_{name}__skirt", 21.0, 5.0, (0, 0, 0), m_black, parent=g, ridges=36, depth=0.6, top_r=19.5)
        K.knurled_knob(f"part_knob_{name}__cap", 16.5, 12.0, (0, 0, 5.0), m_black, parent=g, ridges=14, depth=1.6, top_r=15.0)
        K.box(f"part_knob_{name}__index", 1.4, 9.0, 0.6, at=(0, 9.5, 17.0), material=m_white, parent=g)
        K.box(f"part_knob_{name}__line", 0.9, 4.0, 0.5, at=(0, 19.0, 5.0), material=m_white, parent=g)
        if name != "phase":
            g.rotation_euler.z = math.radians(150)   # 0（左下）

    # ---- 取っ手・留め金・ちょうつがい ----
    Yf = -D / 2
    h_z = 98.0
    grip = K.cyl("hd_grip", 9.0, 80.0, at=(7.0, Yf - 22.0, h_z), axis="X", material=m_rubber, origin="center")
    brk = [K.box(f"hd_brk{s}", 12.0, 24.0, 18.0, at=(7.0 + s * 46.0, Yf - 10.0, h_z - 9.0), bevel=3.0, material=m_chrome)
           for s in (-1, 1)]
    K.join("part_handle", [grip] + brk)
    for i, x in enumerate((-101.0, 120.0)):
        K.join(f"part_latch__{i + 1}", [
            K.box(f"lt{i}_base", 26.0, 4.0, 22.0, at=(x, Yf - 2.0, RIM_TOP - 30.0), bevel=1.5, material=m_chrome),
            K.box(f"lt{i}_lever", 18.0, 5.0, 14.0, at=(x, Yf - 5.0, RIM_TOP - 26.0), bevel=2.0, material=m_chrome),
        ])
    for i, x in enumerate((-106.0, 114.0)):
        K.join(f"part_hinge__{i + 1}", [
            K.box(f"hg{i}_leaf", 50.0, 3.0, 20.0, at=(x, D / 2 + 1.5, RIM_TOP - 20.0), material=m_chrome),
            K.cyl(f"hg{i}_pin", 3.5, 50.0, at=(x, D / 2 + 4.0, RIM_TOP + 1.0), axis="X", material=m_chrome, origin="center"),
        ])

    # ---- 接続点（port） ----
    for name, (x, y, r, *_rest) in CONN.items():
        X, Y, Z = P(x, y)
        K.empty(f"port_{name}", (X, Y, Z + 12.0), (0, 0, 0), size=25)
    X, Y, Z = P(320.9, 23.1)
    K.empty("port_ground", (X, Y, Z + 10.0), (0, 0, 0), size=20)
    K.empty("port_mount", (0, 0, 0), (180, 0, 0), size=40)

    for ob in bpy_objects():
        if ob.type == "MESH":
            K.shade_smooth_auto(ob)

    K.save_blend(os.path.join(OUT, "rdf-2a.blend"))
    print("保存しました:", os.path.join(OUT, "rdf-2a.blend"))


def bpy_objects():
    import bpy
    return list(bpy.context.scene.objects)


if __name__ == "__main__":
    build()
