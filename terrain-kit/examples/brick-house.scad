use <../KitAssets.scad>
use <../lib/bricks.scad>

/* [Output] */
part = "house"; // [house,full-brick,half-brick,window-lintel,door-lintel]

/* [Size and fit in mm] */
tile_pitch = 50;
course_height = 5;
brick_depth = 6.5;
horizontal_joint = 0.18;
peg_diameter = 1.8;
peg_height = 0.95;
socket_clearance = 0.20;

// Each bay is five full bricks or ten half-bricks.
half_pitch = tile_pitch / 10;
wall_height = 8;

assert(half_pitch > peg_diameter + 2 * socket_clearance + horizontal_joint);
assert(brick_depth > peg_diameter + 2 * socket_clearance);
assert(course_height > peg_height + socket_clearance);
assert(horizontal_joint >= 0 && socket_clearance > 0 && peg_height > 0);

module masonry_piece(slots, seed=1) {
    width = slots * half_pitch - horizontal_joint;
    difference() {
        union() {
            translate([horizontal_joint/2,-brick_depth/2,0])
                terrain_brick([width,brick_depth,course_height], bevel=0.22, seed=seed);
            for (slot=[0:slots-1])
                translate([(slot+0.5)*half_pitch,0,course_height-0.14])
                    cylinder(h=peg_height+0.14, d=peg_diameter, $fn=20);
        }
        for (slot=[0:slots-1])
            translate([(slot+0.5)*half_pitch,0,-0.01])
                cylinder(h=peg_height+socket_clearance+0.01,
                    d=peg_diameter+2*socket_clearance, $fn=20);
    }
}

module course_run(from, to, course) {
    shift = course % 2;
    if (from < to)
        for (slot=[floor((from+shift)/2):ceil((to+shift)/2)-1]) {
            start = max(from,2*slot-shift);
            end = min(to,2*slot-shift+2);
            translate([start*half_pitch,0,0])
                masonry_piece(end-start, 11+course*61+slot*23);
        }
}

// Openings use half-brick coordinates. Lintels span the gap plus one
// bearing point on either side.
module masonry_wall(slots, opening=[]) {
    color("#a9654e")
        for (course=[0:wall_height-1])
            translate([0,0,course*course_height]) {
                if (len(opening)==0 || course<opening[2] || course>opening[3])
                    course_run(0,slots,course);
                else if (course==opening[3]) {
                    course_run(0,opening[0]-1,course);
                    translate([(opening[0]-1)*half_pitch,0,0])
                        masonry_piece(opening[1]-opening[0]+2,901);
                    course_run(opening[1]+1,slots,course);
                } else {
                    course_run(0,opening[0],course);
                    course_run(opening[1],slots,course);
                }
            }
}

module brick_house() {
    width = 3*tile_pitch;
    depth = 2*tile_pitch;
    for (x=[0:2],y=[0:1])
        translate([(x+.5)*tile_pitch,(y+.5)*tile_pitch,0])
            scale([tile_pitch/50,tile_pitch/50,1]) kit_part("timber-floor");
    translate([0,0,5]) masonry_wall(30,[12,18,0,7]);
    translate([0,depth,5]) masonry_wall(30,[7,11,3,6]);
    translate([-brick_depth/2,0,5]) rotate([0,0,90]) masonry_wall(20,[8,12,3,6]);
    translate([width+brick_depth/2,0,5]) rotate([0,0,90]) masonry_wall(20,[8,12,3,6]);
    // This partition creates a 2 × 2 hall and a 1 × 2 side room.
    translate([2*tile_pitch,half_pitch,5]) rotate([0,0,90]) masonry_wall(18,[6,12,0,7]);
}

if (part=="house") brick_house();
else if (part=="full-brick") masonry_piece(2);
else if (part=="half-brick") masonry_piece(1);
else if (part=="window-lintel") masonry_piece(6);
else if (part=="door-lintel") masonry_piece(8);
