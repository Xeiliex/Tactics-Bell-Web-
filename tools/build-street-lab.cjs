const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const source = ['data', 'grid', 'marketTerrain', 'editorBattle', 'combat'].map(file =>
  fs.readFileSync(path.join(root, 'public/js', file + '.js'), 'utf8')).join('\n');
const catalog = vm.runInNewContext(source + `
  ({ windowProjectiles:WINDOW_PROJECTILES, bowClasses:BOW_CLASSES,
  classes:Object.fromEntries(Object.entries(CLASSES).map(([id, entry]) => [id, {
    base:entry.baseStats, growth:entry.statGrowth, moveRange:entry.moveRange, attackRange:entry.attackRange,
    skills:entry.skills.map(skill => ({...skill})),
    ...(entry.lockpickBonus ? {lockpickBonus:entry.lockpickBonus} : {})
  }])), races:Object.fromEntries(Object.entries(RACES).map(([id, entry]) => [id,entry.statBonuses])),
  backgrounds:Object.fromEntries(Object.entries(BACKGROUNDS).map(([id,entry]) => [id,entry.statBonuses])),
  weather:Object.fromEntries(Object.entries(WEATHER_TYPES).map(([id,entry]) => [id,{
    hit:entry.hitMod, movement:entry.spdMod,
    changes:Object.fromEntries(Object.entries(entry.terrainChanges || {}).map(([name,change]) =>
      [name.toLowerCase().replaceAll(' ','_'),{
        probability:change.prob,to:Object.keys(TERRAIN).find(key=>TERRAIN[key]===change.to).toLowerCase()
      }]))
  }])),
  terrain:Object.fromEntries(Object.entries(TERRAIN).map(([id,entry]) => [id.toLowerCase(), {
    def:entry.defBonus,res:entry.resBonus
  }])) })
`);
fs.writeFileSync(path.join(root,'public/street-lab/roster-catalog.json'), JSON.stringify(catalog,null,2) + '\n');
const attacks = vm.runInNewContext(source + `
  const fireball = CLASSES.mage.skills.find(skill => skill.id === 'fireball');
  const holy = CLASSES.cleric.skills.find(skill => skill.type === 'magic');
  const mage = {classId:'mage',mag:16,atk:5,def:4,res:3,skills:[fireball]};
  const warrior = {classId:'warrior',mag:3,atk:14,def:9,res:4,skills:[]};
  const cleric = {classId:'cleric',mag:12,atk:6,def:6,res:9,skills:[holy]};
  const specs = [[mage,warrior,fireball,1,.5,0,0,0],[mage,warrior,fireball,20,.95,0,2,-2],
    [mage,cleric,fireball,12,.4,0,2,-1],[warrior,mage,null,12,.1,2,0,0],
    [warrior,cleric,null,5,.3,2,2,-1],[cleric,warrior,holy,16,.7,0,0,0]];
  specs.map(([attacker,target,skill,roll,variance,terrainBonus,cover,weather]) => {
    const battle = Object.create(Combat.prototype);
    battle.grid = {getTile:() => ({terrain:{defBonus:terrainBonus,resBonus:terrainBonus}})};
    battle.targetCover = () => cover;
    battle.weather = {hitMod:weather};
    const original = Math.random;
    const random = [(roll - .5) / 20,variance];
    Math.random = () => random.shift();
    try {
      return {attacker,target,skill,roll,variance,terrainBonus,cover,weather,
        expected:battle.calcDamage(attacker,target,skill)};
    } finally { Math.random = original; }
  });
`);
fs.writeFileSync(path.join(root,'public/street-lab/combat-parity.json'), JSON.stringify(attacks,null,2) + '\n');
const keep = vm.runInNewContext(source + `createEditorTemplate(createRoyalKeepGrid(),'Royal Keep')`);
keep.units[0].inventory = ['lockpick-kit'];
keep.market.loot.push({
  id: 'keep-supply-chest', row: 11, col: 6, name: 'Supply chest',
  item: 'healing-potion', chest: true, locked: true, lockDC: 12
});
fs.writeFileSync(path.join(root,'public/street-lab/royal-keep.json'), JSON.stringify(keep,null,2) + '\n');
const cottage = vm.runInNewContext(source + `createEditorTemplate(createCottageGrid(),'Two-room Cottage')`);
cottage.units[0].classId = 'archer';
fs.writeFileSync(path.join(root,'public/street-lab/cottage.json'), JSON.stringify(cottage,null,2) + '\n');
const seededTown = vm.runInNewContext(source + `createEditorTemplate(createSeededTown(24),'Seeded Town · 24')`);
seededTown.units[0].classId = 'archer';
fs.writeFileSync(path.join(root,'public/street-lab/seeded-town.json'), JSON.stringify(seededTown) + '\n');
const upperTown = vm.runInNewContext(source + `createEditorTemplate(createSeededTown(24,undefined,{upperFloor:true}),'Seeded Town · Upper Floor')`);
upperTown.units[0].classId = 'archer';
fs.writeFileSync(path.join(root,'public/street-lab/seeded-town-upper.json'), JSON.stringify(upperTown) + '\n');
const windowDrill = vm.runInNewContext(source + `createEditorTemplate(createWindowDrillGrid(),'Window Drill')`);
windowDrill.units[0].classId = 'archer';
fs.writeFileSync(path.join(root,'public/street-lab/window-drill.json'), JSON.stringify(windowDrill) + '\n');
const fixture = vm.runInNewContext(source + `
  const grid = new Grid(8);
  grid.tiles = Array.from({length:8}, (_, row) =>
    Array.from({length:8}, (_, col) => new Tile(row,col,TERRAIN.GRASS)));
  const wall = {id:'luna-shop-west', row:4, col:4, direction:3, kind:'wall', hp:1, marked:true};
  const features = [wall,
    {id:'shop-north',row:4,col:4,direction:0,kind:'wall',hp:2},
    {id:'shop-south',row:4,col:4,direction:2,kind:'wall',hp:2},
    {id:'shop-east',row:4,col:4,direction:1,kind:'door',hp:1}];
  attachMarketTerrain(grid, {roads:[],floors:[],features,losses:{}});
  grid.playerSpawns = [{row:4,col:2}];
  grid.enemySpawns = [{row:3,col:3}];
  const editorStage = JSON.parse(JSON.stringify(createEditorTemplate(grid,'Market skirmish')));
  editorStage.units[0].name = 'Traveler';
  Object.assign(editorStage.units[1], {name:'Market raider', race:'dwarf'});
  const skirmish = { size:grid.size, features:features.map(feature => ({...feature})),
    player:[4,2], enemy:[3,3] };
  const route = () => [[4,2],...grid.findPath(4,2,4,4).map(tile => [tile.row,tile.col])];
  const before = route();
  const outcome = resolveMarketMiss(grid,{gridRow:4,gridCol:2},1);
  applyMarketImpact(grid,outcome,'party');
  const after = route();
  if (wall.hp !== 0 || before.length <= after.length) throw new Error('Expected a shorter route after the breach');
  ({id:'bellmarch-luna-bridge', wallId:wall.id, outcome, before, after, collateral:grid.market.losses.party, skirmish, editorStage});
`);
const { editorStage, ...lab } = fixture;
fs.writeFileSync(path.join(root,'public/street-lab/stage.json'), JSON.stringify(lab,null,2) + '\n');
fs.writeFileSync(path.join(root,'public/street-lab/market-skirmish.json'), JSON.stringify(editorStage,null,2) + '\n');
const partyStage = {
  ...editorStage,
  name: 'Market patrol',
  units: [...editorStage.units,
    { id:'watch-ally', name:'Watch ally', team:3, classId:'warrior', race:'human', row:2, col:2 },
    { id:'second-raider', name:'Second raider', team:2, classId:'warrior', race:'human', row:4, col:1 }]
};
fs.writeFileSync(path.join(root,'public/street-lab/market-patrol.json'), JSON.stringify(partyStage,null,2) + '\n');
if (process.argv.includes('--game-data-only')) process.exit(0);
const wallHp = fixture.outcome.changes.find(change => change.id === fixture.wallId).hp;
const board = `// Generated from the Bellmarch Street Lab encounter. Print components separately.
use <KitAssets.scad>

breached = false;
impact = [${fixture.outcome.impact.col * 50}, ${-fixture.outcome.impact.row * 50}];
for (col = [0:7])
    translate([col*50,-200,0]) rotate([0,0,90])
        kit_part(col >= 6 ? "river-bridge" : "road-straight");
translate([200,-200,0]) kit_part("timber-floor");
translate([175,-200,5]) rotate([0,0,90])
    kit_part(breached && ${wallHp} == 0 ? "rubble" : "masonry-intact");
for (y = [-175,-225]) translate([200,y,5]) kit_part("masonry-intact");
translate([225,-200,5]) rotate([0,0,90]) kit_part("masonry-door");
translate([125,-150,5]) kit_part("market-stall");
echo("Fireball scatter", impact, "collateral", ${fixture.collateral});
`;
fs.writeFileSync(path.join(root,'terrain-kit/street-lab.scad'), board);
