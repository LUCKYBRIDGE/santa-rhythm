extends Node3D

const Chart = preload("res://scripts/rhythm_chart.gd")
const Grades = preload("res://scripts/delivery_grade.gd")
const Quality = preload("res://modes/shared/quality.gd")
const TRAVEL_PER_BEAT := 2.65
const DELIVERY_DEPTH := 0.55
const NEAR_LIMIT := 7.3
const FAR_LIMIT := -49.0
const LOW_FAR_LIMIT := -36.0
## Many small parts gathered into one mesh, so a whole house or tree is drawn at once instead of part by part.
## Houses are built while a song plays, so boxes, nearly all of a house, are copied in whole blocks.
class Shape:
	const BOX_LIMIT := 128
	static var box_order := PackedInt32Array()
	var box_shape: Array
	var boxes := 0
	var points := PackedVector3Array()
	var normals := PackedVector3Array()
	var tints := PackedColorArray()
	var extras: Array[Array] = []
	# 저사양: the light each side catches is painted into its colour here, instead of being worked out for every pixel.
	static var coats := {}

	func _init(unit_box: Array) -> void:
		box_shape = unit_box
		if box_order.is_empty():
			var corners: int = box_shape[Mesh.ARRAY_VERTEX].size()
			for i in range(BOX_LIMIT):
				for index in box_shape[Mesh.ARRAY_INDEX]:
					box_order.append(i * corners + index)

	func box(where: Vector3, dimensions: Vector3, tint: Color, turn := 0.0) -> void:
		assert(boxes < BOX_LIMIT)
		boxes += 1
		var turned := Basis(Vector3.BACK, turn)
		points.append_array(Transform3D(turned * Basis.from_scale(dimensions), where) * (box_shape[Mesh.ARRAY_VERTEX] as PackedVector3Array))
		normals.append_array(Transform3D(turned, Vector3.ZERO) * (box_shape[Mesh.ARRAY_NORMAL] as PackedVector3Array))
		if Quality.low:
			var key := [tint, turn]
			if not coats.has(key):
				coats[key] = lit_coat(tint, Transform3D(turned, Vector3.ZERO) * (box_shape[Mesh.ARRAY_NORMAL] as PackedVector3Array))
			tints.append_array(coats[key])
		else:
			paint(tint)

	## The colour a surface shows under those lights, as the engine would work it out for a plain, matte material.
	static func lit(tint: Color, facing: Vector3) -> Color:
		var light: Color = AMBIENT[0].srgb_to_linear() * AMBIENT[1]
		for lamp in [MOON, FILL]:
			var toward := Basis.from_euler(lamp[2] * (PI / 180.0)).z
			light += lamp[0].srgb_to_linear() * lamp[1] * maxf(0.0, facing.dot(toward))
		var seen := (tint.srgb_to_linear() * light).linear_to_srgb().clamp()
		return Color(seen, 1.0)

	static func lit_coat(tint: Color, facing: PackedVector3Array) -> PackedColorArray:
		var coat := PackedColorArray()
		for side in facing:
			coat.append(lit(tint, side))
		return coat

	## Any other shape. These join after the boxes.
	func add(shape: Array, place: Transform3D, tint: Color) -> void:
		var facing := Transform3D(place.basis.inverse().transposed(), Vector3.ZERO) * (shape[Mesh.ARRAY_NORMAL] as PackedVector3Array)
		for i in range(facing.size()):
			facing[i] = facing[i].normalized()
		extras.append([place * (shape[Mesh.ARRAY_VERTEX] as PackedVector3Array), facing, shape[Mesh.ARRAY_INDEX], tint])

	func triangle(corners: PackedVector3Array, normal: Vector3, tint: Color) -> void:
		extras.append([corners, PackedVector3Array([normal, normal, normal]), PackedInt32Array([0, 1, 2]), tint])

	func paint(tint: Color) -> void:
		var coat := PackedColorArray()
		coat.resize(points.size() - tints.size())
		coat.fill(tint)
		tints.append_array(coat)

	func commit(into: ArrayMesh, surface: Material) -> void:
		var order := box_order.slice(0, boxes * box_shape[Mesh.ARRAY_INDEX].size())
		for extra in extras:
			var first := points.size()
			points.append_array(extra[0])
			normals.append_array(extra[1])
			if Quality.low:
				tints.append_array(lit_coat(extra[3], extra[1]))
			else:
				paint(extra[3])
			for index in extra[2]:
				order.append(first + index)
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = points
		arrays[Mesh.ARRAY_NORMAL] = normals
		arrays[Mesh.ARRAY_COLOR] = tints
		arrays[Mesh.ARRAY_INDEX] = order
		into.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		into.surface_set_material(into.get_surface_count() - 1, surface)

# The village's lights: colour, strength, and where each shines from (degrees).
const AMBIENT := [Color("#a5afd7"), 0.88]
const MOON := [Color("#e3e1ff"), 0.77, Vector3(-38.0, -35.0, 0.0)]
const FILL := [Color("#ffcaba"), 0.25, Vector3(-26.0, 150.0, 0.0)]

const HOUSE_PROFILES := [Vector3(1.00, 1.08, 39.0), Vector3(0.88, 1.39, 45.0), Vector3(1.17, 0.88, 30.0)]

var houses: Dictionary = {}
var landing_grades: Dictionary = {}
var trees: MultiMesh
var tree_places: Array[Transform3D] = []
var tree_gap := 2.24
# Built house shapes by form, length and wall colour. Building one takes long enough to drop a frame on a slow phone,
# so a song's houses are made before they are needed, one a frame, and then shared.
static var shapes := {}
var to_build: Array[Vector3i] = []
var camera: Camera3D
var atmosphere: Environment
var moon: DirectionalLight3D
var light_mood := INF
var chart: Chart
var current_target: int = -1
var last_target: int = -1
var palette: Dictionary = {}
var shutters: Array[Color] = []
# Everything that never changes colour shares this one material; each part's colour is painted on its corners.
var painted: StandardMaterial3D
var rim_light: StandardMaterial3D
var unit_box := BoxMesh.new()
var box_shape: Array
var wreath_shape: Array
var ground_shape: Array

func _ready() -> void:
	unit_box.size = Vector3.ONE
	palette["snow"] = Color("#dbe1fa")
	palette["shade_snow"] = Color("#a2b1d5")
	palette["wood"] = Color("#423047")
	palette["trim"] = Color("#b18972")
	palette["roof"] = Color("#50384f")
	palette["mortar"] = Color("#d6aa9c")
	palette["brick"] = Color("#8f5256")
	palette["leaf"] = Color("#164750")
	palette["wreath"] = Color("#3a6e52")
	palette["berry"] = Color("#b14c62")
	palette["dark"] = Color("#211d36")
	shutters = [Color("#476f7e"), Color("#945269"), Color("#947254"), Color("#547264")]
	painted = material(Color.WHITE)
	painted.vertex_color_use_as_albedo = true
	painted.vertex_color_is_srgb = true
	rim_light = material(palette["trim"])
	rim_light.emission_enabled = true
	rim_light.emission = Color("#ffbd65")
	glow(rim_light, 0.83)
	box_shape = unit_box.get_mesh_arrays()
	var wreath := TorusMesh.new()
	wreath.inner_radius = 0.064
	wreath.outer_radius = 0.101
	wreath.rings = 12
	wreath.ring_segments = 8
	wreath_shape = wreath.get_mesh_arrays()
	var ground := CylinderMesh.new()
	ground.top_radius = 1.0
	ground.bottom_radius = 1.0
	ground.height = 0.12
	ground.radial_segments = 18
	ground_shape = ground.get_mesh_arrays()

	var environment := WorldEnvironment.new()
	atmosphere = Environment.new()
	atmosphere.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	atmosphere.ambient_light_color = AMBIENT[0]
	atmosphere.ambient_light_energy = AMBIENT[1]
	environment.environment = atmosphere
	add_child(environment)

	moon = DirectionalLight3D.new()
	moon.rotation_degrees = MOON[2]
	moon.light_color = MOON[0]
	moon.light_energy = MOON[1]

	var fill := DirectionalLight3D.new()
	fill.rotation_degrees = FILL[2]
	fill.light_color = FILL[0]
	fill.light_energy = FILL[1]
	for lamp in [moon, fill]:
		lamp.visible = not Quality.low
		add_child(lamp)

	camera = Camera3D.new()
	camera.position = Vector3(0, 9.0, 16.0)
	camera.fov = 43.0
	camera.far = 105.0
	add_child(camera)
	camera.look_at(Vector3(0, 1.94, -8.0))
	camera.make_current()

	var random := RandomNumberGenerator.new()
	random.seed = 1983
	trees = MultiMesh.new()
	trees.transform_format = MultiMesh.TRANSFORM_3D
	trees.mesh = tree_mesh()
	trees.instance_count = 14 if Quality.low else 24
	# The trees only slide along the road, so their bounds need no new sum every frame.
	trees.custom_aabb = AABB(Vector3(-12.0, -1.0, -50.0), Vector3(24.0, 8.0, 62.0))
	tree_gap = 53.76 / trees.instance_count
	for i in range(trees.instance_count):
		var size := random.randf_range(0.65, 1.5)
		var place := Vector3((-1 if i % 2 == 0 else 1) * random.randf_range(4.8, 8.9), 0.0, 0.0)
		tree_places.append(Transform3D(Basis(Vector3.UP, random.randf_range(0, TAU)).scaled(Vector3.ONE * size), place))
	var forest := MultiMeshInstance3D.new()
	forest.multimesh = trees
	forest.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(forest)

func update_lighting(mood: float) -> void:
	if is_equal_approx(light_mood, mood):
		return
	light_mood = mood
	var warm := maxf(0.0, mood)
	var cold := maxf(0.0, -mood)
	if Quality.low:
		# The light is part of the paint, so the mood is a tint over all of it.
		painted.albedo_color = Color.WHITE.lerp(Color(1.42, 1.24, 0.98), warm).lerp(Color(0.68, 0.72, 0.78), cold)
		return
	atmosphere.ambient_light_color = Color("#a5afd7").lerp(Color("#f3cdb7"), warm).lerp(Color("#8492ba"), cold)
	atmosphere.ambient_light_energy = 0.88 + warm * 0.28 - cold * 0.24
	moon.light_color = Color("#e3e1ff").lerp(Color("#fff0d0"), warm).lerp(Color("#a8b3cd"), cold)
	moon.light_energy = 0.77 + warm * 0.25 - cold * 0.23

func configure(song: Chart) -> void:
	chart = song
	for house in houses.values():
		remove_child(house["node"])
		house["node"].queue_free()
	houses.clear()
	landing_grades.clear()
	last_target = -1
	current_target = -1
	prepare(chart)
	update_time(-chart.intro_seconds, -1)

## Lines up the house shapes a song needs. The start screen calls this, so they are ready before the song is.
func prepare(song: Chart) -> void:
	to_build.clear()
	for note in song.notes:
		var key := shape_key(note)
		if not shapes.has(key) and not to_build.has(key):
			to_build.append(key)

func update_time(seconds: float, target_id: int) -> void:
	if not to_build.is_empty():
		var key: Vector3i = to_build.pop_front()
		if not shapes.has(key):
			shapes[key] = house_shape(key)
	var beat := seconds / chart.beat_seconds if chart != null else 0.0
	for i in range(tree_places.size()):
		tree_places[i].origin.z = 8.0 - fposmod(i * tree_gap - beat * TRAVEL_PER_BEAT, 54.0)
		trees.set_instance_transform(i, tree_places[i])

	if chart == null:
		return
	var nearest := seconds + (DELIVERY_DEPTH - NEAR_LIMIT) / TRAVEL_PER_BEAT * chart.beat_seconds
	var first := first_house_after(nearest)
	var farthest := seconds + (DELIVERY_DEPTH - (LOW_FAR_LIMIT if Quality.low else FAR_LIMIT)) / TRAVEL_PER_BEAT * chart.beat_seconds
	var visible_houses: Dictionary = {}
	for index in range(first, chart.notes.size()):
		var note := chart.notes[index]
		if note.start >= farthest:
			break
		if note.finish >= farthest or note.finish <= nearest:
			continue
		if not houses.has(note.id):
			houses[note.id] = make_house(note)
			refresh_house(note.id)
		var building: Node3D = houses[note.id]["node"]
		building.position.z = DELIVERY_DEPTH - (note.finish - seconds) / chart.beat_seconds * TRAVEL_PER_BEAT
		visible_houses[note.id] = true
	for id in houses.keys():
		if not visible_houses.has(id):
			var building: Node3D = houses[id]["node"]
			remove_child(building)
			building.queue_free()
			houses.erase(id)

	if target_id != current_target:
		last_target = current_target
		current_target = target_id
		refresh_house(last_target)
		refresh_house(current_target)

func first_house_after(time: float) -> int:
	var low := 0
	var high := chart.notes.size()
	while low < high:
		@warning_ignore("integer_division")
		var middle := (low + high) / 2
		# Notes are ordered by start; a note can only be gone once even the longest one would be.
		if chart.notes[middle].start + chart.longest_note <= time:
			low = middle + 1
		else:
			high = middle
	return low

func refresh_house(id: int) -> void:
	if not houses.has(id):
		return
	var house: Dictionary = houses[id]
	var pulse: Tween = house.get("pulse")
	if pulse != null:
		pulse.kill()
	var grade: String = landing_grades.get(id, "")
	var light: StandardMaterial3D = house["window"]
	if Grades.delivered(grade):
		var rank: int = Grades.FEEDBACK[grade]["rank"]
		light.albedo_color = Color("#efb274").lerp(Color("#fff0bb"), rank / 4.0)
		glow(light, 0.35 + rank * 0.15)
	elif grade in ["bad", "miss"]:
		light.albedo_color = Color("#977664")
		glow(light, 0.11)
	else:
		light.albedo_color = Color("#d6a377") if id == current_target else Color("#bc8d75")
		glow(light, 0.31 if id == current_target else 0.16)
	house["rim"].visible = grade.is_empty() and id == current_target

## How brightly a lamp shines by itself. 저사양 materials take no light, so there its glow is worked into the colour.
func glow(lamp: StandardMaterial3D, energy: float) -> void:
	lamp.emission_energy_multiplier = energy
	if not Quality.low:
		return
	# The colour set just before is the unlit one; while a glow fades, the first one is kept.
	if lamp.albedo_color != lamp.get_meta("shown", Color.TRANSPARENT):
		lamp.set_meta("plain", lamp.albedo_color)
	var plain: Color = Shape.lit(lamp.get_meta("plain"), Vector3.BACK).srgb_to_linear()
	lamp.albedo_color = (plain + lamp.emission.srgb_to_linear() * energy).linear_to_srgb().clamp()
	lamp.albedo_color.a = 1.0
	lamp.set_meta("shown", lamp.albedo_color)

func mark_landing(id: int, grade: String, fever := false) -> void:
	landing_grades[id] = grade
	refresh_house(id)
	if not houses.has(id) or not Grades.delivered(grade):
		return
	var house: Dictionary = houses[id]
	var light: StandardMaterial3D = house["window"]
	var steady := light.emission_energy_multiplier
	var bright := 0.66 + int(Grades.FEEDBACK[grade]["rank"]) * 0.44 + (0.68 if fever else 0.0)
	glow(light, bright)
	var pulse: Tween = house["node"].create_tween()
	pulse.tween_method(func(energy: float): glow(light, energy), bright, steady, 0.46).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	house["pulse"] = pulse

func reset_lights(result_history: Dictionary) -> void:
	current_target = -1
	last_target = -1
	landing_grades.clear()
	for id in result_history:
		landing_grades[id] = result_history[id]["grade"]
	for id in houses:
		refresh_house(id)

func target_point(id: int, grade: String, drawing_size: Vector2) -> Vector2:
	if not houses.has(id):
		return Vector2(drawing_size.x * 0.5, drawing_size.y * 0.81)
	var house: Dictionary = houses[id]
	var point: Node3D = house["chimney"]
	match grade:
		"okay": point = house["rim_point"]
		"bad": point = house["snow_point"]
	return project_point(point, drawing_size)

func window_point(id: int, drawing_size: Vector2) -> Vector2:
	if not houses.has(id):
		return Vector2(drawing_size.x * 0.5, drawing_size.y * 0.81)
	return project_point(houses[id]["welcome"], drawing_size)

func project_point(point: Node3D, drawing_size: Vector2) -> Vector2:
	var viewport_size := get_viewport().get_visible_rect().size
	if viewport_size.x < 1.0 or viewport_size.y < 1.0:
		return Vector2(drawing_size.x * 0.5, drawing_size.y * 0.81)
	return camera.unproject_position(point.global_position) * drawing_size / viewport_size

func shape_key(note: Chart.Entry) -> Vector3i:
	return Vector3i(note.id % HOUSE_PROFILES.size(), note.ticks, note.id % shutters.size())

func make_house(note: Chart.Entry) -> Dictionary:
	var key := shape_key(note)
	if not shapes.has(key):
		shapes[key] = house_shape(key)
	var shape: Dictionary = shapes[key]
	var home := Node3D.new()
	# The middle of three columns takes turns between the two sides of the street.
	var left := note.lane == 0 or (note.lane == 1 and chart.lanes.size() > 2 and note.id % 2 == 0)
	home.position.x = -2.08 if left else 2.08
	home.position.x += sin(note.id * 2.6) * 0.12
	# Houses of one shape still stand a little taller or shorter than each other.
	home.scale = Vector3(0.65, 0.65 * (1.0 + sin(note.id * 1.4) * 0.045), 0.65)
	home.rotation.y = deg_to_rad(8.0 if left else -8.0) + sin(note.id) * 0.08
	add_child(home)

	var window := material(Color("#c5a078"))
	window.emission_enabled = true
	window.emission = Color("#ec873b")
	glow(window, 0.17)
	mesh(home, shape["building"], Vector3.ZERO, null).set_surface_override_material(1, window)
	var rim := mesh(home, unit_box, shape["rim"], rim_light)
	rim.scale = Vector3(0.45, 0.031, 0.44)
	rim.visible = false
	return {"node": home, "chimney": point(home, shape["chimney"]), "rim_point": point(home, shape["rim_point"]),
		"snow_point": point(home, shape["snow_point"]), "window": window, "welcome": point(home, shape["welcome"]), "rim": rim}

func house_shape(key: Vector3i) -> Dictionary:
	var form := key.x
	var ticks := key.y
	var profile: Vector3 = HOUSE_PROFILES[form]
	var width := minf((1.48 + ticks * 0.17) * profile.x, 3.13)
	var height := profile.y
	var depth := 1.23 + ticks * 0.10
	var front := depth * 0.5
	var roof_angle := deg_to_rad(profile.z)
	var half_width := width * 0.60
	var slant := half_width / cos(roof_angle)
	var ridge := height + tan(roof_angle) * half_width
	var wall: Color = shutters[key.z]

	var walls := Shape.new(box_shape)
	var glass := Shape.new(box_shape)
	walls.box(Vector3(0, height * 0.5, 0), Vector3(width, height, depth), wall)
	walls.box(Vector3(0, 0.085, 0), Vector3(width * 1.045, 0.19, depth * 1.05), palette["brick"])
	gable(walls, width, height, ridge - 0.05, front, wall)
	for side in [-1, 1]:
		var siding := Vector3(side * half_width * 0.5, (ridge + height) * 0.5, 0)
		walls.box(siding, Vector3(slant, 0.16, depth + 0.29), palette["roof"], -side * roof_angle)
		walls.box(siding + Vector3(0, 0.08, 0), Vector3(slant + 0.055, 0.13, depth + 0.31), palette["snow"], -side * roof_angle)
		walls.box(Vector3(side * width * 0.478, height * 0.51, front + 0.018), Vector3(0.062, height, 0.051), palette["wood"])
		for i in range(4):
			walls.box(Vector3(side * (0.13 + i * 0.17) * half_width, ridge - (0.16 + i * 0.15) * (ridge - height), front + 0.142),
				Vector3(0.20, 0.034, 0.035), palette["shade_snow"], -side * roof_angle)
		make_window(walls, glass, Vector3(side * width * 0.319, height * 0.58, front), minf(width * 0.20, 0.49), 0.39)

	make_window(walls, glass, Vector3(0.0, height + (ridge-height) * 0.41, front), 0.34, 0.30)
	walls.box(Vector3(0, 0.365, front + 0.018), Vector3(0.40, 0.69, 0.068), palette["trim"])
	walls.box(Vector3(0, 0.365, front + 0.062), Vector3(0.34, 0.62, 0.023), palette["wood"])
	walls.box(Vector3(0.0, 0.731, front + 0.115), Vector3(0.51, 0.056, 0.27), palette["snow"])
	walls.box(Vector3(0.115, 0.32, front + 0.086), Vector3(0.03, 0.03, 0.025), palette["trim"])
	if form == 1:
		walls.box(Vector3(0.0, height * 0.88, front + 0.035), Vector3(width, 0.07, 0.09), palette["trim"])
	elif form == 2:
		for side in [-1, 1]:
			walls.box(Vector3(side * width * 0.29, 0.14, front + 0.12), Vector3(width * 0.23, 0.13, 0.22), palette["trim"])
		walls.box(Vector3(0, height * 0.92, front + 0.18), Vector3(width * 0.87, 0.07, 0.38), palette["snow"])
	walls.add(wreath_shape, Transform3D(Basis(Vector3.RIGHT, PI * 0.5), Vector3(0, 0.51, front + 0.087)), palette["wreath"])
	walls.box(Vector3(0.0, 0.443, front + 0.108), Vector3(0.06, 0.035, 0.025), palette["berry"])

	var chimney_x := width * 0.29
	var chimney_y := ridge - 0.08
	var chimney_z := front * 0.41
	walls.box(Vector3(chimney_x, chimney_y, chimney_z), Vector3(0.35, 0.71, 0.35), palette["brick"])
	for i in range(4):
		walls.box(Vector3(chimney_x, chimney_y - 0.28 + i * 0.16, chimney_z + 0.178), Vector3(0.35, 0.013, 0.014), palette["mortar"])
	walls.box(Vector3(chimney_x, chimney_y + 0.34, chimney_z), Vector3(0.44, 0.085, 0.43), palette["snow"])
	walls.box(Vector3(chimney_x, chimney_y + 0.385, chimney_z), Vector3(0.27, 0.009, 0.26), palette["dark"])
	walls.add(ground_shape, Transform3D(Basis.from_scale(Vector3(width * 0.73, 1.0, depth * 0.81 + 0.25)), Vector3(0, -0.024, 0)),
		palette["shade_snow"])
	walls.box(Vector3(0, 0.040, front + 0.27), Vector3(0.53, 0.075, 0.55), palette["snow"])
	var building := ArrayMesh.new()
	walls.commit(building, painted)
	glass.commit(building, null)
	return {"building": building,
		"chimney": Vector3(chimney_x, chimney_y + 0.395, chimney_z),
		"rim": Vector3(chimney_x, chimney_y + 0.35, chimney_z),
		"rim_point": Vector3(chimney_x + 0.16, chimney_y + 0.395, chimney_z + 0.12),
		"snow_point": Vector3(-width * 0.50, 0.32, front + 0.49),
		"welcome": Vector3(0.0, height * 0.80, front + 0.11)}

func gable(walls: Shape, width: float, height: float, ridge: float, front: float, tint: Color) -> void:
	for z in [-front, front]:
		var top := Vector3(0, ridge, z)
		var left := Vector3(-width * 0.5, height, z)
		var right := Vector3(width * 0.5, height, z)
		walls.triangle([left, top, right] if z > 0 else [right, top, left], Vector3(0, 0, signf(z)), tint)

func make_window(walls: Shape, glass: Shape, where: Vector3, w: float, h: float) -> void:
	walls.box(where + Vector3(0, 0, 0.018), Vector3(w + 0.095, h + 0.09, 0.055), palette["wood"])
	glass.box(where + Vector3(0, 0, 0.052), Vector3(w, h, 0.016), Color.WHITE)
	walls.box(where + Vector3(0, 0, 0.064), Vector3(0.027, h, 0.012), palette["trim"])
	walls.box(where + Vector3(0, 0, 0.064), Vector3(w, 0.026, 0.012), palette["trim"])
	walls.box(where + Vector3(0, h * 0.52, 0.056), Vector3(w + 0.11, 0.035, 0.11), palette["snow"])

func tree_mesh() -> ArrayMesh:
	var tree := Shape.new(box_shape)
	tree.box(Vector3(0, 0.28, 0), Vector3(0.16, 0.56, 0.16), palette["wood"])
	for i in range(3):
		var cone := CylinderMesh.new()
		cone.top_radius = 0.018
		cone.bottom_radius = 0.73 - i * 0.145
		cone.height = 0.91
		cone.radial_segments = 9
		tree.add(cone.get_mesh_arrays(), Transform3D(Basis(), Vector3(0, 0.65 + i * 0.46, 0)), palette["leaf"])
		cone.bottom_radius *= 0.66
		cone.height *= 0.73
		tree.add(cone.get_mesh_arrays(), Transform3D(Basis(), Vector3(0, 0.84 + i * 0.46, 0)), palette["snow"])
	var built := ArrayMesh.new()
	tree.commit(built, painted)
	return built

func point(parent: Node3D, where: Vector3) -> Node3D:
	var marker := Marker3D.new()
	marker.position = where
	parent.add_child(marker)
	return marker

func mesh(parent: Node3D, shape: Mesh, where: Vector3, surface: Material) -> MeshInstance3D:
	var model := MeshInstance3D.new()
	model.mesh = shape
	model.material_override = surface
	model.position = where
	model.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(model)
	return model

func material(tint: Color) -> StandardMaterial3D:
	var surface := StandardMaterial3D.new()
	surface.albedo_color = tint
	surface.roughness = 0.93
	if Quality.low:
		surface.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return surface
