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
