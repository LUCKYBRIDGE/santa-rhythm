extends RefCounted

# Two quick notes in one hand leave little room to recover from a late press, at triple speed only 2 ms, less than one
# frame. However fast the song, a press up to this late still counts (or up to halfway to the next note, if sooner).
const LATE_PRESS_FLOOR := 0.060

class Entry:
	const HANDOVER_GRACE := 0.08
	var id: int
	var tick: int
	var ticks: int
	var pitch: int
	var lane: int
	var start: float
	var finish: float
	var delivery_window: float
	var press_window: float
	var late_press_window: float
	var silence_at := INF
	var next_press_at := INF
	# Added on top of the melody line (a chord tone or a hold under it), not part of the span sequence.
	var extra := false

	func duration() -> float:
		return finish - start

	func rescue_hold() -> float:
		return minf(0.085, duration() * 0.45)

	func release_deadline(release_at: float) -> float:
		var grace := minf(0.250, duration() * 0.72)
		# When the same hand plays the next note right away, it lifts at the boundary a frame or two
		# after this note ends. Without this handover grace every back-to-back pair judged "late".
		var handover := minf(grace, HANDOVER_GRACE)
		return maxf(release_at + handover, minf(next_press_at, release_at + grace))

var entries: Array[Entry] = []
var notes: Array[Entry] = []
var lanes: Array = [[], []]
var rests: Array[Entry] = []
var beat_seconds: float
# How fast the song is played: 1.0 is its own tempo. Chart times are already in played seconds.
var speed := 1.0
var beats_per_measure: int
var beat_unit: int
var duration_seconds: float
var intro_seconds: float
var backing_at: float
var first_measure := 0
var title: String
var song_audio: String
var melody_sample: String
var longest_note := 0.0
# True when two notes ever sound together (both hands at once or one hand holding under the other).
var has_harmony := false

static func load_song(path: String, at_speed := 1.0, columns := 2):
	var source := FileAccess.get_file_as_string(path)
	var data: Variant = JSON.parse_string(source)
	assert(data is Dictionary, "Invalid song at " + path)
	data["bpm"] = float(data["bpm"]) * at_speed
	data["speed"] = at_speed
	data["lanes"] = columns
	return load_data(data)

static func load_data(data: Dictionary):
	var chart = new()
	chart.title = data["title"]
	for column in range(2, int(data.get("lanes", 2))):
		chart.lanes.append([])
	chart.song_audio = data["audio"]
	chart.melody_sample = data.get("melody_sample", "")
	chart.speed = float(data.get("speed", 1.0))
	chart.beat_seconds = 60.0 / float(data["bpm"])
	var meter: Array = data.get("meter", [4, 4])
	chart.beats_per_measure = int(meter[0])
	chart.beat_unit = int(meter[1])
	chart.intro_seconds = float(data["intro_beats"]) * chart.beat_seconds
	chart.backing_at = chart.intro_seconds
	var tick := 0
	var lane := int(data.get("first_lane", 0))

	# Spans are the melody line: [ticks, pitch] alternates hands, [ticks, pitch, lane] pins one.
	for span in data["spans"]:
		var pitch := int(span[1])
		var hand := lane if span.size() < 3 or pitch < 0 else int(span[2])
		var entry := chart.make_entry(tick, int(span[0]), pitch, -1 if pitch < 0 else hand)
		tick += entry.ticks
		if entry.lane >= 0:
			lane = 1 - entry.lane
	chart.duration_seconds = chart.seconds_at_tick(tick)
	# Extra notes [tick, ticks, pitch, lane] sound with the melody: chords and holds under it.
	for added in data.get("extra", []):
		var entry := chart.make_entry(int(added[0]), int(added[1]), int(added[2]), int(added[3]))
		entry.extra = true
		assert(entry.tick + entry.ticks <= tick, "An extra note must end inside the song")
		chart.has_harmony = true
	if chart.lanes.size() > 2 and not data.get("placed", false):
		chart.spread_columns()
	chart.entries.sort_custom(func(a: Entry, b: Entry): return a.tick < b.tick or (a.tick == b.tick and a.lane < b.lane))
	for entry in chart.entries:
		entry.id = chart.notes.size() + chart.rests.size()
		if entry.lane == -1:
			chart.rests.append(entry)
		else:
			chart.notes.append(entry)
			chart.lanes[entry.lane].append(entry)
			chart.longest_note = maxf(chart.longest_note, entry.duration())
	for entry in chart.notes:
		assert(not chart.rest_at(entry.start) and chart.rest_entry_at(entry.finish - 0.0001) == null, "Notes cannot sound inside a rest")
	for track in chart.lanes:
		for i in range(track.size() - 1):
			assert(track[i + 1].tick >= track[i].tick + track[i].ticks, "One hand cannot hold two notes at once")

	for track in chart.lanes:
		for i in range(track.size() - 1):
			var preceding: Entry = track[i]
			var following: Entry = track[i + 1]
			var separation := (following.start - preceding.start) * 0.5
			preceding.press_window = minf(preceding.press_window, separation)
			following.press_window = minf(following.press_window, separation)
		for i in range(track.size() - 1):
			var preceding: Entry = track[i]
			var following: Entry = track[i + 1]
			var gap := following.start - preceding.start
			preceding.next_press_at = following.start - following.press_window
			var recovery_room := maxf(minf(gap * 0.5, LATE_PRESS_FLOOR), gap - preceding.rescue_hold() - preceding.delivery_window - 0.008)
			preceding.late_press_window = minf(preceding.late_press_window,
				maxf(0.0, minf(recovery_room, gap - following.press_window)))

	var next_rest := INF
	for i in range(chart.entries.size() - 1, -1, -1):
		var entry: Entry = chart.entries[i]
		if entry.lane == -1:
			next_rest = entry.start
		else:
			entry.silence_at = next_rest
			var rest_room := maxf(0.0, next_rest - entry.start - minf(0.040, entry.rescue_hold()))
			entry.late_press_window = minf(entry.late_press_window, rest_room)

	return chart

## 세 칸 시안: every note goes to the column that has been free the longest, so no column is pressed twice in a row.
func spread_columns() -> void:
	entries.sort_custom(func(a: Entry, b: Entry): return a.tick < b.tick or (a.tick == b.tick and a.lane < b.lane))
	var free: Array[int] = []
	free.resize(lanes.size())
	free.fill(-1)
	for entry in entries:
		if entry.lane < 0:
			continue
		var column := free.find(free.min())
		entry.lane = column
		free[column] = entry.tick + entry.ticks

func make_entry(at_tick: int, ticks: int, pitch: int, hand: int) -> Entry:
	var entry := Entry.new()
	entry.tick = at_tick
	entry.ticks = ticks
	entry.pitch = pitch
	entry.lane = hand
	assert(ticks > 0 and hand >= -1 and hand < lanes.size())
	entry.start = seconds_at_tick(at_tick)
	entry.finish = seconds_at_tick(at_tick + ticks)
	entry.delivery_window = minf(0.100, entry.duration() * 0.4)
	entry.press_window = minf(0.150, entry.duration() * 0.6)
	entry.late_press_window = clampf(entry.duration() * 0.64, 0.360, 0.460)
	entries.append(entry)
	return entry

func seconds_at_tick(tick: int) -> float:
	return tick * beat_seconds * 0.5

func measure_seconds() -> float:
	return beats_per_measure * beat_seconds

func measure_count() -> int:
	return ceili(duration_seconds / measure_seconds() - 0.000001)

func has_clear_barline(bar: int) -> bool:
	var boundary := bar * beats_per_measure * 2
	for note in notes:
		if note.tick >= boundary:
			break
		if note.tick + note.ticks > boundary:
			return false
	return true

func excerpt(from_bar: int, until_bar: int):
	var from_tick := from_bar * beats_per_measure * 2
	var until_tick := until_bar * beats_per_measure * 2
	var spans: Array = []
	var added: Array = []
	for entry in entries:
		var start := maxi(from_tick, entry.tick)
		var end := mini(until_tick, entry.tick + entry.ticks)
		if end <= start:
			continue
		if entry.extra:
			added.append([start - from_tick, end - start, entry.pitch, entry.lane])
		else:
			spans.append([end - start, entry.pitch, entry.lane])
	var clip = load_data({"title": title, "audio": song_audio, "melody_sample": melody_sample,
		"meter": [beats_per_measure, beat_unit], "bpm": 60.0 / beat_seconds, "speed": speed, "intro_beats": beats_per_measure,
		"spans": spans, "extra": added, "lanes": lanes.size(), "placed": true})
	clip.backing_at = backing_at + seconds_at_tick(from_tick)
	clip.first_measure = first_measure + from_bar
	return clip

func rest_at(time: float) -> bool:
	return rest_entry_at(time) != null

func rest_entry_at(time: float) -> Entry:
	for rest in rests:
		if rest.start > time:
			break
		if time < rest.finish:
			return rest
	return null
