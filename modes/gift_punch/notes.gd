extends RefCounted

const Specks = preload("res://modes/shared/specks.gd")
const MUSIC = preload("res://assets/fonts/music.ttf")
const NAMES := ["4분음표", "2분음표", "점2분음표", "온음표"]
const REST_NAMES := ["4분쉼표", "2분쉼표", "점2분쉼표", "온쉼표"]
const GLYPHS := [0x1D15F, 0x1D15E, 0x1D15E, 0x1D15D]
const REST_GLYPHS := [0x1D13D, 0x1D13C, 0x1D13C, 0x1D13B]
const INK := Color("#202039")

static func name_for(count: int, rest := false) -> String:
	return (REST_NAMES if rest else NAMES)[count - 1]

static func draw_glyph(canvas: CanvasItem, center: Vector2, count: int, height: int, rest := false, ink := INK) -> void:
	if rest:
		draw_rest(canvas, center, count, height, ink)
		return
	var symbol := String.chr(GLYPHS[count - 1])
	# The whole note is only a small oval in the font, so it is drawn larger to match the others.
	var font_size := roundi(height * 1.45) if count == 4 else height
	var width := MUSIC.get_string_size(symbol, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
	var x := center.x - (width + (9.0 if count == 3 else 0.0)) * 0.5
	var y := center.y + (height * 0.16 if count == 4 else height * 0.36)
	canvas.draw_string(MUSIC, Vector2(x, y), symbol, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, ink)
	if count == 3:
		Specks.disc(canvas, Vector2(x + width + 4.0, y - height * 0.12), height * 0.066, ink)

# Half and whole rests sit on (half) or hang from (whole) a short staff line so the two shapes read apart.
# Sized like the notes beside them; the dotted half's dot sits close to its block, and the group is centered.
# web/shell.html draws the same shapes in SVG for the punch guide.
static func draw_rest(canvas: CanvasItem, center: Vector2, count: int, height: int, ink: Color) -> void:
	if count == 1:
		var symbol := String.chr(REST_GLYPHS[0])
		var font_size := roundi(height * 1.12)
		var width := MUSIC.get_string_size(symbol, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
		canvas.draw_string(MUSIC, Vector2(center.x - width * 0.5, center.y + height * 0.38), symbol,
			HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, ink)
		return
	var h := float(height)
	var block := Vector2(h * 0.66, h * 0.3)
	var line_half := h * 0.58
	var dot_r := h * 0.08
	var dot_gap := h * 0.12
	# The dot ends about where the line does, so the dotted rest stays centered without a shift.
	var x := center.x
	var line_y := center.y - block.y * 0.5 if count == 4 else center.y + block.y * 0.5
	var top := line_y if count == 4 else line_y - block.y
	canvas.draw_line(Vector2(x - line_half, line_y), Vector2(x + line_half, line_y), ink, maxf(2.0, h * 0.07), true)
	canvas.draw_rect(Rect2(Vector2(x - block.x * 0.5, top), block), ink)
	if count == 3:
		Specks.disc(canvas, Vector2(x + block.x * 0.5 + dot_gap + dot_r, top + block.y * 0.5), dot_r, ink)
