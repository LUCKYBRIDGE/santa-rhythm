extends Control
## Mandatory end-of-round exercise. Positive ticks are notes, negative ticks are rests.
signal completed(report: Dictionary)
const Kit = preload("res://modes/shared/ui_kit.gd")
const Fonts = preload("res://modes/shared/fonts.gd")
const Motion = preload("res://modes/shared/motion.gd")
const Notes = preload("res://modes/gift_punch/notes.gd")
const Marks = preload("res://scripts/beat_marks.gd")
const NAMES := {1:"8분", 2:"4분", 3:"점4분", 4:"2분", 6:"점2분", 8:"온"}
const LENGTHS := {1:"반 박", 2:"1박", 3:"1박 반", 4:"2박", 6:"3박", 8:"4박"}
const BEAT := 0.55
var questions: Array = []
var answers: Array = []
var first := []
var chosen := [0, 0]
var target := 0
var report := {}
var claim := {}
var storage: JavaScriptObject
var checkpoint_id := ""
var lock := 0.0
var demonstrating := false
var solved := false
var duration := 0.0
var panel := Panel.new()
var symbol := Control.new()
var header: Label
var message: Label
var hint: Label
var check_button: Button
var options: Array[Button] = []
var clicks := AudioStreamPlayer.new()
var last_beat := -1

static func question_count(quality: int) -> int:
	return 1 if quality >= 85 else (2 if quality >= 60 else 3)

static func rate(quality: int) -> int:
	if quality < 40: return 20
	if quality < 60: return 40
	if quality < 70: return 65
	if quality < 80: return 85
	return 100

static func bonus(rows: Array) -> int:
	var right := 0
	for row in rows:
		right += int(row[1] == row[0]) + int(row[2] == absi(row[0]))
	return 5 + 10 * right / rows.size()

static func amount(base: int, quality: int, extra: int) -> int:
	if base <= 0: return 0
	var kept := maxi(1, base * rate(quality) / 100)
	return kept + kept * extra / 100

static func label_for(code: int) -> String:
	return NAMES[absi(code)] + ("쉼표" if code < 0 else "음표")

func begin(quality: int, preferred: int, stats: Dictionary = {}, payment: Dictionary = {}) -> void:
	claim = payment
	checkpoint_id = str(claim.get("runId",""))
	if checkpoint_id.is_empty():
		checkpoint_id = "practice-%d" % Time.get_ticks_usec()
	report = stats.duplicate()
	var count := question_count(quality)
	var pool := [2,4,6,8,-2,-4,-6,-8]
	pool.shuffle()
	if not NAMES.has(absi(preferred)):
		preferred = pool[0]
	questions.append(preferred)
	for i in range(1,count):
		for code in pool:
			if not questions.has(code) and code * int(questions.back()) < 0:
				questions.append(code)
				break
	next_question()

# Store the original attempt, not just the current question. A reload must not restore full credit.
func checkpoint() -> void:
	if storage != null:
		storage.saveReview(JSON.stringify({"key":checkpoint_id,"claim":claim,"questions":questions,
			"answers":answers,"first":first,"stats":report}))

func restore(saved: Dictionary) -> void:
	claim = saved.claim
	report = saved.stats
	questions = saved.questions.map(func(v): return int(v))
	answers = saved.answers
	checkpoint_id = saved.key
	first = saved.first
	target = questions[answers.size()]
	header.text = "리듬 복습    %d / %d" % [answers.size()+1,questions.size()]
	reset_choices()

func _ready() -> void:
	if OS.has_feature("web"):
		storage = JavaScriptBridge.get_interface("window").xmasWallet
	size = Vector2(720,1280)
	z_index = 100
	mouse_filter = Control.MOUSE_FILTER_STOP
	var cover := ColorRect.new()
	cover.color = Kit.VEIL
	cover.size = size
	add_child(cover)
	panel.position = Vector2(32,94)
	panel.size = Vector2(656,1092)
	panel.add_theme_stylebox_override("panel", Kit.panel())
	add_child(panel)
	header = caption("", 36, 38, Kit.GOLD)
	caption("이름과 길이를 골라요", 52, 108)
	var sheet := Panel.new()
	sheet.position = Vector2(38,204)
	sheet.size = Vector2(580,248)
	sheet.add_theme_stylebox_override("panel", Kit.inset(Kit.INK))
	panel.add_child(sheet)
	symbol.size = sheet.size
	sheet.add_child(symbol)
	symbol.draw.connect(draw_symbol)
	caption("1. 이름", 28, 467, Kit.GOLD)
	caption("2. 길이   ·   4분의 4박자", 28, 622, Kit.GOLD)
	for i in range(6):
		var b := button("",Vector2(34+(i%3)*199,526+155*(i/3)),Vector2(190,90),Kit.RAISED)
		b.toggle_mode = true
		b.pressed.connect(choose.bind(i))
		options.append(b)
	message = caption("",28,791)
	hint = caption("",22,848,Kit.INK_SOFT)
	check_button = button("정답 확인",Vector2(38,931),Vector2(580,104),Kit.BERRY)
	check_button.pressed.connect(submit)
	clicks.stream = preload("res://assets/audio/count.ogg")
	clicks.volume_db = -9
	add_child(clicks)
	Motion.enter(panel)

func caption(value: String, px: int, y: int, ink := Kit.INK) -> Label:
	var l := Label.new()
	l.text = value
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.position = Vector2(10,y)
	l.size = Vector2(636,74 if px >= 52 else 50)
	l.add_theme_font_override("font", Fonts.face_for(px))
	l.add_theme_font_size_override("font_size", Fonts.step(px))
	l.add_theme_color_override("font_color",ink)
	panel.add_child(l)
	return l

func button(value: String, at: Vector2, extent: Vector2, face: Color) -> Button:
	var b := Button.new()
	b.text = value
	b.position = at
	b.size = extent
	b.add_theme_font_override("font", Fonts.BOLD)
	b.add_theme_font_size_override("font_size",Fonts.step(28 if value.is_empty() else 36))
	Kit.style_button(b,face,4)
	b.add_theme_stylebox_override("pressed",Kit.lip(Kit.TEAL,true))
	b.add_theme_stylebox_override("disabled",Kit.card())
	b.add_theme_color_override("font_disabled_color",Kit.INK_SOFT)
	panel.add_child(b)
	return b

func next_question() -> void:
	target = questions[answers.size()]
	first = []
	checkpoint()
	header.text = "리듬 복습    %d / %d" % [answers.size()+1,questions.size()]
	reset_choices()

func reset_choices() -> void:
	chosen = [0,0]
	demonstrating = false
	solved = false
	lock = 0.55
	message.text = "이름과 길이를 하나씩 선택해요."
	hint.text = "처음에 맞힌 만큼 복습 보너스 +5~25%"
	check_button.text = "정답 확인"
	check_button.disabled = true
	for group in range(2):
		var values := [target if group == 0 else absi(target)]
		var pool := NAMES.keys()
		pool.shuffle()
		for ticks in pool:
			if ticks != absi(target) and values.size() < 3:
				values.append(-ticks if group == 0 and target < 0 else ticks)
		values.shuffle()
		for j in range(3):
			var b := options[group*3+j]
			b.set_meta("answer",values[j])
			b.text = label_for(values[j]) if group == 0 else LENGTHS[values[j]]
			b.set_pressed_no_signal(false)
			b.disabled = true
	symbol.queue_redraw()

func choose(index: int) -> void:
	if lock > 0 or demonstrating: return
	var group := index / 3
	chosen[group] = options[index].get_meta("answer")
	for j in range(group*3,group*3+3):
		options[j].set_pressed_no_signal(j == index)
	check_button.disabled = chosen.has(0)

func submit() -> void:
	if lock > 0 or demonstrating or chosen.has(0): return
	if first.is_empty():
		first = chosen.duplicate()
		checkpoint()
	solved = chosen[0] == target and chosen[1] == absi(target)
	demonstrating = true
	last_beat = -1
	duration = absi(target) * 0.5 * BEAT
	lock = maxf(2.2,duration+0.65)
	for b in options: b.disabled = true
	check_button.disabled = true
	check_button.text = "정답이에요!" if solved else "다시 해 봐요"
	message.text = "%s  ·  %s 동안 %s" % [label_for(target), LENGTHS[absi(target)], "쉬어요" if target < 0 else "소리를 이어요"]
	hint.text = "점선은 손을 떼고 쉬는 길이예요." if target < 0 else "한 번 눌러 끝까지 이어요."

func _process(delta: float) -> void:
	if lock <= 0 or target == 0: return
	lock = maxf(0,lock - minf(delta,0.1))
	if demonstrating:
		var at := maxf(2.2,duration+0.65) - lock
		var beat := floori(at/BEAT)
		if beat > last_beat and at < duration:
			last_beat = beat
			clicks.play()
		symbol.queue_redraw()
	if lock > 0: return
	if not demonstrating:
		for b in options: b.disabled = false
		options[0].grab_focus()
	elif not solved:
		reset_choices()
	else:
		answers.append([target,first[0],first[1],chosen[0],chosen[1]])
		if answers.size() < questions.size():
			next_question()
		else:
			if storage != null and str(claim.get("runId","")).is_empty():
				storage.clearReview(checkpoint_id)
			report["answers"] = answers
			target = 0
			hide()
			queue_free()
			completed.emit(report)

func draw_symbol() -> void:
	if target == 0: return
	var ticks := absi(target)
	var center := Vector2(290,111 if demonstrating else 136)
	var ink := Kit.INK_DARK
	if ticks in [1,3]:
		var glyph := String.chr((0x1D13E if target < 0 else 0x1D160) if ticks == 1 else (0x1D13D if target < 0 else 0x1D15F))
		var w := Notes.MUSIC.get_string_size(glyph,HORIZONTAL_ALIGNMENT_LEFT,-1,156).x
		symbol.draw_string(Notes.MUSIC,center+Vector2(-w/2,56),glyph,HORIZONTAL_ALIGNMENT_LEFT,-1,156,ink)
		if ticks == 3:
			symbol.draw_circle(center+Vector2(w/2+12,25),9,ink)
	else:
		Notes.draw_glyph(symbol,center,ticks/2,156,target<0,ink)
	if demonstrating:
		var progress := 1.0 if Motion.reduced else clampf((maxf(2.2,duration+0.65)-lock)/duration,0.0,1.0)
		Marks.draw(symbol,Vector2(290,207),ticks,Kit.TEAL,64,progress,target<0)
