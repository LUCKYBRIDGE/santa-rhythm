#!/usr/bin/env python3
"""Photograph the 산타 체육관 models (web/gym3d/*.mjs) as the small WebP pictures of web/gym.

The gym itself draws the models live. These pictures are for places without the live stage: the first screen's faces, the
class page, the next-body silhouette, medal cards, and devices without WebGL2. tools/gym_capture.html takes the photos in
a headless Chrome and this script shrinks and encodes them.
Run again after a model changes: python3 tools/gym_web_art.py [--chrome /path/to/chrome]
The reindeer sleighs of the game and the map are still painted pictures: --sleighs exports planning/gym/art-source/sleigh-r*.png.
"""

import argparse
import base64
import io
import shutil
import subprocess
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / "web/gym"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
QUALITY = 84
SLEIGH_SOURCE = ROOT / "planning/gym/art-source"
SLEIGH_TARGET = ROOT / "assets/art"
SLEIGH_QUALITY = 86


def size_for(name):
    if name.endswith("-face"):
        return (104, 104)
    if name.startswith("item-"):
        return (200, 200)
    return (720, 960) if name.startswith("room") else (579, 640)


def export_sleighs():
    for path in sorted(SLEIGH_SOURCE.glob("sleigh-r*.png")):
        Image.open(path).save(SLEIGH_TARGET / (path.stem + ".webp"), "WEBP", quality=SLEIGH_QUALITY, method=6)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chrome", default=CHROME)
    parser.add_argument("--sleighs", action="store_true", help="only export the painted sleighs to assets/art")
    args = parser.parse_args()
    if args.sleighs:
        export_sleighs()
        return
    shots, finished = {}, threading.Event()

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *rest, **more):
            super().__init__(*rest, directory=str(ROOT), **more)

        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            name = Path(self.path).name
            shots[name] = body
            self.send_response(204)
            self.end_headers()
            if name in {"done", "error"}:
                finished.set()

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp()
    chrome = subprocess.Popen(
        [args.chrome, "--headless=new", "--enable-gpu", "--no-first-run", f"--user-data-dir={profile}",
         f"http://127.0.0.1:{server.server_port}/tools/gym_capture.html"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        ok = finished.wait(180)
    finally:
        chrome.terminate()
        chrome.wait()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)
    if not ok or "error" in shots:
        raise SystemExit("그림을 찍지 못했어요: " + shots.get("error", b"timeout").decode())
    del shots["done"]
    TARGET.mkdir(parents=True, exist_ok=True)
    (TARGET / ".gdignore").touch()  # Godot scans the whole project; this folder is web-only.

    def save(item):
        name, body = item
        image = Image.open(io.BytesIO(base64.b64decode(body.split(b",")[1]))).convert("RGB" if name.startswith("room") else "RGBA")
        out = TARGET / f"{name}.webp"
        image.resize(size_for(name), Image.LANCZOS).save(out, "WEBP", quality=QUALITY, method=6)
        return out.stat().st_size

    with ThreadPoolExecutor() as pool:
        total = sum(pool.map(save, shots.items()))
    print(f"{len(shots)} files, {total / 1024:.0f} KiB → {TARGET.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
