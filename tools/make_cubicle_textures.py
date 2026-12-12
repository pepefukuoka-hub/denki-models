"""
キュービクル・VCB・短絡接地器具のモデルに貼る文字の画像（PNG）を作る。

    python3 tools/make_cubicle_textures.py

- Pillow（PIL）を使う。Blender は使わない（tools/build_cubicle_set.py の前に1回実行する）
- 日本語のフォントは、Linux の IPA ゴシック、macOS のヒラギノの順に探す
- 実在のメーカー名・型番は入れない（練習用モデルのため）
"""
import os

from PIL import Image, ImageDraw, ImageFont

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = [
    "/usr/share/fonts/opentype/ipafont-gothic/ipagp.ttf",
    "/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf",
    "/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc",
    "/System/Library/Fonts/Hiragino Sans GB.ttc",
    "/Library/Fonts/Arial Unicode.ttf",
]


def font(size):
    for f in FONTS:
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    raise SystemExit("日本語のフォントが見つかりません。FONTS にパスを足してください。")


def label(path, w, h, lines, bg, fg="#ffffff", border=None, sizes=None):
    """色地に文字を中央ぞろえで書く。lines は1行ずつの文字、sizes は各行の文字の大きさ（px）"""
    im = Image.new("RGB", (w, h), bg)
    d = ImageDraw.Draw(im)
    if border:
        d.rectangle([3, 3, w - 4, h - 4], outline=border, width=max(2, h // 40))
    sizes = sizes or [int(h * 0.6 / len(lines))] * len(lines)
    total = sum(s * 1.18 for s in sizes)
    y = (h - total) / 2
    for text, s in zip(lines, sizes):
        f = font(s)
        tw = d.textlength(text, font=f)
        d.text(((w - tw) / 2, y), text, font=f, fill=fg)
        y += s * 1.18
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path)
    print("  ", os.path.relpath(path, REPO))


def mccb_tags(path):
    """MCCB の下に貼る回路名の札（7 枚を縦に並べた 1 枚の画像）"""
    names = ["動力 主幹", "動力 1", "動力 2", "電灯 主幹", "電灯 1", "電灯 2", "予備"]
    w, h = 256, 64 * len(names)
    im = Image.new("RGB", (w, h), "#f6f5ef")
    d = ImageDraw.Draw(im)
    for i, n in enumerate(names):
        y0 = i * 64
        d.rectangle([2, y0 + 3, w - 3, y0 + 60], outline="#333333", width=3)
        f = font(36)
        tw = d.textlength(n, font=f)
        d.text(((w - tw) / 2, y0 + 10), n, font=f, fill="#111111")
    im.save(path)
    print("  ", os.path.relpath(path, REPO))


def mccb_rate(path):
    """MCCB の定格表示（上半分＝主幹、下半分＝分岐）"""
    im = Image.new("RGB", (256, 154), "#e9e9e4")
    d = ImageDraw.Draw(im)
    for i, (a, b) in enumerate((("3P 225AF", "200AT  ON▲"), ("3P 50AF", "50AT  ON▲"))):
        y0 = i * 77
        d.text((10, y0 + 4), a, font=font(30), fill="#111111")
        d.text((10, y0 + 40), b, font=font(26), fill="#333333")
    im.save(path)
    print("  ", os.path.relpath(path, REPO))


def dial(path):
    """変圧器のダイヤル温度計の文字盤（白地、目盛り、黒い針と赤い置き針）"""
    import math
    s = 256
    im = Image.new("RGB", (s, s), "#202326")
    d = ImageDraw.Draw(im)
    d.ellipse([10, 10, s - 10, s - 10], fill="#f7f7f2")
    c = s / 2
    for k in range(11):
        a = math.radians(225 - k * 27)
        r0, r1 = (88, 110) if k % 5 == 0 else (98, 110)
        d.line([c + r0 * math.cos(a), c - r0 * math.sin(a), c + r1 * math.cos(a), c - r1 * math.sin(a)], fill="#111111", width=4)
    d.text((c - 30, c + 40), "°C", font=font(30), fill="#111111")
    for ang, col, wd in ((225 - 3.5 * 27, "#111111", 6), (225 - 8 * 27, "#d7261e", 4)):
        a = math.radians(ang)
        d.line([c, c, c + 96 * math.cos(a), c - 96 * math.sin(a)], fill=col, width=wd)
    d.ellipse([c - 10, c - 10, c + 10, c + 10], fill="#111111")
    im.save(path)
    print("  ", os.path.relpath(path, REPO))


def main():
    vcb = os.path.join(REPO, "models", "vcb", "textures")
    label(os.path.join(vcb, "ind_on.png"), 256, 128, ["入"], "#d7261e", sizes=[92])
    label(os.path.join(vcb, "ind_off.png"), 256, 128, ["切"], "#1f9a4b", sizes=[92])
    label(os.path.join(vcb, "spring_charged.png"), 256, 128, ["蓄勢"], "#f4d21f", fg="#111111", sizes=[74])
    label(os.path.join(vcb, "spring_discharged.png"), 256, 128, ["放勢"], "#f2f2ee", fg="#111111", sizes=[74])
    label(os.path.join(vcb, "counter.png"), 256, 96, ["0 1 2 3 4"], "#151515", fg="#f2f2f2", sizes=[60])
    label(os.path.join(vcb, "btn_close.png"), 256, 128, ["入", "CLOSE"], "#2b2f33", sizes=[56, 30])
    label(os.path.join(vcb, "btn_open.png"), 256, 128, ["切", "OPEN"], "#2b2f33", sizes=[56, 30])
    label(os.path.join(vcb, "nameplate.png"), 512, 256,
          ["真空遮断器（練習用）", "定格電圧 7.2kV　定格電流 600A", "定格遮断電流 12.5kA", "操作方式 ばね操作"],
          "#d9dcdf", fg="#1a1a1a", border="#7b8086", sizes=[44, 30, 30, 30])

    cub = os.path.join(REPO, "models", "cubicle", "textures")
    label(os.path.join(cub, "sign_danger.png"), 512, 256, ["高圧危険", "関係者以外立入禁止"], "#ffd200", fg="#111111",
          border="#111111", sizes=[110, 40])
    label(os.path.join(cub, "plate_incoming.png"), 512, 160, ["受電盤"], "#f4f2ea", fg="#111111", border="#555555", sizes=[96])
    label(os.path.join(cub, "plate_transformer.png"), 512, 160, ["変圧器盤"], "#f4f2ea", fg="#111111", border="#555555", sizes=[96])
    for ph, col, fg in (("R", "#d7261e", "#ffffff"), ("S", "#f4f4f4", "#111111"), ("T", "#2a5bd7", "#ffffff")):
        label(os.path.join(cub, f"phase_{ph}.png"), 128, 128, [ph], col, fg=fg, sizes=[96])

    label(os.path.join(cub, "plate_vct.png"), 512, 200, ["計器用変成器（VCT）", "取引用・電力会社所有"], "#d9dcdf", fg="#1a1a1a",
          border="#7b8086", sizes=[48, 34])
    label(os.path.join(cub, "plate_tr3.png"), 512, 220, ["三相変圧器（練習用）", "6600V / 210V", "100kVA　50Hz"], "#d9dcdf",
          fg="#1a1a1a", border="#7b8086", sizes=[44, 36, 36])
    label(os.path.join(cub, "plate_tr1.png"), 512, 220, ["単相変圧器（練習用）", "6600V / 210-105V", "50kVA　50Hz"], "#d9dcdf",
          fg="#1a1a1a", border="#7b8086", sizes=[44, 36, 36])
    label(os.path.join(cub, "plate_lv.png"), 512, 96, ["低圧配電盤　動力　電灯"], "#f4f2ea", fg="#111111", border="#555555", sizes=[48])
    mccb_tags(os.path.join(cub, "mccb_tags.png"))
    mccb_rate(os.path.join(cub, "mccb_rate.png"))
    dial(os.path.join(cub, "dial_thermo.png"))
    label(os.path.join(cub, "plate_earth.png"), 512, 96, ["接地端子　EA　EB　ED"], "#2f9d4f", sizes=[48])

    lbs = os.path.join(REPO, "models", "lbs-pf", "textures")
    label(os.path.join(lbs, "nameplate.png"), 512, 200,
          ["高圧交流負荷開閉器（練習用）", "7.2kV　200A　PF付", "限流ヒューズ G20A"], "#d9dcdf", fg="#1a1a1a",
          border="#7b8086", sizes=[42, 36, 36])
    label(os.path.join(lbs, "pf_label.png"), 256, 256, ["PF", "7.2kV", "G20A"], "#efe8d2", fg="#b0201a", sizes=[80, 44, 44])
    for ph, col, fg in (("R", "#d7261e", "#ffffff"), ("S", "#f4f4f4", "#111111"), ("T", "#2a5bd7", "#ffffff")):
        label(os.path.join(lbs, f"phase_{ph}.png"), 128, 128, [ph], col, fg=fg, sizes=[96])


    # 7.2kV 電動ばね操作・固定形の練習用 VCB（tools/build_vcb_ms.py）
    ms = os.path.join(REPO, "models", "vcb-ms", "textures")
    label(os.path.join(ms, "nameplate.png"), 512, 280,
          ["真空遮断器（練習用モデル）", "電動ばね操作・固定形", "7.2/3.6kV　600A　12.5kA", "投入電流 31.5kA　遮断 3サイクル",
           "接点ギャップ 8mm　ワイプ 3mm"],
          "#e4e6e8", fg="#111111", border="#6b7076", sizes=[40, 30, 32, 28, 28])
    label(os.path.join(ms, "caution.png"), 256, 256, ["注意", "蓄勢ハンドルは", "矢印の範囲で", "操作すること"], "#f6d21c",
          fg="#111111", border="#111111", sizes=[52, 32, 32, 32])
    label(os.path.join(ms, "lbl_close.png"), 192, 96, ["投入"], "#d7261e", sizes=[60])
    label(os.path.join(ms, "lbl_trip.png"), 192, 96, ["引外し"], "#1f9a4b", sizes=[52])
    label(os.path.join(ms, "ind_on.png"), 192, 112, ["入"], "#d7261e", sizes=[86])
    label(os.path.join(ms, "ind_off.png"), 192, 112, ["切"], "#1f9a4b", sizes=[86])
    label(os.path.join(ms, "spr_charged.png"), 192, 112, ["蓄勢"], "#f4d21f", fg="#111111", sizes=[64])
    label(os.path.join(ms, "spr_discharged.png"), 192, 112, ["放勢"], "#f2f2ee", fg="#111111", sizes=[64])
    label(os.path.join(ms, "counter.png"), 256, 96, ["0 0 1 2 3"], "#111111", fg="#f2f2f2", sizes=[60])
    label(os.path.join(ms, "lbl_ind.png"), 256, 64, ["開閉表示"], "#1d1f22", fg="#e8e8e8", sizes=[40])
    label(os.path.join(ms, "lbl_spr.png"), 256, 64, ["ばね状態表示"], "#1d1f22", fg="#e8e8e8", sizes=[38])
    label(os.path.join(ms, "lbl_counter.png"), 256, 64, ["操作回数計"], "#1d1f22", fg="#e8e8e8", sizes=[38])
    label(os.path.join(ms, "lbl_handle.png"), 320, 96, ["蓄勢ハンドル", "↶ 手動蓄勢 ↷"], "#1d1f22", fg="#e8e8e8", sizes=[36, 34])
    label(os.path.join(ms, "lbl_motor.png"), 256, 96, ["蓄勢用電動機", "DC100V"], "#2b2f33", fg="#f0f0f0", sizes=[36, 30])
    label(os.path.join(ms, "lbl_vi.png"), 256, 128, ["真空バルブ", "VI"], "#ece9e0", fg="#333333", sizes=[44, 36])

    tool = os.path.join(REPO, "models", "earth-tool", "textures")
    label(os.path.join(tool, "tag.png"), 256, 128, ["短絡接地中", "通電禁止"], "#e8262a", sizes=[46, 40])


if __name__ == "__main__":
    main()
