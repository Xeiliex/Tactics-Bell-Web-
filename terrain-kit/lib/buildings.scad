use <bricks.scad>

// Extrude a cross section described in the YZ plane along the X axis.
module terrain_gable_prism(length, width, rise) {
    rotate([90,0,90])
        linear_extrude(height=length)
            polygon([[0,0],[width,0],[width/2,rise]]);
}

// Hollow cabin body with a floor, one door and two side windows.
module terrain_building_body(size=[52,40,30], wall=2.4, masonry=true) {
    length=size[0];
    width=size[1];
    height=size[2];
    assert(wall>=1 && min(length,width)>6*wall && height>5*wall,
        "Increase building dimensions or reduce wall thickness.");
    difference() {
        union() {
            cube(size);
            if (masonry) {
                // Turn both panels so their relief faces away from the room.
                translate([length,0.35,0]) rotate([0,0,180])
                    terrain_brick_wall(length,height,brick=[7,1.15,3],backing=0.55);
                translate([0,width-0.35,0])
                    terrain_brick_wall(length,height,brick=[7,1.15,3],backing=0.55);
            }
        }
        translate([wall,wall,wall])
            cube([length-2*wall,width-2*wall,height]);
        // Doors and windows are sized as a fraction of the body.
        translate([length*0.38,-3,wall])
            cube([length*0.24,wall+6,height*0.61]);
        for (x=[-1,length-wall-1])
            translate([x,width*0.36,height*0.42])
                cube([wall+2,width*0.28,height*0.30]);
    }
}

// Stagger narrow bundles across each course with ragged downhill tips.
module terrain_thatch_slope(length, run, rise) {
    slope=sqrt(run*run+rise*rise);
    courses=ceil(slope/4.5);
    spacing=slope/courses;
    bundles=ceil(length/1.15);
    pitch=length/bundles;
    offsets=rands(0,1,courses*(bundles+1),29);
    rotate([atan2(rise,run),0,0])
        for (course=[0:courses-1], i=[0:bundles]) {
            offset=(i-(course%2)*0.5)*pitch;
            left=max(0,offset+pitch*0.08);
            right=min(length,offset+pitch*0.92);
            width=right-left;
            variation=offsets[course*(bundles+1)+i];
            tip=spacing*(0.12+0.16*variation);
            top=min(spacing*1.22,slope-course*spacing);
            if (width>0)
                translate([left,course*spacing,-0.18])
                    linear_extrude(height=0.68+0.32*variation)
                        polygon([[0,tip+0.22],[width*0.4,tip],[width,tip+0.15],
                            [width*0.92,top],[width*0.08,top]]);
        }
}

// Origin is the exterior corner of the matching cabin. The roof seats at Z=0.
module terrain_building_roof(size=[52,40,30], wall=2.4, rise=16,
    overhang=2.5, clearance=0.25) {
    length=size[0];
    width=size[1];
    inset=wall+clearance;
    assert(wall>=1 && min(length,width)>2*inset+4 && rise>3
        && overhang>=0 && clearance>0, "Check roof dimensions and clearance.");
    union() {
        difference() {
            translate([-overhang,-overhang,0])
                terrain_gable_prism(length+2*overhang,width+2*overhang,rise);
            translate([-overhang+1.4,-overhang+1.4,-0.55])
                terrain_gable_prism(length+2*overhang-2.8,width+2*overhang-2.8,rise-1.5);
        }
        // The locating rim drops into the cabin and overlaps the gable end walls.
        translate([inset,inset,-1.8])
            difference() {
                cube([length-2*inset,width-2*inset,3.1]);
                translate([1,1,-0.1])
                    cube([length-2*inset-2,width-2*inset-2,3.3]);
            }
        // Short tabs anchor the rim to the gable end walls.
        tab_length=inset+overhang-0.15;
        for (x=[-overhang+0.65,length-inset-0.5])
            translate([x,width/2-0.55,0])
                cube([tab_length,1.1,1.3]);
        run=width/2+overhang;
        for (side=[-1,1])
            translate([-overhang,width/2-side*run,0])
                scale([1,side,1]) terrain_thatch_slope(length+2*overhang,run,rise);
        // The ridge cap overlaps the gable and covers the upper course ends.
        translate([-overhang,width/2,rise]) rotate([90,0,90])
            linear_extrude(height=length+2*overhang)
                polygon([[-1.25,-1.25*rise/run-0.15],
                    [1.25,-1.25*rise/run-0.15],[1.25,0.3-1.25*rise/run],
                    [0.55,0.72],[0,0.92],[-0.55,0.72],[-1.25,0.3-1.25*rise/run]]);
    }
}

module terrain_building(size=[52,40,30], wall=2.4, rise=16, masonry=true,
    part="assembly", clearance=0.25) {
    assert(part=="assembly" || part=="body" || part=="roof", "Unknown building part.");
    if (part!="roof")
        color("BurlyWood") terrain_building_body(size,wall,masonry);
    if (part!="body")
        color("Peru")
            translate([0,0,part=="roof" ? 1.8 : size[2]])
                terrain_building_roof(size,wall,rise,clearance=clearance);
}
