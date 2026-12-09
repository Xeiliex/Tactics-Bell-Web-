// All dimensions are [length, depth, height] in millimeters.
module terrain_brick(size=[8,4,3], bevel=0.35, seed=1, texture=true) {
    chamfer = min(bevel, min(size)/3);
    assert(min(size)>0 && bevel>=0, "Brick dimensions must be positive and bevel nonnegative.");
    difference() {
        if (chamfer==0)
            cube(size);
        else hull() {
            translate([chamfer,chamfer,0])
                cube([size[0]-2*chamfer,size[1]-2*chamfer,size[2]]);
            translate([0,0,chamfer])
                cube([size[0],size[1],size[2]-2*chamfer]);
        }
        // Keep the pits shallow enough to preserve the thin masonry bricks.
        if (texture) {
            terrain_brick_pits(size[0],size[2],size[1],chamfer,seed);
            translate([size[0],size[1],0]) rotate([0,0,180])
                terrain_brick_pits(size[0],size[2],size[1],chamfer,seed+103);
            translate([0,0,size[2]]) rotate([-90,0,0])
                terrain_brick_pits(size[0],size[1],size[2],chamfer,seed+211);
        }
    }
}

// Cut irregular, faceted depressions into the face at Y=0.
module terrain_brick_pits(length, height, thickness, chamfer, seed) {
    depth=min(0.28,thickness*0.17);
    pitch=(length-2*chamfer)/5;
    face_height=height-2*chamfer;
    offsets=rands(0,1,20,seed);
    for (i=[0:4])
        translate([chamfer+(i+0.35+0.3*offsets[4*i])*pitch,-depth*0.2,
            chamfer+(0.24+0.52*offsets[4*i+1])*face_height])
            rotate([0,35*(offsets[4*i+2]-0.5),0])
                scale([pitch*(0.24+0.3*offsets[4*i+3]),depth,face_height*0.18])
                    sphere(r=1,$fn=7);
}

// Mortar is structural. Bricks project from the front of a recessed backing.
// Intersect each course layout with the wall bounds to form half-bricks at the ends.
module terrain_brick_wall(length=48, height=24, brick=[8,4,3], joint=0.5,
    bevel=0.3, backing=2) {
    assert(min(brick)>0 && min(length,height,backing)>0 && joint>=0,
        "Use positive wall and brick dimensions and a nonnegative joint.");
    pitch_x = brick[0]+joint;
    pitch_z = brick[2]+joint;
    cube([length,backing,height]);
    intersection() {
        cube([length,backing+brick[1],height]);
        union()
            for (row=[0:ceil(height/pitch_z)-1]) {
                shift = (row%2)*pitch_x/2;
                for (column=[0:ceil((length+shift)/pitch_x)-1])
                    translate([column*pitch_x-shift,backing-0.25,row*pitch_z])
                        terrain_brick(brick,bevel,seed=1+row*101+column*17);
            }
    }
}
