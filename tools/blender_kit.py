"""
Blender で機器モデルをスクリプトから組み立てるための、共通の道具。

tools/build_rdf2a.py、tools/build_dgcl_r3.py から使います。
寸法はミリで受け取り、Blender にはメートル（1単位＝1m）で置きます。

- 座標の約束（docs/modeling-rules.md と同じ）：原点は底面中央、正面は -Y、上は +Z
- パネルの印刷（文字・目盛り）は Canvas に描いて、tools/draw2d.swift で PNG にします（macOS）
"""
import json
import math
import os
import subprocess
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

TOOLS = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(TOOLS)

MM = 0.001


# ---------------------------------------------------------------
# シーン
# ---------------------------------------------------------------

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    us = bpy.context.scene.unit_settings
    us.system = "METRIC"
    us.scale_length = 1.0
    us.length_unit = "MILLIMETERS"


def save_blend(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)


# ---------------------------------------------------------------
# マテリアル（プリンシプルBSDFの基本色・メタリック・粗さだけ）
# ---------------------------------------------------------------

def hex_rgb(h):
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(ch * 2 for ch in h)
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    # 色の値は sRGB で書くので、Blender の内部（リニア）に直す
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


_MATS = {}


def mat(name, color="#808080", metal=0.0, rough=0.5, alpha=1.0, emit=None, image=None):
    """同じ名前なら使い回す"""
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*hex_rgb(color), 1.0)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    if image:
        img = bpy.data.images.load(image, check_existing=True)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.interpolation = "Linear"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*hex_rgb(emit), 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
        m.surface_render_method = "BLENDED"
    _MATS[name] = m
    return m


# ---------------------------------------------------------------
# 形
# ---------------------------------------------------------------

def _obj_from_bm(name, bm, material=None, parent=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if material is not None:
        if isinstance(material, (list, tuple)):
            for m in material:
                me.materials.append(m)
        else:
            me.materials.append(material)
    if parent is not None:
        ob.parent = parent
    return ob


def _bevel(bm, width, segments=2, only_vertical=False):
    if width <= 0:
        return
    edges = bm.edges[:]
    if only_vertical:
        edges = [e for e in edges if abs((e.verts[0].co - e.verts[1].co).normalized().z) > 0.99]
    bmesh.ops.bevel(bm, geom=edges, offset=width, segments=segments, affect="EDGES",
                    profile=0.5, clamp_overlap=True)


def box(name, w, d, h, at=(0, 0, 0), bevel=0.0, segs=2, material=None, parent=None, origin="bottom",
        vertical_bevel_only=False):
    """w×d×h（ミリ）の箱。at はミリで、origin='bottom' なら底面中央、'center' なら中心"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sz = Vector((w * MM, d * MM, h * MM))
    for v in bm.verts:
        v.co = Vector((v.co.x * sz.x, v.co.y * sz.y, v.co.z * sz.z))
        if origin == "bottom":
            v.co.z += sz.z / 2
    _bevel(bm, bevel * MM, segs, vertical_bevel_only)
    ob = _obj_from_bm(name, bm, material, parent)
    ob.location = Vector(at) * MM
    return ob


def frame(name, w, d, h, t, at=(0, 0, 0), bevel=0.0, material=None, parent=None):
    """外形 w×d、幅 t の枠（中が空いた箱）。角は縦方向だけ丸める"""
    outer = box(name, w, d, h, at=at, bevel=bevel, segs=4, material=material, parent=parent,
                vertical_bevel_only=True)
    inner = box(name + "_cut", w - 2 * t, d - 2 * t, h + 2, at=(at[0], at[1], at[2] - 1),
                bevel=max(bevel - t, 0.5), segs=4, vertical_bevel_only=True)
    mod = outer.modifiers.new("cut", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = inner
    mod.solver = "EXACT"
    bpy.context.view_layer.objects.active = outer
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(inner, do_unlink=True)
    return outer


def cyl(name, r, h, at=(0, 0, 0), segs=48, bevel=0.0, material=None, parent=None, axis="Z", r2=None,
        origin="bottom"):
    """半径 r、高さ h（ミリ）の円柱。r2 を渡すと円すい台。軸は Z（上向き）が基本"""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r * MM, radius2=(r if r2 is None else r2) * MM, depth=h * MM)
    if origin == "bottom":
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, h * MM / 2))
    if bevel > 0:
        rim = [e for e in bm.edges if len(e.link_faces) == 2 and
               abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
        bmesh.ops.bevel(bm, geom=rim, offset=bevel * MM, segments=2, affect="EDGES", clamp_overlap=True)
    rot = {"Z": Matrix.Identity(3),
           "X": Matrix.Rotation(math.radians(90), 3, "Y"),
           "Y": Matrix.Rotation(math.radians(-90), 3, "X")}[axis]
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot)
    ob = _obj_from_bm(name, bm, material, parent)
    ob.location = Vector(at) * MM
    return ob


def knurled_knob(name, r, h, at, material, parent=None, ridges=24, depth=1.0, top_r=None):
    """ローレット（縦の溝）付きのつまみ。上面はすこし小さく"""
    bm = bmesh.new()
    n = ridges * 2
    top_r = top_r if top_r is not None else r * 0.92
    bot, top = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        rr = r - (depth if i % 2 else 0)
        tr = top_r - (depth * top_r / r if i % 2 else 0)
        bot.append(bm.verts.new((rr * MM * math.cos(a), rr * MM * math.sin(a), 0)))
        top.append(bm.verts.new((tr * MM * math.cos(a), tr * MM * math.sin(a), h * MM)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bm.faces.new(list(reversed(bot)))
    bm.faces.new(top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = _obj_from_bm(name, bm, material, parent)
    ob.location = Vector(at) * MM
    return ob


def plane_uv(name, w, d, at, material, parent=None, uv=(0, 0, 1, 1)):
    """上向きの板（厚みなし）に、画像を (u0,v0)-(u1,v1) の範囲で貼る"""
    bm = bmesh.new()
    hw, hd = w * MM / 2, d * MM / 2
    vs = [bm.verts.new(p) for p in ((-hw, -hd, 0), (hw, -hd, 0), (hw, hd, 0), (-hw, hd, 0))]
    f = bm.faces.new(vs)
    lay = bm.loops.layers.uv.new("UVMap")
    u0, v0, u1, v1 = uv
    for loop, (u, v) in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
        loop[lay].uv = (u, v)
    ob = _obj_from_bm(name, bm, material, parent)
    ob.location = Vector(at) * MM
    return ob


def slab_uv(name, w, d, h, at, top_material, side_material, parent=None, uv=(0, 0, 1, 1), bevel=0.0):
    """厚みのある板。上面にだけ画像を貼る（側面は単色）"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * w * MM, v.co.y * d * MM, (v.co.z + 0.5) * h * MM))
    _bevel(bm, bevel * MM, 1)
    lay = bm.loops.layers.uv.new("UVMap")
    u0, v0, u1, v1 = uv
    for f in bm.faces:
        if f.normal.z > 0.9:
            f.material_index = 0
            for loop in f.loops:
                x = loop.vert.co.x / (w * MM) + 0.5
                y = loop.vert.co.y / (d * MM) + 0.5
                loop[lay].uv = (u0 + (u1 - u0) * x, v0 + (v1 - v0) * y)
        else:
            f.material_index = 1
    ob = _obj_from_bm(name, bm, [top_material, side_material], parent)
    ob.location = Vector(at) * MM
    return ob


def empty(name, at, rot_deg=(0, 0, 0), size=40, parent=None, kind="SINGLE_ARROW"):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = kind
    ob.empty_display_size = size * MM
    ob.location = Vector(at) * MM
    ob.rotation_euler = [math.radians(a) for a in rot_deg]
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


def group(name, at=(0, 0, 0), parent=None):
    """部品をまとめる親（表示しない Empty）。回転の軸にも使う"""
    ob = empty(name, at, size=10, parent=parent, kind="PLAIN_AXES")
    return ob


def join(name, objs):
    """複数のメッシュを1つにまとめる（オブジェクト数を減らす）"""
    objs = [o for o in objs if o is not None]
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def shade_smooth_auto(ob, angle=35):
    """角は立てたまま、曲面だけなめらかに見せる"""
    for p in ob.data.polygons:
        p.use_smooth = True
    try:
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    except Exception:
        pass


# ---------------------------------------------------------------
# パネル印刷（2D）
# ---------------------------------------------------------------

class Canvas:
    """ミリで描いて、PNG のピクセルに直す。原点は印刷面の左上（奥・左）"""

    def __init__(self, w_mm, h_mm, px_w, bg="#ffffff"):
        self.k = px_w / w_mm
        self.w = px_w
        self.h = int(round(h_mm * self.k))
        self.bg = bg
        self.items = []

    def _p(self, v):
        return round(v * self.k, 2)

    def rect(self, x, y, w, h, fill=None, stroke=None, lw=0.3, r=0):
        self.items.append(dict(t="rect", x=self._p(x), y=self._p(y), w=self._p(w), h=self._p(h),
                               fill=fill, stroke=stroke, lw=self._p(lw), r=self._p(r)))

    def circle(self, cx, cy, r, fill=None, stroke=None, lw=0.3):
        self.items.append(dict(t="circle", cx=self._p(cx), cy=self._p(cy), r=self._p(r),
                               fill=fill, stroke=stroke, lw=self._p(lw)))

    def line(self, x1, y1, x2, y2, stroke="#000", lw=0.3):
        self.items.append(dict(t="line", x1=self._p(x1), y1=self._p(y1), x2=self._p(x2), y2=self._p(y2),
                               stroke=stroke, lw=self._p(lw)))

    def poly(self, pts, fill=None, stroke=None, lw=0.3, open=False):
        self.items.append(dict(t="poly", pts=[[self._p(x), self._p(y)] for x, y in pts],
                               fill=fill, stroke=stroke, lw=self._p(lw), open=open))

    def arc(self, cx, cy, r, a0, a1, stroke="#000", lw=0.3):
        self.items.append(dict(t="arc", cx=self._p(cx), cy=self._p(cy), r=self._p(r), a0=a0, a1=a1,
                               stroke=stroke, lw=self._p(lw)))

    def text(self, x, y, s, text, color="#111", w=6, align="c", rot=None):
        d = dict(t="text", x=self._p(x), y=self._p(y), s=self._p(s), text=text, color=color, w=w, align=align)
        if rot is not None:
            d["rot"] = rot
        self.items.append(d)

    def save(self, png_path):
        os.makedirs(os.path.dirname(png_path), exist_ok=True)
        src = png_path[:-4] + ".draw.json"
        with open(src, "w", encoding="utf-8") as f:
            json.dump(dict(w=self.w, h=self.h, bg=self.bg, items=self.items), f, ensure_ascii=False)
        exe = _draw2d_exe()
        subprocess.run([exe, src, png_path], check=True)
        os.remove(src)
        return png_path


def _draw2d_exe():
    """tools/draw2d.swift を一度だけコンパイルして使う"""
    src = os.path.join(TOOLS, "draw2d.swift")
    cache = os.path.join(os.path.expanduser("~"), ".cache", "denki-models")
    os.makedirs(cache, exist_ok=True)
    exe = os.path.join(cache, "draw2d")
    if not os.path.exists(exe) or os.path.getmtime(exe) < os.path.getmtime(src):
        if sys.platform != "darwin":
            raise RuntimeError("パネル印刷の画像づくりは macOS（swiftc）が必要です。"
                               "画像は models/*/textures/ にコミット済みなので、形だけ直すなら --keep-textures を付けてください。")
        subprocess.run(["swiftc", "-O", src, "-o", exe], check=True)
    return exe


def arg_flag(name):
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    return name in argv
