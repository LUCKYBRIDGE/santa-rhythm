#!/usr/bin/env python3
"""Export the 산타 체육관 art (planning/gym/art-source/*.png) as small WebP files for the web gym page.

Only whole-picture operations: a uniform resize and WebP encoding (planning/santa-gym-art.md 통째 규칙).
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


def height_for(name):
    for prefix, height in SIZES.items():
        if name.startswith(prefix):
            return height
    return None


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
    print(f"{count} files, {total / 1024:.0f} KiB → {TARGET.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
