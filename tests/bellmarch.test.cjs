const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = ['data','grid','marketTerrain','character','combat','bellmarch']
  .map(name => readFileSync(path.join(__dirname,'../public/js',name+'.js'),'utf8')).join('\n');
const verify = script => vm.runInNewContext(source + '\n' + script,{assert});

test('the bundled Godot district matches the Babylon generator', () => {
  const fixture = readFileSync(path.join(__dirname,'../public/street-lab/bellmarch.json'),'utf8');
  assert.deepEqual(JSON.parse(fixture),JSON.parse(vm.runInNewContext(source + '\nJSON.stringify(createBellmarchScenario())')));
});

test('the Godot shop stock matches Luna’s Babylon offers', () => {
  const dialogue = readFileSync(path.join(__dirname,'../public/js/npc-dialogue-ui.js'),'utf8');
  const fixture = readFileSync(path.join(__dirname,'../public/street-lab/luna-stock.json'),'utf8');
  const stock = vm.runInNewContext(dialogue + '\nJSON.stringify(LUNA_STOCK)');
  assert.deepEqual(JSON.parse(fixture),JSON.parse(stock));
});

test('Bellmarch is a connected 48×48 district with a timed audience entrance and independent gallery', () => verify(`
  const scenario = createBellmarchScenario();
  const state = createBellmarchState(scenario);
  assert.equal(scenario.width,48);
  assert.equal(validateBellmarch(scenario).length,0);
  assert.ok(new Set(scenario.market.riverPath.map(([,col]) => col)).size > 3);
  assert.ok(scenario.market.riverPath.slice(1).every(([r,c],index) => {
    const [previousRow,previousCol] = scenario.market.riverPath[index];
    return Math.abs(r - previousRow) + Math.abs(c - previousCol) === 1;
  }));
  assert.equal(scenario.market.roads.filter(road => road.bridge).length,2);
  const at = id => scenario.district.anchors[id].cell;
  const day = buildBellmarchGrid(scenario,state);
  assert.ok(day.findPath(...at('market'),...at('archive')));
  assert.ok(day.findPath(...at('archive'),...at('estate-gate')));
  assert.ok(day.findPath(...at('estate-gate'),...at('terrace')));
  assert.equal(day.findPath(...at('estate-gate'),...at('audience'),1),null);
  assert.equal(day.findPath(...at('audience'),...at('estate-gate'),1).length,1);
  state.minute = 1080;
  const dusk = buildBellmarchGrid(scenario,state);
  assert.equal(dusk.findPath(...at('estate-gate'),...at('audience'),1).length,1);
  assert.ok(dusk.findPath(...at('estate-gate'),...at('gallery')));
  assert.equal(dusk.getTile(...at('gallery')).z,1);
  assert.equal(dusk.getTile(...at('gallery')).surfaceHeightMm,56);
  assert.equal(bellmarchNextWindow(1200,1080),2520);
`));

test('the dusk quest survives editor JSON round-trip and reschedules a missed audience', () => verify(`
  const scenario = JSON.parse(JSON.stringify(createBellmarchScenario()));
  const state = createBellmarchState(scenario);
  assert.equal(advanceBellmarchQuest(scenario,state,0),true);
  assert.equal(state.node,'archive-record');
  assert.equal(advanceBellmarchQuest(scenario,state,0),true);
  state.minute = 1200;
  assert.equal(advanceBellmarchQuest(scenario,state),false);
  assert.equal(state.node,'dusk-gate');
  state.minute = bellmarchNextWindow(state.minute,1080);
  assert.equal(advanceBellmarchQuest(scenario,state),true);
  assert.equal(advanceBellmarchQuest(scenario,state),true);
  assert.equal(state.node,'complete');
  scenario.district.quest.nodes[0].choices[0].next = 'missing';
  assert.match(validateBellmarch(scenario).join(' '),/Unresolved branch/);
`));

test('local combat keeps distant members outside and records casualties, injury and terrain damage after reload', () => verify(`
  const scenario = createBellmarchScenario();
  const state = createBellmarchState(scenario);
  const world = buildBellmarchGrid(scenario,state);
  const {grid,include} = bellmarchEncounter(scenario,state,world,28,16);
  assert.equal(include(46,35),false);
  assert.equal(grid.getTile(46,35).terrain,TERRAIN.VOID);
  assert.ok(grid.tiles.flat().filter(tile => tile.terrain !== TERRAIN.VOID).length <= 169);
  const luna = scenario.district.npcs[0];
  assert.equal(bellmarchStop(luna,state),'market');
  const hero = new Character({name:'Traveler'});
  hero.gridRow = 29; hero.gridCol = 13;
  const stall = grid.market.features.find(item => item.id === 'bellmarch-market-stall');
  applyMarketImpact(grid,{changes:[{id:stall.id,hp:0}]},'party');
  grid.market.loot[0].taken = true;
  const casualty = {civilian:{id:luna.id},isAlive:()=>false};
  const injury = {civilian:{id:'captain-reis'},isAlive:()=>true,hp:4,maxHp:12};
  mergeBellmarchBattle(state,grid,[{member:hero,index:0}],[casualty,injury]);
  const restored = createBellmarchState(scenario,JSON.parse(JSON.stringify(state)));
  assert.equal(restored.party[0].join(','),'29,13');
  assert.equal(restored.party[2].join(','),'29,11');
  assert.equal(bellmarchStop(luna,restored),null);
  assert.equal(bellmarchStop(scenario.district.npcs[1],restored),'watch-home');
  const rebuilt = buildBellmarchGrid(scenario,restored);
  assert.equal(rebuilt.market.features.find(item => item.id === stall.id).hp,0);
  assert.equal(rebuilt.market.loot.some(item => item.id === grid.market.loot[0].id),false);
  restored.minute += BELLMARCH_DAY;
  assert.equal(bellmarchStop(scenario.district.npcs[1],restored),'watch');
`));

test('the market presentation keeps a real doorway and window cover inside the local encounter', () => verify(`
  const scenario = createBellmarchScenario();
  const state = createBellmarchState(scenario);
  const world = buildBellmarchGrid(scenario,state);
  const square = world.market.marketSquare;
  const {grid: battle} = bellmarchEncounter(scenario,state,world,28,16);
  assert.equal(square.focus.join(','),battle.market.marketSquare.focus.join(','));
  assert.deepEqual(square.lanterns,battle.market.marketSquare.lanterns);
  assert.equal(world.findPath(31,16,32,16,1),null);
  const shopDoor = world.edgeFeatures.get(gridEdgeKey(31,16,32,16)).find(feature => feature.kind === 'door');
  state.features[shopDoor.id] = {closed:false};
  assert.ok(buildBellmarchGrid(scenario,state).findPath(31,16,32,16,1));
  assert.equal(world.shotProfile(31,15,32,15,true).cover,2);
  assert.equal(world.findPath(31,15,32,15,1),null);
  const marketStall = battle.market.features.find(feature => feature.id === 'bellmarch-market-stall');
  applyMarketImpact(battle,{changes:[{id:marketStall.id,hp:0}]},'party');
  assert.equal(marketStall.hp,0);
`));

test('a restored district preview retains saved damage, roofs, clock and a four-member party', () => {
  const districtUI = readFileSync(path.join(__dirname,'../public/js/bellmarchUI.js'),'utf8');
  verify(districtUI + `
    const scenario = createBellmarchScenario();
    const save = createBellmarchState(scenario);
    const wall = scenario.market.features.find(feature => feature.kind === 'wall');
    const roof = scenario.market.buildings[0];
    save.minute = 1212;
    save.features[wall.id] = {hp:0};
    save.collapsed[roof.id] = true;
    const party = Array.from({length:4},(_,i) => new Character({name:'Member '+i}));
    const preview = new BellmarchSession({player:party[0],allies:party.slice(1)},scenario,save);
    preview.prepareGrid();
    assert.equal(preview.state.minute,1212);
    assert.deepEqual(preview.state.party.slice(0,3),save.party);
    assert.equal(new Set(preview.state.party.map(cell => cell.join(','))).size,4);
    assert.equal(preview.grid.market.features.find(feature => feature.id === wall.id).hp,0);
    assert.equal(preview.grid.market.buildings.find(building => building.id === roof.id).roofCollapsed,true);
    assert.equal(save.party.length,3);
  `);
});

test('the Stillbell rings only once and only for a damaging enemy hit on its bearer', () => verify(`
  const combat = Object.create(Combat.prototype);
  const bearer = {inventory:['stillbell']};
  assert.equal(combat._tryShowStillbellImpact({},bearer,{damage:8}),false);
  assert.equal(combat._tryShowStillbellImpact({isEnemy:true},bearer,{damage:8,miss:true}),false);
  assert.equal(combat._tryShowStillbellImpact({isEnemy:true},bearer,{damage:0}),false);
  assert.equal(combat._tryShowStillbellImpact({isEnemy:true},bearer,{damage:8}),true);
  assert.equal(combat._tryShowStillbellImpact({isEnemy:true},bearer,{damage:8}),false);
`));
