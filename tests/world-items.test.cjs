const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const source = ['data', 'grid', 'marketTerrain', 'combat'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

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
