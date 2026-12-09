// Grain follows the local X axis and is recessed into both broad faces.
module terrain_fence_board(size, seed) {
    length=size[0];
    depth=size[1];
    grain_pitch=size[2]/4;
    cut=min(0.23,depth*0.16);
    offsets=rands(0,1,12,seed);
    difference() {
        cube(size);
        for (face=[0,1], i=[0:2]) {
            variation=offsets[face*6+i*2];
            start=length*(0.05+0.23*variation);
            end=length*(0.73+0.22*offsets[face*6+i*2+1]);
            middle=(start+end)/2;
            bend=grain_pitch*(variation-0.5)*0.9;
            width=min(0.42,grain_pitch*0.54);
            translate([0,face==0 ? cut : depth+0.03,(i+1)*grain_pitch])
                rotate([90,0,0])
                    linear_extrude(height=cut+0.03)
                        polygon([[start,0],[middle,bend-width/2],[end,0],
                            [middle,bend+width/2]]);
        }
    }
}

// Fence runs along X. A thin optional base ties all posts to the ground.
module terrain_fence(length=72, height=18, sections=3, style="picket",
    post=3, base=true) {
    assert(sections>=1 && sections==floor(sections) && length/sections>2*post
        && post>=1.5 && height>2*post, "Check fence dimensions and section count.");
    assert(style=="picket" || style=="rail", "Unknown fence style.");
    span=(length-post)/sections;
    for (i=[0:sections])
        translate([i*span+post,-post/2,0]) rotate([0,-90,0])
            terrain_fence_board([height,post,post],i+1);
    for (z=[height*0.29,height*0.66])
        translate([post/2,-post*0.28,z])
            terrain_fence_board([length-post,post*0.56,post*0.65],100+floor(z*10));
    if (style=="picket")
        for (section=[0:sections-1]) {
            count=max(1,floor((span-post)/(post*1.7)));
            for (i=[1:count]) {
                x=(section+0.5)*span+post/2+(i-(count+1)/2)*(span-post)/(count+1);
                translate([x+post*0.28,post*0.12,0.8]) rotate([0,-90,0])
                    terrain_fence_board([height*0.78,post*0.52,post*0.56],
                        200+section*101+i);
            }
        }
    if (base)
        translate([0,-post,0]) cube([length,2*post,1.2]);
}
