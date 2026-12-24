extends Control

const Specks = preload("res://modes/shared/specks.gd")
const Chart = preload("res://scripts/rhythm_chart.gd")
const Track = preload("res://scripts/track_view.gd")
const BeatMarks = preload("res://scripts/beat_marks.gd")
const UI = preload("res://modes/shared/fonts.gd").BOLD
const MUSIC = preload("res://assets/fonts/music.ttf")
const Kit = preload("res://modes/shared/ui_kit.gd")
const GOLD := Kit.GOLD
const CREAM := Kit.INK
const MUTED := Kit.INK_SOFT
const CARD_HEIGHT := 107.0

var chart: Chart
var notes: Array[int] = []
var rests: Array[int] = []
var card := Kit.flat(Kit.CARD, Kit.SMALL)
var meter_card := Kit.card(Kit.GOLD_DEEP)

func _ready() -> void:
	mouse_filter = MOUSE_FILTER_IGNORE

func configure(song: Chart) -> void:
	chart = song
	notes.clear()
	rests.clear()
	for entry in chart.entries:
		var group := rests if entry.lane < 0 else notes
		if not group.has(entry.ticks):
			group.append(entry.ticks)
	notes.sort()
	rests.sort()
	custom_minimum_size.y = 118.0 + group_height(notes) + group_height(rests)
	queue_redraw()

func group_height(group: Array[int]) -> float:
	return 0.0 if group.is_empty() else 43.0 + ceili(group.size() / 3.0) * (CARD_HEIGHT + 8.0)

func _draw() -> void:
	if chart == null:
		return
	draw_style_box(meter_card, Rect2(0.0, 0.0, size.x, 103.0))
	center_text(UI, Vector2(65.0, 44.0), str(chart.beats_per_measure), 42, CREAM)
	center_text(UI, Vector2(65.0, 86.0), str(chart.beat_unit), 42, CREAM)
	draw_line(Vector2(46.0, 52.0), Vector2(84.0, 52.0), GOLD, 1.8, true)
	draw_string(UI, Vector2(116.0, 33.0), "박자표  ·  한 마디에 %d박자" % chart.beats_per_measure,
		HORIZONTAL_ALIGNMENT_LEFT, -1, 30, GOLD)
	draw_string(UI, Vector2(116.0, 61.0), "%d분음표가 한 박자예요." % chart.beat_unit,
		HORIZONTAL_ALIGNMENT_LEFT, -1, 23, MUTED)
	BeatMarks.draw(self, Vector2(128.0, 83.0), 2, GOLD, 21.0)
	draw_string(UI, Vector2(151.0, 90.0), "1박자", HORIZONTAL_ALIGNMENT_LEFT, -1, 20, CREAM)
	BeatMarks.draw(self, Vector2(237.0, 83.0), 1, GOLD, 21.0)
	draw_string(UI, Vector2(254.0, 90.0), "반 박자", HORIZONTAL_ALIGNMENT_LEFT, -1, 20, CREAM)
	draw_group(notes, false, 118.0)
	draw_group(rests, true, 118.0 + group_height(notes))

func draw_group(group: Array[int], rest: bool, y: float) -> void:
	if group.is_empty():
		return
	var heading := "쉼표" if rest else "음표"
	draw_string(UI, Vector2(3.0, y + 28.0), heading, HORIZONTAL_ALIGNMENT_LEFT, -1, 27, GOLD)
	if rest:
		draw_string(UI, Vector2(70.0, y + 27.0), "이 동안은 누르지 않고 쉬어요", HORIZONTAL_ALIGNMENT_LEFT, -1, 21, MUTED)
	var width := (size.x - 16.0) / 3.0
	for i in range(group.size()):
		@warning_ignore("integer_division")
		var top := y + 43.0 + i / 3 * (CARD_HEIGHT + 8.0)
		var left := (i % 3) * (width + 8.0)
		var ticks := group[i]
		var dotted := ticks in [3, 6]
		var label := Track.note_name(ticks, rest)
		draw_style_box(card, Rect2(left, top, width, CARD_HEIGHT))
		var icon := String.chr(Track.note_symbol(ticks, rest))
		var glyph_y := top + (69.0 if ticks == 8 or (rest and ticks >= 4) else 57.0)
		center_text(MUSIC, Vector2(left + 34.0, glyph_y), icon, 48, GOLD)
		if dotted:
			var dot_y := top + 60.0 if rest else glyph_y - 48.0 * Track.NOTE_DOT_RISE
			Specks.disc(self, Vector2(left + 47.0, dot_y), 2.4, GOLD)
		var label_x := left + width * 0.64
		center_text(UI, Vector2(label_x, top + 35.0), label, 22, CREAM)
		draw_length(Vector2(label_x, top + 57.0), ticks)
		BeatMarks.draw(self, Vector2(label_x, top + 91.0), ticks, GOLD, 16.0, 1.0, rest)

func draw_length(where: Vector2, ticks: int) -> void:
	var whole := floori(ticks * 0.5)
	if ticks % 2 == 0:
		center_text(UI, where + Vector2(0, 8), "%d박자" % whole, 26, GOLD)
		return
	var x := where.x - (34.0 if whole > 0 else 27.0)
	if whole > 0:
		center_text(UI, Vector2(x, where.y + 9.0), str(whole), 26, GOLD)
		x += 20.0
	center_text(UI, Vector2(x, where.y - 4.0), "1", 17, GOLD)
	draw_line(Vector2(x - 8.0, where.y + 1.0), Vector2(x + 8.0, where.y + 1.0), GOLD, 1.35, true)
	center_text(UI, Vector2(x, where.y + 17.0), "2", 17, GOLD)
	center_text(UI, Vector2(x + 39.0, where.y + 10.0), "박자", 23, GOLD)

func center_text(face: Font, where: Vector2, message: String, pixels: int, tint: Color) -> void:
	var width := face.get_string_size(message, HORIZONTAL_ALIGNMENT_LEFT, -1, pixels).x
	draw_string(face, where - Vector2(width * 0.5, 0.0), message, HORIZONTAL_ALIGNMENT_LEFT, -1, pixels, tint)
