const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = ['data', 'grid', 'marketTerrain', 'loot', 'character', 'combat', 'npc-dialogue-ui']
  .map(name => readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('opening maps have connected spawns, a ruin niche, bridge, houses and Tomas', () => {
  vm.runInNewContext(source + `
    const ruin = createPrologueRuinGrid();
    assert.ok(ruin.market.features.some(f => f.name === 'Stillbell niche' && f.locked));
    assert.ok(ruin.market.loot.some(item => item.item === 'stillbell'));
    assert.ok(ruin.findPath(ruin.playerSpawns[0].row, ruin.playerSpawns[0].col,
      ruin.enemySpawns[0].row, ruin.enemySpawns[0].col));
    const town = createAlderbrookGrid();
    assert.ok(town.market.roads.some(road => road.bridge));
    assert.ok(town.market.floors.some(floor => floor.buildingId));
    assert.ok(town.market.civilians.some(npc => npc.id === 'survivor-tomas' && npc.escort));
    assert.equal(spawnBattleCivilians(town)[0].civilian.id, 'survivor-tomas');
    assert.ok(town.findPath(town.playerSpawns[0].row, town.playerSpawns[0].col,
      town.enemySpawns[0].row, town.enemySpawns[0].col));
  `, {assert});
});

test('equipment moves between inventory and slots and changes stats without stacking', () => {
  vm.runInNewContext(source + `
    const game = {loot: new LootManager(STORY_LOOT_CATALOG)};
    const unit = new Character({classId:'warrior', inventory:['raider-blade'], loot:game.loot});
    const base = unit.atk;
    assert.equal(equipInventoryItem(game, unit, 'raider-blade'), true);
    assert.equal(unit.atk, base + 2);
    assert.equal(unit.inventory.length, 0);
    assert.equal(equipInventoryItem(game, unit, 'raider-blade'), false);
    assert.equal(unequipInventoryItem(game, unit, 'weapon_r'), true);
    assert.equal(unit.atk, base);
    assert.equal(unit.inventory[0], 'raider-blade');
  `, {assert});
});

test('story battles progress from the ruin through Alderbrook to Bellmarch', () => {
  const scripts = ['story', 'world-npc', 'bellmarch', 'game']
    .map(name => readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');
  for (const survives of [true, false]) {
    const saves = new Map();
    vm.runInNewContext(source + scripts + `
      Combat = function (_grid, units, _scene, _ui, onVictory) {
        this.units = units; this.onVictory = onVictory; this.start = () => {};
      };
      game.ui = {
        playCutscene: (_title, _lines, done) => done(),
        showBattleScreen() {}, setStageNumber() {}, setTurnNumber() {}, showMessage() {},
        renderPartyPanel() {}, showCollateral() {}, showLevelUpScreen: (_unit, _gains, done) => done(),
        showVictoryScreen: (_stage, _exp, _gold, next, _manage, _menu, _shop, loot) => {
          assert.ok(loot.gold > 0);
          game.next = next;
        }
      };
      game.npc = new NPCManager(game);
      game.partyConfig = [{name:'Alina', race:'human', classId:'warrior'}];
      game.story = new StoryManager(game);
      game.visitSupplyShop = done => done();
      game.story.startStory(0);
      assert.equal(game.weather.id, 'rain');
      assert.equal(game.allies.length, 0);
      assert.equal(game.enemies.length, 2);
      assert.ok(game.enemies.every(enemy => enemy.name === 'Ruin crawler'));
      game.enemies.forEach(enemy => enemy.hp = 0);
      game.combat.onVictory(0);
      assert.ok(game.player.inventory.includes('stillbell'));
      game.next();
      assert.equal(game.story._chapterIdx, 1);
      assert.equal(game.allies.map(unit => unit.name).join(','), 'Sareth,Ser Garren');
      assert.equal(game.enemies.length, 3);
      const tomas = game.combat.units.find(unit => unit.civilian?.id === 'survivor-tomas');
      assert.ok(tomas);
      game.allies[0].inventory.push('raider-blade');
      assert.equal(equipInventoryItem(game, game.allies[0], 'raider-blade'), true);
      if (!survives) tomas.hp = 0;
      game.enemies.forEach(enemy => enemy.hp = 0);
      game.combat.onVictory(0);
      assert.equal(game.npc.getNPCState('survivor-tomas').saved, survives);
      game.next();
      const saved = JSON.parse(JSON.parse(atob(saves.get('tactics-bell-save'))).d);
      assert.equal(saved.storyChapter, 2);
      assert.equal(saved.party[1].equipped.weapon_r, 'raider-blade');
      assert.equal(saved.npc.npcState['survivor-tomas'].saved, survives);
      assert.equal(game.story._chapterIdx, 2);
      assert.equal(game.allies[2].name, 'Vespera');
      assert.equal(game.allies[0].equipped.weapon_r, 'raider-blade');
      assert.ok(game.allies[2].skills.some(skill => skill.id === 'fireball'));
      assert.equal(game.grid.tiles.flat().filter(tile => tile.fire).length, 3);
      game.enemies.forEach(enemy => enemy.hp = 0);
      game.combat.onVictory(0);
      game.next();
      assert.equal(game.story._chapterIdx, 3);
      assert.equal(game.bellmarchStakesKnown, true);
      assert.ok(game.district);
      assert.equal(game.district.scenario.district.npcs.some(npc => npc.id === 'survivor-tomas'), survives);
    `, {
      assert, survives, saves, URLSearchParams, TextEncoder, btoa, atob, GRAPHICS_QUALITY:'low',
      localStorage: {setItem: (key, value) => saves.set(key, value)},
      document: {readyState:'loading', addEventListener() {}, getElementById() { return null; }},
      window: {location:{search:''}},
      GameScene: function () { return new Proxy({}, {get: (_target, key) => key === 'engine' ? null : () => {}}); },
      BellmarchSession: function (_game, scenario) { this.scenario = scenario; this.open = () => {}; },
      lightMarketSquare() {},
      setTimeout() {}
    });
  }
});

const storySource = ['world-npc', 'story', 'combat'].map(name =>
  readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');
const terrainSource = ['data', 'grid', 'marketTerrain'].map(name =>
  readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

function run(script) {
  vm.runInNewContext(storySource + '\n' + script, { assert });
}

test('Alderbrook victory records Tomas as saved when he survives', () => run(`
  const game = {
    stage: 2,
    combat: { units: [{ civilian: { id: 'survivor-tomas' }, isAlive: () => true }] },
    distributeExp: () => null,
    awardBattleGold() {},
    saveProgress() {},
    ui: { playCutscene(_title, _lines, done) { done(); }, showVictoryScreen(_stage, _exp, _gold, next) { next(); } },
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
    saveProgress() {},
    ui: { playCutscene(_title, _lines, done) { done(); }, showVictoryScreen(_stage, _exp, _gold, next) { next(); } },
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
    saveProgress() {},
    enterStoryBellmarch() { this.enteredBellmarch = true; },
    ui: { playCutscene(_title, _lines, done) { done(); }, showVictoryScreen(_stage, _exp, _gold, next) { next(); } },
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

test('Bellmarch camp dialogue and supplies controls remain independent', () => {
  const html = readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.equal((html.match(/id="bellmarch-camp"/g) || []).length, 1);
  assert.equal((html.match(/id="bellmarch-camp-supplies"/g) || []).length, 1);
  const uiSource = readFileSync(path.join(__dirname, '../public/js/bellmarchUI.js'), 'utf8');
  vm.runInNewContext(uiSource + `
    const elements = {};
    const talkButton = { dataset: { campNpc: 'ally-sareth' } };
    const find = id => elements[id] ||= {
      hidden: true, replaceChildren() {}, setAttribute(name, value) { this[name] = value; },
      querySelectorAll() { return [talkButton]; }
    };
    document.getElementById = find;
    let talked, shops = 0;
    const session = Object.create(BellmarchSession.prototype);
    session.scenario = { district: { anchors: {} } };
    session.game = { visitSupplyShop() { shops++; } };
    session.renderParty = () => {};
    session.talkAtCamp = npc => { talked = npc; };
    session.bind();
    find('bellmarch-camp').onclick({ currentTarget: find('bellmarch-camp') });
    assert.equal(find('bellmarch-camp-party').hidden, false);
    assert.equal(find('bellmarch-camp')['aria-expanded'], 'true');
    talkButton.onclick();
    assert.equal(talked, 'ally-sareth');
    assert.equal(shops, 0);
    find('bellmarch-camp-supplies').onclick();
    assert.equal(shops, 1);
  `, { assert, document: {}, Option: function () {} });
});
