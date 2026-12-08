const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = ['data', 'grid', 'marketTerrain', 'combat'].map(name => fs.readFileSync(
  path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('Haste and Ice Lance change only pending turns and network playback agrees', () => {
  vm.runInNewContext(source + `
    const noop = () => {};
    const haste = CLASSES.healer.skills.find(skill => skill.id === 'haste');
    const ice = CLASSES.mage.skills.find(skill => skill.id === 'icelance');
    function fixture(remote) {
      const grid = new Grid(5);
      grid.tiles = Array.from({length:5}, (_,r) => Array.from({length:5}, (_,c) => new Tile(r,c,TERRAIN.GRASS)));
      const units = ['Caster','First','Foe','Last'].map((name, i) => ({
        name, spd: 10-i, gridRow: 2, gridCol: i, isEnemy: i === 2, mag: 16, res: 4, hp: 50,
        skills: [haste, ice], isAlive() { return this.hp > 0; },
        takeDamage(amount) { this.hp -= amount; return amount; }
      }));
      units.forEach(unit => { grid.getTile(unit.gridRow,unit.gridCol).unit = unit; });
      const displays = [], actions = [];
      const ui = new Proxy({ updateTurnOrder: (pending, actor) =>
        displays.push([actor.name,...pending.map(unit => unit.name)].join(',')) }, { get: (obj, key) => obj[key] || noop });
      const scene = { clearHighlights: noop, setUnitGlow: noop, highlightTiles: noop, playAttackAnimation: (_a,_t,_kind,_id,done) => done() };
      const fight = new Combat(grid, units, scene, ui, noop, noop);
      fight.buildTurnOrder();
      fight.state = remote ? COMBAT_STATE.REMOTE_TURN : COMBAT_STATE.PLAYER_TARGET;
      fight.nextUnit = () => { fight.currentIdx++; };
      fight.checkEndConditions = () => false;
      fight.onActionTaken = action => actions.push(action);
      return { fight, units, displays, actions };
    }
    const local = fixture(false);
    local.fight.doAttack(local.units[0], local.units[3], haste);
    assert.equal(local.displays[0], 'Caster,Last,First,Foe');
    assert.equal(local.fight.currentUnit().name, 'Last');
    assert.equal(local.units[3].hp, 50);
    const remote = fixture(true);
    remote.fight.receiveRemoteAction(local.actions[0]);
    assert.equal(remote.displays[0], local.displays[0]);
    assert.equal(remote.actions.length, 0);
    const miss = fixture(false);
    miss.fight.doAttack(miss.units[0], miss.units[2], ice, { miss:true, roll:1 });
    assert.equal(miss.fight.pendingTurns().map(u=>u.name).join(','), 'First,Foe,Last');
    const hit = fixture(false);
    hit.fight.doAttack(hit.units[0], hit.units[2], ice, { miss:false, roll:18, damage:5 });
    assert.equal(hit.displays[0], 'Caster,First,Last,Foe');
    assert.equal(hit.units[2].hp, 45);
    assert.equal(hit.fight._changeInitiative(hit.units[0], haste), '');
    hit.fight.buildTurnOrder();
    assert.equal(hit.fight.pendingTurns().map(u => u.name).join(','), 'First,Foe,Last');
  `, {assert});
});

test('Skip Turn accepts local selection and de-duplicates a wait received mid-move', () => {
  vm.runInNewContext(source + `
    const noop = () => {};
    const grid = new Grid(4);
    grid.tiles = Array.from({length:4}, (_,r) => Array.from({length:4}, (_,c) => new Tile(r,c,TERRAIN.GRASS)));
    const unit = { gridRow:1, gridCol:1, moveRange:1, isAlive: () => true };
    grid.getTile(1,1).unit = unit;
    let done;
    const scene = { clearHighlights:noop, moveUnit: (_u,callback) => { done=callback; } };
    const fight = new Combat(grid,[unit],scene,{showMessage:noop},noop,noop);
    fight.buildTurnOrder();
    let advanced = 0;
    fight.nextUnit = () => { advanced++; };
    fight.state = COMBAT_STATE.ENEMY_TURN;
    fight.doWait();
    assert.equal(advanced,0);
    fight.state = COMBAT_STATE.PLAYER_SELECT;
    fight.doWait();
    fight.doWait();
    assert.equal(advanced,1);
    unit.hasActed = false;
    fight.state = COMBAT_STATE.REMOTE_TURN;
    fight.receiveRemoteAction({kind:'move', unitIdx:0, row:1, col:2});
    fight.receiveRemoteAction({kind:'wait', unitIdx:0});
    fight.receiveRemoteAction({kind:'wait', unitIdx:0});
    assert.equal(advanced,1);
    done();
    assert.equal(advanced,2);
    assert.equal(unit.hasActed,true);
  `, {assert});
});
