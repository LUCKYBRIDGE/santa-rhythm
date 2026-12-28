extends RefCounted

signal punched(gift: Gift, opened: bool)
signal expired(gift: Gift)
signal extended(gift: Gift, added_ms: int)
signal streaked(bonus: int)
signal thief_came(gift: Gift)

const BASE_DURATION_MS := 30_000
const DURATION_MS := BASE_DURATION_MS
# Rest boxes add time, but one round never runs past this ceiling.
const MAX_DURATION_MS := 90_000
const SLOT_COUNT := 6
const LIFETIMES := [3000, 3400, 3800, 4200]
const ORDER := [2, 1, 4, 3, 1, 2, 3, 4]
# Pressure rises so some boxes are always lost: more boxes at once and shorter lives as the round goes on.
# [from ms, boxes at once, lifetime scale]. The first two rows are the introduction (by note count, see below).
const PRESSURE := [[0, 3, 1.0], [12_000, 4, 0.95], [22_000, 4, 0.85], [34_000, 5, 0.8], [50_000, 5, 0.72]]
# Rest boxes: quarter, half, dotted half and whole rests, drawn at random. Bigger rests are rarer.
const REST_WEIGHTS := [48, 28, 16, 8]
const REST_BONUS_MS := [2000, 4000, 8000, 16000]
const FIRST_REST_MS := 5000
# Each new box has this chance to be a rest once the last rest is at least REST_MIN_GAP_MS old.
const REST_CHANCE := 0.08
const REST_MIN_GAP_MS := 5000
# After this long without a rest the next box is one, so a round never goes dry.
const REST_MAX_GAP_MS := 18_000
const SEED := 1203
const POINTS_PER_GIFT := 100
# An empty tap freezes the gloves: no tap counts until they thaw. Another empty tap soon after thawing freezes
# them longer, so drumming on every place loses to looking at the boxes. The last value repeats.
const FREEZE_MS := [400, 800, 1400, 2000]
const FREEZE_AGAIN_MS := 1200
# One extra tap on a box that has just opened or vanished is an honest slip and costs nothing.
const FORGIVE_MS := 350
# Only one free tap in this long, or fingers drumming on every place would live on free taps.
const FORGIVE_GAP_MS := 1500
# Every tenth hit in a row gives extra gifts: 1 at 10, 2 at 20 ... up to 5 from 50 on.
const STREAK_STEP := 10
const STREAK_MAX_BONUS := 5
# A thief now and then stands where a box would. Caught, he drops three gifts per hit; if he gets away he takes
# a share of this round's gifts (never the wallet's).
const FIRST_THIEF_MS := 9000
const THIEF_CHANCE := 0.12
const THIEF_MIN_GAP_MS := 7000
const THIEF_MAX_GAP_MS := 14_000
const THIEF_LIFETIME := 0.9
const THIEF_GIFTS_PER_HIT := 3
const STEAL_PERCENT := 10
const STEAL_MAX := 15

class Gift:
	var id: int
	var slot: int
	var required_hits: int
	var rest := false
	var thief := false
	var stolen := 0
	var hits := 0
	var spawned_ms: int
	var natural_deadline_ms: int
	var deadline_ms: int
	var last_hit_ms := -1000

	func bonus_ms() -> int:
		return REST_BONUS_MS[required_hits - 1] if rest else 0

	## Gifts this box gives when it opens.
	func worth() -> int:
		if rest:
			return 0
		return required_hits * (THIEF_GIFTS_PER_HIT if thief else 1)

var active: Array[Gift] = []
var gifts := 0
var opened_boxes := 0
var missed_boxes := 0
var empty_taps := 0
var missed_length := 0
var rests_opened := 0
var thieves_caught := 0
var stolen_gifts := 0
var bonus_ms := 0
var combo := 0
var best_combo := 0
var streak_gifts := 0
var frozen_from_ms := 0
var frozen_until_ms := 0
var freeze_count := 0
var forgive_until := PackedInt64Array()
var finished := false
var time_ms := 0
var duration_ms := BASE_DURATION_MS

var next_id := 0
var note_index := 0
var last_rest_ms := FIRST_REST_MS - REST_MIN_GAP_MS
var last_thief_ms := FIRST_THIEF_MS - THIEF_MIN_GAP_MS
var last_slot := -1
var last_forgiven_ms := -FORGIVE_GAP_MS
var available_at := PackedInt64Array()
var rng := RandomNumberGenerator.new()
var rest_rng := RandomNumberGenerator.new()
var thief_rng := RandomNumberGenerator.new()

# A negative seed (the game) shuffles every round; tests and tools pass a fixed seed to replay one round.
func _init(seed := -1) -> void:
	if seed < 0:
		rng.randomize()
		rest_rng.randomize()
		thief_rng.randomize()
	else:
		rng.seed = seed
		rest_rng.seed = seed * 7 + 1
		thief_rng.seed = seed * 11 + 3
	available_at.resize(SLOT_COUNT)
	forgive_until.resize(SLOT_COUNT)
	forgive_until.fill(-1)
	advance(0)

func advance(at_ms: int) -> void:
	if finished:
		return
	time_ms = maxi(time_ms, at_ms)
	for index in range(active.size() - 1, -1, -1):
		var gift := active[index]
		if time_ms > gift.deadline_ms:
			active.remove_at(index)
			available_at[gift.slot] = time_ms + 280
			forgive_until[gift.slot] = time_ms + FORGIVE_MS
			if gift.thief:
				gift.stolen = mini(gifts, clampi(roundi(gifts * STEAL_PERCENT / 100.0), 1, STEAL_MAX))
				gifts -= gift.stolen
				stolen_gifts += gift.stolen
			elif not gift.rest:
				missed_boxes += 1
				missed_length = gift.required_hits
			expired.emit(gift)
	if time_ms > duration_ms:
		finished = true
		return
	while time_ms < duration_ms and active.size() < simultaneous_limit():
		# Finish the fourth introductory box before a pair can appear.
		if next_id == 4 and not active.is_empty():
			return
		var slot := choose_slot()
		if slot < 0:
			return
		var gift := Gift.new()
		gift.id = next_id
		gift.slot = slot
		if rest_due():
			gift.rest = true
			gift.required_hits = rest_beats()
			last_rest_ms = time_ms
		elif thief_due():
			gift.thief = true
			gift.required_hits = thief_rng.randi_range(2, 4)
			last_thief_ms = time_ms
		else:
			gift.required_hits = note_index + 1 if note_index < 4 else ORDER[(note_index - 4) % ORDER.size()]
			note_index += 1
		gift.spawned_ms = time_ms
		gift.natural_deadline_ms = time_ms + roundi(LIFETIMES[gift.required_hits - 1] * lifetime_scale() * (THIEF_LIFETIME if gift.thief else 1.0))
		gift.deadline_ms = mini(gift.natural_deadline_ms, duration_ms)
		next_id += 1
		last_slot = slot
		active.append(gift)
		if gift.thief:
			thief_came.emit(gift)

func rest_due() -> bool:
	if note_index < 4 or time_ms < FIRST_REST_MS or duration_ms >= MAX_DURATION_MS:
		return false
	for gift in active:
		if gift.rest:
			return false
	var since := time_ms - last_rest_ms
	if since >= REST_MAX_GAP_MS:
		return true
	return since >= REST_MIN_GAP_MS and rest_rng.randf() < REST_CHANCE

## A thief comes only while there is time left to catch him, so the final bell never lets him win.
func thief_due() -> bool:
	if note_index < 8 or time_ms < FIRST_THIEF_MS or duration_ms - time_ms < LIFETIMES[3]:
		return false
	for gift in active:
		if gift.thief:
			return false
	var since := time_ms - last_thief_ms
	return since >= THIEF_MAX_GAP_MS or (since >= THIEF_MIN_GAP_MS and thief_rng.randf() < THIEF_CHANCE)

func rest_beats() -> int:
	var total := 0
	for weight in REST_WEIGHTS:
		total += weight
	var roll := rest_rng.randi_range(1, total)
	for index in range(REST_WEIGHTS.size()):
		roll -= REST_WEIGHTS[index]
		if roll <= 0:
			return index + 1
	return 1

func tap(gift: Gift, at_ms: int) -> bool:
	if gift == null or finished or not active.has(gift) or at_ms < gift.spawned_ms or at_ms > gift.deadline_ms or is_frozen(at_ms):
		return false
	gift.hits += 1
	gift.last_hit_ms = at_ms
	combo += 1
	best_combo = maxi(best_combo, combo)
	var opened := gift.hits == gift.required_hits
	if opened:
		active.erase(gift)
		available_at[gift.slot] = at_ms + 180
		forgive_until[gift.slot] = at_ms + FORGIVE_MS
		if gift.rest:
			rests_opened += 1
			extend(gift)
		else:
			gifts += gift.worth()
			if gift.thief:
				thieves_caught += 1
			else:
				opened_boxes += 1
	punched.emit(gift, opened)
	if combo % STREAK_STEP == 0:
		var bonus := streak_bonus(combo)
		gifts += bonus
		streak_gifts += bonus
		streaked.emit(bonus)
	return true

static func streak_bonus(streak: int) -> int:
	return mini(streak / STREAK_STEP, STREAK_MAX_BONUS)

func is_frozen(at_ms: int) -> bool:
	# The board clock is negative during the 3-2-1, so the start of the freeze counts too.
	return at_ms >= frozen_from_ms and at_ms < frozen_until_ms

## Uses up the one free extra tap on a place whose box has just gone. slot < 0 means outside every place.
func forgive(slot: int, at_ms: int) -> bool:
	if slot < 0 or at_ms > forgive_until[slot] or at_ms - last_forgiven_ms < FORGIVE_GAP_MS:
		return false
	last_forgiven_ms = at_ms
	forgive_until[slot] = -1
	return true

func extend(gift: Gift) -> void:
	var added := mini(gift.bonus_ms(), MAX_DURATION_MS - duration_ms)
	if added <= 0:
		return
	duration_ms += added
	bonus_ms += added
	# Boxes that were clipped by the old ending get their own lifetime back.
	for box in active:
		box.deadline_ms = mini(box.natural_deadline_ms, duration_ms)
	extended.emit(gift, added)

## An empty tap: the combo ends and the gloves freeze. Returns whether a combo was lost.
func miss(at_ms: int) -> bool:
	if finished or at_ms > duration_ms or is_frozen(at_ms):
		return false
	empty_taps += 1
	freeze_count = freeze_count + 1 if freeze_count > 0 and at_ms - frozen_until_ms < FREEZE_AGAIN_MS else 1
	frozen_from_ms = at_ms
	frozen_until_ms = at_ms + FREEZE_MS[mini(freeze_count, FREEZE_MS.size()) - 1]
	var broken := combo > 0
	combo = 0
	return broken

func remaining_ms() -> int:
	return maxi(0, duration_ms - time_ms)

func pressure() -> Array:
	var row: Array = PRESSURE[0]
	for step in PRESSURE:
		if time_ms >= step[0]:
			row = step
	return row

func simultaneous_limit() -> int:
	if note_index >= 8:
		return pressure()[1]
	return 2 if note_index >= 4 else 1

func lifetime_scale() -> float:
	return pressure()[2] if note_index >= 4 else 1.0

func choose_slot() -> int:
	var candidates := PackedInt32Array()
	for slot in range(SLOT_COUNT):
		if time_ms < available_at[slot]:
			continue
		var occupied := false
		for gift in active:
			if gift.slot == slot:
				occupied = true
				break
		if not occupied:
			candidates.append(slot)
	if candidates.size() > 1 and candidates.has(last_slot):
		candidates.remove_at(candidates.find(last_slot))
	return -1 if candidates.is_empty() else candidates[rng.randi_range(0, candidates.size() - 1)]
