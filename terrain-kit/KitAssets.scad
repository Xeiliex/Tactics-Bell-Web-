use <lib/roads.scad>
use <lib/timber.scad>
use <lib/buildings.scad>
use <lib/bricks.scad>
use <lib/fences.scad>

part = "road-straight"; // [road-straight,road-bend,road-tee,road-cross,road-end,river-bridge,yard-fence,wall-intact,wall-window,wall-door,wall-damaged,wall-post,rubble,window-frame,market-stall,timber-floor,mini-base,town-roof,brick-intact,brick-window,brick-door,brick-damaged,oak-table,oak-bench,supply-chest,potion-vial,stone-steps,attic-ladder,cave-mouth,rock-wall,lock-leaf,key-token,lockpick-token]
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
    if (name=="oak-table" || name=="oak-bench") {
        width=name=="oak-table" ? 16 : 12;
        depth=name=="oak-table" ? 10 : 5;
        height=name=="oak-table" ? 10 : 5;
        for (x=[-width/2+0.7,width/2-2.4], y=[-depth/2+0.7,depth/2-2.4])
            translate([x,y,0]) cube([1.7,1.7,height-1]);
        difference() {
            translate([-width/2,-depth/2,height-1.3]) cube([width,depth,1.3]);
            for (x=[-width/4,0,width/4])
                translate([x,-depth/2-0.05,height-0.23]) cube([0.26,depth+0.1,0.3]);
        }
    }
    if (name=="supply-chest") {
        translate([-5,-3,0]) cube([10,6,4.4]);
        hull() {
            translate([-5,-3,4.3]) cube([10,6,0.2]);
            translate([-4.7,-2,5.6]) cube([9.4,4,0.2]);
        }
        translate([-0.75,-3.22,2.9]) cube([1.5,0.34,1.5]);
    }
    if (name=="potion-vial")
        rotate_extrude($fn=20)
            polygon([[0,0],[1.6,0],[1.85,1.4],[1.25,2.5],[0.72,2.9],
                [0.72,3.6],[0.95,3.6],[0.95,4.2],[0,4.2]]);
    if (name=="wall-intact") terrain_wall_bay();
    if (name=="stone-steps")
        for (i=[0:3]) translate([-10,-10+i*4,0]) cube([20,5,3+i*2]);
    if (name=="attic-ladder") {
        for (x=[-5,3.5]) translate([x,-9,0]) cube([1.5,18,2]);
        for (y=[-8:3:8]) translate([-4,y,0]) cube([8,1.3,1.65]);
    }
    if (name=="lock-leaf") {
        difference() {
            translate([-13.5,-1.4,0]) cube([27,2.8,34]);
            for (x=[-12:3:12]) translate([x,-1.45,0.2]) cube([0.3,0.35,33.6]);
        }
        for (z=[6,25]) translate([-13.3,-1.9,z]) cube([26.6,0.7,1.4]);
        translate([8,-2.2,16]) cube([2.2,1,3]);
        translate([-13.5,-3.8,0]) cube([27,7.6,1]);
    }
    if (name=="rock-wall")
        for (i=[-2:2]) kit_crag(i*9, 0, 17+((i+2)*13)%12);
    if (name=="cave-mouth") {
        for (side=[-1,1]) kit_crag(side*12, 7, 25);
        hull() {
            for (x=[-12,12]) translate([x,7,21]) scale([8,6,6]) sphere(1,$fn=7);
            translate([0,6,26]) scale([9,5,5]) sphere(1,$fn=7);
        }
    }
    if (name=="key-token") {
        difference() {
            translate([-2.4,0,0]) cylinder(h=1.3,r=1.9,$fn=20);
            translate([-2.4,0,-0.1]) cylinder(h=1.5,r=0.8,$fn=16);
        }
        translate([-1, -0.6, 0]) cube([4.8,1.2,1.3]);
        translate([2.3,-1.6,0]) cube([1.35,1.4,1.3]);
    }
    if (name=="lockpick-token") {
        translate([-4,-2,0]) cube([8,4,1]);
        for (y=[-1.25,0,1.25]) translate([-3.4,y,0.9]) cube([6.8,0.55,0.85]);
    }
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

module kit_crag(x,y,height) {
    hull() {
        translate([x,y,0]) scale([7,5.5,1]) cylinder(h=1,r=1,$fn=7);
        translate([x+2,y+0.9,height-2]) scale([4.6,3.3,2]) sphere(1,$fn=7);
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
