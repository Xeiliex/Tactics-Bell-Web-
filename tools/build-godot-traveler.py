"""Convert the existing Tactics Bell ranger and author two prototype clips."""
from math import pi, sin
from pathlib import Path
import bpy
from mathutils import Vector, Quaternion

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root / "public/models/character/Female_Ranger.gltf"))
rig = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
rig.animation_data_create()


def turn(name, axis, radians, frame):
    bone = rig.pose.bones[name]
    local = bone.bone.matrix_local.to_quaternion().inverted() @ Vector(axis)
    bone.rotation_mode = "QUATERNION"
    bone.rotation_quaternion = Quaternion(local, radians)
    bone.keyframe_insert(data_path="rotation_quaternion", frame=frame)


for name, amount in (("idle", .025), ("walk", .46)):
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    for frame in (1, 7, 13, 19, 25):
        swing = amount * sin((frame - 1) * pi / 12)
        for side, phase in (("l", 1), ("r", -1)):
            arm = rig.pose.bones["upperarm_" + side].bone
            lowering = 1 if arm.tail_local.x > arm.head_local.x else -1
            turn("upperarm_" + side, (0, 1, 0), lowering * 1.02 + swing * .08, frame)
            turn("thigh_" + side, (1, 0, 0), phase * swing, frame)
            turn("calf_" + side, (1, 0, 0), max(0, -phase * swing) * .70, frame)
    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action)

bpy.context.scene.render.fps = 24
bpy.ops.export_scene.gltf(
    filepath=str(root / "public/street-lab/traveler.glb"),
    export_format="GLB", export_animation_mode="NLA_TRACKS")
