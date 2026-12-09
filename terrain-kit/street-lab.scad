// Generated from the Bellmarch Street Lab encounter. Print components separately.
use <KitAssets.scad>

breached = false;
impact = [150, -200];
for (col = [0:7])
    translate([col*50,-200,0]) rotate([0,0,90])
        kit_part(col >= 6 ? "river-bridge" : "road-straight");
translate([200,-200,0]) kit_part("timber-floor");
translate([175,-200,5]) rotate([0,0,90])
    kit_part(breached && 0 == 0 ? "rubble" : "masonry-intact");
for (y = [-175,-225]) translate([200,y,5]) kit_part("masonry-intact");
translate([225,-200,5]) rotate([0,0,90]) kit_part("masonry-door");
translate([125,-150,5]) kit_part("market-stall");
echo("Fireball scatter", impact, "collateral", 1);
