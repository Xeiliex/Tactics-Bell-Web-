extends Camera3D

const MIN_PITCH := .28
const MAX_PITCH := 1.32
const MIN_DISTANCE := 2.8

var board_center := Vector3.ZERO
var board_extent := 8.0
var default_distance := 10.4
var target := Vector3.ZERO
var orbit := .67
var pitch := .66
var distance := 10.4
var subject: Node3D

func configure(center: Vector3, extent: float, framing: float) -> void:
	board_center = center
	board_extent = extent
	default_distance = framing
	reset_view()

func reset_view() -> void:
	subject = null
	target = board_center
	orbit = .67
	pitch = .66
	distance = default_distance
	update_pose()

func follow(unit: Node3D) -> void:
	subject = unit

func focus(unit: Node3D) -> void:
	follow(unit)
	target = unit.global_position
	update_pose()

func _process(delta: float) -> void:
	if is_instance_valid(subject):
		target = target.lerp(subject.global_position,1.0 - exp(-8.0 * delta))
		update_pose()

func orbit_by(relative: Vector2) -> void:
	orbit = wrapf(orbit - relative.x * .009,-PI,PI)
	pitch = clampf(pitch + relative.y * .009,MIN_PITCH,MAX_PITCH)
	update_pose()

func zoom_by(factor: float) -> void:
	distance = clampf(distance * factor,MIN_DISTANCE,maxf(16.0,board_extent * 2.8))
	update_pose()

func pan_by(relative: Vector2) -> void:
	subject = null
	var right := global_transform.basis.x
	var forward := Vector3(-sin(orbit),0,-cos(orbit))
	target += (-right * relative.x + forward * relative.y) * distance * .0016
	var limit := board_extent * .55
	target.x = clampf(target.x,board_center.x - limit,board_center.x + limit)
	target.z = clampf(target.z,board_center.z - limit,board_center.z + limit)
	update_pose()

func update_pose() -> void:
	var height := sin(pitch) * distance
	var horizontal := cos(pitch) * distance
	global_position = target + Vector3(sin(orbit) * horizontal,height,cos(orbit) * horizontal)
	look_at(target)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			zoom_by(.88)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			zoom_by(1.0 / .88)
		else:
			return
	elif event is InputEventMouseMotion:
		if event.button_mask & MOUSE_BUTTON_MASK_MIDDLE or (event.shift_pressed and event.button_mask & MOUSE_BUTTON_MASK_RIGHT):
			pan_by(event.relative)
		elif event.button_mask & MOUSE_BUTTON_MASK_RIGHT:
			orbit_by(event.relative)
		else:
			return
	elif event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_R:
		reset_view()
	else:
		return
	get_viewport().set_input_as_handled()
