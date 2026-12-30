#!/usr/bin/env python3
"""Rebuild the menu and Godot game packs for Pages or a local preview."""

import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
PREVIEW = ROOT / "build" / "web-preview"
PRESETS = {"delivery": "Web Delivery", "punch": "Web Punch"}
SHARED_FILES = (
    "index.wasm",
    "index.js",
    "index.audio.position.worklet.js",
    "index.audio.worklet.js",
    "index.apple-touch-icon.png",
    "index.icon.png",
    "index.png",
)


def verify_version(executable, engine):
    runtime = re.search(rb"Godot Engine v([\w.]+)\x00", engine.read_bytes())
    if runtime is None:
        raise SystemExit(f"Could not identify the Godot Web runtime in {engine}.")
    expected = runtime[1].decode("ascii")
    version = subprocess.check_output([executable, "--version"], cwd=ROOT, text=True).strip()
    if version != expected and not version.startswith(f"{expected}."):
        raise SystemExit(f"Godot Web runtime requires {expected}. The selected editor reports {version}.")


def build_packs(executable, stage):
    command = [executable, "--headless"]
    sizes = {}
    for mode, preset in PRESETS.items():
        pack = stage / f"{mode}.pck"
        subprocess.run([*command, "--export-pack", preset, str(pack)], cwd=ROOT, check=True)
        check = subprocess.run(
            [*command, "--path", str(stage), "--main-pack", str(pack), "--quit-after", "3"],
            capture_output=True,
            text=True,
        )
        if check.returncode != 0 or "ERROR:" in check.stderr:
            raise SystemExit(f"{preset} did not start from its exported files:\n{check.stdout}{check.stderr}")
        if mode == "delivery":
            subprocess.run(
                [*command, "--path", str(stage), "--main-pack", str(pack),
                 "--script", str(ROOT / "tools/check_delivery_pack.gd")],
                cwd=ROOT, check=True,
            )
        sizes[pack.name] = pack.stat().st_size
    return sizes


# The world map keeps its source layout (world/map → ../../assets, ../../web) so relative paths match the repo.
WORLD_ASSETS = (
    "assets/art/rhythm-santa-icon.png",
    "assets/art/sleigh.webp",
    *(f"assets/art/sleigh-r{tier}.webp" for tier in (1, 3, 4, 5, 6, 7, 8)),
    "assets/art/santa-delivery-result.webp",
    *(f"assets/audio/{name}.ogg" for name in ("good", "great", "perfect", "okay", "release")),
    "web/service-recommend.js",
    "web/service-marks/art.svg",
    "web/service-marks/art.webp",
    "web/service-marks/manito.svg",
    "web/service-marks/manito.webp",
    "web/service-marks/print.png",
    "web/service-marks/print.webp",
    "web/service-marks/rollingpaper.svg",
    "web/service-marks/rollingpaper.webp",
    "web/service-marks/story.svg",
    "web/service-marks/story.webp",
    "web/activity-access.js",
    "web/quiz-invitations.js",
    "web/quality.mjs",
    "web/graphics-answers.mjs",
    "web/gift-wallet.mjs",
    "web/gift-wallet-core.mjs",
    "web/gift-ledger.mjs",
    "web/santa-account.mjs",
    "web/santa-sync.mjs",
    "web/account-panel.mjs",
    "web/profile-menu.mjs",
    "web/profile-menu.css",
    "web/brand/knolquiz-mark.svg",
    "web/brand/knolstory-mark.svg",
    "web/brand/rhythmsanta-mark.webp",
    "web/admin-page.mjs",
    "web/knol-login.mjs",
    "web/release.json",
    "web/account-panel.css",
    "web/class-mode.mjs",
    "web/class-page.mjs",
    "web/desk.html",
    "web/desk.mjs",
    "web/class-page.css",
    "web/santa-gym-core.mjs",
    "web/santa-gym-fun.mjs",
    "web/gym-page.mjs",
    "web/gym-touch.mjs",
    *(f"web/gym3d/{name}.mjs" for name in ("actor", "reindeer", "render", "room", "santa", "shape", "stage", "worker")),
    "web/gym-page.css",
    "web/site-footer.js",
    "web/site-footer.css",
    "web/info.html",
)


def copy_world(stage):
    source = ROOT / "planning" / "world"
    target = stage / "world" / "map"
    target.mkdir(parents=True)
    for path in source.iterdir():
        if path.suffix in {".mjs", ".css", ".json"}:
            shutil.copyfile(path, target / path.name)
    for folder in ("data", "art"):
        shutil.copytree(source / folder, target / folder)
    page = (source / "dispatch-preview.html").read_text(encoding="utf-8")
    (target / "index.html").write_text(page, encoding="utf-8")
    for name in WORLD_ASSETS:
        destination = stage / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, destination)
    # 산타 체육관 그림 (tools/gym_web_art.py가 만든 WebP).
    shutil.copytree(ROOT / "web/gym", stage / "web/gym", ignore=shutil.ignore_patterns(".gdignore"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", action="store_true", help="write to build/web-preview instead of docs")
    parser.add_argument("--godot", default="godot", help="Godot executable path or command name")
    args = parser.parse_args()

    executable = shutil.which(args.godot)
    if executable is None:
        raise SystemExit(f"Godot executable not found: {args.godot}. Pass --godot with the executable path.")
    executable = str(Path(executable).resolve())
    engine = DOCS / "index.wasm"
    for name in SHARED_FILES:
        if not (DOCS / name).is_file():
            raise SystemExit(f"Restore docs/{name} from the shared Godot Web runtime before packaging.")
    verify_version(executable, engine)
    subprocess.run([executable, "--headless", "--editor", "--import", "--quit"], cwd=ROOT, check=True)

    destination = PREVIEW if args.preview else DOCS
    with TemporaryDirectory() as temp:
        stage = Path(temp)
        sizes = {engine.name: engine.stat().st_size}
        sizes.update(build_packs(executable, stage))
        shell = (ROOT / "web/shell.html").read_text(encoding="utf-8")
        revision = json.loads((ROOT / "web/release.json").read_text())["revision"]
        if type(revision) is not int or revision <= 0:
            raise ValueError("Invalid game revision")
        shell = shell.replace("$GAME_REVISION", str(revision))
        sizes = {name + f"?v={revision}" if name.endswith(".pck") else name: size for name, size in sizes.items()}
        (stage / "index.html").write_text(
            shell.replace("$MODE_FILE_SIZES", json.dumps(sizes, separators=(",", ":"))),
            encoding="utf-8",
        )
        shutil.copyfile(ROOT / "assets/art/winter-sky.webp", stage / "menu-sky.webp")
        shutil.copyfile(ROOT / "assets/art/sleigh.webp", stage / "menu-sleigh.webp")
        for name in ("ui-medium.otf", "ui-bold.otf", "display-jua.woff2", "Pretendard-OFL.txt", "Jua-OFL.txt"):
            shutil.copyfile(ROOT / "assets/fonts" / name, stage / name)
        shutil.copyfile(ROOT / "assets/fonts/music.ttf", stage / "music.ttf")
        shutil.copyfile(ROOT / "assets/fonts/OFL.txt", stage / "OFL.txt")
        share_image = ROOT / "planning/promo/share-kakao-nolsanta.jpg"
        shutil.copyfile(share_image, stage / "share-kakao-nolsanta.jpg")
        # Keep the URL used by older cached link previews available.
        shutil.copyfile(share_image, stage / "share-kakao.jpg")
        for name in ("info.html", "site-footer.js", "site-footer.css"):
            shutil.copyfile(ROOT / "web" / name, stage / name)
        copy_world(stage)
        if args.preview:
            shutil.copyfile(ROOT / "planning/world/delivery-arrival-preview.html",
                            stage / "world/map/arrival-preview.html")
            for name in SHARED_FILES:
                shutil.copyfile(DOCS / name, stage / name)
            (stage / ".gdignore").touch()
        shutil.copytree(stage, destination, dirs_exist_ok=True)
    (destination / "index.pck").unlink(missing_ok=True)
    print(f"Built {destination.relative_to(ROOT)}/")


if __name__ == "__main__":
    main()
