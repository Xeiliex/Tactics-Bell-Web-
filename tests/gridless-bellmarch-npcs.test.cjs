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
  const luna = s => s.npcs.find(npc => npc.id === IDS.luna);
  const anchor = (s, id) => G.bellmarchAnchor(s, id);
  function standBy(s, id) {
    const to = anchor(s, id);
    G.playerUnit(s).pos = { areaId: to.areaId, x: to.x + 1, y: to.y };
  }
  function skipLuna(s) {
    const r = G.Session.submit(s, { type: 'district-wait', unitId: IDS.player, untilNpcStop: IDS.luna });
    assert.ok(r.ok, 'skip: ' + r.reason);
  }
  function buy(s, itemId) {
    return G.Session.submit(s, { type: 'district-buy', unitId: IDS.player, itemId });
  }
`;

function run(code) {
  vm.runInNewContext(`${source}\n${helpers}\n${code}`, { assert });
}

test('Luna follows her authored home, market shift and evening garden schedule', () => {
  run(`
    const s = create();
    const at = id => {
      const to = anchor(s, id);
      return luna(s).pos.areaId === to.areaId && Math.hypot(luna(s).pos.x - to.x, luna(s).pos.y - to.y) < 0.2;
    };
    assert.equal(s.state.district.minute, 540);
    assert.ok(at('market'), 'on shift at 09:00');
    skipLuna(s);
    assert.equal(s.state.district.minute, 1020);
    assert.ok(at('garden'), 'garden at 17:00');
    assert.match(G.bellmarchTrade(s, G.playerUnit(s)).text, /Fountain garden · trade closed/);
    skipLuna(s);
    assert.equal(s.state.district.minute, 1260);
    assert.ok(at('luna-home'), 'home at 21:00');
    skipLuna(s);
    assert.equal(s.state.district.minute, 1440 + 480);
    assert.ok(at('market'), 'market again at 08:00');
  `);
});

test('Luna walks the gridless route toward the market when her shift begins', () => {
  run(`
    const s = create();
    const target = anchor(s, 'market');
    const home = anchor(s, 'luna-home');
    s.state.district.minute = 480;
    luna(s).pos = { areaId: home.areaId, x: home.x, y: home.y };
    luna(s).stop = 'luna-home';
    const start = Math.hypot(home.x - target.x, home.y - target.y);
    for (let i = 0; i < 60; i++) G.Realtime.tick(s, 0.1);
    const now = Math.hypot(luna(s).pos.x - target.x, luna(s).pos.y - target.y);
    assert.ok(now < start, 'Luna moved toward the market: ' + now + ' vs ' + start);
  `);
});

test('Trade needs Luna at the market on shift and the player in range', () => {
  run(`
    const s = create();
    const p = G.playerUnit(s);
    assert.equal(buy(s, 'healing-potion').reason, 'out-of-range', 'player starts away from Luna');
    standBy(s, 'market');
    assert.ok(G.bellmarchTrade(s, p).ok);
    assert.equal(G.bellmarchTrade(s, p).shift, '08:00–17:00');

    const home = anchor(s, 'luna-home');
    s.state.district.minute = 1440 + 480;
    luna(s).pos = { areaId: home.areaId, x: home.x, y: home.y };
    luna(s).stop = 'luna-home';
    assert.equal(G.bellmarchTrade(s, p).reason, 'not-at-market', 'on shift but still walking');
    assert.equal(buy(s, 'healing-potion').reason, 'not-at-market');

    const closed = create();
    standBy(closed, 'market');
    skipLuna(closed);
    standBy(closed, 'garden');
    assert.equal(G.bellmarchTrade(closed, G.playerUnit(closed)).reason, 'shop-closed');
    assert.equal(buy(closed, 'healing-potion').reason, 'shop-closed');
    assert.equal(closed.state.district.gold, 15);
    skipLuna(closed); skipLuna(closed);
    standBy(closed, 'market');
    assert.ok(buy(closed, 'healing-potion').ok, 'next morning');
  `);
});

test('Purchases reuse Luna stock and prices and persist in the Bellmarch checkpoint', () => {
  run(`
    const s = create();
    const p = G.playerUnit(s);
    const before = p.inventory.slice();
    standBy(s, 'market');
    const result = buy(s, 'lockpick-kit');
    assert.ok(result.ok, result.reason);
    assert.equal(s.state.district.gold, 15 - LUNA_STOCK['lockpick-kit'].price);
    assert.equal(s.state.district.supplyStock['lockpick-kit'], LUNA_STOCK['lockpick-kit'].quantity - 1);
    assert.equal(buy(s, 'healing-potion').reason, 'insufficient-gold');
    assert.equal(buy(s, 'not-an-item').reason, 'not-for-sale');
    same(p.inventory, before.concat('lockpick-kit'));

    const saved = JSON.parse(JSON.stringify(G.Session.snapshot(s)));
    const restored = G.Checkpoint.restore(saved).session;
    same(restored.state.district, s.state.district);
    same(G.playerUnit(restored).inventory, p.inventory);
    same(luna(restored).pos, luna(s).pos);
    assert.ok(G.bellmarchTrade(restored, G.playerUnit(restored)).ok, 'Luna still open after reload');

    const old = JSON.parse(JSON.stringify(saved));
    ['gold', 'supplyStock', 'inventory', 'npcPos'].forEach(key => delete old.district[key]);
    const legacy = G.Checkpoint.restore(old).session;
    assert.equal(legacy.state.district.gold, 15);
    same(legacy.state.district.supplyStock, {});
    assert.ok(luna(legacy).pos, 'Luna placed from the schedule');
  `);
});
