extends SceneTree

const Round = preload("res://modes/gift_punch/round.gd")
const Board = preload("res://modes/gift_punch/board.gd")
const Records = preload("res://modes/gift_punch/records.gd")
const PICKER := "res://modes/mode_select.tscn"

var failures := 0

func _initialize() -> void:
	run.call_deferred()

func check(ok: bool, reason: String) -> void:
	if not ok:
		failures += 1
		push_error(reason)

func run() -> void:
	test_deadlines_and_rewards()
	test_rest_boxes()
	test_pressure()
	test_empty_taps()
	test_streak_bonus()
	test_thieves()
	await test_game()
	if failures == 0:
		print("PASS: Gift Punch input, independent deadlines, closing gifts, replay, and local score.")
	quit(0 if failures == 0 else 1)

func test_deadlines_and_rewards() -> void:
	var round := Round.new(Round.SEED)
	var first := round.active[0]
	check(first.deadline_ms == 3000, "Quarter note should live for 3 seconds")
	check(round.tap(first, 3000) and not round.tap(first, 3000), "A hit at the deadline opens exactly once")
	check(round.gifts == 1, "One box with one required hit yields one gift")
	round.advance(3001)
	var half := round.active[0]
	check(round.tap(half, 3200), "Half note should accept its first punch")
	check(not round.tap(half, half.deadline_ms + 1), "A punch after a target deadline must be rejected")
	round.advance(half.deadline_ms + 1)
	check(not round.active.has(half) and round.gifts == 1, "Expired partial progress must not award anything")
	var dotted := round.active[0]
	for i in range(3):
		check(round.tap(dotted, round.time_ms), "Rapid distinct punches do not need separate time windows")
	check(round.gifts == 4, "A dotted half note awards three gifts")
	round.advance(round.time_ms + 1)
	check(round.active.size() == 1 and round.active[0].required_hits == 4, "The fourth intro box still appears alone")
	var whole := round.active[0]
	for i in range(4):
		check(round.tap(whole, round.time_ms), "Whole note should accept its four touches")
	round.advance(28000)
	check(round.active.size() == 2 and round.active[0].slot != round.active[1].slot,
		"After the introduction two targets should appear on distinct slots")
	var peak := round.combo
	check(peak > 0 and round.miss(28000) and round.combo == 0 and round.best_combo == peak,
		"A miss resets the current combo without losing the best combo")
	check(round.gifts == 8, "A combo break does not subtract collected gifts")
	check(round.active.any(func(gift): return gift.rest), "After seven seconds a rest box can join the notes")
	var last: Round.Gift = note_box(round)
	round.advance(30000)
	check(not round.finished and last.deadline_ms == 30000 and round.next_id == 6,
		"The round deadline clips lifetimes and prevents new spawns")
	for i in range(last.required_hits):
		check(round.tap(last, 30000), "The exact round deadline still accepts the last punch")
	round.advance(30001)
	check(round.finished and round.active.is_empty() and round.gifts == 10,
		"Only completed gifts count when the round ends")
	var busy := Round.new(Round.SEED)
	for step in range(10):
		var gift := busy.active[0]
		for hit in range(gift.required_hits):
			busy.tap(gift, busy.time_ms)
		busy.advance((step + 1) * 80)
	check(busy.active.size() == 3, "The later round keeps three boxes available")
	var slots := {}
	for gift in busy.active:
		slots[gift.slot] = true
	check(slots.size() == 3, "Three boxes must use distinct slots")

func note_box(round: Round) -> Round.Gift:
	for gift in round.active:
		if not gift.rest:
			return gift
	return null

func open_box(round: Round, gift: Round.Gift) -> void:
	for i in range(gift.required_hits - gift.hits):
		round.tap(gift, round.time_ms)

func test_rest_boxes() -> void:
	var round := Round.new(Round.SEED)
	var rests: Array[Round.Gift] = []
	var step := 0
	# Clear every note quickly so plenty of boxes appear, and count how often rests show up.
	while round.time_ms < 26000:
		step += 1
		round.advance(step * 120)
		for gift in round.active.duplicate():
			if gift.rest:
				if not rests.has(gift):
					rests.append(gift)
			else:
				open_box(round, gift)
	check(round.opened_boxes > rests.size() * 4, "Rest boxes must be much rarer than note boxes")
	check(rests.size() >= 2 and rests.size() <= 4, "Rest boxes appear now and then (got %d in 26 s)" % rests.size())
	check(rests[0].spawned_ms >= Round.FIRST_REST_MS, "No rest before 5 s")
	test_random_rests()
	var fresh := Round.new(Round.SEED)
	var rest: Round.Gift = null
	var tick := 0
	while rest == null and tick < 400:
		tick += 1
		fresh.advance(tick * 100)
		for gift in fresh.active.duplicate():
			if gift.rest:
				rest = gift
			elif fresh.time_ms > 26000:
				pass
			else:
				open_box(fresh, gift)
	fresh.combo = 0
	var gifts := fresh.gifts
	var before := fresh.duration_ms
	var clipped := note_box(fresh)
	open_box(fresh, rest)
	check(not fresh.active.has(rest) and fresh.rests_opened == 1, "A rest box opens after its own number of hits")
	check(fresh.gifts == gifts, "Rest boxes give time, not gifts")
	check(fresh.duration_ms == before + rest.bonus_ms(), "Opening a rest adds its bonus time")
	for count in range(1, 5):
		var probe := Round.Gift.new()
		probe.rest = true
		probe.required_hits = count
		check(probe.bonus_ms() == [2000, 4000, 8000, 16000][count - 1], "Rest bonus follows 1·2·3·4 beats = 2·4·8·16 s")
	if clipped != null:
		check(clipped.deadline_ms == mini(clipped.natural_deadline_ms, fresh.duration_ms), "Extending time restores clipped lifetimes")
	var capped := Round.new(Round.SEED)
	capped.duration_ms = Round.MAX_DURATION_MS - 1000
	var whole := Round.Gift.new()
	whole.rest = true
	whole.required_hits = 4
	capped.extend(whole)
	check(capped.duration_ms == Round.MAX_DURATION_MS and capped.bonus_ms == 1000, "A round never extends past 90 s")

# Rests are drawn at random each round: timing and size differ, bigger rests are rarer, and none is ever far away.
func test_random_rests() -> void:
	var beats := [0, 0, 0, 0]
	var firsts := {}
	var total := 0
	var dry := 0
	for seed in range(200):
		var round := Round.new(seed)
		var seen := {}
		var step := 0
		var last_rest_at := 0
		while round.time_ms < 26000:
			step += 1
			round.advance(step * 120)
			for gift in round.active.duplicate():
				if gift.rest:
					if not seen.has(gift):
						seen[gift] = true
						beats[gift.required_hits - 1] += 1
						if seen.size() == 1:
							firsts[gift.spawned_ms / 250] = true
						if gift.spawned_ms - last_rest_at > Round.REST_MAX_GAP_MS + 1000:
							dry += 1
						last_rest_at = gift.spawned_ms
					open_box(round, gift)
				else:
					open_box(round, gift)
		total += seen.size()
	var mean := total / 200.0
	check(mean >= 1.5 and mean <= 4.5, "About two to four rests in 26 s on average (got %.2f)" % mean)
	check(beats[0] > beats[1] and beats[1] > beats[2] and beats[2] > beats[3] and beats[3] > 0,
		"Bigger rests are rarer: %s" % str(beats))
	check(firsts.size() >= 5, "The first rest comes at different moments in different rounds (%s)" % str(firsts.keys()))
	check(dry == 0, "A rest always arrives within %d s" % (Round.REST_MAX_GAP_MS / 1000))
	var a := Round.new()
	var b := Round.new()
	a.advance(9000)
	b.advance(9000)
	check(a.rng.seed != b.rng.seed, "The game shuffles every round")

# Pressure: more boxes at once and shorter lives later in the round, so a slow player loses some boxes.
func test_pressure() -> void:
	var round := Round.new(Round.SEED)
	var tick := 0
	while round.time_ms < 13000:
		tick += 1
		round.advance(tick * 100)
		for gift in round.active.duplicate():
			if not gift.rest and round.time_ms < 13000:
				open_box(round, gift)
	check(round.simultaneous_limit() == 4, "Four boxes at once after 12 s")
	check(round.lifetime_scale() < 1.0, "Boxes live shorter after 12 s")
	var idle := Round.new(Round.SEED)
	idle.advance(4000)
	check(idle.missed_boxes == 1, "An untouched note box counts as missed")

# Drumming on every place must lose to looking: an empty tap freezes the gloves, longer each time in a row.
func test_empty_taps() -> void:
	var round := Round.new(Round.SEED)
	var first := round.active[0]
	check(not round.is_frozen(-1500) and not round.is_frozen(0), "Nothing is frozen during the countdown")
	round.miss(100)
	check(round.is_frozen(499) and not round.is_frozen(500), "The first empty tap freezes for 0.4 s")
	check(not round.tap(first, 300) and first.hits == 0, "A tap with frozen gloves does not count")
	round.miss(300)
	check(round.frozen_until_ms == 500, "Tapping on while frozen does not make it longer")
	round.miss(700)
	check(round.frozen_until_ms == 1500, "An empty tap soon after thawing freezes longer")
	check(round.tap(first, 1500), "Thawed gloves hit again")
	check(round.forgive(first.slot, 1700) and not round.forgive(first.slot, 1750),
		"One extra tap on a box that just opened is free, a second one is not")
	round.miss(4000)
	check(round.frozen_until_ms == 4400, "After a while the freeze starts short again")
	var drummed := 0
	for seed in range(30):
		var mashed := Round.new(seed)
		var t := 0
		while not mashed.finished:
			t += 33
			mashed.advance(t)
			var slot := (t / 33) % Round.SLOT_COUNT
			var hit := false
			for gift in mashed.active.duplicate():
				if gift.slot == slot:
					mashed.tap(gift, t)
					hit = true
			if not hit and not mashed.is_frozen(t) and not mashed.forgive(slot, t):
				mashed.miss(t)
		drummed += mashed.gifts
	check(drummed / 30.0 < 20.0, "Drumming on all six places stays under bronze (got %.1f)" % (drummed / 30.0))

func test_streak_bonus() -> void:
	check([10, 20, 50, 90].map(func(streak): return Round.streak_bonus(streak)) == [1, 2, 5, 5], "Combo bonus grows to five")
	var round := Round.new(Round.SEED)
	round.combo = 19
	round.tap(round.active[0], 0)
	check(round.gifts == 3 and round.streak_gifts == 2, "The twentieth hit adds two gifts beside the box's own")

func thief_round() -> Round:
	var round := Round.new(Round.SEED)
	var t := 0
	while not round.active.any(func(gift): return gift.thief) and t < 40000:
		t += 100
		round.advance(t)
		for gift in round.active.duplicate():
			if not gift.thief:
				open_box(round, gift)
	return round

func test_thieves() -> void:
	var round := thief_round()
	var thief: Round.Gift = round.active.filter(func(gift): return gift.thief)[0]
	check(thief.spawned_ms >= Round.FIRST_THIEF_MS and not thief.rest, "Thieves come after the opening")
	check(thief.deadline_ms <= round.duration_ms, "A thief always leaves time to be caught")
	round.combo = 0
	var before := round.gifts
	open_box(round, thief)
	check(round.gifts == before + thief.required_hits * 3 and round.thieves_caught == 1, "A caught thief drops three gifts per hit")
	var robbed := thief_round()
	thief = robbed.active.filter(func(gift): return gift.thief)[0]
	before = robbed.gifts
	var missed := robbed.missed_boxes
	robbed.active.assign([thief])
	robbed.advance(thief.deadline_ms + 1)
	check(thief.stolen == clampi(roundi(before * 0.1), 1, 15) and robbed.gifts == before - thief.stolen
		and robbed.missed_boxes == missed, "A thief who gets away takes a tenth of this round's gifts")
	var poor := thief_round()
	thief = poor.active.filter(func(gift): return gift.thief)[0]
	poor.gifts = 0
	poor.advance(thief.deadline_ms + 1)
	check(poor.gifts == 0 and thief.stolen == 0, "With nothing collected there is nothing to steal")

func test_game() -> void:
	change_scene_to_file(PICKER)
	await scene_changed
	var picker = current_scene
	check(picker.punch_button.text == "선물펀치", "Picker must use the new mode name")
	picker.punch_button.pressed.emit()
	check(picker.preview.visible and picker.start_button.visible, "Picker must offer a playable start")
	picker.start_button.pressed.emit()
	await scene_changed
	var game = current_scene
	check(game.state == game.State.READY, "A round opens with a short 3-2-1 countdown")
	game.skip_ready()
	var save_path := "user://test-gift-punch-%d.cfg" % Time.get_ticks_usec()
	game.records = Records.new(save_path)
	var wallet_path := "user://test-punch-wallet-%d.cfg" % Time.get_ticks_usec()
	game.wallet = preload("res://modes/shared/gift_wallet.gd").new(wallet_path)
	game.start_round()
	game.skip_ready()
	var first: Round.Gift = game.data.active[0]
	var first_point: Vector2 = Board.CENTERS[first.slot] + Vector2(21, -18)
	touch(11, first_point, true)
	touch(11, first_point, true)
	touch(11, first_point, false)
	check(game.data.gifts == 1 and game.board.displayed_gifts == 0,
		"Count the hit once and show it in the HUD only after arrival")
	check(game.board.impacts.size() == 1 and game.board.impacts[0].opened
		and game.board.impacts[0].point == first_point, "The opening burst appears at the actual touch point")
	game._process(0.0)
	var half: Round.Gift = game.data.active[0]
	var half_point: Vector2 = Board.CENTERS[half.slot]
	touch(12, half_point, true)
	touch(12, half_point, true)
	check(half.hits == 1 and game.data.gifts == 1, "Holding or repeating a contact must not add hits")
	check(game.board.impacts.size() == 2 and not game.board.impacts[1].opened,
		"A partial hit gets one short effect, without an opening burst")
	touch(13, half_point, true)
	check(game.data.gifts == 3, "A second finger can hit that same box")
	touch(12, half_point, false)
	touch(13, half_point, false)
	for count in [3, 4]:
		game._process(0.0)
		var target: Round.Gift = game.data.active[0]
		for index in range(count):
			touch(20 + index, Board.CENTERS[target.slot], true)
			touch(20 + index, Board.CENTERS[target.slot], false)
	game._process(0.0)
	var a: Round.Gift = game.data.active[0]
	var b: Round.Gift = game.data.active[1]
	touch(31, Board.CENTERS[a.slot], true)
	touch(32, Board.CENTERS[b.slot], true)
	check(a.hits == 1 and b.hits == 1, "Simultaneous fingers must target distinct boxes")
	touch(33, Vector2(360, 748), true)
	touch(33, Vector2(360, 748), false)
	check(game.data.combo == 0 and game.combo_label.text == "0 콤보" and game.data.gifts == 12,
		"An empty touch breaks the visible combo and keeps the earned gifts, tenth-hit bonus included")
	check(game.data.is_frozen(game.elapsed()), "An empty touch freezes the gloves")
	var other := a if game.data.active.has(a) else b
	var other_hits := other.hits
	touch(34, Board.CENTERS[other.slot], true)
	touch(34, Board.CENTERS[other.slot], false)
	check(other.hits == other_hits, "Touches with frozen gloves do nothing")
	game.pause_button.pressed.emit()
	var paused_frame: int = game.board.now
	game._process(0.0)
	check(game.panel.visible and game.board.now == paused_frame and a.hits == 1,
		"Pause must preserve the clock and current progress")
	check(game.vibration_controls.visible, "Vibration settings are available from Pause")
	game.primary.pressed.emit()
	check(not game.panel.visible and game.elapsed() >= paused_frame, "Resume returns to the current board")
	game.started_ms = Time.get_ticks_msec() - 29900
	game._process(0.0)
	check(game.data.gifts == 12, "The first four boxes, the extra quarter note and the tenth-hit bonus award twelve gifts")
	var last: Round.Gift = note_box(game.data)
	for i in range(last.required_hits):
		check(game.data.tap(last, game.data.time_ms), "A late box can be opened before the end")
	var total: int = game.data.gifts
	game.started_ms = Time.get_ticks_msec() - 30005
	game._process(0.0)
	check(not game.panel.visible and game.board.displayed_gifts < total, "Wait for the last gift before results")
	game.started_ms -= 650
	game._process(0.0)
	check(game.state == game.State.REVIEW and not game.panel.visible, "Review blocks results after the last gift lands")
	check(game.wallet.apply_local({"type":"summary"}).summary.owned == 5000000, "No wallet payment before review")
	preload("res://tests/solve_review.gd").solve(game.quiz, check)
	total = game.BeatReview.amount(total,game.play_quality,25)
	check(game.panel.visible, "Results open once the review is solved")
	await create_timer(1.3).timeout
	check(game.summary.text == "선물 %s개" % game.gift_amount(total), "The total rolls up to every opened gift: " + game.summary.text)
	check(game.panel.position.y >= 0 and game.panel.position.y + game.panel.size.y <= 1280, "Keep the result actions on screen")
	check(game.stats_row.visible and game.stat_values[0].text == str(game.data.opened_boxes), "Results show opened boxes as a stat chip")
	check(not game.vibration_controls.visible, "The result keeps the pause-only settings hidden")
	check(Records.new(save_path).best_gifts == total, "The 30-second best score must reload locally")
	await process_frame
	check(game.wallet_label.text.begins_with("모은 선물 +") and game.wallet_label.text.contains("이제"),
		"Results credit the round's gifts to the shared wallet: " + game.wallet_label.text)
	var credited: Dictionary = game.wallet.apply_local({"type": "summary"})["summary"]
	check(int(credited["owned"]) == 5_000_000 + total * 10_000 and int(credited["earnedBundles"]) == total,
		"One punch round adds its gifts once as bundles of 10,000")
	game.primary.pressed.emit()
	check(game.data.gifts == 0 and game.data.active.size() == 1, "Retry starts a fresh round")
	game.skip_ready()
	var click := InputEventMouseButton.new()
	click.button_index = MOUSE_BUTTON_LEFT
	click.position = Board.CENTERS[game.data.active[0].slot]
	click.pressed = true
	root.push_input(click, true)
	check(game.data.gifts == 1, "A PC mouse press also hits the active target")
	change_scene_to_file(PICKER)
	await scene_changed
	await create_timer(0.2).timeout
	DirAccess.remove_absolute(ProjectSettings.globalize_path(save_path))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(wallet_path))

func touch(index: int, point: Vector2, down: bool) -> void:
	var event := InputEventScreenTouch.new()
	event.index = index
	event.position = point
	event.pressed = down
	root.push_input(event, true)
