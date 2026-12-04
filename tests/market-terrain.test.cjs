const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scripts = ['data', 'grid', 'marketTerrain', 'combat'];
const source = scripts.map(name => fs.readFileSync(
  path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('Fireball miss breaches the market wall and replays the same damage remotely', () => {
  const context = vm.createContext({ assert });
  vm.runInContext(source + `
    const fireball = { id: 'fireball', name: 'Fireball', type: 'magic' };
    function battle() {
      const grid = createMarketGrid();
      const mage = { name: 'Mage', isAlive: () => true, skills: [fireball] };
      const target = { name: 'Guard', isAlive: () => true, gridRow: 4, gridCol: 4 };
      const noop = () => {};
      const scene = {
        clearHighlights: noop,
        renderMarketFeatures: noop,
        playAttackAnimation: (_caster, destination, _type, _skill, done) => {
          assert.equal(destination.gridRow, 4);
          assert.equal(destination.gridCol, 5);
          done();
        }
      };
      const ui = new Proxy({}, { get: () => noop });
      const combat = new Combat(grid, [mage, target], scene, ui, noop, noop);
      combat.localPlayerIndices = new Set([0]);
      combat.nextUnit = noop;
      combat.checkEndConditions = () => false;
      return { grid, mage, target, combat };
    }
    const host = battle();
    assert.equal(host.grid.reachableTiles(4, 5, 1).some(tile => tile.col === 6), false);
    host.combat.calcDamage = () => ({ roll: 1, miss: true, damage: 0 });
    Math.random = () => 0.26;
    let action;
    host.combat.onActionTaken = value => { action = JSON.parse(JSON.stringify(value)); };
    host.combat.doAttack(host.mage, host.target, fireball);
    assert.equal(host.grid.market.losses.host, 3);
    assert.equal(host.grid.findPath(4, 5, 4, 6).length, 1);
    assert.equal(host.grid.reachableTiles(4, 6, 1).some(tile => tile.col === 5), true);

    const guest = battle();
    guest.combat.localPlayerIndices = new Set([1]);
    guest.combat.state = COMBAT_STATE.REMOTE_TURN;
    Math.random = () => { throw new Error('Remote playback must not reroll'); };
    guest.combat.receiveRemoteAction(action);
    assert.equal(JSON.stringify(guest.grid.market), JSON.stringify(host.grid.market));
    assert.equal(applyMarketImpact(guest.grid, action.result.market, 'host').points, 0);
    assert.equal(resolveMarketMiss(guest.grid, { gridRow: 0, gridCol: 4 }, 0).impact, null);
  `, context);
});

test('committed movement follows a legal detour before a breach and crosses it after', () => {
  vm.runInNewContext(source + `
    const grid = createMarketGrid();
    // Use the same plain-data attachment path as a remote player.
    const remote = createMarketGrid();
    const copy = new Grid(remote.size);
    copy.tiles = remote.tiles;
    attachMarketTerrain(copy, JSON.parse(JSON.stringify(grid.market)));
    assert.equal(copy.findPath(4, 5, 4, 6, 1), null);
    assert.equal(copy.findPath(4, 6, 4, 5, 1), null);

    const unit = { gridRow: 4, gridCol: 5, moveRange: 1 };
    copy.getTile(4, 5).unit = unit;
    let route;
    const scene = {
      clearHighlights() {},
      moveUnit(_unit, _done, steps) { route = steps; }
    };
    const combat = new Combat(copy, [unit], scene, {}, null, null, { spdMod: 0, hitMod: 0 });
    combat.doMove(unit, 4, 6);
    assert.equal(unit.gridCol, 5);
    const detour = copy.findPath(4, 5, 4, 6);
    assert.ok(detour.length > 1);
    unit.moveRange = detour.length;
    combat.doMove(unit, 4, 6);
    assert.equal(route.length, detour.length);
    assert.ok(route[0].col !== 6);

    const outcome = resolveMarketMiss(copy, { gridRow: 4, gridCol: 4 }, 1);
    applyMarketImpact(copy, outcome, 'party');
    unit.moveRange = 1;
    combat.doMove(unit, 4, 5);
    assert.equal(route.length, 1);
    assert.equal(unit.gridCol, 5);
    assert.ok(copy.market.roads.some(road => road.layout === 'cross'));
  `, { assert });
});

test('doorways admit units, windows admit ranged shots with cover, and breaches clear sight', () => {
  vm.runInNewContext(source + `
    const grid = createMarketGrid();
    assert.equal(grid.findPath(4, 4, 4, 5, 1).length, 1);
    assert.equal(grid.findPath(4, 5, 3, 5, 1), null);
    assert.equal(grid.shotProfile(4, 5, 3, 5, false).visible, false);
    assert.equal(grid.shotProfile(4, 5, 3, 5, true).visible, true);
    assert.equal(grid.shotProfile(4, 5, 3, 5, true).cover, 2);
    assert.equal(grid.shotProfile(3, 5, 4, 5, true).cover, 2);
    assert.equal(grid.shotProfile(4, 5, 4, 6, true).visible, false);
    assert.equal(grid.shotProfile(4, 5, 3, 6, true).visible, false);

    const mage = { gridRow: 4, gridCol: 5, mag: 8, attackRange: 3 };
    const target = { gridRow: 3, gridCol: 5, res: 6 };
    const combat = new Combat(grid, [], {}, {}, null, null, { hitMod: 0 });
    const fireball = { type: 'magic', power: 1, range: 3 };
    Math.random = () => 0.45; // d20 = 10, plus 4 MAG; misses DC 15 with cover.
    assert.equal(combat.calcDamage(mage, target, fireball).miss, true);
    applyMarketImpact(grid, resolveMarketMiss(grid, { gridRow: 4, gridCol: 4 }, 1), 'party');
    assert.equal(grid.shotProfile(4, 5, 4, 6, true).visible, true);
    assert.equal(grid.shotProfile(4, 5, 3, 5, true).cover, 0);
    assert.equal(combat.calcDamage(mage, target, fireball).miss, false);
  `, { assert });
});

test('town seeds repeat the same board, with connected road exits and usable rooms', () => {
  vm.runInNewContext(source + `
    function snapshot(grid) {
      return JSON.stringify([grid.market, grid.tiles.map(row => row.map(tile => tile.terrain.name))]);
    }
    const first = createMarketGrid(24);
    assert.equal(snapshot(first), snapshot(createMarketGrid(24)));
    assert.notEqual(snapshot(first), snapshot(createMarketGrid(25)));
    assert.equal(first.findPath(4, 4, 4, 5, 1).length, 1);
    assert.equal(first.size, 16);
    assert.equal(first.market.floors.length, 9);
    for (const seed of [0, 24, 25, -1]) {
      const grid = createMarketGrid(seed);
      const roads = new Map(grid.market.roads.map(road => [road.row + ',' + road.col, road]));
      const ports = { straight: [0,2], cross: [0,1,2,3], end: [0] };
      for (const road of roads.values()) {
        for (const port of ports[road.layout]) {
          const direction = (port - road.rotation + 4) % 4;
          const [dr, dc] = MARKET_DIRECTIONS[direction];
          if (!grid.getTile(road.row + dr, road.col + dc)) continue;
          const neighbour = roads.get((road.row + dr) + ',' + (road.col + dc));
          assert.ok(neighbour && ports[neighbour.layout].some(next =>
            (next - neighbour.rotation + 4) % 4 === (direction + 2) % 4));
        }
      }
    }
  `, { assert });
});

test('road-facing lots, fence vaults, river checks, and brush targeting', () => {
  vm.runInNewContext(source + `
    const generated = createMarketGrid(24);
    const bridge = generated.market.roads.find(road => road.bridge);
    assert.ok(bridge);
    assert.ok(generated.getTile(bridge.row, bridge.col).terrain.passable);
    assert.equal(generated.getTile(bridge.row-1, bridge.col).terrain, TERRAIN.WATER);
    const market = { roads: [{ row: 2, col: 4 }], features: [], floors: [], losses: {} };
    assert.ok(stampTownBuilding(market, 6, 2, 2, null, () => true, { backDoor: true, fence: true }));
    assert.equal(market.floors[0].doorDirection, 1);
    assert.ok(market.features.some(f => f.kind === 'door' && f.direction === 3));
    assert.ok(market.features.some(f => f.kind === 'fence'));
    const grid = new Grid(5);
    grid.tiles = Array.from({length:5}, (_,r) => Array.from({length:5}, (_,c) =>
      new Tile(r,c,c===2 ? TERRAIN.WATER : (r===2 && c===3 ? TERRAIN.FOREST : TERRAIN.GRASS))));
    grid.addEdgeFeature({ row:2, col:0, kind:'fence', hp:1 },2,1);
    assert.equal(grid.specialTraversal(2,0,2,1,2),'vault');
    assert.equal(grid.specialTraversal(2,1,2,3,2),'ford');
    assert.equal(grid.specialTraversal(2,1,2,3,1),null);
    const noop = () => {};
    const unit = {name:'Scout',gridRow:2,gridCol:1,moveRange:2,spd:8,attackRange:4};
    const combat = new Combat(grid,[unit],{clearHighlights:noop, moveUnit:(_u,done)=>done()},
      new Proxy({}, {get:()=>noop}),null,null,{spdMod:0});
    combat.nextUnit = noop;
    combat.turnOrder = [unit];
    grid.getTile(2,1).unit=unit;
    Math.random=()=>0;
    combat.doMove(unit,2,3);
    assert.equal(unit.gridCol,1);
    assert.equal(unit.hasMoved,true);
    Math.random=()=>0.99;
    combat.doMove(unit,2,3);
    assert.equal(unit.gridCol,3);
    combat.hideInBrush();
    assert.equal(unit.hiddenInBrush,true);
    assert.equal(combat.canAttackFrom({gridRow:0,gridCol:3,attackRange:4,isEnemy:true},unit,null),false);
    assert.equal(combat.canAttackFrom({gridRow:1,gridCol:3,attackRange:4,isEnemy:true},unit,null),true);
  `, { assert });
});
