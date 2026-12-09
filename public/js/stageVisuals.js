'use strict';

var keepGroundMaterials = new WeakMap();

function isKeepGroundMaterial(scene, material) {
  return Object.values(keepGroundMaterials.get(scene) || {}).includes(material);
}

function stageNormalTexture(scene, name, size, relief, strength) {
  var texture = new BABYLON.DynamicTexture(name, size, scene, true);
  var context = texture.getContext();
  var image = context.createImageData(size, size);
  function height(x, y) { return relief[((y + size) % size) * size + (x + size) % size]; }
  for (var y = 0; y < size; y++) {
    for (var x = 0; x < size; x++) {
      var dx = height(x - 1, y) - height(x + 1, y);
      var dy = height(x, y - 1) - height(x, y + 1);
      var inv = 1 / Math.hypot(dx, dy, 1);
      var i = (y * size + x) * 4;
      image.data.set([(1 + dx * inv) * 127.5, (1 + dy * inv) * 127.5,
        (1 + inv) * 127.5, 255], i);
    }
  }
  context.putImageData(image, 0, 0);
  texture.level = strength;
  texture.anisotropicFilteringLevel = 4;
  texture.update(false);
  return texture;
}

function applyKeepGround(mesh, terrain, row, col, pitch) {
  var stone = terrain === 'stone_floor' || terrain === 'stone floor';
  var bank = terrain === 'riverbank';
  var earth = bank || terrain === 'dirt_path' || terrain === 'dirt path';
  if (!stone && !earth && terrain !== 'grass' && terrain !== 'forest') return false;
  var scene = mesh.getScene();
  var materials = keepGroundMaterials.get(scene);
  if (!materials) { materials = {}; keepGroundMaterials.set(scene, materials); }
  var key = stone ? 'flagstone' : bank ? 'riverbank' : earth ? 'packed-earth' : 'meadow';
  if (!materials[key]) {
    var size = 256;
    var texture = new BABYLON.DynamicTexture('keep-' + key, size, scene, true);
    var ctx = texture.getContext();
    var pixels = ctx.createImageData(size, size);
    var relief = new Float32Array(size * size);
    function grain(x, y) {
      var seed = Math.imul(x + 17, 374761393) ^ Math.imul(y + 29, 668265263);
      return Math.imul(seed ^ (seed >>> 13), 1274126177) >>> 24;
    }
    function mottling(x, y, period) {
      var col = Math.floor(x / period), row = Math.floor(y / period);
      var wrap = size / period;
      var dx = x / period - col, dy = y / period - row;
      dx *= dx * (3 - 2 * dx);
      dy *= dy * (3 - 2 * dy);
      var nextCol = (col + 1) % wrap, nextRow = (row + 1) % wrap;
      var near = grain(col, row) * (1 - dx) + grain(nextCol, row) * dx;
      var far = grain(col, nextRow) * (1 - dx) + grain(nextCol, nextRow) * dx;
      return (near * (1 - dy) + far * dy) / 255 - .5;
    }
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var offset = (y * size + x) * 4;
        var fleck = (grain(x, y) / 255 - 0.5) * 18;
        var patch = mottling(x, y, 64) + mottling(x, y, 16) * 0.4;
        var tone, red, green, blue;
        if (stone) {
          var band = y >> 5;
          var shifted = (x + (band % 2) * 32) % size;
          var edge = Math.min(shifted % 64, 63 - shifted % 64, y % 32, 31 - y % 32);
          tone = edge < 3 ? 0.49 : edge < 5 ? 0.74 : 0.78 + grain(shifted >> 6, band) / 620;
          red = 173 + patch * 28;
          green = 163 + patch * 28;
          blue = 144 + patch * 24;
          relief[offset / 4] = Math.min(edge / 5, 1) * 2.2 + patch * .45 + fleck * .026;
        } else if (earth) {
          var grit = grain(x >> 1, y >> 1) / 255;
          tone = .94 + grit * .12;
          red = (bank ? 137 : 151) + patch * 38;
          green = (bank ? 112 : 110) + patch * 28;
          blue = (bank ? 78 : 72) + patch * 24;
          relief[offset / 4] = patch * 1.25 + grit * .30 + fleck * .04;
        } else {
          tone = 1;
          red = 79 + patch * 30;
          green = 106 + patch * 42;
          blue = 63 + patch * 18;
          relief[offset / 4] = patch * 1.1 + fleck * .035;
        }
        pixels.data[offset] = red * tone + fleck;
        pixels.data[offset + 1] = green * tone + fleck;
        pixels.data[offset + 2] = blue * tone + fleck;
        pixels.data[offset + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    texture.anisotropicFilteringLevel = 4;
    texture.update(false);
    var material = new BABYLON.StandardMaterial('keep-' + key, scene);
    material.diffuseTexture = texture;
    material.bumpTexture = stageNormalTexture(scene, 'keep-' + key + '-normal', size, relief, stone ? .7 : .42);
    if (stone) material.emissiveColor.set(.035, .031, .025);
    material.specularColor.set(stone ? 0.10 : 0.03, stone ? 0.10 : 0.03, stone ? 0.10 : 0.03);
    materials[key] = material;
  }
  var positions = mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind);
  var uv = [];
  for (var i = 0; i < positions.length; i += 3) {
    uv.push((col + positions[i] / pitch) / 2, (row + positions[i + 2] / pitch) / 2);
  }
  mesh.setVerticesData(BABYLON.VertexBuffer.UVKind, uv);
  mesh.receiveShadows = true;
  mesh.material = materials[key];
  return true;
}

function buildKeepGrass(scene, patches, pitch) {
  if (!patches.length) return null;
  var positions = [], colors = [], indices = [], normals = [];
  var tuftsPerTile = patches.length > 500 ? 6 : 12;
  patches.forEach(function (center, index) {
    for (var tuft = 0; tuft < tuftsPerTile; tuft++) {
      var seed = index * 131 + tuft * 17;
      var x = center.x + Math.sin(seed * 1.73) * pitch * .43;
      var z = center.z + Math.cos(seed * 2.53) * pitch * .43;
      for (var blade = 0; blade < 4; blade++) {
        var angle = seed + blade * 2.4;
        var sx = Math.cos(angle) * pitch * .014, sz = Math.sin(angle) * pitch * .014;
        var top = pitch * (.06 + .065 * Math.abs(Math.sin(angle * 1.82)));
        var i = positions.length / 3;
        positions.push(x - sx, center.y, z - sz, x + sx, center.y, z + sz,
          x + sz * 2.2, center.y + top, z - sx * 2.2);
        colors.push(.26,.38,.14,1, .33,.45,.18,1, .49,.61,.27,1);
        indices.push(i, i + 1, i + 2);
      }
    }
  });
  BABYLON.VertexData.ComputeNormals(positions, indices, normals);
  var data = new BABYLON.VertexData();
  Object.assign(data, { positions: positions, indices: indices, normals: normals, colors: colors });
  var mesh = new BABYLON.Mesh('keep-grass', scene);
  data.applyToMesh(mesh);
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  var material = new BABYLON.StandardMaterial('keep-grass-blades', scene);
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  material.emissiveColor.set(.065, .095, .032);
  material.specularColor.set(0,0,0);
  mesh.material = material;
  return mesh;
}

function addKeepBrazier(scene, point, pitch, slots, index) {
  var key = 'keep-brazier-' + index;
  var root = new BABYLON.TransformNode(key, scene);
  slots[key] = root;
  root.position.copyFrom(point);
  root.scaling.setAll(pitch);
  var stand = BABYLON.MeshBuilder.CreateCylinder(key + '-iron',
    { height: 0.37, diameterTop: 0.22, diameterBottom: 0.10, tessellation: 9 }, scene);
  stand.parent = root;
  stand.position.y = 0.18;
  stand.isPickable = false;
  stand.material = new BABYLON.StandardMaterial(key + '-iron', scene);
  stand.material.diffuseColor.set(.25, .19, .15);
  var flame = BABYLON.MeshBuilder.CreateSphere(key + '-flame', { diameter: 0.16, segments: 8 }, scene);
  flame.parent = root;
  flame.position.y = 0.40;
  flame.scaling.y = 1.45;
  flame.isPickable = false;
  flame.material = new BABYLON.StandardMaterial(key + '-ember', scene);
  flame.material.emissiveColor.set(1, .40, .11);
  var light = new BABYLON.PointLight(key + '-light',
    point.add(new BABYLON.Vector3(0, pitch * 0.49, 0)), scene);
  light.diffuse.set(1, .61, .29);
  light.intensity = 0.65;
  light.range = pitch * 2.75;
  root.onDisposeObservable.addOnce(function () { light.dispose(); });
}

function stageWaterRoute(path) {
  var routes = new Map();
  (path || []).forEach(function ([row, col], i) {
    var before = path[i - 1] || [row - 1, col];
    var after = path[i + 1] || [row + 1, col];
    routes.set(row + ',' + col, { inlet: [(before[1] - col) / 2, (before[0] - row) / 2],
      outlet: [(after[1] - col) / 2, (after[0] - row) / 2], phase: i });
  });
  return routes;
}

function stageFluid(terrain) {
  return ['water', 'shallow water', 'lake', 'ice'].includes(terrain.replaceAll('_', ' '));
}

function inferredWaterFlow(row, col, terrainAt) {
  function wet(r, c) { return ['water', 'shallow_water', 'ice'].includes(terrainAt(r, c)); }
  if (!wet(row, col)) return null;
  var inlet = wet(row - 1, col) ? [0, -.5] : wet(row, col - 1) ? [-.5, 0] : null;
  var outlet = wet(row + 1, col) ? [0, .5] : wet(row, col + 1) ? [.5, 0] : null;
  if (!inlet && !outlet) return null;
  if (!inlet) inlet = [-outlet[0], -outlet[1]];
  if (!outlet) outlet = [-inlet[0], -inlet[1]];
  return { inlet: inlet, outlet: outlet, phase: row + col };
}

function stageSurfaceMaterial(scene, name, fragment, uniforms) {
  BABYLON.Effect.ShadersStore.stageSurfaceVertexShader = `
    precision highp float;
    attribute vec3 position;
    uniform mat4 worldViewProjection;
    varying vec2 local;
    void main() { local = position.xz; gl_Position = worldViewProjection * vec4(position,1.); }
  `;
  BABYLON.Effect.ShadersStore[name + 'FragmentShader'] = fragment;
  return new BABYLON.ShaderMaterial(name, scene, { vertex: 'stageSurface', fragment: name },
    { attributes: ['position'], uniforms: ['worldViewProjection'].concat(uniforms) });
}

function addStageWater(scene, base, pitch, terrain, row, col, route, shoreline) {
  var surface = BABYLON.MeshBuilder.CreateGround('water-surface', { width: pitch, height: pitch }, scene);
  surface.parent = base;
  surface.position.y = 0.004;
  surface.isPickable = false;
  var material = stageSurfaceMaterial(scene, 'stageWater', `
    precision highp float;
    varying vec2 local;
    uniform float pitch, mode, phase, time;
    uniform vec2 inlet, outlet, cell;
    uniform vec4 shore;
    float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453); }
    void main() {
      vec2 p = local / pitch, world = p + cell;
      if (mode > 3.5) {
        float radius = length(p);
        if (radius > .495) discard;
        float ripple = .5 + .5*sin(radius*85. - time*7. + 1.3*sin(p.x*14. + time));
        gl_FragColor = vec4(mix(vec3(.06,.28,.30), vec3(.29,.62,.59), ripple*.45 + pow(ripple,7.)*.35),1.);
        return;
      }
      if (mode > 2.5) {
        vec2 f = fract(world * 4.5) - .5;
        float cracks = 1. - smoothstep(.006, .03, abs(f.x + pow(abs(f.y),1.3) - .25));
        gl_FragColor = vec4(mix(vec3(.31,.58,.69), vec3(.76,.93,.94), cracks*.55 + hash(floor(world*42.))*.17),1.);
        return;
      }
      float flow = phase + p.y;
      float across = p.x;
      if (mode < 1.5) {
        float best = 10.;
        for (int i = 0; i <= 12; i++) {
          float t = float(i) / 12.;
          vec2 center = (1.-t)*(1.-t)*inlet + t*t*outlet;
          vec2 tangent = normalize(t*outlet - (1.-t)*inlet);
          vec2 delta = p - center;
          float d = dot(delta,delta);
          if (d < best) { best = d; flow = phase+t+dot(delta,tangent); across = dot(delta,vec2(-tangent.y,tangent.x)); }
        }
      } else {
        flow = world.y + .37 * sin(world.x * 2.);
        across = world.x;
      }
      float speed = mode < 1.5 ? .23 : .09;
      float ripple = sin(flow*18. - time*speed*18. + 1.1*sin(across*15. + flow*3.));
      ripple += .36 * cos(flow*31. - time*speed*31. - sin(across*27.)*1.4);
      float light = smoothstep(.23,1.38,ripple);
      float glint = smoothstep(1.20,1.47,ripple) * (.3+.7*pow(abs(sin(across*54.+flow*5.)),5.));
      vec3 deep = mode > 1.5 ? vec3(.06,.23,.31) : vec3(.055,.26,.32);
      if (mode > .5 && mode < 1.5) deep = vec3(.09,.33,.36);
      vec4 edge = vec4(.5+p.x,.5-p.x,.5+p.y,.5-p.y);
      float foam = clamp(dot(1. - smoothstep(vec4(.008),vec4(.080),edge),shore),0.,1.);
      foam *= smoothstep(.10,.78,.5+.5*sin(world.x*43.+world.y*56.-time*2.7+ripple));
      vec3 color = deep + light*vec3(.05,.12,.14) + glint*vec3(.16,.24,.25);
      gl_FragColor = vec4(mix(color,vec3(.61,.77,.73),foam*.38),1.);
    }
  `, ['pitch', 'mode', 'phase', 'time', 'inlet', 'outlet', 'cell', 'shore']);
  var mode = terrain === 'fountain' ? 4 : terrain === 'ice' ? 3 : route ? (terrain === 'shallow water' ? 1 : 0) : 2;
  material.setFloat('mode', mode);
  material.setFloat('pitch', pitch);
  material.setFloat('phase', route?.phase ?? 0);
  material.setVector2('inlet', new BABYLON.Vector2(...(route?.inlet || [0, -.5])));
  material.setVector2('outlet', new BABYLON.Vector2(...(route?.outlet || [0, .5])));
  material.setVector2('cell', new BABYLON.Vector2(col,row));
  material.setVector4('shore', new BABYLON.Vector4(...(shoreline || [0,0,0,0])));
  material.onBindObservable.add(function () { material.setFloat('time', performance.now() / 1000); });
  surface.material = material;
  surface.onDisposeObservable.add(function () { material.dispose(); });
}

function roadSurfaceMaterial(scene, gravel) {
  var name = gravel ? 'stageGravel' : 'stageCobble';
  var material = stageSurfaceMaterial(scene, name, `
    precision highp float;
    varying vec2 local;
    float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453); }
    void main() {
      vec2 p = local * ${gravel ? '145.' : '31.'};
      p.x += mod(floor(p.y),2.)*.5;
      float tone = hash(floor(p));
      vec2 interior = abs(fract(p)-.5);
      float stone = 1.-smoothstep(.39,.49,max(interior.x,interior.y));
      vec3 color = mix(vec3(.27,.24,.20), vec3(.51,.46,.37)*(tone*.44+.68), stone);
      ${gravel ? 'color = vec3(.43,.37,.28) * (.65+tone*.52) + stone*.045;' : ''}
      gl_FragColor = vec4(color,1.);
    }
  `, []);
  return material;
}

function stageFlakeTexture(scene) {
  var texture = new BABYLON.DynamicTexture('snowflake', 32, scene, false);
  var context = texture.getContext();
  var gradient = context.createRadialGradient(16, 16, 1, 16, 16, 15);
  gradient.addColorStop(0, 'white');
  gradient.addColorStop(.45, 'rgba(255,255,255,.9)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 32, 32);
  texture.update();
  return texture;
}

function buildDioramaPlinth(scene, size, pitch) {
  var root = new BABYLON.TransformNode('diorama-plinth', scene);
  var span = size * pitch;
  var earth = marketLookMaterial(scene,'plinth-laminated-earth','#2a2622',.95,'strata');
  var walnut = marketLookMaterial(scene,'plinth-walnut','#382416',.82,'wood');
  var brass = marketLookMaterial(scene,'plinth-brass','#b89144',.55,'metal');
  brass.metallic = .55;
  earth.emissiveColor.set(.025,.021,.017);
  walnut.emissiveColor.set(.028,.017,.009);
  var skirt = marketArtBox(root,'earth strata',earth,[0,-.365,0],[span+.30,.45,span+.30]);
  var base = marketArtBox(root,'carved walnut base',walnut,[0,-.73,0],[span+.72,.28,span+.72]);
  for (var mesh of [skirt,base]) {
    var uvs = mesh.getVerticesData(BABYLON.VertexBuffer.UVKind);
    for (var i = 0; i < uvs.length; i += 2) uvs[i] *= span / 2.4;
    mesh.setVerticesData(BABYLON.VertexBuffer.UVKind,uvs);
  }
  var edge = span / 2 + .36;
  for (var side of [-1,1]) {
    marketArtBox(root,'walnut moulding',walnut,[side*edge,-.815,0],[.06,.052,span+.76]);
    marketArtBox(root,'walnut moulding',walnut,[0,-.815,side*edge],[span+.76,.052,.06]);
  }
  for (var x of [-1,1]) {
    for (var z of [-1,1]) {
      marketArtBox(root,'brass corner plate',brass,[x*(edge-.124),-.73,z*(edge+.006)],[.24,.16,.018]);
      marketArtBox(root,'brass plate return',brass,[x*(edge+.006),-.73,z*(edge-.124)],[.018,.16,.24]);
    }
  }
  return root;
}

function stageShoreMask(row, col, terrainAt) {
  return [[0,-1],[0,1],[-1,0],[1,0]].map(function ([dr,dc]) {
    var terrain = terrainAt(row+dr,col+dc);
    return terrain && !stageFluid(terrain) ? 1 : 0;
  });
}
