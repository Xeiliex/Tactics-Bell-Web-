const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = ['data', 'grid', 'marketTerrain', 'character', 'combat', 'story'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');
const verify = script => vm.runInNewContext(source + '\n' + script, { assert });

test('combat starts with the first story round event before the first turn', () => verify(`
  const story = new StoryManager({player:{name:'Hero'}});
  const combat = new Combat({}, [], {}, {}, null, null);
  const events = [];
  combat.buildTurnOrder = combat.evacuateCivilians = () => {};
  combat.advanceToCurrentUnit = () => events.push('turn');
  combat.onNewRound = round => {
    events.push(round);
    assert.ok(story.checkBattleEvents(round, []));
  };
  combat.start();
  assert.deepEqual(events, [1, 'turn']);
  assert.equal(story.checkBattleEvents(1, []), null);
`));

test('AI healers heal the lowest-health eligible ally and end their turn', () => verify(`
  const grid = new Grid(5);
  grid.tiles = Array.from({length:5}, (_,r) =>
    Array.from({length:5}, (_,c) => new Tile(r,c,TERRAIN.GRASS)));
  const healer = new Character({name:'Healer', classId:'healer', isAlly:true});
  const ally = new Character({name:'Ally', isAlly:true});
  const hurt = new Character({name:'Hurt', isAlly:true});
  const distant = new Character({name:'Distant', isAlly:true});
  const enemy = new Character({name:'Enemy', isEnemy:true});
  [healer,ally,hurt,distant,enemy].forEach((unit,i) => {
    unit.gridRow = 0; unit.gridCol = i; grid.getTile(0,i).unit = unit;
  });
  healer.skills = [{id:'heal',type:'heal',targetsAllies:true,range:2,power:1}];
  ally.hp = Math.floor(ally.maxHp * .6);
  hurt.hp = 1;
  distant.hp = 1;
  const noop = () => {};
  const ui = new Proxy({}, {get:()=>noop});
  const scene = new Proxy({playAttackAnimation:(a,t,k,id,done)=>done()}, {get:(o,k)=>o[k] || noop});
  const combat = new Combat(grid,[healer,ally,hurt,distant,enemy],scene,ui,noop,noop);
  combat.state = COMBAT_STATE.ALLY_TURN;
  combat.checkEndConditions = () => false;
  let advanced = 0;
  combat.nextUnit = () => advanced++;
  combat.runAITurn(healer);
  assert.ok(hurt.hp > 1);
  assert.equal(distant.hp, 1);
  assert.equal(advanced, 1);
  assert.equal(healer.hasActed, true);
`));

test('failed ford after attacking ends the turn locally and in remote replay', () => verify(`
  const grid = new Grid(5);
  grid.tiles = Array.from({length:5}, (_,r) =>
    Array.from({length:5}, (_,c) => new Tile(r,c,c===2 ? TERRAIN.WATER : TERRAIN.GRASS)));
  const unit = {name:'Scout', gridRow:2, gridCol:1, moveRange:2, spd:8, hasActed:true, isAlive:()=>true};
  grid.getTile(2,1).unit = unit;
  const noop = () => {};
  let menus = 0, advanced = 0;
  const combat = new Combat(grid,[unit],{clearHighlights:noop},
    {showActionMenu:()=>menus++,showMessage:noop},null,null,{spdMod:0});
  combat.turnOrder = [unit];
  combat.nextUnit = () => advanced++;
  Math.random = () => 0;
  combat.doMove(unit,2,3);
  assert.equal(unit.gridCol,1);
  assert.equal(menus,0);
  assert.equal(advanced,1);
  unit.hasMoved = false;
  combat.state = COMBAT_STATE.REMOTE_TURN;
  combat.receiveRemoteAction({kind:'move',unitIdx:0,row:2,col:3,fordRoll:1});
  assert.equal(unit.gridCol,1);
  assert.equal(advanced,2);
`));

test('chapter transitions save the new chapter and stage before the next opening', () => verify(`
  const saves = [];
  const game = {player:{name:'Hero'}, stage:1,
    distributeExp:()=>null, awardBattleGold:()=>{}, saveProgress(){saves.push([story._chapterIdx,this.stage]);},
    ui:{playCutscene:(title,lines,done)=>done()}, startBattle:()=>{}, visitSupplyShop:done=>done()};
  const story = new StoryManager(game);
  story.onBattleVictory(1);
  assert.deepEqual(saves, [[1,2]]);
`));
