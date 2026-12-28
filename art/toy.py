"""Models Pelea's cast, map and battle views, and renders them for the game.

node art/terrain.mjs savanna terrain.json     (or tundra, jungle, desert; map art goes in public/toy/<biome>)
blender -b --factory-startup -P art/toy.py -- <job> <out folder> [options]

  views  [animal ...] [front|near|far|map|duel]  the animals as cards, menus and each game camera see them
  board  terrain.json               the sea and beach under the map
  tiles  terrain.json               every territory in every colour, rising in steps, and the menu's picture
  tugcast [animal ...]               the animals pulling a rope, side-on
  tug    terrain.json               the tug of war arena
  rope                              the rope, and the cloth tied round its middle
  grip   [animal ...]                the pullers' near paws, to go in front of the rope
  join   terrain.json               the full battle view, and its two platforms sliding together
  intro  terrain.json               the frames of a biome's opening shot
  props                             what the animals finish each other off with
  heads                             where each animal's head is, for its badge and its crown
  cover                             the box art
  logo                              the name for the title screen
  icon                              the app's icon
  film   <folder of frames>         packs those frames into a video
  song   <sound.wav>                packs a soundtrack from art/sound.py
Add `draft` for a quick, rough version.
"""
import math, os, sys
import bmesh, bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sculpt
from sculpt import limb, mirror, rubber, tufts

JOB, OUT, *ONLY = sys.argv[sys.argv.index('--') + 1:]
DRAFT = 'draft' in ONLY
ONLY = [o for o in ONLY if o != 'draft']
OUT = os.path.abspath(OUT)
os.makedirs(OUT, exist_ok=True)
D = math.radians


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]


_mats = {}
def mat(colour, rough=.36, coat=.35, sub=.12, glow=0, bump=0):
    key = (colour, rough, coat, glow, bump)
    if key in _mats: return _mats[key]
    m = bpy.data.materials.new(colour); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(colour)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = .18
    b.inputs['Subsurface Weight'].default_value = sub
    b.inputs['Subsurface Radius'].default_value = (.12, .06, .04)
    if glow:
        b.inputs['Emission Color'].default_value = srgb(colour); b.inputs['Emission Strength'].default_value = glow
    if bump:
        n = m.node_tree.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = bump
        k = m.node_tree.nodes.new('ShaderNodeBump'); k.inputs['Strength'].default_value = .25
        m.node_tree.links.new(n.outputs['Fac'], k.inputs['Height']); m.node_tree.links.new(k.outputs['Normal'], b.inputs['Normal'])
    _mats[key] = m
    return m


def pivot(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(e)
    e.location = loc; e.parent = parent
    return e


def finish(o, loc, scale, m, parent, rot):
    o.location, o.scale, o.rotation_euler, o.parent = loc, scale, Euler([D(a) for a in rot]), parent
    o.data.materials.append(m); o.data.shade_smooth()
    return o


# How finely balls are divided. The animals are seen up close, so theirs are finer.
FINE = 40


def ball(loc, scale, m, parent=None, rot=(0, 0, 0)):
    """A stretched ball. Those of one colour share a mesh, which saves most of the time a model takes to load."""
    if isinstance(scale, (int, float)): scale = (scale,) * 3
    key = f'ball-{FINE}-{m.name}'; me = bpy.data.meshes.get(key)
    if not me:
        b = bmesh.new(); bmesh.ops.create_uvsphere(b, u_segments=FINE, v_segments=FINE * 5 // 8, radius=1); me = bpy.data.meshes.new(key); b.to_mesh(me); b.free(); me.materials.append(m); me.shade_smooth()
    o = bpy.data.objects.new('Sphere', me); bpy.context.collection.objects.link(o)
    o.location, o.scale, o.rotation_euler, o.parent = loc, scale, Euler([D(a) for a in rot]), parent
    return o


def spike(loc, r, h, m, parent=None, rot=(0, 0, 0), tip=.22):
    """A cone with a soft tip."""
    bpy.ops.mesh.primitive_cone_add(vertices=24 if FINE < 60 else 48, radius1=r, radius2=r * tip, depth=h)
    o = finish(bpy.context.object, loc, (1, 1, 1), m, parent, rot)
    bev = o.modifiers.new('b', 'BEVEL'); bev.width = r * min(.2, tip * .8); bev.segments = 4
    return o


def tube(points, m, parent, radii):
    cu = bpy.data.curves.new('tube', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1; cu.bevel_resolution = 8 if FINE < 60 else 16; cu.use_fill_caps = True
    s = cu.splines.new('NURBS'); s.points.add(len(points) - 1); s.use_endpoint_u = True; s.order_u = 4; s.resolution_u = 10 if FINE < 60 else 24
    for p, co, r in zip(s.points, points, radii): p.co = (*co, 1); p.radius = r
    o = bpy.data.objects.new('tube', cu); bpy.context.collection.objects.link(o); cu.materials.append(m); o.parent = parent
    return o


class Toy:
    """Shared body plan: root > hips > (head, arms, tail), with feet on the root."""
    def __init__(self, body, belly, paw, feet):
        self.like = None; self.high = (.5, .36); self.root = pivot('root'); self.hips = pivot('hips', (0, 0, .5), self.root)
        ball((0, 0, .28), (.54, .49, .58), body, self.hips)
        ball((0, -.17, .22), (.40, .37, .45), belly, self.hips)
        self.head = pivot('head', (0, -.02, .72), self.hips)
        self.arms, self.legs = [], []
        for s in (-1, 1):
            a = pivot('arm', (s * .43, -.03, .5), self.hips)
            ball((0, 0, -.22), (.145, .15, .29), body, a); ball((0, -.03, -.47), (.165, .175, .16), paw, a)
            self.arms.append(a)
            l = pivot('leg', (s * .27, 0, .36), self.root)
            ball((0, 0, -.1), (.2, .21, .24), body, l); ball((0, -.1, -.24), (.21, .30, .135), feet, l)
            self.legs.append(l)
        self.tail = pivot('tail', (0, .38, .08), self.hips)
        self.faces = {'open': [], 'shut': [], 'dizzy': []}
        self.eyes, self.brows, self.jaw = [], [], None

    def eye(self, x, y, z, r, brow, size=(.8, .55, 1), tilt=0, sit=(-.3, 1.25), iris='#8a4a1c', fill=1, pupil=(.33, .42)):
        dark, white = mat('#1a1118', .08, 1, 0), mat('#ffffff', .12, 1, 0); ring, rim = mat(iris, .15, 1, 0, .25), mat('#2a1a1a', .2, .8, 0)
        for s in (-1, 1):
            e = pivot('eye', (s * x, y, z), self.head); e.rotation_euler = Euler((0, 0, D(s * tilt)))
            # White, a dark-edged iris, a pupil, and two glints.
            gem = mat('#ffffff', .2, 0, 0, 1.5); at = -s * r * .12
            self.faces['open'] += [ball((0, 0, 0), [r * k for k in size], white, e), ball((at, -r * .33, -.01 * (fill == 1)), (r * .56 * fill, r * .29 * fill, r * .68 * min(fill, 1.2)), rim, e), ball((at, -r * .375, -.01 * (fill == 1)), (r * .5 * fill, r * .27 * fill, r * .61 * min(fill, 1.2)), ring, e),
                                   ball((at, -r * (.2 + .27 * fill), -.01 * (fill == 1)), (r * pupil[0], r * .2, r * pupil[1]), dark, e), ball((at + r * .17, -r * (.37 + .27 * fill), r * .24), (r * .15, r * .08, r * .17), gem, e), ball((at - r * .16, -r * (.37 + .27 * fill), -r * .25), r * .065, gem, e)]
            self.eyes.append(e)
            # Shut and dizzy eyes swap in for the open ones.
            for k in range(13):
                a = D(200 + k * 11.7)
                self.faces['shut'].append(ball((math.cos(a) * r * .75, -r * .55, math.sin(a) * r * .5 + r * .2), r * .13, dark, e))
            for q in (45, -45): self.faces['dizzy'].append(ball((0, -r * .55, 0), (r * .19, r * .16, r * .95), dark, e, (0, q, 0)))
            b = pivot('brow', (s * x, y + r * sit[0], z + r * sit[1]), self.head)
            ball((0, 0, 0), (r * .8, r * .3, r * .25), brow, b); self.brows.append((s, b))

    def lids(self, r, skin, rim, heavy=12, low=.85, thick=.45, shut=None):
        """Sets the eyes into the face: a rim round each, a lid that weighs on it, lower towards the nose, and skin to close over it."""
        cover, edge, closed = mat(skin, .38, .32), mat(rim, .3, .5), mat(shut or skin, .38, .32)
        for k, e in enumerate(self.eyes):
            self.faces['open'] += [ball((0, r * .24, r * .05), (r * 1.3, r * .6, r * 1.06), edge, e), ball((0, -r * .06, r * low), (r * 1.33, r * .71, r * thick), cover, e, (0, (-1, 1)[k] * -heavy, 0))]
            for face in ('shut', 'dizzy'): self.faces[face].append(ball((0, r * .18, 0), (r * 1.33, r * .67, r * 1.12), closed, e))

    def face(self, mode):
        for name, parts in self.faces.items():
            for o in parts: o.hide_render = name != mode


class Beast(Toy):
    """The same joints as a Toy, but with no body of its own: that is sculpted. `high` is how far up the hips and the tops of the legs are."""
    def __init__(self, high=(.66, .5), neck=.6, arm=(.37, -.02, .48), leg=.19, tail=(0, .22, .0), bare=False):
        self.high = high; self.root = pivot('root'); self.hips = pivot('hips', (0, 0, high[0]), self.root); self.head = pivot('head', (0, -.02, neck), self.hips)
        self.arms = [pivot('arm', (s * arm[0], *arm[1:]), self.hips) for s in (-1, 1)]; self.legs = [pivot('leg', (s * leg, 0, high[1]), self.root) for s in (-1, 1)]; self.tail = pivot('tail', tail, self.hips)
        self.faces = {'open': [], 'shut': [], 'dizzy': []}; self.eyes, self.brows, self.jaw, self.mouth, self.tongue, self.yaw = [], [], None, None, None, 34
        # Where its legs bend: knee and ankle as (y, z, how gently) from the hip, then the sole's height and where the toes and the heel are. And how it runs: how far a foot travels on the ground, how high it is picked up, how much it bounces and rolls. `span` is how wide it steps otherwise, less for short legs.
        self.leg = dict(knee=(-.06, -.2, .07), ankle=(.065, -.385, .03), sole=-.5, toe=-.29, heel=.09); self.elbow = (.035, -.22, .06); self.gait = (.56, .27, .045, 3); self.span = 1; self.joints = None
        self.like = None if bare else Beast((.5, .36), .72, (.43, -.03, .5), .27, bare=True)


clayball = sculpt.ball

def limbs(t, coat, pale, claw, fat=1, big=1, talon=1, scale=0):
    """Arms and legs with muscles and joints, ending in paws with separate toes. `fat` is how thick the limbs are, and `big` how large the paws."""
    f = lambda *r: tuple(v * fat for v in r); g = lambda *r: tuple(v * big for v in r); skin = dict(scale=scale, rough=.46, shine=.2) if scale else {}
    for a in t.arms:
        rubber([limb((0, .0, .02), (0, .035, -.22), .1 * fat, .072 * fat, coat, soft=.05), clayball((0, .012, -.07), (*f(.088, .115), .15), coat, (8, 0, 0), soft=.06), clayball((0, -.03 * fat, -.13), (*f(.056, .07), .1), coat, (6, 0, 0), soft=.05), clayball((0, .035 + .053 * fat, -.225), (*f(.034, .034), .05), coat, soft=.045), clayball((0, .01, -.285), (*f(.07, .082), .115), coat, (-8, 0, 0), soft=.05), limb((0, .035, -.22), (0, -.012, -.43), .068 * fat, .056 * fat, coat, soft=.05)], a, **skin)
        # The paws are pieces of their own, as they go in front of the rope in the tug of war.
        arm = set(a.children); toe = lambda q: (q * .054 * big, -.05 - (.085 - .016 * abs(q)) * big, -.535)
        rubber([limb((0, -.005, -.4), (0, -.03, -.47), .063 * fat, .072 * (fat + big) * .54, coat, soft=.04), clayball((0, -.055, -.5), g(.108, .115, .068), pale, soft=.045), clayball((0, -.02, -.548), g(.075, .075, .03), pale, soft=.03), *[clayball(toe(q), g(.034, .062, .045), pale, (0, 0, q * -7), soft=.012) for q in (-1.5, -.5, .5, 1.5)]], a, .008, **skin)
        for q in (-1.5, -.5, .5, 1.5): x, y, z = toe(q); spike((x * 1.04, y - .058 * big - .004 * talon, z - .012), .013 * talon, .05 * talon, claw, a, (116, 0, q * 7))
        for o in set(a.children) - arm: o['paw'] = True
    for l in t.legs:
        toe = lambda q: (q * .052 * big, -.05 - (.185 - .02 * abs(q)) * big, -.5 + .044 * big)
        rubber([clayball((0, .02, .0), (*f(.112, .118), .2), coat, (-14, 0, 0), soft=.07), limb((0, .01, .02), (0, -.06, -.2), .125 * fat, .076 * fat, coat, soft=.07), clayball((0, .05, -.1), (*f(.085, .08), .13), coat, (-20, 0, 0), soft=.06), clayball((0, -.06 - .04 * fat, -.2), (*f(.046, .034), .05), coat, soft=.05), limb((0, -.055, -.2), (0, .075, -.36), .072 * fat, .047 * fat, coat, soft=.05), clayball((0, .035, -.265), (*f(.054, .054), .085), coat, (34, 0, 0), soft=.05), clayball((0, .07 + .035 * fat, -.355), (*f(.036, .036), .045), coat, soft=.04), limb((0, .075, -.36), (0, .03, -.445), .05 * fat, .058 * fat, coat, soft=.04),
                clayball((0, -.05 - .03 * big, -.5 + .052 * big), g(.092, .16, .052), pale, soft=.04), *[clayball(toe(q), g(.033, .062, .044), pale, (0, 0, q * -7), soft=.012) for q in (-1.5, -.5, .5, 1.5)]], l, .0085, **skin)
        for q in (-1.5, -.5, .5, 1.5): x, y, z = toe(q); spike((x * 1.05, y - .058 * big - .004 * talon, z - .012), .013 * talon, .05 * talon, claw, l, (112, 0, q * 7))


def muzzle(t, hinge, long, wide, colour, line, fang=.06):
    """A lower jaw with a tongue and teeth, hinged at the back of the mouth, the roof of the mouth above it, and dark lips."""
    h = t.head; ivory = mat('#fff4dc', .3, .4); t.jaw = pivot('jaw', hinge, h); y, z = hinge[1:]; k = long / .33; w = wide / .092
    rubber([clayball((0, -.26 * k, -.045), (.092 * w, .12 * k, .046), colour, soft=.04), clayball((0, -.33 * k, -.05), (.066 * w, .06 * k, .042), colour, (12, 0, 0), soft=.04), limb((0, .02, -.02), (0, -.2 * k, -.05), .118 * w, .09 * w, colour, soft=.05), *mirror(clayball((.07 * w, -.2 * k, -.03), (.05 * w, .16 * k, .045), colour, soft=.04)), clayball((0, -.2 * k, .035), (.075 * w, .19 * k, .04), '#6d1a28', soft=.02, cut=True)], t.jaw, .0085)
    ball((0, -.17 * k, -.012), (.074 * w, .19 * k, .02), mat('#7a1f2e', .35, .6), t.jaw); ball((0, -.2 * k, .006), (.05 * w, .15 * k, .02), mat('#e0707e', .35, .6), t.jaw, (4, 0, 0)); ball((0, y - .19 * k, z - .02), (.08 * w, .16 * k, .035), mat('#5a1420', .4, .5), h)
    for s in (-1, 1):
        spike((s * .052 * w, y - .35 * k, z - .03), .27 * fang, 1.3 * fang, ivory, h, (184, 0, 0)); spike((s * .045 * w, -.325 * k, .02), .22 * fang, fang, ivory, t.jaw, (4, 0, 0))
        tube([(0, y - .415 * k, z + .01), (s * .03 * w, y - .415 * k, z - .012), (s * .075 * w, y - .385 * k, z - .022), (s * .125 * w, y - .3 * k, z - .025), (s * .15 * w, y - .2 * k, z - .018), (s * .155 * w, y - .14 * k, z)], mat(line, .35, .4), h, [v * min(1, w * 1.15) for v in (.009, .01, .01, .01, .009, .004)])


def scarf(t, z, rx, ry, colours, stripe=3, thick=.07, end=(.2, -.3), long=5):
    """A ribbed scarf round the neck, with one end hanging down in front."""
    n = 36; at = lambda k: np.array([math.cos(D(k * 10)) * rx, math.sin(D(k * 10)) * ry, z + .014 * math.sin(D(k * 30)) - .05 * max(0, -math.sin(D(k * 10)))])
    rubber([clayball(at(k), (.034, thick * .8, thick), colours[k // stripe % len(colours)], (0, 0, k * 10 + 90), soft=.014) for k in range(n)], t.hips, .0085, rough=.55, blur=.004, shine=.15)
    x, y = end; spot = lambda k: (x + .01 * k, y - .03 * min(k, 2) + .012 * max(0, k - 3), z - .055 * k)
    rubber([clayball((x, y - .005, z), (.066, .05, .058), colours[0], soft=.02), *[clayball(spot(k), (.068 + .003 * k, .032, .036), colours[k // 2 % len(colours)], soft=.012) for k in range(1, long + 1)], *[limb(np.array(spot(long)) + [q * .023, 0, -.02], np.array(spot(long)) + [q * .027, .004, -.085], .012, .01, colours[(long // 2 + 1) % len(colours)], soft=.006) for q in range(-2, 3)]], t.hips, .0075, rough=.55, blur=.004, shine=.15)


def fringe(t, parent, rows, colour, seed=3, **how):
    """A few carved locks: each is a root, a way to go, a way up, how long, and how wide."""
    r, w, u, l, b = zip(*rows); return tufts(r, w, u, l, b, np.tile(sculpt.srgb(colour), (len(rows), 1)) if isinstance(colour, str) else colour, parent, seed, **how)


def lion():
    tawny, pale, cream, sand, nose, line = '#dc9336', '#f0c078', '#fbe6c2', '#b96f27', '#5a2a26', '#3a1a14'; dark, claw, ivory = mat('#2a1512', .3, .5), mat('#3d2f28', .3, .6), mat('#fff4dc', .3, .4)
    t = Beast(); h = t.head
    # ---- body: a deep chest over a narrow waist ----
    rubber([clayball((0, -.01, .41), (.29, .235, .23), tawny, soft=.08), clayball((0, .0, .23), (.24, .2, .2), tawny, soft=.08), clayball((0, .01, .07), (.185, .16, .17), tawny, soft=.08), clayball((0, .03, -.05), (.215, .185, .14), tawny, soft=.08), limb((0, -.01, .5), (0, -.03, .74), .19, .17, tawny, soft=.1),
            clayball((0, -.125, .1), (.125, .075, .22), pale, soft=.05), *mirror(clayball((.105, -.165, .4), (.12, .085, .1), pale, (0, 12, 0), soft=.045), clayball((.27, .0, .45), (.13, .13, .14), tawny, (0, 30, 0), soft=.09), clayball((.1, .1, -.05), (.115, .1, .13), tawny, soft=.07), clayball((.16, -.05, .2), (.06, .1, .14), tawny, (0, 14, 0), soft=.05))], t.hips)
    limbs(t, tawny, pale, claw)
    # ---- head: a flat brow, a long straight nose, high cheekbones and a square muzzle ----
    rubber([clayball((0, .03, .34), (.235, .28, .235), tawny, soft=.08), clayball((0, -.11, .49), (.17, .16, .085), tawny, soft=.08), limb((0, -.2, .465), (0, -.5, .335), .09, .066, tawny, soft=.05), clayball((0, -.4, .3), (.1, .17, .08), tawny, soft=.05),
            *mirror(clayball((.105, -.25, .507), (.085, .055, .034), tawny, (0, 16, -16), soft=.04), clayball((.15, -.165, .325), (.076, .1, .09), tawny, (0, 10, -20), soft=.075), clayball((.15, -.12, .23), (.12, .15, .12), pale, soft=.06), clayball((.118, -.24, .362), (.066, .052, .03), cream, (0, 16, -22), soft=.05),
                    clayball((.066, -.495, .238), (.082, .1, .074), cream, (0, 0, 8), soft=.03), clayball((.1, -.42, .22), (.066, .12, .064), cream, (0, 0, 10), soft=.04), clayball((.125, -.32, .432), (.062, .072, .052), tawny, (0, -10, 20), soft=.025, cut=True), limb((.08, -.345, .405), (.082, -.42, .33), .012, .007, line, soft=.012)),
            limb((0, -.6, .27), (0, -.6, .17), .009, .009, cream, soft=.02, cut=True)], h, .0085, blur=.009)
    rubber([clayball((0, -.585, .325), (.07, .045, .034), nose, soft=.02), clayball((0, -.592, .29), (.03, .032, .036), nose, soft=.03), *mirror(clayball((.036, -.628, .318), (.015, .02, .011), nose, (0, 25, 0), soft=.012, cut=True), clayball((.056, -.575, .31), (.026, .035, .026), nose, soft=.02))], h, .0055, 'nose', .25)
    # Dark lips, from the nose round to the corners of the mouth.
    for s in (-1, 1): tube([(0, -.585, .2), (s * .03, -.585, .178), (s * .075, -.555, .168), (s * .125, -.47, .165), (s * .15, -.37, .172), (s * .155, -.31, .19)], mat(line, .35, .4), h, [.009, .01, .01, .01, .009, .004])
    t.jaw = pivot('jaw', (0, -.17, .19), h)
    rubber([clayball((0, -.26, -.045), (.092, .12, .046), cream, soft=.04), clayball((0, -.33, -.05), (.066, .06, .042), cream, (12, 0, 0), soft=.04), limb((0, .02, -.02), (0, -.2, -.05), .118, .09, cream, soft=.05), *mirror(clayball((.07, -.2, -.03), (.05, .16, .045), cream, soft=.04)), clayball((0, -.2, .035), (.075, .19, .04), '#6d1a28', soft=.02, cut=True)], t.jaw, .0085)
    ball((0, -.17, -.012), (.074, .19, .02), mat('#7a1f2e', .35, .6), t.jaw); ball((0, -.2, .006), (.05, .15, .02), mat('#e0707e', .35, .6), t.jaw, (4, 0, 0)); ball((0, -.36, .17), (.08, .16, .035), mat('#5a1420', .4, .5), h)
    for s in (-1, 1): spike((s * .052, -.52, .16), .016, .078, ivory, h, (184, 0, 0)); spike((s * .045, -.325, .02), .013, .06, ivory, t.jaw, (4, 0, 0))
    # Amber eyes with dark rims, set under the brow.
    t.eye(.122, -.31, .43, .06, mat('#a8641f', .5, .3), size=(1.1, .55, .82), tilt=17, sit=(.2, 1.12), iris='#e39a1a', fill=1.42)
    t.lids(.06, '#c9832c', '#24100d', shut='#dc9336')
    for s in (-1, 1):
        # Ears half buried in the mane: a cupped shell, dark inside, with hair curling across it.
        e = pivot('ear', (s * .205, -.06, .565), h); e.rotation_euler = Euler((D(-6), D(s * 33), D(s * 20)))
        rubber([clayball((0, .012, .04), (.088, .05, .085), sand, soft=.03), clayball((0, .012, .09), (.062, .042, .062), sand, soft=.05), clayball((0, -.05, .06), (.06, .062, .078), '#8a4a2a', soft=.018, cut=True), clayball((0, .012, .055), (.06, .022, .072), '#8a4a2a', soft=.015)], e, .0065, blur=.008)
        tufts([(-s * .052, -.03, .0), (-s * .02, -.045, -.01), (s * .045, -.03, .0)], [(s * .5, -.1, 1), (s * .2, -.15, 1), (-s * .35, -.1, 1)], [(0, -1, .2)] * 3, [.1, .085, .09], .02, [sculpt.srgb('#f3cf94')] * 3, e, 9, droop=0)
        for q in range(3):
            for w in range(2 + (q == 1)): ball((s * (.085 + w * .028), -.583 + .022 * w * w, .262 - q * .026), .0062, dark, h)
    # ---- mane: rings of carved locks from the brow to the chest, darker the further out ----
    rng = np.random.default_rng(7); roots, ways, ups, longs, wides, tints = [], [], [], [], [], []; near, mid, deep = (sculpt.srgb(c) for c in ('#cf7526', '#94441a', '#552410'))
    rubber([clayball((0, .05, .37), (.25, .22, .268), '#a8571f', soft=.05), clayball((0, .13, .37), (.3, .26, .33), '#5a2812', soft=.1), clayball((0, .1, .02), (.29, .24, .3), '#5a2812', soft=.12), clayball((0, -.06, -.04), (.22, .18, .2), '#5a2812', soft=.1)], h, .0115)
    for ring, (y, rx, rz, n, long, lean) in enumerate(((-.17, .205, .235, 17, .25, .3), (-.06, .27, .29, 17, .33, .4), (.07, .31, .34, 17, .38, .75), (.19, .29, .32, 15, .42, 1.1), (.29, .22, .25, 12, .44, 1.6), (.34, .14, .15, 9, .44, 2.1), (.385, .04, .05, 4, .42, 2.8))):
        for k in range(n):
            a = (k + .5 * (ring % 2) + rng.uniform(-.14, .14)) * 2 * math.pi / n; c, z = math.cos(a), math.sin(a); low = max(0, -z); up = np.array([c, lean * .5 - .1, z]); up /= np.linalg.norm(up)
            # Locks part round the ears.
            if ring < 3 and abs(math.degrees(math.atan2(z, abs(c))) - 49) < (13, 10, 6)[ring]: continue
            roots.append((c * rx, y - .02 * low, .36 + z * rz - .05 * low)); ways.append((c, lean + .35 * (1 - low), z * .9 - .35 * abs(c) - .3 * low)); ups.append(up); longs.append(long * rng.uniform(.88, 1.14) * (1 + .3 * low)); wides.append((.062, .075, .085, .09, .09, .09, .085)[ring] * rng.uniform(.9, 1.12)); tints.append(near * max(0, 1 - ring * .5) + mid * min(1, ring * .5) * (1 if ring < 3 else .75) + deep * min(3, max(0, ring - 2)) * .16)
    # The bib spills from the throat over the chest, longest in the middle.
    for row, (z, r, n, long) in enumerate(((.13, .19, 11, .24), (.03, .24, 14, .28), (-.08, .265, 14, .3), (-.18, .24, 11, .28))):
        for k in range(n):
            a = -math.pi / 2 + (k + .5 * (row % 2) + rng.uniform(-.12, .12)) / n * 2 * math.pi; c, y = math.cos(a), math.sin(a); front = max(0, -y); up = np.array([c, y, .25])
            if row > 1 and y > .5: continue
            roots.append((c * r * 1.05, y * r * .9 - .02, z - .07 * front)); ways.append((c * .5, y * .6, -.85)); ups.append(up / np.linalg.norm(up)); longs.append(long * (.75 + .5 * front) * rng.uniform(.85, 1.15)); wides.append(rng.uniform(.068, .084)); tints.append(near * max(0, .5 - .25 * row) + mid * min(1, .5 + .2 * row) * .95 + deep * .08 * row)
    tufts(roots, ways, ups, longs, wides, tints, h, 3, curl=.16, droop=.4)
    # ---- tail: thin, with a dark tuft ----
    path = [(0, -.03, .0), (.02, .2, -.14), (.1, .4, -.24), (.24, .54, -.18), (.36, .58, .02), (.4, .56, .24)]; tube(path, mat(tawny, .38, .32), t.tail, [.045, .04, .036, .034, .032, .03])
    n = 9; a = np.arange(n) * 2.4; tip = np.array([.4, .56, .22]); r = np.stack([np.cos(a), np.sin(a), 0 * a], 1); tufts(tip + r * .014 - [0, 0, .04], r * .2 * (np.arange(n) > 0)[:, None] + [-.15, 0, 1], r + [0, 0, .2], np.where(np.arange(n) > 0, .27, .36), .046, np.tile(deep * 1.5, (n, 1)), t.tail, 8, droop=-.05, curl=.08, arch=.07)
    t.yaw = 34
    return t


def croc():
    green, moss, deep, pale, cream = '#4f9c45', '#6fb352', '#2f6a3a', '#d8d48a', '#ebe4aa'; claw, ivory, plate = mat('#3a3a2c', .3, .5), mat('#fff6dc', .25, .5), mat('#2c6137', .42, .3)
    t = Beast((.64, .5), .56, (.32, -.04, .42), .205, (0, .16, -.04)); h = t.head
    # ---- body: broad and barrel-shaped, with banded plates down the front ----
    bands = [clayball((0, -.125 - .06 * math.sin((k + 1.5) / 12.5 * math.pi), -.16 + k * .068), (.2 - .011 * abs(k - 4), .15, .039), pale if k % 2 else cream, soft=.016) for k in range(12)]
    rubber([clayball((0, .0, .38), (.3, .235, .24), green, soft=.09), clayball((0, .01, .2), (.285, .24, .22), green, soft=.09), clayball((0, .02, .03), (.29, .25, .22), green, soft=.09), clayball((0, .05, -.08), (.255, .235, .16), green, soft=.09), limb((0, .02, .45), (0, .0, .72), .22, .195, green, soft=.1), *mirror(clayball((.285, -.02, .42), (.12, .125, .13), green, (0, 30, 0), soft=.08), clayball((.12, .12, -.06), (.12, .1, .13), green, soft=.07)), *bands], t.hips, .0105, scale=22, rough=.46, shine=.2)
    limbs(t, green, moss, claw, 1.0, 1.02, 1.5, 25)
    # ---- head: a flat skull behind a long, wavy snout ----
    rubber([clayball((0, .03, .2), (.235, .24, .15), green, soft=.09), clayball((0, -.2, .2), (.19, .24, .095), green, soft=.09), clayball((0, -.48, .165), (.145, .26, .072), green, soft=.07), clayball((0, -.8, .155), (.13, .14, .072), green, soft=.06), clayball((0, -.87, .205), (.082, .07, .046), moss, soft=.04),
            *mirror(clayball((.128, -.09, .335), (.085, .115, .08), green, soft=.05), clayball((.135, -.42, .125), (.052, .13, .048), moss, soft=.05), clayball((.105, -.8, .12), (.058, .085, .048), moss, soft=.04), limb((.105, -.2, .27), (.055, -.72, .215), .026, .018, green, soft=.04),
                    clayball((.035, -.905, .247), (.019, .026, .02), deep, soft=.014, cut=True), clayball((.21, .05, .17), (.055, .12, .09), moss, soft=.06))], h, .0095, scale=25, rough=.5, shine=.15)
    for s in (-1, 1):
        for k in range(9):
            y = -.15 - k * .082; x = np.interp(-y, (.15, .42, .6, .8, .9), (.17, .165, .12, .138, .08)); big = (1, .8, 1.25, .8, .7, .8, 1, 1.35, 1)[k]
            spike((s * x, y, .083), .022 * big, .09 * big, ivory, h, (184, s * 9, 0), .07)
        for k in range(3): spike((s * (.03 + .035 * k), -.92 + .018 * k * k, .1), .016, .062, ivory, h, (186, 0, 0), .07)
    t.jaw = pivot('jaw', (0, .02, .09), h)
    rubber([clayball((0, -.15, -.045), (.195, .24, .066), green, soft=.07), clayball((0, -.5, -.035), (.135, .3, .046), moss, soft=.06), clayball((0, -.8, -.03), (.11, .115, .046), moss, soft=.05), clayball((0, -.3, -.08), (.155, .4, .045), cream, soft=.06), clayball((0, -.75, -.062), (.085, .15, .032), cream, soft=.05), clayball((0, -.5, .035), (.115, .5, .045), '#a83a4a', soft=.02, cut=True)], t.jaw, .0095, scale=25, rough=.5, shine=.15)
    ball((0, -.45, -.012), (.12, .42, .02), mat('#b8475a', .35, .6), t.jaw); ball((0, -.42, .006), (.08, .33, .022), mat('#e88490', .35, .6), t.jaw); ball((0, -.45, .1), (.12, .4, .026), mat('#a83a4a', .4, .5), h)
    for s in (-1, 1):
        for k in range(8): y = -.22 - k * .084; x = np.interp(-y, (.2, .5, .7, .85), (.158, .124, .1, .09)); big = (.8, 1, .8, 1, .8, 1, 1.4, 1)[k]; spike((s * x, y, .028), .018 * big, .074 * big, ivory, t.jaw, (0, s * 7, 0), .07)
    # Eyes on turrets, with slits for pupils.
    t.eye(.148, -.165, .348, .062, mat('#2f6a3a', .5, .3), size=(1.05, .55, .92), tilt=20, sit=(.2, 1.12), iris='#e2b81e', fill=1.42, pupil=(.15, .6)); t.lids(.062, '#458c3c', '#20301c', 10, shut='#4f9c45')
    # ---- armour: keeled plates from the back of the skull to the tip of the tail ----
    def keel(at, out, along, size, parent):
        out, along = Vector(out).normalized(), Vector(along).normalized(); x = along.cross(out).normalized(); m = Matrix((x, out.cross(x), out)).transposed(); o = spike(Vector(at) + out * size * .35, size, size * 1.5, plate, parent, [math.degrees(v) for v in m.to_euler()]); o.scale = (.6, 1.3, 1)
    for x, y, z, r in ((-.07, .2, .29, .05), (.07, .2, .29, .05), (-.14, .235, .2, .045), (.14, .235, .2, .045), (0, .265, .22, .055)): keel((x, y, z), (x, .7, .4), (0, .4, -.7), r, h)
    for row in range(7):
        z = .66 - row * .125; y = np.interp(z, (-.15, .08, .36, .66), (.27, .265, .225, .2))
        for x in (-.18, -.065, .065, .18): keel((x, y - 1.9 * x * x, z), (x * 1.5, 1, .1), (0, 0, -1), .058 - .008 * (abs(x) > .1), t.hips)
    path = [(0, -.08, .02), (.02, .16, -.1), (.08, .38, -.24), (.2, .6, -.32), (.36, .8, -.3), (.5, .93, -.18), (.56, .98, -.02)]; wide = (.23, .19, .15, .115, .08, .052, .02)
    rubber([p for k, (a, b) in enumerate(zip(path, path[1:])) for p in (limb(a, b, wide[k], wide[k + 1], green, soft=.05), limb((a[0], a[1] - .03, a[2] - wide[k] * .38), (b[0], b[1] - .02, b[2] - wide[k + 1] * .38), wide[k] * .75, wide[k + 1] * .75, pale, soft=.05))[:2 if k < 4 else 1]], t.tail, .0105, scale=22, rough=.46, shine=.2)
    at = np.array(path); span = range(7)
    for k in range(15):
        g = .6 + k * .355; here = lambda v: np.array([np.interp(v, span, at[:, q]) for q in range(3)]); d = here(min(6, g + .3)) - here(g - .3); d /= np.linalg.norm(d); r = np.interp(g, span, wide); up = np.array([0, .25, 1.]); up -= d * (up @ d); up /= np.linalg.norm(up); side = np.cross(d, up)
        for s in ((-1, 1) if k < 8 else (0,)): n = up + side * s * .5; n /= np.linalg.norm(n); keel(here(g) + n * r * .95, n, d, max(.024, r * .32), t.tail)
    t.yaw = 44
    return t


def penguin():
    night, white, gold, amber = '#22325a', '#eef2f7', '#ffcf4d', '#ff9a24'; claw, beak = mat('#2a2f3a', .3, .5), '#1a2138'
    t = Beast((.52, .3), .84, (.3, .0, .62), .145, (0, .24, -.12)); h = t.head; t.elbow = None; t.gait = (.24, .06, .02, 7); t.span = .4; t.leg = dict(knee=(-.03, -.1, .05), ankle=(.0, -.215, .025), sole=-.3, toe=-.28, heel=.09)
    # ---- body: a torpedo, dark behind and white in front, gold at the throat ----
    rubber([clayball((0, .02, .04), (.315, .285, .32), night, soft=.12), clayball((0, .02, .4), (.3, .255, .38), night, soft=.12), limb((0, .01, .6), (0, .0, .95), .225, .16, night, soft=.12), clayball((0, -.09, .1), (.262, .235, .35), white, soft=.03), clayball((0, -.08, .42), (.24, .215, .33), white, soft=.05), clayball((0, -.1, .74), (.145, .125, .13), gold, soft=.05)], t.hips, .0105, blur=.006)
    for k, a in enumerate(t.arms):
        # Each flipper is one blade, cut in two so that its end can go in front of the rope.
        s = (-1, 1)[k]; blade = [clayball((0, .0, -.05), (.066, .09, .12), night, soft=.05), clayball((s * .01, .012, -.24), (.042, .112, .22), night, (4, 0, 0), soft=.06), clayball((s * .004, .0, -.42), (.036, .092, .17), night, (-4, 0, 0), soft=.06), limb((0, -.02, -.5), (0, -.05, -.6), .036, .02, night, soft=.05), clayball((s * -.02, .008, -.26), (.03, .092, .2), white, (4, 0, 0), soft=.02), clayball((s * -.02, -.006, -.43), (.028, .076, .14), white, (-4, 0, 0), soft=.02)]
        rubber([*blade, clayball((0, 0, -2.4), 2, night, soft=.003, cut=True)], a, .008, blur=.005); arm = set(a.children); rubber([*blade, clayball((0, 0, 1.62), 2, night, soft=.003, cut=True)], a, .008, blur=.005)
        # Rows of small stiff feathers along the back edge.
        fringe(t, a, [((s * .012, .085 - .06 * u, -.4 - .13 * u), (0, .34 - .3 * u, -1), (s, 0, 0), .1, .024) for u in np.linspace(0, 1, 5)], '#2c3f6e', droop=0, curl=.02, arch=.02, flat=.35, flutes=2)
        for o in set(a.children) - arm: o['paw'] = True
    for l in t.legs:
        rubber([limb((0, .02, .04), (0, -.01, -.17), .14, .08, night, soft=.05), limb((0, -.03, .06), (0, -.035, -.17), .118, .066, white, soft=.03)], l, .0095, blur=.006)
        # Webbed feet.
        rubber([limb((0, .0, -.15), (0, -.02, -.25), .052, .052, amber, soft=.03), clayball((0, -.12, -.274), (.112, .15, .02), '#ee861a', soft=.025), *[limb((q * .02, -.03, -.255), (q * .088, -.25 + .03 * abs(q), -.268), .034, .028, amber, soft=.02) for q in (-1, 0, 1)], limb((0, .0, -.26), (0, .09, -.275), .03, .02, amber, soft=.03)], l, .0075)
        for q in (-1, 0, 1): spike((q * .098, -.29 + .03 * abs(q), -.272), .015, .055, claw, l, (104, 0, q * 12))
    # ---- head: small and round, with gold behind the ears and a slim, curved bill ----
    rubber([clayball((0, .015, .235), (.178, .205, .178), night, soft=.07), limb((0, .02, -.1), (0, .015, .16), .17, .158, night, soft=.08), clayball((0, -.15, .245), (.078, .1, .072), night, soft=.06), *mirror(clayball((.122, .035, .18), (.062, .08, .105), amber, (0, -8, 0), soft=.02), limb((.12, .0, .11), (.075, -.085, -.03), .055, .085, '#ffb63a', soft=.04), clayball((.09, -.115, .345), (.055, .05, .02), night, (0, 14, -20), soft=.04))], h, .0085, blur=.006)
    rubber([limb((0, -.19, .245), (0, -.34, .24), .05, .034, beak, soft=.03), limb((0, -.34, .24), (0, -.45, .215), .034, .016, beak, soft=.03), limb((0, -.45, .215), (0, -.48, .19), .016, .009, beak, soft=.02)], h, .006, rough=.28)
    t.jaw = pivot('jaw', (0, -.15, .205), h); rubber([limb((0, -.02, .0), (0, -.18, .0), .042, .029, amber, soft=.03), limb((0, -.18, .0), (0, -.295, -.005), .029, .012, beak, soft=.03)], t.jaw, .006, rough=.28); ball((0, -.13, .026), (.02, .11, .01), mat('#e0707e', .35, .6), t.jaw)
    t.eye(.11, -.142, .298, .05, mat('#33466f', .5, .3), size=(1.05, .55, .96), tilt=24, sit=(.1, 1.15), iris='#c9702a', fill=1.42); t.lids(.05, '#2c3f6e', '#0a0f1e', 8, .95, .36, '#22325a')
    fringe(t, t.tail, [((a * .1, -.02, -.02), (a * .4, 1, -.8 - .1 * abs(a)), (0, .7, .7), .26 - .05 * abs(a), .042) for a in np.linspace(-1, 1, 7)], '#2c3f6e', droop=0, curl=.02, arch=.02, flat=.35, flutes=2)
    scarf(t, .74, .225, .205, ['#4fb4e0', '#f4f8ff'], 3, .066, (.12, -.262))
    t.yaw = 34
    return t


def bear():
    snow, cream, shade = '#d6dfe9', '#efe8d8', '#8fa3bb'; claw = mat('#2b2c33', .3, .6)
    t = Beast((.67, .5), .62, (.36, -.02, .43), .205, (0, .31, .02)); h = t.head
    # ---- body: heavy at the hips, sloping shoulders, a long thick neck ----
    rubber([clayball((0, .0, .37), (.335, .28, .26), snow, soft=.1), clayball((0, .02, .18), (.335, .295, .25), snow, soft=.1), clayball((0, .04, .0), (.355, .315, .25), snow, soft=.1), clayball((0, .05, -.1), (.31, .28, .16), snow, soft=.1), limb((0, .02, .48), (0, -.02, .8), .25, .185, snow, soft=.12), clayball((0, -.17, .1), (.21, .17, .25), cream, soft=.07), *mirror(clayball((.12, -.17, .4), (.13, .1, .11), cream, (0, 12, 0), soft=.05), clayball((.27, .0, .46), (.17, .16, .15), snow, (0, 32, 0), soft=.12), clayball((.14, .15, -.05), (.14, .13, .15), snow, soft=.07))], t.hips, .0105)
    limbs(t, snow, cream, claw, 1.3, 1.24, 1.3)
    # ---- head: small for its size, long and flat from brow to nose ----
    rubber([clayball((0, .03, .33), (.235, .265, .215), snow, soft=.09), limb((0, -.16, .4), (0, -.5, .31), .108, .076, snow, soft=.07), clayball((0, -.09, .455), (.165, .15, .075), snow, soft=.08), clayball((0, -.4, .28), (.1, .17, .075), snow, soft=.05), limb((0, .02, -.05), (0, .03, .25), .19, .205, snow, soft=.1),
            *mirror(clayball((.15, -.08, .23), (.115, .155, .12), cream, soft=.07), clayball((.17, .05, .16), (.09, .12, .13), snow, (0, -14, 0), soft=.08), clayball((.058, -.48, .225), (.076, .112, .068), cream, (0, 0, 7), soft=.035), clayball((.09, -.4, .215), (.06, .12, .058), cream, (0, 0, 10), soft=.04), clayball((.1, -.225, .432), (.075, .055, .034), snow, (0, 14, -14), soft=.045), clayball((.14, -.17, .315), (.07, .1, .08), snow, (0, 10, -20), soft=.07), clayball((.118, -.295, .375), (.056, .066, .048), snow, (0, -10, 20), soft=.025, cut=True)), limb((0, -.59, .26), (0, -.59, .16), .009, .009, cream, soft=.02, cut=True)], h, .0088, blur=.009)
    rubber([clayball((0, -.575, .312), (.072, .046, .042), '#23262e', soft=.02), clayball((0, -.583, .27), (.03, .03, .036), '#23262e', soft=.03), *mirror(clayball((.036, -.618, .305), (.017, .02, .013), '#0c0d10', (0, 25, 0), soft=.012, cut=True))], h, .0055, 'nose', .22)
    muzzle(t, (0, -.17, .182), .325, .088, cream, '#3a3f4c')
    t.eye(.112, -.282, .376, .054, mat('#93a5bb', .5, .3), size=(1.08, .55, .9), tilt=16, sit=(.2, 1.15), iris='#7a4a26', fill=1.42); t.lids(.054, '#bccad9', '#1d2029', 10, .85, .4, '#d6dfe9')
    for s in (-1, 1):
        # Little round ears, set far back.
        e = pivot('ear', (s * .185, .05, .49), h); e.rotation_euler = Euler((D(-8), D(s * 34), D(s * 20)))
        rubber([clayball((0, .012, .035), (.08, .048, .085), snow, soft=.03), clayball((0, -.05, .05), (.052, .062, .06), shade, soft=.018, cut=True), clayball((0, .012, .045), (.052, .022, .056), shade, soft=.015)], e, .0065, blur=.008)
    rubber([clayball((0, .02, .0), (.08, .09, .075), snow), clayball((0, .07, -.03), (.05, .06, .05), snow)], t.tail)
    scarf(t, .62, .26, .235, ['#2f8f9d', '#2f8f9d', '#f0e6cc'], 3, .074, (.15, -.29))
    t.yaw = 34
    return t


def toucan():
    ink, plum, sun, blue, leaf, red, violet = '#2f1a4a', '#4d2570', '#ffd23a', '#4f9fdc', '#86c63f', '#e23b2c', '#6a43b0'; claw = mat('#23232e', .3, .5)
    t = Beast((.56, .36), .66, (.275, .0, .5), .135, (0, .2, -.06)); h = t.head; t.elbow = None; t.gait = (.34, .12, .03, 4); t.span = .5; t.leg = dict(knee=(.02, -.15, .035), ankle=(-.015, -.285, .02), sole=-.36, toe=-.21, heel=.1); quill = dict(droop=0, curl=.03, arch=.03, flat=.3, flutes=2)
    # ---- body: dark and glossy, yellow at the breast with a red band under it, red under the tail ----
    rubber([clayball((0, .02, .32), (.27, .245, .3), plum, soft=.12), clayball((0, .05, .06), (.24, .235, .24), plum, soft=.12), limb((0, .01, .45), (0, .0, .78), .21, .165, plum, soft=.12), clayball((0, .14, -.12), (.13, .14, .1), red, soft=.05), clayball((0, -.115, .375), (.175, .12, .055), red, soft=.03), clayball((0, -.125, .57), (.185, .13, .18), sun, soft=.03)], t.hips, .0105, blur=.006)
    for k, a in enumerate(t.arms):
        s = (-1, 1)[k]; rubber([clayball((0, .01, -.05), (.078, .105, .12), plum, soft=.05), clayball((0, .03, -.25), (.048, .11, .21), plum, soft=.05)], a)
        # Long flight feathers, fanned towards the back, and shorter ones laid over them.
        fringe(t, a, [((s * .012 * (1 - u), .02 + u * .1, -.2 + u * .1), (0, .06 + u * .42, -1), (s, 0, .05), .4 - .12 * u, .05) for u in np.linspace(0, 1, 6)], ink, 6, **quill)
        fringe(t, a, [((s * .04, -.03 + u * .13, -.13 + u * .06), (0, .02 + u * .35, -1), (s, 0, .05), .23, .046) for u in np.linspace(0, 1, 5)], violet, 7, **quill)
        fringe(t, a, [((s * .052, -.05 + u * .12, -.03 + u * .02), (0, .02 + u * .3, -1), (s, 0, .05), .17, .042) for u in np.linspace(0, 1, 4)], plum, 8, **quill)
        # The tips fold round things like fingers.
        arm = set(a.children); rubber([clayball((0, -.01, -.41), (.04, .068, .1), plum, soft=.04)], a, .008)
        fringe(t, a, [((side * .024, u * .042 - .012, -.36), (-side * .05, u * .34 - .08, -1), (side, 0, .05), .23 - .03 * abs(u), .034) for side in (-1, 1) for u in np.linspace(-1, 1, 4)], violet, 9, **quill)
        for o in set(a.children) - arm: o['paw'] = True
    for l in t.legs:
        rubber([limb((0, .04, .06), (0, -.01, -.15), .105, .05, plum, soft=.05), clayball((0, .02, -.02), (.08, .1, .1), plum, (-16, 0, 0), soft=.06)], l)
        fringe(t, l, [((math.cos(b) * .055, math.sin(b) * .055 - .005, -.09), (math.cos(b) * .1, math.sin(b) * .1, -1), (math.cos(b), math.sin(b), .1), .1, .03) for b in np.linspace(0, 2 * math.pi, 9)[:-1]], plum, 10, **quill)
        # Two toes in front and two behind, as climbing birds have.
        toes = [((-.055, -.21, -.33), .03), ((.055, -.21, -.33), .03), ((-.045, .11, -.333), .027), ((.045, .11, -.333), .027)]
        rubber([limb((0, -.01, -.12), (0, -.015, -.31), .035, .035, blue, soft=.02), *[limb((0, -.02, -.32), p, .036, r, blue, soft=.02) for p, r in toes], *[clayball((0, -.013, -.17 - .035 * k), (.041, .041, .012), blue, soft=.01) for k in range(4)]], l, .007)
        for (x, y, z), r in toes: spike((x * 1.12, y * 1.16, z - .003), .014, .055, claw, l, (104 if y < 0 else -104, 0, 0))
    # ---- head: a yellow throat, green skin round the eye, and a bill as long as the body ----
    rubber([clayball((0, .02, .28), (.188, .205, .185), plum, soft=.07), limb((0, .03, -.06), (0, .02, .2), .165, .165, plum, soft=.08), clayball((0, -.09, .1), (.15, .128, .185), sun, soft=.04), *mirror(clayball((.122, -.1, .33), (.072, .095, .082), leaf, soft=.025), clayball((.1, -.05, .16), (.088, .105, .11), sun, soft=.05))], h, .0088, blur=.006)
    fringe(t, h, [((q * .045, .02 - .02 * r, .45 - .012 * abs(q) - .02 * r), (q * .25, 1, .55 - .5 * r), (0, .1, 1), .19, .045) for r in range(2) for q in (-1.5, -.5, .5, 1.5)][:8], plum, 11, **quill)
    # The bill: deep but thin, curving down to a hook, with a blaze of orange along the side.
    line = lambda u: np.array([0, -.17 - .78 * u, .3 + .03 * math.sin(u * math.pi) - .11 * u ** 2.2]); deepness = lambda u: float(np.interp(u, (0, .15, .5, .8, .95, 1), (.098, .108, .096, .068, .04, .024)))
    tint = lambda u: leaf if u < .62 else '#c8c838' if u < .72 else '#f08a2a' if u < .8 else red
    rubber([clayball(line(u), (deepness(u) * .74, .075, deepness(u)), tint(u), (-6 - 16 * u, 0, 0), soft=.03) for u in np.linspace(0, 1, 17)] + mirror(*[clayball(line(u) + [deepness(u) * .4, 0, -.012], (deepness(u) * .42, .075, deepness(u) * .52), '#ff9426', (-6 - 16 * u, 0, 0), soft=.02) for u in np.linspace(.1, .68, 9)]), h, .0075, rough=.26, blur=.01, shine=.45)
    rubber([clayball((0, -.165, .285), (.085, .03, .122), '#17101f', soft=.03)], h, .008)
    t.jaw = pivot('jaw', (0, -.13, .215), h); low = lambda u: np.array([0, -.04 - .72 * u, -.012 + .022 * math.sin(u * math.pi) - .03 * u ** 2])
    rubber([clayball(low(u), (.066 * (1 - .62 * u ** 2), .07, .056 * (1 - .6 * u ** 2)), ('#57b6e2' if u < .5 else '#8ed0a0' if u < .68 else leaf if u < .8 else red), (-10 * u, 0, 0), soft=.03) for u in np.linspace(0, 1, 15)], t.jaw, .0075, rough=.26, blur=.02, shine=.45); ball((0, -.33, .042), (.03, .27, .012), mat('#d8405a', .3, .6), t.jaw, (4, 0, 0))
    t.eye(.14, -.165, .35, .052, mat(ink, .5, .3), size=(1.05, .55, .96), tilt=30, sit=(.1, 1.3), iris='#7a4a24', fill=1.42); t.lids(.052, '#6fae35', '#16202a', 8, .95, .36, '#86c63f')
    fringe(t, t.tail, [((a * .075, -.03, .01 - .02 * abs(a)), (a * .2, 1, -.85), (0, .7, .7), .56 - .08 * abs(a), .058) for a in np.linspace(-1, 1, 7)], ink, 12, **quill)
    fringe(t, t.tail, [((a * .1, -.06, -.06), (a * .25, .75, -1), (0, -.7, -.7), .24, .055) for a in np.linspace(-1, 1, 5)], red, 13, **quill)
    t.yaw = 44
    return t


def fennec():
    sand, cream, rust, dark, rose = '#e2ab64', '#fbecd0', '#c07f3c', '#432a1c', '#e09a88'; claw, black = mat('#4b3a30', .3, .5), mat('#2a1512', .3, .5)
    t = Beast((.635, .5), .5, (.245, -.02, .44), .135, (0, .15, .0)); h = t.head
    # ---- body: slight and slim ----
    rubber([clayball((0, -.005, .37), (.215, .18, .21), sand, soft=.08), clayball((0, .0, .2), (.18, .155, .18), sand, soft=.08), clayball((0, .01, .06), (.15, .13, .16), sand, soft=.08), clayball((0, .02, -.04), (.175, .16, .135), sand, soft=.08), limb((0, -.01, .45), (0, -.02, .64), .14, .125, sand, soft=.08), clayball((0, -.085, .1), (.1, .07, .2), cream, soft=.05), clayball((0, -.1, .38), (.13, .1, .13), cream, soft=.05), *mirror(clayball((.21, .0, .42), (.09, .1, .11), sand, (0, 28, 0), soft=.07), clayball((.085, .085, -.04), (.09, .085, .11), sand, soft=.06))], t.hips, .0095)
    limbs(t, sand, cream, claw, .76, .84, .85)
    fringe(t, t.hips, [((x, -.135 + .6 * x * x, .5 - .08 * r), (x * .9, -.34, -1), (0, -1, .1), .2, .045) for r in range(2) for x in np.linspace(-.09, .09, 3 + r)], cream, 4, droop=0, arch=.06)
    # ---- head: a broad skull, a sharp little muzzle ----
    rubber([clayball((0, .02, .3), (.22, .22, .19), sand, soft=.08), limb((0, -.15, .335), (0, -.43, .24), .08, .037, sand, soft=.06), clayball((0, -.1, .425), (.15, .13, .062), sand, soft=.08),
            *mirror(clayball((.14, -.06, .205), (.1, .13, .085), cream, (0, 20, 0), soft=.07), clayball((.036, -.385, .2), (.043, .1, .04), cream, (0, 0, 8), soft=.028), clayball((.06, -.29, .2), (.05, .1, .045), cream, (0, 0, 14), soft=.035), clayball((.1, -.2, .418), (.062, .05, .03), sand, (0, 14, -14), soft=.04), clayball((.13, -.14, .28), (.06, .09, .07), sand, (0, 10, -20), soft=.06), clayball((.112, -.225, .338), (.066, .07, .055), sand, (0, -10, 22), soft=.022, cut=True), limb((.075, -.245, .31), (.055, -.33, .25), .011, .006, rust, soft=.012))], h, .0085, blur=.009)
    rubber([clayball((0, -.47, .245), (.038, .032, .028), '#241414', soft=.015), *mirror(clayball((.018, -.498, .243), (.008, .012, .007), '#0c0606', soft=.008, cut=True))], h, .005, 'nose', .22)
    muzzle(t, (0, -.15, .172), .265, .054, cream, '#4a2418', .042)
    t.eye(.112, -.232, .335, .064, mat('#b57f3e', .5, .3), size=(1.05, .55, .94), tilt=20, sit=(.2, 1.1), iris='#9a5520', fill=1.46); t.lids(.064, '#cf9850', '#2a1512', 8, .95, .3, '#e2ab64')
    for s in (-1, 1):
        fringe(t, h, [((s * (.19 - .03 * k), -.05 + .03 * (k < 2), .25 - .055 * k), (s * (1 - .2 * k), .45, -.55 - .15 * k), (s, -.2, .3), .2 - .02 * k, .05) for k in range(4)], cream, 6 + s, droop=.1, arch=.06)
        # Ears taller than its face, to listen for beetles under the sand.
        e = pivot('ear', (s * .14, .04, .42), h); e.rotation_euler = Euler((D(-6), D(s * 33), D(s * 16))); e.scale = (1.12,) * 3
        rubber([clayball((0, .01, .19), (.158, .06, .2), sand, soft=.04), limb((0, .012, .24), (0, .012, .47), .125, .03, sand, soft=.07), clayball((0, -.06, .2), (.128, .068, .18), rose, soft=.02, cut=True, paint=True), clayball((0, -.05, .33), (.075, .05, .12), rose, soft=.025, cut=True, paint=True)], e, .0075, blur=.006)
        fringe(t, e, [((u * .115, -.03, .02 + .1 * u * u), (-u * .22, -.08, 1), (0, -1, .1), .16 + .07 * abs(u), .024) for u in (-1, -.55, .55, 1)], '#fff2da', 8, droop=0, arch=.04)
    # ---- tail: a great brush with a dark tip ----
    path = np.array([(0, -.02, 0), (.02, .14, -.1), (.08, .32, -.13), (.18, .48, -.04), (.27, .57, .14), (.31, .59, .34), (.31, .57, .5)]); wide = (.05, .062, .09, .1, .095, .07, .02); tint = lambda g: sculpt.srgb(sand if g < 3.2 else rust if g < 4.4 else dark)
    rubber([limb(a, b, wide[k], wide[k + 1], sand if k < 4 else rust if k < 5 else dark, soft=.05) for k, (a, b) in enumerate(zip(path, path[1:]))], t.tail, .0105)
    rows = []; shades = []; span = range(7); here = lambda v: np.array([np.interp(v, span, path[:, q]) for q in range(3)])
    for r, g in enumerate(np.linspace(.8, 5.6, 9)):
        d = here(min(6, g + .4)) - here(g - .4); d /= np.linalg.norm(d); x = np.cross(d, [1., 0, .2]); x /= np.linalg.norm(x); y = np.cross(d, x)
        for k in range(7): b = (k + .5 * (r % 2) + .13 * math.sin(r * 5 + k * 3)) * math.pi / 3.5; n = x * math.cos(b) + y * math.sin(b); rows.append((here(g) + n * np.interp(g, span, wide) * .7, d + n * (.32 - .03 * r), n, (.34 + .05 * math.sin(k * 7 + r * 3)) * (1 if g < 5 else .8), .066 if g < 5 else .05)); shades.append(tint(g + .5) * .55 + tint(g + .9) * .45)
    fringe(t, t.tail, rows, np.array(shades), 14, droop=0, curl=.12, arch=.07)
    scarf(t, .5, .175, .16, ['#d93d5c', '#d93d5c', '#ffd9a0'], 3, .062, (.09, -.19), 4)
    t.yaw = 34
    return t


def paw_height(t, k):
    """How high a paw looks from the side, where the camera's slight tilt lifts whatever is further away."""
    y, z, r = t.elbow or (0, 0, .05); paw = np.array([[0, 0, -.47]]); at = t.root.matrix_basis @ t.hips.matrix_basis @ t.arms[k].matrix_basis @ Vector(sculpt.turn(paw, paw, [(y, z, r, -t.bent[k])])[0])
    return at.z + at.y * .131


def stand(t, p):
    """Puts a sculpted animal's feet where a pose wants them, and bends its knees to suit. No foot sinks into the ground, and none that should be on it floats."""
    t.joints = t.joints or ([sculpt.rig(l) for l in t.legs], [sculpt.rig(a) for a in t.arms]); g = t.leg; lean = D(p['lean']); up = t.high[1] - t.high[0]; knee, ankle = g['knee'], g['ankle']; reach = (math.hypot(*knee[:2]) + math.hypot(ankle[0] - knee[0], ankle[1] - knee[1])) * .998; goals = []; span = 1 if p['stride'] else t.span
    for dy, dz, turn in p['feet']:
        turn *= t.span
        # A tilted foot rests on its toes or its heel.
        y = g['toe'] if turn > 0 else g['heel']; c, q = math.cos(D(turn)), math.sin(D(turn)); ay, az = ankle[0] - y, ankle[1] - g['sole']; goals.append((y + ay * c - az * q + dy * span, ay * q + az * c + dz, turn))
    high = t.high[0] + p['rise'] * t.span; hip = lambda: np.array([-up * math.sin(lean), high + up * math.cos(lean)])
    # Down far enough for both legs to reach.
    while any(math.hypot(*(np.array(goal[:2]) - hip())) > reach for goal, (_, dz, _) in zip(goals, p['feet']) if dz < .001) and high > .3: high -= .004
    t.hips.location.z = high
    for l, parts, goal in zip(t.legs, t.joints[0], goals):
        a, k, n = sculpt.plant(hip(), goal, knee, ankle); l.location.y, l.location.z = hip(); l.rotation_euler = Euler((D(a), 0, 0)); sculpt.bend(parts, [(*knee, k), (*ankle, n)])
    if t.elbow:
        for parts, e in zip(t.joints[1], p['elbows']): sculpt.bend(parts, [(*t.elbow, -e)])


def step(f, stroke, high):
    """Where a running foot is: back along the ground, then up behind and round to the front."""
    duty = .27; f %= 1
    if f < duty: u = f / duty; return stroke * (u - .5) + .03, 0, np.interp(u, (0, .25, .6, 1), (-12, 0, 0, 36))
    u = (f - duty) / (1 - duty); return stroke * .5 * math.cos(math.pi * u) * (1 + .25 * math.sin(math.pi * u)) + .03, high * math.sin(math.pi * u ** .8), np.interp(u, (0, .3, .7, 1), (36, 58, 6, -12))


def pose(t, name, f):
    """f runs 0..1 through a loop. Angles in degrees; arms swing forward (x) and out (y), and elbows bend forward. Feet are (forward and back, up, tilt), and `rise` is how much higher the hips are than when standing."""
    w = math.sin(f * 2 * math.pi); c = math.cos(f * 2 * math.pi)
    p = dict(squash=0, lean=0, yaw=t.yaw, head=(0, 0, 0), arms=[(8, 14), (8, 14)], elbows=(14, 14), feet=[(0, 0, 0), (0, 0, 0)], rise=0, jaw=0, eye=1, face='open', brow=(0, 0), tail=(0, 0), roll=0, stride=False)
    if name == 'idle': p.update(squash=.022 * w, rise=-.014 + .012 * w, head=(1.5 * c, 0, 0), arms=[(6, 13 + 3 * w)] * 2, elbows=(16 + 4 * w,) * 2, tail=(4 * c, 14 * w), eye=.08 if abs(f - .75) < .05 else 1)
    if name == 'cheer':
        # Down into the knees, and up onto the toes.
        tip = 24 * max(0, w); p.update(squash=.05 * w, rise=-.045 + .075 * w, feet=[(0, 0, tip)] * 2, head=(-9 + 4 * w, 0, 6 * c), arms=[(20, 140 + 16 * w), (20, 140 - 16 * w)], elbows=(34 - 26 * w, 34 + 26 * w), jaw=1, brow=(.045, 0), tail=(10, 24 * c))
    if name == 'run':
        # Off the ground between one foot and the other, and lowest as the weight comes down.
        stroke, high, bounce, roll = t.gait; p.update(lean=14, yaw=t.yaw + 22, head=(-11 + 3 * math.cos(4 * math.pi * f), 0, 0), feet=[step(f, stroke, high), step(f + .5, stroke, high)], rise=-.05 - bounce * math.cos(4 * math.pi * (f - .135)), arms=[(4 - 46 * c, 13), (4 + 46 * c, 13)], elbows=(78 - 16 * c, 78 + 16 * c), jaw=.8, brow=(-.025, 24), tail=(12 + 4 * math.cos(4 * math.pi * f), 14 * w), roll=roll * w, stride=True)
    if name == 'hit': p.update(lean=-14 + 5 * c, squash=-.05, rise=-.05 - .015 * c, feet=[(-.05, 0, 0), (.15, 0, 14)], head=(-14, 8 * w, 0), arms=[(55, 62 + 10 * w), (55, 62 - 10 * w)], elbows=(38 + 12 * w, 38 - 12 * w), face='shut', jaw=.35, brow=(.02, -18), tail=(0, 18 * w))
    if name == 'dizzy': p.update(lean=-3 + 5 * c, rise=-.05 - .02 * c, feet=[(-.1, 0, 0), (.12, 0, 6)], head=(8, 13 * w, 9 * c), arms=[(30, 66 + 14 * w), (30, 66 - 14 * w)], elbows=(30 - 14 * w, 30 + 14 * w), face='dizzy', jaw=.7, brow=(.03, -16), tail=(0, 20 * w), roll=6 * w)
    if name == 'throw':
        # Wind up with a step forward, hurl, and follow through.
        k = np.interp(f, (0, .35, .5, .7, 1), (0, 1, -1, -.8, 0)); go = np.interp(f, (0, .1, .35, .72, 1), (0, .1, 1, 1, 0)); up = .1 * math.sin(math.pi * min(1, f / .35)) if f < .35 else .06 * math.sin(math.pi * max(0, (f - .72) / .28))
        p.update(lean=-14 * k, yaw=t.yaw + 14, rise=-.06 * go, head=(6 * k, 0, 0), arms=[(8 + 120 * abs(k) if k < 0 else 8 + 215 * k, 16), (30, 34)], elbows=(np.interp(f, (0, .35, .5, .7, 1), (14, 84, 6, 26, 14)), 30), feet=[(.1 * go, 0, 30 * go * (k < 0) * abs(k)), (-.2 * go, up, 0)], jaw=.9 if k < 0 else .3, brow=(-.025, 22), tail=(8, 14 * k))
    # Squaring up, for the cover.
    if name == 'face': p.update(lean=9, head=(-8, 0, 0), arms=[(26, 46), (34, 40)], elbows=(96, 84), feet=[(-.1, 0, 0), (.1, 0, 0)], rise=-.03, brow=(-.025, 22), jaw=.8, tail=(8, 14))
    # Side-on, heels dug in, leaning back on a rope: steady, then a big heave.
    if name == 'pull': p.update(lean=-20 + 3 * w, squash=-.02 + .02 * w, rise=-.06 - .01 * w, yaw=66, head=(12, 0, 0), arms=[(74, 2), (92, 2)], elbows=(10, 10), feet=[(-.02, 0, 0), (-.25, 0, -8)], brow=(-.025, 20), tail=(10, 8 * w), jaw=.3)
    if name == 'heave': p.update(lean=-33 + 9 * w, squash=-.04 * w, rise=-.11 + .03 * w, yaw=66, head=(20, 0, 0), arms=[(84, 2), (100, 2)], elbows=(6 - 6 * w, 6 - 6 * w), feet=[(-.13, 0, -5), (-.38, 0, -17)], face='shut', brow=(-.03, 24), tail=(16, 10 * w), jaw=.9)
    t.root.rotation_euler = Euler((0, 0, D(p['yaw']))); t.hips.location.z = t.high[0]; t.hips.rotation_euler = Euler((D(p['lean']), D(p['roll']), 0))
    q = p['squash']; t.hips.scale = (1 - q * .6, 1 - q * .6, 1 + q); t.bent = p['elbows'] if t.like and t.elbow else (0, 0)
    t.head.rotation_euler = Euler([D(a) for a in p['head']])
    for s, a, (fwd, out) in zip((-1, 1), t.arms, p['arms']): a.rotation_euler = Euler((D(-fwd), D(-s * out), 0), 'XYZ')
    if t.like: stand(t, p)
    # Both paws hold the rope, one in front of the other, at the same height whatever the animal's build.
    if name in ('pull', 'heave'):
        if t.like: pose(t.like, name, f)
        grip = paw_height(t.like or t, 0)
        for k, a in enumerate(t.arms):
            lo, hi = 20, 150
            for _ in range(24): mid = (lo + hi) / 2; a.rotation_euler.x = D(-mid); lo, hi = (mid, hi) if paw_height(t, k) < grip else (lo, mid)
    j = p['jaw']
    if not t.jaw: return
    if t.mouth: t.jaw.scale = (1, 1, .35 + 1.15 * j); t.jaw.location.z = .15 - .03 * j; t.mouth.hide_render = t.tongue.hide_render = j < .2
    else: t.jaw.rotation_euler = Euler((D(3 + 21 * j), 0, 0));
    for e in t.eyes: e.scale.z = p['eye']
    for s, b in t.brows:
        if 'z0' not in b: b['z0'] = b.location.z
        b.location.z = b['z0'] + p['brow'][0] * (.3 if t.like else 1); b.rotation_euler = Euler((0, D(-s * p['brow'][1]), 0))
    # Stubby tails held low are lifted clear of the ground when leaning back.
    t.tail.rotation_euler = Euler((D(p['tail'][0] - (min(0, p['lean']) * 1.5 if t.like and t.span < 1 else 0)), 0, D(p['tail'][1])))
    t.face(p['face'])


def stage(w, h, samples, clear):
    s = bpy.context.scene; s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    s.cycles.device = 'CPU'
    # CUDA rather than OptiX, which silently falls back to the processor on older drivers.
    for kind in ('CUDA',):
        found = prefs.get_devices_for_type(kind)
        if any(d.type == kind for d in found):
            prefs.compute_device_type = kind; s.cycles.device = 'GPU'
            for d in found: d.use = d.type == kind
            break
    print('RENDERING ON', s.cycles.device, prefs.compute_device_type)
    s.cycles.samples = samples; s.cycles.use_denoising = True; s.render.use_persistent_data = True
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.render.film_transparent = clear; s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA' if clear else 'RGB'
    s.world = s.world or bpy.data.worlds.new('w'); s.world.use_nodes = True
    return s


def quick(s, samples):
    """Blender's fast renderer: a second a frame, for moving pictures."""
    s.render.engine = 'BLENDER_EEVEE'; s.eevee.taa_render_samples = samples; s.eevee.use_raytracing = False


def light(kind, loc, target, energy, colour, size):
    d = bpy.data.lights.new('l', kind); d.energy = energy; d.color = srgb(colour)[:3]
    if kind == 'AREA': d.size = size
    else: d.angle = D(size)
    o = bpy.data.objects.new('l', d); bpy.context.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()


def camera(loc, target, lens=None, ortho=None):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o)
    if ortho: c.type, c.ortho_scale = 'ORTHO', ortho
    else: c.lens = lens
    o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.camera = o


def wipe():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)


def grab(path):
    bpy.context.scene.render.filepath = path; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path); w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    return a.reshape(h, w, 4)


def save(a, path, fmt='WEBP', quality=88):
    h, w = a.shape[:2]
    im = bpy.data.images.new('out', w, h, alpha=True); im.pixels.foreach_set(a.astype(np.float32).ravel()); im.update()
    im.file_format = fmt; im.filepath_raw = path; im.save(quality=quality) if fmt == 'WEBP' else im.save(); bpy.data.images.remove(im)


def cast_stage(cell, samples):
    global FINE
    FINE = 112; s = stage(cell, cell, samples, True); quick(s, samples)
    bg = s.world.node_tree.nodes['Background']; bg.inputs[0].default_value = srgb('#cfe0ff'); bg.inputs[1].default_value = .55
    light('AREA', (-2.5, -5, 5.5), (0, 0, 1), 420, '#fff0d8', 3)
    light('AREA', (4.5, -2.5, 2.5), (0, 0, 1), 120, '#ffd9a8', 3)
    light('AREA', (1.5, 5, 4), (0, 0, 1.2), 420, '#fff4d0', 2.5)
    camera((0, -9, 2.3), (0, 0, 1.12), ortho=2.95)


CAST = {'lion': lion, 'croc': croc, 'penguin': penguin, 'bear': bear, 'toucan': toucan, 'fennec': fennec}
# Pixels to the model's 2.95 units, the frame kept (empty sides are cut off), how far the frame sits above centre, and the poses. Mirrored in src/game/toy.ts.
ACTS = ['idle', 'cheer', 'run', 'hit', 'dizzy']
VIEWS = {
    'front': (512, 420, 532, .02, ['idle', 'cheer', 'hit', 'dizzy']), 'near': (600, 492, 624, .02, ACTS), 'far': (360, 296, 374, .02, ACTS),
    'map': (264, 216, 276, .02, ['idle', 'cheer', 'run']), 'tug': (512, 512, 512, 0, ['pull', 'heave']), 'duel': (512, 420, 532, .02, ['throw']),
}
LOOPS = 12


def framed(view):
    """Sets the picture's size and the camera's reach for one view."""
    cell, w, h, rise, poses = VIEWS[view]; r = bpy.context.scene.render; r.resolution_x, r.resolution_y = w, h
    c = bpy.context.scene.camera.data; c.ortho_scale = 2.95 * max(w, h) / cell; c.shift_y = rise * cell / max(w, h)
    return poses


def sheet(name, view, t, turn=0):
    """One animal's every frame, a row for each pose."""
    rows = []
    for r in framed(view):
        line = []
        for k in ([0] if DRAFT else range(LOOPS)): pose(t, r, k / LOOPS); t.root.rotation_euler.z += turn; line.append(grab(os.path.join(OUT, f'cell-{name}-{view}.png')))
        rows.append(np.concatenate(line, 1))
    return np.concatenate(rows[::-1], 0)


def chosen(): return [(name, build) for name, build in CAST.items() if name in ONLY or not any(o in CAST for o in ONLY)]


def acacia(x, y, size, seed):
    rng = np.random.default_rng(seed); p = pivot('tree', (x, y, 0)); p.scale = (size,) * 3
    bark = mat('#8a5236', .7, 0, 0, 0, 9)
    tube([(0, 0, -.2), (.08, 0, .7), (-.05, 0, 1.4), (.1, 0, 2.1)], bark, p, [.24, .16, .13, .1])
    for s in (-1, 1): tube([(0, 0, 1.1), (s * .3, 0, 1.6), (s * .75, 0, 2.1)], bark, p, [.11, .09, .06])
    # A flat, layered crown.
    for k in range(17):
        a = k * 2.4; d = 1.35 * math.sqrt(k / 17)
        ball((math.cos(a) * d, math.sin(a) * d * .7, 2.35 + rng.random() * .16 - d * .08), (.5 + rng.random() * .14, .46, .25), mat(('#5f9a35', '#79b340', '#93c750')[k % 3], .55, .1), p)


def rock(x, y, size, seed, colour='#b9785a'):
    rng = np.random.default_rng(seed)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1)
    o = finish(bpy.context.object, (x, y, size * .3), (size, size * .85, size * .75), mat(colour, .7, .05, 0, 0, 6), None, (0, 0, seed * 50))
    for v in o.data.vertices: v.co *= .82 + rng.random() * .36
    m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 2


def tuft(x, y, size, seed):
    rng = np.random.default_rng(seed); p = pivot('tuft', (x, y, 0)); p.scale = (size,) * 3
    for k in range(7):
        a = D(k * 51); spike((math.cos(a) * .1, math.sin(a) * .1, .2), .06, .45 + rng.random() * .25, mat(('#d9b23c', '#b9c04a', '#e8c650')[k % 3], .6, .05), p, (-math.sin(a) * 28, math.cos(a) * 28, 0))


def outline(mask, grow, smooth):
    """Traces a cell mask into a smooth closed loop, in map units (10 cells each)."""
    m = np.pad(mask.astype(np.float32), 12)
    for _ in range(3):
        for ax in (0, 1): m = sum(np.roll(m, k, ax) for k in (-1, 0, 1)) / 3
    m = m > .5 - grow
    nxt = {}
    H, W = m.shape
    for y, x in zip(*np.nonzero(m)):
        # Walk each cell's open sides so that land stays on the left.
        for inside, a, b in ((m[y - 1, x], (x, y), (x + 1, y)), (m[y, x + 1], (x + 1, y), (x + 1, y + 1)), (m[y + 1, x], (x + 1, y + 1), (x, y + 1)), (m[y, x - 1], (x, y + 1), (x, y))):
            if not inside: nxt.setdefault(a, []).append(b)
    loops = []
    while nxt:
        start = p = next(iter(nxt)); loop = []
        while p in nxt:
            loop.append(p); q = nxt[p].pop()
            if not nxt[p]: del nxt[p]
            p = q
        loops.append(loop)
    pts = np.array(max(loops, key=len), float) - 12
    k = np.exp(-.5 * (np.arange(-smooth * 3, smooth * 3 + 1) / smooth) ** 2); k /= k.sum()
    pts = np.stack([np.convolve(np.concatenate([c[-len(k):], c, c[:len(k)]]), k, 'same')[len(k):-len(k)] for c in pts.T], 1)[::3]
    return np.stack([(pts[:, 0] - 176) / 10, (82 - pts[:, 1]) / 10], 1)


def slab(pts, z0, z1, bevel, m):
    """A flat shape with rounded edges, standing from z0 to z1."""
    cu = bpy.data.curves.new('slab', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.bevel_depth = bevel; cu.bevel_resolution = 4; cu.offset = -bevel; cu.extrude = (z1 - z0) / 2 - bevel
    s = cu.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = True
    for p, (x, y) in zip(s.points, pts): p.co = (x, y, 0, 1)
    cu.materials.append(m); o = bpy.data.objects.new('slab', cu); bpy.context.collection.objects.link(o); o.location.z = (z0 + z1) / 2
    return o


def gather(build):
    """Runs a builder and files what it made in a hidden collection, ready to be copied around."""
    before = set(bpy.data.objects); r = build(); c = bpy.data.collections.new('kit')
    for o in set(bpy.data.objects) - before: bpy.context.collection.objects.unlink(o); c.objects.link(o)
    return c


def copy(kit, x, y, z, scale, turn=0):
    e = pivot('copy', (x, y, z)); e.instance_type = 'COLLECTION'; e.instance_collection = kit; e.scale = (scale,) * 3; e.rotation_euler.z = D(turn)
    return e



# ---- shared by the map and battle jobs ----
TINTS = {'lion': ('#e8742a', '#ffd074'), 'croc': ('#2f9d57', '#a5db72'), 'penguin': ('#2558b8', '#86b6f7'), 'bear': ('#5f7a9f', '#dde8f6'), 'toucan': ('#93379f', '#e2a0ec'), 'fennec': ('#c93552', '#ff9fa6')}
# How each biome is painted: ground nobody owns, a wash over owned ground, the arena's own ground, and what lies all around.
LANDS = {
    'savanna': dict(bare=('#b98a3e', '#dcc873'), wash=('#ffd074', 0), arena=('#e8742a', '#ffd074'), cliff='#b9683f', band='#d58a56', bed='#8a4a30', sea=('#1c93c8', .1, .7), ripple='#bdeaf4', shallow='#54c3dc', foam='#d9f6f4', shore='#f6dca0', lake='#3fbfe6',
                    sky=((.9, '#d8f3fb'), (1, '#6cc3ee')), sun=('#ffecc8', 3.2), pit=('#a8683c', '#6b3f22', '#8a5632', .55), flag='#e2493c'),
    'tundra': dict(bare=('#8fb6d2', '#eef6fc'), wash=('#f6fbff', .3), arena=('#7fb2d8', '#eef6fd'), cliff='#7fa6c4', band='#c4e2f2', bed='#4f7896', sea=('#2a6c96', .12, .7), ripple='#eaf6fc', shallow='#6fb9d6', foam='#ddf3fa', shore='#f2f8fc', lake='#a4e2f6',
                   sky=((.9, '#e6f1f8'), (1, '#9cc4e6')), sun=('#f3f1ff', 2.9), pit=('#c3e0f0', '#256a96', '#f4faff', .12), flag='#e2493c'),
    'jungle': dict(bare=('#5d8f3c', '#a9cf6c'), wash=('#8fd25a', .12), arena=('#3f8f3f', '#94cf5c'), cliff='#7d5a3a', band='#5f8a3e', bed='#4d3a28', sea=('#129a94', .1, .7), ripple='#b8f0dc', shallow='#4fcbb2', foam='#d5f7e6', shore='#e8d9a0', lake='#35c0a4',
                   sky=((.9, '#e4f6dc'), (1, '#7fd0c4')), sun=('#fff2c4', 3.1), pit=('#6f5a34', '#4a5a2c', '#7fb04a', .4), flag='#e2493c'),
    'desert': dict(bare=('#c5814a', '#ecc88c'), wash=('#f6cf95', .2), arena=('#cf6a38', '#f2c784'), cliff='#b9502f', band='#e08a50', bed='#93422a', sea=('#e6b06c', .95, 0), ripple='#f3cd92', shallow='#deA05c', foam='#f0c98e', shore='#d9985a', lake='#2fb4c8',
                   sky=((.9, '#fdeccb'), (1, '#7cc4e6')), sun=('#ffe2b0', 3.4), pit=('#c08248', '#d9a566', '#b9783f', .9), flag='#2f7fbf'),
}
# Who shares each map in its menu picture.
HOME = {'savanna': ('lion', 'croc'), 'tundra': ('penguin', 'bear'), 'jungle': ('toucan', 'croc'), 'desert': ('fennec', 'lion')}
BIOME = 'savanna'
LAND = LANDS[BIOME]
LEVEL, LIFT, STEPS = 1.25, 1.5, 6       # Mirrored in src/game/toy-stage.ts.
MAP_CAM = ((0, -29.5, 24.5), (0, -1.5, .9), 36)
FACE_CAM = ((0, -12.5, 5), (0, 7.5, -.55))
SPOTS = {'full': ((3.7, -3), (-7, 12.5)), 'half': ((1.75, -3), (-3.6, 12.5))}
JOIN = 10                               # Frames in which the platforms slide together.


def grid():
    """The biome's cells and patch centres. Every job after this paints with its colours."""
    global BIOME, LAND, ORDER
    import json
    d = json.load(open(ONLY[0])); BIOME = d['id']; LAND = LANDS[BIOME]; ORDER = d['order']; return np.array(d['cells'], int).reshape(d['h'], d['w']), d['centres']


def daylight():
    s = bpy.context.scene; bg = s.world.node_tree.nodes['Background']; bg.inputs[0].default_value = srgb('#cfe6ff'); bg.inputs[1].default_value = .7
    light('SUN', (-9, -7, 13), (0, 0, 0), LAND['sun'][1], LAND['sun'][0], 5)


def leaf(length, wide, droop, m, parent, turn=0, up=0, fold=.25, thick=.03):
    """A long leaf, folded along its middle, that arches out from its stem."""
    u, v = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(0, 1, 16)); w = wide * np.sin(np.pi * np.clip(v * .94 + .05, 0, 1)) ** .7
    if thick < .03: w = w * (1 - v ** 5)
    a = D(up) - v * D(droop); step = length / 15; px = np.cumsum(np.cos(a[:, 0])) * step; pz = np.cumsum(np.sin(a[:, 0])) * step
    me = bpy.data.meshes.new('leaf'); i = np.arange(u.size).reshape(u.shape)
    me.from_pydata(np.stack([np.repeat(px[:, None], 7, 1), u * w, pz[:, None] - np.abs(u) * w * fold], -1).reshape(-1, 3).tolist(), [], np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4).tolist())
    o = bpy.data.objects.new('leaf', me); bpy.context.collection.objects.link(o); finish(o, (0, 0, 0), (1, 1, 1), m, parent, (0, 0, turn)); k = o.modifiers.new('t', 'SOLIDIFY'); k.thickness = thick
    return o


def frond(length, m, parent, turn):
    """A palm frond seen flat on: a bending rib with a row of pointed leaflets down each side."""
    r = pivot('rib', (0, 0, 0), parent); r.rotation_euler = (0, 0, D(turn)); at = lambda v: (length * v, -.16 * length * v * v, 0); tube([at(v) for v in (0, .35, .7, 1)], m, r, [.022, .017, .012, .004])
    for k in range(17):
        v = .1 + .9 * k / 16; bend = math.degrees(math.atan(-.32 * v)); long = length * .36 * math.sin(math.pi * (.16 + .74 * v)) ** .8
        for side in ((-1, 1) if k < 16 else (0,)):
            q = pivot('leaflet', at(v), r); leaf(long, long * .06, 16, m, q, bend + side * (62 - 34 * v), 4, .5, .004)


def box(loc, size, m, parent=None, turn=0, bevel=.05):
    bpy.ops.mesh.primitive_cube_add(size=1); o = finish(bpy.context.object, loc, (1, 1, 1), m, parent, (0, 0, turn))
    for v in o.data.vertices: v.co = [c * k for c, k in zip(v.co, size)]
    b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3
    return o


def pine(k):
    p = pivot('pine'); tube([(0, 0, -.2), (0, 0, .7)], mat('#6d4a38', .7, 0, 0, 0, 9), p, [.13, .11]); tall = (1, .88, 1.1)[k]
    for q, (z, r, h) in enumerate(((.75, .72, .95), (1.25, .56, .85), (1.72, .38, .8))):
        spike((0, 0, z * tall), r, h, mat(('#2c7a74', '#35877c', '#2a6c70')[k], .6, .1), p); spike((0, 0, z * tall + h * .2), r * .74, h * .66, mat('#f4faff', .5, .15), p)


def crystals(k):
    rng = np.random.default_rng(k)
    for q in range(5):
        a = q * 1.35 + k; d = .0 if q == 0 else .38; h = 1.7 if q == 0 else rng.uniform(.7, 1.15)
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=.24, radius2=.05, depth=h); o = finish(bpy.context.object, (math.cos(a) * d, math.sin(a) * d, h * .4), (1, 1, 1), mat(('#7fd4f2', '#a9e6fa', '#5fb8e6')[q % 3], .08, 1, .3, .12), None, (-math.sin(a) * 24 * (q > 0), math.cos(a) * 24 * (q > 0), 0)); o.data.shade_flat()


def igloo():
    snow, ice = mat('#f7fbff', .6, .1), mat('#bfe0f1', .5, .2); ball((0, 0, .1), (.95, .95, .95), snow)
    for z in (.32, .62):
        w = math.sqrt(.95 ** 2 - (z - .1) ** 2) + .005; bpy.ops.mesh.primitive_torus_add(major_radius=w, minor_radius=.022); finish(bpy.context.object, (0, 0, z), (1, 1, 1), ice, None, (0, 0, 0))
    ball((0, -.85, .12), (.42, .42, .5), snow); ball((0, -1.17, .14), (.28, .12, .36), mat('#2f5876', .7, 0))


def capped(k):
    rock(0, 0, 1, k, ('#7f93a8', '#94a8ba', '#6c8197')[k]); ball((0, 0, .72), (.72, .62, .34), mat('#f7fbff', .6, .1))


def frost(k):
    for q in range(3): ball((q * .22 - .2, (q % 2) * .14, .04), (.2 - q * .03, .16, .12), mat('#ffffff', .6, .1))
    for q in range(4): a = D(q * 90 + k * 30); spike((math.cos(a) * .1, math.sin(a) * .1, .22), .03, .4, mat('#7fa9b8', .6, .05), None, (-math.sin(a) * 26, math.cos(a) * 26, 0))


def palm(k, green=('#2f9a48', '#49b456', '#6cc75c'), fruit='#8a5230'):
    p = pivot('palm'); bark = mat('#a5764c', .75, 0, 0, 0, 9); bend = (.35, -.3, .2)[k]; tall = (2.1, 1.85, 2.2)[k]
    tube([(0, 0, -.2), (bend * .2, 0, tall * .35), (bend * .7, 0, tall * .7), (bend, 0, tall)], bark, p, [.17, .13, .11, .1])
    top = pivot('top', (bend, 0, tall), p)
    for q in range(9): leaf(1.15 + .12 * (q % 2), .2, 100, mat(green[q % 3], .5, .15), top, q * 40 + k * 13, 38 - 14 * (q % 2))
    for q in range(3): ball((math.cos(q * 2.1) * .14, math.sin(q * 2.1) * .14, -.1), .11, mat(fruit, .5, .3), top)


def kapok(k):
    p = pivot('kapok'); bark = mat('#7a5638', .75, 0, 0, 0, 8); tube([(0, 0, -.2), (.04, 0, .7), (0, 0, 1.5)], bark, p, [.26, .17, .14])
    for q in range(4): a = q * 1.57 + .5; tube([(math.cos(a) * .42, math.sin(a) * .42, -.1), (math.cos(a) * .14, math.sin(a) * .14, .5)], bark, p, [.05, .09])
    for q in range(12):
        a = q * 2.4; d = .75 * math.sqrt(q / 12); ball((math.cos(a) * d, math.sin(a) * d * .9, 1.95 - d * .3 + .1 * (q % 3)), (.42, .4, .36), mat(('#1f7f45', '#2f9a4c', '#4bb257')[q % 3], .55, .1), p)
    for q in range(6): a = q * 1.05 + k; ball((math.cos(a) * .85, math.sin(a) * .75, 1.9 + .12 * (q % 2)), .075, mat(('#ff6f91', '#ffd23f')[q % 2], .4, .4), p)


def mossy(k):
    rock(0, 0, 1, k, ('#8a8f7c', '#7a7f70', '#9a9c86')[k]); ball((.05, .05, .66), (.76, .64, .3), mat('#6cab45', .85, 0, 0, 0, 8))


def fern(k):
    p = pivot('fern')
    for q in range(7): leaf(.62, .1, 95, mat(('#3fa049', '#5dbb4f', '#2c8a4a')[(q + k) % 3], .5, .15), p, q * 51 + k * 20, 62)
    if k != 1:
        for q in range(5): a = q * 1.257; ball((math.cos(a) * .1, math.sin(a) * .1, .4), (.085, .085, .045), mat(('#ff5f8f', '#ff8a3c', '#ff8a3c')[k], .4, .3), p)
        ball((0, 0, .43), .06, mat('#ffe066', .4, .3), p); tube([(0, 0, 0), (0, 0, .4)], mat('#3fa049'), p, [.025, .02])


def ruin():
    stone, moss = mat('#a9a58c', .85, 0, 0, 0, 6), mat('#6cab45', .85, 0, 0, 0, 8)
    for q, (w, z) in enumerate(((1.5, .2), (1.1, .58), (.7, .94))): box((0, 0, z), (w, w, .4), stone); box((.05 * q, .06, z + .2), (w * .8, w * .8, .06), moss, None, q * 9)
    box((0, -.36, .98), (.26, .06, .3), mat('#4d4a40', .9, 0)); box((0, -.56, .3), (.4, .5, .5), stone)


def cactus(k):
    p = pivot('cactus'); green = mat(('#4fa05a', '#5fae5c', '#43935a')[k], .55, .15, .1, 0, 14); tall = (2.1, 1.7, 2.3)[k]
    def limb(points, r): tube(points, green, p, [r * .92] + [r] * (len(points) - 2) + [r * .9]); ball(points[-1], r * .93, green, p)
    limb([(0, 0, -.2), (0, 0, tall * .5), (0, 0, tall)], .24)
    limb([(.1, 0, tall * .42), (.5, 0, tall * .42), (.62, 0, tall * .55), (.62, 0, tall * .82)], .14)
    if k != 1: limb([(-.1, 0, tall * .55), (-.44, 0, tall * .55), (-.55, 0, tall * .66), (-.55, 0, tall * .9)], .13)
    for x, z in ((0, tall + .22), (.62, tall * .82 + .13)): ball((x, 0, z), (.1, .1, .06), mat('#ff6f9c', .4, .3), p)


def scrub(k):
    p = pivot('scrub')
    if k == 1:
        ball((0, 0, .2), (.3, .3, .28), mat('#5fa862', .55, .15, .1, 0, 16), p); ball((0, 0, .47), (.1, .1, .06), mat('#ffd23f', .4, .3), p); return
    for q in range(9): a = D(q * 40); spike((math.cos(a) * .12, math.sin(a) * .12, .2), .035, .5, mat(('#c9a04a', '#a98a3f', '#d8b765')[q % 3], .7, 0), p, (-math.sin(a) * 38, math.cos(a) * 38, 0))


def arch():
    m = mat('#c4623a', .8, 0, 0, 0, 4); tube([(-.8, 0, -.2), (-.72, 0, .7), (-.3, 0, 1.35), (.35, 0, 1.4), (.75, 0, .75), (.85, 0, -.2)], m, None, [.34, .27, .24, .26, .27, .36])
    for x, z in ((-.76, .42), (.79, .42)): bpy.ops.mesh.primitive_torus_add(major_radius=.28, minor_radius=.045); finish(bpy.context.object, (x, 0, z), (1, 1, 1), mat('#e59a62', .8, 0), None, (0, 0, 0))


def scenery():
    """Three trees, stones and tufts, and one landmark, for whichever biome is being painted."""
    three = lambda build: [gather(lambda k=k: build(k)) for k in range(3)]
    if BIOME == 'tundra': return dict(trees=[gather(lambda: pine(0)), gather(lambda: crystals(1)), gather(lambda: pine(2))], stones=three(capped), grass=three(frost), mound=gather(igloo))
    if BIOME == 'jungle': return dict(trees=[gather(lambda: palm(0)), gather(lambda: kapok(1)), gather(lambda: palm(2))], stones=three(mossy), grass=three(fern), mound=gather(ruin))
    if BIOME == 'desert': return dict(trees=[gather(lambda: cactus(0)), gather(lambda: palm(1, ('#7fae4a', '#93bd55', '#6d9c46'), '#c9622f')), gather(lambda: cactus(2))], stones=three(lambda k: rock(0, 0, 1, k, ('#c9683f', '#b3522f', '#dc8a58')[k])), grass=three(scrub), mound=gather(arch))
    return dict(
        trees=three(lambda k: acacia(0, 0, 1, k)), stones=three(lambda k: rock(0, 0, 1, k, ('#c98a62', '#a9694f', '#dca67c')[k])), grass=three(lambda k: tuft(0, 0, 1, k)),
        mound=gather(lambda: [ball((0, 0, .3), (.55, .5, .5), mat('#b5633f', .8, 0, 0, 0, 4)), ball((.05, 0, .85), (.38, .35, .5), mat('#cf7c4c', .8, 0, 0, 0, 4)), ball((-.02, 0, 1.35), (.22, .2, .35), mat('#e29a62', .8, 0, 0, 0, 4))]))


class Paint:
    """Ground whose colour is chosen after rendering: `edge` and `top` can each be black or grey."""
    def __init__(self, name, gloss=(.36, .35, .12)):
        self.mats = [mat('#000001', *a).copy() for a in (gloss, (.6, .1, .12, 0, 4))]; self.name = name
    def set(self, edge, top, glow=None):
        for m, v in zip(self.mats, (edge, top)):
            b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (v, v, v, 1); b.inputs['Emission Color'].default_value = (*(glow or (0, 0, 0)), 1); b.inputs['Emission Strength'].default_value = 1 if glow else 0
            for k in ('Coat Weight', 'Specular IOR Level'):
                if 'keep' + k not in m: m['keep' + k] = b.inputs[k].default_value
                b.inputs[k].default_value = 0 if glow else m['keep' + k]


to_linear = lambda c: np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)
to_screen = lambda c: (lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055))(np.clip(c, 0, 1))
GREY = .5


def tinted(plain, edge, top, tints):
    """Light adds up, so one plain picture and two part-lit ones give the ground in any colours."""
    e, t = [np.array(srgb(c)[:3]) for c in tints]; wash, much = LAND['wash']; t = t + (np.array(srgb(wash)[:3]) - t) * much
    a = to_linear(plain[..., :3]); out = a + (to_linear(edge[..., :3]) - a) * e / GREY + (to_linear(top[..., :3]) - a) * t / GREY
    return np.concatenate([to_screen(out), plain[..., 3:]], -1).astype(np.float32)


def dye(who): return [m if not isinstance(m, str) else None for m in who.mats] if isinstance(who, Paint) else [mat(who[0]), mat(who[1], .6, .1, 0, 0, 4)]


GAP, RIM, ROUND = .2, .34, .5            # Clear ground on each side of a border, the width of the coloured rim, and how round the corners are.


def shape(mask, inset, soft):
    """A smooth loop a little way inside a mask of cells, in map units: every edge stays put, and corners turn into curves."""
    pad = 40; r = int(soft * 40); k = np.exp(-.5 * (np.arange(-r, r + 1) / (soft * 10)) ** 2); k /= k.sum(); f = np.pad(mask.astype(float), pad)
    for ax in (0, 1): f = np.apply_along_axis(lambda c: np.convolve(c, k, 'same'), ax, f)
    # Blurring a straight edge gives this height at `inset` from it, so following that height keeps an even distance.
    level = .5 * (1 + math.erf(inset / soft / math.sqrt(2))); gy, gx = np.gradient(f); on = f > level; h, w = f.shape
    y0, x0 = np.argwhere(on)[0]; here, heading, loop = (y0, x0), 0, []
    # Walk round the outside, always keeping land on the right-hand side.
    turns = ((0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1)); first = None
    while True:
        for q in range(8):
            d = (heading + 5 + q) % 8; y, x = here[0] + turns[d][0], here[1] + turns[d][1]
            if on[y, x]: break
        if first == (here, d): break
        first = first or (here, d); loop.append(here); here, heading = (y, x), d
    p = np.array(loop, float)
    def look(a, p):
        y, x = np.floor(p).astype(int).T; v, u = (p - np.floor(p)).T
        return a[y, x] * (1 - v) * (1 - u) + a[y, x + 1] * (1 - v) * u + a[y + 1, x] * v * (1 - u) + a[y + 1, x + 1] * v * u
    def settle(p, times):
        for _ in range(times):
            g = np.stack([look(gy, p), look(gx, p)], 1); p = p + np.clip(((level - look(f, p)) / np.maximum((g * g).sum(1), 1e-7))[:, None] * g, -.5, .5)
        return p
    p = settle(p, 8)
    # Space the points evenly.
    for _ in range(2):
        q = np.vstack([p, p[:1]]); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]); n = max(48, int(s[-1] / 1.6)); at = np.linspace(0, s[-1], n, endpoint=False)
        p = settle(np.stack([np.interp(at, s, q[:, c]) for c in (0, 1)], 1), 4)
    return np.stack([(p[:, 1] + .5 - pad - 176) / 10, (82 - p[:, 0] - .5 + pad) / 10], 1)[::-1]


def territory(cells, i, tints, kit, h, foot):
    """One patch of land with its scenery, on a pivot so that it can rise."""
    edge, top = dye(tints); mask = cells == i; root = pivot('land'); made = []
    # An even groove runs between neighbours, so that no edge ever covers the next.
    line, inner = shape(mask, GAP, ROUND), shape(mask, GAP + RIM, ROUND); ctr = line.mean(0)
    made.append(slab(line, foot, h - .2, .1, mat(LAND['cliff'], .8, 0, 0, 0, 2.5)))
    for z in np.arange(h * .45, foot, -1.1): made.append(slab(ctr + (line - ctr) * .985, z, z + .16, .07, mat(LAND['band'], .8, 0, 0)))
    made += [slab(line, h - .3, h, .035, edge), slab(inner, h - .1, h + .04, .02, top)]
    z = h + .05; ys, xs = np.nonzero(mask); x0, y0 = (xs.mean() - 176) / 10, (82 - ys.mean()) / 10
    rng = np.random.default_rng(50 + i); r = 7; inner = np.zeros_like(mask); placed = []
    inner[r:-r, r:-r] = np.logical_and.reduce([mask[r + dy:mask.shape[0] - r + dy, r + dx:mask.shape[1] - r + dx] for dx, dy in ((-r, 0), (r, 0), (0, -r), (0, r), (-5, -5), (5, 5), (-5, 5), (5, -5))])
    cy, cx = np.nonzero(inner)
    for _ in range(400):
        if len(placed) >= 6 or not len(cx): break
        k = rng.integers(len(cx)); x, y = (cx[k] - 176) / 10, (82 - cy[k]) / 10; q = len(placed)
        # Room for eight animals, and nothing tall in front of them.
        if (abs(x - x0) < 1.9 and -1.3 < y - y0 < 1.3) or any(math.hypot(x - a, y - b) < .8 for a, b in placed): continue
        if q < 3 and y < y0 + .2 and abs(x - x0) < 2.5: q = 4
        placed.append((x, y)); a = rng.uniform(0, 360)
        if q < 2: made.append(copy(kit['trees'][(i + q) % 3], x, y, z, rng.uniform(.5, .64), a))
        elif q == 2: made.append(copy(kit['mound'] if i % 3 == 0 else kit['stones'][i % 3], x, y, z, .55 if i % 3 == 0 else .36, a))
        elif q == 3: made.append(copy(kit['stones'][(i + 1) % 3], x, y, z, .25, a))
        else: made.append(copy(kit['grass'][q % 3], x, y, z, rng.uniform(.6, .9), a))
    for o in made: o.parent = root
    return root, made


def island(cells, kit):
    land = cells != -1
    bpy.ops.mesh.primitive_plane_add(size=400); finish(bpy.context.object, (0, 0, -.55), (1, 1, 1), mat(LAND['sea'][0], *LAND['sea'][1:], 0, 0, 55), None, (0, 0, 0))
    shore = outline(land, 0, 7); mid = shore.mean(0)
    reach = lambda d: mid + (shore - mid) * (1 + d / np.linalg.norm(shore - mid, axis=1, keepdims=True))
    slab(reach(1.75), -.7, -.50, .05, mat(LAND['shallow'], *(LAND['sea'][1:] if BIOME == 'desert' else (.15, .6)), 0)); slab(reach(1.15), -.7, -.44, .05, mat(LAND['foam'], .5, .1, 0)); slab(reach(.85), -.8, -.12, .16, mat(LAND['shore'], .85, 0, 0, 0, 5))
    slab(outline(land, 0, 5), -.4, .12, .12, mat(LAND['bed'], .8, 0, 0, 0, 3)); slab(outline(cells == -2, .3, 5), .0, .75, .04, mat(LAND['lake'], .06, 1, 0))
    rng = np.random.default_rng(5)
    for k in range(0, len(shore), 23):
        x, y = reach(1.0 + (k % 7) * .12)[k]; copy(kit['stones'][k % 3], x, y, -.45, rng.uniform(.25, .55), k * 40)
    for k in range(26):
        a = k * 2.4; d = 1.22 + .5 * ((k * 7) % 11) / 11; ball((math.cos(a) * 17 * d, math.sin(a) * 9.4 * d, -.56), *rough_water(k))


def rough_water(k):
    """What breaks up the flat surroundings: ripples, ice floes or dunes."""
    m, turn = mat(LAND['ripple'], .5, .1, 0), (0, 0, (k * 37) % 24 - 12)
    if BIOME == 'tundra': return (.55 + .5 * (k % 3), .4 + .22 * (k % 2), .12), m, None, turn
    if BIOME == 'desert': return (3.2 + (k % 4), .95 + .3 * (k % 3), .42 + .12 * (k % 3)), mat(('#e8b470', '#e0a964', '#edbc7a')[k % 3], .95, 0, 0, 0, 1.5), None, turn
    return (.75, .13, .08), m, None, turn


if JOB == 'board':
    cells, centres = grid(); wipe(); s = stage(1920, 1080, 24 if DRAFT else 90, False); quick(s, 32 if DRAFT else 96)
    daylight(); camera(MAP_CAM[0], MAP_CAM[1], lens=MAP_CAM[2]); kit = scenery(); island(cells, kit)
    for i in range(len(centres)):
        # Level land shades the ground, but is drawn by the game.
        for o in territory(cells, i, LAND['bare'], kit, LEVEL, -.1)[1]: o.visible_camera = DRAFT
    save(grab(os.path.join(OUT, 'cell-board.png')), os.path.join(OUT, 'board.webp'), quality=92)

if JOB == 'tiles':
    import json
    from bpy_extras.object_utils import world_to_camera_view
    cells, centres = grid(); wipe(); s = stage(1920, 1080, 20, True); quick(s, 12 if DRAFT else 48); daylight(); camera(MAP_CAM[0], MAP_CAM[1], lens=MAP_CAM[2]); kit = scenery(); boxes = []; paint = Paint('land')
    bpy.ops.mesh.primitive_plane_add(size=300); g = finish(bpy.context.object, (0, 0, .12), (1, 1, 1), mat(LAND['bed'], .8, 0, 0), None, (0, 0, 0)); g.is_holdout = True
    im = bpy.data.images.load(os.path.join(OUT, 'board.webp')); menu = np.empty(1920 * 1080 * 4, np.float32); im.pixels.foreach_get(menu); menu = menu.reshape(1080, 1920, 4); fronts = []
    for i in range(len(centres)):
        root, made = territory(cells, i, paint, kit, LEVEL, -LIFT - .2)
        line = shape(cells == i, GAP, ROUND); bpy.context.view_layer.update()
        pts = [world_to_camera_view(s, s.camera, Vector((x, y, z))) for x, y in line for z in (.1, LEVEL + LIFT + 1.75)]
        # Trees overhang a little, so leave a margin.
        x0, x1 = [int(f(p.x for p in pts) * 1920) + d for f, d in ((min, -26), (max, 26))]; y0, y1 = [int(f(p.y for p in pts) * 1080) + d for f, d in ((min, -8), (max, 8))]
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(1920, x1), min(1080, y1)
        r = s.render; r.use_border = r.use_crop_to_border = True
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / 1920, x1 / 1920, y0 / 1080, y1 / 1080
        strips = [[], [], []]
        for k in range(STEPS):
            root.location.z = LIFT * k / (STEPS - 1)
            for strip, look in zip(strips, ((0, 0), (GREY, 0), (0, GREY))): paint.set(*look); strip.append(grab(os.path.join(OUT, 'cell-tile.png')))
        h, w = strips[0][0].shape[:2]; parts = [np.concatenate(q, 1) for q in strips]; boxes.append([x0, 1080 - y0 - h, w, h])
        for name, tints in {**TINTS, 'bare': LAND['bare']}.items(): save(tinted(*parts, tints), os.path.join(OUT, f'land-{i}-{name}.webp'), quality=84)
        fronts.append((ORDER[i], x0, y0, tinted(*[q[0] for q in strips], TINTS[HOME[BIOME][i % 2]])))
        for o in made + [root]: bpy.data.objects.remove(o, do_unlink=True)
    json.dump(boxes, open(os.path.join(OUT, 'land.json'), 'w'))
    # One still of the whole map, for the menu.
    for _, x, y, a in sorted(fronts, key=lambda f: f[0]): h, w = a.shape[:2]; at = menu[y:y + h, x:x + w]; at[..., :3] += (a[..., :3] - at[..., :3]) * a[..., 3:]
    save(menu, os.path.join(OUT, 'menu.webp'), quality=86)

if JOB == 'views':
    # Camera height in degrees, and which way they face.
    for name, build in chosen():
        for view, look in {'front': None, 'near': (28, 222), 'far': (12, 28), 'map': (39, 16), 'duel': None}.items():
            if any(o in VIEWS for o in ONLY) and view not in ONLY: continue
            wipe(); cast_stage(VIEWS[view][0], 16 if DRAFT else 64); cam = bpy.context.scene.camera; t = build(); turn = 0
            if look: up, yaw = look; cam.location = (0, -9 * math.cos(D(up)), 1.12 + 9 * math.sin(D(up))); cam.rotation_euler = (D(90 - up), 0, 0); turn = D(yaw - t.yaw)
            save(sheet(name, view, t, turn), os.path.join(OUT, f'{name}{"" if view == "front" else "-" + view}.webp'), quality=90)

def lowland(cells, centres, kit, spots):
    """The rest of the map lies level, far below the battle."""
    before = set(bpy.data.objects); island(cells, kit)
    for i in range(len(centres)): territory(cells, i, TINTS[HOME[BIOME][i % 2]], kit, LEVEL, -.1)
    low = pivot('low', (0, 21, -8.5)); low.scale = (1.9,) * 3
    for o in set(bpy.data.objects) - before - {low}:
        if o.parent is None: o.parent = low
    # Far-off islands, paler the further away they are.
    rng = np.random.default_rng(list(LANDS).index(BIOME) + 3); air = np.array(srgb(LAND['sky'][0][1])[:3]); sea = np.array(srgb(LAND['sea'][0])[:3])
    for k in range(9):
        far = (150, 205, 270)[k % 3]; x = (k - 4) * far * .15 + rng.uniform(-9, 9); wide, tall = far * rng.uniform(.05, .11), far * rng.uniform(.010, .024)
        m = mat('#%02x%02x%02x' % tuple(int(v * 255) for v in to_screen((np.array(srgb(LAND['cliff'])[:3]) * .35 + sea * .65) * (1.05 - far / 300) + air * (far / 300 - .05))), 1, 0, 0)
        for q in range(4): ball((x + rng.uniform(-.8, .8) * wide, far, -9.4), (wide * rng.uniform(.3, .75), 5, tall * rng.uniform(.5, 1)), m)
    # Nothing down there may poke out through the cliffs.
    bpy.context.view_layer.update()
    for o in list(bpy.data.objects):
        q = o.matrix_world.translation
        if o.name.startswith('copy') and any(abs(q.x - x) < 9 and abs(q.y - y) < 6.5 for x, y in spots): bpy.data.objects.remove(o, do_unlink=True)


def platform(cut, who, kit):
    """One tall territory on a pivot, dressed with its scenery. Its rim is the same width all the way round."""
    before = set(bpy.data.objects); edge, top = dye(who); cliff, band = mat(LAND['cliff'], .85, 0, 0, 0, 2.5), mat(LAND['band'], .85, 0, 0, 0, 2.5)
    slab(cut['line'], -9, -.25, .06, cliff)
    for z, tall in ((-1.15, .2), (-1.75, .1), (-3.1, .3), (-4.9, .16), (-6.3, .3)): slab(cut['proud'], z - tall, z, .035, band)
    slab(cut['lip'], -.46, 0, .11, edge); slab(cut['inner'], -.12, .06, .045, top)
    for x, y, kind, k, sz in cut['spots']: copy(kit[kind][k], x, y, .06, sz, k * 70)
    root = pivot('platform')
    for o in set(bpy.data.objects) - before - {root}:
        if o.parent is None: o.parent = root
    return root


def heavens(coord, stops):
    """A painted sky that only the camera sees; the land keeps its own light. Returns the ramp and the light."""
    s = bpy.context.scene; n, l = s.world.node_tree.nodes, s.world.node_tree.links
    tc, sep, ramp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB')
    l.new(tc.outputs[coord], sep.inputs[0]); l.new(sep.outputs['Y' if coord == 'Window' else 'Z'], ramp.inputs[0]); e = ramp.color_ramp.elements
    while len(e) < len(stops): e.new(.5)
    for q, (at, c) in zip(e, stops): q.position, q.color = at, srgb(c)
    sky, lit, mix, path = n['Background'], n.new('ShaderNodeBackground'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeLightPath')
    l.new(ramp.outputs[0], sky.inputs[0]); lit.inputs[0].default_value = srgb('#cfe6ff'); lit.inputs[1].default_value = .7
    l.new(path.outputs['Is Camera Ray'], mix.inputs[0]); l.new(lit.outputs[0], mix.inputs[1]); l.new(sky.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], n['World Output'].inputs[0])
    return ramp, lit


# The battle's land when its halves are together: how far each half slides to get there, the middle, the reach, and the middle of the seam.
DOCK = dict(near=(-2.3, 3.3), far=(3.2, -4.6), mid=(-.45, 4.0), reach=(7.7, 6.3), seam=(-.4, 2.9))
# What stands on it, clear of everywhere the animals fight.
DRESSING = ((-6.7, 7.2, 'trees', 0, .95), (1.6, 9.1, 'trees', 1, .8), (-7.0, 5.3, 'stones', 1, .36), (4.4, 7.7, 'stones', 0, .3), (-1.2, 9.4, 'grass', 0, 1), (-5.9, 6.1, 'grass', 1, .9), (3.4, 8.8, 'grass', 2, .8),
            (5.7, 5.4, 'grass', 0, 1), (5.4, .3, 'stones', 2, .32), (4.5, -.6, 'grass', 1, .9), (-2.3, -.4, 'grass', 2, .8), (3.3, -1.1, 'grass', 0, .7))


def docked():
    """One landmass cut in two along a gentle curve. Both halves leave the same clear ground beside it, so their rims run side by side and never cross."""
    yy, xx = np.mgrid[0:420, 0:352]; X, Y = (xx - 176) / 10, (82 - yy) / 10 + 14; (mx, my), (rx, ry), (sx, sy) = DOCK['mid'], DOCK['reach'], DOCK['seam']
    dx, dy = (X - mx) / rx, (Y - my) / ry; turn = np.arctan2(dy, dx); q = list(LANDS).index(BIOME)
    land = (np.abs(dx) ** 2.7 + np.abs(dy) ** 2.7) ** (1 / 2.7) < 1 + .022 * np.sin(3 * turn + q * 1.7) + .016 * np.sin(5 * turn + q * 2.3)
    u = np.array(DOCK['far'], float) - DOCK['near']; u /= -np.linalg.norm(u); along, across = (X - sx) * u[0] + (Y - sy) * u[1], (Y - sy) * u[0] - (X - sx) * u[1]
    split = along < .42 * np.sin(across * .5 + q) - .42 * math.sin(q); out = {}
    for name, mask in (('near', land & split), ('far', land & ~split)):
        slid = np.array(DOCK[name]); loop = lambda inset: shape(mask, inset, .75) + np.array([0, 14]) - slid
        mine = lambda x, y: mask[int(round(82 - (y - 14) * 10)), int(round(x * 10 + 176))]
        out[name] = dict(line=loop(.13), proud=loop(.10), lip=loop(.08), inner=loop(.08 + .40), spots=[(x - slid[0], y - slid[1], *rest) for x, y, *rest in DRESSING if mine(x, y)])
    return out


if JOB == 'join':
    import json
    cells, centres = grid(); near, far = SPOTS['full']; cuts = docked(); slides = [np.array(DOCK[q], float) for q in ('near', 'far')]
    # They gather speed and stop dead when they touch.
    steps = [(k / (JOIN - 1)) ** 2 for k in range(JOIN)]
    wipe(); s = stage(1920, 1080, 20, False); quick(s, 16 if DRAFT else 48); daylight(); camera(*FACE_CAM, lens=32); kit = scenery(); paints = [Paint('near', (.5, .12, .05)), Paint('far', (.5, .12, .05))]
    lowland(cells, centres, kit, (near, far, np.array(near) + slides[0], np.array(far) + slides[1]))
    roots = [platform(cuts[q], paints[i], kit) for i, q in enumerate(('near', 'far'))]; heavens('Window', LAND['sky']); lamps = [o for o in bpy.data.objects if o.type == 'LIGHT']
    everything = [m for m in bpy.data.materials if m.use_nodes and m not in paints[0].mats + paints[1].mats]; black = bpy.data.materials.new('black'); black.use_nodes = True
    def shot(edge, top):
        for q in paints: q.set(edge, top)
        return grab(os.path.join(OUT, 'cell-join.png'))
    def cover():
        """Which pixels belong to the near ground (red) and the far ground (green)."""
        swap = [(slot, slot.material) for o in bpy.data.objects if o.type in ('MESH', 'CURVE') for slot in o.material_slots if slot.material not in paints[0].mats + paints[1].mats]
        b = black.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Specular IOR Level'].default_value = 0
        for slot, _ in swap: slot.material = black
        for o in lamps: o.hide_render = True
        keep = s.world; s.world = None
        for q, c in zip(paints, ((1, 0, 0), (0, 1, 0))): q.set(0, 0, c)
        a = to_linear(grab(os.path.join(OUT, 'cell-join.png'))); s.world = keep
        for slot, m in swap: slot.material = m
        for o in lamps: o.hide_render = False
        return a[..., 0], a[..., 1]
    boxes = dict(near={}, far={})
    for k in ((0, JOIN - 1) if DRAFT else range(JOIN)):
        still = k in (0, JOIN - 1); s.render.resolution_percentage = 100 if still else 67; q = 90 if still else 82
        for r, d in zip(roots, slides): r.location = (d[0] * steps[k], d[1] * steps[k], 0)
        plain, edge, top = shot(0, 0), shot(GREY, 0), shot(0, GREY); masks = cover()
        save(tinted(plain, edge, top, LAND['bare']), os.path.join(OUT, f'join-{k}.webp'), quality=q)
        for side, mine, theirs in (('near', *masks), ('far', *masks[::-1])):
            # Whole pixels, except along the seam, where the two share.
            alpha = np.where(mine > .004, np.where(theirs > .004, mine / (mine + theirs + 1e-6), 1), 0)
            ys, xs = np.nonzero(alpha); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1; h, w = alpha.shape; cut = np.s_[y0:y1, x0:x1]
            boxes[side][k] = [float(v) for v in (x0 / w, 1 - y1 / h, (x1 - x0) / w, (y1 - y0) / h)]
            for name, tints in TINTS.items(): a = tinted(plain[cut], edge[cut], top[cut], tints); a[..., 3] = alpha[cut]; a[alpha[cut] == 0] = 0; save(a, os.path.join(OUT, f'{side}-{name}-{k}.webp'), quality=q)
    # How far each platform has slid, where they touch, the ground inside each rim before sliding, and where each picture of owned ground goes.
    ground = {q: [[round(float(v), 2) for v in p] for p in cut['inner'][::6]] for q, cut in cuts.items()}
    json.dump(dict(near=[[float(c * t) for c in slides[0]] for t in steps], far=[[float(c * t) for c in slides[1]] for t in steps], meet=list(DOCK['seam']), ground=ground, boxes={q: [b[k] for k in sorted(b)] for q, b in boxes.items()}), open(os.path.join(OUT, 'join.json'), 'w'))

def bird(kit_mat):
    b = pivot('bird'); ball((0, 0, 0), (.30, .1, .09), kit_mat, b); wings = []
    for side in (-1, 1):
        w = pivot('wing', (0, side * .05, .03), b); wings.append(w); ball((-.04, side * .34, 0), (.13, .36, .025), kit_mat, w, (0, 0, side * 14))
    return b, wings


# Where each opening starts from, what it first looks at, how it swings up to the map, and its light before and after.
FILMS = {
    'savanna': dict(start=(-7.5, -14.2, 3.05), drift=(5, 2, 0), look=(1.5, 12, 3.4), pan=(3, 0, 0), swing=(-5, 3, 5), sky=(('#ffb45e', '#ff8f73', '#7d6fb5'), ('#d8f3fb', '#a9defa', '#6cc3ee')), low='#ff9a4a', haze='#e5a9b8', disc=('#ffe9a8', 100, 380), power=3.0),
    'tundra': dict(start=(8.5, -15, 2.4), drift=(-4, 2, 0), look=(-1, 12, 5.6), pan=(-2, 0, 0), swing=(6, 1, 4), sky=(('#3f62a8', '#24407f', '#0f1c4a'), ('#e6f1f8', '#c2dcf0', '#9cc4e6')), low='#8fa8ff', haze='#6f8fe0', disc=('#eef4ff', 46, 700), power=1.5),
    'jungle': dict(start=(7, -13.4, 2.9), drift=(-3, 1.5, .3), look=(-2, 12, 2.8), pan=(-2, 0, 0), swing=(7, 4, 3), sky=(('#fff0b0', '#c4dfa0', '#6fb79c'), ('#e4f6dc', '#b8e8d4', '#7fd0c4')), low='#ffd070', haze='#b9d98f', disc=('#fff6c8', 80, -420), power=2.4),
    'desert': dict(start=(0, -23, 1.7), drift=(0, 5, .4), look=(0, 12, 2.6), pan=(0, 0, 0), swing=(-8, -2, 2), sky=(('#ffc65c', '#f2803f', '#a8405a'), ('#fdeccb', '#cfe2dc', '#7cc4e6')), low='#ff7a35', haze='#e8946a', disc=('#ffdf8a', 190, 0), power=3.2),
}


def specks(n, size, m, seed=3):
    """Snow, fireflies or blown sand: one mesh of tiny diamonds. Returns their places and a way to move them."""
    rng = np.random.default_rng(seed); at = rng.uniform((-20, -34, 0), (20, 14, 26), (n, 3)); gem = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float) * size
    f = np.array([(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]); me = bpy.data.meshes.new('specks'); me.from_pydata((at[:, None] + gem).reshape(-1, 3).tolist(), [], (np.arange(n)[:, None, None] * 6 + f).reshape(-1, 3).tolist())
    me.materials.append(m); o = bpy.data.objects.new('specks', me); bpy.context.collection.objects.link(o); o.visible_shadow = False
    def move(p, stretch=(1, 1, 1)): me.vertices.foreach_set('co', (p[:, None] + gem * stretch).astype(np.float32).ravel()); me.update()
    return at, move


def aurora(k):
    """A curtain of light, bright at its foot and fading upwards."""
    m = bpy.data.materials.new('aurora'); m.use_nodes = True; m.surface_render_method = 'BLENDED'; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    uv, rays, ramp, hue, em, clear, mix, out = [n.new(q) for q in ('ShaderNodeAttribute', 'ShaderNodeAttribute', 'ShaderNodeValToRGB', 'ShaderNodeValToRGB', 'ShaderNodeEmission', 'ShaderNodeBsdfTransparent', 'ShaderNodeMixShader', 'ShaderNodeOutputMaterial')]
    uv.attribute_name, rays.attribute_name = 'rise', 'rays'
    for q, stops in ((ramp, ((0, 0), (.16, .7), (.42, .3), (1, 0))), (hue, ((0, '#7dffb2'), (.45, '#3fe0c4'), (1, '#a46cff')))):
        l.new(uv.outputs['Fac'], q.inputs[0]); e = q.color_ramp.elements
        while len(e) < len(stops): e.new(.5)
        for w, (at, c) in zip(e, stops): w.position, w.color = at, srgb(c) if isinstance(c, str) else (c, c, c, 1)
    fade = n.new('ShaderNodeMath'); fade.operation = 'MULTIPLY'; thin = n.new('ShaderNodeMath'); thin.operation = 'MULTIPLY'; l.new(ramp.outputs[0], thin.inputs[0]); l.new(rays.outputs['Fac'], thin.inputs[1]); l.new(thin.outputs[0], fade.inputs[0]); l.new(hue.outputs[0], em.inputs[0]); em.inputs[1].default_value = 1.5
    l.new(fade.outputs[0], mix.inputs[0]); l.new(clear.outputs[0], mix.inputs[1]); l.new(em.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], out.inputs[0])
    N, H = 420, 8; me = bpy.data.meshes.new('aurora'); i = np.arange(N * H).reshape(H, N); me.from_pydata([(0, 0, 0)] * (N * H), [], np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4).tolist()); me.materials.append(m)
    v = np.linspace(0, 1, H)[:, None]; rise, ray = [me.attributes.new(q, 'FLOAT', 'POINT') for q in ('rise', 'rays')]; rise.data.foreach_set('value', np.repeat(v, N, 1).astype(np.float32).ravel())
    o = bpy.data.objects.new('aurora', me); bpy.context.collection.objects.link(o); o.visible_shadow = o.visible_diffuse = False; u = np.linspace(-1, 1, N)
    def move(t, strength):
        x = u * 2600 + 150 * np.sin(u * 9 + t * 3 + k * 2); y = 900 + k * 160 + 150 * np.sin(u * 14 - t * 4 + k); z = 90 + k * 50 + 30 * np.sin(u * 11 + t * 5 + k); tall = 300 + 90 * np.sin(u * 17 + t * 6 + k * 3)
        me.vertices.foreach_set('co', np.stack([x + 40 * v, y + 0 * v, z + tall * v], -1).astype(np.float32).ravel())
        glow = .55 + .25 * np.sin(u * 61 + t * 9 + k) + .2 * np.sin(u * 143 - t * 14 + k * 2); glow = glow * np.clip(.5 + .8 * np.sin(u * 6.3 + k * 2.2 + t), .08, 1)
        ray.data.foreach_set('value', np.repeat(glow[None], H, 0).astype(np.float32).ravel()); me.update(); fade.inputs[1].default_value = strength; o.hide_render = strength < .01
    return move


if JOB == 'intro':
    # From low over the surroundings, up and back to exactly where the map is seen from.
    FRAMES, W, H = 130, 1600, 900
    cells, centres = grid(); film = FILMS[BIOME]; wipe(); s = stage(W, H, 14, False); kit = scenery(); quick(s, 24)
    if DRAFT: s.render.resolution_percentage = 40
    island(cells, kit); lands = [territory(cells, i, LAND['bare'], kit, LEVEL, -2)[0] for i in range(len(centres))]
    light('SUN', (0, 0, 9), (0, 0, 0), 3, '#ffffff', 5); sun = next(o for o in bpy.data.objects if o.type == 'LIGHT')
    camera((0, -9, 3), (0, 0, 2), lens=30); cam = s.camera; cam.data.clip_end = 6000
    next(o for o in bpy.data.objects if o.name.startswith('Plane')).scale = (12, 12, 1)
    colour, big, aside = film['disc']; disc = ball((0, 0, 0), (big,) * 3, mat(colour, 1, 0, 0, 3)); disc.visible_diffuse = disc.visible_shadow = False
    ramp, lit = heavens('Generated', ((0, '#ffffff'), (.12, '#ffffff'), (.45, '#ffffff')))
    ease = lambda t: (lambda c: c * c * c * (c * (c * 6 - 15) + 10))(min(1, max(0, t)))
    mix = lambda a, b, t: [p + (q - p) * t for p, q in zip(a, b)]
    feathers = {'savanna': ['#4a2c34'] * 7, 'tundra': ['#f4f8ff'] * 7, 'jungle': ['#e8432f', '#2f8fe0', '#ffc62e', '#e8432f', '#35b26a'], 'desert': ['#4a2a26'] * 3}[BIOME]; flock = [bird(mat(c, .8, 0, 0)) for c in feathers]
    if BIOME == 'tundra': curtains = [aurora(k) for k in range(3)]; at, drifts = specks(900, .04, mat('#ffffff', .8, 0, 0, .35))
    if BIOME == 'desert':
        at, drifts = specks(700, .03, mat('#f7cf93', .9, 0, 0, .25)); weeds = []
        for k in range(3):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=.5); o = finish(bpy.context.object, (0, 0, 0), (1, 1, 1), mat('#a87a3e', .9, 0, 0), None, (0, 0, 0)); w = o.modifiers.new('w', 'WIREFRAME'); w.thickness = .05; weeds.append(o)
    if BIOME == 'jungle':
        at, drifts = specks(260, .035, mat('#ffe97a', .5, 0, 0, 5)); fronds = []
        for k in range(8):
            # Fronds hang close to the lens, then are pushed aside.
            side = -1 if k % 2 else 1; q = pivot('frond', (side * (1.42 + .1 * (k % 3)), 1.0 - k * .28, -1.9 - .06 * k), cam); frond(1.2 + .1 * (k % 3), mat(('#2a8c4a', '#43b558', '#1f7a45', '#35a050')[k // 2 % 4], .45, .3), q, 90 + side * 90 + side * (20 - k * 6)); fronds.append((q, side))
    # The order in which the land wakes.
    xs, ys = np.array([(c['x'], c['y']) for c in centres]).T
    late = {'savanna': np.arange(12.), 'tundra': np.hypot(xs - 176, (ys - 82) * 1.6), 'jungle': np.random.default_rng(4).permutation(12).astype(float), 'desert': -xs}[BIOME]; late = (late - late.min()) / (late.max() - late.min()) * .187
    dawn, day = film['sky']; first, last = [int(o) for o in ONLY[1:3]] if len(ONLY) > 2 else (0, FRAMES)
    for f in ((0, 24, 50, 72, 95, 129) if DRAFT else range(first, last)):
        path = os.path.join(OUT, f'{f:04d}.png')
        if os.path.exists(path) and not DRAFT: continue
        t = f / (FRAMES - 1); up = ease((t - .27) / .66); lit_t = ease((t - .15) / .7); drift = min(t, .5)
        a, b = Vector(film['start']) + drift * Vector(film['drift']), Vector(MAP_CAM[0]); swing = Vector(film['swing']) * math.sin(math.pi * up)
        p = a.lerp(b, up) + swing; look = (Vector(film['look']) + drift * Vector(film['pan'])).lerp(Vector(MAP_CAM[1]), ease((t - .24) / .62))
        cam.location = p; cam.rotation_euler = (look - p).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 30 + (MAP_CAM[2] - 30) * up
        # The sun climbs from the horizon, and its light swings round to midday.
        disc.location = p + Vector((aside, 1850, -25 + 165 * ease(t * 1.5) + (260 if BIOME == 'tundra' else 0))); q = Vector((3.2, 15.6, 3.8)).lerp(Vector((-9, -7, 13)), lit_t)
        sun.location = q; sun.rotation_euler = (-q).to_track_quat('-Z', 'Y').to_euler(); sun.data.energy = film['power'] + (LAND['sun'][1] - film['power']) * lit_t; sun.data.color = mix(srgb(film['low']), srgb(LAND['sun'][0]), lit_t)[:3]
        for e, c0, c1 in zip(ramp.color_ramp.elements, dawn, day): e.color = mix(srgb(c0), srgb(c1), lit_t)
        lit.inputs[0].default_value = mix(srgb(film['haze']), srgb('#cfe6ff'), lit_t); lit.inputs[1].default_value = .55 + .15 * lit_t
        for k, (o, wings) in enumerate(flock):
            row = (k + 1) // 2; side = row if k % 2 else -row; flap = 34 * math.sin(f * .62 + k * 1.3)
            if BIOME == 'desert':
                # Vultures wheel on still wings.
                q = t * 5 + k * 2.1; o.location = (math.cos(q) * (4 + k), 6 + math.sin(q) * 4, 7.5 + k * 1.1 + 26 * t ** 5); o.rotation_euler = Euler((D(18), 0, q + math.pi / 2)); o.scale = (1.9,) * 3; flap = 5 * math.sin(f * .1 + k)
            elif BIOME == 'jungle': o.location = (12 - t * 40 + row * 1.7, 4 - side * 1.3, 4.6 + t * 6 + .3 * math.sin(f / 5 + k * 2)); o.rotation_euler.z = math.pi; o.scale = (1.35,) * 3; flap = 46 * math.sin(f * .8 + k * 1.7)
            elif BIOME == 'tundra': o.location = (13 - t * 44 + row * 1.15, 11 + side * .9, 6.2 + t * 5 + .18 * math.sin(f / 7 + k)); o.rotation_euler.z = math.pi
            else: o.location = (-13 + t * 46 - row * 1.15, 11 + side * .9, 5.3 + t * 5 + .18 * math.sin(f / 7 + k))
            wings[0].rotation_euler.x, wings[1].rotation_euler.x = D(-flap), D(flap)
        if BIOME == 'tundra':
            for move in curtains: move(t, .95 * (1 - lit_t) ** 1.5)
            # The snow thins out before the match begins.
            q = at.copy(); q[:, 0] += .7 * np.sin(f * .06 + at[:, 1]); q[:, 2] = (at[:, 2] - f * .11) % 26; q[np.linalg.norm(q - np.array(p), axis=1) < 3, 2] = -9; q[: int(900 * ease((t - .5) / .45)), 2] = -9; drifts(q)
        if BIOME == 'desert':
            q = at.copy(); q[:, 0] = (at[:, 0] + f * .75 + 20) % 40 - 20; q[:, 2] = at[:, 2] * .32 + .3 * np.sin(f * .15 + at[:, 1]); q[np.linalg.norm(q - np.array(p), axis=1) < 3, 2] = -9; q[: int(700 * ease((t - .45) / .4)), 2] = -9; drifts(q, (9, 1, 1))
            for k, o in enumerate(weeds): x = -11 + t * 34 + 30 * max(0, t - .5) - k * 4.5; o.location = (x, -12.6 + k * 1.5, .0 + .55 * abs(math.sin(f * .16 + k))); o.rotation_euler = Euler((.3 * k, x / .5, 0))
        if BIOME == 'jungle':
            q = at.copy(); q[:, 0] += np.sin(f * .05 + at[:, 2] * 3); q[:, 2] = .8 + at[:, 2] * .22 + .5 * np.sin(f * .07 + at[:, 0]); q[np.linalg.norm(q - np.array(p), axis=1) < 3, 2] = -9; q[: int(260 * ease((t - .4) / .4)), 2] = -9; drifts(q)
            away = ease((t - .03) / .3)
            for k, (o, side) in enumerate(fronds): o.location.x = side * (1.5 + .12 * (k % 3) + 2.2 * away); o.rotation_euler = Euler((D(4 * math.sin(f * .09 + k)), 0, D(side * -34 * away))); [setattr(c, 'hide_render', away > .98) for c in o.children]
        # A wave runs through the land as it wakes.
        for i, land in enumerate(lands): land.location.z = .95 * math.sin(math.pi * min(1, max(0, (t - .5 - late[i]) / .17)))
        s.render.filepath = path; bpy.ops.render.render(write_still=True)

if JOB == 'film':
    s = bpy.context.scene; names = sorted(n for n in os.listdir(ONLY[0]) if n.endswith('.png')); src = os.path.abspath(ONLY[0])
    ed = s.sequence_editor_create(); strip = ed.strips.new_image('intro', os.path.join(src, names[0]), 1, 1)
    for n in names[1:]: strip.elements.append(n)
    s.frame_start, s.frame_end, s.render.fps = 1, len(names), 24; strip.frame_final_duration = len(names)
    s.view_settings.view_transform = 'Standard'; r = s.render; r.resolution_x, r.resolution_y, r.resolution_percentage = 1600, 900, 100
    if hasattr(r.image_settings, 'media_type'): r.image_settings.media_type = 'VIDEO'
    r.image_settings.file_format = 'FFMPEG'; r.ffmpeg.format = 'WEBM'; r.ffmpeg.codec = 'WEBM'; r.ffmpeg.constant_rate_factor = 'HIGH'; r.ffmpeg.ffmpeg_preset = 'GOOD'; r.ffmpeg.audio_codec = 'NONE'; r.ffmpeg.gopsize = 24
    r.filepath = os.path.join(OUT, 'intro.webm'); r.use_file_extension = False; bpy.ops.render.render(animation=True)

if JOB == 'song':
    # Blender also has a sound encoder.
    s = bpy.context.scene; src = os.path.abspath(ONLY[0]); strip = s.sequence_editor_create().strips.new_sound('song', src, 1, 1)
    s.render.fps = 24; s.frame_start, s.frame_end = 1, int(strip.frame_final_duration)
    bpy.ops.sound.mixdown(filepath=os.path.join(OUT, 'intro.ogg'), container='OGG', codec='VORBIS', bitrate=160, accuracy=1024)

if JOB == 'tugcast':
    for name, build in chosen(): wipe(); cast_stage(VIEWS['tug'][0], 16 if DRAFT else 64); save(sheet(name, 'tug', build()), os.path.join(OUT, f'{name}-tug.webp'), quality=90)

TUG_CAM = ((0, -16.4, 4.6), (0, 0, .15))   # Mirrored in src/game/toy-tug.ts.
if JOB == 'tug':
    cells, centres = grid(); wipe(); s = stage(1920, 1080, 20, False); quick(s, 24 if DRAFT else 64); daylight(); camera(*TUG_CAM, lens=32); kit = scenery()
    lowland(cells, centres, kit, ((0, 0), (-7, 0), (7, 0)))
    # A long table of land with softly uneven edges, and a pool of mud to be dragged into.
    a = np.linspace(0, 2 * math.pi, 240, endpoint=False); q = lambda v, n: np.sign(v) * np.abs(v) ** n
    line = np.stack([(9.0 + .18 * np.sin(a * 7)) * q(np.cos(a), .55), .5 + (2.9 + .14 * np.sin(a * 9 + 1)) * q(np.sin(a), .6)], 1)
    platform(line, LAND['arena'], kit, [(-7.3, 2.1, 'trees', 0, .85), (7.2, 2.2, 'trees', 1, .8), (-4.9, 2.5, 'stones', 1, .3), (4.6, 2.5, 'grass', 0, .9), (-2.6, 2.6, 'grass', 1, .8), (2.4, 2.55, 'stones', 2, .22), (-8, -.9, 'grass', 2, .7), (7.9, -1, 'stones', 0, .3)])
    rim, fill, lump, rough = LAND['pit']; ball((0, 0, .06), (1.5, .98, .07), mat(rim, .8, .1, 0, 0, 5)); ball((0, 0, .1), (1.28, .8, .06), mat(fill, rough, .12, 0, 0, 3))
    if BIOME == 'desert':
        # Quicksand, turning slowly inwards.
        for k in range(4): bpy.ops.mesh.primitive_torus_add(major_radius=1.08 - k * .27, minor_radius=.03); finish(bpy.context.object, (0, 0, .15), (1, .62, .5), mat(lump, .9, 0, 0), None, (0, 0, 0))
    else:
        for k, (x, y, r) in enumerate(((-.5, .2, .16), (.45, -.25, .2), (.15, .35, .1))): ball((x, y, .15), (r * (1.25 if BIOME == 'tundra' else 1), r * .8, .05), mat(lump, .4, .2, 0))
    for x in (-1.9, 1.9):
        tube([(x, 1.35, 0), (x, 1.35, 1.7)], mat('#fff1cf', .5), None, [.05, .05])
        flag = slab(np.array([(0, 0), (.75, .24), (0, .48)]), -.02, .02, .008, mat(LAND['flag'], .5)); flag.location = (x, 1.35, 1.2); flag.rotation_euler = Euler((D(90), 0, 0))
    heavens('Window', LAND['sky'])
    save(grab(os.path.join(OUT, 'cell-tug.png')), os.path.join(OUT, 'tug.webp'), quality=90)


def strands(lines, radius, m):
    """Many thin threads as one object; each line is an array of points."""
    cu = bpy.data.curves.new('threads', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = radius; cu.bevel_resolution = 2; cu.use_fill_caps = True
    for pts in lines:
        c = cu.splines.new('POLY'); c.points.add(len(pts) - 1); c.points.foreach_set('co', np.concatenate([pts, np.ones((len(pts), 1))], 1).astype(np.float32).ravel())
    cu.materials.append(m); o = bpy.data.objects.new('threads', cu); bpy.context.collection.objects.link(o); return o


ROPE_LONG, ROPE_TALL = 12.8, .6         # Mirrored in src/game/toy-tug.ts.
HEMP = ('#c9a063', '#b98d50', '#d8b47a', '#a87d45', '#cda76c')
if JOB == 'rope':
    def lit(w, h, wide):
        s = stage(w, h, 24 if DRAFT else 96, True); b = s.world.node_tree.nodes['Background']; b.inputs[0].default_value = srgb('#cfe6ff'); b.inputs[1].default_value = .55
        light('SUN', (-3, -6, 9), (0, 0, 0), 3.4, '#ffecc8', 5); camera((0, -10, 1.5), (0, 0, 0), ortho=wide)
    # Three strands, each spun from yarns that twist the other way, then whipped with twine and left to fray at both ends.
    wipe(); lit(2560, 120, ROPE_LONG); rng = np.random.default_rng(4); end = ROPE_LONG / 2; body = end - .42; x = np.linspace(-body, body, 3400); turn = 2 * math.pi / .5
    for j, colour in enumerate(HEMP):
        lines = []
        for a in range(3):
            for b in range(8):
                if (a * 8 + b) % 5 != j: continue
                p = x * turn + a * 2.0944; q = -x * turn * 1.7 + b * .7854; r = .036
                lines.append(np.stack([x, np.cos(p) * (.052 + r * np.cos(q)) - np.sin(p) * r * np.sin(q), np.sin(p) * (.052 + r * np.cos(q)) + np.cos(p) * r * np.sin(q)], 1))
        strands(lines, .0165, mat(colour, .9, 0, .05, 0, 60))
        # Loose hairs, and frayed yarns past the twine.
        hairs = []
        for _ in range(420):
            u, a = rng.uniform(-body, body), rng.uniform(0, 6.283); t = np.linspace(0, 1, 5); d = rng.uniform(.03, .085); k = rng.choice([-1, 1]) * rng.uniform(.04, .12)
            hairs.append(np.stack([u + k * t, np.cos(a + t) * (.085 + d * t * t), np.sin(a + t) * (.085 + d * t * t)], 1))
        strands(hairs, .0022, mat(('#e6cb98', '#d5b47c')[j % 2], .9, 0, 0))
        for side in (-1, 1):
            tails = []
            for _ in range(26):
                a, w = rng.uniform(0, 6.283), rng.uniform(.2, 1); t = np.linspace(0, 1, 9); far = rng.uniform(.24, .4)
                tails.append(np.stack([side * (body - .02 + far * t), np.cos(a) * (.07 + .1 * w * t ** 1.6), np.sin(a) * (.07 + .13 * w * t ** 1.6) + .02 * np.sin(t * 7 + a)], 1))
            strands(tails, .008, mat(colour, .9, 0, .05, 0, 60))
    for side in (-1, 1):
        t = np.linspace(0, 9 * 2 * math.pi, 300); strands([np.stack([side * (body - .24 + .2 * t / t[-1]), np.cos(t) * .1, np.sin(t) * .1], 1)], .0135, mat('#5b3a22', .8, 0, 0, 0, 40))
    save(grab(os.path.join(OUT, 'cell-rope.png')), os.path.join(OUT, 'rope.webp'), quality=92)
    # The cloth knotted round its middle.
    wipe(); lit(256, 256, 1.1); red = mat('#c9352b', .85, 0, .05, 0, 30)
    for w in (-.055, 0, .055): bpy.ops.mesh.primitive_torus_add(major_radius=.105, minor_radius=.036, major_segments=48, minor_segments=16); finish(bpy.context.object, (w, 0, .32), (1, 1, 1), red, None, (0, 90 + w * 150, 0))
    ball((0, -.13, .29), (.09, .07, .085), red, None, (0, 20, 0))
    for side, long in ((-1, .56), (1, .68)):
        u, v = np.meshgrid(np.linspace(-1, 1, 25), np.linspace(0, 1, 40)); wide = .035 + .125 * v ** .7
        px = side * (.03 + .13 * v) + u * wide; pz = .28 - v * long - .05 * np.abs(u + side * .4) * v; py = -.17 - .03 * np.sin(u * 5 + v * 3 + side) * v ** .5 - .03 * side
        me = bpy.data.meshes.new('cloth'); i = np.arange(u.size).reshape(u.shape); me.from_pydata(np.stack([px, py, pz], -1).reshape(-1, 3).tolist(), [], np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4).tolist())
        o = bpy.data.objects.new('cloth', me); bpy.context.collection.objects.link(o); finish(o, (0, 0, 0), (1, 1, 1), red, None, (0, 0, 0)); m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = .012
    save(grab(os.path.join(OUT, 'cell-rope.png')), os.path.join(OUT, 'ribbon.webp'), quality=92)

if JOB == 'grip':
    # Just the nearer paw of each pulling animal, to lay over the rope.
    for name, build in chosen():
        wipe(); cast_stage(VIEWS['tug'][0], 64); t = build(); pose(t, 'pull', 0); bpy.context.view_layer.update()
        arm = min(t.arms, key=lambda a: (a.matrix_world @ Vector((0, 0, -.47))).y); paw = [o for o in arm.children if o.get('paw') or o.location.z < -.4]
        for o in bpy.data.objects:
            if o.type in ('MESH', 'CURVE', 'CURVES') and o not in paw: o.visible_camera = False
        a = sheet(name, 'tug', t); cell = VIEWS['tug'][0]
        print('PAW', name, [[round(float(v), 3) for v in np.argwhere(a[(1 - r) * cell:(2 - r) * cell, k * cell:(k + 1) * cell, 3] > .5).mean(0) / cell] for r in (0, 1) for k in ((0,) if DRAFT else (0, 6))])
        save(a, os.path.join(OUT, f'{name}-grip.webp'), quality=90)

if JOB == 'heads':
    # In shares of a cell from its middle, across and down: each face and how far it reaches, and the spot on top of the skull, with its tilt in degrees, in every frame of a cheer.
    import json
    from bpy_extras.object_utils import world_to_camera_view
    out = {}
    for name, build in CAST.items():
        wipe(); cast_stage(VIEWS['front'][0], 1); t = build(); scene = bpy.context.scene; cam = scene.camera
        def seen(v): p = world_to_camera_view(scene, cam, v); return p.x - .5, .5 - p.y
        pose(t, 'idle', 0); bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get(); far = []; top = -9
        for o in t.head.children_recursive:
            if o.type != 'MESH' or o.hide_render: continue
            e = o.evaluated_get(deps); m = o.matrix_world; near = t.head.matrix_world.inverted() @ m; pts = [v.co.copy() for v in e.data.vertices]; far += [seen(m @ v) for v in pts[::7]]
            # Ears and quiffs are left out: only what is over the middle of the head counts.
            top = max([top] + [q.z for q in (near @ v for v in pts) if abs(q.x) < .05 and abs(q.y) < .12])
        far = np.array(far); lo, hi = np.percentile(far, 1, 0), np.percentile(far, 99, 0); face = [*((lo + hi) / 2), max(hi - lo) / 2]; crown = []
        for k in range(LOOPS):
            pose(t, 'cheer', k / LOOPS); bpy.context.view_layer.update(); m = t.head.matrix_world; a, b = seen(m @ Vector((0, 0, top))), seen(m @ Vector((0, 0, top - .3))); crown.append([*a, math.degrees(math.atan2(a[0] - b[0], b[1] - a[1]))])
        out[name] = dict(face=[round(float(v), 4) for v in face], crown=[[round(float(x), 4), round(float(y), 4), round(float(z), 1)] for x, y, z in crown]); print('HEAD', name, out[name]['face'], out[name]['crown'][0])
    json.dump(out, open(os.path.join(OUT, 'heads.json'), 'w'), separators=(',', ':'))

PROPS = {}
def prop(units):
    """Files a builder for one prop, whose picture is `units` across and stands on the ground a tenth of the way up."""
    return lambda f: PROPS.setdefault(f.__name__, (units, f))


@prop(1)
def snowball():
    # Packed by hand, so never quite round.
    rng = np.random.default_rng(4); parts = [clayball((0, 0, .4), .31, '#f4faff')]
    for _ in range(26): v = rng.normal(size=3); v /= np.linalg.norm(v); r = .08 + rng.random() * .07; parts.append(clayball(tuple(np.array((0, 0, .4)) + v * (.33 - r * .72)), (r, r, r), ('#ffffff', '#e6f3fd')[_ % 2], soft=.05))
    rubber(parts, None, .012, 'snow', rough=.75, shine=.05)


@prop(1)
def coconut():
    ball((0, 0, .4), (.33, .33, .35), mat('#7a4a28', .9, 0, 0, 0, 14)); [ball((x, -.31, .5 + z), (.045, .03, .05), mat('#2c1810', .8, 0)) for x, z in ((-.08, .03), (.08, .03), (0, -.09))]


@prop(1.4)
def pineapple():
    skin = mat('#f2b134', .5, .3)
    ball((0, 0, .45), (.3, .3, .4), skin)
    for q in range(6):
        for k in range(11): a = k * 2 * math.pi / 11 + q * .28; z = -.3 + q * .12; r = .3 * math.sqrt(1 - (z / .42) ** 2); ball((math.cos(a) * r, math.sin(a) * r, .45 + z), .068, mat(('#f6c04a', '#e09a26')[(k + q) % 2], .5, .3))
    for k in range(9): a = k * .7; spike((math.cos(a) * .08, math.sin(a) * .08, .98), .06, .45, mat(('#3f9a46', '#5cbc52')[k % 2], .5, .2), None, (-math.sin(a) * 32, math.cos(a) * 32, 0))


@prop(3.6)
def watermelon():
    ball((0, 0, 1.2), (1.45, 1.15, 1.15), mat('#3f9c48', .3, .7))
    for k in range(10):
        a = k * math.pi / 5; pts = [(-1.46 * math.cos(b), 1.165 * math.sin(b) * math.cos(a + .1 * math.sin(b * 9)), 1.2 + 1.165 * math.sin(b) * math.sin(a + .1 * math.sin(b * 9))) for b in np.linspace(.06, math.pi - .06, 26)]; tube(pts, mat('#1f6a35', .3, .7), None, [.03 + .05 * math.sin(b) for b in np.linspace(.06, 3.08, 26)])


@prop(3)
def cannon():
    # Points right.
    iron, brass, wood = mat('#3d4a66', .3, .8), mat('#ffc44a', .25, .8), mat('#a5633a', .6, .2, 0, 0, 6); gun = pivot('gun', (0, 0, .95)); gun.rotation_euler = (0, D(-14), 0)
    tube([(-.9, 0, 0), (-.5, 0, 0), (.4, 0, 0), (1.15, 0, 0)], iron, gun, [.42, .44, .36, .34]); ball((-.9, 0, 0), (.3, .42, .42), iron, gun); ball((-1.22, 0, 0), .12, brass, gun)
    for x, r in ((-.5, .45), (.25, .39), (1.12, .4)): bpy.ops.mesh.primitive_torus_add(major_radius=r - .03, minor_radius=.075, major_segments=64); finish(bpy.context.object, (x, 0, 0), (1, 1, 1), brass, gun, (0, 90, 0))
    ball((1.18, 0, 0), (.05, .27, .27), mat('#141824', .9, 0), gun); box((-.35, 0, .45), (1.5, .55, .3), wood, None, 0, .08)
    for x in (-.8, .25):
        for y in (-.4, .4):
            bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=.36, depth=.16); o = finish(bpy.context.object, (x, y, .36), (1, 1, 1), wood, None, (90, 0, 0)); v = o.modifiers.new('b', 'BEVEL'); v.width = .04; v.segments = 3; ball((x, y * 1.22, .36), (.1, .05, .1), brass)


def jaw(top):
    # One half of a monstrous snapping trap: a scaly lip round a pink gum, set with fangs.
    up = -1 if top else 1; z = 1.1 if top else .25; green, dark, gum, tooth = '#3f9a4c', '#2c7a3c', '#d8485a', mat('#fff3d2', .25, .6)
    ring = lambda rx, ry, z, r, c, n=22: [limb(*[(math.cos(a) * rx, math.sin(a) * ry, z) for a in (2 * math.pi * k / n, 2 * math.pi * (k + 1) / n)], r, r, c, soft=.03) for k in range(n)]
    lip = ring(1.66, .72, z - up * .06, .2, green)
    if top:
        # The top is a whole snout, with brows and nostrils.
        lip += [clayball((0, .03, 1.2), (1.72, .76, .3), green, soft=.1), clayball((0, .05, 1.38), (1.1, .5, .2), dark, soft=.16)]
        for s in (-1, 1): lip += [clayball((s * .56, -.32, 1.5), (.3, .3, .3), green, soft=.1), clayball((s * .56, -.42, 1.68), (.32, .24, .1), dark, soft=.06), clayball((s * .16, -.76, 1.3), (.1, .08, .08), green, soft=.06), clayball((s * .16, -.83, 1.31), (.04, .05, .035), '#16301b', soft=.01, cut=True, paint=True)]
    else: lip += [clayball((0, 0, .12), (1.6, .7, .12), green, soft=.06)]
    rubber(lip, None, .032, 'jaw', rough=.4, scale=9)
    rubber(ring(1.52, .6, z + up * .07, .14, gum) + ([] if top else [clayball((0, 0, .2), (1.45, .55, .07), '#a92f45', soft=.06), clayball((.1, -.05, .28), (.9, .3, .07), '#ea6b7d', soft=.05)]), None, .03, 'gum', rough=.3)
    for k in range(20):
        a = math.pi * 2 * (k + .5 * top) / 20; long = (.56, .4)[k % 2]; spike((math.cos(a) * 1.53, math.sin(a) * .61, z + up * (.12 + long / 2)), .12, long, tooth, None, (180 if top else 0, 0, 0), tip=.12)
    if top:
        for s in (-1, 1): ball((s * .56, -.52, 1.51), (.2, .14, .19), mat('#ffd84a', .12, 1, 0)); ball((s * .54, -.645, 1.51), (.045, .03, .13), mat('#141018', .1, 1, 0)); ball((s * .54 - .05, -.665, 1.57), (.025, .015, .03), mat('#ffffff', .1, 1, 0, .5))


@prop(4)
def jawlow(): jaw(False)


@prop(4)
def jawtop(): jaw(True)


@prop(1.2)
def cake():
    ball((0, 0, .1), (.46, .46, .05), mat('#ffffff', .3, .6))
    for z, r, c in ((.2, .38, '#f0c27a'), (.33, .38, '#fff1f4'), (.45, .37, '#ff8fae')): bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=r, depth=.13); o = finish(bpy.context.object, (0, 0, z), (1, 1, 1), mat(c, .5, .3), None, (0, 0, 0)); v = o.modifiers.new('b', 'BEVEL'); v.width = .04; v.segments = 3
    for k in range(9): a = k * .698; ball((math.cos(a) * .3, math.sin(a) * .3, .53), .07, mat('#ffffff', .5, .3))
    ball((0, 0, .62), .12, mat('#e2293f', .15, 1)); tube([(0, 0, .7), (.03, 0, .8), (.1, 0, .86)], mat('#4f7a34'), None, [.012, .012, .01])


@prop(4.4)
def cage():
    iron, gold = mat('#56627f', .3, .8), mat('#ffc44a', .25, .8)
    for k in range(20): a = math.pi * 2 * k / 20; tube([(math.cos(a) * 1.75, math.sin(a) * .85, .1), (math.cos(a) * 1.75, math.sin(a) * .85, 1.4), (math.cos(a) * 1.6, math.sin(a) * .78, 2.3), (math.cos(a) * .7, math.sin(a) * .34, 2.95), (0, 0, 3.1)], iron, None, [.055] * 5)
    for z, r, c in ((.1, 1, gold), (1.2, 1, iron), (2.2, .93, gold)): tube([(math.cos(a) * 1.77 * r, math.sin(a) * .87 * r, z) for a in np.linspace(0, 2 * math.pi, 60)], c, None, [.085] * 60)
    bpy.ops.mesh.primitive_torus_add(major_radius=.22, minor_radius=.06); finish(bpy.context.object, (0, 0, 3.35), (1, 1, 1), gold, None, (90, 0, 0))


@prop(3.6)
def ice():
    m = mat('#9fdcf6', .06, 1, 0, .25).copy(); m.surface_render_method = 'BLENDED'; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Alpha'].default_value = .42; b.inputs['Bump Strength' if 'Bump Strength' in b.inputs else 'Roughness'].default_value = .06
    box((0, 0, 1.2), (3.2, 1.5, 2.3), m, None, 0, .22); glint = mat('#ffffff', .3, 0, 0, .8)
    for x, z, h, t in ((-1.15, 1.6, .55, 24), (-.92, 1.45, .3, 24), (1.2, .7, .3, 24)): ball((x, -.79, z), (.05, .02, h), glint, None, (0, t, 0))
    for x, z, r in ((-1.2, 2.33, .32), (-.5, 2.38, .4), (.35, 2.36, .36), (1.1, 2.33, .34)): ball((x, -.25, z), (r * 1.25, .5, r * .4), mat('#f8fcff', .6, .1))


@prop(2)
def crate():
    wood, dark = mat('#c98545', .6, .2, 0, 0, 6), mat('#8f5528', .6, .2, 0, 0, 6); box((0, 0, .75), (1.2, 1.1, 1.15), wood, None, 0, .06)
    for z in (.27, 1.23): box((0, -.57, z), (1.26, .08, .2), dark, None, 0, .03)
    for x in (-.55, .55): box((x, -.57, .75), (.18, .09, 1.15), dark, None, 0, .03)
    q = pivot('plank', (0, -.58, .75)); q.rotation_euler = (0, D(45), 0); box((0, 0, 0), (1.15, .06, .16), dark, q, 0, .03)


@prop(2.4)
def glove():
    # Punches to the right.
    red, white = '#e2342f', mat('#fff6e6', .5, .3)
    rubber([clayball((.32, 0, 1.2), (.66, .56, .6), red), clayball((.62, -.12, 1.3), (.44, .5, .46), red, soft=.1), clayball((.5, 0, .92), (.5, .48, .3), red, soft=.1), limb((-.3, 0, 1.18), (.1, 0, 1.18), .4, .5, red, soft=.1), limb((-.1, -.5, 1.08), (.5, -.62, 1.14), .17, .15, red, soft=.04)], None, .014, 'glove', rough=.25)
    tube([(-.75, 0, 1.15), (-.45, 0, 1.15), (-.2, 0, 1.17)], white, None, [.42, .42, .42])
    for z in (1.02, 1.28): tube([(-.62, -.42, z), (-.3, -.43, z)], mat('#c9b48e', .6), None, [.02, .02])


@prop(3)
def spring():
    # Lies across the picture, and is stretched to fit.
    a = np.linspace(0, 11 * 2 * math.pi, 420); strands([np.stack([a / a[-1] * 2.96 - 1.48, np.cos(a) * .27, 1.2 + np.sin(a) * .27], 1)], .06, mat('#c3cde0', .2, .9, 0))


@prop(4)
def pit():
    ball((0, 0, .06), (1.6, .66, .08), mat('#4a2a18', 1, 0)); ball((0, .08, .11), (1.42, .5, .05), mat('#160b08', 1, 0, 0))
    # Earth heaved up all the way round.
    rng = np.random.default_rng(3); parts = []; n = 44
    for k in range(n): a = 2 * math.pi * k / n; b = 2 * math.pi * (k + 1) / n; parts.append(limb((math.cos(a) * 1.68, math.sin(a) * .7, .05), (math.cos(b) * 1.68, math.sin(b) * .7, .05), .12, .12, '#b57f4a', soft=.03))
    for k in range(60): a = rng.random() * 6.283; r = .05 + rng.random() * .1; d = 1 + (rng.random() - .4) * .1; parts.append(clayball((math.cos(a) * 1.7 * d, math.sin(a) * .72 * d, .08 + rng.random() * .07), (r * 1.3, r, r * .9), ('#c99560', '#a8723f', '#8f5e33')[k % 3], soft=.05))
    rubber(parts, None, .014, 'earth', rough=.95, shine=0)


@prop(1.6)
def mound():
    # Loose earth, flat underneath.
    rng = np.random.default_rng(8); parts = [clayball((0, 0, 0), (.68, .46, .3), '#a8723f')]
    for k in range(70): a, h = rng.random() * 6.283, rng.random(); r = .03 + rng.random() * .055; w = math.sqrt(1 - h * h * .85); parts.append(clayball((math.cos(a) * .66 * w, math.sin(a) * .45 * w, .3 * h), (r * 1.2, r, r), ('#c99560', '#a8723f', '#8f5e33')[k % 3], soft=.025))
    rubber([*parts, clayball((0, 0, -1), (4, 4, 1), '#8f5e33', soft=.01, cut=True)], None, .012, 'earth', rough=.95, shine=0)




if JOB == 'props':
    import json
    for name, (units, build) in PROPS.items():
        if ONLY and name not in ONLY: continue
        # Pictures are sized for how large each is seen; the camera looks a little down, as in the battle.
        side = max(256, min(640, int(units * 170))); wipe(); cast_stage(side, 64); build(); up = D(15); cam = bpy.context.scene.camera; cam.data.ortho_scale = units
        mid = units * .4; cam.location = (0, -12 * math.cos(up), mid + 12 * math.sin(up)); cam.rotation_euler = (D(75), 0, 0); save(grab(os.path.join(OUT, 'cell-prop.png')), os.path.join(OUT, f'{name}.webp'), quality=90)

def spell(at, size, pitch):
    """The game's name in letter tiles."""
    font = bpy.data.fonts.load(os.path.abspath(os.path.join(os.path.dirname(__file__), '../node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff2'))); ink = mat('#2a1620', .6, 0, 0)
    for k, ch in enumerate('PELEA'):
        q = pivot('tile', (at[0] + (k - 2) * pitch, at[1], at[2])); q.rotation_euler = (D(-6), D((-2.5, 2, -1.5, 2, -2.5)[k]), 0); q.scale = (size,) * 3
        box((0, .16, -.05), (1.06, .3, 1.1), mat('#e0a455', .45, .3), q, 0, .13); box((0, 0, 0), (1.06, .3, 1.06), mat('#fff6e2', .35, .4), q, 0, .13)
        cu = bpy.data.curves.new('letter', 'FONT'); cu.body = ch; cu.font = font; cu.size = 1.12; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = .02; cu.offset = .012; cu.bevel_depth = .008
        o = bpy.data.objects.new('letter', cu); bpy.context.collection.objects.link(o); cu.materials.append(ink); o.parent = q; o.location = (0, -.165, 0); o.rotation_euler = (D(90), 0, 0)


if JOB == 'logo':
    # The name for the title screen, on nothing.
    wipe(); s = stage(1500, 400, 24 if DRAFT else 96, True); FINE = 112
    bg = s.world.node_tree.nodes['Background']; bg.inputs[0].default_value = srgb('#ffe9cf'); bg.inputs[1].default_value = .6
    light('AREA', (-4, -7, 7), (0, 0, 0), 520, '#fff0d8', 3); light('AREA', (6, -5, 1), (0, 0, 0), 120, '#ffc890', 4); light('AREA', (0, 5, 5), (0, 0, 0), 300, '#ffe2a8', 4)
    camera((0, -12, 1.2), (0, 0, .02), ortho=5.85); spell((0, 0, .02), 1, 1.13)
    for o in bpy.data.objects:
        if o.name.startswith('Cube'): next(m for m in o.modifiers if m.type == 'BEVEL').segments = 10
    save(grab(os.path.join(OUT, 'cell-logo.png')), os.path.join(OUT, 'logo.webp'), quality=94)

if JOB == 'cover':
    # The box art: the lion and the crocodile nose to nose at sunrise, over the name in letter tiles.
    import json
    BIOME, LAND = 'savanna', LANDS['savanna']
    wide, tall = (1200, 1800); wipe(); s = stage(wide, tall, 48 if DRAFT else 128, False); FINE = 112
    if DRAFT: s.render.resolution_percentage = 45
    heavens('Window', ((0, '#ffd98a'), (.42, '#ffcf7a'), (.62, '#ff9d5c'), (1, '#e8604f')))
    light('AREA', (-5, -9, 9), (0, 0, 2.4), 1250, '#fff0d8', 5); light('AREA', (7, -6, 4), (0, 0, 2), 420, '#ffd0a0', 5); light('AREA', (0, 7, 7), (0, 0, 3), 1700, '#ffd98a', 5)
    camera((0, -24, 3.4), (0, 0, 3.55), lens=90)
    bpy.ops.mesh.primitive_cylinder_add(vertices=256, radius=5.2, depth=.1); sun = finish(bpy.context.object, (0, 34, 8.6), (1, 1, 1), mat('#ffe9a4', 1, 0, 0, 1.0), None, (90, 0, 0)); sun.active_material.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1); sun.visible_diffuse = sun.visible_shadow = False
    for x, y, z, r, c in ((-8, 27, -4.2, 10, '#d9764a'), (8.5, 24, -5.2, 10, '#c9623f'), (0, 0, -30.05, 30, '#f0b84a')): ball((x, y, z), (r, r, r) if r > 20 else (r, 4, r * .8), mat(c, .8, .05, 0))
    acacia(-3.4, 9, 1.0, 3); acacia(3.7, 11, .85, 5)
    for k, (build, x, side) in enumerate(((lion, -1.5, 1), (croc, 1.8, -1))):
        t = build(); t.yaw = side * (34 if side > 0 else 27); pose(t, 'face', .1); t.root.scale = (2.7 if side > 0 else 2.95,) * 3; t.root.location = (x, 0 if side > 0 else .5, 0)
    spell((0, -2.6, .3), .88, 1.0)
    # Shown far larger than in the game, so everything is made smoother.
    for o in bpy.data.objects:
        if o.name.startswith('Sphere'): m = o.modifiers.new('fine', 'SUBSURF'); m.levels = 0; m.render_levels = 1
        if o.name.startswith('Cube'): next(m for m in o.modifiers if m.type == 'BEVEL').segments = 10
    save(grab(os.path.join(OUT, 'cell-cover.png')), os.path.join(OUT, 'cover.png'), 'PNG')

if JOB == 'icon':
    # The lion's face looking out of a gold ring, like the round portraits in the game.
    side = 512; wipe(); cast_stage(side, 128); t = lion(); t.yaw = 14; pose(t, 'face', .1); bpy.context.view_layer.update()
    eye = t.head.matrix_world @ Vector((0, 0, .2)); camera((eye.x - .07, -9, eye.z + .5), (eye.x - .07, 0, eye.z), ortho=1.52)
    face = grab(os.path.join(OUT, 'cell-icon.png')); yy, xx = np.mgrid[0:side, 0:side] + .5; r = np.hypot(xx - side / 2, yy - side / 2)
    disc = lambda edge: np.clip(edge - r + .5, 0, 1)[..., None]
    # The picture's rows run upwards. The mane may stand out over the top of the ring, but the body stays inside it.
    mask = np.where(yy[..., None] > side * .5, disc(254), disc(222)); a = face[..., 3:] * mask; out = np.zeros((side, side, 3))
    for edge, c in ((254, '#8a3d12'), (246, '#ffc857'), (222, '#35a6b8')): k = disc(edge); out = out * (1 - k) + np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]) * k
    out = np.concatenate([out * (1 - a) + face[..., :3] * a, disc(254)], 2)
    save(out.reshape(256, 2, 256, 2, 4).mean((1, 3)), os.path.join(OUT, 'icon.png'), 'PNG')
