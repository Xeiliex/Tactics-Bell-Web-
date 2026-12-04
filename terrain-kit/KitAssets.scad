use <lib/roads.scad>
use <lib/timber.scad>
use <lib/buildings.scad>
use <lib/bricks.scad>
use <lib/fences.scad>

part = "road-straight"; // [road-straight,road-bend,road-tee,road-cross,road-end,river-bridge,yard-fence,wall-intact,wall-window,wall-door,wall-damaged,wall-post,rubble,window-frame,market-stall,timber-floor,mini-base,town-roof,brick-intact,brick-window,brick-door,brick-damaged]
print_orientation = true;

module kit_part(name) {
    if (name=="road-straight") terrain_road_tile(square_grid=true);
    if (name=="road-bend") terrain_road_tile(layout="bend",square_grid=true);
    if (name=="road-tee") terrain_road_tile(layout="tee",square_grid=true);
    if (name=="road-cross") terrain_road_tile(layout="cross",square_grid=true);
    if (name=="road-end") terrain_road_tile(layout="end",square_grid=true);
    if (name=="river-bridge") {
        translate([-25,-25,0]) cube([50,50,2]);
        translate([-10,-25,1.8]) cube([20,50,3.2]);
        for (x=[-10,8]) translate([x,-25,4.8]) cube([2,50,3.2]);
        for (y=[-23:4:23]) translate([-8.5,y,4.85]) cube([17,3.45,0.5]);
    }
    if (name=="yard-fence")
        translate([-20,0,0]) terrain_fence(length=40,height=9,sections=2,style="rail",post=2);
    if (name=="wall-intact") terrain_wall_bay();
    if (name=="wall-window") terrain_wall_bay(state="window");
    if (name=="wall-door") terrain_wall_bay(state="door");
    if (name=="wall-damaged") terrain_wall_bay(state="damaged");
    if (name=="brick-intact") kit_brick_panel("intact");
    if (name=="brick-window") kit_brick_panel("window");
    if (name=="brick-door") kit_brick_panel("door");
    if (name=="brick-damaged") kit_brick_panel("damaged");
    if (name=="wall-post") terrain_wall_post();
    if (name=="rubble") terrain_wall_rubble();
    if (name=="market-stall") {
        translate([-12,-7,0]) cube([24,14,6]);
        for (x=[-10,8], y=[-6,4])
            translate([x,y,5]) cube([2,2,8]);
        translate([-12,-7,12]) cube([24,14,2]);
    }
    if (name=="window-frame")
        translate([-15.75/2,2,0]) rotate([90,0,0])
            terrain_timber_frame(15.75,16.75,4,mullion=false);
    if (name=="timber-floor")
        difference() {
            translate([-25,-25,0]) cube([50,50,5]);
            for (x=[-20:5:20]) translate([x,-25.1,4.65]) cube([0.38,50.2,0.45]);
        }
    if (name=="mini-base") cylinder(h=2,d1=25,d2=23,$fn=48);
    if (name=="town-roof")
        translate([-26,-26,0]) union() {
            terrain_gable_prism(52,52,17);
            for (x=[0.5:4:51])
                translate([x,-0.35,0]) terrain_gable_prism(0.8,52.7,17.65);
        }
}

module kit_brick_panel(state) {
    union() {
        scale([1,0.7,1]) terrain_wall_bay(state=state);
        intersection() {
            terrain_wall_bay(state=state);
            // Leave solid margins where the panel slides into post channels.
            translate([-19.65,-2.1,0.1]) cube([39.3,2.2,42.8]);
            union()
                for (row=[0:6], column=[-1:4])
                    translate([-20+column*10+(row%2)*5,-2,row*6.3])
                        terrain_brick([9.45,1.65,5.75],0.24,texture=false);
        }
    }
}

if (print_orientation && (part=="brick-intact" || part=="brick-window" ||
    part=="brick-door" || part=="brick-damaged"))
    translate([0,0,1.4]) rotate([-90,0,0]) kit_part(part);
else if (print_orientation && (part=="wall-intact" || part=="wall-window" ||
    part=="wall-damaged" || part=="wall-door" || part=="window-frame"))
    translate([0,0,2]) rotate([-90,0,0]) kit_part(part);
else kit_part(part);
