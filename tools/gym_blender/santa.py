"""산타 체형 1~8 × 자세 A·B. One model; the tier only moves numbers (planning/santa-gym.md 3절).

blender -b --factory-startup -P tools/gym_blender/santa.py -- OUT_DIR [tiers] [poses] [scale] [samples]
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
import kit
from kit import Field, V, fur, locks, material, noise3, smooth, spline, unit

GROW = dict(
    stance=[.30, .33, .40, .46, .54, .60, .67, .71],
    hip=[1.00, 1.02, 1.07, 1.13, 1.19, 1.24, 1.29, 1.33],
    belt=[1.40, 1.43, 1.49, 1.56, 1.63, 1.69, 1.75, 1.79],
    sh=[2.10, 2.16, 2.28, 2.39, 2.50, 2.59, 2.68, 2.75],
    shx=[.56, .62, .70, .79, .90, 1.00, 1.11, 1.20],
    arm=[.215, .235, .26, .29, .325, .36, .405, .445],
    fore=[.18, .19, .21, .23, .255, .28, .315, .345],
    waist=[.70, .73, .69, .67, .65, .65, .67, .69],
    waisty=[.62, .66, .56, .50, .48, .49, .51, .53],
    chest=[.60, .66, .74, .84, .95, 1.05, 1.15, 1.24],
    chesty=[.46, .48, .50, .53, .57, .61, .66, .70],
    pec=[0, 0, .15, .45, .7, .85, .95, 1.0],
    thigh=[.25, .26, .28, .305, .335, .365, .40, .43],
    boot=[1.0, 1.0, 1.04, 1.08, 1.13, 1.18, 1.24, 1.28],
    hand=[1.12, 1.14, 1.18, 1.24, 1.30, 1.37, 1.44, 1.52],
    heady=[-.10, -.08, -.08, -.10, -.13, -.16, -.20, -.22],
    abd=[33, 33, 31, 30, 30, 31, 33, 35],
)
# mouth: smile, grin (lopsided), laugh. brow: inner-end drop. eyes: open amount per side (0 = happy arc).
FACES = {
    1: dict(mouth="shy", brow=-.055, eye=(.95, .95)), 2: dict(mouth="smile", brow=-.03, eye=(0, 0)),
    3: dict(mouth="smile", brow=.012, eye=(.88, .88)), 4: dict(mouth="smile", brow=-.012, eye=(.92, .92)),
    5: dict(mouth="grin", brow=.014, eye=(.80, .92)), 6: dict(mouth="smile", brow=.0, eye=(.80, .80)),
    7: dict(mouth="laugh", brow=-.03, eye=(0, 0)), 8: dict(mouth="laugh", brow=-.015, eye=(0, .95)),
}
WHITE = (.97, .92, .83)
RED = (.36, .006, .012)


def build(tier, pose):
    g = {k: v[tier - 1] for k, v in GROW.items()}
    f = FACES[tier]
    kit.RNG = rng = np.random.default_rng(1225)
    m = dict(
        velvet=material("velvet", RED, .72, sheen=.4, sheen_rgb=(1, .30, .20), bump=.5, bump_scale=9, mottled=.22),
        pants=material("pants", (.30, .005, .010), .8, sheen=.3, sheen_rgb=(1, .3, .2), bump=.25, bump_scale=22, mottled=.18),
        mitten=material("mitten", (.27, .005, .012), .7, sheen=.35, sheen_rgb=(1, .4, .3), bump=.35, bump_scale=70, mottled=.12),
        leather=material("leather", (.075, .034, .018), .38, coat=.35, bump=.12, bump_scale=30, mottled=.25),
        sole=material("sole", (.03, .015, .01), .6),
        gold=material("gold", (1., .60, .16), .24, metal=1., bump=.05, bump_scale=14),
        skin=material("skin", (.9, .56, .42), .5, sss=.35, tint=True, spec=.35, coat=.08),
        eye=material("eye", (1, 1, 1), .08, tint=True, coat=1.),
        lid=material("lid", (.86, .47, .34), .5, sss=.3),
        dark=material("dark", (.09, .012, .012), .5), line=material("line", (.10, .035, .02), .6),
        tongue=material("tongue", (.75, .16, .14), .35, sss=.3), teeth=material("teeth", (.95, .9, .82), .3),
        under=material("under", WHITE, .9), glint=material("glint", (1, 1, 1), .2, emit=2.5),
        fur=kit.hair_material("fur", .5, .55), beard=kit.hair_material("beard", .4, .5),
    )
    body = bpy.data.objects.new("body", None); bpy.context.collection.objects.link(body)
    head = bpy.data.objects.new("head", None); bpy.context.collection.objects.link(head)
    start = set(bpy.data.objects)

    # ── torso and skirt ──
    lo, hi = (-1.75, -1.25, .55), (1.75, 1.25, 3.2)
    T = Field(lo, hi, .022)
    bz, sz, sx = g["belt"], g["sh"], g["shx"]
    cx, cy, wx, wy = g["chest"], g["chesty"], g["waist"], g["waisty"]
    T.ell((0, -.05, bz + .10), (wx, wy, .50), 0)
    T.ell((0, 0, sz - .30), (cx * .93, cy, .50), .30)
    T.cone((-sx * .86, .02, sz - .10), (sx * .86, .02, sz - .10), .22 + g["arm"] * .25, .22 + g["arm"] * .25, .22)
    if tier >= 5:  # trapezius
        T.cone((-sx * .55, .06, sz + .02), (0, .06, sz + .24), .2, .24, .2)
        T.cone((sx * .55, .06, sz + .02), (0, .06, sz + .24), .2, .24, .2)
    if g["pec"]:
        p = g["pec"]
        for s in (-1, 1):
            T.ell((s * cx * .41, -cy * (.52 + .10 * p), sz - .33), (cx * .42, .30 * p + .05, .27), .12)
    T.cone((0, 0, sz), (0, g["heady"], sz + .35), .3, .26, .15)

    def pleat(a, x, y, z):
        th = np.arctan2(x, -y)
        up = np.exp(-np.maximum(z - bz - .08, 0) / .16)
        return a + .016 * up * np.sin(th * 17 + 1.3 * np.sin(th * 3))
    T.where(pleat)

    def folds(a, x, y, z):
        near = np.abs(a) < .12
        p = np.stack(np.broadcast_arrays(x * 1.0, y * .6, z * .75 + np.abs(x) * .55), -1)[near]
        a[near] += .015 * noise3(p, 2.6, 7) + .006 * noise3(p, 6, 8)
        return a
    T.where(folds)
    hem = g["hip"] - .20
    rx0, ry0 = wx * .985, wy * .985 + .01
    flare = .13 + .02 * tier

    def skirt(a, x, y, z):
        t = np.clip((bz - z) / (bz - hem), 0, 1.25)
        th = np.arctan2(x, -y)
        wave = 1 + .035 * t * np.sin(th * 9 + .8) + .018 * np.exp(-t * 5) * np.sin(th * 17)
        rx, ry = (rx0 + flare * t ** .8 + .04) * wave, (ry0 + flare * t ** .8 + .04) * wave
        r = np.sqrt((x / rx) ** 2 + (y / ry) ** 2)
        d = (r - 1) * np.minimum(rx, ry)
        return np.maximum(d, np.maximum(z - bz - .02, hem - z))
    S = T.copy(); S.where(skirt)
    full = T.copy(); full.a = np.minimum(T.where(lambda a, x, y, z: np.maximum(a, bz - .02 - z)).a, S.a)
    T.mesh("torso", m["velvet"])
    # hollow under the skirt
    S.where(lambda a, x, y, z: np.maximum(a, -(np.maximum(a + .05, z - hem - .16))))
    S.mesh("skirt", m["velvet"])

    def front_y(z, x=0.):
        ys = np.arange(-1.24, 0, .01, dtype=np.float32)
        d = full.sample(np.stack([np.full_like(ys, x), ys, np.full_like(ys, z)], 1))
        return float(ys[np.argmax(d < 0)])

    # ── belt, buckle, buttons ──
    B = full.copy().where(lambda a, x, y, z: np.maximum(a - .05, np.abs(z - bz) - .115))
    B.where(lambda a, x, y, z: np.maximum(a, -(full.a + .02)))
    B.mesh("belt", m["leather"])
    for dz in (-.118, .118):
        if tier == 8:
            full.copy().where(lambda a, x, y, z: np.maximum(np.maximum(a - .066, np.abs(z - bz - dz) - .018), -(a + .0))).mesh("beltline", m["gold"], relax=1)
    fy = front_y(bz) - .07
    K = Field((-.36, fy - .16, bz - .32), (.36, fy + .2, bz + .32), .009)
    bs = 1 + .035 * tier
    K.box((0, fy, bz), (.20 * bs, .045, .165 * bs), .035)
    K.box((0, fy, bz), (.125 * bs, .2, .095 * bs), .03, cut=True)
    K.cone((0, fy - .035, bz), (.17 * bs, fy - .045, bz), .022, .016, 0)
    K.mesh("buckle", m["gold"])
    for i, z in enumerate((bz + .27, bz + .47, bz + .67)):
        if z < sz - .1:
            y = front_y(z) - .05
            Field((-.12, y - .12, z - .12), (.12, y + .12, z + .12), .008).ell((0, y, z), (.062, .035, .062), 0).mesh("button", m["gold"])

    # ── fur trims ──
    strip = full.copy().where(lambda a, x, y, z: np.maximum(np.maximum(np.maximum(a - .035, -(a + .03)), np.abs(x) - .115), np.maximum(y, np.maximum(np.where(np.abs(z - bz) < .12, 1., -1.), z - sz - .1))))
    st = strip.mesh("strip", m["under"])
    white = lambda p, n: np.broadcast_to(V(*WHITE), p.shape)
    fur("strip_fur", st, 24000, .075, white, m["fur"], lean=(0, -.2, -1), clump=.35, clump_scale=2.2, rng=rng)
    ring = S.copy()
    rr = .085

    def hem_ring(a, x, y, z):
        th = np.arctan2(x, -y)
        wave = 1 + .035 * np.sin(th * 9 + .8)
        rx, ry = (rx0 + flare + .04) * wave, (ry0 + flare + .04) * wave
        d = (np.sqrt((x / rx) ** 2 + (y / ry) ** 2) - 1) * np.minimum(rx, ry)
        return np.sqrt((d * 1.2) ** 2 + ((z - hem) / 1.25) ** 2) - rr
    ring.where(hem_ring)
    hm = ring.mesh("hem", m["under"])
    fur("hem_fur", hm, 80000, .085, white, m["fur"], lean=(0, 0, -.6), clump=.45, clump_scale=2., rng=rng)
    # collar: a cream ring that lies on the shoulders
    C = Field((-1.3, -1.2, sz - .5), (1.3, 1.0, sz + .7), .02)
    a = np.linspace(0, 2 * math.pi, 25)
    cw, cd = .36 + cx * .32, .20 + cy * .42
    C.tube(np.stack([cw * np.sin(a), g["heady"] * .6 - cd * np.cos(a), sz + .13 - .20 * np.cos(a) - .05 * np.abs(np.sin(a)) * (tier / 4), .125 - .02 * np.cos(a)], 1), 0, 48)
    cm = C.mesh("collar", m["under"])
    fur("collar_fur", cm, 60000, .11, white, m["fur"], lean=(0, 0, -.8), clump=.5, clump_scale=1.7, rng=rng)

    # ── legs and boots ──
    for s in (-1, 1):
        th, bt, fx = g["thigh"], g["boot"], g["stance"]
        L = Field((s * fx - .62, -.7, .25), (s * fx + .62, .7, g["hip"] + .1), .02)
        L.cone((s * fx * .72, 0, g["hip"]), (s * fx * .93, -.02, .72), th, th * .92, 0)
        L.cone((s * fx * .93, -.02, .72), (s * fx, 0, .46), th * .95, .20 * bt, .1)
        L.where(lambda a, x, y, z: a + .012 * np.sin(z * 42 + np.sin(np.arctan2(y, x - s * fx) * 2) * 1.6) * smooth(.95, .55, z))
        L.mesh("leg", m["pants"])
        bx = s * (fx + .02)
        F = Field((bx - .5, -.85, -.02), (bx + .5, .5, .75), .015)
        yaw = kit.rot("z", s * 14)
        F.cone((bx, 0, .52), (bx, .01, .2), .215 * bt, .205 * bt, 0)
        F.ell((bx + s * .035, -.17 * bt, .15), (.185 * bt, .35 * bt, .175), .10, yaw)
        F.ell((bx, .06, .13), (.19 * bt, .2 * bt, .15), .06)
        F.where(lambda a, x, y, z: np.maximum(a + .008 * np.sin(z * 55) * smooth(.22, .32, z), .055 - z))
        F.mesh("boot", m["leather"])
        O = Field((bx - .55, -.9, -.03), (bx + .55, .55, .12), .012)
        O.ell((bx + s * .035, -.17 * bt, .06), (.205 * bt, .37 * bt, .2), 0, yaw)
        O.ell((bx, .06, .06), (.205 * bt, .22 * bt, .2), .05)
        O.where(lambda a, x, y, z: np.maximum(a, np.abs(z - .035) - .032))
        O.mesh("sole", m["sole"])
        U = Field((bx - .55, -.5, .3), (bx + .55, .5, .85), .015)
        aa = np.linspace(0, 2 * math.pi, 17); rb = .205 * bt + .02
        U.tube(np.stack([bx + rb * np.sin(aa), rb * np.cos(aa), np.full_like(aa, .56), np.full_like(aa, .105)], 1), 0, 28)
        fur("boot_fur", U.mesh("bootcuff", m["under"]), 26000, .085, white, m["fur"], lean=(0, 0, -.7), clump=.45, clump_scale=2., rng=rng)

    # ── arms ──
    ar, fr, hs = g["arm"], g["fore"], g["hand"]
    for s in (-1, 1):
        sh = V(s * sx, .02, sz - .06)
        ul, fl = .50 + .012 * tier, .50 + .008 * tier
        if pose == "a":
            a1 = math.radians(g["abd"])
            d1 = V(s * math.sin(a1), -.10 - .03 * max(0, 4 - tier), -math.cos(a1))
            a2 = a1 * .35
            d2 = V(s * math.sin(a2) * .5, -.36, -math.cos(a2))
        elif tier == 1:  # fists to the chest, straining
            d1, d2 = V(s * .55, -.30, -.80), V(-s * .42, -.62, .72)
        elif tier == 2:  # first try: one arm wavers lower
            d1, d2 = (V(s * .92, -.18, -.38), V(-s * .02, -.25, .97)) if s < 0 else (V(s * .96, -.12, -.05), V(-s * .22, -.10, .97))
        else:
            lift = .05 + .012 * tier
            d1, d2 = V(s * .98, -.10, lift), V(-s * .30, -.10, .95)
        d1, d2 = unit(d1), unit(d2)
        el = sh + d1 * ul
        wr = el + d2 * fl
        lo = np.minimum(np.minimum(sh, el), wr) - ar - .28
        hi = np.maximum(np.maximum(sh, el), wr) + ar + .28
        A = Field(lo, hi, .02)
        A.ell(sh + d1 * .04, (ar * 1.16, ar * 1.12, ar * 1.14), 0)
        A.cone(sh, el, ar, ar * .88, .10)
        A.cone(el, wr, fr * 1.05, fr * (.86 if pose == 'a' else .74), .07)
        A.ell(el + d2 * fl * .32, fr * 1.13, .10)
        if pose == "b" and tier >= 3:  # biceps swells upward, triceps hangs
            q = (tier - 2) / 6
            A.ell(sh + d1 * ul * .60 + V(0, -.03, ar * (.42 + .34 * q)), (ar * .74, ar * .78, ar * .74), .05)
            A.ell(sh + d1 * ul * .52 - V(0, 0, ar * .30), (ar * .85, ar * .7, ar * .62), .10)

        def crease(a, x, y, z):
            de = np.sqrt((x - el[0]) ** 2 + (y - el[1]) ** 2 + (z - el[2]) ** 2)
            along = (x - el[0]) * d1[0] + (y - el[1]) * d1[1] + (z - el[2]) * d1[2]
            return a + .013 * np.exp(-(de / .24) ** 2) * np.sin(along * 60 + 2 * np.sin(z * 9))
        A.where(crease)

        def sleeve(a, x, y, z):
            near = np.abs(a) < .1
            p = np.stack(np.broadcast_arrays(x * .8, y * .6, z), -1)[near]
            a[near] += .011 * noise3(p, 3.2, 11 + (s > 0)) + .005 * noise3(p, 7, 13)
            return a
        A.where(sleeve)
        A.mesh("arm", m["velvet"])
        side = unit(np.cross(d2, V(0, 1, .01))); up = np.cross(d2, side)
        aa = np.linspace(0, 2 * math.pi, 17); rc = fr * (.84 if pose == 'a' else .74) + .045
        ringp = wr[None] - d2 * .02 + rc * (np.sin(aa)[:, None] * side + np.cos(aa)[:, None] * up)
        U = Field(wr - rc - .3, wr + rc + .3, .016)
        U.tube(np.c_[ringp, np.full(17, .088 + .004 * tier)], 0, 30)
        cf = U.mesh("cuff", m["under"])
        fur("cuff_fur", cf, 34000, .09, white, m["fur"], lean=tuple(d2 * .7), clump=.45, clump_scale=2., rng=rng)
        # a mitten: fist when flexing, loosely closed when resting
        hc = wr + d2 * (.175 * hs)
        H = Field(hc - .5 * hs, hc + .5 * hs, .014)
        H.cone(wr, hc, fr * .7, .15 * hs, 0)
        H.ell(hc + d2 * .03, (.165 * hs, .165 * hs, .175 * hs), .06)
        inn = unit(V(-s * .75, -.65, 0)) if pose == "a" else unit(V(-s * .35, -.95, 0))
        for i, o in enumerate((-.085, -.02, .045)):  # knuckle rolls
            H.ell(hc + d2 * (.10 - abs(o) * .4) * hs + up * 0 + inn * .06 * hs + unit(np.cross(d2, inn)) * o * 1.5 * hs, .078 * hs, .025)
        tb = hc + inn * .11 * hs - d2 * .01
        H.tube([[*(hc - d2 * .06 * hs + inn * .10 * hs), .055 * hs], [*(tb + inn * .05 * hs + d2 * .03 * hs), .062 * hs],
                [*(tb + inn * .03 * hs + d2 * .13 * hs), .05 * hs]], .03, 8)
        H.mesh("mitten", m["mitten"])

    if tier == 8:
        embroider(full, front_y, bz, hem, m)

    torso_objs = set(bpy.data.objects) - start
    hz = sz + .60
    build_head(f, m, rng, white, full, C, V(0, g["heady"], hz), tier, pose)
    head_objs = set(bpy.data.objects) - start - torso_objs
    tilt = {1: -4, 2: 5, 5: -5, 8: 5}.get(tier, 0)
    M = Matrix.Translation((0, g["heady"], hz)) @ Euler((math.radians({1: 7, 6: -5, 7: -4}.get(tier, 1)), math.radians(tilt), 0)).to_matrix().to_4x4()
    for ob in head_objs:
        ob.matrix_world = M
    if pose == "b" and tier <= 2:  # the wobble of a first flex
        W = Matrix.Rotation(math.radians(4 if tier == 1 else -5), 4, "Y")
        for ob in torso_objs | head_objs:
            ob.matrix_world = W @ ob.matrix_world


def embroider(full, front_y, bz, hem, m):
    """Tier 8 only: a gold leaf branch on each side of the coat skirt, laid on the cloth, and a gold line above the hem."""
    line = full.copy()
    line.where(lambda a, x, y, z: np.maximum(np.maximum(a - .016, np.abs(z - hem - .165) - .014), -(a + .02))).mesh("hemline", m["gold"], relax=1)
    top, low = bz - .16, hem + .24
    for s in (-1, 1):
        vine = []
        for t in np.linspace(0, 1, 7):
            x, z = .24 + .46 * t, low + (top - low) * (.25 + .55 * t ** 1.4)
            vine.append([s * x, front_y(z, s * x) - .012, z, .016 - .006 * t])
        p = np.array(vine)
        F = Field(p[:, :3].min(0) - .16, p[:, :3].max(0) + .16, .008).tube(vine, 0, 24)
        for i, t in enumerate(np.linspace(.12, .98, 6)):
            x, z = .24 + .46 * t, low + (top - low) * (.25 + .55 * t ** 1.4)
            for up in (-1, 1):
                xx, zz = x + .035, z + up * .055
                F.ell((s * xx, front_y(zz, s * xx) - .010, zz), (.052, .018, .022), .01, kit.rot("y", -s * (25 + up * 38)))
        F.mesh("leaf", m["gold"], relax=1)


def build_head(f, m, rng, white, full, C_, origin, tier, pose):
    strain = pose == "b" and tier <= 2
    H = Field((-.75, -.85, -.75), (.75, .6, .75), .014)
    H.ell((0, 0, .02), (.455, .43, .52), 0)
    H.ell((0, -.10, -.22), (.38, .34, .30), .12)
    for s in (-1, 1):
        H.ell((s * .235, -.335, -.075), (.175, .14, .14), .07)
        H.ell((s * .465, .03, -.02), (.06, .10, .125), .04)
        H.ell((s * .175, -.40, .10), (.10, .09, .085), .05, cut=True)
    H.cone((0, -.42, .12), (0, -.47, -.03), .045, .075, .06)
    H.ell((0, -.515, -.055), (.118, .10, .10), .035)
    for s in (-1, 1):
        H.ell((s * .085, -.475, -.075), (.055, .055, .05), .03)
    skin, blush = V(.86, .47, .33), V(.80, .17, .12)

    def paint(p):
        c = np.zeros(len(p))
        for s in (-1, 1):
            c += .75 * np.exp(-(np.linalg.norm((p - V(s * .25, -.42, -.09)) / V(.13, .2, .10), axis=1)) ** 2)
        c += .7 * np.exp(-(np.linalg.norm((p - V(0, -.58, -.05)) / V(.11, .10, .09), axis=1)) ** 2)
        c = np.clip(c + .06 * noise3(p, 5, 2), 0, .9)[:, None]
        return skin * (1 - c) + blush * c
    H.mesh("face", m["skin"], paint)

    for i, s in enumerate((-1, 1)):
        o = 0 if strain else f["eye"][i]
        c = V(s * .172, -.375, .095)
        if o == 0:
            # a happy closed eye: a full lid and a lash arc
            E = Field(c - .16, c + .16, .008).ell(c + V(0, .008, -.004), (.094, .078, .078), 0)
            E.mesh("lid", m["lid"])
            arc = [[c[0] + .092 * u, c[1] - .078 * math.sqrt(max(0, 1 - u * u * .75)) - .004, c[2] - .030 + .056 * (1 - u * u), .017 * (1 - .55 * u * u)] for u in np.linspace(-1, 1, 7)]
            if strain:
                for row in arc: row[2] = 2 * (c[2] - .008) - row[2] - .02
            Field(c - .2, c + .2, .006).tube(arc, 0, 20).mesh("lash", m["line"], relax=1)
            continue
        look = V(0, -1, .02) / math.sqrt(1.0004)

        def iris(p, c=c):
            d = unit(p - c); ang = np.degrees(np.arccos(np.clip(d @ look, -1, 1)))
            col = np.where((ang < 42)[:, None], V(.13, .055, .02), V(.93, .90, .86))
            col = np.where((ang < 38)[:, None], V(.20, .085, .025) * (1 + .5 * smooth(20, 38, ang))[:, None], col)
            return np.where((ang < 22)[:, None], V(.006, .004, .004), col)
        Field(c - .13, c + .13, .0055).ell(c, .094, 0).mesh("eyeball", m["eye"], iris)
        Field(c - .2, c + .2, .006).ell(c + V(-.028, -.090, .036), .0150, 0).mesh("glint", m["glint"])
        cut = c[2] + .062 * (2 * o - 1) + .030
        L = Field(c - .16, c + .16, .007).ell(c, (.108, .104, .102), 0)
        L.where(lambda a, x, y, z: np.maximum(a, cut - z - (x - c[0]) ** 2 * 2.2 + .012)).mesh("lid", m["lid"])
        D = Field(c - .16, c + .16, .007).ell(c, (.106, .101, .100), 0)
        D.where(lambda a, x, y, z: np.maximum(a, z - (c[2] - .056) - (x - c[0]) ** 2 * 1.6)).mesh("lidlow", m["lid"])
        rim = [[c[0] + .099 * u, c[1] - .104 * math.sqrt(max(0, 1 - u * u * .9)) + .002, cut - .012 - (.099 * u) ** 2 * 2.2, .0105 * (1 - .4 * abs(u))] for u in np.linspace(-1, 1, 7)]
        Field(c - .2, c + .2, .006).tube(rim, 0, 20).mesh("lash", m["line"], relax=1)

    # brows: thick soft tufts
    drop = .05 if strain else f["brow"]
    guides = []
    for i, s in enumerate((-1, 1)):
        raise_ = .035 if (not strain and f["eye"][i] == 1 and min(f["eye"]) < 1) else 0
        for j in range(16):
            u = j / 15
            x = .055 + .20 * u
            z = .238 + .066 * math.sin(u * 2.4 + .3) - drop * (1 - u) * 1.3 + raise_
            y = -.415 + .10 * u * u - .02
            a = V(s * x, y, z)
            d = unit(V(s * (.8 + .4 * u), -.35, .42 - .8 * u))
            guides.append([a + d * .105 * t + V(0, 0, -.045) * t * t for t in np.linspace(0, 1, 8)])
    locks("brows", guides, 190, .037, WHITE, m["beard"], .0045, rng=rng, frizz=.004)

    # mouth, mostly hidden by moustache and beard
    mouth = "smile" if strain else f["mouth"]
    mz = -.265
    if mouth == "laugh":
        M = Field((-.3, -.75, -.6), (.3, -.2, -.05), .01)
        M.ell((0, -.44, mz - .045), (.150, .10, .105), 0)
        M.where(lambda a, x, y, z: np.maximum(a, z - (mz + .03) - x * x * 1.1)).mesh("mouth", m["dark"])
        Field((-.2, -.7, -.6), (.2, -.3, -.1), .009).ell((0, -.505, mz - .105), (.085, .05, .045), 0).mesh("tongue", m["tongue"])
        Field((-.2, -.7, -.6), (.2, -.3, -.1), .009).ell((0, -.50, mz + .015), (.105, .045, .03), 0).mesh("teeth", m["teeth"])
    else:
        w = {"shy": .085, "smile": .125, "grin": .13}[mouth]
        lean = .045 if mouth == "grin" else 0
        row = [[w * u, -.545 + .07 * u * u, mz - .03 + .055 * u * u + lean * u, .017 * (1 - .5 * u * u)] for u in np.linspace(-1, 1, 7)]
        Field((-.3, -.75, -.6), (.3, -.2, -.05), .008).tube(row, 0, 20).mesh("mouth", m["dark"], relax=1)
        lip = [[r[0] * .75, r[1] - .004, r[2] - .035, .024 * (1 - .6 * (r[0] / w) ** 2)] for r in row]
        Field((-.3, -.75, -.6), (.3, -.2, -.05), .008).tube(lip, 0, 20).mesh("lip", m["tongue"], relax=1)

    # beard: soft underlying volume, then rows of curling locks that rest on the coat
    U = Field((-.75, -.85, -1.25), (.75, .5, .2), .02)
    U.ell((0, -.16, -.48), (.43, .28, .40), 0)
    U.ell((0, -.24, -.72), (.30, .20, .32), .15)
    for s in (-1, 1):
        U.cone((s * .40, -.06, -.02), (s * .34, -.16, -.42), .075, .17, .1)
    U.ell((0, -.53, mz - .02), (.15, .16, .10 if mouth != "laugh" else .15), .03, cut=True)
    U.mesh("beard_under", m["under"])

    def clear(p):
        """Push beard points out in front of the coat."""
        q = p + origin
        for _ in range(34):
            inside = np.minimum(full.sample(q), C_.sample(q)) < .14
            q = q + V(0, -.03, 0) * inside[:, None]
        return q - origin
    guides, size = [], []
    K = 14
    ts = np.linspace(0, 1, K)
    for row, (z0, wid, y0, length, n) in enumerate([(-.84, .24, -.38, .46, 11), (-.66, .33, -.39, .48, 15), (-.50, .39, -.40, .42, 17), (-.40, .42, -.41, .38, 17), (-.33, .43, -.43, .30, 14)]):
        for j in range(n):
            u = (j + .5 * (row % 2)) / (n - 1) * 2 - 1
            u = float(np.clip(u, -1.05, 1.05))
            if row == 4 and abs(u) < .42: continue
            if row == 3 and abs(u) < .16 and mouth == "laugh": continue
            x = wid * math.sin(u * 1.45)
            y = -.10 + (y0 + .10) * math.cos(u * 1.35)
            a = V(x, y, z0 + .10 * abs(u) ** 2 * (1.6 if row > 2 else .6))
            ph = rng.uniform(0, 6.28); turn = rng.uniform(.8, 1.25) * (1 if u > 0 else -1)
            amp = rng.uniform(.026, .044)
            ln = length * rng.uniform(.85, 1.12) * (1 - .25 * abs(u))
            p = [a + V(x * .25 * t + amp * (.35 + t) * math.sin(ph + turn * 5 * t), -.09 * math.sin(t * 2.2) - amp * .7 * math.cos(ph + turn * 5 * t), -ln * t + .05 * t ** 4) for t in ts]
            guides.append(clear(np.array(p, np.float32))); size.append(.060 * rng.uniform(.9, 1.2))
    for s in (-1, 1):  # sideburns and hair behind the ears
        for j in range(9):
            a = V(s * (.40 + .045 * (j % 3)), -.20 + .055 * j, .13 - .03 * (j % 2))
            ph = rng.uniform(0, 6.28)
            p = [a + V(s * (.13 * math.sin(t * 2.2)) + .03 * math.sin(ph + 6 * t), -.03 * t + .03 * math.cos(ph + 6 * t), -.44 * t) for t in ts]
            guides.append(np.array(p, np.float32)); size.append(.05)
    locks("beard", guides, 330, size, WHITE, m["beard"], .0042, tip=.04, rng=rng, frizz=.009)
    # moustache: two swoops with curled ends
    guides, size = [], []
    lift = .05 if mouth == "laugh" else 0.
    for s in (-1, 1):
        for j in range(7):
            o = (j - 3) / 3
            p = spline([[s * .015, -.575, -.150 + .02 * o], [s * .13, -.60 + .015 * abs(o), -.175 + .042 * o], [s * .26, -.545, -.235 + .045 * o + lift * .6],
                        [s * .36, -.46, -.24 + .04 * o + lift], [s * .40, -.42, -.175 + .02 * o + lift], [s * .36, -.44, -.14 + lift]], K)
            guides.append(p + rng.normal(0, .004, 3)); size.append(.046)
    locks("moustache", guides, 330, size, tuple(np.array(WHITE) * 1.06), m["beard"], .0045, rng=rng, frizz=.005)

    # hat
    C = Field((-1.05, -.65, .1), (.7, .65, 1.45), .02)
    C.tube([[0, .02, .36, .48], [-.02, .03, .60, .44], [-.10, .04, .84, .33], [-.30, .03, .97, .23], [-.52, .0, .90, .16], [-.68, -.04, .70, .10]], 0, 26)
    C.where(lambda a, x, y, z: np.maximum(a + .014 * np.sin((x * .7 + z) * 24 + 2 * np.sin(y * 5)) * smooth(.4, .7, z), .34 - z))
    C.mesh("hat", m["velvet"])
    B = Field((-.8, -.8, -.05), (.8, .8, .7), .018)
    a = np.linspace(0, 2 * math.pi, 25)
    B.tube(np.stack([.475 * np.sin(a), .02 - .455 * np.cos(a), .405 + .035 * np.cos(a), np.full_like(a, .095)], 1), 0, 44, flat=(1, 1, 1.12))
    fur("brim_fur", B.mesh("brim", m["under"]), 85000, .10, white, m["fur"], lean=(0, 0, -.5), clump=.5, clump_scale=1.9, rng=rng)
    P = Field((-1.05, -.4, .15), (-.4, .35, .85), .016).ell((-.72, -.06, .56), .125, 0)
    fur("pom", P.mesh("pom", m["under"]), 42000, .115, white, m["fur"], lean=(0, 0, -.5), clump=.6, clump_scale=2.4, droop=.1, rng=rng)


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    out = Path(args[0]); out.mkdir(parents=True, exist_ok=True)
    tiers = [int(c) for c in (args[1] if len(args) > 1 else "12345678")]
    poses = args[2] if len(args) > 2 else "ab"
    scale = float(args[3]) if len(args) > 3 else 1.
    samples = int(args[4]) if len(args) > 4 else 128
    for tier in tiers:
        for pose in poses:
            kit.lap('start')
            kit.reset()
            build(tier, pose)
            kit.lap('build')
            kit.stage(1216, 1344, 4.78, (0, -.1, 2.42), samples, scale=scale)
            kit.render(out / f"santa-t{tier}-{pose}.png")
            kit.lap("render")


main()
