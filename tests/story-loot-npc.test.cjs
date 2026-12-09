const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = ['world-npc', 'story', 'combat'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');
const terrainSource = ['data', 'grid', 'marketTerrain'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

function run(script) {
  vm.runInNewContext(source + '\n' + script, { assert });
}

test('Alderbrook victory records Tomas as saved when he survives', () => run(`
  const game = {
    stage: 2,
    combat: { units: [{ civilian: { id: 'survivor-tomas' }, isAlive: () => true }] },
    distributeExp: () => null,
    awardBattleGold() {},
    ui: { playCutscene(_title, _lines, done) { done(); } },
    visitSupplyShop(done) { done(); },
    startBattle() {}
  };
  game.npc = new NPCManager(game);
  const story = new StoryManager(game);
  story.restoreChapter(1);
  story.onBattleVictory(0);
  assert.equal(game.npc.getNPCState('survivor-tomas').saved, true);
  assert.equal(game.npc.getNPCState('survivor-tomas').dead, false);
`));

test('Alderbrook victory records Tomas killed by the fire when he dies', () => run(`
  const game = {
    stage: 2,
    combat: { units: [{ civilian: { id: 'survivor-tomas' }, isAlive: () => false }] },
    distributeExp: () => null,
    awardBattleGold() {},
    ui: { playCutscene(_title, _lines, done) { done(); } },
    visitSupplyShop(done) { done(); },
    startBattle() {}
  };
  game.npc = new NPCManager(game);
  const story = new StoryManager(game);
  story.restoreChapter(1);
  story.onBattleVictory(0);
  assert.equal(game.npc.getNPCState('survivor-tomas').saved, false);
  assert.equal(game.npc.getNPCState('survivor-tomas').dead, true);
  assert.equal(game.npc.getNPCState('survivor-tomas').deathCause, 'Alderbrook fire');
`));

test('Chapter 2 victory sets Bellmarch stakes and enters the district for Chapter 3', () => run(`
  const game = {
    stage: 3,
    combat: { units: [] },
    npc: new NPCManager(null),
    distributeExp: () => null,
    awardBattleGold() {},
    enterStoryBellmarch() { this.enteredBellmarch = true; },
    ui: { playCutscene(_title, _lines, done) { done(); } },
    visitSupplyShop(done) { done(); }
  };
  game.npc.game = game;
  const story = new StoryManager(game);
  story.restoreChapter(2);
  story.onBattleVictory(0);
  assert.equal(game.bellmarchStakesKnown, true);
  assert.equal(game.enteredBellmarch, true);
  assert.equal(story.getChapterIndex(), 3);
`));

test('Sareth reveals her origin only after Bellmarch stakes are known', () => run(`
  const game = { bellmarchStakesKnown: false };
  const npc = new NPCManager(game);
  game.npc = npc;
  assert.equal(npc.getOpeningNode('ally-sareth'), 'campfire');
  game.bellmarchStakesKnown = true;
  assert.equal(npc.getOpeningNode('ally-sareth'), 'origin-reveal');
  npc.getDialogueNode('ally-sareth','origin-reveal');
  npc.recordChoice('ally-sareth',1);
  assert.equal(npc.getNPCState('ally-sareth').originRevealed, undefined);
  assert.equal(npc.getOpeningNode('ally-sareth'), 'origin-reveal');
  npc.getDialogueNode('ally-sareth','origin-reveal');
  npc.recordChoice('ally-sareth',0);
  assert.equal(npc.getNPCState('ally-sareth').originRevealed, true);
  assert.equal(npc.getOpeningNode('ally-sareth'), 'campfire');
`));

test('combat Stillbell trigger chimes once when Alina is critically wounded', () => run(`
  let messages = 0;
  const combat = new Combat({}, [], {}, { showMessage() { messages++; } }, null, null);
  const alina = { isPlayer: true, hpRatio: () => 0.2 };
  assert.equal(combat._tryTriggerStillbell(alina), true);
  assert.equal(combat._tryTriggerStillbell(alina), false);
  assert.equal(messages, 1);
`));

test('prologue uses the marked hillside variant for its ruin map', () => {
  vm.runInNewContext(terrainSource + `
    const grid = createHillsideGrid('prologue');
    assert.equal(grid.size, 12);
    assert.equal(grid.market.variant, 'prologue');
    assert.equal(grid.getTile(1, 2).terrain, TERRAIN.FOREST);
  `, { assert });
});
