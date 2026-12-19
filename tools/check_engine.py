"""Validate a saved .blend in background mode with script auto-execution off."""
import math

import bpy
from mathutils import Vector

objects = bpy.context.scene.objects
ctrl = objects["ENGINE  ·  发动机控制"]
gimbal = objects["万向节  ·  Gimbal"]
peak = 0


def match(a, b):
    global peak
    delta = (a - b).length
    peak = max(peak, delta)
    assert delta < 1e-5, (a, b, delta)


for opening, power, x, z in [(0, 0, -8, -8), (.46, .78, 0, 0), (1, 1, 8, 8),
                              (.25, .5, 8, -8), (.75, .55, -8, 8)]:
    ctrl["喷口开度"], ctrl["推力设定"] = float(opening), float(power)
    ctrl["喷口偏向 X"], ctrl["喷口偏向 Z"] = float(x), float(z)
    ctrl.update_tag()
    bpy.context.view_layer.update()
    axis = Vector((math.tan(math.radians(x)), 1, math.tan(math.radians(z)))).normalized()
    match(gimbal.matrix_local.to_3x3() @ Vector((0, 1, 0)), axis)
    assert objects["Jet"].hide_render == (power == 0)
    assert abs(bpy.data.lights["Plasma"].energy - 1450*power) < .001
    for i in range(1, 17):
        flap = objects[f"Flap.{i:03}"].matrix_world
        rod = objects[f"Rod.{i:03}"].matrix_world
        match(flap @ Vector((0, .505, .22)), rod.translation)
        lip = gimbal.matrix_world.inverted() @ flap @ Vector((0, .92, 0))
        expected = 1.22 + .92 * math.sin(math.radians(-17+28*opening))
        assert abs(math.hypot(lip.x, lip.z) - expected) < 1e-5
    for i in range(1, 8):
        for k in ["Jack", "Brace"]:
            body = objects[f"{k}.{i:03}"].matrix_world
            end = objects[f"{k}Slide.{i:03}"].matrix_world
            target = objects[f"Knuckle.{i:03}"].matrix_world @ Vector((0, .055, 2.02))
            match(target, end.translation)
            match(body.to_3x3() @ Vector((0, 1, 0)), (target-body.translation).normalized())
    print("Checked pose", opening, power, x, z)
print("Maximum pin / axis error:", peak)
