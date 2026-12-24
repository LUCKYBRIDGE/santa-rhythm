extends RefCounted
## Small shapes (snow, sparks, dots, straight lines, beat mark arms) from one shared picture.
## A drawn circle or polygon is its own trip to the graphics chip, twice with smooth edges. Pictures from one sheet go
## together in one trip however many there are, which is what keeps a screen full of snow cheap on a phone.

# Each shape is painted at several sizes, so a small one is never shrunk far enough to flicker.
const SIZES: Array[int] = [2, 4, 8, 16, 32]
const MARGIN := 2
# Where each size's column starts on the sheet.
const LEFTS: Array[int] = [0, 8, 20, 40, 76]
# Canvas units to screen pixels on a large phone; picks the painted size that stays sharp there.
const SHARPNESS := 1.6
const LARGEST := 24.0

# Painted by tools/paint_specks.gd, smallest first in each row: discs, stars, level bars,
# the falling and rising arm of a V, and upright bars.
const SHEET = preload("res://assets/ui/specks.png")
const ROW := (32 + MARGIN) * 2
enum Shape { DISC, STAR, BAR, FALLING, RISING, UPRIGHT }
const ARM_REACH := 0.75

static func disc(canvas: CanvasItem, where: Vector2, radius: float, tint: Color) -> void:
	if radius > LARGEST:
		canvas.draw_circle(where, radius, tint, true, -1.0, true)
		return
	put(canvas, where, radius, tint, Shape.DISC)

## A four-pointed star, one point straight up.
static func star(canvas: CanvasItem, where: Vector2, radius: float, tint: Color) -> void:
	put(canvas, where, radius, tint, Shape.STAR)

## A straight line, level or upright. Safe inside any draw transform.
static func bar(canvas: CanvasItem, from: Vector2, to: Vector2, tint: Color, width: float) -> void:
	var level := level_for(width * 0.5)
	var reach := width * 0.5 * (SIZES[level] + MARGIN) / SIZES[level]
	var side := (SIZES[level] + MARGIN) * 2
	var low := from.min(to)
	var high := from.max(to)
	# Only the middle of the picture is stretched, so the soft edges stay along the line and not at its ends.
	if high.x - low.x < high.y - low.y:
		canvas.draw_texture_rect_region(SHEET, Rect2(low.x - reach, low.y, reach * 2.0, high.y - low.y),
			Rect2(LEFTS[level], ROW * Shape.UPRIGHT + side * 0.5 - 1.0, side, 2.0), tint)
	else:
		canvas.draw_texture_rect_region(SHEET, Rect2(low.x, low.y - reach, high.x - low.x, reach * 2.0),
			Rect2(LEFTS[level] + side * 0.5 - 1.0, ROW * Shape.BAR, 2.0, side), tint)

## A straight line at any angle. Turning uses the canvas transform and puts it back to none, so call it only outside one.
static func line(canvas: CanvasItem, from: Vector2, to: Vector2, tint: Color, width: float) -> void:
	var along := to - from
	if absf(along.x) < 0.01 or absf(along.y) < 0.01:
		bar(canvas, from, to, tint, width)
		return
	canvas.draw_set_transform(from, along.angle())
	bar(canvas, Vector2.ZERO, Vector2(along.length(), 0.0), tint, width)
	canvas.draw_set_transform(Vector2.ZERO)

## One 45° arm of a beat mark, `side` wide and high, drawn from its left end up to `part` of its length.
static func arm(canvas: CanvasItem, from: Vector2, side: float, rising: bool, tint: Color, part := 1.0) -> void:
	var half := side * 0.5 / ARM_REACH
	var level := level_for(half)
	var size := SIZES[level]
	var cell := (size + MARGIN) * 2.0
	var reach := half * (size + MARGIN) / size
	var middle := from + Vector2(side, -side if rising else side) * 0.5
	var cut := 1.0
	if part < 1.0:
		cut = (cell * 0.5 + size * ARM_REACH * (2.0 * part - 1.0)) / cell
	var place := Rect2(middle - Vector2(reach, reach), Vector2(reach, reach) * 2.0 * cut)
	var region := Rect2(LEFTS[level], ROW * (Shape.RISING if rising else Shape.FALLING), cell * cut, cell * cut)
	if rising:
		place.position.y += reach * 2.0 * (1.0 - cut)
		region.position.y += cell * (1.0 - cut)
	canvas.draw_texture_rect_region(SHEET, place, region, tint)

static func level_for(radius: float) -> int:
	var level := 0
	while level < SIZES.size() - 1 and SIZES[level] < radius * SHARPNESS:
		level += 1
	return level

static func put(canvas: CanvasItem, where: Vector2, radius: float, tint: Color, shape: Shape) -> void:
	var level := level_for(radius)
	var side := (SIZES[level] + MARGIN) * 2
	var reach := radius * (SIZES[level] + MARGIN) / SIZES[level]
	canvas.draw_texture_rect_region(SHEET, Rect2(where - Vector2(reach, reach), Vector2(reach, reach) * 2.0),
		Rect2(LEFTS[level], ROW * shape, side, side), tint)
