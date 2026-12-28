extends Control

signal delivery_arrived(details: Dictionary)

const Chart = preload("res://scripts/rhythm_chart.gd")
const Judge = preload("res://scripts/rhythm_judge.gd")
const Track = preload("res://scripts/track_view.gd")
const Village = preload("res://scripts/village.gd")
const Melody = preload("res://scripts/player_melody.gd")
const Score = preload("res://scripts/score_view.gd")
const Briefing = preload("res://scripts/briefing_view.gd")
const MedalBadge = preload("res://modes/shared/medal_badge.gd")
const ResultStars = preload("res://modes/shared/result_stars.gd")
const MetalTile = preload("res://modes/shared/metal_tile.gd")
const GrowthBar = preload("res://modes/shared/growth_bar.gd")
const Grades = preload("res://scripts/delivery_grade.gd")
const Progress = preload("res://scripts/song_progress.gd")
const Review = preload("res://scripts/round_review.gd")
const Records = preload("res://scripts/delivery_records.gd")
const DeliveryRoute = preload("res://scripts/delivery_route.gd")
const Feel = preload("res://modes/shared/feel.gd")
const Quality = preload("res://modes/shared/quality.gd")
const GiftWallet = preload("res://modes/shared/gift_wallet.gd")

const Fonts = preload("res://modes/shared/fonts.gd")
const UI_FONT = Fonts.UI
const SKY = preload("res://assets/art/winter-sky.webp")
const SKY_MOTION = preload("res://scripts/winter_sky.gdshader")
const SLEIGH = preload("res://assets/art/sleigh.webp")
## The sleigh team by 순록 체형 (planning/santa-gym-art.md): tier 2 is the original picture. `y` is the gift bag's height
## in the picture, where notes leave the sleigh.
const SLEIGHS := {
	1: {"art": preload("res://assets/art/sleigh-r1.webp"), "y": 0.918},
	2: {"art": SLEIGH, "y": 0.92},
	3: {"art": preload("res://assets/art/sleigh-r3.webp"), "y": 0.926},
	4: {"art": preload("res://assets/art/sleigh-r4.webp"), "y": 0.923},
	5: {"art": preload("res://assets/art/sleigh-r5.webp"), "y": 0.927},
	6: {"art": preload("res://assets/art/sleigh-r6.webp"), "y": 0.934},
	7: {"art": preload("res://assets/art/sleigh-r7.webp"), "y": 0.923},
	8: {"art": preload("res://assets/art/sleigh-r8.webp"), "y": 0.919},
}
const RESULT_ART = preload("res://assets/art/santa-delivery-result.webp")
const SLEIGH_MOTION = preload("res://scripts/sleigh.gdshader")
const VIEW := Vector2(720.0,1280.0)
const GAME_TITLE := "리듬 산타"
# 저사양 모드: the 3D village is drawn at this share of its size, and the sky's mood is a plain tint.
const LOW_VILLAGE_SCALE := 0.7
const WARM_SKY := Color(1.22, 1.17, 1.16)
const COLD_SKY := Color(0.56, 0.63, 0.75)
const MenuNavigation = preload("res://modes/menu_navigation.gd")
const Kit = preload("res://modes/shared/ui_kit.gd")
const Motion = preload("res://modes/shared/motion.gd")
const CREAM := Kit.INK
const MUTED := Kit.INK_SOFT
const GOLD := Kit.GOLD
const SETTINGS_PATH := "user://settings.cfg"
const BEAT_VIBRATION_MS := 28
const TOUCH_VIBRATION_MS := 60
const TEST_VIBRATION_MS := 160
const TOUCH_BUTTON_HEIGHT := 100.0
const EDGE_CONTACT := 4000000
const RESULT_GROUPS := [["최고", ["perfect"]], ["훌륭", ["great"]], ["보통", ["good", "okay"]], ["별로·놓침", ["bad", "miss"]]]
# Same full-volume window as player_melody.gd.
const EXACT_PRESS := 0.045
const RECORD_LABELS := {"accuracy": "정확도", "score": "점수", "delivered": "성공 음표", "combo": "콤보"}

const BeatReview = preload("res://modes/shared/beat_review.gd")
enum Run { MENU, PLAYING, PAUSED, COUNT_IN, COMPLETE, BRIEFING, REVIEW }
var quiz: BeatReview
var review_report := {}

var state: Run = Run.MENU
var chart: Chart
var judge: Judge
var village: Village
var world_window: SubViewportContainer
var space: SubViewport
var frame_watch := Quality.Watch.new()
var village_rests := false
var village_still := false
var track: Track
var score: Score
var score_visible := false
var score_layout := 0.0
var reduced_effects := false
var song_progress: Progress
var sky: TextureRect
var sky_material: ShaderMaterial
var visible_mood := 0.0
var santa: TextureRect
var result_art: TextureRect
var sleigh_bag := 0.92
var santa_material: ShaderMaterial
var music: AudioStreamPlayer
var backing_finished := false
var melody: Melody
var sounds: Array[AudioStreamPlayer] = []
var next_player := 0
var sfx: Dictionary = {}
var round_id := "practice"
var records := Records.new()
var active_section: Dictionary = {}
var section_offer: Dictionary = {}
var elapsed := -10.0
var soundtrack_offset := 0.0
var backing_from := 0.0
var backing_started := 0
var output_latency := 0.0
var timestamp := -10.0
var ambient := 0.0
var count_started := 0
var previous_count := 0
var count_from := 0.0
var delivered := 0
var queued: Array[Dictionary] = []
var cursor := 0
var pad_contacts: Dictionary = {}
var vibration_enabled := true
var haptics: Feel.Haptics
var shake := Feel.Shake.new()
var wallet: GiftWallet
var run_id := ""
var run_token := 0
var last_arrival_token := -1
var arrival_closed_callback: JavaScriptObject
var waiting_for_arrival := false
var run_error := ""
var shortage_song := ""
var wallet_line: Label
# The country this trip delivers to (web lobby picks it). Empty: songs fill the ready stock as before.
var destination: Dictionary = {}
var destination_button: Button
var briefing_cost: Label
var briefing_harmony := false
var result_wallet: Label
var result_run_id := ""
var result_world_button: Button
var result_gym_button: Button
var result_growth: GrowthBar
var briefing_growth: Label
# 곡에 싣는 양: the player's last choice (100·150·200) and the three chips on the briefing.
var load_preference := 200
var load_row: HBoxContainer
var load_buttons: Array[Button] = []
var last_haptic_beat := 0
var vibration_until := 0
var web_navigator: JavaScriptObject
var web_window: JavaScriptObject
# QA play (`?qa`): publish the song clock and notes to the page for tools/qa-play.js. Off for players.
var qa_window: JavaScriptObject
var web_touch_callback: JavaScriptObject
var menu: PanelContainer
var home_songs: Dictionary = {}
var home_tabs: Array[Button] = []
var home_grids: Array[GridContainer] = []
var page_buttons: Array[Button] = []
# -1 until a page is picked: the menu then opens on the page with the recommended song.
var home_page := -1
# 빠르기: the player's last choice for every song.
var speed_preference := 100
var speed_buttons: Array[Button] = []
var home_practice := false
var guide: PanelContainer
var guide_button: Button
var guide_close: Button
var briefing_panel: PanelContainer
var briefing_title: Label
var briefing_record: Label
var briefing_view: Briefing
var mode_buttons: Array[Button] = []
var mode_hint: Label
var briefing_song := "jingle"
var start_button: Button
var briefing_map_button: Button
var map_panel: PanelContainer
var route_view: DeliveryRoute
var map_start: Button
var map_song := ""
var intermission: PanelContainer
var result_stars: ResultStars
var grade_badge: MedalBadge
var intermission_title: Label
var intermission_body: Label
var intermission_grades: Label
var intermission_record: Label
var result_metrics: HBoxContainer
var metric_values: Array[MetalTile] = []
var timing_review: Label
var practice_hint: Label
var next_button: Button
var resume_button: Button
var replay_button: Button
var section_button: Button
var result_map_button: Button
var vibration_test_button: Button
var effects_button: Button
var menu_button: Button
var overlay: ColorRect
var title_label: Label
var count_label: Label
var pause_button: Button
var vibration_button: Button
var score_button: Button
var delivery_tally: Label

func _ready() -> void:
	Fonts.install()
	Quality.install()
	# A touch is judged and heard the moment it arrives. Held back until the next frame, the same finger would be later
	# on a slow phone than on a fast one.
	Input.use_accumulated_input = false
	get_window().title = GAME_TITLE
	var ui_theme := Theme.new()
	ui_theme.default_font = UI_FONT
	ui_theme.default_font_size = Fonts.BODY
	theme = ui_theme
	sky = TextureRect.new()
	sky.texture = SKY
	sky.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	sky.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	sky.mouse_filter = Control.MOUSE_FILTER_IGNORE
	sky.position = Vector2(-14,-18)
	sky.size = VIEW + Vector2(28,36)
	sky_material = ShaderMaterial.new()
	sky_material.shader = SKY_MOTION
	if not Quality.low:
		sky.material = sky_material
	add_child(sky)

	world_window = SubViewportContainer.new()
	world_window.mouse_filter = Control.MOUSE_FILTER_IGNORE
	world_window.stretch = true
	world_window.stretch_shrink = 1
	add_child(world_window)
	world_window.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	space = SubViewport.new()
	space.transparent_bg = true
	space.own_world_3d = true
	space.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	space.msaa_3d = Viewport.MSAA_DISABLED if Quality.low else Viewport.MSAA_2X
	if Quality.low:
		space.scaling_3d_scale = LOW_VILLAGE_SCALE
	world_window.add_child(space)
	village = Village.new()
	space.add_child(village)

	santa = TextureRect.new()
	santa.texture = SLEIGH
	santa.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	santa.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	santa.mouse_filter = Control.MOUSE_FILTER_IGNORE
	santa.size = Vector2(273,273)
	santa.pivot_offset = santa.size * 0.52
	santa.position = Vector2(223.5,116)
	santa_material = ShaderMaterial.new()
	santa_material.shader = SLEIGH_MOTION
	santa.material = santa_material
	add_child(santa)

	result_art = TextureRect.new()
	result_art.texture = RESULT_ART
	result_art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	result_art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	result_art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	result_art.position = Vector2(0.0, 92.0)
	result_art.size = Vector2(720.0, 480.0)
	result_art.pivot_offset = result_art.size * 0.5
	result_art.hide()
	add_child(result_art)

	track = Track.new()
	track.font = Fonts.BOLD
	track.village = village
	add_child(track)
	track.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	score = Score.new()
	score.position = Vector2(32, 193)
	score.size = Vector2(656, Score.ROW_HEIGHT * 2.0)
	add_child(score)
	score.hide()

	music = AudioStreamPlayer.new()
	music.finished.connect(func(): backing_finished = true)
	music.volume_db = -5.0
	add_child(music)
	melody = Melody.new()
	add_child(melody)
	for i in range(8):
		var player := AudioStreamPlayer.new()
		add_child(player)
		sounds.append(player)
	for name in ["tap", "release", "okay", "good", "great", "perfect", "snow", "count"]:
		sfx[name] = load("res://assets/audio/%s.ogg" % name)

	haptics = Feel.Haptics.new()
	if wallet == null:
		wallet = GiftWallet.new()
	if destination.is_empty():
		destination = wallet.destination()
	var settings := ConfigFile.new()
	if settings.load(SETTINGS_PATH) == OK:
		vibration_enabled = settings.get_value("accessibility", "vibration", true)
		score_visible = settings.get_value("accessibility", "score", false)
		reduced_effects = settings.get_value("accessibility", "reduced_effects", false)
		load_preference = int(settings.get_value("delivery", "load_percent", 200))
		var saved_speed := int(settings.get_value("delivery", "speed_percent", 100))
		speed_preference = saved_speed if SPEED_NAMES.has(saved_speed) else 100
	track.reduced_effects = reduced_effects
	shake.reduced = reduced_effects
	Motion.reduced = reduced_effects
	haptics.enabled = vibration_enabled
	if OS.has_feature("web"):
		if str(JavaScriptBridge.eval("typeof window.xmasShowDeliveryArrival")) == "function":
			var shell := JavaScriptBridge.get_interface("window")
			arrival_closed_callback = JavaScriptBridge.create_callback(close_delivery_arrival)
			delivery_arrived.connect(func(details: Dictionary):
				shell.xmasShowDeliveryArrival(JSON.stringify(details), arrival_closed_callback))
		if str(JavaScriptBridge.eval("window.xmasQa === true ? 'on' : 'off'")) == "on":
			qa_window = JavaScriptBridge.get_interface("window")
		if str(JavaScriptBridge.eval("typeof navigator.vibrate")) == "function":
			web_navigator = JavaScriptBridge.get_interface("navigator")
		if str(JavaScriptBridge.eval("typeof window.xmasSetSidePads")) == "function":
			web_window = JavaScriptBridge.get_interface("window")
			web_touch_callback = JavaScriptBridge.create_callback(side_touch)
			web_window.xmasSideTouch = web_touch_callback
	build_interface()
	load_round("practice")
	if wallet.resume_review(self,show_menu):
		state = Run.REVIEW
		pause_button.hide()
		score_button.hide()
		vibration_button.hide()
		title_label.hide()
		delivery_tally.hide()
	else:
		show_menu()

func build_interface() -> void:
	title_label = label(GAME_TITLE, 30, CREAM)
	title_label.position = Vector2(25,18)
	title_label.size = Vector2(300,46)
	title_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	add_child(title_label)

	delivery_tally = label("", 20, GOLD)
	delivery_tally.position = Vector2(26, 64)
	delivery_tally.size = Vector2(298, 30)
	add_child(delivery_tally)

	pause_button = button("", false)
	Kit.set_icon(pause_button, "pause", 36)
	pause_button.position = Vector2(612,3)
	pause_button.size = Vector2(102,TOUCH_BUTTON_HEIGHT)
	pause_button.add_theme_font_size_override("font_size", Fonts.step(30))
	pause_button.pressed.connect(pause_game)
	pause_button.tooltip_text = "일시정지"
	add_child(pause_button)

	vibration_button = button("", false)
	vibration_button.position = Vector2(462, 3)
	vibration_button.size = Vector2(142, TOUCH_BUTTON_HEIGHT)
	vibration_button.focus_mode = Control.FOCUS_NONE
	vibration_button.add_theme_font_size_override("font_size", Fonts.step(23))
	vibration_button.disabled = not haptics.supported() and OS.has_feature("web")
	vibration_button.text = "진동 미지원" if vibration_button.disabled else haptics.label()
	vibration_button.pressed.connect(toggle_vibration)
	add_child(vibration_button)

	score_button = button("", false)
	score_button.position = Vector2(342, 3)
	score_button.size = Vector2(112, TOUCH_BUTTON_HEIGHT)
	score_button.focus_mode = Control.FOCUS_NONE
	score_button.add_theme_font_size_override("font_size", Fonts.step(23))
	score_button.pressed.connect(toggle_score)
	add_child(score_button)

	count_label = label("", 84, CREAM, true)
	count_label.position = Vector2(141, Track.COUNT_CENTER - 64.0)
	count_label.size = Vector2(438,128)
	count_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	count_label.pivot_offset = count_label.size * 0.5
	count_label.add_theme_color_override("font_shadow_color", Kit.OUTLINE)
	count_label.add_theme_constant_override("shadow_offset_y", 4)
	add_child(count_label)

	overlay = ColorRect.new()
	overlay.color = Color(0.06,0.04,0.13,0.52)
	overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(overlay)
	overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	build_home()

	briefing_panel = panel(330, 0)
	var briefing_box := panel_body(briefing_panel)
	briefing_box.add_theme_constant_override("separation", 13)
	briefing_title = label("", 44, CREAM, true)
	briefing_box.add_child(briefing_title)
	briefing_record = label("", 24, GOLD, true)
	briefing_box.add_child(briefing_record)
	briefing_view = Briefing.new()
	briefing_box.add_child(briefing_view)
	var modes := HBoxContainer.new()
	modes.add_theme_constant_override("separation", 12)
	briefing_box.add_child(modes)
	for caption in ["떨어지는 음표", "악보로 연주"]:
		var use_score := not mode_buttons.is_empty()
		var mode := choice_button(caption, set_score_mode.bind(use_score))
		mode.custom_minimum_size.y = 64.0
		modes.add_child(mode)
		mode_buttons.append(mode)
	mode_hint = label("", 22, MUTED, true)
	briefing_box.add_child(mode_hint)
	update_mode_controls()
	briefing_cost = label("", 25, GOLD, true)
	briefing_cost.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	# The trip reads as a sleigh ticket: what goes on board and where it flies.
	var ticket := Kit.card(Kit.GOLD_DEEP)
	ticket.border_color = Kit.GOLD_DEEP
	ticket.border_width_left = 6
	ticket.content_margin_top = 10.0
	ticket.content_margin_bottom = 10.0
	ticket.content_margin_left = 14.0
	ticket.content_margin_right = 14.0
	briefing_cost.add_theme_stylebox_override("normal", ticket)
	briefing_box.add_child(briefing_cost)
	# How much of the stock rides on this song: × 1, × 1.5 or × 2 the notes (산타 체육관 10절).
	load_row = HBoxContainer.new()
	load_row.add_theme_constant_override("separation", 10)
	load_row.hide()
	briefing_box.add_child(load_row)
	for percent in GiftWallet.LOAD_PERCENT:
		var chip := choice_button("", set_load_preference.bind(percent))
		chip.custom_minimum_size.y = 64.0
		load_row.add_child(chip)
		load_buttons.append(chip)
	# 순록 growth line: what this song may reach at the chosen load (planning/santa-gym-fun.md 4절).
	briefing_growth = label("", 22, MUTED, true)
	briefing_growth.hide()
	briefing_box.add_child(briefing_growth)
	start_button = button("연주 시작", true)
	Kit.set_icon(start_button, "play", 34)
	start_button.custom_minimum_size.y = TOUCH_BUTTON_HEIGHT
	start_button.add_theme_font_size_override("font_size", Fonts.step(34))
	start_button.pressed.connect(on_start_pressed)
	briefing_box.add_child(start_button)
	var song_actions := HBoxContainer.new()
	song_actions.add_theme_constant_override("separation", 12)
	briefing_box.add_child(song_actions)
	# One way forward (연주 시작); the rest are quiet so the start button is the only thing that pops.
	song_actions.add_theme_constant_override("separation", 8)
	briefing_map_button = quiet_button("마디 골라 연습", "bars")
	briefing_map_button.pressed.connect(show_route_map)
	song_actions.add_child(briefing_map_button)
	var back := quiet_button("곡 고르기", "songs")
	back.pressed.connect(show_menu)
	song_actions.add_child(back)
	briefing_panel.hide()

	intermission = panel(498, 515)
	var dialog := panel_body(intermission)
	dialog.add_theme_constant_override("separation", 12)
	# The result opens with gold stars and the grade on a metal badge (gold 최고 · silver 훌륭 · bronze 보통 · snow 별로).
	result_stars = ResultStars.new()
	result_stars.hide()
	dialog.add_child(result_stars)
	grade_badge = MedalBadge.new()
	grade_badge.hide()
	dialog.add_child(grade_badge)
	intermission_title = label("",41,CREAM,true)
	dialog.add_child(intermission_title)
	intermission_body = label("",24,MUTED,true)
	intermission_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	dialog.add_child(intermission_body)
	result_metrics = HBoxContainer.new()
	result_metrics.add_theme_constant_override("separation", 8)
	dialog.add_child(result_metrics)
	# The result is four grade tiles, best to worst, cast in the badge metals: gold, silver, bronze, frost.
	var metals := [MedalBadge.GOLD, MedalBadge.SILVER, MedalBadge.BRONZE, MedalBadge.SNOW]
	for i in range(RESULT_GROUPS.size()):
		var tile := MetalTile.new(metals[i], RESULT_GROUPS[i][0], i * 0.25)
		result_metrics.add_child(tile)
		metric_values.append(tile)
	result_metrics.hide()
	intermission_record = label("", 22, GOLD, true)
	intermission_record.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	intermission_record.hide()
	dialog.add_child(intermission_record)
	intermission_grades = label("", 23, GOLD, true)
	intermission_grades.hide()
	dialog.add_child(intermission_grades)
	timing_review = label("", 24, CREAM, true)
	dialog.add_child(timing_review)
	timing_review.hide()
	practice_hint = label("", 24, CREAM, true)
	practice_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	dialog.add_child(practice_hint)
	practice_hint.hide()
	result_wallet = label("", 25, GOLD, true)
	result_wallet.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	result_wallet.add_theme_stylebox_override("normal", Kit.inset())
	result_wallet.hide()
	dialog.add_child(result_wallet)
	result_growth = GrowthBar.new(570.0)
	result_growth.leveled.connect(on_growth_leveled)
	result_growth.settled.connect(func(): if state == Run.COMPLETE: fit_intermission(525.0))
	dialog.add_child(result_growth)
	result_world_button = button("세계지도에서 선물 보내기", true)
	Kit.style_button(result_world_button, Kit.TEAL)
	Kit.set_icon(result_world_button, "globe")
	result_world_button.pressed.connect(func(): wallet.open_world(result_run_id))
	result_world_button.hide()
	dialog.add_child(result_world_button)
	resume_button = button("이어서 하기", true)
	Kit.set_icon(resume_button, "play")
	resume_button.pressed.connect(resume_game)
	dialog.add_child(resume_button)
	next_button = button("징글벨 연주",true)
	Kit.set_icon(next_button, "play")
	next_button.pressed.connect(func(): show_briefing("silent"))
	dialog.add_child(next_button)
	# One big way forward, then a quiet row for everything else (practice, settings, leaving).
	replay_button = button("다시 연주", true)
	Kit.set_icon(replay_button, "replay")
	replay_button.custom_minimum_size.y = 80.0
	replay_button.pressed.connect(retry_song)
	dialog.add_child(replay_button)
	var exit_actions := HBoxContainer.new()
	exit_actions.add_theme_constant_override("separation", 8)
	dialog.add_child(exit_actions)
	section_button = quiet_button("", "bars")
	section_button.pressed.connect(practice_offered_section)
	section_button.hide()
	exit_actions.add_child(section_button)
	effects_button = quiet_button("효과 줄이기 켬" if reduced_effects else "효과 줄이기", "sparkle")
	effects_button.pressed.connect(toggle_effects)
	effects_button.hide()
	exit_actions.add_child(effects_button)
	result_map_button = quiet_button("마디 골라 연습", "bars")
	result_map_button.pressed.connect(show_route_map)
	exit_actions.add_child(result_map_button)
	vibration_test_button = quiet_button("진동 테스트", "vibrate")
	vibration_test_button.pressed.connect(test_vibration)
	vibration_test_button.hide()
	exit_actions.add_child(vibration_test_button)
	menu_button = quiet_button("곡 고르기", "songs")
	menu_button.pressed.connect(show_menu)
	exit_actions.add_child(menu_button)
	result_gym_button = quiet_button("체육관 가기", "sparkle")
	result_gym_button.pressed.connect(func(): wallet.open_gym())
	result_gym_button.hide()
	exit_actions.add_child(result_gym_button)

	map_panel = panel(180, 0)
	var map_body := panel_body(map_panel)
	map_body.add_theme_constant_override("separation", 13)
	map_body.add_child(label("마디 골라 연습", 46, CREAM, true))
	route_view = DeliveryRoute.new()
	route_view.route_selected.connect(on_route_selected)
	map_body.add_child(route_view)
	map_start = button("연습 시작", true)
	map_start.custom_minimum_size.y = TOUCH_BUTTON_HEIGHT
	map_start.pressed.connect(practice_from_map)
	map_body.add_child(map_start)
	var map_back := button("뒤로", false)
	map_back.custom_minimum_size.y = 89.0
	map_back.pressed.connect(close_route_map)
	map_body.add_child(map_back)
	map_panel.hide()

func build_home() -> void:
	menu = panel(382.0, 0.0)
	menu.position.x = 30.0
	menu.size.x = 660.0
	menu.add_theme_stylebox_override("panel", Kit.panel())
	var home := panel_body(menu)
	home.add_theme_constant_override("separation", 12)
	var wordmark := HBoxContainer.new()
	wordmark.alignment = BoxContainer.ALIGNMENT_CENTER
	wordmark.add_theme_constant_override("separation", 22)
	home.add_child(wordmark)
	for caption in [String.chr(0x1D160), GAME_TITLE, String.chr(0x1D15F)]:
		if caption == GAME_TITLE:
			var title := label(caption, 66, CREAM, true)
			title.add_theme_constant_override("outline_size", 8)
			title.add_theme_color_override("font_outline_color", Kit.OUTLINE)
			title.add_theme_constant_override("shadow_offset_y", 4)
			title.add_theme_color_override("font_shadow_color", Kit.SHADOW)
			wordmark.add_child(title)
		else:
			var note := label(caption, 40, GOLD, true)
			note.add_theme_font_override("font", Track.MUSIC_FONT)
			note.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
			wordmark.add_child(note)
	wallet_line = label("", 24, GOLD, true)
	wallet_line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	wallet_line.add_theme_stylebox_override("normal", Kit.inset())
	home.add_child(wallet_line)
	destination_button = button("", false)
	Kit.set_icon(destination_button, "globe", 40)
	destination_button.custom_minimum_size.y = 84.0
	destination_button.add_theme_font_size_override("font_size", Fonts.step(26))
	Kit.style_button(destination_button, Kit.TEAL)
	destination_button.pressed.connect(func(): wallet.choose_destination())
	destination_button.visible = OS.has_feature("web")
	home.add_child(destination_button)
	var tabs := HBoxContainer.new()
	tabs.add_theme_constant_override("separation", 12)
	home.add_child(tabs)
	for caption in ["곡 연주", "마디 골라 연습"]:
		var practice := not home_tabs.is_empty()
		var tab := choice_button(caption, set_home_practice.bind(practice))
		tab.custom_minimum_size.y = 64.0
		tabs.add_child(tab)
		home_tabs.append(tab)
	# How fast every song plays. The cards below show the length, gifts and best result at this speed.
	var speeds := HBoxContainer.new()
	speeds.add_theme_constant_override("separation", 6)
	home.add_child(speeds)
	var speed_caption := label("빠르기", 24, GOLD)
	speed_caption.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	speed_caption.size_flags_vertical = Control.SIZE_FILL
	speeds.add_child(speed_caption)
	for percent in SPEED_NAMES:
		var chip := choice_button(SPEED_NAMES[percent], set_speed_preference.bind(percent))
		chip.custom_minimum_size.y = 64.0
		chip.add_theme_font_size_override("font_size", Fonts.step(24))
		speeds.add_child(chip)
		speed_buttons.append(chip)
	var pages := HBoxContainer.new()
	pages.add_theme_constant_override("separation", 12)
	home.add_child(pages)
	# Formal songs in two-column pages, easiest first, so the whole list fits one screen.
	for page in range(PAGE_NAMES.size()):
		var chip := choice_button(PAGE_NAMES[page], set_home_page.bind(page))
		chip.custom_minimum_size.y = 64.0
		chip.add_theme_font_size_override("font_size", Fonts.step(24))
		pages.add_child(chip)
		page_buttons.append(chip)
		var grid := GridContainer.new()
		grid.columns = 2
		grid.add_theme_constant_override("h_separation", 12)
		grid.add_theme_constant_override("v_separation", 12)
		home.add_child(grid)
		home_grids.append(grid)
		for which in HOME_SONGS.slice(page * SONGS_PER_PAGE, (page + 1) * SONGS_PER_PAGE):
			add_home_song(grid, which)
	# Secondary actions share one quiet row, so nothing there looks like the way into the game.
	var footer := HBoxContainer.new()
	footer.add_theme_constant_override("separation", 8)
	home.add_child(footer)
	var practice_button := quiet_button("첫 배달 연습", "house")
	practice_button.pressed.connect(open_home_song.bind("practice"))
	footer.add_child(practice_button)
	home_songs["practice"] = {"card": practice_button, "compact": true,
		"bars": Chart.load_song("res://assets/audio/practice.json").measure_count()}
	guide_button = quiet_button("연주하는 법", "help")
	guide_button.pressed.connect(show_guide)
	footer.add_child(guide_button)
	var mode_select_button := quiet_button("게임 고르기", "games")
	mode_select_button.pressed.connect(show_mode_select)
	footer.add_child(mode_select_button)

	guide = panel(362.0, 0.0)
	var instructions := panel_body(guide)
	instructions.add_theme_constant_override("separation", 15)
	instructions.add_child(label("연주하는 법", 45, CREAM, true))
	for step in [
		["누르기", "음표 앞쪽이 금빛 선에 닿으면 눌러요."],
		["떼기", "음표 끝이 금빛 선에 닿으면 손을 떼요."],
		["쉬기", "쉼표가 지나가는 동안 손을 떼요."],
	]:
		instructions.add_child(label(step[0], 28, GOLD))
		instructions.add_child(label(step[1], 25, CREAM))
	instructions.add_child(label("두 음표가 나란히 오면 둘 다 함께 눌러요.", 25, CREAM))
	instructions.add_child(label("악보로 연주할 땐 편한 쪽 버튼을 눌러요.", 23, MUTED))
	instructions.add_child(label("키보드   A · S  /  ← · →  /  Ctrl · Space", 22, MUTED, true))
	guide_close = button("곡 고르기", true)
	guide_close.custom_minimum_size.y = TOUCH_BUTTON_HEIGHT
	guide_close.pressed.connect(close_guide)
	instructions.add_child(guide_close)
	guide.hide()

# Formal songs from easiest to hardest. Difficulty and multiplier live in GiftWallet.SONG_LEVELS.
const HOME_SONGS := ["silent", "saint", "carol", "noel", "joy", "wish", "jingle", "godrest", "angels", "ode", "rush", "bells"]
# The list shows one page of songs at a time, so six cards still fit one screen.
const SONGS_PER_PAGE := 6
const PAGE_NAMES := ["쉬운 곡 ★1~3", "어려운 곡 ★3~5"]
# 빠르기, as a percent of each song's own tempo. Faster songs use proportionally less stock.
const SPEED_NAMES := {100: "보통", 125: "1.25배", 150: "1.5배", 175: "1.75배", 200: "2배", 250: "2.5배", 300: "3배"}
const HANDS_RED := Kit.WARN

static func song_length(seconds: float) -> String:
	var total := roundi(seconds)
	return "%d초" % total if total < 60 else ("%d분 %d초" % [total / 60, total % 60] if total % 60 else "%d분" % (total / 60))

static func level_stars(song: String) -> String:
	var level := GiftWallet.level_of(song)
	return "★".repeat(level) + "☆".repeat(5 - level)

# A song is a stage card: name, five-star difficulty with its gift multiplier, then length and best result.
func add_home_song(grid: GridContainer, which: String) -> void:
	var song: Chart = Chart.load_song("res://assets/audio/%s.json" % which)
	var card := button("", false)
	card.custom_minimum_size.y = 124.0
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	card.clip_contents = true
	card.pressed.connect(open_home_song.bind(which))
	grid.add_child(card)
	var name_label := label(song.title, 28, CREAM)
	name_label.position = Vector2(18, 8)
	name_label.add_theme_color_override("font_outline_color", Kit.OUTLINE)
	name_label.add_theme_constant_override("outline_size", 6)
	card.add_child(name_label)
	var sub := label("", 20, GOLD)
	sub.position = Vector2(19, 48)
	card.add_child(sub)
	var detail := label("", 19, CREAM)
	detail.position = Vector2(19, 76)
	card.add_child(detail)
	# Best result on the right: the grade's stars and percent in the grade's color, or "첫 도전!".
	var best := label("", 20, CREAM)
	best.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	best.set_anchors_preset(Control.PRESET_TOP_WIDE)
	best.offset_left = 19.0
	best.offset_right = -16.0
	best.offset_top = 75.0
	card.add_child(best)
	# A thin bar along the bottom fills to the best accuracy, so progress shows across the whole list.
	var track_bar := ColorRect.new()
	track_bar.color = Kit.INSET
	track_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	track_bar.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	track_bar.offset_left = 18.0
	track_bar.offset_right = -18.0
	track_bar.offset_top = -20.0
	track_bar.offset_bottom = -14.0
	card.add_child(track_bar)
	var fill := ColorRect.new()
	fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	fill.set_anchors_preset(Control.PRESET_LEFT_WIDE)
	track_bar.add_child(fill)
	home_songs[which] = {"card": card, "sub": sub, "detail": detail, "best": best, "fill": fill,
		"seconds": song.duration_seconds, "bars": song.measure_count(), "compact": false}

func open_home_song(which: String) -> void:
	if home_practice:
		open_route_map(which)
	else:
		show_briefing(which)

func set_home_practice(practice: bool) -> Button:
	home_practice = practice
	home_tabs[0].set_pressed_no_signal(not practice)
	home_tabs[1].set_pressed_no_signal(practice)
	for i in range(speed_buttons.size()):
		speed_buttons[i].set_pressed_no_signal(SPEED_NAMES.keys()[i] == speed_preference)
	destination_button.visible = OS.has_feature("web") and not practice
	# Featured: the easiest song not yet cleared once; the one red card on the screen.
	# Cleared means a best of at least "보통이에요" (60%), so a run where nothing landed doesn't skip a song.
	var cleared := func(song: String) -> bool: return float(records.best_for(record_key(song)).get("accuracy", 0.0)) >= 60.0
	var featured: String = HOME_SONGS[HOME_SONGS.size() - 1]
	for song in HOME_SONGS:
		if not cleared.call(song):
			featured = song
			break
	show_home_page(home_page if home_page >= 0 else HOME_SONGS.find(featured) / SONGS_PER_PAGE)
	for song in home_songs:
		var entry: Dictionary = home_songs[song]
		if entry["compact"]:
			continue
		style_button(entry["card"], song == featured, 18.0)
		entry["sub"].text = "%s  %s" % [level_stars(song), GiftWallet.multiplier_text(song, speed_preference)]
		var detail: Label = entry["detail"]
		var best := records.best_for(record_key(song))
		var accuracy := float(best.get("accuracy", 0.0))
		var grade := Grades.for_accuracy(accuracy)
		var accent: Color = Grades.FEEDBACK[grade]["accent"]
		var best_label: Label = entry["best"]
		var stars: int = {"perfect": 3, "great": 2, "good": 1, "okay": 1}.get(grade, 0)
		best_label.text = ("추천!" if song == featured else "첫 도전!") if best.is_empty() else "%s %d%%" % ["★".repeat(stars) + "☆".repeat(3 - stars), floori(accuracy)]
		var fresh_ink := CREAM if song == featured else Kit.PINE
		best_label.add_theme_color_override("font_color", fresh_ink if best.is_empty() else accent)
		var fill: ColorRect = entry["fill"]
		fill.color = accent
		fill.anchor_right = clampf(accuracy / 100.0, 0.0, 1.0)
		fill.offset_right = 0.0
		detail.text = "%d마디" % entry["bars"] if practice else song_length(entry["seconds"] * 100.0 / speed_preference)
		detail.add_theme_color_override("font_color", MUTED)
		var missing := missing_gifts(song)
		# Short of gifts: that line takes the whole row, so the best result steps aside.
		best_label.visible = practice or missing <= 0
		if not practice and missing > 0:
			detail.text = "선물 %s개 부족" % GiftWallet.short(missing)
			detail.add_theme_color_override("font_color", HANDS_RED)
	# The featured card gently swells so the eye finds where the game starts.
	for song in home_songs:
		Motion.breathe(home_songs[song]["card"], song == featured and not practice)
	# On the other page the recommended card is out of sight, so the first card there takes the focus.
	return home_songs[featured]["card"] if home_songs[featured]["card"].is_visible_in_tree() \
		else home_songs[HOME_SONGS[shown_page() * SONGS_PER_PAGE]]["card"]

func shown_page() -> int:
	return maxi(0, home_grids.find_custom(func(grid: GridContainer) -> bool: return grid.visible))

func show_home_page(page: int) -> void:
	for i in range(home_grids.size()):
		home_grids[i].visible = i == page
		page_buttons[i].set_pressed_no_signal(i == page)

func set_home_page(page: int) -> void:
	home_page = page
	show_home_page(page)

func set_speed_preference(percent: int) -> void:
	speed_preference = percent
	home_page = shown_page()  # a new speed changes the recommended song, not the page being read
	var settings := ConfigFile.new()
	settings.load(SETTINGS_PATH)
	settings.set_value("delivery", "speed_percent", percent)
	settings.save(SETTINGS_PATH)
	haptics.play("tick")
	set_home_practice(home_practice)

## The first practice always keeps its own tempo.
func speed_for(which: String) -> int:
	return speed_preference if GiftWallet.is_formal(which) else 100

func load_chart(which: String) -> Chart:
	return Chart.load_song("res://assets/audio/%s.json" % which, speed_for(which) / 100.0)

## Each speed keeps its own best results. A song's own tempo keeps the plain name older records use.
func record_key(which: String) -> String:
	var speed := speed_for(which)
	return which if speed == 100 else "%s@%d" % [which, speed]

func show_guide() -> void:
	menu.hide()
	reveal(guide)
	overlay.color.a = 0.50
	overlay.show()
	guide_close.grab_focus()

func close_guide() -> void:
	guide.hide()
	overlay.hide()
	reveal(menu)
	guide_button.grab_focus()

func load_round(which: String) -> void:
	round_id = which
	chart = load_chart(which)
	if not active_section.is_empty():
		chart = chart.excerpt(active_section["from"], active_section["until"])
	melody.sample = load(chart.melody_sample) if not chart.melody_sample.is_empty() else preload("res://assets/audio/jingle-tone.ogg")
	melody.speed = chart.speed
	judge = Judge.new(chart)
	judge.resolved.connect(on_resolved)
	judge.hold_interrupted.connect(func(note: Chart.Entry): melody.release(note.lane, note.id))
	song_progress = Progress.new(chart)
	track.chart = chart
	track.judge = judge
	track.song_progress = song_progress
	score.chart = chart
	score.judge = judge
	village.configure(chart)

func show_briefing(which: String) -> void:
	stop_audio()
	briefing_song = which
	var song := load_chart(which)
	briefing_title.text = song.title
	var best := records.best_for(record_key(which))
	# One line under the title: how hard, how many gifts per note, and the best so far.
	var level := "%s  %s" % [level_stars(which), GiftWallet.multiplier_text(which, speed_for(which))] if GiftWallet.is_formal(which) else "첫 배달 연습"
	if speed_for(which) != 100:
		level += "  ·  " + str(SPEED_NAMES[speed_for(which)])
	briefing_record.text = level + "  ·  " + ("첫 도전!" if best.is_empty() else "최고기록 %d%%" % floori(float(best.get("accuracy", 0.0))))
	Motion.breathe(start_button)
	briefing_record.show()
	briefing_view.configure(song)
	briefing_harmony = song.has_harmony
	village.prepare(song)
	update_briefing_cost()
	map_panel.hide()
	reveal(briefing_panel)
	fit_briefing()
	menu.hide()
	guide.hide()
	intermission.hide()
	result_art.hide()
	title_label.hide()
	delivery_tally.hide()
	pause_button.hide()
	score_button.hide()
	vibration_button.hide()
	count_label.hide()
	score.hide()
	overlay.color.a = 0.52
	overlay.show()
	track.gameplay = false
	track.clear_effects()
	state = Run.BRIEFING
	start_button.grab_focus()

func start_round(which: String, section: Dictionary = {}) -> void:
	stop_audio()
	active_section = section.duplicate()
	section_offer.clear()
	load_round(which)
	visible_mood = 0.0
	backing_finished = false
	music.stream = load(chart.song_audio)
	music.pitch_scale = chart.speed
	track.clear_effects()
	queued.clear()
	cursor = 0
	delivered = 0
	elapsed = -chart.intro_seconds
	track.time = elapsed
	timestamp = elapsed
	frame_watch.start()
	last_haptic_beat = -roundi(chart.intro_seconds / chart.beat_seconds) - 1
	soundtrack_offset = chart.backing_at
	output_latency = backing_latency()
	count_from = 0.0
	title_label.text = chart.title
	if qa_window != null:
		qa_window.xmasQaNotes = JSON.stringify(chart.notes.map(func(note): return [note.start, note.finish, note.lane]))
	update_tally()
	if not active_section.is_empty():
		start_count_in(0.0)
		return
	show_play()
	state = Run.PLAYING
	play_backing(0.0)

func show_route_map() -> void:
	if state != Run.BRIEFING and state != Run.COMPLETE:
		return
	var from_result := state == Run.COMPLETE
	open_route_map(round_id if from_result else briefing_song, section_offer if from_result else {})

func open_route_map(which: String, preferred: Dictionary = {}) -> void:
	map_song = which
	var song := load_chart(which)
	route_view.configure(song, records.measure_bests(record_key(map_song)), preferred)
	menu.hide()
	briefing_panel.hide()
	intermission.hide()
	result_art.hide()
	overlay.color.a = 0.56
	reveal(map_panel)
	map_panel.size = Vector2(626.0, 0.0)
	map_panel.position.y = maxf(135.0, (VIEW.y - map_panel.size.y) * 0.52)
	route_view.focus_selection()

func on_route_selected(section: Dictionary) -> void:
	map_start.disabled = section.is_empty()
	map_start.text = "연습 시작" if section.is_empty() else Review.section_name(section) + " 연습"

func close_route_map() -> void:
	map_panel.hide()
	if state == Run.COMPLETE:
		result_art.show()
		reveal(intermission)
		overlay.color.a = 0.14
		result_map_button.grab_focus()
	elif state == Run.BRIEFING:
		reveal(briefing_panel)
		overlay.color.a = 0.52
		briefing_map_button.grab_focus()
	elif state == Run.MENU:
		reveal(menu)
		overlay.hide()
		home_songs[map_song]["card"].grab_focus()

func practice_from_map() -> void:
	if map_panel.visible and not route_view.selection.is_empty():
		request_start(map_song, route_view.selection)

func show_menu() -> void:
	stop_audio()
	abandon_run()
	refresh_wallet()
	state = Run.MENU
	overlay.hide()
	reveal(menu)
	guide.hide()
	briefing_panel.hide()
	map_panel.hide()
	intermission.hide()
	result_art.hide()
	title_label.hide()
	delivery_tally.hide()
	pause_button.hide()
	score_button.hide()
	vibration_button.hide()
	count_label.hide()
	track.gameplay = false
	score.hide()
	track.clear_effects()
	village.reset_lights({})
	set_home_practice(false).grab_focus()
	fit_menu()

func show_mode_select() -> void:
	stop_audio()
	abandon_run()
	if web_window:
		web_window.xmasSideTouch = null
	MenuNavigation.show_picker(get_tree())

## Shows a panel with the shared enter motion.
func reveal(element: Control) -> void:
	element.show()
	Motion.enter(element)

func show_play() -> void:
	Motion.breathe(start_button, false)
	overlay.hide()
	menu.hide()
	guide.hide()
	briefing_panel.hide()
	map_panel.hide()
	intermission.hide()
	result_art.hide()
	title_label.show()
	delivery_tally.show()
	pause_button.show()
	score_button.show()
	vibration_button.show()
	count_label.show()
	track.gameplay = true
	update_score_layout()
	show_side_pads(true)

func pause_game() -> void:
	if state != Run.PLAYING and state != Run.COUNT_IN:
		return

	if state == Run.PLAYING:
		count_from = restart_point(maxf(elapsed, 0.0))
	state = Run.PAUSED
	stop_audio()
	menu.hide()
	overlay.color.a = 0.52
	overlay.show()
	reveal(intermission)
	pause_button.hide()
	count_label.hide()
	# Pausing mid count-in must not leave an empty count ring (which also hides the notes) behind the menu.
	track.count_visible = false
	score.hide()
	intermission_title.text = "잠시 쉬어요"
	intermission_title.add_theme_color_override("font_color", CREAM)
	intermission_title.add_theme_font_size_override("font_size", Fonts.step(41))
	intermission_title.show()
	result_stars.hide()
	grade_badge.hide()
	intermission_body.text = "한 마디를 센 뒤 멈춘 마디부터 다시 연주해요."
	intermission_record.hide()
	intermission_grades.hide()
	result_metrics.hide()
	timing_review.hide()
	practice_hint.hide()
	result_wallet.hide()
	result_growth.hide()
	result_world_button.hide()
	result_gym_button.hide()
	result_map_button.hide()
	vibration_test_button.show()
	effects_button.show()
	resume_button.show()
	next_button.hide()
	section_button.hide()
	replay_button.text = "처음부터" if active_section.is_empty() else "구간 처음부터"
	style_button(replay_button, false)
	replay_button.show()
	fit_intermission(498.0)
	resume_button.grab_focus()

func restart_point(at: float) -> float:
	var measure := chart.measure_seconds()
	var from := floorf(minf(at, chart.duration_seconds - 0.0001) / measure) * measure
	for note in chart.notes:
		if note.start >= from:
			break
		var release_at := minf(note.silence_at, maxf(note.finish, note.start + note.late_press_window + note.rescue_hold()))
		var deadline := note.release_deadline(release_at)
		if note.finish > from + 0.0001 or (not judge.results.has(note.id) and deadline >= from):
			return floorf(note.start / measure) * measure
	return from

func resume_game() -> void:
	if state != Run.PAUSED:
		return
	judge.rewind(count_from)
	track.clear_effects()
	queued.clear()
	cursor = 0
	while cursor < chart.notes.size() and chart.notes[cursor].start < count_from - 0.000001:
		cursor += 1
	village.reset_lights(judge.results)
	song_progress = Progress.new(chart)
	song_progress.update(judge.results)
	track.song_progress = song_progress
	delivered = 0
	for result in judge.results.values():
		if Grades.delivered(result["grade"]):
			delivered += 1
	update_tally()
	start_count_in(count_from)

func start_count_in(at: float) -> void:
	count_from = at
	elapsed = at
	timestamp = at
	track.time = at
	output_latency = backing_latency()
	count_started = Time.get_ticks_usec()
	previous_count = 0
	last_haptic_beat = roundi(at / chart.beat_seconds) - 1
	state = Run.COUNT_IN
	show_count(chart.beats_per_measure, 0.0)
	show_play()

func practice_offered_section() -> void:
	if state == Run.COMPLETE and not section_offer.is_empty():
		request_start(round_id, section_offer)

func retry_song() -> void:
	request_start(round_id, active_section if state == Run.PAUSED else {})

func complete_round() -> void:
	if state == Run.REVIEW or state == Run.COMPLETE:
		return
	state = Run.REVIEW
	frame_watch.report()
	clear_controls()
	show_side_pads(false)
	melody.stop()
	music.stop()
	count_label.hide()
	pause_button.hide()
	score_button.hide()
	vibration_button.hide()
	title_label.hide()
	delivery_tally.hide()
	score.hide()
	track.gameplay = false
	var weak := []
	var all := []
	for note in chart.notes:
		if BeatReview.NAMES.has(note.ticks):
			all.append(note.ticks)
			if float(judge.results[note.id]["accuracy"]) < 80.0:
				weak.append(note.ticks)
	var preferred: int = weak.pick_random() if not weak.is_empty() else (all.pick_random() if not all.is_empty() else 2)
	var missed_rests := judge.pressed_rests.values().filter(func(v):return BeatReview.NAMES.has(v))
	if not missed_rests.is_empty():
		preferred = -int(missed_rests.pick_random())
	elif weak.is_empty() and randf() < 0.5:
		preferred = -preferred
	quiz = BeatReview.new()
	add_child(quiz)
	quiz.completed.connect(finish_review, CONNECT_ONE_SHOT)
	var values := final_accuracy()
	var claim := {"runId":run_id,"bundles":values.filter(func(v):return v >= 600).size(),"areaId":str(destination.get("areaId","")),
		"grade":Grades.for_accuracy(judge.song_accuracy()),"noteAccuracy":values}
	quiz.begin(floori(judge.song_accuracy()),preferred,{},claim)

func finish_review(report: Dictionary) -> void:
	if state != Run.REVIEW:
		return
	review_report = report
	quiz = null
	state = Run.COMPLETE
	song_progress.score = BeatReview.amount(song_progress.score,floori(judge.song_accuracy()),BeatReview.bonus(report.answers))
	overlay.color.a = 0.14
	overlay.show()
	reveal(intermission)
	var accuracy := judge.song_accuracy()
	var measure_scores := Review.measure_accuracy(chart, judge.results)
	var grade := Grades.for_accuracy(accuracy)
	var summary: Dictionary = Grades.FEEDBACK[grade]
	track.result_rank = summary["rank"]
	track.result_started = ambient
	var is_excerpt := not active_section.is_empty()
	# The headline is the grade itself, with up to three stars, in the grade's color.
	var star_count: int = {4: 3, 3: 2, 2: 1, 1: 1}.get(track.result_rank, 0)
	result_stars.show_stars(star_count, reduced_effects)
	var metal: int = {"perfect": MedalBadge.GOLD, "great": MedalBadge.SILVER, "good": MedalBadge.BRONZE,
		"okay": MedalBadge.BRONZE}.get(grade, MedalBadge.SNOW)
	grade_badge.show_medal(metal, summary["label"], reduced_effects)
	if not reduced_effects:
		grade_badge.pivot_offset = MedalBadge.SIZE * 0.5
		grade_badge.scale = Vector2.ONE * 1.35
		create_tween().tween_property(grade_badge, "scale", Vector2.ONE, 0.4).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	# The title line is only for a practice section; a full song is named in the line under the badge.
	intermission_title.text = Review.section_name(active_section) + " 연습" if is_excerpt else ""
	intermission_title.add_theme_font_size_override("font_size", Fonts.step(30))
	intermission_title.add_theme_color_override("font_color", CREAM)
	intermission_title.visible = is_excerpt
	if is_excerpt:
		var map_report := records.record_measures(record_key(round_id), measure_scores)
		var reward := map_reward_line(map_report)
		intermission_record.text = reward
		if active_section.has("baseline"):
			var baseline: float = active_section["baseline"]
			intermission_record.text = "마디 정확도 %.1f%% → %.1f%%" % [baseline, accuracy]
			if not reward.is_empty():
				intermission_record.text += "\n" + reward
		section_offer = active_section.duplicate()
		section_offer["baseline"] = accuracy
	else:
		section_offer = Review.suggested_section(chart, judge.results)
		intermission_record.text = record_full_round(accuracy, measure_scores)
		intermission_record.text = "%d점  ·  " % song_progress.score + intermission_record.text
	intermission_record.visible = not intermission_record.text.is_empty()
	# Keep the result to what a player reads at a glance: grade, four grade counts, one goal, gifts.
	result_map_button.visible = is_excerpt
	vibration_test_button.hide()
	effects_button.hide()
	var played: String = chart.title if speed_for(round_id) == 100 else "%s  ·  %s" % [chart.title, SPEED_NAMES[speed_for(round_id)]]
	intermission_body.text = "%s  ·  정확도 %d%%" % [played, floori(accuracy)]
	var counts := grade_counts()
	for i in range(metric_values.size()):
		var tile: MetalTile = metric_values[i]
		tile.restart(reduced_effects)
		Motion.count(tile, func(value: float): tile.text = str(roundi(value)), counts[i], 0.6, 0.15 + i * 0.08)
	result_metrics.show()
	timing_review.hide()
	practice_hint.text = next_goal_line(accuracy) + "  ·  복습 +%d%%" % BeatReview.bonus(report.answers)
	practice_hint.show()
	result_art.show()
	var tint := Color.WHITE.lerp(Color("#a3abc4"), maxf(0.0, (2.0 - track.result_rank) * 0.36))
	result_art.modulate = Color(tint, 0.0)
	result_art.scale = Vector2.ONE if reduced_effects else Vector2.ONE * 1.06
	var reveal := create_tween().set_parallel(true)
	reveal.tween_property(result_art, "modulate:a", 1.0, 0.34)
	if not reduced_effects:
		reveal.tween_property(result_art, "scale", Vector2.ONE, 0.85).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	if track.result_rank >= 1:
		play_effect(summary["sound"], -7.0)
	intermission_grades.hide()
	resume_button.hide()
	next_button.visible = round_id == "practice" and not is_excerpt
	section_button.visible = not section_offer.is_empty()
	section_button.text = ("이 구간 다시 연습" if is_excerpt else Review.section_name(section_offer) + " 연습") if section_button.visible else ""
	replay_button.text = "곡 전체 연주" if is_excerpt else "다시 연주"
	# After the practice song, its next song is the way forward; otherwise replay is.
	style_button(replay_button, not next_button.visible)
	replay_button.show()
	waiting_for_arrival = arrival_closed_callback != null and not destination.is_empty() \
		and not is_excerpt and GiftWallet.is_formal(round_id) and not run_id.is_empty()
	if waiting_for_arrival:
		intermission.hide()
		result_art.hide()
	else:
		focus_song_result()
	settle_round(is_excerpt)

func close_delivery_arrival(_args: Array) -> void:
	if not waiting_for_arrival or state != Run.COMPLETE:
		return
	waiting_for_arrival = false
	result_art.show()
	reveal(intermission)
	focus_song_result()

func focus_song_result() -> void:
	fit_intermission(525.0)
	# Focus follows the one main action, so Enter does what the red button says.
	if next_button.visible:
		next_button.grab_focus()
	else:
		replay_button.grab_focus()

func fit_intermission(top: float) -> void:
	var layout_state := state
	await get_tree().process_frame
	if state != layout_state or not intermission.visible:
		return
	# Keep the width stable as wrapped labels recompute their minimum height.
	intermission.size = Vector2(626.0, 0.0)
	intermission.position.y = maxf(28.0, minf(top, VIEW.y - intermission.size.y - 28.0))

func record_full_round(accuracy: float, measure_scores: Dictionary) -> String:
	# A run with no note played is not a finished performance: keep "첫 도전!" and the old best.
	if accuracy <= 0.0:
		var best: Dictionary = records.best_for(record_key(round_id))
		return (record_line(best) + "\n" if not best.is_empty() else "") + "한 음도 못 쳐서 기록은 남기지 않았어요."
	var report := records.record(record_key(round_id), {"accuracy": accuracy, "score": song_progress.score,
		"delivered": delivered, "combo": song_progress.best_combo}, measure_scores)
	if not report["saved"]:
		return "기기에 기록을 저장하지 못했어요."
	var best_accuracy := float(report["best"].get("accuracy", accuracy))
	if report["last"].is_empty():
		return "첫 기록 %d%%!" % floori(accuracy)
	if "accuracy" in report["improved"]:
		return "신기록!  최고 %d%%" % floori(best_accuracy)
	return "최고 기록 %d%%" % floori(best_accuracy)

func map_reward_line(report: Dictionary) -> String:
	if not report["saved"]:
		return "기기에 기록을 저장하지 못했어요."
	var rewards: PackedStringArray = []
	if report["lights"] > 0:
		rewards.append("새 불빛 %d" % report["lights"])
	if report["stars"] > 0:
		rewards.append("새 별 %d" % report["stars"])
	return "  ·  ".join(rewards)

func record_line(best: Dictionary) -> String:
	return "최고기록  %.1f%% · %d점 · 성공 음표 %d개 · %d콤보" % [
		best.get("accuracy", 0.0), best.get("score", 0), best.get("delivered", 0), best.get("combo", 0)]

func grade_counts() -> Array[int]:
	var counts: Array[int] = [0, 0, 0, 0]
	for result in judge.results.values():
		for i in range(RESULT_GROUPS.size()):
			if str(result["grade"]) in RESULT_GROUPS[i][1]:
				counts[i] += 1
	# Notes never reached still count in the last group.
	counts[3] += maxi(0, chart.notes.size() - judge.results.size())
	return counts

# One goal to chase on the next try: the next grade up and how far it is.
func next_goal_line(accuracy: float) -> String:
	for goal in [[60.0, "보통"], [90.0, "훌륭"], [95.0, "최고"]]:
		if accuracy < goal[0]:
			return "다음 목표  %s · 정확도 %d%%" % [goal[1], int(goal[0])]
	if GiftWallet.is_formal(round_id) and speed_preference < 150:
		return "최고예요! 더 빠르게도 도전해 봐요"
	return "최고예요! 더 어려운 곡에도 도전해 봐요"

func update_tally() -> void:
	delivery_tally.text = "성공 음표 %d/%d" % [delivered, chart.notes.size()]
	if not active_section.is_empty():
		delivery_tally.text = Review.section_name(active_section) + " 연습 · " + delivery_tally.text

func hint_for_next_round(section: Dictionary = {}) -> String:
	var issue := Review.main_issue(chart, judge.results, section)
	if issue.is_empty():
		return "음표의 길이를 잘 맞췄어요." if judge.song_accuracy() >= 95.0 else "V 표시로 음표 길이를 맞춰봐요."
	var note: Chart.Entry = chart.entries[issue["id"]]
	var bar := chart.first_measure + floori(note.tick / float(chart.beats_per_measure * 2)) + 1
	var name := "%d마디 %s" % [bar, Track.note_name(note.ticks, false)]
	match issue["reason"]:
		"early_release","short_hold","interrupted_hold": return "%s는 V가 모두 찰 때 떼어봐요." % name
		"late_release","long_hold": return "%s는 V가 다 차는 순간 떼어봐요." % name
		"no_input","early_press","late_press":
			return "재생선이 %s에 닿을 때 눌러봐요." % name if score_visible else "%s의 앞끝이 금색 선에 닿을 때 눌러봐요." % name
	return "음표의 길이를 잘 맞췄어요."

func _process(delta: float) -> void:
	if state == Run.PAUSED:
		# Nothing moves behind the pause panel, so the scene is drawn once more and then left alone.
		if not village_still:
			village_still = true
			space.render_target_update_mode = SubViewport.UPDATE_ONCE
			track.queue_redraw()
		return
	village_still = false
	# A phone that keeps falling behind in 저사양 gets a new village picture every other frame. Notes keep every frame.
	village_rests = not village_rests and Quality.low and state == Run.PLAYING and frame_watch.relief
	space.render_target_update_mode = SubViewport.UPDATE_DISABLED if village_rests else SubViewport.UPDATE_ALWAYS
	ambient += delta
	update_atmosphere(delta)
	animate_flight(delta)
	track.ambient = ambient

	match state:
		Run.MENU, Run.BRIEFING:
			village.update_time(fposmod(ambient * 0.48, chart.duration_seconds + 4.0) - chart.intro_seconds, -1)
		Run.COUNT_IN:
			var progress := (Time.get_ticks_usec()-count_started) / 1000000.0
			var beat := floori(progress/chart.beat_seconds)
			if beat >= chart.beats_per_measure:
				backing_finished = false
				play_backing(soundtrack_offset + count_from)
				state = Run.PLAYING
			else:
				var count := chart.beats_per_measure - beat
				show_count(count, progress / chart.beat_seconds)
				if previous_count != count:
					play_effect("count", -2.0)
					vibrate_beat()
					previous_count = count
			village.update_time(elapsed, find_target())
		Run.PLAYING:
			frame_watch.add(delta)
			elapsed = elapsed + delta if backing_finished else reading()
			if qa_window != null:
				qa_window.xmasClock = elapsed
			if not active_section.is_empty() and elapsed >= chart.duration_seconds and music.playing:
				music.stop()
				backing_finished = true
			update_beat_vibration(elapsed)
			track.time = elapsed
			track.update_effects(delta)
			judge.advance(elapsed)
			melody.advance(elapsed)
			run_delivery_queue()
			var next := find_target()
			village.update_time(minf(elapsed, chart.duration_seconds + 0.52), next)
			for gift in track.advance_gifts():
				village.mark_landing(gift["id"], gift["grade"], gift["fever"])
				var grade: String = gift["grade"]
				if Grades.delivered(grade):
					delivered += 1
				update_tally()
				var pitch: int = chart.entries[gift["id"]].pitch
				var pitch_scale := 1.0 if grade == "bad" else pow(2.0, (pitch - 60) / 12.0)
				play_effect(Grades.FEEDBACK[grade]["sound"], -14.0 if grade == "bad" else -9.5, pitch_scale * chart.speed)
			var beats := elapsed / chart.beat_seconds
			show_count(ceili(-beats) if elapsed < -0.04 else 0, beats)
			if elapsed >= chart.duration_seconds + 0.85 and judge.results.size() == chart.notes.size() \
					and queued.is_empty() and track.gifts.is_empty() and track.departing_boxes.is_empty():
				complete_round()
	track.queue_redraw()
	if score.visible:
		score.time = elapsed
		score.queue_redraw()

func show_count(count: int, beat: float) -> void:
	count_label.text = str(count) if count > 0 else ""
	track.count_visible = count > 0
	track.count_phase = fposmod(beat, 1.0)
	var pulse := 0.0 if reduced_effects else 0.15 * (1.0 - smoothstep(0.02, 0.44, track.count_phase))
	count_label.scale = Vector2.ONE * (1.0 + pulse)

func update_atmosphere(delta: float) -> void:
	var target := song_progress.village_mood if state in [Run.PLAYING, Run.COUNT_IN, Run.COMPLETE] else 0.0
	visible_mood = move_toward(visible_mood, target, delta * 0.42)
	if Quality.low:
		# The aurora and fog run for every pixel of the screen; a plain tint tells the same mood.
		sky.modulate = Color.WHITE.lerp(WARM_SKY, visible_mood) if visible_mood > 0.0 else Color.WHITE.lerp(COLD_SKY, -visible_mood)
	else:
		sky_material.set_shader_parameter("mood", visible_mood)
		sky_material.set_shader_parameter("drift", ambient)
	village.update_lighting(visible_mood)
	track.village_mood = visible_mood

func animate_flight(delta: float) -> void:
	var coast := 1.0 if state != Run.MENU else 0.72
	score_layout = move_toward(score_layout, float(score.visible), delta * 5.0)
	var flight_height := 34.0 if state == Run.MENU else 173.0
	var sleigh_size := 1.0 if state == Run.MENU else 1.06
	var recoil := smoothstep(0.0, 0.16, track.launch_timer)
	santa.position = Vector2(223.5 + sin(ambient*1.35)*5.5*coast,
		flight_height + score_layout * 380.0 + (sin(ambient*2.85)*5.8 + sin(ambient*4.2)*1.5)*coast - recoil * 6.0 * track.launch_power)
	santa.rotation = sin(ambient*1.72) * 0.036 * coast
	santa.scale = Vector2.ONE * (sleigh_size - score_layout * 0.27 + sin(ambient*2.45)*0.012)
	santa_material.set_shader_parameter("stride",ambient)
	santa_material.set_shader_parameter("upgrade", 0.0 if state == Run.MENU else float(song_progress.sleigh_tier))
	santa_material.set_shader_parameter("fever", state == Run.PLAYING and song_progress.fever_active(elapsed))
	shake.update(delta)
	var jolt := shake.offset()
	santa.position += jolt
	sky.position = Vector2(-14.0 + sin(ambient*0.52)*6.0,-18.0 - sin(ambient*0.85)*5.0) + jolt * 0.5
	track.departure = santa.get_transform() * Vector2(santa.size.x*0.5, santa.size.y*sleigh_bag)

## Starts the recording at a moment given in played seconds. The recording itself runs `speed` times as long.
func play_backing(from: float) -> void:
	backing_from = from
	music.play(from * chart.speed)
	backing_started = 0
	# The browser starts a sample as soon as the engine hands control back, in the microtask right before this one.
	# Waiting for the next frame would be late: the first look at the track can stall that one for a second.
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.xmasSoundAt = 0; Promise.resolve().then(() => { window.xmasSoundAt = performance.now(); });", true)

## Seconds between the backing leaving the mixer and being heard. On the web the engine's figure also counts its own mix
## buffer (the closest power of two to 50 ms), which a sample played by the browser never goes through.
func backing_latency() -> float:
	var latency := AudioServer.get_output_latency()
	if not OS.has_feature("web"):
		return latency
	var frames := AudioServer.get_mix_rate() * float(ProjectSettings.get_setting_with_override("audio/driver/output_latency")) / 1000.0
	var above := nearest_po2(ceili(frames))
	var buffer := above if above - frames <= frames - above / 2.0 else above / 2
	return maxf(0.0, latency - buffer / AudioServer.get_mix_rate())

## Played seconds of the recording that have left the mixer.
## On the web the browser plays the recording as a sample, and the engine's position report stays at the start for the
## first second (its position worklet is held in reset), so it trails the sound by about 1.08 s for the whole song.
## There the time since the start is the clock.
func backing_position() -> float:
	var playback := music.get_stream_playback()
	if playback == null or playback.get_sample_playback() == null:
		return music.get_playback_position() / chart.speed + AudioServer.get_time_since_last_mix()
	if backing_started == 0:
		var since := float(JavaScriptBridge.eval("window.xmasSoundAt ? performance.now() - window.xmasSoundAt : -1", true))
		if since < 0.0:
			return backing_from
		backing_started = Time.get_ticks_usec() - roundi(since * 1000.0)
	return backing_from + (Time.get_ticks_usec() - backing_started) / 1000000.0

func reading() -> float:
	if not music.playing:
		return elapsed
	# Heard music time, between audio mixes. Render and judge share this clock.
	var raw := backing_position() - output_latency - soundtrack_offset
	timestamp = maxf(timestamp, raw)
	return timestamp

func find_target() -> int:
	if chart == null:
		return -1
	while cursor < chart.notes.size() and judge.results.has(chart.notes[cursor].id):
		cursor += 1
	if cursor >= chart.notes.size():
		return -1
	var note: Chart.Entry = chart.notes[cursor]
	return note.id if note.start - elapsed <= chart.beat_seconds * 1.65 else -1

func on_resolved(result: Dictionary) -> void:
	melody.release(result["lane"], result["id"])
	var note: Chart.Entry = chart.entries[result["id"]]
	var grade: String = result["grade"]
	track.finish_box(note, grade == "miss")
	queued.append(result)
	var previous_combo := song_progress.combo
	var previous_tier := song_progress.combo_tier(previous_combo)
	var fever_before := song_progress.fever_trigger_note
	song_progress.update(judge.results)
	if song_progress.combo != previous_combo:
		track.combo_flash = 1.0 if song_progress.combo > 0 else 0.45
	if fever_before == -1 and song_progress.fever_trigger_note != -1:
		haptics.play("fever")
		shake.add(0.55)
		track.call_out("피버!", Track.GOLD)
		track.start_wave(Track.GOLD)
	elif song_progress.combo_tier(song_progress.combo) > previous_tier:
		haptics.play("combo_tier")
		shake.add(0.3)
		track.call_out("%d 콤보!" % song_progress.combo, Track.GOLD)
		track.start_wave(Track.IVORY)
	elif previous_combo >= 8 and song_progress.combo == 0:
		haptics.play("combo_break")
		shake.add(0.2)
		track.call_out("콤보 끊김", Track.LILAC)
	if judge.results.size() == chart.notes.size():
		celebrate_finish()
	if grade != "miss":
		track.show_judgment(result)
		if grade in ["okay", "good", "great", "perfect"]:
			haptics.play(grade)
		if Grades.delivered(grade):
			play_effect("release", -16.0, pow(2.0, (note.pitch - 71) / 12.0) * chart.speed)

## The last note is in: a clean run gets the loudest cheer, any other finished song a smaller one.
func celebrate_finish() -> void:
	var clean := judge.results.values().all(func(result): return Grades.keeps_combo(result["grade"]))
	if not clean and judge.song_accuracy() < 60.0:
		return
	track.call_out("모두 성공!" if clean else "끝까지 연주!", Track.GOLD)
	track.start_wave(Track.GOLD)
	haptics.play("record" if clean else "reward")
	shake.add(0.4 if clean else 0.2)

func run_delivery_queue() -> void:
	for i in range(queued.size() - 1,-1,-1):
		var result := queued[i]
		if elapsed < result["at"]:
			continue
		track.deliver(result, Grades.delivered(result["grade"]) and song_progress.fever_note(chart.entries[result["id"]]))
		if result["grade"] == "miss":
			village.mark_landing(result["id"],"miss")
		queued.remove_at(i)

func stop_audio() -> void:
	show_side_pads(false)
	clear_controls()
	music.stop()
	melody.stop()
	for player in sounds:
		player.stop()

func clear_controls() -> void:
	pad_contacts.clear()
	track.pad_down.fill(0)
	stop_vibration()

func toggle_vibration() -> void:
	haptics.next_level()
	vibration_enabled = haptics.enabled
	vibration_button.text = haptics.label()

func toggle_score() -> void:
	set_score_mode(not score_visible)

func set_score_mode(use_score: bool) -> void:
	score_visible = use_score
	update_mode_controls()
	if state in [Run.PLAYING, Run.COUNT_IN]:
		update_score_layout()
	var settings := ConfigFile.new()
	settings.load(SETTINGS_PATH)
	settings.set_value("accessibility", "score", score_visible)
	settings.save(SETTINGS_PATH)

func update_mode_controls() -> void:
	score_button.text = "음표로 연주" if score_visible else "악보로 연주"
	mode_buttons[0].set_pressed_no_signal(not score_visible)
	mode_buttons[1].set_pressed_no_signal(score_visible)
	mode_hint.text = "편한 쪽 버튼으로 음표 길이만큼 눌러요." if score_visible else "음표가 내려오는 쪽 버튼을 눌러요."

func toggle_effects() -> void:
	reduced_effects = not reduced_effects
	track.reduced_effects = reduced_effects
	shake.reduced = reduced_effects
	Motion.reduced = reduced_effects
	track.queue_redraw()
	shake.clear()
	effects_button.text = "효과 줄이기 켬" if reduced_effects else "효과 줄이기"
	var settings := ConfigFile.new()
	settings.load(SETTINGS_PATH)
	settings.set_value("accessibility", "reduced_effects", reduced_effects)
	settings.save(SETTINGS_PATH)

func update_score_layout() -> void:
	score.visible = score_visible
	track.score_mode = score_visible
	var center := Track.SCORE_COUNT_CENTER if score_visible else Track.COUNT_CENTER
	count_label.position.y = center - count_label.size.y * 0.5

func update_beat_vibration(at: float) -> void:
	var beat := floori((at + 0.0001) / chart.beat_seconds)
	if beat <= last_haptic_beat or at >= chart.duration_seconds:
		return
	last_haptic_beat = beat
	vibrate_beat()

func vibrate_beat() -> void:
	haptics.play("tick")

func stop_vibration() -> void:
	haptics.stop()

func test_vibration() -> void:
	if haptics.fire("test"):
		intermission_body.text = "기기에 진동 요청을 보냈어요."
	else:
		intermission_body.text = "이 브라우저에서 진동을 시작하지 못했어요."

func play_effect(which: String, volume: float, pitch_scale := 1.0) -> void:
	var player := sounds[next_player]
	next_player = (next_player + 1) % sounds.size()
	player.stream = sfx[which]
	player.volume_db = volume
	player.pitch_scale = pitch_scale
	player.play()

func _input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		get_viewport().set_input_as_handled()
		if guide.visible:
			close_guide()
		elif map_panel.visible:
			close_route_map()
		elif state in [Run.PLAYING,Run.COUNT_IN]:
			pause_game()
		elif state == Run.PAUSED:
			resume_game()
		elif state == Run.BRIEFING:
			show_menu()
		elif state == Run.MENU:
			show_mode_select()
		return
	if state != Run.PLAYING:
		return
	if event is InputEventScreenTouch:
		if event.pressed and not event.canceled:
			press_at(event.position, event.index)
		else:
			end_contact(event.index, event.canceled)
	elif event is InputEventScreenDrag and pad_contacts.has(event.index):
		get_viewport().set_input_as_handled()
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			press_at(event.position,1000)
		else:
			end_contact(1000)
	elif event is InputEventKey and not event.echo:
		var pad := -1
		if event.physical_keycode in [KEY_A, KEY_LEFT, KEY_CTRL]:
			pad = 0
		elif event.physical_keycode in [KEY_S, KEY_D, KEY_RIGHT, KEY_SPACE]:
			pad = 1
		if pad != -1:
			var key_id: int = 2000 + int(event.physical_keycode)
			if event.pressed:
				press_pad(pad, key_id)
			else:
				end_contact(key_id)
			get_viewport().set_input_as_handled()

func press_at(where: Vector2, contact: int) -> void:
	var pad := track.pad_at(where)
	if pad < 0:
		return
	press_pad(pad, contact)
	get_viewport().set_input_as_handled()

func show_side_pads(visible_pads: bool) -> void:
	if web_window != null:
		web_window.xmasSetSidePads(visible_pads)

func side_touch(arguments: Array) -> void:
	if state != Run.PLAYING or arguments.size() != 2:
		return
	var pad := int(arguments[0])
	if pad < 0 or pad > 1:
		return
	var contact := EDGE_CONTACT + pad
	match str(arguments[1]):
		"press": press_pad(pad, contact)
		"release": end_contact(contact)
		"cancel": end_contact(contact, true)

func press_pad(pad: int, contact: int) -> void:
	if pad_contacts.has(contact):
		return
	var at := reading()
	pad_contacts[contact] = pad
	track.pad_down[pad] += 1
	var accepted := judge.press(pad, contact, at, score_visible)
	track.touch(pad, accepted)
	if not accepted:
		if not chart.rest_at(at):
			haptics.play("tick")
		return
	var note: Chart.Entry = chart.entries[judge.contacts[contact]]
	var hold: Dictionary = judge.active[note.lane]
	# On the beat the finger gets a firmer tick and a brighter flash; the score is not affected.
	var exact: bool = not hold["resumed"] and absf(at - note.start) <= minf(EXACT_PRESS, note.delivery_window)
	track.burst_press(note.lane, exact)
	if not chart.rest_at(at):
		haptics.play("tap_exact" if exact else "tap")
	melody.play(note, at, hold["release_at"])
	if not hold["resumed"]:
		play_effect("tap", -14.0, pow(2.0, (note.pitch - 64) / 12.0) * chart.speed)

func end_contact(contact: int, canceled := false) -> void:
	if not pad_contacts.has(contact):
		return
	var pad: int = pad_contacts[contact]
	pad_contacts.erase(contact)
	if not canceled:
		haptics.flush()
	track.pad_down[pad] -= 1
	var at := reading()
	if canceled:
		judge.cancel(contact, at)
	else:
		judge.release(contact, at)
	get_viewport().set_input_as_handled()

func _notification(what: int) -> void:
	if what in [NOTIFICATION_APPLICATION_FOCUS_OUT,NOTIFICATION_APPLICATION_PAUSED] and is_node_ready():
		pause_game()

func label(value: String, size_px: int, tint: Color, centered := false) -> Label:
	var element := Label.new()
	element.text = value
	element.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var px := Fonts.step(size_px)
	element.add_theme_font_size_override("font_size", px)
	element.add_theme_font_override("font", Fonts.face_for(px))
	element.add_theme_color_override("font_color",tint)
	element.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER if centered else HORIZONTAL_ALIGNMENT_LEFT
	return element

func button(value: String, primary: bool) -> Button:
	var element := Button.new()
	element.text = value
	element.custom_minimum_size = Vector2(0,66)
	element.add_theme_font_size_override("font_size", Fonts.step(28))
	element.add_theme_font_override("font", Fonts.BOLD)
	style_button(element, primary)
	return element

## A low, borderless button for secondary actions: readable, but never mistaken for a start button.
func quiet_button(caption: String, icon_name := "") -> Button:
	var element := Button.new()
	element.text = caption
	element.custom_minimum_size = Vector2(0, 56)
	element.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	element.add_theme_font_size_override("font_size", Fonts.step(22))
	element.add_theme_font_override("font", Fonts.BOLD)
	Kit.style_quiet(element)
	if not icon_name.is_empty():
		Kit.set_icon(element, icon_name, 24)
	return element

func choice_button(caption: String, action: Callable) -> Button:
	var element := button(caption, false)
	element.custom_minimum_size.y = 91.0
	element.toggle_mode = true
	element.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	Kit.style_choice(element)
	element.pressed.connect(action)
	return element

func style_button(element: Button, primary: bool, padding := -1.0) -> void:
	Kit.style_button(element, Kit.BERRY if primary else Kit.RAISED, padding)

func panel(y: float, height: float) -> PanelContainer:
	var element := PanelContainer.new()
	element.position = Vector2(47.0,y)
	element.size = Vector2(626.0,height)
	element.add_theme_stylebox_override("panel", Kit.panel())
	add_child(element)
	return element

func panel_body(element: PanelContainer) -> VBoxContainer:
	var margin := MarginContainer.new()
	for edge in ["left","right","top","bottom"]:
		margin.add_theme_constant_override("margin_"+edge,26 if edge in ["left","right"] else 23)
	element.add_child(margin)
	var box := VBoxContainer.new()
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	box.add_theme_constant_override("separation",19)
	margin.add_child(box)
	return box

# Shared gift wallet ---------------------------------------------------------

func refresh_wallet() -> void:
	wallet.request_summary(on_wallet_summary)

func on_wallet_summary(result: Dictionary) -> void:
	if not result.get("ok", false):
		wallet_line.text = "선물 기록을 불러오지 못했어요"
		return
	update_wallet_line()
	update_sleigh()
	if state == Run.MENU:
		set_home_practice(home_practice)
	elif state == Run.BRIEFING:
		update_briefing_cost()

## The reindeer pulling the sleigh grows with 순록 체형. A wallet without growth keeps the original picture.
func update_sleigh() -> void:
	var reindeer_exp := GiftWallet.summary_exp(wallet.summary, "reindeer")
	var team: Dictionary = SLEIGHS[2 if reindeer_exp < 0 else GiftWallet.growth_tier(GiftWallet.growth_level("reindeer", reindeer_exp))]
	santa.texture = team["art"]
	sleigh_bag = team["y"]

func update_wallet_line() -> void:
	if wallet.summary.is_empty():
		wallet_line.text = "선물 기록을 불러오는 중…"
		return
	update_destination_button()
	if destination.get("areaId", "") == "class":
		# 학급 모드: every song goes straight to the class map, so nothing waits to be sent.
		wallet_line.text = "내가 모은 선물 %s개  ·  보낸 선물 %s개" % [
			GiftWallet.short(int(wallet.summary.get("owned", 0))), GiftWallet.short(int(wallet.summary.get("dispatched", 0)))]
		return
	wallet_line.text = "모은 선물 %s개  ·  보낼 선물 %s개" % [
		GiftWallet.short(int(wallet.summary.get("owned", 0))), GiftWallet.short(int(wallet.summary.get("ready", 0)))]

static func percent_text(sent: int, target: int) -> String:
	if sent >= target:
		return "100%"
	var basis := sent * 10000 / target
	return "0.01% 미만" if basis == 0 and sent > 0 else "%d.%02d%%" % [basis / 100, basis % 100]

func update_destination_button() -> void:
	if destination_button == null:
		return
	if destination.is_empty():
		destination_button.text = "목적지 고르기"
		return
	if destination.get("areaId", "") == "class":
		destination_button.text = "우리 반 지도 보기"
		return
	var left := maxi(0, int(destination["target"]) - int(destination.get("sent", 0)))
	destination_button.text = "목적지  %s  ·  아이 %s명 남음  (바꾸기)" % [destination["name"], GiftWallet.short(left)] \
		if left > 0 else "목적지  %s  ·  모두 받았어요  (바꾸기)" % destination["name"]

func missing_gifts(song: String) -> int:
	if not GiftWallet.is_formal(song) or wallet == null or wallet.summary.is_empty():
		return 0
	return maxi(0, GiftWallet.need_for(song) - int(wallet.summary.get("owned", 0)))

# Wrapped labels only know their height once they have a width, so the panel is measured a frame
# later; taller briefings (more note kinds, a two-hand note) move up so the start button stays on screen.
# The song list sits under the sleigh, rising only as far as its content needs to keep the footer on screen.
func fit_menu() -> void:
	for pass_index in range(2):
		menu.size = Vector2(660.0, 0.0)
		menu.position.y = clampf(1262.0 - menu.get_combined_minimum_size().y, 250.0, 382.0)
		await get_tree().process_frame

func fit_briefing() -> void:
	for pass_index in range(2):
		briefing_panel.size = Vector2(626.0, 0.0)
		briefing_panel.position.y = clampf(1262.0 - briefing_panel.get_combined_minimum_size().y, 16.0, 243.0)
		await get_tree().process_frame

func update_briefing_cost() -> void:
	update_load_row()
	update_briefing_growth()
	if briefing_panel.visible:
		fit_briefing()
	var missing := missing_gifts(briefing_song)
	shortage_song = briefing_song if missing > 0 else ""
	if not GiftWallet.is_formal(briefing_song):
		briefing_cost.text = "연습 연주는 선물이 들지 않아요."
		start_button.text = "연주 시작"
	elif missing > 0:
		briefing_cost.text = "모은 선물이 %s개 부족해요.\n선물펀치에서 모아 오면 출발해요!" % GiftWallet.short(missing)
		start_button.text = "선물펀치에서 모으기"
	else:
		# The gift story in three lines: what goes on the sleigh, what each note delivers, where it lands.
		var percent := GiftWallet.level_percent(briefing_song, speed_for(briefing_song))
		var notes: int = GiftWallet.SONG_LIMITS[briefing_song]
		var carried := current_load(briefing_song)
		if carried <= 0:
			carried = notes
		# One note carries load ÷ notes of the stock (× 1, × 1.5 or × 2 of 1만).
		var per_gift := GiftWallet.BUNDLE * carried / notes
		var per_note := "선물 %s개 배달!" % GiftWallet.short(per_gift) if percent == 100 \
			else "%s개 → %s개로 배달!" % [GiftWallet.short(per_gift), GiftWallet.short(per_gift * percent / 100)]
		var landing := "도착: %s" % destination["name"] if not destination.is_empty() \
			else "배달한 선물은 보낼 선물로 모여요."
		briefing_cost.text = "모은 선물 중 이번 곡에 싣기: %s개\n맞힌 음표마다 %s\n%s" % [
			GiftWallet.short(carried * GiftWallet.BUNDLE), per_note, landing]
		if speed_for(briefing_song) != 100:
			briefing_cost.text = "보통 빠르기의 약 %d%%만큼 점수와 선물을 받아요.\n모은 선물도 약 %d%%만 사용해요.\n%s" % [
				roundi(10000.0 / speed_for(briefing_song)), roundi(10000.0 / speed_for(briefing_song)), landing]
		if briefing_harmony:
			briefing_cost.text += "\n음표가 함께 오면 두 버튼을 동시에 눌러요."
		start_button.text = "연주 시작"

## The growth line under the load chips: hidden for practice, a short stock or a wallet without growth.
func update_briefing_growth() -> void:
	var reindeer_exp := GiftWallet.summary_exp(wallet.summary, "reindeer") if wallet != null else -1
	var shown := GiftWallet.is_formal(briefing_song) and missing_gifts(briefing_song) == 0 and reindeer_exp >= 0
	var preview := {"text": "", "gold": false}
	if shown:
		var carried := current_load(briefing_song)
		if carried <= 0:
			carried = GiftWallet.SONG_LIMITS[briefing_song]
		preview = GiftWallet.growth_preview("reindeer", reindeer_exp,
			GiftWallet.delivery_expectation(briefing_song, carried, reindeer_exp, speed_for(briefing_song)),
			GiftWallet.vigor_left(wallet.summary, "reindeer"))
	briefing_growth.text = str(preview["text"])
	briefing_growth.add_theme_color_override("font_color", GOLD if preview["gold"] else MUTED)
	briefing_growth.visible = not briefing_growth.text.is_empty()

func on_growth_leveled(_level: int, tier_changed: bool) -> void:
	if state != Run.COMPLETE:
		return
	if tier_changed:
		play_effect("perfect", -4.0, 1.1)
		haptics.play("record")
	else:
		play_effect("great", -4.0, 1.2)
		haptics.play("combo_tier")

## The load chips show only for formal songs the stock can enter, on the web wallet that settles them.
func update_load_row() -> void:
	var shown := wallet != null and wallet.supports_load() and GiftWallet.is_formal(briefing_song) \
		and missing_gifts(briefing_song) == 0
	load_row.visible = shown
	if not shown:
		return
	var owned := int(wallet.summary.get("owned", 0))
	var chosen := current_load_percent(briefing_song)
	for i in range(GiftWallet.LOAD_PERCENT.size()):
		var percent: int = GiftWallet.LOAD_PERCENT[i]
		var bundles := GiftWallet.load_bundles(briefing_song, percent)
		var chip := load_buttons[i]
		chip.text = "×%s  %s" % [["1", "1.5", "2"][i], GiftWallet.short(bundles * GiftWallet.BUNDLE)]
		chip.disabled = bundles * GiftWallet.BUNDLE > owned
		chip.set_pressed_no_signal(percent == chosen)

func current_load_percent(song: String) -> int:
	return GiftWallet.load_percent_for(song, load_preference, int(wallet.summary.get("owned", 0)))

## Bundles to load for a formal song, or 0 to let the wallet load one a note (native, or no summary yet).
func current_load(song: String) -> int:
	if wallet == null or not wallet.supports_load() or not GiftWallet.is_formal(song) or wallet.summary.is_empty():
		return 0
	return GiftWallet.load_bundles(song, current_load_percent(song))

func set_load_preference(percent: int) -> void:
	load_preference = percent
	var settings := ConfigFile.new()
	settings.load(SETTINGS_PATH)
	settings.set_value("delivery", "load_percent", percent)
	settings.save(SETTINGS_PATH)
	haptics.play("tick")
	update_briefing_cost()

func on_start_pressed() -> void:
	if not shortage_song.is_empty() and shortage_song == briefing_song:
		stop_audio()
		MenuNavigation.open_punch(get_tree())
		return
	request_start(briefing_song)

## Formal songs open a wallet run. Practice and sections are free and never touch the wallet.
func request_start(which: String, section: Dictionary = {}) -> void:
	abandon_run()
	if not section.is_empty() or not GiftWallet.is_formal(which):
		start_round(which, section)
		return
	if missing_gifts(which) > 0:
		show_briefing(which)
		return
	start_round(which)
	var token := run_token
	wallet.start_run("delivery", which, on_delivery_run.bind(token), destination, current_load(which), speed_for(which))

func on_delivery_run(result: Dictionary, token: int) -> void:
	if token != run_token:
		if result.get("ok", false):
			wallet.cancel_run(str(result["receipt"]["runId"]))
		return
	if result.get("ok", false):
		run_id = str(result["receipt"]["runId"])
	else:
		run_error = str(result.get("code", "SAVE_UNAVAILABLE"))

func abandon_run() -> void:
	waiting_for_arrival = false
	if not run_id.is_empty():
		wallet.cancel_run(run_id)
	run_id = ""
	run_error = ""
	run_token += 1

func final_accuracy() -> Array[int]:
	var values: Array[int] = []
	for note in chart.notes:
		values.append(roundi(float(judge.results[note.id]["accuracy"]) * 10))
	return values

func settle_round(is_excerpt: bool) -> void:
	result_run_id = ""
	result_world_button.hide()
	result_gym_button.hide()
	result_growth.hide()
	result_wallet.show()
	result_wallet.add_theme_color_override("font_color", GOLD)
	if is_excerpt or not GiftWallet.is_formal(round_id):
		result_wallet.text = "연습 연주는 선물을 쓰지 않아요."
		result_wallet.add_theme_color_override("font_color", MUTED)
		return
	var note_accuracy := final_accuracy()
	var count := note_accuracy.filter(func(value): return value >= 600).size()
	if run_id.is_empty():
		result_wallet.text = "모은 선물이 부족해 배달을 기록하지 못했어요." if run_error == "INSUFFICIENT_STOCK" else "선물 기록을 저장하지 못했어요."
		result_wallet.add_theme_color_override("font_color", Kit.WARN)
		return
	result_wallet.text = "선물을 정리하는 중…"
	var settling := run_id
	run_id = ""
	wallet.finish_run(settling, count, on_round_settled.bind(count, run_token), str(destination.get("areaId", "")),
		Grades.for_accuracy(judge.song_accuracy()), note_accuracy, review_report)

func on_round_settled(result: Dictionary, count: int, token: int) -> void:
	if state != Run.COMPLETE or token != run_token:
		return
	if not result.get("ok", false):
		result_wallet.text = "선물 기록을 저장하지 못했어요."
		result_wallet.add_theme_color_override("font_color", Kit.WARN)
		close_delivery_arrival([])
		return
	var ready := int(result["receipt"].get("balances", {}).get("ready", 0))
	var arrival: Dictionary = result["receipt"].get("arrival", {})
	# Gifts the song actually put on the sleigh: successful notes after difficulty and grade.
	var loaded := int(result["receipt"].get("gifts", count * GiftWallet.BUNDLE))
	if not arrival.is_empty():
		# Straight delivery: say where the gifts landed and how far the country is now.
		var amount := int(arrival.get("amount", 0))
		var target := maxi(1, int(arrival.get("target", 1)))
		var sent := int(arrival.get("sent", 0))
		destination["sent"] = sent
		var place: String = destination.get("name", "목적지")
		if amount > 0:
			result_wallet.text = "%s에 선물 %s개 도착! · 배달률 %s" % [place, GiftWallet.short(amount), percent_text(sent, target)]
		elif sent < target:
			result_wallet.text = "%s에 도착한 선물이 없어요." % place
		else:
			result_wallet.text = "%s의 어린이 배달은 이미 완료됐어요." % place
		if amount < loaded:
			result_wallet.text += "\n남은 %s개는 보낼 선물이 됐어요." % GiftWallet.short(loaded - amount)
		result_run_id = str(result["receipt"].get("runId", ""))
		result_world_button.text = "다른 목적지 찾기" if amount == 0 and loaded > 0 else "지도에서 보기"
	else:
		result_wallet.text = "보낼 선물 +%s개 · 이제 %s개" % [GiftWallet.short(loaded), GiftWallet.short(ready)] \
			if loaded > 0 else "이번 연주로 배달한 선물이 없어요."
		result_world_button.text = "세계지도에서 선물 보내기"
	var used := int(result["receipt"].get("loadedBundles", count))
	result_wallet.text += "\n모은 선물 %s개 사용" % GiftWallet.short(used * GiftWallet.BUNDLE) \
		if used > 0 else "\n모은 선물은 그대로예요."
	# Grade bonus first: it is the part of the result the player earned by playing well (or lost by playing badly).
	var bonus := int(result["receipt"].get("bonusBundles", 0))
	var grade_label: String = Grades.FEEDBACK.get(str(result["receipt"].get("grade", "")), {}).get("label", "")
	var level_pct := int(result["receipt"].get("levelPct", 100))
	# Say where the change came from: difficulty multiplies, the grade adds or takes off a percentage.
	# A ★5 run graded 별로예요 still gains overall, and must not read as a reward for 별로예요.
	var causes: PackedStringArray = []
	var rate := int(result["receipt"].get("playPct", 100))
	if rate < 100:
		causes.append("연주 반영 %d%%" % rate)
	var precision := int(result["receipt"].get("precisionBundles", 0))
	if precision > 0:
		causes.append("정확도 +%s개" % GiftWallet.short(precision * GiftWallet.BUNDLE))
	var speed := int(result["receipt"].get("speed", 100))
	if speed != 100:
		causes.append("빠르기 약 %d%%" % roundi(10000.0 / speed))
	if level_pct > 100:
		causes.append("난이도" + " ×%d.%d" % [level_pct / 100, level_pct % 100 / 10])
	var grade_pct := int(GiftWallet.GRADE_BONUS.get(str(result["receipt"].get("grade", "")), 0))
	if grade_pct != 0 and not grade_label.is_empty():
		causes.append("%s %s%d%%" % [grade_label, "+" if grade_pct > 0 else "-", absi(grade_pct)])
	# 순록 힘 (산타 체육관): the web wallet multiplies after difficulty and grade.
	var strength_pct := int(result["receipt"].get("strengthPct", 100))
	var strength_bundles := int(result["receipt"].get("strengthBundles", 0))
	if strength_pct > 100:
		causes.append("순록 힘 +%d%%(+%s개)" % [strength_pct - 100, GiftWallet.short(strength_bundles * GiftWallet.BUNDLE)] \
			if strength_bundles > 0 else "순록 힘 +%d%%" % (strength_pct - 100))
	if not causes.is_empty():
		result_wallet.text += "\n배달량: " + "  ·  ".join(causes)
	# 산타 체육관: the reindeer exp this song gave. A level up points to the gym.
	var growth := GiftWallet.growth_line(result["receipt"])
	if not growth.is_empty():
		result_wallet.text += "\n" + growth
	var grew := GiftWallet.grew_text(result["receipt"])
	if not grew.is_empty():
		result_wallet.text += "\n" + grew
		result_gym_button.visible = wallet.can_open_gym()
	var exp_info = result["receipt"].get("exp", {})
	if exp_info is Dictionary and not exp_info.is_empty() and not result["receipt"].get("replayed", false):
		result_growth.play("reindeer", int(exp_info.get("before", 0)), int(exp_info.get("after", 0)), reduced_effects)
	if bonus > 0:
		haptics.play("record")
	elif bonus < 0:
		haptics.play("miss")
	else:
		haptics.play("reward")
	# A run that loaded nothing has nothing to watch on the map; replay is the next move then.
	result_world_button.visible = wallet.can_open_world() and (ready > 0 or loaded > 0)
	fit_intermission(525.0)
	if (intermission.visible or waiting_for_arrival) and not arrival.is_empty() and loaded > 0 and not result["receipt"].get("replayed", false) \
			and token != last_arrival_token and arrival.get("areaId") == destination.get("areaId"):
		last_arrival_token = token
		delivery_arrived.emit(arrival.merged({"name": destination["name"], "reducedMotion": reduced_effects,
			"heldForLater": maxi(0, loaded - int(arrival.get("amount", 0)))}))
	else:
		close_delivery_arrival([])
