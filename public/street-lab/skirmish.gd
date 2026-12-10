extends RefCounted

const STEPS = [Vector2i(-1,0), Vector2i(0,1), Vector2i(1,0), Vector2i(0,-1)]
const FALL_STEPS = [Vector2i(-1,0), Vector2i(1,0), Vector2i(0,-1), Vector2i(0,1)]
const EditorStage = preload("res://editor_stage.gd")
const DamageRules = preload("res://damage_rules.gd")
var size: int
var features: Array
var terrain: Array
var bridges := {}
var areas := {}
var passages := {}
var elevated := {}
var positions := {}
var position_tiles := {}
var world_heights := {}
var area_layers := {}
var roof_tiles := {}
var buildings: Array = []
var roster: Array = []
var loot: Array = []
const POTION = "healing-potion"
var civilians: Array = []
var civilian_losses := {1:0,2:0}
var initiative: Array = []
var turn_index := 0
var selected_target := ""
var player: Vector2i:
	get: return current().position
var enemy: Vector2i:
	get: return target_unit().get("position", Vector2i(-1,-1))
var player_hp: int:
	get: return int(current().hp)
var enemy_hp: int:
	get: return int(target_unit().get("hp",0))
var round_number := 1
var collateral := 0
var moved := false
var acted := false
var fires := {}
var ice := {}
var scorched := {}
var timber := {}
var weather := "clear"
var wind_direction := 1
var turn_events: Array[String] = []
var catalog: Dictionary
var random := RandomNumberGenerator.new()

func _init(data: Dictionary) -> void:
	size = data.size
	catalog = JSON.parse_string(FileAccess.get_file_as_string("res://roster-catalog.json"))
	random.randomize()
	features = data.features.duplicate(true)
	loot = data.get("loot",[]).duplicate(true)
	terrain = data.get("terrain",[]).duplicate(true)
	weather = data.get("weather","clear")
	areas = data.get("areas",{})
	passages = data.get("passages",{})
	elevated = data.get("elevated",{})
	positions = data.get("positions",{})
	position_tiles = data.get("position_tiles",{})
	world_heights = data.get("world_heights",{})
	area_layers = data.get("area_layers",{})
	roof_tiles = data.get("roof_tiles",{})
	buildings = data.get("buildings",[]).duplicate(true)
	civilians = data.get("civilians",[]).duplicate(true)
	for civilian in civilians:
		civilian.merge(EditorStage.character_stats(catalog,{"classId":"warrior","raceId":"human"}))
		civilian.merge({"team":3,"hp":12,"sheltered":false},true)
	var wind: Dictionary = data.get("wind",{}) if data.get("wind") is Dictionary else {}
	wind_direction = clampi(int(wind.get("direction",1)),0,3)
	for floor_tile in data.get("floors",[]):
		timber[Vector2i(floor_tile.row,floor_tile.col)] = true
	for road in data.get("roads",[]):
		if road is Dictionary and road.get("bridge",false):
			bridges[Vector2i(road.row,road.col)] = true
	roster = data.get("roster",[
		{"id":"traveler","name":"Traveler","team":1,"controlled":true,"position":data.player,"classId":"mage","speed":10,"move_range":6},
		{"id":"raider","name":"Raider","team":2,"position":data.enemy,"classId":"warrior","hp":10,"speed":7,"move_range":2}
	]).duplicate(true)
	for index in roster.size():
		var unit: Dictionary = roster[index]
		unit.merge(EditorStage.character_stats(catalog,unit))
		unit.position = cell(unit.position)
		unit.order = index
		unit.max_hp = unit.hp
		unit.inventory = unit.get("inventory",[])
		unit.burn = 0
		unit.stun = 0
		unit.encounter_used = false
		unit.wet_until = 0
	for row in terrain.size():
		for col in terrain[row].size():
			if terrain[row][col] == "ice":
				ice[Vector2i(row,col)] = {"strength":2,"rounds":3}
	build_initiative()

func build_initiative() -> void:
	initiative = roster.filter(func(unit): return unit.hp > 0)
	initiative.sort_custom(func(a,b): return a.speed > b.speed or (a.speed == b.speed and a.order < b.order))
	turn_index = 0

func current() -> Dictionary:
	return initiative[turn_index]

func opponents(unit: Dictionary) -> Array:
	return roster.filter(func(other): return other.hp > 0 and (other.team == 2) != (unit.team == 2))

func allies(unit: Dictionary) -> Array:
	return roster.filter(func(other): return other.hp > 0 and (other.team == 2) == (unit.team == 2))

func target_unit() -> Dictionary:
	var choices := opponents(current())
	for unit in choices:
		if unit.id == selected_target:
			return unit
	return choices[0] if not choices.is_empty() else {}

func cell(value: Array) -> Vector2i:
	return Vector2i(value[0],value[1])

func distance(a: Vector2i,b: Vector2i) -> int:
	return absi(a.x-b.x) + absi(a.y-b.y)

func stage_position(tile: Vector2i) -> Vector3i:
	return positions.get(tile,Vector3i(tile.y,0,tile.x))

func world_position(tile: Vector2i) -> Vector3:
	var position := stage_position(tile)
	return Vector3(position.x,world_heights.get(tile,0.0),position.z)

func tile_at_position(x: int,z: int,layer: int) -> Variant:
	return position_tiles.get(Vector3i(x,layer,z))

func ranged_distance(a: Vector2i,b: Vector2i) -> int:
	if not roof_tiles.has(a) and not roof_tiles.has(b):
		return distance(a,b)
	var from := stage_position(a)
	var to := stage_position(b)
	return absi(from.x - to.x) + absi(from.z - to.z) + absi(from.y - to.y)

func in_bounds(tile: Vector2i) -> bool:
	return tile.x >= 0 and tile.y >= 0 and tile.x < size and tile.y < size

func walkable(tile: Vector2i) -> bool:
	return in_bounds(tile) and (terrain.is_empty() or bridges.has(tile) or
		terrain[tile.x][tile.y] not in EditorStage.IMPASSABLE)

func door_closed(feature: Dictionary) -> bool:
	return feature.get("locked",false) or feature.get("closed",false)

func open_edge(a: Vector2i,b: Vector2i) -> bool:
	if areas.get(a) != areas.get(b):
		return false
	for feature in features:
		var from := Vector2i(feature.row,feature.col)
		var to: Vector2i = from + STEPS[feature.direction]
		if feature.hp > 0 and (feature.kind != "door" or door_closed(feature)) and ((from == a and to == b) or (from == b and to == a)):
			if feature.get("egressOnly",false) and from == a:
				continue
			return false
	return true

func ranged_cover(a: Vector2i,b: Vector2i) -> int:
	if not in_bounds(a) or not in_bounds(b) or (not terrain.is_empty() and (
			terrain[a.x][a.y] == "void" or terrain[b.x][b.y] == "void")):
		return -1
	var origin_position := stage_position(a)
	var destination_position := stage_position(b)
	var from_roof := roof_tiles.has(a)
	var to_roof := roof_tiles.has(b)
	var cross_deck: bool = from_roof and to_roof and areas.get(a) != areas.get(b)
	var elevated_shot: bool = from_roof != to_roof or cross_deck
	var lower_area: Variant = areas.get(a)
	if elevated_shot:
		var lower: Variant
		if cross_deck:
			lower = tile_at_position(origin_position.x,origin_position.z,0)
		else:
			lower = b if from_roof else a
		if lower == null or not lower is Vector2i or stage_position(lower).y != 0:
			return -1
		lower_area = areas.get(lower)
		if not cross_deck:
			var under_roof: Variant = tile_at_position(stage_position(lower).x,stage_position(lower).z,1)
			if under_roof != null and under_roof is Vector2i and roof_tiles.has(under_roof):
				return -1
	else:
		if areas.get(a) != areas.get(b):
			return -1
	var current := Vector2i(origin_position.z,origin_position.x) if elevated_shot else a
	var destination := Vector2i(destination_position.z,destination_position.x) if elevated_shot else b
	var origin_layer := origin_position.y
	var destination_layer := destination_position.y
	var rows := 0
	var cols := 0
	var row_distance := absi(destination.x - current.x)
	var col_distance := absi(destination.y - current.y)
	var dr := Vector2i(signi(destination.x - current.x),0)
	var dc := Vector2i(0,signi(destination.y - current.y))
	var cover := 0
	while current != destination:
		var row_cross := float(2 * rows + 1) * col_distance if rows < row_distance else INF
		var col_cross := float(2 * cols + 1) * row_distance if cols < col_distance else INF
		var edges: Array
		if row_cross == col_cross:
			edges = [[current,current+dr],[current,current+dc],
				[current+dr,current+dr+dc],[current+dc,current+dr+dc]]
		else:
			edges = [[current,current + (dr if row_cross < col_cross else dc)]]
		for edge in edges:
			var progress := (rows + 0.5) / row_distance if row_cross <= col_cross else (cols + 0.5) / col_distance
			var height := 40.0 * (origin_layer + 0.6 + (destination_layer - origin_layer) * progress) if elevated_shot else 24.0
			var edge_from: Variant = edge[0]
			var edge_to: Variant = edge[1]
			if elevated_shot:
				edge_from = tile_at_position(edge_from.y,edge_from.x,0)
				edge_to = tile_at_position(edge_to.y,edge_to.x,0)
				if not edge_from is Vector2i or not edge_to is Vector2i or areas.get(edge_from) != lower_area or areas.get(edge_to) != lower_area:
					return -1
			var edge_cover := shot_edge(edge_from,edge_to,height,elevated_shot)
			if edge_cover < 0:
				return -1
			cover = maxi(cover,edge_cover)
		if row_cross <= col_cross:
			rows += 1
			current += dr
		if col_cross <= row_cross:
			cols += 1
			current += dc
	return cover

func shot_edge(a: Vector2i,b: Vector2i,height: float = 24.0,elevated_shot: bool = false) -> int:
	if not in_bounds(a) or not in_bounds(b) or areas.get(a) != areas.get(b):
		return -1
	if not terrain.is_empty() and (terrain[a.x][a.y] == "void" or terrain[b.x][b.y] == "void"):
		return -1
	var cover := 0
	for feature in features:
		var from := Vector2i(feature.row,feature.col)
		var to: Vector2i = from + STEPS[feature.direction]
		if feature.hp <= 0:
			continue
		if not ((from == a and to == b) or (from == b and to == a)):
			continue
		if feature.get("style","") == "castle":
			var keep := not str(feature.get("buildingId","")).is_empty()
			if height >= (128.0 if keep else 120.0):
				continue
			if feature.kind == "window" and feature.get("shuttered",false):
				return -1
			if feature.kind == "door" and not door_closed(feature) and height <= (45.0 if keep else 69.0):
				continue
			if feature.kind == "window" and height >= 22.0 and height <= 46.0:
				cover = maxi(cover,4 if feature.get("opening","") == "arrow-slit" else 2)
			elif feature.get("opening","") == "noble" and height >= 75.0 and height <= 102.0:
				cover = maxi(cover,2)
			else:
				return -1
			continue
		if elevated_shot and height >= 40.0:
			continue
		if feature.kind == "door" and not door_closed(feature):
			continue
		if feature.kind == "window" and feature.get("shuttered",false):
			return -1
		if feature.kind not in ["window","fence"]:
			return -1
		cover = maxi(cover,4 if feature.get("opening","") == "arrow-slit" else 2)
	return cover

func route(start: Vector2i, destination: Vector2i, occupied: Vector2i, evacuating: bool = false,
		other_positions: Array = []) -> Array[Vector2i]:
	var queue: Array[Vector2i] = [start]
	var previous := {start:start}
	var blocked := {occupied:true}
	for position in other_positions:
		blocked[position] = true
	for unit in roster:
		if unit.hp > 0 and unit.position != start:
			blocked[unit.position] = true
	for civilian in civilians:
		if civilian.hp > 0 and not civilian.sheltered and civilian.position != start:
			blocked[civilian.position] = true
	var cursor := 0
	while cursor < queue.size():
		var current := queue[cursor]
		cursor += 1
		if current == destination:
			var steps: Array[Vector2i] = []
			while current != start:
				steps.push_front(current)
				current = previous[current]
			return steps
		for direction in STEPS:
			var next: Vector2i = current + direction
			if walkable(next) and (not evacuating or civilian_safe(next)) and not blocked.has(next) and not previous.has(next) and open_edge(current,next):
				previous[next] = current
				queue.append(next)
		if passages.has(current):
			var landing: Vector2i = passages[current].to
			if walkable(landing) and (not evacuating or civilian_safe(landing)) and not blocked.has(landing) and not previous.has(landing):
				previous[landing] = current
				queue.append(landing)
	return []

func civilian_safe(tile: Vector2i) -> bool:
	return not fires.has(tile) and not ice.has(tile)

func evacuate_civilians() -> void:
	for civilian in civilians:
		if civilian.hp <= 0 or civilian.sheltered:
			continue
		if civilian.escort and not roster.any(func(guard): return guard.hp > 0 and guard.team != 2 and (
				distance(guard.position,civilian.position) == 1) and open_edge(guard.position,civilian.position)):
			continue
		var steps := route(civilian.position,civilian.refuge,Vector2i(-1,-1),true)
		if not steps.is_empty():
			civilian.position = steps[mini(steps.size(),2 if civilian.escort else 3) - 1]
		if civilian.position == civilian.refuge and civilian_safe(civilian.position):
			civilian.sheltered = true
			turn_events.append("%s reaches shelter." % civilian.name)

func civilian_at(tile: Vector2i) -> Dictionary:
	for civilian in civilians:
		if civilian.hp > 0 and not civilian.sheltered and civilian.position == tile:
			return civilian
	return {}

func harm_civilian(tile: Vector2i,damage: int,side: int) -> void:
	var civilian := civilian_at(tile)
	if civilian.is_empty():
		return
	civilian.hp = maxi(0,civilian.hp - damage)
	if civilian.hp == 0:
		var responsible := 2 if side == 2 else 1
		civilian_losses[responsible] += 5
		if responsible == 1:
			collateral += 5
		turn_events.append("%s was killed." % civilian.name)

func done() -> bool:
	return victorious() or not roster.any(func(unit): return unit.get("controlled",false) and unit.hp > 0)

func victorious() -> bool:
	return not roster.any(func(unit): return unit.team == 2 and unit.hp > 0)

func move(destination: Vector2i) -> Array[Vector2i]:
	var steps := route(player,destination,enemy)
	if done() or not current().get("controlled",false) or moved or steps.is_empty() or steps.size() > move_limit(current()):
		return []
	moved = true
	steps = stress_ice(current(),steps)
	current().position = steps.back()
	return steps

func can_use_items() -> bool:
	return not done() and not acted and current().get("controlled",false)

func loot_at(tile: Vector2i) -> Dictionary:
	for item in loot:
		if not item.taken and not item.get("locked",false) and item.position == tile:
			return item
	return {}

func take_loot() -> String:
	if not can_use_items():
		return ""
	var item := loot_at(current().position)
	if item.is_empty():
		return ""
	item.taken = true
	current().inventory.append(item.item)
	acted = true
	return item.item

func adjacent_edges(kind: String) -> Array:
	if not can_use_items():
		return []
	var tile: Vector2i = current().position
	var result: Array = []
	for feature in features:
		var side := Vector2i(feature.row,feature.col)
		if feature.kind == kind and feature.hp > 0 and (
				tile == side or tile == side + STEPS[feature.direction]):
			result.append(feature)
	return result

func adjacent_doors() -> Array:
	return adjacent_edges("door")

func adjacent_windows() -> Array:
	return adjacent_edges("window").filter(func(window): return window.get("shuttered") is bool)

func toggle_shutter(window: Dictionary) -> bool:
	if window not in adjacent_windows():
		return false
	window.shuttered = not window.shuttered
	return true

func window_arrow_targets() -> Array:
	if not can_use_items() or current().get("classId","") not in catalog.bowClasses:
		return []
	var origin: Vector2i = current().position
	var targets: Array = []
	for window in features:
		if window.kind != "window" or window.hp <= 0 or not window.get("shuttered") is bool:
			continue
		var edge := Vector2i(window.row,window.col)
		var sides := [edge,edge + STEPS[window.direction]]
		sides.sort_custom(func(a,b): return ranged_distance(origin,a) < ranged_distance(origin,b))
		for tile in sides:
			if areas.get(origin) == areas.get(tile) and ranged_distance(origin,tile) <= current().attack_range and ranged_cover(origin,tile) >= 0:
				targets.append({"window":window,"tile":tile})
				break
	return targets

func fire_window_arrow(tile: Vector2i,projectile: String,roll: int) -> String:
	var spec: Dictionary = catalog.windowProjectiles.get(projectile,{})
	if spec.is_empty() or roll < 1 or roll > 100:
		return ""
	for target in window_arrow_targets():
		if target.tile != tile:
			continue
		var window: Dictionary = target.window
		var opened: bool = window.shuttered
		window.shuttered = false
		acted = true
		if roll <= spec.shatterChance:
			damage_features(Vector2i(window.row,window.col),window.hp,current().team,window.id)
			return "The arrow shattered the window."
		return "The arrow opened the shutters." if opened else "The window stayed intact."
	return ""

func arrow_slit_tiles() -> Array[Vector2i]:
	var result: Array[Vector2i] = []
	if done() or current().get("classId","") not in catalog.bowClasses:
		return result
	var unit := current()
	var paths := reachable_paths(unit) if not moved else {}
	for feature in features:
		if feature.kind != "window" or feature.get("opening","") != "arrow-slit" or feature.hp <= 0:
			continue
		var tile := Vector2i(feature.row,feature.col)
		if tile == unit.position or paths.has(tile):
			result.append(tile)
	return result

func toggle_door(door: Dictionary) -> bool:
	if door not in adjacent_doors() or door.get("locked",false) or not door.get("closed") is bool:
		return false
	door.closed = not door.closed
	return true

func nearby_locks() -> Array:
	if not can_use_items():
		return []
	var tile: Vector2i = current().position
	var locks := adjacent_doors().filter(func(door): return door.get("locked",false))
	for chest in loot:
		if not chest.taken and chest.get("chest",false) and chest.get("locked",false) and (
				distance(tile,chest.position) <= 1) and (tile == chest.position or open_edge(tile,chest.position)):
			locks.append(chest)
	return locks

func lock_access(lock: Dictionary) -> Dictionary:
	var unit := current()
	var key_id: String = lock.get("keyId","")
	if not key_id.is_empty() and ("key:" + key_id) in unit.inventory:
		return {"key":true,"bonus":0}
	var training: int = unit.get("lockpick_bonus",0)
	if training > 0 or "lockpick-kit" in unit.inventory:
		return {"key":false,"bonus":training}
	return {}

func try_lock(lock: Dictionary,roll: int) -> Dictionary:
	if lock not in nearby_locks():
		return {}
	var access := lock_access(lock)
	if access.is_empty() or (not access.key and (roll < 1 or roll > 20)):
		return {}
	var dc: int = lock.get("lockDC",0)
	if dc <= 0:
		dc = 12
	var success: bool = access.key or roll + access.bonus >= dc
	acted = true
	if success:
		lock.locked = false
		lock.erase("egressOnly")
	return {"success":success,"key":access.key,"bonus":access.bonus,"dc":dc}

func can_throw_potion(tile: Vector2i) -> bool:
	return can_use_items() and POTION in current().inventory and (
		ranged_distance(current().position,tile) <= 3) and ranged_cover(current().position,tile) >= 0

func throw_potion(tile: Vector2i) -> int:
	if not can_throw_potion(tile):
		return -1
	current().inventory.erase(POTION)
	acted = true
	var restored := 0
	for unit in roster:
		if unit.hp <= 0 or distance(unit.position,tile) > 1 or ranged_cover(tile,unit.position) < 0:
			continue
		var healing: int = mini(6,unit.max_hp - unit.hp)
		unit.hp += healing
		restored += healing
	return restored

func skill_by_id(unit: Dictionary, skill_id: String) -> Dictionary:
	for skill in unit.skills:
		if skill.id == skill_id:
			return skill
	return {}

func unit_by_id(unit_id: String) -> Dictionary:
	for unit in roster:
		if unit.id == unit_id and unit.hp > 0:
			return unit
	return {}

func skill_targets_allies(skill: Dictionary) -> bool:
	return skill.get("targetsAllies",false) or skill.get("type","") in ["heal","initiative"]

func encounter_skill(skill: Dictionary) -> bool:
	return not skill.is_empty() and (skill.get("encounter",false) or float(skill.get("power",0.0)) >= 1.8)

func can_target_skill(attacker: Dictionary,target: Dictionary,skill: Dictionary,from_tile: Variant = null) -> bool:
	if attacker.is_empty() or target.is_empty() or attacker.hp <= 0 or target.hp <= 0:
		return false
	if target.has("refuge") and (attacker.team != 2 or target.sheltered):
		return false
	var same_side: bool = (attacker.team == 2) == (target.team == 2)
	if same_side != skill_targets_allies(skill):
		return false
	if encounter_skill(skill) and attacker.get("encounter_used",false):
		return false
	if skill.get("type","") == "initiative" and initiative.find(target) <= turn_index:
		return false
	var origin: Vector2i = from_tile if from_tile is Vector2i else attacker.position
	var attack_range: int = skill.get("range",attacker.attack_range)
	if ranged_distance(origin,target.position) > attack_range:
		return false
	var cover := ranged_cover(origin,target.position) if attack_range > 1 else (
		0 if open_edge(origin,target.position) else -1)
	return cover >= 0

func change_initiative(target: Dictionary,skill: Dictionary) -> String:
	var position := initiative.find(target)
	if target.hp <= 0 or position <= turn_index:
		return ""
	var earlier: bool = skill.get("initiative","") == "advance"
	var destination := turn_index + 1 if earlier else initiative.size() - 1
	if position == destination:
		return ""
	initiative.remove_at(position)
	initiative.insert(destination,target)
	return "%s moves to the %s of the queue." % [target.name,"front" if earlier else "end"]

func roll_attack(attacker: Dictionary,target: Dictionary,skill: Dictionary,roll: int,
		variance: float,cover: int) -> Dictionary:
	var tile: Vector2i = target.position
	var type: String = "grass" if terrain.is_empty() else terrain[tile.x][tile.y]
	var bonuses: Dictionary = catalog.terrain.get(type,{})
	var bonus: int = bonuses.get("res" if skill.get("type") == "magic" else "def",0)
	return DamageRules.resolve(attacker,target,skill,roll,variance,bonus,cover,catalog.weather.get(weather,{}).get("hit",0))

func move_limit(unit: Dictionary) -> int:
	var penalty := 1 if unit.wet_until >= round_number else 0
	return maxi(1,unit.move_range + int(catalog.weather.get(weather,{}).get("movement",0)) - penalty)

func freeze_water(tile: Vector2i) -> bool:
	if done() or acted or not current().get("controlled",false) or terrain.is_empty() or not in_bounds(tile):
		return false
	var spell := skill_by_id(current(),"icelance")
	if spell.is_empty() or terrain[tile.x][tile.y] != "shallow_water" or bridges.has(tile) or \
			ranged_distance(player,tile) > spell.range or ranged_cover(player,tile) < 0:
		return false
	if roster.any(func(unit): return unit.hp > 0 and unit.position == tile):
		return false
	terrain[tile.x][tile.y] = "ice"
	ice[tile] = {"strength":2,"rounds":3}
	acted = true
	return true

func thaw(tile: Vector2i) -> void:
	ice.erase(tile)
	terrain[tile.x][tile.y] = "shallow_water"

func cold_penalty(unit: Dictionary) -> void:
	unit.hp -= mini(6,maxi(0,unit.hp - 1))
	unit.wet_until = round_number + 1

func rescue_square(start: Vector2i) -> Vector2i:
	var queue: Array[Vector2i] = [start]
	var seen := {start:true}
	var cursor := 0
	while cursor < queue.size():
		var tile := queue[cursor]
		cursor += 1
		for offset in STEPS:
			var next: Vector2i = tile + offset
			if seen.has(next) or not in_bounds(next) or not open_edge(tile,next):
				continue
			seen[next] = true
			if walkable(next) and not ice.has(next) and civilian_at(next).is_empty() and not roster.any(func(unit): return unit.hp > 0 and unit.position == next):
				return next
			if terrain[next.x][next.y] in ["ice","water","shallow_water","lake"]:
				queue.append(next)
	return start

func stress_ice(unit: Dictionary,steps: Array[Vector2i]) -> Array[Vector2i]:
	var dry_index := -1
	var began_on_ice := ice.has(unit.position)
	for index in steps.size():
		var tile := steps[index]
		if not ice.has(tile):
			dry_index = index
			continue
		ice[tile].strength -= 1
		if ice[tile].strength > 0:
			continue
		thaw(tile)
		cold_penalty(unit)
		turn_events.append("%s broke through the ice and is soaked." % unit.name)
		var retreat := steps.slice(0,index+1)
		if dry_index < 0 and began_on_ice:
			retreat.append(rescue_square(tile))
		else:
			for back in range(index-1,dry_index,-1):
				retreat.append(steps[back])
			retreat.append(unit.position if dry_index < 0 else steps[dry_index])
		return retreat
	return steps

func advance_ice() -> void:
	for tile in ice.keys():
		ice[tile].rounds -= 1
		if ice[tile].rounds > 0:
			continue
		thaw(tile)
		for unit in roster:
			if unit.hp > 0 and unit.position == tile:
				cold_penalty(unit)
				unit.position = rescue_square(tile)
				turn_events.append("Ice melted under %s." % unit.name)

func advance_weather() -> void:
	var changes: Dictionary = catalog.weather.get(weather,{}).get("changes",{})
	if changes.is_empty():
		return
	for row in terrain.size():
		for col in terrain[row].size():
			var effect: Dictionary = changes.get(terrain[row][col],{})
			if not effect.is_empty() and random.randf() < effect.probability:
				terrain[row][col] = effect.to

func cast(roll: int, scatter: int, variance: float = .5, skill_id: String = "fireball") -> Dictionary:
	var target := unit_by_id(selected_target) if not selected_target.is_empty() else target_unit()
	if target.is_empty():
		return {}
	return use_skill(target.id,skill_id,roll,scatter,variance)

func use_skill(target_id: String,skill_id: String,roll: int,scatter: int,variance: float) -> Dictionary:
	if done() or not current().get("controlled",false) or acted:
		return {}
	var skill := skill_by_id(current(),skill_id) if not skill_id.is_empty() else {}
	if not skill_id.is_empty() and skill.is_empty():
		return {}
	var target := unit_by_id(target_id)
	if not can_target_skill(current(),target,skill):
		return {}
	return resolve_skill(current(),target,skill,roll,scatter,variance)

func resolve_skill(attacker: Dictionary,target: Dictionary,skill: Dictionary,roll: int,
		scatter: int,variance: float) -> Dictionary:
	var kind: String = skill.get("type","physical")
	if kind == "initiative":
		acted = true
		var changed := change_initiative(target,skill)
		if changed.is_empty():
			changed = "%s already acts next." % target.name
		return {"damage":0,"roll":0,"crit":false,"miss":false,"initiative":true,
			"initiative_message":changed}
	var attack_range: int = skill.get("range",attacker.attack_range)
	var cover := ranged_cover(attacker.position,target.position) if attack_range > 1 else (
		0 if open_edge(attacker.position,target.position) else -1)
	if cover < 0:
		return {}
	acted = true
	var result := roll_attack(attacker,target,skill,roll,variance,cover)
	if result.miss:
		if skill.get("id","") == "fireball":
			var impact: Vector2i = target.position + STEPS[clampi(scatter,0,STEPS.size()-1)]
			if in_bounds(impact) and areas.get(impact) == areas.get(target.position) and (
					terrain.is_empty() or terrain[impact.x][impact.y] != "void"):
				harm_civilian(impact,12,attacker.team)
				ignite(impact,attacker.team)
				result.merge({"impact":impact,"changes":damage_features(impact,1,attacker.team)})
		return result
	if kind == "heal":
		var before: int = target.hp
		target.hp = mini(target.max_hp,target.hp + result.damage)
		result.healed = target.hp - before
		return result
	if target.has("refuge"):
		harm_civilian(target.position,result.damage,attacker.team)
	else:
		target.hp = maxi(0,target.hp - result.damage)
	if encounter_skill(skill):
		attacker.encounter_used = true
	if skill.get("id","") == "fireball":
		if target.hp > 0 and not target.has("refuge"):
			target.burn = maxi(target.burn,3)
		ignite(target.position,attacker.team)
		for offset in STEPS:
			var nearby: Vector2i = target.position + offset
			if not civilian_at(nearby).is_empty() and open_edge(target.position,nearby):
				harm_civilian(nearby,6,attacker.team)
		result.changes = damage_features(target.position,clampi(ceili(result.damage / 12.0),1,2),attacker.team)
	if skill.get("id","") == "bash" and target.hp > 0 and not target.has("refuge"):
		target.stun = maxi(target.stun,1)
	var initiative_effect: String = skill.get("initiative","")
	if not initiative_effect.is_empty():
		var changed := change_initiative(target,skill)
		if changed.is_empty():
			changed = "%s already acts next." % target.name
		result.initiative_message = changed
	return result

func damage_features(impact: Vector2i,force: int,side: int,only_id: String = "") -> Array[String]:
	var changed: Array[String] = []
	var changed_supports := {}
	for feature in features:
		if not only_id.is_empty() and feature.id != only_id:
			continue
		var from := Vector2i(feature.row,feature.col)
		if feature.hp <= 0 or feature.get("fixed",false) or (impact != from and impact != from + STEPS[feature.direction]):
			continue
		feature.hp = maxi(0,feature.hp-force)
		changed.append(feature.id)
		if not str(feature.get("buildingId","")).is_empty():
			changed_supports[str(feature.buildingId)] = true
		if side != 2 and feature.hp == 0 and feature.get("marked",false):
			collateral += 1
	for building in buildings:
		var building_id := str(building.get("id",""))
		if not changed_supports.has(building_id) or building.get("roofCollapsed",false):
			continue
		var supports: Array = []
		for feature in features:
			if str(feature.get("buildingId","")) == building_id and feature.kind in ["wall","window","door"]:
				supports.append(feature)
		if supports.is_empty():
			continue
		var capacity := 0
		var design_capacity := 0
		for support in supports:
			var weight := 2 if support.kind == "wall" else 1
			capacity += support.hp * weight
			design_capacity += int(support.get("maxHp",support.hp)) * weight
		var default_load := maxi(1,ceili(design_capacity * 0.68))
		if capacity >= int(building.get("roofLoad",default_load)):
			continue
		building.roofCollapsed = true
		for support in supports:
			if support.hp <= 0 or support.get("fixed",false) or support.hp >= int(support.get("maxHp",support.hp)):
				continue
			support.hp -= 1
			if support.id not in changed:
				changed.append(support.id)
			if support.hp == 0 and support.get("marked",false) and side != 2:
				collateral += 1
		collapse_roof(building,side)
	return changed

func collapse_roof(building: Dictionary,side: int) -> void:
	for roof_cell in building.get("roofCells",[]):
		var tile: Variant = roof_cell
		if roof_cell is Array:
			tile = cell(roof_cell)
		if not tile is Vector2i or not in_bounds(tile):
			continue
		var unit := civilian_at(tile)
		for candidate in roster:
			if candidate.hp > 0 and candidate.position == tile:
				unit = candidate
				break
		var linked: Variant = passages.get(tile)
		if linked is Dictionary:
			passages.erase(linked.to)
		passages.erase(tile)
		fires.erase(tile)
		ice.erase(tile)
		terrain[tile.x][tile.y] = "void"
		if unit.is_empty():
			continue
		var above := stage_position(tile)
		var below: Variant = tile_at_position(above.x,above.z,0)
		var candidates: Array[Vector2i] = []
		if below is Vector2i:
			candidates.append(below)
			for offset in FALL_STEPS:
				var next: Vector2i = below + offset
				if in_bounds(next) and areas.get(next) == areas.get(below) and open_edge(below,next):
					candidates.append(next)
		var landing: Variant
		for candidate_tile in candidates:
			if walkable(candidate_tile) and civilian_at(candidate_tile).is_empty() and not roster.any(func(other): return other.hp > 0 and other.position == candidate_tile):
				landing = candidate_tile
				break
		var damage: int = mini(unit.hp,6 * above.y) if landing is Vector2i else unit.hp
		if unit.has("refuge"):
			harm_civilian(tile,damage,side)
		else:
			unit.hp = maxi(0,unit.hp - damage)
		if unit.hp > 0:
			unit.position = landing
		turn_events.append("%s fell from the roof for %s HP." % [unit.name,damage])

func can_burn(tile: Vector2i) -> bool:
	return in_bounds(tile) and (timber.has(tile) or terrain.is_empty() or terrain[tile.x][tile.y] in ["grass","forest"])

func ignite(tile: Vector2i,side: int) -> void:
	if can_burn(tile) and not fires.has(tile) and not scorched.has(tile):
		fires[tile] = {"rounds":3,"side":side}

func advance_fires() -> void:
	var spreading := {}
	var tiles := fires.keys()
	tiles.sort_custom(func(a,b): return a.x < b.x or (a.x == b.x and a.y < b.y))
	for tile in tiles:
		var fire: Dictionary = fires[tile]
		harm_civilian(tile,3,fire.side)
		damage_features(tile,1,fire.side)
		var next: Vector2i = tile + STEPS[wind_direction]
		if weather != "rain" and fire.rounds == 3 and can_burn(next) and not fires.has(next) and not scorched.has(next) and open_edge(tile,next):
			if not spreading.has(next):
				spreading[next] = fire.side
		fire.rounds -= 2 if weather == "rain" else 1
		if fire.rounds <= 0:
			fires.erase(tile)
			scorched[tile] = true
	for next in spreading:
		ignite(next,spreading[next])

func apply_turn_fire(unit: Dictionary) -> void:
	var damage := 0
	if unit.burn > 0:
		unit.burn -= 1
		damage += 2
	if unit.hp > damage and fires.has(unit.position):
		damage += 3
	if damage:
		unit.hp = maxi(0,unit.hp - damage)
		turn_events.append("%s takes %s fire damage." % [unit.name,damage])

func end_turn() -> String:
	if done():
		return ""
	next_living_turn()
	return run_ai_turns()

func next_living_turn() -> void:
	while not done():
		advance_turn()
		apply_turn_fire(current())
		if current().hp > 0:
			if current().stun > 0:
				current().stun -= 1
				turn_events.append("%s is stunned and skips this turn." % current().name)
				continue
			return

func advance_turn() -> void:
	moved = false
	acted = false
	selected_target = ""
	turn_index += 1
	while turn_index < initiative.size() and initiative[turn_index].hp <= 0:
		turn_index += 1
	if turn_index >= initiative.size():
		round_number += 1
		advance_weather()
		advance_ice()
		advance_fires()
		evacuate_civilians()
		build_initiative()

func run_ai_turns() -> String:
	while not done() and not current().get("controlled",false):
		turn_events.append(ai_action(current()))
		if not done():
			next_living_turn()
	var message := " ".join(turn_events)
	turn_events.clear()
	return message

func ai_action(unit: Dictionary) -> String:
	var targets := opponents(unit)
	if unit.team == 2:
		targets.append_array(civilians.filter(func(civilian): return civilian.hp > 0 and not civilian.sheltered))
	var options: Array = unit.skills.filter(func(skill): return not skill_targets_allies(skill))
	options.append({})
	var attack := available_attack(unit,unit.position,targets,options)
	if not attack.is_empty():
		return strike(unit,attack.target,attack.skill)
	for skill in unit.skills:
		if skill.get("type","") != "initiative":
			continue
		for ally in initiative:
			if can_target_skill(unit,ally,skill):
				var haste := resolve_skill(unit,ally,skill,1,0,0.5)
				return haste.initiative_message
	var routes := reachable_paths(unit)
	var destination: Variant
	for candidate in routes:
		if routes[candidate].is_empty():
			continue
		attack = available_attack(unit,candidate,targets,options)
		if not attack.is_empty():
			destination = candidate
			break
	if destination == null:
		var closest_distance := INF
		for candidate in routes:
			if routes[candidate].is_empty():
				continue
			var candidate_distance := INF
			for target in targets:
				candidate_distance = minf(candidate_distance,path_distance_to_target(candidate,target,unit))
			if candidate_distance < closest_distance:
				closest_distance = candidate_distance
				destination = candidate
	if destination is Vector2i:
		var route_steps: Array[Vector2i] = []
		for step in routes[destination]:
			route_steps.append(step)
		var steps: Array[Vector2i] = stress_ice(unit,route_steps)
		if not steps.is_empty():
			unit.position = steps.back()
			moved = true
			attack = available_attack(unit,unit.position,targets,options)
			if not attack.is_empty():
				return strike(unit,attack.target,attack.skill)
	return "%s repositions." % unit.name

func available_attack(unit: Dictionary,tile: Vector2i,targets: Array,options: Array) -> Dictionary:
	for target in targets:
		for skill in options:
			if can_target_skill(unit,target,skill,tile):
				return {"target":target,"skill":skill}
	return {}

func occupied_by_other(unit: Dictionary,tile: Vector2i) -> bool:
	return not civilian_at(tile).is_empty() or roster.any(func(other): return other.hp > 0 and other.id != unit.id and other.position == tile)

func reachable_paths(unit: Dictionary) -> Dictionary:
	var routes := {unit.position:[]}
	var queue: Array[Vector2i] = [unit.position]
	var cursor := 0
	while cursor < queue.size():
		var current_tile := queue[cursor]
		cursor += 1
		var path: Array = routes[current_tile]
		if path.size() >= move_limit(unit):
			continue
		var neighbors: Array[Vector2i] = []
		for direction in STEPS:
			neighbors.append(current_tile + direction)
		if passages.has(current_tile):
			neighbors.append(passages[current_tile].to)
		for next in neighbors:
			var passage_step: bool = passages.has(current_tile) and passages[current_tile].to == next
			if routes.has(next) or not walkable(next) or occupied_by_other(unit,next) or (
					not passage_step and not open_edge(current_tile,next)):
				continue
			var next_path: Array = path.duplicate()
			next_path.append(next)
			routes[next] = next_path
			queue.append(next)
	return routes

func path_distance_to_target(start: Vector2i,target: Dictionary,unit: Dictionary) -> float:
	var shortest := INF
	for direction in STEPS:
		var beside: Vector2i = target.position + direction
		if not walkable(beside) or not open_edge(beside,target.position) or occupied_by_other(unit,beside):
			continue
		if beside == start:
			return 0.0
		var path := route(start,beside,unit.position)
		if not path.is_empty():
			shortest = minf(shortest,path.size())
	return shortest

func strike(unit: Dictionary,target: Dictionary,skill: Dictionary = {}) -> String:
	var result := resolve_skill(unit,target,skill,random.randi_range(1,20),random.randi_range(0,3),random.randf())
	if result.is_empty():
		return "%s cannot reach %s." % [unit.name,target.name]
	var skill_name: String = skill.get("name",skill.get("id","Basic attack").capitalize())
	if result.get("initiative",false):
		return result.initiative_message
	if result.has("healed"):
		return "%s uses %s on %s and restores %s HP." % [unit.name,skill_name,target.name,result.healed]
	if result.miss:
		return "%s uses %s on %s and misses." % [unit.name,skill_name,target.name]
	var message := "%s uses %s on %s for %s HP." % [unit.name,skill_name,target.name,result.damage]
	if result.has("initiative_message"):
		message += " " + result.initiative_message
	return message
