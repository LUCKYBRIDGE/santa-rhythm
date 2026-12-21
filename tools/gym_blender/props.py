"""체육관 기구 가운데 다시 만든 것: 레벨 12 산타 쪽 눈사람 샌드백(바닥에 세우는 오뚝이).

blender -b --factory-startup -P tools/gym_blender/props.py -- OUT_DIR
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import kit
from kit import Field, V, fur, material


def snowman():
    snow = material("snow", (.86, .90, .97), .6, sss=.4, sss_rgb=(.5, .7, 1), bump=.35, bump_scale=30, mottled=.05)
    red = material("red", (.36, .006, .012), .7, sheen=.4, sheen_rgb=(1, .3, .2), bump=.4, bump_scale=14, mottled=.2)
    dark = material("coal", (.02, .015, .014), .3, coat=.5); wood = material("wood", (.17, .065, .022), .4, coat=.4, bump=.4, bump_scale=9, stretch=(1, 1, 5), mottled=.25)
    gold = material("gold", (1, .6, .16), .22, metal=1.); carrot = material("carrot", (.85, .22, .03), .5, bump=.3, bump_scale=20)
    under = material("under", (.97, .92, .83), .9); hair = kit.hair_material("fur", .5, .55)
    blush = material("blush", (.85, .25, .22), .7)
    F = Field((-1, -1, .1), (1, 1, 3), .02)
    F.ell((0, 0, .95), (.68, .64, .66), 0).ell((0, 0, 1.88), (.47, .45, .45), .12)
    F.mesh("snow", snow)
    B = Field((-1, -1, -.05), (1, 1, .5), .016)
    B.where(lambda a, x, y, z: np.maximum(np.sqrt(x * x + y * y) - .78 + .25 * z, np.abs(z - .15) - .15)).mesh("base", wood)
    for z, r in ((.29, .735), (.03, .79)):
        a = np.linspace(0, 2 * math.pi, 25)
        Field((-1, -1, -.1), (1, 1, .5), .014).tube(np.stack([r * np.sin(a), r * np.cos(a), np.full_like(a, z), np.full_like(a, .035)], 1), 0, 48).mesh("ring", gold)
    for x in (-.15, .15):
        Field((x - .1, -.6, 1.85), (x + .1, -.2, 2.1), .007).ell((x, -.425, 1.98), (.048, .035, .055), 0).mesh("eye", dark)
        c = V(x * 1.7, -.375, 1.83)
        Field(c - .15, c + .15, .008).ell(c, (.07, .03, .045), 0).mesh("cheek", blush)
    Field((-.2, -1, 1.6), (.2, -.3, 2.1), .008).cone((0, -.42, 1.87), (.03, -.78, 1.84), .062, .014, 0).mesh("nose", carrot)
    row = [[.17 * u, -.425 + .06 * u * u, 1.70 + .06 * u * u, .014] for u in np.linspace(-1, 1, 7)]
    Field((-.3, -.6, 1.5), (.3, -.2, 1.95), .007).tube(row, 0, 18).mesh("smile", dark)
    for z in (1.18, .93):
        y = -.64 * math.sqrt(1 - ((z - .95) / .66) ** 2)
        Field((-.1, y - .1, z - .1), (.1, y + .1, z + .1), .008).ell((0, y, z), (.055, .035, .055), 0).mesh("button", dark)
    a = np.linspace(0, 2 * math.pi, 25)
    S = Field((-.9, -.95, .7), (.9, .8, 1.9), .016)
    S.tube(np.stack([.42 * np.sin(a), -.40 * np.cos(a), 1.50 - .03 * np.cos(a), np.full_like(a, .105)], 1), 0, 44)
    S.tube([[.20, -.42, 1.46, .10], [.30, -.60, 1.20, .10], [.33, -.66, .92, .11]], .03, 14, flat=(1, .6, 1))
    S.mesh("scarf", red)
    # boxing target: a gold-rimmed red patch on the belly
    H = Field((-.9, -.7, 2.0), (.8, .7, 3.1), .018)
    H.tube([[0, 0, 2.14, .40], [-.03, .02, 2.38, .33], [-.18, .02, 2.62, .21], [-.40, 0, 2.60, .13], [-.55, -.03, 2.42, .08]], 0, 24)
    H.where(lambda q, x, y, z: np.maximum(q, 2.12 - z)).mesh("hat", red)
    R = Field((-.75, -.75, 1.95), (.75, .75, 2.45), .016)
    R.tube(np.stack([.40 * np.sin(a), -.385 * np.cos(a), 2.18 + .02 * np.cos(a), np.full_like(a, .08)], 1), 0, 44)
    white = lambda p, n: np.broadcast_to(V(.97, .92, .83), p.shape)
    fur("brim", R.mesh("brim", under), 60000, .08, white, hair, lean=(0, 0, -.5), clump=.5, clump_scale=2.4)
    P = Field((-.85, -.3, 2.05), (-.3, .25, 2.6), .014).ell((-.58, -.04, 2.34), .10, 0)
    fur("pom", P.mesh("pom", under), 26000, .09, white, hair, lean=(0, 0, -.5), clump=.6, clump_scale=3)


out = Path(sys.argv[sys.argv.index("--") + 1]); out.mkdir(parents=True, exist_ok=True)
kit.reset(); snowman()
kit.stage(512, 512, 3.1, (0, 0, 1.36), 96, cam_height=2.2)
kit.render(out / "item-12-santa.png")
