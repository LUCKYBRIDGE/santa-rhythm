extends RefCounted
## Review v2. All times are milliseconds relative to the first downbeat.
enum Kind { PLAY, V, SYMBOL, WRITE, TYPE }
const LENGTHS := [1,2,3,4,6,8]
const SPEEDS := [750,900,1000,1000]
const WINDOWS := [190,235,295,355]

static func beat(fails: int) -> int:
	return SPEEDS[clampi(fails,0,3)]

static func tolerance(fails: int) -> int:
	return WINDOWS[clampi(fails,0,3)]

# Every phrase has two attacks. The rest can never pass through silence alone.
static func edges(code: int, fails: int) -> Array[int]:
	var unit := beat(fails)
	var length := absi(code) * unit / 2
	return [0, length if code > 0 else unit, unit+length, unit*2+length]

static func allowed(code: int, fails: int, index: int) -> int:
	var times := edges(code,fails)
	var adjacent := beat(fails)
	if index > 0: adjacent = mini(adjacent,times[index]-times[index-1])
	if index < 3: adjacent = mini(adjacent,times[index+1]-times[index])
	return mini(tolerance(fails), adjacent * 2 / 5)

static func valid_play(code: int, fails: int, actual: Array) -> bool:
	if actual.size() != 4: return false
	var expected := edges(code,fails)
	for i in range(4):
		if absi(int(actual[i])-expected[i]) > allowed(code,fails,i): return false
		if i > 0:
			var span := expected[i]-expected[i-1]
			if absi(int(actual[i])-int(actual[i-1])-span) > mini(tolerance(fails),span*2/5): return false
	return true

static func award(row: Array) -> int:
	var fails := int(row[2])
	if fails > 0: return maxi(5,20-5*fails)
	if row[1] == Kind.PLAY:
		var expected := edges(row[0],fails)
		for i in range(4):
			if absi(int(row[3+i])-expected[i]) > 115: return 20
	elif row[1] == Kind.V and row[3] > 115:
		return 20
	return 25

static func bonus(rows: Array) -> int:
	var total := 0
	for row in rows: total += award(row)
	return total / maxi(1,rows.size())

# Points are resampled to near-even spacing. A single jump to the end cannot
# consume the entire stroke; small hand tremors are harmless.
var route := PackedVector2Array()
var cursor := 0
var last := Vector2.ZERO
var distance := 0.0
var length := 0.0
var radius := 30.0
var offset := Vector2.ZERO

func start(path: PackedVector2Array, pos: Vector2, slack: float, start_radius := 0.0) -> bool:
	if path.size() < 2 or pos.distance_to(path[0]) > maxf(slack,start_radius): return false
	# A finger can conceal the start dot. Anchor the whole stroke to that first contact.
	offset = (pos-path[0]).limit_length(slack)
	pos -= offset
	route = path
	cursor = 0
	last = pos
	distance = 0
	length = 0
	radius = slack
	for i in range(1,path.size()): length += path[i-1].distance_to(path[i])
	return true

func move(pos: Vector2) -> bool:
	pos -= offset
	var travel := last.distance_to(pos)
	distance += travel
	if distance > length * 2.35 + radius or travel > radius*3.5: return false
	var steps := maxi(1,ceili(travel/7))
	for step in range(1,steps+1):
		var point := last.lerp(pos,float(step)/steps)
		var best := cursor
		for i in range(cursor+1,mini(cursor+5,route.size())):
			if point.distance_squared_to(route[i]) < point.distance_squared_to(route[best]):
				best = i
		if point.distance_to(route[best]) > radius: return false
		cursor = best
	last = pos
	return true

func complete() -> bool:
	# Short finger strokes often lift a few pixels before the endpoint.
	var progress := float(cursor) / (route.size()-1)
	if distance < length*0.60 or progress < 0.75: return false
	# On a long stroke, a small missing tail can exceed a finger's radius.
	return last.distance_to(route[-1]) <= radius or (progress >= 0.88 and distance >= length*0.78)
