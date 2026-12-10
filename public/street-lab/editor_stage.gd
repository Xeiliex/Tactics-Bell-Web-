extends RefCounted

const IMPASSABLE = ["void","water","shallow_water","lake","mountain","lava","ruins"]
const EDGES = ["wall","window","door","fence"]

static func is_integer_number(value: Variant) -> bool:
	return value is int or (value is float and floorf(value) == value)

static func character_stats(catalog: Dictionary, unit: Dictionary) -> Dictionary:
	var stats: Dictionary = catalog.classes.get(unit.get("classId","warrior"),{})
	var race: Dictionary = catalog.races.get(unit.get("race","human"),{})
	if stats.is_empty() or race.is_empty():
		return {}
	var level := maxi(1,int(unit.get("level",1)))
	var background: Dictionary = catalog.backgrounds.get(unit.get("backgroundId",""),{})
	var result := {
		"move_range":int(stats.moveRange), "attack_range":int(stats.attackRange),
		"lockpick_bonus":int(stats.get("lockpickBonus",0)),
		"skills":stats.skills.filter(func(skill): return skill.get("learnAtLevel",1) <= level)
	}
	for key in ["hp","atk","def","mag","spd","res"]:
		var minimum := 1 if key in ["hp","atk","spd"] else 0
		result[key] = maxi(minimum,int(stats.base[key] + race[key] + (level-1) * stats.growth[key] + background.get(key,0)))
	result.speed = result.spd
	return result

static func load_stage(value: Variant, exploration: bool = false) -> Dictionary:
	if not value is Dictionary:
		return {"error":"Expected a Stage Editor JSON object."}
	var size: int = value.get("width",0)
	var terrain: Variant = value.get("terrain")
	if size < 2 or size > 64 or value.get("height") != size or not terrain is Array or terrain.size() != size:
		return {"error":"Expected a complete square terrain map, up to 64 × 64."}
	for row in terrain:
		if not row is Array or row.size() != size or row.any(func(tile): return not tile is String):
			return {"error":"The terrain map contains an invalid row."}
	var kit: Dictionary = value.get("market") if value.get("market") is Dictionary else {}
	if value.get("district"):
		return {"error":"District stages are scheduled for a later port milestone."}
	var buildings: Variant = kit.get("buildings",[])
	if not buildings is Array or buildings.any(func(building): return not building is Dictionary):
		return {"error":"Building data is invalid."}
	terrain = terrain.duplicate(true)
	var roof_cells := {}
	var collapsed_roof_cells := {}
	var roof_building_ids := {}
	for building in buildings:
		var building_roof_cells: Variant = building.get("roofCells",[])
		if not building_roof_cells is Array:
			return {"error":"A roof deck is invalid."}
		if not building_roof_cells.is_empty():
			var building_id := str(building.get("id",""))
			if building_id.is_empty() or roof_building_ids.has(building_id):
				return {"error":"Roof deck building IDs must be unique and non-empty."}
			roof_building_ids[building_id] = true
		for cell_data in building_roof_cells:
			if not cell_data is Array or cell_data.size() != 2 or not cell_data.all(func(value): return is_integer_number(value)):
				return {"error":"A roof deck cell is invalid."}
			var roof_tile := Vector2i(cell_data[0],cell_data[1])
			if roof_tile.x < 0 or roof_tile.y < 0 or roof_tile.x >= size or roof_tile.y >= size or roof_cells.has(roof_tile):
				return {"error":"A roof deck cell is invalid or assigned twice."}
			roof_cells[roof_tile] = str(building.get("id",""))
			if building.get("roofCollapsed",false):
				collapsed_roof_cells[roof_tile] = true
				if terrain[roof_tile.x][roof_tile.y] == "void":
					terrain[roof_tile.x][roof_tile.y] = "stone_floor"
	var areas := {}
	var elevated := {}
	var positions := {}
	var world_heights := {}
	var area_layers := {}
	for area in kit.get("areas",[]):
		var offset: Array = area.get("offset",[0,0,0])
		if not offset is Array or offset.size() != 3 or not offset.all(func(value): return is_integer_number(value)):
			return {"error":"A floor has an invalid coordinate offset."}
		for entry in area.get("cells",[]):
			if not entry is Array or entry.size() != 2 or not entry.all(func(value): return is_integer_number(value)):
				return {"error":"A floor contains an invalid tile."}
			var point := Vector2i(entry[0],entry[1])
			if point.x < 0 or point.y < 0 or point.x >= size or point.y >= size or areas.has(point) or (
					terrain[point.x][point.y] == "void" and not collapsed_roof_cells.has(point)):
				return {"error":"A floor has an invalid or duplicate tile."}
			areas[point] = area.name
			var layer := int(offset[2])
			var position := Vector3i(point.y + int(offset[0]),layer,point.x + int(offset[1]))
			positions[point] = position
			area_layers[point] = layer
			if area.get("surfaceHeightMm",0) > 0:
				elevated[point] = Vector3(point.y+offset[0],area.surfaceHeightMm/50.0,point.x+offset[1])
				world_heights[point] = area.surfaceHeightMm / 50.0
			else:
				world_heights[point] = layer * 0.8
	for row in range(size):
		for col in range(size):
			var point := Vector2i(row,col)
			if positions.has(point) or terrain[row][col] == "void":
				continue
			positions[point] = Vector3i(col,0,row)
			world_heights[point] = 0.0
	var position_tiles := {}
	for point in positions:
		var position: Vector3i = positions[point]
		if position_tiles.has(position):
			return {"error":"Stage position is assigned twice."}
		position_tiles[position] = point
	var roof_buildings: Array = []
	for building in buildings:
		var cells: Array[Vector2i] = []
		for cell_data in building.get("roofCells",[]):
			var point := Vector2i(cell_data[0],cell_data[1])
			var position: Vector3i = positions.get(point,Vector3i.ZERO)
			var below: Variant = position_tiles.get(Vector3i(position.x,0,position.z))
			if area_layers.get(point,0) <= 0 or terrain[point.x][point.y] in IMPASSABLE or below == null or (
					terrain[below.x][below.y] in IMPASSABLE):
				return {"error":"Invalid roof deck for %s." % building.get("id","building")}
			cells.append(point)
			if building.get("roofCollapsed",false):
				terrain[point.x][point.y] = "void"
		if not cells.is_empty():
			var roof_building: Dictionary = building.duplicate(true)
			roof_building.roofCells = cells
			roof_buildings.append(roof_building)
	var passages := {}
	for link in kit.get("links",[]):
		var ends: Array = link.get("ends",[])
		if ends.size() != 2:
			return {"error":"A passage needs two landings."}
		var a := Vector2i(ends[0][0],ends[0][1])
		var b := Vector2i(ends[1][0],ends[1][1])
		if not areas.has(a) or not areas.has(b) or areas[a] == areas[b] or passages.has(a) or passages.has(b):
			return {"error":"A passage needs two unused landings in different areas."}
		if terrain[a.x][a.y] in IMPASSABLE or terrain[b.x][b.y] in IMPASSABLE:
			return {"error":"A passage landing is impassable."}
		passages[a] = {"to":b,"name":link.get("name","Passage")}
		passages[b] = {"to":a,"name":link.get("name","Passage")}
	var units: Variant = value.get("units")
	if exploration:
		units = []
	if not units is Array or (not exploration and units.size() < 2) or units.any(func(unit): return not unit is Dictionary):
		return {"error":"Place at least one player and one enemy."}
	var sides := {}
	var occupied := {}
	var roster: Array = []
	var unit_ids := {}
	var catalog: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://roster-catalog.json"))
	for unit in units:
		var team: int = unit.get("team",0)
		if team not in [1,2,3]:
			return {"error":"Choose a player, enemy, or AI ally team."}
		var row: int = unit.get("row",unit.get("gridRow",-1))
		var col: int = unit.get("col",unit.get("gridCol",-1))
		if row < 0 or col < 0 or row >= size or col >= size or terrain[row][col] in IMPASSABLE:
			return {"error":"A unit is on an invalid or impassable tile."}
		var position := Vector2i(row,col)
		if occupied.has(position):
			return {"error":"Units need separate tiles."}
		occupied[position] = true
		var controlled := team == 1 and not sides.has(1)
		if not sides.has(team):
			sides[team] = [row,col]
		var id := str(unit.get("id","unit-%s" % roster.size()))
		if id.is_empty() or unit_ids.has(id):
			return {"error":"Stage unit IDs must be unique."}
		unit_ids[id] = true
		var stats := character_stats(catalog,unit)
		if stats.is_empty():
			return {"error":"A placed unit has an unknown class or race."}
		stats.merge({"id":id,"name":unit.get("name",unit.get("classId","Unit")),
			"team":team,"controlled":controlled,"position":[row,col],
			"classId":unit.get("classId","warrior"),"race":unit.get("race","human"),"portrait_palette":unit.get("portrait_palette","Class colors"),
			"inventory":unit.get("inventory",[]) if unit.get("inventory",[]) is Array else []})
		roster.append(stats)
	if not exploration and (not sides.has(1) or not sides.has(2)):
		return {"error":"Place at least one player and one enemy."}
	var civilians: Array = []
	var placements: Variant = kit.get("civilians",[])
	if placements is Array:
		for placement in placements:
			if not placement is Dictionary:
				continue
			var refuge: Variant = placement.get("refuge")
			var row: Variant = placement.get("row")
			var col: Variant = placement.get("col")
			if not is_integer_number(row) or not is_integer_number(col) or not refuge is Array or (
					refuge.size() != 2 or not refuge.all(func(value): return is_integer_number(value))):
				continue
			var start := Vector2i(row,col)
			var shelter := Vector2i(refuge[0],refuge[1])
			if occupied.has(start) or not valid_civilian_tile(start,terrain,size) or not valid_civilian_tile(shelter,terrain,size):
				continue
			var id := "civilian:" + str(placement.get("id",civilians.size()))
			if unit_ids.has(id):
				continue
			unit_ids[id] = true
			occupied[start] = true
			civilians.append({"id":id,"name":str(placement.get("name","Civilian")),"position":start,
				"refuge":shelter,"escort":placement.get("escort",false) == true})
	var features: Array = []
	var ids := {}
	for feature in kit.get("features",[]):
		if not feature is Dictionary or feature.get("kind") not in EDGES:
			continue
		var id: String = feature.get("id","")
		if id.is_empty() or ids.has(id) or int(feature.get("direction",-1)) not in [0,1,2,3] or not feature.has("hp"):
			return {"error":"An edge feature has invalid or duplicate data."}
		if not feature.has("row") or not feature.has("col"):
			return {"error":"An edge feature is missing its position."}
		ids[id] = true
		var feature_copy: Dictionary = feature.duplicate(true)
		if not feature_copy.has("maxHp"):
			feature_copy.maxHp = feature_copy.hp
		features.append(feature_copy)
	var loot: Array = []
	var loot_ids := {}
	for item in kit.get("loot",[]):
		if not item is Dictionary or not item.get("id") is String or not item.get("item") is String or (
				not is_integer_number(item.get("row")) or not is_integer_number(item.get("col"))):
			continue
		var tile := Vector2i(item.row,item.col)
		if valid_civilian_tile(tile,terrain,size) and not loot_ids.has(item.id) and not item.get("taken",false):
			loot_ids[item.id] = true
			loot.append({"id":item.id,"item":item.item,"position":tile,"taken":false,
				"chest":item.get("chest",false),"locked":item.get("locked",false),
				"name":item.get("name","Supply chest"),"keyId":item.get("keyId",""),"lockDC":item.get("lockDC",12)})
	return {"name":value.get("name","Imported stage"), "size":size, "terrain":terrain,"loot":loot,
		"ground_size":clampi(int(kit.get("groundSize",size)),2,size),
		"player":sides.get(1,[]), "enemy":sides.get(2,[]), "roster":roster, "civilians":civilians, "features":features, "roads":kit.get("roads",[]),
		"floors":kit.get("floors",[]), "buildings":roof_buildings, "weather":value.get("weatherId","clear"),
		"wind":kit.get("wind",{}), "areas":areas, "passages":passages, "elevated":elevated,
		"positions":positions, "position_tiles":position_tiles, "world_heights":world_heights,
		"area_layers":area_layers, "roof_tiles":roof_cells}

static func valid_civilian_tile(tile: Vector2i,terrain: Array,size: int) -> bool:
	return tile.x >= 0 and tile.y >= 0 and tile.x < size and tile.y < size and terrain[tile.x][tile.y] not in IMPASSABLE
