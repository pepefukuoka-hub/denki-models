"""
練習モード（チュートリアル）で見せる「写真」を、3Dモデルから描く（Cycles・CPU）。
あわせて、写真の上でタップする場所（部品の中心）の位置を JSON に書き出す。

    blender models/dgcl-r3-j/dgcl-r3-j.blend --background --python tools/render_photos.py -- 出力フォルダ 写真名 [幅] [サンプル数]

写真名と、写す範囲・タップできる部品は、下の SHOTS に書く。
位置は写真の左上を (0,0)、右下を (1,1) とした割合。
"""
import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out_dir = argv[0]
shot = argv[1]
width = int(argv[2]) if len(argv) > 2 else 1200
samples = int(argv[3]) if len(argv) > 3 else 64

TERMS = ["Z1", "Z2", "Y1", "T", "P1", "P2", "Va", "Vb", "Vc", "Bc", "B1", "B2", "B3", "Kt", "Lt"]

# 写真ごとの設定：注視点・カメラの位置・レンズ(mm)・縦横比・タップできる部品（部品名 → オブジェクト名）
SHOTS = {
    # SOG制御装置：扉を開けた正面
    "sog_front": dict(target=(0.0, 0.0, 0.152), cam=(0.03, -0.78, 0.25), lens=85, aspect=0.95,
                      spots={
                          "led_power": "part_led_power", "led_diag": "part_led_diag",
                          "test_dgr": "part_test_dgr", "test_so": "part_test_so",
                          "flag_dgr": "part_flag_dgr", "flag_so": "part_flag_so",
                          "reset_dgr": "part_flag_reset__dgr", "reset_so": "part_flag_reset__so",
                          "tap_io": "part_tap_io__body", "tap_vo": "part_tap_vo__body", "tap_time": "part_tap_time__body",
                          "phase_sw": "part_phase_switch__body", "selfcheck": "part_selfcheck_switch",
                          "terminal_block": "part_terminal_block__base",
                      }),
    # SOG制御装置：操作面の拡大（表示灯・試験スイッチ・動作表示器・整定タップ）
    "sog_panel": dict(target=(0.006, 0.0, 0.163), cam=(0.02, -0.40, 0.20), lens=85, aspect=0.62,
                      spots={
                          "led_power": "part_led_power", "led_diag": "part_led_diag",
                          "test_dgr": "part_test_dgr", "test_so": "part_test_so",
                          "flag_dgr": "part_flag_dgr", "flag_so": "part_flag_so",
                          "reset_dgr": "part_flag_reset__dgr", "reset_so": "part_flag_reset__so",
                          "tap_io": "part_tap_io__body", "tap_vo": "part_tap_vo__body", "tap_time": "part_tap_time__body",
                          "phase_sw": "part_phase_switch__body", "selfcheck": "part_selfcheck_switch",
                      }),
    # SOG制御装置：端子台の拡大（下に線を描くので、端子台の下も写す）
    "sog_terms": dict(target=(0.0, 0.0, 0.060), cam=(0.0, -0.36, 0.105), lens=85, aspect=0.72,
                      spots={**{t: "part_terminal_block__" + t for t in TERMS}}),
    # 試験器：手前斜め上から全体
    "tester_top": dict(target=(0.0, 0.0, 0.135), cam=(0.0, -0.50, 0.78), lens=50, aspect=0.72, exposure=-0.9,
                       spots={
                           "jack_volt": "part_connector_voltage", "jack_cur": "part_connector_current",
                           "jack_trip": "part_connector_trip", "jack_aux": "part_connector_aux",
                           "jack_ac": "part_connector_ac_input", "earth": "part_earth_terminal",
                           "power": "part_switch_power__rocker", "polarity": "part_lamp_polarity",
                           "sw_contact": "part_switch_contact__tip", "sw_check": "part_switch_check__tip",
                           "sw_source": "part_switch_source__tip", "aux_breaker": "part_breaker_aux__lever",
                           "meter_v": "part_meter_voltage", "meter_i": "part_meter_current", "meter_p": "part_meter_phase",
                           "knob_v": "part_knob_voltage__cap", "knob_i": "part_knob_current__cap", "knob_p": "part_knob_phase__cap",
                           "key_vrange": "part_key_vrange", "key_irange": "part_key_irange",
                           "key_set": "part_key_set", "key_inertia": "part_key_inertia", "key_start": "part_key_start",
                           "key_mode": "part_key_mode", "key_hz": "part_key_hz", "counter": "part_counter__lcd",
                       }),
    # 試験器：コードをつなぐ奥の列の拡大
    "tester_jacks": dict(target=(0.0, 0.100, 0.146), cam=(0.0, -0.16, 0.62), lens=42, aspect=0.42, exposure=-0.9,
                         spots={
                             "jack_volt": "part_connector_voltage", "jack_cur": "part_connector_current",
                             "jack_trip": "part_connector_trip", "jack_aux": "part_connector_aux",
                             "jack_ac": "part_connector_ac_input", "earth": "part_earth_terminal",
                             "power": "part_switch_power__rocker", "polarity": "part_lamp_polarity",
                             "sw_contact": "part_switch_contact__tip", "sw_check": "part_switch_check__tip",
                             "sw_source": "part_switch_source__tip", "aux_breaker": "part_breaker_aux__lever",
                         }),
    # 開閉器：正面（操作ハンドルとひも）
    "pas_front": dict(target=(0.0, 0.0, 0.18), cam=(0.55, -1.35, 0.55), lens=50, aspect=0.8,
                      spots={"ring_close": "part_operating_handle__ring_close", "ring_open": "part_operating_handle__ring_open",
                             "handle": "part_operating_handle__hub"}),
    # 開閉器：背面（指針）。_on は指針を「入」側に倒した写真
    "pas_back": dict(target=(0.0, 0.2, 0.29), cam=(0.0, 0.85, 0.42), lens=85, aspect=0.75,
                     spots={"indicator": "part_position_indicator__dial"}),
    "pas_back_on": dict(target=(0.0, 0.2, 0.29), cam=(0.0, 0.85, 0.42), lens=85, aspect=0.75, needle_on=True,
                        spots={"indicator": "part_position_indicator__dial"}),
}

cfg = SHOTS[shot]
sc = bpy.context.scene
if cfg.get("needle_on"):
    pt = sc.objects["part_position_indicator"]   # 指針の軸（空のオブジェクト）
    pt.rotation_euler.y = -pt.rotation_euler.y   # 左右を入れ替える（「切」→「入」）

cam_data = bpy.data.cameras.new("cam")
cam_data.lens = cfg["lens"]
cam_data.sensor_fit = "HORIZONTAL"
cam = bpy.data.objects.new("cam", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = Vector(cfg["cam"])
cam.rotation_euler = (Vector(cfg["target"]) - cam.location).to_track_quat("-Z", "Y").to_euler()

# 室内で撮ったような柔らかい光：空の明るさ＋斜め上の太陽＋手前からの面光源
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = (0.80, 0.82, 0.85, 1)
bg.inputs[1].default_value = 0.85
sun_d = bpy.data.lights.new("sun", "SUN")
sun_d.energy = 2.6
sun_d.angle = math.radians(12)
sun = bpy.data.objects.new("sun", sun_d)
sun.rotation_euler = (math.radians(38), math.radians(-18), math.radians(20))
sc.collection.objects.link(sun)
fill_d = bpy.data.lights.new("fill", "AREA")
fill_d.energy = 25
fill_d.size = 0.6
fill = bpy.data.objects.new("fill", fill_d)
fill.location = cam.location + Vector((0.2, 0.0, 0.3))
fill.rotation_euler = (Vector(cfg["target"]) - fill.location).to_track_quat("-Z", "Y").to_euler()
sc.collection.objects.link(fill)

sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = samples
sc.cycles.use_denoising = True
sc.render.resolution_x = width
sc.render.resolution_y = int(width * cfg["aspect"])
sc.render.resolution_percentage = 100
sc.view_settings.view_transform = "Standard"
sc.view_settings.exposure = cfg.get("exposure", 0.0)
bpy.context.view_layer.update()   # カメラの位置・向きを反映してから位置を計算する

# タップする場所：部品の外形の中心と、写真上の大きさ（外形の対角を写した長さの半分）
spots = {}
for key, name in cfg["spots"].items():
    o = sc.objects.get(name)
    if o is None:
        print("見つからない部品:", name)
        continue
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    ctr = sum(pts, Vector()) / 8
    p = world_to_camera_view(sc, cam, ctr)
    proj = [world_to_camera_view(sc, cam, q) for q in pts]
    xs = [q.x for q in proj]
    ys = [q.y for q in proj]
    spots[key] = dict(x=round(p.x, 4), y=round(1 - p.y, 4),
                      w=round(max(xs) - min(xs), 4), h=round(max(ys) - min(ys), 4))

os.makedirs(out_dir, exist_ok=True)
sc.render.filepath = os.path.join(out_dir, shot + ".png")
bpy.ops.render.render(write_still=True)
with open(os.path.join(out_dir, shot + ".json"), "w", encoding="utf-8") as f:
    json.dump(dict(w=sc.render.resolution_x, h=sc.render.resolution_y, spots=spots), f, ensure_ascii=False, indent=1)
print("書き出しました:", shot)
