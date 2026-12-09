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
		play_stage("res://market-patrol.json")
		assert(not menu.visible and battle.tactics.visible and not battle.rehearsal.visible)
		var active := battle.fight.current()
		var legal := battle.fight.reachable_paths(active).keys()
		legal.erase(active.position)
		assert(not legal.is_empty())
		var combat_tile: Vector2i = legal[0]
		var combat_click := battle.camera.unproject_position(battle.floor_position(combat_tile) + Vector3(0,.01,0))
		assert(battle.click_board(combat_click) and battle.fight.current().position == combat_tile)
		show_title()
		play_story({"profile":{"name":"Ari","classId":"mage","race":"human"}})
		assert(battle.district_panel.visible and battle.district_checkpoint.profile.name == "Ari")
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
		assert(battle.click_board(companion_click) and battle.district_party_picker.selected == 2)
		var from := battle.picked_tile(companion_click)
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
		battle.advance_district_time(600)
		assert(battle.district_trade_button.disabled)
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
		notice.text = "An enchanted bell has brought you to Bellmarch.")
	action(controls,"Explore Bellmarch",func(): play_stage(DISTRICT))
	action(controls,"Quick Battle",func(): play_stage("res://market-patrol.json"))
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
	var profile := {"name":name,"classId":class_field.get_selected_metadata(),"race":race_field.get_selected_metadata()}
	play_story({"profile":profile})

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
