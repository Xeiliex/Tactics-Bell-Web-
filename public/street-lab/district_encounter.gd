extends RefCounted

const EditorStage = preload("res://editor_stage.gd")
const DAY = 1440
const RADIUS = 6
const STEPS = [Vector2i(-1,0),Vector2i(0,1),Vector2i(1,0),Vector2i(0,-1)]

static func prepare(source: Dictionary,checkpoint: Dictionary) -> Dictionary:
	var district: Dictionary = source.district
	var anchors: Dictionary = district.get("anchors",{})
	var trigger := point(anchors.get("disturbance",{}).get("cell"))
	var size: int = source.get("width",0)
	var terrain: Array = source.get("terrain",[])
	if size < 2 or size > 64 or terrain.size() != size or terrain.any(func(row): return not row is Array or row.size() != size):
		return {"error":"Invalid district terrain."}
	if not EditorStage.valid_civilian_tile(trigger,terrain,size):
		return {"error":"The district needs a passable disturbance anchor."}
	if checkpoint.get("cleared",{}).get("market",false):
		return {"error":"The market disturbance is already cleared in this district checkpoint."}
	var stage := source.duplicate(true)
	stage.erase("district")
	stage.name = "%s · Market disturbance" % source.get("name","District")
	var kit: Dictionary = stage.get("market",{})
	stage.market = kit
	var region := {trigger:true}
	var pending: Array[Vector2i] = [trigger]
	var cursor := 0
	while cursor < pending.size():
		var tile := pending[cursor]
		cursor += 1
		for direction in STEPS:
			var next: Vector2i = tile + direction
			var offset := (next - trigger).abs()
			if next.x < 0 or next.y < 0 or next.x >= size or next.y >= size or offset.x > RADIUS or offset.y > RADIUS:
				continue
			if not region.has(next) and terrain[next.x][next.y] != "void":
				region[next] = true
				pending.append(next)
	for row in size:
		for col in size:
			if not region.has(Vector2i(row,col)):
				stage.terrain[row][col] = "void"
	for area in kit.get("areas",[]):
		area.cells = area.get("cells",[]).filter(func(cell): return region.has(point(cell)))
	kit.links = kit.get("links",[]).filter(func(link): return link.get("ends",[]).all(func(cell): return region.has(point(cell))))
	for key in ["features","roads","floors"]:
		kit[key] = kit.get(key,[]).filter(func(entry): return region.has(Vector2i(entry.row,entry.col)))
	kit.loot = kit.get("loot",[]).filter(func(item): return region.has(Vector2i(item.row,item.col)) and not checkpoint.get("loot",{}).get(item.id,false))
	kit.buildings = kit.get("buildings",[]).filter(func(building): return (
		building.get("roofCells",[]).all(func(cell): return region.has(point(cell)))))
	for feature in kit.features:
		var saved: Dictionary = checkpoint.get("features",{}).get(feature.id,{})
		if saved.has("hp"):
			feature["maxHp"] = feature.get("maxHp",feature.hp)
			feature.hp = saved.hp
		if saved.has("locked") and feature.id != "bellmarch-audience-gate":
			feature.locked = saved.locked
		if saved.has("closed"):
			feature.closed = saved.closed
		if saved.has("shuttered"):
			feature.shuttered = saved.shuttered
	for chest in kit.loot:
		if checkpoint.get("opened_chests",{}).get(chest.id,false):
			chest.locked = false
	for building in kit.buildings:
		if checkpoint.get("collapsed",{}).has(str(building.get("id",""))):
			building.roofCollapsed = true

	var available: Array[Vector2i] = pending.filter(func(cell): return EditorStage.valid_civilian_tile(cell,terrain,size))
	var party: Array = checkpoint.get("party",district.get("entry",[])).duplicate(true)
	var occupied := {}
	var units: Array = []
	for index in party.size():
		var tile := point(party[index])
		if tile not in available or occupied.has(tile):
			continue
		occupied[tile] = true
		var classes := ["mage","archer","warrior"]
		var member := {"id":"district-party-%s" % index,"name":member_name(checkpoint,index),
			"team":1 if units.is_empty() else 3,"classId":classes[index % classes.size()],"row":tile.x,"col":tile.y}
		if index == 0:
			member.merge(checkpoint.get("profile",{}),true)
		var inventories: Array = checkpoint.get("inventories",[])
		member.inventory = inventories[index] if index < inventories.size() else []
		units.append(member)
	if units.is_empty():
		return {"error":"The market encounter needs a party member in the district battle area."}
	kit.civilians = []
	var minute: int = checkpoint.get("minute",source.get("previewMinute",540))
	for npc in district.get("npcs",[]):
		var stop := npc_stop(npc,checkpoint,minute)
		var tile := point(anchors.get(stop,{}).get("cell"))
		if tile not in available or occupied.has(tile):
			continue
		occupied[tile] = true
		var refuge := point(anchors.get(npc.get("refuge",""),{}).get("cell"))
		if refuge not in available or occupied.has(refuge):
			refuge = tile
			for candidate in available:
				var distance := (candidate - tile).abs()
				if distance.x + distance.y <= RADIUS and distance.x + distance.y > (refuge - tile).abs().x + (refuge - tile).abs().y and not occupied.has(candidate):
					refuge = candidate
		kit.civilians.append({"id":npc.id,"name":npc.name,"row":tile.x,"col":tile.y,
			"refuge":[refuge.x,refuge.y],"escort":npc.id == "merchant-luna"})
	var enemies := 0
	for tile in available:
		if occupied.has(tile):
			continue
		var offset := (tile - trigger).abs()
		if offset.x + offset.y > 4:
			continue
		units.append({"id":"district-raider-%s" % enemies,"name":"Market brigand" if enemies == 0 else "Market raider",
			"team":2,"classId":"archer" if enemies == 0 else "warrior","hp":18,"row":tile.x,"col":tile.y})
		enemies += 1
		if enemies == 2:
			break
	stage.units = units
	var data := EditorStage.load_stage(stage)
	if not data.has("error"):
		for unit in data.roster:
			if unit.team == 2:
				unit.hp = mini(unit.hp,18)
			else:
				unit.controlled = true
		data.district_party = party
		data.district_entry = district.get("entry",[])
		data.district_minute = minute
		data.district_trigger = trigger
	return data

static func point(cell: Variant) -> Vector2i:
	if cell is Array and cell.size() == 2 and cell.all(func(value): return EditorStage.is_integer_number(value)):
		return Vector2i(cell[0],cell[1])
	return Vector2i(-1,-1)

static func member_name(checkpoint: Dictionary,index: int) -> String:
	if index == 0:
		return checkpoint.get("profile",{}).get("name","Traveler")
	return ["Knight","Sorcerer"][index - 1] if index <= 2 else "Companion %s" % index

static func town(source: Dictionary,checkpoint: Dictionary) -> Dictionary:
	var stage := source.duplicate(true)
	stage.erase("district")
	stage.market.loot = stage.market.get("loot",[]).filter(func(item): return not checkpoint.get("loot",{}).get(item.id,false))
	for chest in stage.market.loot:
		if checkpoint.get("opened_chests",{}).get(chest.id,false):
			chest.locked = false
	for feature in stage.market.get("features",[]):
		var saved: Dictionary = checkpoint.get("features",{}).get(feature.id,{})
		if saved.has("hp"):
			feature["maxHp"] = feature.get("maxHp",feature.hp)
			feature.hp = saved.hp
		if saved.has("locked") and feature.id != "bellmarch-audience-gate":
			feature.locked = saved.locked
		if saved.has("closed"):
			feature.closed = saved.closed
		if saved.has("shuttered"):
			feature.shuttered = saved.shuttered
	for building in stage.market.get("buildings",[]):
		if checkpoint.get("collapsed",{}).get(building.get("id",""),false):
			building.roofCollapsed = true
	return EditorStage.load_stage(stage,true)

static func npc_stop(npc: Dictionary,checkpoint: Dictionary,minute: int) -> String:
	var state: Dictionary = checkpoint.get("npcs",{}).get(npc.id,{})
	var schedule: Array = npc.get("schedule",[])
	if state.get("dead",false) or schedule.is_empty():
		return ""
	if state.get("recoverUntil",0) > minute:
		return schedule.front().anchor
	var stop: Dictionary = schedule.back()
	for candidate in schedule:
		if candidate.minute <= posmod(minute,DAY):
			stop = candidate
	return stop.anchor

static func window_open(node: Dictionary,minute: int) -> bool:
	var current := posmod(minute,DAY)
	var start: int = node.get("start",0)
	var end: int = node.get("end",DAY)
	return (current >= start and current < end) if end >= start else (current >= start or current < end)

static func merge(checkpoint: Dictionary,fight,data: Dictionary) -> Dictionary:
	var result := checkpoint.duplicate(true)
	for key in ["npcs","features","collapsed","losses","cleared","loot","opened_chests"]:
		if not result.has(key):
			result[key] = {}
	result.minute = data.district_minute
	result.party = data.district_party.duplicate(true)
	var inventories: Array = result.get("inventories",[])
	while inventories.size() < result.party.size():
		inventories.append([])
	result.inventories = inventories
	var survivor := false
	var participants := 0
	for member in fight.roster:
		if not member.id.begins_with("district-party-"):
			continue
		participants += 1
		var index: int = member.id.trim_prefix("district-party-").to_int()
		inventories[index] = member.inventory.duplicate()
		if member.hp <= 0:
			continue
		survivor = true
		result.party[index] = [member.position.x,member.position.y]
	if not survivor and participants == result.party.size():
		result.party = data.district_entry.duplicate(true)
	for civilian in fight.civilians:
		var id: String = civilian.id.trim_prefix("civilian:")
		if civilian.hp == 0:
			result.npcs[id] = {"dead":true}
		elif civilian.hp < 12:
			result.npcs[id] = {"recoverUntil":result.minute + DAY}
	for feature in fight.features:
		result.features[feature.id] = {"hp":feature.hp}
		if feature.has("locked") and feature.id != "bellmarch-audience-gate":
			result.features[feature.id].locked = feature.locked
		if feature.has("closed"):
			result.features[feature.id].closed = feature.closed
		if feature.has("shuttered"):
			result.features[feature.id].shuttered = feature.shuttered
	for item in fight.loot:
		if item.taken:
			result.loot[item.id] = true
		elif item.chest and not item.locked:
			result.opened_chests[item.id] = true
	for building in fight.buildings:
		if building.get("roofCollapsed",false):
			result.collapsed[building.id] = true
	result.losses.party = int(result.losses.get("party",0)) + fight.collateral
	result.losses.enemy = int(result.losses.get("enemy",0)) + fight.civilian_losses[2]
	if fight.victorious() and not result.cleared.get("market",false):
		result.cleared.market = true
		result.gold = int(result.get("gold",15)) + 15
	return result
