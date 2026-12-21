"""순록 체형 1~8 × 자세 A·B, three-quarter side view, facing the viewer's left (planning/santa-gym.md 3절).

blender -b --factory-startup -P tools/gym_blender/reindeer.py -- OUT_DIR [tiers] [poses] [scale] [samples]
The animal is built facing -X, then turned toward the camera.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
import kit
from kit import Field, V, fur, material, noise3, smooth, spline, unit

GROW = dict(
    leg=[1.00, 1.08, 1.20, 1.31, 1.40, 1.47, 1.52, 1.56],     # elbow/knee-to-ground height of the trunk line
    length=[.62, .72, .86, .98, 1.08, 1.16, 1.22, 1.27],    # half trunk length between shoulder and hip
    chest=[.29, .34, .40, .46, .525, .585, .635, .68],      # chest radius (depth)
    girth=[.25, .30, .34, .385, .435, .48, .52, .555],      # chest radius (width)
    belly=[.25, .31, .345, .38, .42, .45, .475, .50],
    hipr=[.25, .29, .335, .375, .415, .45, .48, .505],
    hump=[0, 0, .05, .11, .18, .23, .27, .30],
    neck=[.155, .175, .21, .25, .295, .335, .37, .40],
    neckl=[.50, .52, .58, .63, .67, .70, .73, .75],
    legr=[.082, .092, .108, .124, .14, .155, .168, .18],
    head=[1.00, 1.04, 1.10, 1.17, 1.23, 1.29, 1.34, 1.38],  # head size, always growing
    muzzle=[.62, .70, .80, .90, .98, 1.03, 1.07, 1.10],     # muzzle length
    eye=[1.36, 1.28, 1.18, 1.10, 1.06, 1.03, 1.01, 1.0],
    ear=[1.12, 1.06, .98, .92, .88, .85, .83, .82],
    mane=[.05, .06, .09, .13, .19, .26, .31, .35],
    antler=[.13, .32, .54, .76, .98, 1.22, 1.46, 1.70],
    fit=[1.02, 1.0, .97, .945, .92, .90, .885, .87],
)
COAT, DARK, CREAM = V(.40, .165, .052), V(.215, .080, .026), V(.93, .80, .60)


def leg(F, top, foot, r, front, bend=None):
    """A real leg: strong upper part, joint, slim cannon bone. bend = lifted front leg."""
    top, foot = V(*top), V(*foot)
    if bend is not None:
        knee, hoof = V(*bend[0]), V(*bend[1])
        F.tube([[*top, r * 2.0], [*(top * .45 + knee * .55), r * 1.45], [*knee, r * 1.12]], .10, 14)
        F.ell(knee, r * 1.16, .05)
        F.tube([[*knee, r * 1.05], [*(knee * .5 + hoof * .5), r * .80], [*hoof, r * .86]], .05, 12)
        return hoof, unit(hoof - knee)
    h = top[2] - foot[2]
    k = foot + (top - foot) * .46
    k[0] += -.045 if front else .11
    if front:
        F.tube([[*top, r * 2.1], [*(top * .5 + k * .5), r * 1.5], [*k, r * 1.10]], .12, 14)
        F.ell(k, r * 1.14, .05)
        F.tube([[*k, r * 1.02], [*(k * .45 + foot * .55 + V(.01, 0, 0)), r * .82], [*foot, r * .88]], .05, 12)
    else:
        F.tube([[*top, r * 2.9], [*(top * .55 + k * .45 + V(-.09 * h, 0, 0)), r * 2.0], [*k, r * 1.05]], .14, 14)
        F.ell(k + V(.02, 0, .02), r * 1.06, .05)
        F.tube([[*k, r * 1.0], [*(k * .45 + foot * .55), r * .84], [*foot, r * .88]], .05, 12)
    return foot, V(0, 0, -1)


def hoof(at, d, r, m, star=False):
    """Two toes under a dark coronet, following the leg direction."""
    d = unit(V(*d)); f = V(-1, 0, 0)
    f = unit(f - d * float(f @ d)); w = np.cross(d, f)
    F = Field(at - .42, at + .42, .009)
    for s in (-1, 1):
        a = at + w * s * r * .46
        F.tube([[*(a - d * r * .5), r * .58], [*(a + d * r * .3 + f * r * .14), r * .68], [*(a + d * r * .8 + f * r * .36), r * .72]], .012, 8)
    end = at + d * r * .98
    F.where(lambda q, x, y, z: np.maximum(q, (x - end[0]) * d[0] + (y - end[1]) * d[1] + (z - end[2]) * d[2]))
    F.mesh("hoof", m["starhoof" if star else "hoof"])


def build(tier, pose):
    g = {k: v[tier - 1] for k, v in GROW.items()}
    kit.RNG = rng = np.random.default_rng(1224)
    m = dict(
        skin=material("hide", (.4, .17, .05), .85, tint=True), hoof=material("hoof", (.055, .028, .016), .32, coat=.4, bump=.1, bump_scale=18),
        starhoof=material("starhoof", (.085, .05, .035), .28, coat=.6, bump=.1, bump_scale=18),
        antler=material("antler", (.34, .17, .07), .55, tint=True, bump=.35, bump_scale=16, stretch=(1, 1, .35), sss=.08),
        nose=material("nose", (.050, .022, .014), .22, coat=.7, bump=.15, bump_scale=60),
        eye=material("eye", (1, 1, 1), .06, tint=True, coat=1.), line=material("line", (.045, .018, .01), .6),
        strap=material("strap", (.33, .008, .014), .45, coat=.3, bump=.15, bump_scale=40, mottled=.15),
        gold=material("gold", (1., .60, .16), .2, metal=1.), slot=material("slot", (.05, .02, .01), .6),
        glint=material("glint", (1, 1, 1), .2, emit=2.5), star=material("star", (1., .82, .42), .3, emit=5.),
        fur=kit.hair_material("fur", .45, .5),
    )
    lz, hl = g["leg"], g["length"]
    c, w, bl, hp = g["chest"], g["girth"], g["belly"], g["hipr"]
    tz = lz + c * .55
    hop = pose == "b" and tier <= 2
    proud = pose == "b" and tier >= 3

    # ── trunk ──
    lo = (-hl - 1.0, -w - .55, -.05); hi = (hl + .75, w + .55, tz + c + .75)
    B = Field(lo, hi, .021)
    ch = V(-hl * .72, 0, tz)
    B.ell(ch, (c * 1.02, w, c), 0)
    B.ell((-hl * .98, 0, tz - .02), (c * .72, w * .82, c * .80), .15)         # breast
    B.ell((0, 0, tz - .02), (hl * .85, bl * .98, bl), .20)
    B.ell((hl * .72, 0, tz + .02), (hp * 1.02, hp * .92, hp), .20)
    if g["hump"]:
        B.ell((-hl * .62, 0, tz + c * .72), (c * .75, w * .55, g["hump"] + .12), .22)
    bob = .14 if hop else 0.
    legs = {}
    r = g["legr"]
    fy, by = w * .62, hp * .60
    fx, hx = -hl * .80, hl * .84
    for s in (-1, 1):
        if hop:
            legs["f", s] = leg(B, (fx, s * fy, tz - .1), None or (fx - .1, s * fy, .6), r, True,
                               ((fx - .20 - .04 * s, s * fy, tz - c - .20), (fx - .08 + .05 * s, s * fy * .95, tz - c - .50)))
            at, _ = leg(B, (hx, s * by, tz - .04), (hx + .20 + .07 * s, s * by, .20), r, False); legs["b", s] = (at, unit(V(.45, 0, -.9)))
        elif proud and s == -1:
            q = lz * .55
            legs["f", s] = leg(B, (fx, s * fy, tz - .1), (fx, s * fy, .1), r, True,
                               ((fx - .34 - .05 * tier / 4, s * fy, tz - c * .62 - .20), (fx - .16, s * fy * .95, tz - c * .62 - .20 - q * .72)))
        else:
            spread = .05 * (tier >= 5)
            legs["f", s] = leg(B, (fx, s * fy, tz - .1), (fx - .02 - spread + .07 * s, s * fy * .96, r * 1.04), r, True)
        if not hop:
            legs["b", s] = leg(B, (hx, s * by, tz - .04), (hx + .06 - .09 * s + .04 * (tier >= 5), s * by * 1.02, r * 1.04), r, False)
    # neck
    nk = V(-hl * .92, 0, tz + c * .30)
    ang = {True: 66, False: 56}[pose == "b"] + (4 if tier >= 6 else 0)
    nd = V(-math.cos(math.radians(ang)), 0, math.sin(math.radians(ang)))
    hd = nk + nd * (g["neckl"] + c * .22)
    B.cone(nk, hd, g["neck"] * 1.45, g["neck"] * .98, .20)
    if tier >= 4:
        B.ell(nk * .55 + hd * .45 + V(-.10, 0, -.10), (g["neck"] * 1.05, g["neck"] * .95, g["neck"] * 1.5), .15)
    # tail
    B.ell((hl * .72 + hp * .98, 0, tz + hp * .38), (.13, .085, .17), .08, kit.rot("y", 35))

    ax = unit(nd * .75 + V(-.55, 0, .12)); o = nk + nd * .02 + V(-.02, 0, 0)
    bw = .070 + .004 * tier

    def coat(p):
        """Brown back, cream belly, chest, neck and rump, dark legs with cream socks."""
        n = noise3(p, 2.2, 9) * .05
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        cream = smooth(tz - c * .35, tz - c * .85, z + n * 2) * smooth(hl * .62, hl * .30, x + n) * smooth(tz - c * 1.5, tz - c * 1.15, z) * .9
        front = smooth(-hl * .78, -hl * 1.12, x + n - (z - tz) * .25) * smooth(lz * .55, lz * .8, z)
        d = (p - nk) @ nd
        back = (p - nk) - d[:, None] * nd
        throat = smooth(.35, -.45, (back[:, 0] * .8 - back[:, 2] * .2) / g["neck"] + n * 4 + (.25 if tier < 3 else -.25)) * smooth(-.15, .1, d)
        rump = smooth(hl * .72 + hp * .70, hl * .72 + hp * 1.0, x + n) * smooth(tz - hp * .8, tz - hp * .1, z)
        cr = np.clip(np.maximum.reduce([cream, front, throat, rump]), 0, 1)[:, None]
        dk = (smooth(tz - c * .5, lz * .42, z) * (1 - smooth(.30, .17, z) * .0))[:, None]
        base = COAT * (1 + .30 * smooth(tz + c * .2, tz + c, z)[:, None] * -.6) + n[:, None] * .3
        col = base * (1 - dk * .55) + DARK * dk * .55
        col = col * (1 - cr) + CREAM * cr
        sock = (smooth(.44, .30, z + n) * (z < .5))[:, None]
        if hop: sock = sock * 0
        return np.clip(col * (1 - sock * .55) + CREAM * sock * .55, 0, 1)

    ob = B.mesh("trunk", m["skin"], coat)

    def lean(p, n):
        d = np.stack([np.full(len(p), 1.), np.zeros(len(p)), np.full(len(p), -.55)], 1)
        low = smooth(tz - c * .6, tz - c * 1.1, p[:, 2])[:, None]
        nz = ((p - nk) @ nd > .05)[:, None]
        return np.where(nz, V(.35, 0, -1.), d * (1 - low) + V(.1, 0, -1.) * low).astype(np.float32)

    def length(p, n):
        d = (p - nk) @ nd
        back = ((p - nk) - d[:, None] * nd)
        throat = smooth(.5, -.5, back[:, 0] / g["neck"]) * smooth(-.35 - c * .4, .05, d) * smooth(g["neckl"] + c * .2, g["neckl"] * .55, d)
        breast = smooth(-hl * .75, -hl * 1.15, p[:, 0]) * smooth(tz - c * 1.1, tz - c * .5, p[:, 2]) * (d < .2)
        base = (.052 if tier > 2 else .062) * np.where(p[:, 2] < tz - c * .95, .62, 1.)
        tail = (p[:, 0] > hl * .72 + hp * .9) * (p[:, 2] > tz) * .06
        full = base + tail + g["mane"] * np.clip(np.maximum(throat, breast * .75), 0, 1)
        h = (p - o) @ ax
        full = np.where(np.abs(h) < bw + .02, .02, np.where(h > 0, np.minimum(full, .03 + (h - bw) * .85), full))
        return full.astype(np.float32)
    fur("coat", ob, 210000, length, lambda p, n: coat(p), m["fur"], lean=lean, width=.0062, droop=.30, clump=.38, clump_scale=1.9, rng=rng)

    for (kind, s), (at, d) in legs.items():
        hoof(at, d, r * 1.06, m, tier >= 7)
        if tier >= 7:  # faint starlight at the hooves
            for q in range(5 if tier == 8 else 3):
                p = at + V(rng.uniform(-.24, .24), rng.uniform(-.2, .1), rng.uniform(-.04, .30))
                spark(p, rng.uniform(.016, .030), m)

    # ── harness: red strap round the neck base with gold bells ──
    R = B.copy()
    off = .035 + g["mane"] * .10

    def band(a, x, y, z):
        h = (x - o[0]) * ax[0] + (y - o[1]) * ax[1] + (z - o[2]) * ax[2]
        return np.maximum(np.maximum(a - off - .022, np.abs(h) - bw), -(a - off + .03))
    R.where(band).mesh("strap", m["strap"])
    u = unit(np.cross(ax, V(0, 1, 0))); vv = V(0, 1, 0)
    for deg in range(-130, 131, 26):
        a = math.radians(deg)
        dirn = -u * math.cos(a) * np.sign(u[2] if u[2] else 1) + vv * math.sin(a)
        ts = np.arange(.05, 1.6, .01)
        q = o + dirn[None] * ts[:, None]
        k = int(np.argmax(B.sample(q) > off + .03))
        if k == 0: continue
        bell(q[k] + dirn * .035, .058 + .0035 * tier, dirn, m)
    if tier == 8:  # gold edges on the collar
        for e in (-1, 1):
            E = B.copy()
            E.where(lambda a, x, y, z: np.maximum(np.maximum(a - off - .034, np.abs((x - o[0]) * ax[0] + (y - o[1]) * ax[1] + (z - o[2]) * ax[2] - e * bw) - .016), -(a - off + .02))).mesh("strapgold", m["gold"], relax=1)

    before = set(bpy.data.objects)
    build_head(tier, pose, g, m, rng)
    yaw = 42 if tier > 2 else 46       # the head looks toward the viewer
    pitch = {True: 8, False: 0}[pose == "b"]
    H = Matrix.Translation(Vector(hd + nd * .10 + V(-.05, 0, .03))) @ Euler((0, math.radians(pitch), math.radians(yaw))).to_matrix().to_4x4() @ Matrix.Scale(g["head"], 4)
    for ob in set(bpy.data.objects) - before:
        ob.matrix_world = H
    turn = Matrix.Rotation(math.radians(30), 4, "Z")
    tip = Matrix.Rotation(math.radians(7), 4, "Y") if hop else Matrix.Identity(4)
    for ob in bpy.data.objects:
        ob.matrix_world = Matrix.Translation((.20 + .018 * tier, 0, bob)) @ Matrix.Scale(g["fit"], 4) @ turn @ tip @ ob.matrix_world


def bell(at, r, d, m):
    at = V(*at)
    F = Field(at - r * 1.6, at + r * 1.6, r / 8).ell(at, r, 0)
    F.where(lambda a, x, y, z: np.minimum(a, np.maximum(a - r * .10, np.abs(z - at[2]) - r * .10)))
    F.mesh("bell", m["gold"], relax=1)
    lo = at + V(d[0], d[1], 0) * r * .55 - V(0, 0, r * .62)
    Field(lo - r, lo + r, r / 9).cone(lo - V(0, r * .35, 0), lo + V(0, r * .35, 0), r * .30, r * .30, 0).mesh("slot", m["slot"], relax=1)


def spark(p, r, m):
    p = V(*p)
    F = Field(p - r * 3, p + r * 3, r / 4)
    for a in (V(1, 0, 0), V(0, 0, 1)):
        F.cone(p, p + a * r * 2.6, r * .5, r * .05, 0); F.cone(p, p - a * r * 2.6, r * .5, r * .05, 0)
    F.ell(p, r * .62, r * .5).mesh("spark", m["star"], relax=1)


def build_head(tier, pose, g, m, rng):
    """Head in its own frame facing -X; the muzzle lengthens and the eyes shrink as the calf grows up."""
    mu, ey = g["muzzle"], g["eye"]
    adult = (tier - 1) / 7
    F = Field((-1.05, -.55, -.60), (.50, .55, .55), .013)
    F.ell((0, 0, .06), (.300, .262 + .01 * adult, .285 - .02 * adult), 0)
    F.ell((-.06, 0, .17), (.20, .20, .17), .1)                       # forehead
    tipx = -.22 - .30 * mu
    F.cone((-.12, 0, -.03), (tipx, 0, -.135 - .03 * adult), .215, .142 + .012 * adult, .12)   # muzzle
    F.ell((tipx - .015, 0, -.125 - .03 * adult), (.125, .148, .118), .06)
    for s in (-1, 1):
        F.ell((-.10, s * .165, -.09), (.17, .11, .13), .09)          # cheeks
        F.ell((tipx + .02, s * .075, -.165 - .03 * adult), (.10, .085, .08), .04)
        F.ell((-.185, s * .205, .085), (.075 * ey, .06, .080 * ey), .05, cut=True)
        F.ell((-.17, s * .175, .20 + .012 * adult), (.09, .06, .035), .05)  # brow ridge
    F.ell((tipx + .10, 0, -.225 - .03 * adult), (.16, .10, .065), .06)      # chin

    def tint(p):
        n = noise3(p, 3, 4) * .04
        x, y, z = p.T
        cream = smooth(tipx + .13, tipx - .02, x + n + (z + .13) * .55)
        ring = sum(np.exp(-(np.linalg.norm((p - V(-.20, s * .24, .075)) / V(.105 * ey, .08, .108 * ey), axis=1)) ** 4) for s in (-1, 1)) * .55
        jaw = smooth(-.17, -.27, z + n) * .85
        cr = np.clip(np.maximum.reduce([cream, ring, jaw]), 0, 1)[:, None]
        blaze = (np.exp(-(y / .06) ** 2) * smooth(.05, .22, z) * (x < 0) * .35)[:, None]
        col = COAT * (1 - blaze) + DARK * blaze
        col = col * (1 - cr) + CREAM * cr
        pink = sum(np.exp(-(np.linalg.norm((p - V(-.20, s * .24, -.06)) / V(.09, .09, .07), axis=1)) ** 2) for s in (-1, 1))[:, None] * (.42 - .22 * adult)
        return col * (1 - pink) + V(.85, .28, .18) * pink
    ob = F.mesh("skull", m["skin"], tint)

    nz = -.070 - .03 * adult
    L = Field((tipx - .3, -.3, -.42), (tipx + .35, .3, .0), .007)
    z0 = -.190 - .03 * adult
    def lip(x, y, z):  # rest the smile line on the muzzle
        q = V(x, y, z)
        for _ in range(60):
            if F.sample(q[None])[0] <= .008: break
            q = q + V(.006, -.006 * np.sign(y) * (abs(y) > .02), 0)
        return [*q, .0125]
    L.tube([[tipx - .135, 0, nz - .06, .010], [tipx - .135, 0, z0 + .012, .012]], 0, 6)
    for s in (-1, 1):
        L.tube([lip(tipx - .20, s * .004, z0 + .010), lip(tipx - .18, s * .060, z0 - .012), lip(tipx - .10, s * .16, z0 - .002), lip(tipx - .03, s * .23, z0 + .040), lip(tipx + .02, s * .25, z0 + .098)], 0, 22)
    L.mesh("smile", m["line"], relax=1)

    def away(p, n):  # keep fur off the eyes, nose and mouth line
        k = np.ones(len(p))
        for s in (-1, 1):
            k *= np.linalg.norm((p - V(-.195, s * .225, .085)) / V(.088 * ey, .10, .092 * ey), axis=1) > 1
        k *= L.sample(p) > .017
        k *= np.linalg.norm((p - V(tipx - .10, 0, -.075 - .03 * adult)) / V(.10, .115, .085), axis=1) > 1
        return k
    fur("face_fur", ob, 80000, lambda p, n: (.030 + .022 * smooth(-.15, .15, p[:, 0])).astype(np.float32), lambda p, n: tint(p), m["fur"],
        lean=(1, 0, -.25), width=.0048, droop=.2, clump=.25, clump_scale=3, keep=away, rng=rng)

    # nose and mouth
    nz = -.070 - .03 * adult
    N = Field((tipx - .3, -.2, -.3), (tipx + .2, .2, .15), .007)
    N.ell((tipx - .100, 0, nz + .004), (.066, .112, .076), 0)
    N.ell((tipx - .095, 0, nz - .040), (.050, .060, .050), .04)
    for s in (-1, 1):
        N.ell((tipx - .140, s * .060, nz - .012), (.036, .022, .018), .012, cut=True)
    N.mesh("nose", m["nose"])
    # eyes
    for s in (-1, 1):
        c = V(-.175, s * .188, .088); R = .083 * ey
        look = unit(V(-.80, s * .60, .02))

        def iris(p, c=c, look=look):
            a = np.degrees(np.arccos(np.clip(unit(p - c) @ look, -1, 1)))
            col = np.where((a < 58)[:, None], V(.10, .038, .012), V(.90, .86, .80))
            col = np.where((a < 53)[:, None], V(.16, .062, .018) * (1 + .9 * smooth(28, 53, a))[:, None], col)
            return np.where((a < 33)[:, None], V(.005, .003, .003), col)
        Field(c - R * 1.3, c + R * 1.3, .005).ell(c, R, 0).mesh("eye", m["eye"], iris)
        up = V(0, 0, 1); side = unit(np.cross(look, up))
        for dx, dz, q in ((-.34, .42, .19), (.30, -.30, .09)):
            v = unit(look + side * dx * -s * -1 + up * dz)
            Field(c + v * R * .97 - .05, c + v * R * .97 + .05, .004).ell(c + v * R * .97, R * q, 0).mesh("glint", m["glint"], relax=1)
        # upper lid: calm and confident for adults, wide open for the calf
        low = .80 - .22 * adult
        lid = Field(c - R * 1.5, c + R * 1.5, .006).ell(c, R * 1.10, 0)
        lid.where(lambda a, x, y, z: np.maximum(a, low * R - (z - c[2]) + ((x - c[0]) * side[0] + (y - c[1]) * side[1]) ** 2 * -1.6))
        lid.mesh("lid", m["skin"], lambda p: np.broadcast_to(COAT * .75, p.shape))
        lash = []
        for t in np.linspace(-1, 1, 9):
            e = t * R * 1.02
            zz = low * R - e * e * 1.6
            dd = math.sqrt(max(0, (R * 1.12) ** 2 - e * e - zz * zz))
            q = c + side * e + up * zz + unit(look * V(1, 1, 0)) * dd
            lash.append([*q, .0125 * (1 - .45 * t * t)])
        Field(c - R * 2, c + R * 2, .006).tube(lash, 0, 24).mesh("lash", m["line"], relax=1)
        # ears
        e = g["ear"]
        E = Field((-.35, -1.0, -.25), (.55, 1.0, .75), .012)
        a, b = V(.10, s * .20, .17), V(.17, s * (.20 + .37 * e), .24 + .05 * e)
        E.tube([[*a, .065], [*(a * .55 + b * .45 + V(0, 0, .03)), .118 * e], [*(a * .2 + b * .8 + V(0, 0, .02)), .088 * e], [*b, .02]], 0, 18, flat=(.55, 1, 1))
        E.tube([[*(a + V(-.07, 0, .01)), .03], [*(a * .5 + b * .5 + V(-.085, 0, .03)), .075 * e], [*(a * .1 + b * .9 + V(-.05, 0, .01)), .02]], .02, 14)if False else None
        inner = lambda p: np.where(((p[:, 0] < (a[0] + b[0]) / 2 - .060 + .02 * noise3(p, 6, 5)))[:, None], V(.90, .62, .48), COAT * .9)
        eo = E.mesh("ear", m["skin"], inner)
        fur("ear_fur", eo, 15000, .045, lambda p, n: inner(p), m["fur"], lean=(.1, s, .1), width=.0045, clump=.3, clump_scale=4, rng=rng)

    # forelock
    from kit import locks
    gs = []
    for j in range(26):
        u = rng.uniform(-1, 1)
        a = V(rng.uniform(-.05, .06), .085 * u, .315 - .02 * u * u)
        ln = rng.uniform(.11, .17)
        gs.append([a + V(-.95 * t, .45 * u * t + .10 * math.sin(3 * t + j), .42 * t - 1.05 * t * t) * ln for t in np.linspace(0, 1, 9)])
    locks("forelock", gs, 90, .020, COAT * .35 + CREAM * .5, m["fur"], .0040, tip=.03, frizz=.008, rng=rng)
    antlers(tier, g["antler"] / g["head"], m)


def antlers(tier, size, m):
    """One beam per side; tines are added by tier so the crown reads from the outline."""
    thick = [.036, .042, .048, .054, .060, .065, .070, .074][tier - 1]
    base = V(.02, .115, .27)
    S = size
    if tier == 1:
        beams = [[[0, 0, 0, .045], [.0, .03, .07, .042], [.0, .05, .13, .034]]]
        tines = []
    else:
        # a sweeping C: up and out, back, then forward at the crown
        beam = np.array([[0, 0, 0], [.13, .20, .17], [.24, .44, .36], [.20, .64, .64], [.00, .68, .92]]) * S
        rr = thick * np.array([1.25, 1.0, .88, .72, .34])
        beams = [np.c_[beam, rr]]
        B = spline(np.c_[beam, rr], 60)
        # (place on beam, direction, length)
        plan = [(.62, (-.45, -.55, .75), .30), (.30, (-.75, -.10, .55), .26), (.80, (-.25, .75, .60), .30), (.14, (-.95, -.12, .42), .34),
                (.48, (.65, .35, .60), .26), (.90, (-.75, -.25, .60), .24), (.70, (.55, .75, .45), .26), (.38, (-.55, .65, .45), .22)]
        count = [0, 1, 2, 3, 4, 6, 7, 8][tier - 1]
        tines = []
        for at, d, ln in plan[:count]:
            q = B[int(at * 59)]
            d = unit(V(*d)); L = ln * S
            tines.append([[*q[:3], q[3] * .95], [*(q[:3] + d * L * .5 + V(-.03, .02, -.03) * S), q[3] * .78], [*(q[:3] + d * L + V(-.02, 0, .12) * S), q[3] * .30]])
    tips = []
    for s in (-1, 1):
        flip = lambda rows: [[base[0] + a[0], s * (base[1] + a[1]), base[2] + a[2], a[3]] for a in rows]
        reach = 1.15 * S + .4
        F = Field((-.75 * S - .2, min(0, s * reach), .1), (.62 * S + .25, max(0, s * reach), .27 + 1.35 * S + .15), .014 if tier < 5 else .017)
        for b in beams:
            F.tube(flip(b), 0, 46); tips.append(flip(b)[-1])
        for t in tines:
            F.tube(flip(t), .035, 14); tips.append(flip(t)[-1])
        F.ell((base[0], s * base[1], base[2] + .01), (thick * 1.7, thick * 1.7, thick), .03)
        top = base[2] + S
        F.mesh("antler", m["antler"], lambda p: V(.27, .125, .048) * (1 - smooth(base[2], top, p[:, 2])[:, None] * .75) + V(.62, .38, .17) * smooth(base[2], top, p[:, 2])[:, None] * .75)
    if tier == 8:
        for t in tips:
            spark(V(t[0], t[1], t[2] + .03), .034, m)


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    out = Path(args[0]); out.mkdir(parents=True, exist_ok=True)
    tiers = [int(c) for c in (args[1] if len(args) > 1 else "12345678")]
    poses = args[2] if len(args) > 2 else "ab"
    scale = float(args[3]) if len(args) > 3 else 1.
    samples = int(args[4]) if len(args) > 4 else 128
    for tier in tiers:
        for pose in poses:
            kit.lap("start")
            kit.reset()
            build(tier, pose)
            kit.lap("build")
            kit.stage(1216, 1344, 4.78, (0, -.1, 2.42), samples, scale=scale)
            kit.render(out / f"reindeer-t{tier}-{pose}.png")
            kit.lap("render")


main()
