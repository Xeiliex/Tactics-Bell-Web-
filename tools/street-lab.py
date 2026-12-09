"""Author the original Bellmarch comparison scene and export its shared GLB."""
from pathlib import Path
from math import sin
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
output = Path(__file__).resolve().parents[1] / "public" / "street-lab"


def material(name, color, roughness=.85):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return mat


stone = material("Warm limestone", (.31, .26, .19))
wood = material("Dark oak", (.16, .077, .035))
lime = material("Lime plaster", (.49, .39, .27))
slate = material("Blue slate", (.11, .16, .20))
green = material("Garden grass", (.14, .21, .072))
water = material("River", (.045, .24, .26), .24)
canvas = material("Dyed canvas", (.23, .07, .055))
linen = material("Natural linen", (.58, .45, .26))


def box(name, x, y, z, width, depth, height, mat, bevel=.035):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = (width, depth, height)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        modifier = obj.modifiers.new("Soft edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return obj


# Blender Y points north. Both clients use glTF Z for the stage row.
box("Meadow", 3.2, -3.5, -.30, 9.2, 8.9, .45, green)
river = bpy.data.meshes.new("Continuous river")
vertices = [(6.72 + .36 * sin(step * .18) + bank * .63, .5 - step * .25, -.014)
            for step in range(35) for bank in (-1, 1)]
river.from_pydata(vertices, [], [(2*i, 2*i+2, 2*i+3, 2*i+1) for i in range(34)])
river.update()
river.materials.append(water)
bpy.context.collection.objects.link(bpy.data.objects.new("Continuous river", river))
for col in range(8):
    y = -4 + .20 * sin(col * 1.4)
    grade = min(col, 5) * .016
    box("Bridge deck" if col >= 6 else "Street foundation", col, y, grade, 1.06, .95, .09,
        wood if col >= 6 else stone)
    if col < 6:
        for i in range(4):
            for j in range(3):
                paver = box("Hand-set flagstone", col + (i-1.5)*.25 + .02*sin(col+j),
                            y + (j-1)*.28, grade + .046, .24, .267, .045, stone, .012)
                paver.rotation_euler.z = .035 * sin(i*3+j+col)
        for edge in (-.49, .49):
            box("Irregular curb", col, y + edge, grade + .075, 1.02, .10, .15, stone)
    else:
        for side in (-.44, .44):
            box("Bridge railing", col, y + side, .32, 1.05, .065, .08, wood)
            box("Bridge post", col - .43, y + side, .23, .085, .085, .33, wood)

box("Shop floor", 4, -4, .09, 1, 1, .14, wood)
box("luna-shop-west", 3.5, -4, .60, .18, 1, 1.20, lime)
for row in (-3.5, -4.5):
    box("Shop side", 4, row, .60, 1, .16, 1.20, lime)
    box("Oak lintel", 4, row, 1.14, 1.08, .22, .12, wood)
for row in (-3.65, -4.35):
    box("Recessed entry jamb", 4.50, row, .55, .19, .24, 1.10, wood)
box("Recessed entry lintel", 4.50, -4, 1.08, .22, .97, .15, wood)
box("Shop counter", 4.12, -4.24, .31, .42, .28, .54, wood)
roof = box("shop-roof", 4, -4, 1.32, 1.30, 1.29, .16, slate)
roof.rotation_euler.x = .14
for x in (3.16,5.4):
    for row in (-2.4,-5.55):
        box("Garden retaining stone", x, row, .14, .8, .27, .34, stone)
for i in range(8):
    awning = box("Market awning", 2.1 + i * .101, -3.1, 1.12, .103, .78, .045,
                 linen if i % 3 == 0 else canvas)
    awning.rotation_euler.x = -.19
for x in (2.10, 2.80):
    box("Stall post", x, -3.42, .54, .085, .085, 1.08, wood)
box("Luna's stall", 2.45, -3.08, .33, .78, .49, .55, wood)
for x, y in ((1,-3),(3,-5),(5.4,-2.8),(6,-5.2)):
    box("Planter", x, y, .11, .45, .41, .20, stone)
    for i in range(3):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=.16,
            location=(x + (i-1)*.11, y, .24 + (i % 2)*.08))
        bpy.context.object.data.materials.append(green)
for i in range(5):
    box("Estate tower masonry", 7.3, -1, .35 + i * .52, .92, .83, .56, stone)
bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=.70, depth=.96, location=(7.3,-1,3.02))
bpy.context.object.name = "Estate bell tower spire"
bpy.context.object.data.materials.append(slate)

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(output.parent.parent / "tools" / "street-lab.blend"))
bpy.ops.export_scene.gltf(filepath=str(output / "street.glb"), export_format="GLB", export_apply=True)
