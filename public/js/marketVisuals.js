'use strict';

const marketLookByScene = new WeakMap();

function marketLook(scene) {
  if (!marketLookByScene.has(scene)) marketLookByScene.set(scene,{materials:new Map(),minute:540});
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
        var masonry = grain === 'cobbles' || grain === 'shingles' || grain === 'mortar-stone';
        var course = Math.sin((Math.floor(x / 16) + Math.floor(y / 8) * 7) * 2.71) * .15;
        var tone = (masonry ? (edge < 1 ? -.34 : edge < 2 ? -.12 : course) :
          grain === 'cloth' ? (x % 4 === 0 || y % 4 === 0 ? -.08 : 0) :
          grain === 'strata' ? Math.sin(y*.67 + .64*Math.sin(x*.06))*.17 : wave * .065) +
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
  sky.groundColor = BABYLON.Color3.FromHexString(dusk || night ? '#3d5073' : '#36424d');
  sky.diffuse.set(.72,.78,.92);
  scene.stageSkyDusk = dusk || night;
  scene.stageTownFog = {
    fogMode: BABYLON.Scene.FOGMODE_EXP2,
    fogColor: BABYLON.Color3.FromHexString(night ? '#303c4c' : dusk ? '#5c4d52' : '#8ea1b0'),
    fogDensity: dusk || night ? .023 : .015
  };
  if (!view._fogActive) Object.assign(scene, scene.stageTownFog);
  updateStageSky(scene, scene.stageSkyDusk);
  for (var variant = 0; variant < 4; variant++) {
    var glass = look.materials.get('window-glass-' + variant);
    if (glass) lightMarketWindow(glass, variant, dusk || night);
  }
  var lamp = look.materials.get('lantern-glass');
  if (lamp) lamp.emissiveColor.set(dusk || night ? 1 : .23,dusk || night ? .46 : .13,.08);
  scene.lights.filter(light => light.name.startsWith('square-lantern-'))
    .forEach(light => { light.intensity = dusk || night ? 2.6 : .15; });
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
  if (finish === 'plaster') return marketLookMaterial(mesh.getScene(),'weathered-plaster','#baa98c',.91,'stone');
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

function lightMarketWindow(glass, variant, candlelit) {
  glass.albedoColor = BABYLON.Color3.FromHexString(candlelit ? '#e89c42' : '#3c4e5c');
  var brightness = (candlelit ? .82 + variant * .11 : 0);
  glass.emissiveColor.set(.85 * brightness, .44 * brightness, .12 * brightness);
}

function decorateMarketWindow(root, feature, oak) {
  if (feature.opening === 'arrow-slit') return;
  var scene = root.getScene();
  var castle = feature.style === 'castle';
  var noble = feature.opening === 'noble';
  var masonry = feature.material === 'masonry';
  var width = castle ? (noble ? .52 : .22) : noble ? .69 : masonry ? .38 : .36;
  var bottom = castle ? 1.02 : noble ? .26 : .30;
  var top = castle ? (noble ? 1.79 : 1.48) : noble ? .66 : masonry ? .60 : .64;
  var mid = (top + bottom) / 2;
  var height = top - bottom;
  var depth = castle ? .36 : .23;
  marketArtBox(root,'projecting window sill',oak,[0,bottom,0],[width+.13,.042,depth+.07]);
  marketArtBox(root,'window lintel',oak,[0,top,0],[width+.11,.040,depth]);
  if (feature.shuttered) return;
  var variant = (Math.imul(feature.row, 31) + Math.imul(feature.col, 17) + feature.direction) & 3;
  var glass = marketLookMaterial(scene,'window-glass-' + variant,'#3c4e5c',.21);
  var minute = marketLook(scene).minute;
  lightMarketWindow(glass, variant, minute < 360 || minute >= 1020);
  marketArtBox(root,'recessed window glass',glass,[0,mid,0],[width,height,.018]);
  marketArtBox(root,'vertical oak mullion',oak,[0,mid,0],[.028,height,.055]);
  marketArtBox(root,'horizontal oak mullion',oak,[0,mid,0],[width,.026,.055]);
}

function decorateMarketRoof(root, asset, row, col, caster, wind) {
  var scene = root.getScene();
  var wide = asset === 'house-roof';
  // Match the local axes of the authored OBJ roof. The parent handles orientation.
  var halfLength = (wide ? 1.54 : .52) * 1.12;
  var halfDepth = (wide ? 1.044 : .527) * 1.12;
  var ridge = wide ? .508 : .353;
  var oak = marketLookMaterial(scene,'roof-edge-oak','#473320',.9,'wood');
  var stone = marketLookMaterial(scene,'chimney-stone','#5e5a54',.93,'mortar-stone');
  var cap = marketLookMaterial(scene,'chimney-cap','#6a655f',.93,'stone');
  var tileHash = Math.imul(row * 2 + 1, 73856093) ^ Math.imul(col * 2 + 1, 19349663);
  var end = (tileHash >>> 5) & 1 ? 1 : -1;
  var x = end * halfLength * .61, z = halfDepth * .41;
  var stackBase = ridge * .50;
  marketArtBox(root,'oak ridge cap',oak,[0,ridge,0],[halfLength * 2 + .025,.046,.07]);
  for (var side of [-1,1]) {
    for (var slope of [-1,1]) {
      var fascia = marketArtBox(root,'gable fascia',oak,
        [side * halfLength,ridge / 2,slope * halfDepth / 2],
        [.05,.065,Math.hypot(halfDepth,ridge)]);
      fascia.rotation.x = slope * Math.atan2(ridge,halfDepth);
    }
  }
  var chimney = marketArtBox(root,'stone chimney stack',stone,[x,stackBase + .24,z],[.17,.48,.17]);
  var chimneyCap = marketArtBox(root,'flat chimney cap',cap,[x,stackBase + .48,z],[.214,.044,.214]);
  addChimneySmoke(root,x,stackBase+.51,z,tileHash,wind);
  if (caster) {
    caster.addShadowCaster(chimney);
    caster.addShadowCaster(chimneyCap);
  }
}

function decorateMarketFeature(view, feature, center, angle, pitch) {
  var key = feature.id + '-market-art';
  if (view._marketNodes[key]) {
    disposeMarketNode(view._marketNodes[key]);
    delete view._marketNodes[key];
  }
  if (!feature.hp || feature.material === 'rock' ||
      (feature.kind === 'window' && feature.opening === 'arrow-slit' && feature.style === 'castle') ||
      (feature.style === 'castle' && feature.kind !== 'window')) return;
  if (feature.kind !== 'stall' && (feature.direction === undefined || feature.kind === 'fence')) return;
  var scene = view.scene;
  var root = marketArtRoot(view,key,center,pitch,angle);
  var oak = marketLookMaterial(scene,'aged-oak','#4e3524',.85,'wood');
  if (feature.style === 'castle') {
    decorateMarketWindow(root,feature,oak);
    return;
  }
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
  if (!['wall','window','door'].includes(feature.kind)) return;
  var stone = marketLookMaterial(scene,'foundation-stone','#5a5853',.95,'stone');
  var masonry = feature.material === 'masonry';
  var span = masonry ? 1 : .92;
  var wallDepth = masonry ? .13 : .08;
  var door = feature.kind === 'door';
  var width = masonry ? .60 : .54;
  if (!door) {
    marketArtBox(root,'stone foundation plinth',stone,[0,.10,0],[span,.20,.24]);
  } else {
    marketArtBox(root,'door threshold step',stone,[0,.032,0],[width+.12,.064,.30]);
  }
  [-1,1].forEach(side => marketArtBox(root,'dark oak corner post',oak,
    [side * (span / 2 - .043),.42,0],[.067,.84,.23]));
  marketArtBox(root,'oak eaves beam',oak,[0,.79,0],[span,.06,.235]);
  if (feature.kind === 'wall') {
    marketArtBox(root,'horizontal timber mid-rail',oak,[0,.42,0],[span,.056,.22]);
    for (var face of [-1,1]) {
      for (var side of [-1,1]) {
        marketArtBox(root,'timber knee brace',oak,[side*.25,.60,face*(wallDepth/2+.034)],
          [.365,.042,.084],side*.72);
      }
    }
  } else if (feature.kind === 'window') {
    decorateMarketWindow(root,feature,oak);
  } else if (door) {
    var top = masonry ? .70 : .68;
    marketArtBox(root,'door lintel',oak,[0,top,0],[width+.12,.059,.245]);
    // Undefined state belongs to decorative doorways. An explicit open state
    // leaves the opening clear for units, projectiles, and the open-door visual.
    if (blocksGridEdge(feature) || (view._district && feature.closed === undefined)) {
      var planks = marketLookMaterial(scene,'recessed-door-oak','#4a311e',.86,'wood');
      var iron = marketLookMaterial(scene,'door-strap-iron','#2a2826',.68);
      var plankWidth = (width-.026) / 6;
      for (var plank = 0; plank < 6; plank++) {
        var board = marketArtBox(root,'oak door plank',planks,
          [(plank-2.5)*plankWidth,top/2,0],[top-.05,plankWidth-.003,.074]);
        // Rotate the grain along the length of each plank.
        board.rotation.z = Math.PI / 2;
      }
      for (var face of [-1,1]) {
        for (var y of [.21,.51]) {
          marketArtBox(root,'iron strap hinge',iron,[-.05,y,face*.045],[width*.74,.032,.02]);
        }
      }
    }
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
    light.diffuse = BABYLON.Color3.FromHexString('#ff9f43');
    light.range = 4.2 * pitch;
    root.onDisposeObservable.addOnce(() => light.dispose());
  });
  marketLook(scene).lit = false;
}

function addChimneySmoke(root,x,y,z,seed,wind) {
  var scene = root.getScene(), look = marketLook(scene);
  if ((look.smokeCount || 0) >= 57) return;
  look.smokeCount = (look.smokeCount || 0) + 3;
  var material = look.materials.get('chimney-smoke');
  if (!material) {
    var texture = new BABYLON.DynamicTexture('soft smoke',32,scene,false);
    var ctx = texture.getContext();
    var gradient = ctx.createRadialGradient(16,16,0,16,16,16);
    gradient.addColorStop(0,'rgba(187,178,169,.85)');
    gradient.addColorStop(.45,'rgba(170,165,163,.36)');
    gradient.addColorStop(1,'rgba(160,156,154,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,32,32);
    texture.hasAlpha = true;
    texture.update();
    material = new BABYLON.StandardMaterial('chimney-smoke',scene);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.disableLighting = true;
    material.emissiveColor.set(.57,.55,.54);
    look.materials.set('chimney-smoke',material);
  }
  var [dr,dc] = MARKET_DIRECTIONS[wind?.direction] || [0,1];
  var strength = wind?.strength ?? .65;
  var phase = (seed >>> 0) / 4294967296;
  var puffs = Array.from({length:3},function () {
    var puff = BABYLON.MeshBuilder.CreatePlane('chimney smoke puff',{size:1},scene);
    puff.parent = root;
    puff.material = material;
    puff.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
    puff.isPickable = false;
    puff.visibility = 0;
    return puff;
  });
  var observer = scene.onBeforeRenderObservable.add(function () {
    if (!root.isEnabled()) return;
    var time = performance.now()/4700 + phase;
    var angle = root.rotation.y;
    puffs.forEach(function (puff,index) {
      var age = (time+index/3) % 1;
      var drift = age*age*strength*.68;
      puff.position.set(x+(dc*Math.cos(angle)-dr*Math.sin(angle))*drift+.025*Math.sin(age*7+phase),
        y+.80*age,z+(dc*Math.sin(angle)+dr*Math.cos(angle))*drift);
      puff.scaling.setAll(.13+age*.36);
      puff.visibility = Math.sin(age*Math.PI)*.34;
    });
  });
  root.onDisposeObservable.addOnce(function () {
    scene.onBeforeRenderObservable.remove(observer);
    look.smokeCount -= 3;
  });
}

function decorateTownClutter(view,grid,pitch) {
  var scene = view.scene;
  var oak = marketLookMaterial(scene,'clutter-oak','#795133',.88,'wood');
  var iron = marketLookMaterial(scene,'clutter-iron','#3a3733',.71);
  var used = new Set();
  var blocked = new Set((grid.market.roads || []).map(road => road.row+','+road.col));
  var floors = new Set((grid.market.floors || []).map(floor => floor.row+','+floor.col));
  for (var door of grid.market.features.filter(feature => feature.kind === 'door')) {
    var [dr,dc] = MARKET_DIRECTIONS[door.direction] || [0,0];
    blocked.add((door.row+dr)+','+(door.col+dc));
  }
  function cylinder(root,name,x,y,diameter,height,material) {
    var mesh = BABYLON.MeshBuilder.CreateCylinder(name,{diameter,height,tessellation:8},scene);
    mesh.parent = root;
    mesh.position.set(x,y,0);
    mesh.material = material;
    mesh.isPickable = false;
    return mesh;
  }
  for (var feature of grid.market.features) {
    if (used.size >= 28) break;
    var hash = (Math.imul(feature.row+1,73856093)^Math.imul(feature.col+1,19349663)) >>> 0;
    var stall = feature.kind === 'stall';
    if (!feature.hp || (!stall && (feature.kind !== 'wall' || !feature.buildingId || !feature.marked || hash%5))) continue;
    var dir = MARKET_DIRECTIONS[feature.direction] || MARKET_DIRECTIONS[hash%4];
    var row = feature.row+dir[0], col = feature.col+dir[1];
    var cell = row+','+col, tile = grid.getTile(row,col);
    if (!tile?.terrain.passable || stageFluid(tile.terrain.name.toLowerCase()) || tile.unit ||
        floors.has(cell) || used.has(cell) || blocked.has(cell)) continue;
    used.add(cell);
    var center = view.gridToWorld(row,col);
    center.x -= dir[1]*.34*pitch;
    center.z -= dir[0]*.34*pitch;
    var root = marketArtRoot(view,'clutter-'+feature.id,center,pitch,dir[1]?Math.PI/2:0);
    root.floorTile = tile;
    if (stall || hash%3 === 0) {
      marketArtBox(root,'supply crate',oak,[-.12,.085,0],[.19,.17,.16]);
      marketArtBox(root,'small crate',oak,[.092,.061,.025],[.15,.122,.13]);
    } else if (hash%3 === 1) {
      for (var x of [-.11,.10]) {
        cylinder(root,'oak barrel',x,.117,.173,.23,oak);
        cylinder(root,'iron barrel hoop',x,.052,.180,.016,iron);
        cylinder(root,'iron barrel hoop',x,.177,.180,.016,iron);
      }
    } else {
      for (var log of [[-.07,.039],[0,.039],[.07,.039],[-.035,.101],[.035,.101]]) {
        cylinder(root,'stacked firewood',log[0],log[1],.065,.26,oak).rotation.x = Math.PI/2;
      }
    }
  }
}
