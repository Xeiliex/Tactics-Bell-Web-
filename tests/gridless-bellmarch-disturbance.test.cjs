const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', 'public', 'js');
const source = ['data', 'loot', 'character', 'grid', 'marketTerrain', 'story', 'bellmarch', 'npc-dialogue-ui', 'gridless']
  .map(name => fs.readFileSync(path.join(root, `${name}.js`), 'utf8'))
  .join('\n');

const helpers = `
  const G = Gridless, IDS = G.IDS;
  const same = (a, b, message) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), message);
  const create = () => G.Session.create({ scenarioId: IDS.bellmarch });
  const player = s => G.playerUnit(s);
  const foes = s => s.state.units.filter(u => u.side === 'enemy' && G.isAlive(u));
  const confront = s => G.Session.submit(s, { type: 'district-disturbance', unitId: IDS.player });
  function standNearDisturbance(s) {
    const to = G.bellmarchAnchor(s, 'disturbance');
    player(s).pos = { areaId: to.areaId, x: to.x, y: to.y };
  }
  // Deterministic route to a win: sturdy player, 1 HP raiders, then attack, close in, or end the turn.
  function winFight(s) {
    const p = player(s);
    p.maxHp = p.hp = 500;
    foes(s).forEach(f => { f.hp = 1; });
    for (let i = 0; i < 400 && s.state.mode === 'combat'; i++) {
      const active = G.Scheduler.activeUnit(s);
      if (active.side === 'enemy') { G.Scheduler.stepAI(s); continue; }
      const target = foes(s).find(G.isAlive);
      const hit = G.Session.submit(s, { type: 'attack', unitId: p.id, targetId: target.id });
      if (hit.ok) continue;
      if (hit.reason === 'already-acted') { G.Session.submit(s, { type: 'wait', unitId: p.id }); continue; }
      const goal = G.Nav.nearestFreePoint(s, target.pos.areaId, target.pos.x, target.pos.y, p.radius, { ignoreUnitIds: [p.id] });
      const route = G.Nav.findRoute(s, p.pos, goal, p.radius, { ignoreUnitIds: [p.id] });
      const cut = route && G.Nav.truncateRoute(route, p.turn.move);
      const moved = cut && cut.pos && cut.length > 0.05 &&
        G.Session.submit(s, { type: 'move', unitId: p.id, to: cut.pos }).ok;
      if (!moved) G.Session.submit(s, { type: 'wait', unitId: p.id });
    }
  }
`;

function run(code) {
  vm.runInNewContext(`${source}\n${helpers}\n${code}`, { assert });
}

test('Confronting the disturbance starts a local battle in place with only the raiders', () => {
  run(`
    const s = create();
    assert.equal(confront(s).reason, 'out-of-range', 'not allowed from the district entry');
    standNearDisturbance(s);
    const before = { pos: { ...player(s).pos }, areaId: player(s).pos.areaId, grid: s.scenarioGrid };
    const npcPositions = JSON.parse(JSON.stringify(s.npcs.map(n => n.pos)));
    const result = confront(s);
    assert.ok(result.ok, result.reason);
    assert.equal(s.state.mode, 'combat');
    same(player(s).pos.areaId, before.areaId);
    assert.equal(s.scenarioGrid, before.grid, 'same district scene');
    same(player(s).pos, before.pos, 'exact player position');
    same(foes(s).map(f => f.name), ['Market brigand', 'Market raider']);
    same(s.state.combat.order.slice().sort(), [IDS.player, 'market-brigand', 'market-raider'].sort());
    same(s.npcs.map(n => n.pos), npcPositions, 'NPCs untouched');
    assert.equal(confront(s).ok, false, 'no second encounter mid-battle');
    assert.equal(G.Session.submit(s, { type: 'district-wait', unitId: player(s).id }).ok, false, 'clock frozen in combat');
  `);
});

test('Winning resolves once, rewards once, and cannot retrigger', () => {
  run(`
    const s = create();
    standNearDisturbance(s);
    const minute = s.state.district.minute, node = s.state.district.node;
    confront(s);
    winFight(s);
    assert.equal(s.state.mode, 'explore');
    assert.equal(s.state.district.cleared.market, true);
    assert.equal(s.state.district.gold, 30);
    assert.equal(s.state.district.minute, minute);
    assert.equal(s.state.district.node, node, 'audience quest untouched');
    assert.equal(confront(s).reason, 'already-cleared');
    assert.equal(G.bellmarchDisturbance(s).ok, false);
    assert.equal(s.state.district.gold, 30);
  `);
});

test('A loss retreats to the entry at 1 HP and leaves the disturbance open', () => {
  run(`
    const s = create();
    standNearDisturbance(s);
    confront(s);
    player(s).hp = 1;
    const p = player(s);
    for (let i = 0; i < 200 && s.state.mode === 'combat'; i++) {
      const active = G.Scheduler.activeUnit(s);
      if (active.side === 'enemy') G.Scheduler.stepAI(s);
      else G.Session.submit(s, { type: 'wait', unitId: p.id });
    }
    assert.equal(s.state.mode, 'explore');
    assert.equal(p.hp, 1);
    assert.ok(!s.state.district.cleared.market);
    assert.equal(s.state.district.gold, 15);
    const d = G.bellmarchAnchor(s, 'disturbance');
    assert.ok(Math.hypot(p.pos.x - d.x, p.pos.y - d.y) > 4, 'retreated away from the disturbance');
    standNearDisturbance(s);
    assert.ok(confront(s).ok, 'can try again');
    assert.equal(foes(s).length, 2, 'no duplicate raiders');
  `);
});

test('Mid-battle checkpoint resumes the same fight', () => {
  run(`
    const s = create();
    standNearDisturbance(s);
    confront(s);
    const [first, second] = foes(s);
    first.hp = 7;
    second.hp = 0; second.state = 'dead';
    const saved = JSON.parse(JSON.stringify(G.Session.snapshot(s)));
    const r = G.Checkpoint.restore(saved);
    assert.ok(r.ok, r.reason);
    const t = r.session;
    assert.equal(t.state.mode, 'combat');
    same(foes(t).map(f => [f.id, f.hp]), foes(s).map(f => [f.id, f.hp]));
    same(t.state.combat.order, s.state.combat.order);
    same(player(t).pos, player(s).pos);
    saved.district.encounter.units[1].id = 'bogus';
    assert.equal(G.Checkpoint.restore(saved).reason, 'invalid-district-encounter');
  `);
});

test('Reload after victory keeps outcome, position, health and district fields', () => {
  run(`
    const s = create();
    standNearDisturbance(s);
    confront(s);
    winFight(s);
    player(s).hp = 23;
    const saved = JSON.parse(JSON.stringify(G.Session.snapshot(s)));
    const t = G.Checkpoint.restore(saved).session;
    assert.equal(t.state.mode, 'explore');
    assert.equal(t.state.district.cleared.market, true);
    assert.equal(player(t).hp, 23);
    same(player(t).pos, player(s).pos);
    ['minute', 'node', 'gold'].forEach(k => assert.equal(t.state.district[k], s.state.district[k], k));
    same(t.state.district.supplyStock, s.state.district.supplyStock);
    assert.equal(foes(t).length, 0);
    assert.equal(confront(t).reason, 'already-cleared');

    const old = JSON.parse(JSON.stringify(saved));
    delete old.district.cleared; delete old.district.hp;
    assert.ok(!G.Checkpoint.restore(old).session.state.district.cleared.market, 'legacy saves stay untriggered');
  `);
});
