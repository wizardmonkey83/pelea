"""Models Pelea's cast, map and battle views, and renders them for the game.

node art/terrain.mjs savanna terrain.json     (or tundra, jungle, desert; map art goes in public/toy/<biome>)
blender -b --factory-startup -P art/toy.py -- <job> <out folder> [options]

  sheets [lion|croc]                front views, for cards and menus
  views  [lion|croc] [near|far|map] the same animals as each game camera sees them
  board  terrain.json               the sea and beach under the map
  tiles  terrain.json               every territory in every colour, rising in steps, and the menu's picture
  tugcast [lion|croc]               the animals pulling a rope, side-on
  tug    terrain.json               the tug of war arena
  rope                              the rope, and the cloth tied round its middle
  grip   [lion|croc]                the pullers' near paws, to go in front of the rope
  join   terrain.json               the full battle view, and its two platforms sliding together
  intro  terrain.json               the frames of a biome's opening shot
  cover                             the box art
  icon                              the app's icon
  film   <folder of frames>         packs those frames into a video
  song   <sound.wav>                packs a soundtrack from art/sound.py
Add `draft` for a quick, rough version.
"""
import math, os, sys
import bpy
import numpy as np
from mathutils import Euler, Vector

JOB, OUT, *ONLY = sys.argv[sys.argv.index('--') + 1:]
DRAFT = 'draft' in ONLY
ONLY = [o for o in ONLY if o != 'draft']
OUT = os.path.abspath(OUT)
os.makedirs(OUT, exist_ok=True)
CELL, COLS = 320, 16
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


def ball(loc, scale, m, parent=None, rot=(0, 0, 0)):
    if isinstance(scale, (int, float)): scale = (scale,) * 3
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, radius=1)
    return finish(bpy.context.object, loc, scale, m, parent, rot)


def spike(loc, r, h, m, parent=None, rot=(0, 0, 0)):
    """A cone with a soft tip."""
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=r, radius2=r * .22, depth=h)
    o = finish(bpy.context.object, loc, (1, 1, 1), m, parent, rot)
    bev = o.modifiers.new('b', 'BEVEL'); bev.width = r * .2; bev.segments = 4
    return o


def tube(points, m, parent, radii):
    cu = bpy.data.curves.new('tube', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1; cu.bevel_resolution = 8; cu.use_fill_caps = True
    s = cu.splines.new('NURBS'); s.points.add(len(points) - 1); s.use_endpoint_u = True; s.order_u = 4; s.resolution_u = 10
    for p, co, r in zip(s.points, points, radii): p.co = (*co, 1); p.radius = r
    o = bpy.data.objects.new('tube', cu); bpy.context.collection.objects.link(o); cu.materials.append(m); o.parent = parent
    return o


class Toy:
    """Shared body plan: root > hips > (head, arms, tail), with feet on the root."""
    def __init__(self, body, belly, paw, feet):
        self.root = pivot('root'); self.hips = pivot('hips', (0, 0, .5), self.root)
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

    def eye(self, x, y, z, r, brow, size=(.8, .55, 1), tilt=0, sit=(-.3, 1.25)):
        dark, white = mat('#241820', .12, 1, 0), mat('#ffffff', .2, .8, 0)
        for s in (-1, 1):
            e = pivot('eye', (s * x, y, z), self.head); e.rotation_euler = Euler((0, 0, D(s * tilt)))
            self.faces['open'] += [ball((0, 0, 0), [r * k for k in size], white, e), ball((-s * r * .12, -r * .38, -.01), (r * .5, r * .28, r * .62), dark, e),
                                   ball((-s * r * .12 + r * .16, -r * .64, r * .24), r * .15, mat('#ffffff', .2, 0, 0, 1.5), e)]
            self.eyes.append(e)
            # Shut and dizzy eyes swap in for the open ones.
            for k in range(13):
                a = D(200 + k * 11.7)
                self.faces['shut'].append(ball((math.cos(a) * r * .75, -r * .55, math.sin(a) * r * .5 + r * .2), r * .13, dark, e))
            for q in (45, -45): self.faces['dizzy'].append(ball((0, -r * .55, 0), (r * .19, r * .16, r * .95), dark, e, (0, q, 0)))
            b = pivot('brow', (s * x, y + r * sit[0], z + r * sit[1]), self.head)
            ball((0, 0, 0), (r * .8, r * .24, r * .22), brow, b); self.brows.append((s, b))

    def face(self, mode):
        for name, parts in self.faces.items():
            for o in parts: o.hide_render = name != mode


def lion():
    gold, cream, mane, deep, dark = mat('#f5a524'), mat('#ffe2ac'), mat('#d9481c'), mat('#9c2f17'), mat('#3a1c1f', .2, .8)
    t = Toy(gold, cream, cream, gold); h = t.head
    ball((0, .0, .36), (.53, .48, .47), gold, h)
    ball((0, .24, .38), (.62, .36, .6), deep, h)
    for k in range(13):
        a = D(k * 360 / 13 + 90)
        ball((math.cos(a) * .60, .17, .37 + math.sin(a) * .57), (.215, .2, .215), deep, h)
        a += D(14)
        ball((math.cos(a) * .50, .02, .37 + math.sin(a) * .47), (.19, .19, .19), mane, h)
    # Curls down the back of the head.
    for q, (d, y, n) in enumerate(((.40, .50, 9), (.17, .60, 4))):
        for k in range(n):
            a = D(k * 360 / n + q * 40); ball((math.cos(a) * d, y, .38 + math.sin(a) * d), (.19, .13, .19), (mane, deep)[(k + q) % 2], h)
    for s in (-1, 1):
        ball((s * .44, -.02, .82), (.16, .1, .17), gold, h, (0, s * 25, 0)); ball((s * .44, -.09, .815), (.095, .05, .1), mat('#e8765a'), h, (0, s * 25, 0))
        ball((s * .125, -.45, .22), (.185, .15, .145), cream, h)
        for q in range(2): ball((s * (.17 + q * .07), -.585 + q * .03, .235 - q * .05), .014, dark, h)
    ball((0, -.575, .325), (.105, .065, .07), dark, h)
    t.jaw = pivot('jaw', (0, -.4, .14), h)
    t.mouth = ball((0, -.06, -.015), (.13, .085, .10), mat('#8e1f2f', .3, .6), t.jaw); t.tongue = ball((0, -.115, -.05), (.075, .045, .04), mat('#f0788a', .3, .6), t.jaw)
    ball((0, -.03, -.09), (.14, .11, .055), cream, t.jaw)
    t.eye(.205, -.425, .455, .135, mat('#9c2f17'))
    tube([(0, 0, 0), (0, .3, -.05), (.1, .55, .1), (.2, .62, .42), (.16, .6, .62)], gold, t.tail, [.07, .065, .06, .055, .05])
    for k, (x, z, r) in enumerate([(.16, .70, .13), (.12, .80, .1), (.21, .80, .1)]): ball((x, .6, z), (r, r, r * 1.2), mane, t.tail)
    t.yaw = 34
    return t


def croc():
    green, deep, belly, ivory = mat('#43b45f'), mat('#1f7a4d'), mat('#e2eb98'), mat('#fff6d8', .25, .6)
    t = Toy(green, belly, green, green); h = t.head
    ball((0, .04, .3), (.42, .42, .37), green, h)
    ball((0, -.42, .27), (.31, .47, .17), green, h); ball((0, -.78, .29), (.235, .16, .15), green, h)
    for s in (-1, 1):
        ball((s * .1, -.83, .41), (.07, .075, .055), green, h); ball((s * .1, -.875, .43), (.026, .02, .022), mat('#14402c'), h)
        ball((s * .2, -.03, .60), (.185, .18, .2), green, h)
        for k in range(5): spike((s * (.285 - .012 * k * k * .55), -.2 - k * .145, .145), .042, .12, ivory, h, (180, 0, 0))
        ball((s * .33, -.17, .25), (.07, .05, .045), mat('#f08a6a'), h)
    t.jaw = pivot('jaw', (0, -.02, .15), h)
    ball((0, -.36, -.03), (.265, .47, .085), green, t.jaw); ball((0, -.36, .015), (.225, .43, .065), mat('#c23a48', .3, .6), t.jaw)
    t.tongue = ball((0, -.4, .045), (.12, .28, .05), mat('#f0788a', .3, .6), t.jaw); t.mouth = None
    for s in (-1, 1):
        for k in range(4): spike((s * (.235 - .008 * k * k), -.27 - k * .145, .075), .034, .09, ivory, t.jaw)
    t.eye(.2, -.17, .63, .135, deep, tilt=8, sit=(.1, 1.02))
    # A ridge runs from the crown to the tip of the tail.
    for y, z, r in [(.16, .68, .085), (.36, .56, .1), (.47, .36, .11)]: spike((0, y, z), r, r * 2, deep, h, (-40 - y * 90, 0, 0))
    for y, z, r in [(.45, .52, .11), (.5, .27, .12)]: spike((0, y, z), r, r * 2, deep, t.hips, (-90, 0, 0))
    pts = [(0, -.1, .0), (.03, .22, -.12), (.12, .52, -.2), (.28, .78, -.12), (.42, .92, .1), (.46, .94, .28)]
    tube(pts, green, t.tail, [.33, .27, .2, .14, .085, .03])
    for (x, y, z), r in zip([(.05, .3, .13), (.14, .56, .0), (.27, .78, .03)], [.11, .09, .07]): spike((x, y, z), r, r * 2, deep, t.tail, (-35, 0, 0))
    for a in t.arms:
        for q in (-1, 0, 1): spike((q * .075, -.17, -.53), .03, .08, ivory, a, (115, 0, 0))
    for l in t.legs:
        for q in (-1, 0, 1): spike((q * .11, -.385, -.27), .038, .09, ivory, l, (100, 0, 0))
    t.yaw = 47
    return t


ROWS = ['idle', 'think', 'cheer', 'run', 'hit', 'dizzy']


def penguin():
    navy, white, orange, ice = mat('#2d4f94'), mat('#f7faff'), mat('#ff9a2e'), mat('#5fc4ea')
    t = Toy(navy, white, navy, orange); h = t.head
    ball((0, .02, .34), (.47, .45, .46), navy, h)
    for s in (-1, 1): ball((s * .17, -.17, .32), (.245, .3, .3), white, h); ball((s * .34, -.29, .17), (.07, .05, .05), mat('#ffb0a0'), h)
    # A tuft that never lies flat.
    for k, a in enumerate((-32, 0, 30)): spike((a * .004, .02, .85 + (k == 1) * .03), .065, .26, navy, h, (12, a, 0))
    ball((0, -.5, .27), (.15, .2, .075), orange, h, (8, 0, 0))
    t.jaw = pivot('jaw', (0, -.36, .21), h); ball((0, -.1, 0), (.115, .16, .045), mat('#e07a1c'), t.jaw); t.tongue = ball((0, -.1, .03), (.08, .12, .02), mat('#f0788a', .3, .6), t.jaw); t.mouth = None
    t.eye(.18, -.37, .45, .13, navy, sit=(-.1, 1.2))
    # A knitted scarf.
    for k in range(18):
        a = D(k * 20); ball((math.cos(a) * .38, math.sin(a) * .35 - .02, .72), (.115, .11, .095), ice if k % 2 else white, t.hips)
    for k in range(4): ball((.23 + .015 * k, -.42 - .02 * (k < 2), .6 - k * .1), (.095, .06, .06), ice if k % 2 else white, t.hips)
    ball((0, .08, -.05), (.14, .22, .08), navy, t.tail, (30, 0, 0))
    t.yaw = 34
    return t


def bear():
    fur, light, slate, dark = mat('#d3e0f1'), mat('#ffffff'), mat('#6d8bb5'), mat('#28303f', .2, .8)
    t = Toy(fur, light, fur, fur); h = t.head
    ball((0, .02, .33), (.55, .48, .45), fur, h)
    for s in (-1, 1):
        ball((s * .42, .02, .72), (.17, .11, .17), fur, h); ball((s * .42, -.07, .72), (.1, .05, .1), slate, h)
        ball((s * .36, -.34, .2), (.07, .045, .05), mat('#f5a9b4'), h)
    ball((0, -.44, .2), (.235, .2, .165), light, h); ball((0, -.62, .28), (.1, .065, .07), dark, h)
    t.jaw = pivot('jaw', (0, -.4, .1), h)
    t.mouth = ball((0, -.08, -.01), (.12, .09, .09), mat('#8e1f2f', .3, .6), t.jaw); t.tongue = ball((0, -.13, -.045), (.07, .045, .035), mat('#f0788a', .3, .6), t.jaw); ball((0, -.05, -.08), (.14, .12, .055), light, t.jaw)
    t.eye(.205, -.4, .44, .115, slate)
    # A tousled fringe, and pads on every paw.
    for x, z, r in ((-.12, .76, .11), (.03, .8, .13), (.16, .75, .1)): ball((x, -.12, z), (r, r * .9, r * 1.1), light, h, (0, x * 120, 0))
    for a in t.arms:
        for q in (-1, 0, 1): ball((q * .08, -.17, -.52), (.032, .03, .035), slate, a)
    for l in t.legs:
        for q in (-1, 0, 1): ball((q * .1, -.385, -.24), (.036, .03, .036), slate, l)
    ball((0, .12, .02), .15, light, t.tail)
    # A neckerchief.
    for k in range(20):
        a = D(k * 18); ball((math.cos(a) * .4, math.sin(a) * .36 - .02, .7), (.11, .1, .07), mat('#2f8f9d'), t.hips)
    ball((0, -.385, .56), (.19, .07, .14), mat('#2f8f9d'), t.hips, (-10, 0, 0))
    t.yaw = 34
    return t


def toucan():
    plum, sun, blue, ink = mat('#8a3bb0'), mat('#ffdf6b'), mat('#46a7e8'), mat('#2b1c3a', .25, .7)
    t = Toy(plum, sun, plum, blue); h = t.head
    ball((0, .04, .33), (.43, .42, .43), plum, h); ball((0, -.12, .2), (.33, .3, .27), sun, h)
    for k, (a, c) in enumerate(((-30, '#46a7e8'), (-4, '#ff7a3c'), (24, '#ffd23f'))): ball((a * .003, .1 + k * .06, .84), (.07, .07, .2), mat(c), h, (-22 - k * 14, a * .6, 0))
    # The beak is most of the bird.
    top = [((0, -.42, .33), (.17, .22, .17), '#ffc62e'), ((0, -.6, .325), (.16, .24, .16), '#ff9a2e'), ((0, -.79, .29), (.135, .2, .135), '#f4642c')]
    for loc, size, c in top: ball(loc, size, mat(c), h, (10, 0, 0))
    ball((0, -.95, .225), (.09, .1, .1), ink, h, (30, 0, 0))
    t.jaw = pivot('jaw', (0, -.24, .2), h); ball((0, -.3, .0), (.125, .35, .065), mat('#f08a24'), t.jaw, (4, 0, 0)); t.tongue = ball((0, -.3, .045), (.08, .26, .03), mat('#d8405a', .3, .6), t.jaw); t.mouth = None
    t.eye(.225, -.29, .5, .125, plum, tilt=14, sit=(.0, 1.15))
    for s in (-1, 1): ball((s * .27, -.18, .5), (.17, .16, .19), blue, h)
    for a in t.arms:
        for k, c in enumerate(('#46a7e8', '#ff7a3c')): ball((0, .1 + .02 * k, -.42 + k * .13), (.09, .1, .19), mat(c), a, (-18, 0, 0))
    for k, (x, c) in enumerate(((-.13, '#46a7e8'), (0, '#ff7a3c'), (.13, '#ffd23f'))): ball((x, .3, -.06 - .03 * (k == 1)), (.085, .34, .05), mat(c), t.tail, (-24, 0, -x * 130))
    t.yaw = 42
    return t


def fennec():
    sand, cream, rose, brown, scarf = mat('#f3bd78'), mat('#fff0d6'), mat('#f08c8c'), mat('#7c4326'), mat('#d93d5c')
    t = Toy(sand, cream, cream, sand); h = t.head
    ball((0, .02, .31), (.48, .43, .4), sand, h)
    for s in (-1, 1):
        # Ears bigger than its head.
        e = pivot('ear', (s * .33, .05, .5), h); e.rotation_euler = Euler((0, D(s * 34), D(s * -10)))
        for r, tall, y, z, m in ((.27, .74, 0, .33, sand), (.19, .58, -.075, .3, rose)):
            o = spike((0, y, z), r, tall, m, e); o.scale = (1, .36, 1); o.modifiers['b'].width = r * .3
        ball((0, 0, .02), (.25, .1, .12), sand, e); ball((0, .0, .665), (.07, .05, .07), brown, e)
        for q in (-1, 0, 1): ball((q * .06, -.1, .08), (.05, .03, .1), cream, e, (0, q * 16, 0))
        ball((s * .3, -.18, .16), (.21, .2, .16), cream, h, (0, s * 20, 0)); ball((s * .36, -.31, .2), (.06, .045, .042), rose, h)
    ball((0, -.42, .19), (.16, .24, .125), cream, h, (8, 0, 0)); ball((0, -.32, .29), (.12, .24, .1), sand, h, (16, 0, 0)); ball((0, -.64, .235), (.062, .05, .05), mat('#3a1c1f', .2, .8), h)
    t.jaw = pivot('jaw', (0, -.36, .1), h)
    t.mouth = ball((0, -.09, -.005), (.09, .1, .075), mat('#8e1f2f', .3, .6), t.jaw); t.tongue = ball((0, -.13, -.03), (.055, .06, .03), mat('#f0788a', .3, .6), t.jaw); ball((0, -.07, -.06), (.1, .12, .045), cream, t.jaw)
    t.eye(.205, -.35, .4, .13, brown, tilt=6)
    # A desert scarf, knotted at the back.
    for k in range(20):
        a = D(k * 18); ball((math.cos(a) * .37, math.sin(a) * .34 - .02, .69 + .03 * math.sin(k * 2.1)), (.11, .1, .08), scarf, t.hips)
    ball((0, -.36, .57), (.17, .07, .13), scarf, t.hips, (-10, 0, 0))
    for x, y, z, r in ((0, .06, -.02, .12), (.08, .26, .0, .19), (.2, .44, .1, .25), (.3, .55, .3, .27), (.33, .57, .52, .21)): ball((x, y, z), (r, r, r * 1.08), sand, t.tail)
    ball((.32, .56, .7), (.145, .145, .17), brown, t.tail)
    t.yaw = 34
    return t



def pose(t, name, f):
    """f runs 0..1 through a loop. Angles in degrees; arms swing forward (x) and out (y)."""
    w = math.sin(f * 2 * math.pi); c = math.cos(f * 2 * math.pi)
    p = dict(z=0, squash=0, lean=0, yaw=t.yaw, head=(0, 0, 0), arms=[(8, 14), (8, 14)], legs=(0, 0), lift=(0, 0), jaw=0, eye=1, face='open', brow=(0, 0), tail=(0, 0), roll=0)
    if name == 'idle': p.update(squash=.028 * w, head=(1.5 * c, 0, 0), arms=[(8, 14 + 4 * w)] * 2, tail=(4 * c, 14 * w), eye=.08 if abs(f - .75) < .05 else 1)
    if name == 'think': p.update(squash=.02 * w, head=(-9, 9, -10 + 5 * w), arms=[(8, 12), (128, -26)], brow=(.03, -9), tail=(0, 16 * w))
    if name == 'cheer': p.update(squash=.09 * w, z=.05 * max(0, w), head=(-9, 0, 6 * c), arms=[(20, 142 + 16 * w), (20, 142 - 16 * w)], jaw=1, brow=(.045, 0), tail=(10, 24 * c), legs=(0, 0), lift=(.05 * max(0, w),) * 2)
    if name == 'run': p.update(lean=17, z=.07 * abs(w), yaw=t.yaw + 22, head=(-13, 0, 0), arms=[(58 * w, 18), (-58 * w, 18)], legs=(-46 * w, 46 * w), lift=(.12 * max(0, c), .12 * max(0, -c)), jaw=.8, brow=(-.025, 24), tail=(12, 14 * w))
    if name == 'hit': p.update(lean=-15 + 5 * c, squash=-.07, head=(-14, 8 * w, 0), arms=[(55, 62 + 10 * w), (55, 62 - 10 * w)], face='shut', jaw=.35, brow=(.02, -18), tail=(0, 18 * w))
    if name == 'dizzy': p.update(lean=-8, head=(8, 13 * w, 9 * c), arms=[(30, 78 + 12 * w), (30, 78 - 12 * w)], legs=(-22, 14), face='dizzy', jaw=.7, brow=(.03, -16), tail=(0, 20 * w), roll=5 * w)
    # Squaring up, for the cover.
    if name == 'face': p.update(lean=5, head=(-3, 0, 0), arms=[(22, 34), (22, 34)], brow=(-.025, 22), jaw=.55, tail=(8, 14))
    # Side-on, leaning back on a rope: steady, then a big heave.
    if name == 'pull': p.update(lean=-20 + 3 * w, squash=-.02 + .02 * w, yaw=66, head=(12, 0, 0), arms=[(74, 2), (92, 2)], legs=(-34, 12), brow=(-.025, 20), tail=(10, 8 * w), jaw=.3)
    if name == 'heave': p.update(lean=-33 + 9 * w, squash=-.05 * w, yaw=66, head=(20, 0, 0), arms=[(84, 2), (100, 2)], legs=(-46, 6), face='shut', brow=(-.03, 24), tail=(16, 10 * w), jaw=.9)
    t.root.rotation_euler = Euler((0, D(p['roll']), D(p['yaw'])))
    t.hips.location.z = .5 + p['z']; t.hips.rotation_euler = Euler((D(p['lean']), 0, 0))
    q = p['squash']; t.hips.scale = (1 - q * .6, 1 - q * .6, 1 + q)
    t.head.rotation_euler = Euler([D(a) for a in p['head']])
    for s, a, (fwd, out) in zip((-1, 1), t.arms, p['arms']): a.rotation_euler = Euler((D(-fwd), D(-s * out), 0), 'XYZ')
    for l, a, up in zip(t.legs, p['legs'], p['lift']): l.rotation_euler = Euler((D(a), 0, 0)); l.location.z = .36 + up
    j = p['jaw']
    if t.mouth: t.jaw.scale = (1, 1, .35 + 1.15 * j); t.jaw.location.z = .15 - .03 * j; t.mouth.hide_render = t.tongue.hide_render = j < .2
    else: t.jaw.rotation_euler = Euler((D(3 + 21 * j), 0, 0));
    for e in t.eyes: e.scale.z = p['eye']
    for s, b in t.brows:
        if 'z0' not in b: b['z0'] = b.location.z
        b.location.z = b['z0'] + p['brow'][0]; b.rotation_euler = Euler((0, D(-s * p['brow'][1]), 0))
    t.tail.rotation_euler = Euler((D(p['tail'][0]), 0, D(p['tail'][1])))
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
    s = stage(cell, cell, samples, True)
    bg = s.world.node_tree.nodes['Background']; bg.inputs[0].default_value = srgb('#cfe0ff'); bg.inputs[1].default_value = .55
    light('AREA', (-2.5, -5, 5.5), (0, 0, 1), 420, '#fff0d8', 3)
    light('AREA', (4.5, -2.5, 2.5), (0, 0, 1), 120, '#ffd9a8', 3)
    light('AREA', (1.5, 5, 4), (0, 0, 1.2), 420, '#fff4d0', 2.5)
    camera((0, -9, 2.3), (0, 0, 1.12), ortho=2.95)


CAST = {'lion': lion, 'croc': croc, 'penguin': penguin, 'bear': bear, 'toucan': toucan, 'fennec': fennec}
if JOB in ('test', 'sheets'):
    test = JOB == 'test'
    rows = []
    for name, build in CAST.items():
        if ONLY and name not in ONLY: continue
        wipe(); cast_stage(CELL, 24 if test else 18); t = build()
        cells = []
        for r in ROWS:
            line = [(pose(t, r, k / COLS), grab(os.path.join(OUT, f'cell-{name}.png')))[1] for k in ([1] if test else range(COLS))]
            cells.append(np.concatenate(line, 1))
        if test: rows.append(np.concatenate(cells, 1))
        else: save(np.concatenate(cells[::-1], 0), os.path.join(OUT, f'{name}.webp'))
    if test:
        a = np.concatenate(rows[::-1], 0); a[..., :3] = a[..., :3] * a[..., 3:] + np.array([.55, .68, .75]) * (1 - a[..., 3:]); a[..., 3] = 1
        save(a, os.path.join(OUT, 'test.png'), 'PNG')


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
    global BIOME, LAND, SHAPES
    import json
    d = json.load(open(ONLY[0])); BIOME = d['id']; LAND = LANDS[BIOME]; SHAPES = np.array(d['shapes'], int).reshape(d['h'], d['w']); return np.array(d['cells'], int).reshape(d['h'], d['w']), d['centres']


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
    def __init__(self, name):
        self.mats = [mat('#000001', *a).copy() for a in ((.36, .35, .12), (.6, .1, .12, 0, 4))]; self.name = name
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


def spread(mask, r):
    """Grows a mask by r cells in every direction."""
    out = mask.copy(); m = np.pad(mask, r); h, w = mask.shape
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy <= r * r + 1: out |= m[r + dy:r + dy + h, r + dx:r + dx + w]
    return out


GAP, RIM = 2, 3                         # Cells kept clear on each side of a border, and the width of the coloured rim.


def territory(cells, i, tints, kit, h, foot):
    """One patch of land with its scenery, on a pivot so that it can rise."""
    edge, top = dye(tints); mask = cells == i; root = pivot('land'); made = []
    # An even groove runs between neighbours, so that no edge ever covers the next.
    cut = mask & ~spread((cells >= 0) & ~mask, GAP); line = outline(cut, 0, 4); inner = outline(~spread(~cut, RIM), 0, 4); ctr = line.mean(0)
    made.append(slab(line, foot, h - .2, .14, mat(LAND['cliff'], .8, 0, 0, 0, 2.5)))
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
        line = outline(cells == i, -.17, 4); bpy.context.view_layer.update()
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
        fronts.append((line[:, 1].mean(), x0, y0, tinted(*[q[0] for q in strips], TINTS[HOME[BIOME][i % 2]])))
        for o in made + [root]: bpy.data.objects.remove(o, do_unlink=True)
    json.dump(boxes, open(os.path.join(OUT, 'land.json'), 'w'))
    # One still of the whole map, for the menu.
    for _, x, y, a in sorted(fronts, key=lambda f: -f[0]): h, w = a.shape[:2]; at = menu[y:y + h, x:x + w]; at[..., :3] += (a[..., :3] - at[..., :3]) * a[..., 3:]
    save(menu, os.path.join(OUT, 'menu.webp'), quality=86)

if JOB == 'views':
    # name: camera height in degrees, facing, cell size, poses
    VIEWS = {'near': (28, 222, 400, ROWS), 'far': (12, 28, 208, ROWS), 'map': (39, 16, 176, ['idle', 'cheer'])}
    for name, build in CAST.items():
        for view, (up, yaw, cell, poses) in VIEWS.items():
            if any(o in CAST for o in ONLY) and name not in ONLY or any(o in VIEWS for o in ONLY) and view not in ONLY: continue
            wipe(); cast_stage(cell, 14 if DRAFT else 18); cam = bpy.context.scene.camera
            cam.location = (0, -9 * math.cos(D(up)), 1.12 + 9 * math.sin(D(up))); cam.rotation_euler = (D(90 - up), 0, 0)
            t = build(); base = t.yaw; rows = []
            for r in poses:
                line = []
                for k in ([2] if DRAFT else range(12)):
                    pose(t, r, k / (3 if DRAFT else 12)); t.root.rotation_euler.z += D(yaw - base); line.append(grab(os.path.join(OUT, f'cell-{name}-{view}.png')))
                rows.append(np.concatenate(line, 1))
            save(np.concatenate(rows[::-1], 0), os.path.join(OUT, f'{name}-{view}.webp'))

def lowland(cells, centres, kit, spots):
    """The rest of the map lies level, far below the battle."""
    before = set(bpy.data.objects); island(cells, kit)
    for i in range(len(centres)): territory(cells, i, TINTS[HOME[BIOME][i % 2]], kit, LEVEL, -.1)
    low = pivot('low', (0, 21, -8.5)); low.scale = (1.9,) * 3
    for o in set(bpy.data.objects) - before - {low}:
        if o.parent is None: o.parent = low
    # Nothing down there may poke out through the cliffs.
    bpy.context.view_layer.update()
    for o in list(bpy.data.objects):
        q = o.matrix_world.translation
        if o.name.startswith('copy') and any(abs(q.x - x) < 9 and abs(q.y - y) < 6.5 for x, y in spots): bpy.data.objects.remove(o, do_unlink=True)


def platform(line, who, kit, spots, fits=lambda x, y: True):
    """One tall territory on a pivot, dressed with (x, y, kind, which, size) scenery."""
    before = set(bpy.data.objects); ctr = line.mean(0); edge, top = dye(who)
    slab(line, -9, -.2, .2, mat(LAND['cliff'], .8, 0, 0, 0, 2.5))
    for z in (-1.3, -2.9, -4.6): slab(ctr + (line - ctr) * .99, z, z + .24, .1, mat(LAND['band'], .8, 0, 0))
    slab(ctr + (line - ctr) * 1.015, -.42, 0, .19, edge); slab(ctr + (line - ctr) * .93, -.12, .06, .06, top)
    for x, y, kind, k, sz in spots:
        if fits(x, y): copy(kit[kind][k], x, y, .06, sz, k * 70)
    root = pivot('platform')
    for o in set(bpy.data.objects) - before - {root}:
        if o.parent is None: o.parent = root
    return root


def dressing(line, near):
    mid, half = (line.max(0) + line.min(0)) / 2, (line.max(0) - line.min(0)) / 2
    spots = ((-.72, .5, 'trees', 0, .95), (.74, .62, 'trees', 1, .85), (-.78, -.25, 'stones', 1, .42), (.1, .74, 'grass', 0, 1), (-.4, .72, 'grass', 1, 1), (.8, -.3, 'grass', 2, .7), (.74, -.42, 'stones', 2, .4))
    return [(mid[0] + dx * half[0], mid[1] + dy * half[1], kind, k, sz) for dx, dy, kind, k, sz in spots if not (near and kind == 'trees' and dx < 0)]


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


def matched(cells, near, far):
    """Two platforms whose facing edges are cut along one wavy line, and how far each slides to meet the other."""
    u = np.array(far, float) - near; span = np.linalg.norm(u); u /= span; side = np.array([-u[1], u[0]])
    # A sheet of cells in the units `outline` uses, shifted so that everything fits on it.
    yy, xx = np.mgrid[0:420, 0:352]; X, Y = (xx - 176) / 10, (82 - yy) / 10 + 14
    def patch(i, size, at):
        ys, xs = np.nonzero(cells == i); m = ((xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2)
        cx, cy = np.rint((X - at[0]) / size * 10 + m[0]).astype(int), np.rint(m[1] - (Y - at[1]) / size * 10).astype(int)
        ok = (cx >= 0) & (cy >= 0) & (cx < cells.shape[1]) & (cy < cells.shape[0]); out = np.zeros_like(ok); out[ok] = cells[cy[ok], cx[ok]] == i
        return out
    # Slide them together until they overlap a little.
    for slide in np.arange(2, span, .2):
        a, b = near + u * slide * .42, far - u * slide * .58; A, B = patch(10, 1.16, a), patch(2, 1.75, b)
        if (A & B).sum() > 260: break
    along = X * u[0] + Y * u[1]; across = X * side[0] + Y * side[1]; both = A & B; c, w = along[both].mean(), across[both].mean()
    cut = c + .42 * np.sin((across - w) * 1.15) + .2 * np.sin((across - w) * 2.6 + 1); bridge = (np.abs(along - cut) < 1.7) & (np.abs(across - w) < 4.1 - .5 * np.abs(along - cut) ** 1.5)
    lines, fits = [], []
    for mask, slid in (((A | bridge) & ~(B & (along > cut)) & (along < cut), a - near), ((B | bridge) & (along >= cut), b - far)):
        # Round the corners where the cut leaves the coast; the cut itself stays put.
        soft = np.pad(mask.astype(np.float32), 24)
        for _ in range(4):
            for ax in (0, 1): soft = sum(np.roll(soft, k, ax) for k in range(-4, 5)) / 9
        mask = soft[24:-24, 24:-24] > .5
        line = outline(mask, -.17, 4) + np.array([0, 14]) - slid; lines.append(line); q = mask.copy()
        for ax in (0, 1): q = q & np.roll(q, 9, ax) & np.roll(q, -9, ax)
        fits.append(lambda x, y, q=q, slid=slid: q[int(round(82 - (y + slid[1] - 14) * 10)), int(round((x + slid[0]) * 10 + 176))])
    return lines, fits, (a - near, b - far), u * c + side * w


if JOB == 'join':
    import json
    cells, centres = grid(); near, far = SPOTS['full']; lines, fits, slides, meet = matched(SHAPES, near, far)
    # They gather speed and stop dead when they touch.
    steps = [(k / (JOIN - 1)) ** 2 for k in range(JOIN)]
    wipe(); s = stage(1920, 1080, 20, False); quick(s, 16 if DRAFT else 48); daylight(); camera(*FACE_CAM, lens=32); kit = scenery(); paints = [Paint('near'), Paint('far')]
    lowland(cells, centres, kit, (near, far, np.array(near) + slides[0], np.array(far) + slides[1]))
    roots = [platform(lines[i], paints[i], kit, dressing(lines[i], i == 0), fits[i]) for i in (0, 1)]; heavens('Window', LAND['sky']); lamps = [o for o in bpy.data.objects if o.type == 'LIGHT']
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
    # How far each platform has slid, where they touch, and where each picture of owned ground goes.
    json.dump(dict(near=[[float(c * t) for c in slides[0]] for t in steps], far=[[float(c * t) for c in slides[1]] for t in steps], meet=[float(c) for c in meet], boxes={q: [b[k] for k in sorted(b)] for q, b in boxes.items()}), open(os.path.join(OUT, 'join.json'), 'w'))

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
    for name, build in CAST.items():
        if any(o in CAST for o in ONLY) and name not in ONLY: continue
        wipe(); cast_stage(CELL, 14); t = build(); rows = []
        for r in ('pull', 'heave'):
            rows.append(np.concatenate([(pose(t, r, k / 12), grab(os.path.join(OUT, f'cell-{name}-tug.png')))[1] for k in ([0] if DRAFT else range(12))], 1))
        save(np.concatenate(rows[::-1], 0), os.path.join(OUT, f'{name}-tug.' + ('png' if DRAFT else 'webp')), 'PNG' if DRAFT else 'WEBP')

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
    for name, build in CAST.items():
        if any(o in CAST for o in ONLY) and name not in ONLY: continue
        wipe(); cast_stage(CELL, 14); t = build(); pose(t, 'pull', 0); bpy.context.view_layer.update()
        arm = min(t.arms, key=lambda a: (a.matrix_world @ Vector((0, 0, -.47))).y); paw = [o for o in arm.children if o.location.z < -.4]
        for o in bpy.data.objects:
            if o.type in ('MESH', 'CURVE') and o not in paw: o.visible_camera = False
        rows = [np.concatenate([(pose(t, r, k / 12), grab(os.path.join(OUT, f'cell-{name}-grip.png')))[1] for k in range(12)], 1) for r in ('pull', 'heave')]
        print('PAW', name, [[round(float(v), 3) for v in np.argwhere(row[:, k * CELL:(k + 1) * CELL, 3] > .5).mean(0)] for row in rows for k in (0, 6)])
        save(np.concatenate(rows[::-1], 0), os.path.join(OUT, f'{name}-grip.webp'))

if JOB == 'cover':
    # The box art: the lion and the crocodile nose to nose at sunrise, over the name in letter tiles.
    import json
    BIOME, LAND = 'savanna', LANDS['savanna']; font = bpy.data.fonts.load(os.path.abspath(os.path.join(os.path.dirname(__file__), '../node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff2')))
    wide, tall = (1200, 1800); wipe(); s = stage(wide, tall, 48 if DRAFT else 128, False)
    if DRAFT: s.render.resolution_percentage = 45
    heavens('Window', ((0, '#ffd98a'), (.42, '#ffcf7a'), (.62, '#ff9d5c'), (1, '#e8604f')))
    light('AREA', (-5, -9, 9), (0, 0, 2.4), 1250, '#fff0d8', 5); light('AREA', (7, -6, 4), (0, 0, 2), 420, '#ffd0a0', 5); light('AREA', (0, 7, 7), (0, 0, 3), 1700, '#ffd98a', 5)
    camera((0, -24, 3.6), (0, 0, 3.4), lens=90)
    bpy.ops.mesh.primitive_cylinder_add(vertices=256, radius=5.6, depth=.1); sun = finish(bpy.context.object, (0, 34, 7.7), (1, 1, 1), mat('#ffe9a4', 1, 0, 0, 1.0), None, (90, 0, 0)); sun.active_material.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1); sun.visible_diffuse = sun.visible_shadow = False
    for x, y, z, r, c in ((-8, 27, -4.2, 10, '#d9764a'), (8.5, 24, -5.2, 10, '#c9623f'), (0, 0, -30.05, 30, '#f0b84a')): ball((x, y, z), (r, r, r) if r > 20 else (r, 4, r * .8), mat(c, .8, .05, 0))
    acacia(-3.4, 9, 1.0, 3); acacia(3.7, 11, .85, 5)
    for k, (build, x, side) in enumerate(((lion, -1.4, 1), (croc, 1.5, -1))):
        t = build(); t.yaw = side * (34 if side > 0 else 27); pose(t, 'face', .1); t.root.scale = (2.15,) * 3; t.root.location = (x, 0 if side > 0 else .5, 0)
    ink = mat('#2a1620', .6, 0, 0)
    for k, ch in enumerate('PELEA'):
        q = pivot('tile', ((k - 2) * 1.0, -2.6, .3)); q.rotation_euler = (D(-6), 0, D(0)); q.rotation_euler.y = D((-2.5, 2, -1.5, 2, -2.5)[k]); q.scale = (.88,) * 3
        box((0, .16, -.05), (1.06, .3, 1.1), mat('#e0a455', .45, .3), q, 0, .13); box((0, 0, 0), (1.06, .3, 1.06), mat('#fff6e2', .35, .4), q, 0, .13)
        cu = bpy.data.curves.new('letter', 'FONT'); cu.body = ch; cu.font = font; cu.size = 1.12; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = .02; cu.offset = .012; cu.bevel_depth = .008
        o = bpy.data.objects.new('letter', cu); bpy.context.collection.objects.link(o); cu.materials.append(ink); o.parent = q; o.location = (0, -.165, 0); o.rotation_euler = (D(90), 0, 0)
    # Shown far larger than in the game, so everything is made smoother.
    for o in bpy.data.objects:
        if o.name.startswith('Sphere'): m = o.modifiers.new('fine', 'SUBSURF'); m.levels = 0; m.render_levels = 2
        if o.name.startswith('Cube'): next(m for m in o.modifiers if m.type == 'BEVEL').segments = 10
    save(grab(os.path.join(OUT, 'cell-cover.png')), os.path.join(OUT, 'cover.png'), 'PNG')

if JOB == 'icon':
    # The lion's face looking out of a gold ring, like the round portraits in the game.
    side = 512; wipe(); cast_stage(side, 128); t = lion(); t.yaw = 14; pose(t, 'face', .1); bpy.context.view_layer.update()
    eye = t.head.matrix_world @ Vector((0, 0, .36)); camera((eye.x, -9, eye.z + .5), (eye.x, 0, eye.z), ortho=2.05)
    face = grab(os.path.join(OUT, 'cell-icon.png')); yy, xx = np.mgrid[0:side, 0:side] + .5; r = np.hypot(xx - side / 2, yy - side / 2)
    disc = lambda edge: np.clip(edge - r + .5, 0, 1)[..., None]
    # The picture's rows run upwards. The mane may stand out over the top of the ring, but the body stays inside it.
    mask = np.where(yy[..., None] > side * .5, disc(254), disc(222)); a = face[..., 3:] * mask; out = np.zeros((side, side, 3))
    for edge, c in ((254, '#8a3d12'), (246, '#ffc857'), (222, '#35a6b8')): k = disc(edge); out = out * (1 - k) + np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]) * k
    out = np.concatenate([out * (1 - a) + face[..., :3] * a, disc(254)], 2)
    save(out.reshape(256, 2, 256, 2, 4).mean((1, 3)), os.path.join(OUT, 'icon.png'), 'PNG')
