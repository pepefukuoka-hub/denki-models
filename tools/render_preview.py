"""
.blend を開いて、確認用の画像を描く（Cycles・CPU）。

    blender models/rdf-2a/rdf-2a.blend --background --python tools/render_preview.py -- 出力.png [視点] [幅]

視点: persp（右斜め前上から・既定） / persp_l（左斜め前から） / rear（右斜め後ろから） / top（真上） / front（正面）
"""
import math
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out = argv[0] if argv else "/tmp/preview.png"
view = argv[1] if len(argv) > 1 else "persp"
width = int(argv[2]) if len(argv) > 2 else 1400

sc = bpy.context.scene
objs = [o for o in sc.objects if o.type == "MESH"]
lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
for o in objs:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        lo = Vector(map(min, lo, w))
        hi = Vector(map(max, hi, w))
ctr = (lo + hi) / 2
size = (hi - lo).length

cam_data = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
if view == "top":
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = max(hi.x - lo.x, hi.y - lo.y) * 1.08
    cam.location = (ctr.x, ctr.y, hi.z + 1.0)
    cam.rotation_euler = (0, 0, 0)
elif view == "front":
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = max(hi.x - lo.x, hi.z - lo.z) * 1.15
    cam.location = (ctr.x, lo.y - 2.0, ctr.z)
    cam.rotation_euler = (math.radians(90), 0, 0)
else:
    cam_data.lens = 50
    side = -1 if view == "persp_l" else 1
    d = size * 1.55
    back = 1 if view == "rear" else -1
    cam.location = ctr + Vector((side * 0.35 * d, back * 0.75 * d, (0.85 if view not in ("persp_l", "rear") else 0.45) * d))
    direction = ctr - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.82, 0.84, 0.87, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.9
sun_d = bpy.data.lights.new("sun", "SUN")
sun_d.energy = 3.2
sun_d.angle = math.radians(10)
sun = bpy.data.objects.new("sun", sun_d)
sun.rotation_euler = (math.radians(35), math.radians(-20), math.radians(25))
sc.collection.objects.link(sun)

sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = 48
sc.cycles.use_denoising = True
sc.render.resolution_x = width
sc.render.resolution_y = int(width * (0.62 if view != "front" else 0.75))
sc.render.filepath = out
sc.view_settings.view_transform = "Standard"
bpy.ops.render.render(write_still=True)
print("書き出しました:", out)
