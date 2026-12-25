extends VBoxContainer

const Notes = preload("res://modes/gift_punch/notes.gd")
const GOLD := Color("#ffd299")
const MUTED := Color("#d1dbef")

class NoteTile extends Control:
	var required_hits: int

	func _draw() -> void:
		draw_style_box(get_theme_stylebox("panel", "Panel"), Rect2(Vector2.ZERO, size))
		Notes.draw_glyph(self, size * 0.5, required_hits, 42)

func _ready() -> void:
	add_theme_constant_override("separation", 9)
	add_child(caption("선물펀치 · 30초 도전", 35, GOLD))
	add_child(caption("V 수만큼 치면 열리고, 모은 선물이 늘어요.", 27, MUTED))
	for count in range(1, 5):
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 15)
		var tile := NoteTile.new()
		tile.required_hits = count
		tile.custom_minimum_size = Vector2(80, 63)
		var tile_style := StyleBoxFlat.new()
		tile_style.bg_color = Color("#f4e1b8")
		tile_style.set_corner_radius_all(12)
		var tile_theme := Theme.new()
		tile_theme.set_stylebox("panel", "Panel", tile_style)
		tile.theme = tile_theme
		row.add_child(tile)
		# Row reads: box → how many taps → what it adds to 모은 선물, the same 만 units as the result.
		var note_name := caption("%s   %d번" % ["V ".repeat(count).strip_edges(), count], 28, Color("#fff1d2"))
		note_name.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
		note_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(note_name)
		var hits := caption("선물 %d만" % count, 28, GOLD)
		hits.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		hits.custom_minimum_size.x = 150
		row.add_child(hits)
		add_child(row)
	add_child(caption("빈 곳을 누르면 장갑이 얼어요. 도둑은 꼭 잡아요!", 26, MUTED))

func caption(value: String, size_px: int, ink: Color) -> Label:
	var result := Label.new()
	result.text = value
	result.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	result.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	result.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	result.add_theme_color_override("font_color", ink)
	result.add_theme_font_size_override("font_size", size_px)
	return result
