# 사용법: Godot --headless --path . --script res://tools/paint_specks.gd
# 눈·반짝이·선에 쓰는 작은 원, 별, 가로·세로 막대, V의 두 획, 얇고 굵은 고리, 점선 그림(assets/ui/specks.png)을 다시 만듭니다. 크기 목록은 modes/shared/specks.gd와 같습니다.
extends SceneTree
# Same as modes/shared/specks.gd, which cannot be loaded before the picture exists.
class Layout:
	const SIZES: Array[int] = [2, 4, 8, 16, 32]
	const MARGIN := 2
const STAR_WAIST := 0.26
# One arm of a beat mark V: from 0.75 of the cell's reach to the opposite 0.75, this thick (half width).
const ARM_REACH := 0.75
const ARM_HALF := 0.18
# Ring strokes as a share of the ring's size, thin and bold.
const RINGS := [0.12, 0.26]
# The dashed line at the bottom: this many pixels on, then off, along the whole sheet.
const DASH_ON := 7
const DASH_STEP := 12

func _initialize() -> void:
	var width := 0
	for size in Layout.SIZES:
		width += (size + Layout.MARGIN) * 2
	var row := (Layout.SIZES[-1] + Layout.MARGIN) * 2
	var image := Image.create_empty(width, row * 8 + 8, false, Image.FORMAT_RGBA8)
	image.fill(Color(1.0, 1.0, 1.0, 0.0))
	var left := 0
	var slope := STAR_WAIST / (1.0 - STAR_WAIST)
	var lean := 1.0 / sqrt(1.0 + slope * slope)
	for size in Layout.SIZES:
		var side := (size + Layout.MARGIN) * 2
		for y in range(side):
			for x in range(side):
				var from := Vector2(absf(x + 0.5 - side * 0.5), absf(y + 0.5 - side * 0.5))
				var round_cover := clampf(size - from.length() + 0.5, 0.0, 1.0)
				if round_cover > 0.0:
					image.set_pixel(left + x, y, Color(1.0, 1.0, 1.0, round_cover))
				# Distance inside the nearest edge, from a tip to the waist.
				var inside := ((size - maxf(from.x, from.y)) * slope - minf(from.x, from.y)) * lean
				var star_cover := clampf(inside + 0.5, 0.0, 1.0) if maxf(from.x, from.y) < size + 0.5 else 0.0
				if star_cover > 0.0:
					image.set_pixel(left + x, row + y, Color(1.0, 1.0, 1.0, star_cover))
				# A bar runs the whole width of its cell; only its long edges are soft.
				var bar_cover := clampf(size - from.y + 0.5, 0.0, 1.0)
				if bar_cover > 0.0:
					image.set_pixel(left + x, row * 2 + y, Color(1.0, 1.0, 1.0, bar_cover))
				var upright_cover := clampf(size - from.x + 0.5, 0.0, 1.0)
				if upright_cover > 0.0:
					image.set_pixel(left + x, row * 5 + y, Color(1.0, 1.0, 1.0, upright_cover))
				for kind in range(2):
					var half: float = size * RINGS[kind] * 0.5
					var ring_cover := clampf(half - absf(from.length() - (size - half)) + 0.5, 0.0, 1.0)
					if ring_cover > 0.0:
						image.set_pixel(left + x, row * (6 + kind) + y, Color(1.0, 1.0, 1.0, ring_cover))
				var at := Vector2(x + 0.5 - side * 0.5, y + 0.5 - side * 0.5)
				var tip := Vector2(size, size) * ARM_REACH
				for rising in range(2):
					var end := Vector2(tip.x, -tip.y) if rising == 1 else tip
					var near := Geometry2D.get_closest_point_to_segment(at, -end, end)
					var arm_cover := clampf(size * ARM_HALF - at.distance_to(near) + 0.5, 0.0, 1.0)
					if arm_cover > 0.0:
						image.set_pixel(left + x, row * (3 + rising) + y, Color(1.0, 1.0, 1.0, arm_cover))
		left += side
	for x in range(width):
		if x % DASH_STEP < DASH_ON:
			for y in range(2, 6):
				image.set_pixel(x, row * 8 + y, Color.WHITE)
	image.save_png("res://assets/ui/specks.png")
	quit()
