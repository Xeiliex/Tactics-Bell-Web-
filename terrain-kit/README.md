# Tactics Bell terrain kit

Use **Stage Editor → Generate Town** for the 16 × 16 board, or **Load Market Road** for the smaller encounter. Paint **Water**, then select **Road → bridge** and rotate the bridge to meet its approaches. The brick stamp defaults to a road-facing front door and can add a rear door and a low yard fence.

From the repository root, run `node terrain-kit/export-kit.mjs` to generate printable STLs under `terrain-kit/exports/print` and matching OBJ files under `public/models/market`. Set `OPENSCAD_EXE` if OpenSCAD is installed outside the default location. Set `KIT_PART` to export one part. The square pitch is 50 mm and the figures are 32 mm tall.

The Royal Keep furnishings include `castle-fountain`, `hall-tapestry`, `oak-chair`, and `oak-sideboard`. The tapestry exports flat with its decorative face up. Board exports list the quantities and place each piece at the same scale and location used in battle. The fountain's rippling water is a game material. The printed part has an open basin.

Royal Keep curtain walls use `castle-window` for narrow arrow slits. `keep-noble-window` pairs a lower slit with two larger upper arches. Export the stage JSON for the board layout and counts, or set `KIT_PART=keep-noble-window` to generate that bay separately.

To build the same map on the tabletop, download its JSON from the Stage Editor and run `node terrain-kit/export-board.mjs stage.json board.scad`. It produces an assembled OpenSCAD preview and lists the kit parts needed. Print individual pieces via `KitAssets.scad` or the exporter.

For generated towns, the export preserves road and bridge rotations, uses recessed river cells, and samples the same ridge slopes as the game at 50 mm per square. The assembled preview contains the terrain geometry. The parts list counts the reusable kit pieces.

| Action | Shared rule |
| --- | --- |
| Bridge | Cross as ordinary road terrain. |
| Ford | Spend a move to cross one orthogonal water square into an empty bank square. Requires at least two squares of movement. Roll d20 + half Speed rounded down against DC 12. Failure leaves the unit on the original bank with its action available. |
| Vault | Spend a move to cross a fence edge into an adjacent empty square. Requires at least two squares of movement. |
| Hide | Spend an action on a forest square. Enemies farther than one orthogonal square cannot target the unit directly until it attacks or leaves the forest. |
| Cover | A ranged attack through a window or over a fence gives the target +2 hit DC. An intact stall in the target square grants the same bonus. Cover does not stack. |
| Take potion | Spend an action in a square with a stocked chest. Move the vial marker from the board to the acting character's inventory. Each stocked chest starts with one vial. |
| Throw potion | Spend an action and remove one vial from the thrower's inventory. Choose a visible square up to three orthogonal steps away, including the thrower's square. Heal each living character in the impact square or its four orthogonal neighbors by up to 6 HP, capped at maximum HP. Use the same wall line-of-sight rules from impact to each adjacent character. |
| Stairs, ladder or cave mouth | Mark both landings with the same name. Cross between unoccupied paired squares for one movement step. Attacks and splash do not pass between paired squares. |
| Locked door | Place a removable leaf in the door frame. It blocks movement and sight. From either adjacent square, spend an action to try the lock. Archer and Ranger roll d20 + 2, or any class with a lockpick kit rolls d20 if untrained. Remove the leaf on a success. The matching key removes it without a roll. Keep the tools and key after use. |
| Missed Fireball | Roll a d4 for one-square scatter (north, east, south, west). Destroy fragile features and advance structural damage at impact. Each marked feature destroyed costs the caster's side one scenario point. |

Wind and physics affect visual debris. The resolved wall state and rubble marker control movement and sight in both editions.

For turn order, arrange living characters from highest to lowest Speed at the start of each round. Remove a character from the pending queue when they act, skip, or are defeated. Haste moves a pending ally to the front of the queue. A successful Ice Lance moves a surviving target with a pending turn to the back. Start the next round in Speed order again.

**Hillside House** uses the same square pitch and figure scale as Market Road. Lay out the cellar, upper floor, attic and cave as separate linked sections. Use the gate key from the cellar at the cave gate. The board export names each passage and places the stair, ladder, rock and gate parts. Match the paired landings using the printed placement plan.

### Loose-brick house prototype

Open `examples/brick-house.scad` and select **house** to inspect the 3 × 2 floor plan. Its six 50 mm floor tiles hold a hall and side room split by an internal doorway. The preview shows eight staggered courses, a 30 × 35 mm doorway, and windows supported by removable lintels. The physical walls are assembled from separate bricks.

Use the part selector to export a full brick, half brick, window lintel, or door lintel as an STL. The default full brick is 9.82 × 6.5 × 5 mm before its pegs. Adjust `tile_pitch`, `course_height`, `brick_depth` and `socket_clearance` independently in the Customizer, then print a few pieces to check peg fit and dry-stack stability before committing to a house. The example is an open-top physical prototype. Its bricks and structural layout are a reference for the next game integration pass.

Generated towns and editor-stamped houses now export six floor tiles, masonry bays, and one lift-off roof. The bay assets show separate bricks in the correct courses and provide the placement pattern for loose pieces. Use the prototype's studded bricks and lintels for physical assembly. The game tracks damage per bay and resolves roof collapse for the entire footprint.

The Royal Keep layout uses the same 50 mm pitch at 1:56. The 250 × 150 mm footprint represents 14.0 × 8.4 m. Its 120 mm curtain walls and 160 mm towers represent 6.72 m and 8.96 m respectively. The board export places stone courses, arched gates, narrow windows, towers, banner markers, and two 125 × 150 mm removable roof halves. The editor and battle use the same geometry with a stone surface texture. The assembled OpenSCAD layout is a placement guide. Print the pieces separately.

The forebuilding has a separate portcullis insert and a key in its waiting room. Remove the insert when the inner gate opens or fails. The well beside the hall partition gives cover to a figure on its square while the well stands.

The keep gallery uses two removable floor tiles with their walking surfaces 56 mm above the hall floor. The board export shows their placement and the paired stair markers. Use risers to support the tiles during tabletop play.
