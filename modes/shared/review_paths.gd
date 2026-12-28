extends RefCounted
## Ordered center lines, drawn at one character per practice card.
const LETTERS := {
	"점":[[15,15,51,15],[36,15,29,35,10,51],[31,31,51,50],[55,32,80,32],[80,9,80,54],[23,63,23,91,80,91,80,63,23,63]],
	"2":[[23,30,27,19,37,12,56,11,68,17,74,28,72,40,65,51,24,88,77,88]],
	"4":[[61,12,17,65,83,65],[65,12,65,90]],
	"8":[[50,48,32,40,27,28,31,17,42,10,57,10,69,17,73,28,68,40,50,48,30,59,24,71,30,84,43,91,57,91,70,84,76,71,70,59,50,48]],
	"분":[[23,9,23,42,78,42,78,9],[23,25,78,25],[9,55,91,55],[50,55,50,74],[24,69,24,91,81,91]],
	"음":[[50,8,35,10,27,16,25,24,30,32,41,36,59,36,70,32,75,24,73,16,65,10,50,8],[9,49,91,49],[22,62,22,91,78,91,78,62,22,62]],
	"표":[[20,14,80,14],[34,16,34,52],[66,16,66,52],[18,54,82,54],[38,63,38,85],[62,63,62,85],[8,86,92,86]],
	"쉼":[[37,9,31,25,13,38],[33,22,55,37],[9,48,63,48],[37,48,37,62],[79,8,79,63],[21,69,21,93,79,93,79,69,21,69]],
	"온":[[50,8,35,10,27,16,25,24,30,32,41,36,59,36,70,32,75,24,73,16,65,10,50,8],[50,38,50,53],[9,55,91,55],[23,68,23,91,81,91]]
}

static func line(raw: Array, scale: float, origin: Vector2) -> PackedVector2Array:
	var path := PackedVector2Array()
	for i in range(0,raw.size(),2):
		var p := origin+scale*Vector2(raw[i],raw[i+1])
		if not path.is_empty():
			var start := path[-1]
			var count := ceili(start.distance_to(p)/9.0)
			for j in range(1,count): path.append(start.lerp(p,float(j)/count))
		path.append(p)
	return path

static func ellipse(x: float,y: float,w: float,h: float) -> Array:
	var pts := []
	for i in range(33):
		var angle := TAU*i/32
		pts.append(x+w*cos(angle))
		pts.append(y+h*sin(angle)-w*0.16*cos(angle))
	return pts

static func glyph(code: int) -> Array:
	var n := absi(code)
	var raw := []
	if code > 0:
		raw.append(ellipse(42,50 if n==8 else 73,23 if n==8 else 15,12))
		if n!=8: raw.append([57,71,57,10])
		if n==1: raw.append([57,10,62,20,73,28,77,38,74,49])
	elif n == 1:
		raw = [[28,29,27,21,35,19,41,29,50,31,65,25,40,86]]
	elif n in [2,3]:
		raw = [[35,10,56,31,41,49,57,65,40,59,32,66,36,78,48,88]]
	else:
		var y := 50 if n==8 else 30
		raw = [[20,y,65,y,65,y+20,20,y+20,20,y]]
	if n in [3,6]:
		var y := 70 if code>0 else 43
		raw.append([80,y,81,y])
	return raw

static func strokes(raw: Array) -> Array:
	var paths := []
	for stroke in raw: paths.append(line(stroke,4.8,Vector2(50,22)))
	return paths

static func zigzag(ticks: int) -> PackedVector2Array:
	var points := PackedVector2Array()
	var dx := minf(132,490.0/ticks)
	for i in range(ticks+1):
		points.append(Vector2(290+(i-ticks*0.5)*dx,160 if i%2==0 else 364))
	return points
