# 🗺️ Tactics Bell - Product Roadmap

**Last Updated:** December 7, 2026  
**Current Phase:** Polishing & Core System Enhancements  
**Design Vision:** Dark fantasy tactical combat with Fire Emblem/D&D mechanics, 80% tactical depth at 10% complexity

---

## 📋 Roadmap Overview

This roadmap **organizes open issues into prioritized phases** to deliver a cohesive player experience. It aligns with the [README.md](./README.md) camera roadmap and assumes:
- **Phase 1-2 Editor**: Complete (see [PHASE1-2-SUMMARY.md](./docs/archive/PHASE1-2-SUMMARY.md))
- **Core Game Features**: Mostly complete (see [TACTICS_BELL_STATUS_REPORT.md](./TACTICS_BELL_STATUS_REPORT.md))
- **Camera System**: Foundational features present (Free Cam, Follow, Action Cam - see README battle camera roadmap)
- **Focus**: Polish, performance, and tactical depth improvements

---

## 🎯 Phase 3: UI Polish & Gameplay Refinement (Q4 2026)

**Goal:** Create unified, polished player experience with all UI elements aligned and working flawlessly. Integrate camera system with battle UI.

### #68: Create Unified Fantasy UI ⭐ HIGH PRIORITY
**Status:** 🟢 Implemented
**Effort:** Small | **Impact:** High  
**Owner:** Copilot (CSS) + Designer (review)

**What:**
- Fix party panel overlap with unit info display
- Unify color palette (remove duplicate CSS variables)
- Align menu layout and spacing (vertical stacking issue)
- Add consistent gold/cyan/purple theming across all UI panels
- Ensure camera controls UI integrates seamlessly with battle UI

**Why:**
- Current UI has visual inconsistencies that break immersion
- Party panel overlaps unit details, making gameplay harder
- Color palette has duplicates and undefined variables
- Camera UI (Free Cam, Follow, Reset, Action Cam buttons) needs consistent theming

**How:**
- Modify `public/css/style.css` (5 CSS rules, ~40 lines)
- Add fallback CSS variables for consistency
- Party panel: scrollable with `max-height` constraint
- Unit panel: enhanced with gold border + shadow
- Ensure camera control buttons match dark fantasy theme

**Definition of Done:**
- [ ] PR merged to main
- [ ] Party panel no longer overlaps unit info
- [ ] All UI panels use consistent color palette
- [ ] Camera UI controls styled consistently
- [ ] Mobile responsive tested (320px-768px)
- [ ] No breaking changes to HTML structure

**Acceptance Criteria:**
- Visual consistency across all UI panels and camera controls
- Party panel handles overflow gracefully
- Mobile viewports work correctly
- Camera controls are readable and accessible

---

### #47: Improve the Battle System
**Status:** 🟢 Implemented
**Effort:** Medium | **Impact:** High  
**Owner:** Copilot (implementation) + Designer (balance)

**What:**
- Weapon Triangle: Physical ×1.25 vs Arcane, Arcane ×1.25 vs Holy, Holy ×1.25 vs Physical
- Encounter Skills: One powerful ability per unit per battle (D&D 4e style)
- Terrain-based Counter-Attacks: Mountain tiles grant 30% counter-attack chance (D&D 3e flavor)

**Why:**
- Current combat is too simple; tactical depth is minimal
- Weapon Triangle adds strategy without complexity (learnable in 1 minute)
- Encounter Skills encourage meaningful ability choices
- Terrain mechanics reward positioning

**How:**
- Weapon Triangle: Damage multiplier in combat calculation (3-way RPS)
- Encounter Skills: Global cooldown per battle (can use once)
- Counter-Attacks: Passive proc from terrain type

**Definition of Done:**
- [ ] PR #74 merged
- [ ] All three systems functioning in battle
- [ ] Weapon Triangle displays correctly in UI
- [ ] Encounter Skills have clear cooldown visuals
- [ ] Playtested 5+ matches for balance

**Acceptance Criteria:**
- Weapon advantages/disadvantages clear and consistent
- Counter-attacks trigger correctly on mountains
- Encounter Skills feel powerful and meaningful

**Blockers:** None — ready to merge PR #74

---

### #39: Clean up Party UI
**Status:** 🟢 Implemented
**Effort:** Small | **Impact:** Medium  
**Owner:** Copilot (implementation) + Designer (UX direction)

**What:**
- Consolidate duplicate/redundant party display elements
- Improve party member card layout and spacing
- Add visual hierarchy (highlight current player, show status indicators)
- Ensure consistent styling across party list and battle display

**Why:**
- Party UI is cluttered after multiple iterations
- Players struggle to quickly identify key info (health, status effects)
- Current design doesn't emphasize important state changes

**How:**
- Review and consolidate party card CSS
- Add status badges (stunned, poisoned, buffed)
- Implement hover states for party members
- Align with unified fantasy theme from #68

**Definition of Done:**
- [ ] Party card layout is clean and unambiguous
- [ ] Status effects visible at a glance
- [ ] Hover interactions provide useful info (damage calc, range preview)
- [ ] Mobile layout tested

**Acceptance Criteria:**
- Players can identify any party member's status in <1 second
- No visual clutter or unused space
- Consistent with #68 theme and palette

**Dependencies:** #68 (Unified UI) — wait for color palette finalization

---

## 🚀 Phase 4: Performance & Asset Loading (Q4 2026 - Q1 2027)

**Goal:** Ensure fast asset loading and smooth gameplay across all devices. Enable seamless match progression.

### #48: Ensure Players Can Get Into Game
**Status:** 🟢 Implemented
**Effort:** Medium | **Impact:** Critical  
**Owner:** Copilot (implementation) + Designer (UX)

**What:**
- Optimize model and asset loading speed
- Implement loading screens with progress indicators
- Add asset preloading and caching strategies
- Ensure full match playable after asset load complete

**Why:**
- Current asset loading may be slow on mobile/low-end devices
- Players need visual feedback during load (progress bar)
- No feedback = perceived hang/crash
- **Goal: Full playable match after PR #74 + #68**

**How:**
- Profile asset load times with DevTools
- Implement progress tracking in WebSocket handler
- Add loading screen with progress bar + spinner
- Cache models in localStorage where possible
- Lazy-load non-critical assets

**Definition of Done:**
- [ ] Load time < 3 seconds on 4G mobile
- [ ] Load time < 1 second on desktop broadband
- [ ] Loading screen shows progress (0-100%)
- [ ] No silent failures — all errors logged
- [ ] Match playable immediately after progress bar fills

**Acceptance Criteria:**
- Asset load time measured and <3s mobile / <1s desktop
- Progress bar smooth and accurate
- No game freezing during load
- Match starts immediately when progress completes

**Blockers:** None — can start immediately

---

### #50: Animation and Rigs
**Status:** 🟢 Implemented
**Effort:** High | **Impact:** High  
**Owner:** Copilot (implementation) + Asset team (models)

**What:**
- Get character animations working (idle, walk, attack, spell cast)
- Add weapon animations (sword swing, bow draw, staff cast)
- Enable particle effects for spells and abilities
- Sync animations with combat state machine

**Why:**
- Currently characters stuck in T-pose (cosmetic issue)
- Animations immerse players in battle
- Spell effects are critical feedback for ability execution
- Combat feels stiff without weapon/character movement

**How:**
- Apply animation clips from Babylon.js to character models
- Trigger animations based on combat events
- Sync spell particles with ability execution
- Queue animations smoothly (no clipping)

**Definition of Done:**
- [ ] Character walk/idle animations play correctly
- [ ] Attack animations trigger on weapon hit
- [ ] Spell cast animations play + particles visible
- [ ] Animations sync with network latency (smooth on 100ms+ ping)
- [ ] No animation clipping or frame drops

**Acceptance Criteria:**
- All character states have matching animations
- Weapon animations visible on-screen
- Spell effects visible and not distracting
- 60 FPS maintained during combat (desktop)

**Dependencies:** #48 (asset loading) — animations must load before battle starts

---

## 📊 Phase 5: Testing & Quality Assurance (Q1 2027)

**Goal:** Establish feature parity, test coverage, and release readiness.

### #54: Feature Summary and Test Builds
**Status:** 🟢 Implemented
**Effort:** Medium | **Impact:** High  
**Owner:** Designer (documentation) + QA (testing)

**What:**
- Document all implemented features with use cases
- Create automated test builds for CI/CD validation
- Build test playbooks for each feature
- Establish QA baseline for regression testing

**Why:**
- Current feature set is undocumented
- No automated test builds = manual testing overhead
- Release risk without validated baseline
- **Phase gates: Can't release without this**

**How:**
- Create FEATURES.md documenting every system
- Set up GitHub Actions for automated builds
- Create test scenario library in scenario editor
- Build manual playtest checklists
- Track test results in GitHub Projects

**Definition of Done:**
- [ ] FEATURES.md lists all systems with examples
- [ ] Automated build runs on every push
- [ ] 10+ test scenarios in scenario library
- [ ] Playtest checklist published
- [ ] All features tested before release

**Acceptance Criteria:**
- Features clearly described and discoverable
- Build automation runs in <5 minutes
- Test scenarios cover all major systems
- Zero unvalidated features before release

**Blockers:** Waits for #68, #47, #48, #50 to stabilize

---

## 🎨 Phase 6: Visual Polish (Q1 2027)

**Goal:** Maximize visual fidelity and consistency with dark fantasy theme.

### #28: Implement Anti-Aliasing for Graphic Clarity
**Status:** 🟢 Implemented
**Effort:** Small | **Impact:** Medium  
**Owner:** Copilot (implementation)

**What:**
- Enable MSAA (Multi-Sample Anti-Aliasing) in Babylon.js
- Configure post-processing for edge smoothing
- Test on mobile GPUs for performance impact

**Why:**
- 3D models may have jagged edges on low resolutions
- Anti-aliasing is a quick visual improvement
- Babylon.js has built-in MSAA support

**How:**
- Enable `engine.createRenderingContext()` with MSAA
- Configure `engine.antialias = true`
- Benchmark performance impact
- Adjust MSAA level if needed (2x, 4x, 8x)

**Definition of Done:**
- [ ] Anti-aliasing enabled in production build
- [ ] Desktop performance unaffected (<1% overhead)
- [ ] Mobile performance acceptable (>30 FPS)
- [ ] Visual improvement confirmed by team

**Acceptance Criteria:**
- Model edges are smooth and clean
- No performance regression on target devices
- Game feels more polished

**Dependencies:** None — can be done anytime

---

### #15: Add Particles.js for Spell Animations
**Status:** 🟢 Implemented
**Effort:** Medium | **Impact:** Medium  
**Owner:** Copilot (implementation) + Designer (direction)

**What:**
- Integrate particles.js for spell effect generation
- Create particle templates for each spell type (fire, ice, holy, arcane)
- Sync particle timing with spell cast animations
- Optimize particle count for mobile performance

**Why:**
- Spell effects are critical visual feedback
- Particles.js provides lightweight particle system
- Current implementation missing visual feedback
- Spells feel flat without effects

**How:**
- Load particles.js library
- Define particle templates per spell school
- Trigger particles on spell cast event
- Adjust particle count based on device capability

**Definition of Done:**
- [ ] Particles.js integrated
- [ ] 4+ spell effect templates created (fire, ice, holy, arcane)
- [ ] Particles sync with cast animation
- [ ] Mobile optimization complete (<30% GPU impact)
- [ ] Visual effects reviewed by designer

**Acceptance Criteria:**
- Spells have visible, satisfying effects
- Particles don't cause frame drops
- Effects are thematic to spell type
- Performance acceptable on all target devices

**Dependencies:** #50 (animations) — effects sync with cast animations

---

## 📈 Phase 7: Content Expansion (Q2 2027+)

**Goal:** Increase game depth and replay value with new content.

### Future Issues (Placeholder)

- **Campaign/Story Mode** — Single-player progression (Phase 1-2 editor prepares for this)
- **Advanced Terrain Variations** — Lava, bridges, water crossings (3+ new tile types)
- **Boss Encounters** — Special AI, unique abilities, loot drops
- **Character Progression** — Leveling, skill trees, equipment upgrades
- **Competitive Leaderboards** — Track player ratings, seasonal rewards
- **Mod Support** — Allow community scenarios and balance changes

---

## 🔄 Dependency Graph

```
Phase 3: UI Polish
├─ #68: Unified UI ✅ Ready for PR
│  ├─ #39: Clean up Party UI
│  └─ #47: Battle System (Weapon Triangle/Encounter/Terrain)
│
Phase 4: Performance
├─ #48: Asset Loading ⬜ Not blocked
├─ #50: Animations (depends on #48)
│
Phase 5: Testing
├─ #54: Feature Summary (waits for #68, #47, #48, #50)
│
Phase 6: Polish
├─ #28: Anti-Aliasing ⬜ Not blocked
├─ #15: Particles (depends on #50)
│
Phase 7: Expansion
└─ Story/Campaign, Leaderboards, Mods (waits for Phase 5 completion)
```

---

## 🎯 Recommended Execution Order

**To ship a polished, playable game by end of Q4 2026:**

| Priority | Issue | Why | Timeline |
|----------|-------|-----|----------|
| **1** | #68: Unified UI | High impact, unblocks visual consistency | Now (1-2 days) |
| **2** | #47: Battle System | Core gameplay depth, ready to merge | Now (1-2 days) |
| **3** | #39: Clean Party UI | Builds on #68, improves readability | 1 week |
| **4** | #48: Asset Loading | Critical path blocker for playable build | 1 week |
| **5** | #50: Animations | High impact, depends on #48 | 2 weeks |
| **6** | #54: Feature Summary | QA baseline before release | 2 weeks |
| **7** | #28: Anti-Aliasing | Quick polish, low risk | 1 day |
| **8** | #15: Particles | Visual polish, depends on #50 | 1 week |

**Projected Completion:** End of December 2026 (8-9 weeks)

---

## 📊 Success Metrics

**Phase 3 Completion:**
- ✅ All open issues (#68, #47, #39) resolved
- ✅ Unified fantasy theme applied across UI
- ✅ Weapon triangle + encounter skills + terrain mechanics working
- ✅ Party UI consolidated and uncluttered

**Phase 4 Completion:**
- ✅ Asset load time <3 seconds mobile, <1 second desktop
- ✅ All character/weapon animations playing
- ✅ Spell effects visible and performant
- ✅ Full match playable without freezing

**Phase 5 Completion:**
- ✅ All features documented in FEATURES.md
- ✅ Automated build passing
- ✅ 10+ test scenarios validated
- ✅ Zero unvalidated features before release

**Phase 6 Completion:**
- ✅ Graphics antialiased and clean
- ✅ Particle effects visible and thematic
- ✅ Game "feels polished" (subjective but target)

---

## 🛠️ Implementation Notes

### Cross-Phase Coordination
- **Designer (you):** Direction, balance, UX review, visual sign-off
- **Copilot:** Implementation, testing, documentation, PR submission
- **Workflow:** Coordinate via GitHub PRs with detailed review comments

### No Duplicate Work
- **Editor (Phase 1-2):** Documented separately in [PHASE1-2-SUMMARY.md](./docs/archive/PHASE1-2-SUMMARY.md)
- **Status Snapshot:** Current state in [TACTICS_BELL_STATUS_REPORT.md](./TACTICS_BELL_STATUS_REPORT.md)
- **This Roadmap:** Forward-looking phases and sequencing only

### Design Guidelines
- **Theme:** Dark fantasy (maintain existing aesthetic)
- **Complexity:** 80% tactical depth at 10% complexity (learnable systems)
- **Performance:** 60 FPS desktop, 30 FPS mobile minimum
- **Accessibility:** WCAG AA compliant, mobile-responsive

---

## 📞 Questions or Adjustments?

If you'd like to:
- **Reorder priorities** — Let me know which phase matters most
- **Add/remove issues** — Point to GitHub issue number
- **Adjust timelines** — Provide effort estimates
- **Change design direction** — Update theme/complexity goals

I'll update this roadmap and keep us aligned! 🎮
