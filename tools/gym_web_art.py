#!/usr/bin/env python3
"""Export the 산타 체육관 art (planning/gym/art-source/*.png) as small WebP files for the web gym page.

Only whole-picture operations: a uniform resize and WebP encoding (planning/santa-gym-art.md 통째 규칙), plus a square
head crop per body tier for the small round portraits. The reindeer sleighs go to assets/art for the game and the map.
The near-opaque body alpha (253) is lifted to 255 so the characters never look see-through.
Run again after the art is redrawn: python3 tools/gym_web_art.py
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "planning/gym/art-source"
TARGET = ROOT / "web/gym"
# name pattern → output height in px (about 2× the largest size on a 390-wide phone).
SIZES = {"santa-t": 640, "reindeer-t": 640, "room": 960, "item-": 200}
QUALITY = 82
SLEIGH_TARGET = ROOT / "assets/art"
SLEIGH_QUALITY = 86
# Head centre (x, y) and crop side in the 1216×1344 render, tiers 1–8 (pose a).
FACES = {
    "santa": [(585, 560, 500), (600, 535, 500), (605, 510, 500), (605, 480, 500), (605, 460, 500), (605, 430, 500), (605, 410, 500), (600, 380, 500)],
    "reindeer": [(455, 790, 420), (450, 760, 440), (400, 740, 460), (375, 690, 480), (375, 665, 500), (375, 640, 500), (355, 640, 500), (355, 625, 500)],
}
FACE_SIZE = 104


def height_for(name):
    for prefix, height in SIZES.items():
        if name.startswith(prefix):
            return height
    return None


def export_face(who, tier):
    x, y, side = FACES[who][tier - 1]
    image = Image.open(SOURCE / f"{who}-t{tier}-a.png")
    half = side // 2
    image = image.crop((x - half, y - half, x + half, y + half)).resize((FACE_SIZE, FACE_SIZE), Image.LANCZOS)
    out = TARGET / f"{who}-t{tier}-face.webp"
    image.save(out, "WEBP", quality=QUALITY, method=6)
    return out


def export_sleigh(path):
    out = SLEIGH_TARGET / (path.stem + ".webp")
    Image.open(path).save(out, "WEBP", quality=SLEIGH_QUALITY, method=6)
    return out


def export(path):
    height = height_for(path.stem)
    if height is None:
        return None
    image = Image.open(path)
    if image.mode == "RGBA":
        alpha = image.getchannel("A").point(lambda value: 255 if value >= 250 else value)
        image.putalpha(alpha)
    width = round(image.width * height / image.height)
    image = image.resize((width, height), Image.LANCZOS)
    out = TARGET / (path.stem + ".webp")
    image.save(out, "WEBP", quality=QUALITY, method=6)
    return out


def main():
    TARGET.mkdir(parents=True, exist_ok=True)
    # Godot scans the whole project; this folder is web-only.
    (TARGET / ".gdignore").touch()
    total = 0
    count = 0
    for path in sorted(SOURCE.glob("*.png")):
        out = export(path)
        if out:
            total += out.stat().st_size
            count += 1
        elif path.stem.startswith("sleigh-r"):
            export_sleigh(path)
    for who in FACES:
        for tier in range(1, 9):
            total += export_face(who, tier).stat().st_size
            count += 1
    print(f"{count} files, {total / 1024:.0f} KiB → {TARGET.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
