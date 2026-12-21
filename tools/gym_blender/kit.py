"""Shared sculpting kit for the 산타 체육관 characters: numpy distance fields → meshes, hair curves, materials, light.

Every character is one parametric model, so pose A and B and all eight tiers are the same person or animal.
Units: 1.0 = Santa's head width. Z is up and -Y faces the camera.
"""
import math

import bpy
import numpy as np
import openvdb

RNG = np.random.default_rng(1225)


def V(*xs):
    return np.array(xs, np.float32)


def rot(axis, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]],
                     "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis], np.float32)


def spline(points, n):
    """Catmull-Rom through rows of any width (xyz + radius)."""
    p = np.asarray(points, np.float32)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    segs = len(p) - 3
    for u in np.linspace(0, segs, n):
        i = min(int(u), segs - 1)
        t = u - i
        a, b, c, d = p[i:i + 4]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out, np.float32)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def noise3(p, scale, seed=0):
    """Cheap smooth noise from a few rotated sines, about -1..1."""
    r = np.random.default_rng(seed)
    total = 0
    for _ in range(5):
        k = r.normal(size=3)
        k = k / np.linalg.norm(k) * scale * r.uniform(.6, 1.5)
        total = total + np.sin(p @ k.astype(np.float32) * 2 * math.pi + r.uniform(0, 6.28))
    return total / 3.2


class Field:
    def __init__(self, lo, hi, h=.025):
        self.lo, self.h = V(*lo), h
        self.n = np.ceil((V(*hi) - self.lo) / h).astype(int) + 1
        self.ax = [self.lo[i] + h * np.arange(self.n[i], dtype=np.float32) for i in range(3)]
        self.a = np.full(self.n, 9., np.float32)

    def copy(self):
        f = object.__new__(Field)
        f.lo, f.h, f.n, f.ax, f.a = self.lo, self.h, self.n, self.ax, self.a.copy()
        return f

    def grid(self, s=(slice(None),) * 3):
        return np.meshgrid(*[self.ax[i][s[i]] for i in range(3)], indexing="ij", sparse=True)

    def _box(self, lo, hi):
        i0 = np.clip(np.floor((lo - self.lo) / self.h).astype(int), 0, self.n - 1)
        i1 = np.clip(np.ceil((hi - self.lo) / self.h).astype(int) + 1, 1, self.n)
        return tuple(slice(a, max(b, a + 1)) for a, b in zip(i0, i1))

    def merge(self, s, d, k, cut=False):
        a = self.a[s]
        if cut:
            a, d = -a, d
        if k > 0:
            m = np.maximum(k - np.abs(a - d), 0) / k
            out = np.minimum(a, d) - m * m * k * .25
        else:
            out = np.minimum(a, d)
        self.a[s] = -out if cut else out

    def ell(self, c, r, k=.05, R=None, cut=False):
        c, r = V(*c), V(*(r if np.ndim(r) else (r,) * 3))
        pad = float(r.max()) + k + .12
        s = self._box(c - pad, c + pad)
        x, y, z = self.grid(s)
        x, y, z = x - c[0], y - c[1], z - c[2]
        if R is not None:
            x, y, z = (R[0, i] * x + R[1, i] * y + R[2, i] * z for i in range(3))
        k0 = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
        k1 = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2) + 1e-6
        d = np.where(k0 < .05, -float(r.min()), k0 * (k0 - 1) / k1)
        self.merge(s, d.astype(np.float32), k, cut)
        return self

    def cone(self, a, b, ra, rb, k=.05, cut=False, flat=None):
        a, b = V(*a), V(*b)
        rm = max(ra, rb)
        pad = rm + k + .12
        s = self._box(np.minimum(a, b) - pad, np.maximum(a, b) + pad)
        x, y, z = self.grid(s)
        ab = b - a
        t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / max(float(ab @ ab), 1e-9), 0, 1)
        q = [x - a[0] - t * ab[0], y - a[1] - t * ab[1], z - a[2] - t * ab[2]]
        if flat:
            q = [v / f for v, f in zip(q, flat)]
        d = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2) - (ra + (rb - ra) * t)
        self.merge(s, d.astype(np.float32), k, cut)
        return self

    def tube(self, pts, k=.05, n=18, flat=None):
        """A tapered tube along a spline of (x, y, z, radius) rows, merged as one shape."""
        p = spline(pts, n)
        rm = p[:, 3].max()
        s = self._box(p[:, :3].min(0) - rm - k - .1, p[:, :3].max(0) + rm + k + .1)
        x, y, z = self.grid(s)
        best = None
        for a, b in zip(p[:-1], p[1:]):
            ab = b[:3] - a[:3]
            t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / max(float(ab @ ab), 1e-9), 0, 1)
            q = [x - a[0] - t * ab[0], y - a[1] - t * ab[1], z - a[2] - t * ab[2]]
            if flat:
                q = [v / f for v, f in zip(q, flat)]
            d = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2) - (a[3] + (b[3] - a[3]) * t)
            best = d if best is None else np.minimum(best, d)
        self.merge(s, best.astype(np.float32), k)
        return self

    def box(self, c, half, r=.03, k=0., R=None, cut=False):
        c, half = V(*c), V(*half)
        pad = float(np.linalg.norm(half)) + k + .1
        s = self._box(c - pad, c + pad)
        x, y, z = self.grid(s)
        x, y, z = x - c[0], y - c[1], z - c[2]
        if R is not None:
            x, y, z = (R[0, i] * x + R[1, i] * y + R[2, i] * z for i in range(3))
        q = [np.abs(v) - (e - r) for v, e in zip((x, y, z), half)]
        out = np.sqrt(sum(np.maximum(v, 0) ** 2 for v in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
        self.merge(s, out.astype(np.float32), k, cut)
        return self

    def where(self, fn):
        """Replace the field by fn(a, x, y, z)."""
        self.a = np.asarray(fn(self.a, *self.grid()), np.float32) * np.ones(1, np.float32)
        return self

    def sample(self, p):
        q = (np.asarray(p, np.float32) - self.lo) / self.h
        i = np.clip(np.round(q).astype(int), 0, self.n - 1)
        return self.a[i[:, 0], i[:, 1], i[:, 2]]

    def mesh(self, name, mat, color=None, relax=2):
        g = openvdb.FloatGrid(9.)
        g.copyFromArray(np.clip(self.a, -9, 9))
        g.gridClass = openvdb.GridClass.LEVEL_SET
        points, quads = g.convertToQuads(isovalue=0.)
        points = points * self.h + self.lo
        return make_mesh(name, points, quads[:, ::-1], mat, color, relax)


def make_mesh(name, points, faces, mat, color=None, relax=0):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(points))
    me.vertices.foreach_set("co", np.asarray(points, np.float32).ravel())
    k = faces.shape[1]
    me.loops.add(faces.size)
    me.loops.foreach_set("vertex_index", np.asarray(faces, np.int32).ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(0, faces.size, k, dtype=np.int32))
    me.update(calc_edges=True)
    if len(me.polygons):
        # outward faces: the signed volume must be positive
        p, f = np.asarray(points), np.asarray(faces)
        vol = np.einsum("ij,ij->i", p[f[:, 0]], np.cross(p[f[:, 1]], p[f[:, 2]])).sum()
        if vol < 0:
            me.flip_normals()
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if relax:
        mod = ob.modifiers.new("relax", "SMOOTH")
        mod.iterations, mod.factor = relax, .5
        dg = bpy.context.evaluated_depsgraph_get()
        new = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        ob.modifiers.clear()
        ob.data = new
        me = new
    if color is not None:
        co = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", co)
        rgb = np.asarray(color(co.reshape(-1, 3)), np.float32)
        rgba = np.ones((len(rgb), 4), np.float32)
        rgba[:, :3] = rgb
        me.color_attributes.new("tint", "FLOAT_COLOR", "POINT").data.foreach_set("color", rgba.ravel())
    me.materials.clear()
    me.materials.append(mat)
    return ob


def surface(ob, count, rng=RNG):
    """Random points and normals on a mesh, weighted by area."""
    me = ob.data
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    no = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("normal", no); no = no.reshape(-1, 3)
    tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get("vertices", tri); tri = tri.reshape(-1, 3)
    a, b, c = co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    pick = rng.choice(len(tri), count, p=area / area.sum())
    u, v = rng.random((2, count, 1), np.float32)
    flip = (u + v) > 1
    u, v = np.where(flip, 1 - u, u), np.where(flip, 1 - v, v)
    t = tri[pick]
    p = co[t[:, 0]] * (1 - u - v) + co[t[:, 1]] * u + co[t[:, 2]] * v
    n = no[t[:, 0]] * (1 - u - v) + no[t[:, 1]] * u + no[t[:, 2]] * v
    return p, n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def hair(name, pts, radius, color, mat):
    """pts: N×K×3 strands. radius: K or N×K. color: N×3."""
    n, k = pts.shape[:2]
    data = bpy.data.hair_curves.new(name)
    data.add_curves([k] * n)
    data.attributes["position"].data.foreach_set("vector", np.asarray(pts, np.float32).ravel())
    at = data.attributes.get("radius") or data.attributes.new("radius", "FLOAT", "POINT")
    at.data.foreach_set("value", np.broadcast_to(np.asarray(radius, np.float32), (n, k)).ravel().copy())
    rgba = np.ones((n, 4), np.float32)
    rgba[:, :3] = color
    data.attributes.new("tint", "FLOAT_COLOR", "CURVE").data.foreach_set("color", rgba.ravel())
    data.materials.append(mat)
    ob = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(ob)
    return ob


def fur(name, ob, count, length, color, mat, lean=None, width=.006, droop=.25, clump=.0, clump_scale=9., keep=None,
        curl=0., rng=RNG, k=6):
    """Short coat on a mesh. length, color, lean may be functions of (points, normals)."""
    p, n = surface(ob, count, rng)
    if keep is not None:
        m = rng.random(len(p)) < keep(p, n)
        p, n = p[m], n[m]
    ln = length(p, n) if callable(length) else np.full(len(p), length, np.float32)
    ln = ln * rng.uniform(.7, 1.15, len(p))
    comb = lean(p, n) if callable(lean) else np.broadcast_to(V(*(lean or (0, 0, -1))), p.shape)
    comb = comb - n * np.sum(comb * n, 1, keepdims=True)
    jitter = rng.normal(0, .18, p.shape)
    d0 = unit(n * .9 + comb * .35 + jitter)
    if clump:
        # neighbours bend the same way, which breaks the coat into soft tufts
        w = np.stack([noise3(p, clump_scale, s) for s in (3, 4, 5)], 1)
        d0 = unit(d0 + clump * w)
    t = np.linspace(0, 1, k, dtype=np.float32)[None, :, None]
    L = ln[:, None, None]
    pts = p[:, None] - n[:, None] * .008 + d0[:, None] * t * L + (comb * droop * 2.2)[:, None] * t ** 2 * L
    if curl:
        ph = rng.uniform(0, 6.28, (len(p), 1, 1))
        side = unit(np.cross(d0, V(.3, .8, .5)))
        up = np.cross(d0, side)
        a = ph + t * 7
        pts = pts + (side[:, None] * np.cos(a) + up[:, None] * np.sin(a)) * curl * t
    col = color(p, n) if callable(color) else np.broadcast_to(V(*color), p.shape)
    col = np.clip(col * rng.uniform(.86, 1.1, (len(p), 1)), 0, 1)
    rad = width * np.linspace(1, .25, k, dtype=np.float32)
    return hair(name, pts, rad, col, mat)


def locks(name, guides, per, spread, color, mat, width=.005, tip=.25, frizz=.01, rng=RNG):
    """Clumped strands around guide curves. guides: list of K×3 arrays with the same K."""
    g = np.asarray(guides, np.float32)
    n, k = g.shape[:2]
    t = np.linspace(0, 1, k, dtype=np.float32)
    tan = unit(np.gradient(g, axis=1))
    side = unit(np.cross(tan, V(.21, .37, .9)))
    up = np.cross(tan, side)
    ang = rng.uniform(0, 6.28, (n, per, 1)); r = np.sqrt(rng.random((n, per, 1)))
    prof = (np.sin(np.clip(t * 1.25 + .28, 0, 1) * math.pi) * (1 - tip) + tip * (1 - t))[None, None]
    prof = np.maximum(prof, .06)
    spread = np.broadcast_to(np.asarray(spread, np.float32).reshape(-1, 1, 1), (n, 1, 1))
    ox, oy = np.cos(ang) * r * spread * prof, np.sin(ang) * r * spread * prof
    pts = g[:, None] + side[:, None] * ox[..., None] + up[:, None] * oy[..., None]
    wob = rng.normal(0, 1, (n, per, 1, 3)) * frizz * t[None, None, :, None]
    pts = (pts + wob).reshape(n * per, k, 3)
    col = np.broadcast_to(V(*color), (n * per, 3)) * rng.uniform(.88, 1.06, (n * per, 1))
    # lock-to-lock tone, so curls separate at small size
    col = col * np.repeat(rng.uniform(.88, 1.05, (n, 1)), per, 0)
    rad = width * np.concatenate([np.ones(k - 3), [.8, .55, .2]]).astype(np.float32)
    return hair(name, pts, rad, np.clip(col, 0, 1), mat)


# ── materials ────────────────────────────────────────────────
def material(name, rgb=(.8, .8, .8), rough=.5, metal=0., sss=0., sss_rgb=(1, .3, .15), sheen=0., sheen_rgb=(1, 1, 1), coat=0.,
             tint=False, bump=0., bump_scale=60., stretch=(1, 1, 1), emit=0., spec=.5, mottled=0.):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    put = lambda key, value: setattr(b.inputs[key], "default_value", value)
    put("Base Color", (*rgb, 1)); put("Roughness", rough); put("Metallic", metal); put("Specular IOR Level", spec)
    if sss:
        put("Subsurface Weight", sss); put("Subsurface Radius", sss_rgb); put("Subsurface Scale", .06)
    if sheen:
        put("Sheen Weight", sheen); put("Sheen Tint", (*sheen_rgb, 1)); put("Sheen Roughness", .35)
    if coat:
        put("Coat Weight", coat); put("Coat Roughness", .12)
    if emit:
        put("Emission Color", (*rgb, 1)); put("Emission Strength", emit)
    src = None
    if tint:
        a = nt.nodes.new("ShaderNodeAttribute"); a.attribute_name = "tint"
        src = a.outputs["Color"]
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = stretch
    nt.links.new(geo.outputs["Position"], mp.inputs["Vector"])
    if mottled:
        nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 3.2; nz.inputs["Detail"].default_value = 5
        nt.links.new(mp.outputs["Vector"], nz.inputs["Vector"])
        ramp = nt.nodes.new("ShaderNodeMapRange"); ramp.inputs["From Min"].default_value = .3; ramp.inputs["From Max"].default_value = .7
        ramp.inputs["To Min"].default_value = 1 - mottled; ramp.inputs["To Max"].default_value = 1 + mottled * .6
        nt.links.new(nz.outputs["Fac"], ramp.inputs["Value"])
        mix = nt.nodes.new("ShaderNodeVectorMath"); mix.operation = "SCALE"
        if src: nt.links.new(src, mix.inputs[0])
        else: mix.inputs[0].default_value = rgb
        nt.links.new(ramp.outputs["Result"], mix.inputs["Scale"])
        src = mix.outputs["Vector"]
    if src:
        nt.links.new(src, b.inputs["Base Color"])
    if bump:
        nz = nt.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = bump_scale; nz.inputs["Detail"].default_value = 3
        bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = .02
        nt.links.new(mp.outputs["Vector"], nz.inputs["Vector"])
        nt.links.new(nz.outputs["Fac"], bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def hair_material(name, rough=.45, soft=.5):
    """Tinted strands: a hair lobe mixed with diffuse so cream fur stays bright and painterly."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    a = nt.nodes.new("ShaderNodeAttribute"); a.attribute_name = "tint"
    h = nt.nodes.new("ShaderNodeBsdfHairPrincipled"); h.parametrization = "COLOR"
    h.inputs["Roughness"].default_value = rough; h.inputs["Radial Roughness"].default_value = .6
    d = nt.nodes.new("ShaderNodeBsdfDiffuse")
    mx = nt.nodes.new("ShaderNodeMixShader"); mx.inputs[0].default_value = soft
    nt.links.new(a.outputs["Color"], h.inputs["Color"]); nt.links.new(a.outputs["Color"], d.inputs["Color"])
    nt.links.new(h.outputs[0], mx.inputs[1]); nt.links.new(d.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs["Surface"])
    return m


# ── scene ────────────────────────────────────────────────────
def lap(label, _t=[None]):
    import time
    now = time.time()
    if _t[0]:
        print(f"LAP {label} {now - _t[0]:.1f}s", flush=True)
    _t[0] = now


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module="cycles")


def area(name, loc, target, size, power, rgb):
    light = bpy.data.lights.new(name, "AREA")
    light.size, light.energy, light.color = size, power, rgb
    ob = bpy.data.objects.new(name, light)
    bpy.context.collection.objects.link(ob)
    aim(ob, loc, target)
    return ob


def aim(ob, loc, target):
    from mathutils import Vector
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def stage(width, height, view_w, center, samples=64, cam_height=.6, dist=24., scale=1.):
    """Camera framing view_w units across at the subject, warm key, golden rims, transparent film."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    sc.cycles.device = "GPU"
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = .02
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = width, height
    sc.render.resolution_percentage = round(100 * scale)
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Khronos PBR Neutral"
    sc.view_settings.exposure = .22
    cam = bpy.data.cameras.new("cam")
    ob = bpy.data.objects.new("cam", cam)
    bpy.context.collection.objects.link(ob)
    sc.camera = ob
    cam.sensor_fit = "HORIZONTAL"
    cam.angle_x = 2 * math.atan(view_w / 2 / dist)
    c = V(*center)
    aim(ob, (c[0], c[1] - dist, c[2] + cam_height), tuple(float(x) for x in c))
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes["Background"]
    geo = nt.nodes.new("ShaderNodeTexCoord"); sep = nt.nodes.new("ShaderNodeSeparateXYZ"); ramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(geo.outputs["Generated"], sep.inputs[0]); nt.links.new(sep.outputs["Z"], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bg.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = .0, (.20, .07, .03, 1)
    e[1].position, e[1].color = 1., (.75, .62, .55, 1)
    mid = e.new(.5); mid.color = (.44, .32, .26, 1)
    bg.inputs[1].default_value = .55
    cz = float(c[2])
    area("key", (-5, -8, cz + 6), (0, 0, cz + .3), 3.5, 1150, (1, .88, .72))
    area("fill", (7, -7, cz + .5), (0, 0, cz), 6, 420, (1, .86, .78))
    area("rimR", (5.5, 5.5, cz + 4), (0, 0, cz + .4), 2.2, 1300, (1, .62, .25))
    area("rimL", (-6, 5, cz + 3), (0, 0, cz + .4), 2.2, 1200, (1, .66, .30))
    area("top", (0, 1, cz + 8), (0, 0, cz), 3, 350, (1, .85, .65))
    return ob


def render(path):
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
