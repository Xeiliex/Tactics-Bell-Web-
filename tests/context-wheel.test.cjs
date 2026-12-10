const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const uiSource = fs.readFileSync(path.join(__dirname, '../public/js/ui.js'), 'utf8');

test('wheel actions reflect live targets, terrain, loot, passages and locks', () => {
  vm.runInNewContext(uiSource + `
    const forest = {};
    const grass = {};
    TERRAIN.FOREST = forest;
    const unit = {gridRow:0, gridCol:0, attackRange:1, inventory:[], hasMoved:false, hasActed:false};
    const tile = {terrain:forest, passageName:'Cellar stairs'};
    const destination = {row:2, col:2};
    let target = null;
    let loot = null;
    let locks = [];
    const combat = {
      grid:{getTile:()=>tile, tilesInRange:()=>[{}], passages:new Map([[tile,[destination]]])},
      unitAt:()=>target, canAttackFrom:()=>true, lootAt:()=>loot,
      adjacentLocks:()=>locks, lockAccess:()=>null, moveOptions:()=>[destination]
    };
    const labels = () => buildContextualActions(unit, combat).map(a => a.label);
    let actions = buildContextualActions(unit, combat);
    assert.equal(actions.find(a => a.label === 'Attack').disabled, true);
    assert.equal(labels().includes('Hide in Brush'), true);
    assert.equal(labels().includes('Use Cellar stairs'), true);
    assert.equal(labels().includes('End Turn'), true);
    unit.hasMoved = true;
    unit.inventory.push('healing-potion');
    tile.terrain = grass;
    loot = {item:'healing-potion'};
    locks = [{id:'door', lockDC:15}];
    target = {isEnemy:true, isAlive:()=>true};
    actions = buildContextualActions(unit, combat);
    assert.equal(actions.find(a => a.label === 'Attack').disabled, false);
    assert.equal(labels().includes('Move'), false);
    assert.equal(labels().includes('Use Cellar stairs'), false);
    assert.equal(labels().includes('Hide in Brush'), false);
    assert.equal(labels().includes('Take healing potion'), true);
    assert.equal(labels().includes('Throw Potion'), true);
    assert.equal(actions.find(a => a.label === 'Pick Lock (DC 15)').disabled, true);
  `, { assert, window: { anime() {} }, anime() {}, TERRAIN: {}, worldItemName: item => item.replace('-', ' ') });
});
