# 🎭 Dialogue System - Implementation Plan

**Status:** Planning  
**Agent:** Copilot (dialogue/NPC system)  
**Other Agent:** Working on speech bubbles  
**Timeline:** Execute in parallel, integrate at end

---

## 📋 System Overview

The dialogue system is a **hybrid approach** that integrates with the existing story system:

### Existing Systems (DO NOT DUPLICATE)
- ✅ **Story Mode** (`story.js`): 4-chapter campaign with opening/closing cutscenes
- ✅ **Battle Events** (`story.js`): Turn-based and HP-based dialogue triggers
- ✅ **Speech Bubbles** (`scene.js`): In-battle character speech with auto-positioning
- ✅ **Cutscenes** (`ui.js`): Full-screen dialogue with chapter titles

### New Systems to Build
1. **NPC World System** - Standalone NPCs with branching dialogue
2. **Enhanced Combat Banter** - Improved in-battle taunts and reactions
3. **Dialogue UI Polish** - Better speech bubble rendering and positioning

---

## 🎯 Scope & Integration

### What We're Building

#### 1. NPC World Dialogue System
**Purpose:** NPCs in towns/hubs with branching conversation trees

**Structure:**
```javascript
// world-npc.js
var WORLD_NPCS = {
  'merchant-luna': {
    name: 'Luna the Merchant',
    location: 'Bellmarch Town',
    dialogue: {
      // Dialogue tree: branching responses based on player choices
      'greeting': {
        speaker: 'Luna',
        text: 'Welcome! Interested in supplies?',
        choices: [
          { text: 'Tell me about the cult', next: 'cult-info' },
          { text: 'What do you sell?', next: 'shop-info' },
          { text: 'Never mind', next: null }
        ]
      },
      'cult-info': { ... },
      'shop-info': { ... }
    },
    state: { visited: false, choices: {} }
  }
}

// Store NPC state per game session
class NPCManager {
  constructor(game) { this.game = game; this.npcState = {}; }
  startDialogue(npcId, nodeId) { ... }
  recordChoice(npcId, choice) { ... }
  getNPCState(npcId) { return this.npcState[npcId]; }
}
```

#### 2. Enhanced Combat Banter
**Purpose:** More dynamic in-battle dialogue with responses to player actions

**Enhancement Ideas:**
- Weapon triangle reactions: "Their blade is strong, but ours cuts deeper!"
- Counter-attack taunts: "Ha! You'll have to do better than that!"
- Low HP warnings: "I can't hold much longer!"
- Victory quips: "One down! Stay focused!"

**Structure:** Extend `story.js` battleEvents with:
- Weapon/terrain triggers
- Counter-attack responses
- Stat-based dialogue (low HP, high damage, etc.)

#### 3. Speech Bubble & Cutscene Polish
**Purpose:** Better visual presentation and positioning

**Improvements:**
- Smooth fade-in/out animations
- Better positioning for clustered units
- Multiple bubbles on screen at once
- Narrator vs character styling differences

---

## 📝 Implementation Steps

### Phase 1: Core NPC System (Day 1)
- [ ] Create `world-npc.js` with WORLD_NPCS data structure
- [ ] Create `NPCManager` class to track state
- [ ] Create `npc-dialogue-ui.html` screen
- [ ] Connect NPC dialogue UI to game flow
- [ ] Test basic NPC conversation

### Phase 2: Dialogue UI (Day 1-2)
- [ ] Build dialogue choice UI (radio buttons or choice buttons)
- [ ] Implement branching logic (following choices through tree)
- [ ] Add state persistence (remember NPC choices across game sessions)
- [ ] Style UI to match fantasy theme

### Phase 3: Enhanced Combat Banter (Day 2)
- [ ] Extend battleEvents with weapon/terrain triggers
- [ ] Add counter-attack dialogue
- [ ] Implement low HP warnings
- [ ] Test triggers in combat

### Phase 4: Polish & Integration (Day 3)
- [ ] Coordinate with other agent on speech bubble improvements
- [ ] Run full integration tests (NPCs → battles → cutscenes → NPCs)
- [ ] Fix any edge cases
- [ ] Document system for future maintainers

---

## 🗂️ File Structure

```
public/js/
  ├── world-npc.js          (NEW) NPC data & definitions
  ├── npcManager.js         (NEW) NPC state & dialogue flow
  ├── npc-dialogue-ui.js    (NEW) UI rendering for NPC conversations
  ├── story.js              (MODIFY) Extend battleEvents with new triggers
  ├── ui.js                 (MODIFY) Add NPC dialogue screen
  ├── game.js               (MODIFY) Integrate NPCManager

public/css/
  ├── style.css             (MODIFY) Add NPC dialogue styling

public/index.html
  ├── Add screen-npc-dialogue div
```

---

## 🎮 World Design Integration

### Expected NPC Types (placeholder - waiting for world notes)

1. **Town NPCs**
   - Merchants (buy/sell dialogue)
   - Guards (intel, quests)
   - Civilians (world-building dialogue)

2. **Quest NPCs**
   - Quest givers (quest start)
   - Quest targets (story dialogue)
   - Reward giver (quest complete)

3. **Companion NPCs**
   - Story dialogue (characters from chapters)
   - Support chatter (between battles)
   - Story decisions (choices that affect narrative)

---

## ✅ Acceptance Criteria

- [ ] NPC dialogue system loads and displays without errors
- [ ] Player can navigate dialogue choices
- [ ] NPC dialogue state persists across game sessions
- [ ] Combat banter triggers correctly (turn, HP, weapon triangle)
- [ ] Speech bubbles display properly with new animations
- [ ] No breaking changes to existing story/battle systems
- [ ] Integration tests pass: NPC → battle → cutscene → NPC

---

## 🔗 Dependencies & Blockers

| Task | Depends On | Blocker |
|------|-----------|---------|
| NPC Manager | Game object | No |
| Dialogue UI | NPC Manager | No |
| Combat Banter | Story system | No |
| Polish | Other agent's speech bubble work | Coordination needed |
| Docs | All above | No |

---

## 📌 Notes

- **Do NOT duplicate** existing story.js or ui.js cutscene logic
- Reuse playCutscene() for NPC dialogue display
- Keep NPC data separate from story chapters (story = campaign, NPCs = world)
- Test with existing story mode to ensure compatibility
- If world notes reveal specific NPCs, update WORLD_NPCS structure

---

## 🚀 Next Steps

1. ✅ Confirm this plan with user
2. ⏭️ Start Phase 1: Core NPC system
3. ⏭️ Check world notes for NPC definitions
4. ⏭️ Create world-npc.js with real NPC data
5. ⏭️ Build NPCManager and dialogue UI
6. ⏭️ Integrate with game flow

---

*Created: 2026-12-07*  
*Agent: Copilot (Dialogue System)*  
*Status: Planning Phase*
