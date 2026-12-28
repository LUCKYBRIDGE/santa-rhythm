extends RefCounted

const Drill = preload("res://modes/shared/review_drill.gd")
const Quiz = preload("res://modes/shared/beat_review.gd")

static func tick(quiz, frames: int) -> void:
	for i in range(frames):
		if quiz.lock > 0: quiz._process(0.1)

static func play(quiz) -> void:
	quiz.submit()
	for i in range(4):
		quiz.play_event(i%2==0,7,quiz.edges[i])

static func trace_task(quiz, check: Callable) -> void:
	var guard := 0
	while quiz.phase==Quiz.Phase.READY and guard<50:
		tick(quiz,6)
		guard+=1
		var path: PackedVector2Array = quiz.paths[quiz.stroke]
		quiz.begin_stroke(path[0],4)
		var route: PackedVector2Array = quiz.trace.route
		for i in range(1,route.size()):
			var elapsed := roundi(float(i)/(route.size()-1)*quiz.target*Drill.beat(quiz.fails)/2)
			quiz.draw_event(route[i],i==route.size()-1,elapsed)
		check.call(quiz.phase!=Quiz.Phase.RETRY,"Tracing the center line must pass: "+str(quiz.target)+" / "+str(quiz.kind)+" / "+quiz.message.text)
	check.call(guard<50,"A trace must finish")

static func solve(quiz, check: Callable, retry := false) -> void:
	check.call(quiz != null and quiz.visible, "A blocking review must be visible before results")
	if quiz == null: return
	var count: int = quiz.questions.size()
	check.call(count>=1 and count<=3 and quiz.kinds[0]==Drill.Kind.PLAY, "Every round requires a performance")
	for i in range(count):
		quiz.submit()
		check.call(quiz.answers.size()==i and quiz.lock>0,"No fast forward on entry")
		tick(quiz,6)
		match quiz.kind:
			Drill.Kind.PLAY:
				if retry and i==0:
					quiz.submit()
					quiz.play_event(true,1,0)
					quiz.play_event(false,1,25)
					check.call(quiz.phase==Quiz.Phase.RETRY and quiz.answers.is_empty(),"Mashing cannot pass")
					tick(quiz,21)
				play(quiz)
			Drill.Kind.TYPE:
				for ch in Quiz.label_for(quiz.target):
					for j in range(9):
						if quiz.tiles[j].text==ch: quiz.tile(j)
				quiz.submit()
			_: trace_task(quiz,check)
		check.call(quiz.phase==Quiz.Phase.PASS,"Finish the assigned task with real inputs")
		quiz.submit()
		check.call(quiz.answers.size()==i+1,"Submit cannot duplicate credit")
		tick(quiz,15)
	check.call(not quiz.visible and quiz.answers.size()==count,"Only a complete review releases the result")
