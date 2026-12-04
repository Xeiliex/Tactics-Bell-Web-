# Tactics Bell terrain kit

Use **Stage Editor → Generate Town** for the 16 × 16 board, or **Load Market Road** for the smaller encounter. Paint **Water**, then select **Road → bridge** and rotate the bridge to meet its approaches. The brick stamp defaults to a road-facing front door and can add a rear door and a low yard fence.

From the repository root, run `node terrain-kit/export-kit.mjs` to generate printable STLs under `terrain-kit/exports/print` and matching OBJ files under `public/models/market`. Set `OPENSCAD_EXE` if OpenSCAD is installed outside the default location. Set `KIT_PART` to export one part. The square pitch is 50 mm and the figures are 32 mm tall.

To build the same map on the tabletop, download its JSON from the Stage Editor and run `node terrain-kit/export-board.mjs stage.json board.scad`. It produces an assembled OpenSCAD preview and lists the kit parts needed. Print individual pieces via `KitAssets.scad` or the exporter.

| Action | Shared rule |
| --- | --- |
| Bridge | Cross as ordinary road terrain. |
| Ford | Spend a move to cross one orthogonal water square into an empty bank square. Requires at least two squares of movement. Roll d20 + half Speed rounded down against DC 12. Failure leaves the unit on the original bank with its action available. |
| Vault | Spend a move to cross a fence edge into an adjacent empty square. Requires at least two squares of movement. |
| Hide | Spend an action on a forest square. Enemies farther than one orthogonal square cannot target the unit directly until it attacks or leaves the forest. |
| Cover | A ranged attack through a window or over a fence gives the target +2 hit DC. An intact stall in the target square grants the same bonus. Cover does not stack. |
| Missed Fireball | Roll a d4 for one-square scatter (north, east, south, west). Destroy fragile features and advance structural damage at impact. Each marked feature destroyed costs the caster's side one scenario point. |

Wind and physics affect visual debris. The resolved wall state and rubble marker control movement and sight in both editions.
