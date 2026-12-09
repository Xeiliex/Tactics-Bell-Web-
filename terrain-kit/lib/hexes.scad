// Flat-top hexes use flat-to-flat size, not the corner-to-corner diameter.
function terrain_hex_radius(flat) = flat/sqrt(3);

// Axial position of the center. Gap adds equal separation across shared edges.
function terrain_hex_center(q,r,flat=50,gap=0) =
    [1.5*terrain_hex_radius(flat+gap)*q,(flat+gap)*(r+q/2),0];

module terrain_hex_outline(flat) {
    radius=terrain_hex_radius(flat);
    polygon([for (i=[0:5]) [radius*cos(i*60),radius*sin(i*60)]]);
}

module terrain_hex(flat=50, thickness=5, surface="grass", relief=3, seed=1) {
    assert(flat>=15 && thickness>=1 && relief>=0, "Check hex size, thickness and relief.");
    assert(surface=="grass" || surface=="stone" || surface=="water" || surface=="hill",
        "Unknown hex surface.");
    radius=terrain_hex_radius(flat);
    palette=surface=="stone" ? "SlateGray" : surface=="water" ? "SteelBlue" :
        surface=="hill" ? "OliveDrab" : "DarkSeaGreen";

    // A narrow rim keeps raised detail away from neighboring hexes.
    color(palette) {
        linear_extrude(height=thickness) terrain_hex_outline(flat);
        if (relief>0)
            intersection() {
                translate([0,0,thickness-0.2])
                    linear_extrude(height=relief+0.2) terrain_hex_outline(flat*0.94);
                translate([0,0,thickness-min(0.15,relief*0.08)])
                    terrain_hex_relief(radius,surface,relief,seed);
            }
    }
}

module terrain_hex_relief(radius,surface,relief,seed) {
    samples=rands(0,1,60,seed);
    if (surface=="grass")
        for (i=[0:19]) {
            a=360*samples[3*i];
            d=radius*0.86*sqrt(samples[3*i+1]);
            r=radius*(0.048+0.038*samples[3*i+2]);
            translate([d*cos(a),d*sin(a),0])
                cylinder(h=relief*(0.23+0.35*samples[3*i+2]),r1=r,r2=r*0.48,$fn=7);
        }
    if (surface=="stone")
        for (row=[-3:3], column=[-4:4]) {
            stride=radius*0.29;
            index=(row+3)*8+column+4;
            translate([(column+abs(row%2)*0.5)*stride,row*stride*0.8,0])
                scale([1,0.74,1])
                    cylinder(h=relief*(0.5+0.45*samples[index%60]),
                        r1=stride*0.52,r2=stride*0.42,$fn=6);
        }
    if (surface=="water")
        for (row=[-2:2], column=[-3:2]) {
            step=radius/3;
            x=step*(column+abs(row%2)*0.45);
            y=step*0.75*row;
            hull()
                for (end=[0,1])
                    translate([x+end*step*0.48,y+end*step*0.12,0])
                        cylinder(h=relief*0.30,r1=step*0.12,r2=step*0.065,$fn=8);
        }
    if (surface=="hill")
        // Nested hulls form a low mound with a shifted summit.
        for (layer=[0:3])
            hull()
                for (step=[layer,layer+1]) {
                    t=step/4;
                    translate([radius*0.16*t,radius*0.1*t,relief*t*0.92])
                        cylinder(h=min(0.12,relief*0.08),r=radius*(0.76-0.64*t),$fn=12);
                }
}
