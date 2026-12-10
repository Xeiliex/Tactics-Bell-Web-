/* jshint esversion: 6 */
'use strict';

// ═══════════════════════════════════════
//  GAME — main state machine & wiring
// ═══════════════════════════════════════

var game = (function () {

  var g = {
    selectedRace:       null,
    selectedClass:      null,
    partyConfig:        null,   // Array of 3 party-member config objects
    stage:              1,
    gold:               0,      // Player's gold (used for reclassing)
    stash:              [],
    supplyStock:        null,
    loot:               typeof LootManager === 'function' ? new LootManager() : null,
    player:             null,   // Character — the player's hero
    allies:             [],     // Character[] — CPU allies
    enemies:            [],     // Character[] — enemies
    grid:               null,   // Grid
    scene:              null,   // GameScene
    combat:             null,   // Combat
    ui:                 null,   // GameUI
    weather:            null,   // current WEATHER_TYPES entry
    story:              null,   // StoryManager — set when story mode is active
    npc:                null,   // NPCManager — dialogue and NPC state
    bellmarchStakesKnown: false,
    district:           null,
    _pendingSave:       null,   // Temporary holder for continue-game restore data
    multiplayerActive:  false,  // true while a multiplayer battle is running
    multiplayerIdx:     -1,     // 0 = host, 1 = guest
  };

  // ─── Local save helpers ──────────────────────────────────────────────────────

  var SAVE_KEY = 'tactics-bell-save';

  // Fraction of hero EXP granted to surviving allies after a battle.
  var ALLY_EXP_SHARE = 0.75;

  // Gold awarded per stage cleared (scales with stage number).
  function _goldRewardForStage(stage) {
    return 10 + stage * 5;
  }

  /**
   * Compute a simple djb2-style checksum for lightweight tamper detection.
   * Note: this deters casual editing via DevTools but is not a cryptographic
   * guarantee — a determined user could recalculate the checksum from the
   * visible source code.
   * @param {string} str
   * @returns {number}
   */
  function _computeChecksum(str) {
    var hash = 5381;
    for (var i = 0; i < str.length; i++) {
      hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0;
    }
    return hash;
  }

  /**
   * Encode save data as a Base64 blob with an embedded checksum so the stored
   * value is not plain, human-readable JSON and casual tampering is detectable.
   * @param {object} data
   * @returns {string}
   */
  function _encodeSave(data) {
    var json     = JSON.stringify(data);
    var checksum = _computeChecksum(json);
    var payload  = JSON.stringify({ d: json, c: checksum });
    var bytes    = new TextEncoder().encode(payload);
    return btoa(String.fromCharCode.apply(null, bytes));
  }

  /**
   * Decode a save blob produced by _encodeSave.  Returns null if the value
   * cannot be decoded or the checksum does not match (i.e. tampered).
   * @param {string} raw
   * @returns {object|null}
   */
  function _decodeSave(raw) {
    try {
      var bytes   = Uint8Array.from(atob(raw), function (c) { return c.charCodeAt(0); });
      var payload = JSON.parse(new TextDecoder().decode(bytes));
      if (!payload || typeof payload.d !== 'string' || typeof payload.c !== 'number') return null;
      if (_computeChecksum(payload.d) !== payload.c) return null;
      return JSON.parse(payload.d);
    } catch (e) {
      return null;
    }
  }

  function saveProgress() {
    if (!g.player) return;
    try {
      var data = { stage: g.stage, gold: g.gold || 0, stash: copyInventory(g.stash), supplyStock: g.supplyStock,
        npc: g.npc?.saveState(), bellmarchStakesKnown: !!g.bellmarchStakesKnown,
        storyChapter: g.story ? g.story.getChapterIndex() : null };
      if (g.rumors) data.rumors = g.rumors.saveState();
      if (g.district && !g.district.returnToEditor) {
        data.bellmarch = bellmarchCopy(g.district.state);
        data.bellmarch.story = !!g.story;
        data.bellmarch.storyChapter = g.story?.getChapterIndex() ?? null;
      }
      data.party = [g.player].concat(g.allies).map(function (unit, i) {
        return {
          name:         unit.name,
          race:         unit.race,
          classId:      unit.classId,
          backgroundId: unit.backgroundId,
          gender:       unit.gender,
          hairStyle:    unit.hairStyle,
          hairColor:    unit.hairColor,
          colorId:      g.partyConfig?.[i]?.colorId || 'default',
          level:        unit.level,
          exp:          unit.exp,
          hp:           unit.hp,
          inventory:    copyInventory(unit.inventory),
          equipped:     Object.assign({}, unit.equipped)
        };
      });
      var encoded = _encodeSave(data);
      localStorage.setItem(SAVE_KEY, encoded);
      // Also persist to the cloud when the player is signed in (fire-and-forget).
      if (typeof auth !== 'undefined' && auth.getUser()) {
        auth.saveToCloud(encoded);
      }
    } catch (e) {
      // localStorage not available in this environment
    }
  }

  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      return raw ? _decodeSave(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (e) {}
  }

  function _updateContinueButton() {
    var btn = document.getElementById('btn-continue-game');
    if (!btn) return;
    if (loadSave() !== null) {
      var wasHidden = btn.classList.contains('hidden');
      btn.classList.remove('hidden');
      if (wasHidden) {
        anime({ targets: btn, scale: [0.8, 1], opacity: [0, 1], duration: 500, easing: 'easeOutBack', delay: 200 });
      }
    } else {
      btn.classList.add('hidden');
    }
  }

  function disposeTitleBackdrop() {
    var backdrop = g._titleBackdrop;
    if (!backdrop) return;
    g._titleBackdrop = null;
    backdrop.scene.dispose();
    backdrop.canvas.hidden = true;
    document.getElementById('screen-title').classList.remove('has-live-town');
  }

  function refreshTitleBackdrop() {
    var title = document.getElementById('screen-title');
    var canvas = document.getElementById('title-bg-canvas');
    if (!canvas || typeof BABYLON === 'undefined' || GRAPHICS_QUALITY === 'low' ||
        title.classList.contains('hidden') || window.location.hash === '#editor' || g.scene?.engine || g.district?.scene?.engine) {
      disposeTitleBackdrop();
      return;
    }
    if (g._titleBackdrop) return;
    var savedGame = loadSave();
    var scenario = createBellmarchScenario();
    var saved = savedGame?.bellmarch;
    if (!saved || saved.id !== scenario.district.id || !Number.isFinite(saved.minute) ||
        !Array.isArray(saved.party) || !saved.party.length ||
        !saved.party.every(cell => Array.isArray(cell) && cell.length === 2 && cell.every(Number.isInteger) &&
          cell.every(value => value >= 0 && value < scenario.width))) saved = null;
    var members = (saved && savedGame.party?.length ? savedGame.party : [
      {name:'Traveler',race:'human',classId:'mage',gender:'female',inventory:['healing-potion']},
      ALLY_PRESETS[0],ALLY_PRESETS[1]
    ]).map((config,index) => {
      var unit = createPartyMember({...config,isPlayer:index === 0,isAlly:index > 0});
      if (saved && Number.isFinite(config.hp)) unit.hp = config.hp;
      return unit;
    });
    var preview = new BellmarchSession({player:members[0],allies:members.slice(1)},scenario,saved || {minute:1095});
    canvas.hidden = false;
    canvas.classList.add('warming-town');
    var scene = new GameScene();
    try {
      scene.init('title-bg-canvas',{district:true,backdrop:true});
      if (!scene.engine) { canvas.hidden = true; return; }
      preview.prepareGrid();
      scene.renderGrid(preview.grid);
      scene.renderUnits(preview.visibleUnits(),{hideWeapons:true});
      lightMarketSquare(scene,preview.state.minute % BELLMARCH_DAY);
      var cell = saved ? preview.state.party[0] : scenario.market.marketSquare.focus;
      Object.assign(scene.camera,{alpha:-2.45,beta:.78,radius:18});
      scene.camera.setTarget(scene.gridToWorld(...cell));
      var orbit = scene.scene.onBeforeRenderObservable.add(() => {
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          scene.camera.alpha += .0014*Math.min(scene.engine.getDeltaTime(),50)/(1000/60);
        }
      });
      g._titleBackdrop = {scene,canvas,preview,orbit,saved};
      var backdrop = g._titleBackdrop;
      scene.whenTownReady().then(() => {
        if (g._titleBackdrop !== backdrop) return;
        canvas.classList.remove('warming-town');
        title.classList.add('has-live-town');
      });
    } catch (error) {
      scene.dispose();
      canvas.hidden = true;
      console.warn('Could not render the title town',error);
    }
  }

  function startInstantDemo() {
    g.stage = 1;
    g.player = null;
    g.allies = [];
    g.story = new StoryManager(g);
    g.npc = new NPCManager(g);
    g.rumors = new RumorManager(g);
    g.gold = 15;
    g.stash = [];
    g.supplyStock = null;
    g._pendingSave = null;
    g.partyConfig = [
      {name:'Alina',race:'human',classId:'mage',gender:'female',hairStyle:'long',
        hairColor:'auburn',backgroundId:'wanderer',inventory:['stillbell','healing-potion']},
      {name:'Sareth',race:'human',classId:'archer'},
      {name:'Ser Garren',race:'human',classId:'warrior'},
      {name:'Vespera',race:'human',classId:'mage',gender:'female',hairStyle:'long'}
    ];
    g.story.startStory(0);
  }

  // ─── Boot ───────────────────────────────────────────────────────────────────

  function init() {
    g.ui = new GameUI(g);
    g.npc = new NPCManager(g);
    g.rumors = new RumorManager(g);
    g.loot = new LootManager();
    if (typeof fetch === 'function') fetch('data/items.json').then(response => response.ok ? response.json() : null)
      .then(catalog => { if (catalog) g.loot.loadCatalog(catalog); }).catch(() => {});
    g.ui.showTitleScreen();
    _updateContinueButton();
    refreshTitleBackdrop();

    // Defer button listener attachment to next animation frame
    // to ensure loading screen is hidden and DOM is fully settled
    requestAnimationFrame(function () {
      _attachButtonListeners();
    });

    // Graphics quality toggle (title screen)
    (function () {
      var btn = document.getElementById('btn-gfx-toggle');
      if (!btn) return;
      function updateBtn() {
        var isHigh = (typeof GRAPHICS_QUALITY === 'undefined' || GRAPHICS_QUALITY !== 'low');
        btn.textContent = isHigh ? 'Graphics · High' : 'Graphics · Low';
        btn.title = isHigh ? 'Switch to low graphics quality' : 'Switch to high graphics quality';
      }
      btn.addEventListener('click', function () {
        GRAPHICS_QUALITY = (GRAPHICS_QUALITY === 'low') ? 'high' : 'low';
        try { localStorage.setItem('tactics-bell-gfx', GRAPHICS_QUALITY); } catch (e) {}
        updateBtn();
        refreshTitleBackdrop();
      });
      updateBtn();
    }());

    // Fullscreen toggle
    (function () {
      var btn = document.getElementById('btn-fullscreen');
      if (!btn) return;

      function updateIcon() {
        var inFs = !!document.fullscreenElement;
        // ⛶ = enter fullscreen, ✕-like symbol for exit
        btn.innerHTML  = inFs ? '&#x2716;&#xFE0E;' : '&#x26F6;';
        btn.title      = inFs ? 'Exit Fullscreen' : 'Enter Fullscreen';
        btn.setAttribute('aria-label', btn.title);
      }

      btn.addEventListener('click', function () {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(function (err) {
            console.warn('Fullscreen request failed:', err.message);
          });
        } else {
          document.exitFullscreen();
        }
      });

      document.addEventListener('fullscreenchange', updateIcon);
      updateIcon();
    }());
  }

  /**
   * Attach all button event listeners.
   * This is deferred to after init() to ensure loading screen is hidden
   * and DOM is fully settled before attaching listeners.
   */
  function _attachButtonListeners() {
    // Helper function to safely get button and log if missing
    function getBtn(id) {
      var btn = document.getElementById(id);
      if (!btn) console.warn('Button element missing: ' + id);
      return btn;
    }

    // Title → Create
    var btn = getBtn('btn-new-game');
    if (btn) {
      btn.addEventListener('click', function () {
        clearSave();
        g.stage       = 1;
        g.player      = null;
        g.partyConfig = null;
        g.story       = null;
        g.npc         = new NPCManager(g);
        g.bellmarchStakesKnown = false;
        g.ui.showPartyChoiceScreen();
      });
    }

    getBtn('btn-instant-demo')?.addEventListener('click',startInstantDemo);

    // Title → Story Mode
    btn = getBtn('btn-story-mode');
    if (btn) {
      btn.addEventListener('click', function () {
        g.stage       = 1;
        g.player      = null;
        g.partyConfig = null;
        g.story       = new StoryManager(g);
        g.npc         = new NPCManager(g);
        g.rumors      = new RumorManager(g);
        g.bellmarchStakesKnown = false;
        g.gold        = 15;
        g.stash       = [];
        g.supplyStock = null;
        g.ui.showCreateScreen();
      });
    }

    btn = getBtn('btn-bellmarch');
    if (btn) btn.addEventListener('click', function () {
      if (loadSave()?.bellmarch && g._titleBackdrop?.saved) document.getElementById('btn-continue-game').click();
      else openBellmarchDemo();
    });

    // Title → Quick Match
    btn = getBtn('btn-quick-match');
    if (btn) {
      btn.addEventListener('click', function () {
        clearSave();
        g.stage  = 1;
        g.player = null;
        _startQuickMatch();
      });
    }

    // Title → Multiplayer
    btn = getBtn('btn-multiplayer');
    if (btn) {
      btn.addEventListener('click', function () {
        g.ui.showScreen('screen-lobby');
        _initLobbyUI();
      });
    }

    // Title → Continue
    btn = getBtn('btn-continue-game');
    if (btn) {
      btn.addEventListener('click', function () {
        var save = loadSave();
        if (!save) return;
        g.stage = save.stage;
        g.gold  = save.gold || 0;
        g.stash = copyInventory(save.stash);
        g.supplyStock = save.supplyStock ?? null;
        g.npc = new NPCManager(g);
        g.npc.loadState(save.npc || save.npcs);
        g.rumors = new RumorManager(g);
        g.rumors.loadState(save.rumors);
        var legacyChapter = save.story?.chapter;
        g.bellmarchStakesKnown = !!save.bellmarchStakesKnown;
        var savedChapter = save.bellmarch?.story
          ? (Number.isInteger(save.bellmarch.storyChapter) ? save.bellmarch.storyChapter :
            Number.isInteger(save.storyChapter) ? save.storyChapter : (legacyChapter ?? 3))
          : save.bellmarch ? null : (save.storyChapter ?? legacyChapter);
        g.story = Number.isInteger(savedChapter) && savedChapter >= 0 &&
          savedChapter < STORY_CHAPTERS.length ? new StoryManager(g) : null;
        if (g.story) g.story.restoreChapter(savedChapter);

        if (save.party && save.party.length > 0) {
          g.partyConfig = save.party.map(function (m) {
            return {
              name:         m.name         || 'Adventurer',
              race:         m.race,
              classId:      m.classId,
              backgroundId: m.backgroundId || null,
              gender:       m.gender       || 'male',
              hairStyle:    m.hairStyle    || 'none',
              hairColor:    m.hairColor    || 'dark',
              colorId:      m.colorId      || 'default',
              level:        m.level        || 1,
              exp:          m.exp          || 0,
              hp:           m.hp           || 0,
              inventory:    copyInventory(m.inventory),
              equipped:     m.equipped
            };
          });
        } else if (save.race) {
          // Legacy single-hero save: synthesise a partyConfig
          var legacyParty = [
            { name: 'Hero', race: save.race, classId: save.classId, backgroundId: null, colorId: 'default',
              level: save.level || 1, exp: save.exp || 0, hp: save.hp || 0, inventory: copyInventory(save.inventory) }
          ];
          for (var lp = 0; lp < 2 && lp < ALLY_PRESETS.length; lp++) {
            legacyParty.push({ name: ALLY_PRESETS[lp].name, race: ALLY_PRESETS[lp].race, classId: ALLY_PRESETS[lp].classId, backgroundId: null, colorId: 'default', level: save.level || 1, exp: 0, hp: 0 });
          }
          g.partyConfig = legacyParty;
        } else {
          return;
        }

        g._pendingSave = save;
        if (save.bellmarch) _setupBattle(false);
        else startBattle(false);
      });
    }

    // Party Choice → Back to Title
    btn = getBtn('btn-party-back');
    if (btn) {
      btn.addEventListener('click', function () {
        if (g.ui) g.ui.showTitleScreen();
      });
    }

    // Party Review → Recreate
    btn = getBtn('btn-review-back');
    if (btn) {
      btn.addEventListener('click', function () {
        // Restart wizard at step 0, member 0, preserving existing choices
        if (g.story) {
          g.ui.showCreateScreen();
        } else {
          // For non-story mode, go back to the party choice screen
          g.ui.showPartyChoiceScreen();
        }
      });
    }

    // Party Review → Battle
    btn = getBtn('btn-start-battle');
    if (btn) {
      btn.addEventListener('click', function () {
        if (!g.partyConfig || !g.partyConfig[0] || !g.partyConfig[0].race || !g.partyConfig[0].classId) {
          return;
        }
        // The confirmation dialog was removed; proceed directly to battle.
        // g.ui.showBattleConfirmScreen(g.stage, g.story);
        if (g.story) g.story.startStory(0);
        else startBattle(true);
      });
    }

    // Battle actions
    btn = getBtn('btn-move');
    if (btn) {
      btn.addEventListener('click', function () {
        if (g.combat) g.combat.beginMove(g.combat.currentUnit());
      });
    }
    btn = getBtn('btn-attack');
    if (btn) {
      btn.addEventListener('click', function () {
        if (g.combat) g.combat.beginTargeting(null);
      });
    }

    btn = getBtn('btn-skill');
    if (btn) {
      btn.addEventListener('click', function () {
        if (!g.combat) return;
        var unit = g.combat.currentUnit();
        if (!unit) return;
        g.ui.showSkillMenu(unit, function (skill) {
          g.combat.beginTargeting(skill);
        });
      });
    }

    btn = getBtn('btn-wait');
    if (btn) {
      btn.addEventListener('click', function () {
        if (g.combat) g.combat.doWait();
      });
    }
    btn = getBtn('btn-hide-brush');
    if (btn) btn.addEventListener('click', function () { if (g.combat) g.combat.hideInBrush(); });
    getBtn('btn-loot-container').onclick = function () {
      if (g.combat) g.combat.takeWorldItem(g.combat.currentUnit());
    };
    getBtn('btn-throw-potion').onclick = function () {
      if (g.combat) g.combat.beginPotionThrow();
    };
    getBtn('btn-cancel-potion').onclick = function () {
      var combat = g.combat;
      if (!combat || (!combat.aimingPotion && !combat.windowAim)) return;
      combat.windowAim = null;
      combat.aimingPotion = false;
      combat.targetableTiles = [];
      combat.state = COMBAT_STATE.PLAYER_ACTION;
      combat.scene.clearHighlights();
      if (combat.onTargeting) combat.onTargeting([]);
      g.ui.setPotionAiming(false);
      g.ui.showActionMenu(combat.currentUnit());
    };

    btn = getBtn('btn-cancel-action');
    if (btn) {
      btn.addEventListener('click', function () {
        if (!g.combat) return;
        g.combat.state = COMBAT_STATE.PLAYER_SELECT;
        g.ui.hideActionMenu();
        g.ui.showMessage('Action cancelled. Select a unit.');
        g.scene.clearHighlights();
      });
    }

    btn = getBtn('btn-cancel-skill');
    if (btn) {
      btn.addEventListener('click', function () {
        if (!g.combat) return;
        g.ui.hideSkillMenu();
        var unit = g.combat.currentUnit();
        if (unit) g.ui.showActionMenu(unit);
      });
    }
  }

  // ─── Start / restart battle ──────────────────────────────────────────────────

  function startBattle(isNewGame) {
    // Start (or keep running) the memory monitor while a battle is active.
    // The warning fires if used JS heap exceeds 75 % of the heap size limit.
    if (typeof AssetCache !== 'undefined') {
      AssetCache.startMemoryMonitor(function (info) {
        if (g.ui) g.ui.showMemoryWarning(info);
      });
    }

    if (typeof AssetCache === 'undefined') {
      g.ui.showBattleScreen();
      _setupBattle(isNewGame);
      return;
    }

    g.ui.showLoadingScreen('Preparing battlefield and character assets...', function () {
      var terrainDone = false;
      var characterDone = false;
      var totalLoaded = 0;
      var totalAssets = 14;
      var errors = 0;
      var finish = function () {
        if (!terrainDone || !characterDone) return;
        g.ui.setLoadingProgress(totalAssets, totalAssets,
          errors ? 'Assets ready with ' + errors + ' fallback' + (errors === 1 ? '' : 's') : 'Assets ready.');
        g.ui.hideLoadingScreen(function () {
          g.ui.showBattleScreen();
          _setupBattle(isNewGame);
        });
      };
      var progress = function (loaded, groupTotal, groupErrors) {
        totalLoaded = Math.min(totalAssets, totalLoaded + 1);
        errors = Math.max(errors, groupErrors || 0);
        g.ui.setLoadingProgress(totalLoaded, totalAssets, 'Loading game assets...');
      };
      AssetCache.preloadTerrainModels(progress, function () { terrainDone = true; finish(); });
      AssetCache.preloadCharacterModels(progress, function () { characterDone = true; finish(); });
    });
  }

  function _setupBattle(isNewGame) {
    // 1. Tear down any previous scene
    if (g.scene) { g.scene.dispose(); g.scene = null; }

    // 1b. Story weather and terrain are authored for the opening ruin.
    var storyChapter = g.story ? g.story.getChapterIndex() : -1;
    g.weather = storyChapter === 0 ? WEATHER_TYPES.rain : selectRandomWeather();
    if (storyChapter === 2) g.weather = WEATHER_TYPES.clear;
    if (typeof gameLoop !== 'undefined') {
      gameLoop.stop();   // clear any leftover callbacks from the previous battle
      gameLoop.start();
    }

    // 2. Create/preserve player character
    var savedDistrict = g._pendingSave?.bellmarch;
    if (isNewGame) {
      // Use partyConfig hero slot (index 0) if available
      var heroSlot = g.partyConfig && g.partyConfig[0];
      if (heroSlot && heroSlot.race && heroSlot.classId) {
        g.player = createPartyMember({
          name:         heroSlot.name || 'Hero',
          race:         heroSlot.race,
          classId:      heroSlot.classId,
          backgroundId: heroSlot.backgroundId || null,
          gender:       heroSlot.gender || 'male',
          hairStyle:    heroSlot.hairStyle || 'none',
          hairColor:    heroSlot.hairColor || 'dark',
          colorId:      heroSlot.colorId,
          portrait:     heroSlot.portrait     || null,
          level:        1,
          exp:          0,
          inventory:    heroSlot.inventory,
          isPlayer:     true
        });
      } else {
        g.player = createPlayerCharacter(g.selectedRace, g.selectedClass);
      }
    } else if (g._pendingSave) {
      // Restore from localStorage save
      var save = g._pendingSave;
      g._pendingSave = null;
      var hero = g.partyConfig && g.partyConfig[0];
      if (hero && hero.race) {
        g.player = createPartyMember({
          name:         hero.name || 'Hero',
          race:         hero.race,
          classId:      hero.classId,
          backgroundId: hero.backgroundId || null,
          gender:       hero.gender || 'male',
          hairStyle:    hero.hairStyle || 'none',
          hairColor:    hero.hairColor || 'dark',
          colorId:      hero.colorId,
          portrait:     hero.portrait     || null,
          level:        hero.level || 1,
          exp:          hero.exp   || 0,
          inventory:    hero.inventory,
          equipped:     hero.equipped,
          isPlayer:     true
        });
        var savedHp = hero.hp || g.player.maxHp;
        g.player.hp = Math.min(g.player.maxHp, savedHp + Math.floor(g.player.maxHp * 0.5));
      } else {
        // Legacy save format
        g.player = new Character({
          name:     'Hero',
          raceId:   save.race,
          classId:  save.classId,
          level:    save.level,
          exp:      save.exp,
          inventory: save.inventory,
          equipped: save.equipped,
          isPlayer: true
        });
        g.player.hp = Math.min(g.player.maxHp, save.hp + Math.floor(g.player.maxHp * 0.5));
      }
    } else if (g.player) {
      // Stage transition: restore HP for the new stage (partial heal — 50 % of max)
      g.player.hp = Math.min(g.player.maxHp, g.player.hp + Math.floor(g.player.maxHp * 0.5));
      g.player.startTurn();
      // Sync player's current stats back to partyConfig
      if (g.partyConfig && g.partyConfig[0]) {
        g.partyConfig[0].level = g.player.level;
        g.partyConfig[0].exp   = g.player.exp;
        g.partyConfig[0].hp    = g.player.hp;
      }
    } else {
      g.player = createPlayerCharacter(g.selectedRace, g.selectedClass);
    }

    // 3. Generate stage
    var chapterIdx = storyChapter;
    g.grid = g.story && !savedDistrict && chapterIdx <= 2
      ? (chapterIdx === 0 ? createPrologueRuinGrid() : createAlderbrookGrid())
      : createBattlefield(g.stage, new URLSearchParams(window.location.search));

    // 4. Create allies from partyConfig (slots 1 and 2), falling back to AI presets
    var previousAllies = isNewGame ? [] : (g.allies || []);
    g.allies = [];
    if (g.story && !savedDistrict && chapterIdx <= 2) {
      var storyAllies = [
        { name: 'Sareth', race: 'human', classId: 'archer' },
        { name: 'Ser Garren', race: 'human', classId: 'warrior' },
        { name: 'Vespera', race: 'human', classId: 'mage' }
      ];
      storyAllies.slice(0, chapterIdx === 0 ? 0 : chapterIdx === 1 ? 2 : 3).forEach(function (preset, index) {
        var existing = previousAllies.find(unit => unit.name === preset.name);
        var savedMember = g.partyConfig[index + 1];
        var member = existing || createPartyMember(Object.assign({ isAlly: true, level: g.player.level },
          preset, savedMember && savedMember.name === preset.name ? savedMember : {}));
        if (!existing && savedMember?.name === preset.name && Number.isFinite(savedMember.hp)) {
          member.hp = Math.min(member.maxHp, savedMember.hp + Math.floor(member.maxHp * 0.5));
        }
        if (existing) member.hp = Math.min(member.maxHp, member.hp + Math.floor(member.maxHp * 0.5));
        g.allies.push(member);
        g.partyConfig[index + 1] = Object.assign({}, preset);
      });
      g.partyConfig.length = g.allies.length + 1;
    } else if (g.partyConfig && g.partyConfig.length > 1) {
      for (var a = 1; a < g.partyConfig.length; a++) {
        var m = g.partyConfig[a];
        if (m && m.race && m.classId) {
          var allyLevel = isNewGame ? g.player.level : (m.level || g.player.level);
          var allyChar  = createPartyMember({
            name:         m.name,
            race:         m.race,
            classId:      m.classId,
            backgroundId: m.backgroundId || null,
            gender:       m.gender || 'male',
            hairStyle:    m.hairStyle || 'none',
            hairColor:    m.hairColor || 'dark',
            colorId:      m.colorId,
            portrait:     m.portrait     || null,
            level:        allyLevel,
            exp:          isNewGame ? 0 : (m.exp || 0),
            inventory:    previousAllies[a - 1]?.inventory ?? m.inventory,
            equipped:     previousAllies[a - 1]?.equipped ?? m.equipped,
            isAlly:       true
          });
          if (!isNewGame) {
            var aHp = m.hp || allyChar.maxHp;
            allyChar.hp = Math.min(allyChar.maxHp, aHp + Math.floor(allyChar.maxHp * 0.5));
          }
          g.allies.push(allyChar);
        }
      }
    }
    // Pad with AI presets if partyConfig did not fill all ally slots
    var aiIdx = 0;
    while ((!g.story || savedDistrict) && g.allies.length < 2 && aiIdx < ALLY_PRESETS.length) {
      var ally = createAlly(ALLY_PRESETS[aiIdx], g.player.level);
      ally.inventory = copyInventory(previousAllies[g.allies.length]?.inventory);
      g.allies.push(ally);
      aiIdx++;
    }

    if (savedDistrict) {
      [g.player,...g.allies].forEach((unit,index) => {
        if (Number.isFinite(g.partyConfig[index]?.hp)) unit.hp = g.partyConfig[index].hp;
      });
      openBellmarch(createBellmarchScenario(),savedDistrict);
      g._pendingSave = null;
      return;
    }

    // 5. Create enemies from stage-specific composition (scales with stage)
    var enemyTeam  = g.story && chapterIdx <= 2 ? [
      { race: chapterIdx === 0 ? 'beastkin' : 'human', classId: 'warrior',
        name: chapterIdx === 0 ? 'Ruin crawler' : 'Valen raider', emoji: '⚔️', mr: .4, mg: .2, mb: .2 }
    ] : _getEnemyTeamForStage(g.stage);
    var numEnemies = g.story && chapterIdx <= 2 ? (chapterIdx === 0 ? 2 : 3) :
      Math.min(enemyTeam.length, 2 + Math.floor(g.stage / 2));
    g.enemies = [];
    for (var e = 0; e < numEnemies; e++) {
      var enemy = createEnemy(enemyTeam[e % enemyTeam.length], g.stage);
      if (g.story && chapterIdx === 0) {
        enemy.hp = enemy.maxHp = 24;
        enemy.atk = 9;
        enemy.def = 4;
        enemy.spd = 6;
      }
      g.enemies.push(enemy);
    }
    if (g.story && chapterIdx === 2) {
      g.grid.market.civilians = [];
    }

    // 6. Place all units on grid
    var allUnits = [g.player].concat(g.allies).concat(g.enemies);

    _placeBattleTeam(g.grid, [g.player].concat(g.allies), g.grid.playerSpawns);
    _placeBattleTeam(g.grid, g.enemies, g.grid.enemySpawns);
    _configureStoryBattlefield(g.grid, storyChapter);

    _mountBattle(allUnits, onVictory, onDefeat, undefined,
      storyChapter === 0 ? { time: 0 } : {});
  }

  function _placeBattleTeam(grid, team, spawns) {
    var anchor = spawns[0];
    var reserve = grid.reachableTiles(anchor.row, anchor.col, grid.size * grid.size);
    team.forEach(function (unit, i) {
      var spawn = spawns[i];
      var tile = spawn && grid.getTile(spawn.row, spawn.col);
      if (!tile || !tile.terrain.passable || tile.unit) {
        tile = reserve.find(function (candidate) { return !candidate.unit; });
      }
      if (!tile) throw new Error('There are no open spawn squares for this team.');
      unit.gridRow = tile.row;
      unit.gridCol = tile.col;
      tile.unit = unit;
    });
  }

  function _configureStoryBattlefield(grid, chapterIndex) {
    if (!grid.market || ![1, 2].includes(chapterIndex)) return;
    var available = grid.tiles.flat().filter(function (tile) {
      return tile.terrain.passable && !tile.unit && !tile.fire &&
        (chapterIndex !== 2 || fireCanBurn(grid, tile));
    });
    if (chapterIndex === 1) {
      var hero = g.player;
      var reachable = available.filter(function (tile) {
        return grid.findPath(hero.gridRow, hero.gridCol, tile.row, tile.col);
      });
      reachable.sort(function (a, b) {
        return Math.abs(a.row - hero.gridRow) + Math.abs(a.col - hero.gridCol) -
          Math.abs(b.row - hero.gridRow) - Math.abs(b.col - hero.gridCol);
      });
      var civilian = reachable.find(function (tile) {
        return Math.abs(tile.row - hero.gridRow) + Math.abs(tile.col - hero.gridCol) >= 3;
      }) || reachable[0];
      if (civilian) {
        var refuge = reachable.filter(function (tile) {
          return tile !== civilian && grid.findPath(civilian.row, civilian.col, tile.row, tile.col);
        }).sort(function (a, b) {
          return Math.abs(b.row - civilian.row) + Math.abs(b.col - civilian.col) -
            Math.abs(a.row - civilian.row) - Math.abs(a.col - civilian.col);
        })[0] || civilian;
        grid.market.civilians = [{ id: 'survivor-tomas', name: 'Tomas',
          row: civilian.row, col: civilian.col, refuge: [refuge.row, refuge.col], escort: true }];
      }
    } else {
      var centerRow = Math.round((g.player.gridRow + g.enemies[0].gridRow) / 2);
      var centerCol = Math.round((g.player.gridCol + g.enemies[0].gridCol) / 2);
      available.sort(function (a, b) {
        return Math.abs(a.row - centerRow) + Math.abs(a.col - centerCol) -
          Math.abs(b.row - centerRow) - Math.abs(b.col - centerCol);
      });
      var fires = [];
      available.forEach(function (tile) {
        if (fires.length < 3 && fires.every(function (fire) {
          return Math.abs(tile.row - fire.row) + Math.abs(tile.col - fire.col) > 1;
        })) {
          tile.fire = { rounds: 3, side: 'enemy' };
          fires.push(tile);
        }
      });
    }
  }

  function _mountBattle(allUnits, victory, defeat, roundStarted, options = {}) {
    var civilians = spawnBattleCivilians(g.grid);
    allUnits = allUnits.concat(civilians);
    // Init Babylon scene
    g.scene = new GameScene();
    g.scene.init('renderCanvas');
    // Force the Babylon engine to re-read the canvas dimensions now that the
    // battle screen is fully visible (guards against the 0×0 init edge-case).
    if (g.scene.engine) { g.scene.engine.resize(); }
    g.scene.renderGrid(g.grid);
    g.grid.tiles.flat().forEach(function (tile) {
      if (tile.fire) g.scene.renderTileHazard?.(tile);
    });
    if (options.focus) {
      focusMarketSquare(g.scene,options.focus);
      var rig = g.scene.cameraRig;
      rig.resetControl.onclick = () => { rig.reset(); focusMarketSquare(g.scene,options.focus); };
    }
    g.ui.showCollateral(g.grid.market, false);
    g.scene.renderUnits(allUnits);
    // Apply weather visuals (particles / fog) to the scene.
    g.scene.setWeather(g.weather.id);
    if (options.time !== undefined) lightMarketSquare(g.scene,options.time);

    // 8. Set up click handler
    g.scene.setClickHandler(function (row, col, rightClick) {
      if (g.combat) g.combat.handleTileClick(row, col, rightClick);
    });

    // 9. Init combat
    g.combat = new Combat(
      g.grid,
      allUnits,
      g.scene,
      g.ui,
      victory,
      defeat,
      g.weather
    );

    // 10. Update HUD
    g.ui.setStageNumber(g.stage);
    g.ui.setTurnNumber(1);
    g.ui.showMessage('Battle start! Select a unit to act.');
    g.ui.renderPartyPanel(options.party || [g.player].concat(g.allies));

    // 11. Show hardware tier badge briefly
    var hwBadge = document.getElementById('hw-tier-badge');
    if (hwBadge) {
      hwBadge.textContent = GRAPHICS_QUALITY === 'high' ? 'Graphics · High' : 'Graphics · Low';
      hwBadge.style.opacity = '1';
      setTimeout(function () { hwBadge.style.opacity = '0'; }, 3000);
    }

    // 11b. Show weather badge persistently for the whole battle.
    var weatherBadge = document.getElementById('weather-badge');
    if (weatherBadge && g.weather) {
      weatherBadge.textContent = g.weather.emoji + ' ' + g.weather.name;
      weatherBadge.title = g.weather.description;
      weatherBadge.className = 'weather-' + g.weather.id;
    }

    // 12. Attach story battle-event hook before combat starts.
    if (roundStarted) {
      g.combat.onNewRound = roundStarted;
    } else if (g.story) {
      g.combat.onNewRound = function (turnNum) {
        var liveEnemies = g.enemies.filter(function (e) { return e.isAlive(); });
        var lines = g.story.checkBattleEvents(turnNum, liveEnemies);
        if (lines) { g.ui.showBattleEventDialog(lines, null); }
      };
    }
    g.combat.start();

    // 13. Battle is ready - no loading screen to dismiss
    return civilians;
  }

  function openBellmarch(scenario, saved, returnToEditor) {
    if (g.story && !returnToEditor) {
      scenario = bellmarchCopy(scenario);
      const contacts = [
        ['tavern-brennan','tavern',[27,10]],
        ['survivor-tomas','tomas-home',[27,13]],
        ['factor-halden','halden-home',[27,14]],
        ['kin-mina','mina-home',[26,14]],
        ['fence-fenn','fenn-home',[26,15]],
        ['kin-hilda','hilda-home',[26,16]]
      ];
      for (const [id,anchor,cell] of contacts) {
        if (!g.npc.isNPCAlive(id) || scenario.district.npcs.some(npc => npc.id === id)) continue;
        if (id === 'survivor-tomas' && !g.npc.getNPCState(id)?.saved) continue;
        const npc = g.npc.getNPC(id);
        scenario.district.anchors[anchor] = {name:id === 'tavern-brennan' ? 'Tavern' : npc.name,cell};
        scenario.district.npcs.push({id,name:npc.name,refuge:'refuge',schedule:[{minute:0,anchor}]});
      }
    }
    var errors = validateBellmarch(scenario);
    if (errors.length) throw new Error(errors.join(' · '));
    if (g.combat) g.combat.closed = true;
    if (g.scene) { g.scene.dispose(); g.scene = null; }
    g.district?.close();
    g.district = new BellmarchSession(g,scenario,saved);
    g.district.returnToEditor = returnToEditor;
    var live = !returnToEditor && g._titleBackdrop;
    if (live && JSON.stringify(live.saved || {minute:1095}) === JSON.stringify(saved || null)) {
      g._titleBackdrop = null;
      g.district.openFromLiveScene(live);
    } else {
      disposeTitleBackdrop();
      g.district.open();
    }
  }

  function enterStoryBellmarch() {
    g.bellmarchStakesKnown = true;
    var scenario = createBellmarchScenario();
    var tomas = g.npc?.getNPCState('survivor-tomas');
    if (tomas?.saved && !tomas.dead) {
      scenario.district.npcs.push({ id: 'survivor-tomas', name: 'Tomas', refuge: 'refuge',
        schedule: [{ minute: 0, anchor: 'refuge' }, { minute: 1260, anchor: 'refuge' }],
        habitLine: 'I am still here because you refused to leave me behind.' });
    }
    openBellmarch(scenario);
  }

  function openBellmarchDemo(scenario = createBellmarchScenario(), returnToEditor) {
    g.stage = 1;
    g.gold = 15;
    g.stash = [];
    g.supplyStock = null;
    g.story = null;
    g.npc = new NPCManager(g);
    g.rumors = new RumorManager(g);
    g.partyConfig = null;
    g.player = createPartyMember({name:'Traveler', race:'human', classId:'mage', gender:'female', isPlayer:true,
      inventory:['healing-potion']});
    g.allies = [createAlly(ALLY_PRESETS[0],1),createAlly(ALLY_PRESETS[1],1)];
    var preview = returnToEditor && Number.isInteger(scenario.previewMinute) ? {minute:scenario.previewMinute}
      : !returnToEditor && g._titleBackdrop && !g._titleBackdrop.saved ? {minute:1095} : undefined;
    openBellmarch(scenario,preview,returnToEditor);
  }

  function beginDistrictFight(session) {
    var trigger = session.scenario.district.anchors.disturbance?.cell;
    if (!trigger || session !== g.district || session.state.cleared.market ||
        session.paused || !session.near(trigger,false)) return;
    var encounter = bellmarchEncounter(session.scenario, session.state, session.grid, ...trigger);
    if (!encounter) return;
    var members = session.party.flatMap((member,index) =>
      member.isAlive() && encounter.include(member.gridRow,member.gridCol) ? [{member,index}] : []);
    if (!members.length) return;
    var grid = encounter.grid;
    var occupied = new Set();
    members.forEach(({member}) => {
      var tile = grid.getTile(member.gridRow,member.gridCol);
      tile.unit = member;
      occupied.add(tile);
    });
    grid.market.civilians = session.scenario.district.npcs.flatMap(npc => {
      var unit = session.people.get(npc.id);
      if (!unit || !encounter.include(unit.gridRow,unit.gridCol)) return [];
      var tile = grid.getTile(unit.gridRow,unit.gridCol);
      occupied.add(tile);
      var refuge = session.scenario.district.anchors[npc.refuge].cell;
      var refugeTile = grid.getTile(...refuge);
      if (!refugeTile?.terrain.passable || occupied.has(refugeTile)) {
        refugeTile = grid.reachableTiles(tile.row,tile.col,6).reverse()
          .find(candidate => !occupied.has(candidate)) || tile;
      }
      return [{id:npc.id,name:npc.name,row:tile.row,col:tile.col,refuge:[refugeTile.row,refugeTile.col],
        escort: npc.id === 'merchant-luna'}];
    });
    var open = grid.reachableTiles(...trigger,4).filter(tile => !occupied.has(tile)).slice(0,2);
    if (!open.length) { session.message('There is no space for an encounter here.'); return; }
    var enemies = open.map((tile,index) => {
      var unit = new Character({name:index ? 'Market raider' : 'Market brigand',
        classId:index ? 'warrior' : 'archer',isEnemy:true});
      unit.hp = Math.min(unit.hp,18);
      unit.gridRow = tile.row;
      unit.gridCol = tile.col;
      tile.unit = unit;
      return unit;
    });
    var flags = members.map(({member}) => [member,member.isPlayer,member.isAlly]);
    members.forEach(({member},index) => { member.isPlayer = index === 0; member.isAlly = index !== 0; });
    session.close();
    g.grid = grid;
    g.enemies = enemies;
    g.weather = WEATHER_TYPES.clear;
    g.ui.showBattleScreen();
    var civilians;
    function returnToTown(won) {
      mergeBellmarchBattle(session.state,grid,members,civilians);
      if (!session.returnToEditor) civilians.forEach(civilian => {
        if (!civilian.isAlive()) g.npc.markNPCDead(civilian.civilian.id,'Bellmarch disturbance');
      });
      flags.forEach(([member,player,ally]) => { member.isPlayer = player; member.isAlly = ally; member.bellmarchMoving = false; });
      if (!session.party.some(unit => unit.isAlive())) {
        session.state.party = bellmarchCopy(session.scenario.district.entry);
      }
      session.party.forEach(unit => { if (!unit.isAlive()) unit.hp = 1; });
      if (won) { session.state.cleared.market = true; g.gold += 15; }
      g.combat.closed = true;
      g.scene.dispose();
      g.scene = g.combat = null;
      session.open();
      session.message(won ? 'The disturbance is over. The district remembers who made it to safety.' :
        'The party retreats. The district remembers the damage.');
    }
    var participants = members.map(entry => entry.member);
    civilians = _mountBattle(participants.concat(enemies),() => returnToTown(true),() => returnToTown(false),
      function () {},{focus:grid.market.marketSquare?.focus || trigger,time:session.state.minute % BELLMARCH_DAY,party:participants});
  }

  function playEditorScenario(scenario, returnToEditor, campaignStage) {
    var setup = buildEditorBattle(scenario);
    var previous = { grid: g.grid, player: g.player, allies: g.allies,
      enemies: g.enemies, weather: g.weather };
    g.grid = setup.grid;
    g.player = setup.party[0];
    g.allies = setup.party.slice(1);
    g.enemies = setup.enemies;
    g.weather = WEATHER_TYPES[scenario.weatherId] || WEATHER_TYPES.clear;
    g.ui.showBattleScreen();

    var back = document.getElementById('btn-end-playtest');
    var act = document.getElementById('btn-playtest-act');
    var target = document.getElementById('playtest-target');
    var move = document.getElementById('playtest-move');
    var nextStage = document.getElementById('playtest-campaign-route');
    var playtestName = document.getElementById('playtest-name');
    var stageDisplay = document.getElementById('stage-display');
    var battleScreen = document.getElementById('screen-battle');
    battleScreen.classList?.add('editor-playtest');
    playtestName.textContent = scenario.name || 'Playtest';
    playtestName.hidden = false;
    stageDisplay.hidden = true;
    act.hidden = false;
    act.onclick = function () {
      var fight = g.combat;
      var unit = fight && fight.currentUnit();
      if (!unit || !unit.isPlayer) return;
      if (fight.state === COMBAT_STATE.PLAYER_SELECT) fight.selectUnit(unit);
      if (fight.state === COMBAT_STATE.PLAYER_MOVE) {
        fight.handleTileClick(unit.gridRow, unit.gridCol);
        move.hidden = true;
      }
    };
    back.hidden = false;
    back.onclick = function () {
      if (g.combat) g.combat.closed = true;
      g.ui.setCanSkip(false);
      if (g.scene) g.scene.dispose();
      g.scene = null;
      g.combat = null;
      Object.assign(g, previous);
      battleScreen.classList?.remove('editor-playtest');
      back.hidden = true;
      back.onclick = null;
      act.hidden = true;
      act.onclick = null;
      target.hidden = true;
      target.onchange = null;
      move.hidden = true;
      move.onchange = null;
      nextStage.hidden = true;
      nextStage.onchange = null;
      playtestName.hidden = true;
      stageDisplay.hidden = false;
      g.ui.showScreen('screen-title');
      returnToEditor();
    };
    _mountBattle(setup.party.concat(setup.enemies),
      function () {
        if (!campaignStage) {
          g.ui.showMessage('Playtest victory. Return to the Stage Editor when ready.');
          return;
        }
        if (!campaignStage.next.length) {
          g.ui.showMessage('Campaign playtest complete. Return to the Stage Editor when ready.');
          return;
        }
        nextStage.replaceChildren(new Option('Choose the next stage', ''));
        campaignStage.next.forEach(function (stage) { nextStage.add(new Option(stage.name, stage.id)); });
        nextStage.hidden = false;
        nextStage.onchange = function () {
          if (!nextStage.value) return;
          var id = nextStage.value;
          back.onclick();
          campaignStage.advance(id);
        };
        g.ui.showMessage('Victory. Choose the next campaign stage.');
      },
      function () { g.ui.showMessage('Playtest defeat. Return to the Stage Editor when ready.'); },
      function (round) { g.ui.showMessage('Playtest round ' + round + ' started.'); });
    g.scene.playSpeech(setup.speech);
    function updateMoveChoices() {
      var unit = g.combat.currentUnit();
      var canMove = unit && !unit.isEnemy && !unit.hasMoved && g.combat.state === COMBAT_STATE.PLAYER_SELECT;
      move.hidden = !canMove;
      if (!canMove) return;
      var tiles = g.combat.moveOptions(unit)
        .filter(function (tile) { return !tile.unit; });
      move.replaceChildren(new Option('Move current unit', ''));
      tiles.forEach(function (tile) {
        var plan = g.combat.movementPlan(unit, tile.row, tile.col);
        var position = [tile.x, tile.y, tile.z];
        var label = tile.area ? tile.area + ' · XYZ (' + position.join(', ') + ')' :
          'Row ' + tile.row + ', column ' + tile.col;
        move.add(new Option(label +
          (tile.passageName ? ' · ' + tile.passageName : '') +
          (plan && plan.special === 'ford' ? ' · river check DC 12' :
            plan && plan.special === 'jump' ? ' · jump gap (2 movement)' :
            plan && plan.special === 'vault' ? ' · vault fence' : ''), position.join(',')));
      });
      move.onchange = function () {
        var tile = move.value === '' ? null : setup.grid.getTileAtPosition(...move.value.split(',').map(Number));
        if (!tile) return;
        g.combat.selectUnit(unit);
        g.combat.beginMove(unit);
        g.combat.handleTileClick(tile.row, tile.col);
        move.hidden = true;
      };
    }
    g.combat.onTurnReady = updateMoveChoices;
    updateMoveChoices();
    g.combat.onTargeting = function (tiles) {
      target.replaceChildren(new Option('Choose a target', ''));
      tiles.forEach(function (tile, index) {
        var unit = g.combat.unitAt(tile.row, tile.col);
        var skill = g.combat.pendingSkill;
        var covered = unit && !g.combat.aimingPotion && !(skill && skill.targetsAllies) &&
          g.combat.targetCover(g.combat.currentUnit(), unit, skill);
        target.add(new Option((unit ? unit.name : tile.terrain === TERRAIN.SHALLOW_WATER &&
          skill?.id === 'icelance' ? 'Shallow water' : 'Square') + ' (' + tile.row + ', ' + tile.col + ')' +
          (covered ? ' · +' + covered + ' cover' : ''), index));
      });
      target.hidden = !tiles.length;
      target.onchange = function () {
        var tile = target.value === '' ? null : tiles[Number(target.value)];
        target.hidden = true;
        if (tile) g.combat.handleTileClick(tile.row, tile.col);
      };
    };
  }

  // ─── Select enemy team for a given stage ────────────────────────────────────

  function _getEnemyTeamForStage(stage) {
    for (var i = 0; i < STAGE_ENEMY_CONFIGS.length; i++) {
      var cfg = STAGE_ENEMY_CONFIGS[i];
      if (stage >= cfg.minStage && (cfg.maxStage === null || stage <= cfg.maxStage)) {
        return cfg.team;
      }
    }
    return ENEMY_PRESETS;
  }

  // ─── Shared EXP helper ───────────────────────────────────────────────────────

  /**
   * Grant expGained to the player and a share to surviving allies.
   * Syncs all results back to partyConfig.
   * Returns the level-up stat gains for the hero (or null if no level-up).
   * @param {number} expGained
   * @returns {object|null}
   */
  function distributeExp(expGained) {
    var gains = expGained > 0 ? g.player.gainExp(expGained) : null;

    g.allies.forEach(function (ally, i) {
      if (expGained > 0 && ally.isAlive()) {
        ally.gainExp(Math.floor(expGained * ALLY_EXP_SHARE));
      }
      if (g.partyConfig && g.partyConfig[i + 1]) {
        g.partyConfig[i + 1].level = ally.level;
        g.partyConfig[i + 1].exp   = ally.exp;
        g.partyConfig[i + 1].hp    = ally.hp;
        g.partyConfig[i + 1].inventory = copyInventory(ally.inventory);
        g.partyConfig[i + 1].equipped = Object.assign({}, ally.equipped);
      }
    });

    if (g.partyConfig && g.partyConfig[0]) {
      g.partyConfig[0].level = g.player.level;
      g.partyConfig[0].exp   = g.player.exp;
      g.partyConfig[0].hp    = g.player.hp;
      g.partyConfig[0].inventory = copyInventory(g.player.inventory);
      g.partyConfig[0].equipped = Object.assign({}, g.player.equipped);
    }

    return gains;
  }

  // ─── Promotion helpers ───────────────────────────────────────────────────────

  /**
   * Build a queue of units that need to choose a class promotion.
   * A unit qualifies when it has just reached the promotion-level threshold
   * while still in a class below the maximum tier.
   */
  function _buildPromotionQueue() {
    var units = [g.player].concat(g.allies);
    var queue = [];
    units.forEach(function (unit) {
      if (!unit || !unit.isAlive()) return;
      var choices = unit.getPromotionChoices();
      if (choices.length > 0) { queue.push({ unit: unit, choices: choices }); }
    });
    return queue;
  }

  /**
   * Walk through a promotion queue, showing the promotion screen for each
   * entry, then call onDone when all are resolved.
   */
  function _processPromotionQueue(queue, onDone) {
    if (!queue || queue.length === 0) { onDone(); return; }
    var entry = queue.shift();
    g.ui.showPromotionScreen(entry.unit, entry.choices, function (chosenClassId) {
      entry.unit.reclass(chosenClassId);
      // Keep partyConfig in sync
      var units = [g.player].concat(g.allies);
      var idx = units.indexOf(entry.unit);
      if (idx >= 0 && g.partyConfig && g.partyConfig[idx]) {
        g.partyConfig[idx].classId = chosenClassId;
      }
      _processPromotionQueue(queue, onDone);
    });
  }

  // ─── Victory ─────────────────────────────────────────────────────────────────

  function onVictory(expGained) {
    var loot = awardEnemyLoot();
    // In story mode the StoryManager handles EXP, level-up, and cutscenes
    if (g.story) {
      if (g.story._chapterIdx === 1) {
        var tomas = g.combat.units.find(unit => unit.civilian?.id === 'survivor-tomas');
        if (tomas && tomas.isAlive()) g.npc.markNPCSaved('survivor-tomas');
        else g.npc.markNPCDead('survivor-tomas', 'Alderbrook fire');
      }
      g.story.onBattleVictory(expGained, loot);
      return;
    }

    // Award gold for clearing the stage
    var goldEarned = _goldRewardForStage(g.stage);
    g.gold += goldEarned;

    var gains = distributeExp(expGained);

    // After EXP and possible level-ups, check whether any unit qualifies for
    // a class promotion (hit level 10 or 25 while in an appropriate tier class).
    var promotionQueue = _buildPromotionQueue();

    var showVictory = function () {
      g.ui.showVictoryScreen(g.stage, expGained, goldEarned, onNextStage, onManageParty, onBackToTitle,
        () => g.visitSupplyShop(showVictory), loot);
    };

    var afterPromotions = function () {
      showVictory();
    };

    var doPromotions = function () {
      _processPromotionQueue(promotionQueue, afterPromotions);
    };

    if (gains) {
      g.ui.showLevelUpScreen(g.player, gains, doPromotions);
    } else {
      doPromotions();
    }

    function awardEnemyLoot() {
      var state = (Math.imul(g.stage, 2654435761) ^ 86) >>> 0;
      var rng = function () {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
      var total = { gold: 0, items: [] };
      if (!g.loot) return total;
      g.enemies.filter(enemy => !enemy.isAlive()).forEach(function () {
        var drop = g.loot.rollLootTable('enemy_valen_raider', rng);
        total.gold += drop.gold;
        drop.items.forEach(function (entry) {
          for (var i = 0; i < entry.qty; i++) {
            if (g.loot.getItem(entry.itemId)) {
              g.stash.push(entry.itemId);
              total.items.push(entry.itemId);
            }
          }
        });
      });
      g.gold += total.gold;
      return total;
    }
  }

  function onNextStage() {
    g.stage++;
    saveProgress();
    startBattle(false);
  }

  /**
   * Called from the victory screen "Manage Party" button.
   * Shows the reclass UI then returns to the victory summary.
   */
  function onManageParty() {
    var units = [g.player].concat(g.allies);
    g.ui.showReclassScreen(units, g.gold, function (unitIdx, newClassId) {
      // Deduct gold and apply reclass
      g.gold -= RECLASS_COST;
      if (g.gold < 0) g.gold = 0;
      units[unitIdx].reclass(newClassId);
      if (g.partyConfig && g.partyConfig[unitIdx]) {
        g.partyConfig[unitIdx].classId = newClassId;
      }
    }, function () {
      // After closing reclass, return to the victory screen without re-showing gold/exp
      var showVictory = () => g.ui.showVictoryScreen(g.stage, null, null, onNextStage, onManageParty,
        onBackToTitle, () => g.visitSupplyShop(showVictory));
      showVictory();
    });
  }

  // ─── Defeat ──────────────────────────────────────────────────────────────────

  function onDefeat() {
    g.ui.showDefeatScreen(onRetry, onBackToTitle);
  }

  function onRetry() {
    // Keep player level/EXP but reset HP and start the same stage again
    [g.player].concat(g.allies).forEach(function (unit, index) {
      unit.restoreHp();
      unit.encounterUsed = false;
      unit.statusEffects = { burn: 0, stun: 0 };
      unit.hiddenInBrush = false;
      unit.wetUntil = 0;
      if (g.partyConfig && g.partyConfig[index]) g.partyConfig[index].hp = unit.hp;
    });
    g.stillbellTriggered = false;
    if (g.story) {
      var prefix = g.story._chapterIdx + '_';
      Object.keys(g.story._battleEventsUsed).forEach(function (key) {
        if (key.indexOf(prefix) === 0) delete g.story._battleEventsUsed[key];
      });
    }
    startBattle(false);
  }

  // ─── Main menu ────────────────────────────────────────────────────────────────

  function onBackToTitle() {
    g.district?.close();
    g.district = null;
    if (g.combat) g.combat.closed = true;
    g.combat = null;
    if (g.scene) { g.scene.dispose(); g.scene = null; }
    if (typeof gameLoop !== 'undefined') gameLoop.stop();
    g.stage             = 1;
    g.gold              = 0;
    g.stash             = [];
    g.supplyStock       = null;
    g.player            = null;
    g.partyConfig       = null;
    g.weather           = null;
    g.story             = null;
    g.bellmarchStakesKnown = false;
    g.multiplayerActive = false;
    g.multiplayerIdx    = -1;
    if (typeof Multiplayer !== 'undefined') Multiplayer.disconnect();
    // Stop the memory monitor when the player leaves the battle
    if (typeof AssetCache !== 'undefined') AssetCache.stopMemoryMonitor();
    g.ui?.hideMemoryWarning?.();
    g.ui.showTitleScreen();
    _updateContinueButton();
  }

  // ─── Utility ─────────────────────────────────────────────────────────────────

  function shuffleArray(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  // Returns a randomly selected WEATHER_TYPES entry.
  // Extracted so stage-specific weather probabilities can be added here later.
  function selectRandomWeather() {
    var keys = Object.keys(WEATHER_TYPES);
    return WEATHER_TYPES[keys[Math.floor(Math.random() * keys.length)]];
  }

  // ─── Quick Match ─────────────────────────────────────────────────────────────

  /**
   * Assign a random predefined hero party from QUICK_MATCH_HERO_PARTIES and
   * either start a battle or show the review screen.
   * @param {boolean} [showReview] If true, show the party review screen instead of starting a battle.
   */
  function _startQuickMatch(showReview) {
    var pool  = QUICK_MATCH_HERO_PARTIES;
    var party = pool.length
      ? pool[Math.floor(Math.random() * pool.length)]
      : null;

    if (party && party.members && party.members.length >= 3) {
      g.partyConfig = party.members.map(function (m, i) {
        return {
          name:         m.name         || (i === 0 ? 'Hero' : 'Ally'),
          race:         m.race         || 'human',
          classId:      m.classId      || 'warrior',
          backgroundId: m.backgroundId || null,
          portrait:     m.portrait     || null,
          colorId:      m.colorId      || 'default',
          level: 1, exp: 0,
          hp: 0   // placeholder — Character constructor sets hp = maxHp on creation
        };
      });
      // First member is the player hero
      g.partyConfig[0].isPlayer = true;
    } else {
      // Fallback: use a minimal preset party
      g.partyConfig = [
        { name: 'Hero',    race: 'human',    classId: 'warrior', backgroundId: null, colorId: 'default', level: 1, exp: 0, hp: 0 },
        { name: 'Ally I',  race: 'elf',      classId: 'mage',    backgroundId: null, colorId: 'default', level: 1, exp: 0, hp: 0 },
        { name: 'Ally II', race: 'beastkin', classId: 'archer',  backgroundId: null, colorId: 'default', level: 1, exp: 0, hp: 0 }
      ];
      g.partyConfig[0].isPlayer = true;
    }

    if (showReview) {
      g.ui.showPartyReviewScreen();
    } else {
      startBattle(true);
    }
  }

  // ─── Multiplayer ─────────────────────────────────────────────────────────────

  /**
   * Build a random Quick-Match party config (3 members, same format as partyConfig).
   * @returns {Array}
   */
  function _buildQuickParty() {
    var pool  = typeof QUICK_MATCH_HERO_PARTIES !== 'undefined' ? QUICK_MATCH_HERO_PARTIES : [];
    var party = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    if (party && party.members && party.members.length >= 3) {
      return party.members.map(function (m, i) {
        return {
          name:         m.name         || (i === 0 ? 'Hero' : 'Ally ' + i),
          race:         m.race         || 'human',
          classId:      m.classId      || 'warrior',
          backgroundId: m.backgroundId || null,
          colorId:      m.colorId      || 'default',
          level: 1, exp: 0, hp: 0
        };
      });
    }
    return [
      { name: 'Hero',    race: 'human',    classId: 'warrior', backgroundId: null, colorId: 'default', level: 1, exp: 0, hp: 0 },
      { name: 'Ally I',  race: 'elf',      classId: 'mage',    backgroundId: null, colorId: 'default', level: 1, exp: 0, hp: 0 },
      { name: 'Ally II', race: 'beastkin', classId: 'archer',  backgroundId: null, colorId: 'default', level: 1, exp: 0, hp: 0 }
    ];
  }

  /**
   * Serialize a Grid to a plain object for transmission.
   * @param {Grid} grid
   * @returns {object}
   */
  function _serializeGrid(grid) {
    var tiles = [];
    for (var r = 0; r < grid.size; r++) {
      tiles[r] = [];
      for (var c = 0; c < grid.size; c++) {
        tiles[r][c] = grid.tiles[r][c].terrain.name;
      }
    }
    return {
      size:          grid.size,
      tiles:         tiles,
      playerSpawns:  grid.playerSpawns,
      enemySpawns:   grid.enemySpawns,
      market:        grid.market,
    };
  }

  /**
   * Reconstruct a Grid from a serialized object.
   * @param {object} data - produced by _serializeGrid()
   * @returns {Grid}
   */
  function _deserializeGrid(data) {
    var grid = new Grid(data.size);
    grid.tiles = [];
    for (var r = 0; r < data.size; r++) {
      grid.tiles[r] = [];
      for (var c = 0; c < data.size; c++) {
        var terrainName = data.tiles[r][c];
        var terrain = Object.values(TERRAIN).find(function (entry) {
          return entry.name === terrainName;
        }) || TERRAIN.GRASS;
        grid.tiles[r][c] = new Tile(r, c, terrain);
      }
    }
    grid.playerSpawns = data.playerSpawns;
    grid.enemySpawns  = data.enemySpawns;
    attachMarketTerrain(grid, data.market);
    return grid;
  }

  /**
   * Wire up the Multiplayer lobby UI buttons and callbacks.
   * Called whenever the lobby screen is shown.
   */
  function _initLobbyUI() {
    var statusEl   = document.getElementById('lobby-status');
    var errorEl    = document.getElementById('lobby-error');
    var panelConn  = document.getElementById('lobby-panel-connect');
    var panelWait  = document.getElementById('lobby-panel-waiting');
    var panelMatch = document.getElementById('lobby-panel-matched');
    var codeInput  = document.getElementById('mp-code-input');
    var codeDisp   = document.getElementById('lobby-code-display');
    var hintEl     = document.getElementById('lobby-matched-hint');

    function showPanel(which) {
      panelConn.classList.add('hidden');
      panelWait.classList.add('hidden');
      panelMatch.classList.add('hidden');
      which.classList.remove('hidden');
    }

    function showError(msg) {
      errorEl.textContent = msg;
      errorEl.classList.remove('hidden');
    }

    function clearError() {
      errorEl.classList.add('hidden');
      errorEl.textContent = '';
    }

    // Reset to connect panel
    showPanel(panelConn);
    clearError();
    if (statusEl) statusEl.textContent = 'Challenge a friend to a tactical battle!';

    // ── Event callbacks ──────────────────────────────────────────────────────

    Multiplayer.onRoomCreated = function (code) {
      codeDisp.textContent = code;
      showPanel(panelWait);
      if (statusEl) statusEl.textContent = 'Waiting for opponent…';
    };

    Multiplayer.onRoomJoined = function () {
      showPanel(panelWait);
      if (statusEl) statusEl.textContent = 'Joined! Waiting for host to start…';
    };

    Multiplayer.onOpponentJoined = function () {
      // Host: opponent joined → auto-start game
      showPanel(panelMatch);
      if (statusEl) statusEl.textContent = 'Opponent connected!';
      if (hintEl)   hintEl.textContent   = 'Setting up battle…';
      // Give the UI a moment to render, then start
      setTimeout(_hostStartMultiplayer, 600);
    };

    Multiplayer.onGameStart = function (data) {
      // Guest: receive game data from host and start battle
      _guestStartMultiplayer(data);
    };

    Multiplayer.onOpponentLeft = function () {
      if (g.multiplayerActive) {
        g.multiplayerActive = false;
        alert('Your opponent disconnected. Returning to title.');
        onBackToTitle();
      } else {
        showPanel(panelConn);
        showError('Opponent disconnected.');
      }
    };

    Multiplayer.onError = function (msg) {
      showError(msg || 'An error occurred.');
    };

    // ── Button handlers ──────────────────────────────────────────────────────

    var btnCreate = document.getElementById('btn-mp-create');
    var btnJoin   = document.getElementById('btn-mp-join');
    var btnBack   = document.getElementById('btn-lobby-back');

    btnCreate.onclick = function () {
      clearError();
      Multiplayer.connect(function (err) {
        if (err) { showError('Could not connect to server.'); return; }
        Multiplayer.createRoom();
      });
    };

    btnJoin.onclick = function () {
      clearError();
      var code = (codeInput.value || '').trim().toUpperCase();
      if (code.length !== 4) { showError('Enter a 4-character room code.'); return; }
      Multiplayer.connect(function (err) {
        if (err) { showError('Could not connect to server.'); return; }
        Multiplayer.joinRoom(code);
      });
    };

    codeInput.oninput = function () {
      codeInput.value = codeInput.value.toUpperCase();
    };

    btnBack.onclick = function () {
      Multiplayer.disconnect();
      g.ui.showScreen('screen-title');
    };
  }

  /**
   * Host: build both parties, generate grid, and broadcast game_start.
   */
  function _hostStartMultiplayer() {
    var hostParty  = _buildQuickParty();
    var guestParty = _buildQuickParty();
    var rawGrid    = createBattlefield(1, new URLSearchParams(window.location.search),Math.floor(Math.random() * 0x100000000));
    var gridData   = _serializeGrid(rawGrid);
    var weatherKey = (function () {
      var keys = Object.keys(WEATHER_TYPES);
      return keys[Math.floor(Math.random() * keys.length)];
    }());

    Multiplayer.sendGameStart({
      hostParty:  hostParty,
      guestParty: guestParty,
      gridData:   gridData,
      weatherKey: weatherKey,
    });

    _launchMultiplayerBattle(hostParty, guestParty, rawGrid, weatherKey, 0);
  }

  /**
   * Guest: receive game_start data from host and launch battle.
   * @param {object} data
   */
  function _guestStartMultiplayer(data) {
    var rawGrid = _deserializeGrid(data.gridData);
    _launchMultiplayerBattle(data.hostParty, data.guestParty, rawGrid, data.weatherKey, 1);
  }

  /**
   * Common entry point for both host and guest.
   * @param {Array}  hostParty   3-member party config for the host
   * @param {Array}  guestParty  3-member party config for the guest
   * @param {Grid}   grid        Pre-generated/deserialized grid
   * @param {string} weatherKey  Key into WEATHER_TYPES
   * @param {number} playerIdx   0 = host, 1 = guest
   */
  function _launchMultiplayerBattle(hostParty, guestParty, grid, weatherKey, playerIdx) {
    if (typeof BABYLON === 'undefined') {
      alert('Babylon.js could not be loaded. Please reload.');
      return;
    }

    g.multiplayerActive = true;
    g.multiplayerIdx    = playerIdx;
    g.stage             = 1;
    g.weather           = WEATHER_TYPES[weatherKey] || WEATHER_TYPES.clear;

    // ── Tear down previous scene ──────────────────────────────────────────
    if (g.scene) { g.scene.dispose(); g.scene = null; }
    if (typeof gameLoop !== 'undefined') { gameLoop.stop(); gameLoop.start(); }

    // ── Show battle screen ────────────────────────────────────────────────
    var battleScreenEl = document.getElementById('screen-battle');
    if (battleScreenEl) {
      battleScreenEl.classList.remove('hidden');
      battleScreenEl.classList.add('active');
      battleScreenEl.style.opacity = '0';
    }
    g.ui.showBattleScreen();
    // Skip loading screen since we already loaded in Electron

    setTimeout(function () {
      _setupMultiplayerBattle(hostParty, guestParty, grid, playerIdx);
    }, 80);
  }

  /**
   * Build units, place them, init scene + combat for a multiplayer match.
   */
  function _setupMultiplayerBattle(hostParty, guestParty, grid, playerIdx) {
    g.grid = grid;

    var localParty  = playerIdx === 0 ? hostParty  : guestParty;
    var remoteParty = playerIdx === 0 ? guestParty : hostParty;

    // ── Create local units (player-controlled) ────────────────────────────
    var localUnits = localParty.map(function (m, i) {
      return createPartyMember({
        name:     m.name     || (i === 0 ? 'Hero' : 'Ally ' + i),
        race:     m.race     || 'human',
        classId:  m.classId  || 'warrior',
        colorId:  m.colorId  || 'default',
        gender:   m.gender   || 'male',
        level:    1,
        exp:      0,
        isPlayer: i === 0,
        isAlly:   i > 0,
      });
    });

    // ── Create remote units (opponent-controlled, appear as enemies) ──────
    var remoteUnits = remoteParty.map(function (m) {
      return createPartyMember({
        name:     m.name    || 'Foe',
        race:     m.race    || 'human',
        classId:  m.classId || 'warrior',
        colorId:  m.colorId || 'default',
        gender:   m.gender  || 'male',
        level:    1,
        exp:      0,
        isEnemy:  true,
      });
    });

    // ── Unit ordering: host units first (0-2), guest units last (3-5) ─────
    // The "local player indices" are the same set on both clients; what
    // differs is only the isPlayer/isEnemy flags.
    var hostUnits  = playerIdx === 0 ? localUnits  : remoteUnits;
    var guestUnits = playerIdx === 0 ? remoteUnits : localUnits;
    var allUnits   = hostUnits.concat(guestUnits);

    // Unit slots: indices 0-2 = host team, 3-5 = guest team (constant on both clients).
    var MP_HOST_INDICES  = [0, 1, 2];
    var MP_GUEST_INDICES = [3, 4, 5];
    var localIndices = new Set(playerIdx === 0 ? MP_HOST_INDICES : MP_GUEST_INDICES);

    // Set player/ally references for HUD
    g.player  = allUnits[localIndices.values().next().value];
    g.allies  = Array.from(localIndices).slice(1).map(function (i) { return allUnits[i]; });
    g.enemies = allUnits.filter(function (u) { return u.isEnemy; });

    // ── Place units on grid ───────────────────────────────────────────────
    _placeBattleTeam(grid, hostUnits, grid.playerSpawns);
    _placeBattleTeam(grid, guestUnits, grid.enemySpawns);

    // ── Init scene ────────────────────────────────────────────────────────
    g.scene = new GameScene();
    g.scene.init('renderCanvas');
    if (g.scene.engine) g.scene.engine.resize();
    g.scene.renderGrid(g.grid);
    g.ui.showCollateral(g.grid.market, true);
    g.scene.renderUnits(allUnits);
    g.scene.setWeather(g.weather.id);
    g.scene.setClickHandler(function (row, col, rightClick) {
      if (g.combat) g.combat.handleTileClick(row, col, rightClick);
    });

    // ── Init combat ───────────────────────────────────────────────────────
    g.combat = new Combat(
      g.grid,
      allUnits,
      g.scene,
      g.ui,
      function () { _onMpVictory(); },
      function () { _onMpDefeat(); },
      g.weather
    );
    g.combat.localPlayerIndices = localIndices;

    // When the local player takes an action, relay it to the opponent.
    g.combat.onActionTaken = function (action) {
      Multiplayer.sendAction(action);
    };

    // When an action arrives from the opponent, apply it.
    Multiplayer.onAction = function (action) {
      if (g.combat) g.combat.receiveRemoteAction(action);
    };

    // ── HUD ───────────────────────────────────────────────────────────────
    g.ui.setStageNumber(1);
    g.ui.setTurnNumber(1);
    g.ui.showMessage('Multiplayer battle start! Select a unit to act.');
    g.ui.renderPartyPanel(localUnits);

    var weatherBadge = document.getElementById('weather-badge');
    if (weatherBadge && g.weather) {
      weatherBadge.textContent = g.weather.emoji + ' ' + g.weather.name;
      weatherBadge.title = g.weather.description;
      weatherBadge.className = 'weather-' + g.weather.id;
    }

    g.combat.start();
    // No loading screen to hide since we skipped it
  }

  function _onMpVictory() {
    g.multiplayerActive = false;
    Multiplayer.sendAction({ kind: 'game_over', result: 'defeat' });
    g.ui.showMessage('You won! 🎉');
    setTimeout(function () { onBackToTitle(); }, 2500);
  }

  function _onMpDefeat() {
    g.multiplayerActive = false;
    Multiplayer.sendAction({ kind: 'game_over', result: 'victory' });
    g.ui.showMessage('You were defeated. Better luck next time!');
    setTimeout(function () { onBackToTitle(); }, 2500);
  }

  // ─── Boot on DOMContentLoaded ────────────────────────────────────────────────

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose functions needed by StoryManager and auth module
  g.refreshTitleBackdrop = refreshTitleBackdrop;
  g.disposeTitleBackdrop = disposeTitleBackdrop;
  g.startBattle          = startBattle;
  g.playBellmarch        = openBellmarchDemo;
  g.beginDistrictFight   = beginDistrictFight;
  g.enterStoryBellmarch  = enterStoryBellmarch;
  g.continueDistrictStory = function () {
    if (!g.story || !g.district || g.district.questNode().id !== 'complete') return;
    g.district.close();
    g.district = null;
    var chapter = g.story.getCurrentChapter();
    if (chapter) g.ui.playCutscene(chapter.title,g.story._resolveLines(chapter.opening),() => startBattle(false));
  };
  g.enterStoryBellmarch = function () { openBellmarch(createBellmarchScenario()); };
  g.playEditorScenario   = playEditorScenario;
  g.onBackToTitle        = onBackToTitle;
  g.saveProgress         = saveProgress;
  g.distributeExp        = distributeExp;
  g.visitSupplyShop      = function (onClose) { showSupplyShop(g, onClose); };
  g.awardBattleGold      = function () { g.gold += _goldRewardForStage(g.stage); };
  g.openBellmarch        = function () { openBellmarch(createBellmarchScenario()); };
  g.updateContinueButton = _updateContinueButton;

  return g;

}());
