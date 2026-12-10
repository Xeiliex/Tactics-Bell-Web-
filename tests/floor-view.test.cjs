const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('floor cutaway hides upper geometry, units and pick highlights without altering the stage', () => {
  const source = fs.readFileSync(path.join(__dirname,'../public/js/scene.js'),'utf8');
  vm.runInNewContext(source + `
    const mesh = (enabled = true) => ({enabled,setEnabled(value) { this.enabled = value; }});
    const ground = {z:0,mesh:mesh()};
    const upper = {z:1,mesh:mesh()};
    const scene = Object.create(GameScene.prototype);
    const wall = {...mesh(),floorTile:upper};
    const stairs = {...mesh(),floorTile:ground};
    const roof = mesh();
    const deck = {...mesh(),floorTile:upper};
    const highlight = {...mesh(),metadata:{row:1,col:0}};
    const unit = {tile:upper,model:mesh(),body:mesh(false),head:mesh(false),glow:mesh()};
    scene._terrainGrid = {tiles:[[ground],[upper]],getTile(row,col) { return this.tiles[row][col]; }};
    scene._marketNodes = {wall,stairs,'roof-deck-upper':deck,'roof-house':roof};
    scene._unitNodes = {scout:unit};
    scene._weaponNodes = {scout:mesh(false)};
    scene._hlMeshes = [highlight];
    scene.floorCeiling = null;
    scene.battleRoofsVisible = true;
    scene.setFloorView(0);
    for (const hidden of [upper.mesh,wall,deck,roof,highlight,unit.model,unit.glow]) assert.equal(hidden.enabled,false);
    assert.equal(ground.mesh.enabled,true);
    assert.equal(stairs.enabled,true);
    assert.equal(upper.z,1);
    scene.battleRoofsVisible = false;
    scene.setFloorView(null);
    for (const revealed of [upper.mesh,wall,highlight,unit.model,unit.glow]) assert.equal(revealed.enabled,true);
    for (const hidden of [deck,roof,unit.body,unit.head,scene._weaponNodes.scout]) assert.equal(hidden.enabled,false);
  `, {assert,document:{getElementById:()=>null}});
});
