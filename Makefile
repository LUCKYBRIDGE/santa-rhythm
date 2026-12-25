LOCAL_GODOT := $(CURDIR)/.local/toolchain/Godot.app/Contents/MacOS/Godot
GODOT ?= $(if $(wildcard .local/toolchain/Godot.app/Contents/MacOS/Godot),$(LOCAL_GODOT),godot)
PYTHON ?= python3
PORT ?= 8080

.PHONY: help doctor editor check web-build web-serve world-check world-serve punch-balance

help:
	@printf '%s\n' 'make doctor    Print the selected Godot and Python versions' \
		'make editor    Open the Godot project' \
		'make check     Import assets, run both game smoke suites, and check world design fixtures' \
		'make web-build Build both game packs and the local preview' \
		'make web-serve Serve the preview on 127.0.0.1 (PORT=8080)' \
		'make world-check Test world delivery geometry, routes, and territory colors' \
		'make world-serve Serve the world delivery prototype on 127.0.0.1:8182' \
		'make punch-balance Simulate punch rounds for four player skills (ROUNDS=100)'

doctor:
	@$(PYTHON) --version
	@"$(GODOT)" --version

editor:
	"$(GODOT)" --path . --editor

# Godot exits 0 even when a test script fails to parse, so each Godot suite must also print its PASS line.
REQUIRE_PASS := awk '{ print } /^PASS:/ { ok = 1 } /SCRIPT ERROR|Parse Error/ { broken = 1 } END { exit !ok || broken }'

check:
	"$(GODOT)" --headless --path . --editor --import --quit
	"$(GODOT)" --headless --path . --script res://tests/rhythm_smoke.gd 2>&1 | $(REQUIRE_PASS)
	"$(GODOT)" --headless --path . --script res://tests/gift_punch_smoke.gd 2>&1 | $(REQUIRE_PASS)
	"$(GODOT)" --headless --path . --script res://tests/font_coverage.gd 2>&1 | $(REQUIRE_PASS)
	node --test tests/gift-wallet.test.mjs tests/gift-ledger.test.mjs tests/santa-sync.test.mjs tests/class-mode.test.mjs tests/santa-gym.test.mjs tests/santa-gym-fun.test.mjs tests/gym-touch.test.mjs tests/gym3d.test.mjs tests/quality.test.mjs tests/graphics-answers.test.mjs
	$(PYTHON) planning/world/check_design.py

web-build:
	$(PYTHON) tools/export_web.py --preview --godot "$(GODOT)"

web-serve:
	@test -f build/web-preview/index.html || { printf '%s\n' 'Run make web-build first.' >&2; exit 1; }
	$(PYTHON) -m http.server $(PORT) --bind 127.0.0.1 --directory build/web-preview

world-check:
	$(PYTHON) planning/world/check_design.py
	node --test tests/world-*.test.mjs

world-serve:
	$(PYTHON) -m http.server 8182 --bind 127.0.0.1

punch-balance:
	"$(GODOT)" --headless --path . --script res://tools/punch_balance.gd
