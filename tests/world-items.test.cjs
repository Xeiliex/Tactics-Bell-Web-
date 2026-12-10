const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const source = ['data', 'grid', 'marketTerrain', 'combat'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('authored windows preserve facing and make shutters, slit cover and breaches affect play', () => {
  vm.runInNewContext(source + `
    const scenario = {terrain:Array.from({length:4},()=>Array(4).fill('grass')),
      market:{features:[{id:'existing-wall',row:1,col:1,direction:1,kind:'wall',hp:2}]}};
    const authored = placeWindowEdge(scenario,1,2,3,'noble',true);
    assert.equal(authored.id,'existing-wall');
    assert.equal(authored.direction,1);
    assert.equal(authored.shuttered,true);
    assert.equal(placeWindowEdge(scenario,0,0,0,'ordinary',false),null);
    assert.equal(scenario.market.features.length,1);

    const grid = createWindowDrillGrid();
    const windows = grid.market.features.filter(feature => feature.row === 7 && feature.direction === 2);
    const cottage = windows.find(feature => feature.col === 6);
    const actor = {name:'Scout',gridRow:8,gridCol:6,inventory:['healing-potion','healing-potion'],isAlive:()=>true,healHp:()=>0};
    const ally = {name:'Ally',gridRow:7,gridCol:6,hp:2,isAlive:()=>true,
      healHp(amount) { this.hp += amount; return amount; }};
    const noop = () => {};
    const scene = new Proxy({playAttackAnimation:(_unit,_tile,_type,_id,done)=>done()},
      {get:(target,key)=>target[key] || noop});
    const fight = new Combat(grid,[actor,ally],scene,new Proxy({},{get:()=>noop}),noop,noop);
    fight.nextUnit = noop;
    fight.turnOrder = [actor];
    fight.state = COMBAT_STATE.PLAYER_ACTION;
    assert.equal(grid.shotProfile(8,6,7,6,true).cover,2);
    assert.equal(grid.shotProfile(8,7,7,7,true).cover,4);
    assert.equal(grid.shotProfile(8,4,7,4,true).visible,false);
    assert.equal(fight.toggleShutter(actor,cottage.id),true);
    assert.equal(grid.shotProfile(8,6,7,6,true).visible,false);
    fight.beginPotionThrow();
    fight.throwPotion(actor,8,6);
    assert.equal(ally.hp,2);
    actor.hasActed = false;
    fight.state = COMBAT_STATE.PLAYER_ACTION;
    assert.equal(fight.toggleShutter(actor,cottage.id),true);
    fight.beginPotionThrow();
    fight.throwPotion(actor,8,6);
    assert.equal(ally.hp,8);
    actor.hasActed = false;
    fight.state = COMBAT_STATE.PLAYER_ACTION;
    assert.equal(fight.toggleShutter(actor,cottage.id),true);
    assert.equal(grid.findPath(8,6,7,6,1),null);
    applyMarketImpact(grid,{changes:[{id:cottage.id,hp:0}]},'party');
    assert.equal(grid.shotProfile(8,6,7,6,true).cover,0);
    assert.equal(grid.findPath(8,6,7,6,1).length,1);
    assert.equal(fight.toggleShutter(actor,cottage.id),false);
  `,{assert});
});

test('loot is claimed once and a thrown potion splashes through windows but not solid walls', () => {
  vm.runInNewContext(source + `
    function fixture(remote) {
      const make = (r,c,hp) => ({name: 'Unit', gridRow:r, gridCol:c, hp,
        isAlive() { return this.hp > 0; },
        healHp(amount) { const gain = Math.min(10-this.hp, amount); this.hp += gain; return gain; }});
      const actor = make(4,5,4);
      const ally = make(4,4,2);
      const enemy = make(3,5,5);
      const sheltered = make(4,6,1);
      const dead = make(5,5,0);
      const grid = createMarketGrid();
      const noop = () => {};
      const scene = {renderRoomLoot: noop, clearHighlights: noop, highlightTiles: noop,
        playAttackAnimation: (_u, destination, type, id, done) => {
          assert.equal(destination.gridRow,4);
          assert.equal(destination.gridCol,5);
          assert.equal(id,'potion');
          done();
        }};
      const fight = new Combat(grid,[actor,ally,enemy,sheltered,dead],scene,
        new Proxy({}, {get:()=>noop}),noop,noop);
      fight.turnOrder = [actor];
      fight.nextUnit = noop;
      fight.state = remote ? COMBAT_STATE.REMOTE_TURN : COMBAT_STATE.PLAYER_ACTION;
      return {fight, actor, ally, enemy, sheltered, dead};
    }
    const local = fixture(false);
    const replay = fixture(true);
    const actions = [];
    local.fight.onActionTaken = action => actions.push(action);
    local.fight.takeWorldItem(local.actor);
    local.fight.takeWorldItem(local.actor);
    assert.equal(local.actor.inventory.length,1);
    assert.equal(local.fight.lootAt(local.actor),undefined);
    replay.fight.receiveRemoteAction(actions[0]);
    replay.fight.receiveRemoteAction(actions[0]);
    assert.equal(replay.actor.inventory.length,1);
    local.actor.hasActed = replay.actor.hasActed = false;
    local.fight.beginPotionThrow();
    local.fight.throwPotion(local.actor,4,6);
    assert.equal(local.actor.inventory.length,1);
    local.fight.handleTileClick(4,5);
    replay.fight.receiveRemoteAction(actions[1]);
    for (const result of [local,replay]) {
      assert.equal(result.actor.inventory.length,0);
      assert.equal(result.actor.hp,10);
      assert.equal(result.ally.hp,8);
      assert.equal(result.enemy.hp,10);
      assert.equal(result.sheltered.hp,1);
      assert.equal(result.dead.hp,0);
    }
    assert.equal(actions.length,2);
  `, {assert});
});

test('the cottage supports entering, shooting through a window, opening a chest and leaving by the back', () => {
  vm.runInNewContext(source + `
    const grid = createCottageGrid();
    const actor = {name:'Scout',classId:'archer',gridRow:3,gridCol:5,inventory:[],isAlive:()=>true};
    const noop = () => {};
    const fight = new Combat(grid,[actor],new Proxy({},{get:()=>noop}),new Proxy({},{get:()=>noop}),noop,noop);
    fight.state = COMBAT_STATE.PLAYER_ACTION;
    fight.turnOrder = [actor];
    fight.nextUnit = noop;
    const front = fight.adjacentDoors(actor)[0];
    assert.equal(grid.market.floors.length,20);
    assert.equal(grid.shotProfile(3,5,4,5,true).visible,false);
    assert.equal(fight.setDoorClosed(actor,front.id,false),true);
    assert.equal(grid.findPath(3,5,4,5,1).length,1);
    assert.equal(fight.setDoorClosed(actor,front.id,true),true);
    assert.equal(grid.shotProfile(3,5,4,5,true).visible,false);
    assert.equal(fight.setDoorClosed(actor,front.id,false),true);
    assert.equal(grid.shotProfile(7,6,8,6,true).cover,2);
    assert.ok(grid.findPath(4,5,6,6));
    assert.equal(grid.findPath(7,5,8,5,1),null);
    actor.gridRow = 7;
    actor.gridCol = 5;
    const rear = fight.adjacentDoors(actor).find(door => door.name === 'Rear door');
    assert.equal(fight.setDoorClosed(actor,rear.id,false),true);
    assert.equal(grid.findPath(7,5,8,5,1).length,1);
    actor.gridRow = 4;
    const interior = fight.adjacentDoors(actor).find(door => door.name === 'Interior door');
    assert.equal(fight.setDoorClosed(actor,interior.id,false),true);
    const chestTile = grid.market.loot.find(item => item.chest);
    assert.ok(grid.findPath(4,5,chestTile.row,chestTile.col));
    actor.gridRow = chestTile.row;
    actor.gridCol = chestTile.col;
    assert.equal(fight.lootAt(actor),undefined);
    const chest = fight.adjacentLocks(actor)[0];
    fight.state = COMBAT_STATE.REMOTE_TURN;
    fight.tryLock(actor,chest.id,true,10);
    assert.equal(chest.locked,false);
    actor.hasActed = false;
    fight.takeWorldItem(actor,true);
    assert.equal(actor.inventory[0],'healing-potion');
  `, {assert});
});

test('standard and heavy arrows use distinct shatter chances and preserve the window firing position', () => {
  vm.runInNewContext(source + `
    for (const projectile of ['standard','heavy']) {
      const grid = createWindowDrillGrid();
      const actor = {name:'Scout',classId:'archer',gridRow:8,gridCol:6,attackRange:4,moveRange:3,inventory:[],isAlive:()=>true};
      const noop = () => {};
      const fight = new Combat(grid,[actor],new Proxy({},{get:()=>noop}),new Proxy({},{get:()=>noop}),noop,noop);
      fight.turnOrder = [actor];
      fight.nextUnit = noop;
      fight.state = COMBAT_STATE.PLAYER_ACTION;
      const target = fight.windowArrowTargets(actor).find(entry => entry.window.row === 7 && entry.window.col === 6);
      target.window.shuttered = true;
      fight.beginWindowArrow(actor,projectile);
      assert.equal(fight.fireWindowArrow(actor,target.tile.row,target.tile.col,50),true);
      assert.equal(target.window.shuttered,false);
      assert.equal(target.window.hp,projectile === 'heavy' ? 0 : 1);
      assert.equal(actor.hasActed,true);
      actor.gridRow = 7; actor.gridCol = 7;
      assert.ok(fight.arrowSlitTiles(actor).some(tile => tile.row === 7 && tile.col === 7));
    }
  `, {assert});
});
