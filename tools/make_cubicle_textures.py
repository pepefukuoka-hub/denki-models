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
    label(os.path.join(cub, "plate_earth.png"), 512, 96, ["接地端子　EA　EB　ED"], "#2f9d4f", sizes=[48])

    lbs = os.path.join(REPO, "models", "lbs-pf", "textures")
    label(os.path.join(lbs, "nameplate.png"), 512, 200,
          ["高圧交流負荷開閉器（練習用）", "7.2kV　200A　PF付", "限流ヒューズ G20A"], "#d9dcdf", fg="#1a1a1a",
          border="#7b8086", sizes=[42, 36, 36])
    label(os.path.join(lbs, "pf_label.png"), 256, 256, ["PF", "7.2kV", "G20A"], "#efe8d2", fg="#b0201a", sizes=[80, 44, 44])
    for ph, col, fg in (("R", "#d7261e", "#ffffff"), ("S", "#f4f4f4", "#111111"), ("T", "#2a5bd7", "#ffffff")):
        label(os.path.join(lbs, f"phase_{ph}.png"), 128, 128, [ph], col, fg=fg, sizes=[96])

    tool = os.path.join(REPO, "models", "earth-tool", "textures")
    label(os.path.join(tool, "tag.png"), 256, 128, ["短絡接地中", "通電禁止"], "#e8262a", sizes=[46, 40])


if __name__ == "__main__":
    main()
