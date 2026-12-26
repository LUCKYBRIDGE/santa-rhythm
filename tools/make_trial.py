"""세 칸 시안을 공개 사이트의 링크 없는 주소(docs/three/)로 만든다.

먼저 `python3 tools/export_web.py --preview`로 시안을 빌드한 뒤 `python3 tools/make_trial.py [docs 폴더]`를 실행한다.
엔진과 web/ 모듈은 공개 게임의 것을 함께 쓰고, 지갑·계정·기록은 섞이지 않게 한다.
"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PREVIEW = ROOT / "build/web-preview"

ISOLATE = """<base href="../">
  <meta name="robots" content="noindex, nofollow">
  <script>
    // The trial shares its address with the real game, so everything it saves goes under other names
    // and nothing is sent to another server.
    {
      const own = name => 'trial-three:' + name;
      for (const method of ['open', 'deleteDatabase']) {
        const real = IDBFactory.prototype[method];
        IDBFactory.prototype[method] = function (name, ...rest) { return real.call(this, own(name), ...rest); };
      }
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const real = Storage.prototype[method];
        Storage.prototype[method] = function (name, ...rest) { return real.call(this, own(name), ...rest); };
      }
      const send = window.fetch;
      window.fetch = (what, options) => new URL(what.url ?? what, document.baseURI).origin === location.origin
        ? send(what, options) : Promise.reject(new TypeError('The trial stays on its own site'));
    }
  </script>"""

WALLET = """walletModule.then(module => {
      // A practice purse that lives only in this page and never runs dry.
      const kept = new Map();
      const slot = (store, key) => store + '/' + key;
      const read = (store, key) => {
        const value = kept.get(slot(store, key));
        if (store !== 'profile' || !value) return value;
        // Bundles of 10,000, counted as earned so the purse still adds up.
        const more = Math.max(0, Math.ceil((50_000_000 - value.owned) / 10_000));
        return { ...value, owned: value.owned + more * 10_000, earnedBundles: value.earnedBundles + more };
      };
      const all = async store => [...kept.keys()].filter(key => key.startsWith(store + '/')).map(key => kept.get(key));
      return module.createWallet({
        async transact(step) {
          return step.compute({ read, write: (store, key, value) => kept.set(slot(store, key), value), clear() {} });
        },
        get: async (store, key) => read(store, key),
        all,
      }, { channel: null });
    })"""

LANDING = """<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <link rel="icon" href="../index.icon.png">
  <title>세 칸 시험판 · 리듬 산타</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-content: center; gap: 14px; padding: 24px; box-sizing: border-box;
      background: #0b1026; color: #fff1d2; font: 17px/1.6 system-ui, sans-serif; word-break: keep-all; }
    h1 { font-size: 26px; margin: 0; }
    p { margin: 0; max-width: 24em; color: #ccd6ec; }
    a { display: block; padding: 16px; border-radius: 16px; text-align: center; text-decoration: none; font-weight: 700; font-size: 20px;
      color: #fff1d2; background: #34466e; }
    a.main { background: #c4435c; }
  </style>
</head>
<body>
  <h1>세 칸 시험판</h1>
  <p>어려운 곡 쪽의 <b>종소리 캐럴</b>을 골라 두 가지를 비교해 보세요. 세 칸은 이 곡에만 있어요.</p>
  <a class="main" href="play.html?game=delivery&amp;lanes=3">세 칸으로 해 보기</a>
  <a href="play.html?game=delivery">두 칸으로 해 보기</a>
  <p>여기서 한 연주는 진짜 게임의 선물·계정·기록에 들어가지 않아요.</p>
</body>
</html>
"""


def main() -> None:
    docs = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "docs"
    out = docs / "three"
    out.mkdir(exist_ok=True)
    page = (ROOT / "web/shell.html").read_text(encoding="utf-8")
    sizes = {"index.wasm": (docs / "index.wasm").stat().st_size, "three/delivery.pck": (PREVIEW / "delivery.pck").stat().st_size}
    changes = [
        ('<meta charset="utf-8">', '<meta charset="utf-8">\n  ' + ISOLATE),
        ("const walletReady = walletModule.then(module => module.openWallet());", "const walletReady = " + WALLET + ";"),
        ("    // 학급 모드: the same games", "    window.xmasBackToSelection = window.xmasOpenWorld = window.xmasOpenGame = window.xmasChooseDestination = window.xmasOpenGym\n"
            "      = () => location.assign('three/');\n    // 학급 모드: the same games"),
        ('<a id="status-back" class="choice" href="./"', '<a id="status-back" class="choice" href="three/"'),
        ("mainPack: selected + '.pck'", "mainPack: 'three/delivery.pck'"),
        ("$MODE_FILE_SIZES", json.dumps(sizes, separators=(",", ":"))),
        ("const selected = params.get('game');", "const selected = 'delivery';"),
        ("const inClass = Boolean(title) && params.has('class');", "const inClass = false;"),
    ]
    for old, new in changes:
        if page.count(old) != 1:
            raise SystemExit(f"web/shell.html changed; expected once: {old}")
        page = page.replace(old, new)
    (out / "play.html").write_text(page, encoding="utf-8")
    (out / "index.html").write_text(LANDING, encoding="utf-8")
    shutil.copyfile(PREVIEW / "delivery.pck", out / "delivery.pck")
    print(f"Built {out}")


if __name__ == "__main__":
    main()
