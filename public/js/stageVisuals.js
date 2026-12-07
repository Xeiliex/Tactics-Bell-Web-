'use strict';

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

function addStageWater(scene, base, pitch, terrain, row, col, route) {
  var surface = BABYLON.MeshBuilder.CreateGround('water-surface', { width: pitch, height: pitch }, scene);
  surface.parent = base;
  surface.position.y = 0.004;
  surface.isPickable = false;
  var material = stageSurfaceMaterial(scene, 'stageWater', `
    precision highp float;
    varying vec2 local;
    uniform float pitch, mode, phase, time;
    uniform vec2 inlet, outlet, cell;
    float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453); }
    void main() {
      vec2 p = local / pitch, world = p + cell;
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
      float speed = mode < 1.5 ? .64 : .12;
      float ripple = sin(flow*29. - time*speed*29. + 1.6*sin(across*23. + flow*3.));
      ripple += .50 * cos(flow*44. - time*speed*44. - sin(across*37.)*2.);
      float light = smoothstep(.23,1.38,ripple);
      float glint = smoothstep(1.20,1.47,ripple) * (.3+.7*pow(abs(sin(across*54.+flow*5.)),5.));
      vec3 deep = mode > 1.5 ? vec3(.06,.23,.31) : vec3(.055,.26,.32);
      if (mode > .5 && mode < 1.5) deep = vec3(.09,.33,.36);
      gl_FragColor = vec4(deep + light*vec3(.06,.18,.23) + glint*vec3(.28,.42,.43),1.);
    }
  `, ['pitch', 'mode', 'phase', 'time', 'inlet', 'outlet', 'cell']);
  var mode = terrain === 'ice' ? 3 : route ? (terrain === 'shallow water' ? 1 : 0) : 2;
  material.setFloat('mode', mode);
  material.setFloat('pitch', pitch);
  material.setFloat('phase', route?.phase ?? 0);
  material.setVector2('inlet', new BABYLON.Vector2(...(route?.inlet || [0, -.5])));
  material.setVector2('outlet', new BABYLON.Vector2(...(route?.outlet || [0, .5])));
  material.setVector2('cell', new BABYLON.Vector2(col,row));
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
