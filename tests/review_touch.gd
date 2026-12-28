extends RefCounted

const Quiz = preload("res://modes/shared/beat_review.gd")
const Drill = preload("res://modes/shared/review_drill.gd")
const Solve = preload("res://tests/solve_review.gd")

static func finger(q: Quiz, at: Vector2, down: bool, index:=1, canceled:=false) -> void:
	var ev := InputEventScreenTouch.new()
	ev.index = index
	ev.position = q.sheet.global_position+at
	ev.pressed = down
	ev.canceled = canceled
	q._input(ev)

static func drag(q: Quiz, at: Vector2) -> void:
	var ev := InputEventScreenDrag.new()
	ev.index = 1
	ev.position = q.sheet.global_position+at
	q._input(ev)

static func exercise(root: Node, check: Callable) -> void:
	var q := Quiz.new()
	root.add_child(q)
	q.questions = [3]
	q.kinds = [Drill.Kind.SYMBOL]
	q.next_question()
	Solve.tick(q,6)
	var offset := Vector2(27,21)
	var path: PackedVector2Array = q.paths[0]
	finger(q,path[0]+offset,true)
	finger(q,path[0],true,2)
	finger(q,path[0],false,2)
	check.call(q.phase==Quiz.Phase.DRAWING and q.contact==1,"A second finger must not steal a stroke")
	for i in range(1,path.size()-3): drag(q,path[i]+offset)
	finger(q,path[-4]+offset,false)
	check.call(q.stroke==1 and q.phase==Quiz.Phase.READY,"Offset touch follows the head even when lifted just short")
	path = q.paths[1]
	finger(q,path[0],true)
	drag(q,path[2])
	finger(q,path[2],false,1,true)
	check.call(q.stroke==1 and q.contact==-1 and q.fails==0,"Canceled input preserves the last completed stroke")
	finger(q,path[0],true)
	finger(q,path[-1],false)
	check.call(q.phase==Quiz.Phase.RETRY and q.stroke==1,"Tapping endpoints is not tracing")
	Solve.tick(q,17)
	finger(q,path[0],true)
	for i in range(1,path.size()): drag(q,path[i])
	finger(q,path[-1],false)
	check.call(q.stroke==2 and q.is_dot(),"Only the final dot remains")
	var dot: Vector2 = q.paths[2][0]+offset
	finger(q,dot,true)
	finger(q,dot,false)
	check.call(q.phase==Quiz.Phase.PASS,"Finish the dot with one deliberate tap")
	q.queue_free()
	q = Quiz.new()
	root.add_child(q)
	q.questions = [-1]
	q.kinds = [Drill.Kind.WRITE]
	q.letter = 2
	q.next_question()
	Solve.tick(q,6)
	q.stroke = 3 # short upright in 쉼
	path = q.paths[3]
	finger(q,path[0]+offset,true)
	drag(q,path[3]+offset)
	drag(q,path[6]+offset)
	finger(q,path[6]+offset,false)
	check.call(q.stroke==4,"A three-quarter short stroke is accepted with offset")
	q.use_typing()
	check.call(q.phase==Quiz.Phase.TYPING and q.tiles[0].visible,"Finger users can switch to letter tiles")
	q.queue_free()
	q = Quiz.new()
	root.add_child(q)
	q.questions = [4]
	q.kinds = [Drill.Kind.V]
	q.next_question()
	Solve.tick(q,6)
	finger(q,q.paths[0][0],true)
	for pt in q.trace.route:
		drag(q,pt)
		if q.phase==Quiz.Phase.RETRY: break
	check.call(q.phase==Quiz.Phase.RETRY and q.answers.is_empty(),"Drawing too fast cannot pass a V")
	Solve.tick(q,22)
	q.submit()
	check.call(q.kind==Drill.Kind.PLAY and q.answers.is_empty(),"V fallback still requires direct performance")
	q.queue_free()
