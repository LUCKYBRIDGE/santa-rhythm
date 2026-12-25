# 사용법: SHOT_DIR=/tmp/shots Godot --path . --resolution 720x1280 --script res://tools/render_punch.gd
# 선물펀치 주요 장면(카운트다운·쉼표 상자·결과)을 PNG로 저장해 화면을 눈으로 확인합니다.
extends SceneTree
const Round = preload("res://modes/gift_punch/round.gd")
const Board = preload("res://modes/gift_punch/board.gd")
var out := OS.get_environment("SHOT_DIR")

func _initialize() -> void:
	run.call_deferred()

func snap(name: String) -> void:
	await process_frame
	await process_frame
	root.get_viewport().get_texture().get_image().save_png(out.path_join(name + ".png"))

func run() -> void:
	change_scene_to_file("res://modes/gift_punch/game.tscn")
	await scene_changed
	var game = current_scene
	game.wallet = preload("res://modes/shared/gift_wallet.gd").new("user://render-wallet.cfg")
	game.skip_ready()
	var data: Round = game.data
	# Jump into the busy middle: clear boxes until a rest box shows up.
	var t := 0
	var rest: Round.Gift = null
	while rest == null and t < 20000:
		t += 100
		data.advance(t)
		for gift in data.active.duplicate():
			if gift.rest:
				rest = gift
			else:
				for i in range(gift.required_hits):
					data.tap(gift, t)
	game.started_ms = Time.get_ticks_msec() - t
	game.board.arrival_at = -100000
	for gift in data.active:
		if not gift.rest and gift.required_hits > 1:
			data.tap(gift, t)
			game.board.strike(Board.CENTERS[gift.slot], gift, data.combo)
	game._process(0.016)
	await snap("punch-rest")
	if rest != null:
		for i in range(rest.required_hits):
			data.tap(rest, data.time_ms)
		game.board.strike(Board.CENTERS[rest.slot], rest, data.combo)
	for i in range(4):
		game._process(0.03)
		await process_frame
	await snap("punch-extend")
	for gift in data.active:
		if gift.hits < gift.required_hits - 1:
			data.tap(gift, data.time_ms)
			game.board.strike(Board.CENTERS[gift.slot] + Vector2(110, 0), gift, data.combo)
			game.shake.kick(Board.SANTA.direction_to(Board.CENTERS[gift.slot]), 3.0)
			game.board.now = data.time_ms + 25
			game.board.queue_redraw()
			game.set_process(false)
			await snap("punch-tip")
			game.set_process(true)
			break
	var box: Round.Gift = null
	for gift in data.active:
		if not gift.rest:
			box = gift
	if box != null:
		for i in range(box.required_hits - box.hits):
			data.tap(box, data.time_ms)
		game.board.strike(Board.CENTERS[box.slot], box, data.combo)
		for i in range(6):
			game._process(0.03)
			await process_frame
		await snap("punch-open")
	# A thief among the boxes, then frozen gloves, then the thief running off.
	var thief: Round.Gift = null
	while thief == null and t < 60000:
		t += 100
		data.advance(t)
		for gift in data.active.duplicate():
			if gift.thief:
				thief = gift
			elif gift.rest or data.active.size() > 3:
				for i in range(gift.required_hits - gift.hits):
					data.tap(gift, t)
	if thief != null:
		game.set_process(false)
		game.board.advance(t + 350)
		await snap("punch-thief")
		data.combo = 0
		var free := 0
		while data.active.any(func(gift): return gift.slot == free):
			free += 1
		data.miss(t + 360)
		game.board.mark_miss(Board.CENTERS[free], t + 360, true)
		game.board.advance(t + 480)
		await snap("punch-frozen")
		data.advance(thief.deadline_ms + 1)
		game.board.advance(data.time_ms + 330)
		await snap("punch-escape")
		game.set_process(true)
	game.started_ms = Time.get_ticks_msec() - data.duration_ms + 3200
	game._process(0.016)
	await snap("punch-final")
	game.started_ms = Time.get_ticks_msec() - data.duration_ms - 2000
	for i in range(80):
		game._process(0.03)
		await process_frame
		if game.state == game.State.RESULTS:
			break
	for i in range(30):
		await process_frame
	await snap("punch-result")
	DirAccess.remove_absolute(ProjectSettings.globalize_path("user://render-wallet.cfg"))
	quit()
