extends Control

const Specks = preload("res://modes/shared/specks.gd")
const Chart = preload("res://scripts/rhythm_chart.gd")
const Judge = preload("res://scripts/rhythm_judge.gd")
const BeatMarks = preload("res://scripts/beat_marks.gd")
const UI_FONT = preload("res://modes/shared/fonts.gd").BOLD
const MUSIC_FONT = preload("res://assets/fonts/music.ttf")
const LINE_STEP := 11.0
const BOTTOM_LINE := 96.0
const NATURAL_STEPS := [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]
const BLACK_KEYS := [1, 3, 6, 8, 10]
const E4_STEP := 37
const PAPER := Color("#17203b")
const INK := Color("#e9e4fc")
const GOLD := Color("#ffd385")
const REST := Color("#a5ded0")
# Note heads take the colour of the hand that plays them, matching the left and right pads.
const HANDS := [Color("#ffb3e1"), Color("#d3ee9c"), Color("#9fe4ff")]
const ROW_HEIGHT := 168.0

var chart: Chart
var judge: Judge
var time := 0.0
var panel := StyleBoxFlat.new()
var note_highlight := StyleBoxFlat.new()

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	panel.bg_color = PAPER
	panel.border_color = Color("#706393")
	panel.set_border_width_all(1)
	panel.set_corner_radius_all(19)
	note_highlight.set_corner_radius_all(9)

func _draw() -> void:
	if chart == null:
		return

	var bar_ticks := chart.beats_per_measure * 2
	var total_ticks := roundi(chart.duration_seconds * 2.0 / chart.beat_seconds)
	var current_tick := clampf(time * 2.0 / chart.beat_seconds, 0.0, total_ticks)
	var last_bar := maxi(0, ceili(total_ticks / float(bar_ticks)) - 1)
	var first_bar := mini(floori(current_tick / bar_ticks), last_bar)
	draw_style_box(panel, Rect2(0.0, 0.0, size.x, size.y if first_bar < last_bar else ROW_HEIGHT))
	draw_bar(first_bar, current_tick, true)
	if first_bar < last_bar:
		draw_line(Vector2(17, ROW_HEIGHT), Vector2(size.x - 17, ROW_HEIGHT), Color(INK, 0.18), 1.0)
		draw_set_transform(Vector2(0.0, ROW_HEIGHT))
		draw_bar(first_bar + 1, current_tick, false)
		draw_set_transform(Vector2.ZERO)

func draw_bar(bar: int, current_tick: float, current: bool) -> void:
	var bar_ticks := chart.beats_per_measure * 2
	var start_tick := bar * bar_ticks
	var end_tick := start_tick + bar_ticks
	var staff_left := 21.0
	var first_note_x := 109.0
	var end_x := size.x - 23.0
	var tick_width := (end_x - first_note_x) / bar_ticks
	var origin_y := ROW_HEIGHT if not current else 0.0
	var caption := "%d마디  ·  %s" % [chart.first_measure + bar + 1, "지금" if current else "다음"]
	draw_string(UI_FONT, Vector2(staff_left, 30.0), caption, HORIZONTAL_ALIGNMENT_LEFT, -1, 23, GOLD if current else INK)
	for i in range(5):
		var y := BOTTOM_LINE - i * LINE_STEP
		Specks.bar(self, Vector2(staff_left, y), Vector2(end_x, y), Color(INK, 0.40), 1.3)
	Specks.bar(self, Vector2(end_x, BOTTOM_LINE - 4.0 * LINE_STEP), Vector2(end_x, BOTTOM_LINE), INK, 1.8)
	draw_string(MUSIC_FONT, Vector2(28.0, BOTTOM_LINE + 7.0), String.chr(0x1D11E), HORIZONTAL_ALIGNMENT_LEFT, -1, 40, INK)
	draw_string(UI_FONT, Vector2(64.0, BOTTOM_LINE - 23.0), str(chart.beats_per_measure), HORIZONTAL_ALIGNMENT_LEFT, -1, 19, INK)
	draw_string(UI_FONT, Vector2(64.0, BOTTOM_LINE - 3.0), str(chart.beat_unit), HORIZONTAL_ALIGNMENT_LEFT, -1, 19, INK)
	Specks.bar(self, Vector2(first_note_x, 143.0), Vector2(end_x, 143.0), Color(INK, 0.24), 3.0)
	for tick in range(bar_ticks + 1):
		var x := first_note_x + tick * tick_width
		Specks.bar(self, Vector2(x, 143.0), Vector2(x, 143.0 + (8.0 if tick % 2 == 0 else 4.0)), Color(INK, 0.48), 1.6)
	if current and time >= 0.0:
		var x := first_note_x + clampf(current_tick - start_tick, 0.0, bar_ticks) * tick_width
		Specks.bar(self, Vector2(first_note_x, 143.0), Vector2(x, 143.0), GOLD, 3.2)
		Specks.bar(self, Vector2(x, 39.0), Vector2(x, 140.0), Color(GOLD, 0.47), 2.0)
		Specks.disc(self, Vector2(x, 143.0), 4.4, GOLD)

	var accidentals: Dictionary = {}
	for entry in chart.entries:
		if entry.tick + entry.ticks <= start_tick:
			continue
		if entry.tick >= end_tick:
			break
		var visible_ticks := mini(entry.tick + entry.ticks, end_tick) - maxi(entry.tick, start_tick)
		var note_x := first_note_x + maxi(0, entry.tick - start_tick) * tick_width
		var playing := time >= entry.start and time < entry.finish
		var holding := judge != null and judge.is_holding(entry)
		var color: Color = (REST if entry.pitch < 0 else GOLD) if playing or holding else (INK if entry.pitch < 0 else HANDS[entry.lane * 2 / (chart.lanes.size() - 1)])
		if (playing or holding) and not entry.extra:
			note_highlight.bg_color = Color(color, 0.19 if holding else 0.10)
			draw_style_box(note_highlight, Rect2(note_x - 14.0, 38.0, visible_ticks * tick_width + 10.0, 95.0))
		if entry.pitch < 0:
			draw_rest(entry.ticks, note_x, color)
		else:
			var key := entry.pitch % 12
			var step: int = floori(entry.pitch / 12.0) * 7 + NATURAL_STEPS[key] - E4_STEP
			var sharp := key in BLACK_KEYS
			draw_note(entry.ticks, step, note_x, color, origin_y)
			if sharp != accidentals.get(step, false):
				var center := Vector2(note_x - 15.0, BOTTOM_LINE - step * LINE_STEP * 0.5)
				var symbol := String.chr(0x266F if sharp else 0x266E)
				draw_string(MUSIC_FONT, center + Vector2(-5.5, 3.5), symbol, HORIZONTAL_ALIGNMENT_LEFT, -1, 20, color)
			accidentals[step] = sharp
		# Chord tones and holds under the melody share its beat marks.
		for tick in range(0, 0 if entry.extra else visible_ticks, 2):
			var length := mini(2, visible_ticks - tick)
			var x := note_x + (tick + length * 0.5) * tick_width
			var elapsed_ticks := current_tick - maxi(entry.tick, start_tick) - tick
			var progress := clampf(elapsed_ticks / length, 0.0, 1.0) if playing else 1.0
			BeatMarks.draw(self, Vector2(x, 126.0), length, color, 19.0, progress, entry.pitch < 0)

func draw_note(ticks: int, step: int, x: float, color: Color, origin_y: float) -> void:
	var center := Vector2(x, BOTTOM_LINE - step * LINE_STEP * 0.5)
	for ledger in range(-2, step - 1, -2):
		var y := BOTTOM_LINE - ledger * LINE_STEP * 0.5
		Specks.bar(self, Vector2(x - 11.0, y), Vector2(x + 11.0, y), color, 1.35)
	for ledger in range(10, step + 1, 2):
		var y := BOTTOM_LINE - ledger * LINE_STEP * 0.5
		Specks.bar(self, Vector2(x - 11.0, y), Vector2(x + 11.0, y), color, 1.35)
	draw_set_transform(center + Vector2(0, origin_y), -0.20, Vector2(1.44 if ticks == 8 else 1.25, 0.80))
	Specks.disc(self, Vector2.ZERO, 7.7, color)
	if ticks >= 4:
		Specks.disc(self, Vector2.ZERO, 4.6, PAPER)
	draw_set_transform(Vector2(0, origin_y))
	if ticks < 8:
		var direction := 1.0 if step >= 4 else -1.0
		var stem := center + Vector2(-direction * 7.8, 0.0)
		var tip := stem + Vector2(0.0, direction * 31.0)
		Specks.bar(self, stem, tip, color, 2.0)
		if ticks == 1:
			draw_polyline(PackedVector2Array([tip, tip + Vector2(8.0, -direction * 6.0),
				tip + Vector2(9.0, -direction * 13.0)]), color, 2.2, true)
	if ticks in [3, 6]:
		Specks.disc(self, center + Vector2(12.0, -2.0), 2.0, color)

func draw_rest(ticks: int, x: float, color: Color) -> void:
	var y := BOTTOM_LINE - 2.0 * LINE_STEP
	match ticks:
		1: draw_string(MUSIC_FONT, Vector2(x - 4.5, y + 13.0), String.chr(0x1D13E), HORIZONTAL_ALIGNMENT_LEFT, -1, 26, color)
		2, 3: draw_string(MUSIC_FONT, Vector2(x - 4.5, y + 13.0), String.chr(0x1D13D), HORIZONTAL_ALIGNMENT_LEFT, -1, 26, color)
		4, 6: draw_rect(Rect2(x - 6.0, y - 4.5, 12.0, 4.5), color)
		_: draw_rect(Rect2(x - 6.0, y - LINE_STEP, 12.0, 4.5), color)
	if ticks in [3, 6]:
		Specks.disc(self, Vector2(x + 10.0, y - 3.0), 2.0, color)
