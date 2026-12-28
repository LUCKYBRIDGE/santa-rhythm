extends Control
## Positive half-beat counts are notes; negatives are rests.
signal completed(report: Dictionary)
const Kit = preload("res://modes/shared/ui_kit.gd")
const Fonts = preload("res://modes/shared/fonts.gd")
const Motion = preload("res://modes/shared/motion.gd")
const Notes = preload("res://modes/gift_punch/notes.gd")
const Marks = preload("res://scripts/beat_marks.gd")
const Drill = preload("res://modes/shared/review_drill.gd")
const Paths = preload("res://modes/shared/review_paths.gd")
const Kind = Drill.Kind
const NAMES := {1:"8분", 2:"4분", 3:"점4분", 4:"2분", 6:"점2분", 8:"온"}
const LENGTHS := {1:"반 박", 2:"1박", 3:"1박 반", 4:"2박", 6:"3박", 8:"4박"}
const TITLES := ["박자에 맞춰 연주해요","별을 따라 V를 그려요","기호를 따라 그려요","이름을 따라 써요","이름을 완성해요"]
enum Phase { READY, DEMO, PLAYING, DRAWING, TYPING, RETRY, PASS, DONE }
var questions := []
var kinds := []
var answers := []
var target := 0
var kind := 0
var fails := 0
var phase := Phase.READY
var report := {}
var claim := {}
var storage: JavaScriptObject
var checkpoint_id := ""
var lock := 0.0
var start_ms := 0
var contact := -1
var last_beat := -100
var taps := []
var edges: Array[int] = []
var trace := Drill.new()
var paths := []
var stroke := 0
var missed_starts := 0
var letter := 0
var v_error := 0
var corner := 0
var max_progress := 0.0
var last_length := ""
var panel := Panel.new()
var sheet := Panel.new()
var header: Label
var heading: Label
var prompt: Label
var message: Label
var hint: Label
var action: Button
var demo: Button
var alternative: Button
var pad: Panel
var pad_label: Label
var field := LineEdit.new()
var tiles: Array[Button] = []
var clicks := AudioStreamPlayer.new()
var tone := AudioStreamPlayer.new()

static func question_count(quality: int) -> int:
	return 1 if quality >= 85 else (2 if quality >= 60 else 3)

static func rate(quality: int) -> int:
	if quality < 40: return 20
	if quality < 60: return 40
	if quality < 70: return 65
	if quality < 80: return 85
	return 100

static func bonus(rows: Array) -> int:
	return Drill.bonus(rows)

static func amount(base: int, quality: int, extra: int) -> int:
	if base <= 0: return 0
	var kept := maxi(1, base * rate(quality) / 100)
	return kept + kept * extra / 100

static func label_for(code: int) -> String:
	return NAMES[absi(code)] + ("쉼표" if code < 0 else "음표")

func begin(quality: int, preferred: int, stats: Dictionary = {}, payment: Dictionary = {}, extra_kind := -1) -> void:
	claim = payment
	report = stats.duplicate()
	checkpoint_id = str(claim.get("runId",""))
	if checkpoint_id.is_empty(): checkpoint_id = "practice-%d" % Time.get_ticks_usec()
	var count := question_count(quality)
	var pool := [2,4,6,8,-2,-4,-6,-8,1,3,-1,-3]
	pool.shuffle()
	if not NAMES.has(absi(preferred)): preferred = pool[0]
	questions.append(preferred)
	kinds.append(Kind.PLAY)
	var extras := [Kind.V,Kind.SYMBOL,Kind.WRITE,Kind.TYPE]
	extras.shuffle()
	if extra_kind in extras:
		extras.erase(extra_kind)
		extras.push_front(extra_kind)
	for i in range(1,count):
		var task: int = extras[i-1]
		kinds.append(task)
		# Trace only sounded notes; a rest is always performed hands off.
		for code in pool:
			if not questions.has(code) and (code > 0 if task == Kind.V else code * int(questions.back()) < 0):
				questions.append(code)
				break
	next_question()

func checkpoint() -> void:
	if storage != null:
		storage.saveReview(JSON.stringify({"key":checkpoint_id,"claim":claim,"questions":questions,"kinds":kinds,
			"answers":answers,"fails":fails,"letter":letter,"stats":report,"version":2}))

func restore(saved: Dictionary) -> void:
	claim = saved.claim
	report = saved.stats
	checkpoint_id = saved.key
	questions = saved.questions.map(func(v): return int(v))
	if saved.get("version",0) == 2:
		kinds = saved.kinds.map(func(v):return int(v))
		answers = saved.answers
		fails = int(saved.fails)
		letter = int(saved.letter)
	else:
		# An interrupted choice-only quiz must still include a real performance.
		kinds = [Kind.PLAY,Kind.SYMBOL,Kind.TYPE].slice(0,questions.size())
	next_question()

func _ready() -> void:
	if OS.has_feature("web"): storage = JavaScriptBridge.get_interface("window").xmasWallet
	size = Vector2(720,1280)
	z_index = 100
	var cover := ColorRect.new()
	cover.color = Kit.VEIL
	cover.size = size
	add_child(cover)
	panel.position = Vector2(32,60)
	panel.size = Vector2(656,1160)
	panel.add_theme_stylebox_override("panel",Kit.panel())
	add_child(panel)
	header = caption(28,34,Kit.GOLD)
	heading = caption(52,94,Kit.INK)
	prompt = caption(36,181,Kit.ICE)
	sheet.position = Vector2(38,260)
	sheet.size = Vector2(580,380)
	sheet.add_theme_stylebox_override("panel",Kit.inset(Kit.INK))
	panel.add_child(sheet)
	sheet.draw.connect(draw_sheet)
	message = caption(28,668,Kit.INK)
	hint = caption(22,728,Kit.INK_SOFT)
	action = button("연주 시작",Vector2(38,815),Vector2(580,128),Kit.BERRY)
	action.pressed.connect(submit)
	demo = button("시범 듣기",Vector2(38,966),Vector2(580,88),Kit.RAISED)
	demo.pressed.connect(start_performance.bind(true))
	alternative = button("글자 버튼으로 풀기",Vector2(38,939),Vector2(580,122),Kit.RAISED)
	alternative.pressed.connect(use_typing)
	pad = Panel.new()
	pad.position = Vector2(38,804)
	pad.size = Vector2(580,244)
	pad.add_theme_stylebox_override("panel",Kit.card())
	panel.add_child(pad)
	pad_label = caption(52,884,Kit.INK)
	field.position = Vector2(54,512)
	field.size = Vector2(548,94)
	field.max_length = 10
	field.alignment = HORIZONTAL_ALIGNMENT_CENTER
	field.placeholder_text = "이름 입력"
	field.add_theme_font_override("font",Fonts.BOLD)
	field.add_theme_font_size_override("font_size",Fonts.step(36))
	field.add_theme_color_override("font_color",Kit.INK)
	field.add_theme_color_override("font_placeholder_color",Kit.INK_SOFT)
	field.add_theme_stylebox_override("normal",Kit.inset(Kit.CARD))
	field.add_theme_stylebox_override("focus",Kit.focus())
	field.text_submitted.connect(func(_text):submit())
	panel.add_child(field)
	for i in range(10):
		var b := button("",Vector2(38+118*(i%5),783+103*(i/5)),Vector2(108,92),Kit.RAISED)
		b.pressed.connect(tile.bind(i))
		tiles.append(b)
	var foot := caption(22,1073,Kit.GOLD)
	foot.text = "직접 연주 필수   ·   복습 보너스 +5~25%"
	clicks.stream = preload("res://assets/audio/count.ogg")
	clicks.volume_db = -9
	add_child(clicks)
	tone.stream = preload("res://assets/audio/bell-tone.ogg")
	tone.volume_db = -5
	add_child(tone)
	Motion.enter(panel)

func caption(px: int,y: int,ink: Color) -> Label:
	var l := Label.new()
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.position = Vector2(10,y)
	l.size = Vector2(636,74 if px >= 52 else 50)
	l.add_theme_font_override("font",Fonts.face_for(px))
	l.add_theme_font_size_override("font_size",Fonts.step(px))
	l.add_theme_color_override("font_color",ink)
	panel.add_child(l)
	return l

func button(value: String,at: Vector2,extent: Vector2,face: Color) -> Button:
	var b := Button.new()
	b.text = value
	b.position = at
	b.size = extent
	b.add_theme_font_override("font",Fonts.BOLD)
	b.add_theme_font_size_override("font_size",Fonts.step(36 if value.length()<6 else 28))
	Kit.style_button(b,face,4)
	panel.add_child(b)
	return b

func next_question() -> void:
	var index := answers.size()
	target = int(questions[index])
	kind = int(kinds[index])
	missed_starts = 0
	var drawing := kind in [Kind.WRITE,Kind.SYMBOL,Kind.V]
	sheet.size.y = 524 if drawing else 380
	message.position.y = 798 if drawing else 668
	hint.position.y = 856 if drawing else 728
	contact = -1
	taps.clear()
	stroke = 0
	max_progress = 0
	edges = Drill.edges(target,fails)
	lock = 0.4
	phase = Phase.READY
	header.text = "리듬 복습   %d / %d     ·     4분의 4박자" % [index+1,questions.size()]
	heading.text = TITLES[kind]
	prompt.text = "%s   ·   %s" % [label_for(target),LENGTHS[absi(target)]]
	pad.hide()
	pad_label.hide()
	field.visible = kind == Kind.TYPE
	for b in tiles: b.visible = kind == Kind.TYPE
	action.visible = kind in [Kind.PLAY,Kind.TYPE]
	action.position.y = 991 if kind == Kind.TYPE else 815
	action.size.y = 80 if kind == Kind.TYPE else 128
	action.disabled = false
	action.text = "이름 확인" if kind == Kind.TYPE else "연주 시작"
	demo.visible = kind == Kind.PLAY
	alternative.visible = kind in [Kind.SYMBOL,Kind.WRITE]
	if kind == Kind.PLAY:
		message.text = phrase()
		hint.text = "두 박을 센 뒤 버튼을 누르고 떼세요.  ·  스페이스 키"
		action.grab_focus()
	elif kind == Kind.TYPE:
		phase = Phase.TYPING
		field.clear()
		var pieces := ["점","2","4","8","온","분","음","쉼","표"]
		pieces.shuffle()
		for i in range(9): tiles[i].text = pieces[i]
		tiles[9].text = "←"
		message.text = "글자를 순서대로 누르거나 직접 입력해요."
		hint.text = "← 한 글자 지우기"
		if fails==0:
			prompt.text = "%s   ·   기호의 이름은?" % LENGTHS[absi(target)]
		elif fails==1:
			prompt.text = "힌트   ·   "+label_for(target).left(-2)+"__"
		else:
			message.text = label_for(target)+"  그대로 써 보세요."
	elif kind == Kind.V:
		paths = [Paths.zigzag(target)]
		message.text = "시작점을 누르고 별과 함께 움직여요."
		hint.text = "아래로 반 박, 위로 반 박   ·   손을 떼지 마세요."
		action.visible = true
		action.position.y = 939
		action.size.y = 122
		action.text = "버튼으로 박자 연주"
	else:
		letter = clampi(letter,0,label_for(target).length()-1) if kind == Kind.WRITE else 0
		build_paths()
	checkpoint()
	sheet.queue_redraw()

func phrase() -> String:
	return "%s 누르기   →   1박 쉬기   →   1박 누르기" % LENGTHS[target] if target>0 else "1박 누르기   →   %s 쉬기   →   1박 누르기" % LENGTHS[-target]

func build_paths() -> void:
	stroke = 0
	if kind == Kind.WRITE:
		var word := label_for(target)
		paths = Paths.strokes(Paths.LETTERS[word[letter]])
		prompt.text = "%s   ·   %d / %d 글자" % [word,letter+1,word.length()]
	else:
		paths = Paths.strokes(Paths.glyph(target))
	message.text = "금색 점에서 시작해 한 획씩 그려요."
	hint.text = "굵은 선을 따라 끝까지 그린 뒤 손을 떼세요."

func use_typing() -> void:
	if lock>0 or phase!=Phase.READY: return
	kinds[answers.size()] = Kind.TYPE
	letter = 0
	next_question()

func tile(i: int) -> void:
	if phase!=Phase.TYPING or lock>0: return
	field.text = field.text.left(-1) if i==9 else (field.text+tiles[i].text).left(10)
	field.caret_column = field.text.length()

func submit() -> void:
	if lock>0: return
	if phase == Phase.TYPING:
		if field.text.strip_edges()==label_for(target):
			pass_task([label_for(target).length()])
		else:
			fail_task("이름을 다시 확인해요.  "+label_for(target))
	elif phase == Phase.READY:
		if kind==Kind.V:
			kinds[answers.size()] = Kind.PLAY
			next_question()
		else:
			start_performance(false)

func start_performance(listen: bool) -> void:
	if lock>0 or phase!=Phase.READY or kind!=Kind.PLAY: return
	phase = Phase.DEMO if listen else Phase.PLAYING
	action.hide()
	demo.hide()
	pad.show()
	pad_label.show()
	pad_label.text = "준비"
	last_beat = -3
	start_ms = Time.get_ticks_msec()+2*Drill.beat(fails)
	hint.text = "시범이 끝나면 직접 연주해요." if listen else "소리 날 때 누르고 쉼표에서는 손을 떼세요."

func fail_task(reason: String) -> void:
	if phase in [Phase.RETRY,Phase.PASS,Phase.DONE]: return
	phase = Phase.RETRY
	fails = mini(3,fails+1)
	contact = -1
	tone.stop()
	message.text = reason
	hint.text = "천천히 시범을 보고 다시 해요." if kind==Kind.PLAY and fails>=2 else "다시 해도 보너스를 받을 수 있어요."
	pad_label.text = "다시 해 봐요"
	lock = 1.45
	checkpoint()

func pass_task(metrics: Array) -> void:
	if phase not in [Phase.PLAYING,Phase.TYPING,Phase.DRAWING]: return
	phase = Phase.PASS
	if kind==Kind.PLAY: max_progress = 1
	contact = -1
	tone.stop()
	var row := [target,kind,fails]+metrics
	answers.append(row)
	message.text = "%s   ·   %s %s" % [label_for(target),LENGTHS[absi(target)],"쉬어요" if target<0 else "소리를 이어요"]
	hint.text = "성공!   이번 복습 +%d%%" % Drill.award(row)
	pad_label.text = "성공!"
	lock = 1.45
	sheet.queue_redraw()

func advance_task() -> void:
	if answers.size()<questions.size():
		fails = 0
		letter = 0
		next_question()
		return
	if storage!=null and str(claim.get("runId","")).is_empty(): storage.clearReview(checkpoint_id)
	report["version"] = 2
	report["answers"] = answers
	phase = Phase.DONE
	hide()
	queue_free()
	completed.emit(report)

func play_event(down: bool,id: int,at: int) -> void:
	if phase!=Phase.PLAYING: return
	var i := taps.size()
	if not down and contact==-1: return
	if down and (contact!=-1 or i%2!=0):
		fail_task("한 손으로 한 번씩 눌러요.")
		return
	if not down and id!=contact: return
	if down: last_length = ""
	else:
		var unit := float(Drill.beat(fails))
		last_length = "목표 %s  ·  내가 누른 길이 %.1f박" % [LENGTHS[target] if target>0 and i==1 else "1박", (at-int(taps[i-1]))/unit]
	var error := at-edges[i]
	if absi(error)>Drill.allowed(target,fails,i):
		if down and i==2 and error<0:
			fail_task("아직 쉬는 박자예요. 다음 음표에서 눌러요.")
		else:
			fail_task(("조금 일찍 " if error<0 else "조금 늦게 ")+("눌렀어요." if down else "뗐어요."))
		if not last_length.is_empty(): hint.text = last_length
		return
	taps.append(at)
	contact = id if down else -1
	if down: tone.play()
	else: tone.stop()
	if taps.size()==4:
		if Drill.valid_play(target,fails,taps): pass_task(taps)
		else: fail_task("누르는 길이와 쉬는 길이를 확인해요.")

func tick_play(at: int) -> void:
	var unit := Drill.beat(fails)
	var beat := floori(float(at)/unit)
	if beat!=last_beat and at<edges[3]:
		last_beat = beat
		clicks.play()
	var sound := at>=0 and (at<edges[1] or (at>=edges[2] and at<edges[3]))
	if phase==Phase.DEMO:
		if sound and not tone.playing: tone.play()
		if not sound: tone.stop()
		if at>edges[3]+300:
			next_question()
			return
	elif at>edges[taps.size()]+Drill.allowed(target,fails,taps.size()):
		fail_task("박자를 놓쳤어요." if contact==-1 else "조금 더 일찍 떼세요.")
		return
	var label := "꾹 누르기" if sound else "손 떼기"
	if at<0: label = "준비  %d" % -beat
	elif sound and contact!=-1: label = "그대로 유지"
	elif at>=edges[1] and at<edges[2] and contact==-1: label = "쉬기"
	pad_label.text = ("시범  " if phase==Phase.DEMO else "")+label
	var tint := Kit.TEAL if sound else Kit.CARD
	if pad.get_meta("tint",Color.TRANSPARENT)!=tint:
		pad.set_meta("tint",tint)
		pad.add_theme_stylebox_override("panel",Kit.flat(tint))
	max_progress = clampf(float(at)/edges[3],0,1)
	sheet.queue_redraw()

func _process(delta: float) -> void:
	if target==0: return
	if lock>0:
		lock = maxf(0,lock-minf(delta,0.1))
		if lock>0: return
		if phase==Phase.PASS:
			advance_task()
			return
		if phase==Phase.RETRY:
			if kind in [Kind.SYMBOL,Kind.WRITE]:
				phase = Phase.READY
				message.text = "금색 점에서 다시 시작해요."
				hint.text = "먼저 그린 획은 그대로 있어요."
				sheet.queue_redraw()
				return
			var help := kind==Kind.PLAY and fails>=2
			next_question()
			if help:
				lock = 0
				start_performance(true)
			return
	if phase in [Phase.PLAYING,Phase.DEMO]:
		tick_play(Time.get_ticks_msec()-start_ms)
	elif phase==Phase.DRAWING and kind==Kind.V:
		var now := Time.get_ticks_msec()-start_ms
		var unit := Drill.beat(fails)
		if now > (corner+1)*unit/2+Drill.tolerance(fails):
			fail_task("별을 따라 다음 점까지 움직여요.")
			return
		var beat := floori(float(now)/unit)
		if beat!=last_beat:
			last_beat = beat
			clicks.play()
		sheet.queue_redraw()

func is_dot() -> bool:
	return kind==Kind.SYMBOL and absi(target) in [3,6] and stroke==paths.size()-1

func begin_stroke(pos: Vector2,id: int) -> void:
	if phase!=Phase.READY or lock>0: return
	var path: PackedVector2Array = paths[stroke]
	v_error = 0
	corner = 0
	last_beat = -1
	if kind==Kind.V:
		var raw := []
		for pt in path: raw.append_array([pt.x,pt.y])
		path = Paths.line(raw,1.0,Vector2.ZERO)
	var slack := 38.0 + fails*4.0
	if not trace.start(path,pos,slack,54.0+mini(missed_starts,2)*9.0):
		missed_starts += 1
		message.text = "금색 점에서 시작해요."
		if missed_starts>=2: hint.text = "어려우면 아래 버튼을 사용해요."
		sheet.queue_redraw()
		return
	contact = id
	start_ms = Time.get_ticks_msec()
	phase = Phase.DRAWING
	sheet.queue_redraw()

func draw_event(pos: Vector2,up: bool,at: int) -> void:
	if phase!=Phase.DRAWING: return
	var previous := trace.last
	if is_dot():
		if pos.distance_to(trace.route[0])>60:
			fail_task("점 위에 손을 올렸다 떼세요.")
			return
		if up:
			stroke+=1
			pass_task([paths.size()])
		return
	# A missed drag event is different from tapping the start and releasing at the end.
	if (up and trace.cursor==0) or not trace.move(pos):
		fail_task("선을 벗어났어요. 한 획씩 천천히 그려요.")
		return
	if kind==Kind.V and corner<target:
		var expected := (corner+1)*Drill.beat(fails)/2
		var vertex: Vector2 = paths[0][corner+1]
		var nearest := Geometry2D.get_closest_point_to_segment(vertex,previous,trace.last)
		# Require all turns. On release allow the last quarter of the final arm to be short.
		var end_slack := trace.radius
		if up and corner+1==target:
			end_slack = maxf(end_slack,vertex.distance_to(paths[0][corner])*0.25)
		if nearest.distance_to(vertex) <= end_slack:
			var error := absi(at-expected)
			if error>Drill.tolerance(fails):
				fail_task("별보다 너무 빨라요." if at<expected else "별보다 조금 늦어요.")
				return
			corner+=1
			v_error = maxi(v_error,error)
	sheet.queue_redraw()
	if not up: return
	if not trace.complete() or (kind==Kind.V and (corner<target or absi(at-target*Drill.beat(fails)/2)>Drill.tolerance(fails))):
		fail_task("끝점까지 그린 뒤 손을 떼세요.")
		return
	contact = -1
	if kind==Kind.V:
		pass_task([v_error,corner])
		return
	stroke+=1
	if stroke<paths.size():
		phase = Phase.READY
		missed_starts = 0
		message.text = "마지막 점을 톡 누르세요." if is_dot() else "좋아요! 다음 획을 그려요."
		return
	if kind==Kind.WRITE and letter+1<label_for(target).length():
		letter+=1
		next_question()
		lock = 0
	else:
		pass_task([letter+1 if kind==Kind.WRITE else paths.size()])

func cancel_stroke() -> void:
	phase = Phase.READY
	contact = -1
	message.text = "손을 다시 올려 이 획부터 이어 가요."
	sheet.queue_redraw()

func _notification(what: int) -> void:
	if what not in [NOTIFICATION_APPLICATION_FOCUS_OUT,NOTIFICATION_APPLICATION_PAUSED]: return
	if phase==Phase.DRAWING:
		cancel_stroke()
	elif phase in [Phase.DEMO,Phase.PLAYING]:
		tone.stop()
		next_question()

func _input(event: InputEvent) -> void:
	if not visible or target==0: return
	if phase==Phase.PLAYING and event is InputEventKey and event.physical_keycode==KEY_SPACE:
		get_viewport().set_input_as_handled()
		if not event.echo: play_event(event.pressed,1000,Time.get_ticks_msec()-start_ms)
		return
	if phase!=Phase.PLAYING and not (kind in [Kind.V,Kind.WRITE,Kind.SYMBOL] and phase in [Phase.READY,Phase.DRAWING]): return
	var pos: Vector2
	var id := 999
	var drag := false
	var down := false
	if event is InputEventScreenTouch:
		id = event.index
		pos = event.position
		down = event.pressed
		if event.canceled and id==contact:
			if phase==Phase.DRAWING:
				cancel_stroke()
			else:
				fail_task("다시 시작해요.")
			return
	elif event is InputEventScreenDrag:
		pos = event.position
		drag = true
		id = event.index
	elif event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT:
		pos = event.position
		down = event.pressed
	elif event is InputEventMouseMotion:
		pos = event.position
		drag = true
	else: return
	if phase==Phase.PLAYING:
		if not drag and (not down or pad.get_global_rect().has_point(pos)):
			get_viewport().set_input_as_handled()
			play_event(down,id,Time.get_ticks_msec()-start_ms)
		return
	var at := pos-sheet.global_position
	if down and sheet.get_global_rect().has_point(pos):
		get_viewport().set_input_as_handled()
		if contact==-1: begin_stroke(at,id)
	elif contact==id:
		get_viewport().set_input_as_handled()
		draw_event(at,not drag,Time.get_ticks_msec()-start_ms)

func glyph(code: int,center: Vector2,h: int) -> void:
	var ticks := absi(code)
	if ticks in [1,3]:
		var mark := String.chr((0x1D13E if code<0 else 0x1D160) if ticks==1 else (0x1D13D if code<0 else 0x1D15F))
		var w := Notes.MUSIC.get_string_size(mark,HORIZONTAL_ALIGNMENT_LEFT,-1,h).x
		sheet.draw_string(Notes.MUSIC,center+Vector2(-w/2,h*0.36),mark,HORIZONTAL_ALIGNMENT_LEFT,-1,h,Kit.INK_DARK)
		if ticks==3: sheet.draw_circle(center+Vector2(w/2+h*0.08,h*0.16),h*0.055,Kit.INK_DARK)
	else:
		Notes.draw_glyph(sheet,center,ticks/2,h,code<0,Kit.INK_DARK)

func draw_sheet() -> void:
	if target==0: return
	if kind==Kind.TYPE:
		glyph(target,Vector2(290,136),156)
	elif kind==Kind.PLAY:
		var codes := [target,-2,2] if target>0 else [2,target,2]
		var t := max_progress*edges[3]
		for i in range(3):
			var x := 100+i*190
			var code: int = codes[i]
			var progress := clampf((t-edges[i])/(edges[i+1]-edges[i]),0,1)
			if t>=edges[i] and t<edges[i+1]:
				sheet.draw_rect(Rect2(x-86,27,172,312),Color(Kit.GOLD,0.45))
			glyph(code,Vector2(x,115),105)
			Marks.draw(sheet,Vector2(x,227),absi(code),Kit.TEAL,minf(46,148.0/(absi(code)*0.64)),progress,code<0)
			sheet.draw_string(Fonts.BOLD,Vector2(x-90,309),LENGTHS[absi(code)]+(" 쉬기" if code<0 else ""),HORIZONTAL_ALIGNMENT_CENTER,180,Fonts.step(28),Kit.INK_DARK)
		if phase in [Phase.PLAYING,Phase.DEMO,Phase.PASS]:
			sheet.draw_rect(Rect2(20,349,540*max_progress,10),Kit.TEAL)
	else:
		if kind==Kind.SYMBOL:
			glyph(target,Vector2(517,68),72)
			if stroke>0 or phase==Phase.PASS:
				if target in [1,2,3]:
					sheet.draw_colored_polygon(paths[0],Kit.TEAL)
				if target in [-4,-6,-8]:
					sheet.draw_colored_polygon(paths[0],Kit.INK_DARK)
		if target in [-4,-6,-8]:
			sheet.draw_line(Vector2(87,262),Vector2(493,262),Kit.INK_DARK,5)
		for i in range(paths.size()):
			var path: PackedVector2Array = paths[i]
			var color := Kit.TEAL if i<stroke or phase==Phase.PASS else Color(Kit.INK_DARK,0.42 if i==stroke else 0.15)
			if kind==Kind.SYMBOL and absi(target) in [3,6] and i==paths.size()-1:
				sheet.draw_circle(path[0],22,color)
			else:
				sheet.draw_polyline(path,color,20,true)
			if i!=stroke or phase==Phase.PASS: continue
			if phase==Phase.DRAWING and trace.cursor>0:
				sheet.draw_polyline(trace.route.slice(0,trace.cursor+1),Kit.TEAL,21,true)
			var dot := path[0]
			if phase==Phase.DRAWING:
				dot = trace.route[mini(trace.cursor+3,trace.route.size()-1)]
				if kind==Kind.V:
					var time := clampf(float(Time.get_ticks_msec()-start_ms)*2/Drill.beat(fails),0,target)
					var k := mini(floori(time),target-1)
					dot = path[k].lerp(path[k+1],time-k)
			elif path.size()>5 and not is_dot():
				var a := mini(5,path.size()-2)
				var d := path[a].direction_to(path[a+1])
				for angle in [-0.7,0.7]:
					sheet.draw_line(path[a],path[a]-d.rotated(angle)*18,Kit.TEAL,5,true)
			if phase==Phase.READY:
				sheet.draw_circle(dot,44+mini(2,missed_starts)*7,Color(Kit.GOLD_DEEP,0.25))
			sheet.draw_circle(dot,26,Kit.INK_DARK)
			sheet.draw_circle(dot,20,Kit.GOLD)
			if kind==Kind.V: sheet.draw_string(Fonts.BOLD,dot+Vector2(-22,9),"★",HORIZONTAL_ALIGNMENT_CENTER,44,Fonts.step(22),Kit.INK_DARK)
