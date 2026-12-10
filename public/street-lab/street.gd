extends Node3D

signal leave_game
var game_mode := false

const Skirmish = preload("res://skirmish.gd")
const EditorStage = preload("res://editor_stage.gd")
const DistrictEncounter = preload("res://district_encounter.gd")
const DistrictSupplies = preload("res://district_supplies.gd")
const CharacterPortrait = preload("res://character_portrait.gd")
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
enum BattleAction { THROW, TAKE, CANCEL, BASIC, SKILL, FREEZE, MOVE, END, PASSAGE, SLITS }
const LOCK_ACTION_OFFSET := 100
const DOOR_ACTION_OFFSET := 200
const WINDOW_ACTION_OFFSET := 300
const PROJECTILE_ACTION_OFFSET := 400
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
var board_layers := {}
var floor_view: OptionButton
var floor_ceiling: Variant = null
var board_tiles := {}
var water_surface: StandardMaterial3D
var ice_surface: StandardMaterial3D
var road_surface: StandardMaterial3D
var camera: OrbitCamera
var destination: OptionButton
var active_stage: Dictionary
var district_checkpoint: Dictionary
var district_save_path := ""
var district_retreat: Button
var district_source: Dictionary
var district_panel: VBoxContainer
var district_destinations: OptionButton
var district_selection := 0
var district_party_models: Array[Node3D] = []
var district_clock: Label
var district_choices: OptionButton
var district_people := {}
var district_return_path := ""
var district_log_panel: PanelContainer
var district_log: RichTextLabel
var district_shop: VBoxContainer
var district_shop_controls: VBoxContainer
var district_shop_owner: OptionButton
var district_trade_button: Button
var district_opening_menu: MenuButton
var district_openings: Array = []
var district_stock: Dictionary
const DISTRICT_LOG_LIMIT := 40
var move_overlay: Node3D
var battle_actions: MenuButton
var party_strip: ScrollContainer
var party_cards: HBoxContainer
var focused_combatant := ""
var portrait_cache := {}
var available_locks: Array = []
var available_doors: Array = []
var available_windows: Array = []
var window_projectile := ""
var show_slits := false
var action_wheel: PopupPanel
var wheel_slots: Control
var wheel_page := 0
var aiming_potion := false
var loot_markers := {}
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
	var demo_walk := add_button(panel, "Walk to the shop", walk)
	roof_button = add_button(panel, "Toggle roof", func(): roof.visible = not roof.visible)
	fireball = add_button(panel, "Resolve missed Fireball", impact)
	var demo_light := add_button(panel, "Toggle daylight / dusk", func(): dusk = not dusk; relight())
	var demo_reset := add_button(panel, "Reset encounter", reset)
	if game_mode:
		add_button(panel, "Main Menu", func(): leave_game.emit())
		for control in [demo_walk,roof_button,fireball,demo_light,demo_reset]:
			control.hide()
	var camera_controls := HBoxContainer.new()
	panel.add_child(camera_controls)
	add_button(camera_controls, "Follow Traveler", func():
		focused_combatant = ""
		camera.follow(actor))
	add_button(camera_controls, "Free camera", func(): camera.follow(null))
	add_button(camera_controls, "Reset view", camera.reset_view)
	floor_view = OptionButton.new()
	floor_view.tooltip_text = "Floor view"
	floor_view.item_selected.connect(func(index): set_floor_view(floor_view.get_item_metadata(index)))
	panel.add_child(floor_view)
	var camera_hint := Label.new()
	camera_hint.text = "Click tile to move or select a target\nRight drag orbit · Middle drag pan · Scroll zoom · R reset" if game_mode else (
		"Right drag orbit  ·  Middle drag pan  ·  Scroll zoom  ·  R reset")
	panel.add_child(camera_hint)
	var demo_battle := add_button(panel, "Start market skirmish", start_skirmish)
	var demo_town := add_button(panel, "Explore Bellmarch", func(): import_stage("res://bellmarch.json"))
	var files := FileDialog.new()
	files.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	files.access = FileDialog.ACCESS_FILESYSTEM
	files.add_filter("*.json","Stage Editor JSON")
	files.file_selected.connect(import_stage)
	ui.add_child(files)
	var demo_import := add_button(panel, "Open Stage Editor JSON", func(): files.popup_centered_ratio(.7))
	if game_mode:
		for control in [demo_battle,demo_town,demo_import]:
			control.hide()
	district_panel = VBoxContainer.new()
	panel.add_child(district_panel)
	district_clock = Label.new()
	district_panel.add_child(district_clock)
	district_destinations = OptionButton.new()
	district_panel.add_child(district_destinations)
	add_button(district_panel, "Travel", travel_district)
	district_choices = OptionButton.new()
	district_panel.add_child(district_choices)
	add_button(district_panel, "Talk / continue quest", advance_district_quest)
	district_trade_button = add_button(district_panel, "Trade with Luna", open_luna_shop)
	district_opening_menu = MenuButton.new()
	district_opening_menu.text = "Nearby doors and windows"
	district_opening_menu.get_popup().id_pressed.connect(use_district_opening)
	district_panel.add_child(district_opening_menu)
	add_button(district_panel, "Wait 30 minutes", func():
		if not walking or not walking.is_running():
			advance_district_time(30))
	add_button(district_panel, "Investigate market disturbance", start_district_fight)
	add_button(district_panel, "Save district", func():
		if not walking or not walking.is_running():
			if write_district_checkpoint(district_return_path,district_checkpoint):
				status.text = "District saved.")
	var log_toggle := add_button(district_panel, "World events", func():
		district_log_panel.visible = not district_log_panel.visible
		party_strip.offset_right = -360 if district_log_panel.visible else -18)
	log_toggle.tooltip_text = "Show or hide recent events"
	district_log_panel = PanelContainer.new()
	district_log_panel.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	district_log_panel.offset_left = -348
	district_log_panel.offset_right = -18
	district_log_panel.offset_top = -180
	district_log_panel.offset_bottom = -18
	ui.add_child(district_log_panel)
	var log_content := VBoxContainer.new()
	district_log_panel.add_child(log_content)
	var log_heading := Label.new()
	log_heading.text = "World events"
	log_content.add_child(log_heading)
	district_log = RichTextLabel.new()
	district_log.size_flags_vertical = Control.SIZE_EXPAND_FILL
	district_log.scroll_following = true
	log_content.add_child(district_log)
	district_shop = VBoxContainer.new()
	district_panel.add_child(district_shop)
	district_shop_owner = OptionButton.new()
	district_shop_owner.item_selected.connect(func(_index): refresh_luna_shop())
	district_shop.add_child(district_shop_owner)
	district_shop_controls = VBoxContainer.new()
	district_shop.add_child(district_shop_controls)
	tactics = VBoxContainer.new()
	panel.add_child(tactics)
	turn_status = Label.new()
	tactics.add_child(turn_status)
	destination = OptionButton.new()
	destination.item_selected.connect(func(_index): refresh_battle_actions())
	tactics.add_child(destination)
	skill_picker = OptionButton.new()
	skill_picker.item_selected.connect(func(_index): refresh_target_picker())
	tactics.add_child(skill_picker)
	target_picker = OptionButton.new()
	target_picker.item_selected.connect(func(index):
		if fight != null:
			fight.selected_target = str(target_picker.get_item_metadata(index)) if index > 0 else ""
			refresh_battle_actions())
	tactics.add_child(target_picker)
	battle_actions = MenuButton.new()
	battle_actions.text = "Actions"
	battle_actions.get_popup().id_pressed.connect(use_battle_action)
	tactics.add_child(battle_actions)
	add_button(tactics,"Action wheel",open_action_wheel)
	action_wheel = PopupPanel.new()
	add_child(action_wheel)
	wheel_slots = Control.new()
	wheel_slots.custom_minimum_size = Vector2(440,400)
	action_wheel.add_child(wheel_slots)
	rehearsal = add_button(tactics, "Rehearse west-wall scatter", func(): cast_fireball(1,2))
	district_retreat = add_button(tactics, "Retreat to district checkpoint", retreat_district)
	status = Label.new()
	status.custom_minimum_size.x = 360
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	status.add_theme_color_override("font_shadow_color", Color.BLACK)
	status.add_theme_constant_override("shadow_offset_x", 2)
	status.add_theme_constant_override("shadow_offset_y", 2)
	panel.add_child(status)
	party_strip = ScrollContainer.new()
	party_strip.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE)
	party_strip.offset_left = 18
	party_strip.offset_top = -100
	party_strip.offset_bottom = -14
	party_strip.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	ui.add_child(party_strip)
	party_cards = HBoxContainer.new()
	party_cards.add_theme_constant_override("separation",8)
	party_strip.add_child(party_cards)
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
		assert(target_picker.item_count > 1 and has_battle_action(BattleAction.SKILL))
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
		for kind in ["wall","window"]:
			var potion_data := window_test.duplicate(true)
			potion_data.features[0].kind = kind
			var potion_fight := Skirmish.new(potion_data)
			var thrower := potion_fight.current()
			var nearby := potion_fight.target_unit()
			thrower.position = Vector2i(4,3)
			thrower.inventory = ["healing-potion"]
			nearby.position = Vector2i(4,4)
			nearby.hp = 1
			assert(potion_fight.throw_potion(Vector2i(0,0)) == -1 and thrower.inventory.size() == 1)
			assert(potion_fight.throw_potion(thrower.position) == (6 if kind == "window" else 0))
			assert(thrower.inventory.is_empty() and potion_fight.acted)
		print("Battle items: potion range, consumption, window splash and wall blocking passed")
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
		var locks := Skirmish.new(keep_data)
		var chest: Dictionary = locks.loot.filter(func(item): return item.chest)[0]
		locks.turn_index = locks.initiative.find_custom(func(unit): return unit.get("controlled",false))
		var burglar := locks.current()
		burglar.position = chest.position
		assert(locks.loot_at(chest.position).is_empty())
		burglar.inventory.clear()
		assert(locks.try_lock(chest,20).is_empty() and not locks.acted)
		burglar.inventory.append("lockpick-kit")
		assert(not locks.try_lock(chest,1).success and chest.locked)
		locks.acted = false
		assert(locks.try_lock(chest,12).success and not chest.locked)
		locks.acted = false
		assert(locks.take_loot() == "healing-potion" and chest.taken)
		var keep_gate: Dictionary = locks.features.filter(func(feature): return feature.get("keyId","") == "keep-screen")[0]
		burglar.position = Vector2i(keep_gate.row,keep_gate.col)
		var far_side: Vector2i = burglar.position + Skirmish.STEPS[keep_gate.direction]
		assert(not locks.open_edge(burglar.position,far_side))
		burglar.inventory.append("key:keep-screen")
		locks.acted = false
		assert(locks.try_lock(keep_gate,0).key and locks.open_edge(burglar.position,far_side))
		print("Locks: kit requirement, failed roll, chest supplies and keyed door passed")
		assert(not keep_data.civilians.is_empty())
		var civilian_data := active_stage.duplicate(true)
		civilian_data.civilians = [
			{"id":"merchant","name":"Merchant","position":Vector2i(4,3),"refuge":Vector2i(4,3),"escort":true},
			{"id":"porter","name":"Porter","position":Vector2i(0,0),"refuge":Vector2i(0,1),"escort":false}
		]
		var evacuation := Skirmish.new(civilian_data)
		assert(evacuation.initiative.size() == evacuation.roster.size())
		var merchant: Dictionary = evacuation.civilians[0]
		evacuation.current().position = Vector2i(3,2)
		evacuation.evacuate_civilians()
		assert(evacuation.civilians[1].sheltered and not merchant.sheltered)
		var scattered := evacuation.cast(1,2)
		assert(scattered.get("impact") == merchant.position and merchant.hp == 0)
		assert(evacuation.civilian_losses[1] == 5)
		evacuation.harm_civilian(merchant.position,12,1)
		assert(evacuation.civilian_losses[1] == 5)
		var escort := Skirmish.new(civilian_data)
		escort.evacuate_civilians()
		assert(escort.civilians[0].sheltered)
		var splash := Skirmish.new(civilian_data)
		var splash_target := splash.target_unit()
		splash_target.hp = 99
		assert(not splash.cast(20,0).miss and splash.civilians[0].hp == 6)
		var opponent := Skirmish.new(civilian_data)
		var raider := opponent.target_unit()
		assert(opponent.can_target_skill(raider,opponent.civilians[0],{}))
		assert(not opponent.can_target_skill(opponent.current(),opponent.civilians[0],{}))
		opponent.ignite(opponent.civilians[0].position,2)
		opponent.advance_fires()
		assert(opponent.civilians[0].hp == 9)
		opponent.civilians[0].hp = 1
		opponent.resolve_skill(raider,opponent.civilians[0],{},20,0,.5)
		assert(opponent.civilian_losses[2] == 5 and opponent.collateral == 0)
		print("Civilians: authored placements, evacuation, escort, and Fireball collateral passed")
		var district: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://bellmarch.json"))
		var district_data := DistrictEncounter.prepare(district,{})
		assert(not district_data.has("error"),str(district_data.get("error","")))
		assert(district_data.terrain[46][35] == "void" and district_data.civilians.size() > 0)
		var district_fight := Skirmish.new(district_data)
		var loot_user := district_fight.current()
		district_fight.run_ai_turns()
		loot_user = district_fight.current()
		loot_user.position = Vector2i(30,16)
		assert(district_fight.take_loot() == "healing-potion" and district_fight.take_loot().is_empty())
		district_fight.acted = false
		assert(district_fight.throw_potion(loot_user.position) >= 0)
		var resident: Dictionary = district_fight.civilians[0]
		district_fight.harm_civilian(resident.position,12,1)
		var market_wall: Dictionary = district_fight.features[0]
		market_wall.hp = 0
		var saved := DistrictEncounter.merge({},district_fight,district_data)
		var restored: Dictionary = JSON.parse_string(JSON.stringify(saved))
		var reopened := DistrictEncounter.prepare(district,restored)
		assert(not reopened.has("error") and restored.losses.party == 5)
		assert(not reopened.civilians.any(func(unit): return unit.id == resident.id))
		assert(not reopened.loot.any(func(item): return item.id == "bellmarch-spare-potion"))
		assert(reopened.features.any(func(feature): return feature.id == market_wall.id and feature.hp == 0))
		var split_data := DistrictEncounter.prepare(district,{"party":[[29,12],[30,12],[46,35]]})
		assert(not split_data.has("error"))
		var split_fight := Skirmish.new(split_data)
		for unit in split_fight.roster:
			if unit.team != 2:
				unit.hp = 0
		assert(DistrictEncounter.merge({},split_fight,split_data).party[2] == [46,35])
		for unit in district_fight.roster:
			if unit.team == 2:
				unit.hp = 0
		assert(DistrictEncounter.prepare(district,DistrictEncounter.merge(restored,district_fight,district_data)).has("error"))
		print("Bellmarch: district fixture, local engagement, civilian and building checkpoint, and cleared battle passed")
		open_district(district,{},"")
		assert(district_panel.visible and not tactics.visible and camera.subject == actor)
		assert(not fight.route(district_leader(),district_anchor("market"),Vector2i(-1,-1)).is_empty())
		var gate := district_anchor("estate-gate")
		var audience := district_anchor("audience")
		assert(not fight.open_edge(gate,audience) and fight.open_edge(audience,gate))
		district_checkpoint.party[0] = district_source.district.anchors.market.cell
		district_choices.select(1)
		advance_district_quest()
		assert(district_checkpoint.node == "market-lead")
		district_choices.select(0)
		advance_district_quest()
		assert(district_checkpoint.node == "archive-record")
		district_checkpoint.party[0] = district_source.district.anchors.archive.cell
		advance_district_quest()
		assert(district_checkpoint.node == "dusk-gate")
		district_checkpoint.party[0] = [gate.x,gate.y]
		advance_district_quest()
		assert(district_checkpoint.node == "dusk-gate")
		advance_district_time(540)
		assert(fight.open_edge(gate,audience))
		advance_district_quest()
		district_checkpoint.party[0] = [audience.x,audience.y]
		advance_district_quest()
		assert(district_checkpoint.node == "complete")
		district_checkpoint = restored
		return_to_district("Returned after combat.")
		assert(board_features.has(market_wall.id) and not board_features[market_wall.id].visible)
		assert(not district_people.has(resident.id.trim_prefix("civilian:")))
		print("Bellmarch exploration: town navigation, dusk quest, and return to changed district passed")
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
	district_save_path = ""
	district_return_path = ""
	district_source = {}
	district_panel.hide()
	district_log_panel.hide()
	district_shop.hide()
	district_people.clear()
	district_party_models.clear()
	party_strip.hide()
	focused_combatant = ""
	if walking:
		walking.kill()
	breached = false
	fight = null
	if imported_board:
		imported_board.queue_free()
		imported_board = null
	board_features.clear()
	board_layers.clear()
	floor_ceiling = null
	floor_view.hide()
	board_tiles.clear()
	move_overlay = null
	aiming_potion = false
	window_projectile = ""
	show_slits = false
	loot_markers.clear()
	street_model.show()
	roof_button.visible = not game_mode
	rehearsal.visible = not game_mode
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
	for unit in fight.roster + fight.civilians:
		var marker := MeshInstance3D.new()
		var shape := CapsuleMesh.new()
		shape.height = .56
		shape.radius = .12
		marker.mesh = shape
		var color := "#71905c" if unit.has("refuge") else ("#a94437" if unit.team == 2 else "#6284ab")
		marker.material_override = surface(color)
		add_child(marker)
		unit_markers[unit.id] = marker
	fight.evacuate_civilians()
	var opening := fight.run_ai_turns()
	status.text = opening if not opening.is_empty() else "Move and cast in either order."
	refresh_fight()

func import_stage(file: String) -> void:
	var raw: Variant = JSON.parse_string(FileAccess.get_file_as_string(file))
	var scenario: Dictionary
	var save_path := ""
	var saved := {}
	if raw is Dictionary and raw.get("district") is Dictionary:
		save_path = "user://district-%s.json" % file.sha256_text()
		if FileAccess.file_exists(save_path):
			var value: Variant = JSON.parse_string(FileAccess.get_file_as_string(save_path))
			if not value is Dictionary:
				status.text = "The district checkpoint could not be read."
				return
			saved = value
		open_district(raw,saved,save_path)
		return
	else:
		scenario = EditorStage.load_stage(raw)
	if scenario.has("error"):
		status.text = scenario.error
		return
	mount_imported_fight(scenario)

func mount_imported_fight(scenario: Dictionary, source: Dictionary = {}, saved: Dictionary = {}, save_path: String = "") -> void:
	reset()
	district_source = source
	district_save_path = save_path
	district_return_path = save_path
	district_checkpoint = saved
	street_model.hide()
	roof_button.hide()
	rehearsal.hide()
	imported_board = Node3D.new()
	add_child(imported_board)
	launch_fight(scenario)
	draw_imported_board()
	setup_floor_view()
	refresh_move_overlay()
	var ground_size: int = scenario.get("ground_size",fight.size)
	var half := ground_size / 2.0
	if scenario.has("district_trigger"):
		camera.configure(world_cell(scenario.district_trigger),13,17.5)
	else:
		camera.configure(Vector3(half - .5,0,half - .5),ground_size,maxf(6.0,ground_size * 1.35))
	status.text = "%s · %s" % [scenario.name,status.text]

func save_district_outcome(message: String) -> bool:
	if district_save_path.is_empty():
		return false
	var outcome := DistrictEncounter.merge(district_checkpoint,fight,active_stage)
	record_district_event(outcome,message)
	if not write_district_checkpoint(district_save_path,outcome):
		return false
	district_checkpoint = outcome
	district_save_path = ""
	status.text += " District outcome saved."
	return true

func write_district_checkpoint(path: String,outcome: Dictionary) -> bool:
	var temporary_path := path + ".tmp"
	var file := FileAccess.open(temporary_path,FileAccess.WRITE)
	if file == null:
		status.text += " District checkpoint could not be saved."
		return false
	file.store_string(JSON.stringify(outcome))
	var write_error := file.get_error()
	file.close()
	if write_error != OK or DirAccess.rename_absolute(temporary_path,path) != OK:
		status.text += " District checkpoint could not be saved."
		return false
	return true

func retreat_district() -> void:
	if district_save_path.is_empty() or (walking and walking.is_running()):
		return
	var message := "The party retreats. Bellmarch remembers the damage."
	if save_district_outcome(message):
		return_to_district(message)

func return_to_district(message: String) -> void:
	if not district_source.is_empty():
		open_district(district_source,district_checkpoint,district_return_path)
		status.text = message

func open_district(source: Dictionary,saved: Dictionary,path: String) -> void:
	var board := DistrictEncounter.town(source,saved)
	if board.has("error"):
		status.text = board.error
		return
	reset()
	district_source = source
	district_return_path = path
	district_checkpoint = saved.duplicate(true)
	var district: Dictionary = source.district
	district_checkpoint.merge({"minute":source.get("previewMinute",540),"party":district.entry.duplicate(true),
		"npcs":{},"node":district.quest.start,"events":[]})
	DistrictSupplies.initialize(district_checkpoint,district_checkpoint.party.size())
	district_stock = JSON.parse_string(FileAccess.get_file_as_string("res://luna-stock.json"))
	active_stage = board
	fight = Skirmish.new(board)
	imported_board = Node3D.new()
	add_child(imported_board)
	street_model.hide()
	roof_button.hide()
	fireball.disabled = true
	draw_imported_board()
	actor.position = world_cell(district_leader())
	district_selection = 0
	district_party_models.append(actor)
	for index in district_checkpoint.party.size():
		var member_name := DistrictEncounter.member_name(district_checkpoint,index)
		if index == 0:
			continue
		var marker := Node3D.new()
		imported_board.add_child(marker)
		marker.position = world_cell(DistrictEncounter.point(district_checkpoint.party[index]))
		add_box(marker,Vector3.ZERO,Vector3(.24,.52,.24),surface("#6284ab"))
		var label := Label3D.new()
		label.text = member_name
		label.position.y = .42
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		marker.add_child(label)
		district_party_models.append(marker)
	camera.configure(actor.position,board.size,17.5)
	camera.follow(actor)
	district_destinations.clear()
	for id in district.anchors:
		var anchor: Dictionary = district.anchors[id]
		district_destinations.add_item(anchor.name)
		district_destinations.set_item_metadata(district_destinations.item_count - 1,id)
	district_panel.show()
	refresh_party_cards()
	district_log_panel.show()
	refresh_district_log()
	advance_district_time(0)
	status.text = "%s · Choose a destination to explore." % source.get("name","District")

func district_leader() -> Vector2i:
	return DistrictEncounter.point(district_checkpoint.party[0])

func refresh_party_cards() -> void:
	for child in party_cards.get_children():
		party_cards.remove_child(child)
		child.queue_free()
	var in_town := district_panel.visible
	if in_town:
		var group := add_party_card("Whole party",func(): select_town_party(0))
		group.set_pressed_no_signal(district_selection == 0)
		for index in district_party_models.size():
			var member_name := DistrictEncounter.member_name(district_checkpoint,index)
			var title := "Protagonist" if index == 0 else "Companion"
			var profile: Dictionary = district_checkpoint.get("profile",{}) if index == 0 else (
				{"classId":"archer" if index == 1 else "mage"})
			var card := add_party_card("%s\n%s" % [member_name,title],func(): select_town_party(index + 1),profile)
			card.tooltip_text = "Focus camera and select for travel"
			card.set_pressed_no_signal(district_selection == index + 1)
	else:
		var active := fight.current()
		for unit in fight.roster:
			if unit.team == 2:
				continue
			var card := add_party_card("%s\n%s · %s/%s HP" % [unit.name,unit.get("classId","Adventurer").capitalize(),unit.hp,unit.max_hp],
				func(): focus_combatant(unit),unit)
			card.set_pressed_no_signal(unit.id == active.id)
			card.disabled = unit.hp <= 0
			card.tooltip_text = "Focus camera and select as a target when eligible"
			if unit.id == active.id:
				card.tooltip_text += " · Right-click for Actions"
				card.gui_input.connect(func(event: InputEvent):
					if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_RIGHT:
						card.accept_event()
						if not battle_actions.disabled:
							open_action_wheel())
	party_strip.offset_right = -360 if in_town and district_log_panel.visible else -18
	party_strip.show()

func add_party_card(title: String,action: Callable,profile: Dictionary = {}) -> Button:
	var card := add_button(party_cards,title,action)
	card.custom_minimum_size = Vector2(138,64)
	card.toggle_mode = true
	if not profile.is_empty():
		var key := CharacterPortrait.color_for(profile).to_html()
		if not portrait_cache.has(key):
			var portrait := CharacterPortrait.new()
			add_child(portrait)
			portrait.render_profile(profile)
			portrait_cache[key] = portrait
		card.icon = portrait_cache[key].get_texture()
		card.expand_icon = true
		card.add_theme_constant_override("icon_max_width",52)
	return card

func select_town_party(index: int) -> void:
	district_selection = index
	for card_index in party_cards.get_child_count():
		party_cards.get_child(card_index).set_pressed_no_signal(card_index == index)
	if index > 0:
		camera.focus(district_party_models[index - 1])

func focus_combatant(unit: Dictionary) -> void:
	focused_combatant = unit.id
	camera.focus(combatant_model(unit))
	for index in range(1,target_picker.item_count):
		if target_picker.get_item_metadata(index) == unit.id:
			target_picker.select(index)
			fight.selected_target = unit.id
			refresh_battle_actions()
			break
	var active := fight.current()
	var cards := party_cards.get_children()
	var party := fight.roster.filter(func(member): return member.team != 2)
	for index in cards.size():
		cards[index].set_pressed_no_signal(party[index].id == active.id)

func combatant_model(unit: Dictionary) -> Node3D:
	if unit.id == fight.current().id and actor.visible:
		return actor
	return unit_markers[unit.id]

func district_anchor(id: String) -> Vector2i:
	return DistrictEncounter.point(district_source.district.anchors.get(id,{}).get("cell"))

func district_near(tile: Vector2i,protagonist_only: bool = false) -> bool:
	if not fight.in_bounds(tile):
		return false
	var positions: Array = [district_checkpoint.party[0]] if protagonist_only else district_checkpoint.party
	for cell in positions:
		var from := DistrictEncounter.point(cell)
		if fight.distance(from,tile) <= 2 and (from == tile or fight.ranged_cover(from,tile) >= 0):
			return true
	return false

func resident_at(tile: Vector2i) -> Dictionary:
	for npc in district_source.district.npcs:
		if not district_people.has(npc.id):
			continue
		var marker: Node3D = district_people[npc.id]
		var stop := DistrictEncounter.npc_stop(npc,district_checkpoint,district_checkpoint.minute)
		if district_anchor(stop) == tile and marker.position.distance_squared_to(world_cell(tile)) < .04:
			return npc
	return {}

func talk_to_resident(npc: Dictionary) -> void:
	var node := district_node(district_checkpoint.node)
	if node.get("npc","") == npc.id and district_near(district_anchor(node.anchor),true):
		advance_district_quest()
		return
	var stop := DistrictEncounter.npc_stop(npc,district_checkpoint,district_checkpoint.minute)
	var routine: Array = npc.schedule
	var text: String = npc.get("habitLine","") if routine.size() > 1 and stop == routine[-2].anchor else ""
	if text.is_empty():
		text = "I’m at %s." % district_source.district.anchors.get(stop,{}).get("name","my usual stop")
	log_district_event("%s · %s" % [npc.name,text])

func luna_available() -> bool:
	var market := district_anchor("market")
	return district_near(market) and resident_at(market).get("id","") == "merchant-luna"

func open_luna_shop() -> void:
	if (walking and walking.is_running()) or not luna_available():
		return
	district_shop_owner.clear()
	for index in district_checkpoint.party.size():
		district_shop_owner.add_item(DistrictEncounter.member_name(district_checkpoint,index))
	district_shop.show()
	refresh_luna_shop()

func refresh_luna_shop() -> void:
	for control in district_shop_controls.get_children():
		district_shop_controls.remove_child(control)
		control.queue_free()
	var owner := district_shop_owner.selected
	var carried: Array = district_checkpoint.inventories[owner]
	var total := Label.new()
	total.text = "%s gold · %s carried · %s in stash" % [district_checkpoint.gold,carried.size(),district_checkpoint.stash.size()]
	district_shop_controls.add_child(total)
	for item: String in district_stock:
		var offer: Dictionary = district_stock[item]
		var remaining := DistrictSupplies.stock_left(district_checkpoint,item,offer)
		var title := item.replace("-"," ").capitalize()
		var button := add_button(district_shop_controls,"Buy %s · %s gold · %s left" % [title,offer.price,remaining],func():
			if luna_available() and DistrictSupplies.buy(district_checkpoint,district_stock,owner,item):
				log_district_event("Bought %s from Luna." % title)
				refresh_luna_shop())
		button.disabled = remaining <= 0 or district_checkpoint.gold < offer.price
	var supplies := {}
	for item in carried:
		supplies[item] = true
	for item in district_checkpoint.stash:
		supplies[item] = true
	for item: String in supplies:
		var title := item.replace("-"," ").capitalize()
		if item in carried:
			add_button(district_shop_controls,"Stash " + title,func(): move_supply(owner,item,true))
		if item in district_checkpoint.stash:
			add_button(district_shop_controls,"Withdraw " + title,func(): move_supply(owner,item,false))
	add_button(district_shop_controls,"Leave shop",district_shop.hide)

func move_supply(owner: int,item: String,to_stash: bool) -> void:
	if DistrictSupplies.transfer(district_checkpoint,owner,item,to_stash):
		refresh_luna_shop()

func district_node(id: String) -> Dictionary:
	for node in district_source.district.quest.nodes:
		if node.id == id:
			return node
	return {}

func district_time(minute: int) -> String:
	var clock := posmod(minute,DistrictEncounter.DAY)
	return "Day %s · %02d:%02d" % [int(minute / 1440.0) + 1,int(clock / 60.0),clock % 60]

func refresh_district_log() -> void:
	var events: Array = district_checkpoint.get("events",[])
	district_log.text = "\n".join(events)

func log_district_event(message: String) -> void:
	status.text = message
	record_district_event(district_checkpoint,message)
	refresh_district_log()

func record_district_event(checkpoint: Dictionary,message: String) -> void:
	var events: Array = checkpoint.get("events",[])
	events.append("%s · %s" % [district_time(int(checkpoint.minute)),message])
	if events.size() > DISTRICT_LOG_LIMIT:
		events = events.slice(-DISTRICT_LOG_LIMIT)
	checkpoint.events = events

func advance_district_time(minutes: int) -> void:
	var previous_minute: int = district_checkpoint.minute
	district_checkpoint.minute += minutes
	var minute: int = posmod(int(district_checkpoint.minute),DistrictEncounter.DAY)
	dusk = minute >= 1080 or minute < 360
	relight()
	var clock := "%02d:%02d" % [int(minute / 60.0),minute % 60]
	var node := district_node(district_checkpoint.node)
	var goal: Dictionary = district_source.district.anchors.get(node.get("anchor",""),{})
	var profile: Dictionary = district_checkpoint.get("profile",{})
	district_clock.text = "%s · %s" % [clock,goal.get("name",node.get("text","Explore Bellmarch"))]
	if not profile.is_empty():
		district_clock.text += "\n" + str(profile.name)
	district_choices.clear()
	for choice in node.get("choices",[]):
		district_choices.add_item(choice.label)
	district_choices.visible = district_choices.item_count > 1
	var audience := district_node("dusk-gate")
	for feature in fight.features:
		if feature.id == "bellmarch-audience-gate":
			feature.locked = not DistrictEncounter.window_open(audience,minute)
			feature.egressOnly = feature.locked
			if minutes > 0 and feature.hp > 0 and feature.locked == DistrictEncounter.window_open(audience,previous_minute):
				log_district_event("The estate bell marks the end of audience hours." if feature.locked else (
					"The estate bell rings. The audience gate opens."))
			update_door_visual(feature)
	for npc in district_source.district.npcs:
		var stop := DistrictEncounter.npc_stop(npc,district_checkpoint,district_checkpoint.minute)
		if stop.is_empty():
			continue
		var tile := district_anchor(stop)
		if not fight.in_bounds(tile):
			continue
		if not district_people.has(npc.id):
			var marker := Node3D.new()
			imported_board.add_child(marker)
			add_box(marker,Vector3.ZERO,Vector3(.23,.55,.23),surface("#71905c"))
			var label := Label3D.new()
			label.text = npc.name
			label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
			label.position.y = .42
			marker.add_child(label)
			district_people[npc.id] = marker
			marker.position = world_cell(tile)
		var marker: Node3D = district_people[npc.id]
		var previous: Vector2i = marker.get_meta("destination",tile)
		if previous == tile:
			continue
		if marker.has_meta("travel"):
			marker.get_meta("travel").kill()
			marker.position = world_cell(previous)
		var steps := fight.route(previous,tile,Vector2i(-1,-1))
		if steps.is_empty():
			marker.position = world_cell(tile)
		else:
			var travel := marker.create_tween()
			marker.set_meta("travel",travel)
			for step in steps:
				travel.tween_property(marker,"position",world_cell(step),.10)
			travel.tween_callback(refresh_luna_availability)
		marker.set_meta("destination",tile)
	refresh_luna_availability()

func refresh_luna_availability() -> void:
	if not district_panel.visible or fight == null:
		return
	var available := luna_available()
	district_trade_button.disabled = not available
	if not available:
		district_shop.hide()
	refresh_district_openings()

func refresh_district_openings() -> void:
	district_openings.clear()
	var popup := district_opening_menu.get_popup()
	popup.clear()
	var positions: Array = district_checkpoint.party.map(DistrictEncounter.point)
	for feature in fight.features:
		if feature.hp <= 0 or not (feature.kind == "door" and not feature.get("locked",false) and feature.get("closed") is bool or (
				feature.kind == "window" and feature.get("shuttered") is bool)):
			continue
		var origin := Vector2i(feature.row,feature.col)
		if origin not in positions and origin + Skirmish.STEPS[feature.direction] not in positions:
			continue
		var closed: bool = feature.closed if feature.kind == "door" else feature.shuttered
		popup.add_item(("Open " if closed else "Close ") + (
			"door" if feature.kind == "door" else "shutters") + " · %s, %s" % [feature.row,feature.col],
			district_openings.size())
		district_openings.append(feature)
	district_opening_menu.visible = not district_openings.is_empty()

func use_district_opening(index: int) -> void:
	if index < 0 or index >= district_openings.size() or (walking and walking.is_running()):
		return
	var feature: Dictionary = district_openings[index]
	var state := "closed" if feature.kind == "door" else "shuttered"
	feature[state] = not feature[state]
	var changes: Dictionary = district_checkpoint.get("features",{})
	if not changes.has(feature.id):
		changes[feature.id] = {}
	changes[feature.id][state] = feature[state]
	district_checkpoint.features = changes
	refresh_terrain()
	refresh_district_openings()
	log_district_event(("Door" if feature.kind == "door" else "Shutters") + (" closed." if feature[state] else " opened."))

func travel_district() -> void:
	if district_destinations.selected < 0 or (walking and walking.is_running()):
		return
	var anchor_id := str(district_destinations.get_selected_metadata())
	move_in_district(district_anchor(anchor_id),district_source.district.anchors[anchor_id].name)

func move_in_district(target: Vector2i,location: String) -> void:
	if walking and walking.is_running():
		return
	if not fight.walkable(target):
		status.text = "No open route to that location."
		return
	district_shop.hide()
	var selected := district_selection - 1
	var indices := range(district_party_models.size()) if selected < 0 else [selected]
	var positions: Array = district_checkpoint.party.map(DistrictEncounter.point)
	var destinations := [target]
	if selected < 0:
		for distance in [1,2]:
			for row in range(-distance,distance + 1):
				for col in range(-distance,distance + 1):
					if absi(row) + absi(col) == distance:
						destinations.append(target + Vector2i(row,col))
	var assigned := {}
	var paths := {}
	for index in indices:
		var origin: Vector2i = positions[index]
		var occupied := positions.duplicate()
		occupied.remove_at(index)
		for goal in destinations:
			if assigned.has(goal) or goal in occupied:
				continue
			var steps := fight.route(origin,goal,Vector2i(-1,-1),false,occupied)
			if steps.is_empty() and origin != goal:
				continue
			assigned[goal] = true
			positions[index] = goal
			if not steps.is_empty():
				paths[index] = steps
			break
	if paths.is_empty():
		status.text = "Already at the destination." if not assigned.is_empty() else "No open route to that location."
		return
	walking = create_tween()
	var minutes := 0
	for index in paths:
		var marker := district_party_models[index]
		var steps: Array = paths[index]
		minutes += steps.size()
		if index == 0:
			walking.tween_callback(func(): animate_traveler("walk"))
		for step in steps:
			if index == 0:
				queue_step(world_cell(step),.12)
			else:
				walking.tween_property(marker,"position",world_cell(step),.12)
		if index == 0:
			walking.tween_callback(func(): animate_traveler("idle"))
	var subject := "Party" if selected < 0 else DistrictEncounter.member_name(district_checkpoint,selected)
	walking.tween_callback(func():
		district_checkpoint.party = positions.map(func(position): return [position.x,position.y])
		advance_district_time(minutes)
		log_district_event("Arrived at %s · %s." % [location,subject]))
	log_district_event("Traveling to %s · %s." % [location,subject])

func _unhandled_input(event: InputEvent) -> void:
	if (aiming_potion or not window_projectile.is_empty() or show_slits) and event.is_action_pressed("ui_cancel"):
		use_battle_action(BattleAction.CANCEL)
		get_viewport().set_input_as_handled()
		return
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if fight != null and not board_tiles.is_empty() and click_board(event.position):
			get_viewport().set_input_as_handled()

func picked_tile(screen: Vector2) -> Vector2i:
	var origin := camera.project_ray_origin(screen)
	var direction := camera.project_ray_normal(screen)
	var nearest := INF
	var result := Vector2i(-1,-1)
	for tile in board_tiles:
		var tile_mesh: MeshInstance3D = board_tiles[tile]
		if not tile_mesh.is_visible_in_tree():
			continue
		var bounds: AABB = tile_mesh.global_transform * tile_mesh.get_aabb()
		var hit: Variant = bounds.intersects_ray(origin,direction)
		if hit is Vector3 and origin.distance_squared_to(hit) < nearest:
			nearest = origin.distance_squared_to(hit)
			result = tile
	return result

func click_board(screen: Vector2) -> bool:
	var tile := picked_tile(screen)
	if not fight.in_bounds(tile):
		return false
	if walking and walking.is_running():
		return true
	if district_panel.visible:
		var resident := resident_at(tile)
		if not resident.is_empty() and district_near(tile):
			talk_to_resident(resident)
			return true
		for index in district_checkpoint.party.size():
			if DistrictEncounter.point(district_checkpoint.party[index]) == tile:
				select_town_party(index + 1)
				return true
		move_in_district(tile,"tile %s, %s" % [tile.x,tile.y])
		return true
	if not tactics.visible or fight.done() or not fight.current().get("controlled",false):
		return true
	if aiming_potion:
		commit_potion(tile)
		return true
	if not window_projectile.is_empty():
		var message := fight.fire_window_arrow(tile,window_projectile,randi_range(1,100))
		if message.is_empty():
			status.text = "Choose a highlighted window edge."
		else:
			window_projectile = ""
			finish_item_action(message)
		return true
	for index in range(1,target_picker.item_count):
		var unit_id := str(target_picker.get_item_metadata(index))
		if fight.unit_by_id(unit_id).position == tile:
			target_picker.select(index)
			fight.selected_target = unit_id
			refresh_battle_actions()
			return true
	if fight.walkable(tile):
		move_fighter(tile)
	else:
		for index in range(1,destination.item_count):
			if destination.get_item_metadata(index) == tile:
				destination.select(index)
				refresh_battle_actions()
				status.text = "Shallows selected."
				break
	return true

func refresh_move_overlay() -> void:
	if move_overlay:
		move_overlay.hide()
		move_overlay.queue_free()
		move_overlay = null
	var aiming_arrow := not window_projectile.is_empty()
	if imported_board == null or not tactics.visible or fight.done() or (
			fight.moved and not aiming_potion and not aiming_arrow and not show_slits):
		return
	var unit := fight.current()
	if not unit.get("controlled",false):
		return
	move_overlay = Node3D.new()
	imported_board.add_child(move_overlay)
	var tint := surface("#bfdd70" if aiming_potion else "#d7ad67" if aiming_arrow or show_slits else "#7db4a0")
	tint.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	tint.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	tint.albedo_color.a = .34
	var tiles: Array
	if aiming_arrow:
		tiles = fight.window_arrow_targets().map(func(target): return target.tile)
	elif show_slits:
		tiles = fight.arrow_slit_tiles()
	else:
		tiles = board_tiles.keys() if aiming_potion else fight.reachable_paths(unit).keys()
	for tile in tiles:
		if not floor_visible(tile):
			continue
		if aiming_arrow or show_slits or (aiming_potion and fight.can_throw_potion(tile)) or (not aiming_potion and tile != unit.position):
			add_box(move_overlay,floor_position(tile) + Vector3(0,.012,0),Vector3(.84,.014,.84),tint)

func refresh_battle_actions() -> void:
	if fight == null or not tactics.visible:
		return
	var popup := battle_actions.get_popup()
	popup.clear()
	available_locks.clear()
	available_doors.clear()
	available_windows.clear()
	var can_act := fight.can_use_items()
	aiming_potion = aiming_potion and can_act
	var unit := fight.current()
	var potions: int = unit.inventory.count(Skirmish.POTION)
	var loot := fight.loot_at(unit.position)
	if aiming_potion or not window_projectile.is_empty():
		popup.add_item("Cancel aiming",BattleAction.CANCEL)
	else:
		var passage := battle_passage()
		if not passage.is_empty():
			popup.add_item("Use " + str(passage.name).to_lower(),BattleAction.PASSAGE)
		if not fight.done() and not fight.moved and unit.get("controlled",false) and destination.selected > 0:
			popup.add_item("Move to selected tile",BattleAction.MOVE)
		if can_act:
			popup.add_item("Basic attack",BattleAction.BASIC)
			var skill := selected_skill()
			if not skill.is_empty() and target_picker.selected > 0 and (
					not fight.encounter_skill(skill) or not unit.encounter_used):
				popup.add_item("Use " + str(skill.get("name",skill.id)),BattleAction.SKILL)
			if destination.selected > 0 and not fight.skill_by_id(unit,"icelance").is_empty():
				var tile: Vector2i = destination.get_selected_metadata()
				if not fight.terrain.is_empty() and fight.terrain[tile.x][tile.y] == "shallow_water":
					popup.add_item("Freeze selected shallows",BattleAction.FREEZE)
		if can_act and potions > 0:
			popup.add_item("Throw healing potion (%s)" % potions,BattleAction.THROW)
		if can_act and not loot.is_empty():
			popup.add_item("Take " + str(loot.item).replace("-"," "),BattleAction.TAKE)
		for lock in fight.nearby_locks():
			var access := fight.lock_access(lock)
			var label: String = lock.get("name","Door")
			var verb := "Use key on " if access.get("key",false) else "Pick lock on "
			popup.add_item(verb + label,LOCK_ACTION_OFFSET + available_locks.size())
			popup.set_item_disabled(popup.item_count - 1,access.is_empty())
			available_locks.append(lock)
		for door in fight.adjacent_doors():
			if not door.get("locked",false) and door.get("closed") is bool:
				var label := str(door.get("name","Door")).to_lower()
				popup.add_item(("Open " if door.closed else "Close ") + label,DOOR_ACTION_OFFSET + available_doors.size())
				available_doors.append(door)
		for window in fight.adjacent_windows():
			var location := " (row %s, column %s)" % [window.row,window.col]
			popup.add_item(("Open shutters" if window.shuttered else "Close shutters") + location,
				WINDOW_ACTION_OFFSET + available_windows.size())
			available_windows.append(window)
		if not fight.arrow_slit_tiles().is_empty():
			popup.add_item("Arrow slit positions",BattleAction.SLITS)
		if not fight.window_arrow_targets().is_empty():
			var projectiles: Array = fight.catalog.windowProjectiles.keys()
			for index in projectiles.size():
				var spec: Dictionary = fight.catalog.windowProjectiles[projectiles[index]]
				popup.add_item("Shoot window · %s (%s%%)" % [spec.label,spec.shatterChance],PROJECTILE_ACTION_OFFSET + index)
		if not fight.done() and unit.get("controlled",false):
			popup.add_item("End turn",BattleAction.END)
	battle_actions.disabled = popup.item_count == 0

func battle_passage() -> Dictionary:
	if fight.done() or fight.moved or not fight.current().get("controlled",false):
		return {}
	var origin: Vector2i = fight.current().position
	var passage: Dictionary = fight.passages.get(origin,{})
	if passage.is_empty() or not fight.reachable_paths(fight.current()).has(passage.to):
		return {}
	return passage

func has_battle_action(id: int) -> bool:
	return battle_actions.get_popup().get_item_index(id) >= 0

func open_action_wheel() -> void:
	refresh_battle_actions()
	if battle_actions.disabled:
		return
	wheel_page = 0
	draw_action_wheel()
	action_wheel.popup_centered(Vector2i(440,400))

func draw_action_wheel() -> void:
	for child in wheel_slots.get_children():
		wheel_slots.remove_child(child)
		child.queue_free()
	var popup := battle_actions.get_popup()
	var indices: Array[int] = []
	for index in popup.item_count:
		if not popup.is_item_disabled(index):
			indices.append(index)
	var visible := indices.slice(wheel_page * 7,(wheel_page + 1) * 7)
	for slot in visible.size():
		var index: int = visible[slot]
		var id := popup.get_item_id(index)
		var button := Button.new()
		button.text = popup.get_item_text(index).replace(" · ","\n")
		button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		button.custom_minimum_size = Vector2(110,52)
		var angle := -PI * .5 + TAU * slot / visible.size()
		button.position = Vector2(220,200) + Vector2(cos(angle) * 145,sin(angle) * 140) - button.custom_minimum_size * .5
		button.pressed.connect(func():
			action_wheel.hide()
			use_battle_action(id))
		wheel_slots.add_child(button)
	var close := Button.new()
	close.text = "Close"
	close.position = Vector2(181,175)
	close.custom_minimum_size = Vector2(78,32)
	close.pressed.connect(action_wheel.hide)
	wheel_slots.add_child(close)
	if indices.size() > 7:
		var more := Button.new()
		more.text = "More actions"
		more.position = Vector2(171,212)
		more.custom_minimum_size = Vector2(98,32)
		more.pressed.connect(func():
			wheel_page = (wheel_page + 1) % ceili(indices.size() / 7.0)
			draw_action_wheel())
		wheel_slots.add_child(more)

func use_battle_action(id: int) -> void:
	if walking and walking.is_running():
		return
	if id >= PROJECTILE_ACTION_OFFSET:
		var projectiles: Array = fight.catalog.windowProjectiles.keys()
		var index := id - PROJECTILE_ACTION_OFFSET
		if index < projectiles.size() and not fight.window_arrow_targets().is_empty():
			window_projectile = projectiles[index]
			show_slits = false
			status.text = "Choose a highlighted window edge."
			refresh_battle_actions()
			refresh_move_overlay()
		return
	if id >= WINDOW_ACTION_OFFSET:
		var index := id - WINDOW_ACTION_OFFSET
		if index < available_windows.size():
			var window: Dictionary = available_windows[index]
			if fight.toggle_shutter(window):
				refresh_fight()
				status.text = "Shutters closed." if window.shuttered else "Shutters opened."
		return
	if id >= DOOR_ACTION_OFFSET:
		var index := id - DOOR_ACTION_OFFSET
		if index < available_doors.size():
			var door: Dictionary = available_doors[index]
			if fight.toggle_door(door):
				refresh_fight()
				status.text = "%s %s." % [door.get("name","Door"),"closed" if door.closed else "opened"]
		return
	if id >= LOCK_ACTION_OFFSET:
		var index := id - LOCK_ACTION_OFFSET
		if index < available_locks.size():
			var lock: Dictionary = available_locks[index]
			var roll := randi_range(1,20)
			var attempt := fight.try_lock(lock,roll)
			if not attempt.is_empty():
				var label: String = lock.get("name","Door")
				var detail := "with the matching key." if attempt.key else "(%s + %s vs DC %s)." % [roll,attempt.bonus,attempt.dc]
				finish_item_action("%s %s %s" % [label,"unlocked" if attempt.success else "stays locked",detail])
		return
	match id:
		BattleAction.THROW:
			aiming_potion = true
			show_slits = false
			status.text = "Click a highlighted tile within 3 squares. Click the active unit’s tile to heal there."
		BattleAction.TAKE:
			var item := fight.take_loot()
			if not item.is_empty():
				finish_item_action("Picked up " + item.replace("-"," ") + ".")
				return
		BattleAction.CANCEL:
			aiming_potion = false
			window_projectile = ""
			show_slits = false
			status.text = "Targeting cancelled."
		BattleAction.SLITS:
			show_slits = true
			status.text = "Gold tiles mark arrow slit firing positions. Move to one, then attack through the opening."
		BattleAction.BASIC:
			attack_basic()
		BattleAction.SKILL:
			use_selected_skill()
		BattleAction.FREEZE:
			freeze_selected()
		BattleAction.MOVE:
			move_fighter(destination.get_selected_metadata())
		BattleAction.PASSAGE:
			var passage := battle_passage()
			if not passage.is_empty():
				move_fighter(passage.to)
		BattleAction.END:
			finish_turn()
	refresh_battle_actions()
	refresh_move_overlay()

func commit_potion(tile: Vector2i) -> void:
	var restored := fight.throw_potion(tile)
	if restored < 0:
		status.text = "Choose a highlighted square in range and line of sight."
		return
	aiming_potion = false
	finish_item_action("Healing splash restored %s HP." % restored)

func finish_item_action(message: String) -> void:
	if fight.done():
		status.text = message
		refresh_fight()
		return
	finish_turn()
	status.text = message + (" " + status.text if not status.text.is_empty() else "")

func start_district_fight() -> void:
	if walking and walking.is_running():
		return
	var trigger := district_anchor("disturbance")
	var nearby: bool = district_checkpoint.party.any(func(cell):
		var tile := DistrictEncounter.point(cell)
		return fight.distance(trigger,tile) <= 1 and fight.areas.get(trigger) == fight.areas.get(tile))
	if not nearby:
		status.text = "Travel to the market disturbance first."
		return
	var scenario := DistrictEncounter.prepare(district_source,district_checkpoint)
	if scenario.has("error"):
		status.text = scenario.error
		return
	mount_imported_fight(scenario,district_source,district_checkpoint,district_return_path)

func advance_district_quest() -> void:
	if walking and walking.is_running():
		return
	var node := district_node(district_checkpoint.node)
	if node.is_empty():
		return
	if node.kind == "objective":
		status.text = node.text
		return
	var target := district_anchor(node.get("anchor",""))
	if not district_near(target,true):
		status.text = "Travel to %s first." % district_source.district.anchors.get(node.anchor,{}).get("name","the next quest location")
		return
	if not DistrictEncounter.window_open(node,int(district_checkpoint.minute)):
		status.text = "Return between %02d:%02d and %02d:%02d." % [
			int(node.start / 60.0),int(node.start) % 60,int(node.end / 60.0),int(node.end) % 60]
		return
	var text: String = node.get("text"," ".join(node.get("cues",[])))
	for npc in district_source.district.npcs:
		if npc.id == node.get("npc") and DistrictEncounter.npc_stop(npc,district_checkpoint,district_checkpoint.minute) != node.anchor:
			text = node.get("fallback",text)
	var choices: Array = node.get("choices",[])
	var next: String = node.get("next","")
	if not choices.is_empty():
		next = choices[maxi(0,district_choices.selected)].next
	if not district_node(next).is_empty():
		district_checkpoint.node = next
		advance_district_time(0)
	log_district_event(text)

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
	var loot_mat := surface("#e3c179")
	var wood := surface("#816040")
	for item in fight.loot:
		if not item.taken:
			var marker := Node3D.new()
			board_layer(item.position).add_child(marker)
			marker.position = floor_position(item.position)
			loot_markers[item.id] = marker
			if item.chest:
				add_box(marker,Vector3(0,.14,0),Vector3(.52,.28,.34),wood)
				add_box(marker,Vector3(0,.30,0),Vector3(.55,.08,.36),wood)
				var clasp := add_box(marker,Vector3(0,.23,.18),Vector3(.11,.13,.025),loot_mat)
				clasp.name = "Lock"
				clasp.visible = item.locked
			else:
				add_box(marker,Vector3(0,.12,0),Vector3(.18,.24,.18),loot_mat)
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
			var layer := board_layer(point)
			board_tiles[point] = add_box(layer,center - Vector3(0,.07,0),Vector3(.99,.14,.99),mat)
			if fight.passages.has(point):
				add_box(layer,center + Vector3(0,.04,0),Vector3(.52,.08,.52),passage_mat)
	for feature in fight.features:
		var root := Node3D.new()
		board_layer(Vector2i(feature.row,feature.col)).add_child(root)
		board_features[feature.id] = root
		var shift: Vector2i = Skirmish.STEPS[feature.direction]
		root.position = floor_position(Vector2i(feature.row,feature.col)) + Vector3(shift.y * .5,0,shift.x * .5)
		root.rotation.y = PI * .5 if shift.y != 0 else 0.0
		if feature.kind == "window":
			var width := .22 if feature.get("opening","") == "arrow-slit" else (
				.74 if feature.get("opening","") == "noble" else .60)
			add_box(root,Vector3(0,.15,0),Vector3(1,.30,.12),stone)
			add_box(root,Vector3(0,.78,0),Vector3(1,.14,.12),stone)
			var jamb := (1.0 - width) * .5
			for side in [-1,1]:
				add_box(root,Vector3(side * (.5 - jamb * .5),.42,0),Vector3(jamb,.84,.12),stone)
			if feature.get("shuttered") is bool:
				var shutter := add_box(root,Vector3(0,.51,0),Vector3(width,.41,.07),wood)
				shutter.name = "Shutter"
				shutter.visible = feature.shuttered
		elif feature.kind == "door":
			for side in [-.40,.40]:
				add_box(root,Vector3(side,.42,0),Vector3(.20,.84,.12),stone)
			if feature.kind == "door":
				add_box(root,Vector3(0,.80,0),Vector3(.61,.08,.13),stone)
				var barrier := add_box(root,Vector3(0,.38,0),Vector3(.58,.76,.075),wood)
				barrier.name = "DoorBarrier"
				add_box(barrier,Vector3(.21,0,.055),Vector3(.07,.07,.04),loot_mat)
				var leaf := Node3D.new()
				leaf.name = "OpenLeaf"
				root.add_child(leaf)
				leaf.position.x = -.29
				leaf.rotation.y = -PI * .47
				add_box(leaf,Vector3(.29,.38,0),Vector3(.58,.76,.075),wood)
				update_door_visual(feature)
		elif feature.kind == "fence":
			add_box(root,Vector3(0,.25,0),Vector3(1,.50,.12),stone)
		else:
			add_box(root,Vector3(0,.42,0),Vector3(1,.84,.12),stone)
		root.visible = feature.hp > 0

func board_layer(tile: Vector2i) -> Node3D:
	var level := fight.stage_position(tile).y
	if not board_layers.has(level):
		var layer := Node3D.new()
		imported_board.add_child(layer)
		board_layers[level] = layer
	return board_layers[level]

func floor_visible(tile: Vector2i) -> bool:
	return floor_ceiling == null or fight.stage_position(tile).y <= int(floor_ceiling)

func setup_floor_view() -> void:
	floor_view.clear()
	floor_view.add_item("All floors")
	floor_view.set_item_metadata(0,null)
	var layers := board_layers.keys()
	layers.sort()
	for index in range(layers.size() - 1):
		var level: int = layers[index]
		var label := "Ground and below" if level == 0 and layers[0] < 0 else (
			"Ground floor only" if level == 0 else "Through level %s" % level)
		floor_view.add_item(label)
		floor_view.set_item_metadata(floor_view.item_count - 1,level)
	floor_view.visible = layers.size() > 1

func set_floor_view(ceiling: Variant) -> void:
	floor_ceiling = ceiling
	if ceiling == null:
		floor_view.select(0)
	for level in board_layers:
		board_layers[level].visible = ceiling == null or level <= int(ceiling)
	refresh_combatant_visibility()
	refresh_move_overlay()

func refresh_combatant_visibility() -> void:
	var active := fight.current()
	var uses_actor: bool = active.get("controlled",false) and active.hp > 0
	actor.visible = uses_actor and floor_visible(active.position)
	for unit in fight.roster + fight.civilians:
		var marker: MeshInstance3D = unit_markers[unit.id]
		marker.visible = unit.hp > 0 and not unit.get("sheltered",false) and (
			unit.id != active.id or not uses_actor) and floor_visible(unit.position)

func update_door_visual(feature: Dictionary) -> void:
	if feature.kind != "door" or not board_features.has(feature.id):
		return
	var root: Node3D = board_features[feature.id]
	root.get_node("DoorBarrier").visible = fight.door_closed(feature)
	root.get_node("OpenLeaf").visible = not fight.door_closed(feature)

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
	if not fight.civilians.is_empty():
		turn_status.text += "\nCivilians · %s safe · %s lost · Penalty %s party / %s enemy" % [
			fight.civilians.filter(func(unit): return unit.sheltered).size(),
			fight.civilians.filter(func(unit): return unit.hp <= 0).size(),
			fight.civilian_losses[1],fight.civilian_losses[2]]
		var waiting := fight.civilians.filter(func(unit): return unit.escort and not unit.sheltered and unit.hp > 0)
		if not waiting.is_empty():
			turn_status.text += "\nEscort needed · " + str(waiting[0].name)
	var traveler_visible: bool = active.get("controlled",false) and active.hp > 0
	if traveler_visible:
		actor.position = world_cell(active.position)
	refresh_combatant_visibility()
	for unit in fight.roster + fight.civilians:
		var marker: MeshInstance3D = unit_markers[unit.id]
		marker.position = world_cell(unit.position)
	skill_picker.disabled = fight.done() or not active.get("controlled",false)
	refresh_target_picker()
	refresh_party_cards()
	if camera.subject != null and not focused_combatant.is_empty():
		var focused := fight.unit_by_id(focused_combatant)
		if not focused.is_empty() and focused.hp > 0:
			camera.follow(combatant_model(focused))
	refresh_move_overlay()
	if fight.done() and not district_save_path.is_empty():
		var message := "The disturbance is over." if fight.victorious() else "The party retreats."
		message += " Bellmarch remembers the outcome."
		if save_district_outcome(message):
			return_to_district.call_deferred(message)
	district_retreat.visible = not district_save_path.is_empty()
	district_retreat.text = "Save district outcome" if fight.done() else "Retreat to district checkpoint"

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
		refresh_battle_actions()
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
	refresh_battle_actions()

func refresh_terrain() -> void:
	for item in fight.loot:
		if loot_markers.has(item.id):
			loot_markers[item.id].visible = not item.taken
			var clasp: Node = loot_markers[item.id].get_node_or_null("Lock")
			if clasp:
				clasp.visible = item.locked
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
			update_door_visual(feature)
			var shutter: Node3D = board_features[feature.id].get_node_or_null("Shutter")
			if shutter:
				shutter.visible = feature.get("shuttered",false)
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
		if imported_board == null:
			add_child(marker)
		else:
			board_layer(tile).add_child(marker)
		marker.position = floor_position(tile) + Vector3(0,.075,0)
		fire_markers[tile] = marker

func move_fighter(tile: Vector2i) -> void:
	if walking and walking.is_running():
		return
	var steps := fight.move(tile)
	if steps.is_empty():
		status.text = "No legal move to that tile this turn."
		return
	show_slits = false
	if not floor_visible(fight.current().position):
		set_floor_view(null)
	walking = create_tween()
	animate_traveler("walk")
	for step in steps:
		queue_step(world_cell(step),.20)
	walking.tween_callback(func(): animate_traveler("idle"))
	walking.tween_callback(refresh_combatant_visibility)
	status.text = "%s moves %s tiles." % [fight.current().name,steps.size()]
	refresh_terrain()
	refresh_battle_actions()
	refresh_move_overlay()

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
	aiming_potion = false
	window_projectile = ""
	show_slits = false
	status.text = fight.end_turn()
	if fight.done() and not fight.victorious():
		status.text += " Defeat."
	elif fight.done() and fight.victorious():
		status.text += " Victory."
	refresh_fight()

func relight() -> void:
	sky.background_color = Color("#293341") if dusk else Color("#84979b")
	sky.ambient_light_color = Color("#8398b2") if dusk else Color("#e9e2ca")
	sky.ambient_light_energy = .45 if dusk else .85
	sun.light_energy = .55 if dusk else 1.6
	lamp.light_energy = 2.4 if dusk else .12
