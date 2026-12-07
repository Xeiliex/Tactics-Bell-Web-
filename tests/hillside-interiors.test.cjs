const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const source = ['data', 'grid', 'marketTerrain', 'character', 'editorBattle', 'combat'].map(name =>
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
