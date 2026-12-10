/* jshint esversion: 6 */
'use strict';

// ═══════════════════════════════════════
//  GAME SCENE — Babylon.js + Oimo.js
// ═══════════════════════════════════════

var TILE_STEP = 1.15;   // world-space units per grid cell
var KIT_TILE_MM = 50;
var KIT_FIGURE_MM = 32;
var KEEP_EAVES_MM = 128;
var CASTLE_TOWER_DECK_MM = 140;

// ─── Graphics quality setting ─────────────────────────────────────────────────
// High enables full scene effects. Low keeps the stage kit and uses simpler
// shadows and terrain materials.
// Initialised from the hardware-tier detection; can be overridden by the user
// via the title-screen toggle (stored in localStorage as 'tactics-bell-gfx').
var GRAPHICS_QUALITY = (function () {
  try {
    var stored = localStorage.getItem('tactics-bell-gfx');
    if (stored === 'low' || stored === 'high') return stored;
  } catch (e) {}
  return (typeof HARDWARE_TIER !== 'undefined' && HARDWARE_TIER === 'low') ? 'low' : 'high';
}());

// ─── Character model configuration ───────────────────────────────────────────
// Maps gender+class IDs to glTF filenames in public/models/character/ (high quality).
// Use OBJ models instead of GLTF for better compatibility and proper heads
var CHARACTER_MODEL_FILES = {
  male: {
    warrior: 'Male_Ranger.gltf',
    mage:    'Male_Peasant.gltf',
    archer:  'Male_Ranger.gltf',
    healer:  'Male_Peasant.gltf'
  },
  female: {
    warrior: 'Female_Ranger.gltf',
    mage:    'Female_Peasant.gltf',
    archer:  'Female_Ranger.gltf',
    healer:  'Female_Peasant.gltf'
  }
};

// Low-graphics fallback: procedural OBJ models (used when GRAPHICS_QUALITY='low').
// Any class not present keeps its procedural cylinder + sphere appearance.
var CHARACTER_MODEL_FILES_LOW = {
  warrior: 'character-warrior.obj',
  mage:    'character-mage.obj',
  archer:  'character-archer.obj',
  healer:  'character-healer.obj'
};

// Uniform scale applied to every loaded character model.
var CHARACTER_MODEL_SCALE = 1.0;

// ─── Weapon model configuration ──────────────────────────────────────────────
// Maps class IDs to a weapon shape category used to build procedural meshes.
var WEAPON_CLASS_MAP = {
  warrior: 'sword', knight: 'sword', paladin: 'sword',
  berserker: 'axe',  warlord: 'axe',
  mage: 'staff',    sorcerer: 'staff', sage: 'staff', archmage: 'staff',
  oracle: 'staff',  healer: 'staff',   cleric: 'staff', archbishop: 'staff',
  exorcist: 'wand', inquisitor: 'wand',
  archer: 'bow',    ranger: 'bow',     beastmaster: 'bow',
  assassin: 'dagger', shadow: 'dagger'
};

// PBR colours and surface properties per weapon category.
var WEAPON_PBR = {
  sword:  { r: 0.75, g: 0.75, b: 0.80, metallic: 0.70, roughness: 0.30 },
  axe:    { r: 0.40, g: 0.38, b: 0.42, metallic: 0.60, roughness: 0.40 },
  staff:  { r: 0.50, g: 0.30, b: 0.12, metallic: 0.10, roughness: 0.80 },
  bow:    { r: 0.58, g: 0.40, b: 0.14, metallic: 0.10, roughness: 0.75 },
  wand:   { r: 0.55, g: 0.22, b: 0.65, metallic: 0.20, roughness: 0.50 },
  dagger: { r: 0.30, g: 0.30, b: 0.35, metallic: 0.70, roughness: 0.35 }
};

// Weapon mesh offset from the unit's grid-world position.
var WEAPON_OFFSET_X = 0.26;  // right of the body
var WEAPON_OFFSET_Y = 0.40;  // mid-body height

// PBR material properties for character models.
// Albedo colour is applied per-unit from unit.meshColor() at load time.
var CHARACTER_PBR_METALLIC  = 0.35;
var CHARACTER_PBR_ROUGHNESS = 0.60;

// ─── Terrain model configuration ─────────────────────────────────────────────
// Maps game terrain names to OBJ filenames in public/models/terrain/.
// Any terrain not listed here (Lava, Crystal) keeps its procedural appearance.
var TERRAIN_MODEL_FILES = {
  Grass:    'terrain-grass.obj',
  Road:     'terrain-road.obj',
  'Cobblestone Road': 'terrain-road.obj'
};

// Uniform scale applied to every loaded terrain model.
// Adjust if the models appear too large or too small relative to the grid cells.
var TERRAIN_MODEL_SCALE = 1.0;

// ─── Shared PBR configuration ─────────────────────────────────────────────────
// Single source of truth for terrain PBR properties used by both the procedural
// box fallback path (renderGrid) and the OBJ model loader (_upgradeToModels).
var TERRAIN_PBR_PROPS = {
  Grass:    { metallic: 0.0,  roughness: 0.82 },
  Forest:   { metallic: 0.0,  roughness: 0.95 },
  Water:    { metallic: 0.0,  roughness: 0.06, alpha: 0.85 },
  Mountain: { metallic: 0.08, roughness: 0.92 },
  Road:     { metallic: 0.0,  roughness: 0.85 },
  Lava:         { metallic: 0.0,  roughness: 0.88,
                  emissiveR: 0.8,  emissiveG: 0.12, emissiveB: 0.0, emissiveIntensity: 2.0 },
  Crystal:      { metallic: 0.25, roughness: 0.05, alpha: 0.85,
                  emissiveR: 0.18, emissiveG: 0.06, emissiveB: 0.28, emissiveIntensity: 0.5 },
  'Broken Road': { metallic: 0.05, roughness: 0.92 },
  Ruins:         { metallic: 0.10, roughness: 0.96 },
  'Cobblestone Road': { metallic: 0.02, roughness: 0.75 },
  'Dirt Path':        { metallic: 0.0,  roughness: 0.90 }
};

// ─── Map prop configuration ───────────────────────────────────────────────────
// Maps terrain names to arrays of glTF filenames served from public/models/props/.
// Props are placed decoratively at tile edges — not centre — so they never block
// unit movement.  Each terrain entry lists candidate files; one is chosen at
// random (deterministically seeded by tile position).
var PROP_MODELS = {
  Grass:        ['Prop_WoodenFence_Single.gltf', 'Prop_Vine1.gltf'],
  Forest:       ['Prop_Vine1.gltf', 'Prop_Vine2.gltf', 'Prop_Support.gltf'],
  Mountain:     ['Prop_Brick1.gltf', 'Prop_Brick2.gltf', 'Prop_Brick3.gltf', 'Prop_Brick4.gltf'],
  Road:         ['Prop_Crate.gltf',  'Prop_Wagon.gltf',  'Prop_WoodenFence_Single.gltf'],
  Water:        ['Prop_ExteriorBorder_Straight1.gltf', 'Prop_ExteriorBorder_Corner.gltf'],
  Ruins:        ['Wall_UnevenBrick_Straight.gltf', 'Prop_Brick1.gltf', 'Prop_Vine1.gltf'],
  'Broken Road':['Prop_Brick1.gltf', 'Prop_Brick3.gltf', 'Prop_Brick4.gltf']
};

// Probability (0–1) that a given tile spawns a prop.  Kept low to avoid
// visual clutter while still adding flavour.
var PROP_SPAWN_PROB = {
  Grass:         0.15,
  Forest:        0.25,
  Mountain:      0.20,
  Road:          0.18,
  Water:         0.12,
  Ruins:         0.28,
  'Broken Road': 0.22
};

// Uniform scale applied to every loaded prop model.
var PROP_MODEL_SCALE = 1.0;

// PBR material properties applied to each prop model (overrides glTF defaults).
var PROP_PBR_PROPS = {
  metallic:    0.05,
  roughness:   0.85
};

// Noise procedural texture settings for terrain micro-surface variation.
var TERRAIN_NOISE_SIZE       = 128;
var TERRAIN_NOISE_OCTAVES    = 4;
var TERRAIN_NOISE_PERSISTENCE = 0.6;
var TERRAIN_NOISE_AMBIENT    = 0.12;

function GameScene() {
  this.engine    = null;
  this.scene     = null;
  this.camera    = null;
  this._tileMeshes    = [];   // flat list
  this._tileMat       = {};   // key → BABYLON.PBRMaterial
  this._unitNodes     = {};   // unitId → { body, head, glow }
  this._weaponNodes   = {};   // unitId → weapon mesh
  this._hlMeshes      = [];   // highlight overlays
  this._propMeshes    = [];   // environmental prop clones (cleared on new grid)
  this._gridSize      = GRID_SIZE;
  this._frameCount    = 0;    // debug frame counter
  this._fpsEl         = null; // #debug-fps-rate DOM element
  this._frameEl       = null; // #debug-fps-frame DOM element
  this._shadowGenerator = null; // ShadowGenerator for directional light
  this._fxaaPostProcess = null; // FXAA anti-aliasing post-process
  this._glowLayer       = null; // GlowLayer for bloom effects
  // Weather
  this._weatherPs     = null;  // active weather BABYLON.ParticleSystem
  this._weatherTickFn = null;  // gameLoop callback for animated weather effects
  this._fogActive     = false; // whether Babylon scene fog is currently applied
  this._weatherTime   = 0;    // accumulated time (seconds) for weather animation
  // Character composer
  this._composer      = null;  // CharacterModelComposer instance
}

// ─── Init ────────────────────────────────────────────────────────────────────

function updateStageSky(scene, dusk) {
  var sky = scene.getMaterialByName('stage-sky');
  var horizon = scene.fogMode === BABYLON.Scene.FOGMODE_NONE
    ? BABYLON.Color3.FromHexString(dusk ? '#5c4d52' : '#8ea1b0') : scene.fogColor;
  if (sky) {
    sky.setColor3('horizonColor', horizon);
    sky.setColor3('zenithColor', BABYLON.Color3.FromHexString(dusk ? '#1d2738' : '#3b5570'));
  }
  scene.clearColor = new BABYLON.Color4(horizon.r, horizon.g, horizon.b, 1);
}

function configureStageImageProcessing(scene) {
  var processing = scene.imageProcessingConfiguration;
  processing.toneMappingEnabled = true;
  processing.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
  processing.contrast = 1.18;
  processing.exposure = 1.06;
}

function createStageSky(scene) {
  var sky = BABYLON.MeshBuilder.CreateSphere('stage-sky', { diameter: 140, segments: 24 }, scene);
  sky.infiniteDistance = true;
  sky.isPickable = false;
  sky.alwaysSelectAsActiveMesh = true;
  // The dome renders behind the board even when the camera is zoomed out.
  sky.material = new BABYLON.ShaderMaterial('stage-sky', scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = worldViewProjection * vec4(position, 1.0);
        gl_Position.z = gl_Position.w * 0.99999;
      }`,
    fragmentSource: `
      precision highp float;
      varying vec3 direction;
      uniform vec3 horizonColor;
      uniform vec3 zenithColor;
      void main() {
        float altitude = normalize(direction).y;
        float height = smoothstep(0.0, 0.82, altitude)
          + 0.55 * smoothstep(0.0, 1.0, -altitude);
        gl_FragColor = vec4(mix(horizonColor, zenithColor, height), 1.0);
      }`
  }, {
    attributes: ['position'],
    uniforms: ['worldViewProjection', 'horizonColor', 'zenithColor']
  });
  sky.material.backFaceCulling = false;
  sky.material.disableDepthWrite = true;
  updateStageSky(scene, false);
}

GameScene.prototype.init = function (canvasId, options = {}) {
  var canvas = document.getElementById(canvasId);
  this._district = !!options.district;
  this._isBackdrop = !!options.backdrop;
  this._detailedEffects = GRAPHICS_QUALITY === 'high' && !options.district;
  
  // Check for WebGL support
  try {
    this.engine = new BABYLON.Engine(canvas, true, { antialias: true }, true);
  } catch (error) {
    console.error('WebGL not supported on this device');
    // Show error message to user
    var errorMsg = document.createElement('div');
    errorMsg.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);color:#e8dcc8;font-family:sans-serif;text-align:center;background:#0e0c08;padding:20px;border-radius:5px;';
    errorMsg.innerHTML = '<h2>WebGL Required</h2><p>This game requires WebGL support, which is not available on your device or browser.</p><p>Please try a different browser or device.</p>';
    canvas.parentNode.appendChild(errorMsg);
    return; // Don't initialize Babylon.js
  }
  
  this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, this._district ? 1.25 : 2));
  this.scene  = new BABYLON.Scene(this.engine);
  configureStageImageProcessing(this.scene);

  createStageSky(this.scene);

  // Initialize character model composer
  if (typeof CharacterModelComposer !== 'undefined') {
    this._composer = new CharacterModelComposer(this.scene);
    console.log('🎨 [SCENE] CharacterModelComposer initialized');
  }

  // Physics plugin (Oimo.js) — used for death ragdolls
  try {
    var gravityVector = new BABYLON.Vector3(0, -9.81, 0);
    var physicsPlugin = new BABYLON.OimoJSPlugin();
    this.scene.enablePhysics(gravityVector, physicsPlugin);
  } catch (e) {
    console.warn('Oimo physics not available:', e.message);
  }

  // Camera
  var sz = this._gridSize;
  this.camera = new BABYLON.ArcRotateCamera(
    'cam', -Math.PI / 2, Math.PI / 3.5, sz * 1.35,
    BABYLON.Vector3.Zero(), this.scene
  );
  this.camera.lowerBetaLimit  = 0.25;
  this.camera.upperBetaLimit  = Math.PI / 2.1;
  this.camera.lowerRadiusLimit = 6;
  this.camera.upperRadiusLimit = sz * 2.5;
  if (!options.backdrop) this.camera.attachControl(canvas, true);
  this.cameraRig = new BattleCameraRig(this, this.camera);

  // Lights
  var dirLight = new BABYLON.DirectionalLight('dir', new BABYLON.Vector3(-1, -2, -1), this.scene);
  dirLight.intensity  = 1.1;
  dirLight.diffuse    = new BABYLON.Color3(1, 0.95, 0.8);
  dirLight.specular   = new BABYLON.Color3(0.5, 0.5, 0.4);
  dirLight.position   = new BABYLON.Vector3(10, 20, 10);

  var hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), this.scene);
  hemi.intensity    = 0.66;
  hemi.diffuse      = new BABYLON.Color3(0.72, 0.78, 0.95);
  hemi.groundColor  = new BABYLON.Color3(0.15, 0.08, 0.2);
  hemi.specular     = BABYLON.Color3.Black();

  this._shadowGenerator = new BABYLON.ShadowGenerator(this._detailedEffects ? 1024 : 512, dirLight);

  // Use high-quality Contact Hardening Shadows (PCSS) on high-end hardware for
  // softer shadows. Use PCF under the Low graphics preset.
  if (this._detailedEffects) {
    this._shadowGenerator.useContactHardeningShadow = true;
    this._shadowGenerator.contactHardeningLightSizeUVRatio = 0.07; // Softness
    this._shadowGenerator.setDarkness(0.4); // Less intense shadows
  } else {
    this._shadowGenerator.usePercentageCloserFiltering = true;
  }

  this._shadowGenerator.bias = 0.005;

  if (this._detailedEffects) {
    this._glowLayer = new BABYLON.GlowLayer('glow', this.scene, {
      mainTextureFixedSize: 512,
      blurKernelSize: 64
    });
    this._glowLayer.intensity = 0.6;
  }

  // Render loop
  var self = this;
  this._frameCount = 0;
  this._fpsEl      = document.getElementById('debug-fps-rate');
  this._frameEl    = document.getElementById('debug-fps-frame');
  var lastFrame = 0;
  this.engine.runRenderLoop(function () {
    var now = performance.now();
    if (!canvas.clientWidth || !canvas.clientHeight || now < (self._hitStopUntil || 0) ||
        (self._isBackdrop && now-lastFrame < 30)) return;
    lastFrame = now;
    self._animateTownWind();
    if (self.cameraRig.size) self.cameraRig.update(self.engine.getDeltaTime());
    self.scene.render();
    self._frameCount++;
    if (self._fpsEl)   { self._fpsEl.textContent   = 'FPS: '   + self.engine.getFps().toFixed(1); }
    if (self._frameEl) { self._frameEl.textContent = 'Frame: ' + self._frameCount; }
  });
  this._battleCanvasResize = new ResizeObserver(function () {
    if (!self.engine || !canvas.clientWidth || !canvas.clientHeight) return;
    self.engine.resize();
    self.cameraRig.refitAfterResize();
  });
  this._battleCanvasResize.observe(canvas);
};

// ─── World ↔ grid helpers ────────────────────────────────────────────────────

GameScene.prototype.gridToWorld = function (row, col) {
  var groundSize = this._terrainGrid?.market?.groundSize || this._gridSize;
  var offset = ((groundSize - 1) * TILE_STEP) / 2;
  var tile = Number.isInteger(row) && Number.isInteger(col) ? this._terrainGrid?.getTile(row, col) : null;
  var height = tile?.surfaceHeightMm ?? (tile?.roofBuildingId ? tile.z * 40 : 0);
  if (height) {
    return new BABYLON.Vector3(tile.x * TILE_STEP - offset, height * TILE_STEP / KIT_TILE_MM,
      tile.y * TILE_STEP - offset);
  }
  return new BABYLON.Vector3(col * TILE_STEP - offset, 0, row * TILE_STEP - offset);
};

GameScene.prototype.floorVisible = function (tile) {
  return this.floorCeiling == null || (tile?.z ?? 0) <= this.floorCeiling;
};

GameScene.prototype.setupFloorView = function (grid) {
  this.floorCeiling = null;
  this.battleRoofsVisible = true;
  const select = document.getElementById('battle-floor-view');
  if (!select) return;
  const levels = [...new Set(grid.tiles.flat().filter(tile => tile.terrain !== TERRAIN.VOID).map(tile => tile.z))].sort((a,b) => a - b);
  select.replaceChildren(new Option('All floors',''));
  for (const level of levels.slice(0,-1)) {
    const label = level === 0 ? (levels[0] < 0 ? 'Ground and below' : 'Ground floor only') : 'Through level ' + level;
    select.add(new Option(label,String(level)));
  }
  select.hidden = levels.length < 2;
  select.onchange = () => this.setFloorView(select.value === '' ? null : Number(select.value));
};

GameScene.prototype.setFloorView = function (ceiling) {
  this.floorCeiling = ceiling;
  const select = document.getElementById('battle-floor-view');
  if (select) select.value = ceiling == null ? '' : String(ceiling);
  for (const row of this._terrainGrid.tiles) {
    for (const tile of row) {
      if (tile.mesh) tile.mesh.setEnabled(this.floorVisible(tile));
    }
  }
  for (const [key,node] of Object.entries(this._marketNodes || {})) {
    if (node.floorTile || key.startsWith('roof-')) this.refreshMarketFloor(key,node);
  }
  for (const [id,node] of Object.entries(this._unitNodes)) this.refreshUnitFloor(id,node);
  for (const highlight of this._hlMeshes) {
    const {row,col} = highlight.metadata || {};
    if (Number.isInteger(row) && Number.isInteger(col)) {
      highlight.setEnabled(this.floorVisible(this._terrainGrid.getTile(row,col)));
    }
  }
};

GameScene.prototype.refreshMarketFloor = function (key,node) {
  const roof = key.startsWith('roof-');
  const cover = roof && !key.startsWith('roof-deck-');
  const underCeiling = !cover || this.floorCeiling == null || (node.floorTile?.z ?? 0) + 1 <= this.floorCeiling;
  node.setEnabled((!roof || this.battleRoofsVisible !== false) && underCeiling && this.floorVisible(node.floorTile));
};

GameScene.prototype.refreshUnitFloor = function (id,node) {
  const visible = this.floorVisible(node.tile);
  const figure = node.model ? [node.model] : [node.body,node.head,this._weaponNodes[id]];
  for (const mesh of [node.glow,node.contactShadow,...figure]) {
    if (mesh) mesh.setEnabled(visible);
  }
};

GameScene.prototype.playSpeech = function (lines) {
  this._stopSpeech?.();
  if (!this.scene || !lines.length) return;
  var view = this;
  var scene = this.scene;
  var canvas = this.engine.getRenderingCanvas();
  var bubble = document.createElement('div');
  bubble.className = 'character-speech';
  bubble.hidden = true;
  bubble.setAttribute('role', 'status');
  var speaker = document.createElement('strong');
  var text = document.createElement('span');
  bubble.append(speaker, text);
  canvas.parentElement.append(bubble);
  var index = 0, timer;
  var observer = scene.onAfterRenderObservable.add(function () {
    if (!timer) return;
    var node = view._unitNodes[lines[index].unit.id];
    if (!node) { bubble.hidden = true; return; }
    var head = node.glow.position.clone();
    head.y += 1.02;
    var width = view.engine.getRenderWidth();
    var height = view.engine.getRenderHeight();
    var point = BABYLON.Vector3.Project(head, BABYLON.Matrix.Identity(), scene.getTransformMatrix(),
      view.camera.viewport.toGlobal(width, height));
    bubble.hidden = point.z < 0 || point.z > 1 || point.x < 0 || point.x > width ||
      point.y < 0 || point.y > height;
    if (bubble.hidden) return;
    var left = canvas.offsetLeft + point.x / width * canvas.clientWidth;
    var top = canvas.offsetTop + point.y / height * canvas.clientHeight;
    var half = bubble.offsetWidth / 2 + 8;
    bubble.style.left = Math.min(canvas.clientWidth - half, Math.max(half, left)) + 'px';
    bubble.style.top = top + 'px';
  });
  var stop = this._stopSpeech = function () {
    clearTimeout(timer);
    scene.onAfterRenderObservable.remove(observer);
    bubble.remove();
    view._stopSpeech = null;
  };
  function nextLine() {
    if (index >= lines.length) { view._stopSpeech(); return; }
    var line = lines[index];
    speaker.textContent = line.unit.name;
    text.textContent = line.text;
    timer = setTimeout(function () { index++; nextLine(); }, Math.max(3600, line.text.length * 48));
  }
  scene.executeWhenReady(function () { if (view._stopSpeech === stop) nextLine(); });
};

// Use the same tree silhouette in authoring and battle, independent of OBJ loading.
function buildStageTrees(scene, center, pitch) {
  var bark = scene.getMaterialByName('stage-tree-bark');
  if (!bark) {
    bark = new BABYLON.StandardMaterial('stage-tree-bark', scene);
    bark.diffuseColor = BABYLON.Color3.FromHexString('#624b37');
    bark.diffuseTexture = roomWoodTexture(scene, 'living trunk');
  }
  var foliage = ['#26422c', '#375332', '#49613a'].map(function (color, index) {
    var name = 'stage-tree-leaves-' + index;
    var leaves = scene.getMaterialByName(name);
    if (leaves) return leaves;
    leaves = new BABYLON.StandardMaterial(name, scene);
    leaves.diffuseColor = BABYLON.Color3.FromHexString(color);
    leaves.specularColor.set(0.02, 0.02, 0.02);
    leaves.emissiveColor.set(0.035, 0.065, 0.025);
    return leaves;
  });
  var phase = Math.sin(37 * center.x + 17 * center.z);
  var height = pitch * (1.06 + phase * 0.18);
  var x = center.x + phase * pitch * 0.15;
  var z = center.z - phase * pitch * 0.11;
  var parts = [];
  function branch(start, end, radius) {
    var stem = BABYLON.MeshBuilder.CreateTube('tree-branch', {
      path: [start, end], radiusFunction: function (i) { return radius * (i ? .36 : 1); }, tessellation: 6
    }, scene);
    stem.material = bark;
    parts.push(stem);
  }
  branch(new BABYLON.Vector3(x,0,z), new BABYLON.Vector3(x + phase * .08, height * .88,z), height * .067);
  for (var i = 0; i < 5; i++) {
    var angle = i * 2.4 + phase;
    var spread = height * (0.16 + (i % 3) * .035);
    var tip = new BABYLON.Vector3(x + Math.cos(angle) * spread, height * (.61 + i * .068),
      z + Math.sin(angle) * spread);
    branch(new BABYLON.Vector3(x,tip.y - height * .24,z), tip, height * .027);
    var canopy = BABYLON.MeshBuilder.CreateIcoSphere('tree-canopy',
      { radius: height * (.22 - i*.011), subdivisions: 2, flat: false }, scene);
    canopy.position.copyFrom(tip);
    canopy.scaling.set(1.11 + .14 * Math.cos(angle), 1.23 + .24 * Math.sin(angle), .92 - .10 * Math.sin(angle));
    canopy.rotation.y = angle;
    var shade = (i + (phase > 0 ? 1 : 0)) % 2;
    canopy.material = foliage[i < 2 ? shade : shade + 1];
    canopy.metadata = { windCanopy: true };
    parts.push(canopy);
  }
  parts.forEach(function (mesh) { mesh.isPickable = false; mesh.receiveShadows = true; });
  return parts;
}

// Shared silhouettes for the editor and battle. The base remains the pickable
// tile so selecting a rock or a ripple still resolves to its grid square.
function addStageRelief(scene, base, pitch, terrain, row, col, isRidge, flow, shoreline) {
  if (stageFluid(terrain)) {
    addStageWater(scene, base, pitch, terrain.replaceAll('_', ' '), row, col, flow, shoreline);
    return;
  }
  if (terrain !== 'mountain') return;
  var material = scene.getMaterialByName('ridge-surface');
  if (!material) {
    material = new BABYLON.StandardMaterial('ridge-surface', scene);
    material.diffuseColor.set(1, 1, 1);
    material.specularColor.set(0.04, 0.04, 0.04);
    var stone = castleStoneMaterialTextures(scene);
    material.diffuseTexture = stone.diffuse;
    material.bumpTexture = stone.normal;
  }
  var resolution = 6;
  var positions = [], indices = [], colors = [], normals = [], uvs = [];
  for (var z = 0; z <= resolution; z++) {
    for (var x = 0; x <= resolution; x++) {
      var gx = x / resolution - 0.5;
      var gz = z / resolution - 0.5;
      var height = ridgeHeight(row + gz, col + gx, isRidge);
      positions.push(gx * pitch, height * pitch + 0.004, gz * pitch);
      uvs.push(col + gx, row + gz);
      var blend = Math.min(1, height / 0.62);
      var grain = 0.025 * Math.sin((row + gz) * 19 + (col + gx) * 29);
      colors.push(0.35 + 0.21 * blend + grain, 0.49 + 0.06 * blend + grain,
        0.27 + 0.25 * blend + grain, 1);
      if (x < resolution && z < resolution) {
        var i = z * (resolution + 1) + x;
        indices.push(i, i + 1, i + resolution + 1,
          i + 1, i + resolution + 2, i + resolution + 1);
      }
    }
  }
  BABYLON.VertexData.ComputeNormals(positions, indices, normals);
  var surface = new BABYLON.Mesh('ridge-surface', scene);
  var data = new BABYLON.VertexData();
  Object.assign(data, { positions: positions, indices: indices, normals: normals, colors: colors, uvs: uvs });
  data.applyToMesh(surface);
  surface.parent = base;
  surface.material = material;
  surface.receiveShadows = true;
  surface.isPickable = false;
}

GameScene.prototype.renderGrid = function (grid) {
  var royalKeep = grid.market?.buildings?.some(house => house.style === 'royal-keep');
  var sun = this.scene.getLightByName('dir');
  var sky = this.scene.getLightByName('hemi');
  sun.intensity = royalKeep ? 0.85 : 1.1;
  sky.intensity = royalKeep ? 0.38 : 0.5;
  this._gridSize = grid.size;
  this._terrainGrid = grid;
  this.setupFloorView(grid);
  this._stageWaterFlow = stageWaterRoute(grid.market?.riverPath);
  this._townWind = grid.market && grid.market.wind;
  this._dioramaPlinth?.dispose();
  this._keepGrass?.dispose(false, true);
  this._keepGrass = null;
  if (this._debrisGround) { this._debrisGround.dispose(); this._debrisGround = null; }
  if (this._marketNodes) {
    Object.values(this._marketNodes).forEach(disposeMarketNode);
  }

  // Dispose old tiles
  this._tileMeshes.forEach(function (m) { m.dispose(); });
  this._tileMeshes = [];
  Object.values(this._tileMat).forEach(function (material) { material.dispose(false, true); });
  this._tileMat    = {};

  // Dispose old environmental props
  this._propMeshes.forEach(function (m) { if (m) m.dispose(); });
  this._propMeshes = [];

  var self = this;
  var meadow = [];
  var terrainAt = (r,c) => grid.getTile(r,c)?.terrain.name.toLowerCase().replaceAll(' ', '_');

  for (var r = 0; r < grid.size; r++) {
    for (var c = 0; c < grid.size; c++) {
      var tile    = grid.tiles[r][c];
      var terrain = tile.terrain;
      if (terrain === TERRAIN.VOID) continue;
      var pos     = this.gridToWorld(r, c);

      var tileH  = terrain !== TERRAIN.ICE && stageFluid(terrain.name.toLowerCase()) ? 0.085 : 0.14;

      var box = BABYLON.MeshBuilder.CreateBox('tile_' + r + '_' + c, {
        width: TILE_STEP, height: tileH, depth: TILE_STEP
      }, this.scene);
      box.position = new BABYLON.Vector3(pos.x,
        pos.y > 0 ? pos.y - tileH / 2 : tileH / 2 - 0.15, pos.z);

      // Reuse PBR material per terrain type
      var matKey = terrain.name;
      var terrainName = terrain.name.toLowerCase();
      var inSquare = bellmarchMarketTile(grid.market?.marketSquare,r,c);
      var textured = inSquare && applyMarketPaving(box,terrainName,r,c,TILE_STEP) ||
        (royalKeep || grid.market || terrain === TERRAIN.DIRT_PATH || terrain === TERRAIN.RIVERBANK) &&
          applyKeepGround(box,terrainName,r,c,TILE_STEP);
      if (!textured && !this._tileMat[matKey]) {
        var mat  = new BABYLON.PBRMaterial('mat_' + matKey, this.scene);
        var pbr  = TERRAIN_PBR_PROPS[matKey] || { metallic: 0.0, roughness: 0.82 };
        mat.albedoColor = new BABYLON.Color3(terrain.r, terrain.g, terrain.b);
        mat.metallic    = pbr.metallic;
        mat.roughness   = pbr.roughness;
        if (pbr.alpha     !== undefined) { mat.alpha = pbr.alpha; }
        if (pbr.emissiveR !== undefined) {
          mat.emissiveColor     = new BABYLON.Color3(pbr.emissiveR, pbr.emissiveG, pbr.emissiveB);
          mat.emissiveIntensity = pbr.emissiveIntensity;
        }

        // Subtle surface micro-detail via procedural noise (ambient/AO variation)
        if (this._detailedEffects) {
          var noiseTex = new BABYLON.NoiseProceduralTexture('noise_' + matKey, TERRAIN_NOISE_SIZE, this.scene);
          noiseTex.octaves              = TERRAIN_NOISE_OCTAVES;
          noiseTex.persistence          = TERRAIN_NOISE_PERSISTENCE;
          noiseTex.animationSpeedFactor = 0;
          mat.ambientTexture         = noiseTex;
          mat.ambientTextureStrength = TERRAIN_NOISE_AMBIENT;
        }

        this._tileMat[matKey] = mat;
      }
      if (!textured) box.material = this._tileMat[matKey];
      box.metadata    = { row: r, col: c };
      box.isPickable  = true;
      box.receiveShadows = true;

      tile.mesh = box;
      this._tileMeshes.push(box);
      var surface = new BABYLON.TransformNode('terrain-surface', this.scene);
      surface.parent = box;
      surface.position.y = tileH / 2;
      addStageRelief(this.scene, surface, TILE_STEP, terrain.name.toLowerCase(), r, c,
        function (rr, cc) { var t = grid.getTile(rr, cc); return t && t.terrain === TERRAIN.MOUNTAIN; },
        this._stageWaterFlow.get(r + ',' + c) || inferredWaterFlow(r,c,terrainAt),
        stageFluid(terrainName) ? stageShoreMask(r,c,terrainAt) : undefined);
      if (terrain === TERRAIN.FOREST) {
        this._propMeshes.push.apply(this._propMeshes, buildStageTrees(this.scene, pos, TILE_STEP));
      }
      if (terrain === TERRAIN.GRASS && (grid.market || royalKeep)) meadow.push(pos);
    }
  }
  this._keepGrass = buildKeepGrass(this.scene, meadow, TILE_STEP);

  this.cameraRig.setBoard(grid.size, TILE_STEP, !!grid.market, royalKeep);
  var roofsControl = document.getElementById('btn-town-roofs');
  if (roofsControl) roofsControl.hidden = !(grid.market && ((grid.market.buildings || []).some(function (house) {
    return !house.roofCollapsed && !house.roofCells;
  }) || (grid.market.floors || []).some(function (floor) {
    return floor.roof !== false && !floor.roofCollapsed;
  })));

  // Asynchronously replace fallback boxes with terrain models when files exist
  if (grid.market) {
    if (this.scene.getPhysicsEngine()) {
      this._debrisGround = BABYLON.MeshBuilder.CreateBox('debris-ground', {
        width: grid.size * TILE_STEP, depth: grid.size * TILE_STEP, height: 0.2
      }, this.scene);
      this._debrisGround.position.y = -0.105;
      this._debrisGround.isVisible = this._debrisGround.isPickable = false;
      this._debrisGround.physicsImpostor = new BABYLON.PhysicsImpostor(this._debrisGround,
        BABYLON.PhysicsImpostor.BoxImpostor, { mass: 0, friction: 0.8 }, this.scene);
    }
    this._marketNodes = {};
    var half = grid.size * TILE_STEP / 2;
    var lines = [];
    for (var edge = 0; edge <= grid.size; edge++) {
      var offset = edge * TILE_STEP - half;
      lines.push([new BABYLON.Vector3(offset, 0.018, -half), new BABYLON.Vector3(offset, 0.018, half)]);
      lines.push([new BABYLON.Vector3(-half, 0.018, offset), new BABYLON.Vector3(half, 0.018, offset)]);
    }
    if (!grid.market.areas) {
      var gridLines = BABYLON.MeshBuilder.CreateLineSystem('market-grid', { lines: lines }, this.scene);
      gridLines.color = BABYLON.Color3.FromHexString('#1c2420');
      gridLines.alpha = 0.14;
      gridLines.isPickable = false;
      this._tileMeshes.push(gridLines);
    }
    this.renderKitSurfaces(grid);
    decorateTownClutter(this,grid,TILE_STEP);
    if (roofsControl) {
      roofsControl.textContent = 'Hide roofs';
      roofsControl.onclick = function () {
        self.cameraRig.endAction();
        self.battleRoofsVisible = !self.battleRoofsVisible;
        Object.keys(self._marketNodes).filter(function (key) { return key.startsWith('roof-'); })
          .forEach(function (key) { self.refreshMarketFloor(key,self._marketNodes[key]); });
        roofsControl.textContent = self.battleRoofsVisible ? 'Hide roofs' : 'Show roofs';
      };
    }
  } else {
    this._marketNodes = null;
  }
  this._dioramaPlinth = buildDioramaPlinth(this.scene,grid.size,TILE_STEP);
};

GameScene.prototype.whenTownReady = async function () {
  var scene = this.scene;
  var cache = marketAssetCaches.get(scene);
  if (cache) await Promise.all([...cache.models.values()].map(model => model.pending));
  if (scene && !scene.isDisposed) {
    await Promise.race([scene.whenReadyAsync(),new Promise(resolve => scene.onDisposeObservable.addOnce(resolve))]);
  }
};

GameScene.prototype.renderKitSurfaces = function (grid) {
  var self = this, pitch = this._kitPitch || TILE_STEP;
    if (grid.market.marketSquare) renderMarketSquare(this,grid.market.marketSquare,pitch);
    (grid.market.estate?.towers || []).forEach(function ([row,col,height],index) {
      var key = 'estate-spire-' + index;
      var root = new BABYLON.TransformNode(key,self.scene);
      self._marketNodes[key] = root;
      root.position.copyFrom(self.gridToWorld(row,col));
      root.scaling.setAll(pitch);
      var roof = BABYLON.MeshBuilder.CreateCylinder(key + '-roof',
        {diameterTop:0,diameterBottom:.96,height:height - 2.95,tessellation:8},self.scene);
      roof.parent = root;
      roof.position.y = (height + 2.95) / 2;
      roof.isPickable = false;
      roof.material = new BABYLON.StandardMaterial(key + '-copper',self.scene);
      roof.material.diffuseColor.set(.16,.39,.37);
      roof.material.specularColor.set(.3,.5,.43);
      if (grid.market.estate.bell?.[0] === row && grid.market.estate.bell?.[1] === col) {
        var bell = BABYLON.MeshBuilder.CreateCylinder(key + '-bell',
          {diameterTop:.19,diameterBottom:.32,height:.29,tessellation:16},self.scene);
        bell.position.set(0,3.16,.42);
        bell.parent = root;
        bell.isPickable = false;
        bell.material = new BABYLON.StandardMaterial(key + '-bronze',self.scene);
        bell.material.diffuseColor.set(.72,.49,.18);
        bell.material.emissiveColor.set(.15,.069,.015);
      }
    });
    (grid.market.furnishings || []).forEach(function (placement, index) {
      var center = self.gridToWorld(placement.row, placement.col);
      var scale = pitch / KIT_TILE_MM;
      center.x += (placement.xMm || 0) * scale;
      center.z -= (placement.yMm || 0) * scale;
      center.y += (placement.heightMm || 0) * scale;
      self._loadMarketModel(placement.asset,center,0,'furnishing-' + index,undefined,undefined,
        grid.getTile(placement.row,placement.col));
      if (placement.asset === 'castle-fountain') {
        var water = new BABYLON.TransformNode('fountain-water-' + index, self.scene);
        water.position.copyFrom(center);
        water.position.y += 4.8 * scale;
        self._marketNodes[water.name] = water;
        addStageWater(self.scene, water, 25 * scale, 'fountain', placement.row, placement.col);
      }
    });
    (grid.market.braziers || []).forEach(function ([row, col, shift], index) {
      var point = self.gridToWorld(row, col);
      point.x += shift * pitch;
      addKeepBrazier(self.scene, point, pitch, self._marketNodes, index);
    });
    this.renderMarketFeatures(grid);
    grid.market.roads.forEach(function (placement) {
      if (!placement.bridge && bellmarchMarketTile(grid.market.marketSquare,placement.row,placement.col)) return;
      var road = self.gridToWorld(placement.row, placement.col);
      road.y = -pitch * 0.1;
      self._loadMarketModel(placement.bridge ? 'river-bridge' : 'road-' + placement.layout,
        road, placement.rotation * Math.PI / 2,
        'road-' + placement.row + '-' + placement.col, placement.surface);
      if (placement.bridge) {
        var key = 'water-under-bridge-' + placement.row + '-' + placement.col;
        var water = new BABYLON.TransformNode(key, self.scene);
        water.position.copyFrom(road);
        water.position.y += pitch * .046;
        self._marketNodes[key] = water;
        var flow = self._stageWaterFlow?.get(placement.row + ',' + placement.col);
        addStageWater(self.scene, water, pitch, 'water', placement.row, placement.col, flow);
      }
    });
    (grid.market.floors || []).forEach(function (placement) {
      var tile = grid.getTile(placement.row,placement.col);
      var floor = self.gridToWorld(placement.row, placement.col);
      floor.y += -5 * pitch / KIT_TILE_MM + 0.003;
      self._loadMarketModel('timber-floor',floor,0,'floor-' + placement.row + '-' + placement.col,undefined,undefined,tile);
      if (placement.furnished !== false) {
        var table = self.gridToWorld(placement.row, placement.col);
        table.x -= 13 * pitch / KIT_TILE_MM;
        table.z += 13 * pitch / KIT_TILE_MM;
        self._loadMarketModel('oak-table',table,0,'table-' + placement.row + '-' + placement.col,undefined,undefined,tile);
        var bench = self.gridToWorld(placement.row, placement.col);
        bench.x += 13 * pitch / KIT_TILE_MM;
        bench.z += 13 * pitch / KIT_TILE_MM;
        self._loadMarketModel('oak-bench',bench,0,'bench-' + placement.row + '-' + placement.col,undefined,undefined,tile);
      }
      if (placement.roof === false || placement.roofCollapsed) return;
      var roof = floor.clone();
      roof.y = 44 * pitch / KIT_TILE_MM;
      var roofNode = self._loadMarketModel('town-roof', roof, 0, 'roof-' + placement.row + '-' + placement.col,
        undefined,(placement.row + placement.col) % 2,tile);
      decorateMarketRoof(roofNode,'town-roof',placement.row,placement.col,self._shadowGenerator,grid.market.wind);
    });
    (grid.market.buildings || []).forEach(function (house) {
      if (house.roofCollapsed) return;
      if (house.roofCells) {
        house.roofCells.forEach(function ([row, col]) {
          if (!grid.getTile(row, col).roofBuildingId) return;
          var deck = self.gridToWorld(row, col);
          deck.y += 0.004 - 5 * pitch / KIT_TILE_MM;
          self._loadMarketModel('timber-floor',deck,0,'roof-deck-' + row + '-' + col,undefined,undefined,grid.getTile(row,col));
        });
        return;
      }
      if (house.cutaway) return;
      var roof = self.gridToWorld(house.row, house.col);
      var isKeep = house.style === 'royal-keep';
      roof.y = (isKeep ? KEEP_EAVES_MM : 40) * pitch / KIT_TILE_MM;
      var roofAsset = isKeep ? (house.width === 5 ? 'keep-roof-wide' : 'keep-roof') : 'house-roof';
      var roofNode = self._loadMarketModel(roofAsset, roof,
        house.direction % 2 * Math.PI / 2, 'roof-' + house.id,undefined,
        isKeep ? undefined : (house.row + house.col) % 2);
      if (!isKeep) decorateMarketRoof(roofNode,roofAsset,house.row,house.col,self._shadowGenerator,grid.market.wind);
    });
    (grid.market.links || []).forEach(function (link, index) {
      if ((grid.market.buildings || []).some(function (house) {
        return house.roofCollapsed && house.roofCells?.some(([r, c]) =>
          link.ends.some(([row, col]) => row === r && col === c));
      })) return;
      link.ends.forEach(function ([row, col], end) {
        var key = 'passage-' + index + '-' + end;
        var pos = self.gridToWorld(row, col);
        var asset = marketPassageAsset(link, end);
        var tile = grid.getTile(row,col);
        self._loadMarketModel(asset,pos,0,key,undefined,undefined,tile);
        self._labelPassage(key + '-label', pos, link.name + ' → ' +
          grid.getTile(...link.ends[1 - end]).area,tile);
      });
    });
    (grid.market.loot || []).forEach(function (entry) { self.renderRoomLoot(entry); });
};

GameScene.prototype.renderRoomLoot = function (loot) {
  var pitch = this._kitPitch || TILE_STEP; var spot = this.gridToWorld(loot.row, loot.col);
  spot.x += 13 * pitch / KIT_TILE_MM;
  spot.z -= 13 * pitch / KIT_TILE_MM;
  var key = 'loot-' + loot.id;
  var tile = this._terrainGrid.getTile(loot.row,loot.col);
  if (!this._marketNodes['chest-' + loot.id]) {
    this._loadMarketModel('supply-chest',spot,0,'chest-' + loot.id,undefined,undefined,tile);
  }
  if (loot.taken || loot.locked) {
    if (this._marketNodes[key]) disposeMarketNode(this._marketNodes[key]);
    delete this._marketNodes[key];
    return;
  }
  spot.y += 5.8 * pitch / KIT_TILE_MM;
  this._loadMarketModel(marketItemAsset(loot.item),spot,0,key,undefined,undefined,tile);
};

GameScene.prototype._labelPassage = function (key, position, text, tile) {
  var scene = this.scene;
  var sign = BABYLON.MeshBuilder.CreatePlane(key, { width: 0.95, height: 0.19 }, scene);
  sign.position.copyFrom(position);
  sign.position.y += 0.57;
  sign.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
  sign.isPickable = false;
  var texture = new BABYLON.DynamicTexture(key, { width: 384, height: 76 }, scene, false);
  texture.drawText(text, null, 47, '23px sans-serif', '#fff0bd', '#292625', true, true);
  var material = new BABYLON.StandardMaterial(key, scene);
  material.diffuseTexture = texture;
  material.disableLighting = true;
  material.emissiveColor.set(1, 1, 1);
  sign.material = material;
  this._marketNodes[key] = sign;
  sign.floorTile = tile;
  sign.setEnabled(this.floorVisible(tile));
};

function roomWoodTexture(scene, name) {
  var texture = new BABYLON.DynamicTexture('grain-' + name, 128, scene, true);
  var context = texture.getContext();
  context.fillStyle = '#b18152';
  context.fillRect(0, 0, 128, 128);
  for (var i = 0; i < 44; i++) {
    var y = (i * 29) % 128;
    context.strokeStyle = i % 3 ? 'rgba(65,36,19,0.25)' : 'rgba(244,208,151,0.31)';
    context.lineWidth = i % 5 === 0 ? 2 : 1;
    context.beginPath();
    context.moveTo(0, y);
    context.bezierCurveTo(30, y + Math.sin(i) * 4, 89, y - Math.sin(i) * 4, 128, y);
    context.stroke();
  }
  texture.update();
  return texture;
}

var castleStoneTextures = new WeakMap();

function castleStoneMaterialTextures(scene) {
  var cached = castleStoneTextures.get(scene);
  if (cached) return cached;
  var size = 256;
  var diffuse = new BABYLON.DynamicTexture('castle-stone', size, scene, true);
  var normal = new BABYLON.DynamicTexture('castle-stone-normal', size, scene, true);
  var context = diffuse.getContext();
  var image = context.createImageData(size, size);
  var relief = new Float32Array(size * size);
  function noise(x, y, cell) {
    var period = size / cell;
    var col = Math.floor(x / cell), row = Math.floor(y / cell);
    var fx = x / cell - col, fy = y / cell - row;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    function sample(c, r) {
      var seed = Math.imul(c % period + 1, 1597334677) ^ Math.imul(r % period + 1, 3812015801);
      return (Math.imul(seed ^ (seed >>> 16), 2246822519) >>> 8) / 16777216;
    }
    var top = sample(col, row) * (1 - fx) + sample(col + 1, row) * fx;
    var bottom = sample(col, row + 1) * (1 - fx) + sample(col + 1, row + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  }
  for (var y = 0; y < size; y++) {
    for (var x = 0; x < size; x++) {
      var i = (y * size + x) * 4;
      var coarse = noise(x, y, 64), grain = noise(x, y, 8), pitting = noise(x, y, 2);
      var color = 114 + coarse * 31 + grain * 31 + pitting * 19 - (pitting < 0.23 ? 11 : 0);
      relief[i / 4] = grain * 2 + pitting * 0.55;
      image.data[i] = color + 7;
      image.data[i + 1] = color + 3;
      image.data[i + 2] = color - 5;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  var normalContext = normal.getContext();
  var normalImage = normalContext.createImageData(size, size);
  function height(x, y) {
    return relief[((y + size) % size) * size + (x + size) % size];
  }
  for (var y = 0; y < size; y++) {
    for (var x = 0; x < size; x++) {
      var dx = height(x - 1, y) - height(x + 1, y);
      var dy = height(x, y + 1) - height(x, y - 1);
      var inverseLength = 1 / Math.hypot(dx, dy, 1);
      var i = (y * size + x) * 4;
      normalImage.data[i] = (1 + dx * inverseLength) * 127.5;
      normalImage.data[i + 1] = (1 + dy * inverseLength) * 127.5;
      normalImage.data[i + 2] = (1 + inverseLength) * 127.5;
      normalImage.data[i + 3] = 255;
    }
  }
  normalContext.putImageData(normalImage, 0, 0);
  normal.level = 0.35;
  [diffuse, normal].forEach(function (texture) {
    texture.wrapU = texture.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
    texture.anisotropicFilteringLevel = 4;
    texture.update();
  });
  var textures = { diffuse: diffuse, normal: normal };
  castleStoneTextures.set(scene, textures);
  return textures;
}

var marketAssetCaches = new WeakMap();
var marketModelRoots = new WeakSet();

function disposeMarketNode(node) {
  node.dispose(false, !marketModelRoots.has(node));
}

function marketModelMaterial(scene, materials, asset, meshName, roadSurface) {
  var roadTop = meshName === 'road-top';
  var key = roadTop ? (roadSurface === 'gravel' ? 'gravel' : 'cobble') : asset + ':' + meshName;
  if (materials.has(key)) return materials.get(key);
  var mat;
  if (roadTop) {
    mat = roadSurfaceMaterial(scene, roadSurface === 'gravel');
  } else {
    mat = new BABYLON.StandardMaterial('market-material-' + key, scene);
    mat.diffuseColor = BABYLON.Color3.FromHexString(
      meshName === 'bridge-water' ? '#347bad' : asset === 'river-bridge' ? '#916241' :
      asset.indexOf('road-') === 0 ? '#465239' :
      meshName === 'tapestry-trim' ? '#cfa059' :
      asset === 'castle-banner' || asset === 'hall-tapestry' ? '#aa314e' : asset === 'castle-portcullis' ? '#49423a' :
      asset.startsWith('keep-roof') ? '#4e5660' :
      asset.startsWith('castle-') ? '#898b84' :
      asset.startsWith('brick-') || asset.startsWith('masonry-') ? '#a15c47' :
      (asset === 'town-roof' || asset === 'house-roof') ? '#b28645' : asset === 'timber-floor' ? '#b79166' :
      asset === 'rock-wall' || asset === 'cave-mouth' ? '#666675' :
      asset === 'lock-leaf' || asset === 'key-token' ? '#ad883f' :
      asset === 'lockpick-token' ? '#53687b' :
      asset === 'rubble' ? '#77716a' : asset === 'window-frame' ? '#c9975b' : '#895331'
    );
    if (asset.startsWith('oak-') || asset === 'supply-chest') {
      mat.diffuseColor.set(1, 1, 1);
      mat.diffuseTexture = roomWoodTexture(scene, key);
      mat.specularColor.set(0.09, 0.08, 0.06);
    } else if (asset === 'potion-vial') {
      mat.diffuseColor = BABYLON.Color3.FromHexString('#44d9a1');
      mat.emissiveColor = BABYLON.Color3.FromHexString('#227d55');
    } else if (asset.startsWith('keep-') ||
        (asset.startsWith('castle-') && !['castle-banner', 'castle-portcullis'].includes(asset))) {
      var roof = asset.startsWith('keep-roof');
      mat.diffuseColor.set(roof ? 0.66 : 1, roof ? 0.7 : 1, roof ? 0.8 : 1);
      if (meshName === 'stone-mortar') mat.diffuseColor.set(0.63, 0.60, 0.54);
      var stone = castleStoneMaterialTextures(scene);
      mat.diffuseTexture = stone.diffuse;
      mat.bumpTexture = stone.normal;
      mat.specularColor.set(0.08, 0.08, 0.08);
    }
  }
  materials.set(key, mat);
  return mat;
}

GameScene.prototype._loadMarketModel = function (asset, position, angle, key, roadSurface, finish, tile) {
  var slots = this._marketNodes;
  var scene = this.scene;
  var selfShadowCaster = this._shadowGenerator;
  var cottageRoof = asset === 'house-roof' || asset === 'town-roof';
  if (slots[key]) disposeMarketNode(slots[key]);
  var root = new BABYLON.TransformNode('market-' + key, scene);
  marketModelRoots.add(root);
  slots[key] = root;
  root.floorTile = tile;
  if (tile || key.startsWith('roof-')) this.refreshMarketFloor(key,root);
  root.position.copyFrom(position);
  root.scaling.setAll(this._kitPitch || TILE_STEP);
  root.rotation.y = angle;

  var cache = marketAssetCaches.get(scene);
  if (!cache) {
    cache = { models: new Map(), materials: new Map() };
    marketAssetCaches.set(scene, cache);
  }
  var model = cache.models.get(asset);
  if (!model) {
    model = {};
    cache.models.set(asset, model);
    model.pending = BABYLON.SceneLoader.LoadAssetContainerAsync('models/market/', asset + '.obj', scene)
      .then(function (container) {
        if (scene.isDisposed) { container.dispose(); return; }
        // Babylon disposes asset containers that were never added when the scene closes.
        // OBJ imports negate X. Restore the bend's handedness before sharing geometry.
        if (asset === 'road-bend') container.meshes.forEach(function (mesh) {
          mesh.bakeTransformIntoVertices(BABYLON.Matrix.Scaling(-1, 1, 1));
        });
        model.meshes = container.meshes;
      }).catch(function (error) {
        cache.models.delete(asset);
        if (!scene.isDisposed) console.error('Unable to load market model ' + asset, error);
      });
  }

  function mount() {
    if (!model.meshes || root.isDisposed() || slots[key] !== root) return;
    model.meshes.forEach(function (source) {
      // Keep each placement independently visible and destructible.
      var mesh = source.clone(source.name, root, true);
      if (cottageRoof) {
        mesh.scaling.x *= 1.12;
        mesh.scaling.z *= 1.12;
      }
      mesh.isPickable = false;
      if (finish !== undefined) {
        mesh.makeGeometryUnique();
        mesh.material = marketModelFinish(mesh,finish);
      } else mesh.material = marketModelMaterial(scene, cache.materials, asset, source.name, roadSurface);
      mesh.receiveShadows = true;
      if (selfShadowCaster) selfShadowCaster.addShadowCaster(mesh);
    });
  }
  if (model.meshes) mount();
  else model.pending.then(mount);
  return root;
};

GameScene.prototype.renderShapedWindow = function (feature,center,angle,tile) {
  const key = feature.id;
  if (this._marketNodes[key]) disposeMarketNode(this._marketNodes[key]);
  const root = new BABYLON.TransformNode('market-' + key,this.scene);
  marketModelRoots.add(root);
  this._marketNodes[key] = root;
  root.position.copyFrom(center);
  root.rotation.y = angle;
  root.floorTile = tile;
  root.setEnabled(this.floorVisible(tile));
  const pitch = this._kitPitch || TILE_STEP;
  const height = 40 * pitch / KIT_TILE_MM;
  const opening = feature.opening === 'arrow-slit' ? .22 : .74;
  const jamb = (1 - opening) / 2;
  if (!this._shapedWindowMaterial) {
    this._shapedWindowMaterial = new BABYLON.StandardMaterial('cut-stone-window',this.scene);
    this._shapedWindowMaterial.diffuseColor = new BABYLON.Color3(.48,.43,.36);
  }
  const part = (name,x,y,width,h) => {
    const box = BABYLON.MeshBuilder.CreateBox(key + '-' + name,
      {width:width * pitch,height:h * height,depth:.12 * pitch},this.scene);
    box.parent = root;
    box.position.set(x * pitch,y * height,0);
    box.material = this._shapedWindowMaterial;
    box.isPickable = false;
    box.receiveShadows = true;
  };
  part('sill',0,.16,1,.32);
  part('lintel',0,.92,1,.16);
  part('left-jamb',-.5 + jamb / 2,.5,jamb,1);
  part('right-jamb',.5 - jamb / 2,.5,jamb,1);
};

GameScene.prototype.renderMarketFeatures = function (grid, ids) {
  var self = this, pitch = this._kitPitch || TILE_STEP;
  grid.market.features.forEach(function (feature) {
    if (ids && !ids.includes(feature.id)) return;
    var tile = grid.getTile(feature.row,feature.col);
    var center = self.gridToWorld(feature.row, feature.col);
    if (feature.kind === 'well') center.x += 0.22 * pitch;
    var angle = 0;
    if (feature.direction !== undefined) {
      var offset = MARKET_DIRECTIONS[feature.direction];
      center.x += offset[1] * pitch / 2;
      center.z += offset[0] * pitch / 2;
      angle = offset[1] ? Math.PI / 2 : 0;
      if (!ids && feature.kind !== 'fence' && feature.style !== 'castle' && !['rock', 'masonry'].includes(feature.material)) {
        [-1, 1].forEach(function (side) {
          var post = center.clone();
          post.x += Math.cos(angle) * side * 0.405 * pitch;
          post.z -= Math.sin(angle) * side * 0.405 * pitch;
          self._loadMarketModel('wall-post', post, angle + (side === 1 ? Math.PI : 0),
            feature.id + '-post-' + side,undefined,'oak',tile);
        });
      }
    }
    var prefix = feature.material === 'masonry' ? 'masonry-' : feature.material === 'brick' ? 'brick-' : 'wall-';
    var castlePrefix = feature.buildingId ? 'keep-' : 'castle-';
    var asset = !feature.hp ? 'rubble' : feature.kind === 'stall' ? 'market-stall' :
      feature.kind === 'fence' ? 'yard-fence' :
      feature.material === 'rock' ? 'rock-wall' :
      feature.style === 'castle' ? castlePrefix + (feature.kind === 'door' ? 'gate' :
        feature.opening === 'noble' ? 'noble-window' : feature.kind) :
      prefix + (feature.kind === 'wall' ? (feature.hp < (feature.maxHp ?? 2) ? 'damaged' : 'intact') : feature.kind);
    var timberBuilding = feature.style !== 'castle' && feature.material !== 'rock';
    var finish;
    if (feature.hp && timberBuilding) {
      if (['stall','fence'].includes(feature.kind)) finish = 'oak';
      else if (feature.direction !== undefined) finish = 'plaster';
    }
    if (feature.kind === 'window' && feature.hp > 0 && feature.style !== 'castle' &&
        ['noble','arrow-slit'].includes(feature.opening)) {
      self.renderShapedWindow(feature,center,angle,tile);
    } else self._loadMarketModel(asset,center,angle,feature.id,undefined,finish,tile);
    if (timberBuilding || feature.kind === 'window') {
      decorateMarketFeature(self,feature,center,angle,pitch);
      var trimKey = feature.id + '-market-art';
      var trim = self._marketNodes[trimKey];
      if (trim) {
        trim.floorTile = tile;
        self.refreshMarketFloor(trimKey, trim);
      }
    }
    if (feature.kind === 'tower' && feature.style === 'castle' && feature.hp) {
      var banner = center.clone();
      banner.y += CASTLE_TOWER_DECK_MM * pitch / KIT_TILE_MM;
      self._loadMarketModel('castle-banner',banner,-Math.PI / 5,feature.id + '-banner',undefined,undefined,tile);
    }
    var leafKey = feature.id + '-lock-leaf';
    if (feature.kind === 'door' && !timberBuilding && blocksGridEdge(feature)) {
      self._loadMarketModel(feature.gate === 'portcullis' ? 'castle-portcullis' : 'lock-leaf',center,angle,leafKey,undefined,feature.gate === 'portcullis' ? undefined : 'oak',tile);
    } else if (self._marketNodes[leafKey]) {
      disposeMarketNode(self._marketNodes[leafKey]);
      delete self._marketNodes[leafKey];
    }
    if (ids && !feature.hp) self._throwDebris(center, feature.material);
    var shutterKey = feature.id + '-shutter';
    if (feature.kind === 'window' && feature.hp > 0 && feature.shuttered) {
      var shutter = center.clone();
      shutter.y += 12 * pitch / KIT_TILE_MM;
      self._loadMarketModel('lock-leaf',shutter,angle,shutterKey,undefined,'oak',tile);
    } else if (self._marketNodes[shutterKey]) {
      disposeMarketNode(self._marketNodes[shutterKey]);
      delete self._marketNodes[shutterKey];
    }
  });
};

GameScene.prototype._animateTownWind = function () {
  if (!this._townWind) return;
  var offset = MARKET_DIRECTIONS[this._townWind.direction];
  var time = performance.now() * 0.002;
  var strength = this._townWind.strength;
  this._propMeshes.forEach(function (mesh) {
    if (!mesh.metadata || !mesh.metadata.windCanopy) return;
    var bend = strength * (0.09 + 0.06 * Math.sin(time + mesh.position.x * 0.5 + mesh.position.z));
    mesh.rotation.z = -bend * offset[1];
    mesh.rotation.x = bend * offset[0];
  });
};

GameScene.prototype.collapseMarketRoof = function (floor) {
  var key = 'roof-' + (floor.id || floor.row + '-' + floor.col);
  var roof = this._marketNodes?.[key];
  if (roof) { disposeMarketNode(roof); delete this._marketNodes[key]; }
  (floor.roofCells || []).forEach(([row, col]) => {
    var tile = this._terrainGrid.getTile(row, col);
    tile.mesh?.dispose();
    tile.mesh = null;
    var deckKey = 'roof-deck-' + row + '-' + col;
    if (this._marketNodes[deckKey]) {
      disposeMarketNode(this._marketNodes[deckKey]);
      delete this._marketNodes[deckKey];
    }
  });
  (this._terrainGrid.market.links || []).forEach((link, index) => {
    if (!link.ends.some(([row, col]) => this._terrainGrid.getTile(row, col).roofBuildingId === floor.id)) return;
    [0, 1].forEach(end => {
      var key = 'passage-' + index + '-' + end;
      [key, key + '-label'].forEach(name => {
        if (!this._marketNodes[name]) return;
        disposeMarketNode(this._marketNodes[name]);
        delete this._marketNodes[name];
      });
    });
  });
  var center = this.gridToWorld(floor.row, floor.col);
  var keep = floor.style === 'royal-keep';
  center.y = (keep ? KEEP_EAVES_MM : floor.id ? 40 : 44) * TILE_STEP / KIT_TILE_MM;
  this._throwDebris(center, keep ? 'stone' : 'timber', true);
};

GameScene.prototype.renderTileHazard = function (tile) {
  this._fireModels ||= new Map();
  var previous = this._fireModels.get(tile);
  if (previous) {
    previous.dispose(false, true);
    this._fireModels.delete(tile);
  }
  if (!tile.fire) return;
  var scene = this.scene;
  var root = new BABYLON.TransformNode('tile-fire', scene);
  root.position.copyFrom(this.gridToWorld(tile.row, tile.col));
  this._fireModels.set(tile, root);
  root.onDisposeObservable.add(function () { scene.onBeforeRenderObservable.remove(sway); });
  var flames = Array.from({ length: 5 }, function (_, i) {
    var mesh = BABYLON.MeshBuilder.CreateCylinder('flame', {
      height: .30 + (i % 3) * .11, diameterTop: .012, diameterBottom: .18, tessellation: 6
    }, scene);
    mesh.parent = root;
    mesh.position.set((i % 3 - 1) * .14, .20, (i < 3 ? -.05 : .09));
    mesh.isPickable = false;
    var material = new BABYLON.StandardMaterial('flame', scene);
    material.disableLighting = true;
    material.emissiveColor = BABYLON.Color3.FromHexString(i % 2 ? '#ef7334' : '#ffaf43');
    material.alpha = .86;
    mesh.material = material;
    return mesh;
  });
  var sway = scene.onBeforeRenderObservable.add(function () {
    flames.forEach(function (mesh, index) {
      var wave = performance.now() * .008 + index;
      mesh.scaling.y = .8 + .25 * Math.sin(wave);
      mesh.rotation.z = .14 * Math.cos(wave * 1.4);
    });
  });
};

GameScene.prototype._throwDebris = function (center, material, collapse) {
  if (!this._debrisGround) return;
  var scene = this.scene;
  var wind = this._townWind;
  var drift = wind ? MARKET_DIRECTIONS[wind.direction] : [0, 0];
  var strength = wind ? wind.strength : 0;
  var isBrick = material === 'brick' || material === 'masonry';
  var isStone = material === 'stone' || material === 'rock';
  var key = isStone ? 'stone-debris' : isBrick ? 'brick-debris' : 'timber-debris';
  var surface = scene.getMaterialByName(key);
  if (!surface) {
    surface = new BABYLON.StandardMaterial(key, scene);
    surface.diffuseColor = BABYLON.Color3.FromHexString(isStone ? '#777c7e' : isBrick ? '#aa6550' : '#79523a');
  }
  for (var i = 0; i < 5; i++) {
    var mesh = BABYLON.MeshBuilder.CreateBox('breach-fragment',
      collapse ? { width: .26, height: .075, depth: .24 } : { width: .11, height: .065, depth: .07 }, scene);
    mesh.material = surface;
    mesh.position.set(center.x + (i - 2) * .075, center.y + (collapse ? .07 : .28) + i * .04,
      center.z + (collapse ? (i % 2) * .19 : 0));
    mesh.isPickable = false;
    mesh.physicsImpostor = new BABYLON.PhysicsImpostor(mesh, BABYLON.PhysicsImpostor.BoxImpostor,
      { mass: 0.2, restitution: 0.26, friction: 0.71 }, scene);
    mesh.physicsImpostor.setLinearVelocity(new BABYLON.Vector3(
      (i - 2) * 0.25 + drift[1] * strength, collapse ? -.35 : 1.05 + (i % 2) * 0.42,
      ((i % 3) - 1) * 0.45 + drift[0] * strength));
    mesh.physicsImpostor.setAngularVelocity(new BABYLON.Vector3(2 + i, 1, 3 - i));
    setTimeout(function (fragment) { if (!fragment.isDisposed()) fragment.dispose(); }, 2300, mesh);
  }
};

/**
 * Update the visual appearance of one or more tiles after their terrain type
 * has been changed by a game event (e.g. weather).
 * @param {Tile[]} tiles
 */
GameScene.prototype.changeTileTerrain = function (tiles) {
  if (!this.scene || !tiles || !tiles.length) return;
  var self = this;

  tiles.forEach(function (tile) {
    var oldMesh = tile.mesh;
    var newTerrain = tile.terrain;
    var pos = self.gridToWorld(tile.row, tile.col);

    // Create a new procedural box as a base. This will be upgraded to a model
    // if one is available for the new terrain type.
    var tileH = newTerrain !== TERRAIN.ICE && stageFluid(newTerrain.name.toLowerCase()) ? 0.085 : 0.14;
    var newBox = BABYLON.MeshBuilder.CreateBox('tile_' + tile.row + '_' + tile.col, {
      width: TILE_STEP, height: tileH, depth: TILE_STEP
    }, self.scene);
    newBox.position = new BABYLON.Vector3(pos.x, tileH / 2 - 0.15, pos.z);

    // Apply the correct PBR material for the new terrain type.
    var matKey = newTerrain.name;
    if (!self._tileMat[matKey]) {
      // Material not yet created for this scene, so build it now.
      var mat = new BABYLON.PBRMaterial('mat_' + matKey, self.scene);
      var pbr = TERRAIN_PBR_PROPS[matKey] || { metallic: 0.0, roughness: 0.82 };
      mat.albedoColor = new BABYLON.Color3(newTerrain.r, newTerrain.g, newTerrain.b);
      mat.metallic    = pbr.metallic;
      mat.roughness   = pbr.roughness;
      if (pbr.alpha !== undefined) mat.alpha = pbr.alpha;
      self._tileMat[matKey] = mat;
    }
    newBox.material = self._tileMat[matKey];
    newBox.metadata = { row: tile.row, col: tile.col };
    newBox.isPickable = true;
    newBox.receiveShadows = true;

    // Dispose the old mesh and update tracking arrays.
    if (oldMesh) {
      var idx = self._tileMeshes.indexOf(oldMesh);
      if (idx !== -1) self._tileMeshes.splice(idx, 1);
      oldMesh.dispose();
    }
    tile.mesh = newBox;
    newBox.setEnabled(self.floorVisible(tile));
    self._tileMeshes.push(newBox);
    var surface = new BABYLON.TransformNode('terrain-surface', self.scene);
    surface.parent = newBox;
    surface.position.y = tileH / 2;
    addStageRelief(self.scene, surface, TILE_STEP, newTerrain.name.toLowerCase(), tile.row, tile.col,
      function (r, c) { var t = self._terrainGrid.getTile(r, c); return t && t.terrain === TERRAIN.MOUNTAIN; },
      self._stageWaterFlow.get(tile.row + ',' + tile.col));
  });

};

// ─── Terrain model loading ────────────────────────────────────────────────────
// Tries to load an OBJ from public/models/terrain/ for each configured terrain
// type.  On success the procedural box for every matching tile is replaced with
// a scaled clone of the loaded mesh.  On failure (file missing, loader absent)
// the box is silently kept, so the game always remains playable.

GameScene.prototype._upgradeToModels = function (grid) {
  if (typeof GRAPHICS_QUALITY !== 'undefined' && GRAPHICS_QUALITY === 'low') return;
  if (!BABYLON.SceneLoader || typeof BABYLON.SceneLoader.ImportMesh !== 'function') return;

  var self = this;
  var tiles = grid.tiles.flat();

  Object.keys(TERRAIN_MODEL_FILES).forEach(function (terrainName) {
    var matchingTiles = tiles.filter(function (tile) { return tile.terrain.name === terrainName; });
    if (!matchingTiles.length) return;
    var fileName  = TERRAIN_MODEL_FILES[terrainName];
    var cacheKey  = 'models/terrain/' + fileName;

    // Prefer the in-memory blob URL (avoids network round-trip on repeated stage
    // loads).  When the blob URL is available we also supply the '.obj'
    // pluginExtension so that Babylon can identify the file format without an
    // extension in the blob: URL scheme.
    var useBlob      = typeof AssetCache !== 'undefined' && AssetCache.hasCached(cacheKey);
    var rootUrl      = useBlob ? ''                  : 'models/terrain/';
    var srcFile      = useBlob ? AssetCache.getCachedUrl(cacheKey) : fileName;
    var pluginExt    = useBlob ? '.obj'              : null;

    BABYLON.SceneLoader.ImportMesh(
      '',          // import all meshes
      rootUrl,     // root URL — empty when using a blob: URL
      srcFile,     // blob: URL (cached) or OBJ filename (first load)
      self.scene,
      function (meshes) {
        if (!meshes || !meshes.length || !self.scene) return;

        // Merge sub-meshes (e.g. multiple material groups) into one so that
        // the single resulting mesh can be cloned and positioned simply.
        var template = meshes.length === 1
          ? meshes[0]
          : BABYLON.Mesh.MergeMeshes(meshes, true, true, undefined, false, true);
        if (!template) return;

        // Upgrade the template's material from StandardMaterial → PBRMaterial
        if (template.material && template.material.getClassName() === 'StandardMaterial') {
          var stdMat = template.material;
          var pbrMat = new BABYLON.PBRMaterial(stdMat.name + '_pbr', self.scene);
          var pbr    = TERRAIN_PBR_PROPS[terrainName] || { metallic: 0.05, roughness: 0.85 };
          pbrMat.albedoColor = stdMat.diffuseColor.clone();
          pbrMat.metallic    = pbr.metallic;
          pbrMat.roughness   = pbr.roughness;
          if (pbr.alpha     !== undefined) { pbrMat.alpha = pbr.alpha; }
          if (pbr.emissiveR !== undefined) {
            pbrMat.emissiveColor     = new BABYLON.Color3(pbr.emissiveR, pbr.emissiveG, pbr.emissiveB);
            pbrMat.emissiveIntensity = pbr.emissiveIntensity;
          }
          if (self._detailedEffects) {
            var noiseTex = new BABYLON.NoiseProceduralTexture('modelNoise_' + terrainName, TERRAIN_NOISE_SIZE, self.scene);
            noiseTex.octaves              = TERRAIN_NOISE_OCTAVES;
            noiseTex.persistence          = TERRAIN_NOISE_PERSISTENCE;
            noiseTex.animationSpeedFactor = 0;
            pbrMat.ambientTexture         = noiseTex;
            pbrMat.ambientTextureStrength = TERRAIN_NOISE_AMBIENT;
          }
          template.material = pbrMat;
          stdMat.dispose();
        }

        template.setEnabled(false);
        template.isPickable = false;
        template.scaling = new BABYLON.Vector3(
          TERRAIN_MODEL_SCALE, TERRAIN_MODEL_SCALE, TERRAIN_MODEL_SCALE
        );

        // Replace each matching tile's fallback box with a clone of the model
        matchingTiles.forEach(function (tile) {
            if (tile.terrain.name !== terrainName || self._tileMeshes.indexOf(tile.mesh) === -1) return;
            var r = tile.row;
            var c = tile.col;

            var pos  = self.gridToWorld(r, c);
            var clone = template.clone('tilemodel_' + r + '_' + c);
            clone.setEnabled(true);
            clone.position      = new BABYLON.Vector3(pos.x, 0, pos.z);
            clone.isPickable    = true;
            clone.metadata      = { row: r, col: c };
            clone.receiveShadows = true;
            if (self._shadowGenerator) { self._shadowGenerator.addShadowCaster(clone, true); }

            // Dispose old fallback box and update tracking arrays
            if (tile.mesh) {
              var idx = self._tileMeshes.indexOf(tile.mesh);
              if (idx !== -1) self._tileMeshes.splice(idx, 1);
              tile.mesh.dispose();
            }
            tile.mesh = clone;
            self._tileMeshes.push(clone);
        });

        template.dispose();
      },
      null,           // progress callback — not needed
      function (scene, message, exception) {   // error callback — model file absent, keep fallback boxes
        console.warn('Failed to load terrain model ' + fileName + ':', message);
        // Fallback to procedural meshes already handled by not replacing them
      },
      pluginExt       // force OBJ plugin when loading from a blob: URL
    );
  });
};

// ─── Map prop placement ───────────────────────────────────────────────────────
// Loads medieval-village-megakit glTF models from public/models/props/ and
// places decorative clones at tile edges based on terrain type.  Each unique
// model file is loaded only once; all placements for that file share a single
// template.  On failure (file absent, low-quality mode) the call is a no-op.
//
// Placement is deterministically seeded by tile position so the same map always
// produces the same decoration layout.

// Seeded pseudo-random float [0,1) for tile (r,c) with an index offset.
function _propFrand(r, c, idx) {
  var x = Math.sin(r * 127.1 + c * 311.7 + idx * 74.3) * 43758.5453;
  return x - Math.floor(x);
}

GameScene.prototype._addMapProps = function (grid) {
  if (typeof GRAPHICS_QUALITY !== 'undefined' && GRAPHICS_QUALITY === 'low') return;
  if (!BABYLON.SceneLoader || typeof BABYLON.SceneLoader.ImportMesh !== 'function') return;

  var self = this;

  // Build placement list: one entry per tile that wins the spawn roll.
  var placements = [];          // { file, row, col, rotY, ox, oz }
  var filesToLoad = {};         // fileName → true (deduplicated)

  for (var r = 0; r < grid.size; r++) {
    for (var c = 0; c < grid.size; c++) {
      var tile        = grid.tiles[r][c];
      var terrainName = tile.terrain.name;
      var candidates  = PROP_MODELS[terrainName];
      if (!candidates || !candidates.length) continue;

      var spawnProb = PROP_SPAWN_PROB[terrainName] || 0.15;
      if (_propFrand(r, c, 0) > spawnProb) continue;

      // Pick one candidate file at random.
      var file  = candidates[Math.floor(_propFrand(r, c, 1) * candidates.length)];
      // Random rotation around Y.
      var rotY  = _propFrand(r, c, 2) * Math.PI * 2;
      // Offset toward the tile edge (≈30–45 % of half-tile width).
      var angle = _propFrand(r, c, 3) * Math.PI * 2;
      var dist  = (0.30 + _propFrand(r, c, 4) * 0.15) * TILE_STEP;
      var ox    = Math.cos(angle) * dist;
      var oz    = Math.sin(angle) * dist;

      placements.push({ file: file, row: r, col: c, rotY: rotY, ox: ox, oz: oz });
      filesToLoad[file] = true;
    }
  }

  if (!placements.length) return;

  // Load each unique file once, then clone for every matching placement.
  Object.keys(filesToLoad).forEach(function (fileName) {
    BABYLON.SceneLoader.ImportMesh(
      '',
      'models/props/',
      fileName,
      self.scene,
      function (meshes) {
        if (!meshes || !meshes.length || !self.scene) return;

        var geoMeshes = meshes.filter(function (m) {
          return m.getTotalVertices && m.getTotalVertices() > 0;
        });
        if (!geoMeshes.length) return;

        var template = geoMeshes.length === 1
          ? geoMeshes[0]
          : BABYLON.Mesh.MergeMeshes(geoMeshes, true, true, undefined, false, true);
        if (!template) return;

        template.setEnabled(false);
        template.isPickable = false;
        template.scaling.setAll(PROP_MODEL_SCALE);

        placements.forEach(function (p) {
          if (p.file !== fileName) return;

          var pos   = self.gridToWorld(p.row, p.col);
          var clone = template.clone('prop_' + p.row + '_' + p.col);
          clone.setEnabled(true);
          clone.isPickable    = false;
          clone.receiveShadows = true; // Set to true if props should receive shadows
          clone.position      = new BABYLON.Vector3(pos.x + p.ox, 0.05, pos.z + p.oz);
          clone.rotation.y    = p.rotY;

          if (self._shadowGenerator) {
            self._shadowGenerator.addShadowCaster(clone, true);
          }
          self._propMeshes.push(clone);
        });

        template.dispose();
      },
      null,
      function (scene, message, exception) { // error: file absent — skip silently, game remains playable
        console.warn('Failed to load prop model ' + fileName + ':', message);
      }
    );
  });
};



/**
 * Spawn procedural fallback meshes for all units, then asynchronously replace
 * them with class-specific OBJ models when the files are available.
 * @param {Character[]} units
 */
GameScene.prototype.renderUnits = function (units, { hideWeapons = false } = {}) {
  this.cameraRig.setUnits(units);
  var self = this;
  units.forEach(function (u) { self.spawnUnit(u, hideWeapons); });
  self._upgradeUnitsToModels(units, hideWeapons);
};

// ─── Character model loading ──────────────────────────────────────────────────
// Loads and composes character models using the CharacterModelComposer.
// Supports outfit variations, hairstyles, and dynamic coloring.
// On success the procedural cylinder + sphere are hidden.  On failure the
// procedural shapes remain, so the game is always playable.

GameScene.prototype._upgradeUnitsToModels = function (units, hideWeapons) {
  console.log('🎨 [BATTLE] Composing models for', units.length, 'units');
  
  if (!this._composer || !CharacterModelComposer) {
    console.log('🎨 [BATTLE] Composer not available, keeping procedural fallbacks');
    return;
  }

  var self = this;

  // Import each rig independently so moving one unit cannot pose another.
  units.forEach(function (unit) {
    var classId = unit.classId;
    var gender = unit.gender || 'male';
    
    console.log('🎨 [BATTLE] Composing model for class:', classId, 'gender:', gender);

    // Determine outfit based on class
    var outfitId = unit.civilian ? 'peasant' : self._classToOutfit(classId);
    
    var name = String(unit.name || '').trim().toLowerCase().replace(/^ser /, '');
    var alina = name === 'alina', vespera = name === 'vespera';
    var artCharacter = typeof CHARACTER_ART_DIRECTION !== 'undefined'
      ? CHARACTER_ART_DIRECTION.namedCharacters[name] : null;
    var outfitColor = artCharacter ? artCharacter.outfit : null;
    if (!outfitColor && unit.isEnemy) {
      outfitColor = ['archer', 'ranger', 'rogue'].includes(classId) ? '#44424a' : '#722b37';
    }
    var hairColor = HAIR_COLORS.find(function (entry) { return entry.id === unit.hairColor; });
    var config = {
      gender: gender,
      classId: classId,
      outfitId: outfitId,
      hairStyle: unit.hairStyle && unit.hairStyle !== 'none' ? unit.hairStyle
        : alina || vespera ? 'long' : outfitId === 'ranger' ? 'none' : 'short',
      skinTone: SKIN_TONE_PRESETS.fair,
      outfitColor: outfitColor ? BABYLON.Color3.FromHexString(outfitColor) : unit.meshColor(),
      hairColor: alina && (!hairColor || hairColor.id === 'dark')
        ? BABYLON.Color3.FromHexString('#8f341e') : vespera && (!hairColor || hairColor.id === 'dark')
          ? BABYLON.Color3.FromHexString('#151418') : hairColor || unit.hairColor,
      freckles: artCharacter ? !!artCharacter.freckles : alina,
      irisHex: artCharacter ? artCharacter.iris : null,
      hideWeapons: hideWeapons || !!unit.civilian,
      scale: CHARACTER_MODEL_SCALE
    };

    self._composer.composeCharacter(config).promise.then(function(root) {
      if (!root || !self.scene) return;

      console.log('🎨 [BATTLE] Model composed for:', classId);

      // Clone the model for each unit in this bucket
        var node = self._unitNodes[unit.id];
        if (!node) {
          root.dispose();
          return;
        }

        // Clone the root node
        var clone = root;

        var pos = self.gridToWorld(unit.gridRow, unit.gridCol);
        var bounds = clone.getHierarchyBoundingVectors(true, function (mesh) { return !!mesh.skeleton || mesh.metadata?.characterHead; });
        var height = bounds.max.y - bounds.min.y;
        var factor = Number.isFinite(height) && height > 0
          ? KIT_FIGURE_MM / KIT_TILE_MM * TILE_STEP / height : 1;
        clone.scaling.scaleInPlace(factor);
        node.groundOffset = Number.isFinite(bounds.min.y) ? -bounds.min.y * factor : 0;
        clone.position = new BABYLON.Vector3(pos.x, pos.y + node.groundOffset, pos.z);
        clone.isPickable = false;

        // Add shadows
        if (clone.getChildMeshes) {
          clone.getChildMeshes().forEach(function(m) {
            m.isPickable = !m.metadata?.heldWeapon;
            m.metadata = Object.assign({}, m.metadata, { battleUnit: unit });
            m.receiveShadows = true;
            if (self._shadowGenerator) {
              self._shadowGenerator.addShadowCaster(m, true);
            }
          });
        }

        // Hide procedural fallback
        node.body.setEnabled(false);
        node.head.setEnabled(false);

        // Store model reference
        node.model = clone;
        node.modelParts = clone.getChildMeshes ? clone.getChildMeshes(false) : [clone];
        self.refreshUnitFloor(unit.id,node);

        // Start idle animation
        node.motionClips = self._createMotionClips(unit.id, self._prepareWalkRig(clone.skeleton));
        var heldWeapon = node.modelParts.find(mesh => mesh.metadata?.attachedToJoint);
        if (heldWeapon) {
          // Set the grip angle after lowering the bind-pose arms.
          var joint = heldWeapon.parent;
          heldWeapon.setParent(null);
          var pitch = heldWeapon.name === 'held-sword' ? Math.PI * .70 : .20;
          heldWeapon.rotationQuaternion = BABYLON.Quaternion.RotationYawPitchRoll(0,pitch,-.10);
          heldWeapon.setParent(joint);
        }
        var fallbackWeapon = self._weaponNodes[unit.id];
        if (fallbackWeapon) fallbackWeapon.setEnabled(false);
        self._startIdleAnim(unit.id, clone, null);

        console.log('🎨 [BATTLE] ✅ Unit', unit.id, 'equipped with model');
    }).catch(function(err) {
      console.error('🎨 [BATTLE] Failed to compose model for class:', classId, err);
      // Procedural fallbacks remain visible
    });
  });
};

GameScene.prototype._prepareWalkRig = function (skeleton) {
  if (!skeleton) return [];
  return [['upperarm_l', 0.30], ['upperarm_r', -0.30],
    ['thigh_l', -0.42], ['thigh_r', 0.42], ['calf_l', 0.22], ['calf_r', -0.22]]
    .flatMap(function (entry) {
      var index = skeleton.getBoneIndexByName(entry[0]);
      var joint = index < 0 ? null : skeleton.bones[index].getTransformNode();
      if (!joint) return [];
      var inverse = joint.computeWorldMatrix(true).clone().invert();
      var axis = BABYLON.Vector3.TransformNormal(BABYLON.Axis.X, inverse).normalize();
      var rest = joint.rotationQuaternion
        ? joint.rotationQuaternion.clone() : BABYLON.Quaternion.FromEulerVector(joint.rotation);
      if (entry[0].startsWith('upperarm')) {
        var downAxis = BABYLON.Vector3.TransformNormal(BABYLON.Axis.Z, inverse).normalize();
        var side = Math.sign(joint.getAbsolutePosition().x - joint.parent.getAbsolutePosition().x);
        rest = rest.multiply(BABYLON.Quaternion.RotationAxis(downAxis, side * 1.28));
      }
      joint.rotationQuaternion = rest.clone();
      return [{ name: entry[0], joint: joint, axis: axis, rest: rest, swing: entry[1] }];
    });
};

// Programmatic clips for the bundled glTF rigs, which ship without keyframes.
GameScene.prototype._createMotionClips = function (id, rig) {
  var scene = this.scene;
  if (!rig.length) return {};
  var definitions = {
    walk: [20, [0, 1, 0, -1, 0], function (joint) { return joint.swing; }],
    cast: [25, [0, -0.45, 1, 0.65, 0], function (joint) {
      return joint.name.startsWith('upperarm') ? -1.1 : 0;
    }],
    strike: [18, [0, -0.65, 1, 0.4, 0], function (joint) {
      return joint.name === 'upperarm_r' ? -1.3 : 0;
    }],
    recoil: [16, [0, 1, 0.4, 0], function (joint) {
      return joint.name.startsWith('upperarm') ? 0.45 : 0;
    }]
  };
  return Object.fromEntries(Object.entries(definitions).map(function (entry) {
    var name = entry[0];
    var frames = entry[1][0];
    var poses = entry[1][1];
    var amplitude = entry[1][2];
    var group = new BABYLON.AnimationGroup(name + '-' + id, scene);
    rig.forEach(function (part) {
      var amount = amplitude(part);
      if (!amount) return;
      var track = new BABYLON.Animation(name + '-' + part.name, 'rotationQuaternion', 60,
        BABYLON.Animation.ANIMATIONTYPE_QUATERNION, BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT);
      track.setKeys(poses.map(function (pose, index) {
        return { frame: index * frames / (poses.length - 1), value: part.rest.multiply(
          BABYLON.Quaternion.RotationAxis(part.axis, amount * pose)) };
      }));
      group.addTargetedAnimation(track, part.joint);
    });
    return [name, group];
  }));
};

GameScene.prototype._playMotionClip = function (node, name) {
  var clips = node.motionClips || {};
  if (!clips[name] || !clips[name].targetedAnimations.length) return;
  Object.values(clips).forEach(function (clip) { if (clip.isPlaying) clip.stop(); });
  clips[name].start(false);
};

// ─── Helper: Map class to outfit ──────────────────────────────────────────────

GameScene.prototype._classToOutfit = function(classId) {
  // Ranger outfit for combat classes, peasant for others
  var combatClasses = ['warrior', 'knight', 'paladin', 'berserker', 'warlord', 'archer', 'ranger', 'rogue'];
  return combatClasses.indexOf(classId) !== -1 ? 'ranger' : 'peasant';
};

// ─── Character idle animation ─────────────────────────────────────────────────
// Plays a looping idle cycle on the character model.  The root mesh/TransformNode
// gets a gentle Y-position breathing bob.  When a Babylon skeleton is supplied
// the spine and upper-arm bones also receive subtle idle oscillations, giving the
// model life without a pre-authored animation clip.
//
// The upper-arm bones are offset from the T-pose bind pose to a natural
// resting position (arms angled ~70° down from horizontal) so the character
// does not appear stuck in a T-pose during idle.
//
// All animations are staggered by a hash of unitId so units don't bob in sync.

GameScene.prototype._startIdleAnim = function (unitId, mesh, skeleton) {
  if (!this.scene || !mesh) return;

  // Stable per-unit speed offset so units breathe at slightly different rates.
  var hash = 0;
  var idText = String(unitId);
  for (var i = 0; i < idText.length; i++) { hash = (hash * 31 + idText.charCodeAt(i)) & 0xfffff; }
  var speed = 0.35 + (hash % 100) / 500;   // 0.35 – 0.55

  var ease = new BABYLON.SineEase();
  ease.setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEINOUT);

  // ── Root mesh: gentle Y-position rise-and-fall (breathing bob) ──────────────
  // Reduced amplitude to prevent floating/clipping issues
  var idleAnim = new BABYLON.Animation(
    'idle_' + unitId, 'position.y', 60,
    BABYLON.Animation.ANIMATIONTYPE_FLOAT,
    BABYLON.Animation.ANIMATIONLOOPMODE_CYCLE
  );
  idleAnim.setEasingFunction(ease);
  var baseY = mesh.position.y;
  idleAnim.setKeys([
    { frame: 0,  value: baseY },
    { frame: 30, value: baseY + 0.01 },
    { frame: 60, value: baseY }
  ]);
  mesh.animations = (mesh.animations || []).concat([idleAnim]);
  this.scene.beginAnimation(mesh, 0, 60, true, speed);

  // ── Skeleton bones: breathing and arm-sway ──────────────────────────────────
  // These run only when a live skeleton is available (glTF path).
  if (!skeleton) { return; }
  var scene = this.scene;

  // Upper arms: base offset moves them from T-pose (~horizontal) to a
  // natural resting position (~70° down from horizontal).  The animation
  // then oscillates gently around that rest position.
  // clavicle/spine: subtle breathing movement with no base offset needed.
  var boneAnims = [
    { name: 'spine_02',   prop: 'rotation.x', base:  0.05, amp:  0.04,  speedMul: 1.0 },
    // Clavicle amplitude increased to 0.10 (from 0.06) so shoulder movement
    // remains perceptible alongside the larger arm drop offsets.
    { name: 'clavicle_l', prop: 'rotation.z', base:  0.0,  amp: -0.10,  speedMul: 1.0 },
    { name: 'clavicle_r', prop: 'rotation.z', base:  0.0,  amp:  0.10,  speedMul: 1.0 },
    // Arms drop down from T-pose: base offsets around ±1.2 rad move arms ~70° downward.
    { name: 'upperarm_l', prop: 'rotation.z', base: -1.2,  amp: -0.08,  speedMul: 0.7 },
    { name: 'upperarm_r', prop: 'rotation.z', base:  1.2,  amp:  0.08,  speedMul: 0.7 },
    // Slight elbow bend to reinforce the resting-arm silhouette.
    { name: 'lowerarm_l', prop: 'rotation.y', base:  0.30, amp:  0.05,  speedMul: 0.7 },
    { name: 'lowerarm_r', prop: 'rotation.y', base: -0.30, amp: -0.05,  speedMul: 0.7 }
  ];

  boneAnims.forEach(function (cfg) {
    var idx = skeleton.getBoneIndexByName(cfg.name);
    if (idx < 0) { return; }
    var bone = skeleton.bones[idx];

    var bAnim = new BABYLON.Animation(
      'idleBone_' + cfg.name + '_' + unitId,
      cfg.prop, 60,
      BABYLON.Animation.ANIMATIONTYPE_FLOAT,
      BABYLON.Animation.ANIMATIONLOOPMODE_CYCLE
    );
    var bEase = new BABYLON.SineEase();
    bEase.setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEINOUT);
    bAnim.setEasingFunction(bEase);
    bAnim.setKeys([
      { frame: 0,  value: cfg.base           },
      { frame: 30, value: cfg.base + cfg.amp },
      { frame: 60, value: cfg.base           }
    ]);
    bone.animations = (bone.animations || []).concat([bAnim]);
    scene.beginAnimation(bone, 0, 60, true, speed * cfg.speedMul);
  });
};

/**
 * Attaches a procedural head sphere to a character model if it doesn't have one.
 * This is a fallback for models like the Peasant body that are headless by design.
 */
GameScene.prototype._attachHeadMesh = function (unit, rootNode, meshes, isGltf) {
  if (!this.scene || !rootNode) return;

  // Check if a head mesh already exists in the provided geometry.
  var hasHeadMesh = meshes.some(function (m) {
    return m.name && m.name.toLowerCase().indexOf('head') !== -1;
  });

  // For GLTF models, still add procedural heads since they appear to be body-only
  // if (!isGltf && hasHeadMesh) return;
  if (hasHeadMesh) return;

  // Create a procedural sphere for the head.
  var headSphere = BABYLON.MeshBuilder.CreateSphere(
    'charhead_' + unit.id,
    { diameter: 0.28, segments: 10 },
    this.scene
  );

  // Apply the unit's skin color to the head.
  var skinColor = unit.meshColor();
  var headMat = new BABYLON.PBRMaterial('charheadmat_' + unit.id, this.scene);
  headMat.albedoColor = new BABYLON.Color3(skinColor.r, skinColor.g, skinColor.b);
  headMat.metallic    = 0.0;
  headMat.roughness   = 0.9;
  headSphere.material = headMat;

  // Position at neck level in model-local space. The Y position differs
  // between the glTF models and the older OBJ fallbacks.
  var headY = isGltf ? 1.65 : 0.73;
  headSphere.position = new BABYLON.Vector3(0, headY, 0);

  headSphere.parent   = rootNode;
  headSphere.isPickable = false;
  headSphere.receiveShadows = true;
  if (this._shadowGenerator) {
    this._shadowGenerator.addShadowCaster(headSphere, true);
  }
};

// ─── Procedural hair mesh ─────────────────────────────────────────────────────
// Attaches a simple procedural hair mesh to the character's head position.
// The hair is parented to the character root so it moves with the unit.
// Hair style controls the shape; hair color controls the material.
// Called for both glTF-loaded models and OBJ fallbacks.

GameScene.prototype._attachHairMesh = function (unit, rootMesh) {
  if (!this.scene || !rootMesh) return;
  var styleId = (unit && unit.hairStyle) ? unit.hairStyle : 'none';
  if (styleId === 'none') return;

  var colorId = (unit && unit.hairColor) ? unit.hairColor : 'dark';
  var col = { r: 0.10, g: 0.06, b: 0.02 }; // default dark
  if (typeof HAIR_COLORS !== 'undefined') {
    for (var ci = 0; ci < HAIR_COLORS.length; ci++) {
      if (HAIR_COLORS[ci].id === colorId) {
        col = { r: HAIR_COLORS[ci].r, g: HAIR_COLORS[ci].g, b: HAIR_COLORS[ci].b };
        break;
      }
    }
  }

  var mat = new BABYLON.PBRMaterial('hairmat_' + unit.id, this.scene);
  mat.albedoColor = new BABYLON.Color3(col.r, col.g, col.b);
  mat.metallic    = 0.0;
  mat.roughness   = 0.95;

  // Hair is positioned at the top of the head in model-local space.
  // For glTF models the head centre is at ≈ Y 1.70; for OBJ the cylinder
  // head is at Y 0.73 (absolute), but since we parent to the model root
  // with scale 1 we use 1.80 (top of head sphere) for glTF models.
  var isGltf = rootMesh.getClassName && rootMesh.getClassName() === 'TransformNode';
  var headY   = isGltf ? 1.82 : 0.8;

  var mesh;
  if (styleId === 'short') {
    // Short hair: flat hemisphere cap.
    mesh = BABYLON.MeshBuilder.CreateSphere('hair_' + unit.id, {
      diameter: 0.30, segments: 8, slice: 0.55
    }, this.scene);
    mesh.position = new BABYLON.Vector3(0, headY - 0.07, 0);
  } else if (styleId === 'medium') {
    // Medium hair: slightly taller hemisphere.
    mesh = BABYLON.MeshBuilder.CreateSphere('hair_' + unit.id, {
      diameter: 0.33, segments: 8, slice: 0.65
    }, this.scene);
    mesh.position = new BABYLON.Vector3(0, headY - 0.02, 0);
  } else if (styleId === 'long') {
    // Long hair: tall cap + narrow trailing cylinder.
    var cap = BABYLON.MeshBuilder.CreateSphere('hairCap_' + unit.id, {
      diameter: 0.32, segments: 8, slice: 0.70
    }, this.scene);
    cap.position = new BABYLON.Vector3(0, headY - 0.08, 0);
    cap.parent   = rootMesh;
    cap.material = mat;
    cap.isPickable = false;

    var trail = BABYLON.MeshBuilder.CreateCylinder('hairTrail_' + unit.id, {
      height: isGltf ? 0.55 : 0.25, diameter: 0.14, tessellation: 8
    }, this.scene);
    trail.position = new BABYLON.Vector3(0, headY - (isGltf ? 0.40 : 0.22), (isGltf ? -0.12 : -0.07));
    trail.parent   = rootMesh;
    trail.material = mat;
    trail.isPickable = false;
    return; // early return — multiple meshes already parented
  } else if (styleId === 'tied') {
    // Tied back: small bun at top-back.
    mesh = BABYLON.MeshBuilder.CreateSphere('hair_' + unit.id, {
      diameter: 0.20, segments: 7
    }, this.scene);
    mesh.position = new BABYLON.Vector3(0, headY - 0.05, (isGltf ? -0.10 : -0.06));
  } else {
    return;
  }

  if (!mesh) return;
  mesh.parent    = rootMesh;
  mesh.material  = mat;
  mesh.isPickable = false;
};


function createUnitContactShadow(scene, id) {
  var material = scene.getMaterialByName('unit-contact-shadow');
  if (!material) {
    var texture = new BABYLON.DynamicTexture('contact-shadow-falloff', 64, scene, true);
    var ctx = texture.getContext();
    var gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
    gradient.addColorStop(0, 'rgba(22,17,15,1)');
    gradient.addColorStop(.48, 'rgba(22,17,15,.72)');
    gradient.addColorStop(1, 'rgba(22,17,15,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    texture.hasAlpha = true;
    texture.update();
    material = new BABYLON.StandardMaterial('unit-contact-shadow', scene);
    material.disableLighting = true;
    material.emissiveColor.set(.075, .065, .06);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.alpha = .42;
  }
  var shadow = BABYLON.MeshBuilder.CreateGround('contact-shadow-' + id, { width: .74, height: .60 }, scene);
  shadow.material = material;
  shadow.isPickable = false;
  return shadow;
}

GameScene.prototype.spawnUnit = function (unit, hideWeapons) {
  var pos  = this.gridToWorld(unit.gridRow, unit.gridCol);
  var c    = unit.meshColor();
  var bodyColor = new BABYLON.Color3(c.r, c.g, c.b);

  // Body (cylinder)
  var body = BABYLON.MeshBuilder.CreateCylinder('body_' + unit.id, {
    height: 0.6, diameter: 0.45, tessellation: 16
  }, this.scene);
  body.position = new BABYLON.Vector3(pos.x, pos.y + 0.35, pos.z);
  var bMat = new BABYLON.PBRMaterial('bmat_' + unit.id, this.scene);
  bMat.albedoColor  = bodyColor;
  bMat.metallic     = 0.45;
  bMat.roughness    = 0.55;
  bMat.emissiveColor = BABYLON.Color3.Black();
  body.material = bMat;
  body.isPickable    = true;
  body.metadata = { battleUnit: unit };
  body.receiveShadows = true;
  if (this._shadowGenerator) { this._shadowGenerator.addShadowCaster(body); }

  // Head (sphere)
  var head = BABYLON.MeshBuilder.CreateSphere('head_' + unit.id, {
    diameter: 0.28, segments: 12
  }, this.scene);
  head.position = new BABYLON.Vector3(pos.x, pos.y + 0.78, pos.z);
  var hMat = new BABYLON.PBRMaterial('hmat_' + unit.id, this.scene);
  hMat.albedoColor  = new BABYLON.Color3(1.0, 0.86, 0.70);
  hMat.metallic     = 0.0;
  hMat.roughness    = 0.7;
  head.material = hMat;
  head.isPickable    = true;
  head.metadata = { battleUnit: unit };
  head.receiveShadows = true;
  if (this._shadowGenerator) { this._shadowGenerator.addShadowCaster(head); }

  // Selection glow ring
  var glow = BABYLON.MeshBuilder.CreateTorus('glow_' + unit.id, {
    diameter: 0.65, thickness: 0.07, tessellation: 18
  }, this.scene);
  glow.position = new BABYLON.Vector3(pos.x, pos.y + 0.03, pos.z);
  var gMat = new BABYLON.StandardMaterial('gmat_' + unit.id, this.scene);
  gMat.emissiveColor = new BABYLON.Color3(1, 0.9, 0.1);
  gMat.alpha = 0;
  glow.material = gMat;
  glow.isPickable = false;

  var contactShadow = createUnitContactShadow(this.scene, unit.id);
  contactShadow.position.set(pos.x, pos.y + 0.015, pos.z);
  this._unitNodes[unit.id] = { body: body, head: head, glow: glow, contactShadow: contactShadow,
    tile: this._terrainGrid.getTile(unit.gridRow, unit.gridCol) };
  if (!hideWeapons && !unit.civilian) this._spawnWeapon(unit);
  this.refreshUnitFloor(unit.id,this._unitNodes[unit.id]);
};

// ─── Weapon mesh ─────────────────────────────────────────────────────────────
// Creates a lightweight procedural weapon shape for each unit and stores it in
// _weaponNodes[unitId].  The mesh is positioned to the right of the unit body
// and follows it during moves.

GameScene.prototype._spawnWeapon = function (unit) {
  var pos        = this.gridToWorld(unit.gridRow, unit.gridCol);
  var weaponType = WEAPON_CLASS_MAP[unit.classId] || 'sword';
  var wpbr       = WEAPON_PBR[weaponType] || WEAPON_PBR.sword;
  var scene      = this.scene;
  var mesh;

  if (weaponType === 'sword') {
    mesh = BABYLON.MeshBuilder.CreateBox('wpn_' + unit.id,
      { width: 0.06, height: 0.44, depth: 0.02 }, scene);
  } else if (weaponType === 'axe') {
    mesh = BABYLON.MeshBuilder.CreateBox('wpn_' + unit.id,
      { width: 0.20, height: 0.30, depth: 0.03 }, scene);
  } else if (weaponType === 'staff') {
    mesh = BABYLON.MeshBuilder.CreateCylinder('wpn_' + unit.id,
      { height: 0.60, diameter: 0.055, tessellation: 8 }, scene);
  } else if (weaponType === 'bow') {
    mesh = BABYLON.MeshBuilder.CreateTorus('wpn_' + unit.id,
      { diameter: 0.32, thickness: 0.035, tessellation: 16 }, scene);
    mesh.scaling.z = 0.35; // flatten to bow profile
  } else if (weaponType === 'wand') {
    mesh = BABYLON.MeshBuilder.CreateCylinder('wpn_' + unit.id,
      { height: 0.36, diameter: 0.045, tessellation: 8 }, scene);
  } else { // dagger
    mesh = BABYLON.MeshBuilder.CreateBox('wpn_' + unit.id,
      { width: 0.05, height: 0.26, depth: 0.02 }, scene);
  }

  mesh.position   = new BABYLON.Vector3(pos.x + WEAPON_OFFSET_X, pos.y + WEAPON_OFFSET_Y, pos.z);
  mesh.isPickable = false;

  var mat = new BABYLON.PBRMaterial('wpnmat_' + unit.id, scene);
  mat.albedoColor = new BABYLON.Color3(wpbr.r, wpbr.g, wpbr.b);
  mat.metallic    = wpbr.metallic;
  mat.roughness   = wpbr.roughness;
  mesh.material   = mat;

  if (this._shadowGenerator) { this._shadowGenerator.addShadowCaster(mesh); }

  this._weaponNodes[unit.id] = mesh;
};

GameScene.prototype.setUnitGlow = function (unit, visible) {
  var node = this._unitNodes[unit.id];
  if (!node) return;
  node.glow.material.alpha = visible ? 0.9 : 0;
  if (visible) {
    if (!node.glow._spinObs) {
      var engine = this.scene.getEngine();
      node.glow._spinObs = this.scene.onBeforeRenderObservable.add(function () {
        node.glow.rotation.y += 1.8 * (engine.getDeltaTime() / 1000);
      });
    }
  } else {
    if (node.glow._spinObs) {
      this.scene.onBeforeRenderObservable.remove(node.glow._spinObs);
      node.glow._spinObs = null;
    }
  }
};

// Teleport unit mesh to grid position (no animation)
GameScene.prototype.snapUnit = function (unit) {
  var node = this._unitNodes[unit.id];
  if (!node) return;
  var pos = this.gridToWorld(unit.gridRow, unit.gridCol);
  node.tile = this._terrainGrid.getTile(unit.gridRow, unit.gridCol);
  if (node.model) node.model.position.set(pos.x, pos.y + (node.groundOffset || 0), pos.z);
  node.body.position.set(pos.x, pos.y + 0.35, pos.z);
  node.head.position.set(pos.x, pos.y + 0.78, pos.z);
  node.glow.position.set(pos.x, pos.y + 0.03, pos.z);
  node.contactShadow.position.set(pos.x, pos.y + 0.015, pos.z);
  var weapon = this._weaponNodes[unit.id];
  if (weapon) {
    weapon.position.set(pos.x + WEAPON_OFFSET_X, pos.y + WEAPON_OFFSET_Y, pos.z);
  }
};

// Follow the same cell-by-cell route that the movement rules validated.
GameScene.prototype.moveUnit = function (unit, onDone, route, traversal) {
  var self = this;
  var steps = route || [{ row: unit.gridRow, col: unit.gridCol }];
  var index = 0;
  function advance() {
    if (index === steps.length) { if (onDone) onDone(); return; }
    self._moveUnitTo(unit, steps[index++], advance, traversal);
  }
  advance();
};

GameScene.prototype._moveUnitTo = function (unit, tile, onDone, traversal) {
  var node = this._unitNodes[unit.id];
  if (!node) { if (onDone) onDone(); return; }

  var pos    = this.gridToWorld(tile.row, tile.col);
  var source = node.tile;
  node.tile = this._terrainGrid.getTile(tile.row, tile.col);
  if (unit.isPlayer && !this.floorVisible(node.tile)) this.setFloorView(null);
  else this.refreshUnitFloor(unit.id,node);
  if (source && source.area !== node.tile.area &&
      !source.roofBuildingId && !node.tile.roofBuildingId &&
      !source.surfaceHeightMm && !node.tile.surfaceHeightMm) {
    var weapon = this._weaponNodes[unit.id];
    [node.body, node.head, node.glow, node.contactShadow, node.model, weapon].filter(Boolean).forEach(function (mesh) {
      mesh.position.x = pos.x + (mesh === weapon ? WEAPON_OFFSET_X : 0);
      mesh.position.z = pos.z;
    });
    if (onDone) onDone();
    return;
  }
  var jumping = traversal === 'jump';
  var walking = traversal === 'walk';
  var frames = jumping ? 30 : 20;
  var scene  = this.scene;
  var ease   = new BABYLON.CubicEase();
  ease.setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEINOUT);

  function positionKeys(mesh, xOffset, yOffset, arc = 0) {
    var start = mesh.position.clone();
    var end = new BABYLON.Vector3(pos.x + xOffset, pos.y + yOffset, pos.z);
    var keys = [{ frame: 0, value: start }];
    if (arc || walking) {
      var midpoint = BABYLON.Vector3.Lerp(start, end, 0.5);
      midpoint.y += arc;
      if (walking) {
        midpoint.x += (end.z - start.z) * .075;
        midpoint.z -= (end.x - start.x) * .075;
      }
      keys.push({ frame: frames / 2, value: midpoint });
    }
    keys.push({ frame: frames, value: end });
    return keys;
  }
  var jumpArc = jumping ? 0.38 : 0;
  var animGlow = new BABYLON.Animation(
    'moveGlow_' + unit.id, 'position', 60,
    BABYLON.Animation.ANIMATIONTYPE_VECTOR3,
    BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
  );
  animGlow.setKeys(positionKeys(node.glow, 0, 0.03, jumpArc));
  animGlow.setEasingFunction(ease);
  node.glow.animations = [animGlow];
  scene.beginAnimation(node.glow, 0, frames, false, 1);
  var shadowMotion = new BABYLON.Animation('move-contact-shadow', 'position', 60, BABYLON.Animation.ANIMATIONTYPE_VECTOR3);
  shadowMotion.setKeys(positionKeys(node.contactShadow, 0, .015, 0));
  shadowMotion.setEasingFunction(ease);
  node.contactShadow.animations = [shadowMotion];
  scene.stopAnimation(node.contactShadow);
  scene.beginAnimation(node.contactShadow, 0, frames, false, 1);

  if (node.model) {
    scene.stopAnimation(node.model);
    var dx = pos.x - node.model.position.x;
    var dz = pos.z - node.model.position.z;
    if (dx || dz) node.model.rotation.y = Math.atan2(dx, dz);
    if (!jumping) this._playMotionClip(node, 'walk');
    // Enhanced walking animation for GLTF models with skeletons
    var animModel = new BABYLON.Animation(
      'moveModel_' + unit.id, 'position', 60,
      BABYLON.Animation.ANIMATIONTYPE_VECTOR3,
      BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    animModel.setKeys(positionKeys(node.model, 0, node.groundOffset || 0,
      jumping ? jumpArc : traversal === 'vault' ? 0.29 : traversal === 'ford' ? -0.055 : 0));
    if (!walking) animModel.setEasingFunction(ease);

    node.model.animations = [animModel];
    // Animate weapon alongside model
    var weapon = this._weaponNodes[unit.id];
    if (weapon) {
      var animWpnM = new BABYLON.Animation(
        'moveWpn_' + unit.id, 'position', 60,
        BABYLON.Animation.ANIMATIONTYPE_VECTOR3,
        BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
      );
      animWpnM.setKeys(positionKeys(weapon, WEAPON_OFFSET_X, WEAPON_OFFSET_Y, jumpArc));
      animWpnM.setEasingFunction(ease);
      weapon.animations = [animWpnM];
      scene.beginAnimation(weapon, 0, frames, false, 1);
    }

    scene.beginAnimation(node.model, 0, frames, false, 1, function () {
      if (onDone) onDone();
    });
    return;
  }

  var animBody = new BABYLON.Animation(
    'moveBody_' + unit.id, 'position', 60,
    BABYLON.Animation.ANIMATIONTYPE_VECTOR3,
    BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
  );
  animBody.setKeys(positionKeys(node.body, 0, 0.35, jumpArc));

  var animHead = new BABYLON.Animation(
    'moveHead_' + unit.id, 'position', 60,
    BABYLON.Animation.ANIMATIONTYPE_VECTOR3,
    BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
  );
  animHead.setKeys(positionKeys(node.head, 0, 0.78, jumpArc));

  [animBody, animHead].forEach(function (a) { a.setEasingFunction(ease); });

  // Animate weapon alongside body
  var weapon = this._weaponNodes[unit.id];
  if (weapon) {
    var animWpnB = new BABYLON.Animation(
      'moveWpn_' + unit.id, 'position', 60,
      BABYLON.Animation.ANIMATIONTYPE_VECTOR3,
      BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    animWpnB.setKeys(positionKeys(weapon, WEAPON_OFFSET_X, WEAPON_OFFSET_Y, jumpArc));
    animWpnB.setEasingFunction(ease);
    weapon.animations = [animWpnB];
    scene.beginAnimation(weapon, 0, frames, false, 1);
  }

  node.body.animations = [animBody];
  node.head.animations = [animHead];

  scene.beginAnimation(node.body, 0, frames, false, 1, function () {
    if (onDone) onDone();
  });
  scene.beginAnimation(node.head, 0, frames, false, 1);
};

// Hit flash + particle burst
// skillId (optional 4th arg) selects an elemental particle palette.
GameScene.prototype.playHitEffect = function (unit, skillType, onDone, skillId, impact) {
  if (impact?.critical || impact?.fireball || impact?.toll) {
    var pause = (impact.critical || impact.toll) &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 55 : 0;
    var scene = this.scene;
    var burst = () => {
      if (!scene || scene.isDisposed || this.scene !== scene) return;
      if (impact.toll) this.cameraRig?.shake(.32,380);
      else this.cameraRig?.shake(.16,200);
      this.playHitEffect(unit,skillType,onDone,skillId);
      if (impact.toll) this._spawnHitParticles(unit,'magic','stillbell');
    };
    if (pause) {
      this._hitStopUntil = performance.now()+pause;
      setTimeout(burst,pause);
    } else burst();
    return;
  }
  var node = this._unitNodes[unit.id];
  if (!node) {
    if ((skillId === 'fireball' || skillId === 'potion') && this.scene) {
      this._spawnHitParticles(unit, skillType, skillId);
    }
    if (onDone) onDone();
    return;
  }

  // Imported characters can be transform groups without a root material.
  var target = node.model || node.body;
  var meshes = target.getChildMeshes ? target.getChildMeshes() : [];
  var material = target.material || (meshes.find(function (mesh) { return mesh.material; }) || {}).material;
  var original = material && material.emissiveColor;
  if (original) material.emissiveColor = new BABYLON.Color3(0.9, 0.2, 0.2);

  this._playMotionClip(node, 'recoil');
  // Elemental particle burst
  this._spawnHitParticles(unit, skillType, skillId);

  // Shake animation: run on the root model or body (TransformNode.rotation works too).
  this._playHitShake(node.model || node.body, unit.id);

  setTimeout(function () {
    if (original) material.emissiveColor = original;
    if (onDone) onDone();
  }, 350);
};

GameScene.prototype._playHitShake = function (mesh, unitId) {
  if (!this.scene || !mesh) return;

  var shakeAnim = new BABYLON.Animation(
    'hitshake_' + unitId, 'rotation.z', 60,
    BABYLON.Animation.ANIMATIONTYPE_FLOAT,
    BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
  );

  var ease = new BABYLON.SineEase();
  ease.setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEINOUT);
  shakeAnim.setEasingFunction(ease);

  // Quick side-to-side shake: 0 → -0.2 → +0.2 → 0 over 18 frames
  shakeAnim.setKeys([
    { frame: 0,  value:  0.00 },
    { frame: 5,  value: -0.20 },
    { frame: 11, value:  0.20 },
    { frame: 18, value:  0.00 }
  ]);

  mesh.animations = (mesh.animations || []).concat([shakeAnim]);
  // beginAnimation(target, fromFrame=0, toFrame=18, loop=false, speedRatio=1)
  this.scene.beginAnimation(mesh, 0, 18, false, 1);
};

GameScene.prototype._spawnHitParticles = function (unit, skillType, skillId) {
  var pos   = this.gridToWorld(unit.gridRow, unit.gridCol);
  var scene = this.scene;
  var isLow = (typeof HARDWARE_TIER !== 'undefined' && HARDWARE_TIER === 'low');

  // Determine particle count; some big spells get more particles.
  var baseCount = isLow ? 16 : 40;
  var bigSpell  = skillId === 'fireball' || skillId === 'meteor' ||
                  skillId === 'arcaneburst' || skillId === 'titanslash';
  if (bigSpell) { baseCount = isLow ? 28 : 70; }

  var ps = new BABYLON.ParticleSystem('hit_' + unit.id + '_' + Date.now(), baseCount, scene);
  ps.emitter    = new BABYLON.Vector3(pos.x, pos.y + 0.5, pos.z);
  ps.minEmitBox = new BABYLON.Vector3(-0.15, 0,   -0.15);
  ps.maxEmitBox = new BABYLON.Vector3( 0.15, 0.2,  0.15);

  // ── Per-skill elemental colour palette ──────────────────────────────────────
  if (skillId === 'stillbell') {
    ps.color1 = new BABYLON.Color4(1,.86,.52,1);
    ps.color2 = new BABYLON.Color4(.70,.79,1,.65);
    ps.minSize = .06; ps.maxSize = .19;
  } else if (skillId === 'fireball' || skillId === 'purge') {
    // Fire: orange → yellow
    ps.color1 = new BABYLON.Color4(1.0, 0.35, 0.0, 1);
    ps.color2 = new BABYLON.Color4(1.0, 0.80, 0.1, 0.5);
    ps.minSize = 0.08; ps.maxSize = 0.30;
  } else if (skillId === 'icelance') {
    // Ice: cyan → white
    ps.color1 = new BABYLON.Color4(0.30, 0.70, 1.0, 1);
    ps.color2 = new BABYLON.Color4(0.80, 0.95, 1.0, 0.5);
    ps.minSize = 0.04; ps.maxSize = 0.18;
  } else if (skillId === 'thunder' || skillId === 'smite' ||
             skillId === 'holyjudgment' || skillId === 'divinestrike') {
    // Lightning: bright yellow
    ps.color1     = new BABYLON.Color4(1.0, 1.0, 0.2, 1);
    ps.color2     = new BABYLON.Color4(1.0, 1.0, 0.9, 0.6);
    ps.minSize    = 0.04; ps.maxSize = 0.16;
    ps.direction1 = new BABYLON.Vector3(-2, 4, -2);
    ps.direction2 = new BABYLON.Vector3( 2, 8,  2);
  } else if (skillId === 'meteor' || skillId === 'titanslash' || skillId === 'battleroar') {
    // Meteor / power strike: deep orange + brown smoke
    ps.color1 = new BABYLON.Color4(0.90, 0.40, 0.10, 1);
    ps.color2 = new BABYLON.Color4(0.55, 0.30, 0.10, 0.5);
    ps.minSize = 0.10; ps.maxSize = 0.38;
  } else if (skillId === 'arcaneburst' || skillId === 'arcaneblast' ||
             skillId === 'timewarp'    || skillId === 'fatecast') {
    // Arcane: deep purple → lavender
    ps.color1 = new BABYLON.Color4(0.50, 0.10, 1.0, 1);
    ps.color2 = new BABYLON.Color4(0.70, 0.40, 1.0, 0.4);
    ps.minSize = 0.06; ps.maxSize = 0.26;
  } else if (skillId === 'holylight' || skillId === 'greatheal' ||
             skillId === 'divinegrace' || skillId === 'prophecy' ||
             skillId === 'holyblade'  || skillId === 'sacredshield') {
    // Holy heal: gold → white
    ps.color1 = new BABYLON.Color4(1.0, 0.95, 0.40, 1);
    ps.color2 = new BABYLON.Color4(1.0, 1.0,  0.90, 0.4);
    ps.minSize = 0.06; ps.maxSize = 0.22;
  } else if (skillId === 'shadowstrike' || skillId === 'deathmark' ||
             skillId === 'doublecut'    || skillId === 'phantomstep') {
    // Shadow: dark violet
    ps.color1 = new BABYLON.Color4(0.30, 0.0, 0.50, 1);
    ps.color2 = new BABYLON.Color4(0.10, 0.0, 0.20, 0.4);
    ps.minSize = 0.05; ps.maxSize = 0.20;
  } else if (skillType === 'magic') {
    // Generic magic: purple
    ps.color1 = new BABYLON.Color4(0.5, 0.1, 1.0, 1);
    ps.color2 = new BABYLON.Color4(1.0, 0.5, 1.0, 0.4);
  } else if (skillType === 'heal') {
    // Generic heal: green
    ps.color1 = new BABYLON.Color4(0.2, 1.0, 0.4, 1);
    ps.color2 = new BABYLON.Color4(0.6, 1.0, 0.6, 0.4);
  } else {
    // Physical: orange-gold
    ps.color1 = new BABYLON.Color4(1.0, 0.6, 0.0, 1);
    ps.color2 = new BABYLON.Color4(1.0, 1.0, 0.0, 0.4);
  }

  if (!ps.minSize)    { ps.minSize  = 0.05; }
  if (!ps.maxSize)    { ps.maxSize  = 0.22; }
  if (!ps.direction1) { ps.direction1 = new BABYLON.Vector3(-1.5, 3, -1.5); }
  if (!ps.direction2) { ps.direction2 = new BABYLON.Vector3( 1.5, 5,  1.5); }
  ps.minLifeTime  = 0.2;
  ps.maxLifeTime  = 0.55;
  ps.emitRate     = 120;
  ps.minEmitPower = 1;
  ps.maxEmitPower = 3;
  ps.updateSpeed  = 0.02;

  ps.start();
  setTimeout(function () { ps.stop(); },    250);
  setTimeout(function () { ps.dispose(); }, 1200);
};

// ─── Attack animation ─────────────────────────────────────────────────────────
// Plays a weapon-swing (melee) or projectile-arc (ranged/magic) on the attacker
// then triggers the hit flash + elemental particles on the target.
// Replaces the old scene.playHitEffect() call in combat.js so the full sequence
// (swing → projectile → impact) is co-ordinated here.

GameScene.prototype.playAttackAnimation = function (attacker, target, skillType, skillId, onDone, scattered, impact) {
  var finishShot = this.cameraRig && this.cameraRig.frameAction(attacker, target, scattered);
  if (finishShot) {
    var resolve = onDone;
    onDone = function () {
      finishShot();
      if (resolve) resolve();
    };
  }
  var self   = this;
  var weapon = this._weaponNodes[attacker.id];
  var node   = this._unitNodes[attacker.id];

  // ── Character pose animation for attack ───────────────────────────────────
  if (node && node.model && this.scene) {
    var isMelee = attacker.attackRange <= 1 && skillId !== 'potion';
    var attackFrames = isMelee ? 14 : 18; // Match weapon animation duration

    // Body lean forward for attack
    var bodyLeanAnim = new BABYLON.Animation(
      'attackLean_' + attacker.id, 'rotation.x', 60,
      BABYLON.Animation.ANIMATIONTYPE_FLOAT,
      BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    bodyLeanAnim.setKeys([
      { frame: 0,     value: 0.0 },
      { frame: attackFrames * 0.3, value: isMelee ? -0.2 : -0.1 }, // Lean forward
      { frame: attackFrames * 0.7, value: isMelee ? -0.3 : -0.15 }, // More lean for impact
      { frame: attackFrames, value: 0.0 } // Return to neutral
    ]);

    var destination = this.gridToWorld(target.gridRow, target.gridCol);
    node.model.rotation.y = Math.atan2(destination.x - node.model.position.x,
      destination.z - node.model.position.z);
    this._playMotionClip(node, isMelee ? 'strike' : 'cast');
    this.scene.beginDirectAnimation(node.model, [bodyLeanAnim], 0, attackFrames, false);
  }

  // ── Weapon animation ──────────────────────────────────────────────────────
  if (weapon && this.scene) {
    var isMagicCast = (skillType === 'magic' || skillType === 'heal');
    if (isMagicCast) {
      // Casting: quick scale pulse on the staff/wand
      var castAnim = new BABYLON.Animation(
        'cast_' + attacker.id, 'scaling.y', 60,
        BABYLON.Animation.ANIMATIONTYPE_FLOAT,
        BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
      );
      castAnim.setKeys([
        { frame: 0,  value: 1.0 },
        { frame: 6,  value: 1.35 },
        { frame: 12, value: 1.0 }
      ]);
      weapon.animations = [castAnim];
      this.scene.beginAnimation(weapon, 0, 12, false, 2.0);
    } else {
      // Melee/ranged: swing rotation around local Z axis
      var swingAnim = new BABYLON.Animation(
        'swing_' + attacker.id, 'rotation.z', 60,
        BABYLON.Animation.ANIMATIONTYPE_FLOAT,
        BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
      );
      var startZ = weapon.rotation.z;
      swingAnim.setKeys([
        { frame: 0,  value: startZ },
        { frame: 7,  value: startZ - Math.PI * 0.65 },
        { frame: 14, value: startZ }
      ]);
      weapon.animations = [swingAnim];
      this.scene.beginAnimation(weapon, 0, 14, false, 2.0);
    }
  }

  // ── Impact delivery ───────────────────────────────────────────────────────
  var isMelee = attacker.attackRange <= 1 && skillId !== 'potion';
  if (isMelee) {
    // Brief delay so the swing lands before the flash
    setTimeout(function () {
      self.playHitEffect(target, skillType, onDone, skillId, impact);
    }, 200);
  } else {
    // Ranged / magic: arc a projectile to the target then trigger impact
    this._launchProjectile(attacker, target, skillType, skillId, impact, onDone);
  }
};

// Spawns a glowing sphere that arcs from the attacker to the target, then
// calls playHitEffect when it arrives.
GameScene.prototype._launchProjectile = function (attacker, target, skillType, skillId, impact, onDone) {
  var self  = this;
  var scene = this.scene;
  if (!scene) { this.playHitEffect(target, skillType, onDone, skillId, impact); return; }

  var startPos = this.gridToWorld(attacker.gridRow, attacker.gridCol);
  var endPos   = this.gridToWorld(target.gridRow,   target.gridCol);
  startPos.y += 0.55;
  endPos.y   += 0.55;

  // Pick projectile emissive colour by skill (else-if ensures first match wins)
  var pr, pg, pb;
  if      (skillId   === 'fireball')                      { pr = 1.0;  pg = 0.35; pb = 0.0; }
  else if (skillId   === 'icelance')                      { pr = 0.30; pg = 0.70; pb = 1.0; }
  else if (skillId   === 'thunder' || skillId === 'smite'){ pr = 1.0;  pg = 1.0;  pb = 0.2; }
  else if (skillId   === 'meteor')                        { pr = 0.90; pg = 0.40; pb = 0.1; }
  else if (skillType === 'magic')                         { pr = 0.55; pg = 0.15; pb = 1.0; }
  else if (skillType === 'heal')                          { pr = 0.20; pg = 1.0;  pb = 0.4; }
  else                                                    { pr = 1.0;  pg = 0.85; pb = 0.0; }

  var proj = BABYLON.MeshBuilder.CreateSphere(
    'proj_' + attacker.id + '_' + Date.now(), { diameter: 0.14, segments: 6 }, scene
  );
  proj.position  = startPos.clone();
  proj.isPickable = false;

  var pMat = new BABYLON.StandardMaterial('projmat_' + attacker.id, scene);
  pMat.emissiveColor   = new BABYLON.Color3(pr, pg, pb);
  pMat.disableLighting = true;
  proj.material = pMat;

  // Animate along a gentle arc (mid-point raised)
  var frames  = 18;
  var midPos  = new BABYLON.Vector3(
    (startPos.x + endPos.x) / 2,
    Math.max(startPos.y, endPos.y) + 0.55,
    (startPos.z + endPos.z) / 2
  );
  var animProj = new BABYLON.Animation(
    'proj_' + attacker.id, 'position', 60,
    BABYLON.Animation.ANIMATIONTYPE_VECTOR3,
    BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
  );
  animProj.setKeys([
    { frame: 0,          value: startPos.clone() },
    { frame: frames / 2, value: midPos },
    { frame: frames,     value: endPos.clone() }
  ]);
  proj.animations = [animProj];

  scene.beginAnimation(proj, 0, frames, false, 2.0, function () {
    proj.dispose();
    self.playHitEffect(target, skillType, onDone, skillId, impact);
  });
};

// Oimo physics ragdoll death
GameScene.prototype.removeUnit = function (unit, immediate = false) {
  var node = this._unitNodes[unit.id];
  if (!node) return;
  var sheltered = immediate || unit.civilian?.sheltered;

  // For glTF models node.model is a TransformNode — PhysicsImpostor needs a
  // Mesh, so fall back to the first child mesh when available.
  var physMesh;
  if (node.model) {
    if (node.modelParts && node.modelParts.length) {
      physMesh = node.modelParts[0];
    } else if (typeof node.model.getChildMeshes === 'function') {
      var kids = node.model.getChildMeshes(false);
      physMesh = kids.length ? kids[0] : node.model;
    } else {
      physMesh = node.model;
    }
  } else {
    physMesh = node.body;
  }
  var impostorType = node.model
    ? BABYLON.PhysicsImpostor.BoxImpostor
    : BABYLON.PhysicsImpostor.CylinderImpostor;

  if (!sheltered) try {
    physMesh.physicsImpostor = new BABYLON.PhysicsImpostor(
      physMesh, impostorType,
      { mass: 1, restitution: 0.3, friction: 0.6 }, this.scene
    );
    physMesh.physicsImpostor.applyImpulse(
      new BABYLON.Vector3(
        (Math.random() - 0.5) * 3,
        2.5 + Math.random(),
        (Math.random() - 0.5) * 3
      ),
      physMesh.getAbsolutePosition()
    );
  } catch (e) {
    // Physics not enabled; just fade out
  }

  var model  = node.model;
  var body   = node.body;
  var head   = node.head;
  var glow   = node.glow;
  var weapon = this._weaponNodes[unit.id];
  if (glow && glow._spinObs) {
    this.scene.onBeforeRenderObservable.remove(glow._spinObs);
    glow._spinObs = null;
  }
  var dispose = function () {
    if (model)  model.dispose();
    if (body)   body.dispose();
    if (head)   head.dispose();
    if (glow)   glow.dispose();
    if (node.contactShadow) node.contactShadow.dispose();
    if (weapon) weapon.dispose();
  };
  if (sheltered) dispose();
  else setTimeout(dispose, 1600);
  delete this._unitNodes[unit.id];
  delete this._weaponNodes[unit.id];
};

// ─── Tile highlights ─────────────────────────────────────────────────────────

GameScene.prototype.highlightTiles = function (tiles, type) {
  if (type !== 'scatter' && type !== 'cover') this.clearHighlights();
  var self  = this;
  var palettes = {
    move:     { r: 0.15, g: 0.45, b: 1.0,  a: 0.55 },
    attack:   { r: 1.0,  g: 0.15, b: 0.15, a: 0.55 },
    heal:     { r: 0.1,  g: 1.0,  b: 0.35, a: 0.55 },
    selected: { r: 1.0,  g: 0.85, b: 0.0,  a: 0.65 },
    scatter:  { r: 1.0,  g: 0.52, b: 0.10, a: 0.45 },
    slit:     { r: .84,  g: .68, b: .32, a: .65 },
    cover:    { r: 0.0,  g: 0.74, b: 0.69, a: 0.72 }
  };
  var p = palettes[type] || palettes.move;

  tiles.forEach(function (tile) {
    if (!tile || !tile.mesh) return;
    var ov = BABYLON.MeshBuilder.CreateBox('hl_' + tile.row + '_' + tile.col, {
      width: TILE_STEP * 0.92, height: 0.014, depth: TILE_STEP * 0.92
    }, self.scene);
    var surface = tile.mesh.position.y + 0.08;
    var road = self._marketNodes?.['road-' + tile.row + '-' + tile.col];
    if (road?.getChildMeshes().length) {
      surface = Math.max(surface, road.getHierarchyBoundingVectors().max.y + .009);
    }
    ov.position = new BABYLON.Vector3(
      tile.mesh.position.x,
      surface +
        (type === 'cover' ? 0.04 : type === 'scatter' ? 0.025 : 0),
      tile.mesh.position.z
    );
    var mat = new BABYLON.StandardMaterial('hlmat_' + tile.row + '_' + tile.col, self.scene);
    mat.diffuseColor  = new BABYLON.Color3(p.r, p.g, p.b);
    mat.emissiveColor = new BABYLON.Color3(p.r * 0.6, p.g * 0.6, p.b * 0.6);
    mat.alpha         = p.a;
    ov.material    = mat;
    ov.isPickable  = type !== 'scatter' && type !== 'cover';
    ov.metadata    = tile.mesh.metadata;
    ov.setEnabled(self.floorVisible(tile));
    self._hlMeshes.push(ov);
  });
};

GameScene.prototype.clearHighlights = function () {
  this._hlMeshes.forEach(function (m) { m.dispose(); });
  this._hlMeshes = [];
};

// ─── Pointer / click handler ─────────────────────────────────────────────────

GameScene.prototype.setClickHandler = function (callback) {
  if (this._removeBoardTaps) this._removeBoardTaps();
  var scene = this.scene;
  var canvas = this.engine.getRenderingCanvas();
  function pickBoard(evt) {
    var rect = canvas.getBoundingClientRect();
    var pick = scene.pick(evt.clientX - rect.left, evt.clientY - rect.top, function (mesh) {
      return mesh.isEnabled() && mesh.isVisible && mesh.isPickable && !!mesh.metadata;
    });
    if (pick.hit && pick.pickedMesh && pick.pickedMesh.metadata) {
      var meta = pick.pickedMesh.metadata;
      if (meta.battleUnit && meta.battleUnit.isAlive()) {
        callback(meta.battleUnit.gridRow, meta.battleUnit.gridCol, evt.button === 2);
      } else if (meta.row !== undefined && meta.col !== undefined) {
        callback(meta.row, meta.col, evt.button === 2);
      }
    }
  }
  var removeTaps = observeBattleTaps(canvas, pickBoard);
  function rightClick(evt) {
    evt.preventDefault();
    pickBoard(evt);
  }
  canvas.addEventListener('contextmenu', rightClick);
  this._removeBoardTaps = function () {
    removeTaps();
    canvas.removeEventListener('contextmenu', rightClick);
  };
};

// ─── Cleanup (dispose scene on screen change) ────────────────────────────────

GameScene.prototype.dispose = function () {
  this._stopSpeech?.();
  if (this._battleCanvasResize) {
    this._battleCanvasResize.disconnect();
    this._battleCanvasResize = null;
  }
  if (this._removeBoardTaps) { this._removeBoardTaps(); this._removeBoardTaps = null; }
  if (this.cameraRig) { this.cameraRig.dispose(); this.cameraRig = null; }
  this._stopWeather();
  this.clearHighlights();
  if (this._fxaaPostProcess) {
    this._fxaaPostProcess.dispose();
    this._fxaaPostProcess = null;
  }
  if (this.engine) {
    this.engine.stopRenderLoop();
    this.scene.dispose();
    this.engine.dispose();
    this.engine = null;
    this.scene  = null;
    this._dioramaPlinth = null;
  }
  if (this._fpsEl) {
    this._fpsEl.textContent = 'FPS: --';
    this._fpsEl = null;
  }
  if (this._frameEl) {
    this._frameEl.textContent = 'Frame: 0';
    this._frameEl = null;
  }
  this._frameCount = 0;
};

// ─── Weather effects ─────────────────────────────────────────────────────────
//
// setWeather(weatherId) starts the matching visual effect:
//   • rain  — falling blue-tinted streaks (ParticleSystem)
//   • snow  — drifting white flakes with a gentle sway (ParticleSystem + gameLoop tick)
//   • wind  — horizontal streaks that gust over time (ParticleSystem + gameLoop tick)
//   • fog   — exponential scene fog that slowly pulses in density (gameLoop tick)
//   • clear — removes any active effect
//
// _stopWeather() tears everything down cleanly and is called automatically by
// dispose() so no manual cleanup is needed on screen transitions.

GameScene.prototype.setWeather = function (weatherId) {
  this._stopWeather();
  if (!weatherId || weatherId === 'clear') return;

  var scene = this.scene;
  if (!scene) return;
  var self  = this;
  var isLow = (typeof HARDWARE_TIER !== 'undefined' && HARDWARE_TIER === 'low');

  if (weatherId === 'rain') {
    var count = isLow ? 200 : 500;
    var ps = new BABYLON.ParticleSystem('weather_rain', count, scene);
    ps.emitter    = new BABYLON.Vector3(0, 8, 0);
    ps.minEmitBox = new BABYLON.Vector3(-8, 0, -8);
    ps.maxEmitBox = new BABYLON.Vector3( 8, 0,  8);
    ps.color1     = new BABYLON.Color4(0.5, 0.7, 1.0, 0.7);
    ps.color2     = new BABYLON.Color4(0.4, 0.6, 0.9, 0.4);
    ps.minSize    = 0.03;  ps.maxSize    = 0.06;
    ps.minLifeTime = 0.5;  ps.maxLifeTime = 0.9;
    ps.emitRate   = count * 2;
    ps.direction1 = new BABYLON.Vector3(-0.5, -8, -0.5);
    ps.direction2 = new BABYLON.Vector3( 0.5, -8,  0.5);
    ps.minEmitPower = 4;   ps.maxEmitPower = 7;
    ps.updateSpeed  = 0.02;
    ps.start();
    this._weatherPs = ps;

  } else if (weatherId === 'snow') {
    var count = isLow ? 150 : 350;
    var ps = new BABYLON.ParticleSystem('weather_snow', count, scene);
    var half = this._gridSize * TILE_STEP / 2;
    ps.particleTexture = stageFlakeTexture(scene);
    ps.emitter    = new BABYLON.Vector3(0, 4, 0);
    ps.minEmitBox = new BABYLON.Vector3(-half, 0, -half);
    ps.maxEmitBox = new BABYLON.Vector3(half, 0, half);
    ps.color1     = new BABYLON.Color4(1.0, 1.0, 1.0, 0.9);
    ps.color2     = new BABYLON.Color4(0.85, 0.9, 1.0, 0.5);
    ps.minSize    = 0.05;  ps.maxSize    = 0.14;
    ps.minLifeTime = 3.5;  ps.maxLifeTime = 6.0;
    ps.emitRate   = 80;
    ps.direction1 = new BABYLON.Vector3(-0.3, -1, -0.3);
    ps.direction2 = new BABYLON.Vector3( 0.3, -1,  0.3);
    ps.minEmitPower = 0.9; ps.maxEmitPower = 1.5;
    ps.updateSpeed  = 0.02;
    ps.start();
    this._weatherPs = ps;
    // Slowly sway snow sideways so it feels like real drifting flakes.
    this._weatherTickFn = function (dt) {
      if (!self._weatherPs) return;
      self._weatherTime += dt;
      var sway = Math.sin(self._weatherTime * 0.4) * 0.4;
      self._weatherPs.direction1 = new BABYLON.Vector3(-0.3 + sway, -1, -0.3);
      self._weatherPs.direction2 = new BABYLON.Vector3( 0.3 + sway, -1,  0.3);
    };
    if (typeof gameLoop !== 'undefined') gameLoop.register(this._weatherTickFn);

  } else if (weatherId === 'wind') {
    var count = isLow ? 100 : 250;
    var ps = new BABYLON.ParticleSystem('weather_wind', count, scene);
    ps.emitter    = new BABYLON.Vector3(-8, 1.5, 0);
    ps.minEmitBox = new BABYLON.Vector3(0, -1, -8);
    ps.maxEmitBox = new BABYLON.Vector3(0,  2,  8);
    ps.color1     = new BABYLON.Color4(0.85, 0.9, 1.0, 0.5);
    ps.color2     = new BABYLON.Color4(1.0,  1.0, 1.0, 0.1);
    ps.minSize    = 0.02;  ps.maxSize    = 0.05;
    ps.minLifeTime = 0.4;  ps.maxLifeTime = 0.9;
    ps.emitRate   = 200;
    ps.direction1 = new BABYLON.Vector3(6, 0.1, -0.2);
    ps.direction2 = new BABYLON.Vector3(9, 0.3,  0.2);
    ps.minEmitPower = 5;   ps.maxEmitPower = 9;
    ps.updateSpeed  = 0.02;
    ps.start();
    this._weatherPs = ps;
    // Simulate gusts: periodically ramp power up and down.
    this._weatherTickFn = function (dt) {
      if (!self._weatherPs) return;
      self._weatherTime += dt;
      var gust = 1.0 + 0.5 * Math.sin(self._weatherTime * 1.2);
      self._weatherPs.minEmitPower = 5 * gust;
      self._weatherPs.maxEmitPower = 9 * gust;
    };
    if (typeof gameLoop !== 'undefined') gameLoop.register(this._weatherTickFn);

  } else if (weatherId === 'fog') {
    scene.fogMode    = BABYLON.Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.07;
    scene.fogColor = BABYLON.Color3.FromHexString(scene.stageSkyDusk ? '#5c4d52' : '#8ea1b0');
    updateStageSky(scene, scene.stageSkyDusk);
    this._fogActive  = true;
    // Slowly pulse fog density to give a living, rolling-mist appearance.
    this._weatherTickFn = function (dt) {
      if (!self._fogActive || !self.scene) return;
      self._weatherTime += dt;
      self.scene.fogDensity = 0.06 + 0.02 * Math.sin(self._weatherTime * 0.5);
    };
    if (typeof gameLoop !== 'undefined') gameLoop.register(this._weatherTickFn);
  }
};

GameScene.prototype._stopWeather = function () {
  if (this._weatherTickFn) {
    if (typeof gameLoop !== 'undefined') gameLoop.unregister(this._weatherTickFn);
    this._weatherTickFn = null;
  }
  if (this._weatherPs) {
    this._weatherPs.stop();
    this._weatherPs.dispose();
    this._weatherPs = null;
  }
  if (this._fogActive && this.scene) {
    this.scene.fogMode = BABYLON.Scene.FOGMODE_NONE;
    if (this.scene.stageTownFog) Object.assign(this.scene, this.scene.stageTownFog);
    updateStageSky(this.scene, this.scene.stageSkyDusk);
    this._fogActive = false;
  }
  this._weatherTime = 0;
};

// ─── Character creator preview scene ─────────────────────────────────────────
// A lightweight Babylon.js scene rendered onto a small canvas inside the
// character-creation wizard.  Shows the selected class OBJ model spinning in
// place; the colour updates in real-time as the player picks body colours.
// Created lazily when a class is first selected; disposed when the wizard exits.

function CharacterPreviewScene() {
  this.engine          = null;
  this.scene           = null;
  this._camera         = null;
  this._model          = null;
  this._fallback       = null;
  this._rotObs         = null;
  this._pendingClassId  = null;
  this._pendingHairStyle = null;
  this._pendingHairColor = null;
  this._composer       = null;  // CharacterModelComposer instance
}

/** Initialise Babylon on the given canvas.  Returns true on success. */
CharacterPreviewScene.prototype.init = function (canvasId) {
  if (typeof BABYLON === 'undefined') return false;
  var canvas = document.getElementById(canvasId);
  if (!canvas) return false;
  try {
    this.engine = new BABYLON.Engine(canvas, true, {}, true);
    this.scene  = new BABYLON.Scene(this.engine);
    this.scene.clearColor = new BABYLON.Color4(0.08, 0.10, 0.22, 1);

    this._camera = new BABYLON.ArcRotateCamera(
      'prevCam', -Math.PI / 2, Math.PI / 3.2, 2.8,
      new BABYLON.Vector3(0, 0.05, 0), this.scene
    );
    this._camera.attachControl(canvas, true);

    var dir  = new BABYLON.DirectionalLight('pDir', new BABYLON.Vector3(-1, -2, -1), this.scene);
    dir.intensity = 1.2;
    dir.diffuse   = new BABYLON.Color3(1, 0.95, 0.8);
    var hemi = new BABYLON.HemisphericLight('pHemi', new BABYLON.Vector3(0, 1, 0), this.scene);
    hemi.intensity   = 0.55;
    hemi.diffuse     = new BABYLON.Color3(0.5, 0.6, 1.0);
    hemi.groundColor = new BABYLON.Color3(0.15, 0.08, 0.2);

    var cam  = this._camera;
    this._rotObs = this.scene.onBeforeRenderObservable.add(function () {
      cam.alpha += 0.015;
    });

    var self = this;
    this.engine.runRenderLoop(function () { if (self.scene) self.scene.render(); });
    return true;
  } catch (e) {
    return false;
  }
};

/** Load (or reload) the glTF/OBJ model for classId with the given colour and gender. */
CharacterPreviewScene.prototype.loadModel = function (classId, colorId, raceId, gender, hairStyle, hairColor) {
  console.log('🎨 [PREVIEW] loadModel called for class:', classId, 'gender:', gender);
  if (!this.scene) return;
  
  var self = this;
  this._pendingClassId = classId;
  this._pendingHairStyle = hairStyle || 'none';
  this._pendingHairColor = hairColor || 'dark_brown';

  if (this._model) {
    try {
      // Safely dispose - handles both Meshes and TransformNodes
      if (this._model.getChildMeshes) {
        this._model.getChildMeshes().forEach(function(m) {
          try { m.dispose(); } catch (e) {}
        });
      }
      if (this._model.dispose && typeof this._model.dispose === 'function') {
        this._model.dispose();
      }
    } catch (e) {
      console.warn('Error disposing old model:', e.message);
    }
    this._model = null;
  }
  if (this._fallback) { this._fallback.dispose(); this._fallback = null; }

  // Initialize composer if needed
  if (!this._composer) {
    this._composer = new CharacterModelComposer(this.scene);
  }

  var col = _resolvePreviewColor(colorId, raceId);

  // Procedural fallback shown immediately while the model loads
  var fb = BABYLON.MeshBuilder.CreateCylinder('pfb', {
    height: 0.8, diameter: 0.5, tessellation: 12
  }, this.scene);
  fb.position = new BABYLON.Vector3(0, 0.4, 0);
  var fbMat = new BABYLON.PBRMaterial('pfbmat', this.scene);
  fbMat.albedoColor = new BABYLON.Color3(col.r, col.g, col.b);
  fbMat.metallic    = 0.35;
  fbMat.roughness   = 0.60;
  fb.material = fbMat;
  this._fallback = fb;

  // Determine outfit based on class
  var outfitId = this._classToOutfit(classId);
  
  // Use composer to compose character
  var compositionConfig = {
    gender: gender === 'female' ? 'female' : 'male',
    classId: classId,
    outfitId: outfitId,
    hairStyle: this._pendingHairStyle,
    skinTone: this._parsePreviewColor(col),
    outfitColor: { r: 0.6, g: 0.5, b: 0.35 },  // Default outfit color
    hairColor: this._hairColorToPreset(this._pendingHairColor),
    scale: CHARACTER_MODEL_SCALE
  };

  console.log('🎨 [PREVIEW] Composing character:', compositionConfig);

  this._composer.composeCharacter(compositionConfig).promise.then(function(root) {
    if (!root || !self.scene) return;
    
    // Discard if the class was changed while loading
    if (self._pendingClassId !== classId) {
      root.dispose();
      return;
    }
    
    if (self._fallback) { 
      self._fallback.dispose(); 
      self._fallback = null; 
    }

    root.position = new BABYLON.Vector3(0, 0.05, 0);
    root.scaling = new BABYLON.Vector3(1, 1, 1);  // Already scaled in composer
    
    self._model = root;
    console.log('🎨 [PREVIEW] Model composed successfully:', root.name);
  }).catch(function(err) {
    console.error('🎨 [PREVIEW] Failed to compose model:', err);
    // Keep fallback visible on error
  });
};

/** Map class ID to outfit type */
CharacterPreviewScene.prototype._classToOutfit = function(classId) {
  // Ranger outfit for combat classes, peasant for others
  var combatClasses = ['warrior', 'knight', 'paladin', 'berserker', 'warlord', 'archer', 'ranger', 'rogue'];
  return combatClasses.indexOf(classId) !== -1 ? 'ranger' : 'peasant';
};

/** Convert preview color object to skin tone preset or object */
CharacterPreviewScene.prototype._parsePreviewColor = function(col) {
  if (!col) return SKIN_TONE_PRESETS.fair;
  return { r: col.r, g: col.g, b: col.b };
};

/** Map UI hair color names to preset names */
CharacterPreviewScene.prototype._hairColorToPreset = function(colorName) {
  var mapping = {
    'dark': 'dark_brown',
    'dark_brown': 'dark_brown',
    'brown': 'brown',
    'light_brown': 'light_brown',
    'blonde': 'blonde',
    'red': 'red',
    'white': 'white',
    'gray': 'gray',
    'black': 'black'
  };
  return mapping[colorName] || 'dark_brown';
};

/** Update the model/fallback colour without reloading the mesh. */
CharacterPreviewScene.prototype.applyColor = function (colorId, raceId) {
  var col  = _resolvePreviewColor(colorId, raceId);
  var mesh = this._model || this._fallback;
  if (mesh && mesh.material) {
    mesh.material.albedoColor = new BABYLON.Color3(col.r, col.g, col.b);
  }
};

/** Capture the current frame as a PNG data-URL (used as character portrait). */
CharacterPreviewScene.prototype.capturePortrait = function () {
  if (!this.engine) return null;
  try {
    if (this.scene) this.scene.render();
    return this.engine.getRenderingCanvas().toDataURL('image/png');
  } catch (e) { return null; }
};

/** Tear down the preview scene and free all GPU resources. */
CharacterPreviewScene.prototype.dispose = function () {
  if (this.scene && this._rotObs) {
    this.scene.onBeforeRenderObservable.remove(this._rotObs);
    this._rotObs = null;
  }
  if (this._camera) {
    try { this._camera.detachControl(); } catch (e) {}
    this._camera = null;
  }
  if (this.engine) {
    this.engine.stopRenderLoop();
    if (this.scene) this.scene.dispose();
    this.engine.dispose();
    this.engine = null;
    this.scene  = null;
  }
  this._model          = null;
  this._fallback       = null;
  this._pendingClassId  = null;
  this._pendingHairStyle = null;
  this._pendingHairColor = null;
};

/**
 * Apply looping idle bone animations to a skeleton in the preview scene.
 * Upper arms are offset from T-pose to a natural resting position (arms
 * ~70° down from horizontal), then oscillate gently around that rest pose.
 */
function _applyPreviewIdleAnim(skeleton, scene) {
  if (!skeleton || !scene) { return; }
  var ease = new BABYLON.SineEase();
  ease.setEasingMode(BABYLON.EasingFunction.EASINGMODE_EASEINOUT);

  var boneAnims = [
    { name: 'spine_02',   prop: 'rotation.x', base:  0.05, amp:  0.04,  speed: 0.45 },
    // Clavicle amplitude 0.10 (increased from 0.06) so shoulder movement
    // remains perceptible alongside the larger arm drop offsets.
    { name: 'clavicle_l', prop: 'rotation.z', base:  0.0,  amp: -0.10,  speed: 0.45 },
    { name: 'clavicle_r', prop: 'rotation.z', base:  0.0,  amp:  0.10,  speed: 0.45 },
    { name: 'upperarm_l', prop: 'rotation.z', base: -1.2,  amp: -0.08,  speed: 0.32 },
    { name: 'upperarm_r', prop: 'rotation.z', base:  1.2,  amp:  0.08,  speed: 0.32 },
    { name: 'lowerarm_l', prop: 'rotation.y', base:  0.30, amp:  0.05,  speed: 0.32 },
    { name: 'lowerarm_r', prop: 'rotation.y', base: -0.30, amp: -0.05,  speed: 0.32 }
  ];

  boneAnims.forEach(function (cfg) {
    var idx = skeleton.getBoneIndexByName(cfg.name);
    if (idx < 0) { return; }
    var bone = skeleton.bones[idx];
    var anim = new BABYLON.Animation(
      'prevIdle_' + cfg.name, cfg.prop, 60,
      BABYLON.Animation.ANIMATIONTYPE_FLOAT,
      BABYLON.Animation.ANIMATIONLOOPMODE_CYCLE
    );
    anim.setEasingFunction(ease);
    anim.setKeys([
      { frame: 0,  value: cfg.base           },
      { frame: 30, value: cfg.base + cfg.amp },
      { frame: 60, value: cfg.base           }
    ]);
    bone.animations = (bone.animations || []).concat([anim]);
    scene.beginAnimation(bone, 0, 60, true, cfg.speed);
  });
}

/**
 * Attach a procedural hair mesh to the preview model root.
 * isGltf controls whether to use glTF-scale head positions or OBJ-scale.
 */
function _applyPreviewHair(modelRoot, hairStyle, hairColor, isGltf, scene) {
  if (!modelRoot || !scene || !hairStyle || hairStyle === 'none') { return; }

  var col = { r: 0.10, g: 0.06, b: 0.02 };
  if (typeof HAIR_COLORS !== 'undefined') {
    for (var ci = 0; ci < HAIR_COLORS.length; ci++) {
      if (HAIR_COLORS[ci].id === hairColor) {
        col = { r: HAIR_COLORS[ci].r, g: HAIR_COLORS[ci].g, b: HAIR_COLORS[ci].b };
        break;
      }
    }
  }

  var mat = new BABYLON.PBRMaterial('prevHairMat', scene);
  mat.albedoColor = new BABYLON.Color3(col.r, col.g, col.b);
  mat.metallic    = 0.0;
  mat.roughness   = 0.95;

  var headY = isGltf ? 1.82 : 0.87;
  var mesh;

  if (hairStyle === 'short') {
    mesh = BABYLON.MeshBuilder.CreateSphere('prevHair', { diameter: 0.30, segments: 8, slice: 0.55 }, scene);
    mesh.position = new BABYLON.Vector3(0, headY, 0);
  } else if (hairStyle === 'medium') {
    mesh = BABYLON.MeshBuilder.CreateSphere('prevHair', { diameter: 0.33, segments: 8, slice: 0.65 }, scene);
    mesh.position = new BABYLON.Vector3(0, headY - 0.02, 0);
  } else if (hairStyle === 'long') {
    var cap = BABYLON.MeshBuilder.CreateSphere('prevHairCap', { diameter: 0.32, segments: 8, slice: 0.70 }, scene);
    cap.position = new BABYLON.Vector3(0, headY - 0.01, 0);
    cap.parent   = modelRoot;
    cap.material = mat;
    cap.isPickable = false;
    var trail = BABYLON.MeshBuilder.CreateCylinder('prevHairTrail', {
      height: isGltf ? 0.55 : 0.30, diameter: 0.14, tessellation: 8
    }, scene);
    trail.position = new BABYLON.Vector3(0, headY - (isGltf ? 0.40 : 0.22), (isGltf ? -0.12 : -0.07));
    trail.parent   = modelRoot;
    trail.material = mat;
    trail.isPickable = false;
    return;
  } else if (hairStyle === 'tied') {
    mesh = BABYLON.MeshBuilder.CreateSphere('prevHair', { diameter: 0.20, segments: 7 }, scene);
    mesh.position = new BABYLON.Vector3(0, headY + 0.02, (isGltf ? -0.10 : -0.06));
  }

  if (!mesh) return;
  mesh.parent    = modelRoot;
  mesh.material  = mat;
  mesh.isPickable = false;
}

/** Resolve a display colour from colorId (BODY_COLORS) then raceId (RACES). */
function _resolvePreviewColor(colorId, raceId) {
  if (colorId && colorId !== 'default') {
    for (var i = 0; i < BODY_COLORS.length; i++) {
      var bc = BODY_COLORS[i];
      if (bc.id === colorId && bc.r !== null) {
        return { r: bc.r, g: bc.g, b: bc.b };
      }
    }
  }
  if (raceId && RACES[raceId]) {
    var rc = RACES[raceId];
    return { r: rc.mr, g: rc.mg, b: rc.mb };
  }
  return { r: 0.80, g: 0.70, b: 0.50 };
}
