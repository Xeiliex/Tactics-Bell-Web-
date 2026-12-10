# Tactics Bell ⚔️🔔

A light tactical turn-based battle game built for the web.

---

## ⚡ Quick Start — Run it locally after downloading

Everything you need is bundled in the repo (no internet required after cloning).

### Option A — Bun *(recommended, fastest)*

```bash
# 1. Install Bun (one-time setup) — https://bun.sh/docs/installation
curl -fsSL https://bun.sh/install | bash   # macOS / Linux
# Windows: powershell -c "irm bun.sh/install.ps1 | iex"

# 2. Clone / download the repo
git clone https://github.com/Xeiliex/Tactics-Bell-Web-
cd Tactics-Bell-Web-

# 3. Start the server
bun server.js

# 4. Open in your browser
#    http://localhost:8080
```

### Option B — Node.js *(no extra installs needed if you already have Node ≥ 18)*

```bash
# 1. Clone / download the repo
git clone https://github.com/Xeiliex/Tactics-Bell-Web-
cd Tactics-Bell-Web-

# 2. Start the server  (no npm install needed — zero dependencies)
node server.js

# 3. Open in your browser
#    http://localhost:8080
```

### Option C — Docker *(no Node or Bun needed)*

```bash
# 1. Clone / download the repo
git clone https://github.com/Xeiliex/Tactics-Bell-Web-
cd Tactics-Bell-Web-

# 2. Build and run
docker build -t tactics-bell .
docker run -p 8080:8080 tactics-bell

# 3. Open in your browser
#    http://localhost:8080
```

> **Works offline?** Yes. Babylon.js, Oimo.js, and anime.js are vendored inside
> `public/vendor/` and served from the local server — no CDN calls at runtime.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime / server | **[Bun](https://bun.sh)** ≥ 1.1 *or* **Node.js** ≥ 18 |
| 3D rendering | **Babylon.js** 7 (vendored in `public/vendor/`) |
| Physics (death FX) | **Oimo.js** 1.0.9 (vendored in `public/vendor/`) |
| UI animations | **anime.js** 3.2.1 (vendored in `public/vendor/`) |
| Deployment | GCP Cloud Run / Azure Container Apps (Docker) |

## Battle camera roadmap

Keep the existing Babylon orbit camera as the battle rig. **Free** and **Follow** are persistent viewer modes. **Action Cam** is an optional, temporary shot that returns to whichever view the player was using. Each client controls its own camera, so a replayed multiplayer action can be framed differently on each screen.

| Milestone | Controls and behavior | Playtest acceptance |
| --- | --- | --- |
| 1. Free Cam | Start with a board-wide view. Add pan, orbit, zoom, and **Reset view**. Clamp panning and zoom to the current board and distinguish a camera drag from a square click. | Inspect both banks and the town edges on a 16 × 16 board, then select a square without accidentally moving a unit while dragging. Reset fits the board. |
| 2. Follow a character | Pin a character from the unit panel. Smoothly follow its rendered position while allowing orbit and zoom. Keep following the pinned character across turns. **Unfollow** returns to Free Cam. | Follow a unit around a wall, over a fence, and through a doorway. Tracking follows the animation instead of jumping to the final square. A defeated or removed target returns the camera to Free Cam. |
| 3. Action Cam | Frame the attacker and target for a strike, cast, or shot. For a scattered Fireball, frame the actual impact square and the damaged terrain. In tight interiors, use a wider shot if a wall or roof hides the action. Offer **Skip** and an option to disable action shots. | A window shot and a Fireball breach both remain readable. Skipping the shot, cancelling it, or leaving battle releases the camera. The action finishes exactly once with the same result in Free, Follow, and Action Cam. |

**Integration.** Initialize Free Cam in `GameScene.renderGrid` from the real board dimensions. Follow uses the live model position during `GameScene.moveUnit`, with the procedural unit mesh as a fallback. Start Action Cam from `Combat._animateResolvedAttack`, where the resolved destination is available for player, AI, and multiplayer playback. Restore the saved Free pose or resume tracking the pinned unit when the animation finishes. Camera transitions must never decide hit resolution, change turn timing, or send multiplayer state. Keep editor and character-preview cameras separate in the first release.

**First release order.** Ship Free Cam and reliable picking first, then Follow for movement and interiors, then opt-in action shots for attacks and breaches. Camera motion stays local, with reduced-motion settings using a direct framing change or skipping the action shot.

**Current playtest.** Drag to orbit, right-drag to pan, and scroll or pinch to zoom. Choose a unit from **Battle camera** to follow their rendered position, switch to **Free Cam** to restore the previous free view, or select **Reset view** to fit the board. Turn on **Action Cam** to frame attacks, including a missed Fireball at its actual impact square. **Skip camera shot** restores your view immediately while the attack continues. The setting defaults to off, is saved locally, and respects the system reduced-motion preference.

**Design check.** The camera uses the resolved attack and briefly opens the view of rooms involved in the shot. Dice, scatter, cover, collateral scoring, movement, and multiplayer messages still come from the same rules used by the tabletop kit. The brief view of a breach runs while play continues.

### Camera milestone closeout and regression list

Run `node --test tests/*.test.cjs` from the repository root. The camera test checks opt-in and reduced-motion behavior, the resolved impact square, roof restoration, and attack completion after a skipped or timed-out shot. The combat tests check Fireball replay and traversal separately.

| Revisit in acceptance testing | Pass condition |
| --- | --- |
| Free Cam on 10 × 10 and 16 × 16 maps, including a narrow browser pane | Reset fits the map. A drag moves the camera, a click selects a square, and resizing preserves the canvas aspect ratio. |
| Follow through doors, vaults and fords | The view tracks the animated unit and returns to Free Cam if the followed unit is removed. |
| Action Cam during a window shot, Fireball breach and potion throw | Framing shows the impact. Skip restores the prior view, the effect resolves once, and rooftop visibility is restored. |
| Multiplayer, reduced motion, and leaving the stage mid-shot | Each player keeps their own preference. Both boards show the same outcome. Reduced motion skips cinematic moves, and leaving the stage clears camera controls. |

Unit-test follow-up: exercise drag thresholds and cancellation, Follow fallback on a removed unit, manual roof settings during a shot, and scene teardown while an attack is playing. Revisit shot composition after adding multi-room buildings and more furniture.

### Furnished rooms and consumable playtest

Rooms use OpenSCAD tables and benches with wood-grain materials. The Market Road hall and workshop have a supply chest with one potion each. Visit either chest square and take the potion as an action. On a later turn, throw it at any visible square within three orthogonal squares, including your own.

The splash restores up to 6 HP to living units on the impact square and its four orthogonal neighbors, including enemies. A solid wall can block the splash. Cancel targeting to keep the potion. Items belong to the character who carries them. Between main-game battles, Luna sells potions and lockpick kits and the party can transfer items through its shared stash. Continue checkpoints store each character’s items, the stash, gold, and shop stock.

Acceptance flow: hide roofs in Market Road, walk into the hall, take the potion, and confirm the vial disappears and the unit has one potion. On the next turn, aim at an empty square beside two wounded units. Confirm both heal, the potion is consumed exactly once, and a nearby unit behind a solid wall is unaffected. Repeat in tabletop using the same chest and splash squares.

## Features

### Hillside House playtest

Open **Stage Editor → Load Hillside House → Test Scenario**. The authored layout has a hall, a locked pantry, an upper floor with a separate room, an attic, a cellar, and a cave behind the hillside. The board displays linked areas side by side so each landing can be clicked. Stairs, ladders, and the cave mouth cost one movement step. Shots and splash effects stay in the current area.

Move through the road-facing door into the hall to find the lockpick kit. From either side of a standing locked door, spend an action to try the lock. Archer and Ranger roll d20 + 2 and can attempt without tools. Other classes can attempt with a lockpick kit and roll an unmodified d20. A matching key opens the door without rolling. The pantry is DC 12 and its cellar holds the key to the DC 15 cave gate. A failed attempt spends the action and leaves the lock closed. Keys and tools stay in the character's inventory. A damaging Fireball scatter can also breach a marked lock and incur collateral.

### Procedural stage engine roadmap

Use Hillside House as the hand-authored reference and Market Road as the compatibility fixture. Generated and authored scenarios go through the same playtest and tabletop export. Each workstream has a separate acceptance gate.

| Order | Workstream | Acceptance gate |
| --- | --- | --- |
| 1 | Stage data and validation | Share the same seed, tile map, area membership, passages, doors, items, and spawn data between the editor, battle, and exporter. Reject overlapping areas and unusable or duplicate passage landings. Add round-trip and reachability checks before generating larger maps. |
| 2 | Outdoor terrain and roads | Implemented in **Generate Town**. A seed produces a ridge and river valley, four connected road exits, one bridge, roadside lots, and a market junction. Tests check that road ports match, both banks are reachable, and every front door opens directly onto the road. |
| 3 | Houses and room layouts | A building catalog drives footprint sizes and room names. Seeded towns try a furnished 5 × 4 two-room cottage with a road-facing door, rear exit and locked chest. The lot planner uses a 3 × 2 house when the larger footprint would cut into roads, water, or neighboring lots. Hillside House and Royal Keep provide playable multilevel examples. Enable **Add a cottage upper floor** to generate a stacked bedroom and paired stair landings from the same seed. Babylon and Godot load the same stage and use the same movement and sight rules. Next, add floor isolation so both floors remain easy to select. |
| 4 | Cave topology | Generate irregular chambers and bends with reachable entrances and encounter positions. Place gates, usable loot and keys. Verify that required keys are reachable before their own gates and that there is a valid route to each encounter. |
| 5 | Rendering and camera | Both battle views offer **All floors** and a cutaway that hides higher levels without changing movement or sight. Using stairs reveals your destination when it was hidden. Next, refine camera transitions through stairs, caves, and destructible doorways. |
| 6 | Tabletop parity | Export labeled floor sections, paired passage markers and a parts list. Play the same seed digitally and on the physical table to compare routes, lock actions, cover and damage. |
| 7 | Windows | Choose **Windows** in the Stage Editor to place and face cottage windows, arrow slits, or noble windows. The shared **Window Drill** checks slit cover, shutters, breaches, and aimed window shots. Light standard arrows have a 30% shatter chance and heavy arrows have 65%. Both open shutters on an intact target. Use **Arrow slit positions** to find a reachable firing tile. Right-click the active party card or choose **Action wheel** to pick a battle action. In Bellmarch, the nearby openings controls operate unlocked doors and shutters and save their state. Next, review authored openings in the existing campaign maps. |

Unit tests start with occupancy and passage rules, lock resolution and replay, deterministic layout, and generated map reachability. Acceptance starts with the Hillside route from the street to the cellar key and cave gate, then adds an upper-floor and attic round trip, a Fireball breach with collateral, and a physical build from the same scenario JSON.

### Tech demo and story roadmap

#### Bellmarch district

**Start Tactics Bell in Godot.** Open `public/street-lab/project.godot` in Godot and press **F5**. The game title opens with Story Mode character creation, Explore Bellmarch, Quick Battle, Royal Keep Battle, and playtesting a Stage Editor export. Story Mode renders a portrait from the selected colors and reuses it on the party card. Royal Keep starts the player by a locked supply chest with a lockpick kit. Open **Actions** to attempt a lock, and use the matching key or a kit on a nearby door. Use **Save district** in Story Mode to enable **Resume Journey** on the title. Run `street.tscn` directly with **F6** or launch with `-- --street-lab` for the Godot rehearsal. The browser title also links to its Street Lab. Both builds use the same original Blender street, exported to glTF, and the same Fireball result generated by Tactics Bell's combat terrain rules. Walk to the shop, reset or cast the missed Fireball, and walk again to compare the east-door detour with the west-wall breach. Toggle roofs and daylight to test readability. The figure is a placeholder capsule. This experiment exercises rendering and the shared encounter fixture. The complete campaign, full Stage Editor, and multiplayer battle mode are available in Babylon.

##### Godot migration milestones

**Market skirmish.** From the Godot title, choose **Quick Battle** or **Play a Stage Editor export**. The included `public/street-lab/market-patrol.json` has a Traveler, a watch ally, and two raiders. Godot accepts flat square maps with multiple units. It loads terrain, bridge crossings, walls, doors, windows, and fences. Imported boards use simple meshes and shared tile coordinates.

Click a highlighted tile to move in battle and click the tile of a valid target to select them. You can also use the destination and target controls. In Bellmarch, choose **Whole party** or a character from the party cards, then click a tile or choose a named destination. Click a companion on the board to select them for the next move. Attack or end your turn using the battle controls. Initiative uses the browser class and race data, with editor placement order breaking ties. The first team-one unit is player-controlled, and other party members and enemies act automatically. Godot loads level-scaled stats, background bonuses, class attack ranges, and full learned-skill metadata from the Babylon catalog. The skill selector shows each active unit's learned skills, and the target list filters by ally/enemy, range, sight, and turn eligibility. Basic attacks and skills share the browser's hit, critical, damage, terrain defense, cover, and weapon triangle calculations. The browser generates deterministic damage fixtures for the Godot smoke test.

The rehearsal command supplies a fixed miss and scatter direction for the original Street Lab encounter. The Traveler uses the existing ranger rig, while the remaining units use capsule stand-ins. Fireball applies personal burn, direct property damage, and burning tiles that spread and expire on round boundaries. Weather affects hits, movement, and terrain. Ice Lance can freeze shallows into a temporary crossing. Learned skills include healing, Haste, initiative delay, Bash stun, and encounter-use limits; AI can use learned attacks, Haste a pending ally, and seek a legal ranged attack position. Import `royal-keep.json` to try paired stairs and raised landings. Godot also imports destructible roof decks, checks height-aware sight between roofs and the street, collapses decks when their supports fail, and resolves deterministic falls onto a clear lower or adjacent tile. Godot imports Royal Keep civilians with named escorts, evacuation, enemy targeting, and side-specific casualty penalties. Fireball scatter, splash, and burning ground can harm exposed civilians. Select **Explore Bellmarch** and choose a named destination. **Travel** advances the district clock, and Click Luna in the market to hear her quest lead, or use **Talk / continue quest** near the current quest location. **Trade with Luna** is available nearby during market hours. Buy supplies for a selected character and use the party stash to transfer them. In battle, open **Actions** for attacks, skills, potion throws, loot, and ending the turn. Right-click the active party card to open the same menu. Click a party card to focus the camera and select that character when they are a valid target. Click a highlighted tile to aim and press **Esc** to cancel. Spent potions and claimed loot carry back to Bellmarch. Use **Wait 30 minutes** to meet the gate window. At the market, travel to **Market disturbance** and select **Investigate market disturbance**. Victory, defeat, and retreat save the checkpoint and return you to the district. **Save district** records exploration, quest progress, and the recent World events log. Use **World events** to show or hide travel updates, dialogue, audience gate bells, and battle outcomes. **Open Stage Editor JSON** also accepts Bellmarch district exports. Full district interaction, campaign progression beyond the opening district, inventory, native stage authoring, multiplayer, and richer stage geometry remain. Godot is not yet at feature parity with Babylon; finish that parity work before scheduling Godot-only extensions. See [Godot port handoff](./GODOT_PORT_HANDOFF.md) for verification commands and open gaps.

**Godot camera.** Right-drag to orbit, middle-drag or Shift-right-drag to pan, and scroll to zoom. **Follow Traveler** tracks the player while allowing orbit and zoom. Panning returns to Free Camera. **Reset view** or **R** fits the current board. Cinematic action shots remain on the camera parity list.

| Order | Milestone | Acceptance |
| --- | --- | --- |
| 1 | Playable market skirmish | Load a Stage Editor JSON encounter and use rigged party members and enemy AI. Play a full round with movement, initiative, learned skills and valid targets, AI skill selection and ranged positioning, ranged cover, Fireball scatter, and a breach that changes a route. Godot resolves player actions against supplied rolls. Compare the resulting state with the same actions and rolls in Babylon. |
| 2 | Bellmarch story loop | Load Bellmarch from the same map data. Visit Luna during her shift, take the archive lead, attend the dusk audience, and return to town after a fight. Check that save and reload restore party inventory, shop stock, NPC outcomes, quest state, and the damaged wall. |
| 3 | Authoring and tabletop parity | Keep the browser Stage Editor as the authoring tool during migration. An edited stage must load in Godot and export to OpenSCAD with the same stable IDs, coordinates, openings, stairs, and destructible wall layout. Verify a raised room and a rooftop encounter before moving authoring tools into Godot. |
| 4 | Release readiness | Build a Windows desktop package, exercise save upgrades, and profile the market encounter on target hardware. Bring over battle-only multiplayer after deterministic replay agrees. Follow the existing roadmap for additional regions and Bell mechanics. |

Use Stage Editor JSON, Blender/glTF, and deterministic encounter fixtures as the shared formats. Keep persistent map and unit IDs independent of scene node names. Port combat rules to Godot as testable logic driven by explicit actions and rolls, with animation and camera driven by the resolved result. Babylon remains the reference until the market skirmish, story loop, and authoring checks pass.

Edit the Blender source at `tools/street-lab.blend` and export to `public/street-lab/street.glb`, or regenerate the original scene with `blender --background --python tools/street-lab.py`. Run `node tools/build-street-lab.cjs` to regenerate the encounter fixture and its tabletop layout. Open `terrain-kit/street-lab.scad` in OpenSCAD and switch **breached** to show the same wall result.

**World events and movement.** The collapsible World events log keeps recent timestamped travel orders, arrivals, dialogue closings, bell events, and encounter outcomes. Bellmarch walks along legal tiles with a gentler curved stride. Ordinary Follow Cam is available for combatants and party members. The district's river bends between its bridge crossings, and side streets connect additional homes without requiring a named resident for each.

**Next milestone: elevation and magical reconnaissance.** Give the river a measured upstream and downstream profile, with a waterfall, animated foam, and a raised lane connected to the lower town by stairs. Use the same elevations and water placement in exploration, the editor, combat, and eventual tabletop exports. Prototype a class-gated spell that temporarily shows a chosen NPC's viewpoint while the caster stays in place. Use the Hand of the King's courier as the first quest test, and verify that ending the spell restores the player's camera. Continue expanding residential streets with unassigned houses and furnished interiors.

Choose **Explore Bellmarch** for a preset party or **Story Mode** to arrive with your own. The 48 × 48 district includes a market, watch station, archive, two river crossings, and the estate. Select a party member to split off, or use **Whole party** to issue another group order. Click a square or select a named destination and choose **Move**. Open roofs when entering rooms.

Bellmarch runs on a 48-minute day. Use the wait menu to reach an appointment. Luna trades in the square from 08:00 to 17:00 while she is present. For **A Dusk Audience**, talk to her at the market, visit Keeper Vex in the archive, and follow the journal to the estate gate between 18:00 and 20:00. Required meetings recur. The gate permits exit after closing. The bell tower, roof spires, terrace and upper gallery are part of the digital estate.

The Market disturbance starts a local fight on the district terrain. Only members in the encounter area take part. Civilians evacuate or wait for an escort, and deaths, injuries, damaged structures, and used loot carry forward. **Save journey** stores district progress alongside party inventory and vendor stock. **Stage Editor → Load Bellmarch → NPCs and quest graph** opens the schedule, map location, and quest editors. Export through **File → Download JSON** or import the district there for another test.

**Market Square is the visual reference for Bellmarch.** The game and editor share the square's timber storefronts, striped awnings, fountain, garden planters and lanterns. In the editor, use **Market lighting** to switch between daylight and dusk. **Test Scenario** uses the selected time, and a local battle keeps the light from exploration. The exploration **Market view** button and the battle **Reset view** return to the shared framing. Hide roofs to inspect the furnished shop.

The square uses original procedural color, normal and roughness maps for paving, timber, plaster, roof tiles and dyed cloth. The digital embellishments reuse the kit's existing tactical walls and openings, and the game removes them when the underlying feature is destroyed. Existing kit assets supply the fountain and furniture. The digital roof surfaces, stalls and garden details are slated for tabletop reconciliation after this art pass.

The demo starts with one playable district and a connected dungeon. The full story can grow into a large overworld by loading regions and local maps as the party travels. Each town, dungeon and entrance has a stable ID so revisits restore the same place and its changes.

#### Story premise

In Story Mode, a young woman happens upon an enchanted Bell in Aressia. She and a cast of companions explore the world to learn where the Bells came from and why they are scattered across it. Ringing one can unleash cataclysmic magic, summon creatures, alter time, teleport people, or produce other effects. The discovery draws her into a struggle over artifacts that people are willing to destroy entire nations to control.

Aressia is the main continent. Competing empires, kingdoms, tribes, fiefdoms, and republics share it. Their rivalries shape the places and people the party encounters. Keep the protagonist and her companions central as the player explores towns, dungeons, and the wider world.

#### Dialogue System

The game features a hybrid dialogue system combining story cutscenes, NPC conversations, and in-battle banter:

- **Story Cutscenes** (`story.js`): 4-chapter campaign with opening/closing dialogue
- **NPC Dialogue** (`world-npc.js`): Branching conversation trees with NPCs in towns and hubs
- **Combat Banter** (`story.js` battleEvents): In-battle dialogue triggered by turn, enemy HP, weapon triangle, or terrain
- **Speech Bubbles** (`scene.js`): In-world character dialogue during battles with auto-positioning

For detailed documentation, see [`DIALOGUE_SYSTEM_IMPLEMENTATION.md`](./docs/archive/DIALOGUE_SYSTEM_IMPLEMENTATION.md).

| Order | Workstream | Acceptance |
| --- | --- | --- |
| 1 | Three-dimensional positions | **In progress.** Flat maps resolve to Z = 0. Hillside tiles use integer XYZ coordinates and separate occupancy per level, and its playtest movement menu resolves destinations by XYZ over the existing stair and ladder links. Its saved floors still render side by side. Next assign persistent map IDs, build stacked rendering and selection, and verify XYZ through the tabletop export and battle replay. |
| 2 | Rooftop combat | **Two encounters playable.** Rooftop Drill covers the street ladder, ranged sight and a deterministic six-HP fall on collapse. Roof Gap Drill adds a two-movement jump between independently supported roofs. Both tabletop exporters place the removable decks above the houses. Parapet cover, generalized stacked buildings, and a physical tabletop playthrough remain. |
| 3 | Persistent overworld | Bellmarch now supports town exploration, interiors, a timed estate quest and district checkpoints. Next, connect it to the overworld and local dungeon using paired entrances and stable return landings. |
| 4 | Character creation and inventories | Personal items persist between main-game stages and in Continue checkpoints. The supply screen supports transfers through the party stash. Next, attach equipment to its owner, apply encumbrance, and extend the class catalog and starting loadouts. |
| 5 | Marketplace, loot and furnishing | Luna sells potions and lockpick kits between battles and in Bellmarch when she is at her stall. Next add selling and expand the item catalog. |
| 6 | Civilian encounters | Bellmarch has four named routines, NPC and quest authoring, and a local encounter that preserves civilian outcomes. Royal Keep retains its escort drill. Next, extend encounter and quest variations and connect their consequences to other districts. |
| 7 | Battle multiplayer | Keep multiplayer battle-only. Babylon hosts choose a fresh town seed by default and send the generated map to the guest. A URL seed still selects a reproducible map. Replicate the scenario, roster and battle actions, including vertical movement, ranged sight and collapse. Check that both clients and replay reach the same final state. Campaign travel, trading and shared party storage belong to Story Mode. |
| 8 | Bell systems | Schedule the Bell systems after the demo loop works. Start with one ringable Bell. Define its trigger and consequence in battle and story state, then record the same result on the tabletop. Extend the system to cataclysmic magic, summoning, time control, and teleportation. |

Demo acceptance starts with creating a character, buying supplies, and walking from the market into the connected dungeon. Recover an item, assign it to a character or the shared stash, and return to town. In a separate battle, climb a roof, fire into the street and watch a damaged structure change a route. Verify the battle in multiplayer and run the rooftop encounter with the matching tabletop pieces.

Reuse the current character wizard, battle inventory, lock and loot rules, paired passage data, and battle multiplayer. The wizard and class catalog share one milestone. Campaign stash, equipment weight and vendor stock share the item catalog. The generated layouts and persistent overworld share map and entrance IDs. Existing procedural character clips and Blender-authored clips share the battle animation cues.

Prototype the large overworld with one region transition and measure load time and memory before setting a world size. Keep collapse outcomes and falls deterministic across clients and the tabletop. Individual brick debris can run locally after the outcome is decided. Test one shoulder-pinned cape before pursuing live cloth for multiple garments. Define the Bell triggers and consequences before estimating that milestone.

#### Feasibility results

| Check | Measured result | Demo decision |
| --- | --- | --- |
| Region data and persistence | On local Node.js, 256 seeded 16 × 16 towns took 2.69 ms at p95 to generate and serialize, and 0.75 ms at p95 to parse and rebuild. A synthetic directory of 16,384 region IDs and seeds used about 2.0 MiB of JS heap. Nine hydrated grids added about 0.38 MiB. A test transition into Hillside and back restored a damaged town feature from an in-memory snapshot. | Use a lightweight region directory and load detailed maps on demand. Persistent travel and disk saves still need implementation. |
| Browser scene changes | The local Babylon/WebGL test switched between Town 24 and Hillside at 800 × 600. The first town submitted its first frame with kit assets ready after 12.27 s. Four subsequent switches took 1.30–1.74 s. The town rendered 781 meshes. These are terrain and kit measurements and omit character loading. | Preload the demo's connected scenes and profile model reuse and shader preparation before increasing visual region size. |
| Cape cloth | Blender 5.3 simulated one 1,395-vertex shoulder-pinned cape against a torso collider with self-collision and gusting wind. Over 120 frames the median step was 339 ms, p95 was 424 ms, and the pins stayed in place. | Use Blender for offline garment authoring and skeletal secondary motion for the demo. Live cloth needs its own browser solver and rig benchmark. |
| Destruction replay | Replayed 384 serialized Fireball actions across 32 seeded towns through the combat receiver. Both sides agreed on support HP, ignition, collateral and the single roof collapse in each town without a replay-side reroll. | Use the existing model for demo collapse. Add deterministic rooftop falls and validate them in a two-client battle and on the tabletop. |

**Renderer follow-up.** The editor and battle share kit geometry and materials within each Babylon scene. Town 24 went from 203 model imports to 21, and revisiting either benchmark map in the same scene required zero imports. In the warm-browser comparison, returning to Town 24 dropped from 0.61–0.72 s to 0.30–0.38 s.

In a six-run local WebGL profile, Town 24 assembled the terrain in 87–111 ms and finished loading and parsing the last kit model in 238–329 ms. It submitted the first terrain-and-kit frame in 467–599 ms from board build start. The remaining interval after model loading includes scene readiness and first draw. Synchronous shader submission took at most 3.3 ms in those runs, which leaves asynchronous GPU compilation unmeasured. The earlier 12 s first-use result did not recur.

The **Graphics · Low** title setting now applies 512 px filtered shadows and skips the terrain noise and glow pass. High keeps the detailed effects. The profile observed 15 shader submissions on Low and 19 on High with the same kit geometry. First-frame timings overlapped. When connected demo travel is implemented, prioritize reusing the Babylon scene and preparing the next known destination's kit assets. Gate any broader startup preload on a repeatable cold-start profile.

#### Rooftop Drill playtest

Open **Stage Editor → Load Rooftop Drill → Test Scenario**. Under **Move current unit**, choose **Roof deck · XYZ (3, 5, 1) · Street ladder**. Use **Attack** to target the Mage across the street. The two teams can shoot across levels when the shot clears the wall. The deck blocks a shot between the roof and a room directly below it.

The drill starts with a roof close to its support limit so a Fireball can trigger the collapse during the encounter. An occupant lands on the open square beneath the roof or an adjacent accessible square if it is occupied and loses 6 HP. A unit with no clear landing square is defeated. Remove the deck and both ladder markers when the roof falls. The printed board assembly puts the deck above the house. The editor keeps the deck tiles separate for editing.

Use **Load Roof Gap Drill → Test Scenario** to start at the edge of the first roof. Select **East roof · XYZ (7, 5, 1) · jump gap (2 movement)**. A jump crosses one empty tile between roofs on the same level and needs a clear landing and two movement points. A collapsed deck stops being a valid landing. On the tabletop, use the same distance and remove only the deck whose supports failed.

#### Checked structural damage

Extend environmental damage so arrows, Fireballs, floods, and meteors all resolve an explicit structural check before changing the HP of the affected pieces. Give each source a chance and damage profile suited to the material and part it hits. Arrows can wear down vulnerable components. Fireballs and meteors can damage several parts on a hit or scatter, and floods can undermine supports over time.

Feed the checked damage into the existing support and collapse rules. Record the roll, modifiers, and affected parts so a replay, the other multiplayer client, and the tabletop can resolve the same state. Acceptance includes an arrow that leaves a wall standing after a failed check, a missed Fireball that damages property after a successful check, and a flood or meteor that removes enough support to collapse a building. Check values and material modifiers are still open.

#### Royal Keep and Campaign Builder

Open **Stage Editor → Load Royal Keep → Test Scenario** to see the bannered towers, courtyard and five-room keep. **Hide roofs** opens the view of the ground floor. The kitchen leads through to the pantry, and the great chamber leads to the chapel. Narrow lower arrow slits offer stronger cover than ordinary windows. A paired arched window bay lights the high-status side above them. The surrounding fortifications and interior partitions come with the Royal Keep template.

When the fight begins, the gardener heads toward the service gate while the cook waits for an escort. End a round beside the cook to guide them toward the exit. The battle HUD tracks civilians who reach safety and casualties. A casualty incurs five collateral points for the side responsible.

Buildings use a 1:56 reference scale. A 50 mm kit square represents 2.80 m, and a 32 mm standing figure represents 1.79 m. A 3 × 2 house represents 8.4 × 5.6 m. The 5 × 3 keep represents 14.0 × 8.4 m. Its walls rise 7.17 m to the roof deck, the curtain walls reach 6.72 m at the crenellations, and the corner towers reach 8.96 m before the banners. Existing 3 × 2 keep layouts keep their compact floor plans.

The editor and battle share the castle’s stone material. The walls use darker mortar in the recessed joints and a normal map for fine detail as the light hits each course.

The keep also uses normal-mapped flagstones and meadow, courtyard lawns with grass tufts, two animated fountains, warm brazier light, tapestries, oak chairs and sideboards. The fixtures share placement data between the editor, battle and OpenSCAD board export. Follow Cam uses a steeper view around the keep walls. The visual reference is the readable overhead composition and local lighting in Neverwinter Nights: Enhanced Edition. [Beamdog's lighting and tileset notes](https://www.beamdog.com/news/patch-819315-neverwinter-nights-enhanced-edition/)

##### Building definitions

| Type | Footprint | Levels and rooms |
| --- | --- | --- |
| Brick cottage | 1 × 1 | Main room on the ground floor |
| Masonry house | 3 × 2 | Hall and side room at ground level. Landing and bedroom upstairs at 50 mm (2.80 m) via stairs. |
| Royal keep | 5 × 3 | Great hall, great chamber, kitchen, pantry and chapel at ground level. Raised gallery at 56 mm (3.14 m) via stairs. |

`BUILDING_TYPES` in `public/js/marketTerrain.js` supplies footprint and level data. Generated house lots use the ground-floor plan. In the Stage Editor, select **Two-room cottage · 5 × 4** to place it directly. Use **Generate Town** with seed **24** to see a generated cottage or select **Seeded Town · 24** from the Godot title. Export other seeds from the Stage Editor for Godot. Enable **Add a cottage upper floor** before generating, or load the **Two-story Cottage** template. In Godot, choose **Seeded Town · Upper Floor** to play the bundled seed. At a landing, use **Use cottage stairs** in the battle actions. Use Hillside House to play through an upstairs, cellar and attic, and Royal Keep to try the raised gallery.

##### Historical references

- Rochester's elevated forebuilding led through a waiting room to a portcullis, and a well shaft ran through the spine wall of the keep. Rochester's upper windows were larger and more ornate. The Royal Keep adapts these details with a screened entrance, spine-wall well and paired upper arches. [English Heritage on Rochester Castle](https://www.english-heritage.org.uk/visit/places/rochester-castle/history/description/)
- Dover's Great Tower used a deliberately long approach and paired halls and chambers. Its approach informs the change in direction between the courtyard and the keep. [English Heritage on Dover Castle](https://www.english-heritage.org.uk/visit/places/dover-castle/history-and-stories/becket-henry-dover-castle/)
- Castle Rising combines an attached stair and antechamber with a great hall, chamber, chapel and distinct service rooms. It provides the reference for giving the next playable floor a purpose and its own circulation. Its roughly 24 × 21 m footprint is larger than this compact Royal Keep. [Historic England listing for Castle Rising](https://historicengland.org.uk/listing/the-list/list-entry/1077599)

In the current playtest, follow the paved turn through the forebuilding's outer arch and take the keep gate key from the waiting room chest. Use it at the inner portcullis to enter the hall. The well gives cover while it stands. From the great hall, use **Hide roofs** and follow **Gallery stair** to the two-square gallery 3.14 m above the hall floor. The stage editor keeps the landing tiles separate for painting and the battle stacks them over the hall. A complete raised hall with chapel and service rooms remains follow-up work.

Choose **Units**, select a placed character, and add an **Opening speech** line of up to 160 characters. Lines appear above their speakers in placement order when the battle scene is ready. They follow the camera and advance automatically while the battle remains playable. The Royal Keep includes a sample exchange about the Bell.

To author a campaign, open **Scenario settings → Campaign** and choose **Add Current Stage**. Load or build another map and add it the same way. Select a source and destination, choose **Add Route**, then choose the starting stage and **Save Campaign**. **Edit Stage** reopens a saved map. Use **Update Campaign Stage** after editing it. **Play Campaign** starts the campaign and offers the linked destinations after a victory. Campaigns are stored in this browser. Each stage uses its authored roster and state.

### World and character roadmap

Develop these workstreams alongside the tech demo milestones. Their acceptance checks apply when the relevant feature enters the demo.

| Order | Workstream | Acceptance |
| --- | --- | --- |
| 1 | Masonry kit and print fit | The 3 × 2 house is playable with individual brick geometry in each wall bay and a shared roof supported by the walls and partition. Validate physical peg fit with an intact bay, a door bay and the removable roof. Layout generation belongs to the procedural stage roadmap. |
| 2 | Pastures and fields | Add fenced lots and gates, crop rows, a pasture water source, and cattle, sheep, or chickens on short paths. Check that animals avoid walls and water, respond to nearby fights and fire, and leave a usable route through the lot. |
| 3 | Sky and stealth | Add a skybox with day, dusk, night and dawn. Drive lighting from a saved stage clock with fixed turn boundaries in combat. Test that darkness helps concealment, torches reveal nearby characters, and both clients agree on detection. |
| 4 | Weight and equipment | Model body mass, carried mass, armor and boots as data. Start with load bands for movement and noise, then use the same total load for weak ice, vaults and fords. Surface the penalty and the weight breakdown in character creation and inventory. |
| 5 | Textures, animation and outfits | Retarget idle, walk, sprint, vault, ford, lockpick, throw, hit and fall to a common rig. Give spells a cast pose, release cue and impact effect, then verify the same timing in preview, local play and replay. Author earthy cloth, leather, skin and metal materials on the same UV convention. |
| 6 | Garment motion | Use secondary bones for capes, hems, hair and straps. Profile a pinned cape before choosing live cloth. Class data, ID migration and acceptance in character creation, stage editing and saved battles belong to the character creation milestone. |

Start the wardrobe with padded militia coats, a waxed scout cloak over linen, an embroidered healer’s tabard, a layered hedge-mage robe, and a leather work apron with a waist pouch. Split them into swappable base layers and accessories so silhouettes stay distinct and the same body rig can support multiple costumes. Use skinned bones and corrective shapes for bodies, with secondary motion where a part needs it.

Use Blender to author the rig, drape garments and check collisions. Export named bone or morph animations in GLB for the game. Start with a shoulder-pinned cape and check clipping during a vault, overhead cast and fall. [Blender cloth simulation](https://docs.blender.org/manual/en/latest/physics/cloth/introduction.html), [Blender glTF exporter](https://docs.blender.org/manual/en/4.4/addons/import_export/scene_gltf2.html)

The bundled Oimo engine handles rigid debris and ragdolls. If gameplay needs live cloth, test the cape in a small Babylon.js Ammo.js scene before choosing a production solver. Godot's SoftBody3D cloak example provides a standalone comparison for a desktop build. [Babylon.js cloth and anchors](https://doc.babylonjs.com/legacy/physics/softBodies/), [Godot SoftBody3D cloak example](https://docs.godotengine.org/en/stable/tutorials/physics/soft_body.html)

### Town playtest

**Generate Badlands** uses the town seed to create a desert settlement with a lake and gravel streets. The terrain palette includes sand, deep lake water and freezeable shallows. Pick cobblestone or gravel with the Road tool. Under **Scenario settings**, set **Playtest weather** to Snow to test falling flakes.

Ice Lance freezes empty shallows within range and sight. Ice holds the first crossing. The next step onto the same tile cracks it, and unused ice melts after three round transitions. A rescued unit loses up to 6 HP, keeps at least 1 HP, and loses one square of movement through the next round. Fireball can ignite grass, woodland, and building floors. Fire can spread downwind between rounds, damages units starting their turn on it, and wears down nearby supports. Rain shortens its duration.

Standing walls, windows, and doorways carry roof load according to their remaining HP. A direct Fireball can do more structural damage than scattered impact. When the supports fall below the roof load, the roof comes down, weak supports can fail, and the simulated debris falls separately from the deterministic battle rules. The editor and playtest use the same kit models.

Quick Battle, Story Mode, Custom Campaign, and hosted multiplayer use the same seeded town generator and terrain rendering as the Stage Editor. Stage 1 defaults to town seed `24`. Open the title page with `?seed=25` to match an alternate editor town in the first battle. Use `?scenario=market-road` to play the authored Market Road layout. Weather still affects combat, and kit rivers keep their terrain through snow rounds.

The battle HUD puts party HP below the map and shows the current actor followed by each remaining turn in the round. **Skip Turn** ends the active local unit’s turn before or after moving. **Haste** advances an ally who has yet to act. A hit with **Ice Lance** sends a surviving target with a pending turn to the back. Each unit still acts at most once per round, and the next round returns to Speed order.

Open **Stage Editor** from the main menu. **Start a map** contains blank board sizes, seeded towns, terrain generation, and sample stages. Change tools to paint terrain or place buildings, units, and props. Drag to orbit without changing the board. Use **File** to save or load stages in this browser, or download JSON for the tabletop exporter. **Test Scenario** opens the current stage, and **Return to Stage Editor** brings back the draft.

The [OpenSCAD kit and shared tabletop rules](terrain-kit/README.md) include the river bridge, brick panels, and yard fence.

Choose **Stage Editor → Load Market Road → Test Scenario**. The template includes a road junction, an open market, a workshop, a storehouse and tree stands. **Move current unit** selects a legal destination while canvas picking is being refined. **Return to Stage Editor** keeps your stage edits, and the editor's **Main Menu** goes back to the title screen.

Choose **Generate Town** with seed `24` for a 16 × 16 river town, then try seed `25` to compare the river, ridges, roads, and lots. Both start the teams on opposite sides of the river. In **Test Scenario**, advance along the road to cross the bridge, enter a roadside building, or try a ford where a single water square separates two clear banks. The editor saves the seed along with the complete board, including any edits. **Download JSON** supplies the same layout to the tabletop exporter.

The bundled skinned character models use procedural walk, cast, strike and recoil clips and are sized to a 32 mm standing figure on the kit's 50 mm square. In a generated town, choose **Hide roofs** to see the two furnished rooms of the masonry house. In the editor, **Buildings** offers either a **House · 3 × 2** or a **Cottage · 1 × 1**. For the house, give the center square of the front row and leave a clear approach for each exterior door.

- Procedurally generated battle stages (terrain clusters: grass, forest, water, mountain, lava, crystal)
- **3D terrain models** — handcrafted OBJ tiles bundled in `public/models/terrain/` replace
  the procedural boxes at runtime (grass, forest, water, mountain, road have distinctive shapes)
- **3D character models** — handcrafted OBJ models bundled in `public/models/character/` replace
  the procedural cylinder + sphere at runtime; each class has a distinctive silhouette and each
  unit is coloured by its race at load time
- 4 playable **races** — Human, Elf, Dwarf, Beastkin — each with unique stat bonuses
- 4 **classes** — Warrior, Mage, Archer, Healer — with 2 skills each
- Turn-based tactical combat on a 10 × 10 grid
- BFS movement range & line-of-range targeting
- EXP and levelling system (scales with stage difficulty)
- Enemy AI that moves toward the nearest ally and attacks
- Oimo.js ragdoll physics on unit defeat
- anime.js animated UI: damage numbers, HP bars, level-up, screen transitions

## Gridless prologue experiment (opt-in)

An experimental, separate slice of *The Niche in the Rain* on branch `experimental/gridless-traversal`. It does not touch Story Mode, saves, stage JSON, tabletop, multiplayer or the editor.

- Code: `public/js/gridless.js` (continuous positions, radius-aware navigation, explicit passages, commands, turn scheduler, story director, checkpoints), `public/js/gridlessUI.js` (Babylon scene + HUD), `public/css/gridless.css`, tests in `tests/gridless.test.cjs`.
- Stable IDs: niche `stillbell-niche`, breach `ruin-outer-wall-breach`.
- Checkpoint: `localStorage['tactics-bell.experimental.gridless-prologue.v1']` (readable JSON, schema `tactics-bell.gridless-prologue`, version 1). The legacy `tactics-bell-save` key is never touched.
- Try it: title screen → **Gridless Prologue (experimental)**. Click the ground to walk and the glowing niche to take the Stillbell. On contact (or **Engage**) combat starts in place. Click to move within the displayed budget, click an enemy or **Attack nearest**, then select **End turn**. When the Stillbell opens the breach, choose **Save checkpoint**, reload the page, select **Resume Gridless Checkpoint**, and click the breach.
- Camera controls match the battle view. Drag to orbit, right-drag to pan in **Free Cam**, and scroll or pinch to zoom. **Follow Alina** tracks her movement. Switching back to **Free Cam** restores the previous view. **Reset view** fits the current area.
- After escaping to the forest, follow the marked downhill road to **Smoke Over Alderbrook**. The ambush starts after the opening dialogue. Use the stone trough for cover and spend an action near Tomas to escort him before the fire kills him. Defeat the raiders or survive the Stillbell's emergency activation to resolve the ambush. Checkpoints preserve health, the Stillbell, initiative and Tomas's outcome. Older forest and inn-lane checkpoints still work.
- **Gridless Market Road** loads the Stage Editor's original Market Road layout. Click through the market's west doorway, choose **Breach wall**, and click the east wall from within 5 m. A hit removes one point of structural HP. At zero HP, the wall clears from movement and sight. **Save checkpoint** stores the changed walls and player position separately from Story Mode. Select **Resume Market Road** after reloading.
- **Gridless Hillside House** loads the Stage Editor's authored ground area, cellar, upper floor, attic, and cave. Click a passage marker or select its named route. Pick up the lockpick kit in the hall and click the pantry door from nearby to reach the cellar stairs. Save on any floor and select **Resume Hillside House** to restore that area, position, collected items, and unlocked doors. This exploration preview shows the current floor on its own.
- **Gridless Royal Keep** loads the authored keep grounds, waiting room, inner portcullis, and raised gallery. Follow the paved approach, take the key from the waiting room, and click the inner portcullis from nearby. The matching key opens it without a roll. Select **Gallery stair → Raised gallery** to climb from the hall. **Resume Royal Keep** restores the current floor, collected key, and unlocked gate. The keep exploration preview displays one floor at a time.
- **Gridless Bellmarch** loads the authored district and dusk audience quest. Click the ground to explore or choose a destination and select **Walk**. Follow the market lead to the archive, then visit the estate gate. Use **Wait until 18:00** when you arrive early. The audience runs from **18:00 to 20:00**. **Resume Bellmarch** restores the current position, district clock, and quest step, which also determines whether the gate is open. This preview covers district traversal and the audience rather than the full legacy district simulation.
- **Gridless Rooftop Drill** loads the authored street, roof deck, ladder, and Archer and Mage spawns. Use **Street ladder → Roof deck** on the Archer's turn to climb, then end the turn to let the Mage fire. Fireball can break the existing supports. When they fail, the deck and its ladder route disappear, and roof occupants fall and take damage. Save and resume to preserve the damage, landing positions, and turn. Ranged attacks measure distance in three dimensions, walls and the deck can block shots, and window cover raises the hit DC.
- **Gridless Roof Gap Drill** loads the authored two-deck layout and both ladders. Start as the Archer on the west deck, then select **Jump to East roof (4 m)**. The jump option appears at an authored edge and requires a clear landing on the same level. When the Mage collapses a deck, its ladder disappears and jumps to that deck are disabled. **Resume Roof Gap Drill** restores the current deck, movement budget, and collapsed supports.
- Known gaps: no real-time-with-pause scheduler (commands are scheduler-agnostic so one can be added), no weapon triangle/burn/stun/heal, square-inflated collision footprints, one hand-built area set, no full campaign conversion.

## Terrain Models

Handcrafted OBJ tile models are bundled in `public/models/terrain/` and loaded
automatically at runtime via the vendored OBJ loader.  Each terrain type has a
distinctive geometric shape:

| Terrain  | File                   | Shape                              |
|----------|------------------------|------------------------------------|
| Grass    | `terrain-grass.obj`    | Flat slab (1.0 × 0.14 × 1.0)      |
| Forest   | `terrain-forest.obj`   | Slab + 4 corner tree pyramids      |
| Water    | `terrain-water.obj`    | Thin flat slab (1.0 × 0.04 × 1.0) |
| Mountain | `terrain-mountain.obj` | Tall square pyramid (0.6 units)    |
| Road     | `terrain-road.obj`     | Slab + raised kerb strips          |

Lava and Crystal tiles continue to use procedural coloured geometry.  If a
model file is absent or fails to load the tile silently keeps its fallback box.

See `public/models/terrain/README.md` for coordinate conventions and scale notes.

## Character Models

Handcrafted OBJ character models are bundled in `public/models/character/` and
loaded automatically at runtime.  Each class has a distinctive silhouette; the
unit's race colour is applied as the albedo at load time.

| Class   | File                     | Distinctive feature              |
|---------|--------------------------|----------------------------------|
| Warrior | `character-warrior.obj`  | Wide armoured body + boxy helmet |
| Mage    | `character-mage.obj`     | Narrow robe + pointed hat        |
| Archer  | `character-archer.obj`   | Slim body + bow stave            |
| Healer  | `character-healer.obj`   | Medium body + tall staff         |

If a model file is absent or fails to load the unit silently keeps its
procedural cylinder + sphere appearance.

See `public/models/character/README.md` for coordinate conventions and scale notes.

## Development (hot-reload)

```bash
bun --watch server.js      # auto-reloads on file changes (Bun)
# -- or --
node server.js             # standard Node, restart manually
```

Change `PORT` via environment variable:

```bash
PORT=3000 bun server.js
PORT=3000 node server.js
```

## Cloud Deployment

### GCP Cloud Run (recommended)
```bash
gcloud run deploy tactics-bell \
  --source . \
  --region us-central1 \
  --allow-unauthenticated
```

### GCP App Engine Flex
```bash
gcloud app deploy app.yaml
```

### Azure Container Apps
```bash
az containerapp up \
  --name tactics-bell \
  --source . \
  --ingress external --target-port 8080
```

### Docker (local / any platform)
```bash
docker build -t tactics-bell .
docker run -p 8080:8080 tactics-bell
```
