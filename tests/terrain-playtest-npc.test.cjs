'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const JS_DIR = path.join(__dirname, '..', 'public', 'js');

function createSandbox(scriptFiles) {
  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Set,
    Map,
    Array,
    Object,
    Number,
    String,
    Boolean,
    setTimeout,
    clearTimeout,
    // Minimal fallback so npc-dialogue-ui.js works without loading combat.js / DOM
    worldItemName(item) {
      if (item === 'healing-potion') return 'healing potion';
      if (item === 'lockpick-kit') return 'lockpick kit';
      return String(item || '');
    }
  };
  const ctx = vm.createContext(sandbox);
  for (const file of scriptFiles) {
    const fullPath = path.join(JS_DIR, file);
    assert.ok(fs.existsSync(fullPath), `Expected script file to exist: public/js/${file}`);
    const code = fs.readFileSync(fullPath, 'utf8');
    vm.runInContext(code, ctx, { filename: file });
  }
  return ctx;
}

function makeSeededRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── 1. LootManager: flat string inventories, bound Stillbell & weight bands ──

test('LootManager supports flat string inventories, bound protection, and load bands', () => {
  const ctx = createSandbox(['loot.js']);
  const loot = vm.runInContext('new LootManager()', ctx);

  const inv = ['stillbell'];
  const stash = [];

  assert.equal(loot.addItem(inv, 'healing-potion', 2), true);
  assert.deepEqual(inv, ['stillbell', 'healing-potion', 'healing-potion']);

  // Bound story item ("hot potato") cannot be removed or stashed
  assert.equal(loot.removeItem(inv, 'stillbell', 1), false);
  assert.equal(loot.transferItem(inv, stash, 'stillbell'), false);
  assert.equal(loot.canSell('stillbell'), false);
  assert.ok(inv.includes('stillbell'));

  // Ordinary supplies transfer cleanly
  assert.equal(loot.transferItem(inv, stash, 'healing-potion'), true);
  assert.deepEqual(inv, ['stillbell', 'healing-potion']);
  assert.deepEqual(stash, ['healing-potion']);

  // Workstream 4 weight calculation
  const light = loot.calculateLoad(inv);
  assert.equal(light.band, 'light');
  assert.equal(light.movePenalty, 0);
  assert.equal(light.iceBreakRisk, false);

  // Heavy load triggers movement penalty and weak-ice break risk
  const heavyCatalog = {
    loadBands: loot.catalog.loadBands,
    items: Object.assign({}, loot.catalog.items, {
      'heavy-plate': { id: 'heavy-plate', name: 'Plate', weightKg: 25.0 }
    })
  };
  const heavyLoot = vm.runInContext('new LootManager()', ctx);
  heavyLoot.loadCatalog(heavyCatalog);
  const heavy = heavyLoot.calculateLoad(['heavy-plate', 'stillbell']);
  assert.equal(heavy.band, 'heavy');
  assert.equal(heavy.movePenalty, 1);
  assert.equal(heavy.iceBreakRisk, true);
});

// ─── 2. Deterministic loot drops (Babylon / Godot parity) ────────────────────

test('LootManager rollLootTable is deterministic with a seeded RNG', () => {
  const ctx = createSandbox(['loot.js']);
  const loot = vm.runInContext('new LootManager()', ctx);

  const first = loot.rollLootTable('chest_market_supply', makeSeededRng(42));
  const second = loot.rollLootTable('chest_market_supply', makeSeededRng(42));
  assert.deepEqual(first, second);
  assert.ok(first.items.includes('healing-potion'));
  assert.ok(first.gold >= 10 && first.gold <= 25);

  // Prologue fallen crew drop guarantees all 3 "Deliver the Bad News" keepsakes
  const crewDrop = loot.rollLootTable('ruin_fallen_crew', makeSeededRng(1));
  assert.equal(crewDrop.gold, 25);
  assert.deepEqual(Array.from(crewDrop.items), ['bram-dice-chit', 'kess-ring', 'dorn-harness-plate']);
});

// ─── 3. Luna supply shop: buy, sell & bound-item rules ───────────────────────

test('Shop supports buySupply, sellSupply, and refuses selling bound items', () => {
  const ctx = createSandbox(['loot.js', 'npc-dialogue-ui.js']);
  const unit = { name: 'Alina', inventory: ['stillbell'] };
  const mockGame = {
    player: unit,
    allies: [],
    gold: 20,
    stash: [],
    supplyStock: null,
    loot: vm.runInContext('new LootManager()', ctx)
  };
  ctx.game = mockGame;

  assert.equal(ctx.buySupply(mockGame, unit, 'healing-potion'), true);
  assert.equal(mockGame.gold, 14);
  assert.ok(unit.inventory.includes('healing-potion'));

  assert.equal(ctx.sellSupply(mockGame, unit, 'healing-potion'), true);
  assert.equal(mockGame.gold, 17);
  assert.ok(!unit.inventory.includes('healing-potion'));

  // Stillbell cannot be sold or transferred
  assert.equal(ctx.sellSupply(mockGame, unit, 'stillbell'), false);
  assert.equal(ctx.transferSupply(unit.inventory, mockGame.stash, 'stillbell'), false);
  assert.equal(mockGame.gold, 17);
  assert.ok(unit.inventory.includes('stillbell'));
});

// ─── 4. StoryManager: Prologue cold open & {playerName} resolution ───────────

test('StoryManager starts at Prologue (skipShopAfter) and resolves {playerName}', () => {
  const ctx = createSandbox(['story.js']);

  const chapters = vm.runInContext('STORY_CHAPTERS', ctx);
  assert.equal(chapters[0].id, 0);
  assert.equal(chapters[0].skipShopAfter, true);

  // Default name falls back to Alina
  const defaultStory = new ctx.StoryManager({ player: null });
  const defaultLines = defaultStory._resolveLines(chapters[0].opening);
  assert.ok(defaultLines.some(l => l.text.includes('Alina')));
  assert.ok(defaultLines.every(l => !l.text.includes('{playerName}') && !l.speaker.includes('{playerName}')));

  // Custom name replaces both speaker and text tokens
  const customStory = new ctx.StoryManager({ player: { name: 'Rowan' } });
  const customClosing = customStory._resolveLines(chapters[0].closing);
  assert.ok(customClosing.some(l => l.speaker === 'Rowan'));
  assert.ok(customClosing.some(l => l.text.includes('Rowan')));
  assert.ok(customClosing.every(l => !l.text.includes('{playerName}') && !l.speaker.includes('{playerName}')));
});

// ─── 5. NPCManager: consequential NPC deaths (optional skip vs essential fallback) ─

test('NPC death skips optional quest (Tomas) and activates fallback for essential quest (Reis)', () => {
  const ctx = createSandbox(['world-npc.js']);

  // Branch A: Tomas saved in Chapter 1
  const savedGame = { player: { name: 'Alina', backgroundId: 'soldier' } };
  const npcSaved = new ctx.NPCManager(savedGame);
  assert.equal(npcSaved.isNPCAlive('survivor-tomas'), false, 'Tomas starts at_risk until saved');
  npcSaved.markNPCSaved('survivor-tomas');
  assert.equal(npcSaved.isNPCAlive('survivor-tomas'), true);
  assert.ok(
    npcSaved.getNPCsByLocation('Bellmarch - Market Square').some(n => n.id === 'survivor-tomas')
  );

  // Luna shows the alive-Tomas option
  const lunaNodeAlive = npcSaved.getDialogueNode('merchant-luna', 'greeting');
  assert.ok(lunaNodeAlive.choices.some(c => c.next === 'tomas-saved'));
  assert.ok(!lunaNodeAlive.choices.some(c => c.next === 'tomas-dead'));

  // Branch B: Tomas dies in Chapter 1 -> optional quest skipped, Luna reacts
  const deadGame = { player: { name: 'Alina', backgroundId: 'soldier' } };
  const npcDead = new ctx.NPCManager(deadGame);
  npcDead.markNPCDead('survivor-tomas', 'Alderbrook fire');
  assert.equal(npcDead.isNPCDead('survivor-tomas'), true);
  assert.equal(npcDead.getDialogueNode('survivor-tomas'), null);
  assert.equal(npcDead.getQuest('alderbrook-ledger').status, 'skipped');
  assert.equal(npcDead.getQuest('alderbrook-ledger').skippedReason, 'npc_dead');

  const lunaNodeDead = npcDead.getDialogueNode('merchant-luna', 'greeting');
  assert.ok(lunaNodeDead.choices.some(c => c.next === 'tomas-dead'));
  assert.ok(!lunaNodeDead.choices.some(c => c.next === 'tomas-saved'));

  // Branch C: Essential NPC (Captain Reis) dies -> quest stays active with fallbackRoute
  npcDead.markNPCDead('captain-reis', 'Bellmarch disturbance');
  assert.equal(npcDead.getDialogueNode('captain-reis'), null);
  const duskQuest = npcDead.getQuest('dusk-audience');
  assert.equal(duskQuest.status, 'active');
  assert.equal(duskQuest.fallbackActive, true);
  assert.match(duskQuest.description, /Watch Station desk/i);
});

// ─── 6. Unified keeper-vex ID, Delayed Origin mapping & saveState round-trip ──

test('NPCManager maps BACKGROUNDS to delayed Origins, aliases keeper-vex, and round-trips saves', () => {
  const ctx = createSandbox(['world-npc.js']);
  const mockGame = { player: { name: 'Alina', backgroundId: 'soldier' } };
  const npc = new ctx.NPCManager(mockGame);

  // Unified ID + legacy alias
  assert.ok(npc.getNPC('keeper-vex'));
  assert.equal(npc.getNPC('sage-keeper').id, npc.getNPC('keeper-vex').id);

  // Soldier maps to 'deserter' origin in Sareth's campfire reveal
  const camp = npc.getDialogueNode('ally-sareth', 'campfire');
  const deserterIdx = camp.choices.findIndex(c => c.next === 'reveal-deserter');
  assert.ok(deserterIdx >= 0, 'Expected deserter reveal choice for soldier background');
  assert.equal(camp.choices.some(c => c.next === 'reveal-archivist'), false);

  const nextNodeId = npc.recordChoice('ally-sareth', deserterIdx);
  assert.equal(nextNodeId, 'reveal-deserter');
  npc.getDialogueNode('ally-sareth', nextNodeId);
  assert.equal(npc.hasFlag('originRevealed'), true);

  // Captain Reis now offers the deserter origin callback
  const reis = npc.getDialogueNode('captain-reis', 'greeting');
  assert.ok(reis.choices.some(c => c.next === 'origin-deserter-reis'));

  // Save & restore into a brand-new NPCManager
  const snapshot = JSON.parse(JSON.stringify(npc.saveState()));
  const restored = new ctx.NPCManager(mockGame);
  restored.loadState(snapshot);
  assert.equal(restored.hasFlag('originRevealed'), true);
  assert.equal(restored.getNPCState('ally-sareth').visited, true);
});

// ─── 7. Tavern Rumor gating (story flag + NPC death expiration) ──────────────

test('Tavern rumors gate Hillside Ruin return behind story flag and expire when NPC dies', () => {
  const ctx = createSandbox(['world-npc.js', 'rumors.js']);
  const mockGame = { player: { name: 'Alina', backgroundId: 'wanderer' } };
  mockGame.npc = new ctx.NPCManager(mockGame);
  mockGame.rumors = new ctx.RumorManager(mockGame);

  // Before bellmarchStakesKnown flag, Brennan does NOT offer the north-ridge ruin rumor
  const earlyGreeting = mockGame.npc.getDialogueNode('tavern-brennan', 'greeting');
  assert.equal(earlyGreeting.choices.some(c => c.next === 'ruin-rumor'), false);

  // After story reaches Bellmarch stakes, Brennan offers the rumor and grants it on choice
  mockGame.npc.setFlag('bellmarchStakesKnown', true);
  const laterGreeting = mockGame.npc.getDialogueNode('tavern-brennan', 'greeting');
  const ruinChoiceIdx = laterGreeting.choices.findIndex(c => c.next === 'ruin-rumor');
  assert.ok(ruinChoiceIdx >= 0);

  const nextId = mockGame.npc.recordChoice('tavern-brennan', ruinChoiceIdx);
  const rumorNode = mockGame.npc.getDialogueNode('tavern-brennan', nextId);
  const markIdx = rumorNode.choices.findIndex(c => c.next === 'ruin-marked');
  assert.ok(markIdx >= 0);
  mockGame.npc.recordChoice('tavern-brennan', markIdx);

  const ruinRumors = mockGame.rumors.getVisibleRumorsForLocation('hillside-ruin');
  assert.equal(ruinRumors.length, 1);
  assert.equal(ruinRumors[0].id, 'rumor-unquiet-ruin');

  // If Tomas dies, his rumor expires automatically
  mockGame.npc.markNPCDead('survivor-tomas', 'Alderbrook fire');
  mockGame.rumors.syncWithNPCDeaths();
  assert.equal(mockGame.rumors.hearRumor('rumor-south-bridge-crates'), false);
});

// ─── 8. editorObjectives.js reload bugfix ────────────────────────────────────

test('ObjectiveManager round-trips lowercase typeId through toJSON / fromJSON', () => {
  const ctx = createSandbox(['editorConstants.js', 'editorObjectives.js']);
  const mgr = new ctx.ObjectiveManager();
  mgr.addObjective('defeat_all', 'win', { teamToDefeat: 2 });
  mgr.addObjective('turn_limit', 'lose', { turns: 8 });

  const saved = mgr.toJSON();
  const reloaded = new ctx.ObjectiveManager();
  reloaded.fromJSON(saved);

  assert.equal(reloaded.objectives.length, 2);
  assert.equal(reloaded.objectives[0].typeId, 'defeat_all');
  assert.equal(reloaded.objectives[1].params.turns, 8);
});

test('the prologue uses the creator name, awards the bound Bell, and skips the shop on the way to Alderbrook', () => {
  const ctx = createSandbox(['loot.js','story.js']);
  const events = [];
  const game = {
    partyConfig:[{name:'Rowan $&'}], gold:0,
    loot: vm.runInContext('new LootManager()',ctx),
    startBattle(isNew) { events.push(['battle',isNew]); },
    distributeExp() { return null; },
    awardBattleGold() {},
    visitSupplyShop() { assert.fail('The prologue should skip the shop'); },
    saveProgress() {},
    ui:{
      playCutscene(title,lines,done) { events.push(['scene',title,lines]); done(); },
      showVictoryScreen(stage, exp, gold, next) { next(); }
    }
  };
  const story = new ctx.StoryManager(game);
  story.startStory(0);
  assert.match(events[0][2][0].text,/Rowan \$&/);
  assert.deepEqual(events[1],['battle',true]);
  game.player = {name:'Rowan',inventory:[]};
  story.onBattleVictory(0);
  assert.ok(game.player.inventory.includes('stillbell'));
  assert.equal(game.gold,25);
  assert.equal(game.stage,2);
  assert.deepEqual(events.at(-1),['battle',false]);
  const restored = new ctx.StoryManager(game);
  restored.loadState(story.saveState());
  assert.equal(restored._currentChapter().id,1);
});

test('the served item catalog matches the default used before it loads', () => {
  const ctx = createSandbox(['loot.js']);
  const data = fs.readFileSync(path.join(JS_DIR,'..','data','items.json'),'utf8');
  const fallback = vm.runInContext('JSON.stringify(DEFAULT_LOOT_CATALOG)',ctx);
  assert.deepEqual(JSON.parse(data),JSON.parse(fallback));
});
