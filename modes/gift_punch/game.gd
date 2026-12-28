extends Control

const Round = preload("res://modes/gift_punch/round.gd")
const Board = preload("res://modes/gift_punch/board.gd")
const Records = preload("res://modes/gift_punch/records.gd")
const Feel = preload("res://modes/shared/feel.gd")
const Quality = preload("res://modes/shared/quality.gd")
const GiftWallet = preload("res://modes/shared/gift_wallet.gd")
const Fonts = preload("res://modes/shared/fonts.gd")
const UI_FONT = Fonts.UI
const TAP_SOUND = preload("res://assets/audio/punch-hit.ogg")
const OPEN_SOUND = preload("res://assets/audio/punch-open.ogg")
const LAND_SOUND = preload("res://assets/audio/punch-land.ogg")
const FROST_SOUND = preload("res://assets/audio/snow.ogg")
const COUNT_SOUND = preload("res://assets/audio/count.ogg")
const EXTEND_SOUND = preload("res://assets/audio/great.ogg")
const FANFARE_SOUND = preload("res://assets/audio/perfect.ogg")
const MenuNavigation = preload("res://modes/menu_navigation.gd")
const Kit = preload("res://modes/shared/ui_kit.gd")
const Motion = preload("res://modes/shared/motion.gd")
const CREAM := Kit.INK
const GOLD := Kit.GOLD
const MUTED := Kit.INK_SOFT
const RED := Kit.BERRY
const TIME_BLUE := Kit.ICE
const READY_STEP_MS := 520
const READY_LEAD_MS := 300
# Medal goals for one round, in gifts. Tuned so a first round reaches bronze.
const MedalBadge = preload("res://modes/shared/medal_badge.gd")
const GrowthBar = preload("res://modes/shared/growth_bar.gd")
const MEDALS := [["동메달", 20, Color("#e0a27a")], ["은메달", 45, Color("#dfe7f3")], ["금메달", 75, Color("#ffd76a")]]

const BeatReview = preload("res://modes/shared/beat_review.gd")
enum State { READY, PLAYING, PAUSED, CLEARING, RESULTS, REVIEW }
var quiz: BeatReview
var review_report := {}
var play_quality := 0

@onready var board: Board = $Board
var data: Round
var records: Records
var wallet: GiftWallet
var haptics: Feel.Haptics
var shake := Feel.Shake.new()
var frame_watch := Quality.Watch.new()
var timer_tint := Color.TRANSPARENT
var combo_tint := Color.TRANSPARENT
var state := State.READY
var started_ms := 0
var ready_started_ms := 0
var ready_step := -1
var paused_at_ms := 0
var paused_in_ready := false
var last_second := -1
var run_id := ""
var run_pending := false
var run_token := 0
var settle_when_ready := false
var contacts: Dictionary = {}
var audio: Array[AudioStreamPlayer] = []
var sound_cursor := 0
var web_document: JavaScriptObject
# QA play (`?qa`): publish the open boxes to the page for tools/qa-play.js. Off for players.
var qa_window: JavaScriptObject
var web_visibility_callback: JavaScriptObject
var pause_button: Button
var timer: Label
var bonus_label: Label
var tally: Label
var combo_label: Label
var clock_fill: Panel
var hint: Label
var veil: ColorRect
var panel: PanelContainer
var popup_title: Label
var medal_label: MedalBadge
var summary: Label
var detail: Label
var goal_label: Label
var wallet_label: Label
var hall_record: Label
var primary: Button
var world_button: Button
var gym_button: Button
var growth_bar: GrowthBar
var vibration_controls: HBoxContainer
var vibration_switch: Button
var vibration_test: Button
var bonus_at := -100000
var clock_track: Panel
var stats_row: HBoxContainer
var stat_values: Array[Label] = []
var goal_box: VBoxContainer
var goal_fill: Panel
var goal_track: Panel
var shown_combo := 0
var combo_pop_at := -100000

# Small gift glyph for the HUD counter, drawn so it needs no emoji font.
class GiftIcon extends Control:
	func _draw() -> void:
		var w := size.x
		draw_rect(Rect2(w * 0.14, w * 0.42, w * 0.72, w * 0.5), Color("#e8546b"))
		draw_rect(Rect2(w * 0.06, w * 0.28, w * 0.88, w * 0.18), Color("#ff7b8f"))
		draw_rect(Rect2(w * 0.44, w * 0.28, w * 0.12, w * 0.64), Color("#ffd299"))
		draw_circle(Vector2(w * 0.36, w * 0.22), w * 0.12, Color("#ffd299"))
		draw_circle(Vector2(w * 0.64, w * 0.22), w * 0.12, Color("#ffd299"))

func _ready() -> void:
	Fonts.install()
	Quality.install()
	board.pivot_offset = Vector2(360, 640)
	var ui_theme := Theme.new()
	ui_theme.default_font = UI_FONT
	theme = ui_theme
	board.reduced_effects = Feel.load_reduced_effects()
	Motion.reduced = board.reduced_effects
	shake.reduced = board.reduced_effects
	haptics = Feel.Haptics.new()
	wallet = GiftWallet.new()
	if OS.has_feature("web"):
		web_document = JavaScriptBridge.get_interface("document")
		if str(JavaScriptBridge.eval("window.xmasQa === true ? 'on' : 'off'")) == "on":
			qa_window = JavaScriptBridge.get_interface("window")
		if web_document != null:
			web_visibility_callback = JavaScriptBridge.create_callback(on_web_visibility)
			web_document.addEventListener("visibilitychange", web_visibility_callback)
	for i in range(8):
		var player := AudioStreamPlayer.new()
		add_child(player)
		audio.append(player)
	board.gifts_landed.connect(on_gifts_landed)
	records = Records.new()
	build_ui()
	if wallet.resume_review(self,start_round):
		board.hide()
		state = State.REVIEW
		pause_button.hide()
	else:
		start_round()

func _exit_tree() -> void:
	if web_document != null and web_visibility_callback != null:
		web_document.removeEventListener("visibilitychange", web_visibility_callback)
	if state in [State.READY, State.PLAYING, State.PAUSED]:
		wallet.cancel_run(run_id)
	haptics.stop()
	for player in audio:
		player.stop()
		player.stream = null

func start_round() -> void:
	board.show()
	if state in [State.READY, State.PLAYING, State.PAUSED] and not run_id.is_empty():
		wallet.cancel_run(run_id)
	run_id = ""
	run_pending = true
	settle_when_ready = false
	data = Round.new()
	data.punched.connect(on_punched)
	data.expired.connect(on_expired)
	data.extended.connect(on_extended)
	data.streaked.connect(board.seal_streak)
	data.thief_came.connect(on_thief_came)
	board.reset(data)
	shake.clear()
	contacts.clear()
	for player in audio:
		player.stop()
	started_ms = Time.get_ticks_msec()
	ready_started_ms = started_ms
	ready_step = -1
	paused_at_ms = 0
	last_second = -1
	state = State.READY
	veil.hide()
	panel.hide()
	pause_button.show()
	hint.show()
	show_ready_hint()
	if get_viewport().gui_get_focus_owner() != null:
		get_viewport().gui_get_focus_owner().release_focus()
	run_token += 1
	wallet.start_run("punch", "", on_run_started.bind(run_token))
	update_hud(0)

## Skips the 3-2-1 intro. Tests and quick restarts use it.
func on_run_started(result: Dictionary, token: int) -> void:
	if token != run_token:
		# A reply for a round that was already restarted: release that run.
		if result.get("ok", false):
			wallet.cancel_run(str(result["receipt"]["runId"]))
		return
	run_pending = false
	if result.get("ok", false):
		run_id = str(result["receipt"]["runId"])
	# The start reply brings the wallet summary, so the growth line can say what this round may reach.
	if state == State.READY:
		show_ready_hint()
	if settle_when_ready:
		settle_when_ready = false
		settle()

## The tip under the board, with the 산타 growth line before the first hit (planning/santa-gym-fun.md 4절).
func show_ready_hint() -> void:
	hint.text = "시간 상자를 열면 남은 시간이 늘어요!"
	hint.add_theme_color_override("font_color", CREAM)
	var santa_exp := GiftWallet.summary_exp(wallet.summary, "santa")
	var preview := GiftWallet.growth_preview("santa", santa_exp,
		GiftWallet.punch_expectation(records.best_gifts, maxi(0, santa_exp)),
		GiftWallet.vigor_left(wallet.summary, "santa"))
	board.strength_tier = GiftWallet.growth_tier(GiftWallet.growth_level("santa", maxi(0, santa_exp)))
	if not str(preview["text"]).is_empty():
		hint.text += "\n" + str(preview["text"])
		if preview["gold"]:
			hint.add_theme_color_override("font_color", GOLD)

func leave_to_picker() -> void:
	if state in [State.READY, State.PLAYING, State.PAUSED]:
		wallet.cancel_run(run_id)
	MenuNavigation.show_picker(get_tree())

func skip_ready() -> void:
	if state == State.READY:
		begin_play()

func begin_play() -> void:
	state = State.PLAYING
	frame_watch.start()
	started_ms = Time.get_ticks_msec()
	board.show_countdown("시작!", 0)
	haptics.play("go")

func elapsed() -> int:
	return Time.get_ticks_msec() - started_ms

func _process(delta: float) -> void:
	shake.update(delta)
	board.position = shake.offset()
	board.rotation = shake.rotation()
	board.scale = Vector2.ONE * shake.zoom()
	if state == State.READY:
		update_ready()
		return
	if state not in [State.PLAYING, State.CLEARING]:
		return
	var at := elapsed()
	if state == State.PLAYING:
		frame_watch.add(delta)
		data.advance(at)
		if data.finished:
			finish_play()
		else:
			tick_final_seconds()
	board.advance(at)
	update_hud(at)
	if qa_window != null:
		qa_window.xmasQaBoxes = JSON.stringify(data.active.map(func(gift): return [gift.slot, gift.required_hits - gift.hits, gift.rest]) if state == State.PLAYING else [])
	if state == State.CLEARING and board.settled():
		show_results()

func update_ready() -> void:
	# A short lead-in lets the stage settle before "3".
	var since := Time.get_ticks_msec() - ready_started_ms - READY_LEAD_MS
	if since < 0:
		board.advance(since - 3 * READY_STEP_MS)
		return
	var step := since / READY_STEP_MS
	if step != ready_step and step < 3:
		ready_step = step
		board.show_countdown(str(3 - step), since - 3 * READY_STEP_MS)
		play_sound(COUNT_SOUND, -4.0, 1.0)
		haptics.play("count")
	board.advance(since - 3 * READY_STEP_MS)
	if step >= 3:
		begin_play()
		play_sound(COUNT_SOUND, -2.0, 1.5)

func tick_final_seconds() -> void:
	var remaining := data.remaining_ms()
	var second := ceili(remaining / 1000.0)
	if remaining <= 5000 and second != last_second and second > 0:
		last_second = second
		board.mark_final_second()
		play_sound(COUNT_SOUND, -8.0, 1.25 + (5 - second) * 0.06)
		haptics.play("final_second")
	elif remaining > 5000:
		last_second = -1

func finish_play() -> void:
	state = State.CLEARING
	frame_watch.report()
	contacts.clear()
	pause_button.hide()
	hint.hide()
	board.show_countdown("끝!", data.time_ms)
	shake.add(0.45)
	haptics.play("time_up")

func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch and (not event.pressed or event.canceled):
		contacts.erase(event.index)
		if not event.canceled:
			haptics.flush()
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed:
		contacts.erase("mouse")

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel") and not event.is_echo():
		if state in [State.READY, State.PLAYING, State.PAUSED]:
			get_viewport().set_input_as_handled()
			pause_or_continue()
		return
	if state != State.PLAYING:
		return
	if event is InputEventScreenTouch and event.pressed and not event.canceled:
		punch_at(event.position, event.index)
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		punch_at(event.position, "mouse")

func punch_at(where: Vector2, contact: Variant) -> void:
	if contacts.has(contact):
		return
	contacts[contact] = true
	# Map through the stage itself, not the shaking board, so hit areas never move.
	var point := get_global_transform_with_canvas().affine_inverse() * where
	var at := elapsed()
	if point.y < 182 or at > data.duration_ms:
		return
	# Frozen gloves: nothing counts until they thaw, and hammering on does not make it longer.
	if data.is_frozen(at):
		get_viewport().set_input_as_handled()
		return
	var gift := board.target_at(point)
	if gift == null and data.forgive(board.slot_at(point), at):
		get_viewport().set_input_as_handled()
		return
	if data.tap(gift, at):
		board.strike(point, gift, data.combo)
		# The whole stage gives way in the direction of the punch.
		var weight := 5.0 + 2.0 * gift.required_hits if gift.hits == gift.required_hits else 3.0
		shake.kick(board.SANTA.direction_to(board.CENTERS[gift.slot]), weight)
		hint.hide()
	else:
		var broken := data.miss(at)
		board.mark_miss(point, at, broken)
		play_sound(FROST_SOUND, -10.0, 0.8)
		if broken:
			play_sound(TAP_SOUND, -18.0, 0.5)
		haptics.play("combo_break")
		shake.add(0.16)
	update_combo()
	board.queue_redraw()
	get_viewport().set_input_as_handled()

func on_punched(gift: Round.Gift, opened: bool) -> void:
	var lift := minf(data.combo, 40) * 0.005
	if opened:
		if gift.rest:
			play_sound(OPEN_SOUND, -5.0, 1.25 + lift)
			haptics.play("rest_open")
			shake.add(0.32)
			shake.bump(0.8)
		else:
			board.seal_open(gift)
			play_sound(OPEN_SOUND, -5.5, 0.96 + 0.045 * gift.required_hits + lift)
			haptics.play("open_%d" % gift.required_hits)
			shake.add(0.16 + 0.07 * gift.required_hits)
			shake.bump(0.4 + 0.12 * gift.required_hits)
	else:
		play_sound(TAP_SOUND, -4.5, 0.95 + 0.12 * gift.hits + lift)
		haptics.play("hit_%d" % gift.hits if gift.hits > 1 else "hit")
		shake.add(0.07)
	if data.combo > 0 and data.combo % 10 == 0:
		haptics.play("combo_tier")
		shake.bump(1.0)
		play_sound(EXTEND_SOUND, -12.0, 1.0 + minf(data.combo, 50) * 0.006)

func on_extended(_gift: Round.Gift, added_ms: int) -> void:
	board.mark_extended()
	bonus_at = data.time_ms
	bonus_label.text = "+%d초" % (added_ms / 1000)
	play_sound(EXTEND_SOUND, -6.0, 1.2)
	last_second = -1

func on_gifts_landed(count: int) -> void:
	play_sound(LAND_SOUND, -16.0, 1.0 + minf(count, 5) * 0.07)

func on_thief_came(gift: Round.Gift) -> void:
	board.call_thief(gift.spawned_ms)
	play_sound(COUNT_SOUND, -3.0, 0.7)
	haptics.play("count")

func on_expired(gift: Round.Gift) -> void:
	if gift.thief:
		board.run_away(gift, data.time_ms)
		play_sound(TAP_SOUND, -6.0, 0.5)
		haptics.play("combo_break")
		shake.add(0.3)
		return
	board.freeze(gift, data.time_ms)
	if data.time_ms <= data.duration_ms:
		play_sound(FROST_SOUND, -23.0, 1.07)

func _notification(what: int) -> void:
	if what in [NOTIFICATION_APPLICATION_FOCUS_OUT, NOTIFICATION_APPLICATION_PAUSED] and is_node_ready():
		pause_round()

func on_web_visibility(_arguments: Array) -> void:
	if bool(web_document.hidden):
		pause_round()

func pause_or_continue() -> void:
	if state == State.PAUSED:
		veil.hide()
		panel.hide()
		pause_button.show()
		if paused_in_ready:
			state = State.READY
			ready_started_ms = Time.get_ticks_msec()
			ready_step = -1
		else:
			started_ms = Time.get_ticks_msec() - paused_at_ms
			state = State.PLAYING
		return
	pause_round()

func pause_round() -> void:
	if state not in [State.PLAYING, State.READY] or data == null:
		return
	paused_in_ready = state == State.READY
	if not paused_in_ready:
		paused_at_ms = elapsed()
		data.advance(paused_at_ms)
		board.advance(paused_at_ms)
		update_hud(paused_at_ms)
		if data.finished:
			finish_play()
			return
	state = State.PAUSED
	contacts.clear()
	for player in audio:
		player.stop()
	haptics.stop()
	pause_button.hide()
	show_panel("잠시 쉬어요", "", "남은 시간과 상자 상태 그대로 이어서 해요.", "", "이어서 하기")

func show_results() -> void:
	if state != State.CLEARING:
		return
	state = State.REVIEW
	var opened := data.opened_boxes + data.rests_opened + data.thieves_caught
	play_quality = 100 * opened / maxi(1,opened + data.missed_boxes + data.empty_taps)
	var preferred := data.missed_length * 2
	quiz = BeatReview.new()
	add_child(quiz)
	quiz.completed.connect(finish_review, CONNECT_ONE_SHOT)
	quiz.begin(play_quality,preferred,{"opened":opened,"missed":data.missed_boxes,"empty":data.empty_taps},
		{"runId":run_id,"bundles":data.gifts})

func finish_review(report: Dictionary) -> void:
	if state != State.REVIEW:
		return
	review_report = report
	quiz = null
	state = State.RESULTS
	var earned := BeatReview.amount(data.gifts,play_quality,BeatReview.bonus(report.answers))
	var improved := earned > records.best_gifts and earned > 0
	var previous_best := records.best_gifts
	var saved := records.submit(earned) == OK
	var headline := "새 최고기록!" if improved and saved else "시간 종료!"
	var best := "최고기록 선물 %s개" % gift_amount(records.best_gifts) if saved else "기록을 저장하지 못했어요."
	show_panel(headline, "선물 0개", extras_text(data), best, "다시 도전")
	set_stats([[str(data.opened_boxes), "연 상자"], [str(data.best_combo), "최대 콤보"],
		["+%d초" % (data.bonus_ms / 1000), "늘린 시간"]])
	# A new record already says so in the headline; the best line is only for runs below it.
	hall_record.visible = saved and not improved
	var medal := medal_for(earned)
	medal_label.visible = medal >= 0
	if medal >= 0:
		medal_label.show_medal(medal, MEDALS[medal][0], board.reduced_effects)
		if not board.reduced_effects:
			medal_label.pivot_offset = MedalBadge.SIZE * 0.5
			medal_label.scale = Vector2.ONE * 1.35
			create_tween().tween_property(medal_label, "scale", Vector2.ONE, 0.4).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	goal_label.text = next_goal(earned, previous_best, improved)
	goal_box.visible = not goal_label.text.is_empty()
	var target := goal_target(earned, previous_best, improved)
	goal_track.visible = target > 0
	goal_fill.size.x = 0.0
	wallet_label.text = "선물을 주머니에 담는 중…"
	wallet_label.add_theme_color_override("font_color", MUTED)
	wallet_label.show()
	world_button.visible = wallet.can_choose_destination()
	gym_button.hide()
	growth_bar.hide()
	# The total rolls up like a slot counter, then the goal bar fills toward the next target.
	var reveal := create_tween()
	var roll_time := 0.0 if board.reduced_effects else clampf(earned / 220.0, 0.35, 1.1)
	summary.pivot_offset = Vector2(summary.size.x * 0.5, 44)
	reveal.tween_method(func(value: float): summary.text = "선물 %s개" % gift_amount(roundi(value)), 0.0, float(earned), roll_time)
	reveal.tween_property(summary, "scale", Vector2.ONE * (1.0 if board.reduced_effects else 1.18), 0.08)
	reveal.tween_property(summary, "scale", Vector2.ONE, 0.3).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	if target > 0:
		var width := goal_track.size.x * clampf(float(earned) / target, 0.0, 1.0)
		reveal.tween_property(goal_fill, "size:x", width, 0.0 if board.reduced_effects else 0.5).set_ease(Tween.EASE_OUT)
	if improved and saved:
		play_sound(FANFARE_SOUND, -4.0, 1.0)
		haptics.play("record")
		board.burst_confetti(Vector2(360, 420), 60, 4)
	else:
		haptics.play("reward")
	if run_pending:
		settle_when_ready = true
	else:
		settle()

# The start reply can arrive after a very short round, so settlement waits for it.
func settle() -> void:
	if run_id.is_empty():
		show_wallet_result({"ok": false, "code": "SAVE_UNAVAILABLE"})
	else:
		wallet.finish_run(run_id, data.gifts, show_wallet_result, "", "", [], review_report)

func show_wallet_result(result: Dictionary) -> void:
	if state != State.RESULTS:
		return
	if not result.get("ok", false):
		wallet_label.text = "선물 기록을 저장하지 못했어요."
		wallet_label.add_theme_color_override("font_color", Kit.WARN)
		return
	var balances: Dictionary = result["receipt"].get("balances", wallet.summary)
	var owned := int(balances.get("owned", 0))
	# The web wallet applies 산타 힘: the receipt's gifts include the multiplier share.
	var collected := int(result["receipt"].get("gifts", data.gifts * GiftWallet.BUNDLE))
	if data.gifts > 0:
		wallet_label.text = "모은 선물 +%s개 · 이제 %s개" % [GiftWallet.short(collected), GiftWallet.short(owned)]
		wallet_label.text += "\n상자 성공 %d%% · 반영 %d%% · 복습 +%d%%" % [play_quality,BeatReview.rate(play_quality),BeatReview.bonus(review_report.answers)]
		# 산타 힘's own share, in gifts, so the multiplier reads as gifts it added (santa-gym-fun 4절).
		var strength := int(result["receipt"].get("strengthPct", 100))
		var strength_bundles := int(result["receipt"].get("strengthBundles", 0))
		if strength > 100:
			wallet_label.text += "\n산타 힘 +%d%% 덕분에 +%s개" % [strength - 100, GiftWallet.short(strength_bundles * GiftWallet.BUNDLE)] \
				if strength_bundles > 0 else "\n산타 힘 +%d%%" % (strength - 100)
		# 산타 체육관: the exp this round gave and the level it reached. A level up points to the gym.
		var growth := GiftWallet.growth_line(result["receipt"])
		if not growth.is_empty():
			wallet_label.text += "\n" + growth
		var grew := GiftWallet.grew_text(result["receipt"])
		if not grew.is_empty():
			wallet_label.text += "\n" + grew
			gym_button.visible = wallet.can_open_gym()
		play_growth_bar(result["receipt"])
	else:
		wallet_label.text = "이번엔 열린 상자가 없어요 · 모은 선물 %s개" % GiftWallet.short(owned)
	wallet_label.add_theme_color_override("font_color", GOLD)

## The exp bar fills from before to after; each level it passes rings, a new body rings bigger.
func play_growth_bar(receipt: Dictionary) -> void:
	var exp_info = receipt.get("exp", {})
	if not exp_info is Dictionary or exp_info.is_empty() or receipt.get("replayed", false):
		return
	growth_bar.play(str(exp_info.get("kind", "santa")), int(exp_info.get("before", 0)), int(exp_info.get("after", 0)),
		board.reduced_effects)

func on_growth_leveled(_level: int, tier_changed: bool) -> void:
	if state != State.RESULTS:
		return
	if tier_changed:
		play_sound(FANFARE_SOUND, -4.0, 1.1)
		haptics.play("record")
	else:
		play_sound(EXTEND_SOUND, -4.0, 1.2)
		haptics.play("combo_tier")
		shake.bump(1.0)

# One punch gift is a bundle of 10,000 in the shared wallet, so results read in the same 만 units.
static func gift_amount(bundles: int) -> String:
	return "0" if bundles <= 0 else "%d만" % bundles

# Where the gifts that did not come from boxes came from, and where some went.
static func extras_text(round: Round) -> String:
	var parts := PackedStringArray()
	if round.streak_gifts > 0:
		parts.append("콤보 선물 +%s" % gift_amount(round.streak_gifts))
	if round.thieves_caught > 0:
		parts.append("잡은 도둑 %d명" % round.thieves_caught)
	if round.stolen_gifts > 0:
		parts.append("도둑맞은 선물 -%s" % gift_amount(round.stolen_gifts))
	return " · ".join(parts)

static func medal_for(gifts: int) -> int:
	var earned := -1
	for i in range(MEDALS.size()):
		if gifts >= MEDALS[i][1]:
			earned = i
	return earned

# The number the goal bar fills toward: the best record when it is close, else the next medal.
static func goal_target(gifts: int, previous_best: int, improved: bool) -> int:
	if not improved and previous_best > gifts and previous_best - gifts <= 15:
		return previous_best + 1
	for medal in MEDALS:
		if gifts < medal[1]:
			return medal[1]
	return 0

# One concrete next target keeps the "one more round" pull.
static func next_goal(gifts: int, previous_best: int, improved: bool) -> String:
	if not improved and previous_best > gifts and previous_best - gifts <= 15:
		return "최고기록까지 선물 %s개!" % gift_amount(previous_best - gifts + 1)
	for medal in MEDALS:
		if gifts < medal[1]:
			return "%s까지 %s개 남았어요!" % [medal[0], gift_amount(medal[1] - gifts)]
	return "금메달! 시간 상자를 먼저 열어 봐요."

func show_panel(title: String, result: String, body: String, best: String, action: String) -> void:
	popup_title.text = title
	summary.text = result
	summary.visible = not result.is_empty()
	detail.text = body
	hall_record.text = best
	hall_record.visible = not best.is_empty()
	vibration_controls.visible = state == State.PAUSED
	medal_label.hide()
	goal_box.hide()
	stats_row.visible = state == State.RESULTS
	detail.visible = not body.is_empty()
	wallet_label.hide()
	world_button.hide()
	gym_button.hide()
	growth_bar.hide()
	primary.text = action
	Kit.set_icon(primary, "replay" if state == State.RESULTS else "play", 34)
	veil.show()
	panel.show()
	Motion.enter(panel)
	panel.reset_size()
	panel.position.y = (1280.0 - panel.size.y) * 0.5
	primary.grab_focus()

func select_primary() -> void:
	if state == State.PAUSED:
		pause_or_continue()
	elif state == State.RESULTS:
		start_round()

func update_hud(at: int) -> void:
	var remaining := maxi(0, data.duration_ms - at)
	timer.text = "%d" % ceili(remaining / 1000.0)
	var bonus_age := data.time_ms - bonus_at
	var warning := remaining <= 5000
	# Setting a theme colour lays the label out again, so only do it when the colour really changes.
	var tint := TIME_BLUE if bonus_age < 900 else (Kit.DANGER if warning else GOLD)
	if tint != timer_tint:
		timer_tint = tint
		timer.add_theme_color_override("font_color", tint)
	timer.pivot_offset = timer.size * 0.5
	var beat := 0.0
	if warning and not board.reduced_effects:
		beat = maxf(0.0, 1.0 - (1000 - fposmod(remaining, 1000)) / 250.0) * 0.18
	var bonus_pop := maxf(0.0, 1.0 - bonus_age / 400.0) * 0.3 if not board.reduced_effects else 0.0
	timer.scale = Vector2.ONE * (1.0 + beat + bonus_pop)
	bonus_label.visible = bonus_age >= 0 and bonus_age < 1200
	bonus_label.modulate.a = clampf(1.0 - (bonus_age - 800) / 400.0, 0.0, 1.0)
	tally.text = "%s개" % gift_amount(board.displayed_gifts)
	clock_fill.size.x = maxf(14.0, clock_track.size.x * minf(1.0, float(remaining) / Round.BASE_DURATION_MS))
	var fill_color := TIME_BLUE if remaining > Round.BASE_DURATION_MS else (GOLD if not warning else RED)
	var bar := clock_fill.get_theme_stylebox("panel") as StyleBoxFlat
	if bar.bg_color != fill_color:
		bar.bg_color = fill_color
	update_combo()

# The combo floats under the HUD, grows with the streak and pops on each hit; it hides below 2.
func update_combo() -> void:
	if data.combo != shown_combo:
		if data.combo > shown_combo:
			combo_pop_at = Time.get_ticks_msec()
		shown_combo = data.combo
	combo_label.visible = data.combo >= 2
	combo_label.text = "%d 콤보" % data.combo
	var tint := board.combo_color(data.combo)
	if tint != combo_tint:
		combo_tint = tint
		combo_label.add_theme_color_override("font_color", tint)
	var grow := minf(data.combo / 60.0, 1.0) * 0.35
	var pop := 0.0 if board.reduced_effects else maxf(0.0, 1.0 - (Time.get_ticks_msec() - combo_pop_at) / 160.0) * 0.22
	combo_label.pivot_offset = Vector2(0, combo_label.size.y * 0.5)
	combo_label.scale = Vector2.ONE * (1.0 + grow + pop)

func play_sound(stream: AudioStream, db: float, pitch: float) -> void:
	var player := audio[sound_cursor]
	sound_cursor = (sound_cursor + 1) % audio.size()
	player.stream = stream
	player.volume_db = db
	player.pitch_scale = pitch
	player.play()

func update_vibration_controls() -> void:
	vibration_switch.disabled = not haptics.supported()
	vibration_switch.text = "진동 미지원" if vibration_switch.disabled else haptics.label()
	vibration_test.disabled = vibration_switch.disabled or not haptics.enabled

func toggle_vibration() -> void:
	haptics.next_level()
	update_vibration_controls()

func try_vibration() -> void:
	detail.text = "진동 요청을 보냈어요." if haptics.fire("open_4") else "진동을 시작하지 못했어요."

func build_ui() -> void:
	# HUD: gift counter on the left, a big countdown in the middle, pause on the right, time bar underneath.
	var counter := Panel.new()
	counter.position = Vector2(24, 26)
	counter.size = Vector2(212, 84)
	counter.mouse_filter = Control.MOUSE_FILTER_IGNORE
	counter.add_theme_stylebox_override("panel", Kit.flat(Color(Kit.NIGHT, 0.9), Kit.PILL))
	add_child(counter)
	var icon := GiftIcon.new()
	icon.position = Vector2(12, 12)
	icon.size = Vector2(58, 58)
	icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
	counter.add_child(icon)
	tally = text_label("0개", 32, CREAM)
	tally.position = Vector2(78, 6)
	tally.add_theme_color_override("font_outline_color", Kit.OUTLINE)
	tally.add_theme_constant_override("outline_size", 6)
	counter.add_child(tally)
	timer = text_label("", 76, GOLD, true)
	timer.position = Vector2(250, 8)
	timer.size = Vector2(220, 100)
	timer.add_theme_color_override("font_outline_color", Kit.OUTLINE)
	timer.add_theme_constant_override("outline_size", 12)
	add_child(timer)
	bonus_label = text_label("", 38, TIME_BLUE, true)
	bonus_label.position = Vector2(440, 26)
	bonus_label.size = Vector2(130, 56)
	bonus_label.add_theme_color_override("font_outline_color", Kit.OUTLINE)
	bonus_label.add_theme_constant_override("outline_size", 8)
	bonus_label.hide()
	add_child(bonus_label)
	pause_button = menu_button("", false)
	Kit.set_icon(pause_button, "pause", 36)
	pause_button.position = Vector2(602, 26)
	pause_button.size = Vector2(94, 84)
	pause_button.custom_minimum_size = Vector2(94, 84)
	pause_button.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	pause_button.add_theme_font_size_override("font_size", Fonts.step(36))
	pause_button.tooltip_text = "쉬기"
	pause_button.pressed.connect(pause_or_continue)
	add_child(pause_button)
	clock_track = Panel.new()
	clock_track.mouse_filter = Control.MOUSE_FILTER_IGNORE
	clock_track.position = Vector2(24, 122)
	clock_track.size = Vector2(672, 18)
	clock_track.add_theme_stylebox_override("panel", Kit.flat(Kit.VEIL, Kit.PILL))
	add_child(clock_track)
	clock_fill = Panel.new()
	clock_fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	clock_fill.position = Vector2(2, 2)
	clock_fill.size = Vector2(668, 14)
	clock_fill.add_theme_stylebox_override("panel", Kit.flat(GOLD, Kit.PILL))
	clock_track.add_child(clock_fill)
	combo_label = text_label("", 38, MUTED)
	combo_label.position = Vector2(30, 146)
	combo_label.size = Vector2(240, 56)
	combo_label.add_theme_color_override("font_outline_color", Kit.OUTLINE)
	combo_label.add_theme_constant_override("outline_size", 10)
	combo_label.hide()
	add_child(combo_label)
	hint = text_label("", 27, CREAM, true)
	# On the combo line under the bottom row; the hint leaves at the first hit, before any combo shows.
	hint.position = Vector2(30, 1055)
	hint.size = Vector2(660, 90)
	hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	hint.add_theme_color_override("font_outline_color", Kit.OUTLINE)
	hint.add_theme_constant_override("outline_size", 12)
	add_child(hint)

	veil = ColorRect.new()
	veil.color = Kit.VEIL
	veil.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(veil)
	panel = PanelContainer.new()
	# The wallet and growth rows arrive after the panel opens.
	panel.resized.connect(func(): panel.position.y = maxf(12.0,(1280.0-panel.size.y)*0.5))
	panel.position = Vector2(48, 395)
	panel.size = Vector2(624, 410)
	panel.custom_minimum_size.x = 624
	var panel_style := Kit.panel()
	panel_style.content_margin_left = 24.0
	panel_style.content_margin_right = 24.0
	panel_style.content_margin_top = 26.0
	panel_style.content_margin_bottom = 24.0
	panel.add_theme_stylebox_override("panel", panel_style)
	add_child(panel)
	var content := VBoxContainer.new()
	content.alignment = BoxContainer.ALIGNMENT_CENTER
	content.add_theme_constant_override("separation", 12)
	panel.add_child(content)
	popup_title = text_label("", 48, CREAM, true)
	content.add_child(popup_title)
	medal_label = MedalBadge.new()
	content.add_child(medal_label)
	summary = text_label("", 80, GOLD, true)
	summary.add_theme_color_override("font_outline_color", Kit.OUTLINE)
	summary.add_theme_constant_override("outline_size", 10)
	content.add_child(summary)
	stats_row = HBoxContainer.new()
	stats_row.add_theme_constant_override("separation", 8)
	content.add_child(stats_row)
	# Three tiles, each in its own color: boxes (gift red), combo (gold), extra time (rest blue).
	for tint in [Kit.ROSE, GOLD, TIME_BLUE]:
		var cell := PanelContainer.new()
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var cell_style := Kit.card(tint)
		cell_style.content_margin_top = 8.0
		cell_style.content_margin_bottom = 8.0
		cell.add_theme_stylebox_override("panel", cell_style)
		var stack := VBoxContainer.new()
		stack.add_theme_constant_override("separation", 0)
		cell.add_child(stack)
		var value := text_label("", 40, CREAM, true)
		stack.add_child(value)
		stack.add_child(text_label("", 20, tint, true))
		stat_values.append(value)
		stats_row.add_child(cell)
	detail = text_label("", 26, CREAM, true)
	detail.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	detail.custom_minimum_size.x = 576
	content.add_child(detail)
	goal_box = VBoxContainer.new()
	goal_box.add_theme_constant_override("separation", 6)
	content.add_child(goal_box)
	goal_label = text_label("", 28, GOLD, true)
	goal_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	goal_label.custom_minimum_size.x = 576
	goal_box.add_child(goal_label)
	goal_track = Panel.new()
	goal_track.custom_minimum_size = Vector2(576, 18)
	goal_track.add_theme_stylebox_override("panel", Kit.flat(Kit.INSET, Kit.PILL))
	goal_box.add_child(goal_track)
	goal_fill = Panel.new()
	goal_fill.position = Vector2(2, 2)
	goal_fill.size = Vector2(0, 14)
	goal_fill.add_theme_stylebox_override("panel", Kit.flat(GOLD, Kit.PILL))
	goal_track.add_child(goal_fill)
	hall_record = text_label("", 25, MUTED, true)
	content.add_child(hall_record)
	wallet_label = text_label("", 27, GOLD, true)
	wallet_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	wallet_label.custom_minimum_size.x = 576
	wallet_label.add_theme_stylebox_override("normal", Kit.inset())
	content.add_child(wallet_label)
	growth_bar = GrowthBar.new(576.0)
	growth_bar.leveled.connect(on_growth_leveled)
	content.add_child(growth_bar)
	primary = menu_button("", true)
	Kit.set_icon(primary, "replay", 34)
	primary.custom_minimum_size.y = 96
	primary.add_theme_font_size_override("font_size", Fonts.step(38))
	primary.pressed.connect(select_primary)
	content.add_child(primary)
	# One big way forward (다시 도전); the rest share a quiet row.
	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 8)
	content.add_child(actions)
	var back := quiet_button("게임 고르기", "games")
	back.pressed.connect(leave_to_picker)
	actions.add_child(back)
	# Punch gifts replenish the stock used to play delivery songs.
	world_button = quiet_button("모은 선물로 배달하기", "songs")
	world_button.pressed.connect(wallet.choose_destination)
	actions.add_child(world_button)
	gym_button = quiet_button("체육관 가기", "sparkle")
	gym_button.pressed.connect(wallet.open_gym)
	gym_button.hide()
	actions.add_child(gym_button)
	vibration_controls = HBoxContainer.new()
	vibration_controls.add_theme_constant_override("separation", 8)
	content.add_child(vibration_controls)
	vibration_switch = quiet_button("", "vibrate")
	vibration_switch.pressed.connect(toggle_vibration)
	vibration_controls.add_child(vibration_switch)
	vibration_test = quiet_button("진동 테스트", "vibrate")
	vibration_test.pressed.connect(try_vibration)
	vibration_controls.add_child(vibration_test)
	update_vibration_controls()

func text_label(value: String, px: int, ink: Color, centered := false) -> Label:
	var element := Label.new()
	element.text = value
	var size := Fonts.step(px)
	element.add_theme_font_size_override("font_size", size)
	element.add_theme_font_override("font", Fonts.face_for(size))
	element.add_theme_color_override("font_color", ink)
	element.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if centered:
		element.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	return element

func menu_button(value: String, main: bool) -> Button:
	var element := Button.new()
	element.action_mode = BaseButton.ACTION_MODE_BUTTON_RELEASE
	element.text = value
	element.custom_minimum_size = Vector2(0, 74)
	element.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	element.add_theme_font_size_override("font_size", Fonts.step(28))
	element.add_theme_font_override("font", Fonts.BOLD)
	Kit.style_button(element, Kit.BERRY if main else Kit.RAISED)
	return element

## A low, borderless button for secondary actions, so 다시 도전 is the only one that pops.
func quiet_button(value: String, icon_name := "") -> Button:
	var element := Button.new()
	element.action_mode = BaseButton.ACTION_MODE_BUTTON_RELEASE
	element.text = value
	element.custom_minimum_size = Vector2(0, 56)
	element.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	element.add_theme_font_size_override("font_size", Fonts.step(22))
	element.add_theme_font_override("font", Fonts.BOLD)
	Kit.style_quiet(element)
	if not icon_name.is_empty():
		Kit.set_icon(element, icon_name, 24)
	return element

func set_stats(cells: Array) -> void:
	for i in range(stat_values.size()):
		stat_values[i].text = cells[i][0]
		(stat_values[i].get_parent().get_child(1) as Label).text = cells[i][1]
