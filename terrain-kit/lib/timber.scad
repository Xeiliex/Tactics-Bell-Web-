// Overall length includes the exposed ends. The square profile is shared by
// perpendicular beams. Alternate wall directions every half timber height.
module terrain_timber_beam(length=40, timber=4, end=3, clearance=0.25) {
    notch=timber+clearance;
    assert(timber>0 && end>0 && clearance>=0 && length>2*(end+notch),
        "Leave room for two crossed-beam joints and a span between them.");
    difference() {
        cube([length,timber,timber]);
        for (x=[end,length-end-notch]) {
            translate([x,-0.01,-0.01])
                cube([notch,timber+0.02,timber/4+0.01]);
            translate([x,-0.01,timber*0.75])
                cube([notch,timber+0.02,timber/4+0.01]);
        }
    }
}

// The removable panel slides between two independent posts. Upright model axes
// are shared with the game export. Rotate the panel flat for printing.
module terrain_wall_bay(width=40, height=43, depth=4, state="intact") {
    assert(state=="intact" || state=="window" || state=="damaged" || state=="door",
        "Unknown wall state.");
    difference() {
        translate([-width/2,-depth/2,0]) cube([width,depth,height]);
        if (state=="window")
            translate([-width/5,-depth,15])
                cube([width*0.4,depth*2,17]);
        if (state=="door")
            translate([-14,-depth,-0.01])
                cube([28,depth*2,35.01]);
        if (state=="damaged")
            translate([0,depth,height*0.68]) rotate([90,0,0])
                linear_extrude(height=depth*2)
                    polygon([[-width*0.26,height],[-width*0.26,0],
                        [-width*0.10,height*0.08],[0,-height*0.11],
                        [width*0.16,0],[width*0.24,height]]);
    }
}

module terrain_wall_post(depth=4, clearance=0.25) {
    gap=depth+clearance;
    difference() {
        union() {
            translate([-3.5,-4,0]) cube([7,8,44]);
            translate([-4.5,-6,0]) cube([9,12,1.4]);
        }
        translate([0,-gap/2,0]) cube([4,gap,45]);
    }
}

module terrain_wall_rubble() {
    union() {
        translate([-15,-3,0]) cube([30,6,1.2]);
        for (i=[-2:2])
            translate([i*5,(abs(i)%2)*1.25,0])
                rotate([0,0,i*17]) cylinder(h=2.5+abs(i)*0.5,r1=3,r2=1.5,$fn=5);
    }
}

// Print on the broad face. Stand the frame upright to use it in a wall opening.
module terrain_timber_frame(width=16, height=16, depth=4, trim=2,
    opening="window", mullion=true) {
    assert(depth>0 && trim>0 && min(width,height)>3*trim,
        "Increase frame dimensions or reduce trim width.");
    assert(opening=="window" || opening=="door", "Unknown frame opening.");
    sill=opening=="window" ? trim : -0.01;
    difference() {
        cube([width,height,depth]);
        translate([trim,sill,-0.01])
            cube([width-2*trim,height-trim-sill,depth+0.02]);
    }
    if (opening=="window" && mullion)
        translate([(width-trim)/2,trim-0.01,0])
            cube([trim,height-2*trim+0.02,depth]);
}
