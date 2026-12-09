extends SubViewport

const MODEL = preload("res://traveler.glb")
const COLORS := {
	"Class colors":"","Slate":"#a9b8ce","Ember":"#db9278","Fern":"#8db290","Violet":"#b6a0d0"
}
const CLASS_COLORS := {"warrior":"#c88e80","mage":"#a39bcc","archer":"#90ba92","healer":"#dcc894"}

static func color_for(profile: Dictionary) -> Color:
	var choice: String = COLORS.get(profile.get("portrait_palette","Class colors"),"")
	return Color(choice if not choice.is_empty() else CLASS_COLORS.get(profile.get("classId",""),"#bac5ca"))

func render_profile(profile: Dictionary) -> void:
	for child in get_children():
		remove_child(child)
		child.queue_free()
	size = Vector2i(192,192)
	own_world_3d = true
	var backdrop := WorldEnvironment.new()
	backdrop.environment = Environment.new()
	backdrop.environment.background_mode = Environment.BG_COLOR
	backdrop.environment.background_color = Color("#263b44")
	backdrop.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	backdrop.environment.ambient_light_color = Color("#d8e6f0")
	backdrop.environment.ambient_light_energy = .7
	add_child(backdrop)
	var model: Node3D = MODEL.instantiate()
	model.rotation.y = -.16
	add_child(model)
	for animator in model.find_children("*","AnimationPlayer",true,false):
		if animator.has_animation("idle"):
			animator.play("idle")
			animator.advance(0)
			animator.pause()
	var bounds := AABB()
	var first := true
	var draw_materials := DisplayServer.get_name() != "headless"
	for child in model.find_children("*","MeshInstance3D",true,false):
		var mesh: MeshInstance3D = child
		var box := mesh.global_transform * mesh.get_aabb()
		bounds = box if first else bounds.merge(box)
		first = false
		if not draw_materials:
			continue
		for index in mesh.mesh.get_surface_count():
			var material := mesh.get_active_material(index) as StandardMaterial3D
			if material and "ranger" in material.resource_name.to_lower():
				var tinted := material.duplicate() as StandardMaterial3D
				tinted.albedo_color *= color_for(profile)
				mesh.set_surface_override_material(index,tinted)
	var height := maxf(bounds.size.y,1.0)
	var head := bounds.position + Vector3(bounds.size.x * .5,height * .78,bounds.size.z * .5)
	var camera := Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = height * .52
	add_child(camera)
	camera.position = head + Vector3(.10 * height,.06 * height,height * 2.0)
	camera.look_at(head)
	camera.current = true
	var light := DirectionalLight3D.new()
	light.rotation_degrees = Vector3(-28,-22,0)
	light.light_energy = 1.2
	add_child(light)
	render_target_update_mode = SubViewport.UPDATE_ONCE
