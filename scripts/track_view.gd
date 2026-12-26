extends Control

const Chart = preload("res://scripts/rhythm_chart.gd")
const Judge = preload("res://scripts/rhythm_judge.gd")
const Village = preload("res://scripts/village.gd")
const Grades = preload("res://scripts/delivery_grade.gd")
const Progress = preload("res://scripts/song_progress.gd")
const BeatMarks = preload("res://scripts/beat_marks.gd")
const Specks = preload("res://modes/shared/specks.gd")
const Quality = preload("res://modes/shared/quality.gd")
const Still = preload("res://modes/shared/still.gd")

const HIT := 888.0
const HORIZON := 344.0
const TOUCH_TOP := 540.0
const PAD_TOP := 1096.0
const PAD_GAP := 14.0
const COUNT_CENTER := 977.0
const SCORE_COUNT_CENTER := 809.0
const PAD_NAMES := ["왼쪽", "가운데", "오른쪽"]
const PAD_COLORS := [Color("#391f44"), Color("#33432a"), Color("#213a59")]
const LANE_ACCENTS := [Color("#fac0e6"), Color("#d3ee9c"), Color("#afeaff")]
const HALF_WIDTH := 314.0
const LOOK_AHEAD := 8.5
const BOX_EXIT_SPEED := 550.0
const BOX_TAIL_LENGTH := 43.0
const IVORY := Color("#fff4d8")
const GOLD := Color("#ffd299")
const LILAC := Color("#c8b6ed")
const NIGHT := Color("#111632")
const NOTE_INK := Color("#14121c")
const NOTE_COLORS := [Color("#efb9d9"), Color("#cde3a0"), Color("#b5ddf4")]
const HELD_FILL := Color("#ffda87")
const RECOVERY_INK := Color("#a0efdc")
const NOTE_NAMES := {1: "8분", 2: "4분", 3: "점4분", 4: "2분", 6: "점2분", 8: "온"}
const MUSIC_FONT = preload("res://assets/fonts/music.ttf")
# Height of a dotted note's dot above the glyph baseline, in em: a little above the notehead's middle.
const NOTE_DOT_RISE := 0.18
enum PadAction { IDLE, UPCOMING, READY, HELD, RELEASE, REJOIN, REST, LATE }
const PAD_PROMPTS := {
	PadAction.READY: "지금 누르기", PadAction.HELD: "누르는 중",
	PadAction.RELEASE: "손 떼기", PadAction.REJOIN: "다시 누르기", PadAction.LATE: "지금 눌러도 돼요"
}
const TIMING_HINTS := {
	"early_press": "조금 일찍 눌렀어요", "late_press": "늦게 눌렀어요",
	"early_release": "일찍 뗐어요", "late_release": "늦게 뗐어요",
	"short_hold": "짧게 눌렀어요", "long_hold": "오래 눌렀어요", "interrupted_hold": "중간에 뗐어요",
}

var chart: Chart
var judge: Judge
var village: Village
var song_progress: Progress
var font: Font
var time := 0.0
var ambient := 0.0
var count_visible := false
var count_phase := 0.0
var village_mood := 0.0
var gameplay := false
var score_mode := false
var reduced_effects := false
var gifts: Array[Dictionary] = []
var departing_boxes: Dictionary = {}
# Entries before this one are over, so a long song costs the same at its end as at its start.
var first_entry := 0
var entry_clock := -INF
var notices: Array[Dictionary] = [{}, {}, {}]
var hit_timers: Array[float] = [0.0, 0.0, 0.0]
var accepted_hits: Array[bool] = [false, false, false]
var release_timers: Array[float] = [0.0, 0.0, 0.0]
var pad_down: Array[int] = [0, 0, 0]
var snow: Array[Vector4] = []
var departure := Vector2(360, 393)
var launch_timer := 0.0
var result_rank := -1
var result_started := 0.0
var pad_styles: Array[StyleBoxFlat] = []
var combo_style := StyleBoxFlat.new()
var combo_highlight := StyleBoxFlat.new()
var combo_flash := 0.0
# Hit-line bursts: a press answers at once, a release answers by grade.
const PRESS_BURST := 0.26
const RELEASE_BURST := 0.42
const CALLOUT_TIME := 0.85
const MAX_BURSTS := 8
# The grade in big letters where the note just ended, between the line and the pads.
const VERDICT_TIME := 0.62
const VERDICT_Y := 972.0
const WAVE_TIME := 0.55
const FLINCH_TIME := 0.24
var bursts: Array[Dictionary] = []
var pad_push: Array[float] = [0.0, 0.0, 0.0]
var wave_left := 0.0
var wave_tint := GOLD
var flinch: Array[float] = [0.0, 0.0, 0.0]
var callout := ""
var callout_tint := GOLD
var callout_left := 0.0
var launch_power := 1.0
# The road's notes are gathered first and drawn kind by kind: every box, every outline, every glyph, every word.
# Going note by note would switch pictures for each one, and every switch is another trip to the graphics chip.
const CAPTION_SIZES: Array[int] = [26, 40, 62]
var box_corners := PackedVector2Array()
var box_colors := PackedColorArray()
var box_order := PackedInt32Array()
var outlines: Array[Array] = []
var gathering := false
var caption_at := Transform2D.IDENTITY
var glyph_queue: Array[Array] = []
var word_queue: Array[Array] = []
var mark_queue: Array[Array] = []
static var widths := {}
var fever_style := StyleBoxFlat.new()
var rest_style := StyleBoxFlat.new()
# What is being painted right now. The picture is split into layers, back to front: this node (snow, sleigh dust), the
# road, everything that moves on it, the panels, and the words on top. Panels are painted only when they change.
var pen: CanvasItem = self
var road := Still.new()
var moving := Node2D.new()
var panel := Still.new()
var progress_line := Still.new()
var measure_box := Still.new()
var pads: Array[Still] = [Still.new(), Still.new(), Still.new()]
var rest_box := Still.new()
var words := Node2D.new()

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var rng := RandomNumberGenerator.new()
	rng.seed = 638
	for i in range(26 if Quality.low else 72):
		snow.append(Vector4(rng.randf(), rng.randf(), rng.randf_range(0.35, 1.0), rng.randf_range(0.0, TAU)))
	for i in range(PAD_NAMES.size()):
		var style := StyleBoxFlat.new()
		style.set_border_width_all(2)
		style.set_corner_radius_all(24)
		style.shadow_color = Color("#090c21")
		style.shadow_size = 4
		style.shadow_offset = Vector2(0.0, 5.0)
		pad_styles.append(style)
	combo_style.bg_color = Color("#181c37f4")
	combo_style.border_color = Color("#877caa")
	combo_style.set_border_width_all(2)
	combo_style.set_corner_radius_all(15)
	combo_highlight.set_border_width_all(2)
	combo_highlight.set_corner_radius_all(11)
	fever_style.set_border_width_all(2)
	fever_style.set_corner_radius_all(16)
	rest_style.bg_color = Color("#18373eea")
	rest_style.border_color = Color("#89ccbf")
	rest_style.set_border_width_all(2)
	rest_style.set_corner_radius_all(21)

	for layer: Node2D in [road, moving, panel, progress_line, measure_box, pads[0], pads[1], pads[2], rest_box, words]:
		layer.hide()
		add_child(layer)
	moving.draw.connect(paint_on.bind(moving, draw_moving))
	words.draw.connect(paint_on.bind(words, draw_words))

func paint_on(canvas: CanvasItem, painter: Callable) -> void:
	pen = canvas
	painter.call()
	pen = self

## Paints a panel again when `now`, everything it shows, has changed.
func keep(layer: Still, now: Array, painter: Callable) -> void:
	layer.show_as(now, paint_on.bind(painter))

## How finely a panel follows a changing amount: 저사양 repaints in larger steps.
func fine(amount: float) -> float:
	return snappedf(amount, 0.2 if Quality.low else 0.02)

func clear_effects() -> void:
	gifts.clear()
	count_visible = false
	departing_boxes.clear()
	entry_clock = INF
	notices = [{}, {}, {}]
	hit_timers.fill(0.0)
	accepted_hits.fill(false)
	release_timers.fill(0.0)
	launch_timer = 0.0
	combo_flash = 0.0
	bursts.clear()
	pad_push.fill(0.0)
	callout_left = 0.0
	wave_left = 0.0
	flinch.fill(0.0)
	launch_power = 1.0
	result_rank = -1

func touch(pad: int, accepted: bool) -> void:
	hit_timers[pad] = 0.21 if accepted else 0.08
	accepted_hits[pad] = accepted
	pad_push[pad] = 1.0

func burst_press(lane: int, exact: bool) -> void:
	add_burst({"lane": lane, "age": 0.0, "life": PRESS_BURST, "rank": 4 if exact else 1, "press": true,
		"tint": IVORY if exact else LANE_ACCENTS[tone(lane)]})

func add_burst(burst: Dictionary) -> void:
	if bursts.size() >= MAX_BURSTS:
		bursts.pop_front()
	bursts.append(burst)

func call_out(text: String, tint: Color) -> void:
	callout = text
	callout_tint = tint
	callout_left = CALLOUT_TIME

## A band of light runs up the road from the hit line: a new combo level, fever, a finished song.
func start_wave(tint: Color) -> void:
	wave_tint = tint
	wave_left = WAVE_TIME

func show_judgment(result: Dictionary) -> void:
	var lane: int = result.get("pad", result["lane"])
	if notices[lane].get("id", -1) <= result["id"]:
		notices[lane] = {"id": result["id"], "grade": result["grade"], "accuracy": result["accuracy"],
			"hint": TIMING_HINTS.get(result.get("reason", ""), ""), "start": time, "until": time + 0.73}
		if Grades.delivered(result["grade"]):
			release_timers[lane] = 0.24
			var feedback: Dictionary = Grades.FEEDBACK[result["grade"]]
			add_burst({"lane": result["lane"], "age": 0.0, "life": RELEASE_BURST, "rank": feedback["rank"],
				"press": false, "tint": feedback["accent"]})
		else:
			flinch[lane] = FLINCH_TIME

func finish_box(note: Chart.Entry, missed := false) -> void:
	if score_mode or span_bounds(note).x >= size.y:
		return
	departing_boxes[note.id] = {"note": note, "from": time, "missed": missed}

func deliver(result: Dictionary, fever := false) -> void:
	var grade: String = result["grade"]
	if grade == "miss":
		show_judgment(result)
		return
	launch_timer = 0.16
	launch_power = 1.0 + maxi(0, Grades.FEEDBACK[grade]["rank"]) * 0.35
	gifts.append({"id": result["id"], "lane": result["lane"], "grade": grade, "start": result["at"],
		"duration": Grades.FEEDBACK[grade]["flight"], "origin": departure,
		"landed_at": INF, "landing": village.target_point(result["id"], grade, size), "fever": fever})

func update_effects(delta: float) -> void:
	launch_timer = maxf(0.0, launch_timer - delta)
	combo_flash = move_toward(combo_flash, 0.0, delta * 3.3)
	callout_left = maxf(0.0, callout_left - delta)
	wave_left = maxf(0.0, wave_left - delta)
	for pad in range(flinch.size()):
		flinch[pad] = maxf(0.0, flinch[pad] - delta)
	for i in range(bursts.size() - 1, -1, -1):
		bursts[i]["age"] += delta
		if bursts[i]["age"] >= bursts[i]["life"]:
			bursts.remove_at(i)
	for pad in range(PAD_NAMES.size()):
		# A held pad stays partly sunk; a lifted one springs back.
		pad_push[pad] = move_toward(pad_push[pad], 0.55 if pad_down[pad] > 0 else 0.0, delta * 7.0)
	for id in departing_boxes.keys():
		if departing_bounds(departing_boxes[id]).x >= size.y:
			departing_boxes.erase(id)
	for pad in range(PAD_NAMES.size()):
		hit_timers[pad] = maxf(0.0, hit_timers[pad] - delta)
	for lane in range(columns()):
		release_timers[lane] = maxf(0.0, release_timers[lane] - delta)

func advance_gifts() -> Array[Dictionary]:
	var landings: Array[Dictionary] = []
	for i in range(gifts.size() - 1, -1, -1):
		var gift := gifts[i]
		var at: float = gift["start"] + gift["duration"]
		if time >= at and is_inf(gift["landed_at"]):
			gift["landed_at"] = time
			gift["landing"] = village.target_point(gift["id"], gift["grade"], size)
			landings.append(gift)
		if time >= gift["landed_at"] + Grades.FEEDBACK[gift["grade"]]["settle"]:
			gifts.remove_at(i)
	return landings

func _draw() -> void:
	pen = self
	draw_snow()
	if result_rank >= 0 and not reduced_effects:
		draw_result_fireworks()
	var showing := gameplay and chart != null
	for layer: Node2D in [road, moving, panel, progress_line, measure_box, pads[0], pads[1], pads[2], rest_box, words]:
		layer.visible = showing
	if not showing:
		return
	moving.queue_redraw()
	words.queue_redraw()
	road.visible = not score_mode
	if not score_mode:
		keep(road, [size], draw_road)
	if song_progress != null:
		var fever := song_progress.fever_active(time)
		var gauge := song_progress.gauge(time)
		keep(panel, [reduced_effects, song_progress.score, song_progress.combo, song_progress.combo_bonus_percent(), fine(combo_flash), fever,
			snappedf(gauge, 0.01), song_progress.fever_trigger_note >= 0 and time >= song_progress.fever_end,
			ceili(gauge * song_progress.fever_play_time / chart.beat_seconds) if fever else 0], draw_combo_hud)
	keep(progress_line, [roundi(clampf(time / chart.duration_seconds, 0.0, 1.0) * (300.0 if Quality.low else 1300.0))], draw_song_progress)
	measure_box.visible = not score_mode and not count_visible and time >= 0.0 and time < chart.duration_seconds
	if measure_box.visible:
		var beat := time / chart.beat_seconds
		keep(measure_box, [chart, floori(beat), fine(1.0 - smoothstep(0.02, 0.29, fposmod(beat, 1.0)))], draw_measure)
	keep_pads()

func draw_moving() -> void:
	if not score_mode:
		draw_track()
	if count_visible:
		draw_count_pulse()
	else:
		draw_house_beacon()
	draw_deliveries()

func draw_words() -> void:
	if not count_visible:
		for pad in range(PAD_NAMES.size()):
			draw_verdict(pad)
	draw_callout()

func draw_snow() -> void:
	var cold := maxf(-village_mood, 0.0)
	var warm := maxf(village_mood, 0.0)
	for point in snow:
		var depth := point.z
		var speed := (0.28 if reduced_effects else 1.0) * (15.0 + depth * 72.0)
		var y := fposmod(point.y * size.y + ambient * speed, size.y)
		var wind := sin(ambient * 0.52 + point.w)
		var x := fposmod(point.x * size.x + wind * (8.0 + 15.0 * depth + cold * 42.0), size.x)
		var tint := Color(0.89, 0.93, 1.0, 0.13 + depth * 0.38)
		var where := Vector2(x, y)
		var edge := absf(point.x - 0.5) > 0.32
		var lively := not reduced_effects and not Quality.low
		if lively and edge and cold > 0.13:
			var tail := Vector2(16.0, -8.0) * cold * depth
			Specks.line(pen, where, where + tail, Color("#9fb1cf", cold * depth * 0.46), 1.4)
		elif lively and edge and warm > 0.13 and depth > 0.67:
			var twinkle := 0.5 + 0.5 * sin(ambient * 2.8 + point.w)
			draw_sparkle(where, (3.1 + twinkle * 4.1) * warm, Color(GOLD, warm * (0.32 + twinkle * 0.44)))
		Specks.disc(pen, where, 0.55 + 1.8 * depth, tint)
	if reduced_effects:
		return
	for i in range(5 if Quality.low else 11):
		var age := fposmod(ambient * 0.62 + i * 0.138, 1.0)
		var side := -1.0 if i % 2 == 0 else 1.0
		var where := departure + Vector2(side*(18+i*5+27*age), -17+age*61)
		Specks.disc(pen, where, 2.2*(1.0-age)+0.4, Color(1.0,0.77,0.44,(1.0-age)*0.63))
	if gameplay and song_progress != null:
		draw_sleigh_trail()

func draw_sleigh_trail() -> void:
	var tier := song_progress.sleigh_tier
	var fever := song_progress.fever_active(time)
	var color := GOLD if tier == 2 or fever else Color("#a8daf6")
	var extra := 8 if fever else 0
	@warning_ignore("integer_division")
	var count := (tier * 6 + extra) / (2 if Quality.low else 1)
	for i in range(count):
		var age := fposmod(ambient * 1.19 + i * 0.17, 1.0)
		var side := -1.0 if i % 2 == 0 else 1.0
		var point := departure + Vector2(side * (18.0 + age * (64.0 + tier * 11.0)), age * (78.0 + tier * 19.0) - 8.0)
		draw_sparkle(point, (3.0 + tier * 1.4) * (1.0 - age), Color(color, (1.0 - age) * 0.82))

func draw_combo_hud() -> void:
	if song_progress == null:
		return
	var points := Rect2(21.0, 106.0, 170.0, 74.0)
	var streak := Rect2(191.0, 106.0, 188.0, 74.0)
	pen.draw_style_box(combo_style, Rect2(21.0, 106.0, size.x - 42.0, 74.0))
	Specks.line(pen, Vector2(191.0, 119.0), Vector2(191.0, 167.0), Color(LILAC, 0.35), 1.4)
	Specks.line(pen, Vector2(379.0, 119.0), Vector2(379.0, 167.0), Color(LILAC, 0.35), 1.4)
	centered(font, points.get_center() + Vector2(0, -12.0), "점수", 19, LILAC)
	centered(font, points.get_center() + Vector2(0, 25.0), str(song_progress.score), 38, GOLD)
	var bonus := song_progress.combo_bonus_percent()
	var combo := song_progress.combo
	var ink := GOLD if combo > 0 else LILAC
	combo_highlight.bg_color = Color(ink, (0.12 if combo > 0 else 0.055) + combo_flash * 0.15)
	combo_highlight.border_color = Color(ink, (0.36 if combo > 0 else 0.15) + combo_flash * 0.43)
	pen.draw_style_box(combo_highlight, streak.grow(-5.0))
	var title := "콤보  +%d%%" % bonus if bonus > 0 else "콤보"
	centered(font, streak.get_center() + Vector2(0, -13.0), title, 18, ink)
	centered(font, streak.get_center() + Vector2(0, 27.0), str(combo),
		41 if reduced_effects else 41 + roundi(combo_flash * 11.0), IVORY.lerp(ink, combo_flash))
	draw_fever_gauge()

func draw_song_progress() -> void:
	var start := Vector2(23.0, 186.0)
	var width := size.x - 46.0
	var fraction := clampf(time / chart.duration_seconds, 0.0, 1.0)
	Specks.line(pen, start, start + Vector2(width, 0.0), Color(LILAC, 0.29), 4.0)
	if fraction > 0.0:
		Specks.line(pen, start, start + Vector2(width * fraction, 0.0), Color("#c9defb"), 4.0)
	for part in range(1, 4):
		var point := start + Vector2(width * part * 0.25, 0.0)
		pen.draw_line(point - Vector2(0, 2.0), point + Vector2(0, 2.0), Color(NIGHT, 0.82), 1.6)

func draw_fever_gauge() -> void:
	var fever := song_progress.fever_active(time)
	var fraction := song_progress.gauge(time)
	var spent := song_progress.fever_trigger_note >= 0 and time >= song_progress.fever_end
	var frame := Rect2(391.0, 111.0, size.x - 416.0, 62.0)
	var tint := GOLD if fever or fraction >= 0.80 else Color("#9de1ec")
	if spent:
		tint = Color("#c1b8d0")
	if fever:
		fever_style.bg_color = Color("#463039")
		fever_style.border_color = GOLD
		pen.draw_style_box(fever_style, frame)
	var caption := "피버 · 점수 ×2" if fever else "피버"
	var amount := "%d%%" % roundi(fraction * 100.0)
	if fever:
		var remaining_beats := ceili(fraction * song_progress.fever_play_time / chart.beat_seconds - 0.00001)
		amount = "%d박" % maxi(1, remaining_beats)
	elif spent:
		amount = "완료"
	var text_y := frame.position.y + 27.0
	pen.draw_string(font, Vector2(frame.position.x + 16.0, text_y), caption, HORIZONTAL_ALIGNMENT_LEFT, -1, 23, tint)
	var amount_width := width_of(font, amount, 22)
	pen.draw_string(font, Vector2(frame.end.x - 16.0 - amount_width, text_y), amount, HORIZONTAL_ALIGNMENT_LEFT, -1, 22, IVORY)
	var bar := Rect2(frame.position.x + 16.0, frame.position.y + 40.0, frame.size.x - 32.0, 11.0)
	pen.draw_rect(bar, Color("#313958"))
	var fill := Rect2(bar.position, Vector2(bar.size.x * fraction, bar.size.y))
	if fill.size.x > 0.0:
		pen.draw_rect(fill, tint.darkened(0.12))
		Specks.line(pen, fill.position + Vector2(0, 2.0), fill.position + Vector2(fill.size.x, 2.0),
			Color(tint.lightened(0.46), 0.72), 2.0)
	var count := Progress.FEVER_BEATS if fever else 5
	for segment in range(1, count):
		var x := bar.position.x + bar.size.x * segment / count
		Specks.line(pen, Vector2(x, bar.position.y), Vector2(x, bar.end.y), Color(0.08, 0.12, 0.21, 0.58), 2.0)

func draw_road() -> void:
	var distant := project_y(LOOK_AHEAD)
	var side_top := outer_at(distant)
	var side_bottom := outer_at(HIT)
	var middle := size.x * 0.5
	var road := corners(distant, HIT, -1, 1)
	var near_road := Color("#111a3bf4")
	var far_road := Color("#1825489c")
	pen.draw_polygon(road, PackedColorArray([far_road, far_road, near_road, near_road]))
	for side in [-1.0, 1.0]:
		var top_edge := Vector2(middle + side * side_top, distant)
		var bottom_edge := Vector2(middle + side * side_bottom, HIT)
		var edge: Color = LANE_ACCENTS[0] if side < 0.0 else LANE_ACCENTS[2]
		Specks.line(pen, top_edge, bottom_edge, Color(edge, 0.16), 12.0)
		Specks.line(pen, top_edge, bottom_edge, Color(edge, 0.54), 2.6)
	for lane in range(1, columns()):
		Specks.line(pen, Vector2(middle + side_top * edge_of(lane), distant), Vector2(middle + side_bottom * edge_of(lane), HIT), Color(IVORY, 0.48), 2.2)

func draw_track() -> void:
	var distant := project_y(LOOK_AHEAD)
	var side_bottom := outer_at(HIT)
	var middle := size.x * 0.5
	if not reduced_effects:
		draw_road_light(distant, middle)
	for box in departing_boxes.values():
		draw_departing_box(box)
	var approaching: Array[Chart.Entry] = []
	var at_line: Array[Chart.Entry] = []
	for index in range(first_open_entry(), chart.entries.size()):
		var note := chart.entries[index]
		if note.start > time + LOOK_AHEAD * chart.beat_seconds:
			break
		if judge.results.has(note.id):
			continue
		var retained := is_retained(note)
		if retained or judge.is_holding(note) or judge.can_resume(note, time):
			at_line.append(note)
		elif note.finish >= time - chart.beat_seconds * 0.20:
			approaching.append(note)
	for note in approaching:
		draw_span(note, false)
	for note in at_line:
		draw_span(note, true)
	flush_spans()

	var current_beat := time / chart.beat_seconds
	var first_tick := maxi(0, ceili(current_beat * 2.0))
	for tick in range(first_tick, floori((current_beat + LOOK_AHEAD) * 2.0) + 1):
		var y := project_y(tick * 0.5 - current_beat)
		var alpha := lerpf(0.12, 0.46, clampf((y-distant) / (HIT-distant), 0.0, 1.0))
		var span := outer_at(y)
		var tint := Color(0.83, 0.77, 0.97, alpha)
		if tick % 2 == 0:
			var bar_line := tick % (chart.beats_per_measure * 2) == 0
			if bar_line:
				Specks.line(pen, Vector2(middle-span,y), Vector2(middle+span,y), Color(NIGHT, alpha * 1.9), 6.0)
			Specks.line(pen, Vector2(middle-span,y), Vector2(middle+span,y),
				Color(GOLD, 0.36 + alpha * 1.02) if bar_line else tint, 3.1 if bar_line else 1.5)
		elif y < HIT - 2.0:
			Specks.dashes(pen, Vector2(middle - span, y), span, tint, 1.3)
			Specks.dashes(pen, Vector2(middle, y), span, tint, 1.3)
	gathering = true
	for note in approaching:
		draw_caption(note, false)
	for note in at_line:
		draw_caption(note, true)
	gathering = false
	flush_captions()

	var beat_distance := absf(current_beat - roundf(current_beat))
	var pulse := clampf(1.0 - beat_distance * 5.0, 0.0, 1.0)
	Specks.line(pen, Vector2(middle-side_bottom,HIT+4.0), Vector2(middle+side_bottom,HIT+4.0), Color(NIGHT, 0.68), 12.0)
	Specks.line(pen, Vector2(middle-side_bottom,HIT), Vector2(middle+side_bottom,HIT),
		Color(1.0,0.62,0.25,0.30+pulse*0.19), 16.0)
	Specks.line(pen, Vector2(middle-side_bottom,HIT), Vector2(middle+side_bottom,HIT), GOLD.lerp(IVORY,pulse), 5.0)
	var lane_span := side_bottom * 2.0 / columns()
	for lane in range(columns()):
		var x := middle + side_bottom * edge_of(lane)
		var strike := hit_timers[lane] / 0.21 if accepted_hits[lane] else 0.0
		if strike > 0.0:
			Specks.line(pen, Vector2(x,HIT+4.0), Vector2(x+lane_span,HIT+4.0), Color(LANE_ACCENTS[tone(lane)], strike), 8.0)
		if release_timers[lane] > 0.0:
			var bloom := 1.0 - release_timers[lane] / 0.24
			var center := Vector2(x + lane_span * 0.5, HIT + 10)
			pen.draw_arc(center, 11.0 + bloom * 30.0, 0.12, PI - 0.12, 18, Color(GOLD, (1.0-bloom)*0.75), 2.6, true)
	if not reduced_effects:
		for lane in range(columns()):
			if judge.active.has(lane):
				draw_hold_sparks(lane)
		for burst in bursts:
			draw_line_burst(burst)

## Fever turns the road's edges to gold with lights running down them on the beat; a wave sweeps up it.
func draw_road_light(distant: float, middle: float) -> void:
	if song_progress != null and song_progress.fever_active(time):
		var beat := 1.0 - fposmod(time / chart.beat_seconds, 1.0)
		for side in [-1.0, 1.0]:
			Specks.line(pen, Vector2(middle + side * outer_at(distant), distant), Vector2(middle + side * outer_at(HIT), HIT),
				Color(GOLD, 0.38 + 0.42 * beat * beat), 7.0)
			for i in range(4 if Quality.low else 8):
				var y := project_y(fposmod(i * LOOK_AHEAD / (4.0 if Quality.low else 8.0) - time / chart.beat_seconds, LOOK_AHEAD))
				var near := clampf((y - distant) / (HIT - distant), 0.0, 1.0)
				draw_sparkle(Vector2(middle + side * outer_at(y), y), 5.0 + near * 11.0, Color(IVORY.lerp(GOLD, 0.35), 0.35 + near * 0.6))
	if wave_left > 0.0:
		var t := 1.0 - wave_left / WAVE_TIME
		var y := lerpf(HIT, distant, 1.0 - pow(1.0 - t, 2.0))
		var span := outer_at(y)
		var fade := 1.0 - t * t
		for i in range(3):
			var trail := y + i * 15.0 * (1.0 - t)
			if trail <= HIT:
				Specks.line(pen, Vector2(middle - span, trail), Vector2(middle + span, trail),
					Color(wave_tint, fade * (0.85 - i * 0.26)), lerpf(15.0, 4.0, t) * (1.0 - i * 0.2))

func draw_verdict(pad: int) -> void:
	var notice: Dictionary = notices[pad]
	if notice.is_empty():
		return
	var age := time - float(notice["start"])
	if age < 0.0 or age >= VERDICT_TIME:
		return
	var feedback: Dictionary = Grades.FEEDBACK[notice["grade"]]
	var rank := maxi(0, int(feedback["rank"]))
	var fade := clampf((VERDICT_TIME - age) / 0.20, 0.0, 1.0)
	var pop := 1.0 if reduced_effects else 1.0 + (0.22 + rank * 0.08) * pow(maxf(0.0, 1.0 - age / 0.13), 2.0)
	var rise := 0.0 if reduced_effects else 18.0 * (1.0 - pow(1.0 - age / VERDICT_TIME, 3.0))
	var where := Vector2(lane_center(pad), VERDICT_Y - rise)
	var px := (38 + rank * 3) * 2 / maxi(columns(), 2) + (4 if columns() > 2 else 0)
	var word: String = feedback["label"]
	var width := width_of(font, word, px)
	pen.draw_set_transform(where, 0.0, Vector2.ONE * pop)
	pen.draw_string_outline(font, Vector2(-width * 0.5, 0.0), word, HORIZONTAL_ALIGNMENT_LEFT, -1, px, 12, Color(NIGHT, fade * 0.92))
	pen.draw_string(font, Vector2(-width * 0.5, 0.0), word, HORIZONTAL_ALIGNMENT_LEFT, -1, px, Color(feedback["accent"], fade))
	pen.draw_set_transform(Vector2.ZERO)
	if rank >= 4 and not reduced_effects:
		for side in [-1.0, 1.0]:
			draw_sparkle(where + Vector2(side * (width * 0.5 + (24.0 if columns() < 3 else 13.0)), -14.0), (12.0 + 8.0 * sin(age * 14.0)) * fade, Color(IVORY, fade))

## Going back in the song (practice, replaying a bar after a pause) starts the search over.
func first_open_entry() -> int:
	if time < entry_clock:
		first_entry = 0
	entry_clock = time
	var over := time - chart.beat_seconds
	while first_entry < chart.entries.size() and chart.entries[first_entry].finish < over \
			and (chart.entries[first_entry].lane < 0 or judge.results.has(chart.entries[first_entry].id)):
		first_entry += 1
	return first_entry

## How many columns this song is played in: two, or three in the trial.
func columns() -> int:
	return chart.lanes.size() if chart != null else 2

## Two columns use the first and last of the three colours and names.
func tone(lane: int) -> int:
	return lane if columns() > 2 else lane * 2

## Where a column begins across the road, from -1 at its left edge to 1 at its right.
func edge_of(lane: int) -> float:
	return -1.0 + 2.0 * lane / columns()

func lane_center(lane: int) -> float:
	return size.x * 0.5 + outer_at(HIT) * (edge_of(lane) + 1.0 / columns())

# Sparks grind off the lower edge of a held box into the dark below the line, clear of the notes.
func draw_hold_sparks(lane: int) -> void:
	var note: Chart.Entry = chart.entries[judge.active[lane]["id"]]
	if note.start > time:
		return
	var center := lane_center(lane)
	var half := outer_at(HIT) * 0.92 / columns()
	var edge := maxf(HIT, span_bounds(note).y)
	var sparks := 6 if Quality.low else 12
	for i in range(sparks):
		var turn := ambient * 2.4 + i * 0.137
		var age := fposmod(turn, 1.0)
		var seat := sin(floorf(turn) * 12.9898 + i * 78.233)
		var where := Vector2(center + seat * half * (1.0 + age * 0.15),
			edge + 4.0 + age * (34.0 + 44.0 * absf(sin(i * 1.7))))
		draw_sparkle(where, 10.0 * (1.0 - age) + 1.5, Color(HELD_FILL.lerp(IVORY, 0.4), 1.0 - age))

func draw_line_burst(burst: Dictionary) -> void:
	var t: float = burst["age"] / burst["life"]
	var fade := 1.0 - t
	var travel := 1.0 - pow(fade, 3.0)
	var rank: int = burst["rank"]
	var tint: Color = burst["tint"]
	var center := Vector2(lane_center(burst["lane"]), HIT)
	var half := outer_at(HIT) * 0.5
	if burst["press"]:
		# Light shoots from the pad to the line on the same frame, tying the finger to the note.
		# It stays below the line so it never washes out a note's label.
		var clear := Color(tint, 0.04 * fade)
		var glow := Color(tint, fade * fade * (0.34 + rank * 0.07))
		var pad := pad_rect(burst["lane"])
		pen.draw_polygon(PackedVector2Array([center + Vector2(-half, 6), center + Vector2(half, 6),
			Vector2(pad.end.x - 24.0, PAD_TOP), Vector2(pad.position.x + 24.0, PAD_TOP)]),
			PackedColorArray([glow, glow, clear, clear]))
	else:
		var ring := 24.0 + travel * (54.0 + rank * 15.0)
		pen.draw_set_transform(center, 0.0, Vector2(1.0, 0.42))
		draw_ring(Vector2.ZERO, ring, Color(tint, fade * 0.9), 2.0 + 5.0 * fade)
		if rank >= 4:
			draw_ring(Vector2.ZERO, ring * 0.66, Color(IVORY, fade * fade), 3.5)
		pen.draw_set_transform(Vector2.ZERO)
	var count := 6 + rank * 2 if burst["press"] else 4 + rank * 3
	if Quality.low:
		count = ceili(count * 0.5)
	# A press sprays below the line; a release bursts up from it. Better timing throws more and farther.
	var way := 1.0 if burst["press"] else -1.0
	for i in range(count):
		var angle := lerpf(PI * 0.06, PI * 0.94, (i + 0.5) / count) * way
		var reach := (58.0 + rank * 16.0) * (0.68 + 0.32 * absf(sin(i * 2.4 + rank)))
		var where := center + Vector2(cos(angle) * reach * 1.45, sin(angle) * reach) * travel + Vector2(0.0, 46.0 * t * t)
		draw_sparkle(where, (7.0 + rank * 1.8) * fade, Color(tint, fade))

func draw_callout() -> void:
	if callout_left <= 0.0:
		return
	var age := CALLOUT_TIME - callout_left
	var fade := clampf(callout_left / 0.25, 0.0, 1.0)
	var pop := 1.0 if reduced_effects else 1.0 + 0.45 * maxf(0.0, 1.0 - age / 0.14)
	pen.draw_set_transform(Vector2(size.x * 0.5, 246.0), 0.0, Vector2.ONE * pop)
	var width := width_of(font, callout, 44)
	pen.draw_string_outline(font, Vector2(-width * 0.5, 0.0), callout, HORIZONTAL_ALIGNMENT_LEFT, -1, 44, 12, Color(NIGHT, fade))
	centered(font, Vector2.ZERO, callout, 44, Color(callout_tint, fade))
	pen.draw_set_transform(Vector2.ZERO)

func draw_house_beacon() -> void:
	var id := village.current_target
	if id < 0 or not village.houses.has(id):
		return
	var chimney := village.target_point(id, "good", size)
	if chimney.y < HIT + 12.0 or chimney.y > PAD_TOP - 36.0:
		return
	var glow := 0.5 + sin(ambient * 7.0) * 0.5
	Specks.disc(pen, chimney, 10.0 + glow * 4.0, Color(GOLD, 0.16))
	draw_ring(chimney, 10.0 + glow * 2.0, Color(GOLD, 0.55), 2.0)

func draw_count_pulse() -> void:
	var center := Vector2(size.x * 0.5, SCORE_COUNT_CENTER if score_mode else COUNT_CENTER)
	var pulse := 1.0 - smoothstep(0.0, 0.50, count_phase)
	Specks.disc(pen, center, 67.0 + pulse * 7.0, Color("#212344e8"))
	pen.draw_arc(center, 66.0, 0.0, TAU, 48, Color(GOLD, 0.25), 3.0, true)
	pen.draw_arc(center, 66.0, -PI * 0.5, -PI * 0.5 + maxf(0.01, count_phase) * TAU, 40,
		Color(GOLD, 0.96), 4.0, true)

func draw_measure() -> void:
	if time < 0.0 or time >= chart.duration_seconds:
		return
	var beat := time / chart.beat_seconds
	var bar := floori(beat / chart.beats_per_measure)
	var first := bar * chart.beats_per_measure
	var pulse := 1.0 - smoothstep(0.02, 0.29, fposmod(beat, 1.0))
	var center := Vector2(size.x * 0.5, PAD_TOP - 27.0)
	var width := 111.0 + chart.beats_per_measure * 33.0
	var box := Rect2(center - Vector2(width * 0.5, 19.0), Vector2(width, 38.0))
	pen.draw_style_box(combo_style, box)
	centered(font, box.position + Vector2(51.0, 26.0), "%d마디" % (chart.first_measure + bar + 1), 22, IVORY)
	for i in range(chart.beats_per_measure):
		var point := Vector2(box.position.x + 108.0 + i * 33.0, center.y)
		var active := floori(beat) - first == i
		if active:
			Specks.disc(pen, point, 12.0 + pulse * 4.0, Color(GOLD, 0.19 + pulse * 0.50))
		centered(font, point + Vector2(0.0, 6.0), str(i + 1), 18, IVORY if active else LILAC.darkened(0.21))

func is_retained(note: Chart.Entry) -> bool:
	return time >= note.start and not judge.can_resume(note, time) and judge.awaits_input(note, time)

func departing_bounds(box: Dictionary) -> Vector2:
	return span_bounds(box["note"])

func draw_departing_box(box: Dictionary) -> void:
	var note: Chart.Entry = box["note"]
	var bounds := departing_bounds(box)
	if bounds.y - bounds.x < 0.8:
		return
	var blend := smoothstep(0.0, 0.12, time - float(box["from"]))
	var base: Color = NOTE_COLORS[tone(note.lane)] if box["missed"] else HELD_FILL
	var tint := base.lerp(Color("#aeb3d2"), blend * 0.72)
	var points := box_points(note, bounds)
	add_box(points, Color(tint, lerpf(0.86, 0.32, blend)))
	var edge := Color(tint.lightened(0.32), lerpf(0.86, 0.60, blend))
	for i in range(4):
		outlines.append([points[i], points[(i + 1) % 4], edge, 2.2])

func add_box(points: PackedVector2Array, fill: Color) -> void:
	var first := box_corners.size()
	box_corners.append_array(points)
	for i in range(4):
		box_colors.append(fill)
	box_order.append_array([first, first + 1, first + 2, first, first + 2, first + 3])

func draw_span(note: Chart.Entry, emphasized: bool) -> void:
	var bounds := span_bounds(note)
	var height := bounds.y - bounds.x
	if height < 0.8:
		return
	var holding := judge.is_holding(note)
	var waiting := judge.can_resume(note, time)
	var fill: Color = NOTE_COLORS[tone(note.lane)] if note.lane >= 0 else Color("#8ebcb7")
	var outline := Color("#efd3e8") if note.lane == 0 else Color("#eaf8cf") if tone(note.lane) == 1 else Color("#d7edfc")
	if note.lane < 0:
		outline = Color("#d2f7e6")
	if holding:
		fill = HELD_FILL
		outline = Color("#fff0a6")
	elif waiting:
		fill = Color("#9cbbad")
		outline = RECOVERY_INK
	elif emphasized:
		fill = fill.lightened(0.13)
	var visibility := smoothstep(0.8, 6.0, height)
	fill.a = (0.97 if emphasized else 0.91) * visibility
	outline.a = visibility
	var points := box_points(note, bounds)
	add_box(points, fill)
	outlines.append([points[0], points[3], outline, 3.4 if emphasized else 1.9])
	outlines.append([points[1], points[2], outline, 3.4 if emphasized else 1.9])
	if holding or waiting or (note.tick + note.ticks) % 2 == 0:
		outlines.append([points[0], points[1], Color(outline, 0.80 * visibility), 2.2 if holding or waiting else 1.4])
	if emphasized or note.tick % 2 == 0:
		outlines.append([points[3], points[2], outline, 3.6 if emphasized else 2.2])

func flush_spans() -> void:
	if not box_order.is_empty():
		RenderingServer.canvas_item_add_triangle_array(pen.get_canvas_item(), box_order, box_corners, box_colors)
	for edge in outlines:
		Specks.line(pen, edge[0], edge[1], edge[2], edge[3])
	box_corners.clear()
	box_colors.clear()
	box_order.clear()
	outlines.clear()

func flush_captions() -> void:
	for item in glyph_queue:
		pen.draw_set_transform_matrix(item[0])
		pen.draw_string(MUSIC_FONT, item[1], item[2], HORIZONTAL_ALIGNMENT_LEFT, -1, item[3], item[4])
	for item in word_queue:
		pen.draw_set_transform_matrix(item[0])
		pen.draw_string(font, item[1], item[2], HORIZONTAL_ALIGNMENT_LEFT, -1, item[3], item[4])
	for item in mark_queue:
		pen.draw_set_transform_matrix(item[0])
		(item[1] as Callable).call()
	pen.draw_set_transform(Vector2.ZERO)
	glyph_queue.clear()
	word_queue.clear()
	mark_queue.clear()

func put_glyph(where: Vector2, symbol: String, px: int, ink: Color) -> void:
	if gathering:
		glyph_queue.append([caption_at, where, symbol, px, ink])
	else:
		pen.draw_string(MUSIC_FONT, where, symbol, HORIZONTAL_ALIGNMENT_LEFT, -1, px, ink)

func put_word(where: Vector2, word: String, px: int, ink: Color) -> void:
	if gathering:
		word_queue.append([caption_at, where, word, px, ink])
	else:
		pen.draw_string(font, where, word, HORIZONTAL_ALIGNMENT_LEFT, -1, px, ink)

func put_mark(mark: Callable) -> void:
	if gathering:
		mark_queue.append([caption_at, mark])
	else:
		mark.call()

## Text widths never change for the same words and size, so each is measured once.
static func width_of(face: Font, words: String, px: int) -> float:
	var key := [face, words, px]
	if not widths.has(key):
		if widths.size() > 600:
			widths.clear()
		widths[key] = face.get_string_size(words, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
	return widths[key]

func held_progress(note: Chart.Entry) -> float:
	var holding := judge.is_holding(note)
	var hold: Dictionary = judge.active[note.lane] if holding else judge.interrupted[note.lane]
	var began := maxf(note.start, hold["pressed"])
	var end: float = hold["release_at"]
	var at: float = time if holding else hold["lifted_at"]
	return clampf((at - began) / maxf(0.01, end - began), 0.0, 1.0)

func draw_caption(note: Chart.Entry, emphasized: bool) -> void:
	var bounds := span_bounds(note)
	bounds.y = minf(bounds.y, HIT)
	var height := bounds.y - bounds.x
	if height < 28.0:
		return
	var y := (bounds.x + bounds.y) * 0.5
	var depth := clampf((y-HORIZON) / (HIT-HORIZON), 0.0, 1.0)
	var reach := outer_at(bounds.x)
	var lane_width := reach * 2.0 / columns()
	var center := size.x * 0.5
	if note.lane >= 0:
		center += reach * (edge_of(note.lane) + 1.0 / columns())
	var width := (reach * 2.0 if note.lane < 0 else lane_width) - 17.0
	var limit := 62 if emphasized else roundi(lerpf(22.0, 52.0, depth))
	var stacked := height >= 92.0
	var text_size := minf(limit, minf(height * (0.52 if stacked else 0.64), width * 0.235))
	if text_size < 16.0:
		return
	# Letters are kept at three sizes and scaled between them: a note coming closer would otherwise need new letters
	# painted at every size on its way.
	var painted: int = CAPTION_SIZES[-1]
	for candidate in CAPTION_SIZES:
		if text_size <= candidate:
			painted = candidate
			break
	var shrink := text_size / painted
	var progress := held_progress(note) if judge.is_holding(note) or judge.can_resume(note, time) else 1.0
	if stacked:
		var beat_width := minf(text_size * 0.46, 26.0)
		caption_at = Transform2D(0.0, Vector2.ONE * shrink, 0.0, Vector2(center, bounds.x + height * 0.36))
		draw_note_caption(note, Vector2.ZERO, painted, NOTE_INK, width / shrink)
		caption_at = Transform2D(0.0, Vector2(center, bounds.x + height * 0.76))
		put_mark(BeatMarks.draw.bind(pen, Vector2.ZERO, note.ticks, NOTE_INK, beat_width, progress, note.lane < 0))
	else:
		caption_at = Transform2D(0.0, Vector2.ONE * shrink, 0.0, Vector2(center, y))
		draw_note_caption(note, Vector2.ZERO, painted, NOTE_INK, width / shrink,
			minf(text_size * 0.42, 23.0) / shrink, progress)

func draw_note_caption(note: Chart.Entry, where: Vector2, text_size: int, ink: Color,
		max_width := INF, beat_width := 0.0, progress := 1.0) -> void:
	var rest := note.lane < 0
	var symbol := String.chr(note_symbol(note.ticks, rest))
	var glyph_size := roundi(text_size * (1.55 if note.ticks == 8 else 1.20))
	var glyph_width := width_of(MUSIC_FONT, symbol, glyph_size)
	var dotted := note.ticks in [3, 6]
	var gap := text_size * (0.37 if dotted else 0.20)
	var y_shift := 0.51
	if rest:
		y_shift = 0.31 if note.ticks in [4, 6] else 0.45 if note.ticks >= 8 else 0.50
	elif note.ticks == 8:
		y_shift = 0.14
	@warning_ignore("integer_division")
	var units := note.ticks / 2
	var number := str(units) if units > 0 else ""
	var half := note.ticks % 2 == 1
	var suffix := "박자 쉼" if rest else "박자"
	var suffix_size := maxi(15, roundi(text_size * 0.77))
	var digits := width_of(font, number, text_size)
	var tail_width := width_of(font, suffix, suffix_size)
	var fraction_width := text_size * 0.69 if half else 0.0
	var width := glyph_width + gap + digits + fraction_width + tail_width
	if width > max_width:
		return
	var marks_width := BeatMarks.span_width(note.ticks, beat_width)
	var marks_gap := text_size * 0.35
	var with_marks := beat_width > 0.0 and width + marks_width + marks_gap <= max_width
	var x := where.x - (width + (marks_width + marks_gap if with_marks else 0.0)) * 0.5
	put_glyph(Vector2(x, where.y + glyph_size * y_shift), symbol, glyph_size, ink)
	if dotted:
		# A note's dot sits beside its head, just above the head's middle (the head is the glyph's
		# bottom 0.27 em); a rest's dot stays at the rest's middle.
		var dot_y := where.y + text_size * 0.05 if rest else where.y + glyph_size * (y_shift - NOTE_DOT_RISE)
		put_mark(Specks.disc.bind(pen, Vector2(x + glyph_width + gap * 0.26, dot_y), maxf(1.4, text_size*0.061), ink))
	x += glyph_width + gap
	var baseline := where.y + text_size * 0.36
	if not number.is_empty():
		put_word(Vector2(x,baseline), number, text_size, ink)
	x += digits
	if half:
		draw_fraction(x, where.y, text_size, ink)
		x += fraction_width
	put_word(Vector2(x,baseline), suffix, suffix_size, ink)
	if with_marks:
		var marks_x := x + tail_width + marks_gap + marks_width * 0.5
		put_mark(BeatMarks.draw.bind(pen, Vector2(marks_x, where.y), note.ticks, ink, beat_width, progress, rest))

func draw_fraction(x: float, y: float, size_px: int, ink: Color) -> void:
	var small := maxi(7, roundi(size_px*0.60))
	put_word(Vector2(x,y-2.0), "1", small, ink)
	put_mark(Specks.bar.bind(pen, Vector2(x-1.0,y+1.0), Vector2(x+size_px*0.50,y+1.0), ink, 1.0))
	put_word(Vector2(x,y+small*0.93), "2", small, ink)

static func note_name(ticks: int, rest: bool) -> String:
	return NOTE_NAMES.get(ticks, "") + ("쉼표" if rest else "음표")

static func note_symbol(ticks: int, rest: bool) -> int:
	if rest:
		match ticks:
			1: return 0x1D13E
			2,3: return 0x1D13D
			4,6: return 0x1D13C
			_: return 0x1D13B
	match ticks:
		1: return 0x1D160
		2,3: return 0x1D15F
		4,6: return 0x1D15E
		_: return 0x1D15D

func pad_rect(pad: int) -> Rect2:
	var width := (size.x - (columns() + 1.0) * PAD_GAP) / columns()
	return Rect2(PAD_GAP + pad * (width + PAD_GAP), PAD_TOP, width, size.y - PAD_TOP - PAD_GAP)

func pad_at(where: Vector2) -> int:
	if where.x < 0.0 or where.x >= size.x or where.y < TOUCH_TOP or where.y >= size.y:
		return -1
	# Three narrower columns leave no dead strip between them: a touch in a gap goes to the nearest one.
	if columns() > 2:
		return int(where.x * columns() / size.x)
	if where.y < PAD_TOP:
		if absf(where.x - size.x * 0.5) < PAD_GAP * 0.5:
			return -1
		return 0 if where.x < size.x * 0.5 else 1
	for pad in range(columns()):
		if pad_rect(pad).has_point(where):
			return pad
	return -1

func action_for_pad(note: Chart.Entry, resting: bool, primary := -1) -> PadAction:
	if note != null and judge.is_holding(note):
		var deadline: float = judge.active[note.lane]["release_at"]
		return PadAction.RELEASE if deadline - time <= 0.10 else PadAction.HELD
	if resting:
		return PadAction.REST
	if note == null:
		return PadAction.IDLE
	if judge.can_resume(note, time):
		return PadAction.REJOIN
	if time + Judge.EPSILON < note.start or not judge.awaits_input(note, time):
		return PadAction.UPCOMING
	if time >= note.finish:
		return PadAction.LATE
	if primary < 0 or primary == note.lane:
		return PadAction.READY
	return PadAction.LATE if note.start < time else PadAction.UPCOMING

func primary_pad(notes: Array[Chart.Entry]) -> int:
	var closest := INF
	var lane := -1
	for note in notes:
		if note == null or note.start > time + Judge.EPSILON or not judge.awaits_input(note, time) or judge.can_resume(note, time):
			continue
		var distance := absf(note.start - time)
		if distance < closest:
			closest = distance
			lane = note.lane
	return lane

func keep_pads() -> void:
	rest_box.hide()
	pads[2].visible = columns() > 2
	var rest := chart.rest_entry_at(time) if not count_visible else null
	var focus: Array[Chart.Entry] = []
	for pad in range(columns()):
		focus.append(null if count_visible else judge.pad_focus(pad, time, score_mode))
	var primary := primary_pad(focus) if not count_visible and not score_mode and rest == null else -1
	for pad in range(columns()):
		var note := focus[pad]
		var action_now := PadAction.IDLE if count_visible else action_for_pad(note, rest != null, primary)
		var notice := notices[pad]
		var fresh: bool = not notice.is_empty() and notice.get("until", 0.0) > time
		# The beat marks fill in eighths of a beat in 저사양, smoothly in 고사양.
		var filled := 1.0
		if note != null and (action_now in [PadAction.HELD, PadAction.RELEASE, PadAction.REJOIN]):
			filled = snappedf(held_progress(note), (0.25 if Quality.low else 0.04) / note.ticks)
		keep(pads[pad], [reduced_effects, chart, note.id if note != null else -1, action_now, filled, pad_down[pad] > 0, count_visible,
			fine(hit_timers[pad] / 0.21), fine(pad_push[pad]), flinch[pad] if not Quality.low else snappedf(flinch[pad], 0.03),
			notice["id"] if fresh else -1,
			[fine((time - float(notice["start"])) / 0.19) if time - float(notice["start"]) < 0.19 else 1.0, fine(clampf((notice["until"] - time) / 0.19, 0.0, 1.0))] if fresh else [],
			snappedf(time, 0.03) if action_now == PadAction.REJOIN else 0.0], draw_pad.bind(pad, note, action_now))
	if rest != null and judge.active.is_empty():
		keep(rest_box, [chart, rest.id, snappedf((time - rest.start) / rest.duration(), (0.25 if Quality.low else 0.04) / rest.ticks)],
			draw_rest_prompt.bind(rest))

func draw_pad(pad: int, note: Chart.Entry, action: PadAction) -> void:
	var rect := pad_rect(pad)
	var accent: Color = LANE_ACCENTS[tone(pad)]
	var holding := action in [PadAction.HELD, PadAction.RELEASE]
	var ready := action in [PadAction.READY, PadAction.REJOIN]
	var active := holding or ready
	var ink := GOLD if holding else RECOVERY_INK if action == PadAction.REJOIN else accent
	var flash := clampf(hit_timers[pad] / 0.21, 0.0, 1.0)
	var down := pad_down[pad] > 0
	var style := pad_styles[pad]
	var base: Color = PAD_COLORS[tone(pad)]
	var notice: Dictionary = notices[pad]
	var has_notice: bool = not notice.is_empty() and not count_visible and action in [PadAction.IDLE, PadAction.UPCOMING] \
		and notice.get("until", 0.0) > time
	style.bg_color = base.lerp(ink, (0.23 if active else 0.0) + (0.14 if down else 0.0))
	style.border_color = ink if active else Color(accent, 0.56)
	style.set_border_width_all(4 if active else 2)
	style.shadow_offset.y = 2.0 if down else 6.0
	if action == PadAction.REST:
		style.bg_color = base.darkened(0.31)
		style.border_color = Color(accent, 0.24)
	elif action == PadAction.LATE:
		style.border_color = Color(GOLD, 0.72)
	elif has_notice and not active:
		style.border_color = Grades.FEEDBACK[notice["grade"]]["accent"]
	var plate := rect.grow(-1.0 if active else -2.0)
	# The pad sinks like a real key and gives a little sideways, then springs back.
	var sink := (2.0 if down else 0.0) if reduced_effects else pad_push[pad] * 8.0
	plate.position.y += sink
	plate.size.y -= sink
	if not reduced_effects:
		plate = plate.grow_individual(-pad_push[pad] * 3.0, 0.0, -pad_push[pad] * 3.0, 0.0)
	# A note that got away: the pad shakes its head.
	if flinch[pad] > 0.0 and not reduced_effects:
		plate.position.x += sin(flinch[pad] * 78.0) * 7.0 * flinch[pad] / FLINCH_TIME
	pen.draw_style_box(style, plate)
	if active:
		var shine := Rect2(plate.position + Vector2(19, 9), Vector2(plate.size.x - 38, 4))
		pen.draw_rect(shine, Color(ink, 0.30 + flash * 0.52))
	if action == PadAction.REST:
		return
	var x := rect.get_center().x
	if note != null:
		var caption: String = PAD_PROMPTS.get(action, PAD_NAMES[tone(pad)] + " 다음 음")
		centered(font, Vector2(x, plate.position.y + 35.0), caption, 28 if active else 21, ink if active else LILAC)
		var y := plate.position.y + 80.0
		draw_note_caption(note, Vector2(x, y), 58 if active else 47, IVORY)
		var progress := held_progress(note) if holding or action == PadAction.REJOIN else 1.0
		BeatMarks.draw(pen, Vector2(x, plate.position.y + 121.0), note.ticks, IVORY if action == PadAction.RELEASE else ink, 30.0, progress)
		if action == PadAction.REJOIN:
			var hold: Dictionary = judge.interrupted[note.lane]
			var fraction := clampf(inverse_lerp(hold["lifted_at"], hold["resume_by"], time), 0.0, 1.0)
			var width := (plate.size.x - 46.0) * (1.0 - fraction)
			var center := Vector2(x, plate.end.y - 13.0)
			Specks.line(pen, center - Vector2(width * 0.5, 0.0), center + Vector2(width * 0.5, 0.0), RECOVERY_INK, 4.0)
		elif has_notice and not holding and not str(notice["hint"]).is_empty():
			draw_judgment(rect, notice, true)
		else:
			centered(font, Vector2(x, plate.end.y - 10.0), note_name(note.ticks, false), 17, Color(IVORY, 0.86))
	elif has_notice:
		centered(font, Vector2(x, rect.position.y + 49.0), PAD_NAMES[tone(pad)], 21, LILAC)
		draw_judgment(rect, notice)
	else:
		# The arrow points to the pad's own side; the middle one points up at its column.
		var aim := -PI * 0.5 if tone(pad) == 1 else PI if pad == 0 else 0.0
		var center := Vector2(x, rect.get_center().y - 17.0)
		pen.draw_polyline(PackedVector2Array([center + Vector2(-4, -11).rotated(aim), center + Vector2(9, 0).rotated(aim),
			center + Vector2(-4, 11).rotated(aim)]), Color(accent, 0.76), 3.4, true)
		centered(font, Vector2(x, rect.get_center().y + 38.0), PAD_NAMES[tone(pad)], 31, LILAC)

func draw_rest_prompt(rest: Chart.Entry) -> void:
	var center := size.x * 0.5
	var plate := Rect2(center - 220.0, PAD_TOP + 9.0, 440.0, size.y - PAD_TOP - 31.0)
	pen.draw_style_box(rest_style, plate)
	centered(font, Vector2(center, plate.position.y + 35.0), "쉼표 · 손 떼고 쉬기", 26, RECOVERY_INK)
	draw_note_caption(rest, Vector2(center, plate.position.y + 77.0), 53, IVORY)
	var progress := clampf((time - rest.start) / rest.duration(), 0.0, 1.0)
	BeatMarks.draw(pen, Vector2(center, plate.end.y - 32.0), rest.ticks, RECOVERY_INK, 33.0, progress, true)

func draw_judgment(rect: Rect2, notice: Dictionary, compact := false) -> void:
	var feedback: Dictionary = Grades.FEEDBACK[notice["grade"]]
	var rank: int = feedback["rank"]
	var tint: Color = feedback["accent"]
	var fade := clampf((notice["until"] - time) / 0.19, 0.0, 1.0)
	var pop := 0.0 if reduced_effects else 1.0 - smoothstep(0.0, 0.19, time - float(notice["start"]))
	var font_size := 18 if compact else 34 + maxi(rank, 0) + roundi(pop * (2.0 + maxi(rank, 0)))
	var baseline := Vector2(rect.get_center().x, rect.position.y + (163.0 if compact else 106.0))
	tint.a = fade
	var hint: String = notice["hint"]
	# The grade itself pops up by the line (draw_verdict); the pad adds how close it was and what to change.
	var caption: String = hint if compact else "정확도 %.1f%%" % notice["accuracy"] if rank >= 0 else feedback["label"]
	centered(font, baseline + Vector2(1.0, 2.0), caption, font_size, Color(0.08, 0.06, 0.16, 0.77 * fade))
	centered(font, baseline, caption, font_size, tint)
	if not compact and not hint.is_empty():
		centered(font, baseline + Vector2(0.0, 37.0), hint, 21, Color(IVORY, fade))
	if rank >= 3 and not compact and not reduced_effects:
		for side in [-1.0, 1.0]:
			draw_sparkle(baseline + Vector2(side * 131.0, -13.0), 5.0 + rank * pop, tint)

func draw_deliveries() -> void:
	for gift in gifts:
		var age := time - float(gift["start"])
		if age < 0.0:
			continue
		var target: Vector2 = gift["landing"]
		if village.houses.has(gift["id"]):
			target = village.target_point(gift["id"], gift["grade"], size)
		var fraction := clampf(age/float(gift["duration"]),0.0,1.0)
		var feedback: Dictionary = Grades.FEEDBACK[gift["grade"]]
		if is_inf(gift["landed_at"]):
			draw_falling_gift(gift, target, fraction, feedback)
		else:
			draw_landing(gift, target, time - float(gift["landed_at"]), feedback)

func draw_falling_gift(gift: Dictionary, target: Vector2, fraction: float, feedback: Dictionary) -> void:
	var origin: Vector2 = gift["origin"]
	var rank: int = feedback["rank"]
	var accent: Color = feedback["accent"]
	var wrapping: Color = feedback["wrap"]
	var fever: bool = gift["fever"]
	if fever:
		accent = Color("#fff1a6")
		wrapping = Color("#dfa83f")
	var drift := (-1.0 if gift["lane"] == 0 else 1.0) * lerpf(81.0, 48.0, rank / 4.0)
	if fraction < 0.27 and not reduced_effects:
		var launch := fraction / 0.27
		draw_ring(origin, 8.0 + launch * 18.0, Color(accent, (1.0 - launch) * 0.75), 2.4)
		for i in range(4):
			draw_sparkle(origin + Vector2.from_angle(0.5 + i * 1.7) * (8.0 + launch * 28.0),
				6.0 * (1.0 - launch), Color(accent, 1.0 - launch))
	if rank > 0 and fraction > 0.53:
		draw_ring(target, 8.0 + rank * 1.8, Color(accent, 0.28 + rank * 0.055), 2.5)
	for i in range(2 if reduced_effects else 4 if Quality.low else 7, 0, -1):
		var past := fraction - i * 0.034
		if past < 0.0:
			continue
		var spark := gift_position(origin, target, drift, past)
		var opacity := 0.67 - i * 0.067
		if spark.y > HIT or spark.y < HORIZON:
			draw_sparkle(spark, (5.2 - i * 0.43) * (1.35 if fever else 1.0), Color(accent, opacity))
		else:
			Specks.disc(pen, spark, 2.9 - i * 0.21, Color(accent, opacity * 0.52))
	var pos := gift_position(origin, target, drift, fraction)
	var width := gift_width(fraction, rank, fever)
	var tilt := sin(fraction * TAU) * (0.93 - rank * 0.11)
	draw_gift(pos, width, tilt, wrapping, accent, 1.0 if pos.y > HIT else 0.75)

func gift_width(progress: float, rank: int, fever: bool) -> float:
	var width := lerpf(12.0, 35.0 + rank * 3.2, smoothstep(0.0, 0.82, progress))
	if rank > 0:
		width = lerpf(width, 15.0, smoothstep(0.84, 1.0, progress))
	return width * (1.42 if fever else 1.0)

func draw_landing(gift: Dictionary, target: Vector2, age: float, feedback: Dictionary) -> void:
	var rank: int = feedback["rank"]
	var fade := clampf(1.0 - age / float(feedback["settle"]), 0.0, 1.0)
	var accent: Color = feedback["accent"]
	var fever: bool = gift["fever"]
	if fever:
		Specks.disc(pen, target, 13.0 + age * 44.0, Color(1.0, 0.83, 0.32, fade * fade * 0.32))
	if rank == 0:
		var bounce := sin(clampf(age / 0.18, 0.0, 1.0) * PI) * 12.0
		draw_gift(target + Vector2(0.0, -bounce), 30.0, 0.65, feedback["wrap"], accent, fade)
		accent = Color("#d6e1e9")
	else:
		var depth := clampf(age / 0.14, 0.0, 1.0)
		if rank == 1 and depth < 1.0 and village.houses.has(gift["id"]):
			var chimney := village.target_point(gift["id"], "good", size)
			draw_gift(target.lerp(chimney, depth) - Vector2(0, sin(depth * PI) * 16.0),
				lerpf(24.0, 11.0, depth) * (1.42 if fever else 1.0), 0.52 * (1.0 - depth),
				Color("#dfa83f") if fever else feedback["wrap"], accent, fade)
		var window_glow := village.window_point(gift["id"], size)
		var light := fade * smoothstep(0.015, 0.12, age)
		for i in range(3):
			Specks.disc(pen, window_glow, 21.0 + i * (12.0 + rank), Color(accent, light * (0.105 - i * 0.019)))
		if rank >= 2 and age < 0.17:
			draw_sparkle(target - Vector2(0.0, 3.0), (14.0 + rank * 3.0) * (1.0 - age / 0.17),
				Color(IVORY, fade * 0.90))
		for ring in range(rank - 1):
			var ring_age := age - ring * 0.056
			if ring_age >= 0.0:
				draw_ring(target, 7.0 + ring_age * (35.0 + rank * 6.0), Color(accent, fade * (0.76 - ring * 0.16)), 1.6 + rank * 0.25)
		if rank >= 3 and target.y > HIT + 30.0 and not reduced_effects:
			var offset := Vector2(-1.0 if gift["lane"] == 0 else 1.0, -0.28) * 41.0
			draw_firework(target + offset, age, float(feedback["settle"]), accent, 49.0 + rank * 7.0,
				(5 if Quality.low else 9) + rank + (4 if fever else 0))
	for i in range(2 if reduced_effects else 3 + rank if Quality.low else 4 + rank * 2):
		var angle := i * 2.399
		var distance := 5.0 + age * (38.0 + rank * 10.0)
		var bit := target + Vector2(cos(angle) * distance, sin(angle) * distance * 0.56 - age * 23.0)
		var tint := Color(accent, fade * 0.82)
		if rank >= 3 and i % 3 == 0:
			draw_sparkle(bit, (3.5 + rank) * fade, tint)
		else:
			Specks.disc(pen, bit, 1.3 + fade * 2.0, tint)

func draw_firework(where: Vector2, age: float, duration: float, tint: Color, reach: float, count: int) -> void:
	if age < 0.0 or age >= duration:
		return
	var t := age / duration
	var expansion := 1.0 - pow(1.0 - t, 2.5)
	var fade := (1.0 - t) * smoothstep(0.0, 0.12, t)
	for i in range(count):
		var direction := Vector2.from_angle(i * TAU / count + count * 0.32)
		var ray := direction * reach * (0.64 + 0.36 * absf(sin(float(i) * 1.83 + 0.9)))
		var tip := where + ray * expansion + Vector2(0.0, t * t * reach * 0.32)
		if gameplay and time >= 0.0 and tip.y < HIT + 10.0:
			continue
		Specks.line(pen, tip - ray * (0.11 * fade), tip, Color(tint, fade * 0.76), 1.3)
		draw_sparkle(tip, (3.2 if i % 3 == 0 else 2.0) * sqrt(fade), Color(tint.lightened(0.26), fade))

func draw_result_fireworks() -> void:
	var age := ambient - result_started
	var accent := Color("#ffdb84") if result_rank >= 3 else Color("#d7c9ff")
	var pulse_count := 2 + result_rank
	for i in range(pulse_count):
		var side := -1.0 if i % 2 == 0 else 1.0
		var center := Vector2(size.x * 0.5 + side * (236.0 - 11.0 * i), 196.0 + fposmod(i * 79.0, 223.0))
		var delay := i * 0.26
		draw_firework(center, age - delay, 0.92, accent.lerp(Color("#a9ecfa"), 0.63 * float(i % 2)),
			(39.0 + result_rank * 12.0) * (1.0 - i * 0.034), 8 + result_rank * 2)

## A circle line that spreads and fades. Large ones keep a drawn, sharp edge in 고사양.
func draw_ring(where: Vector2, radius: float, tint: Color, width: float) -> void:
	if Quality.low or radius < 26.0:
		Specks.ring(pen, where, radius, tint, width)
	else:
		pen.draw_arc(where, radius, 0.0, TAU, 32, tint, width, true)

func draw_sparkle(where: Vector2, radius: float, tint: Color) -> void:
	if radius < 0.9 or tint.a < 0.025:
		return
	Specks.star(pen, where, radius, tint)

func gift_position(origin: Vector2, target: Vector2, drift: float, fraction: float) -> Vector2:
	return Vector2(lerpf(origin.x, target.x, smoothstep(0.0, 1.0, fraction)) + sin(fraction * PI) * drift,
		lerpf(origin.y, target.y, pow(fraction, 1.67)) - sin(fraction * TAU) * 28.0 * (1.0 - fraction))

func draw_gift(where: Vector2, width: float, angle: float, tint: Color, ribbon: Color, alpha: float) -> void:
	pen.draw_set_transform(where,angle)
	var half := width*0.5
	tint.a = alpha
	ribbon.a = alpha
	Specks.block(pen, Rect2(-half - 2.3, -half - 1.0, width + 4.6, width + 4.0), Color(0.08, 0.04, 0.16, alpha * 0.74))
	Specks.block(pen, Rect2(-half,-half,width,width),tint)
	Specks.block(pen, Rect2(width * 0.31, -half, width * 0.19, width), tint.darkened(0.24))
	Specks.block(pen, Rect2(-half, width * 0.27, width, width * 0.105), ribbon.darkened(0.16))
	Specks.block(pen, Rect2(-half-2,-half-1,width+4,width*0.26),tint.lightened(0.16))
	Specks.block(pen, Rect2(-width*.10,-half-1,width*.20,width+1),ribbon)
	Specks.ring(pen, Vector2(-width * 0.14, -half - 2.0), width * 0.16, ribbon, 1.5)
	Specks.ring(pen, Vector2(width * 0.14, -half - 2.0), width * 0.16, ribbon, 1.5)
	pen.draw_set_transform(Vector2.ZERO)

func span_bounds(note: Chart.Entry) -> Vector2:
	# Adjacent entries share the same projected edge at their common chart time.
	var top := beat_edge_y(note.finish)
	var bottom := beat_edge_y(note.start)
	if note.lane < 0:
		return Vector2(minf(top, HIT), minf(bottom, HIT))
	return Vector2(top, minf(bottom, maxf(HIT, top) + BOX_TAIL_LENGTH))

func beat_edge_y(at: float) -> float:
	var elapsed := time - at
	if elapsed > 0.0:
		return HIT + elapsed * BOX_EXIT_SPEED
	return project_y(minf(LOOK_AHEAD, -elapsed / chart.beat_seconds))

func box_points(note: Chart.Entry, bounds: Vector2) -> PackedVector2Array:
	# Draw inside the beat edges so the neighboring outlines remain distinct.
	var inset := minf(3.0, (bounds.y - bounds.x) * 0.16)
	var points := corners(bounds.x + inset, bounds.y - inset, -1.0 if note.lane < 0 else edge_of(note.lane),
		1.0 if note.lane < 0 else edge_of(note.lane + 1))
	points[0].x += 2.5
	points[1].x -= 2.5
	points[2].x -= 2.5
	points[3].x += 2.5
	return points

func project_y(depth: float) -> float:
	return HORIZON + (HIT-HORIZON) / maxf(0.88,1.0 + depth * 0.243)

func outer_at(y: float) -> float:
	return minf(size.x * 0.5 - 12.0, HALF_WIDTH * (y - HORIZON) / (HIT - HORIZON))

func corners(top: float, bottom: float, left: float, right: float) -> PackedVector2Array:
	var center := size.x*0.5
	return PackedVector2Array([Vector2(center+left*outer_at(top),top),Vector2(center+right*outer_at(top),top),
		Vector2(center+right*outer_at(bottom),bottom),Vector2(center+left*outer_at(bottom),bottom)])

func centered(face: Font, where: Vector2, value: String, size_px: int, tint: Color) -> void:
	var width := width_of(face, value, size_px)
	pen.draw_string(face,where-Vector2(width*0.5,0),value,HORIZONTAL_ALIGNMENT_LEFT,-1,size_px,tint)
