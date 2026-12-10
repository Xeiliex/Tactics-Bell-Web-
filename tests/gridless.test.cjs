const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', 'public', 'js');
const source = ['data', 'loot', 'character', 'grid', 'marketTerrain', 'story', 'bellmarch', 'gridless']
  .map(name => fs.readFileSync(path.join(root, `${name}.js`), 'utf8'))
  .join('\n');

// Everything runs inside one vm context; compare via JSON to avoid cross-realm deepEqual pitfalls.
const helpers = `
  const G = Gridless, IDS = G.IDS;
  function mk(seed) { return G.Session.create({ seed: seed || 11 }); }
  function place(s, id, areaId, x, y) { G.unitById(s, id).pos = { areaId, x, y }; }
  function claim(s) {
    place(s, 'alina', IDS.hall, 12.4, 4.6);
    const r = G.Session.submit(s, { type: 'interact', unitId: 'alina', targetId: IDS.niche });
    assert.ok(r.ok, 'niche interaction should succeed');
  }
  function combatScene(seed) {
    const s = mk(seed);
    claim(s);
    place(s, IDS.crawlers[0], IDS.hall, 8.5, 3.0);
    place(s, IDS.crawlers[1], IDS.hall, 2, 7);
    assert.ok(G.Session.engage(s));
    return s;
  }
  function weakenAndHit(s) {
    const p = G.playerUnit(s), c = G.unitById(s, IDS.crawlers[0]);
    p.hp = 3;
    place(s, 'alina', IDS.hall, 8.5, 4.4);
    for (let i = 0; i < 60 && !s.state.flags.bellFired; i++) {
      c.turn.acted = false;
      const v = G.Commands.validate(s, { type: 'attack', unitId: c.id, targetId: 'alina' });
      assert.ok(v.ok, 'crawler adjacent attack valid: ' + v.reason);
      G.Commands.apply(s, { type: 'attack', unitId: c.id, targetId: 'alina' }, v);
      G.Director.react(s);
    }
  }
  function fakeStorage() {
    const m = {};
    return { m, getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } };
  }
`;

function run(code) {
  vm.runInNewContext(`${source}\n${helpers}\n${code}`, { assert });
}

test('Market Road opens the authored east wall and restores its shorter route from a separate save', () => {
  run(`
    const s = G.Session.create({ scenarioId: IDS.marketRoad });
    const player = G.playerUnit(s);
    const west = { areaId: IDS.marketRoad, x: 9, y: 9.4 };
    const interior = { areaId: IDS.marketRoad, x: 11, y: 9.4 };
    const east = { areaId: IDS.marketRoad, x: 13, y: 9.4 };
    const options = { ignoreUnitIds: [player.id] };
    const route = (from, to, space = s) => G.Nav.findRoute(space, from, to, player.radius, options);
    assert.equal(route(west, interior).length, 2);
    assert.ok(route(interior, east).length > 2);
    assert.equal(s.world.walls['east-wall'].source.hp, 1);
    player.pos = { areaId: IDS.marketRoad, x: 9, y: 3 };
    assert.equal(G.Session.submit(s, { type: 'breach', unitId: player.id, targetId: 'east-wall' }).reason, 'out-of-range');
    player.pos = interior;
    assert.ok(G.Session.submit(s, { type: 'breach', unitId: player.id, targetId: 'east-wall' }).ok);
    assert.equal(route(interior, east).length, 2);
    assert.equal(G.Session.submit(s, { type: 'breach', unitId: player.id, targetId: 'east-wall' }).reason, 'bad-target');
    const store = fakeStorage();
    G.Checkpoint.save(mk(), store, 0);
    const prologue = store.getItem(G.SAVE_KEY);
    G.Checkpoint.save(s, store, 1);
    assert.equal(store.getItem(G.SAVE_KEY), prologue);
    const loaded = G.Checkpoint.load(store, IDS.marketRoad);
    assert.ok(loaded.ok);
    assert.deepEqual(G.playerUnit(loaded.session).pos, interior);
    assert.equal(route(interior, east, loaded.session).length, 2);
    assert.equal(createMarketGrid().market.features.find(f => f.id === 'east-wall').hp, 1);
  `);
});

test('Hillside House follows the authored passages and restores its upstairs checkpoint in place', () => {
  run(`
    const id = IDS.hillsideHouse;
    const s = G.Session.create({ scenarioId: id });
    const player = G.playerUnit(s);
    const areaIds = Object.keys(s.world.areas);
    assert.equal(areaIds.length, 5);
    assert.equal(s.world.areas[id + ':upper-floor'].floor, 1);
    assert.equal(s.world.areas[id + ':cellar'].floor, -1);
    assert.equal(s.world.areas[id + ':attic'].floor, 2);
    assert.deepEqual(Object.values(s.world.passages).map(link => Object.keys(link.ends)), [
      [id + ':hillside', id + ':cellar'],
      [id + ':hillside', id + ':upper-floor'],
      [id + ':upper-floor', id + ':attic'],
      [id + ':hillside', id + ':cave']
    ]);
    function usePassage(linkName, destination) {
      const link = s.world.passages[id + ':' + linkName];
      const areaId = id + ':' + destination;
      const result = G.Session.submit(s, { type: 'move', unitId: player.id, mode: 'realtime',
        to: { areaId, ...link.ends[areaId] } });
      assert.ok(result.ok, linkName + ': ' + result.reason);
      for (let i = 0; i < 150 && player.move; i++) G.Realtime.tick(s, 0.1);
      assert.deepEqual(player.pos, { areaId, ...link.ends[areaId] });
      assert.equal(s.events.filter(event => event.type === 'passage').at(-1).passageId, link.id);
    }
    assert.ok(G.Session.submit(s, { type: 'scenario-interact', unitId: player.id, targetId: 'hillside-tools' }).ok);
    const step = G.Session.submit(s, { type: 'move', unitId: player.id, mode: 'realtime',
      to: { areaId: id + ':hillside', x: 5, y: 7 } });
    assert.ok(step.ok);
    for (let i = 0; i < 40 && player.move; i++) G.Realtime.tick(s, 0.1);
    const pantry = 'hillside-4-3-1';
    for (let i = 0; i < 20 && s.world.doors[pantry].source.locked; i++) {
      assert.ok(G.Session.submit(s, { type: 'scenario-interact', unitId: player.id, targetId: pantry }).ok);
    }
    assert.equal(s.world.doors[pantry].source.locked, false);
    usePassage('cellar-stairs', 'cellar');
    usePassage('cellar-stairs', 'hillside');
    usePassage('upper-stairs', 'upper-floor');
    usePassage('attic-ladder', 'attic');
    usePassage('attic-ladder', 'upper-floor');
    const store = fakeStorage();
    G.Checkpoint.save(mk(), store, 0);
    G.Checkpoint.save(G.Session.create({ scenarioId: IDS.marketRoad }), store, 0);
    G.Checkpoint.save(s, store, 1);
    const result = G.Checkpoint.load(store, id);
    assert.ok(result.ok);
    assert.deepEqual(G.playerUnit(result.session).pos, player.pos);
    assert.equal(result.session.world.areas[player.pos.areaId].floor, 1);
    assert.equal(result.session.world.doors[pantry].source.locked, false);
    assert.deepEqual(G.playerUnit(result.session).inventory, ['lockpick-kit']);
    assert.equal(G.Checkpoint.load(store, IDS.marketRoad).session.scenarioId, IDS.marketRoad);
    assert.equal(G.Checkpoint.load(store).session.scenarioId, undefined);
  `);
});

test('Royal Keep uses its waiting-room key to open the portcullis and reach the authored gallery', () => {
  run(`
    const id = IDS.royalKeep, grounds = id + ':keep-grounds', gallery = id + ':raised-gallery';
    const s = G.Session.create({ scenarioId: id }), player = G.playerUnit(s);
    const gate = Object.values(s.world.doors).find(door => door.source.keyId === 'keep-screen');
    const stair = s.world.passages[id + ':gallery-stair'];
    function walk(to) {
      const move = G.Session.submit(s, { type: 'move', mode: 'realtime', unitId: player.id, to });
      assert.ok(move.ok, move.reason);
      for (let i = 0; i < 200 && player.move; i++) G.Realtime.tick(s, 0.1);
      assert.deepEqual(player.pos, to);
    }
    assert.equal(gate.source.locked, true);
    const chest = s.world.loot['keep-waiting-room-key'];
    walk({ ...chest.pos, y: chest.pos.y + 1 });
    assert.ok(G.Session.submit(s, { type: 'scenario-interact', unitId: player.id, targetId: chest.source.id }).ok);
    assert.ok(player.inventory.includes('key:keep-screen'));
    walk({ ...gate.pos, y: gate.pos.y + 1 });
    assert.equal(G.Nav.findRoute(s, player.pos, { areaId: gallery, ...stair.ends[gallery] }, player.radius), null);
    const rng = s.state.rng;
    const unlock = G.Session.submit(s, { type: 'scenario-interact', unitId: player.id, targetId: gate.source.id });
    assert.ok(unlock.result.success);
    assert.equal(s.state.rng, rng, 'matching key does not roll');
    assert.equal(gate.source.locked, false);
    walk({ areaId: gallery, ...stair.ends[gallery] });
    assert.equal(s.world.areas[gallery].floor, 1);
    assert.equal(s.world.areas[gallery].height, 56 * G.TILE_M / 50);
    const restored = G.Checkpoint.restore(G.Checkpoint.serialize(s, 0));
    assert.ok(restored.ok);
    assert.deepEqual(G.playerUnit(restored.session).pos, player.pos);
    assert.equal(restored.session.world.doors[gate.source.id].source.locked, false);
    assert.ok(stair.ends[grounds]);
  `);
});

test('Bellmarch uses the authored quest windows, route through the gate and saved audience state', () => {
  run(`
    const s = G.Session.create({ scenarioId: IDS.bellmarch });
    const p = G.playerUnit(s);
    const gate = () => s.world.doors['bellmarch-audience-gate'].source.locked;
    function go(id) {
      const to = G.bellmarchAnchor(s, id);
      const route = G.Session.submit(s, { type: 'move', mode: 'realtime', unitId: p.id, to });
      assert.ok(route.ok, id + ': ' + route.reason);
      for (let i = 0; i < 1200 && p.move; i++) G.Realtime.tick(s, 0.1);
      assert.deepEqual(p.pos, to);
    }
    function interact(id) {
      return G.Session.submit(s, { type: 'district-quest', nodeId: id, unitId: p.id, choice: 0 });
    }
    assert.equal(gate(), true);
    assert.equal(interact('market-lead').reason, 'out-of-range');
    go('market');
    assert.ok(interact('market-lead').result.advanced);
    go('archive');
    assert.ok(interact('archive-record').result.advanced);
    go('estate-gate');
    assert.equal(interact('dusk-gate').reason, 'closed-window');
    const hall = G.bellmarchAnchor(s, 'audience');
    assert.equal(G.Nav.findRoute(s, p.pos, hall, p.radius, {ignoreUnitIds: [p.id]}), null);
    assert.ok(G.Session.submit(s, { type: 'district-wait', unitId: p.id, untilNextWindow: true }).ok);
    assert.equal(s.state.district.minute, 1080);
    assert.equal(gate(), false);
    assert.ok(interact('dusk-gate').result.advanced);
    go('audience');
    assert.ok(interact('audience-scene').result.advanced);
    assert.equal(s.state.district.node, 'complete');
    let restored = G.Checkpoint.restore(G.Checkpoint.serialize(s, 0)).session;
    assert.deepEqual(G.playerUnit(restored).pos, p.pos);
    assert.deepEqual(restored.state.district, s.state.district);
    assert.equal(restored.world.doors['bellmarch-audience-gate'].source.locked, false);
    for (let i = 0; i < 5; i++) G.Session.submit(s, { type: 'district-wait', unitId: p.id });
    assert.equal(gate(), true);
    go('estate-gate');
    restored = G.Checkpoint.restore(G.Checkpoint.serialize(s, 1)).session;
    assert.equal(restored.state.district.node, 'complete');
    assert.equal(restored.world.doors['bellmarch-audience-gate'].source.locked, true);
  `);
});

test('Rooftop Drill charges ladder movement and resolves attacks using roof geometry and window cover', () => {
  run(`
    const id = IDS.rooftopDrill;
    const street = id + ':street', roof = id + ':roof-deck';
    function drill() {
      const s = G.Session.create({ scenarioId: id });
      assert.ok(G.Session.engage(s));
      return s;
    }
    const s = drill(), player = G.playerUnit(s), mage = s.state.units[1];
    const ladder = s.world.passages[id + ':street-ladder'];
    const budget = player.turn.move;
    const move = G.Session.submit(s, { type: 'move', unitId: player.id, to: { areaId: roof, ...ladder.ends[roof] } });
    assert.ok(move.ok);
    assert.equal(player.turn.move, budget - ladder.cost);
    assert.equal(player.pos.areaId, roof);
    const shot = G.Nav.rooftopShot(s, player.pos, mage.pos, true);
    assert.equal(shot.clear, true);
    assert.equal(shot.rise, -G.ROOF_HEIGHT);
    assert.ok(shot.distance > 4);
    assert.equal(G.Nav.rooftopShot(s, player.pos, mage.pos, false).clear, false);
    assert.equal(G.Nav.rooftopShot(s, player.pos, { areaId: street, x: 7, y: 11 }, true).clear, false);
    const loaded = G.Checkpoint.restore(G.Checkpoint.serialize(s, 0));
    assert.ok(loaded.ok);
    assert.deepEqual(G.playerUnit(loaded.session).pos, player.pos);
    assert.equal(G.Scheduler.activeUnit(loaded.session).turn.move, budget - ladder.cost);
    const attack = G.Session.submit(s, { type: 'attack', unitId: player.id, targetId: mage.id });
    assert.ok(attack.ok);
    assert.equal(s.events.find(e => e.type === 'attack').rise, -G.ROOF_HEIGHT);

    function windowShot(covered, seed) {
      const s = drill(), p = G.playerUnit(s), m = s.state.units[1];
      s.state.rng = seed;
      p.pos = { areaId: street, x: 7, y: covered ? 9 : 6 };
      m.pos = { areaId: street, x: 5.5, y: 7 };
      assert.ok(G.Session.submit(s, { type: 'attack', unitId: p.id, targetId: m.id }).ok);
      return s.events.find(e => e.type === 'attack');
    }
    const seed = Array.from({length: 100}, (_, i) => i + 1).find(i => windowShot(false, i).hit && !windowShot(true, i).hit);
    assert.ok(seed, 'some roll hits exposed and misses through cover');
    const exposed = windowShot(false, seed), covered = windowShot(true, seed);
    assert.equal(exposed.roll, covered.roll);
    assert.equal(covered.cover, 2);
    assert.equal(covered.dc, exposed.dc + 2);
    assert.equal(covered.damage, 0);
  `);
});

test('Rooftop Fireball breaks authored supports, drops the Archer and persists without replaying damage', () => {
  run(`
    const s = G.Session.create({ scenarioId: IDS.rooftopDrill });
    const player = G.playerUnit(s), mage = s.state.units[1];
    const street = player.pos.areaId;
    const ladder = Object.values(s.world.passages)[0];
    const roof = Object.keys(ladder.ends).find(id => id !== street);
    const house = s.scenarioGrid.market.buildings[0];
    assert.ok(G.Session.engage(s));
    assert.ok(G.Session.submit(s, { type: 'move', unitId: player.id,
      to: { areaId: roof, ...ladder.ends[roof] } }).ok);
    assert.ok(G.Session.submit(s, { type: 'wait', unitId: player.id }).ok);
    assert.equal(G.Scheduler.activeUnit(s), mage);
    const attack = G.Session.submit(s, { type: 'attack', unitId: mage.id, targetId: player.id, skillId: 'fireball' });
    assert.ok(attack.ok);
    assert.equal(attack.result.hit, true);
    assert.equal(house.roofCollapsed, true);
    assert.equal(player.pos.areaId, street);
    assert.equal(player.hp, player.maxHp - attack.result.damage - 6);
    assert.equal(s.world.passages[ladder.id], undefined);
    assert.equal(s.world.areas[roof].surfaces.length, 0);
    assert.equal(s.events.find(e => e.type === 'roof-collapsed').falls[0].damage, 6);
    const restored = G.Checkpoint.restore(G.Checkpoint.serialize(s, 0));
    assert.ok(restored.ok);
    const loaded = restored.session;
    assert.equal(loaded.scenarioGrid.market.buildings[0].roofCollapsed, true);
    assert.equal(loaded.world.passages[ladder.id], undefined);
    assert.equal(loaded.world.areas[roof].surfaces.length, 0);
    assert.deepEqual(G.playerUnit(loaded).pos, player.pos);
    assert.equal(G.playerUnit(loaded).hp, player.hp);
    assert.equal(loaded.events.length, 0);
  `);
});

test('Roof Gap Drill charges two movement units and rejects occupied and collapsed roof landings', () => {
  run(`
    const id = IDS.roofGapDrill;
    function drill() {
      const s = G.Session.create({ scenarioId: id });
      assert.ok(G.Session.engage(s));
      return s;
    }
    const s = drill(), p = G.playerUnit(s), mage = s.state.units[1];
    const east = G.roofJumpOptions(s, p)[0];
    const jump = { type: 'jump', unitId: p.id, targetId: east.id };
    assert.equal(east.pos.areaId, id + ':east-roof');
    const budget = p.turn.move;
    p.turn.move = G.TILE_M;
    assert.equal(G.Session.submit(s, jump).reason, 'over-budget');
    p.turn.move = budget;
    const originalMage = mage.pos;
    mage.pos = east.pos;
    assert.equal(G.Session.submit(s, jump).reason, 'blocked-landing');
    mage.pos = originalMage;
    assert.ok(G.Session.submit(s, jump).ok);
    assert.equal(p.turn.move, budget - 2 * G.TILE_M);
    assert.deepEqual(p.pos, east.pos);
    assert.equal(s.events.filter(e => e.type === 'roof-jump').length, 1);

    const damaged = drill(), archer = G.playerUnit(damaged);
    assert.ok(G.Session.submit(damaged, { type: 'wait', unitId: archer.id }).ok);
    assert.ok(G.Scheduler.stepAI(damaged).ok);
    assert.equal(damaged.scenarioGrid.market.buildings[0].roofCollapsed, true);
    assert.equal(damaged.scenarioGrid.market.buildings[1].roofCollapsed, undefined);
    const checkpoint = G.Checkpoint.serialize(damaged, 0);
    const savedPlayer = checkpoint.units.find(unit => unit.id === archer.id);
    savedPlayer.pos = east.pos;
    savedPlayer.turn = { move: budget, acted: false };
    checkpoint.combat.index = checkpoint.combat.order.indexOf(archer.id);
    const restored = G.Checkpoint.restore(checkpoint);
    assert.ok(restored.ok);
    const fromEast = restored.session, landed = G.playerUnit(fromEast);
    const west = G.roofJumpOptions(fromEast, landed)[0];
    assert.equal(west.pos.areaId, id + ':roof-deck');
    assert.equal(west.reason, 'collapsed-landing');
    assert.equal(G.Session.submit(fromEast, { type: 'jump', unitId: landed.id, targetId: west.id }).reason, 'collapsed-landing');
    assert.deepEqual(landed.pos, east.pos);
    assert.equal(landed.turn.move, budget);
  `);
});

test('navigation routes around solid geometry and respects agent radius', () => {
  run(`
    const gap = { world: { areas: { a: { id: 'a', floor: 0, w: 10, h: 10, obstacles: [
      { id: 'w1', rect: { x: 4.5, y: 0, w: 1, h: 4.2 } }, { id: 'w2', rect: { x: 4.5, y: 5.8, w: 1, h: 4.2 } }
    ] } }, passages: {} }, state: { units: [] } };
    const from = { areaId: 'a', x: 1, y: 1 }, to = { areaId: 'a', x: 9, y: 9 };
    const slim = G.Nav.findRoute(gap, from, to, 0.5);
    assert.ok(slim, 'slim agent fits the 1.6 m gap');
    assert.ok(slim.length > Math.hypot(8, 8) + 0.1, 'route bends through the gap');
    assert.equal(G.Nav.findRoute(gap, from, to, 0.9), null, 'wide agent cannot fit the gap');

    const block = { world: { areas: { a: { id: 'a', floor: 0, w: 10, h: 10, obstacles: [
      { id: 'b', rect: { x: 4, y: 4, w: 2, h: 2 } } ] } }, passages: {} }, state: { units: [] } };
    const r = G.Nav.findRoute(block, { areaId: 'a', x: 1, y: 5 }, { areaId: 'a', x: 9, y: 5 }, 0.4);
    assert.ok(r.length > 8.2, 'detours around the block');
    const pts = r.steps[0].points;
    for (let i = 1; i < pts.length; i++) {
      assert.equal(G.Nav.segHitsRect(pts[i-1].x, pts[i-1].y, pts[i].x, pts[i].y, { x: 3.61, y: 3.61, w: 2.78, h: 2.78 }), false);
    }
    const s = mk();
    const p = G.playerUnit(s);
    const walk = G.Nav.findRoute(s, p.pos, { areaId: IDS.hall, x: 12.4, y: 4.6 }, p.radius);
    assert.ok(walk, 'hall spawn reaches the niche approach around the collapsed wall');
  `);
});

test('passages are explicit: stairs link floors, the sealed breach is excluded until opened', () => {
  run(`
    const s = mk();
    const p = G.playerUnit(s);
    const up = G.Nav.findRoute(s, p.pos, { areaId: IDS.gallery, x: 2.0, y: 8.6 }, p.radius);
    assert.ok(up.steps.some(st => st.kind === 'passage' && st.passageId === IDS.stairs));
    assert.ok(up.length > 3);
    const out = { areaId: IDS.forest, x: 8, y: 10 };
    assert.equal(G.Nav.findRoute(s, p.pos, out, p.radius), null);
    G.Director.fireBell(s, 'test');
    const open = G.Nav.findRoute(s, p.pos, out, p.radius);
    assert.ok(open.steps.some(st => st.kind === 'passage' && st.passageId === IDS.breach));
  `);
});

test('commands price distance against the turn budget and run without a scheduler', () => {
  run(`
    const s = combatScene(5);
    const p = G.playerUnit(s);
    assert.equal(s.state.mode, 'combat');
    assert.equal(p.turn.move, 4); // (3 move - 1 rain) tiles * 2 m
    const far = G.Session.submit(s, { type: 'move', unitId: 'alina', to: { areaId: IDS.hall, x: 3, y: 6 } });
    assert.equal(far.ok, false);
    assert.equal(far.reason, 'over-budget');
    const ok = G.Session.submit(s, { type: 'move', unitId: 'alina', to: { areaId: IDS.hall, x: 9.4, y: 4.6 } });
    assert.ok(ok.ok);
    assert.ok(Math.abs(p.turn.move - 1) < 1e-6);
    assert.ok(Math.abs(p.pos.x - 9.4) < 1e-9 && Math.abs(p.pos.y - 4.6) < 1e-9);
    const hit = G.Session.submit(s, { type: 'attack', unitId: 'alina', targetId: IDS.crawlers[0] });
    assert.ok(hit.ok);
    assert.equal(p.turn.acted, true);
    assert.equal(G.Session.submit(s, { type: 'attack', unitId: 'alina', targetId: IDS.crawlers[0] }).reason, 'already-acted');
    assert.equal(G.Session.submit(s, { type: 'move', unitId: IDS.crawlers[0], to: { areaId: IDS.hall, x: 8, y: 3 } }).reason, 'not-your-turn');

    // Commands alone (no scheduler gate): melee crawler too far away.
    G.unitById(s, IDS.crawlers[1]).turn = { move: 4, acted: false };
    assert.equal(G.Commands.validate(s, { type: 'attack', unitId: IDS.crawlers[1], targetId: 'alina' }).reason, 'out-of-range');
  `);
});

test('line of sight blocks on full obstacles; low obstacles grant ranged cover', () => {
  run(`
    const s = mk();
    place(s, 'alina', IDS.hall, 2.6, 5.0);
    place(s, IDS.crawlers[0], IDS.hall, 2.6, 1.8);
    const cov = G.Commands.validate(s, { type: 'attack', unitId: 'alina', targetId: IDS.crawlers[0] });
    assert.ok(cov.ok);
    assert.equal(cov.cover, 2);
    place(s, 'alina', IDS.hall, 5.0, 9.0);
    place(s, IDS.crawlers[0], IDS.hall, 8.5, 9.4);
    const blocked = G.Commands.validate(s, { type: 'attack', unitId: 'alina', targetId: IDS.crawlers[0] });
    assert.equal(blocked.reason, 'no-line-of-sight');
  `);
});

test('mode transition keeps positions and is deterministic', () => {
  run(`
    const a = combatScene(9), b = combatScene(9);
    assert.equal(JSON.stringify(G.Session.snapshot(a)), JSON.stringify(G.Session.snapshot(b)));
    assert.equal(a.state.combat.order[0], 'alina');
    const play = s => {
      G.Session.submit(s, { type: 'attack', unitId: 'alina', targetId: IDS.crawlers[0] });
      return JSON.stringify(s.events);
    };
    assert.equal(play(a), play(b));

    const s = mk(3);
    claim(s);
    place(s, IDS.crawlers[0], IDS.hall, 10.0, 4.6);
    const before = JSON.stringify(G.playerUnit(s).pos);
    G.Realtime.tick(s, 0.016);
    assert.equal(s.state.mode, 'combat');
    assert.equal(JSON.stringify(G.playerUnit(s).pos), before);
    const start = s.events.filter(e => e.type === 'combat-start')[0];
    assert.ok(start);
    start.positions.forEach(p => {
      const u = G.unitById(s, p.id);
      assert.equal(u.pos.x, p.pos.x);
      assert.equal(u.pos.y, p.pos.y);
    });
    assert.ok(s.state.units.every(u => !u.move));
  `);
});

test('the Stillbell fires once, opens the breach once, and the escape reaches the forest', () => {
  run(`
    const s = combatScene(21);
    weakenAndHit(s);
    assert.equal(s.state.flags.bellFired, true);
    assert.equal(s.state.flags.breachOpen, true);
    assert.equal(s.state.mode, 'escape');
    assert.equal(s.state.combat, null);
    assert.ok(G.playerUnit(s).hp >= 1);
    assert.equal(s.world.passages[IDS.breach].state, 'open');
    G.Director.fireBell(s, 'again');
    const count = type => s.events.filter(e => e.type === type).length;
    assert.equal(count('stillbell-fired'), 1);
    assert.equal(count('breach-opened'), 1);
    assert.equal(s.events.filter(e => e.type === 'story' && e.beat === 'bell').length, 1);
    assert.equal(G.playerUnit(s).inventory.filter(i => i === 'stillbell').length, 1);

    const out = G.Session.submit(s, { type: 'move', unitId: 'alina', to: { areaId: IDS.forest, x: 8, y: 10 } });
    assert.ok(out.ok);
    assert.equal(s.state.mode, 'explore');
    assert.equal(G.playerUnit(s).pos.areaId, IDS.forest);
    const forest = s.events.filter(e => e.type === 'story' && e.beat === 'forest')[0];
    assert.ok(forest.lines.some(l => /Alderbrook/.test(l.text)));

    const olderForestSave = G.Checkpoint.serialize(s, 0);
    olderForestSave.mode = 'complete';
    delete olderForestSave.flags.alderbrookEntered;
    olderForestSave.ids.areas = [IDS.hall, IDS.gallery, IDS.forest];
    const resumed = G.Checkpoint.restore(olderForestSave);
    assert.ok(resumed.ok);
    const journey = resumed.session;
    assert.equal(journey.state.mode, 'explore');
    assert.equal(journey.world.passages[IDS.alderbrookRoad].state, 'open');
    const carried = G.playerUnit(journey);
    const hp = carried.hp;
    const start = journey.world.passages[IDS.alderbrookRoad].ends[IDS.alderbrook];
    const downRoad = G.Session.submit(journey, {
      type: 'move', unitId: carried.id, mode: 'realtime', to: { areaId: IDS.alderbrook, ...start }
    });
    assert.ok(downRoad.ok);
    for (let i = 0; i < 200 && carried.pos.areaId === IDS.forest; i++) G.Realtime.tick(journey, 0.1);
    assert.equal(carried.pos.areaId, IDS.alderbrook);
    assert.equal(carried.hp, hp);
    assert.equal(carried.inventory.filter(i => i === 'stillbell').length, 1);
    assert.equal(journey.events.filter(e => e.type === 'chapter-start' && e.chapterId === 1).length, 1);
    assert.ok(journey.events.some(e => e.beat === 'alderbrook-opening' && e.lines.some(l => /inn door/.test(l.text))));
    assert.equal(G.Nav.findRoute(journey, carried.pos, { areaId: IDS.forest, x: 8, y: 1 }, carried.radius), null);

    const townSave = G.Checkpoint.serialize(journey, 0);
    const loadedTown = G.Checkpoint.restore(townSave);
    assert.ok(loadedTown.ok);
    assert.equal(G.playerUnit(loadedTown.session).pos.areaId, IDS.alderbrook);
    assert.equal(loadedTown.session.state.flags.alderbrookEntered, true);
    assert.equal(loadedTown.session.state.flags.breachOpen, true);
    assert.equal(loadedTown.session.events.length, 0);
    assert.equal(loadedTown.session.state.mode, 'combat');
    assert.equal(loadedTown.session.state.alderbrook.tomasOutcome, 'at-risk');
    assert.equal(loadedTown.session.state.combat.order.includes(IDS.tomas), false);
  `);
});

test('Alderbrook checkpoints preserve Tomas and resolve the same fight after reload', () => {
  run(`
    function startTown() {
      const s = mk(21);
      claim(s);
      G.Director.fireBell(s, 'test');
      const data = G.Checkpoint.serialize(s, 0);
      data.units.find(u => u.id === IDS.player).pos = { areaId: IDS.alderbrook, x: 8.5, y: 11.5 };
      const loaded = G.Checkpoint.restore(data).session;
      assert.ok(G.Director.startAlderbrook(loaded));
      return loaded;
    }
    function finishFight(s) {
      const p = G.playerUnit(s);
      place(s, p.id, IDS.alderbrook, 8, 11);
      for (const id of IDS.raiders) {
        place(s, id, IDS.alderbrook, id === IDS.raiders[0] ? 7 : 9, 9);
        const enemy = G.unitById(s, id);
        enemy.hp = 1;
        for (let i = 0; enemy.hp && i < 30; i++) {
          p.turn.acted = false;
          assert.ok(G.Session.submit(s, { type: 'attack', unitId: p.id, targetId: id }).ok);
        }
        assert.equal(enemy.hp, 0);
      }
      assert.equal(s.state.alderbrook.status, 'resolved');
      assert.equal(s.events.filter(e => e.beat === 'alderbrook-closing').length, 1);
    }
    for (const escort of [true, false]) {
      let s = startTown();
      if (escort) assert.ok(G.Session.submit(s, { type: 'escort', unitId: IDS.player }).ok);
      for (let i = 0; i < 9; i++) G.Scheduler.endTurn(s);
      const round = s.state.combat.round;
      const hp = G.unitById(s, IDS.tomas).hp;
      s = G.Checkpoint.restore(G.Checkpoint.serialize(s, 0)).session;
      assert.equal(s.state.combat.round, round);
      assert.equal(G.unitById(s, IDS.tomas).hp, hp);
      finishFight(s);
      const restored = G.Checkpoint.restore(G.Checkpoint.serialize(s, 0)).session;
      assert.equal(restored.state.alderbrook.tomasOutcome, escort ? 'saved' : 'dead');
      assert.equal(restored.state.alderbrook.deathCause, escort ? null : 'Alderbrook fire');
      assert.equal(restored.state.combat, null);
      assert.equal(restored.events.length, 0);
      assert.deepEqual(G.playerUnit(restored).inventory, ['stillbell']);
    }
  `);
});

test('defeating the crawlers triggers the horror lunge before the Stillbell at full health', () => {
  run(`
    const s = combatScene(21);
    const player = G.playerUnit(s);
    place(s, player.id, IDS.hall, 8.5, 4.4);
    place(s, IDS.crawlers[1], IDS.hall, 8.5, 5.8);

    for (const id of IDS.crawlers) {
      const enemy = G.unitById(s, id);
      enemy.hp = 1;
      for (let i = 0; enemy.hp && i < 30; i++) {
        player.turn.acted = false;
        const attack = G.Session.submit(s, { type: 'attack', unitId: player.id, targetId: id });
        assert.ok(attack.ok, attack.reason);
      }
      assert.equal(enemy.hp, 0);
      if (id === IDS.crawlers[0]) assert.equal(s.state.flags.bellFired, false);
    }

    assert.equal(player.hp, player.maxHp);
    assert.equal(s.state.mode, 'escape');
    const horror = s.events.findIndex(e => e.type === 'story' && e.beat === 'horror');
    const bell = s.events.findIndex(e => e.type === 'stillbell-fired');
    assert.ok(horror >= 0 && horror < bell);
    assert.equal(s.events[bell].reason, 'horror-lunge');
    assert.equal(s.events.filter(e => e.type === 'breach-opened').length, 1);
  `);
});

test('checkpoints reconstruct route and niche state without double loot or story reruns', () => {
  run(`
    const s = combatScene(21);
    weakenAndHit(s);
    const storage = fakeStorage();
    G.Checkpoint.save(s, storage, '2026-01-01T00:00:00.000Z');
    const data = JSON.parse(storage.m[G.SAVE_KEY]);
    assert.equal(data.schema, 'tactics-bell.gridless-prologue');
    assert.equal(data.version, 1);
    assert.equal(G.SAVE_KEY, 'tactics-bell.experimental.gridless-prologue.v1');
    assert.ok(G.Checkpoint.exists(storage));

    const loaded = G.Checkpoint.load(storage);
    assert.ok(loaded.ok);
    const r = loaded.session;
    assert.equal(r.events.length, 0, 'no story or loot effects replayed');
    assert.equal(r.state.mode, 'escape');
    assert.equal(r.world.passages[IDS.breach].state, 'open');
    assert.equal(G.playerUnit(r).inventory.filter(i => i === 'stillbell').length, 1);
    assert.equal(G.Session.submit(r, { type: 'interact', unitId: 'alina', targetId: IDS.niche }).ok, false);
    const route = G.Nav.findRoute(r, G.playerUnit(r).pos, { areaId: IDS.forest, x: 8, y: 10 }, 0.4);
    assert.ok(route, 'opened breach route is reconstructed');
    G.Director.fireBell(r, 'after-load');
    assert.equal(r.events.length, 0, 'bell does not refire after reload');
    assert.equal(JSON.stringify(G.Session.snapshot(r)), JSON.stringify(G.Session.snapshot(s)));

    // Tampered inventory cannot duplicate or invent loot.
    const dup = JSON.parse(storage.m[G.SAVE_KEY]);
    dup.units[0].inventory = ['stillbell', 'stillbell'];
    assert.equal(G.playerUnit(G.Checkpoint.restore(dup).session).inventory.filter(i => i === 'stillbell').length, 1);
    const fresh = JSON.parse(JSON.stringify(G.Session.snapshot(mk())));
    fresh.units[0].inventory = ['stillbell'];
    assert.equal(G.playerUnit(G.Checkpoint.restore(fresh).session).inventory.length, 0);

    // Unsupported versions are rejected and left untouched.
    const bad = JSON.parse(storage.m[G.SAVE_KEY]); bad.version = 99;
    storage.m[G.SAVE_KEY] = JSON.stringify(bad);
    assert.equal(G.Checkpoint.load(storage).reason, 'unsupported-version');
    assert.ok(G.SAVE_KEY in storage.m);
  `);
});

test('mid-combat checkpoints restore turn order, active unit and remaining movement', () => {
  run(`
    const s = combatScene(4);
    G.Session.submit(s, { type: 'move', unitId: 'alina', to: { areaId: IDS.hall, x: 11.4, y: 4.6 } });
    const r = G.Checkpoint.restore(JSON.parse(JSON.stringify(G.Session.snapshot(s)))).session;
    assert.equal(r.state.mode, 'combat');
    assert.equal(JSON.stringify(G.Session.snapshot(r)), JSON.stringify(G.Session.snapshot(s)));
    assert.equal(r.events.length, 0);
  `);
});

test('material catalog keeps the legacy edge durability', () => {
  run(`
    assert.equal(materialEdgeHp('brick', 'wall'), 2);
    assert.equal(materialEdgeHp('brick', 'door'), 1);
    assert.equal(materialEdgeHp('rock', 'wall'), 2);
    assert.equal(materialProperties('rock').fixed, true);
    assert.equal(materialProperties('unknown-material').wallHp, 2);
  `);
});
