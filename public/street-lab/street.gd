extends Node3D

const Skirmish = preload("res://skirmish.gd")
const EditorStage = preload("res://editor_stage.gd")
const OrbitCamera = preload("res://orbit_camera.gd")

var stage: Dictionary
var wall: Node3D
var roof: Node3D
var actor: MeshInstance3D
var sun: DirectionalLight3D
var lamp: OmniLight3D
var sky: Environment
var status: Label
var fireball: Button
var roof_button: Button
var rehearsal: Button
var skill_picker: OptionButton
var skill_action_button: Button
var freeze_button: Button
var dusk := false
var breached := false
var walking: Tween
var fight: Skirmish
var unit_markers := {}
var fire_markers := {}
var target_picker: OptionButton
var turn_status: Label
var tactics: VBoxContainer
var street_model: Node3D
var imported_board: Node3D
var board_features := {}
var board_tiles := {}
var water_surface: StandardMaterial3D
var ice_surface: StandardMaterial3D
var road_surface: StandardMaterial3D
var camera: OrbitCamera
var destination: OptionButton
var active_stage: Dictionary
var traveler: Node3D
var traveler_animation: AnimationPlayer

func _ready() -> void:
	stage = JSON.parse_string(FileAccess.get_file_as_string("res://stage.json"))
	var street := preload("res://street.glb").instantiate()
	street_model = street
	add_child(street)
	wall = street.find_child(stage.wallId, true, false)
	roof = street.find_child("shop-roof", true, false)
	assert(wall != null and roof != null, "Shared scene is missing the shop wall or roof")
	camera = OrbitCamera.new()
	add_child(camera)
	camera.current = true
	sun = DirectionalLight3D.new()
	add_child(sun)
	sun.rotation_degrees = Vector3(-52, -36, 0)
	sun.shadow_enabled = true
	lamp = OmniLight3D.new()
	add_child(lamp)
	lamp.position = Vector3(2.4, 1.4, 3.25)
	lamp.light_color = Color("#ff853d")
	lamp.omni_range = 4
	var world := WorldEnvironment.new()
	sky = Environment.new()
	sky.background_mode = Environment.BG_COLOR
	sky.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.environment = sky
	add_child(world)
	actor = MeshInstance3D.new()
	var capsule := CapsuleMesh.new()
	capsule.height = .56
	capsule.radius = .12
	actor.mesh = capsule
	var material := StandardMaterial3D.new()
	material.albedo_color = Color("#47789f")
	actor.material_override = material
	add_child(actor)
	traveler = preload("res://traveler.glb").instantiate()
	actor.add_child(traveler)
	traveler.position.y = -.27
	traveler.scale = Vector3.ONE * .34
	var animators := traveler.find_children("*","AnimationPlayer",true,false)
	if not animators.is_empty():
		traveler_animation = animators[0]
		for clip in ["idle","walk"]:
			if traveler_animation.has_animation(clip):
				traveler_animation.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
	actor.mesh = null
	animate_traveler("idle")
	var ui := CanvasLayer.new()
	add_child(ui)
	var panel := VBoxContainer.new()
	panel.position = Vector2(18, 18)
	ui.add_child(panel)
	add_button(panel, "Walk to the shop", walk)
	roof_button = add_button(panel, "Toggle roof", func(): roof.visible = not roof.visible)
	fireball = add_button(panel, "Resolve missed Fireball", impact)
	add_button(panel, "Toggle daylight / dusk", func(): dusk = not dusk; relight())
	add_button(panel, "Reset encounter", reset)
	var camera_controls := HBoxContainer.new()
	panel.add_child(camera_controls)
	add_button(camera_controls, "Follow Traveler", func(): camera.follow(actor))
	add_button(camera_controls, "Free camera", func(): camera.follow(null))
	add_button(camera_controls, "Reset view", camera.reset_view)
	var camera_hint := Label.new()
	camera_hint.text = "Right drag orbit  ·  Middle drag pan  ·  Scroll zoom  ·  R reset"
	panel.add_child(camera_hint)
	add_button(panel, "Start market skirmish", start_skirmish)
	var files := FileDialog.new()
	files.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	files.access = FileDialog.ACCESS_FILESYSTEM
	files.add_filter("*.json","Stage Editor JSON")
	files.file_selected.connect(import_stage)
	ui.add_child(files)
	add_button(panel, "Open Stage Editor JSON", func(): files.popup_centered_ratio(.7))
	tactics = VBoxContainer.new()
	panel.add_child(tactics)
	turn_status = Label.new()
	tactics.add_child(turn_status)
	destination = OptionButton.new()
	tactics.add_child(destination)
	add_button(tactics, "Move to tile", func():
		if destination.selected > 0:
			move_fighter(destination.get_selected_metadata()))
	freeze_button = add_button(tactics, "Freeze selected shallows", freeze_selected)
	skill_picker = OptionButton.new()
	skill_picker.item_selected.connect(func(_index): refresh_target_picker())
	tactics.add_child(skill_picker)
	target_picker = OptionButton.new()
	target_picker.item_selected.connect(func(index):
		if fight != null:
			fight.selected_target = str(target_picker.get_item_metadata(index)) if index > 0 else "")
	tactics.add_child(target_picker)
	add_button(tactics, "Basic attack", attack_basic)
	skill_action_button = add_button(tactics, "Use selected skill", use_selected_skill)
	rehearsal = add_button(tactics, "Rehearse west-wall scatter", func(): cast_fireball(1,2))
	add_button(tactics, "End turn", finish_turn)
	status = Label.new()
	status.add_theme_color_override("font_shadow_color", Color.BLACK)
	status.add_theme_constant_override("shadow_offset_x", 2)
	status.add_theme_constant_override("shadow_offset_y", 2)
	panel.add_child(status)
	relight()
	reset()
	if "--smoke-test" in OS.get_cmdline_user_args():
		var reference: Array = JSON.parse_string(FileAccess.get_file_as_string("res://combat-parity.json"))
		for example in reference:
			var skill: Dictionary = example.skill if example.skill is Dictionary else {}
			var result := Skirmish.DamageRules.resolve(example.attacker,example.target,skill,
				example.roll,example.variance,example.terrainBonus,example.cover,example.weather)
			for key in example.expected:
				assert(result[key] == example.expected[key], "Babylon damage mismatch: " + key)
		print("Combat parity: %s Babylon damage fixtures matched" % reference.size())
		var home := camera.position
		camera.orbit_by(Vector2(80,20))
		assert(not camera.position.is_equal_approx(home))
		camera.zoom_by(.5)
		assert(camera.distance < camera.default_distance)
		camera.follow(actor)
		camera.pan_by(Vector2(30,0))
		assert(camera.subject == null and not camera.target.is_equal_approx(camera.board_center))
		camera.reset_view()
		assert(camera.position.is_equal_approx(home))
		assert(stage.before.size() == 7 and stage.after.size() == 3)
		assert(traveler_animation != null and traveler_animation.has_animation("idle") and traveler_animation.has_animation("walk"))
		impact()
		assert(not wall.visible and breached)
		walk()
		await walking.finished
		assert(actor.position.is_equal_approx(at(stage.after[-1])))
		start_skirmish()
		fight.random.seed = 19
		assert(fight.route(fight.player,Vector2i(4,4),fight.enemy).size() >= 6)
		var fireball_option := -1
		for index in range(skill_picker.item_count):
			if skill_picker.get_item_metadata(index) == "fireball":
				fireball_option = index
		assert(fireball_option > 0)
		skill_picker.select(fireball_option)
		refresh_target_picker()
		assert(target_picker.item_count > 1 and not skill_action_button.disabled)
		cast_fireball(1,2)
		assert(not wall.visible and fight.collateral == stage.collateral)
		assert(fight.route(fight.player,Vector2i(4,4),fight.enemy).size() == stage.after.size() - 1)
		move_fighter(Vector2i(4,4))
		assert(fight.player == Vector2i(4,4))
		await walking.finished
		finish_turn()
		assert(fight.round_number == 2 and not fight.acted and not fight.moved)
		import_stage("res://market-skirmish.json")
		assert(imported_board != null and board_features.has(stage.wallId))
		assert(camera.board_center.is_equal_approx(Vector3(3.5,0,3.5)))
		print("Camera: orbit, pan, zoom, follow release, reset and imported framing passed")
		assert(fight.ranged_cover(Vector2i(4,3),Vector2i(4,4)) == -1)
		cast_fireball(1,2)
		assert(not board_features[stage.wallId].visible)
		assert(fight.ranged_cover(Vector2i(4,3),Vector2i(4,4)) == 0)
		var window_test := active_stage.duplicate(true)
		window_test.features[0].kind = "window"
		var rules := Skirmish.new(window_test)
		assert(rules.ranged_cover(Vector2i(4,3),Vector2i(4,4)) == 2)
		assert(not rules.open_edge(Vector2i(4,3),Vector2i(4,4)))
		var aftermath := Skirmish.new(stage.skirmish)
		aftermath.target_unit().position = Vector2i(4,3)
		aftermath.target_unit().hp = 99
		var hit := aftermath.cast(20,0)
		assert(not hit.miss and stage.wallId in hit.changes)
		var burned := aftermath.target_unit()
		assert(burned.burn == 3 and aftermath.fires[Vector2i(4,3)].rounds == 3)
		var hit_hp: int = burned.hp
		aftermath.apply_turn_fire(burned)
		assert(burned.burn == 2 and burned.hp == hit_hp - 5)
		aftermath.advance_fires()
		assert(aftermath.fires[Vector2i(4,3)].rounds == 2 and aftermath.fires.has(Vector2i(4,4)))
		aftermath.advance_fires()
		aftermath.advance_fires()
		assert(aftermath.scorched.has(Vector2i(4,3)) and not aftermath.fires.has(Vector2i(4,3)))
		print("Fireball: direct property damage, burn, standing fire, spread and expiry passed")
		var ice_data := active_stage.duplicate(true)
		ice_data.weather = "snow"
		ice_data.terrain[4][3] = "shallow_water"
		var winter := Skirmish.new(ice_data)
		winter.current().skills.append({"id":"icelance","range":3})
		assert(winter.move_limit(winter.current()) == 1)
		assert(winter.freeze_water(Vector2i(4,3)))
		assert(ice_data.terrain[4][3] == "shallow_water")
		var crossing: Array[Vector2i] = [Vector2i(4,3)]
		assert(winter.stress_ice(winter.current(),crossing).size() == 1)
		var hp: int = winter.current().hp
		assert(winter.stress_ice(winter.current(),crossing).back() == Vector2i(4,2))
		assert(winter.current().hp == hp - 6 and winter.current().wet_until == 2)
		winter.acted = false
		assert(winter.freeze_water(Vector2i(4,3)))
		winter.current().position = Vector2i(4,3)
		for tick in 3:
			winter.advance_ice()
		assert(winter.terrain[4][3] == "shallow_water" and winter.current().position != Vector2i(4,3))
		winter.weather = "rain"
		winter.random.seed = 19
		winter.terrain[0][0] = "lava"
		for tick in 16:
			winter.advance_weather()
		assert(winter.terrain[0][0] == "broken_road")
		print("Weather and ice: movement modifier, Ice Lance, crossing failure, thaw and rescue passed")
		var keep: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://royal-keep.json"))
		var keep_data := EditorStage.load_stage(keep)
		assert(not keep_data.has("error"))
		var floors := Skirmish.new(keep_data)
		var foot := Vector2i(4,5)
		var landing := Vector2i(14,5)
		assert(floors.route(foot,landing,Vector2i(-1,-1)) == [landing])
		assert(floors.route(landing,foot,Vector2i(-1,-1)) == [foot])
		assert(floors.ranged_cover(foot,landing) == -1)
		assert(is_equal_approx(floors.elevated[landing].y,1.12))
		keep.market.links.append(keep.market.links[0].duplicate(true))
		assert(EditorStage.load_stage(keep).has("error"))
		print("Linked floors: Royal Keep stair, elevated landing, area sight and invalid links passed")
		var party_stage: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://market-patrol.json"))
		var party_data := EditorStage.load_stage(party_stage)
		assert(not party_data.has("error"))
		var party := Skirmish.new(party_data)
		party.random.seed = 19
		assert(party.initiative.size() == 4)
		for index in range(1,party.initiative.size()):
			assert(party.initiative[index-1].speed >= party.initiative[index].speed)
		party.run_ai_turns()
		assert(party.current().get("controlled",false))
		assert(party.opponents(party.current()).size() == 2)
		party.selected_target = "second-raider"
		assert(party.target_unit().id == "second-raider")
		party.end_turn()
		assert(party.round_number == 2 or party.done())
		print("Party: initiative, AI ally, multiple enemies and target selection passed")
		assert(party.catalog.classes.healer.skills[0].targetsAllies)
		assert(party.catalog.classes.healer.skills[2].initiative == "advance")
		assert(party.catalog.classes.mage.skills[1].initiative == "delay")
		var skill_stage: Dictionary = party_stage.duplicate(true)
		skill_stage.units[0].classId = "healer"
		skill_stage.units[0].level = 5
		skill_stage.units[1].row = 3
		skill_stage.units[1].col = 3
		skill_stage.units[2].row = 4
		skill_stage.units[2].col = 3
		skill_stage.units[3].row = 3
		skill_stage.units[3].col = 2
		var skill_fight := Skirmish.new(EditorStage.load_stage(skill_stage))
		var healer: Dictionary = skill_fight.roster[0]
		var ally: Dictionary = skill_fight.roster[2]
		skill_fight.initiative = [healer,skill_fight.roster[1],ally,skill_fight.roster[3]]
		skill_fight.turn_index = 0
		ally.hp = ally.max_hp - 3
		var heal_result := skill_fight.use_skill(ally.id,"holylight",1,0,.5)
		assert(heal_result.healed == 3 and ally.hp == ally.max_hp)
		skill_fight.acted = false
		var haste_result := skill_fight.use_skill(ally.id,"haste",1,0,.5)
		assert(haste_result.initiative and skill_fight.initiative[1].id == ally.id)
		var ice_stage: Dictionary = party_stage.duplicate(true)
		ice_stage.units[0].classId = "mage"
		ice_stage.units[0].level = 5
		ice_stage.units[1].row = 3
		ice_stage.units[1].col = 3
		ice_stage.units[2].row = 2
		ice_stage.units[2].col = 2
		ice_stage.units[3].row = 4
		ice_stage.units[3].col = 1
		var ice_fight := Skirmish.new(EditorStage.load_stage(ice_stage))
		var caster: Dictionary = ice_fight.roster[0]
		var delayed_target: Dictionary = ice_fight.roster[1]
		ice_fight.initiative = [caster,delayed_target,ice_fight.roster[2],ice_fight.roster[3]]
		ice_fight.turn_index = 0
		var ice_result := ice_fight.use_skill(delayed_target.id,"icelance",20,0,.5)
		assert(not ice_result.miss and ice_fight.initiative.back().id == delayed_target.id)
		var bash_stage: Dictionary = party_stage.duplicate(true)
		bash_stage.units[0].classId = "warrior"
		bash_stage.units[0].level = 5
		bash_stage.units[1].row = 4
		bash_stage.units[1].col = 3
		bash_stage.units[2].row = 2
		bash_stage.units[2].col = 2
		bash_stage.units[3].row = 3
		bash_stage.units[3].col = 2
		var bash_fight := Skirmish.new(EditorStage.load_stage(bash_stage))
		var warrior: Dictionary = bash_fight.roster[0]
		var stunned_target: Dictionary = bash_fight.roster[1]
		bash_fight.initiative = [warrior,stunned_target,bash_fight.roster[2],bash_fight.roster[3]]
		bash_fight.turn_index = 0
		var bash_result := bash_fight.use_skill(stunned_target.id,"bash",20,0,.5)
		assert(not bash_result.miss and stunned_target.stun == 1)
		bash_fight.next_living_turn()
		assert(stunned_target.stun == 0 and bash_fight.current().id != stunned_target.id)
		var encounter_stage: Dictionary = party_stage.duplicate(true)
		encounter_stage.units[0].classId = "sorcerer"
		encounter_stage.units[0].level = 10
		encounter_stage.units[1].row = 3
		encounter_stage.units[1].col = 3
		var encounter_fight := Skirmish.new(EditorStage.load_stage(encounter_stage))
		var sorcerer: Dictionary = encounter_fight.roster[0]
		var encounter_target: Dictionary = encounter_fight.roster[1]
		encounter_target.hp = 999
		encounter_fight.initiative = [sorcerer,encounter_target,encounter_fight.roster[2],encounter_fight.roster[3]]
		encounter_fight.turn_index = 0
		var meteor_result := encounter_fight.use_skill(encounter_target.id,"meteor",20,0,.5)
		assert(not meteor_result.miss and sorcerer.encounter_used)
		encounter_fight.acted = false
		assert(encounter_fight.use_skill(encounter_target.id,"meteor",20,0,.5).is_empty())
		var ai_stage: Dictionary = party_stage.duplicate(true)
		ai_stage.units[0].row = 4
		ai_stage.units[0].col = 4
		ai_stage.units[1].classId = "archer"
		ai_stage.units[1].level = 5
		ai_stage.units[1].row = 1
		ai_stage.units[1].col = 1
		ai_stage.units[2].row = 7
		ai_stage.units[2].col = 0
		ai_stage.units[3].row = 7
		ai_stage.units[3].col = 7
		ai_stage.market.features = []
		var ai_fight := Skirmish.new(EditorStage.load_stage(ai_stage))
		var archer: Dictionary = ai_fight.roster[1]
		ai_fight.initiative = [archer,ai_fight.roster[0],ai_fight.roster[2],ai_fight.roster[3]]
		ai_fight.turn_index = 0
		var ai_skill_action: String = ai_fight.ai_action(archer)
		assert(ai_skill_action.contains("True Shot") and archer.position != Vector2i(1,1),
			"AI selected %s at %s" % [ai_skill_action,archer.position])
		print("Skills and AI: class actions, healing, turn order, stun, encounter use and ranged movement passed")
		var roof_stage: Dictionary = party_stage.duplicate(true)
		var roof_cells: Array = [[6,4],[6,5],[7,4],[7,5]]
		var street_cells: Array = []
		for row in range(roof_stage.width):
			for col in range(roof_stage.width):
				if [row,col] in roof_cells:
					roof_stage.terrain[row][col] = "stone_floor"
				else:
					street_cells.append([row,col])
		roof_stage.units[0].row = 6
		roof_stage.units[0].col = 4
		roof_stage.units[1].row = 5
		roof_stage.units[1].col = 4
		roof_stage.market.areas = [
			{"name":"Street","cells":street_cells},
			{"name":"Test roof","cells":roof_cells,"offset":[0,-4,1]}
		]
		roof_stage.market.features = []
		roof_stage.market.buildings = [{"id":"test-roof","roofCells":roof_cells}]
		var roof_data := EditorStage.load_stage(roof_stage)
		assert(not roof_data.has("error"),"Roof deck fixture should import.")
		var roof_fight := Skirmish.new(roof_data)
		assert(roof_fight.world_position(Vector2i(6,4)).is_equal_approx(Vector3(4,.8,2)))
		assert(roof_fight.ranged_cover(Vector2i(6,4),Vector2i(5,4)) == 0)
		var cross_roof_stage: Dictionary = roof_stage.duplicate(true)
		var far_roof_cells: Array = [[6,1],[7,1]]
		for cell_data in far_roof_cells:
			cross_roof_stage.terrain[cell_data[0]][cell_data[1]] = "stone_floor"
		var open_street: Array = []
		for row in range(cross_roof_stage.width):
			for col in range(cross_roof_stage.width):
				if [row,col] not in roof_cells and [row,col] not in far_roof_cells:
					open_street.append([row,col])
		cross_roof_stage.market.areas[0].cells = open_street
		cross_roof_stage.market.areas.append(
			{"name":"East roof","cells":far_roof_cells,"offset":[0,-4,1]})
		cross_roof_stage.market.buildings.append(
			{"id":"east-roof","roofCells":far_roof_cells})
		var cross_roof_data := EditorStage.load_stage(cross_roof_stage)
		var cross_roof_fight := Skirmish.new(cross_roof_data)
		assert(cross_roof_fight.ranged_cover(Vector2i(6,4),Vector2i(6,1)) == 0)
		var blocked_roof: Dictionary = roof_stage.duplicate(true)
		blocked_roof.market.features = [{"id":"roof-sight-wall","row":4,"col":4,"direction":2,
			"kind":"wall","hp":2,"maxHp":2}]
		var blocked_data := EditorStage.load_stage(blocked_roof)
		var blocked_fight := Skirmish.new(blocked_data)
		assert(blocked_fight.ranged_cover(Vector2i(6,4),Vector2i(5,4)) == -1)
		blocked_fight.features[0].hp = 0
		assert(blocked_fight.ranged_cover(Vector2i(6,4),Vector2i(5,4)) == 0)
		var collapse_stage: Dictionary = roof_stage.duplicate(true)
		collapse_stage.market.buildings[0].roofLoad = 3
		collapse_stage.market.features = [{"id":"test-support","row":4,"col":4,"direction":2,
			"kind":"wall","hp":2,"maxHp":2,"buildingId":"test-roof"}]
		var collapse_data := EditorStage.load_stage(collapse_stage)
		var collapse_fight := Skirmish.new(collapse_data)
		var roof_unit: Dictionary = collapse_fight.roster.filter(
			func(unit): return unit.id == "template-unit-0")[0]
		var roof_hp: int = roof_unit.hp
		collapse_fight.damage_features(Vector2i(4,4),1,1)
		assert(collapse_fight.buildings[0].roofCollapsed)
		assert(collapse_fight.features[0].hp == 0)
		assert(collapse_fight.terrain[6][4] == "void")
		assert(roof_unit.position == Vector2i(2,4) and roof_unit.hp == roof_hp - 6)
		var adjacent_stage: Dictionary = collapse_stage.duplicate(true)
		adjacent_stage.units[2].row = 2
		adjacent_stage.units[2].col = 4
		adjacent_stage.terrain[1][4] = "mountain"
		var adjacent_fight := Skirmish.new(EditorStage.load_stage(adjacent_stage))
		var adjacent_unit: Dictionary = adjacent_fight.roster.filter(
			func(unit): return unit.id == "template-unit-0")[0]
		var adjacent_hp: int = adjacent_unit.hp
		adjacent_fight.damage_features(Vector2i(4,4),1,1)
		assert(adjacent_unit.position == Vector2i(3,4) and adjacent_unit.hp == adjacent_hp - 6)
		var no_landing_stage: Dictionary = collapse_stage.duplicate(true)
		no_landing_stage.units[1].row = 2
		no_landing_stage.units[1].col = 5
		no_landing_stage.units[2].row = 2
		no_landing_stage.units[2].col = 4
		no_landing_stage.units[3].row = 3
		no_landing_stage.units[3].col = 4
		for cell_to_block in [Vector2i(1,4),Vector2i(2,3)]:
			no_landing_stage.terrain[cell_to_block.x][cell_to_block.y] = "mountain"
		var no_landing_data := EditorStage.load_stage(no_landing_stage)
		assert(not no_landing_data.has("error"),"No-landing fixture should import: %s" % no_landing_data.get("error",""))
		var no_landing_fight := Skirmish.new(no_landing_data)
		var trapped_unit: Dictionary = no_landing_fight.roster.filter(
			func(unit): return unit.id == "template-unit-0")[0]
		no_landing_fight.damage_features(Vector2i(4,4),1,1)
		assert(trapped_unit.hp == 0)
		var saved_roof: Dictionary = collapse_stage.duplicate(true)
		saved_roof.market.buildings[0].roofCollapsed = true
		saved_roof.units[0].row = 2
		saved_roof.units[0].col = 4
		for cell_data in roof_cells:
			saved_roof.terrain[cell_data[0]][cell_data[1]] = "void"
		var reloaded_roof := EditorStage.load_stage(saved_roof)
		assert(not reloaded_roof.has("error"),"Collapsed roof should reload.")
		assert(reloaded_roof.terrain[6][4] == "void")
		print("Roof decks: import, cross-level sight, collapse, fall damage and reload passed")
		print("Editor JSON: stage import, wall breach and window cover passed")
		print("Market skirmish: live scatter, breach, move and enemy turn passed")
		print("Street Lab: blast, shortened route and arrival passed")
		get_tree().quit()

func add_button(panel: Container, title: String, action: Callable) -> Button:
	var button := Button.new()
	button.text = title
	button.pressed.connect(action)
	panel.add_child(button)
	return button

func at(cell: Array) -> Vector3:
	return Vector3(cell[1], .35, cell[0])

func reset() -> void:
	if walking:
		walking.kill()
	breached = false
	fight = null
	if imported_board:
		imported_board.queue_free()
		imported_board = null
	board_features.clear()
	board_tiles.clear()
	street_model.show()
	roof_button.show()
	rehearsal.show()
	camera.configure(Vector3(3.7,.15,3.4),8,10.4)
	tactics.hide()
	for marker in unit_markers.values():
		marker.queue_free()
	unit_markers.clear()
	for marker in fire_markers.values():
		marker.queue_free()
	fire_markers.clear()
	actor.show()
	wall.show()
	fireball.disabled = false
	actor.position = at(stage.before[0])
	animate_traveler("idle")
	status.text = "Shop wall standing. The route uses the east door."

func impact() -> void:
	if fight != null:
		return
	for change in stage.outcome.changes:
		if change.id == stage.wallId and change.hp == 0:
			breached = true
	wall.visible = not breached
	fireball.disabled = true
	status.text = "Fireball scattered into the west wall. %s collateral point." % stage.collateral

func walk() -> void:
	if fight != null:
		return
	if walking:
		walking.kill()
	var route: Array = stage.after if breached else stage.before
	actor.position = at(route[0])
	walking = create_tween()
	animate_traveler("walk")
	for index in range(1, route.size()):
		queue_step(at(route[index]),.32)
	walking.tween_callback(func(): animate_traveler("idle"))
	status.text = "Walking %s tiles." % (route.size() - 1)
	walking.tween_callback(func(): status.text = "Arrived in %s tiles." % (route.size() - 1))

func world_cell(tile: Vector2i) -> Vector3:
	return floor_position(tile) + Vector3(0,.35,0)

func floor_position(tile: Vector2i) -> Vector3:
	return fight.world_position(tile) if fight != null else Vector3(tile.y,0,tile.x)

func start_skirmish() -> void:
	reset()
	launch_fight(stage.skirmish)

func launch_fight(data: Dictionary) -> void:
	active_stage = data
	fight = Skirmish.new(data)
	destination.clear()
	destination.add_item("Choose destination")
	for row in range(fight.size):
		for col in range(fight.size):
			if fight.walkable(Vector2i(row,col)) or (
				not fight.terrain.is_empty() and fight.terrain[row][col] == "shallow_water"):
				var tile := Vector2i(row,col)
				var label := "Row %s, column %s" % [row,col]
				if fight.areas.has(tile):
					label = "%s · %s" % [fight.areas[tile],label]
				if fight.passages.has(tile):
					label += " · " + str(fight.passages[tile].name)
				destination.add_item(label)
				destination.set_item_metadata(destination.item_count - 1,tile)
	tactics.show()
	fireball.disabled = true
	for unit in fight.roster:
		var marker := MeshInstance3D.new()
		var shape := CapsuleMesh.new()
		shape.height = .56
		shape.radius = .12
		marker.mesh = shape
		marker.material_override = surface("#a94437" if unit.team == 2 else "#6284ab")
		add_child(marker)
		unit_markers[unit.id] = marker
	var opening := fight.run_ai_turns()
	status.text = opening if not opening.is_empty() else "Move and cast in either order."
	refresh_fight()

func import_stage(file: String) -> void:
	var scenario := EditorStage.load_stage(JSON.parse_string(FileAccess.get_file_as_string(file)))
	if scenario.has("error"):
		status.text = scenario.error
		return
	reset()
	street_model.hide()
	roof_button.hide()
	rehearsal.hide()
	imported_board = Node3D.new()
	add_child(imported_board)
	launch_fight(scenario)
	draw_imported_board()
	var half := fight.size / 2.0
	camera.configure(Vector3(half - .5,0,half - .5),fight.size,maxf(6.0,fight.size * 1.35))
	status.text = "%s · %s" % [scenario.name,status.text]

func add_box(parent: Node3D, point: Vector3, dimensions: Vector3, material: Material) -> MeshInstance3D:
	var piece := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = dimensions
	piece.mesh = box
	piece.material_override = material
	parent.add_child(piece)
	piece.position = point
	return piece

func surface(color: String) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(color)
	material.roughness = .85
	return material

func draw_imported_board() -> void:
	var meadow := surface("#63795c")
	water_surface = surface("#3f7284")
	ice_surface = surface("#a2d2da")
	var paving := surface("#989185")
	road_surface = paving
	var lava := surface("#b85137")
	var stone := surface("#726b61")
	var passage_mat := surface("#b89556")
	for row in range(fight.size):
		for col in range(fight.size):
			var tile: String = active_stage.terrain[row][col]
			if tile == "void":
				continue
			var mat := lava if tile == "lava" else (water_surface if tile in ["water","lake","shallow_water"] else (
				paving if tile in ["stone_floor","cobblestone_road","dirt_path"] else meadow))
			if fight.bridges.has(Vector2i(row,col)):
				mat = paving
			var point := Vector2i(row,col)
			var center := floor_position(point)
			board_tiles[point] = add_box(imported_board,center - Vector3(0,.07,0),Vector3(.99,.14,.99),mat)
			if fight.passages.has(point):
				add_box(imported_board,center + Vector3(0,.04,0),Vector3(.52,.08,.52),passage_mat)
	for feature in fight.features:
		var root := Node3D.new()
		imported_board.add_child(root)
		board_features[feature.id] = root
		var shift: Vector2i = Skirmish.STEPS[feature.direction]
		root.position = floor_position(Vector2i(feature.row,feature.col)) + Vector3(shift.y * .5,0,shift.x * .5)
		root.rotation.y = PI * .5 if shift.y != 0 else 0.0
		if feature.kind == "window":
			add_box(root,Vector3(0,.15,0),Vector3(1,.30,.12),stone)
			add_box(root,Vector3(0,.78,0),Vector3(1,.14,.12),stone)
		if feature.kind in ["door","window"]:
			for side in [-.40,.40]:
				add_box(root,Vector3(side,.42,0),Vector3(.20,.84,.12),stone)
			if feature.get("locked",false):
				add_box(root,Vector3(0,.39,0),Vector3(.60,.78,.12),stone)
		elif feature.kind == "fence":
			add_box(root,Vector3(0,.25,0),Vector3(1,.50,.12),stone)
		else:
			add_box(root,Vector3(0,.42,0),Vector3(1,.84,.12),stone)
		root.visible = feature.hp > 0

func refresh_fight() -> void:
	refresh_terrain()
	var active := fight.current()
	var previous_skill := selected_skill_id()
	skill_picker.clear()
	skill_picker.add_item("Choose learned skill")
	skill_picker.set_item_metadata(0,"")
	var selected_index := 0
	for skill in active.skills:
		var label: String = skill.get("name",skill.id.capitalize())
		if fight.encounter_skill(skill) and active.encounter_used:
			label += " (used)"
		skill_picker.add_item(label)
		skill_picker.set_item_metadata(skill_picker.item_count - 1,skill.id)
		if skill.id == previous_skill and not (fight.encounter_skill(skill) and active.encounter_used):
			selected_index = skill_picker.item_count - 1
	skill_picker.select(selected_index)
	var queue_names: PackedStringArray = []
	for index in range(fight.turn_index + 1,fight.initiative.size()):
		if fight.initiative[index].hp > 0:
			queue_names.append(fight.initiative[index].name)
	turn_status.text = "Round %s · %s (%s HP) · Collateral %s\nNext: %s" % [
		fight.round_number,active.name,active.hp,fight.collateral,
		", ".join(queue_names) if not queue_names.is_empty() else "new round"]
	var traveler_visible: bool = active.get("controlled",false) and active.hp > 0
	actor.visible = traveler_visible
	if traveler_visible:
		actor.position = world_cell(active.position)
	for unit in fight.roster:
		var marker: MeshInstance3D = unit_markers[unit.id]
		marker.visible = unit.hp > 0 and (unit.id != active.id or not traveler_visible)
		marker.position = world_cell(unit.position)
	skill_picker.disabled = fight.done() or not active.get("controlled",false)
	freeze_button.disabled = fight.done() or fight.acted or not active.get("controlled",false) or (
		fight.skill_by_id(active,"icelance").is_empty())
	refresh_target_picker()

func selected_skill_id() -> String:
	if skill_picker == null or skill_picker.selected <= 0:
		return ""
	return str(skill_picker.get_item_metadata(skill_picker.selected))

func selected_skill() -> Dictionary:
	var skill_id := selected_skill_id()
	return fight.skill_by_id(fight.current(),skill_id) if not skill_id.is_empty() else {}

func refresh_target_picker() -> void:
	if fight == null or target_picker == null:
		return
	var previous_target := fight.selected_target
	if target_picker.selected > 0:
		previous_target = str(target_picker.get_item_metadata(target_picker.selected))
	target_picker.clear()
	target_picker.add_item("Choose target")
	target_picker.set_item_metadata(0,"")
	if fight.done():
		fight.selected_target = ""
		target_picker.disabled = true
		skill_action_button.disabled = true
		return
	var active := fight.current()
	var skill := selected_skill()
	var candidates := fight.opponents(active)
	if not skill.is_empty() and fight.skill_targets_allies(skill):
		candidates = fight.allies(active)
	for candidate in candidates:
		if not skill.is_empty() and not fight.can_target_skill(active,candidate,skill):
			continue
		var label: String = "%s (%s HP)" % [candidate.name,candidate.hp]
		if candidate.burn > 0:
			label += " · Burning"
		if candidate.stun > 0:
			label += " · Stunned"
		target_picker.add_item(label)
		target_picker.set_item_metadata(target_picker.item_count - 1,candidate.id)
		if candidate.id == previous_target:
			target_picker.select(target_picker.item_count - 1)
	if target_picker.selected <= 0 and target_picker.item_count > 1:
		target_picker.select(1)
	fight.selected_target = str(target_picker.get_selected_metadata()) if target_picker.selected > 0 else ""
	target_picker.disabled = not active.get("controlled",false)
	var chosen_skill := selected_skill()
	skill_action_button.disabled = fight.done() or fight.acted or not active.get("controlled",false) or (
		chosen_skill.is_empty() or (fight.encounter_skill(chosen_skill) and active.encounter_used) or
		target_picker.item_count <= 1)

func refresh_terrain() -> void:
	for tile in board_tiles:
		var terrain_type: String = fight.terrain[tile.x][tile.y]
		board_tiles[tile].visible = terrain_type != "void"
		if terrain_type == "ice":
			board_tiles[tile].material_override = ice_surface
		elif terrain_type == "shallow_water" and not fight.bridges.has(tile):
			board_tiles[tile].material_override = water_surface
		elif terrain_type == "broken_road":
			board_tiles[tile].material_override = road_surface
	for feature in fight.features:
		if feature.id == stage.wallId:
			wall.visible = feature.hp > 0
		if board_features.has(feature.id):
			board_features[feature.id].visible = feature.hp > 0
	for tile in fire_markers.keys():
		if not fight.fires.has(tile):
			fire_markers[tile].queue_free()
			fire_markers.erase(tile)
	for tile in fight.fires:
		if fire_markers.has(tile):
			continue
		var marker := MeshInstance3D.new()
		var shape := CylinderMesh.new()
		shape.top_radius = .16
		shape.bottom_radius = .29
		shape.height = .046
		marker.mesh = shape
		var glow := surface("#e46c2d")
		glow.emission_enabled = true
		glow.emission = Color("#ff5c1f")
		marker.material_override = glow
		add_child(marker)
		marker.position = floor_position(tile) + Vector3(0,.075,0)
		fire_markers[tile] = marker

func move_fighter(tile: Vector2i) -> void:
	if walking and walking.is_running():
		return
	var steps := fight.move(tile)
	if steps.is_empty():
		status.text = "No legal move to that tile this turn."
		return
	walking = create_tween()
	animate_traveler("walk")
	for step in steps:
		queue_step(world_cell(step),.20)
	walking.tween_callback(func(): animate_traveler("idle"))
	status.text = "%s moves %s tiles." % [fight.current().name,steps.size()]
	refresh_terrain()

func freeze_selected() -> void:
	if destination.selected <= 0 or (walking and walking.is_running()):
		return
	if not fight.freeze_water(destination.get_selected_metadata()):
		status.text = "Select unoccupied shallows in sight and within Ice Lance range."
		return
	finish_turn()
	status.text = "Ice Lance froze the shallows. " + status.text

func animate_traveler(clip: String) -> void:
	if traveler_animation and traveler_animation.has_animation(clip):
		traveler_animation.play(clip,.12)

func queue_step(goal: Vector3, duration: float) -> void:
	walking.tween_callback(func():
		var heading := goal - actor.position
		traveler.rotation.y = atan2(heading.x,heading.z))
	walking.tween_property(actor,"position",goal,duration)

func cast_fireball(roll: int, scatter: int) -> void:
	attack_target(roll,scatter,.5,"fireball")

func attack_basic() -> void:
	skill_picker.select(0)
	refresh_target_picker()
	attack_target(randi_range(1,20),0,randf(),"")

func use_selected_skill() -> void:
	var skill_id := selected_skill_id()
	if skill_id.is_empty():
		status.text = "Choose one of the active unit's learned skills."
		return
	attack_target(randi_range(1,20),randi_range(0,3),randf(),skill_id)

func attack_target(roll: int, scatter: int, variance: float, skill_id: String) -> void:
	if walking and walking.is_running():
		return
	var target_id := fight.selected_target
	if target_picker.selected > 0:
		target_id = str(target_picker.get_item_metadata(target_picker.selected))
	var target := fight.unit_by_id(target_id)
	if target.is_empty():
		status.text = "Choose a living target before acting."
		return
	var skill := fight.skill_by_id(fight.current(),skill_id) if not skill_id.is_empty() else {}
	var result := fight.use_skill(target_id,skill_id,roll,scatter,variance)
	if result.is_empty():
		status.text = "Attack unavailable. Check skills, range, line of sight, and actions."
		return
	if result.get("initiative",false):
		var next_turn := fight.end_turn()
		status.text = result.initiative_message
		if not next_turn.is_empty():
			status.text += " " + next_turn
		refresh_fight()
		return
	if result.has("healed"):
		status.text = "%s restores %s HP to %s." % [skill.get("name",skill.id),result.healed,target.name]
	elif not result.miss:
		status.text = "%s for %s HP." % ["Critical hit" if result.crit else "Hit",result.damage]
	elif result.has("impact"):
		status.text = "Fireball misses and scatters to row %s, column %s." % [result.impact.x,result.impact.y]
	else:
		status.text = "Attack misses."
	if result.has("initiative_message"):
		status.text += " " + result.initiative_message
	if not fight.turn_events.is_empty():
		status.text += " " + " ".join(fight.turn_events)
		fight.turn_events.clear()
	if fight.done() and fight.victorious():
		status.text += " Victory."
	refresh_fight()

func finish_turn() -> void:
	if fight.done() or (walking and walking.is_running()):
		return
	status.text = fight.end_turn()
	if fight.done() and not fight.victorious():
		status.text += " Defeat."
	refresh_fight()

func relight() -> void:
	sky.background_color = Color("#293341") if dusk else Color("#84979b")
	sky.ambient_light_color = Color("#8398b2") if dusk else Color("#e9e2ca")
	sky.ambient_light_energy = .45 if dusk else .85
	sun.light_energy = .55 if dusk else 1.6
	lamp.light_energy = 2.4 if dusk else .12
