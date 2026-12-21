extends VBoxContainer
## 결과 화면의 경험치 막대 (planning/santa-gym-fun.md 4절). The bar starts at the exp before the run and fills to the
## exp after it; each level it passes pops the level number and emits `leveled` so the screen plays a sound and a buzz.
## A tier change turns the bar gold. Reduced effects draw the final state at once and still emit the level-ups.

signal leveled(level: int, tier_changed: bool)
## After the bar stops and its note line is set (the note can change the bar's height).
signal settled

const GiftWallet = preload("res://modes/shared/gift_wallet.gd")
const Kit = preload("res://modes/shared/ui_kit.gd")
const Fonts = preload("res://modes/shared/fonts.gd")

const FILL_TIME := 0.8
const LEVEL_TIME := 0.35
const MAX_SHOWN_LEVELS := 3
const NEAR := 0.9

var kind := "santa"
var level_label: Label
var left_label: Label
var track: Panel
var fill: Panel
var note: Label
var shown_level := 1
var start_tier := 1
var tween: Tween

func _init(width := 576.0) -> void:
	add_theme_constant_override("separation", 6)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var header := HBoxContainer.new()
	header.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(header)
	level_label = make_label(28, Kit.GOLD)
	header.add_child(level_label)
	left_label = make_label(22, Kit.INK_SOFT)
	left_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	header.add_child(left_label)
	track = Panel.new()
	track.custom_minimum_size = Vector2(width, 18)
	track.mouse_filter = Control.MOUSE_FILTER_IGNORE
	track.add_theme_stylebox_override("panel", Kit.flat(Kit.INSET, Kit.PILL))
	add_child(track)
	fill = Panel.new()
	fill.position = Vector2(2, 2)
	fill.size = Vector2(0, 14)
	fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	track.add_child(fill)
	note = make_label(22, Kit.GOLD)
	note.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	note.custom_minimum_size.x = width
	note.hide()
	add_child(note)
	hide()

func make_label(px: int, ink: Color) -> Label:
	var element := Label.new()
	var size := Fonts.step(px)
	element.add_theme_font_size_override("font_size", size)
	element.add_theme_font_override("font", Fonts.face_for(size))
	element.add_theme_color_override("font_color", ink)
	element.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return element

## Fills from `before` to `after` exp. With more than three level-ups the bar starts three levels below the end.
func play(who: String, before: int, after: int, reduced := false) -> void:
	kind = who
	if tween != null:
		tween.kill()
	after = maxi(after, before)
	start_tier = GiftWallet.growth_tier(GiftWallet.growth_level(kind, before))
	var final_level := GiftWallet.growth_level(kind, after)
	var start := before
	if final_level - GiftWallet.growth_level(kind, before) > MAX_SHOWN_LEVELS:
		start = maxi(before, GiftWallet.level_exp(kind, final_level - MAX_SHOWN_LEVELS))
	shown_level = GiftWallet.growth_level(kind, before)
	fill.add_theme_stylebox_override("panel", Kit.flat(Kit.INK, Kit.PILL))
	note.hide()
	show()
	if reduced:
		draw_at(float(after))
		finish(after)
		return
	draw_at(float(start))
	var passed := final_level - GiftWallet.growth_level(kind, start)
	tween = create_tween()
	tween.tween_interval(0.25)
	tween.tween_method(draw_at, float(start), float(after), FILL_TIME + LEVEL_TIME * passed).set_ease(Tween.EASE_OUT)
	tween.tween_callback(finish.bind(after))

## Draws the bar at an exp; crossing into a new level pops the number and reports it once.
func draw_at(value: float) -> void:
	var exp_value := int(value)
	var level := GiftWallet.growth_level(kind, exp_value)
	while shown_level < level:
		shown_level += 1
		var tier_changed := GiftWallet.growth_tier(shown_level) > GiftWallet.growth_tier(shown_level - 1)
		if tier_changed:
			fill.add_theme_stylebox_override("panel", Kit.flat(Kit.GOLD, Kit.PILL))
		pop()
		leveled.emit(shown_level, tier_changed)
	var who := "산타" if kind == "santa" else "순록"
	level_label.text = "%s Lv %d" % [who, level]
	var low := GiftWallet.level_exp(kind, level)
	var top: bool = level >= GiftWallet.LEVEL_EXP[kind].size()
	var high := low if top else GiftWallet.level_exp(kind, level + 1)
	var progress := 1.0 if top else clampf((value - low) / float(high - low), 0.0, 1.0)
	fill.size.x = (track.custom_minimum_size.x - 4.0) * progress
	left_label.text = "최고 레벨" if top else "다음 레벨까지 %s" % GiftWallet.grouped(high - exp_value)

func pop() -> void:
	level_label.pivot_offset = level_label.size * 0.5
	level_label.scale = Vector2.ONE * 1.35
	create_tween().tween_property(level_label, "scale", Vector2.ONE, 0.3).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)

## The line under the bar: a new body points to the gym, a nearly full bar asks for one more round.
func finish(after: int) -> void:
	var level := GiftWallet.growth_level(kind, after)
	var who := "산타" if kind == "santa" else "순록"
	note.text = ""
	if GiftWallet.growth_tier(level) > start_tier:
		note.text = "체육관에서 %s의 새 몸을 확인하세요" % who
	elif level < GiftWallet.LEVEL_EXP[kind].size():
		var low := GiftWallet.level_exp(kind, level)
		var high := GiftWallet.level_exp(kind, level + 1)
		if float(after - low) / float(high - low) >= NEAR:
			note.text = "거의 다 왔어요! 경험치 %s 남음" % GiftWallet.grouped(high - after)
	note.visible = not note.text.is_empty()
	settled.emit()
