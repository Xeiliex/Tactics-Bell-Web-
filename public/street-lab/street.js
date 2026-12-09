'use strict';

async function openStreet() {
  const el = id => document.getElementById(id);
  const canvas = el('street');
  const engine = new BABYLON.Engine(canvas, true);
  const scene = new BABYLON.Scene(engine);
  scene.useRightHandedSystem = true;
  const camera = new BABYLON.ArcRotateCamera('street view', .88, .78, 10,
    new BABYLON.Vector3(3.7,.15,3.4), scene);
  camera.attachControl(canvas, true);
  const ambient = new BABYLON.HemisphericLight('sky', BABYLON.Vector3.Up(), scene);
  const sun = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-.8,-1,-.4), scene);
  sun.position.set(3,7,4);
  const shadows = new BABYLON.ShadowGenerator(1024,sun);
  shadows.useBlurExponentialShadowMap = true;
  const lamp = new BABYLON.PointLight('market lantern',new BABYLON.Vector3(2.4,1.4,3.25),scene);
  lamp.diffuse.set(1,.52,.23);
  lamp.range = 4;
  const [stage, asset] = await Promise.all([
    fetch('stage.json').then(response => {
      if (!response.ok) throw new Error('Stage data is unavailable.');
      return response.json();
    }),
    BABYLON.SceneLoader.ImportMeshAsync(null,'./','street.glb',scene)
  ]);
  asset.meshes.filter(mesh => mesh.getTotalVertices()).forEach(mesh => {
    mesh.receiveShadows = true;
    shadows.addShadowCaster(mesh);
  });
  const wall = scene.getMeshByName(stage.wallId);
  const roof = scene.getMeshByName('shop-roof');
  if (!wall || !roof) throw new Error('The shared model is missing the shop wall or roof.');
  const actor = BABYLON.MeshBuilder.CreateCapsule('Traveler',{height:.56,radius:.12},scene);
  const outfit = new BABYLON.StandardMaterial('traveler',scene);
  outfit.diffuseColor.set(.24,.43,.61);
  actor.material = outfit;
  shadows.addShadowCaster(actor);
  let breached = false, dusk = false, walkVersion = 0;
  const point = ([row,col]) => new BABYLON.Vector3(col,.35,row);
  const say = text => { el('status').textContent = text; };
  function relight() {
    scene.clearColor = BABYLON.Color4.FromHexString(dusk ? '#293341ff' : '#84979bff');
    sun.intensity = dusk ? .55 : 2;
    sun.diffuse.set(1,dusk ? .68 : .92,dusk ? .44 : .78);
    ambient.intensity = dusk ? .46 : .88;
    lamp.intensity = dusk ? 5 : .1;
    el('light').textContent = dusk ? 'Daylight' : 'Dusk';
  }
  el('light').onclick = () => { dusk = !dusk; relight(); };
  el('roof').onclick = () => {
    roof.setEnabled(!roof.isEnabled());
    el('roof').textContent = roof.isEnabled() ? 'Hide roof' : 'Show roof';
  };
  el('reset').onclick = () => {
    walkVersion++;
    scene.stopAnimation(actor);
    actor.position.copyFrom(point(stage.before[0]));
    breached = false;
    wall.setEnabled(true);
    el('fireball').disabled = false;
    say('Shop wall standing. The route uses the east door.');
  };
  el('fireball').onclick = () => {
    breached = stage.outcome.changes.some(change => change.id === stage.wallId && change.hp === 0);
    wall.setEnabled(!breached);
    el('fireball').disabled = true;
    say('Fireball scattered into the west wall. ' + stage.collateral + ' collateral point. The breach is open.');
  };
  el('walk').onclick = async () => {
    const version = ++walkVersion;
    scene.stopAnimation(actor);
    const route = breached ? stage.after : stage.before;
    actor.position.copyFrom(point(route[0]));
    const movement = new BABYLON.Animation('walk route','position',60,BABYLON.Animation.ANIMATIONTYPE_VECTOR3);
    movement.setKeys(route.map((cell,index) => ({frame:index * 19,value:point(cell)})));
    say('Walking ' + (route.length - 1) + ' tiles.');
    await scene.beginDirectAnimation(actor,[movement],0,(route.length - 1) * 19,false).waitAsync();
    if (version === walkVersion) say('Arrived in ' + (route.length - 1) + ' tiles.');
  };
  relight();
  el('reset').onclick();
  engine.runRenderLoop(() => scene.render());
  window.addEventListener('resize',() => engine.resize());
}

openStreet().catch(error => { document.getElementById('status').textContent = error.message; });
