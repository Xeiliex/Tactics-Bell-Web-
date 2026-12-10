const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = ['data', 'grid', 'marketTerrain', 'character', 'combat', 'story'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');
const verify = script => vm.runInNewContext(source + '\n' + script, { assert });
const gameSource = source + '\n' + ['bellmarch', 'rumors', 'loot', 'game'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

function verifyGame(script) {
  const saves = new Map();
  const buttons = new Map();
  const document = {
    readyState: 'loading',
    addEventListener(name, fn) { if (name === 'DOMContentLoaded') this.boot = fn; },
    getElementById(id) {
      if (!id.startsWith('btn-')) return null;
      if (!buttons.has(id)) buttons.set(id, {
        addEventListener(name, fn) { this[name] = fn; },
        setAttribute() {},
        classList: {contains:()=>false, add(){}, remove(){}}
      });
      return buttons.get(id);
    }
  };
  vm.runInNewContext(gameSource + `
    const noop = () => {};
    function GameUI() {
      return new Proxy({showDefeatScreen(retry) { this.retry = retry; },
        showBattleEventDialog(lines) { this.events.push(lines); }, events: []},
        {get:(target,key) => target[key] || noop});
    }
    function NPCManager() {}
    NPCManager.prototype.saveState = () => ({});
    NPCManager.prototype.loadState = noop;
    NPCManager.prototype.getNPCState = noop;
    NPCManager.prototype.isNPCAlive = () => false;
    function GameScene() { return new Proxy({engine:null,cameraRig:{resetControl:{},reset:noop}},
      {get:(target,key)=>key in target ? target[key] : noop}); }
    function focusMarketSquare() {}
    function lightMarketSquare() {}
    function createBattlefield() {
      const grid = new Grid(8);
      grid.tiles = Array.from({length:8}, (_,r) =>
        Array.from({length:8}, (_,c) => new Tile(r,c,TERRAIN.GRASS)));
      grid.playerSpawns = [{row:0,col:0},{row:0,col:1},{row:0,col:2}];
      grid.enemySpawns = [{row:7,col:7},{row:7,col:6},{row:7,col:5}];
      return grid;
    }
    Combat.prototype.advanceToCurrentUnit = noop;
    document.boot();
  ` + script, {
    assert, document, saves, buttons, TextEncoder, TextDecoder, btoa, atob, URLSearchParams,
    localStorage: {getItem:key=>saves.get(key) || null, setItem:(key,value)=>saves.set(key,value)},
    requestAnimationFrame:fn=>fn(), setTimeout:()=>{}, window:{location:{search:''}},
    console, GRAPHICS_QUALITY:'low'
  });
}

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
  healer.skills = [{id:'heal',type:'heal',targetsAllies:true,range:2,power:1,encounter:true}];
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
  assert.equal(healer.encounterUsed, true);
  healer.hasActed = false;
  hurt.hp = 1;
  combat.doEnemyAttack = () => advanced++;
  combat.runAITurn(healer);
  assert.equal(hurt.hp, 1);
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
    ui:{playCutscene:(title,lines,done)=>done(), showVictoryScreen:(stage,exp,gold,next)=>next()},
    startBattle:()=>{}, visitSupplyShop:done=>done()};
  const story = new StoryManager(game);
  story.onBattleVictory(1);
  assert.deepEqual(saves, [[1,2]]);
`));

test('Continue restores story chapter, and retry restores the party and chapter events', () => verifyGame(`
  game.player = createPartyMember({name:'Hero',race:'human',classId:'warrior',isPlayer:true});
  game.allies = [
    createPartyMember({name:'Ally',race:'human',classId:'healer',isAlly:true}),
    createPartyMember({name:'Scout',race:'human',classId:'archer',isAlly:true})
  ];
  game.story = new StoryManager(game);
  game.story._chapterIdx = 1;
  game.stage = 2;
  game.saveProgress();
  assert.equal(JSON.parse(JSON.parse(atob(saves.get('tactics-bell-save'))).d).storyChapter, 1);
  game.story = null;
  buttons.get('btn-continue-game').click();
  assert.equal(game.story._chapterIdx, 1);
  assert.equal(game.stage, 2);
  game.story._battleEventsUsed = {'1_0':true, '0_0':true};
  game.stillbellTriggered = true;
  game.combat._stillbellTriggered = true;
  game.player.hp = 0;
  game.player.encounterUsed = true;
  game.player.statusEffects = {burn:2,stun:1};
  game.player.wetUntil = 5;
  game.player.hiddenInBrush = true;
  game.allies.forEach(unit => { unit.hp = 0; });
  game.combat.onDefeat();
  game.ui.retry();
  assert.equal(game.stillbellTriggered, false);
  assert.equal(game.combat._stillbellTriggered, false);
  assert.equal(game.story._battleEventsUsed['1_0'], undefined);
  assert.equal(game.story._battleEventsUsed['0_0'], true);
  assert.ok([game.player,...game.allies].every(unit => unit.hp === unit.maxHp));
  assert.equal(game.player.encounterUsed, false);
  assert.equal(game.player.statusEffects.burn, 0);
  assert.equal(game.player.statusEffects.stun, 0);
  assert.equal(game.player.wetUntil, 0);
  assert.equal(game.player.hiddenInBrush, false);
  assert.equal(game.story._chapterIdx, 1);
`));

test('Continue restores Bellmarch chapter and supports district-only legacy saves', () => verifyGame(`
  function BellmarchSession(game, scenario, state) {
    this.state = state;
    this.open = noop;
    this.close = noop;
  }
  game.player = createPartyMember({name:'Hero',race:'human',classId:'warrior',isPlayer:true});
  game.allies = [];
  game.story = new StoryManager(game);
  game.story.restoreChapter(3);
  game.district = {state:createBellmarchState(createBellmarchScenario()),close:noop};
  game.saveProgress();
  const saved = JSON.parse(JSON.parse(atob(saves.get('tactics-bell-save'))).d);
  assert.equal(saved.bellmarch.storyChapter, 3);
  delete saved.storyChapter;
  const data = JSON.stringify(saved);
  let checksum = 5381;
  for (const char of data) checksum = ((checksum << 5) + checksum + char.charCodeAt(0)) | 0;
  saves.set('tactics-bell-save', btoa(JSON.stringify({d:data,c:checksum})));
  game.story = null;
  buttons.get('btn-continue-game').click();
  assert.equal(game.story.getChapterIndex(), 3);
  assert.ok(game.district);
`));

test('battle mounting fires story round one but district fights do not consume it', () => verifyGame(`
  game.player = createPartyMember({name:'Hero',race:'human',classId:'warrior',isPlayer:true});
  game.allies = [];
  game.partyConfig = [{name:'Hero',race:'human',classId:'warrior'}];
  game.story = new StoryManager(game);
  game.startBattle(false);
  assert.equal(game.ui.events.length, 1);
  assert.equal(game.story._battleEventsUsed['0_0'], true);
`));

test('district defeat revives every fallen party member without consuming story events', () => verifyGame(`
  const scenario = createBellmarchScenario();
  const state = createBellmarchState(scenario);
  const grid = buildBellmarchGrid(scenario,state);
  const trigger = scenario.district.anchors.disturbance.cell;
  const party = [0,1,2].map(i => {
    const unit = createPartyMember({name:'Party'+i,race:'human',classId:'warrior',isPlayer:i===0,isAlly:i!==0});
    unit.gridRow = trigger[0]; unit.gridCol = trigger[1] - i - 1;
    return unit;
  });
  game.player = party[0]; game.allies = party.slice(1);
  game.story = new StoryManager(game);
  const session = {scenario,state,grid,party,people:new Map(),near:()=>true,close:noop,open:noop,message:noop};
  game.district = session;
  game.beginDistrictFight(session);
  assert.ok(game.combat);
  assert.equal(game.story._battleEventsUsed['0_0'], undefined);
  party.forEach(unit => { unit.hp = 0; });
  game.combat.onDefeat();
  assert.ok(party.every(unit => unit.hp === 1));
  assert.equal(state.party[0].join(','),scenario.district.entry[0].join(','));
`));
