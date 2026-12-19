"""Build an editable Blender rig from the Three.js engine. No add-ons or auto-run scripts."""
import base64
import json
import math
import sys
from pathlib import Path
from types import SimpleNamespace

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

src, out = sys.argv[sys.argv.index("--") + 1:]
data = json.loads(Path(src).read_text())
n = SimpleNamespace(**data["nozzle"])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.name = "行星发动机  /  07"
sc.unit_settings.system = "METRIC"
sc.render.fps = 30
sc.frame_end = 360
bpy.context.preferences.filepaths.save_version = 0


def collection(name):
    col = bpy.data.collections.new(name)
    sc.collection.children.link(col)
    return col


rig = collection("00   控制  ·  Controls")
deck = collection("01   基座与承力臂  ·  Structure")
turret = collection("02   推力座  ·  Bearing")
crown = collection("03   分瓣喷口  ·  Nozzle")
exhaust = collection("04   等离子体  ·  Jet")
studio = collection("05   摄影与灯光  ·  Studio")


def part(col, name, geom=None, parent=None):
    obj = bpy.data.objects.new(name, geom)
    col.objects.link(obj)
    if parent:
        obj.parent = parent
    if geom is None:
        obj.empty_display_size = .1
    return obj


def matrix(values):
    return Matrix(np.reshape(values, (4, 4)).T.tolist())


def material(rgb, lights):
    key = ("灯光" if lights else "合金") + " · " + "".join(f"{round(c**(1/2.2)*255):02X}" for c in rgb)
    if key in bpy.data.materials:
        return bpy.data.materials[key]
    mat = bpy.data.materials.new(key)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    sockets = mat.node_tree.nodes.get("Principled BSDF").inputs
    sockets["Base Color"].default_value = mat.diffuse_color
    sockets["Metallic"].default_value = .61 if not lights else .05
    sockets["Roughness"].default_value = .39
    if lights:
        sockets["Emission Color"].default_value = mat.diffuse_color
        sockets["Emission Strength"].default_value = 4
    return mat


def mesh(batch):
    # Preserve shared edges and linked duplicates. Discard collapsed bevel
    # triangles before attaching the matching per-face materials.
    def decode(attr, dtype):
        return np.frombuffer(base64.b64decode(batch[attr]), dtype=dtype)

    xyz = decode("xyz", "<f4").reshape(-1, 3)
    vertices, loops = np.unique(xyz.round(6), axis=0, return_inverse=True)
    faces = loops.reshape(-1, 3)
    mask = (faces != np.roll(faces, 1, axis=1)).all(axis=1)
    geo = bpy.data.meshes.new(batch["name"])
    geo.from_pydata(vertices.tolist(), [], faces[mask].tolist())
    for rgb in batch["palette"]:
        geo.materials.append(material(rgb, batch["lights"]))
    geo.polygons.foreach_set("material_index", decode("faces", "<u2")[mask].astype(np.int32))
    geo.update()
    return geo


ctrl = part(rig, "ENGINE  ·  发动机控制")
ctrl.empty_display_type = "CIRCLE"
ctrl.empty_display_size = 8
ctrl.lock_location = ctrl.lock_rotation = ctrl.lock_scale = (True, True, True)
world = part(rig, "Y up", parent=ctrl)
world.rotation_euler.x = math.pi / 2
bearing = part(rig, "安装角  ·  Seat", parent=world)
bearing.matrix_local = matrix(data["pivot"])
gimbal = part(rig, "万向节  ·  Gimbal", parent=bearing)
gimbal.rotation_mode = "QUATERNION"
bpy.context.view_layer.update()

params = {
    "o": ("喷口开度", "opening", 0, 1),
    "p": ("推力设定", "throttle", 0, 1),
    "x": ("喷口偏向 X", "tiltX", -8, 8),
    "z": ("喷口偏向 Z", "tiltZ", -8, 8),
}
for label, key, low, high in params.values():
    default = float(data["initialCommand"][key])
    ctrl[label] = default
    ctrl.id_properties_ui(label).update(min=low, max=high, default=default, precision=3,
                                        description=key + (" (degrees)" if low else " (0–1)"))


def drive(target, field, expr, variables="o", index=None):
    curve = target.driver_add(field, index) if index is not None else target.driver_add(field)
    driver = curve.driver
    for var in variables:
        v = driver.variables.new()
        v.type = "SINGLE_PROP"
        v.name = var
        v.targets[0].id = ctrl
        v.targets[0].data_path = '["' + params[var][0] + '"]'
    driver.expression = expr


# Shortest-arc rotation taking +Y to normalize(tan(x), 1, tan(z)).
tx, tz = "tan(radians(x))", "tan(radians(z))"
norm = f"sqrt(1+{tx}**2+{tz}**2)"
drive(gimbal, "rotation_quaternion", f"sqrt(.5+.5/{norm})", "xz", 0)
for i, tangent in [(1, tz), (3, "-" + tx)]:
    drive(gimbal, "rotation_quaternion", f"{tangent}/sqrt(2*{norm}*({norm}+1))", "xz", i)

angle = f"radians({n.minAngle}+{n.maxAngle - n.minAngle}*o)"
sine, cosine = f"sin({angle})", f"cos({angle})"
dy = f"({n.pivotHeight-n.anchorHeight:.8g}+{n.lugHeight}*{cosine}-{n.lugOffset}*{sine})"
dr = f"({n.pivotRadius-n.anchorRadius:.8g}+{n.lugHeight}*{sine}+{n.lugOffset}*{cosine})"
exit_y = f"({n.pivotHeight-n.swivelHeight:.8g}+{n.length}*{cosine})"
exit_r = f"({n.pivotRadius}+{n.length}*{sine})"


def swivel(label, phase, height, radius, expression):
    axle = part(rig, label, parent=gimbal)
    axle.rotation_euler.y = phase
    hinge = part(rig, label + " · pin", parent=axle)
    hinge.location = (0, height - n.swivelHeight, radius)
    drive(hinge, "rotation_euler", expression, index=0)
    return hinge


joints = {k: [] for k in ("Flap", "Seal", "Barrel", "Rod")}
joints["FlapLights"] = joints["Flap"]
for i in range(n.count):
    az = i * math.tau / n.count
    for k, offset in [("Flap", 0), ("Seal", math.pi / n.count)]:
        joints[k].append(swivel(f"{k} {i+1}", az + offset, n.pivotHeight, n.pivotRadius, angle))
    barrel = swivel(f"Ram {i+1}", az, n.anchorHeight, n.anchorRadius, f"atan2({dr},{dy})")
    piston = part(rig, f"Slide {i+1}", parent=barrel)
    drive(piston, "location", f"sqrt({dy}**2+{dr}**2)", index=1)
    joints["Barrel"].append(barrel)
    joints["Rod"].append(piston)


# The steering assemblies use two endpoints, just as the web solver does.
# Track a swivelling pin from each stationary foot, then translate the rod
# to the pin without changing its length.
layout = data["steering"]
for stay in layout["stays"]:
    joints[stay["name"]] = []
    joints[stay["name"] + "Slide"] = []
for i in range(layout["count"]):
    yaw = layout["phase"] + i * math.tau / layout["count"]
    base = part(rig, f"Base {i+1}", parent=bearing)
    base.rotation_euler.y = yaw
    target = part(rig, f"Eye {i+1}", parent=gimbal)
    target.location = Matrix.Rotation(yaw, 3, "Y") @ Vector(layout["head"])
    for stay in layout["stays"]:
        k = stay["name"]
        body = part(rig, f"{k} base {i+1}", parent=base)
        body.location = stay["foot"]
        track = body.constraints.new("DAMPED_TRACK")
        track.track_axis = "TRACK_Y"
        track.target = target
        rod = part(rig, f"{k} end {i+1}", parent=target)
        rod.constraints.new("COPY_ROTATION").target = body
        joints[k].append(body)
        joints[k + "Slide"].append(rod)

for batch in data["batches"]:
    name = batch["name"]
    geo = mesh(batch)
    col = crown if batch["turns"] else turret if name != "Deck" else deck
    parent = gimbal if batch["turns"] else world
    for i, transform in enumerate(batch["copies"]):
        ob = part(col, f"{name}.{i+1:03}", geo, parent)
        if name in joints:
            ob.parent = joints[name][i]
        else:
            ob.matrix_local = matrix(transform)
        if name == "Bellows":
            # A linear weight along each pleat matches the web mesh's
            # interpolation between the fixed bearing and swivelling lip.
            weights = ob.vertex_groups.new(name="Flex")
            for v in geo.vertices:
                weights.add([v.index], max(0, min(1, (v.co.y + .494) / .477)), "REPLACE")
            hook = ob.modifiers.new("Flex", "HOOK")
            hook.object = gimbal
            hook.vertex_group = weights.name
            hook.matrix_inverse = matrix(data["pivot"]).inverted() @ matrix(transform)


def axial_mesh(name, profile, mat):
    points, faces = [], []
    count = 96
    for j, (h, r) in enumerate(profile):
        for i in range(count):
            a = i * math.tau / count
            points.append((r * math.sin(a), h, r * math.cos(a)))
            if j:
                k = j * count + i
                b = j * count + (i + 1) % count
                faces.append((k-count, b-count, b, k))
    geo = bpy.data.meshes.new(name)
    geo.from_pydata(points, [], faces)
    geo.materials.append(mat)
    geo.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
    return part(exhaust, name, geo, gimbal)


hot = material((.13, .56, 1), True)
hot_socket = hot.node_tree.nodes.get("Principled BSDF").inputs["Emission Strength"]
drive(hot_socket, "default_value", "16*p", "p")
core = axial_mesh("Reactor", [(0, 1.09), (.01, .01)], hot)
core.location.y = 2.565 - n.swivelHeight
jet = axial_mesh("Jet", [(0, .46), (.069, .73), (.183, .68), (.32, .56),
                         (.49, .51), (.67, .37), (.81, .25), (1, .001)], hot)
drive(jet, "location", ".21", "", 1)
drive(jet, "scale", f"{exit_y}-.21+8*p", "op", 1)
for i in [0, 2]:
    drive(jet, "scale", f"min(1,p*14)*{exit_r}", "op", i)
for field in ["hide_viewport", "hide_render"]:
    drive(jet, field, "p<=0", "p")
plasma = bpy.data.lights.new("Plasma", "POINT")
plasma.color = (.17, .59, 1)
plasma.shadow_soft_size = .67
light = part(exhaust, "Plasma", plasma, gimbal)
drive(light, "location", exit_y + "+.42", "o", 1)
drive(plasma, "energy", "1450*p", "p")


def aim(obj, location, focus):
    obj.location = location
    obj.rotation_euler = (Vector(focus) - obj.location).to_track_quat("-Z", "Y").to_euler()


def area_light(name, pos, color, power, size):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.color, lamp.energy, lamp.shape, lamp.size = color, power, "DISK", size
    aim(part(studio, name, lamp), pos, (0, 0, 1.6))


area_light("Key", (-6, -5, 10), (1, .81, .61), 2350, 5)
area_light("Rim", (1, 7, 7), (.52, .71, 1), 3200, 4)
area_light("Fill", (9, -6, 5), (.56, .72, 1), 1200, 7)
sc.world = bpy.data.worlds.new("Night")
sc.world.color = (.025, .035, .055)
floor = bpy.data.meshes.new("Floor")
floor.from_pydata([(-500,-500,-.11), (500,-500,-.11), (500,500,-.11), (-500,500,-.11)],
                  [], [(0,1,2,3)])
floor.materials.append(material((.021, .027, .039), False))
part(studio, "Ground", floor).hide_set(True)
sc.camera = part(studio, "Camera", bpy.data.cameras.new("Lens"))
sc.camera.data.lens = 52
aim(sc.camera, (10.4, -19.8, 12.8), (0, 0, 1.0))
sc.render.engine = "CYCLES"
sc.cycles.samples = 24
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
sc.render.resolution_percentage = 100
sc.use_nodes = True
tree = sc.node_tree
glow = tree.nodes.new("CompositorNodeGlare")
glow.glare_type, glow.quality, glow.threshold, glow.size = "FOG_GLOW", "HIGH", 1.3, 8
tree.links.new(tree.nodes.get("Render Layers").outputs["Image"], glow.inputs[0])
tree.links.new(glow.outputs[0], tree.nodes.get("Composite").inputs["Image"])
guide = bpy.data.texts.new("使用说明.txt")
guide.write("""选中 ENGINE · 发动机控制，在对象属性 → 自定义属性中调节，鼠标悬停按 I 可插入关键帧。
喷口开度  0–1   单瓣转角从 −17° 到 +11°，联动活塞与密封片。
推力设定  0–1   调节等离子体长度和照明，0 时熄火。
喷口偏向  X 和 Z 各 ±8°，沿用网页局部坐标。固定安装倾角另计。
切换到渲染预览或按 F12 可见灯光。机械结构使用原生驱动器和约束。""")
bpy.context.view_layer.objects.active = ctrl
ctrl.select_set(True)
for area in bpy.context.screen.areas:
    space = area.spaces.active
    if area.type == "VIEW_3D":
        space.overlay.show_overlays = False
        space.shading.type = "SOLID"
        space.shading.color_type = "MATERIAL"
        space.shading.show_cavity = True
        space.shading.cavity_type = "BOTH"
        space.shading.show_object_outline = False
        space.region_3d.view_location = (0, 0, 1.3)
        space.region_3d.view_rotation = Euler((math.radians(64), 0, math.radians(28))).to_quaternion()
        space.region_3d.view_distance = 21
        space.region_3d.view_perspective = "PERSP"
    elif area.type == "PROPERTIES":
        space.context = "OBJECT"

bpy.context.view_layer.update()
print("Generated", len(sc.objects), "objects,", len(bpy.data.meshes), "meshes")
bpy.ops.wm.save_as_mainfile(filepath=str(Path(out).resolve()), compress=True)
