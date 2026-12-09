const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const uiSource = fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8');

test('wheel actions reflect the current tile, inventory, targets and locks', () => {
  vm.runInNewContext(uiSource + `
    const forest = TERRAIN.FOREST;
    const plain = {};
    const tile = { terrain: forest, passageName: 'stairs' };
    const destination = { row: 3, col: 4 };
    const door = { id: 'gate', name: 'gate', lockDC: 15 };
    const unit = { gridRow: 1, gridCol: 2, attackRange: 2, skills: [{}],
      inventory: ['healing-potion'], hasMoved: false, isEnemy: false };
    const target = { isEnemy: true, isAlive: () => true };
    let loot = { item: 'healing-potion' };
    let locks = [door];
    let enemy = target;
    const combat = {
      grid: { getTile: () => tile, tilesInRange: () => [{}],
        passages: new Map([[tile, [destination]]]) },
      unitAt: () => enemy, canAttackFrom: () => true,
      lootAt: () => loot, adjacentLocks: () => locks,
      lockAccess: () => null, movementPlan: () => ({}),
      beginMove() {}, beginTargeting() {}, beginPotionThrow() {},
      hideInBrush() {}, takeWorldItem() {}, tryLock() {}, doMove() {}, doWait() {}
    };
    const labels = () => buildContextualActions(unit, combat, {}).map(a => a.label);
    let actions = buildContextualActions(unit, combat, {});
    assert.ok(labels().includes('Move'));
    assert.ok(labels().includes('Hide in brush'));
    assert.ok(labels().includes('Use stairs'));
    assert.ok(labels().includes('Take healing potion'));
    assert.ok(labels().includes('Throw potion'));
    assert.equal(actions.find(a => a.label.startsWith('Pick gate')).disabled, true);
    assert.equal(actions.find(a => a.label === 'Attack').disabled, false);
    unit.hasMoved = true;
    unit.inventory = [];
    tile.terrain = plain;
    loot = undefined;
    locks = [];
    enemy = null;
    actions = buildContextualActions(unit, combat, {});
    assert.deepEqual(Array.from(actions, a => a.label), ['Attack', 'Skills ▸', 'Inventory', 'End turn']);
    assert.equal(actions[0].disabled, true);
  `, { assert, window: { anime() {} }, anime() {}, TERRAIN: { FOREST: {} },
    worldItemName: item => item === 'healing-potion' ? 'healing potion' : item });
});
