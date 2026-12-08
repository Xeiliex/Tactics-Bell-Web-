const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const source = ['data', 'grid', 'marketTerrain', 'character', 'editorBattle', 'editorCampaigns', 'combat'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('editor units playtest with canonical and older coordinates and can include an AI ally', () => {
  vm.runInNewContext(source + `
    const stage = createEditorTemplate(createMarketGrid(24), 'New Town');
    stage.units.unshift({ id: 'editor-ally', gridRow: 0, gridCol: 6, team: 3,
      classId: 'archer', race: 'human' });
    stage.terrain[0][6] = 'grass';
    const { grid, party, enemies } = buildEditorBattle(stage);
    assert.equal(party[0].isPlayer, true);
    assert.equal(party[1].isAlly, true);
    assert.equal(party[1].isPlayer, false);
    assert.equal(grid.getTile(0, 6).unit, party[1]);
    assert.equal(enemies.length, 1);
    stage.units.splice(1, 1);
    assert.throws(() => buildEditorBattle(stage), /at least one player/);
  `, {assert});
});

test('keep gate and campaign snapshots survive save and reload with their opening lines', () => {
  const records = new Map();
  const localStorage = {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value)
  };
  vm.runInNewContext(source + `
    const keep = createEditorTemplate(createRoyalKeepGrid(), 'Royal Keep');
    keep.units[0].name = 'Traveler';
    keep.units[0].openingSpeech = 'The Bell brought me here.';
    const hillside = createEditorTemplate(createHillsideGrid(), 'Hillside House');
    const manager = new CampaignManager();
    const campaign = manager.createCampaign('Aressia');
    campaign.addScenario('keep', 'Royal Keep', keep);
    campaign.addScenario('hillside', 'Hillside House', hillside);
    assert.equal(campaign.linkScenarios('keep', 'missing'), false);
    assert.equal(campaign.linkScenarios('keep', 'hillside'), true);
    assert.equal(campaign.validate().length, 0);
    manager.saveCampaign('Aressia');
    const loaded = new CampaignManager().loadCampaignByName('Aressia');
    assert.equal(loaded.startScenarioId, 'keep');
    assert.equal(loaded.getNextScenarios('keep')[0].id, 'hillside');
    const { grid, speech, party } = buildEditorBattle(loaded.getStage('keep'));
    assert.equal(grid.market.buildings[0].style, 'royal-keep');
    const hall = grid.market.buildings[0];
    assert.equal(hall.width, 5);
    assert.equal(hall.depth, 3);
    assert.equal(hall.typeId, 'keep');
    assert.equal(BUILDING_TYPES[hall.typeId].levels[1].heightMm, 56);
    assert.equal(grid.market.furnishings.filter(prop => prop.asset === 'castle-fountain').length, 2);
    assert.equal(grid.market.furnishings.filter(prop => prop.asset === 'hall-tapestry').length, 2);
    assert.equal(grid.getTile(6,4).terrain, TERRAIN.GRASS);
    assert.equal(grid.market.floors.filter(floor => floor.buildingId === hall.id).length, 15);
    assert.equal(new Set(grid.market.floors.map(floor => floor.room)).size, 5);
    assert.equal(grid.findPath(4,5,4,4,1).length, 1);
    assert.equal(grid.findPath(4,4,5,4,1).length, 1);
    assert.equal(grid.findPath(4,7,3,7,1).length, 1);
    assert.equal(grid.shotProfile(2,4,1,4,true).cover, 4);
    assert.ok(grid.market.features.some(feature => feature.opening === 'noble'));
    assert.equal(grid.market.features.filter(item => item.kind === 'tower').length, 4);
    assert.equal(grid.isPassableIgnoreUnits(1,2), false);
    assert.equal(grid.findPath(11,6,10,6,1).length, 1);
    assert.equal(grid.findPath(11,5,10,5,1), null);
    assert.ok(grid.findPath(11,6,7,7));
    assert.equal(grid.findPath(8,6,7,6,1), null);
    assert.equal(grid.findPath(6,6,5,6,1), null);
    const traveler = party[0];
    const noop = () => {};
    const stub = new Proxy({}, { get: () => noop });
    const battle = new Combat(grid, [traveler], stub, stub, noop, noop);
    battle.turnOrder = [traveler];
    battle.nextUnit = noop;
    battle.state = COMBAT_STATE.PLAYER_ACTION;
    traveler.gridRow = 7;
    traveler.gridCol = 7;
    battle.takeWorldItem(traveler);
    assert.ok(traveler.inventory.includes('key:keep-screen'));
    traveler.hasActed = false;
    traveler.gridRow = 6;
    traveler.gridCol = 6;
    const screen = battle.adjacentLocks(traveler)[0];
    assert.equal(screen.gate, 'portcullis');
    battle.tryLock(traveler, screen.id);
    assert.equal(grid.findPath(6,6,5,6,1).length, 1);
    assert.equal(grid.getTileAtPosition(5,3,1).surfaceHeightMm, 56);
    assert.equal(grid.findPath(4,5,14,5,1)[0], grid.getTileAtPosition(5,3,1));
    assert.equal(grid.shotProfile(4,5,14,5,true).visible, false);
    assert.equal(grid.shotProfile(5,6,4,6,true).cover, 2);
    applyMarketImpact(grid, { changes: [{ id: 'keep-spine-well', hp: 0 }] }, 'party');
    assert.equal(grid.shotProfile(5,6,4,6,true).cover, 0);
    assert.equal(speech[0].unit, party[0]);
    assert.equal(speech[0].text, 'The Bell brought me here.');
    loaded.getStage('keep').units[0].openingSpeech = 'Changed draft';
    assert.equal(loaded.getStage('keep').units[0].openingSpeech, 'The Bell brought me here.');
    localStorage.setItem('scenario_Hillside House', JSON.stringify(hillside));
    loaded.addScenario('scenario_Hillside House', 'Legacy reference');
    assert.equal(loaded.getStage('scenario_Hillside House').name, 'Hillside House');
  `, {assert, localStorage, console: { log() {}, error() {} }});
});

test('civilians evacuate and wait for an escort, and Fireball scatter counts a casualty once', () => {
  vm.runInNewContext(source + `
    const { grid, party, enemies } = buildEditorBattle(createEditorTemplate(createRoyalKeepGrid(), 'Royal Keep'));
    const civilians = spawnBattleCivilians(grid);
    const [gardener, cook, attendant] = civilians;
    const noop = () => {};
    const scene = new Proxy({moveUnit(unit, done) { done?.(); }}, {get: (target, key) => target[key] || noop});
    const ui = new Proxy({}, {get: () => noop});
    const battle = new Combat(grid, [...party, ...enemies, ...civilians], scene, ui, noop, noop);
    battle.buildTurnOrder();
    assert.equal(battle.turnOrder.length, 2);
    battle.evacuateCivilians();
    assert.notEqual(gardener.gridRow, 8);
    assert.equal(cook.gridRow, 9);
    assert.equal(attendant.civilian.sheltered, true);
    assert.equal(grid.getTile(10,9).unit, null);
    const traveler = party[0];
    grid.getTile(traveler.gridRow, traveler.gridCol).unit = null;
    traveler.gridRow = 9; traveler.gridCol = 7;
    grid.getTile(9,7).unit = traveler;
    battle.evacuateCivilians();
    assert.notEqual(cook.gridRow + ',' + cook.gridCol, '9,8');
    const impact = { market: { impact: { row: cook.gridRow, col: cook.gridCol }, changes: [] } };
    battle._applyMarketImpact(traveler, impact);
    battle._applyMarketImpact(traveler, impact);
    assert.equal(cook.isAlive(), false);
    assert.equal(grid.market.losses.party, 5);
    assert.match(grid.market.civilianStatus, /1 casualties/);
  `, {assert});
});

test('purchases and stash transfers preserve item counts in the party checkpoint', () => {
  const scripts = ['npc-dialogue-ui', 'game'].map(name =>
    fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');
  const saves = new Map();
  vm.runInNewContext(source + scripts + `
    const starter = ['healing-potion'];
    game.player = createPartyMember({race:'human', classId:'mage', inventory:starter});
    const ally = createPartyMember({race:'human', classId:'ranger'});
    game.allies = [ally];
    game.gold = 10;
    assert.equal(buySupply(game, ally, 'lockpick-kit'), true);
    assert.equal(buySupply(game, ally, 'healing-potion'), false);
    assert.equal(transferSupply(game.player.inventory, game.stash, 'healing-potion'), true);
    assert.equal(transferSupply(game.player.inventory, game.stash, 'healing-potion'), false);
    assert.equal(starter.length, 1);
    game.saveProgress();
    const saved = JSON.parse(JSON.parse(atob(saves.get('tactics-bell-save'))).d);
    assert.deepEqual(saved.party.map(member => member.inventory), [[], ['lockpick-kit']]);
    assert.deepEqual(saved.stash, ['healing-potion']);
    assert.equal(saved.supplyStock['lockpick-kit'], 1);
    assert.equal(saved.gold, 0);
  `, {assert, saves, TextEncoder, btoa, atob, document: {readyState: 'loading', addEventListener() {}},
    localStorage: {setItem: (key, value) => saves.set(key, value)}});
});

test('a campaign victory offers its saved branch and mounts the selected stage', () => {
  const controllers = ['game', 'editorManager'].map(name =>
    fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');
  vm.runInNewContext(source + controllers + `
    const noop = () => {};
    const elements = new Map();
    function element(id) {
      if (!elements.has(id)) elements.set(id, {
        hidden: true, style: {}, focus: noop, children: [],
        replaceChildren(...children) { this.children = children; this.value = children[0]?.value || ''; },
        add(child) { this.children.push(child); }
      });
      return elements.get(id);
    }
    document.getElementById = element;
    const messages = [];
    game.ui = new Proxy({ showMessage: message => messages.push(message) }, { get: (target, key) => target[key] || noop });
    editorManager = new EditorManager('editor-container');
    editorManager.editor = {};
    const campaign = new CampaignSequence();
    const keep = createEditorTemplate(createRoyalKeepGrid(), 'Royal Keep');
    keep.units[0].classId = 'archer';
    const hillside = createEditorTemplate(createHillsideGrid(), 'Hillside House');
    campaign.addScenario('keep', keep.name, keep);
    campaign.addScenario('hillside', hillside.name, hillside);
    campaign.linkScenarios('keep', 'hillside');
    editorManager._playCampaignStage(campaign, new Map([['keep', keep], ['hillside', hillside]]), 'keep');
    assert.equal(element('playtest-name').textContent, 'Royal Keep');
    game.enemies[0].takeDamage(game.enemies[0].hp);
    assert.equal(game.combat.checkEndConditions(), true);
    const routes = element('playtest-campaign-route');
    assert.equal(routes.hidden, false);
    assert.equal(routes.children.at(-1).text, 'Hillside House');
    routes.value = 'hillside';
    routes.onchange();
    assert.equal(element('playtest-name').textContent, 'Hillside House');
    assert.equal(routes.hidden, true);
    assert.equal(editorManager._playtesting, true);
    game.enemies[0].takeDamage(game.enemies[0].hp);
    assert.equal(game.combat.checkEndConditions(), true);
    assert.match(messages.at(-1), /Campaign playtest complete/);
    element('btn-end-playtest').onclick();
    assert.equal(editorManager._playtesting, false);
  `, {
    assert, document: { readyState: 'loading', addEventListener() {} },
    window: { location: { hash: '#editor' }, addEventListener() {} },
    console: { log() {} }, GRAPHICS_QUALITY: 'low',
    GameScene: function () { return new Proxy({}, { get: (_, key) => key === 'engine' ? null : () => {} }); },
    Option: function (text, value) { this.text = text; this.value = value; },
    setTimeout(callback, duration) { if (duration === 800) callback(); }
  });
});

test('editor snapshots preserve bidirectional passages, occupancy and separation between areas', () => {
  vm.runInNewContext(source + `
    const template = createEditorTemplate(createHillsideGrid(), 'Hillside House');
    const { grid } = buildEditorBattle(JSON.parse(JSON.stringify(template)));
    for (const link of grid.market.links) {
      const [from, to] = link.ends;
      assert.equal(grid.findPath(...from, ...to, 1)[0], grid.getTile(...to));
      assert.equal(grid.findPath(...to, ...from, 1)[0], grid.getTile(...from));
      assert.equal(grid.shotProfile(...from, ...to, true).visible, false);
      const landing = grid.getTile(...to);
      landing.unit = {};
      assert.equal(grid.findPath(...from, ...to, 1), null);
      landing.unit = null;
    }
    assert.equal(grid.findPath(3,3,7,8,8).at(-1).area, 'Attic');
    assert.equal(grid.findPath(4,3,2,8,8), null);
    assert.equal(grid.findPath(6,2,9,4,10), null);
    assert.equal(resolveMarketMiss(grid, { gridRow: 7, gridCol: 1 }, 0).impact, null);
    assert.equal(resolveMarketMiss(grid, { gridRow: 8, gridCol: 1 }, 0).changes
      .some(change => grid.market.features.find(feature => feature.id === change.id).fixed), false);
    const bad = JSON.parse(JSON.stringify(template));
    bad.terrain[2][8] = 'water';
    assert.throws(() => buildEditorBattle(bad), /Invalid passage for Cellar stairs/);
    bad.terrain[2][8] = 'stone_floor';
    bad.market.areas[0].cells.push([2, 8]);
    assert.throws(() => buildEditorBattle(bad), /assigned twice/);
  `, {assert});
});

test('flat and legacy stages resolve XYZ positions, including separate tiles above and below one square', () => {
  vm.runInNewContext(source + `
    const town = createMarketGrid(24);
    assert.equal(town.getTileAtPosition(2,7,0), town.getTile(7,2));
    assert.equal(town.getTileAtPosition(2,7,1), null);
    const snapshot = JSON.parse(JSON.stringify(createEditorTemplate(createHillsideGrid(), 'Hillside')));

    function check(grid) {
      const ground = grid.getTileAtPosition(3,3,0);
      const upper = grid.getTileAtPosition(3,3,1);
      assert.equal(ground, grid.getTile(3,3));
      assert.equal(upper, grid.getTile(5,8));
      assert.equal(grid.getTileAtPosition(4,4,-1), grid.getTile(2,8));
      assert.equal(grid.getTileAtPosition(5,2,2), grid.getTile(7,8));
      assert.equal(grid.getTileAtPosition(8,5,0), null);
      assert.equal(grid.getTileAtPosition(0,0,0), null);
      ground.unit = { name: 'On the ground floor' };
      assert.equal(upper.unit, null);
      assert.equal(grid.findPath(ground.row, ground.col, upper.row, upper.col, 1)[0], upper);
    }
    check(buildEditorBattle(snapshot).grid);
    for (const area of snapshot.market.areas) delete area.offset;
    check(buildEditorBattle(snapshot).grid);

    const upper = snapshot.market.areas.find(area => area.name === 'Upper floor');
    upper.offset = [-5, -2, 0];
    assert.throws(() => buildEditorBattle(snapshot), /Stage position .* is assigned twice/);
    upper.offset = [-5, -2, 1.5];
    assert.throws(() => buildEditorBattle(snapshot), /Invalid coordinate offset for Upper floor/);
  `, {assert});
});

test('a rooftop shot crosses the street, and Fireball collapse and landing replay without rerolls', () => {
  vm.runInNewContext(source + `
    const scenario = createEditorTemplate(createRooftopGrid(), 'Rooftop Drill');
    scenario.units[0].classId = 'archer';
    scenario.units[1].classId = 'mage';
    const noop = () => {};
    function setup() {
      const { grid, party: [archer], enemies: [mage] } = buildEditorBattle(scenario);
      const ui = new Proxy({}, { get: () => noop });
      const collapses = [];
      const scene = new Proxy({
        moveUnit: (_, done) => done?.(),
        playAttackAnimation: (_from, _to, _type, _skill, done) => done(),
        collapseMarketRoof: roof => collapses.push(roof.id)
      }, { get: (target, name) => target[name] || noop });
      const combat = new Combat(grid, [archer, mage], scene, ui, noop, noop);
      combat.nextUnit = noop;
      combat.checkEndConditions = () => false;
      combat.localPlayerIndices = new Set([1]);
      combat.turnOrder = [archer, mage];
      combat.doMove(archer, 9, 3);
      assert.equal(grid.getTileAtPosition(3,5,1).unit, archer);
      assert.equal(grid.getTileAtPosition(3,5,0).unit, null);
      assert.equal(combat.canAttackFrom(archer, mage, null), true);
      assert.equal(grid.tilesInRange(9,3,archer.attackRange).includes(grid.getTile(7,3)), true);
      assert.equal(grid.shotProfile(9,3,7,3,false).visible, false);
      assert.equal(grid.shotProfile(9,3,5,3,true).visible, false);
      combat.turnOrder = [mage, archer];
      return { grid, combat, archer, mage, collapses };
    }
    const host = setup();
    const guest = setup();
    const fireball = host.mage.skills.find(skill => skill.id === 'fireball');
    assert.equal(host.combat.canAttackFrom(host.mage, host.archer, fireball), true);
    host.combat.calcDamage = () => ({ roll: 15, miss: false, damage: 12 });
    let payload;
    host.combat.onActionTaken = action => { payload = JSON.parse(JSON.stringify(action)); };
    const originalHp = host.archer.hp;
    host.combat.doAttack(host.mage, host.archer, fireball);
    guest.combat.state = COMBAT_STATE.REMOTE_TURN;
    Math.random = () => { throw Error('Remote attack rerolled'); };
    guest.combat.receiveRemoteAction(payload);
    for (const side of [host, guest]) {
      assert.equal(side.archer.hp, originalHp - 18);
      assert.equal(side.grid.getTileAtPosition(3,5,0).unit, side.archer);
      assert.equal(side.grid.getTileAtPosition(3,5,1), null);
      assert.equal(side.grid.findPath(6,3,9,3), null);
      assert.equal(side.grid.getTile(6,3).passageName, undefined);
      assert.equal(side.collapses.length, 1);
    }
    assert.equal(JSON.stringify(guest.grid.market), JSON.stringify(host.grid.market));
    const after = JSON.parse(JSON.stringify(scenario));
    after.market = host.grid.market;
    after.terrain[9][3] = 'void';
    const { grid } = buildEditorBattle(after);
    assert.equal(grid.getTileAtPosition(3,5,1), null);
    assert.equal(grid.getTile(6,3).passageName, undefined);
  `, {assert});
});

test('roof jumps spend two movement, require a clear landing and replay after JSON round-trip', () => {
  vm.runInNewContext(source + `
    const scenario = JSON.parse(JSON.stringify(createEditorTemplate(createRooftopGrid(true), 'Roof Gap Drill')));
    const noop = () => {};
    function setup() {
      const { grid, party: [unit] } = buildEditorBattle(scenario);
      const moves = [];
      const scene = new Proxy({ moveUnit: (_, done, path, traversal) => {
        moves.push(traversal);
        done?.();
      } }, { get: (target, name) => target[name] || noop });
      const combat = new Combat(grid, [unit], scene, new Proxy({}, { get: () => noop }), noop, noop);
      combat.turnOrder = [unit];
      return { grid, unit, moves, combat };
    }
    const host = setup(), guest = setup();
    const { grid, unit, combat } = host;
    const start = grid.getTileAtPosition(5,5,1), landing = grid.getTileAtPosition(7,5,1);
    assert.notEqual(start.roofBuildingId, landing.roofBuildingId);
    assert.equal(grid.getTileAtPosition(6,5,1), null);
    assert.ok(grid.getTileAtPosition(6,5,0));
    assert.equal(grid.specialTraversal(9,5,9,7,1), null);
    assert.equal(grid.specialTraversal(9,5,8,7,3), null);
    assert.equal(grid.specialTraversal(9,5,9,8,3), null);
    landing.unit = {};
    assert.equal(combat.movementPlan(unit, 9, 7), null);
    landing.unit = null;
    assert.ok(combat.moveOptions(unit).includes(landing));
    assert.equal(combat.movementPlan(unit, 9, 7).special, 'jump');
    assert.equal(grid.shotProfile(9,5,9,7,true).visible, true);
    let payload;
    combat.onActionTaken = action => { payload = JSON.parse(JSON.stringify(action)); };
    Math.random = () => { throw Error('A roof jump should not roll'); };
    combat.doMove(unit, 9, 7);
    guest.combat.state = COMBAT_STATE.REMOTE_TURN;
    guest.combat.receiveRemoteAction(payload);
    assert.equal(start.unit, null);
    assert.equal(landing.unit, unit);
    assert.equal(guest.grid.getTileAtPosition(7,5,1).unit, guest.unit);
    assert.equal(host.moves.join(','), 'jump');
    assert.equal(guest.moves.join(','), 'jump');
    assert.equal(grid.specialTraversal(9,7,9,5,2), 'jump');
    const supports = grid.market.features.filter(feature => feature.buildingId === start.roofBuildingId);
    combat._damageTerrain({ changes: supports.map(feature => ({ id: feature.id, hp: 0 })) }, 'party');
    assert.equal(grid.getTileAtPosition(5,5,1), null);
    assert.equal(grid.specialTraversal(9,7,9,5,2), null);
    assert.equal(grid.getTileAtPosition(7,5,1).unit, unit);
  `, {assert});
});

test('door checks respect training, tools and keys and replay without rerolling', () => {
  vm.runInNewContext(source + `
    const noop = () => {};
    function fixture(classId, inventory, remote) {
      const grid = createHillsideGrid();
      const unit = { name: 'Scout', classId, inventory, gridRow: 4, gridCol: 3,
        isAlive: () => true };
      const fight = new Combat(grid, [unit], new Proxy({}, { get: () => noop }),
        new Proxy({}, { get: () => noop }), noop, noop);
      fight.turnOrder = [unit];
      fight.nextUnit = noop;
      fight.state = remote ? COMBAT_STATE.REMOTE_TURN : COMBAT_STATE.PLAYER_ACTION;
      const door = fight.adjacentLocks(unit)[0];
      return {grid, unit, fight, door};
    }
    const untrained = fixture('mage', [], false);
    untrained.fight.tryLock(untrained.unit, untrained.door.id);
    assert.equal(untrained.unit.hasActed, undefined);
    assert.equal(untrained.door.locked, true);
    const trained = fixture('archer', [], false);
    const replay = fixture('archer', [], true);
    const messages = [];
    trained.fight.onActionTaken = action => messages.push(action);
    Math.random = () => 0;
    trained.fight.tryLock(trained.unit, trained.door.id);
    assert.equal(trained.door.locked, true);
    assert.equal(trained.unit.hasActed, true);
    assert.equal(trained.grid.shotProfile(4,3,4,4,true).visible, false);
    trained.unit.hasActed = false;
    Math.random = () => 0.45;
    trained.fight.tryLock(trained.unit, trained.door.id);
    assert.equal(trained.door.locked, false);
    assert.equal(trained.grid.findPath(4,3,4,4,1).length, 1);
    Math.random = () => { throw new Error('Remote check rerolled'); };
    replay.fight.receiveRemoteAction(messages[1]);
    assert.equal(replay.door.locked, false);
    const toolkit = fixture('mage', [], false);
    toolkit.fight.takeWorldItem(toolkit.unit);
    assert.equal(toolkit.unit.inventory[0], 'lockpick-kit');
    assert.equal(toolkit.fight.lockAccess(toolkit.unit, toolkit.door).bonus, 0);
    const keyed = fixture('mage', ['key:cave-gate'], false);
    keyed.unit.gridRow = 8;
    keyed.unit.gridCol = 3;
    keyed.fight.tryLock(keyed.unit, 'hillside-8-3-2');
    assert.equal(keyed.grid.findPath(8,3,9,3,1).length, 1);
    assert.equal(keyed.unit.inventory.length, 1);
    const breached = fixture('mage', [], false);
    const impact = resolveMarketMiss(breached.grid, { gridRow: 4, gridCol: 2 }, 1);
    assert.equal(applyMarketImpact(breached.grid, impact, 'party').points, 1);
    assert.equal(breached.grid.shotProfile(4,3,4,4,true).visible, true);
    assert.equal(breached.fight.adjacentLocks(breached.unit).length, 0);
  `, {assert});
});
