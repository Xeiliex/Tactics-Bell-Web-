// ═══════════════════════════════════════════════════════════════════════════════
// EDITOR MANAGER
// ═══════════════════════════════════════════════════════════════════════════════
// Orchestrates the scenario editor UI and interactions.

function EditorManager(containerId) {
  this.editor = null;
  this.containerId = containerId;
}

/** Initialize the editor. */
EditorManager.prototype.init = async function() {
  console.log('🎮 [EditorManager] Initializing editor...');
  
  // Create editor instance
  this.editor = new ScenarioEditor();
  
  // Initialize 3D scene
  if (!this.editor.init('editorCanvas')) {
    console.error('❌ [EditorManager] Failed to initialize 3D scene');
    return false;
  }
  
  // Wire up UI event listeners
  this._setupUIListeners();
  
  // Initial render
  this.editor.render();
  
  console.log('✅ [EditorManager] Editor initialized');
  this._updateScenarioInfo();
  
  return true;
};

/** Set up all UI event listeners. */
EditorManager.prototype._setupUIListeners = function() {
  var self = this;
  
  var modes = {
    terrain: 'Click a tile to paint terrain.',
    brick: 'Pick the center tile of the road-facing row, or enter its coordinates.',
    windows: 'Click a tile to place a window on the selected edge.',
    units: 'Click a clear tile to place a unit. Click a marker to edit it.',
    props: 'Click a tile to place a prop. Click a marker to inspect it.'
  };
  Object.keys(modes).forEach(function (mode) {
    var button = document.getElementById('editor-btn-' + mode);
    button.onclick = function () {
      self.editor.setPaintMode(mode);
      self.editor._selectedUnit = null;
      self.editor._selectedProp = null;
      document.getElementById('editor-unit-config').replaceChildren();
      Object.keys(modes).forEach(function (otherMode) {
        var tool = document.getElementById('editor-btn-' + otherMode);
        var selected = mode === otherMode;
        tool.setAttribute('aria-pressed', String(selected));
        document.getElementById(tool.getAttribute('aria-controls')).hidden = !selected;
      });
      self._updateStatus(modes[mode]);
    };
  });
  document.getElementById('editor-brick-at').onclick = function () {
    self.editor.placeBrickBuilding(document.getElementById('editor-brick-row').valueAsNumber,
      document.getElementById('editor-brick-col').valueAsNumber);
  };
  var windowOpening = document.getElementById('editor-window-opening');
  var shutterOption = document.getElementById('editor-window-shuttered');
  windowOpening.onchange = function () {
    shutterOption.disabled = windowOpening.value === 'arrow-slit';
  };
  document.getElementById('editor-reset-view').onclick = function () {
    self.editor.resetView();
  };
  document.getElementById('editor-toggle-roofs').onclick = function () {
    self.editor.hideRoofs = !self.editor.hideRoofs;
    self.editor.updateRoofPreview();
  };
  var terrainButtons = document.querySelectorAll('.terrain-btn');
  terrainButtons.forEach(function (button) {
    button.onclick = function () {
      self.editor.setTerrainType(button.dataset.terrain);
      terrainButtons.forEach(function (other) {
        other.setAttribute('aria-pressed', String(other === button));
      });
      document.getElementById('editor-road-options').hidden = button.dataset.terrain !== 'cobblestone_road';
      self._updateStatus('Paint ' + button.textContent.toLowerCase() + ' by clicking a tile.');
    };
  });

  // ─── Unit Class Selector ───
  var unitClassSel = document.getElementById('editor-btn-class');
  if (unitClassSel) {
    unitClassSel.addEventListener('change', function(e) {
      self.editor.setUnitClass(e.target.value);
      self._updateStatus('👤 Unit class: ' + UNIT_CLASSES[e.target.value].name);
    });
  }
  
  // ─── Unit Team Selector ───
  var unitTeamSel = document.getElementById('editor-btn-team');
  if (unitTeamSel) {
    unitTeamSel.addEventListener('change', function(e) {
      self.editor.setUnitTeam(e.target.value);
      self._updateStatus('👤 Unit team: ' + TEAMS[e.target.value].name);
    });
  }
  
  // ─── Prop Type Selector ───
  var propTypeSel = document.getElementById('editor-btn-prop-type');
  if (propTypeSel) {
    propTypeSel.addEventListener('change', function(e) {
      self.editor.setPropType(e.target.value);
      self._updateStatus('Place ' + e.target.selectedOptions[0].textContent.toLowerCase() + ' by clicking a tile.');
    });
  }
  
  // ─── Objectives Button ───
  var objBtn = document.getElementById('editor-btn-objectives');
  if (objBtn) {
    objBtn.addEventListener('click', function() {
      self._showObjectivesPanel();
    });
  }
  
  // ─── AI Config Button ───
  var aiBtn = document.getElementById('editor-btn-ai');
  if (aiBtn) {
    aiBtn.addEventListener('click', function() {
      self._showAIPanel();
    });
  }
  
  // ─── Campaign Button ───
  var campaignBtn = document.getElementById('editor-btn-campaign');
  if (campaignBtn) {
    campaignBtn.addEventListener('click', function() {
      self._showCampaignPanel();
    });
  }
  
  var fileMenu = document.getElementById('editor-file-menu');
  var saved = document.getElementById('editor-saved-scenarios');
  var load = document.querySelector('.quickload-btn');
  function refreshSaved() {
    var selection = saved.value;
    var names = Object.keys(localStorage).filter(function (key) {
      return key.startsWith('scenario_');
    }).map(function (key) { return key.slice('scenario_'.length); }).sort();
    saved.replaceChildren();
    names.forEach(function (name) { saved.add(new Option(name, name)); });
    if (names.includes(selection)) saved.value = selection;
    if (!names.length) saved.add(new Option('No saved stages', ''));
    saved.disabled = load.disabled = !names.length;
  }
  fileMenu.addEventListener('toggle', function () { if (fileMenu.open) refreshSaved(); });
  fileMenu.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    fileMenu.open = false;
    fileMenu.querySelector('summary').focus();
  });
  var nameField = document.getElementById('editor-scenario-filename');
  nameField.addEventListener('input', function () {
    self.editor._scenario.name = nameField.value.trim() || 'New Scenario';
  });
  nameField.addEventListener('blur', function () { nameField.value = self.editor._scenario.name; });
  document.querySelector('.quicksave-btn').onclick = function () {
    try {
      var name = self.editor.saveScenario(self.editor._scenario.name);
      refreshSaved();
      saved.value = name;
      self._updateStatus('Saved ' + name + ' in this browser.');
    } catch (error) {
      self._updateStatus('Could not save the stage. ' + error.message);
    }
  };
  load.onclick = function () {
    try {
      if (self.editor.loadScenario(saved.value)) {
        self._showLoadedMap('Loaded ' + saved.value + '.');
        fileMenu.open = false;
        document.getElementById('editor-heading').focus();
      }
    } catch (error) {
      self._updateStatus('Could not load the stage. ' + error.message);
    }
  };
  document.querySelector('.download-btn').onclick = function () { self._downloadScenarioJSON(); };
  document.querySelector('.play-btn').onclick = function () { self._playScenario(); };

  function replaceScenario(grid, name, playerClass, enemyClass, customize) {
    var scenario = createEditorTemplate(grid, name);
    if (playerClass) scenario.units[0].classId = playerClass;
    if (enemyClass) scenario.units[1].classId = enemyClass;
    if (customize) customize(scenario);
    self.editor.setScenario(scenario, true);
    self._showLoadedMap(name + ' ready to edit or play.');
  }
  document.getElementById('editor-new-blank').onclick = function () {
    var size = Number(document.getElementById('editor-map-size').value);
    self.editor.setScenario(self.editor._createBlankScenario(size));
    self._showLoadedMap('Blank map created. Place a player and an enemy to test it.');
  };
  document.getElementById('editor-generate').onclick = function () {
    replaceScenario(generateStage(1), 'Generated Stage');
  };
  document.getElementById('editor-generate-town').onclick = function () {
    var seed = document.getElementById('editor-town-seed').valueAsNumber;
    if (!Number.isSafeInteger(seed)) { self._updateStatus('Enter a whole-number town seed.'); return; }
    var upperFloor = document.getElementById('editor-town-upper-floor').checked;
    replaceScenario(createSeededTown(seed,undefined,{upperFloor}), 'Town ' + seed);
  };
  document.getElementById('editor-generate-badlands').onclick = function () {
    var seed = document.getElementById('editor-town-seed').valueAsNumber;
    if (!Number.isSafeInteger(seed)) { self._updateStatus('Enter a whole-number town seed.'); return; }
    var upperFloor = document.getElementById('editor-town-upper-floor').checked;
    replaceScenario(createSeededTown(seed,'badlands',{upperFloor}), 'Badlands ' + seed);
  };
  document.getElementById('editor-weather').onchange = function (event) {
    self.editor._scenario.weatherId = event.target.value;
  };
  document.getElementById('editor-market-template').onclick = function () {
    var grid = createMarketGrid();
    grid.playerSpawns[0] = { row: 4, col: 4 };
    grid.enemySpawns[0] = { row: 3, col: 5 };
    replaceScenario(grid, 'Market Road', 'mage', 'archer');
  };
  document.getElementById('editor-hillside-template').onclick = function () {
    replaceScenario(createHillsideGrid(), 'Hillside House', 'archer');
  };
  document.getElementById('editor-cottage-template').onclick = function () {
    replaceScenario(createCottageGrid(),'Two-room Cottage','archer','warrior');
  };
  document.getElementById('editor-two-story-template').onclick = function () {
    replaceScenario(createCottageGrid({upperFloor:true}),'Two-story Cottage','archer','warrior');
  };
  document.getElementById('editor-window-template').onclick = function () {
    replaceScenario(createWindowDrillGrid(),'Window Drill','archer','warrior');
  };
  document.getElementById('editor-rooftop-template').onclick = function () {
    replaceScenario(createRooftopGrid(), 'Rooftop Drill', 'archer', 'mage');
  };
  document.getElementById('editor-roof-gap-template').onclick = function () {
    replaceScenario(createRooftopGrid(true), 'Roof Gap Drill', 'archer', 'mage');
  };
  document.getElementById('editor-royal-keep-template').onclick = function () {
    replaceScenario(createRoyalKeepGrid(), 'Royal Keep', 'archer', 'warrior', function (scenario) {
      Object.assign(scenario.units[0], { name: 'Traveler', gender: 'female',
        openingSpeech: 'I came for answers about the Bell. Will you let me through?' });
      Object.assign(scenario.units[1], { name: 'Gate Captain',
        openingSpeech: 'You rang it? Then the court already knows you are here.' });
      scenario.units.push({ id: 'keep-court-raider', name: 'Courtyard raider', row: 9, col: 9,
        team: 2, classId: 'warrior', race: 'human' });
    });
  };
  document.getElementById('editor-bellmarch-template').onclick = function () {
    self.editor.setScenario(createBellmarchScenario(),true);
    self._showLoadedMap('Bellmarch ready for editing or exploration.');
  };
  document.getElementById('editor-bellmarch-light').onchange = function (event) {
    if (self.editor._scenario.market?.marketSquare) lightMarketSquare(self.editor,Number(event.target.value));
  };
  document.getElementById('editor-bellmarch-graph').onclick = function () {
    var scenario = self.editor._scenario;
    if (!scenario.district) return;
    openBellmarchEditor(scenario,() => self._updateScenarioInfo(),callback => {
      self.editor._pickBellmarchLocation = callback;
      self._updateStatus('Select a tile for the active Bellmarch location.');
    });
  };
  document.getElementById('bellmarch-import').onchange = async function (event) {
    var file = event.target.files[0];
    if (!file) return;
    try {
      var scenario = JSON.parse(await file.text());
      if (!scenario.district || scenario.width !== BELLMARCH_SIZE || scenario.height !== BELLMARCH_SIZE ||
          !Array.isArray(scenario.terrain) || scenario.terrain.length !== BELLMARCH_SIZE ||
          !scenario.terrain.every(row => Array.isArray(row) && row.length === BELLMARCH_SIZE)) {
        throw new Error('Choose a 48 × 48 Bellmarch district JSON file.');
      }
      var errors = validateBellmarch(scenario);
      if (errors.length) throw new Error(errors.join(' · '));
      self.editor.setScenario(scenario,true);
      self._showLoadedMap(scenario.name + ' imported.');
    } catch (error) {
      self._updateStatus(error.message);
    } finally {
      event.target.value = '';
    }
  };
  document.getElementById('editor-close').onclick = function () {
    fileMenu.open = false;
    history.replaceState(null, '', location.pathname + location.search);
    updateEditorVisibility();
    document.querySelector('a[href="#editor"]').focus();
  };
  this.editor._unitConfigEl = document.getElementById('editor-unit-config');
  this.editor.onMapChange = function () { self._updateScenarioInfo(); };
};

EditorManager.prototype._showLoadedMap = function (message) {
  document.getElementById('editor-scenario-filename').value = this.editor._scenario.name;
  document.getElementById('editor-map-sources').open = false;
  document.getElementById('editor-settings-panel').replaceChildren();
  document.getElementById('editor-weather').value = this.editor._scenario.weatherId || 'clear';
  var seed = this.editor._scenario.market && this.editor._scenario.market.seed;
  if (Number.isSafeInteger(seed)) document.getElementById('editor-town-seed').value = seed;
  this._updateScenarioInfo();
  this._updateStatus(message);
};

EditorManager.prototype._updateScenarioInfo = function () {
  var scenario = this.editor._scenario;
  document.getElementById('editor-bellmarch-graph').hidden = !scenario.district;
  document.getElementById('editor-scenario-size').textContent = scenario.width + ' × ' + scenario.height;
  document.getElementById('editor-scenario-units').textContent = scenario.units.length +
    (scenario.units.length === 1 ? ' unit' : ' units');
};

/** Download scenario as JSON file. */
EditorManager.prototype._downloadScenarioJSON = function() {
  var scenario = this.editor._scenario;
  if (!scenario) return;
  
  var json = this.editor.getScenarioJSON();
  var blob = new Blob([json], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = (scenario.name || 'scenario') + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  
  this._updateStatus('📥 Downloaded: ' + a.download);
};

/** Play the current scenario. */
EditorManager.prototype._playScenario = function () {
  var self = this;
  try {
    var scenario = JSON.parse(this.editor.getScenarioJSON());
    var play = scenario.district ? game.playBellmarch : game.playEditorScenario;
    if (scenario.district && scenario.market?.marketSquare) {
      scenario.previewMinute = Number(document.getElementById('editor-bellmarch-light').value);
    }
    play(scenario, function () {
      self._playtesting = false;
      updateEditorVisibility();
    });
    this._playtesting = true;
    document.getElementById('editor-file-menu').open = false;
    updateEditorVisibility();
  } catch (error) {
    this._updateStatus(error.message);
  }
};

EditorManager.prototype._updateStatus = function (message) {
  document.getElementById('editor-status-text').textContent = message;
};

/** Show objectives configuration panel. */
EditorManager.prototype._showObjectivesPanel = function() {
  var scenario = this.editor._scenario;
  var objMgr = this.editor._objectiveManager;
  
  var html = '<h4>🎯 Objectives</h4>' +
    '<div style="max-height: 200px; overflow-y: auto; margin-bottom: 8px;">';
  
  if (objMgr.objectives && objMgr.objectives.length > 0) {
    objMgr.objectives.forEach(function(obj, idx) {
      html += '<div style="background: var(--workspace-bg); padding: 4px; margin: 2px 0; border-radius: 2px;">' +
        '<strong>' + obj.type.name + '</strong> (' + obj.condition + ') ' +
        '<button id="obj-del-' + idx + '" style="float: right; padding: 2px 4px; font-size: 10px;">✕</button>' +
        '</div>';
    });
  } else {
    html += '<p style="color: var(--workspace-muted); font-size: 10px;">No objectives yet. Add one below.</p>';
  }
  
  html += '</div>';
  html += '<label style="font-size: 11px; color: var(--workspace-muted);">Add Objective:</label>' +
    '<select id="obj-type-sel" style="width: 100%; padding: 4px; margin: 4px 0; background: var(--workspace-bg); color: var(--workspace-text); border: 1px solid var(--workspace-line); border-radius: 2px;">' +
    '<option value="">-- Select Type --</option>' +
    '<option value="defeat_all">Defeat All Enemies</option>' +
    '<option value="defeat_boss">Defeat Boss Unit</option>' +
    '<option value="reach_location">Reach Location</option>' +
    '<option value="turn_limit">Turn Limit</option>' +
    '<option value="protect_unit">Protect Unit</option>' +
    '<option value="occupy_region">Occupy Region</option>' +
    '</select>' +
    '<select id="obj-cond-sel" style="width: 100%; padding: 4px; margin: 4px 0; background: var(--workspace-bg); color: var(--workspace-text); border: 1px solid var(--workspace-line); border-radius: 2px;">' +
    '<option value="win">Win Condition</option>' +
    '<option value="lose">Lose Condition</option>' +
    '<option value="optional">Optional</option>' +
    '</select>' +
    '<button id="obj-add-btn" style="width: 100%; padding: 6px; background: var(--workspace-raised); color: var(--workspace-text); border: 1px solid var(--workspace-line); border-radius: 2px; cursor: pointer;">+ Add Objective</button>';
  
  var panel = document.getElementById('editor-settings-panel');
  if (panel) {
    panel.innerHTML = html;
    
    var self = this;
    var addBtn = document.getElementById('obj-add-btn');
    if (addBtn) {
      addBtn.addEventListener('click', function() {
        var typeId = document.getElementById('obj-type-sel').value;
        var condition = document.getElementById('obj-cond-sel').value;
        if (typeId) {
          objMgr.addObjective(typeId, condition, {});
          self._showObjectivesPanel();
        }
      });
    }
    
    // Delete buttons
    objMgr.objectives.forEach(function(obj, idx) {
      var delBtn = document.getElementById('obj-del-' + idx);
      if (delBtn) {
        delBtn.addEventListener('click', function() {
          objMgr.deleteObjective(obj.id);
          self._showObjectivesPanel();
        });
      }
    });
  }
};

/** Show AI configuration panel. */
EditorManager.prototype._showAIPanel = function() {
  var scenario = this.editor._scenario;
  var aiMgr = this.editor._aiManager;
  
  if (!scenario || !scenario.units || scenario.units.length === 0) {
    var panel = document.getElementById('editor-settings-panel');
    if (panel) panel.innerHTML = '<h4>🤖 AI Config</h4><p style="color: var(--workspace-muted); font-size: 10px;">No units placed yet.</p>';
    return;
  }
  
  var html = '<h4>🤖 AI Configuration</h4>';
  
  scenario.units.forEach(function(unit) {
    var aiCfg = aiMgr.getBehavior(unit.id);
    var behavior = aiCfg ? aiCfg.behavior.name : 'None';
    var difficulty = aiCfg ? aiCfg.difficulty.name : '--';
    
    html += '<div style="background: var(--workspace-bg); padding: 4px; margin: 4px 0; border-radius: 2px; font-size: 10px;">' +
      '<strong>' + unit.classId + '</strong> (Team ' + unit.team + ')<br>' +
      'Behavior: ' + behavior + ' | Difficulty: ' + difficulty + '<br>' +
      '<button id="ai-cfg-' + unit.id + '" style="width: 100%; padding: 2px; margin-top: 2px; background: var(--workspace-raised); color: var(--workspace-text); border: 1px solid var(--workspace-line); border-radius: 2px; font-size: 9px; cursor: pointer;">Configure</button>' +
      '</div>';
  });
  
  var panel = document.getElementById('editor-settings-panel');
  if (panel) {
    panel.innerHTML = html;
    
    var self = this;
    scenario.units.forEach(function(unit) {
      var btn = document.getElementById('ai-cfg-' + unit.id);
      if (btn) {
        btn.addEventListener('click', function() {
          self._configureUnitAI(unit);
        });
      }
    });
  }
};

/** Build and play a campaign from saved stage snapshots. */
EditorManager.prototype._showCampaignPanel = function () {
  var manager = this.editor._campaignManager;
  var draft = this.editor._scenario;
  var campaign = manager.getCampaign() || manager.createCampaign(draft.name + ' Campaign');
  var self = this;
  var panel = document.getElementById('editor-settings-panel');
  panel.innerHTML = [
    '<h4>Campaign Builder</h4>',
    '<label>Campaign name <input id="campaign-name" maxlength="80"></label>',
    '<div class="campaign-actions"><button id="campaign-save" type="button">Save Campaign</button>',
    '<button id="campaign-new" type="button">New Campaign</button></div>',
    '<label>Saved campaigns <select id="campaign-load-select"></select></label>',
    '<button id="campaign-load" type="button">Load Campaign</button>',
    '<p id="campaign-draft"></p><button id="campaign-add-current" type="button"></button>',
    '<label>Campaign stage <select id="campaign-stage"></select></label>',
    '<div class="campaign-actions"><button id="campaign-open" type="button">Edit Stage</button>',
    '<button id="campaign-set-start" type="button">Set as Start</button>',
    '<button id="campaign-remove" type="button">Remove from Draft</button></div>',
    '<p id="campaign-start-label"></p>',
    '<label>Next stage <select id="campaign-link-to"></select></label>',
    '<div class="campaign-actions"><button id="campaign-link" type="button">Add Route</button>',
    '<button id="campaign-unlink" type="button">Remove Route</button></div>',
    '<p id="campaign-preview-output"></p>',
    '<button id="campaign-play" type="button">Play Campaign</button>'
  ].join('');

  function field(id) { return panel.querySelector('#campaign-' + id); }
  var selected = field('stage');
  var destination = field('link-to');
  var loadSelect = field('load-select');
  var currentNode = campaign.scenarios.find(function (stage) { return stage.id === draft.campaignStageId; });
  field('name').value = campaign.name;
  field('draft').textContent = 'Current map · ' + draft.name;
  field('add-current').textContent = currentNode ? 'Update Campaign Stage' : 'Add Current Stage';
  field('name').oninput = function () { campaign.name = this.value; };
  loadSelect.add(new Option('Choose a saved campaign', ''));
  manager.listCampaignNames().forEach(function (name) { loadSelect.add(new Option(name, name)); });
  field('load').disabled = true;
  loadSelect.onchange = function () { field('load').disabled = !loadSelect.value; };

  campaign.scenarios.forEach(function (stage) { selected.add(new Option(stage.name, stage.id)); });
  if (!campaign.scenarios.length) selected.add(new Option('No stages yet', ''));
  selected.value = currentNode?.id || campaign.startScenarioId || selected.value;
  field('play').disabled = !campaign.scenarios.length;

  function showRoutes() {
    var id = selected.value;
    var start = campaign.scenarios.find(function (stage) { return stage.id === campaign.startScenarioId; });
    field('start-label').textContent = start ? 'Starts at ' + start.name : 'Add a stage to set a starting point.';
    destination.replaceChildren(new Option('Choose a destination', ''));
    campaign.scenarios.forEach(function (stage) {
      if (stage.id !== id) destination.add(new Option(stage.name, stage.id));
    });
    var next = campaign.getNextScenarios(id);
    field('preview-output').textContent = next.length ? 'Routes to ' + next.map(stage => stage.name).join(', ') :
      'No outgoing routes.';
    ['open', 'set-start', 'remove'].forEach(function (action) { field(action).disabled = !id; });
    destination.disabled = destination.options.length < 2;
    updateRouteButtons();
  }
  function updateRouteButtons() {
    var exists = campaign.getNextScenarios(selected.value).some(function (stage) {
      return stage.id === destination.value;
    });
    field('link').disabled = !destination.value || exists;
    field('unlink').disabled = !exists;
  }
  selected.onchange = showRoutes;
  destination.onchange = updateRouteButtons;
  showRoutes();

  function run(action) {
    return function () {
      try { action(); }
      catch (error) { self._updateStatus(error.message); }
    };
  }
  field('new').onclick = function () {
    manager.createCampaign(draft.name + ' Campaign');
    self._showCampaignPanel();
  };
  field('save').onclick = run(function () {
    var name = field('name').value.trim();
    if (!name) throw new Error('Enter a campaign name.');
    var errors = campaign.validate();
    if (errors.length) throw new Error(errors[0]);
    manager.saveCampaign(name);
    self._showCampaignPanel();
    self._updateStatus('Saved campaign ' + name + ' in this browser.');
  });
  field('load').onclick = run(function () {
    if (!manager.loadCampaignByName(loadSelect.value)) throw new Error('Campaign could not be loaded.');
    self._showCampaignPanel();
    self._updateStatus('Loaded campaign ' + loadSelect.value + '.');
  });
  field('add-current').onclick = run(function () {
    var snapshot = JSON.parse(self.editor.getScenarioJSON());
    buildEditorBattle(snapshot);
    var id = currentNode?.id || globalThis.crypto?.randomUUID?.() || 'stage-' + Date.now();
    draft.campaignStageId = snapshot.campaignStageId = id;
    delete snapshot.campaign;
    if (currentNode) Object.assign(currentNode, { name: draft.name, snapshot: snapshot });
    else campaign.addScenario(id, draft.name, snapshot);
    self._showCampaignPanel();
    self._updateStatus('Saved ' + draft.name + ' to the campaign draft.');
  });
  field('open').onclick = run(function () {
    var stage = campaign.getStage(selected.value);
    if (!stage) throw new Error('This stage snapshot is missing.');
    stage.campaignStageId = selected.value;
    self.editor.setScenario(stage, true);
    self._showLoadedMap('Editing ' + stage.name + '. Use Update Campaign Stage to apply changes.');
    self._showCampaignPanel();
  });
  field('set-start').onclick = function () {
    campaign.startScenarioId = selected.value;
    showRoutes();
  };
  field('remove').onclick = function () {
    campaign.removeScenario(selected.value);
    self._showCampaignPanel();
  };
  field('link').onclick = function () {
    campaign.linkScenarios(selected.value, destination.value);
    showRoutes();
  };
  field('unlink').onclick = function () {
    campaign.unlinkScenarios(selected.value, destination.value);
    showRoutes();
  };
  field('play').onclick = run(function () {
    var errors = campaign.validate();
    if (errors.length) throw new Error(errors[0]);
    var stages = new Map(campaign.scenarios.map(function (node) {
      var stage = campaign.getStage(node.id);
      if (!stage) throw new Error('Open or re-add ' + node.name + ' to restore its stage snapshot.');
      buildEditorBattle(stage);
      return [node.id, stage];
    }));
    self._playCampaignStage(campaign, stages, campaign.startScenarioId);
  });
};

EditorManager.prototype._playCampaignStage = function (campaign, stages, id) {
  var self = this;
  game.playEditorScenario(stages.get(id), function () {
    self._playtesting = false;
    updateEditorVisibility();
  }, {
    next: campaign.getNextScenarios(id),
    advance: function (nextId) { self._playCampaignStage(campaign, stages, nextId); }
  });
  this._playtesting = true;
  updateEditorVisibility();
};


/** Configure AI for a specific unit. */
EditorManager.prototype._configureUnitAI = function(unit) {
  var aiMgr = this.editor._aiManager;
  var current = aiMgr.getBehavior(unit.id);
  
  var html = '<h4>🤖 AI Config: ' + unit.classId + '</h4>' +
    '<label style="display: block; font-size: 10px; color: var(--workspace-muted); margin: 4px 0;">Behavior:</label>' +
    '<select id="ai-behavior-sel" style="width: 100%; padding: 4px; background: var(--workspace-bg); border: 1px solid var(--workspace-line); border-radius: 2px;">' +
    '<option value="">-- None --</option>' +
    '<option value="patrol" ' + (current && current.behaviorId === 'patrol' ? 'selected' : '') + '>Patrol</option>' +
    '<option value="defend" ' + (current && current.behaviorId === 'defend' ? 'selected' : '') + '>Defend</option>' +
    '<option value="aggressive" ' + (current && current.behaviorId === 'aggressive' ? 'selected' : '') + '>Aggressive</option>' +
    '<option value="passive" ' + (current && current.behaviorId === 'passive' ? 'selected' : '') + '>Passive</option>' +
    '</select>' +
    '<label style="display: block; font-size: 10px; color: var(--workspace-muted); margin: 4px 0 2px 0;">Difficulty:</label>' +
    '<select id="ai-diff-sel" style="width: 100%; padding: 4px; background: var(--workspace-bg); border: 1px solid var(--workspace-line); border-radius: 2px;">' +
    '<option value="easy" ' + (current && current.difficulty.id === 'easy' ? 'selected' : '') + '>Easy</option>' +
    '<option value="normal" ' + (current && current.difficulty.id === 'normal' ? 'selected' : '') + '>Normal</option>' +
    '<option value="hard" ' + (current && current.difficulty.id === 'hard' ? 'selected' : '') + '>Hard</option>' +
    '<option value="insane" ' + (current && current.difficulty.id === 'insane' ? 'selected' : '') + '>Insane</option>' +
    '</select>' +
    '<button id="ai-save-btn" style="width: 100%; padding: 6px; margin-top: 6px; background: var(--workspace-raised); color: var(--workspace-text); border: 1px solid var(--workspace-line); border-radius: 2px; cursor: pointer;">💾 Save AI Config</button>';
  
  var panel = document.getElementById('editor-settings-panel');
  if (panel) {
    panel.innerHTML = html;
    
    var self = this;
    document.getElementById('ai-save-btn').addEventListener('click', function() {
      var behavior = document.getElementById('ai-behavior-sel').value;
      var difficulty = document.getElementById('ai-diff-sel').value;
      
      if (behavior) {
        aiMgr.updateBehavior(unit.id, behavior, {});
        aiMgr.setDifficulty(unit.id, difficulty);
        self._updateStatus('🤖 AI configured: ' + unit.classId);
      } else {
        aiMgr.removeBehavior(unit.id);
        self._updateStatus('🤖 AI removed from unit');
      }
      self._showAIPanel();
    });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// GLOBAL EDITOR INSTANCE
// ═══════════════════════════════════════════════════════════════════════════════

var editorManager = null;

function updateEditorVisibility() {
  var editorUI = document.getElementById('editor-container');
  var visible = window.location.hash === '#editor' && !(editorManager && editorManager._playtesting);
  editorUI.hidden = !visible;
  document.getElementById('screen-title').inert = visible;
  if (typeof game !== 'undefined') {
    if (visible) game.disposeTitleBackdrop?.();
    else game.refreshTitleBackdrop?.();
  }
  if (!visible) return;
  if (!editorManager) {
    editorManager = new EditorManager('editor-container');
    editorManager.init().then(function (ready) {
      if (!ready) editorManager._updateStatus('The 3D editor could not start.');
    }).catch(function (error) { editorManager._updateStatus(error.message); });
  } else if (editorManager.editor.engine) {
    editorManager.editor.engine.resize();
  }
  document.getElementById('editor-heading').focus();
}
window.addEventListener('DOMContentLoaded', updateEditorVisibility);
window.addEventListener('hashchange', updateEditorVisibility);
