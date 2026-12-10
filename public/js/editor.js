// ═══════════════════════════════════════════════════════════════════════════════
// SCENARIO EDITOR
// ═══════════════════════════════════════════════════════════════════════════════
// Grid-based scenario builder with terrain painting, unit placement, and config.

function ScenarioEditor() {
  this.scene = null;
  this.engine = null;
  this.camera = null;
  this.grid = null;
  
  this._scenario = null;        // Current scenario being edited
  this._selectedTile = null;    // Currently selected grid tile
  this._selectedUnit = null;    // Currently selected unit
  this._selectedProp = null;    // Currently selected prop
  this._paintMode = 'terrain';  // none | terrain | units | props
  this._currentTerrain = 'grass'; // Active terrain type when painting
  this._currentTeam = 1;        // Team for new units
  this._currentClass = 'warrior'; // Class for new units
  this._currentGender = 'male'; // Gender for new units
  this._currentProp = 'barrel';  // Current prop type for placement
  
  // Phase 2 Systems
  this._objectiveManager = new ObjectiveManager();
  this._propManager = new PropManager();
  this._aiManager = new AIManager();
  this._campaignManager = new CampaignManager();
  
  // UI references
  this._terrainBrushEl = null;
  this._unitConfigEl = null;
  this._panelStatusEl = null;
}

/** Initialize the 3D scene and editor. */
ScenarioEditor.prototype.init = function(canvasId) {
  if (typeof BABYLON === 'undefined') return false;
  
  var canvas = document.getElementById(canvasId);
  if (!canvas) {
    console.error('❌ [EDITOR] Canvas not found:', canvasId);
    return false;
  }
  
  console.log('🎮 [EDITOR] Canvas found, size:', canvas.width, 'x', canvas.height);
  
  this.engine = new BABYLON.Engine(canvas, true, { preserveDrawingBuffer: true }, true);
  this.scene = new BABYLON.Scene(this.engine);
  configureStageImageProcessing(this.scene);
  createStageSky(this.scene);
  
  console.log('✅ [EDITOR] Engine and scene created');
  
  // Camera
  this.camera = new BABYLON.ArcRotateCamera(
    'editorCam', -Math.PI / 2, Math.PI / 2.8, GRID_SIZE * 1.8,
    new BABYLON.Vector3(0, 0, 0), this.scene
  );
  this.camera.lowerBetaLimit = 0.2;
  this.camera.upperBetaLimit = Math.PI / 2.1;
  this.camera.lowerRadiusLimit = 8;
  this.camera.upperRadiusLimit = GRID_SIZE * 3;
  this.camera.attachControl(canvas, true);
  
  console.log('✅ [EDITOR] Camera created and attached');
  
  // Lights
  var dirLight = new BABYLON.DirectionalLight('dir', new BABYLON.Vector3(-0.5, -1, -0.5), this.scene);
  dirLight.intensity = 1.2;
  dirLight.diffuse = new BABYLON.Color3(1, 1, 1);
  dirLight.position = new BABYLON.Vector3(15, 20, 15);
  dirLight.shadowMinZ = 0;
  dirLight.shadowMaxZ = 50;
  
  var hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), this.scene);
  hemi.intensity = 0.6;
  hemi.diffuse = new BABYLON.Color3(0.7, 0.7, 1.0);
  hemi.groundColor = new BABYLON.Color3(0.2, 0.2, 0.2);
  
  // Render loop
  var self = this;
  this.engine.runRenderLoop(function() {
    if (self.scene && canvas.clientWidth && canvas.clientHeight) self.scene.render();
  });
  
  window.addEventListener('resize', function() { self.engine.resize(); });
  
  // Create new blank scenario
  this._scenario = this._createBlankScenario();
  
  // Set up click picking for grid interaction
  this._setupGridInteraction();
  
  return true;
};

/** Create a blank scenario with a default grid. */
ScenarioEditor.prototype._createBlankScenario = function(size = GRID_SIZE) {
  return {
    width: size,
    height: size,
    name: 'New Scenario',
    terrain: Array.from({ length: size }, function () { return Array(size).fill('grass'); }),
    units: [],
    objectives: [],
    props: [],
    aiConfigs: {},
    campaign: null
  };
};

ScenarioEditor.prototype.resetView = function () {
  var camera = this.camera;
  var width = this._scenario.width;
  var aspect = Math.max(0.5, this.engine.getAspectRatio(camera));
  camera.setTarget(BABYLON.Vector3.Zero());
  camera.alpha = -Math.PI / 2;
  camera.beta = this._scenario.market?.buildings?.some(function (building) {
    return building.style === 'royal-keep';
  }) ? 0.58 : Math.PI / 2.8;
  camera.upperRadiusLimit = width * 3 * Math.max(1, 1 / aspect);
  camera.radius = width * 1.65 * Math.max(1, 1 / aspect);
  camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
  var square = this._scenario.market?.marketSquare;
  if (square) {
    this.gridToWorld = (row,col) => {
      var position = this._gridToWorld(row,col);
      return new BABYLON.Vector3(position.x,0,position.z);
    };
    focusMarketSquare(this,square.focus);
  }
};

/** Render the scenario grid and units. */
ScenarioEditor.prototype.render = function() {
  if (!this.scene) return;
  Object.values(this._marketNodes || {}).forEach(disposeMarketNode);
  this._marketNodes = null;
  
  console.log('📐 [EDITOR] Starting render...');
  
  // Clear old geometry (keep camera and lights)
  var meshesToRemove = this.scene.meshes.filter(function(m) {
    return m.name !== 'camera' && m.name !== 'stage-sky' && !m.name.includes('Light');
  });
  var materials = new Set(meshesToRemove.map(function (mesh) { return mesh.material; }).filter(Boolean));
  
  console.log('🗑️ [EDITOR] Removing', meshesToRemove.length, 'old meshes');
  
  meshesToRemove.forEach(function(m) {
    try { m.dispose(); } catch (e) {}
  });
  materials.forEach(material => {
    if (!isKeepGroundMaterial(this.scene, material) && !isMarketLookMaterial(this.scene,material)) material.dispose();
  });
  
  // Create grid
  this._renderTerrainGrid();
  this._renderUnits();
  this._renderProps();
  if (this.onMapChange) this.onMapChange();
  
  console.log('✅ [EDITOR] Render complete, total meshes:', this.scene.meshes.length);
};

/** Render terrain tiles. */
ScenarioEditor.prototype._renderTerrainGrid = function() {
  if (!this._scenario) return;
  
  var self = this;
  var terrain = this._scenario.terrain;
  var waterFlow = stageWaterRoute(this._scenario.market?.riverPath);
  this._stageWaterFlow = waterFlow;
  var tileSize = 1;
  var meadow = [];
  var centerOffset = GRID_SIZE / 2;
  
  console.log('🎨 [EDITOR] Rendering terrain grid:', terrain.length, 'x', terrain[0].length);
  
  for (var r = 0; r < terrain.length; r++) {
    for (var c = 0; c < terrain[r].length; c++) {
      var terrainType = terrain[r][c];
      
      // Create plane tile (1x1 unit)
      var tile = BABYLON.MeshBuilder.CreateGround(
        'tile_' + r + '_' + c,
        { width: tileSize, height: tileSize, subdivisions: 2 },
        self.scene
      );
      
      // Position in grid
      var worldPos = self._gridToWorld(r, c);
      tile.position = new BABYLON.Vector3(worldPos.x, stageFluid(terrainType) && terrainType !== 'ice' ? -0.065 : 0, worldPos.z);
      
      // Create material with terrain color
      var marketPaving = bellmarchMarketTile(this._scenario.market?.marketSquare,r,c) &&
        applyMarketPaving(tile,terrainType,r,c,tileSize);
      var textured = marketPaving || (this._scenario.market || ['dirt_path','riverbank'].includes(terrainType)) &&
        applyKeepGround(tile, terrainType, r, c, tileSize);
      if (!textured) {
        var color = self._getTerrainColor(terrainType);
        var mat = new BABYLON.StandardMaterial('tileMat_' + r + '_' + c, self.scene);
        mat.diffuseColor.set(0, 0, 0);
        mat.emissiveColor = color;
        mat.disableLighting = true;
        tile.material = mat;
      }
      
      // Enable picking
      tile.isPickable = true;
      tile.metadata = { 
        row: r, 
        col: c, 
        terrainType: terrainType,
        type: 'terrain'
      };
      if (terrainType === 'forest') buildStageTrees(this.scene, worldPos, tileSize);
      if (this._scenario.market && terrainType === 'grass') meadow.push(tile.position);
      var terrainAt = (rr,cc) => terrain[rr]?.[cc];
      addStageRelief(this.scene, tile, tileSize, terrainType, r, c,
        function (rr, cc) { return terrain[rr] && terrain[rr][cc] === 'mountain'; },
        waterFlow.get(r + ',' + c) || inferredWaterFlow(r,c,terrainAt), stageFluid(terrainType) ? stageShoreMask(r,c,terrainAt) : undefined);
      
      if (r === 0 && c === 0) {
        console.log('✅ [EDITOR] First tile created with metadata:', tile.metadata, 'pickable:', tile.isPickable);
      }
    }
  }
  buildKeepGrass(this.scene, meadow, tileSize);
  this._renderKitPreview();
  this.updateRoofPreview();
  
  // Draw grid lines
  this._renderGridLines();
};

ScenarioEditor.prototype._renderKitPreview = function () {
  var kit = this._scenario.market;
  if (!kit) return;
  this._kitPitch = 1;
  this._marketNodes = {};
  this.gridToWorld = function (row, col) {
    var spot = this._gridToWorld(row, col);
    return new BABYLON.Vector3(spot.x, 0, spot.z);
  };
  this._loadMarketModel = GameScene.prototype._loadMarketModel;
  this.renderMarketFeatures = GameScene.prototype.renderMarketFeatures;
  this.renderShapedWindow = GameScene.prototype.renderShapedWindow;
  this.renderRoomLoot = GameScene.prototype.renderRoomLoot;
  this._labelPassage = GameScene.prototype._labelPassage;
  this.floorVisible = GameScene.prototype.floorVisible;
  this.refreshMarketFloor = GameScene.prototype.refreshMarketFloor;
  var areas = new Map();
  (kit.areas || []).forEach(function (area) {
    area.cells.forEach(function ([row,col]) { areas.set(row + ',' + col, area.name); });
  });
  this._terrainGrid = {
    market: kit, getTile: function (row,col) { return { area: areas.get(row + ',' + col) }; }
  };
  GameScene.prototype.renderKitSurfaces.call(this,this._terrainGrid);
  var time = document.getElementById('editor-bellmarch-light');
  time.hidden = !kit.marketSquare;
  if (kit.marketSquare) lightMarketSquare(this,Number(time.value));
};

ScenarioEditor.prototype.updateRoofPreview = function () {
  var roofs = Object.entries(this._marketNodes || {}).filter(function ([key]) { return key.startsWith('roof-'); });
  var button = document.getElementById('editor-toggle-roofs');
  button.hidden = !roofs.length;
  button.textContent = this.hideRoofs ? 'Show roofs' : 'Hide roofs';
  roofs.forEach(([, roof]) => roof.setEnabled(!this.hideRoofs));
};

/** Get terrain color. */
ScenarioEditor.prototype._getTerrainColor = function(terrainType) {
  switch(terrainType) {
    case 'void': return new BABYLON.Color3(0.12, 0.14, 0.18);
    case 'stone_floor': return new BABYLON.Color3(0.31, 0.30, 0.33);
    case 'grass': return new BABYLON.Color3(0.34, 0.47, 0.33);
    case 'water': return new BABYLON.Color3(0.20, 0.41, 0.57);
    case 'shallow_water': return new BABYLON.Color3(0.21, 0.48, 0.54);
    case 'lake': return new BABYLON.Color3(0.10, 0.29, 0.39);
    case 'sand': return new BABYLON.Color3(0.64, 0.51, 0.34);
    case 'gravel_road': return new BABYLON.Color3(0.46, 0.40, 0.34);
    case 'riverbank': return new BABYLON.Color3(0.48, 0.46, 0.33);
    case 'mountain': return new BABYLON.Color3(0.43, 0.40, 0.35);
    case 'forest': return new BABYLON.Color3(0.23, 0.35, 0.28);
    case 'lava': return new BABYLON.Color3(0.71, 0.27, 0.14);
    case 'cobblestone_road': return new BABYLON.Color3(0.68, 0.53, 0.36);
    default: return new BABYLON.Color3(0.5, 0.5, 0.5);
  }
};

/** Render grid lines for visual reference. */
ScenarioEditor.prototype._renderGridLines = function() {
  var size = this._scenario.width;
  var half = size / 2;
  var lines = [];
  for (var i = 0; i <= size; i++) {
    var edge = i - half;
    lines.push([new BABYLON.Vector3(-half, 0.012, edge), new BABYLON.Vector3(half, 0.012, edge)]);
    lines.push([new BABYLON.Vector3(edge, 0.012, -half), new BABYLON.Vector3(edge, 0.012, half)]);
  }
  var grid = BABYLON.MeshBuilder.CreateLineSystem('editor-grid', { lines: lines }, this.scene);
  grid.color = BABYLON.Color3.FromHexString('#1c2420');
  grid.alpha = this._scenario.market ? 0.14 : 0.65;
  grid.isPickable = false;
};

/** Create a single terrain tile mesh. */
ScenarioEditor.prototype._createTerrainTile = function(row, col, terrainType, size) {
  // This method is now handled by _renderTerrainGrid
  // Kept for backwards compatibility
};

/** Render unit stand-ins on the grid. */
ScenarioEditor.prototype._renderUnits = function() {
  if (!this._scenario || !this._scenario.units) return;
  
  var self = this;
  this._scenario.units.forEach(function(unit, idx) {
    var pos = self._gridToWorld(unit.row, unit.col);
    
    // Create a cylinder with team color
    var cylinder = BABYLON.MeshBuilder.CreateCylinder('unit_' + idx, {
      height: 0.8, diameter: 0.5, tessellation: 12
    }, self.scene);
    cylinder.position = new BABYLON.Vector3(pos.x, 0.4, pos.z);
    
    // Team color
    var teamColor;
    switch(unit.team) {
      case 1: teamColor = new BABYLON.Color3(0.2, 0.8, 0.2); break; // Green
      case 2: teamColor = new BABYLON.Color3(1, 0.2, 0.2); break;   // Red
      default: teamColor = new BABYLON.Color3(0.2, 0.2, 0.8);       // Blue
    }
    
    var mat = new BABYLON.StandardMaterial('unitMat_' + idx, self.scene);
    mat.diffuseColor = teamColor;
    mat.specularColor.set(0.18, 0.18, 0.18);
    cylinder.material = mat;
    cylinder.metadata = { type: 'unit', unitIdx: idx };
    cylinder.isPickable = true;
  });
};

/** Render prop stand-ins on the grid. */
ScenarioEditor.prototype._renderProps = function() {
  if (!this._scenario || !this._scenario.props) return;
  
  var self = this;
  this._propManager.props.forEach(function(prop, idx) {
    var pos = self._gridToWorld(prop.gridRow, prop.gridCol);
    
    // Create a simple cube for props
    var box = BABYLON.MeshBuilder.CreateBox('prop_' + idx, {
      size: 0.6, height: 0.8
    }, self.scene);
    box.position = new BABYLON.Vector3(pos.x, 0.4, pos.z);
    
    // Prop color (brownish)
    var mat = new BABYLON.StandardMaterial('propMat_' + idx, self.scene);
    mat.diffuseColor = new BABYLON.Color3(0.6, 0.45, 0.27);
    mat.specularColor = new BABYLON.Color3(0.2, 0.2, 0.2);
    box.material = mat;
    box.metadata = { type: 'prop', propIdx: idx };
    box.isPickable = true;
  });
};

/** Convert grid coordinates to world coordinates. */
ScenarioEditor.prototype._gridToWorld = function(row, col) {
  var centerOffset = this._scenario.width / 2;
  return {
    x: col - centerOffset + 0.5,
    z: row - centerOffset + 0.5
  };
};

/** Set up mouse picking for grid and unit interaction. */
ScenarioEditor.prototype._setupGridInteraction = function() {
  var self = this;
  
  this.scene.onPointerObservable.add(function(pointerInfo) {
    if (pointerInfo.event.button !== 0) return;
    var meta = pointerInfo.pickInfo?.pickedMesh?.metadata;
    if (!meta) return;
    if (meta.type === 'terrain') self._onTerrainTileClick(meta.row, meta.col);
    else if (meta.type === 'unit') self._onUnitClick(meta.unitIdx);
    else if (meta.type === 'prop') self._onPropClick(meta.propIdx);
  }, BABYLON.PointerEventTypes.POINTERTAP);
};

/** Handle terrain tile click. */
ScenarioEditor.prototype._onTerrainTileClick = function(row, col) {
  if (this._pickBellmarchLocation) {
    var choose = this._pickBellmarchLocation;
    this._pickBellmarchLocation = null;
    choose([row,col]);
    return;
  }
  console.log('📍 [EDITOR] Terrain clicked:', row, col);
  this._selectedTile = { row: row, col: col };
  this._selectedUnit = null;
  this._selectedProp = null;
  if (this._unitConfigEl) this._unitConfigEl.replaceChildren();
  
  if (this._paintMode === 'terrain') {
    // Paint terrain
    var piece = document.getElementById('editor-road-layout').value;
    var road = this._currentTerrain === 'cobblestone_road';
    var surface = document.getElementById('editor-road-surface').value;
    var bridge = road && piece === 'bridge';
    if (bridge && !['water', 'shallow_water'].includes(this._scenario.terrain[row][col]) &&
        !(this._scenario.market && this._scenario.market.roads.some(function (road) {
          return road.bridge && road.row === row && road.col === col;
        }))) {
      document.getElementById('editor-status-text').textContent = 'Paint water before placing a bridge.';
      return;
    }
    this._scenario.terrain[row][col] = road && !bridge && surface === 'gravel' ? 'gravel_road' : this._currentTerrain;
    var market = this._scenario.market;
    if (!market && this._currentTerrain === 'cobblestone_road') {
      market = this._scenario.market = { roads: [], features: [], losses: {} };
    }
    if (market) {
      market.roads = market.roads.filter(function (road) { return road.row !== row || road.col !== col; });
      if (this._currentTerrain === 'cobblestone_road') {
        market.roads.push({ row: row, col: col,
          layout: bridge ? 'straight' : piece, bridge: bridge, surface: surface,
          rotation: Number(document.getElementById('editor-road-rotation').value) });
      }
    }
    console.log('🎨 [EDITOR] Painted', this._currentTerrain, 'at', row, col);
    this.render();
  } else if (this._paintMode === 'units') {
    // Place unit
    this._placeUnitAt(row, col);
  } else if (this._paintMode === 'props') {
    // Place prop
    this._placePropAt(row, col);
  } else if (this._paintMode === 'brick') {
    this.placeBrickBuilding(row, col);
  } else if (this._paintMode === 'windows') {
    var opening = document.getElementById('editor-window-opening').value;
    var direction = Number(document.getElementById('editor-window-facing').value);
    var placedWindow = placeWindowEdge(this._scenario,row,col,direction,opening,
      document.getElementById('editor-window-shuttered').checked);
    document.getElementById('editor-status-text').textContent = placedWindow ? 'Window placed.' :
      'Choose an edge between two usable tiles on the same floor. Windows can replace walls, not doors or fences.';
    if (placedWindow) this.render();
  }
};

ScenarioEditor.prototype.placeBrickBuilding = function (row, col) {
  var terrain = this._scenario.terrain[row] && this._scenario.terrain[row][col];
  var market = this._scenario.market || { roads: [], floors: [], features: [], losses: {},
    wind: { direction: 1, strength: 0.65 } };
  var status = document.getElementById('editor-status-text');
  var facing = document.getElementById('editor-door-facing').value;
  var direction = facing === 'auto' ? null : Number(facing);
  var grid = this._scenario.terrain;
  function walkable(r, c) {
    var type = grid[r] && grid[r][c];
    return !!(type && TERRAIN[type.toUpperCase()] && TERRAIN[type.toUpperCase()].passable);
  }
  var footprint = document.getElementById('editor-brick-footprint').value;
  var houseMode = footprint !== 'cottage';
  var units = this._scenario.units;
  var props = this._propManager;
  var options = {
    royalKeep: footprint === 'keep',
    typeId: footprint === 'two-room-cottage' ? footprint : undefined,
    closedDoors: true,
    backDoor: document.getElementById('editor-back-door').checked,
    fence: document.getElementById('editor-yard-fence').checked,
    isBuildable: function (r, c) {
      return ['grass', 'dirt_path', 'sand'].includes(grid[r]?.[c]) &&
        !units.some(function (unit) { return unit.row === r && unit.col === c; }) && !props.getPropAt(r,c);
    }
  };
  var placed = houseMode ? stampTownHouse(market, this._scenario.width, row, col, direction, walkable, options) :
    options.isBuildable(row, col) && stampTownBuilding(market, this._scenario.width, row, col, direction, walkable, options);
  if (!placed) {
    status.textContent = options.royalKeep ? 'The keep needs a clear 5 × 3 footprint and a walkable door approach.' :
      options.typeId ? 'The two-room cottage needs a clear 5 × 4 footprint and a walkable door approach.' :
      houseMode ? 'The house needs six clear tiles and a walkable door approach.' :
      'Choose a clear grass, sand, or dirt lot with walkable ground at the door.';
    return;
  }
  this._scenario.market = market;
  direction = houseMode ? placed.direction : market.floors.at(-1).doorDirection;
  status.textContent = (options.royalKeep ? 'Royal keep' : options.typeId ? 'Two-room cottage' : houseMode ? 'Two-room house' : 'Brick cottage') +
    ' placed at ' + row + ', ' + col +
    ' with a ' + ['north', 'east', 'south', 'west'][direction] + '-facing door.' +
    (document.getElementById('editor-yard-fence').checked && !market.features.some(function (item) {
      return item.id === 'fence-' + row + '-' + col;
    }) ? ' The yard edge is reserved, so no fence was placed.' : '');
  this.render();
};

/** Handle unit click. */
ScenarioEditor.prototype._onUnitClick = function(unitIdx) {
  console.log('👤 [EDITOR] Unit clicked:', unitIdx);
  this._selectedUnit = this._scenario.units[unitIdx];
  this._selectedTile = null;
  this._selectedProp = null;
  this._updateUnitConfigPanel();
};

/** Place a new prop at grid position. */
ScenarioEditor.prototype._placePropAt = function(row, col) {
  if (this._propManager.getPropAt(row, col)) return;
  this._propManager.addProp(row, col, this._currentProp);
  this.render();
};

/** Handle prop click. */
ScenarioEditor.prototype._onPropClick = function(propIdx) {
  console.log('📦 [EDITOR] Prop clicked:', propIdx);
  this._selectedProp = this._propManager.props[propIdx];
  this._selectedTile = null;
  this._selectedUnit = null;
  this._updatePropConfigPanel();
};

/** Place a new unit at grid position. */
ScenarioEditor.prototype._placeUnitAt = function(row, col) {
  var terrain = TERRAIN[this._scenario.terrain[row][col].toUpperCase()];
  if (!terrain.passable || this._scenario.units.some(function (unit) {
    return unit.row === row && unit.col === col;
  })) {
    document.getElementById('editor-status-text').textContent = 'Place units on clear, walkable tiles.';
    return;
  }
  var unit = {
    id: 'unit_' + Date.now(),
    row: row,
    col: col,
    classId: this._currentClass,
    gender: this._currentGender,
    team: this._currentTeam,
    race: 'human',
    backgroundId: 'soldier',
    colorId: 'default'
  };
  
  this._scenario.units.push(unit);
  console.log('✅ [EDITOR] Placed unit:', unit);
  this.render();
};

/** Update the unit configuration panel with selected unit info. */
ScenarioEditor.prototype._updateUnitConfigPanel = function() {
  if (!this._selectedUnit || !this._unitConfigEl) return;
  
  var unit = this._selectedUnit;
  
  // Build HTML for unit config
  var html = '<h4>Unit Configuration</h4>' +
    '<p>Row ' + unit.row + ', column ' + unit.col + '</p>' +
    '<label>Class: <select id="editor-unit-class">' +
      '<option value="warrior" ' + (unit.classId === 'warrior' ? 'selected' : '') + '>Warrior</option>' +
      '<option value="mage" ' + (unit.classId === 'mage' ? 'selected' : '') + '>Mage</option>' +
      '<option value="archer" ' + (unit.classId === 'archer' ? 'selected' : '') + '>Archer</option>' +
      '<option value="healer" ' + (unit.classId === 'healer' ? 'selected' : '') + '>Healer</option>' +
    '</select></label>' +
    '<label>Gender: <select id="editor-unit-gender">' +
      '<option value="male" ' + (unit.gender === 'male' ? 'selected' : '') + '>Male</option>' +
      '<option value="female" ' + (unit.gender === 'female' ? 'selected' : '') + '>Female</option>' +
    '</select></label>' +
    '<label>Team: <select id="editor-unit-team">' +
      '<option value="1" ' + (unit.team === 1 ? 'selected' : '') + '>Team 1 (Player)</option>' +
      '<option value="2" ' + (unit.team === 2 ? 'selected' : '') + '>Team 2 (Enemy)</option>' +
      '<option value="3" ' + (unit.team === 3 ? 'selected' : '') + '>AI ally · Team 3</option>' +
    '</select></label>' +
    '<label>Opening speech <textarea id="editor-unit-speech" maxlength="160" rows="2"></textarea></label>' +
    '<button id="editor-delete-unit">🗑️ Delete Unit</button>';
  
  this._unitConfigEl.innerHTML = html;
  var openingSpeech = document.getElementById('editor-unit-speech');
  openingSpeech.value = unit.openingSpeech || '';
  openingSpeech.addEventListener('input', function () { unit.openingSpeech = openingSpeech.value; });
  
  // Attach event handlers
  var self = this;
  
  document.getElementById('editor-unit-class').addEventListener('change', function(e) {
    unit.classId = e.target.value;
    self.render();
  });
  
  document.getElementById('editor-unit-gender').addEventListener('change', function(e) {
    unit.gender = e.target.value;
    self.render();
  });
  
  document.getElementById('editor-unit-team').addEventListener('change', function(e) {
    unit.team = parseInt(e.target.value);
    self.render();
  });
  
  document.getElementById('editor-delete-unit').addEventListener('click', function() {
    var idx = self._scenario.units.indexOf(unit);
    if (idx > -1) {
      self._scenario.units.splice(idx, 1);
      console.log('🗑️ [EDITOR] Deleted unit');
      self._selectedUnit = null;
      self.render();
      self._unitConfigEl.innerHTML = '';
    }
  });
};

/** Update the prop configuration panel with selected prop info. */
ScenarioEditor.prototype._updatePropConfigPanel = function() {
  var prop = this._selectedProp;
  var panel = this._unitConfigEl;
  if (!prop || !panel) return;
  var title = document.createElement('h4');
  title.textContent = prop.type.name;
  var info = document.createElement('p');
  info.textContent = 'Row ' + prop.gridRow + ', column ' + prop.gridCol + ' · Editor prop';
  var remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = 'Remove prop';
  remove.onclick = () => {
    this._propManager.deleteProp(prop.id);
    this._selectedProp = null;
    panel.replaceChildren();
    this.render();
  };
  panel.replaceChildren(title, info, remove);
};

/** Set the paint mode. */
ScenarioEditor.prototype.setPaintMode = function(mode) {
  this._paintMode = mode;
  console.log('🎨 [EDITOR] Paint mode:', mode);
};

/** Set the current terrain type for painting. */
ScenarioEditor.prototype.setTerrainType = function(terrainType) {
  this._currentTerrain = terrainType;
  console.log('🎨 [EDITOR] Terrain type:', terrainType);
};

/** Set the current unit class for placement. */
ScenarioEditor.prototype.setUnitClass = function(classId) {
  this._currentClass = classId;
  console.log('👤 [EDITOR] Unit class:', classId);
};

/** Set the current unit team for placement. */
ScenarioEditor.prototype.setUnitTeam = function(teamId) {
  this._currentTeam = parseInt(teamId);
  console.log('👤 [EDITOR] Unit team:', teamId);
};

/** Set the current prop type for placement. */
ScenarioEditor.prototype.setPropType = function(propTypeId) {
  this._currentProp = propTypeId;
  console.log('📦 [EDITOR] Prop type:', propTypeId);
};

/** Save scenario to localStorage. */
ScenarioEditor.prototype.saveScenario = function(name) {
  if (!this._scenario) return;
  
  this._scenario.name = name || 'Scenario_' + Date.now();
  this._scenario.objectives = this._objectiveManager.toJSON();
  this._scenario.props = this._propManager.toJSON();
  this._scenario.aiConfigs = this._aiManager.toJSON();
  this._scenario.campaign = this._campaignManager.getCampaign()
    ? this._campaignManager.getCampaign().toJSON()
    : null;
  
  var json = JSON.stringify(this._scenario);
  localStorage.setItem('scenario_' + this._scenario.name, json);
  
  console.log('💾 [EDITOR] Saved scenario:', this._scenario.name);
  return this._scenario.name;
};

/** Load scenario from localStorage. */
ScenarioEditor.prototype.loadScenario = function(name) {
  var json = localStorage.getItem('scenario_' + name);
  if (!json) {
    console.error('❌ [EDITOR] Scenario not found:', name);
    return null;
  }
  
  this.setScenario(JSON.parse(json), !!this._campaignManager.getCampaign());
  return this._scenario;
};

ScenarioEditor.prototype.setScenario = function (scenario, preserveCampaign) {
  this._pickBellmarchLocation = null;
  if (!scenario.market?.marketSquare && this._scenario?.market?.marketSquare) {
    this.scene.fogMode = BABYLON.Scene.FOGMODE_NONE;
    updateStageSky(this.scene, false);
    var sun = this.scene.getLightByName('dir'), sky = this.scene.getLightByName('hemi');
    sun.direction.set(-.5,-1,-.5);
    sun.diffuse.set(1,1,1);
    sun.intensity = 1.2;
    sky.diffuse.set(.7,.7,1);
    sky.intensity = .6;
    document.getElementById('editor-bellmarch-light').hidden = true;
  }
  scenario.units = scenario.units.map(function ({ gridRow, gridCol, ...unit }) {
    return Object.assign(unit, { row: unit.row ?? gridRow, col: unit.col ?? gridCol });
  });
  this._scenario = scenario;
  this._selectedTile = this._selectedUnit = this._selectedProp = null;
  if (this._unitConfigEl) this._unitConfigEl.replaceChildren();
  this._objectiveManager.fromJSON(this._scenario.objectives || []);
  this._propManager.fromJSON(this._scenario.props || []);
  this._aiManager.fromJSON(this._scenario.aiConfigs || {});
  if (!preserveCampaign && this._scenario.campaign) {
    this._campaignManager.loadCampaign(CampaignSequence.fromJSON(this._scenario.campaign));
  } else if (!preserveCampaign) {
    this._campaignManager.currentCampaign = null;
  }
  
  this.resetView();
  this.render();
};

/** Get scenario as JSON. */
ScenarioEditor.prototype.getScenarioJSON = function() {
  if (!this._scenario) return '{}';
  this._scenario.objectives = this._objectiveManager.toJSON();
  this._scenario.props = this._propManager.toJSON();
  this._scenario.aiConfigs = this._aiManager.toJSON();
  this._scenario.campaign = this._campaignManager.getCampaign()
    ? this._campaignManager.getCampaign().toJSON()
    : null;
  return JSON.stringify(this._scenario, null, 2);
};

/** Start playing the current scenario. */
ScenarioEditor.prototype.playScenario = function() {
  if (!this._scenario) {
    console.error('❌ [EDITOR] No scenario to play');
    return;
  }
  
  console.log('▶️ [EDITOR] Starting scenario playback...');
  // This will be handled by the game controller
  return this._scenario;
};
