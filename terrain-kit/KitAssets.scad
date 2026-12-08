use <lib/roads.scad>
use <lib/timber.scad>
use <lib/buildings.scad>
use <lib/bricks.scad>
use <lib/fences.scad>

part = "road-straight"; // [road-straight,road-bend,road-tee,road-cross,road-end,river-bridge,yard-fence,wall-intact,wall-window,wall-door,wall-damaged,wall-post,rubble,window-frame,market-stall,timber-floor,mini-base,town-roof,brick-intact,brick-window,brick-door,brick-damaged,oak-table,oak-bench,oak-chair,oak-sideboard,hall-tapestry,castle-fountain,supply-chest,potion-vial,stone-steps,attic-ladder,cave-mouth,rock-wall,lock-leaf,key-token,lockpick-token,masonry-intact,masonry-window,masonry-door,masonry-damaged,house-roof,castle-wall,castle-gate,castle-window,castle-tower,castle-banner,castle-well,castle-portcullis,keep-wall,keep-gate,keep-window,keep-noble-window,keep-roof,keep-roof-wide,keep-roof-left,keep-roof-right]
print_orientation = true;

module kit_part(name) {
    if (name=="castle-well") {
        difference() {
            union() {
                cylinder(h=1.6,r=12.3,$fn=32);
                for (z=[1.5,5.5,9.5])
                    translate([0,0,z]) cylinder(h=4.1,r=z==9.5 ? 12 : 11.1,$fn=32);
            }
            translate([0,0,1.5]) cylinder(h=13,r=8.4,$fn=32);
        }
    }
    if (name=="castle-portcullis") {
        for (x=[-9:4.5:9])
            translate([x-0.65,-1,2]) cube([1.3,2,34]);
        for (z=[5:7:33])
            translate([-10.4,-1.05,z]) cube([20.8,2.1,1.4]);
    }
    if (name=="castle-wall") kit_castle_bay();
    if (name=="castle-gate") kit_castle_bay(gate=true);
    if (name=="castle-window") kit_castle_bay(slit=true);
    if (name=="keep-wall") kit_castle_bay(keep=true);
    if (name=="keep-gate") kit_castle_bay(gate=true,keep=true);
    if (name=="keep-window") kit_castle_bay(slit=true,keep=true);
    if (name=="keep-noble-window") kit_castle_bay(slit=true,keep=true,noble=true);
    if (name=="castle-tower") kit_castle_tower();
    if (name=="castle-banner") {
        cylinder(h=22,r=1,$fn=10);
        rotate([90,0,0]) linear_extrude(height=1.1,center=true)
            polygon([[0,21],[17,21],[12,16],[17,11],[0,11]]);
    }
    if (name=="keep-roof") kit_keep_roof(150,100);
    if (name=="keep-roof-wide") kit_keep_roof(250,150);
    if (name=="keep-roof-left" || name=="keep-roof-right")
        intersection() {
            kit_keep_roof(250,150);
            translate([name=="keep-roof-left" ? -125 : 0,-76,-1]) cube([125,152,21]);
        }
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
    if (name=="castle-fountain") {
        difference() {
            rotate_extrude($fn=48)
                polygon([[0,0],[15,0],[16,1],[16,5],[15,6],[13,6],[12.5,4],[11,2.9],[0,2.9]]);
            for (a=[0:30:330]) rotate([0,0,a])
                translate([15.65,-0.2,1.5]) cube([1,0.4,3.2]);
        }
        rotate_extrude($fn=32)
            polygon([[0,2.8],[4.5,2.8],[4.5,4],[2.1,5],[2.1,9.3],[4.3,10.4],[4.3,11.1],[1.2,11.1],[1.2,12.8],[0,12.8]]);
    }
    if (name=="hall-tapestry") {
        rotate([90,0,0]) linear_extrude(height=1.6,center=true)
            polygon([[-10,4],[0,0],[10,4],[10,24],[-10,24]]);
        translate([-12,0,23.25]) rotate([0,90,0]) cylinder(h=24,r=1.25,$fn=14);
        translate([0,-0.65,13]) rotate([90,0,0]) linear_extrude(height=0.55)
            polygon([[0,-5],[4,0],[0,5],[-4,0]]);
    }
    if (name=="oak-chair") {
        for (x=[-3,1.5], y=[-3,1.5])
            translate([x,y,0]) cube([1.5,1.5,y>0 ? 14 : 7]);
        translate([-3.3,-3.3,6.5]) cube([6.6,6.6,1.3]);
        translate([-3,1.6,11]) cube([6,1.55,2.8]);
    }
    if (name=="oak-sideboard") {
        difference() {
            union() {
                translate([-8,-3.5,1]) cube([16,7,8.2]);
                translate([-8.5,-4,8.9]) cube([17,8,1.1]);
                for (x=[-7.8,6], y=[-3.3,1.3])
                    translate([x,y,0]) cube([1.8,2,1.4]);
            }
            translate([-0.22,-3.53,2]) cube([0.44,0.48,6]);
            translate([-7.8,-3.53,6.3]) cube([15.6,0.48,0.4]);
        }
        for (x=[-1.4,0.6]) translate([x,-3.9,4]) cube([0.8,0.6,1.2]);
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
    if (name=="masonry-intact") kit_masonry_bay();
    if (name=="masonry-window") kit_masonry_bay([3,7,3,6]);
    if (name=="masonry-door") kit_masonry_bay([2,8,0,7]);
    if (name=="masonry-damaged") kit_masonry_bay([3,8,0,8], lintel=false);
    if (name=="house-roof")
        translate([-77,-52,0]) difference() {
            union() {
                terrain_gable_prism(154,104,25);
                for (x=[0.5:3.5:153])
                    translate([x,-0.2,0]) terrain_gable_prism(0.8,104.4,25.4);
            }
            translate([-0.1,2.25,-0.1]) terrain_gable_prism(154.2,99.5,22.1);
        }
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

// Render a wall from the same 5 mm courses and 10 mm brick pitch as
// the loose-brick prototype. The visible masonry has open mortar joints.
module kit_masonry_course(from,to,course) {
    shift=course%2;
    if (from<to)
        for (slot=[floor((from+shift)/2):ceil((to+shift)/2)-1]) {
            first=max(from,2*slot-shift);
            last=min(to,2*slot-shift+2);
            kit_masonry_unit(first,last,course);
        }
}

module kit_masonry_unit(from,to,course) {
    translate([from*5-25+0.09,-3.25,course*5])
        terrain_brick([(to-from)*5-0.18,6.5,4.92],bevel=0.22,texture=false);
}

module kit_masonry_bay(opening=[],lintel=true) {
    for (course=[0:7])
        if (len(opening)==0 || course<opening[2] || course>opening[3])
            kit_masonry_course(0,10,course);
        else if (course==opening[3] && lintel) {
            kit_masonry_course(0,opening[0]-1,course);
            kit_masonry_unit(opening[0]-1,opening[1]+1,course);
            kit_masonry_course(opening[1]+1,10,course);
        } else {
            kit_masonry_course(0,opening[0],course);
            kit_masonry_course(opening[1],10,course);
        }
}

module kit_keep_roof(width,depth) {
    translate([-width/2,-depth/2,0]) cube([width,depth,5]);
    for (x=[-width/2+2:16:width/2-10], y=[-depth/2+1,depth/2-6])
        translate([x,y,4]) cube([8,5,14]);
    for (y=[-depth/2+17:16:depth/2-14], x=[-width/2+1,width/2-6])
        translate([x,y,4]) cube([5,8,14]);
}

module kit_castle_bay(gate=false,slit=false,keep=false,noble=false) {
    height=keep ? 128 : 104;
    thickness=keep ? 13 : 18;
    width=keep ? 26 : 38;
    spring=keep ? 32 : 50;
    difference() {
        union() {
            translate([-25,-thickness/2+1,0]) cube([50,thickness-2,height]);
            for (course=[0:height/8-1], x=[-25:12:36])
                let(first=max(-25,x-(course%2)*6), last=min(25,x+11.6-(course%2)*6))
                if (last>first)
                    translate([first,-thickness/2,course*8]) cube([last-first,thickness,7.55]);
            translate([-25,-thickness/2-1,height-4]) cube([50,thickness+2,4]);
            if (!keep) for (x=[-24,-5,14])
                translate([x,-thickness/2,height-1]) cube([10,thickness,17]);
        }
        if (gate) {
            translate([-width/2,-15,-0.1]) cube([width,30,spring+0.15]);
            translate([0,15,spring]) rotate([90,0,0]) cylinder(h=30,r=width/2,$fn=36);
        }
        if (slit) {
            translate([-3,-15,22]) cube([6,30,24]);
            if (keep && !noble) translate([-3,-15,84]) cube([6,30,24]);
        }
        if (noble) {
            for (x=[-6.5,6.5]) {
                translate([x-5,-15,75]) cube([10,30,22.2]);
                translate([x,15,97]) rotate([90,0,0]) cylinder(h=30,r=5,$fn=24);
            }
        }
    }
}

module kit_castle_tower() {
    difference() {
        union() {
            cylinder(h=145,r=22,$fn=36);
            translate([0,0,137]) cylinder(h=9,r=25,$fn=36);
            for (a=[0:45:315]) rotate([0,0,a])
                translate([18,-4.5,144]) cube([7,9,16]);
            for (z=[8:8:136]) translate([0,0,z]) cylinder(h=0.8,r=22.65,$fn=36);
        }
        translate([0,0,140]) cylinder(h=22,r=17,$fn=36);
        for (a=[0:90:270], z=[38,87]) rotate([0,0,a])
            translate([15,-1.6,z]) cube([9,3.2,22]);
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

if (print_orientation && part=="hall-tapestry")
    translate([0,0,1.25]) rotate([90,0,0]) kit_part(part);
else if (print_orientation && (part=="brick-intact" || part=="brick-window" ||
    part=="brick-door" || part=="brick-damaged"))
    translate([0,0,1.4]) rotate([-90,0,0]) kit_part(part);
else if (print_orientation && (part=="wall-intact" || part=="wall-window" ||
    part=="wall-damaged" || part=="wall-door" || part=="window-frame"))
    translate([0,0,2]) rotate([-90,0,0]) kit_part(part);
else kit_part(part);
