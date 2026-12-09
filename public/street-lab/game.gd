extends Node

const Battlefield = preload("res://street.gd")
const WORLD = preload("res://street.tscn")
const BANNER = "res://title-town.jpg"
const DISTRICT = "res://bellmarch.json"
const STORY_SAVE = "user://tactics-bell-story.json"

var menu: CanvasLayer
var controls: VBoxContainer
var setup: VBoxContainer
var battle: Battlefield
var name_field: LineEdit
var class_field: OptionButton
var race_field: OptionButton
var palette_field: OptionButton
var portrait_preview: TextureRect
var portrait_view: SubViewport
var open_stage: FileDialog
var notice: Label

func _ready() -> void:
	var args := OS.get_cmdline_user_args()
	if "--smoke-test" in args or "--street-lab" in args:
		add_child(WORLD.instantiate())
		return
	build_menu()
	show_title()
	if "--game-smoke-test" in args:
		assert(menu.visible and not is_instance_valid(battle))
		palette_field.select(2)
		refresh_portrait()
		assert(creator_profile().portrait_palette == "Ember" and portrait_preview.texture is ViewportTexture)
		play_stage("res://market-patrol.json")
		assert(not menu.visible and battle.tactics.visible and not battle.rehearsal.visible)
		assert(battle.has_battle_action(Battlefield.BattleAction.END))
		assert(battle.party_cards.get_child_count() > 1)
		var first_card: Button = battle.party_cards.get_child(0)
		first_card.pressed.emit()
		var focused := battle.fight.unit_by_id(battle.focused_combatant)
		assert(not focused.is_empty() and battle.camera.subject == battle.combatant_model(focused))
		var active := battle.fight.current()
		var legal := battle.fight.reachable_paths(active).keys()
		legal.erase(active.position)
		assert(not legal.is_empty())
		var combat_tile: Vector2i = legal[0]
		var combat_click := battle.camera.unproject_position(battle.floor_position(combat_tile) + Vector3(0,.01,0))
		assert(battle.click_board(combat_click) and battle.fight.current().position == combat_tile)
		show_title()
		play_stage("res://royal-keep.json")
		assert(battle.has_battle_action(Battlefield.LOCK_ACTION_OFFSET))
		assert(battle.loot_markers["keep-supply-chest"].get_node("Lock").visible)
		show_title()
		play_stage("res://cottage.json")
		var cottage := battle.fight
		assert(battle.active_stage.floors.size() == 20 and battle.has_battle_action(Battlefield.DOOR_ACTION_OFFSET))
		assert(cottage.ranged_cover(Vector2i(3,5),Vector2i(4,5)) == -1)
		battle.use_battle_action(Battlefield.DOOR_ACTION_OFFSET)
		assert(cottage.route(Vector2i(3,5),Vector2i(4,5),Vector2i(-1,-1)).size() == 1)
		assert(cottage.ranged_cover(Vector2i(7,6),Vector2i(8,6)) == 2)
		assert(not cottage.open_edge(Vector2i(7,5),Vector2i(8,5)))
		var rear: Dictionary = cottage.features.filter(func(edge): return edge.get("name","") == "Rear door")[0]
		cottage.current().position = Vector2i(7,5)
		assert(cottage.toggle_door(rear) and cottage.open_edge(Vector2i(7,5),Vector2i(8,5)))
		show_title()
		play_stage("res://seeded-town.json")
		assert(battle.active_stage.floors.filter(func(floor): return str(floor.get("buildingId","")).begins_with("house-")).size() == 20)
		var layout := battle.active_stage.duplicate(true)
		layout.roster = []
		var generated := Battlefield.Skirmish.new(layout)
		var from_spawn: Vector2i = generated.cell(battle.active_stage.player)
		var to_spawn: Vector2i = generated.cell(battle.active_stage.enemy)
		assert(not generated.route(from_spawn,to_spawn,Vector2i(-1,-1)).is_empty())
		show_title()
		play_stage("res://seeded-town-upper.json")
		var stacked := battle.fight
		var foot: Vector2i
		for tile in stacked.passages:
			if stacked.stage_position(tile).y == 0:
				foot = tile
				break
		var landing: Vector2i = stacked.passages[foot].to
		assert(stacked.stage_position(landing).y == 1 and is_equal_approx(stacked.world_position(landing).y,1.0))
		assert(stacked.ranged_cover(foot,landing) == -1)
		assert(battle.floor_view.visible and battle.floor_view.item_count == 2)
		battle.set_floor_view(0)
		assert(not battle.board_tiles[landing].is_visible_in_tree())
		var xy := stacked.stage_position(landing)
		var below: Vector2i = stacked.tile_at_position(xy.x,xy.z,0)
		battle.camera.focus(battle.board_tiles[below])
		var floor_click := battle.camera.unproject_position(battle.floor_position(below) + Vector3(0,.01,0))
		assert(battle.picked_tile(floor_click) == below)
		stacked.current().position = foot
		battle.refresh_fight()
		assert(battle.has_battle_action(Battlefield.BattleAction.PASSAGE))
		battle.use_battle_action(Battlefield.BattleAction.PASSAGE)
		battle.walking.custom_step(10)
		assert(stacked.current().position == landing)
		assert(battle.floor_ceiling == null and battle.board_tiles[landing].is_visible_in_tree())
		stacked.moved = false
		battle.refresh_fight()
		battle.use_battle_action(Battlefield.BattleAction.PASSAGE)
		battle.walking.custom_step(10)
		assert(stacked.current().position == foot)
		print("Generated cottage: upper floor height, stair menu, both routes, and separate sight lines passed")
		show_title()
		play_stage("res://window-drill.json")
		var windows := battle.fight
		assert(windows.ranged_cover(Vector2i(8,6),Vector2i(7,6)) == 2)
		assert(windows.ranged_cover(Vector2i(8,7),Vector2i(7,7)) == 4)
		assert(windows.ranged_cover(Vector2i(8,4),Vector2i(7,4)) == -1)
		assert(battle.has_battle_action(Battlefield.WINDOW_ACTION_OFFSET))
		battle.draw_action_wheel()
		assert(battle.wheel_slots.get_child_count() > 2)
		for projectile in ["standard","heavy"]:
			var archery := Battlefield.Skirmish.new(battle.active_stage)
			var targets := archery.window_arrow_targets()
			assert(not targets.is_empty())
			var target: Dictionary = targets[0]
			target.window.shuttered = true
			var result := archery.fire_window_arrow(target.tile,projectile,50)
			assert(not result.is_empty() and not target.window.shuttered)
			assert(target.window.hp == (0 if projectile == "heavy" else 1))
			archery.current().position = Vector2i(7,7)
			assert(Vector2i(7,7) in archery.arrow_slit_tiles())
		var window: Dictionary = windows.adjacent_windows()[0]
		battle.use_battle_action(Battlefield.WINDOW_ACTION_OFFSET)
		assert(window.shuttered and battle.board_features[window.id].get_node("Shutter").visible)
		assert(windows.ranged_cover(Vector2i(8,6),Vector2i(7,6)) == -1)
		assert(not windows.open_edge(Vector2i(8,6),Vector2i(7,6)))
		var recipient := windows.target_unit()
		recipient.hp -= 6
		windows.current().inventory = ["healing-potion","healing-potion"]
		assert(windows.throw_potion(Vector2i(8,6)) == 0)
		windows.acted = false
		assert(windows.toggle_shutter(window))
		assert(windows.throw_potion(Vector2i(8,6)) == 6)
		windows.acted = false
		assert(windows.toggle_shutter(window))
		windows.damage_features(Vector2i(7,6),1,1)
		assert(windows.open_edge(Vector2i(8,6),Vector2i(7,6)))
		assert(windows.ranged_cover(Vector2i(8,6),Vector2i(7,6)) == 0)
		print("Window Drill: shutter action, slit cover and breaches passed")
		show_title()
		play_story({"profile":{"name":"Ari","classId":"mage","race":"human","portrait_palette":"Ember"}})
		assert(battle.district_panel.visible and battle.district_checkpoint.profile.name == "Ari")
		var protagonist_card: Button = battle.party_cards.get_child(1)
		assert(protagonist_card.icon is ViewportTexture and battle.portrait_cache.has(Battlefield.CharacterPortrait.color_for(battle.district_checkpoint.profile).to_html()))
		var origin := battle.district_leader()
		var town_tile := origin + Vector2i(0,1)
		var town_click := battle.camera.unproject_position(battle.floor_position(town_tile) + Vector3(0,.01,0))
		assert(battle.click_board(town_click) and battle.walking != null)
		battle.walking.custom_step(30)
		assert(battle.district_leader() == town_tile)
		var events: Array = battle.district_checkpoint.events
		assert(events.size() == 2 and events[0].begins_with("Day 1 · 09:00 · Traveling"))
		assert(events[1].contains("Arrived") and battle.district_log.text.contains(events[1]))
		var restored: Dictionary = JSON.parse_string(JSON.stringify(battle.district_checkpoint))
		battle.open_district(battle.district_source,restored,"")
		assert(battle.district_log.text.contains(events[0]))
		var previous: Array = battle.district_checkpoint.party.duplicate(true)
		var companion := battle.district_party_models[1]
		var companion_click := battle.camera.unproject_position(companion.position - Vector3(0,.34,0))
		assert(battle.click_board(companion_click) and battle.district_selection == 2)
		assert(battle.camera.subject == companion)
		var from := Battlefield.DistrictEncounter.point(previous[1])
		var whole_party_card: Button = battle.party_cards.get_child(0)
		whole_party_card.pressed.emit()
		assert(battle.district_selection == 0)
		var companion_card: Button = battle.party_cards.get_child(2)
		companion_card.pressed.emit()
		assert(battle.district_selection == 2 and battle.camera.subject == companion)
		var occupied: Array = previous.map(Battlefield.DistrictEncounter.point)
		occupied.remove_at(1)
		for offset in Battlefield.Skirmish.STEPS:
			var next: Vector2i = from + offset
			if not battle.fight.route(from,next,Vector2i(-1,-1),false,occupied).is_empty():
				battle.move_in_district(next,"split destination")
				battle.walking.custom_step(30)
				assert(battle.district_checkpoint.party[1] == [next.x,next.y])
				break
		var current: Array = battle.district_checkpoint.party.map(Battlefield.DistrictEncounter.point)
		assert(current[1] != from)
		assert(current[0] == occupied[0] and current[2] == occupied[1])
		var market := battle.district_anchor("market")
		battle.district_checkpoint.party[0] = [market.x,market.y]
		battle.open_district(battle.district_source,battle.district_checkpoint,"")
		var luna_click := battle.camera.unproject_position(battle.floor_position(market) + Vector3(0,.01,0))
		assert(battle.click_board(luna_click) and battle.district_checkpoint.node == "archive-record")
		assert(not battle.district_trade_button.disabled)
		battle.open_luna_shop()
		assert(battle.district_shop.visible)
		var buy_potion: Button = battle.district_shop_controls.get_child(1)
		buy_potion.pressed.emit()
		assert(battle.district_checkpoint.gold == 9 and battle.district_checkpoint.supplyStock["healing-potion"] == 4)
		battle.move_supply(0,"healing-potion",true)
		battle.move_supply(1,"healing-potion",false)
		var shop_save: Dictionary = JSON.parse_string(JSON.stringify(battle.district_checkpoint))
		battle.open_district(battle.district_source,shop_save,"")
		assert(battle.district_checkpoint.inventories[1].has("healing-potion"))
		assert(battle.district_checkpoint.stash.is_empty() and battle.district_checkpoint.gold == 9)
		var encounter_save := shop_save.duplicate(true)
		encounter_save.party = [[29,12],[30,12],[29,11]]
		var encounter := Battlefield.DistrictEncounter.prepare(battle.district_source,encounter_save)
		assert(not encounter.has("error"))
		var encounter_fight := Battlefield.Skirmish.new(encounter)
		var buyer := encounter_fight.unit_by_id("district-party-1")
		encounter_fight.turn_index = encounter_fight.initiative.find(buyer)
		buyer.hp -= 6
		assert(encounter_fight.throw_potion(buyer.position) == 6)
		var outcome := Battlefield.DistrictEncounter.merge(encounter_save,encounter_fight,encounter)
		assert(outcome.inventories[1].is_empty() and outcome.supplyStock["healing-potion"] == 4 and outcome.gold == 9)
		battle.advance_district_time(600)
		assert(battle.district_trade_button.disabled)
		var exploration := battle.district_checkpoint.duplicate(true)
		exploration.party[0] = [31,16]
		battle.open_district(battle.district_source,exploration,"")
		assert(battle.district_opening_menu.visible and not battle.fight.open_edge(Vector2i(31,16),Vector2i(32,16)))
		var door_index := battle.district_openings.find_custom(func(feature): return feature.kind == "door")
		battle.use_district_opening(door_index)
		assert(battle.fight.open_edge(Vector2i(31,16),Vector2i(32,16)))
		battle.open_district(battle.district_source,battle.district_checkpoint,"")
		assert(battle.fight.open_edge(Vector2i(31,16),Vector2i(32,16)))
		print("Tactics Bell: title, quick battle, and Story Mode entry passed with whole and split party travel")
		print("Luna: click dialogue, shop hours, purchase, stash transfer, and restored stock passed")

func build_menu() -> void:
	menu = CanvasLayer.new()
	menu.layer = 3
	add_child(menu)
	var background := ColorRect.new()
	background.color = Color("#101a1d")
	background.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	menu.add_child(background)
	if ResourceLoader.exists(BANNER):
		var art := TextureRect.new()
		art.texture = load(BANNER)
		art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
		art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		background.add_child(art)
	var shade := ColorRect.new()
	shade.color = Color(0.03,0.08,0.09,.66)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	background.add_child(shade)
	var scroll := ScrollContainer.new()
	scroll.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	background.add_child(scroll)
	var margin := MarginContainer.new()
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	margin.add_theme_constant_override("margin_left",48)
	margin.add_theme_constant_override("margin_top",44)
	margin.add_theme_constant_override("margin_right",48)
	margin.add_theme_constant_override("margin_bottom",34)
	scroll.add_child(margin)
	var stack := VBoxContainer.new()
	stack.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	stack.custom_minimum_size.x = 290
	stack.add_theme_constant_override("separation",10)
	margin.add_child(stack)
	var title := Label.new()
	title.text = "Tactics Bell"
	title.add_theme_font_size_override("font_size",58)
	title.add_theme_color_override("font_color",Color("#f7dca5"))
	stack.add_child(title)
	controls = VBoxContainer.new()
	controls.add_theme_constant_override("separation",7)
	stack.add_child(controls)
	setup = VBoxContainer.new()
	setup.add_theme_constant_override("separation",7)
	stack.add_child(setup)
	notice = Label.new()
	notice.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	stack.add_child(notice)
	open_stage = FileDialog.new()
	open_stage.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	open_stage.access = FileDialog.ACCESS_FILESYSTEM
	open_stage.add_filter("*.json","Stage Editor JSON")
	open_stage.file_selected.connect(play_stage)
	add_child(open_stage)
	build_character_creator()

func action(parent: Container,text: String,callback: Callable) -> void:
	var button := Button.new()
	button.text = text
	button.custom_minimum_size.y = 36
	button.pressed.connect(callback)
	parent.add_child(button)

func show_title() -> void:
	if is_instance_valid(battle):
		battle.queue_free()
		battle = null
	menu.show()
	setup.hide()
	controls.show()
	notice.text = ""
	for child in controls.get_children():
		controls.remove_child(child)
		child.queue_free()
	if FileAccess.file_exists(STORY_SAVE):
		action(controls,"Resume Journey",resume_story)
	action(controls,"Story Mode",func():
		controls.hide()
		setup.show()
		refresh_portrait()
		notice.text = "An enchanted bell has brought you to Bellmarch.")
	action(controls,"Explore Bellmarch",func(): play_stage(DISTRICT))
	action(controls,"Quick Battle",func(): play_stage("res://market-patrol.json"))
	action(controls,"Royal Keep Battle",func(): play_stage("res://royal-keep.json"))
	action(controls,"Two-room Cottage",func(): play_stage("res://cottage.json"))
	action(controls,"Seeded Town · 24",func(): play_stage("res://seeded-town.json"))
	action(controls,"Seeded Town · Upper Floor",func(): play_stage("res://seeded-town-upper.json"))
	action(controls,"Window Drill",func(): play_stage("res://window-drill.json"))
	action(controls,"Play a Stage Editor export",func(): open_stage.popup_centered_ratio(.72))

func build_character_creator() -> void:
	var heading := Label.new()
	heading.text = "Create your character"
	heading.add_theme_font_size_override("font_size",23)
	setup.add_child(heading)
	name_field = LineEdit.new()
	name_field.placeholder_text = "Character name"
	name_field.max_length = 32
	setup.add_child(name_field)
	var catalog: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://roster-catalog.json"))
	class_field = options("Class",catalog.classes)
	race_field = options("Ancestry",catalog.races)
	palette_field = options("Portrait colors",Battlefield.CharacterPortrait.COLORS)
	portrait_preview = TextureRect.new()
	portrait_preview.custom_minimum_size = Vector2(144,144)
	portrait_preview.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	portrait_preview.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	setup.add_child(portrait_preview)
	portrait_view = Battlefield.CharacterPortrait.new()
	add_child(portrait_view)
	portrait_preview.texture = portrait_view.get_texture()
	class_field.item_selected.connect(func(_index): refresh_portrait())
	palette_field.item_selected.connect(func(_index): refresh_portrait())
	refresh_portrait()
	action(setup,"Begin Journey",begin_story)
	action(setup,"Back",show_title)

func options(heading: String,items: Dictionary) -> OptionButton:
	var label := Label.new()
	label.text = heading
	setup.add_child(label)
	var field := OptionButton.new()
	for id in items:
		field.add_item(str(id).capitalize())
		field.set_item_metadata(field.item_count - 1,id)
	setup.add_child(field)
	return field

func begin_story() -> void:
	var name := name_field.text.strip_edges()
	if name.is_empty():
		notice.text = "Enter your character’s name."
		return
	if FileAccess.file_exists(STORY_SAVE):
		notice.text = "Resume your existing story from the title screen."
		return
	play_story({"profile":creator_profile()})

func creator_profile() -> Dictionary:
	return {"name":name_field.text.strip_edges(),"classId":class_field.get_selected_metadata(),
		"race":race_field.get_selected_metadata(),"portrait_palette":palette_field.get_selected_metadata()}

func refresh_portrait() -> void:
	portrait_view.render_profile(creator_profile())

func resume_story() -> void:
	var saved: Variant = JSON.parse_string(FileAccess.get_file_as_string(STORY_SAVE))
	if not saved is Dictionary:
		notice.text = "The saved journey couldn’t be opened."
		return
	play_story(saved)

func play_story(saved: Dictionary) -> void:
	var source: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(DISTRICT))
	mount_world().open_district(source,saved,STORY_SAVE)

func play_stage(path: String) -> void:
	mount_world().import_stage(path)

func mount_world() -> Battlefield:
	battle = WORLD.instantiate()
	battle.game_mode = true
	battle.leave_game.connect(show_title)
	add_child(battle)
	menu.hide()
	return battle
