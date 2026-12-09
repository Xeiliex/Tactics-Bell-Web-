# Tactics Bell Godot port handoff

The objective is 1:1 parity with the Babylon game before extending Godot. The browser implementation and its tests define the expected behavior. The milestone order is in the README under **Godot migration milestones**.

## What is playable

- Godot project at `public/street-lab/project.godot`. **Start market skirmish** runs the Blender street. **Open Stage Editor JSON** loads authored stages, including `market-patrol.json` and `royal-keep.json`, with player, AI allies, and enemies. Paired stairs and other links are legal routes. Raised landings use their authored height, while ordinary separate areas keep their editor positions. Cross-area direct fire remains blocked.
- The port has orbit, pan, zoom and player follow, class/race/background stats, initiative, movement, skill targeting, AI skill selection, cover, and shared damage math. The active unit's selector lists learned skills and filters targets by side, range, sight, and turn eligibility. The Traveler has rigged idle and walk clips. Other figures still use capsules.
- The roster catalog preserves the browser's complete skill metadata. Godot resolves physical, magic, healing, and initiative skills; healing caps at maximum HP; Haste advances a pending ally; Ice Lance delays a surviving target; Bash stuns; Fireball keeps its terrain effects; and encounter-limited skills can be used once per unit. AI selects learned attacks, can Haste a pending ally, and seeks legal ranged positions.
- Stage Editor roof decks import as elevated walkable tiles. Height-aware ranged sight works between distinct roofs and between a roof and the street; damaged supports collapse the deck, remove its routes, and drop occupants for six HP per level onto the first clear lower or adjacent tile.
- Fireball now applies direct property damage, three turns of personal burn, and tile fire on flammable ground. Tile fire damages exposed units at turn start, chips nearby property at a round boundary, spreads once downwind per newly lit tile, and expires. Rain suppresses spread and shortens fire life. Godot displays burning tiles with emissive markers.
- Weather uses the browser catalog for hit and movement modifiers and rain's lava cooling. Select an unoccupied shallow-water tile and choose **Freeze selected shallows** with a character who has learned Ice Lance. Ice lasts three rounds or breaks on the second crossing. The unit takes nonlethal cold damage and loses one movement while soaked.

## Verification

- Run `node tools/build-street-lab.cjs` in the game repo to regenerate browser-derived data and reference damage fixtures.
- Run Godot with `--headless --path public/street-lab --editor --import` and then `--headless --path public/street-lab -- --smoke-test`. Use a fresh temporary project copy when the developer's Godot editor is open or runs a different version, so its import cache stays independent. In a restricted shell, add `--log-file` pointing at a writable temporary file.
- Keep `node --test tests/*.test.cjs` green. The Godot smoke test prints separate lines for damage parity, fire aftermath, camera, group initiative, class skills and AI, roof-deck behavior, and stage import.

## Pick up here

The roof-deck and learned-skill/AI milestones are implemented and covered by the Godot smoke test. Coverage includes clear and blocked cross-level sight, support-load collapse and falls, healing, initiative changes, stun, encounter limits, UI target selection, and AI ranged repositioning. The importer still rejects district builds; ordinary linked rooms and Royal Keep's raised gallery remain supported. Next, close the district-data gap and port civilian splash/evacuation and collateral HUD behavior before moving on to Story Mode, inventory and saves, and multiplayer. Imported stages still use simple geometry. Babylon remains the behavior reference, and these Street Lab checks do not establish full parity or mark those remaining roadmap rows done.
