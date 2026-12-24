extends RefCounted
## Small round and star-shaped lights (snow, sparks, dots) from one shared picture.
## A drawn circle or polygon is its own trip to the graphics chip, twice with smooth edges. Pictures from one sheet go
## together in one trip however many there are, which is what keeps a screen full of snow cheap on a phone.

# Each shape is painted at several sizes, so a small one is never shrunk far enough to flicker.
const SIZES: Array[int] = [2, 4, 8, 16, 32]
const MARGIN := 2
# Canvas units to screen pixels on a large phone; picks the painted size that stays sharp there.
const SHARPNESS := 1.6
const LARGEST := 24.0

# Painted by tools/paint_specks.gd: discs in the top row, stars in the bottom row, smallest first.
const SHEET = preload("res://assets/ui/specks.png")

static func disc(canvas: CanvasItem, where: Vector2, radius: float, tint: Color) -> void:
	if radius > LARGEST:
		canvas.draw_circle(where, radius, tint, true, -1.0, true)
		return
	put(canvas, where, radius, tint, false)

## A four-pointed star, one point straight up.
static func star(canvas: CanvasItem, where: Vector2, radius: float, tint: Color) -> void:
	put(canvas, where, radius, tint, true)

static func put(canvas: CanvasItem, where: Vector2, radius: float, tint: Color, pointed: bool) -> void:
	var level := 0
	var left := 0
	while level < SIZES.size() - 1 and SIZES[level] < radius * SHARPNESS:
		left += (SIZES[level] + MARGIN) * 2
		level += 1
	var side := (SIZES[level] + MARGIN) * 2
	var reach := radius * (SIZES[level] + MARGIN) / SIZES[level]
	canvas.draw_texture_rect_region(SHEET, Rect2(where - Vector2(reach, reach), Vector2(reach, reach) * 2.0),
		Rect2(left, SHEET.get_height() / 2 if pointed else 0, side, side), tint)
