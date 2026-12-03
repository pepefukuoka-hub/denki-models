"""
練習モードの写真の「タップする場所」（photos/*.json）を、1つの JS ファイルにまとめる。
ファイルを直接開いたとき（file://）は JSON を読めないので、<script> で読める形にする。

    python3 tools/make_lesson_spots.py
"""
import json
import pathlib

d = pathlib.Path(__file__).resolve().parent.parent / "simulators" / "rdf-2a" / "photos"
data = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(d.glob("*.json"))}
out = d / "spots.js"
out.write_text("// tools/make_lesson_spots.py で作ったファイル（手で直さない）\nwindow.LESSON_PHOTOS = "
               + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print("書き出しました:", out, "写真", len(data), "枚")
