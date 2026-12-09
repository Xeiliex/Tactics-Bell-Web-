# Godot rooftop milestone

- [x] Trace imported roof-deck data, combat sight, and damage/collapse behavior against the Babylon implementation and tests.
- [x] Implement roof-deck import, cross-level rooftop sight, collapse, and falls in Godot without changing existing linked-room behavior.
- [x] Add focused regression coverage for roof support, blocked/clear sight, collapse, and falling units.
- [x] Run browser tests and the Godot import/smoke checks; record any unavailable tooling or remaining gap below.

## Review

Verified with 31 passing Node tests and Godot 4.7.2 editor import plus headless smoke tests, including adjacent landing and no-landing defeat. The no-landing fixture keeps the full roof support footprint passable and blocks the remaining landing options with terrain or occupied tiles. District imports remain intentionally unsupported.

## Godot combat-skill and AI parity (complete)

- [x] Compare the Godot combat loop and skill catalog with Babylon's targeting, effects, and AI selection.
- [x] Resolve every current catalog skill type through validated targets, browser-compatible effects, and action limits.
- [x] Expose each active unit's learned skills and valid ally/enemy targets in the Godot controls.
- [x] Extend AI to select its learned skills and useful movement positions instead of only using basic melee attacks.
- [x] Add Godot smoke regressions for offensive skills, healing, Haste, stun, Ice Lance, encounter limits, and AI skill use.
- [x] Run Godot 4.7.2 editor import/smoke tests and the browser suite; update the handoff with remaining parity gaps.

## Review

Verified with a fresh Godot 4.7.2 editor import and headless smoke run, plus `node --test tests/*.test.cjs` (31 passing). Removed an obsolete target-list rebuild found by the UI smoke assertion; skill targets now remain filtered and the action button tracks whether a valid target exists. This completes the skill/AI slice only. District imports, civilian splash and evacuation, collateral HUD parity, Story Mode, inventory and saves, multiplayer, and richer stage geometry remain.
