const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = ['data', 'character', 'grid', 'marketTerrain', 'combat'].map(name => fs.readFileSync(
  path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('weapon triangle applies the three-way damage multipliers', () => {
  vm.runInNewContext(source + `
    const noop = () => {};
    const grid = new Grid(3);
    grid.tiles = Array.from({length:3}, (_,r) =>
      Array.from({length:3}, (_,c) => new Tile(r,c,TERRAIN.GRASS)));
    const physical = { classId:'warrior', skills:CLASSES.warrior.skills, atk:20, mag:1, isAlive:()=>true };
    const arcane = { classId:'mage', skills:CLASSES.mage.skills, atk:4, mag:20, isAlive:()=>true };
    const holy = { classId:'healer', skills:CLASSES.healer.skills, atk:5, mag:12, isAlive:()=>true };
    const fight = new Combat(grid,[physical,arcane,holy],{},{showMessage:noop,showFloatingNumber:noop},noop,noop);
    assert.equal(fight._weaponTriangleMultiplier(physical,arcane,null),1.25);
    assert.equal(fight._weaponTriangleMultiplier(arcane,holy,CLASSES.mage.skills[0]),1.25);
    assert.equal(fight._weaponTriangleMultiplier(holy,physical,CLASSES.healer.skills[1]),1.25);
    assert.equal(fight._weaponTriangleMultiplier(arcane,physical,CLASSES.mage.skills[0]),0.8);
  `, { assert });
});

test('encounter skills exhaust once per unit and mountain counter-attacks can trigger', () => {
  vm.runInNewContext(source + `
    const noop = () => {};
    const grid = new Grid(2);
    grid.tiles = [
      [new Tile(0,0,TERRAIN.GRASS), new Tile(0,1,TERRAIN.MOUNTAIN)],
      [new Tile(1,0,TERRAIN.GRASS), new Tile(1,1,TERRAIN.GRASS)]
    ];
    const attacker = { name:'Attacker', gridRow:0, gridCol:0, atk:10, mag:10,
      hp:20, isAlive(){return this.hp>0;}, takeDamage(n){this.hp-=n;return n;} };
    const defender = { name:'Defender', gridRow:0, gridCol:1, atk:8, mag:8,
      hp:20, encounterUsed:false, isAlive(){return this.hp>0;}, takeDamage(n){this.hp-=n;return n;} };
    grid.tiles[0][0].unit=attacker;
    grid.tiles[0][1].unit=defender;
    const messages=[];
    const ui={showMessage:m=>messages.push(m),showFloatingNumber:noop,showActionMenu:noop};
    const fight=new Combat(grid,[attacker,defender],{},ui,noop,noop);
    const meteor=CLASSES.sorcerer.skills[1];
    assert.equal(fight.isEncounterSkill(meteor),true);
    fight.turnOrder=[defender];
    fight.currentIdx=0;
    fight.state=COMBAT_STATE.PLAYER_ACTION;
    fight.beginTargeting(meteor);
    defender.encounterUsed=true;
    fight.beginTargeting(meteor);
    assert.equal(messages.some(m=>m.includes('already used')),true);

    const originalRandom=Math.random;
    Math.random=()=>0;
    fight._tryMountainCounter(attacker,defender);
    Math.random=originalRandom;
    assert.equal(attacker.hp,16);
    assert.equal(messages.some(m=>m.includes('counter-attacked from the mountain')),true);
  `, { assert });
});

test('base classes learn level-gated skills and level-up uses all gained levels', () => {
  vm.runInNewContext(source + `
    const hero = new Character({ name:'Hero', raceId:'human', classId:'warrior', level:4 });
    assert.equal(hero.skills.some(skill=>skill.id==='bash'),false);
    hero.exp=1000;
    hero.expToNext=hero.exp;
    const gains=hero.gainExp(hero.expToNext);
    assert.equal(hero.level>=5,true);
    assert.equal(hero.skills.some(skill=>skill.id==='bash'),true);
    assert.equal(gains.skills.some(skill=>skill.id==='bash'),true);
  `, { assert });
});

test('units may attack then reposition or move then attack', () => {
  vm.runInNewContext(source + `
    const noop = () => {};
    const grid = new Grid(4);
    grid.tiles = Array.from({length:4}, (_,r) =>
      Array.from({length:4}, (_,c) => new Tile(r,c,TERRAIN.GRASS)));
    const attacker = { id:1, name:'Hero', gridRow:1, gridCol:1, hp:30, maxHp:30, atk:12, def:4, mag:4, res:3, spd:10,
      hasMoved:false, hasActed:false, isAlive(){return this.hp>0;}, takeDamage(n){this.hp-=n;return n;}, isBloodied(){return false;} };
    const target = { id:2, name:'Foe', gridRow:1, gridCol:2, hp:20, maxHp:20, atk:8, def:3, mag:2, res:2, spd:7,
      hasMoved:false, hasActed:false, isEnemy:true, isAlive(){return this.hp>0;}, takeDamage(n){this.hp-=n;return n;}, isBloodied(){return false;} };
    grid.getTile(1,1).unit=attacker;
    grid.getTile(1,2).unit=target;
    let beganMove=false;
    const ui={showMessage:noop,showFloatingNumber:noop,showActionMenu:noop,hideActionMenu:noop,
      hideSkillMenu:noop,updateUnitPanel:noop,setCanSkip:noop};
    const scene={clearHighlights:noop,highlightTiles:noop,setUnitGlow:noop,
      playAttackAnimation:(a,t,k,id,done)=>done(),removeUnit:noop};
    const fight=new Combat(grid,[attacker,target],scene,ui,noop,noop);
    fight.buildTurnOrder();
    fight.currentIdx=0;
    fight.state=COMBAT_STATE.PLAYER_ACTION;
    fight.beginMove=function(unit){beganMove=true; this.state=COMBAT_STATE.PLAYER_MOVE;};
    fight.checkEndConditions=()=>false;
    fight.nextUnit=()=>{};
    fight.doAttack(attacker,target,null,{miss:true,roll:1});
    assert.equal(attacker.hasActed,true);
    assert.equal(attacker.hasMoved,false);
    assert.equal(beganMove,true);

    attacker.hasActed=false;
    attacker.hasMoved=false;
    fight.beginMove=Combat.prototype.beginMove;
    fight.beginMove(attacker);
    assert.equal(fight.state,COMBAT_STATE.PLAYER_MOVE);
    assert.equal(fight.movableTiles.length>0,true);
  `, { assert });
});
