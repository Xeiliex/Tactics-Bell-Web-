use <../KitAssets.scad>

// Market square (4,5) is centered at the origin. North is +Y.
for (row=[-1:1])
    translate([-50,row*50,0]) kit_part("road-straight");
for (col=[0:1], row=[-1:1])
    translate([col*50-25,row*50-25,0])
        color("DarkSeaGreen") cube([50,50,5]);

module market_bay(part) {
    for (side=[-1,1])
        translate([side*20.25,0,0]) rotate([0,0,side==1 ? 180 : 0])
            kit_part("wall-post");
    kit_part(part);
    if (part=="wall-window")
        translate([0,0,15.125]) kit_part("window-frame");
}

color("Sienna") {
    translate([0,0,5]) kit_part("market-stall");
    translate([0,25,5]) market_bay("wall-window");
    translate([25,0,5]) rotate([0,0,90]) market_bay("wall-damaged");
    translate([0,-25,5]) market_bay("wall-intact");
}
