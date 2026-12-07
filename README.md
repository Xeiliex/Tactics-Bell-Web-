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

The splash restores up to 6 HP to living units on the impact square and its four orthogonal neighbors, including enemies. A solid wall can block the splash. Cancel targeting to keep the potion. Inventory in this playtest belongs to the unit for the current battle. Equipment, trading, and campaign inventory saves are follow-up work.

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
| 3 | Houses and room layouts | Next. Generate footprints, connected rooms, floor links, furniture and rear exits. Keep landings and door approaches clear. Verify a playable route from the street to each generated floor. |
| 4 | Cave topology | Generate irregular chambers and bends with reachable entrances and encounter positions. Place gates, usable loot and keys. Verify that required keys are reachable before their own gates and that there is a valid route to each encounter. |
| 5 | Rendering and camera | Improve cave lighting and rock variation, then add floor isolation and camera transitions. Revisit Follow and Action Cam through stairs, narrow cave bends, and destructible doorways using the camera acceptance list. |
| 6 | Tabletop parity | Export labeled floor sections, paired passage markers and a parts list. Play the same seed digitally and on the physical table to compare routes, lock actions, cover and damage. |

Unit tests start with occupancy and passage rules, lock resolution and replay, deterministic layout, and generated map reachability. Acceptance starts with the Hillside route from the street to the cellar key and cave gate, then adds an upper-floor and attic round trip, a Fireball breach with collateral, and a physical build from the same scenario JSON.

### World and character roadmap

| Order | Workstream | Acceptance |
| --- | --- | --- |
| 1 | House-sized footprints and masonry | Start with a 3 × 2 house with a hall and side room, then add larger footprints and connected stories. Use the loose-brick OpenSCAD prototype to prove peg fit, lintels and removable wall sections. In game, retain individual brick geometry and use stable support IDs so a breach updates sight and movement and transfers load to adjacent supports. |
| 2 | Pastures and fields | Add fenced lots and gates, crop rows, a pasture water source, and cattle, sheep, or chickens on short paths. Check that animals avoid walls and water, respond to nearby fights and fire, and leave a usable route through the lot. |
| 3 | Sky and stealth | Add a skybox with day, dusk, night and dawn. Drive lighting from a saved stage clock with fixed turn boundaries in combat. Test that darkness helps concealment, torches reveal nearby characters, and both clients agree on detection. |
| 4 | Weight and equipment | Model body mass, carried mass, armor and boots as data. Start with load bands for movement and noise, then use the same total load for weak ice, vaults and fords. Surface the penalty and the weight breakdown in character creation and inventory. |
| 5 | Textures, animation and outfits | Retarget idle, walk, sprint, vault, ford, lockpick, throw, hit and fall to a common rig. Give spells a cast pose, release cue and impact effect, then verify the same timing in preview, local play and replay. Author earthy cloth, leather, skin and metal materials on the same UV convention. |
| 6 | Extensible classes and garment motion | Load classes from a validated catalog with progression, stats, skills, gear restrictions and animation references. Migrate existing class IDs and prove a new class appears in creation, stage editing and saved battles. First animate capes, hems, hair and straps with secondary bones, then profile a pinned cloth cape before committing to runtime garment simulation. |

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

The bundled skinned character models use procedural walk, cast, strike and recoil clips and are sized to a 32 mm standing figure on the kit's 50 mm square. Generated lots currently use single-room footprints, with some rear doors and fenced yards. Hillside House remains the reference for multi-room layouts.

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

