const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const BABYLON = require('../public/vendor/babylon.js');

const source = ['data', 'grid', 'battleCamera', 'scene'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('Action Cam frames scatter, skips independently of combat, and restores the view', () => {
  vm.runInNewContext(source + `
    const controls = new Map();
    document.getElementById = id => {
      if (!controls.has(id)) controls.set(id, { setAttribute() {} });
      return controls.get(id);
    };
    const engine = { getAspectRatio: () => 1.6, getRenderingCanvas: () => ({
      addEventListener() {}, removeEventListener() {}
    }) };
    const scene = new GameScene();
    scene.engine = engine;
    scene._gridSize = 10;
    scene._marketNodes = {
      'roof-4-5': { enabled: true, isEnabled() { return this.enabled; },
        isDisposed() { return false; }, setEnabled(value) { this.enabled = value; } }
    };
    const camera = { target: new BABYLON.Vector3(1, 0, -1), fov: 0.8,
      beta: 0.9, radius: 12, upperRadiusLimit: 35 };
    const rig = scene.cameraRig = new BattleCameraRig(scene, camera);
    rig.pitch = 1.15;
    rig.size = 10;
    rig.town = true;
    const attacker = { id: 1, gridRow: 4, gridCol: 2, attackRange: 3 };
    const impact = { gridRow: 4, gridCol: 5 };
    assert.equal(rig.frameAction(attacker, impact, true), null);
    rig.actionControl.onclick();
    let finishAttack, resolved = 0;
    scene._launchProjectile = (...args) => { finishAttack = args.at(-1); };
    scene.playAttackAnimation(attacker, impact, 'magic', 'fireball', () => resolved++, true);
    assert.equal(rig.skipControl.hidden, false);
    assert.equal(scene._marketNodes['roof-4-5'].enabled, false);
    assert.ok(rig.action.target.x > BABYLON.Vector3.Lerp(
      scene.gridToWorld(4, 2), scene.gridToWorld(4, 5), 0.5).x);
    rig.update(90);
    rig.skipControl.onclick();
    assert.equal(resolved, 0);
    assert.equal(rig.skipControl.hidden, true);
    assert.equal(scene._marketNodes['roof-4-5'].enabled, true);
    assert.equal(camera.radius, 12);
    assert.equal(camera.beta, 0.9);
    assert.equal(camera.target.x, 1);
    finishAttack();
    assert.equal(resolved, 1);
    let now = 1000;
    performance.now = () => now;
    scene.playAttackAnimation(attacker, impact, 'magic', 'fireball', () => resolved++, true);
    finishAttack();
    assert.equal(resolved, 2);
    assert.equal(rig.skipControl.hidden, false);
    now += 521;
    rig.update(16);
    assert.equal(rig.skipControl.hidden, true);
    const finishLate = rig.frameAction(attacker, impact, false);
    now += 2501;
    rig.update(16);
    assert.equal(rig.skipControl.hidden, true);
    finishLate();
    assert.equal(camera.radius, 12);
    window.matchMedia = () => ({ matches: true });
    assert.equal(rig.frameAction(attacker, impact, true), null);
  `, { BABYLON, assert, document: {}, window: { matchMedia: () => ({ matches: false }) },
    localStorage: { getItem: () => null, setItem() {} }, performance: { now: () => 0 } });
});

test('menu framing restores the free view and impact shake does not move the focus', () => {
  vm.runInNewContext(source + `
    const scene = new GameScene();
    scene._gridSize = 10;
    scene.engine = { getRenderingCanvas: () => ({addEventListener() {}}) };
    const target = new BABYLON.Vector3(1,0,-1);
    const offset = new BABYLON.Vector2(0,0);
    const camera = { target, targetScreenOffset:offset, radius:12, beta:.90, lowerRadiusLimit:3 };
    const rig = new BattleCameraRig(scene,camera);
    Object.assign(rig,{size:10,pitch:1});
    const restore = rig.focusForMenu({gridRow:4,gridCol:4});
    assert.equal(rig.action.radius,2.85);
    assert.equal(rig.action.beta,1.18);
    rig.update(100);
    restore();
    assert.equal(camera.radius,12);
    assert.equal(camera.beta,.90);
    assert.equal(camera.lowerRadiusLimit,3);
    rig.shake(.16,200);
    rig.update(55);
    assert.ok(offset.length() > 0);
    assert.equal(target.asArray().join(','),'1,0,-1');
    rig.update(145);
    assert.equal(offset.length(),0);
  `, {BABYLON, assert, document:{getElementById:() => ({setAttribute() {}})},
    window:{matchMedia:() => ({matches:false})}, localStorage:{getItem:() => null},
    performance:{now:() => 0}});
});
