extends RefCounted

const Specks = preload("res://modes/shared/specks.gd")
const GAP := 0.28

static func span_width(ticks: int, beat_width: float) -> float:
	return (ticks * 0.5 + maxf(0.0, ceili(ticks * 0.5) - 1) * GAP) * beat_width

# Notes count beats with solid Vs, rests with dotted ones (as in 선물펀치). A dotted V is dots on fixed points:
# both tips, the bottom and one midway on each arm, so it always reads whole; they light up as the beat passes.
static func draw(canvas: CanvasItem, center: Vector2, ticks: int, ink: Color, beat_width: float, progress := 1.0,
		dotted := false) -> void:
	var half_width := beat_width * 0.5
	var half_height := beat_width * 0.25
	var stroke := maxf(1.5, beat_width * 0.12)
	var left := center.x - span_width(ticks, beat_width) * 0.5
	var traced := clampf(progress, 0.0, 1.0) * ticks
	for beat in range(ceili(ticks * 0.5)):
		var first_tick := beat * 2
		var from := Vector2(left, center.y - half_height)
		var point := Vector2(left + half_width, center.y + half_height)
		var to := Vector2(left + beat_width, from.y)
		var remaining := minf(2.0, ticks - first_tick)
		var painted := clampf(traced - first_tick, 0.0, remaining)
		if dotted:
			var radius := maxf(1.5, stroke * 0.8)
			var dim_dot := Color(ink, ink.a * 0.30)
			for arm in range(ceili(remaining)):
				var start := from if arm == 0 else point
				var end := point if arm == 0 else to
				for step in range(3):
					if arm == 1 and step == 0:
						continue
					var t := step / 2.0
					var lit := painted > 0.0 and painted - arm >= t
					Specks.disc(canvas, start.lerp(end, t), radius, ink if lit else dim_dot)
			left += beat_width * (1.0 + GAP)
			continue
		if painted < remaining:
			var dim := Color(ink, ink.a * 0.30)
			canvas.draw_line(from, point, dim, stroke, true)
			if remaining > 1.0:
				canvas.draw_line(point, to, dim, stroke, true)
		if painted > 0.0:
			canvas.draw_line(from, from.lerp(point, minf(painted, 1.0)), ink, stroke, true)
			if painted > 1.0:
				canvas.draw_line(point, point.lerp(to, painted - 1.0), ink, stroke, true)
		left += beat_width * (1.0 + GAP)
