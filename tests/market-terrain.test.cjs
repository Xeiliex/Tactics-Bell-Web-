const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scripts = ['data', 'grid', 'marketTerrain', 'character', 'editorBattle', 'combat'];
const source = scripts.map(name => fs.readFileSync(
  path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('Fireball miss breaches the market wall and replays the same damage remotely', () => {
  const context = vm.createContext({ assert });
  vm.runInContext(source + `
    const fireball = { id: 'fireball', name: 'Fireball', type: 'magic' };
    function battle() {
      const grid = createMarketGrid();
      const mage = { name: 'Mage', gridRow: 4, gridCol: 3, hasMoved:false, hasActed:false, isAlive: () => true, skills: [fireball] };
      const target = { name: 'Guard', isAlive: () => true, gridRow: 4, gridCol: 4 };
      const noop = () => {};
      const scene = {
        clearHighlights: noop,
        setUnitGlow: noop,
        highlightTiles: noop,
        renderMarketFeatures: noop,
        playAttackAnimation: (_caster, destination, _type, _skill, done) => {
          assert.equal(destination.gridRow, 4);
          assert.equal(destination.gridCol, 5);
          done();
        }
      };
      const ui = new Proxy({}, { get: () => noop });
      const combat = new Combat(grid, [mage, target], scene, ui, noop, noop);
      combat.buildTurnOrder();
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

test('seeded terrain survives scenario export and keeps roads, river and lots connected', () => {
  vm.runInNewContext(source + `
    function snapshot(seed) {
      return JSON.stringify(createEditorTemplate(createMarketGrid(seed), 'Town'));
    }
    const first = JSON.parse(snapshot(24));
    const other = JSON.parse(snapshot(25));
    assert.equal(snapshot(24), snapshot(24));
    assert.notEqual(JSON.stringify(first.terrain), JSON.stringify(other.terrain));
    assert.notEqual(JSON.stringify(first.market.roads), JSON.stringify(other.market.roads));
    assert.notEqual(JSON.stringify(first.market.floors), JSON.stringify(other.market.floors));
    assert.equal(first.market.seed, 24);
    assert.equal(first.width, 16);
    assert.equal(JSON.stringify(createBattlefield(1, { get: () => null }).market), JSON.stringify(first.market));
    assert.equal(createBattlefield(1, { get: key => key === 'seed' ? '25' : null }).market.seed, 25);
    assert.equal(createBattlefield(1, { get: () => null },-62).market.seed,-62);
    assert.equal(createBattlefield(1, { get: key => key === 'seed' ? '25' : null },-62).market.seed,25);
    assert.equal(createBattlefield(2, { get: () => null }).market.seed, 25);
    assert.equal(createMarketGrid().findPath(4, 4, 4, 5, 1).length, 1);
    const restored = buildEditorBattle(first).grid;
    assert.equal(JSON.stringify(restored.market), JSON.stringify(first.market));
    assert.ok(restored.findPath(first.units[0].row, first.units[0].col, first.units[1].row, first.units[1].col));

    const ports = { straight: [0,2], bend: [0,1], tee: [0,1,3], cross: [0,1,2,3], end: [0] };
    const directions = road => ports[road.layout].map(port => (port - road.rotation + 4) % 4);
    const generatedTypes = new Set();
    for (const seed of [...Array.from({length:128}, (_, i) => i - 64), Number.MAX_SAFE_INTEGER]) {
      const grid = createMarketGrid(seed);
      const roads = new Map(grid.market.roads.map(road => [road.row + ',' + road.col, road]));
      const [start] = grid.playerSpawns;
      const [finish] = grid.enemySpawns;
      const seen = new Set();
      const exits = [];
      const queue = [roads.get(start.row + ',' + start.col)];
      while (queue.length) {
        const road = queue.pop();
        if (seen.has(road)) continue;
        seen.add(road);
        for (const direction of directions(road)) {
          const [dr, dc] = MARKET_DIRECTIONS[direction];
          if (!grid.getTile(road.row + dr, road.col + dc)) {
            exits.push(direction);
            continue;
          }
          const neighbour = roads.get((road.row + dr) + ',' + (road.col + dc));
          assert.ok(neighbour && directions(neighbour).includes((direction + 2) % 4));
          queue.push(neighbour);
        }
      }
      assert.equal(seen.size, roads.size);
      assert.equal(exits.sort().join(','), '0,1,2,3');
      assert.ok(grid.market.roads.some(road => road.layout === 'bend'));
      const bridges = grid.market.roads.filter(road => road.bridge);
      assert.equal(bridges.length, 1);
      const [bridge] = bridges;
      assert.equal(directions(bridge).sort().join(','), '1,3');
      assert.equal(grid.getTile(bridge.row - 1, bridge.col).terrain, TERRAIN.WATER);
      assert.equal(grid.getTile(bridge.row + 1, bridge.col).terrain, TERRAIN.WATER);
      const bridgeTile = grid.getTile(bridge.row, bridge.col);
      assert.ok(grid.findPath(start.row, start.col, finish.row, finish.col).includes(bridgeTile));
      bridgeTile.terrain = TERRAIN.WATER;
      assert.equal(grid.findPath(start.row, start.col, finish.row, finish.col), null);
      bridgeTile.terrain = TERRAIN.COBBLESTONE_ROAD;
      assert.ok(grid.tiles.flat().some(tile => tile.terrain === TERRAIN.MOUNTAIN));
      assert.ok(grid.tiles.flat().some(tile => tile.terrain === TERRAIN.RIVERBANK));
      assert.ok(grid.market.floors.length >= 8);
      assert.equal(grid.market.buildings.length, 1);
      const house = grid.market.buildings[0];
      const doors = grid.market.features.filter(edge => edge.kind === 'door');
      assert.ok(doors.length && doors.every(door=>door.closed));
      doors.forEach(door => { door.closed = false; });
      generatedTypes.add(house.typeId);
      const large = house.typeId === 'two-room-cottage';
      assert.equal(grid.market.loot.length, large ? 3 : 2);
      assert.equal(grid.market.floors.filter(floor => floor.buildingId === house.id).length, large ? 20 : 6);
      assert.equal(new Set(grid.market.floors.map(floor => floor.row + ',' + floor.col)).size,grid.market.floors.length);
      if (large) {
        const chest = grid.market.loot.find(item => item.buildingId === house.id);
        assert.ok(chest?.locked && grid.findPath(start.row,start.col,chest.row,chest.col));
        const rear = grid.market.features.find(edge => edge.buildingId === house.id && edge.name === 'Rear door');
        const [dr,dc] = MARKET_DIRECTIONS[rear.direction];
        assert.equal(grid.findPath(rear.row,rear.col,rear.row + dr,rear.col + dc,1).length,1);
      }
      for (const player of grid.playerSpawns) for (const enemy of grid.enemySpawns) {
        assert.ok(grid.findPath(player.row,player.col,enemy.row,enemy.col));
      }
      for (const lot of grid.market.floors) {
        assert.ok(grid.findPath(start.row, start.col, lot.row, lot.col));
        if (lot.doorDirection === undefined) continue;
        const [dr, dc] = MARKET_DIRECTIONS[lot.doorDirection];
        assert.ok(roads.has((lot.row + dr) + ',' + (lot.col + dc)));
        assert.equal(grid.findPath(lot.row + dr, lot.col + dc, lot.row, lot.col, 1).length, 1);
      }
    }
    assert.deepEqual([...generatedTypes].sort(),['house','two-room-cottage']);
  `, { assert });
});

test('the two-room house has a road door, a rear exit, and a load-bearing partition', () => {
  vm.runInNewContext(source + `
    const grid = new Grid(9);
    grid.tiles = Array.from({length:9}, (_, row) => Array.from({length:9}, (_, col) =>
      new Tile(row,col,TERRAIN.GRASS)));
    const market = { roads:[{row:5,col:4}], features:[], floors:[], losses:{} };
    const house = stampTownHouse(market,9,4,4,null,()=>true,{backDoor:true});
    assert.equal(house.direction,2);
    assert.equal(house.typeId,'house');
    assert.equal(BUILDING_TYPES[house.typeId].levels[1].access,'stairs');
    assert.equal(market.furnishings[0].asset,'oak-sideboard');
    assert.equal(market.floors.filter(f => f.room === 'Hall').length,4);
    assert.equal(market.floors.filter(f => f.room === 'Side room').length,2);
    assert.equal(market.floors.filter(f => f.furnished).length,2);
    assert.equal(stampTownHouse(market,9,4,4,2,()=>true),null);
    attachMarketTerrain(grid,market);
    assert.equal(grid.findPath(5,4,4,4,1).length,1);
    assert.equal(grid.findPath(4,4,4,5,1).length,1);
    assert.equal(grid.findPath(2,4,3,4,1).length,1);
    assert.equal(grid.findPath(3,4,3,5,1),null);
    assert.equal(grid.shotProfile(2,5,3,5,true).cover,2);
    const partition = market.features.find(f => f.row === 3 && f.col === 4 && f.direction === 1);
    assert.equal(applyMarketImpact(grid,{changes:[{id:partition.id,hp:0}]},'party').collapsed.length,0);
    assert.equal(grid.findPath(3,4,3,5,1).length,1);
    const collapse = {changes:market.features.map(f=>({id:f.id,hp:0}))};
    assert.equal(applyMarketImpact(grid,collapse,'party').collapsed[0],house);
    assert.equal(house.roofCollapsed,true);
    assert.equal(applyMarketImpact(grid,collapse,'party').collapsed.length,0);
  `, { assert });
});

test('generated cottage upper floors round-trip, stack above their rooms, and use stairs in either direction', () => {
  const bundled = fs.readFileSync(path.join(__dirname,'../public/street-lab/seeded-town-upper.json'),'utf8');
  vm.runInNewContext(source + `
    for (const original of [createCottageGrid({upperFloor:true}),
      createSeededTown(24,undefined,{upperFloor:true}),createSeededTown(-64,undefined,{upperFloor:true})]) {
      const snapshot = JSON.parse(JSON.stringify(createEditorTemplate(original,'Upper floor')));
      if (snapshot.market.seed === 24) assert.equal(JSON.stringify(snapshot.market),JSON.stringify(JSON.parse(bundled).market));
      const {grid,party} = buildEditorBattle(snapshot);
      const stair = grid.market.links.find(link => link.name === 'Cottage stairs');
      const [ground,upper] = stair.ends.map(cell => grid.getTile(...cell));
      const area = grid.market.areas.find(area => area.name === upper.area);
      assert.equal(upper.z,1);
      assert.equal(upper.surfaceHeightMm,50);
      assert.equal(Math.abs(upper.x - ground.x) + Math.abs(upper.y - ground.y),1);
      assert.ok(grid.getTileAtPosition(upper.x,upper.y,0));
      assert.ok(area.cells.length >= 2 && area.cells.every(([row]) => row >= grid.market.groundSize));
      assert.equal(grid.findPath(ground.row,ground.col,upper.row,upper.col,1)[0],upper);
      assert.equal(grid.findPath(upper.row,upper.col,ground.row,ground.col,1)[0],ground);
      assert.equal(grid.shotProfile(ground.row,ground.col,upper.row,upper.col,true).visible,false);
      const [actor] = party;
      grid.getTile(actor.gridRow,actor.gridCol).unit = null;
      actor.gridRow = ground.row; actor.gridCol = ground.col; ground.unit = actor;
      const fight = new Combat(grid,[actor],{}, {},()=>{},()=>{});
      fight.turnOrder = [actor];
      fight.state = COMBAT_STATE.PLAYER_ACTION;
      assert.equal(fight.passageDestination(actor),upper);
      upper.unit = {hp:1};
      assert.equal(fight.passageDestination(actor),null);
    }
  `, {assert,bundled});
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
