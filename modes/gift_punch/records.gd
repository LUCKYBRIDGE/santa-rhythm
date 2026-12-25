extends RefCounted

const DEFAULT_PATH := "user://gift_punch_records.cfg"
# v3: empty taps freeze the gloves, combos and thieves change the gifts, so v2 records (which drumming on every
# place could push very high) are not compared.
const ROUND_KEY := "time_attack_thief_v3"

var best_gifts := 0
var config := ConfigFile.new()
var path: String

func _init(save_path := DEFAULT_PATH) -> void:
	path = save_path
	if config.load(path) == OK:
		best_gifts = maxi(0, int(config.get_value(ROUND_KEY, "gifts", 0)))

func submit(gifts: int) -> Error:
	if gifts <= best_gifts:
		return OK
	config.set_value(ROUND_KEY, "gifts", gifts)
	var result := config.save(path)
	if result == OK:
		best_gifts = gifts
	return result
