"""The boxwood hedge under the caterpillars (Caterpillar Garden).

Renders one square of dense hedge, seen from straight above, that repeats
without a seam. Two pictures: the leaves' color with the shade between them,
and the direction each leaf faces, so the game's own light moves over it as
the cube turns. The raised sprigs in the game are real 3D (src/hedge.ts).

    python3 docs/art/hedge.py OUT_DIR     # needs `pip install bpy pillow`
"""
import bpy, math, random, sys
from mathutils import Matrix, Vector
from PIL import Image

OUT, SIZE, TILE = sys.argv[1], 1024, 3.0
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

def hx(c, a=1):
    v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(((x + .055) / 1.055) ** 2.4 if x > .04045 else x / 12.92 for x in v) + (a,)

def leaf():
    """A small rounded leaf, one unit long, lying along +Y and cupped upward."""
    rows, cols, v, f = 18, 8, [], []
    for i in range(rows + 1):
        t = i / rows
        w = .34 * math.sin(math.pi * t ** 1.55) ** .55 if 0 < t < 1 else .012
        for j in range(cols + 1):
            u = j / cols * 2 - 1
            z = .17 * (u * w / .33) ** 2 + .10 * math.sin(math.pi * t) - .16 * t * t - .022 * math.exp(-(u * 6) ** 2)
            v.append((u * w, t, z))
    for i in range(rows):
        for j in range(cols):
            a = i * (cols + 1) + j
            f.append((a, a + 1, a + cols + 2, a + cols + 1))
    m = bpy.data.meshes.new('leaf'); m.from_pydata(v, [], f)
    uv = m.uv_layers.new()
    for l in m.loops:
        i, j = divmod(l.vertex_index, cols + 1)
        uv.data[l.index].uv = (j / cols, i / rows)
    for p in m.polygons: p.use_smooth = True
    return m

def material(base, tip, normals):
    m = bpy.data.materials.new('leaf'); m.use_nodes = True
    n, k = m.node_tree.nodes, m.node_tree.links; n.clear()
    out = n.new('ShaderNodeOutputMaterial')
    if normals:
        g, a, e = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeVectorMath'), n.new('ShaderNodeEmission')
        a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = a.inputs[2].default_value = (.5,) * 3
        k.new(g.outputs['Normal'], a.inputs[0]); k.new(a.outputs[0], e.inputs[0]); k.new(e.outputs[0], out.inputs[0])
        return m
    uv, sep = n.new('ShaderNodeUVMap'), n.new('ShaderNodeSeparateXYZ')
    k.new(uv.outputs[0], sep.inputs[0])
    along = n.new('ShaderNodeValToRGB'); k.new(sep.outputs[1], along.inputs[0])
    r = along.color_ramp; r.elements[0].color, r.elements[1].color = hx(base), hx(tip)
    r.elements[0].position, r.elements[1].position = .1, .95
    rib = n.new('ShaderNodeValToRGB'); k.new(sep.outputs[0], rib.inputs[0])
    q = rib.color_ramp; q.elements[0].position, q.elements[1].position = .45, .55
    q.elements[0].color = q.elements[1].color = (0, 0, 0, 1); q.elements.new(.5).color = (.55,) * 3 + (1,)
    mix = n.new('ShaderNodeMixRGB'); mix.inputs[2].default_value = hx('#c3dc83')
    k.new(rib.outputs[0], mix.inputs[0]); k.new(along.outputs[0], mix.inputs[1])
    d = n.new('ShaderNodeBsdfDiffuse'); k.new(mix.outputs[0], d.inputs[0]); k.new(d.outputs[0], out.inputs[0])
    return m

# Four greens for the top layer, then darker ones for the two layers below it.
SHADES = [('#3a6618', '#74a733'), ('#437219', '#86b83c'), ('#335c15', '#649729'), ('#568a26', '#a3d04e'),
          ('#29490f', '#4c7a1e'), ('#1b330a', '#325714')]
mesh = leaf(); meshes = []
for k in range(6):
    c = mesh.copy(); c.materials.append(None); meshes.append(c)

def sprig(x, y, z, size, tilt, layer):
    tip = random.random() * 6.28
    frame = Matrix.Translation((x, y, z)) @ Matrix.Rotation(random.random() * 6.28, 4, 'Z') @ Matrix.Rotation(tilt, 4, 'X')
    for count, reach, lift, high in ((5, 1, .22, 0), (4, .82, .62, .05), (2, .5, 1.05, .09)):
        for i in range(count):
            a = tip + i / count * 6.28 + random.uniform(-.2, .2)
            m = frame @ Matrix.Translation((0, 0, high * size * 2)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(lift + random.uniform(-.12, .12), 4, 'X') @ Matrix.Scale(size * reach * random.uniform(.88, 1.1), 4)
            me = meshes[(random.randrange(3) if count > 2 else 3) if layer == 0 else 3 + layer]
            for dx in (-TILE, 0, TILE):
                for dy in (-TILE, 0, TILE):
                    if -.6 < x + dx < TILE + .6 and -.6 < y + dy < TILE + .6:
                        o = bpy.data.objects.new('l', me); o.matrix_world = Matrix.Translation((dx, dy, 0)) @ m
                        S.collection.objects.link(o)
        tip += .6

for layer, z, step, size in ((2, -.34, .25, .24), (1, -.16, .25, .24), (0, 0, .29, .23)):
    n = round(TILE / step)
    for i in range(n):
        for j in range(n):
            sprig((i + .5 * (j % 2) + random.uniform(-.3, .3)) * TILE / n % TILE, (j + random.uniform(-.3, .3)) * TILE / n % TILE,
                  z + random.uniform(-.06, .06), size * random.uniform(.85, 1.15), random.uniform(-.35, .35), layer)

floor = bpy.data.meshes.new('floor'); floor.from_pydata([(-3, -3, -.5), (6, -3, -.5), (6, 6, -.5), (-3, 6, -.5)], [], [(0, 1, 2, 3)])
floor.materials.append(None); S.collection.objects.link(bpy.data.objects.new('floor', floor))
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = TILE
o = bpy.data.objects.new('c', cam); o.location = (TILE / 2, TILE / 2, 5); S.collection.objects.link(o); S.camera = o
S.world = bpy.data.worlds.new('w'); S.world.use_nodes = True
bg = S.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1.15
S.render.engine = 'CYCLES'; S.render.resolution_x = S.render.resolution_y = SIZE; S.render.film_transparent = False
S.cycles.max_bounces = 3; S.cycles.use_denoising = False
for name, normals, samples in (('hedge', False, 96), ('hedge-normal', True, 16)):
    for i, me in enumerate(meshes): me.materials[0] = material(*SHADES[i], normals)
    floor.materials[0] = material('#16260c', '#16260c', normals)
    S.cycles.samples = samples
    S.view_settings.view_transform = 'Raw' if normals else 'Standard'
    S.render.filepath = f'{OUT}/{name}.png'; bpy.ops.render.render(write_still=True)
    Image.open(S.render.filepath).convert('RGB').save(f'{OUT}/{name}.webp', quality=82, method=6)
