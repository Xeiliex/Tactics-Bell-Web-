use <hexes.scad>

// Exit 0 points north. The six exits follow the hex edge normals.
module terrain_road_arm(flat, width, exit, step) {
    rotate(90+exit*step)
        translate([-width/2,-width/2]) square([flat/2+width,width]);
}

module terrain_road_outline(flat, square_grid) {
    if (square_grid) square(flat,center=true);
    else terrain_hex_outline(flat);
}

module terrain_road_tile(flat=50, thickness=5, width=16, layout="straight", rotation=0,
    square_grid=false) {
    assert(flat>=15 && thickness>=1 && width>0 && width<(square_grid ? flat : flat/sqrt(3)),
        "Road width must fit on a tile edge.");
    assert(rotation==floor(rotation), "Use whole steps for road rotation.");
    assert(layout=="straight" || layout=="bend" || layout=="tee" ||
        layout=="cross" || layout=="end", "Unknown road layout.");
    step=square_grid ? 90 : 60;
    exits=square_grid
        ? (layout=="straight" ? [0,2] : layout=="bend" ? [0,1] :
            layout=="tee" ? [0,1,3] : layout=="cross" ? [0,1,2,3] : [0])
        : layout=="straight" ? [0,3] :
        layout=="bend" ? [0,2] :
        layout=="tee" ? [0,2,4] :
        layout=="cross" ? [0,1,3,4] : [0];

    color("DarkSeaGreen")
        linear_extrude(height=thickness) terrain_road_outline(flat,square_grid);
    // Keep road surfaces shallow and flush with the adjoining road at each edge.
    color("BurlyWood")
        translate([0,0,thickness-0.1])
            linear_extrude(height=0.5)
                intersection() {
                    terrain_road_outline(flat,square_grid);
                    rotate(rotation*step)
                        union() {
                            circle(d=width,$fn=36);
                            for (exit=exits)
                                terrain_road_arm(flat,width,exit,step);
                        }
                }
}
