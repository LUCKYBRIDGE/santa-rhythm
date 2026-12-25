extends Control

signal gifts_landed(count: int)

const Specks = preload("res://modes/shared/specks.gd")
const Quality = preload("res://modes/shared/quality.gd")
const Still = preload("res://modes/shared/still.gd")
const Round = preload("res://modes/gift_punch/round.gd")
const Notes = preload("res://modes/gift_punch/notes.gd")
const FONT = preload("res://modes/shared/fonts.gd").DISPLAY
# Two columns of three on the portrait board: each box gets half the width, so it is drawn larger
# (BOX_SCALE) and its tap area is wide. The board runs from under the timer to the combo line;
# below that only Santa's back (head and shoulders) shows, with the sack on his shoulder.
const CENTERS := [Vector2(186, 326), Vector2(534, 326), Vector2(186, 624),
	Vector2(534, 624), Vector2(186, 922), Vector2(534, 922)]
const BOX_SCALE := 1.3
const HIT_SIZE := Vector2(300, 290)
const SANTA := Vector2(330, 1240)
const SANTA_SCALE := 0.74
const BAG_SCALE := 1.15
const COMBO_Y := 1098.0
const BAG := Vector2(540, 1222)
const TIMER_POINT := Vector2(362, 78)
const GOLD := Color("#ffe29e")
const CREAM := Color("#fff1d2")
const DANGER := Color("#ff6f6f")
const TIME_BLUE := Color("#9fe8ff")
# Wrap colors by required hits, then the frozen tint.
const COLORS := [Color("#c23a58"), Color("#1c8a7d"), Color("#3c66b0"), Color("#c98a1e"), Color("#53667d")]
const RIBBONS := [Color("#ffd0b8"), Color("#b8ffe2"), Color("#cfe0ff"), Color("#fff0b0"), Color("#a8c6d8")]
const REST_WRAP := Color("#283466")
const REST_RIBBON := Color("#e3ecff")
const THIEF_COAT := Color("#454c66")
const THIEF_SKIN := Color("#f3c9a0")
const THIEF_INK := Color("#1d2136")
const ESCAPE_MS := 620
const THIEF_CALL_MS := 1500
const IMPACT_MS := 220
const BURST_MS := 360
const HITSTOP_MS := 55
const SPAWN_MS := 300
const MAX_PARTICLES := 260
const LOW_MAX_PARTICLES := 90

var round_data: Round
# The same few ovals (shadows, fur, coat) are drawn every frame, so their corners are worked out once.
var ellipses := {}
var cutouts := {}
var box_place := Transform2D.IDENTITY
var strength_tier := 1
var reduced_effects := false
var now := 0
var last_now := 0
var displayed_gifts := 0
var flights: Array[Dictionary] = []
var streak_flights: Array[Dictionary] = []
var escapes: Array[Dictionary] = []
var thief_at := -100000
var frost: Array[Dictionary] = []
var impacts: Array[Dictionary] = []
var particles: Array[Dictionary] = []
var floaters: Array[Dictionary] = []
var seen := {}
var arrival_at := -1000
var arrival_count := 0
var miss_at := -1000
var miss_point := Vector2.ZERO
var combo_break_at := -1000
var streak_at := -1000
var streak_count := 0
var streak_bonus := 0
const STREAK_FLIGHT_MS := 620
var extend_at := -100000
var final_pulse_at := -100000
# Santa throws his weight at the box being hit, and each box tips away from the finger.
const LUNGE_MS := 190
var lunge_at := -1000
var lunge := Vector2.ZERO
var tips := {}
var countdown_text := ""
var countdown_at := -1000
var paper: StyleBoxFlat
var rest_paper: StyleBoxFlat
var counter: StyleBoxFlat
var rest_badge: StyleBoxFlat
var thief_badge: StyleBoxFlat
var rng := RandomNumberGenerator.new()
# What is being painted right now. The picture is split into layers, back to front: this node (snow), the edge glow,
# Santa, his bag, what flies behind the boxes, three layers for each box, and everything in front.
# Still layers are only moved from frame to frame and painted again when they change.
var pen: CanvasItem = self
var edge_glow := Still.new()
var santa := Still.new()
var bag := Still.new()
var behind := Node2D.new()
var shadows: Array[Still] = []
var crates: Array[Still] = []
var tags: Array[Still] = []
var front := Node2D.new()

func _ready() -> void:
	for slot in range(CENTERS.size()):
		shadows.append(Still.new())
		crates.append(Still.new())
		tags.append(Still.new())
	for layer: Node2D in [edge_glow, santa, bag, behind]:
		add_child(layer)
	for slot in range(CENTERS.size()):
		for layer: Still in [shadows[slot], crates[slot], tags[slot]]:
			layer.hide()
			add_child(layer)
	add_child(front)
	behind.draw.connect(paint_on.bind(behind, draw_behind))
	front.draw.connect(paint_on.bind(front, draw_front))
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	paper = surface(Color("#fbf3df"), Color("#fffaf0"), 14)
	paper.shadow_color = Color(0, 0, 0, 0.25)
	paper.shadow_size = 4
	paper.shadow_offset = Vector2(0, 3)
	rest_paper = surface(Color("#e8f1ff"), Color("#ffffff"), 14)
	rest_paper.shadow_color = Color(0, 0, 0, 0.3)
	rest_paper.shadow_size = 4
	rest_paper.shadow_offset = Vector2(0, 3)
	counter = surface(Color("#20233f"), Color("#d5d4e26e"), 10)
	rest_badge = surface(Color("#1a6f8f"), TIME_BLUE, 20)
	thief_badge = surface(Color("#a0394b"), GOLD, 20)
	rng.seed = 77

func paint_on(canvas: CanvasItem, painter: Callable) -> void:
	pen = canvas
	painter.call()
	pen = self

func reset(data: Round) -> void:
	round_data = data
	flights.clear()
	streak_flights.clear()
	escapes.clear()
	thief_at = -100000
	frost.clear()
	impacts.clear()
	particles.clear()
	floaters.clear()
	seen.clear()
	tips.clear()
	lunge_at = -1000
	displayed_gifts = 0
	arrival_count = 0
	arrival_at = -1000
	miss_at = -1000
	combo_break_at = -1000
	streak_at = -1000
	extend_at = -100000
	final_pulse_at = -100000
	now = 0
	last_now = 0
	advance(0)

func target_at(where: Vector2) -> Round.Gift:
	for gift in round_data.active:
		if Rect2(CENTERS[gift.slot] - HIT_SIZE * 0.5, HIT_SIZE).has_point(where):
			return gift
	return null

## Which of the six places a point is on, boxed or empty; -1 between and outside them.
func slot_at(where: Vector2) -> int:
	for slot in range(CENTERS.size()):
		if Rect2(CENTERS[slot] - HIT_SIZE * 0.5, HIT_SIZE).has_point(where):
			return slot
	return -1

## The combo bonus flies from the combo line into the bag and counts when it lands, like a box's gifts.
func seal_streak(bonus: int) -> void:
	streak_bonus = bonus
	streak_flights.append({"count": bonus, "start": now, "duration": STREAK_FLIGHT_MS})

func seal_open(gift: Round.Gift) -> void:
	if gift.rest:
		return
	flights.append({"gift": gift, "start": gift.last_hit_ms, "duration": 420 + 38 * (gift.required_hits - 1)})

func strike(point: Vector2, gift: Round.Gift, combo: int) -> void:
	var opened := gift.hits == gift.required_hits
	if impacts.size() >= 16:
		impacts.pop_front()
	var tint: Color = TIME_BLUE if gift.rest else RIBBONS[gift.required_hits - 1]
	impacts.append({"point": point, "start": gift.last_hit_ms, "duration": BURST_MS if opened else IMPACT_MS,
		"opened": opened, "ribbon": tint, "rest": gift.rest, "rotation": gift.hits * 0.73 + gift.slot * 0.39})
	var center: Vector2 = CENTERS[gift.slot]
	lunge_at = gift.last_hit_ms
	lunge = SANTA.direction_to(center) * (1.0 if opened else 0.6)
	if opened:
		tips.erase(gift.id)
	else:
		tips[gift.id] = clampf((point.x - center.x) / (HIT_SIZE.x * 0.5), -1.0, 1.0)
	if opened:
		if gift.rest:
			burst_stars(center, 18 + gift.required_hits * 6)
			floaters.append({"text": "+%d초" % (gift.bonus_ms() / 1000), "from": center + Vector2(0, -60),
				"to": TIMER_POINT, "start": now, "duration": 720, "color": TIME_BLUE, "size": 54})
		else:
			burst_confetti(center + Vector2(0, -40), 14 + gift.required_hits * 8, gift.required_hits)
			burst_strength(center + Vector2(0, -20))
			floaters.append({"text": "+%d" % gift.worth(), "from": center + Vector2(0, -70),
				"to": center + Vector2(0, -150), "start": now, "duration": 620, "color": GOLD,
				"size": 44 + gift.required_hits * 6})
	else:
		burst_sparks(point, 5 + gift.hits * 2, tint)
	if combo > 0 and combo % 10 == 0:
		streak_at = gift.last_hit_ms
		streak_count = combo
		burst_streak(combo)
		combo_break_at = -1000

func call_thief(at_ms: int) -> void:
	thief_at = at_ms

## The thief runs off the nearer side with his sack, and what he took leaves the counter at once.
func run_away(gift: Round.Gift, at_ms: int) -> void:
	escapes.append({"gift": gift, "start": at_ms})
	displayed_gifts -= gift.stolen
	if gift.stolen > 0:
		floaters.append({"text": "-%d" % gift.stolen, "from": BAG + Vector2(0, -60), "to": CENTERS[gift.slot],
			"start": at_ms, "duration": 900, "color": DANGER, "size": 60})

func freeze(gift: Round.Gift, at_ms: int) -> void:
	frost.append({"gift": gift, "start": at_ms})
	if not reduced_effects:
		for i in range(plenty(10)):
			spawn_particle("snow", CENTERS[gift.slot] + Vector2(rng.randf_range(-80, 80), rng.randf_range(-60, 60)),
				Vector2(rng.randf_range(-60, 60), rng.randf_range(-140, -20)), Color("#cfe7f6"), rng.randf_range(3, 6), 700)

func mark_miss(point: Vector2, at_ms: int, broken: bool) -> void:
	miss_point = point
	miss_at = at_ms
	if broken:
		combo_break_at = at_ms
		streak_at = -1000

func mark_extended() -> void:
	extend_at = now

func mark_final_second() -> void:
	final_pulse_at = now

func show_countdown(text: String, at_ms: int) -> void:
	countdown_text = text
	countdown_at = at_ms

func advance(at_ms: int) -> void:
	now = at_ms
	var delta := clampf((now - last_now) / 1000.0, 0.0, 0.05)
	last_now = now
	var landed := 0
	for index in range(flights.size() - 1, -1, -1):
		var flight := flights[index]
		if now >= flight.start + flight.duration:
			var box: Round.Gift = flight.gift
			arrival_count = arrival_count + box.worth() if now - arrival_at < 140 else box.worth()
			arrival_at = now
			displayed_gifts += box.worth()
			landed += box.worth()
			flights.remove_at(index)
			if not reduced_effects:
				for i in range(plenty(6 + box.required_hits * 2)):
					spawn_particle("spark", BAG + Vector2(rng.randf_range(-30, 30), -20),
						Vector2.from_angle(rng.randf_range(PI * 1.05, TAU - 0.1)) * rng.randf_range(120, 260),
						GOLD, rng.randf_range(2.5, 4.5), 420)
	for index in range(streak_flights.size() - 1, -1, -1):
		var bonus := streak_flights[index]
		if now >= bonus.start + bonus.duration:
			arrival_count = arrival_count + bonus.count if now - arrival_at < 140 else bonus.count
			arrival_at = now
			displayed_gifts += bonus.count
			landed += bonus.count
			streak_flights.remove_at(index)
	if landed > 0:
		gifts_landed.emit(landed)
	for index in range(frost.size() - 1, -1, -1):
		if now >= frost[index].start + 280:
			frost.remove_at(index)
	for index in range(escapes.size() - 1, -1, -1):
		if now >= escapes[index].start + ESCAPE_MS:
			escapes.remove_at(index)
	for index in range(impacts.size() - 1, -1, -1):
		if now >= impacts[index].start + impacts[index].duration + HITSTOP_MS:
			impacts.remove_at(index)
	for index in range(floaters.size() - 1, -1, -1):
		if now >= floaters[index].start + floaters[index].duration:
			floaters.remove_at(index)
	if round_data != null:
		for gift in round_data.active:
			if not seen.has(gift.id):
				seen[gift.id] = true
				if not reduced_effects:
					for i in range(plenty(8)):
						spawn_particle("snow", CENTERS[gift.slot] + Vector2(rng.randf_range(-90, 90), 84),
							Vector2(rng.randf_range(-90, 90), rng.randf_range(-120, -40)), Color("#e8f3ff"),
							rng.randf_range(2.5, 5.0), 480)
	update_particles(delta)
	queue_redraw()

func settled() -> bool:
	return flights.is_empty() and streak_flights.is_empty() and frost.is_empty() and escapes.is_empty()

# Particles -----------------------------------------------------------------

func spawn_particle(kind: String, at: Vector2, velocity: Vector2, tint: Color, size_px: float, life_ms: int) -> void:
	if particles.size() >= (LOW_MAX_PARTICLES if Quality.low else MAX_PARTICLES):
		particles.pop_front()
	particles.append({"kind": kind, "p": at, "v": velocity, "c": tint, "s": size_px, "life": life_ms / 1000.0,
		"age": 0.0, "r": rng.randf() * TAU, "spin": rng.randf_range(-9.0, 9.0)})

## 저사양 모드 throws half as many of everything, never none.
func plenty(count: int) -> int:
	return ceili(count * 0.5) if Quality.low else count

## Every tenth hit in a row: gold rings out from the combo line, larger each time it happens.
func burst_streak(combo: int) -> void:
	if reduced_effects:
		return
	var count := plenty(14 + mini(combo, 50) / 5 * 2)
	for i in range(count):
		spawn_particle("star" if i % 2 else "confetti", Vector2(360, COMBO_Y - 14.0), Vector2.from_angle(TAU * i / count)
			* Vector2(1.7, 1.0) * rng.randf_range(240, 420), combo_color(combo) if i % 3 else CREAM, rng.randf_range(7, 13), 700)

func burst_confetti(at: Vector2, count: int, hits: int) -> void:
	if reduced_effects:
		count = mini(count, 6)
	count = plenty(count)
	for i in range(count):
		var angle := rng.randf_range(-PI * 0.92, -PI * 0.08)
		var speed := rng.randf_range(260, 520) * (1.0 + hits * 0.08)
		var tint: Color = [COLORS[hits - 1].lightened(0.25), RIBBONS[hits - 1], GOLD, CREAM][i % 4]
		spawn_particle("confetti", at, Vector2.from_angle(angle) * speed, tint, rng.randf_range(7, 12), 900)
	for i in range(0 if reduced_effects or Quality.low else 10):
		spawn_particle("spark", at, Vector2.from_angle(TAU * i / 10.0) * rng.randf_range(300, 420), GOLD, 4.0, 300)

## 산타 힘 (planning/santa-gym.md): from body tier 3 an opened box throws gold glints, more from tier 6.
func burst_strength(at: Vector2) -> void:
	if reduced_effects or strength_tier < 3:
		return
	var count := plenty(14 if strength_tier >= 6 else 7)
	for i in range(count):
		spawn_particle("star", at, Vector2.from_angle(TAU * i / count + rng.randf_range(-0.15, 0.15)) * rng.randf_range(260, 460),
			GOLD if i % 3 else Color.WHITE, rng.randf_range(6, 11), 620)

func burst_stars(at: Vector2, count: int) -> void:
	if reduced_effects:
		count = mini(count, 6)
	count = plenty(count)
	for i in range(count):
		var angle := TAU * i / count + rng.randf_range(-0.2, 0.2)
		spawn_particle("star", at, Vector2.from_angle(angle) * rng.randf_range(200, 420),
			[TIME_BLUE, Color.WHITE, Color("#c6b8ff")][i % 3], rng.randf_range(7, 12), 760)

func burst_sparks(at: Vector2, count: int, tint: Color) -> void:
	if reduced_effects:
		return
	count = plenty(count)
	for i in range(count):
		spawn_particle("spark", at, Vector2.from_angle(rng.randf() * TAU) * rng.randf_range(160, 300), tint,
			rng.randf_range(2.0, 3.5), 220)

func update_particles(delta: float) -> void:
	for index in range(particles.size() - 1, -1, -1):
		var item := particles[index]
		item.age += delta
		if item.age >= item.life:
			particles.remove_at(index)
			continue
		match item.kind:
			"confetti":
				item.v = item.v * pow(0.08, delta) + Vector2(0, 900) * delta
				item.v.x += sin(item.age * 9.0 + item.r) * 40.0 * delta
			"star":
				item.v *= pow(0.03, delta)
			"snow":
				item.v = item.v * pow(0.2, delta) + Vector2(0, 160) * delta
			_:
				item.v *= pow(0.02, delta)
		item.p += item.v * delta
		item.r += item.spin * delta

func draw_particles() -> void:
	for item in particles:
		var fade: float = 1.0 - item.age / item.life
		var tint: Color = item.c
		match item.kind:
			"confetti":
				pen.draw_set_transform(item.p, item.r, Vector2(1.0, absf(sin(item.age * 11.0 + item.r)) * 0.8 + 0.2))
				Specks.block(pen, Rect2(-item.s * 0.5, -item.s * 0.3, item.s, item.s * 0.6), Color(tint, minf(1.0, fade * 2.0)))
				pen.draw_set_transform(Vector2.ZERO)
			"star":
				pen.draw_set_transform(item.p, item.r)
				Specks.star(pen, Vector2.ZERO, item.s * (0.6 + fade * 0.6), Color(tint, fade))
				pen.draw_set_transform(Vector2.ZERO)
			"snow":
				Specks.disc(pen, item.p, item.s * fade, Color(tint, fade * 0.85))
			_:
				var tail: Vector2 = item.v * 0.035
				Specks.line(pen, item.p, item.p - tail, Color(tint, fade), item.s)

func draw_star(center: Vector2, radius: float, angle: float, tint: Color) -> void:
	var points := PackedVector2Array()
	for i in range(8):
		var reach := radius if i % 2 == 0 else radius * 0.4
		points.append(center + Vector2.from_angle(angle + TAU * i / 8.0) * reach)
	pen.draw_colored_polygon(points, tint)

# Drawing ------------------------------------------------------------------

func _draw() -> void:
	if round_data == null:
		return
	if not reduced_effects:
		for i in range(8 if Quality.low else 24):
			var x := fposmod(37.0 + i * 143.0 + sin(now * 0.001 + i) * 21.0, 720.0)
			var y := fposmod(i * 163.0 + now * (0.026 + (i % 3) * 0.007), 960.0) + 228.0
			Specks.disc(pen, Vector2(x, y), 1.2 + (i % 3) * 0.7, Color(0.82, 0.91, 1.0, 0.52))
	draw_vignette()
	draw_santa()
	draw_bag()
	for slot in range(CENTERS.size()):
		shadows[slot].hide()
		crates[slot].hide()
		tags[slot].hide()
	for box in round_data.active:
		show_box(box)
	behind.queue_redraw()
	front.queue_redraw()

func draw_behind() -> void:
	var landed := now - arrival_at
	if landed >= 0 and landed < 470 and arrival_count > 0:
		centered("+%d" % arrival_count, BAG + Vector2(80, -20 - landed * 0.054), 34,
			Color(GOLD, 1.0 - landed / 470.0))
	for item in frost:
		var box: Round.Gift = item.gift
		var progress := clampf((now - item.start) / 280.0, 0.0, 1.0)
		if progress < 0.6:
			draw_frozen_box(box, 1.0 - progress * 0.68)
		if not reduced_effects:
			draw_burst(CENTERS[box.slot], Color("#a8dbf2"), progress, 1.2)
	for flight in flights:
		draw_flight(flight)
	for item in escapes:
		var box: Round.Gift = item.gift
		var progress := clampf((now - item.start) / float(ESCAPE_MS), 0.0, 1.0)
		var side := -1.0 if CENTERS[box.slot].x < 360.0 else 1.0
		var hop := 0.0 if reduced_effects else absf(sin(progress * PI * 4.0)) * 26.0
		pen.draw_set_transform(CENTERS[box.slot] + Vector2(side * progress * progress * 420.0, -hop), side * 0.12, Vector2.ONE * BOX_SCALE)
		draw_thief(box, false)
		pen.draw_set_transform(Vector2.ZERO)

func draw_front() -> void:
	if round_data == null:
		return
	for box in round_data.active:
		draw_box_life(Pose.new(self, box, false), box, false)
	for hit in impacts:
		draw_impact(hit)
	draw_particles()
	draw_floaters()
	var miss_age := now - miss_at
	if miss_age >= 0 and miss_age < 220:
		var fade := 1.0 - miss_age / 220.0
		var arm := 12.0 + miss_age * 0.03
		Specks.line(pen, miss_point + Vector2(-arm, -arm), miss_point + Vector2(arm, arm), Color(DANGER, fade * 0.8), 4.0)
		Specks.line(pen, miss_point + Vector2(arm, -arm), miss_point + Vector2(-arm, arm), Color(DANGER, fade * 0.8), 4.0)
	var break_age := now - combo_break_at
	if break_age >= 0 and break_age < 760:
		var drop := minf(break_age, 200.0) * 0.08
		centered("콤보 끊김", Vector2(360, COMBO_Y + 6.0 + drop), 34, Color("#ffbea8", 1.0 - break_age / 760.0))
	var streak_age := now - streak_at
	if streak_age >= 0 and streak_age < 700:
		var fade := clampf((700.0 - streak_age) / 200.0, 0.0, 1.0)
		var pop := 1.0 + 0.35 * maxf(0.0, 1.0 - streak_age / 140.0)
		pen.draw_set_transform(Vector2(360, COMBO_Y - minf(streak_age, 110.0) * 0.12), 0.0, Vector2.ONE * pop)
		centered("%d 콤보! 선물 +%d" % [streak_count, streak_bonus], Vector2.ZERO, 52, Color(combo_color(streak_count), fade), Color("#2a1631", fade))
		pen.draw_set_transform(Vector2.ZERO)
	var call_age := now - thief_at
	if call_age >= 0 and call_age < THIEF_CALL_MS:
		centered("도둑이다! 놓치면 선물을 가져가요", Vector2(360, COMBO_Y + 58.0), 36,
			Color(Color.WHITE, minf(1.0, (THIEF_CALL_MS - call_age) / 300.0)), Color("#2a1631", minf(1.0, (THIEF_CALL_MS - call_age) / 300.0)))
	draw_frozen_gloves()
	draw_countdown()

## While the gloves are frozen the whole board is iced over, and a ring at the empty place runs down to the thaw.
func draw_frozen_gloves() -> void:
	if not round_data.is_frozen(now) or round_data.finished:
		return
	pen.draw_rect(Rect2(-60, 150, 840, 1200), Color("#bfe6ff", 0.34))
	var at := Vector2(clampf(miss_point.x, 120.0, 600.0), clampf(miss_point.y, 280.0, 1000.0))
	var left := float(round_data.frozen_until_ms - now) / maxf(1.0, round_data.frozen_until_ms - round_data.frozen_from_ms)
	pen.draw_circle(at, 92.0, Color("#173a5c", 0.88))
	pen.draw_arc(at, 84.0, -PI * 0.5, -PI * 0.5 + TAU * clampf(left, 0.0, 1.0), 40, TIME_BLUE, 9.0)
	centered("꽁꽁!", at, 50, Color.WHITE)

func combo_color(combo: int) -> Color:
	if combo >= 40:
		return Color("#ff9ef0")
	if combo >= 20:
		return Color("#9ff3ff")
	return GOLD

func draw_vignette() -> void:
	var tint := Color.TRANSPARENT
	var remaining := round_data.remaining_ms()
	if remaining <= 5000 and remaining > 0 and not round_data.finished:
		var pulse := clampf(1.0 - (now - final_pulse_at) / 600.0, 0.0, 1.0)
		tint = Color(DANGER, 0.16 + 0.34 * pulse)
	var extend_age := now - extend_at
	if extend_age >= 0 and extend_age < 700:
		tint = Color(TIME_BLUE, 0.45 * (1.0 - extend_age / 700.0))
	elif round_data.combo >= 20 and tint.a == 0.0 and not reduced_effects:
		tint = Color(combo_color(round_data.combo), 0.10 + 0.04 * sin(now * 0.008))
	edge_glow.visible = tint.a > 0.0
	if edge_glow.visible:
		edge_glow.modulate = tint
		edge_glow.show_as(true, paint_on.bind(paint_edge_glow))

func paint_edge_glow() -> void:
	var tint := Color.WHITE
	var edge := 110.0
	var clear := Color(tint, 0.0)
	var w := 720.0
	var h := 1280.0
	pen.draw_polygon(PackedVector2Array([Vector2(0, 0), Vector2(w, 0), Vector2(w - edge, edge), Vector2(edge, edge)]),
		PackedColorArray([tint, tint, clear, clear]))
	pen.draw_polygon(PackedVector2Array([Vector2(0, h), Vector2(edge, h - edge), Vector2(w - edge, h - edge), Vector2(w, h)]),
		PackedColorArray([tint, clear, clear, tint]))
	pen.draw_polygon(PackedVector2Array([Vector2(0, 0), Vector2(edge, edge), Vector2(edge, h - edge), Vector2(0, h)]),
		PackedColorArray([tint, clear, clear, tint]))
	pen.draw_polygon(PackedVector2Array([Vector2(w, 0), Vector2(w, h), Vector2(w - edge, h - edge), Vector2(w - edge, edge)]),
		PackedColorArray([tint, tint, clear, clear]))

func draw_countdown() -> void:
	if countdown_text.is_empty():
		return
	var age := now - countdown_at
	if age < 0 or age > 520:
		return
	var t := age / 520.0
	var scale_at := 1.6 - 0.6 * minf(1.0, t * 4.0) + t * 0.15
	var fade := 1.0 if t < 0.6 else 1.0 - (t - 0.6) / 0.4
	pen.draw_set_transform(Vector2(360, 700), 0.0, Vector2.ONE * scale_at)
	var go := countdown_text.length() > 1
	centered(countdown_text, Vector2.ZERO, 120 if go else 150, Color(GOLD if go else CREAM, fade), Color("#1a1030", fade))
	pen.draw_set_transform(Vector2.ZERO)

func draw_floaters() -> void:
	for item in floaters:
		var t := clampf((now - item.start) / float(item.duration), 0.0, 1.0)
		var ease := 1.0 - pow(1.0 - t, 3)
		var at: Vector2 = item.from.lerp(item.to, ease)
		var pop := 1.0 + 0.4 * maxf(0.0, 1.0 - t * 5.0)
		var fade := 1.0 if t < 0.7 else 1.0 - (t - 0.7) / 0.3
		pen.draw_set_transform(at, 0.0, Vector2.ONE * pop)
		centered(item.text, Vector2.ZERO, item.size, Color(item.color, fade), Color("#1b1030", fade))
		pen.draw_set_transform(Vector2.ZERO)

# Santa seen from behind at the bottom edge: the player stands with him, facing the boxes.
# Only his red hat, white hair and shoulders show; he bobs gently and leans in when a gift lands.
func draw_santa() -> void:
	var since := now - arrival_at
	var pop := 0.0 if reduced_effects else clampf(1.0 - since / 240.0, 0.0, 1.0)
	var breath := 0.0 if reduced_effects else sin(now * 0.0021) * 2.5
	var reach := 0.0 if reduced_effects else pow(clampf(1.0 - (now - lunge_at) / float(LUNGE_MS), 0.0, 1.0), 2.0)
	santa.transform = Transform2D(pop * 0.03 + lunge.x * reach * 0.16, Vector2.ONE * SANTA_SCALE, 0.0,
		SANTA + Vector2(pop * 4.0, breath - sin(PI * pop) * 5.0) + lunge * reach * 26.0)
	santa.show_as(true, paint_on.bind(paint_santa))

func paint_santa() -> void:
	var coat := Color("#b3263c")
	var coat_shade := Color("#7d1628")
	var fur := Color("#f4efe6")
	var fur_shade := Color("#cdc5b8")
	# Shoulders and back of the coat, running off the bottom of the screen, with a seam down the back.
	pen.draw_colored_polygon(ellipse(Vector2(0, 52), Vector2(206, 96)), coat)
	pen.draw_colored_polygon(PackedVector2Array([Vector2(-7, 0), Vector2(7, 0), Vector2(4, 160), Vector2(-4, 160)]), coat_shade)
	# Fur collar.
	pen.draw_colored_polygon(ellipse(Vector2(0, 2), Vector2(104, 33)), fur_shade)
	pen.draw_colored_polygon(ellipse(Vector2(0, -3), Vector2(100, 29)), fur)
	# White hair at the back of the head, beard tufts poking out at both sides.
	for side in [-1.0, 1.0]:
		Specks.disc(pen, Vector2(side * 58.0, -14.0), 21.0, fur_shade)
		Specks.disc(pen, Vector2(side * 56.0, -17.0), 19.0, fur)
	# Hair: a soft white mass, wider at the bottom where it meets the collar, with curls along its edge.
	pen.draw_colored_polygon(ellipse(Vector2(0, -46), Vector2(60, 46)), Color("#e9e3d8"))
	pen.draw_colored_polygon(ellipse(Vector2(0, -22), Vector2(72, 30)), Color("#e9e3d8"))
	for i in range(7):
		var x := -60.0 + i * 20.0
		Specks.disc(pen, Vector2(x, -8.0 - absf(x) * 0.12), 13.0, Color("#e9e3d8"))
	pen.draw_arc(Vector2(0, -30), 40.0, PI * 0.15, PI * 0.85, 12, Color(fur_shade, 0.7), 2.5, true)
	# Red hat flopping to the right, white brim and pom-pom.
	var hat := PackedVector2Array([Vector2(-66, -92), Vector2(-58, -140), Vector2(-26, -176), Vector2(20, -182),
		Vector2(62, -162), Vector2(100, -126), Vector2(106, -108), Vector2(72, -112), Vector2(66, -92)])
	pen.draw_colored_polygon(hat, coat)
	pen.draw_colored_polygon(PackedVector2Array([Vector2(26, -178), Vector2(62, -162), Vector2(100, -126),
		Vector2(106, -108), Vector2(72, -112), Vector2(40, -108)]), coat_shade)
	pen.draw_line(Vector2(-44, -150), Vector2(-10, -172), Color(1, 1, 1, 0.22), 5.0, true)
	pen.draw_colored_polygon(ellipse(Vector2(0, -90), Vector2(74, 22)), fur_shade)
	pen.draw_colored_polygon(ellipse(Vector2(0, -94), Vector2(71, 19)), fur)
	Specks.disc(pen, Vector2(110, -104), 19.0, fur_shade)
	Specks.disc(pen, Vector2(108, -107), 17.0, fur)

func draw_bag() -> void:
	var since := now - arrival_at
	var pop := 0.0 if reduced_effects else clampf(1.0 - since / 240.0, 0.0, 1.0)
	var fullness := float(displayed_gifts) / (displayed_gifts + 14.0)
	var bounce := sin(PI * pop)
	var anchor := BAG + Vector2(0, -bounce * 15.0 + fullness * 7.0)
	if not reduced_effects and pop > 0.0:
		pen.draw_arc(anchor + Vector2(0, 12), 48.0 + (1.0 - pop) * 48.0, PI, TAU, 14 if Quality.low else 28,
			Color(GOLD, pop * 0.77), 2.5 + 2.2 * pop, true)
		draw_burst(anchor + Vector2(0, -12), GOLD, 1.0 - pop, 0.62)
	bag.transform = Transform2D(0.0, Vector2(1.0 + pop * 0.21 + fullness * 0.86,
		1.0 - pop * 0.13 + bounce * 0.13 + fullness * 0.44) * BAG_SCALE, 0.0, anchor)
	bag.show_as(displayed_gifts, paint_on.bind(paint_bag.bind(fullness)))

func paint_bag(fullness: float) -> void:
	Specks.disc(pen, Vector2(4, 14), 36, Color("#3a0a1640"))
	pen.draw_colored_polygon(PackedVector2Array([Vector2(-24, -31), Vector2(24, -31),
		Vector2(17, -9), Vector2(-17, -9)]), Color("#896636"))
	var visible_gifts := mini(5, ceili(displayed_gifts / 4.0))
	for i in range(visible_gifts):
		var x := (i - (visible_gifts - 1) * 0.5) * 12.0
		var y := -26.0 - fullness * 10.0 - (i % 2) * 8.0
		draw_parcel(Vector2(x, y), COLORS[i % 4], RIBBONS[i % 4], 0.46)
	var sack := PackedVector2Array([Vector2(-15, -15), Vector2(-29, 0), Vector2(-36, 19),
		Vector2(-31, 32), Vector2(-21, 40), Vector2(21, 40), Vector2(31, 32),
		Vector2(36, 19), Vector2(29, 0), Vector2(15, -15)])
	pen.draw_colored_polygon(sack, Color("#a0394b"))
	sack.append(sack[0])
	pen.draw_polyline(sack, Color("#f9cb91"), 2.0, true)
	pen.draw_line(Vector2(-27, 14), Vector2(-23, 25), Color("#d76362"), 3.0, true)
	pen.draw_line(Vector2(-20, -13), Vector2(19, -13), GOLD, 6.0, true)
	pen.draw_line(Vector2(14, -13), Vector2(28, 1), GOLD, 3.0, true)
	pen.draw_line(Vector2(14, -13), Vector2(29, -22), GOLD, 3.0, true)

func gradient_rect(rect: Rect2, top: Color, bottom: Color) -> void:
	pen.draw_polygon(PackedVector2Array([rect.position, Vector2(rect.end.x, rect.position.y), rect.end,
		Vector2(rect.position.x, rect.end.y)]), PackedColorArray([top, top, bottom, bottom]))

## A flat-coloured picture kept as triangles: many shapes that are always drawn together go out as one.
class Cutout:
	var corners := PackedVector2Array()
	var colors := PackedColorArray()
	var order := PackedInt32Array()

	func rect(area: Rect2, top: Color, bottom := top) -> void:
		var first := corners.size()
		corners.append_array([area.position, Vector2(area.end.x, area.position.y), area.end, Vector2(area.position.x, area.end.y)])
		colors.append_array([top, top, bottom, bottom])
		order.append_array([first, first + 1, first + 2, first, first + 2, first + 3])

	func frame(area: Rect2, width: float, tint: Color) -> void:
		rect(Rect2(area.position - Vector2.ONE * width * 0.5, Vector2(area.size.x + width, width)), tint)
		rect(Rect2(Vector2(area.position.x - width * 0.5, area.end.y - width * 0.5), Vector2(area.size.x + width, width)), tint)
		for x in [area.position.x, area.end.x]:
			rect(Rect2(x - width * 0.5, area.position.y + width * 0.5, width, area.size.y - width), tint)

	func shape(points: PackedVector2Array, tint: Color) -> void:
		var first := corners.size()
		corners.append_array(points)
		for i in range(points.size()):
			colors.append(tint)
		for index in Geometry2D.triangulate_polygon(points):
			order.append(first + index)

	func draw(canvas: RID) -> void:
		RenderingServer.canvas_item_add_triangle_array(canvas, order, corners, colors)

## The parts of a box that never change for its kind, cut out the first time that kind appears.
func draw_wrapping(part: String, box: Round.Gift, frozen: bool, wrap: Color, ribbon: Color, at: Vector2) -> void:
	var kind := box.required_hits + (10 if box.rest else 0) + (20 if frozen else 0)
	var pieces: Dictionary = cutouts.get_or_add(part, {})
	if not pieces.has(kind):
		pieces[kind] = cut_body(box, wrap, ribbon) if part == "body" else cut_lid(wrap, ribbon)
	# The lid rises as the box fills, so its picture is moved for a moment and then put back.
	if at == Vector2.ZERO:
		(pieces[kind] as Cutout).draw(pen.get_canvas_item())
	else:
		pen.draw_set_transform_matrix(box_place * Transform2D(0.0, at))
		(pieces[kind] as Cutout).draw(pen.get_canvas_item())
		pen.draw_set_transform_matrix(box_place)

func cut_body(box: Round.Gift, wrap: Color, ribbon: Color) -> Cutout:
	var cut := Cutout.new()
	var body := Rect2(-91, -50, 182, 136)
	cut.rect(body, wrap.lightened(0.16), wrap.darkened(0.30))
	cut.rect(Rect2(62, -50, 29, 136), Color(0, 0, 0, 0.16))
	cut.rect(Rect2(-14, -50, 28, 136), ribbon.darkened(0.08))
	cut.rect(Rect2(-14, -50, 5, 136), Color(1, 1, 1, 0.25))
	if box.required_hits == 2 and not box.rest:
		cut.rect(Rect2(-28, -50, 6, 136), ribbon)
		cut.rect(Rect2(22, -50, 6, 136), ribbon)
	cut.frame(body, 2.0, wrap.darkened(0.45))
	cut.rect(Rect2(-86, -42, 4, 112), Color(1, 1, 1, 0.22))
	return cut

func cut_lid(wrap: Color, ribbon: Color) -> Cutout:
	var cut := Cutout.new()
	var lid := Rect2(-99, 0, 198, 36)
	cut.rect(lid, wrap.lightened(0.30), wrap.lightened(0.02))
	cut.rect(Rect2(-99, 30, 198, 6), Color(0, 0, 0, 0.18))
	cut.frame(lid, 2.0, wrap.darkened(0.40))
	cut.rect(Rect2(-93, 3.5, 186, 3), Color(1, 1, 1, 0.32))
	cut.rect(Rect2(-15, 0, 30, 36), ribbon)
	if Quality.low:
		# 저사양: the bow is part of the lid and holds still.
		cut_bow(cut, Vector2(0, -4), ribbon)
	return cut

func cut_bow(cut: Cutout, at: Vector2, ribbon: Color) -> void:
	for side in [-1.0, 1.0]:
		cut.shape(bow_loop(at, side, 0.0, 1.12), ribbon.darkened(0.35))
		cut.shape(bow_loop(at, side, 0.0), ribbon)
		cut.shape(PackedVector2Array([at + Vector2(4 * side, 6), at + Vector2(22 * side, 30), at + Vector2(12 * side, 32), at + Vector2(0, 8)]),
			ribbon.darkened(0.12))

func bow_loop(at: Vector2, side: float, wiggle: float, grow := 1.0) -> PackedVector2Array:
	var loop := PackedVector2Array()
	for i in range(14):
		var t := TAU * i / 14.0
		var p := Vector2(cos(t) * 20.0 * grow + 18.0, sin(t) * 11.0 * grow)
		loop.append(at + p.rotated(-0.35 + wiggle) * Vector2(side, 1.0))
	return loop

## Where a box stands this moment, and how squashed, tipped and lifted it is.
class Pose:
	var frozen: bool
	var wrap: Color
	var ribbon: Color
	var remaining: float
	var elapsed: int
	var lift: float
	var origin: Vector2
	var tilt: float
	var squash: Vector2
	var spawn_scale := 1.0
	var drop := 0.0

	func _init(board, box: Round.Gift, is_frozen: bool) -> void:
		frozen = is_frozen
		var now: int = board.now
		var calm: bool = board.reduced_effects
		elapsed = now - box.last_hit_ms
		var impact := clampf(1.0 - elapsed / 160.0, 0.0, 1.0) if not frozen else 0.0
		var spawn_t := clampf((now - box.spawned_ms) / float(SPAWN_MS), 0.0, 1.0)
		var index := 4 if frozen else box.required_hits - 1
		wrap = COLORS[index]
		ribbon = RIBBONS[index]
		if box.rest and not frozen:
			wrap = REST_WRAP
			ribbon = REST_RIBBON
		if box.thief and not frozen:
			wrap = THIEF_COAT
			ribbon = GOLD
		remaining = clampf(float(box.deadline_ms - now) / maxf(1.0, box.deadline_ms - box.spawned_ms), 0.0, 1.0)
		var compression := 0.0 if calm else impact * impact
		var spring := sin(PI * impact) * impact if not calm else 0.0
		if not calm and spawn_t < 1.0:
			# Back-out ease: overshoots, then settles.
			var s := spawn_t - 1.0
			spawn_scale = 1.0 + 2.70158 * s * s * s + 1.70158 * s * s
			drop = -46.0 * (1.0 - spawn_t) * (1.0 - spawn_t)
		var bob := 0.0 if calm or frozen else sin(now * 0.004 + box.slot * 1.7) * 2.5
		var jitter := 0.0
		if not frozen and remaining < 0.3 and not calm:
			jitter = sin(now * 0.09 + box.slot) * 4.0 * (1.0 - remaining / 0.3)
		var tip: float = board.tips.get(box.id, 0.0)
		origin = CENTERS[box.slot] + Vector2(jitter - tip * compression * 12.0, compression * 10.0 - spring * 4 + drop + bob)
		squash = Vector2(spawn_scale * (1.0 + compression * 0.12 - spring * 0.04),
			spawn_scale * (1.0 - compression * 0.17 + spring * 0.13))
		tilt = spring * 0.067 * (1.0 if box.hits % 2 == 0 else -1.0) - tip * compression * 0.11
		lift = snappedf(float(box.hits) / box.required_hits * 12.0 + spring * 10.0, 2.0 if Quality.low else 0.5)

	func crate_place() -> Transform2D:
		return Transform2D(tilt, squash * BOX_SCALE, 0.0, origin)

	func tag_place() -> Transform2D:
		return Transform2D(0.0, Vector2.ONE * spawn_scale * BOX_SCALE, 0.0, origin)

	func shadow_place(center: Vector2) -> Transform2D:
		return Transform2D(0.0, Vector2(squash.x * (1.0 + drop * -0.004), 1.0) * BOX_SCALE, 0.0, center + Vector2(0, 94 * BOX_SCALE))

func show_box(box: Round.Gift) -> void:
	if now < box.spawned_ms:
		return
	var pose := Pose.new(self, box, false)
	# Ground shadow stays on the floor.
	shadows[box.slot].transform = pose.shadow_place(CENTERS[box.slot])
	shadows[box.slot].show_as(true, paint_on.bind(draw_shadow.bind(1.0)))
	# 고사양 keeps the bow, the light rays and the rest box's glow and stars moving; 저사양 holds them still.
	var moment := 0
	if not Quality.low and not reduced_effects:
		moment = now / 420 if box.thief else now if box.rest or box.hits > 0 else roundi(sin(now * 0.006 + box.hits) * 10.0)
	crates[box.slot].transform = pose.crate_place()
	crates[box.slot].show_as([box.id, box.hits, pose.lift, moment, reduced_effects], paint_on.bind(draw_crate.bind(pose, box)))
	tags[box.slot].transform = pose.tag_place()
	tags[box.slot].show_as([box.id, box.hits, pose.lift if box.rest else 0.0], paint_on.bind(draw_tag.bind(pose, box)))

## An expired box for the moment it fades, painted straight onto the layer behind the others.
func draw_frozen_box(box: Round.Gift, opacity: float) -> void:
	if now < box.spawned_ms:
		return
	var pose := Pose.new(self, box, true)
	pen.draw_set_transform_matrix(pose.shadow_place(CENTERS[box.slot]))
	draw_shadow(opacity)
	box_place = pose.crate_place()
	pen.draw_set_transform_matrix(box_place)
	draw_crate(pose, box)
	box_place = Transform2D.IDENTITY
	pen.draw_set_transform_matrix(pose.tag_place())
	draw_tag(pose, box)
	draw_box_life(pose, box, true)
	pen.draw_set_transform_matrix(pose.tag_place())
	pen.draw_rect(Rect2(-100, -124, 200, 214), Color(0.20, 0.30, 0.42, (1.0 - opacity) * 0.94))
	pen.draw_set_transform(Vector2.ZERO)

func draw_shadow(opacity: float) -> void:
	pen.draw_colored_polygon(ellipse(Vector2.ZERO, Vector2(86, 13)), Color(0.02, 0.03, 0.10, 0.42 * opacity))

## 도둑: a striped shirt, a mask and a sack over the shoulder, as wide as a box so he is hit like one.
## His belly is where the note label goes.
func draw_thief(box: Round.Gift, looks_around: bool) -> void:
	# Sack of stolen gifts behind him.
	pen.draw_colored_polygon(ellipse(Vector2(62, -42), Vector2(42, 46)), Color("#6d4a2c"))
	pen.draw_colored_polygon(ellipse(Vector2(60, -45), Vector2(37, 41)), Color("#a87545"))
	draw_parcel(Vector2(66, -88), COLORS[0], RIBBONS[0], 0.55)
	# Legs, arms and a striped shirt.
	for side in [-1.0, 1.0]:
		pen.draw_rect(Rect2(side * 34.0 - 17.0, 62, 34, 26), THIEF_INK)
		pen.draw_colored_polygon(ellipse(Vector2(side * 88.0, 0), Vector2(16, 34)), THIEF_COAT.darkened(0.2))
		pen.draw_colored_polygon(ellipse(Vector2(side * 90.0, 32), Vector2(14, 14)), THIEF_SKIN)
	pen.draw_colored_polygon(ellipse(Vector2(0, 14), Vector2(86, 68)), THIEF_COAT)
	for row in range(3):
		var y := -34.0 + row * 44.0
		var half := 86.0 * sqrt(maxf(0.0, 1.0 - pow((y - 8.0) / 68.0, 2.0)))
		pen.draw_rect(Rect2(-half * 0.96, y, half * 1.92, 13), Color("#e9edf7"))
	# Head: beanie, mask, eyes that dart about, and a worried mouth once he is hit.
	pen.draw_colored_polygon(ellipse(Vector2(-8, -80), Vector2(36, 34)), THIEF_SKIN)
	pen.draw_colored_polygon(ellipse(Vector2(-8, -100), Vector2(37, 21)), THIEF_INK)
	pen.draw_rect(Rect2(-46, -101, 76, 10), Color("#c23a58"))
	pen.draw_rect(Rect2(-43, -89, 70, 19), THIEF_INK)
	var glance := 3.0 if looks_around and (now / 420) % 2 == 0 else -3.0
	for x in [-22.0, 6.0]:
		Specks.disc(pen, Vector2(x, -79.5), 7.5, Color.WHITE)
		Specks.disc(pen, Vector2(x + glance, -79.5), 3.6, THIEF_INK)
	if box.hits > 0:
		Specks.disc(pen, Vector2(-8, -60), 5.0, THIEF_INK)
	else:
		pen.draw_line(Vector2(-18, -62), Vector2(4, -65), THIEF_INK, 3.5, true)

func draw_crate(pose: Pose, box: Round.Gift) -> void:
	if box.thief:
		draw_thief(box, not Quality.low and not reduced_effects)
		return
	var frozen := pose.frozen
	var wrap := pose.wrap
	var ribbon := pose.ribbon
	var lift := pose.lift
	var progress := float(box.hits) / box.required_hits
	if box.rest and not frozen and not reduced_effects:
		var glow := 0.45 + 0.25 * sin(now * 0.008)
		pen.draw_rect(Rect2(-100, -92, 200, 186), Color(TIME_BLUE, 0.16 * glow), false, 10.0)
	# Body with a vertical gradient, side shade and gloss.
	draw_wrapping("body", box, frozen, wrap, ribbon, Vector2.ZERO)
	if box.required_hits == 3 and not box.rest:
		for row in range(3):
			for col in range(5):
				var x := -74 + col * 37 + (row % 2) * 18
				if absf(x) > 16.0:
					Specks.disc(pen, Vector2(x, -30 + row * 44), 5.0, Color(ribbon, 0.35))
	if box.rest:
		for i in range(5):
			if i != 2:
				draw_star(Vector2(-70 + i * 35, -28 + (i % 2) * 90), 5.0, now * 0.002 + i, Color(1, 1, 1, 0.35))
	# Light leaks from the seam as the box fills, so the next hit feels close to opening.
	if progress > 0.0 and not frozen:
		var leak := Color(GOLD if not box.rest else TIME_BLUE, 0.35 + 0.5 * progress)
		Specks.block(pen, Rect2(-88, -52 - lift, 176, lift + 4), leak)
		if not reduced_effects:
			for i in range(5):
				var x := -70.0 + i * 35.0
				var reach := 26.0 + 40.0 * progress + sin(now * 0.02 + i) * 6.0
				# Only ever painted on a layer of its own, so no transform is lost here.
				Specks.line(pen, Vector2(x, -52 - lift * 0.5), Vector2(x * 1.25, -52 - lift * 0.5 - reach),
					Color(leak, leak.a * 0.6), 5.0)
	# Lid and bow.
	var lid := Rect2(-99, -84 - lift, 198, 36)
	draw_wrapping("lid", box, frozen, wrap, ribbon, Vector2(0, lid.position.y))
	if not Quality.low:
		draw_bow(Vector2(0, lid.position.y - 4), ribbon, box.hits)

func draw_tag(pose: Pose, box: Round.Gift) -> void:
	var frozen := pose.frozen
	var lift := pose.lift
	# Label: what to hit and how many times. Sized to read at a glance mid-round: a 58px note or rest (about a third bigger than before)
	# on a label nearly as wide as the box, and Vs about half as big again as before.
	pen.draw_style_box(rest_paper if box.rest else paper, Rect2(-82, -55, 164, 96))
	Notes.draw_glyph(pen, Vector2(0, -14), box.required_hits, 58, box.rest)
	centered(Notes.name_for(box.required_hits, box.rest), Vector2(0, 31), 17, Color(Notes.INK, 0.78))
	var spacing := 35.0
	var counter_width := spacing * box.required_hits + 16.0
	pen.draw_style_box(counter, Rect2(-counter_width * 0.5, 44, counter_width, 31))
	var offset := -spacing * 0.5 * (box.required_hits - 1)
	for i in range(box.required_hits):
		var x := offset + spacing * i
		var filled := i < box.hits
		var tick_color := (TIME_BLUE if box.rest else GOLD) if filled else Color("#9ba7c0")
		var tick := PackedVector2Array([Vector2(x - 11, 52), Vector2(x, 66), Vector2(x + 11, 52)])
		if box.rest:
			# Rests count their beats with dotted Vs, notes with solid ones, like a rest versus a sounding note.
			# Even arms and dots with clear gaps, so a tapped V still reads as a V and not a lump.
			draw_dotted_v(tick, tick_color if filled else Color("#c3cde0"), 3.0 if filled else 2.5)
		else:
			pen.draw_polyline(tick, tick_color, 6.5 if filled else 4.5, true)
	if box.thief:
		var prize := Rect2(28, -122, 82, 40)
		pen.draw_style_box(thief_badge, prize)
		centered("+%d" % box.worth(), prize.get_center(), 28, Color.WHITE)
	if box.rest and not frozen:
		var badge := "+%d초" % (box.bonus_ms() / 1000)
		var badge_rect := Rect2(36, -122 - lift, 82, 40)
		pen.draw_style_box(rest_badge, badge_rect)
		centered(badge, badge_rect.get_center(), 26, Color.WHITE)

## The parts that change every frame: the lifetime bar, and the white flash of a hit.
func draw_box_life(pose: Pose, box: Round.Gift, frozen: bool) -> void:
	if now < box.spawned_ms:
		return
	var remaining := pose.remaining
	pen.draw_set_transform_matrix(pose.tag_place())
	# Lifetime bar: turns gold, then red and pulsing near the end.
	Specks.bar(pen, Vector2(-80, 80), Vector2(80, 80), Color("#10172e"), 8.0)
	if not frozen and remaining > 0:
		var bar_color: Color = (TIME_BLUE if box.rest else pose.ribbon)
		if remaining < 0.3:
			bar_color = DANGER.lerp(Color.WHITE, 0.5 + 0.5 * sin(now * 0.03)) if not reduced_effects else DANGER
		elif remaining < 0.5:
			bar_color = GOLD
		Specks.bar(pen, Vector2(-80, 80), Vector2(-80 + 160.0 * remaining, 80), bar_color, 8.0)
	if pose.elapsed >= 0 and pose.elapsed < 70 and not frozen and not reduced_effects:
		pen.draw_set_transform_matrix(pose.crate_place())
		Specks.block(pen, Rect2(-91, -84 - pose.lift, 182, 170 + pose.lift), Color(1, 1, 1, 0.45 * (1.0 - pose.elapsed / 70.0)))
	pen.draw_set_transform(Vector2.ZERO)

# Five dots on fixed points: both tips, the bottom, and one midway on each arm, so every V is whole.
func draw_dotted_v(points: PackedVector2Array, ink: Color, radius: float) -> void:
	for arm in range(2):
		for step in range(3):
			if arm == 1 and step == 0:
				continue
			Specks.disc(pen, points[arm].lerp(points[arm + 1], step / 2.0), radius, ink)

func draw_bow(at: Vector2, ribbon: Color, hits: int) -> void:
	var wiggle := 0.0 if reduced_effects else sin(now * 0.006 + hits) * 0.08
	for side in [-1.0, 1.0]:
		var loop := bow_loop(at, side, wiggle)
		pen.draw_colored_polygon(loop, ribbon)
		loop.append(loop[0])
		pen.draw_polyline(loop, ribbon.darkened(0.35), 2.0, true)
		pen.draw_colored_polygon(PackedVector2Array([at + Vector2(4 * side, 6), at + Vector2(22 * side, 30),
			at + Vector2(12 * side, 32), at + Vector2(0, 8)]), ribbon.darkened(0.12))
	Specks.disc(pen, at, 9.0, ribbon.darkened(0.15))
	Specks.disc(pen, at + Vector2(-2, -3), 3.0, Color(1, 1, 1, 0.5))

func ellipse(center: Vector2, radius: Vector2) -> PackedVector2Array:
	var key := Vector4(center.x, center.y, radius.x, radius.y)
	if ellipses.has(key):
		return ellipses[key]
	var points := PackedVector2Array()
	for i in range(20):
		points.append(center + Vector2(cos(TAU * i / 20.0) * radius.x, sin(TAU * i / 20.0) * radius.y))
	ellipses[key] = points
	return points

func draw_ring(where: Vector2, radius: float, tint: Color, width: float) -> void:
	if Quality.low:
		Specks.ring(pen, where, radius, tint, width)
	else:
		pen.draw_arc(where, radius, 0.0, TAU, 32, tint, width, true)

func draw_impact(hit: Dictionary) -> void:
	# Opening hits hold their peak for a short hit-stop before releasing.
	var hold: int = HITSTOP_MS if hit.opened and not reduced_effects else 0
	var age := clampf((now - hit.start - hold) / float(hit.duration), 0.0, 1.0)
	var fade := 1.0 - age
	var travel := 1.0 - pow(1.0 - age, 3)
	var point: Vector2 = hit.point
	var opened: bool = hit.opened
	if reduced_effects:
		draw_ring(point, 14.0 + 15.0 * travel, Color(GOLD, fade * 0.65), 2.0)
		return
	var tint: Color = (TIME_BLUE if hit.rest else GOLD) if opened else hit.ribbon
	var radius := (17.0 + 96.0 * travel) if opened else (9.0 + 42.0 * travel)
	if opened and now - hit.start < hold:
		Specks.disc(pen, point, 60.0, Color(1, 1, 1, 0.55))
	draw_ring(point, radius, Color(tint, fade * 0.92), 1.5 + 5.5 * fade)
	if opened:
		draw_ring(point, radius * 0.73, Color(CREAM, fade * fade * 0.77), 3.5)
	var rays := 12 if opened else 6
	for i in range(rays):
		var ray := Vector2.from_angle(hit.rotation + TAU * i / rays)
		var reach := radius * (0.86 + (i % 3) * 0.17)
		var start := point + ray * reach
		var tail := (11.0 + 15.0 * fade) if opened else (6.0 + 7.0 * fade)
		Specks.line(pen, start, start + ray * tail, Color(tint, fade * 0.92), 2.0 + fade * 2.5)

func draw_flight(flight: Dictionary) -> void:
	var box: Round.Gift = flight.gift
	var from: Vector2 = CENTERS[box.slot]
	var since: float = now - flight.start
	var progress := clampf(since / float(flight.duration), 0.0, 1.0)
	if progress < 0.38:
		var lift := progress / 0.38
		pen.draw_set_transform(from + Vector2(42.0 * lift, -70.0 - 90.0 * sin(lift * PI * 0.5)), 0.9 * lift,
			Vector2.ONE * (1.0 - 0.56 * lift))
		if Quality.low:
			flying_lid(box.required_hits - 1).draw(pen.get_canvas_item())
		else:
			gradient_rect(Rect2(-90, -16, 180, 32), COLORS[box.required_hits - 1].lightened(0.3), COLORS[box.required_hits - 1])
			draw_bow(Vector2(0, -18), RIBBONS[box.required_hits - 1], 0)
		pen.draw_set_transform(Vector2.ZERO)
	for i in range(box.required_hits):
		if since < i * 38.0:
			continue
		var phase := clampf((since - i * 38.0) / 420.0, 0.0, 1.0)
		if phase >= 1.0:
			continue
		var sway := (float(i) - (box.required_hits - 1) * 0.5) * 67.0 * sin(phase * PI)
		var point := from.lerp(BAG, phase) + Vector2(sway, -93.0 * sin(phase * PI))
		var scale_at := 0.72 + 0.83 * sin(phase * PI)
		if not reduced_effects and phase > 0.08:
			var streak := point.direction_to(from) * (11.0 + 37.0 * sin(phase * PI))
			Specks.line(pen, point, point + streak, Color(GOLD, 0.64 * sin(phase * PI)), 9.0 * scale_at)
		pen.draw_set_transform(point, sin(phase * PI) * 0.31, Vector2.ONE * scale_at)
		if Quality.low:
			draw_plain_parcel(COLORS[box.required_hits - 1], RIBBONS[box.required_hits - 1])
		else:
			parcel_cut(box.required_hits - 1).draw(pen.get_canvas_item())
		pen.draw_set_transform(Vector2.ZERO)

## 저사양: a parcel from pieces of the shared sheet, so any number of them goes to the graphics chip in one trip.
func draw_plain_parcel(wrap: Color, ribbon: Color) -> void:
	Specks.block(pen, Rect2(-22, -15, 44, 36), ribbon)
	Specks.block(pen, Rect2(-20, -13, 40, 32), wrap)
	Specks.block(pen, Rect2(-24, -20, 48, 10), wrap.lightened(0.24))
	Specks.block(pen, Rect2(-5, -20, 10, 40), ribbon)

func flying_lid(index: int) -> Cutout:
	var pieces: Dictionary = cutouts.get_or_add("flying lid", {})
	if not pieces.has(index):
		var cut := Cutout.new()
		cut.rect(Rect2(-90, -16, 180, 32), COLORS[index].lightened(0.3), COLORS[index])
		cut_bow(cut, Vector2(0, -18), RIBBONS[index])
		pieces[index] = cut
	return pieces[index]

## The same picture as draw_parcel at full size, for the many that fly at once.
func parcel_cut(index: int) -> Cutout:
	var pieces: Dictionary = cutouts.get_or_add("parcel", {})
	if not pieces.has(index):
		var cut := Cutout.new()
		cut.rect(Rect2(-21, -14, 42, 34), COLORS[index].lightened(0.15), COLORS[index].darkened(0.2))
		cut.frame(Rect2(-21, -14, 42, 34), 2.0, RIBBONS[index])
		cut.rect(Rect2(-24, -20, 48, 10), COLORS[index].lightened(0.24))
		cut.rect(Rect2(-5, -20, 10, 40), RIBBONS[index])
		pieces[index] = cut
	return pieces[index]

func draw_parcel(center: Vector2, wrap: Color, ribbon: Color, factor := 1.0) -> void:
	var body := Rect2(center + Vector2(-21, -14) * factor, Vector2(42, 34) * factor)
	gradient_rect(body, wrap.lightened(0.15), wrap.darkened(0.2))
	pen.draw_rect(body, ribbon, false, 2.0 * factor)
	pen.draw_rect(Rect2(center + Vector2(-24, -20) * factor, Vector2(48, 10) * factor), wrap.lightened(0.24))
	pen.draw_rect(Rect2(center + Vector2(-5, -20) * factor, Vector2(10, 40) * factor), ribbon)

func draw_burst(center: Vector2, tint: Color, progress: float, radius: float) -> void:
	for i in range(10):
		var ray := Vector2.from_angle(TAU * i / 10.0)
		var point := center + ray * (42.0 + 85.0 * progress) * radius
		Specks.line(pen, point, point + ray * (12.0 * (1.0 - progress) + 3.0),
			Color(tint, (1.0 - progress) * 0.86), 3.0)

func centered(value: String, center: Vector2, px: int, ink: Color, outline := Color.TRANSPARENT) -> void:
	var width := FONT.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
	var at := center + Vector2(-width * 0.5, px * 0.34)
	if outline.a > 0.0:
		pen.draw_string_outline(FONT, at, value, HORIZONTAL_ALIGNMENT_LEFT, -1, px, maxi(4, px / 8), outline)
	pen.draw_string(FONT, at, value, HORIZONTAL_ALIGNMENT_LEFT, -1, px, ink)

func surface(fill: Color, edge: Color, radius: int) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.border_color = edge
	style.set_border_width_all(2)
	style.set_corner_radius_all(radius)
	return style
