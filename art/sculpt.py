"""Sculpts animals for art/toy.py: shapes that melt into each other like clay, cast in rubber, with carved tufts of hair.

A clay part is one of
  ball(centre, radii, colour, turn=(x, y, z) degrees)
  limb(from, to, start radius, end radius, colour)
with `soft`, how far it melts into its neighbours; and `cut` to carve it out instead, with `paint` to colour the hollow.
"""
import math
import bpy, openvdb
import numpy as np
from mathutils import Euler, Matrix


def srgb(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def ball(at, radii, colour, turn=(0, 0, 0), soft=.06, cut=False, paint=False):
    r = np.array(radii if hasattr(radii, '__len__') else (radii,) * 3, float); m = np.array(Euler([math.radians(a) for a in turn]).to_matrix()); at = np.array(at, float)
    def far(p):
        q = (p - at) @ m; a = np.linalg.norm(q / r, axis=-1); b = np.linalg.norm(q / r ** 2, axis=-1); return a * (a - 1) / np.maximum(b, 1e-6)
    return dict(far=far, box=(at - r.max(), at + r.max()), colour=srgb(colour), soft=soft, cut=cut, paint=paint)


def limb(a, b, ra, rb, colour, soft=.06, cut=False):
    a, b = np.array(a, float), np.array(b, float); d = b - a
    def far(p):
        t = np.clip(((p - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)
    return dict(far=far, box=(np.minimum(a - ra, b - rb), np.maximum(a + ra, b + rb)), colour=srgb(colour), soft=soft, cut=cut)


def mirror(*parts):
    """The same parts again on the other side."""
    flip = np.array([-1, 1, 1]); out = []
    for p in parts:
        lo, hi = p['box']; far = p['far']; out += [p, dict(p, far=lambda q, far=far: far(q * flip), box=(np.minimum(lo * flip, hi * flip), np.maximum(lo * flip, hi * flip)))]
    return out


def skin(name, rough=.62, sheen=.25, scale=0, shine=0):
    """Takes its colour from what was sculpted. `scale` covers it in scales, that many to a unit."""
    if name in bpy.data.materials: return bpy.data.materials[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']
    c = n.new('ShaderNodeAttribute'); c.attribute_name = 'Tint'; l.new(c.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = .2; b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Sheen Roughness'].default_value = .45
    if shine:
        # Moulded rubber: a soft shine, and light that sinks in a little.
        b.inputs['Coat Weight'].default_value = shine; b.inputs['Coat Roughness'].default_value = .2; b.inputs['Specular IOR Level'].default_value = .5; b.inputs['Sheen Weight'].default_value = 0; b.inputs['Subsurface Weight'].default_value = .12; b.inputs['Subsurface Radius'].default_value = (.12, .06, .04)
    if scale:
        # Each scale is domed, with a dark seam round it.
        at, v = n.new('ShaderNodeAttribute'), n.new('ShaderNodeTexVoronoi'); at.attribute_name = 'Rest'; v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Scale'].default_value = scale; v.inputs['Randomness'].default_value = .72; l.new(at.outputs['Vector'], v.inputs['Vector'])
        r = n.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs['From Max'].default_value = .22; l.new(v.outputs['Distance'], r.inputs[0])
        k = n.new('ShaderNodeBump'); k.inputs['Strength'].default_value = .4; k.inputs['Distance'].default_value = .01; l.new(r.outputs[0], k.inputs['Height']); l.new(k.outputs['Normal'], b.inputs['Normal'])
        x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; g = n.new('ShaderNodeMapRange'); g.inputs['To Min'].default_value = .68; l.new(r.outputs[0], g.inputs[0]); l.new(c.outputs['Color'], x.inputs[6]); l.new(g.outputs[0], x.inputs[7]); l.new(x.outputs[2], b.inputs['Base Color'])
    return m


def clay(parts, parent, cell=.014, name='clay', rough=.62, blur=.018, scale=0, shine=0):
    """Melts parts together into one smooth skin, each keeping its own colour."""
    lo, hi = np.min([p['box'][0] for p in parts if not p['cut']], 0) - 4 * cell, np.max([p['box'][1] for p in parts if not p['cut']], 0) + 4 * cell
    n = np.ceil((hi - lo) / cell).astype(int); grid = np.stack(np.meshgrid(*[lo[k] + np.arange(n[k]) * cell for k in range(3)], indexing='ij'), -1)
    d = None
    for p in parts:
        e = p['far'](grid); k = p['soft']
        if d is None: d = e
        elif p['cut']: h = np.maximum(k - np.abs(d + e), 0) / k; d = np.maximum(d, -e) + h * h * k / 4
        else: h = np.maximum(k - np.abs(d - e), 0) / k; d = np.minimum(d, e) - h * h * k / 4
    g = openvdb.FloatGrid(background=4 * cell); g.copyFromArray(np.clip(d, -4 * cell, 4 * cell).astype(np.float32)); at, quads = g.convertToQuads(0.); at = at * cell + lo
    solid = [p for p in parts if not p['cut']]; w = np.stack([np.exp(-np.clip(p['far'](at), -.2, 1) / blur) for p in solid], 1); w /= w.sum(1, keepdims=True)
    tint = w @ np.stack([p['colour'] for p in solid])
    for p in parts:
        # A hollow can have a colour of its own.
        if p.get('paint'): k = np.exp(-(p['far'](at) / blur) ** 2)[:, None]; tint = tint * (1 - k) + p['colour'] * k
    me = bpy.data.meshes.new(name); me.from_pydata(at.tolist(), [], quads[:, ::-1].tolist()); me.update()
    me.attributes.new('Tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.concatenate([tint, np.ones((len(at), 1))], 1).astype(np.float32).ravel()); me.shade_smooth()
    # Scales are drawn where they were before a limb bends, so that they bend with it.
    if scale: me.attributes.new('Rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', at.astype(np.float32).ravel())
    a, b, c = (at[quads[:, k]] - at.mean(0) for k in (0, 2, 1))
    if np.einsum('ij,ij', a, np.cross(b, c)) < 0: me.flip_normals()
    me.materials.append(skin(f'skin-{rough}-{scale}-{shine}', rough, scale=scale, shine=shine)); me.update(); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.parent = parent
    return o


def rubber(parts, parent, cell=.0095, name='rubber', rough=.38, blur=.012, shine=.32, scale=0):
    """Clay cast in rubber: smooth all over."""
    o = clay(parts, parent, cell, name, rough, blur, scale, shine); m = o.modifiers.new('smooth', 'SMOOTH'); m.factor = .5; m.iterations = 5; return o


def tufts(roots, ways, up, lengths, widths, colours, parent, seed=1, droop=.35, curl=.12, arch=.1, flutes=5, flat=.62, rough=.42, shine=.25):
    """Hair as a toy maker carves it: thick, grooved locks that arch out and taper to a point."""
    rng = np.random.default_rng(seed); n = len(roots); roots, ways, up, colours = (np.array(q, float) for q in (roots, ways, up, colours)); L, W = (np.broadcast_to(q, n)[:, None] for q in (lengths, widths))
    ways /= np.linalg.norm(ways, axis=1, keepdims=True); side = np.cross(ways, up); side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6); out = np.cross(side, ways); swing = rng.uniform(-1, 1, n)[:, None] * curl
    s = np.linspace(0, 1, 22); body = np.interp(s, (0, .06, .16, .4, .65, .85, .95, 1), (.2, .62, .9, 1, .84, .48, .2, .02)); a = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    mid = roots[:, None] + ways[:, None] * (L * s)[..., None] + side[:, None] * (swing * L * np.sin(s * 3.6) * s)[..., None] + out[:, None] * (arch * L * np.sin(np.pi * s) )[..., None]; mid[..., 2] -= droop * L * s ** 2
    along = np.gradient(mid, axis=1); along /= np.linalg.norm(along, axis=2, keepdims=True); x = np.cross(along, out[:, None]); x /= np.linalg.norm(x, axis=2, keepdims=True); y = np.cross(x, along)
    dip = (.5 + .5 * np.cos(a * flutes * 2)) ** 2; deep = np.interp(s, (0, .05, .22, .8, 1), (0, .15, 1, 1, 0)); r = 1 - .17 * dip[None] * deep[:, None]
    at = mid[:, :, None] + x[:, :, None] * (W[..., None] * (body[:, None] * r * np.cos(a)))[..., None] + y[:, :, None] * (W[..., None] * (body[:, None] * r * np.sin(a)) * flat)[..., None]
    lit = np.interp(s, (0, .3, 1), (.55, .9, 1.12))[:, None] * (1 - .3 * dip[None] * deep[:, None]); t = colours[:, None, None] * lit[None, ..., None] * rng.uniform(.9, 1.1, (n, 1, 1, 1))
    k, m = len(s), len(a); i = np.arange(k * m).reshape(k, m); q = np.stack([i[:-1], i[1:], np.roll(i, -1, 1)[1:], np.roll(i, -1, 1)[:-1]], -1).reshape(-1, 4); quads = (q[None] + np.arange(n)[:, None, None] * k * m).reshape(-1, 4)
    me = bpy.data.meshes.new('tufts'); me.from_pydata(at.reshape(-1, 3).tolist(), [], quads.tolist()); me.update(); t = np.clip(t.reshape(-1, 3), 0, 1)
    me.attributes.new('Tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.concatenate([t, np.ones((len(t), 1))], 1).astype(np.float32).ravel()); me.shade_smooth(); me.materials.append(skin(f'skin-{rough}-0-{shine}', rough, shine=shine))
    o = bpy.data.objects.new('tufts', me); bpy.context.collection.objects.link(o); o.parent = parent; return o


def rig(limb):
    """What hangs on a limb, as it was made: skins as their points, and claws and the like by where they are."""
    out = []
    for o in limb.children:
        if o.type == 'MESH' and o.matrix_basis.is_identity: v = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', v); out.append((o, v.reshape(-1, 3).astype(float)))
        else: out.append((o, o.matrix_basis.copy()))
    return out


def turn(p, rest, joints):
    """Points on a limb once its joints bend. Each joint is (y, z, how gently, degrees), from the body outwards."""
    p = p.copy()
    for y, z, r, a in joints[::-1]:
        w = np.clip((z + r - rest[:, 2]) / (2 * r), 0, 1); w = np.radians(a) * w * w * (3 - 2 * w); c, s = np.cos(w), np.sin(w); dy, dz = p[:, 1] - y, p[:, 2] - z; p[:, 1], p[:, 2] = y + dy * c - dz * s, z + dy * s + dz * c
    return p


def bend(parts, joints):
    """Bends a limb at its joints, the skin stretching smoothly round them."""
    for o, was in parts:
        if isinstance(was, np.ndarray): o.data.vertices.foreach_set('co', turn(was, was, joints).astype(np.float32).ravel()); o.data.update()
        else:
            at = np.array(was.translation)[None]; axes = np.array(was.to_3x3()); full = sum(math.radians(a) * (at[0, 2] < z) for y, z, r, a in joints); c, s = math.cos(full), math.sin(full)
            m = Matrix((np.array([[1, 0, 0], [0, c, -s], [0, s, c]]) @ axes).tolist()).to_4x4(); m.translation = turn(at, at, joints)[0]; o.matrix_basis = m


def plant(hip, foot, knee, ankle):
    """The angles of hip, knee and ankle that put an ankle at `foot`, the sole turned to `foot[2]` degrees. Everything is (y, z), and the joints are measured from the hip."""
    K, A = np.array(knee[:2]), np.array(ankle[:2]); T = np.array(foot[:2]) - hip; a, b = np.linalg.norm(K), np.linalg.norm(A - K); d = min(max(np.linalg.norm(T), abs(a - b) + .02), (a + b) * .9995)
    inner = lambda d: math.acos(max(-1, min(1, (a * a + b * b - d * d) / (2 * a * b)))); way = -1 if K[0] * A[1] - K[1] * A[0] < 0 else 1; k = way * (inner(np.linalg.norm(A)) - inner(d))
    c, s = math.cos(k), math.sin(k); q = A - K; at = K + [q[0] * c - q[1] * s, q[0] * s + q[1] * c]; h = math.atan2(T[1], T[0]) - math.atan2(at[1], at[0]); h = (h + math.pi) % (2 * math.pi) - math.pi
    return math.degrees(h), math.degrees(k), foot[2] - math.degrees(h + k)
