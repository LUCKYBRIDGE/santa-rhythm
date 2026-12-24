# 사용법: Godot --headless --path . --script res://tools/paint_specks.gd
# 눈·반짝이에 쓰는 작은 원과 별 그림(assets/ui/specks.png)을 다시 만듭니다. 크기 목록은 modes/shared/specks.gd와 같습니다.
extends SceneTree
# Same as modes/shared/specks.gd, which cannot be loaded before the picture exists.
class Layout:
	const SIZES: Array[int] = [2, 4, 8, 16, 32]
	const MARGIN := 2
const STAR_WAIST := 0.26

func _initialize() -> void:
	var width := 0
	for size in Layout.SIZES:
		width += (size + Layout.MARGIN) * 2
	var row := (Layout.SIZES[-1] + Layout.MARGIN) * 2
	var image := Image.create_empty(width, row * 2, false, Image.FORMAT_RGBA8)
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
		left += side
	image.save_png("res://assets/ui/specks.png")
	quit()
