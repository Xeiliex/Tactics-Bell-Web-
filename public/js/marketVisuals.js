'use strict';

const marketLookByScene = new WeakMap();

function marketLook(scene) {
  if (!marketLookByScene.has(scene)) marketLookByScene.set(scene,{materials:new Map(),minute:1080});
  return marketLookByScene.get(scene);
}

function marketLookMaterial(scene, name, hex, roughness, grain = '') {
  var materials = marketLook(scene).materials;
  if (materials.has(name)) return materials.get(name);
  var material = new BABYLON.PBRMaterial('bellmarch-' + name,scene);
  var tint = BABYLON.Color3.FromHexString(hex);
  material.albedoColor = tint;
  material.metallic = name === 'iron' ? .36 : 0;
  material.roughness = roughness;
  if (grain) {
    var size = 128;
    var albedo = new BABYLON.DynamicTexture(name + '-color',size,scene,true);
    var orm = new BABYLON.DynamicTexture(name + '-roughness',size,scene,true);
    var ctx = albedo.getContext(), roughCtx = orm.getContext();
    var pixels = ctx.createImageData(size,size), rough = roughCtx.createImageData(size,size);
    var heights = new Float32Array(size * size);
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var noise = ((Math.imul(x + 71,832491) ^ Math.imul(y + 19,246907)) >>> 5 & 255) / 255;
        var wave = Math.sin(y * (grain === 'wood' ? .34 : .13) + Math.sin(x * .063));
        var shifted = (x + Math.floor(y / 8) % 2 * 8) % 16;
        var edge = Math.min(shifted,15 - shifted,y % 8,7 - y % 8);
        var masonry = grain === 'cobbles' || grain === 'shingles';
        var course = Math.sin((Math.floor(x / 16) + Math.floor(y / 8) * 7) * 2.71) * .15;
        var tone = (masonry ? (edge < 1 ? -.34 : edge < 2 ? -.12 : course) :
          grain === 'cloth' ? (x % 4 === 0 || y % 4 === 0 ? -.08 : 0) : wave * .065) +
          (noise - .5) * .11;
        var i = y * size + x;
        pixels.data.set([tint.r * 255 * (1 + tone),tint.g * 255 * (1 + tone),
          tint.b * 255 * (1 + tone),255],i * 4);
        rough.data.set([255,(roughness + tone * .7) * 255,0,255],i * 4);
        heights[i] = tone * (masonry ? 2.4 : grain === 'wood' ? 2.8 : 1.4);
      }
    }
    ctx.putImageData(pixels,0,0); roughCtx.putImageData(rough,0,0);
    albedo.update(false); orm.update(false);
    material.albedoColor.set(1,1,1);
    material.albedoTexture = albedo;
    material.bumpTexture = stageNormalTexture(scene,name + '-normal',size,heights,.52);
    material.metallicTexture = orm;
    material.useRoughnessFromMetallicTextureAlpha = false;
    material.useRoughnessFromMetallicTextureGreen = true;
    material.useMetallnessFromMetallicTextureBlue = true;
  }
  materials.set(name,material);
  return material;
}

function isMarketLookMaterial(scene, material) {
  return [...(marketLookByScene.get(scene)?.materials.values() || [])].includes(material);
}

function lightMarketSquare(view, minute) {
  var scene = view.scene;
  if (!scene) return;
  var look = marketLook(scene);
  if (look.minute === minute && look.lit) return;
  look.minute = minute;
  look.lit = true;
  var dusk = minute >= 1020 && minute < 1200;
  var night = minute < 360 || minute >= 1200;
  var sun = scene.getLightByName('dir'), sky = scene.getLightByName('hemi');
  sun.direction.set(dusk ? -.85 : -.45,dusk ? -.46 : -1.2,.48);
  sun.intensity = night ? .23 : dusk ? .72 : 1.16;
  sun.diffuse.set(night ? .54 : 1,dusk ? .71 : .9,dusk ? .48 : .8);
  sky.intensity = night ? .56 : .74;
  sky.diffuse.set(.57,.68,.92);
  scene.clearColor = BABYLON.Color4.FromHexString(night ? '#111e35ff' : dusk ? '#202b3dff' : '#52636dff');
  scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
  scene.fogColor = new BABYLON.Color3(scene.clearColor.r,scene.clearColor.g,scene.clearColor.b);
  scene.fogDensity = dusk || night ? .023 : .015;
  var lamp = look.materials.get('lantern-glass');
  if (lamp) lamp.emissiveColor.set(dusk || night ? 1 : .23,dusk || night ? .46 : .13,.08);
  scene.lights.filter(light => light.name.startsWith('square-lantern-'))
    .forEach(light => { light.intensity = dusk || night ? 1.7 : .15; });
}

function focusMarketSquare(view, aim, radius = 12) {
  view.camera.alpha = -2.45;
  view.camera.beta = .72;
  view.camera.setTarget(view.gridToWorld(...aim));
  view.camera.radius = radius;
}

function applyMarketPaving(mesh, terrain, row, col, pitch) {
  if (!['stone_floor','stone floor','cobblestone road','cobblestone_road'].includes(terrain)) return false;
  var road = terrain.startsWith('cobble');
  mesh.material = marketLookMaterial(mesh.getScene(),road ? 'market-setts' : 'market-flagstone',
    road ? '#b1a18b' : '#a6a18f',.82,'cobbles');
  var positions = mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind);
  var uv = [];
  for (var i = 0; i < positions.length; i += 3) {
    var scale = road ? .72 : .52;
    uv.push((col + positions[i] / pitch) * scale,(row + positions[i + 2] / pitch) * scale);
  }
  mesh.setVerticesData(BABYLON.VertexBuffer.UVKind,uv);
  return true;
}

function marketModelFinish(mesh, finish) {
  var positions = mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind);
  var normals = mesh.getVerticesData(BABYLON.VertexBuffer.NormalKind);
  var uv = [];
  for (var i = 0; i < positions.length; i += 3) {
    var horizontal = typeof finish === 'number' || !normals || Math.abs(normals[i + 1]) > .75;
    var cross = horizontal || Math.abs(normals[i]) < .75 ? positions[i] : positions[i + 2];
    uv.push(cross * 1.35,(horizontal ? positions[i + 2] : positions[i + 1]) * 1.35);
  }
  mesh.setVerticesData(BABYLON.VertexBuffer.UVKind,uv);
  if (finish === 'plaster') return marketLookMaterial(mesh.getScene(),'weathered-plaster','#a48b70',.91,'stone');
  if (finish === 'oak') return marketLookMaterial(mesh.getScene(),'old-stall-oak','#765231',.82,'wood');
  return marketLookMaterial(mesh.getScene(),finish ? 'weathered-slate' : 'clay-shingles',
    finish ? '#59656c' : '#9a5d47',.81,'shingles');
}

function marketArtRoot(view,key,position,pitch,angle = 0) {
  if (view._marketNodes[key]) disposeMarketNode(view._marketNodes[key]);
  var root = new BABYLON.TransformNode(key,view.scene);
  root.position.copyFrom(position);
  root.scaling.setAll(pitch);
  root.rotation.y = angle;
  marketModelRoots.add(root);
  view._marketNodes[key] = root;
  return root;
}

function marketArtBox(root, name, material, position, size, tilt = 0) {
  var mesh = BABYLON.MeshBuilder.CreateBox(name,{width:size[0],height:size[1],depth:size[2]},root.getScene());
  mesh.parent = root;
  mesh.position.set(...position);
  mesh.rotation.z = tilt;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  mesh.material = material;
  return mesh;
}

function decorateMarketFeature(view, feature, center, angle, pitch) {
  var key = feature.id + '-market-art';
  if (view._marketNodes[key]) {
    disposeMarketNode(view._marketNodes[key]);
    delete view._marketNodes[key];
  }
  if (!feature.hp || feature.style === 'castle') return;
  if (feature.kind !== 'stall' && (feature.direction === undefined || feature.kind === 'fence')) return;
  var scene = view.scene;
  var root = marketArtRoot(view,key,center,pitch,angle);
  var oak = marketLookMaterial(scene,'aged-oak','#63432d',.82,'wood');
  var plaster = marketLookMaterial(scene,'lime-plaster','#c1ac88',.9,'stone');
  if (feature.kind === 'stall') {
    var cloth = marketLookMaterial(scene,'dyed-canvas','#5b796b',.87,'cloth');
    var stripe = marketLookMaterial(scene,'linen-canvas','#e1bb83',.93,'cloth');
    var clay = marketLookMaterial(scene,'terracotta','#a65e45',.76,'stone');
    [-.4,.4].forEach(x => [-.31,.31].forEach(z =>
      marketArtBox(root,'canopy upright',oak,[x,.64,z],[.052,1.28,.052])));
    for (var i = 0; i < 9; i++) {
      var panel = marketArtBox(root,'awning cloth',i % 3 === 0 ? stripe : cloth,[(i-4)*.105,1.24,0],[.105,.027,.82]);
      panel.rotation.x = .17;
      marketArtBox(root,'awning valance',i % 3 === 0 ? stripe : cloth,[(i-4)*.105,1.1,.4],[.104,.15,.025]);
    }
    [0,.18,.36].forEach((offset,index) => {
      var pot = BABYLON.MeshBuilder.CreateCylinder('stall crock',{diameterTop:.12,diameterBottom:.085,height:.13,tessellation:12},scene);
      pot.parent = root;
      pot.position.set(offset - .24,.52,.08 + index % 2 * .11);
      pot.material = clay;
      pot.isPickable = false;
    });
    return;
  }
  // Keep the actual door and window cutouts in the destructible geometry.
  [-.441,.441].forEach(x => marketArtBox(root,'timber jamb',oak,[x,.42,0],[.048,.84,.23]));
  marketArtBox(root,'eaves beam',oak,[0,.79,0],[.92,.06,.225]);
  if (feature.kind === 'wall') {
    marketArtBox(root,'plaster inset',plaster,[0,.57,0],[.80,.31,.218]);
    marketArtBox(root,'diagonal brace',oak,[0,.57,0],[.82,.04,.232],.33);
  } else if (feature.kind === 'window') {
    marketArtBox(root,'window sill',oak,[0,.26,0],[.45,.055,.27]);
  } else if (feature.kind === 'door' && feature.buildingId) {
    var panel = marketLookMaterial(scene,'painted-sign','#8c6340',.78,'wood');
    marketArtBox(root,'shop sign',panel,[.31,.58,-.20],[.21,.15,.037]);
    marketArtBox(root,'sign bracket',oak,[.31,.69,-.17],[.036,.09,.16]);
  }
}

function renderMarketSquare(view, theme, pitch) {
  var scene = view.scene;
  var stone = marketLookMaterial(scene,'planter-stone','#8f8c81',.86,'stone');
  var foliage = marketLookMaterial(scene,'garden-leaves','#5c773f',.94);
  var flowers = marketLookMaterial(scene,'garden-flowers','#ca806b',.86);
  var iron = marketLookMaterial(scene,'iron','#393431',.68);
  var glass = marketLookMaterial(scene,'lantern-glass','#eab76d',.4);
  theme.planters.forEach(([row,col]) => {
    var root = marketArtRoot(view,'square-planter-' + row + '-' + col,view.gridToWorld(row,col),pitch);
    root.position.x += .31 * pitch;
    root.position.z += .29 * pitch;
    marketArtBox(root,'stone garden planter',stone,[0,.085,0],[.36,.17,.26]);
    for (var i = 0; i < 5; i++) {
      var bloom = BABYLON.MeshBuilder.CreateSphere('planter foliage',{diameter:.156,segments:5},scene);
      bloom.parent = root;
      bloom.position.set((i - 2) * .063,.22 + i % 2 * .06,Math.sin(i * 2) * .064);
      bloom.material = i === 1 || i === 3 ? flowers : foliage;
      bloom.isPickable = false;
    }
  });
  theme.lanterns.forEach(([row,col],index) => {
    var root = marketArtRoot(view,'square-lamp-' + row + '-' + col,view.gridToWorld(row,col),pitch);
    root.position.x -= .36 * pitch;
    root.position.z += .31 * pitch;
    marketArtBox(root,'lantern post',iron,[0,.56,0],[.044,1.12,.044]);
    marketArtBox(root,'golden glass',glass,[0,1.13,0],[.12,.17,.12]);
    marketArtBox(root,'lantern cap',iron,[0,1.22,0],[.16,.035,.16]);
    var light = new BABYLON.PointLight('square-lantern-' + index,root.position.add(new BABYLON.Vector3(0,1.08 * pitch,0)),scene);
    light.diffuse.set(1,.55,.27);
    light.range = 2.1 * pitch;
    root.onDisposeObservable.addOnce(() => light.dispose());
  });
  marketLook(scene).lit = false;
}
