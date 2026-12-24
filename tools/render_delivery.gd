# 사용법: SHOT_DIR=/tmp/shots Godot --path . --resolution 720x1280 --script res://tools/render_delivery.gd
# 선물배달 홈·브리핑·선물 부족·결과 화면을 PNG로 저장해 화면을 눈으로 확인합니다.
extends SceneTree
var out := OS.get_environment("SHOT_DIR")

func _initialize() -> void:
	run.call_deferred()

func snap(name: String) -> void:
	for i in range(4):
		await process_frame
	root.get_viewport().get_texture().get_image().save_png(out.path_join(name + ".png"))

func run() -> void:
	var game = load("res://main.tscn").instantiate()
	game.wallet = preload("res://modes/shared/gift_wallet.gd").new("user://render-wallet-d.cfg")
	root.add_child(game)
	await snap("delivery-home")
	var speed: int = game.speed_preference
	game.set_speed_preference(150)
	game.set_home_page(1)
	await snap("delivery-home-fast")
	game.show_briefing("bells")
	await snap("delivery-briefing-fast")
	game.set_speed_preference(speed)
	game.show_briefing("jingle")
	await snap("delivery-briefing")
	game.show_briefing("rush")
	await snap("delivery-briefing-rush")
	game.wallet.summary = {"owned": 300000, "ready": 0, "dispatched": 0}
	game.show_briefing("carol")
	await snap("delivery-shortage")
	game.wallet.summary = {"owned": 5000000, "ready": 0, "dispatched": 0}
	game.request_start("carol")
	game.music.stop()
	# Hold the clock on the first note to look at the press, hold and release effects.
	var note = game.chart.notes[0]
	game.set_process(false)
	game.count_label.text = ""
	game.track.count_visible = false
	game.elapsed = note.start
	game.track.time = note.start
	game.press_pad(note.lane, 1)
	game.track.update_effects(0.05)
	game.track.queue_redraw()
	await snap("delivery-press")
	game.elapsed = (note.start + note.finish) * 0.5
	game.track.time = game.elapsed
	game.track.update_effects(0.3)
	game.track.queue_redraw()
	await snap("delivery-hold")
	game.elapsed = note.finish
	game.track.time = note.finish
	game.end_contact(1)
	game.track.call_out("8 콤보!", game.Track.GOLD)
	game.track.update_effects(0.12)
	game.track.queue_redraw()
	await snap("delivery-release")
	# Fever, the wave up the road and a miss on the other pad.
	game.song_progress.start_fever(note.id, note.finish)
	game.track.start_wave(game.Track.GOLD)
	game.track.call_out("피버!", game.Track.GOLD)
	game.track.flinch[1] = 0.2
	game.track.update_effects(0.12)
	game.track.queue_redraw()
	await snap("delivery-fever")
	game.set_score_mode(true)
	game.score.time = game.elapsed
	game.track.queue_redraw()
	game.score.queue_redraw()
	await snap("delivery-score")
	game.set_score_mode(false)
	game.set_process(true)
	for i in range(3):
		await process_frame
	game.complete_round()
	await snap("delivery-result")
	DirAccess.remove_absolute(ProjectSettings.globalize_path("user://render-wallet-d.cfg"))
	quit()
