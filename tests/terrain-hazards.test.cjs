const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = ['data', 'grid', 'marketTerrain', 'combat'].map(name => fs.readFileSync(
  path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('badlands contains a lake and gravel without breaking the road crossing', () => {
  vm.runInNewContext(source + `
    for (const seed of [0, 24, 25, -1]) {
      const grid = createSeededTown(seed, 'badlands');
      const cells = grid.tiles.flat();
      assert.ok(cells.some(tile => tile.terrain === TERRAIN.SAND));
      assert.ok(cells.some(tile => tile.terrain === TERRAIN.LAKE));
      assert.ok(grid.market.roads.some(road => road.surface === 'gravel'));
      assert.equal(grid.market.roads.filter(road => road.bridge).length, 1);
      const [start] = grid.playerSpawns, [end] = grid.enemySpawns;
      assert.ok(grid.findPath(start.row,start.col,end.row,end.col));
    }
  `, { assert });
});

test('ice breaks on the second crossing and melting rescues a soaked unit', () => {
  vm.runInNewContext(source + `
    const grid = new Grid(4);
    grid.tiles = Array.from({length:4}, (_,r) => Array.from({length:4}, (_,c) =>
      new Tile(r,c,c===1 ? TERRAIN.SHALLOW_WATER : TERRAIN.GRASS)));
    const [origin, pool, shore] = grid.tiles[1];
    const noop = () => {};
    const unit = {name:'Scout',hp:18,gridRow:1,gridCol:0,moveRange:3,
      takeDamage(amount){this.hp-=amount;return amount;} };
    const fight = new Combat(grid,[unit],{changeTileTerrain:noop,moveUnit:noop},
      {updateUnitPanel:noop,showFloatingNumber:noop,showMessage:noop},noop,noop);
    assert.equal(freezeShallows(new Tile(0,0,TERRAIN.LAKE)),false);
    assert.equal(freezeShallows(pool),true);
    assert.equal(fight._stressIce(unit,origin,[pool,shore]).broken,false);
    const crack = fight._stressIce(unit,origin,[pool,shore]);
    assert.equal(crack.broken,true);
    assert.equal(crack.route.at(-1),origin);
    assert.equal(pool.terrain,TERRAIN.SHALLOW_WATER);
    assert.equal(unit.hp,12);
    assert.equal(fight._effectiveMoveRange(unit),2);
    assert.equal(freezeShallows(pool),true);
    origin.unit = null; pool.unit=unit; unit.gridCol=1; pool.iceRounds=1;
    fight._advanceTerrainHazards();
    assert.equal(pool.unit,null);
    assert.equal(pool.terrain,TERRAIN.SHALLOW_WATER);
    assert.equal(grid.getTile(unit.gridRow,unit.gridCol).unit,unit);
    assert.equal(unit.hp,6);
  `, { assert });
});

test('fire spreads once downwind, and failed supports collapse a roof only once', () => {
  vm.runInNewContext(source + `
    const grid = createMarketGrid();
    const burning = grid.getTile(0,1), next = grid.getTile(0,2);
    burning.terrain = next.terrain = TERRAIN.FOREST;
    const noop = () => {};
    const fight = new Combat(grid,[],{}, {},noop,noop);
    fight._ignite(burning,'party');
    fight._advanceTerrainHazards();
    assert.equal(next.fire.side,'party');
    assert.equal(next.fire.rounds,3);
    const floor = grid.market.floors.find(piece => piece.row===4 && piece.col===5);
    const impact = describeImpact(grid,grid.getTile(4,5),2);
    const collapse = applyMarketImpact(grid,impact,'party');
    assert.equal(floor.roofCollapsed,true);
    assert.equal(collapse.collapsed.length,1);
    assert.equal(applyMarketImpact(grid,impact,'party').collapsed.length,0);
  `, { assert });
});
