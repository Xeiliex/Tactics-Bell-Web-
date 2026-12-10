/* jshint esversion: 6 */
'use strict';

// ═══════════════════════════════════════
//  COMBAT SYSTEM
// ═══════════════════════════════════════

var COMBAT_STATE = {
  IDLE:          'IDLE',
  PLAYER_SELECT: 'PLAYER_SELECT',
  PLAYER_MOVE:   'PLAYER_MOVE',
  PLAYER_ACTION: 'PLAYER_ACTION',
  PLAYER_TARGET: 'PLAYER_TARGET',
  EXECUTING:     'EXECUTING',
  ALLY_TURN:     'ALLY_TURN',
  ENEMY_TURN:    'ENEMY_TURN',
  REMOTE_TURN:   'REMOTE_TURN',   // waiting for opponent action in multiplayer
  DONE:          'DONE'
};

function spawnBattleCivilians(grid) {
  return (grid.market?.civilians || []).flatMap(placement => {
    var tile = grid.getTile(placement.row, placement.col);
    var refuge = Array.isArray(placement.refuge) && grid.getTile(...placement.refuge);
    if (!tile?.terrain.passable || tile.unit || !refuge?.terrain.passable) return [];
    var unit = new Character({ name: placement.name, raceId: 'human', classId: 'warrior',
      emoji: '🕊️', overrideMeshColor: { r: .42, g: .54, b: .37 } });
    unit.hp = unit.maxHp = 12;
    unit.gridRow = tile.row;
    unit.gridCol = tile.col;
    unit.civilian = { id: placement.id, refuge: refuge, escort: !!placement.escort, sheltered: false };
    tile.unit = unit;
    return [unit];
  });
}

/**
 * Combat manages turn order, state machine, and resolves actions.
 *
 * @param {Grid}       grid
 * @param {Character[]} units   – all units in battle (players + allies + enemies)
 * @param {GameScene}  scene
 * @param {GameUI}     ui
 * @param {Function}   onVictory(expGained)
 * @param {Function}   onDefeat()
 * @param {object}     [weather] – WEATHER_TYPES entry; defaults to WEATHER_TYPES.clear
 */
function Combat(grid, units, scene, ui, onVictory, onDefeat, weather) {
  this.grid      = grid;
  this.units     = units;
  this.scene     = scene;
  this.ui        = ui;
  this.onVictory = onVictory;
  this.onDefeat  = onDefeat;
  this.weather   = weather || (typeof WEATHER_TYPES !== 'undefined' ? WEATHER_TYPES.clear : { spdMod: 0, hitMod: 0 });

  this.state           = COMBAT_STATE.IDLE;
  this.turnOrder       = [];
  this.currentIdx      = 0;
  this.turnNumber      = 1;
  this.selectedUnit    = null;
  this.movableTiles    = [];
  this.targetableTiles = [];
  this.pendingSkill    = null;   // skill being used (null = basic attack)
  this.onNewRound      = null;   // optional fn(turnNumber) called at the start of each new round
  this.onTargeting     = null;

  // ── Multiplayer fields ────────────────────────────────────────────────────
  // Set localPlayerIndices to a Set of unit indices controlled by this client.
  // When null the combat system runs in single-player mode (AI for all non-player units).
  this.localPlayerIndices = null;
  // Callback fired whenever this client takes an action, so game.js can relay it
  // to the opponent.  Signature: fn(actionObject).
  this.onActionTaken = null;
  this._stillbellTriggered = false;
}

function playStillbellChime() {
  var AudioContextType = typeof AudioContext !== 'undefined' ? AudioContext :
    (typeof webkitAudioContext !== 'undefined' ? webkitAudioContext : null);
  if (!AudioContextType) return false;
  try {
    var audio = new AudioContextType();
    if (audio.state === 'suspended') audio.resume().catch(function () {});
    [55, 82.4, 110].forEach(function (frequency, index) {
      var start = audio.currentTime + 0.025;
      var tone = audio.createOscillator();
      var gain = audio.createGain();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.055 / (index + 1), start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 2.2);
      tone.connect(gain).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 2.2);
    });
    setTimeout(function () { audio.close().catch(function () {}); }, 2400);
    return true;
  } catch (error) {
    return false;
  }
}

Combat.prototype._tryTriggerStillbell = function (unit) {
  if (this._stillbellTriggered || !unit?.isPlayer || unit.hpRatio() > 0.25) return false;
  this._stillbellTriggered = true;
  playStillbellChime();
  this.ui.showMessage('A deep bronze note rolls from the Stillbell.');
  return true;
};

var WEAPON_SCHOOL = {
  PHYSICAL: 'physical',
  ARCANE: 'arcane',
  HOLY: 'holy'
};

Combat.prototype.weaponSchool = function (attacker, skill) {
  if (!skill || skill.type !== 'magic') {
    return WEAPON_SCHOOL.PHYSICAL;
  }
  var holyIds = ['holylight', 'strike', 'holyblade', 'smite', 'holywrath', 'holyguard', 'holyjudgment', 'purge', 'sacredshield', 'divinestrike'];
  if (holyIds.indexOf(skill.id) >= 0) return WEAPON_SCHOOL.HOLY;
  return WEAPON_SCHOOL.ARCANE;
};

Combat.prototype._weaponTriangleMultiplier = function (attacker, target, skill) {
  if (!target) return 1;
  var attackerSchool = this.weaponSchool(attacker, skill);
  var targetSchool = target.classId && CLASSES[target.classId]
    ? this.weaponSchool(target, target.skills && target.skills.find(function (item) { return item.type === 'magic'; }))
    : WEAPON_SCHOOL.PHYSICAL;
  if (attackerSchool === WEAPON_SCHOOL.PHYSICAL && targetSchool === WEAPON_SCHOOL.ARCANE) return 1.25;
  if (attackerSchool === WEAPON_SCHOOL.ARCANE && targetSchool === WEAPON_SCHOOL.HOLY) return 1.25;
  if (attackerSchool === WEAPON_SCHOOL.HOLY && targetSchool === WEAPON_SCHOOL.PHYSICAL) return 1.25;
  if (attackerSchool === WEAPON_SCHOOL.ARCANE && targetSchool === WEAPON_SCHOOL.PHYSICAL) return 0.8;
  if (attackerSchool === WEAPON_SCHOOL.HOLY && targetSchool === WEAPON_SCHOOL.ARCANE) return 0.8;
  if (attackerSchool === WEAPON_SCHOOL.PHYSICAL && targetSchool === WEAPON_SCHOOL.HOLY) return 0.8;
  return 1;
};

Combat.prototype.isEncounterSkill = function (skill) {
  return !!skill && (!!skill.encounter || skill.power >= 1.8);
};

// ─── Weather helper ───────────────────────────────────────────────────────────

// Returns effective move range for a unit after applying the weather spdMod.
// Always at least 1 so a unit can still escape its starting tile.
Combat.prototype._effectiveMoveRange = function (unit) {
  return Math.max(1, unit.moveRange + this.weather.spdMod - (unit.wetUntil >= this.turnNumber ? 1 : 0));
};

// ─── Turn order ──────────────────────────────────────────────────────────────

Combat.prototype.buildTurnOrder = function () {
  var alive = this.units.filter(function (u) { return !u.civilian && u.isAlive(); });
  alive.sort(function (a, b) { return b.spd - a.spd; });
  this.turnOrder = alive;
  this.currentIdx = 0;
};

Combat.prototype.currentUnit = function () {
  return this.turnOrder[this.currentIdx] || null;
};

Combat.prototype.pendingTurns = function () {
  return this.turnOrder.slice(this.currentIdx + 1).filter(function (unit) { return unit.isAlive(); });
};

Combat.prototype._refreshTurnOrder = function () {
  this.ui.updateTurnOrder(this.pendingTurns(), this.currentUnit(), this.turnNumber);
};

Combat.prototype._changeInitiative = function (target, skill) {
  if (!skill || !skill.initiative || !target.isAlive()) return '';
  var position = this.turnOrder.indexOf(target, this.currentIdx + 1);
  if (position < 0) return '';
  var earlier = skill.initiative === 'advance';
  var destination = earlier ? this.currentIdx + 1 : this.turnOrder.length - 1;
  if (position === destination) return '';
  this.turnOrder.splice(position, 1);
  this.turnOrder.splice(destination, 0, target);
  this._refreshTurnOrder();
  return target.name + (earlier ? ' moves to the front of the queue.' : ' moves to the end of the round.');
};

// ─── Start ───────────────────────────────────────────────────────────────────

Combat.prototype.start = function () {
  this.buildTurnOrder();
  this.evacuateCivilians();
  this.state = COMBAT_STATE.PLAYER_SELECT;
  if (this.onNewRound) { this.onNewRound(1); }
  this.advanceToCurrentUnit();
};

Combat.prototype.advanceToCurrentUnit = function () {
  var unit = this.currentUnit();
  if (!unit) { this.endRound(); return; }

  // Tick status effects (burn damage, stun expiry).  Show each message briefly.
  var self = this;
  var statusMsgs = unit.startTurn();
  var standingTile = this.grid.getTile(unit.gridRow, unit.gridCol);
  if (standingTile && standingTile.fire && unit.isAlive()) {
    statusMsgs.push(unit.name + ' took ' + unit.takeDamage(3) + ' damage from the fire.');
  }
  this._tryTriggerStillbell(unit);
  statusMsgs.forEach(function (msg) { self.ui.showMessage(msg); });
  this._refreshTurnOrder();
  var local = this.localPlayerIndices === null ? !unit.isEnemy && !unit.isAlly :
    this.localPlayerIndices.has(this.units.indexOf(unit));
  this.ui.setCanSkip(local && unit.isAlive() && !unit.hasActed);

  // Burn might have killed the unit — check before proceeding.
  if (!unit.isAlive()) {
    if (standingTile) standingTile.unit = null;
    self.scene.removeUnit(unit);
    self.ui.updateUnitPanel(unit);
    if (self.checkEndConditions()) return;
    setTimeout(function () { self.nextUnit(); }, 600);
    return;
  }

  // ── Multiplayer: route by local/remote ownership ──────────────────────────
  if (this.localPlayerIndices !== null) {
    var unitIdx = this.units.indexOf(unit);
    if (this.localPlayerIndices.has(unitIdx)) {
      // This unit belongs to the local player — use normal player-turn flow.
      this.state = COMBAT_STATE.PLAYER_SELECT;
      this.ui.setPhaseDisplay('Your Turn');
      this.ui.showUnitPanel(unit);
      if (unit.hasActed) {
        this.ui.showMessage(unit.name + ' is Stunned — turn skipped! 💫');
        setTimeout(function () { self.nextUnit(); }, 800);
      } else {
        this.ui.showMessage(unit.name + '\'s turn. Select a unit to act.');
        this.scene.setUnitGlow(unit, true);
      }
    } else {
      // This unit belongs to the remote player — wait for a network action.
      this.state = COMBAT_STATE.REMOTE_TURN;
      this.ui.setPhaseDisplay('Opponent\'s Turn');
      this.ui.showUnitPanel(unit);
      if (unit.hasActed) {
        // Stunned remote unit: auto-skip (same as stun skip locally).
        setTimeout(function () { self.nextUnit(); }, 800);
      } else {
        this.ui.showMessage('Waiting for opponent…');
      }
    }
    return;
  }

  // ── Single-player: original routing ──────────────────────────────────────
  if (unit.isEnemy) {
    this.state = COMBAT_STATE.ENEMY_TURN;
    this.ui.setPhaseDisplay('Enemy Turn');
    this.ui.showUnitPanel(unit);
    setTimeout(function () { self.runAITurn(unit); }, 700);
  } else if (unit.isAlly) {
    this.state = COMBAT_STATE.ALLY_TURN;
    this.ui.setPhaseDisplay('Ally Turn');
    this.ui.showMessage(unit.name + '\'s turn.');
    this.ui.showUnitPanel(unit);
    // Stun skips AI action entirely
    if (unit.hasActed) {
      setTimeout(function () { self.nextUnit(); }, 600);
    } else {
      setTimeout(function () { self.runAITurn(unit); }, 700);
    }
  } else {
    this.state = COMBAT_STATE.PLAYER_SELECT;
    this.ui.setPhaseDisplay('Your Turn');
    this.ui.showUnitPanel(unit);
    if (unit.hasActed) {
      // Stunned player: skip turn automatically
      this.ui.showMessage(unit.name + ' is Stunned — turn skipped! 💫');
      setTimeout(function () { self.nextUnit(); }, 800);
    } else {
      this.ui.showMessage(unit.name + '\'s turn. Select a unit to act.');
      this.scene.setUnitGlow(unit, true);
    }
  }
  if (this.onTurnReady) this.onTurnReady();
};

// ─── End of round / next unit ────────────────────────────────────────────────

Combat.prototype.nextUnit = function () {
  if (this.closed) return;
  var previous = this.currentUnit();
  if (previous && previous !== this.selectedUnit) this.scene.setUnitGlow(previous, false);
  if (this.selectedUnit) {
    this.scene.setUnitGlow(this.selectedUnit, false);
    this.selectedUnit = null;
  }
  this.scene.clearHighlights();
  this.ui.hideActionMenu();
  this.ui.hideSkillMenu();

  if (this.aimingPotion || this.windowAim) this.ui.setPotionAiming(false);
  this.windowAim = null;
  this.aimingPotion = false;
  this.targetableTiles = [];
  this.pendingSkill = null;
  if (this.onTargeting) this.onTargeting([]);
  do { this.currentIdx++; }
  while (this.currentIdx < this.turnOrder.length && !this.currentUnit().isAlive());
  if (this.currentIdx >= this.turnOrder.length) {
    this.endRound();
  } else {
    this.advanceToCurrentUnit();
  }
};

Combat.prototype.endRound = function () {
  this.turnNumber++;
  this.ui.setTurnNumber(this.turnNumber);

  // Apply weather effects on terrain at the start of a new round.
  this._applyWeatherTerrainChanges();
  this._advanceTerrainHazards();
  this.evacuateCivilians();
  // Notify listeners (e.g. story battle events) that a new round has started
  if (this.onNewRound) { this.onNewRound(this.turnNumber); }
  // Rebuild turn order (units may have died)
  this.buildTurnOrder();
  this.advanceToCurrentUnit();
};

Combat.prototype.reportCivilians = function () {
  var civilians = this.units.filter(unit => unit.civilian);
  if (!civilians.length) return;
  var safe = civilians.filter(unit => unit.civilian.sheltered).length;
  var casualties = civilians.filter(unit => !unit.isAlive()).length;
  var escort = civilians.find(unit => unit.civilian.escort && unit.isAlive() && !unit.civilian.sheltered);
  this.grid.market.civilianStatus = safe + ' safe · ' + casualties + ' casualties' +
    (escort ? ' · Stay beside ' + escort.name + ' to escort' : '');
  this.ui.showCollateral(this.grid.market, false);
};

Combat.prototype.evacuateCivilians = function () {
  var grid = this.grid;
  for (var unit of this.units) {
    if (!unit.civilian || !unit.isAlive() || unit.civilian.sheltered) continue;
    var origin = grid.getTile(unit.gridRow, unit.gridCol);
    if (unit.civilian.escort && !grid.neighbours(origin.row, origin.col)
      .some(tile => tile.unit?.isAlive() && (tile.unit.isPlayer || tile.unit.isAlly))) continue;
    var refuge = unit.civilian.refuge;
    var path = grid.findPath(origin.row, origin.col, refuge.row, refuge.col, Infinity,
      tile => !tile.unit && !tile.fire && tile.terrain !== TERRAIN.ICE);
    if (!path) continue;
    var route = path.slice(0, unit.civilian.escort ? 2 : 3);
    var destination = route.at(-1) || origin;
    if (destination !== origin) {
      origin.unit = null;
      destination.unit = unit;
      unit.gridRow = destination.row;
      unit.gridCol = destination.col;
    }
    if (destination === refuge && !destination.fire) {
      destination.unit = null;
      unit.civilian.sheltered = true;
    }
    var onArrival = unit.civilian.sheltered ? () => this.scene.removeUnit(unit) : null;
    if (route.length) this.scene.moveUnit(unit, onArrival, route);
    else if (onArrival) onArrival();
  }
  this.reportCivilians();
};

Combat.prototype.harmCivilian = function (unit, damage, side) {
  if (!unit?.civilian || !unit.isAlive() || unit.civilian.sheltered) return;
  unit.takeDamage(damage);
  this.ui.showFloatingNumber(unit, '-' + damage, '#ff4444');
  if (!unit.isAlive()) {
    this.grid.getTile(unit.gridRow, unit.gridCol).unit = null;
    this.scene.removeUnit(unit);
    this.recordCivilianCasualty(side);
  }
};

Combat.prototype.recordCivilianCasualty = function (side) {
  var losses = this.grid.market.losses;
  losses[side] = (losses[side] || 0) + 5;
  this.reportCivilians();
};

Combat.prototype._advanceTerrainHazards = function () {
  var grid = this.grid;
  var changed = [];
  var spreading = [];
  var wind = grid.market?.wind?.direction ?? 1;
  grid.tiles.flat().forEach(tile => {
    if (tile.terrain === TERRAIN.ICE && --tile.iceRounds <= 0) {
      thawShallows(tile);
      changed.push(tile);
      if (tile.unit) {
        var unit = tile.unit;
        var shore = iceRescueSquare(grid, tile);
        this._applyColdPenalty(unit);
        if (shore) {
          tile.unit = null;
          shore.unit = unit;
          unit.gridRow = shore.row;
          unit.gridCol = shore.col;
          this.scene.moveUnit(unit, null, [shore], 'rescue');
        }
        this.ui.showMessage('Ice melted under ' + unit.name + '.');
      }
    }
    if (!tile.fire) return;
    this.harmCivilian(tile.unit, 3, tile.fire.side);
    if (grid.market) this._damageTerrain(describeImpact(grid, tile), tile.fire.side);
    if (!tile.fire) return;
    var [dr, dc] = MARKET_DIRECTIONS[wind];
    var next = grid.getTile(tile.row + dr, tile.col + dc);
    if (this.weather.id !== 'rain' && tile.fire.rounds === 3 &&
        fireCanBurn(grid, next) && !next.fire && !next.scorched &&
        grid.shotProfile(tile.row, tile.col, next.row, next.col, false).visible) {
      spreading.push({ tile: next, side: tile.fire.side });
    }
    tile.fire.rounds -= this.weather.id === 'rain' ? 2 : 1;
    if (tile.fire.rounds <= 0) {
      tile.fire = null;
      tile.scorched = true;
      this.scene.renderTileHazard?.(tile);
    }
  });
  spreading.forEach(entry => this._ignite(entry.tile, entry.side));
  if (changed.length) this.scene.changeTileTerrain(changed);
};

Combat.prototype._applyColdPenalty = function (unit) {
  var damage = unit.takeDamage(Math.min(6, Math.max(0, unit.hp - 1)));
  unit.wetUntil = this.turnNumber + 1;
  this.ui.updateUnitPanel(unit);
  if (damage) this.ui.showFloatingNumber(unit, '-' + damage, '#9ad7f4');
};

Combat.prototype._stressIce = function (unit, origin, route) {
  var dry = origin.terrain === TERRAIN.ICE ? null : origin;
  var lastDryIndex = -1;
  for (var i = 0; i < route.length; i++) {
    var step = route[i];
    if (step.terrain !== TERRAIN.ICE) { dry = step; lastDryIndex = i; continue; }
    if (--step.iceStrength > 0) continue;
    thawShallows(step);
    this.scene.changeTileTerrain([step]);
    this._applyColdPenalty(unit);
    if (!dry) return { route: route.slice(0, i + 1).concat(iceRescueSquare(this.grid, step) || step),
      broken: true };
    return { route: route.slice(0, i + 1).concat(route.slice(lastDryIndex + 1, i).reverse(), dry),
      broken: true };
  }
  return { route: route, broken: false };
};

/**
 * At the start of a new round, iterate through all tiles and apply any
 * terrain transformations defined by the current weather type.
 */
Combat.prototype._applyWeatherTerrainChanges = function () {
  if (!this.weather || !this.weather.terrainChanges) return;

  var changes = this.weather.terrainChanges;
  var changedTiles = [];

  for (var r = 0; r < this.grid.size; r++) {
    for (var c = 0; c < this.grid.size; c++) {
      var tile = this.grid.tiles[r][c];
      if (this.grid.market && tile.terrain === TERRAIN.WATER) continue;
      var effect = changes[tile.terrain.name];
      if (effect && Math.random() < effect.prob) {
        tile.terrain = effect.to;
        changedTiles.push(tile);
      }
    }
  }
  if (changedTiles.length > 0) this.scene.changeTileTerrain(changedTiles);
};

// ─── Victory / defeat checks ─────────────────────────────────────────────────

Combat.prototype.checkEndConditions = function () {
  var enemies  = this.units.filter(function (u) { return u.isEnemy && u.isAlive(); });
  var heroAlive = this.units.some(function (u) { return u.isPlayer && u.isAlive(); });

  if (enemies.length === 0) {
    this.state = COMBAT_STATE.DONE;
    this.ui.setCanSkip(false);
    var expGained = this.units
      .filter(function (u) { return u.isEnemy && !u.isAlive(); })
      .reduce(function (sum, u) { return sum + u.expReward(); }, 0);
    var self = this;
    setTimeout(function () { if (!self.closed) self.onVictory(expGained); }, 800);
    return true;
  }

  if (!heroAlive) {
    this.state = COMBAT_STATE.DONE;
    this.ui.setCanSkip(false);
    var self = this;
    setTimeout(function () { if (!self.closed) self.onDefeat(); }, 800);
    return true;
  }
  return false;
};

// ─── PLAYER INPUT ────────────────────────────────────────────────────────────

/**
 * Called by the scene's click handler.
 */
Combat.prototype.handleTileClick = function (row, col, rightClick) {
  if (this.state === COMBAT_STATE.EXECUTING || this.state === COMBAT_STATE.DONE) return;
  if (this.state === COMBAT_STATE.ENEMY_TURN)  return;
  if (this.state === COMBAT_STATE.ALLY_TURN)   return;
  if (this.state === COMBAT_STATE.REMOTE_TURN) return;

  var clickedUnit = this.unitAt(row, col);
  if (rightClick && (clickedUnit !== this.currentUnit() ||
      (this.state !== COMBAT_STATE.PLAYER_SELECT && this.state !== COMBAT_STATE.PLAYER_ACTION))) return;

  if (this.state === COMBAT_STATE.PLAYER_ACTION) {
    if (clickedUnit === this.currentUnit()) this.ui.showActionMenu(clickedUnit);
    else this.ui.hideActionMenu();
    return;
  }

  if (this.state === COMBAT_STATE.PLAYER_SELECT) {
    // Select own unit
    var cur = this.currentUnit();
    if (clickedUnit && !clickedUnit.isEnemy && clickedUnit === cur) {
      this.selectUnit(cur);
    } else if (clickedUnit) {
      this.ui.showUnitPanel(clickedUnit);
    }
    return;
  }

  if (this.state === COMBAT_STATE.PLAYER_MOVE) {
    // Click on highlighted tile → move there; click self → cancel
    var cur = this.currentUnit();
    if (clickedUnit === cur) {
      this.scene.clearHighlights();
      if (cur.hasActed) {
        this.nextUnit();
      } else {
        this.state = COMBAT_STATE.PLAYER_ACTION;
        this.ui.showActionMenu(cur);
      }
      return;
    }
    var inRange = this.movableTiles.some(function (t) { return t.row === row && t.col === col; });
    if (inRange && !clickedUnit) {
      this.doMove(cur, row, col);
    } else {
      // Cancel back to select
      this.cancelSelect();
    }
    return;
  }

  if (this.state === COMBAT_STATE.PLAYER_TARGET) {
    var inRange = this.targetableTiles.some(function (t) { return t.row === row && t.col === col; });
    if (!inRange) return;

    var cur  = this.currentUnit();
    if (this.windowAim) { this.fireWindowArrow(cur,row,col); return; }
    if (this.aimingPotion) { this.throwPotion(cur, row, col); return; }
    var skill = this.pendingSkill;
    if (!clickedUnit && skill?.id === 'icelance') { this.freezeWater(cur, row, col); return; }

    if (skill && skill.targetsAllies) {
      // Heal target must be allied unit
      if (clickedUnit && !clickedUnit.isEnemy) {
        this.doAttack(cur, clickedUnit, skill);
      }
    } else {
      if (clickedUnit && clickedUnit.isEnemy) {
        this.doAttack(cur, clickedUnit, skill);
      }
    }
    return;
  }
};

// ─── Actions ─────────────────────────────────────────────────────────────────

Combat.prototype.selectUnit = function (unit) {
  if (this.selectedUnit) this.scene.setUnitGlow(this.selectedUnit, false);
  this.selectedUnit = unit;
  this.scene.setUnitGlow(unit, true);
  this.ui.showUnitPanel(unit);

  this.state = COMBAT_STATE.PLAYER_ACTION;
  this.ui.showActionMenu(unit);
};

Combat.prototype.beginMove = function (unit) {
  unit = unit || this.currentUnit();
  if (!unit || unit.hasMoved || unit !== this.currentUnit()) return;
  this.ui.hideActionMenu();
  this.selectedUnit = unit;
  if (this.scene.setUnitGlow) this.scene.setUnitGlow(unit, true);
  this.state = COMBAT_STATE.PLAYER_MOVE;
  this.movableTiles = this.moveOptions(unit).filter(function (tile) {
    return !this.unitAt(tile.row, tile.col);
  }, this);
  this.scene.clearHighlights();
  this.scene.highlightTiles(this.movableTiles, 'move');
  this.scene.highlightTiles([this.grid.getTile(unit.gridRow, unit.gridCol)].concat(this.movableTiles), 'move');
  this.ui.showMessage(unit.hasActed ?
    'Choose where to reposition ' + unit.name + '. The turn ends after moving.' :
    'Choose where to move ' + unit.name + '.');
};

Combat.prototype.moveOptions = function (unit) {
  var grid = this.grid;
  var range = this._effectiveMoveRange(unit);
  var start = grid.getTile(unit.gridRow, unit.gridCol);
  var tiles = new Set(grid.reachableTiles(unit.gridRow, unit.gridCol, range));
  MARKET_DIRECTIONS.forEach(function ([dr, dc]) {
    [1, 2].forEach(function (distance) {
      var tile = start.roofBuildingId
        ? grid.getTileAtPosition(start.x + dc * distance, start.y + dr * distance, start.z)
        : grid.getTile(start.row + dr * distance, start.col + dc * distance);
      if (tile && grid.specialTraversal(start.row, start.col, tile.row, tile.col, range)) tiles.add(tile);
    });
  });
  return Array.from(tiles);
};

Combat.prototype.movementPlan = function (unit, row, col) {
  var range = this._effectiveMoveRange(unit);
  var route = this.grid.findPath(unit.gridRow, unit.gridCol, row, col, range);
  var special = this.grid.specialTraversal(unit.gridRow, unit.gridCol, row, col, range);
  if (route && route.length && (!special || route.length <= 2)) return { route: route };
  if (!special) return null;
  return { route: [this.grid.getTile(row, col)], special: special };
};

Combat.prototype.passageDestination = function (unit) {
  if (unit !== this.currentUnit() || unit.hasMoved || this.state !== COMBAT_STATE.PLAYER_ACTION) return null;
  const origin = this.grid.getTile(unit.gridRow,unit.gridCol);
  return (this.grid.passages.get(origin) || []).find(tile =>
    !tile.unit && this.movementPlan(unit,tile.row,tile.col)) || null;
};

Combat.prototype.cancelSelect = function () {
  var cur = this.currentUnit();
  this.scene.setUnitGlow(cur, false);
  this.scene.clearHighlights();
  this.selectedUnit = null;
  this.movableTiles = [];
  this.state = COMBAT_STATE.PLAYER_SELECT;
  this.ui.showMessage('Select a unit to act.');
};

Combat.prototype.doMove = function (unit, row, col) {
  var self   = this;
  var oldTile = this.grid.getTile(unit.gridRow, unit.gridCol);
  var newTile = this.grid.getTile(row, col);
  var plan = this.movementPlan(unit, row, col);
  if (!plan || newTile.unit) return;
  var roll = plan.special === 'ford' ? Math.floor(Math.random() * 20) + 1 : null;
  var success = roll === null || roll + Math.floor(unit.spd / 2) >= 12;
  unit.hasMoved = true;
  if (this.onActionTaken) this.onActionTaken({ kind: 'move', unitIdx: this.units.indexOf(unit),
    row: row, col: col, fordRoll: roll });
  this.scene.clearHighlights();
  if (!success) {
    this.ui.showMessage(unit.name + ' failed the river check (d20: ' + roll + ') and stays on the bank.');
    if (unit.hasActed) {
      this.nextUnit();
    } else {
      this.state = COMBAT_STATE.PLAYER_ACTION;
      this.ui.showActionMenu(unit);
    }
    return;
  }

  var ice = this._stressIce(unit, oldTile, plan.route);
  newTile = ice.route.at(-1);
  oldTile.unit  = null;
  unit.gridRow  = newTile.row;
  unit.gridCol  = newTile.col;
  newTile.unit  = unit;
  if (newTile.terrain !== TERRAIN.FOREST) unit.hiddenInBrush = false;
  this.state = COMBAT_STATE.EXECUTING;

  this.scene.moveUnit(unit, function () {
    if (unit.hasActed) {
      self.nextUnit();
      return;
    }
    self.state = COMBAT_STATE.PLAYER_ACTION;
    self.ui.setCanSkip?.(true);
    self.ui.showActionMenu(unit);
    self.ui.showMessage(unit.name + (ice.broken ? ' broke through the ice and is soaked.' :
      plan.special === 'vault' ? ' vaulted the fence.' :
      plan.special === 'jump' ? ' jumped the roof gap.' :
      plan.special === 'ford' ? ' forded the river (d20: ' + roll + ').' : ' moved.') +
      ' Choose an action.');
  }, ice.route, plan.special);
  if (this.state === COMBAT_STATE.EXECUTING) this.ui.setCanSkip?.(false);
};

Combat.prototype.hideInBrush = function () {
  var unit = this.currentUnit();
  if (this.state !== COMBAT_STATE.PLAYER_ACTION || !unit ||
      this.grid.getTile(unit.gridRow, unit.gridCol).terrain !== TERRAIN.FOREST) return;
  unit.hiddenInBrush = true;
  unit.hasActed = true;
  if (this.onActionTaken) this.onActionTaken({ kind: 'hide', unitIdx: this.units.indexOf(unit) });
  this.ui.hideActionMenu();
  this.ui.showMessage(unit.name + ' is hidden from enemies more than one square away.');
  this.nextUnit();
};

// Called by UI button: attack with basic attack or chosen skill
Combat.prototype.beginTargeting = function (skill) {
  var unit = this.currentUnit();
  if (!unit) return;
  if (skill && this.isEncounterSkill(skill) && unit.encounterUsed) {
    this.ui.showMessage(unit.name + ' has already used an encounter ability this battle.');
    this.ui.showActionMenu(unit);
    return;
  }
  this.aimingPotion = false;
  this.pendingSkill = skill || null;

  var range = skill ? skill.range : unit.attackRange;
  var targetsAllies = skill && skill.targetsAllies;

  var rawTiles = this.grid.tilesInRange(unit.gridRow, unit.gridCol, range);

  // Only keep tiles with valid targets
  var self = this;
  this.targetableTiles = rawTiles.filter(function (t) {
    var u = self.unitAt(t.row, t.col);
    if (!u) return skill?.id === 'icelance' && t.terrain === TERRAIN.SHALLOW_WATER &&
      self.grid.shotProfile(unit.gridRow, unit.gridCol, t.row, t.col, true).visible;
    if (!u.isAlive()) return false;
    if (skill && skill.type === 'initiative' && !self.pendingTurns().includes(u)) return false;
    return (targetsAllies ? !u.isEnemy : u.isEnemy) && self.canAttackFrom(unit, u, skill);
  });

  if (this.targetableTiles.length === 0) {
    if (this.state === COMBAT_STATE.PLAYER_ACTION) this.ui.showActionMenu(unit);
    this.ui.showMessage(skill && skill.type === 'initiative' ?
      'No ally with a turn left is in range and line of sight.' : 'No valid targets in range and line of sight.');
    return;
  }

  this.state = COMBAT_STATE.PLAYER_TARGET;
  this.scene.clearHighlights();
  var hlType = targetsAllies ? 'heal' : 'attack';
  this.scene.highlightTiles(this.targetableTiles, hlType);
  var covered = targetsAllies ? [] : this.targetableTiles.filter(function (tile) {
    var target = self.unitAt(tile.row, tile.col);
    return target && self.targetCover(unit, target, skill) > 0;
  });
  if (covered.length) this.scene.highlightTiles(covered, 'cover');
  if (this.grid.market && skill && skill.id === 'fireball') {
    var threats = new Set();
    this.targetableTiles.forEach(function (tile) {
      MARKET_DIRECTIONS.forEach(function (offset, direction) {
        var outcome = resolveMarketMiss(self.grid, { gridRow: tile.row, gridCol: tile.col }, direction);
        if (outcome.changes.length) threats.add(self.grid.getTile(outcome.impact.row, outcome.impact.col));
      });
    });
    this.scene.highlightTiles(Array.from(threats), 'scatter');
  }
  this.ui.hideActionMenu();
  if (this.onTargeting) this.onTargeting(this.targetableTiles);
  this.ui.showMessage(skill && skill.type === 'initiative' ? 'Choose an ally to move to the front of the queue.' : targetsAllies
    ? 'Choose an ally to heal.'
    : this.grid.market && skill && skill.id === 'fireball'
      ? 'Choose an enemy. Orange marks property at risk.' +
        (covered.length ? ' Teal targets have +2 cover.' : '')
      : (skill?.id === 'icelance' ? 'Choose an enemy or shallow water to freeze.' : 'Choose a target to attack.') +
        (covered.length ? ' Teal targets have +2 cover.' : ''));
};

Combat.prototype.freezeWater = function (unit, row, col, remote) {
  if (unit !== this.currentUnit() || unit.hasActed ||
      this.state !== (remote ? COMBAT_STATE.REMOTE_TURN : COMBAT_STATE.PLAYER_TARGET)) return;
  var spell = this._findSkillById(unit, 'icelance');
  var tile = this.grid.getTile(row, col);
  if (!spell || !tile || this.grid.targetDistance(this.grid.getTile(unit.gridRow, unit.gridCol), tile) > spell.range ||
      !this.grid.shotProfile(unit.gridRow, unit.gridCol, row, col, true).visible || !freezeShallows(tile)) return;
  unit.hasActed = true;
  if (!remote && this.onActionTaken) this.onActionTaken({ kind: 'freeze-water', row, col, unitIdx: this.units.indexOf(unit) });
  this.scene.changeTileTerrain([tile]);
  this.ui.showMessage(unit.name + ' froze the shallows. Thin ice holds for two crossings at most.');
  this.nextUnit();
};

Combat.prototype.lootAt = function (unit) {
  var loot = this.grid.market && this.grid.market.loot || [];
  return loot.find(function (entry) {
    return !entry.taken && !entry.locked && entry.row === unit.gridRow && entry.col === unit.gridCol;
  });
};

function worldItemName(item) {
  if (item === 'healing-potion') return 'healing potion';
  if (item === 'lockpick-kit') return 'lockpick kit';
  if (item === 'key:cave-gate') return 'cave gate key';
  if (item === 'key:keep-screen') return 'keep gate key';
  return item;
}

Combat.prototype.takeWorldItem = function (unit, remote) {
  if (this.state !== (remote ? COMBAT_STATE.REMOTE_TURN : COMBAT_STATE.PLAYER_ACTION) ||
      unit !== this.currentUnit() || unit.hasActed) return;
  var loot = this.lootAt(unit);
  if (!loot) return;
  loot.taken = true;
  (unit.inventory || (unit.inventory = [])).push(loot.item);
  unit.hasActed = true;
  if (!remote && this.onActionTaken) this.onActionTaken({ kind: 'loot', unitIdx: this.units.indexOf(unit) });
  this.scene.renderRoomLoot(loot);
  this.ui.showUnitPanel(unit);
  this.ui.hideActionMenu();
  this.ui.showMessage(unit.name + ' took a ' + worldItemName(loot.item) + '.');
  this.nextUnit();
};

Combat.prototype.adjacentEdges = function (unit,kind) {
  var grid = this.grid;
  return MARKET_DIRECTIONS.flatMap(function ([dr, dc]) {
    return grid.edgeFeatures.get(gridEdgeKey(unit.gridRow, unit.gridCol,
      unit.gridRow + dr, unit.gridCol + dc)) || [];
  }).filter(function (feature) {
    return feature.kind === kind && feature.hp > 0;
  });
};

Combat.prototype.adjacentDoors = function (unit) {
  return this.adjacentEdges(unit,'door');
};

Combat.prototype.adjacentWindows = function (unit) {
  return this.localPlayerIndices ? [] :
    this.adjacentEdges(unit,'window').filter(window => typeof window.shuttered === 'boolean');
};

Combat.prototype.windowArrowTargets = function (unit) {
  if (this.localPlayerIndices || !BOW_CLASSES.includes(unit.classId) || unit.hasActed) return [];
  const origin = this.grid.getTile(unit.gridRow,unit.gridCol);
  const range = unit.attackRange;
  return (this.grid.market?.features || []).flatMap(window => {
    if (window.kind !== 'window' || window.hp <= 0 || typeof window.shuttered !== 'boolean') return [];
    const [dr,dc] = MARKET_DIRECTIONS[window.direction];
    const sides = [this.grid.getTile(window.row,window.col),this.grid.getTile(window.row + dr,window.col + dc)];
    const tile = sides.filter(tile => tile && tile.area === origin.area &&
      this.grid.targetDistance(origin,tile) <= range &&
      this.grid.shotProfile(origin.row,origin.col,tile.row,tile.col,true).visible)
      .sort((a,b) => this.grid.targetDistance(origin,a) - this.grid.targetDistance(origin,b))[0];
    return tile ? [{window,tile}] : [];
  });
};

Combat.prototype.beginWindowArrow = function (unit,projectile) {
  if (this.state !== COMBAT_STATE.PLAYER_ACTION || unit !== this.currentUnit() || !Object.hasOwn(WINDOW_PROJECTILES,projectile)) return;
  const targets = this.windowArrowTargets(unit);
  if (!targets.length) return;
  this.windowAim = projectile;
  this.targetableTiles = targets.map(target => target.tile);
  this.state = COMBAT_STATE.PLAYER_TARGET;
  this.ui.hideActionMenu();
  this.ui.setPotionAiming(true);
  this.scene.highlightTiles(this.targetableTiles,'cover');
  if (this.onTargeting) this.onTargeting(this.targetableTiles);
  this.ui.showMessage('Choose a window along a highlighted tile.');
};

Combat.prototype.fireWindowArrow = function (unit,row,col,roll = Math.floor(Math.random() * 100) + 1) {
  const projectile = WINDOW_PROJECTILES[this.windowAim];
  if (this.state !== COMBAT_STATE.PLAYER_TARGET || unit !== this.currentUnit() || !projectile ||
      !Number.isInteger(roll) || roll < 1 || roll > 100) return false;
  const target = this.windowArrowTargets(unit).find(entry => entry.tile.row === row && entry.tile.col === col);
  if (!target) return false;
  const {window} = target;
  const shattered = roll <= projectile.shatterChance;
  const opened = window.shuttered;
  window.shuttered = false;
  if (shattered) this._damageTerrain({changes:[{id:window.id,hp:0}]},this._impactSide(unit));
  else this.scene.renderMarketFeatures(this.grid,[window.id]);
  this.windowAim = null;
  unit.hasActed = true;
  this.scene.clearHighlights();
  this.ui.setPotionAiming(false);
  if (this.onTargeting) this.onTargeting([]);
  this.ui.showMessage(shattered ? 'The arrow shattered the window.' : opened ?
    'The arrow opened the shutters.' : 'The window stayed intact.');
  this.nextUnit();
  return true;
};

Combat.prototype.arrowSlitTiles = function (unit) {
  if (!BOW_CLASSES.includes(unit.classId)) return [];
  return (this.grid.market?.features || []).filter(edge => edge.kind === 'window' &&
    edge.opening === 'arrow-slit' && edge.hp > 0).map(edge => this.grid.getTile(edge.row,edge.col))
    .filter(tile => tile && (tile.row === unit.gridRow && tile.col === unit.gridCol ||
      !unit.hasMoved && !tile.unit && this.movementPlan(unit,tile.row,tile.col)));
};

Combat.prototype.showArrowSlits = function (unit) {
  const tiles = this.arrowSlitTiles(unit);
  if (!tiles.length) return;
  if (tiles.some(tile => tile.row === unit.gridRow && tile.col === unit.gridCol)) {
    this.ui.showMessage('You are at an arrow slit. Choose Attack and target a unit in sight through the opening.');
    return;
  }
  this.beginMove(unit);
  this.movableTiles = tiles;
  this.scene.clearHighlights();
  this.scene.highlightTiles(tiles,'slit');
  this.ui.showMessage('Choose a highlighted arrow slit firing position, then use Attack.');
};
Combat.prototype.toggleShutter = function (unit,id) {
  if (this.state !== COMBAT_STATE.PLAYER_ACTION || unit !== this.currentUnit() || unit.hasActed) return false;
  const window = this.adjacentWindows(unit).find(feature => feature.id === id);
  if (!window) return false;
  window.shuttered = !window.shuttered;
  this.scene.renderMarketFeatures(this.grid,[id]);
  this.ui.showActionMenu(unit);
  this.ui.showMessage(window.shuttered ? 'Shutters closed.' : 'Shutters opened.');
  return true;
};

Combat.prototype.adjacentLocks = function (unit) {
  return this.adjacentDoors(unit).filter(door => door.locked).concat(
    (this.grid.market?.loot || []).filter(chest => chest.chest && chest.locked && !chest.taken &&
      Math.abs(unit.gridRow - chest.row) + Math.abs(unit.gridCol - chest.col) <= 1 &&
      this.grid.shotProfile(unit.gridRow,unit.gridCol,chest.row,chest.col,false).visible));
};

Combat.prototype.setDoorClosed = function (unit,id,closed,remote = false) {
  if (this.state !== (remote ? COMBAT_STATE.REMOTE_TURN : COMBAT_STATE.PLAYER_ACTION) ||
      unit !== this.currentUnit() || unit.hasActed || typeof closed !== 'boolean') return false;
  var door = this.adjacentDoors(unit).find(feature => feature.id === id);
  if (!door || door.locked || typeof door.closed !== 'boolean' || door.closed === closed) return false;
  door.closed = closed;
  this.scene.renderMarketFeatures(this.grid,[id]);
  if (!remote && this.onActionTaken) this.onActionTaken({kind:'door-state',doorId:id,closed,unitIdx:this.units.indexOf(unit)});
  if (!remote) this.ui.showActionMenu(unit);
  this.ui.showMessage((door.name || 'Door') + (closed ? ' closed.' : ' opened.'));
  return true;
};

Combat.prototype.lockAccess = function (unit, door) {
  return marketLockAccess(unit, door);
};

Combat.prototype.tryLock = function (unit, doorId, remote, remoteRoll) {
  if (this.state !== (remote ? COMBAT_STATE.REMOTE_TURN : COMBAT_STATE.PLAYER_ACTION) ||
      unit !== this.currentUnit() || unit.hasActed) return;
  var door = this.adjacentLocks(unit).find(function (feature) { return feature.id === doorId; });
  var access = door && this.lockAccess(unit, door);
  if (!access) return;
  var roll = access.key ? null : remote ? remoteRoll : Math.floor(Math.random() * 20) + 1;
  if (!access.key && (!Number.isInteger(roll) || roll < 1 || roll > 20)) return;
  var dc = door.lockDC || 12;
  var success = access.key || roll + access.bonus >= dc;
  unit.hasActed = true;
  if (success) {
    door.locked = false;
    if (door.chest) this.scene.renderRoomLoot(door);
    else this.scene.renderMarketFeatures(this.grid, [door.id]);
  }
  if (!remote && this.onActionTaken) this.onActionTaken({ kind: 'lock', doorId: door.id,
    unitIdx: this.units.indexOf(unit), roll: roll });
  this.ui.hideActionMenu();
  this.ui.showMessage((door.name || 'Door') + (success ? ' unlocked' : ' stays locked') +
    (access.key ? ' with the matching key.' : ' (' + roll + ' + ' + access.bonus + ' vs DC ' + dc + ').'));
  this.nextUnit();
};

Combat.prototype.potionTargetTiles = function (unit) {
  var grid = this.grid;
  return [grid.getTile(unit.gridRow, unit.gridCol)].concat(
    grid.tilesInRange(unit.gridRow, unit.gridCol, 3)).filter(function (tile) {
    return grid.shotProfile(unit.gridRow, unit.gridCol, tile.row, tile.col, true).visible;
  });
};

Combat.prototype.beginPotionThrow = function () {
  var unit = this.currentUnit();
  if (this.state !== COMBAT_STATE.PLAYER_ACTION || !unit || unit.hasActed ||
      !(unit.inventory || []).includes('healing-potion')) return;
  this.aimingPotion = true;
  this.targetableTiles = this.potionTargetTiles(unit);
  this.state = COMBAT_STATE.PLAYER_TARGET;
  this.scene.highlightTiles(this.targetableTiles, 'heal');
  this.ui.hideActionMenu();
  this.ui.setPotionAiming(true);
  if (this.onTargeting) this.onTargeting(this.targetableTiles);
  this.ui.showMessage('Choose a square within 3. Splash heals up to 6 HP in that square and its four neighbors.');
};

Combat.prototype.throwPotion = function (unit, row, col, remote) {
  if (this.state !== (remote ? COMBAT_STATE.REMOTE_TURN : COMBAT_STATE.PLAYER_TARGET) ||
      (!remote && !this.aimingPotion) || unit !== this.currentUnit() || unit.hasActed) return;
  var potion = (unit.inventory || []).indexOf('healing-potion');
  if (potion === -1 || !this.potionTargetTiles(unit).some(tile => tile.row === row && tile.col === col)) return;
  unit.inventory.splice(potion, 1);
  unit.hasActed = true;
  unit.hiddenInBrush = false;
  this.aimingPotion = false;
  this.state = COMBAT_STATE.EXECUTING;
  this.ui.setCanSkip(false);
  this.ui.setPotionAiming(false);
  this.scene.clearHighlights();
  if (this.onTargeting) this.onTargeting([]);
  if (!remote && this.onActionTaken) this.onActionTaken({ kind: 'throw-potion',
    unitIdx: this.units.indexOf(unit), row: row, col: col });

  var self = this;
  var impact = { id: 'potion-' + row + '-' + col, gridRow: row, gridCol: col };
  this.scene.playAttackAnimation(unit, impact, 'heal', 'potion', function () {
    if (self.closed) return;
    var total = 0;
    self.units.forEach(function (target) {
      if (!target.isAlive() || Math.abs(target.gridRow - row) + Math.abs(target.gridCol - col) > 1 ||
          !self.grid.shotProfile(row, col, target.gridRow, target.gridCol, true).visible) return;
      var restored = target.healHp(6);
      total += restored;
      if (restored) self.ui.showFloatingNumber(target, '+' + restored, '#69FF47');
      self.ui.updateUnitPanel(target);
    });
    self.ui.showUnitPanel(unit);
    self.ui.showMessage('Healing splash restored ' + total + ' HP.');
    self.nextUnit();
  });
};

Combat.prototype.targetCover = function (attacker, target, skill) {
  var range = skill ? skill.range : attacker.attackRange;
  return this.grid.shotProfile(attacker.gridRow, attacker.gridCol,
    target.gridRow, target.gridCol, range > 1).cover;
};

Combat.prototype.canAttackFrom = function (attacker, target, skill, tile) {
  if (target.civilian?.sheltered) return false;
  var range = skill ? skill.range : attacker.attackRange;
  var row = tile ? tile.row : attacker.gridRow;
  var col = tile ? tile.col : attacker.gridCol;
  var distance = this.grid.targetDistance(this.grid.getTile(row, col), this.grid.getTile(target.gridRow, target.gridCol));
  return distance <= range &&
    !(target.hiddenInBrush && attacker.isEnemy !== target.isEnemy && distance > 1) &&
    this.grid.shotProfile(row, col, target.gridRow, target.gridCol, range > 1).visible;
};

Combat.prototype._attackOptions = function (unit, targets, tile) {
  var self = this;
  var options = [null].concat(unit.skills.filter(function (skill) { return !skill.targetsAllies; }));
  return targets.flatMap(function (target) {
    return options.filter(function (skill) { return self.canAttackFrom(unit, target, skill, tile); })
      .map(function (skill) { return { target: target, skill: skill }; });
  });
};

Combat.prototype.doWait = function () {
  var unit = this.currentUnit();
  if (!unit || unit.hasActed || ![COMBAT_STATE.PLAYER_SELECT, COMBAT_STATE.PLAYER_MOVE,
    COMBAT_STATE.PLAYER_ACTION, COMBAT_STATE.PLAYER_TARGET].includes(this.state)) return;
  unit.hasActed = true;
  this.ui.showMessage(unit.name + ' skipped their turn.');
  if (this.onActionTaken) {
    this.onActionTaken({ kind: 'wait', unitIdx: this.units.indexOf(unit) });
  }
  this.nextUnit();
};

Combat.prototype.doAttack = function (attacker, target, skill, preCalcResult) {
  if (skill && skill.type === 'initiative' && (!this.pendingTurns().includes(target) ||
    Boolean(attacker.isEnemy) !== Boolean(target.isEnemy) || !this.canAttackFrom(attacker, target, skill))) return;
  var remoteAtStart = this.state === COMBAT_STATE.REMOTE_TURN;
  var aiAtStart = this.state === COMBAT_STATE.ALLY_TURN || this.state === COMBAT_STATE.ENEMY_TURN;
  attacker.hiddenInBrush = false;
  var self  = this;
  this.state = COMBAT_STATE.EXECUTING;
  this.ui.setCanSkip(false);
  this.scene.clearHighlights();
  this.ui.hideActionMenu();
  this.ui.hideSkillMenu();
  if (this.onTargeting) this.onTargeting([]);

  // Use a pre-calculated result when supplied (multiplayer: opponent's damage is
  // authoritative so both clients show the same numbers).  Otherwise calculate locally.
  var result    = preCalcResult || this.calcDamage(attacker, target, skill);
  var skillType = skill ? skill.type : 'physical';
  var skillId   = skill ? skill.id   : '';
  if (!preCalcResult) this._rollMarketImpact(result, target, skillId);

  // Notify multiplayer listener (only when we are the attacker, i.e. no preCalcResult).
  if (this.onActionTaken && !preCalcResult) {
    this.onActionTaken({
      kind:        'attack',
      unitIdx:     this.units.indexOf(attacker),
      targetIdx:   this.units.indexOf(target),
      skillId:     skill ? skill.id : null,
      result:      result,
    });
  }

  this._animateResolvedAttack(attacker, target, skillType === 'initiative' ? 'heal' : skillType, skillId, result, function () {
    if (self.closed) return;
    if (skillType === 'initiative') {
      self.ui.showMessage(self._changeInitiative(target, skill) || target.name + ' already acts next.');
    } else if (skillType === 'heal') {
      var healed = target.healHp(result.damage);
      if (self.isEncounterSkill(skill)) attacker.encounterUsed = true;
      self.ui.showFloatingNumber(target, '+' + healed, '#69FF47');
      self.ui.showMessage(attacker.name + ' healed ' + target.name + ' for ' + healed + ' HP!');
    } else if (result.miss) {
      self.ui.showFloatingNumber(target, 'MISS', '#aaaaaa');
      self.ui.showMessage(attacker.name + ' used ' + (skill ? skill.name : 'Attack') +
        ' — MISSED! (rolled ' + result.roll + ')' +
        (result.cover ? ' Target had cover.' : '') + self._applyMarketImpact(attacker, result));
    } else {
      var dealt = target.takeDamage(result.damage);
      self._tryTriggerStillbell(target);
      var critLabel = result.crit ? ' ✦CRITICAL✦' : '';
      var color = result.crit ? '#FFD700' : (skillType === 'magic' ? '#BB86FC' : '#FF6B9D');
      self.ui.showFloatingNumber(target, (result.crit ? '★' : '-') + dealt, color);
      self.ui.showMessage(attacker.name + ' used ' + (skill ? skill.name : 'Attack') +
        critLabel + ' → ' + target.name + ' took ' + dealt + ' damage!' +
        ' (d20: ' + result.roll + ')' + (result.cover ? ' Target had cover.' : ''));
      if (skill && self.isEncounterSkill(skill)) attacker.encounterUsed = true;
      var triangle = result.triangle;
      if (triangle && triangle !== 1) {
        self.ui.showMessage(triangle > 1 ? 'Weapon advantage! ×1.25 damage.' : 'Weapon disadvantage. ×0.80 damage.');
      }
      self._tryMountainCounter(attacker, target);

      // ── Status effects ──────────────────────────────────────────────────
      // Fireball applies Burn (2 HP/turn for 3 turns)
      if (skill && skill.id === 'fireball' && !result.miss && target.isAlive()) {
        target.applyStatus('burn', 3);
        self.ui.showMessage(target.name + ' is Burning! 🔥');
      }
      if (skillId === 'fireball') self._applyDirectFireball(attacker, target, result);
      // Shield Bash applies Stun (skip next action)
      if (skill && skill.id === 'bash' && !result.miss && target.isAlive()) {
        target.applyStatus('stun', 1);
        self.ui.showMessage(target.name + ' is Stunned! 💫');
      }
      var change = self._changeInitiative(target, skill);
      if (change) self.ui.showMessage(change);
    }

    self.ui.updateUnitPanel(target);

    if (!target.isAlive()) {
      self.scene.removeUnit(target);
      var tile = self.grid.getTile(target.gridRow, target.gridCol);
      if (tile) tile.unit = null;
      self.ui.showMessage(target.name + ' was defeated!');
    }

    attacker.hasActed = true;

    if (self.checkEndConditions()) return;
    if (remoteAtStart) {
      self.state = COMBAT_STATE.REMOTE_TURN;
      if (!attacker.hasMoved) return;
      self.nextUnit();
      return;
    }
    if (aiAtStart || (skill && skill.type === 'initiative')) {
      self.nextUnit();
      return;
    }
    if (!attacker.hasMoved) {
      self.beginMove(attacker);
    } else {
      self.nextUnit();
    }
  });
};

// ─── Damage formula ── D&D-inspired d20 hit/miss system ─────────────────────
//
// Each physical or magic attack rolls a virtual d20:
//   • Natural 20  → critical hit  (1.5× damage, minimum 1)
//   • Natural  1  → critical miss (0 damage)
//   • Otherwise   → hit if  d20 + ATK/MAG modifier ≥ Defense Class (DC)
//                   DC = 10 + floor(DEF/RES / 2)
//
// Heal skills bypass the hit roll and always restore HP.
//
// Returns { damage, roll, crit, miss } so callers can show flavour text.

Combat.prototype.calcDamage = function (attacker, target, skill) {
  var skillPower = skill ? skill.power : 1.0;
  var skillType  = skill ? skill.type  : 'physical';

  if (skillType === 'initiative') return { damage: 0, roll: 0, crit: false, miss: false };
  if (skillType === 'heal') {
    return { damage: Math.round(attacker.mag * skillPower), roll: 0, crit: false, miss: false };
  }

  var offensive = (skillType === 'magic') ? attacker.mag : attacker.atk;
  var defensive = (skillType === 'magic') ? target.res   : target.def;

  // Terrain defence bonus on target's tile
  var tile = this.grid.getTile(target.gridRow, target.gridCol);
  if (tile) {
    defensive += (skillType === 'magic') ? tile.terrain.resBonus : tile.terrain.defBonus;
  }

  // d20 roll (1–20) modified by weather visibility penalty
  var roll      = Math.floor(Math.random() * 20) + 1;
  var atkBonus  = Math.floor(offensive / 2);   // reused in both dc check and miss check
  var cover = this.targetCover(attacker, target, skill);
  var dc        = 10 + Math.floor(defensive / 2) + cover;

  var crit = (roll === 20);
  // d20 roll (1–20) modified by weather visibility penalty.
  // Natural 1  → always a critical miss regardless of weather or bonuses.
  // Natural 20 → always a critical hit  regardless of weather or penalties
  //              (crit=true short-circuits the entire miss expression).
  // All other rolls: miss if roll + atkBonus + weather.hitMod < dc.
  var miss = (roll === 1) || (!crit && (roll + atkBonus + this.weather.hitMod < dc));

  if (miss && !crit) {
    return { damage: 0, roll: roll, crit: false, miss: true, cover: cover };
  }

  var raw = offensive * skillPower - defensive * 0.5;
  raw = Math.max(1, Math.round(raw + (Math.random() * 3 - 1)));
  var triangle = this._weaponTriangleMultiplier(attacker, target, skill);
  raw = Math.max(1, Math.round(raw * triangle));

  if (crit) { raw = Math.ceil(raw * 1.5); }

  return { damage: raw, roll: roll, crit: crit, miss: false, cover: cover, triangle: triangle };
};

// ─── AI (ally turns) ─────────────────────────────────────────────────────────

Combat.prototype.runAITurn = function (unit) {
  if (this.closed) return;
  if (!unit.isAlive() || unit.hasActed) { this.nextUnit(); return; }
  var self = this;
  var enemies = this.units.filter(function (other) {
    return other.isEnemy !== unit.isEnemy && other.isAlive() && !other.civilian?.sheltered;
  });
  var skills = unit.skills.filter(function (skill) { return !skill.targetsAllies; }).concat(null);

  function availableHeal() {
    var heals = unit.skills.filter(function (skill) {
      return skill.type === 'heal' && (!self.isEncounterSkill(skill) || !unit.encounterUsed);
    });
    var allies = self.units.filter(function (other) {
      return Boolean(other.isEnemy) === Boolean(unit.isEnemy) && !other.civilian &&
        other.isAlive() && other.hp / other.maxHp < 0.65;
    }).sort(function (a, b) { return a.hp / a.maxHp - b.hp / b.maxHp; });
    for (var ally of allies) {
      var heal = heals.find(function (skill) { return self.canAttackFrom(unit, ally, skill); });
      if (heal) return { target: ally, skill: heal };
    }
    return null;
  }

  function availableAttack(tile) {
    for (var target of enemies) {
      var skill = skills.find(function (option) { return self.canAttackFrom(unit, target, option, tile); });
      if (skill !== undefined) return { target: target, skill: skill };
    }
    return null;
  }

  var healing = availableHeal();
  if (healing) { this.doAttack(unit, healing.target, healing.skill); return; }
  var attack = availableAttack();
  if (attack) { this.doEnemyAttack(unit, attack.target, attack.skill); return; }

  var haste = unit.skills.find(function (skill) { return skill.type === 'initiative'; });
  if (haste) {
    var ally = this.pendingTurns().slice(1).find(function (candidate) {
      return candidate.isEnemy === unit.isEnemy && self.canAttackFrom(unit, candidate, haste);
    });
    if (ally) { this.doAttack(unit, ally, haste); return; }
  }

  var choices = this.grid.reachableTiles(unit.gridRow, unit.gridCol, this._effectiveMoveRange(unit))
    .filter(function (tile) { return !tile.unit; });
  if (!choices.length || !enemies.length) { this.nextUnit(); return; }

  function distance(tile) {
    return Math.min.apply(null, enemies.map(function (enemy) {
      var path = self.grid.findPath(tile.row, tile.col, enemy.gridRow, enemy.gridCol);
      return path ? path.length : Infinity;
    }));
  }

  var destination = choices.find(availableAttack);
  if (!destination) {
    destination = choices.reduce(function (best, tile) {
      return distance(tile) < distance(best) ? tile : best;
    });
  }
  var route = this.grid.findPath(unit.gridRow, unit.gridCol, destination.row, destination.col);
  var origin = this.grid.getTile(unit.gridRow, unit.gridCol);
  var ice = this._stressIce(unit, origin, route);
  destination = ice.route.at(-1);
  origin.unit = null;
  unit.gridRow = destination.row;
  unit.gridCol = destination.col;
  destination.unit = unit;
  unit.hasMoved = true;
  this.scene.moveUnit(unit, function () {
    var healing = availableHeal();
    if (healing) { self.doAttack(unit, healing.target, healing.skill); return; }
    var next = availableAttack();
    if (next) self.doEnemyAttack(unit, next.target, next.skill);
    else self.nextUnit();
  }, ice.route);
};

Combat.prototype._tryMountainCounter = function (attacker, defender) {
  if (!defender.isAlive() || !attacker.isAlive()) return;
  var tile = this.grid.getTile(defender.gridRow, defender.gridCol);
  if (!tile || tile.terrain !== TERRAIN.MOUNTAIN || Math.random() >= 0.30) return;
  var counterDamage = Math.max(1, Math.round((defender.atk || 1) * 0.5));
  var dealt = attacker.takeDamage(counterDamage);
  this._tryTriggerStillbell(attacker);
  this.ui.showFloatingNumber(attacker, '-' + dealt, '#78909C');
  this.ui.showMessage(defender.name + ' counter-attacked from the mountain for ' + dealt + ' damage!');
};

Combat.prototype.doEnemyAttack = function (attacker, target, skill) {
  var self      = this;
  var result    = this.calcDamage(attacker, target, skill);
  var skillType = skill ? skill.type : 'physical';
  var skillId   = skill ? skill.id   : '';
  this._rollMarketImpact(result, target, skillId);

  this._animateResolvedAttack(attacker, target, skillType, skillId, result, function () {
    if (self.closed) return;
    if (result.miss) {
      self.ui.showFloatingNumber(target, 'MISS', '#aaaaaa');
      self.ui.showMessage(attacker.name + ' attacked ' + target.name + ' — MISSED! (rolled ' +
        result.roll + ')' + self._applyMarketImpact(attacker, result));
    } else {
      var dealt = target.takeDamage(result.damage);
      var critLabel = result.crit ? ' ✦CRIT✦ ' : '';
      self.ui.showFloatingNumber(target, (result.crit ? '★' : '-') + dealt,
        result.crit ? '#FFD700' : '#ff4444');
      self.ui.showMessage(attacker.name + critLabel + ' attacked ' + target.name +
        ' for ' + dealt + ' damage! (d20: ' + result.roll + ')');
      if (skill && self.isEncounterSkill(skill)) attacker.encounterUsed = true;
      var triangle = result.triangle;
      if (triangle && triangle !== 1) {
        self.ui.showMessage(triangle > 1 ? 'Weapon advantage! ×1.25 damage.' : 'Weapon disadvantage. ×0.80 damage.');
      }
      if (!target.civilian) self._tryMountainCounter(attacker, target);

      // Enemies can also apply Burn via fireball
      if (skill && skill.id === 'fireball' && !result.miss && target.isAlive()) {
        target.applyStatus('burn', 3);
      }
      if (skillId === 'fireball') self._applyDirectFireball(attacker, target, result);
      if (skill && skill.id === 'bash' && target.isAlive()) target.applyStatus('stun', 1);
      var change = self._changeInitiative(target, skill);
      if (change) self.ui.showMessage(change);
    }

    self.ui.updateUnitPanel(target);

    if (!target.isAlive()) {
      self.scene.removeUnit(target);
      var tile = self.grid.getTile(target.gridRow, target.gridCol);
      if (tile) tile.unit = null;
      if (target.civilian) self.recordCivilianCasualty(self._impactSide(attacker));
    }

    if (self.checkEndConditions()) return;
    self.nextUnit();
  });
};

Combat.prototype._rollMarketImpact = function (result, target, skillId) {
  if (this.grid.market && skillId === 'fireball' && result.miss) {
    result.market = resolveMarketMiss(this.grid, target, Math.floor(Math.random() * 4));
  }
};

Combat.prototype._animateResolvedAttack = function (attacker, target, skillType, skillId, result, done) {
  if (result.market && !result.market.impact) { done(); return; }
  var impact = result.market && result.market.impact;
  var destination = impact
    ? { id: 'market-impact-' + impact.row + '-' + impact.col, gridRow: impact.row, gridCol: impact.col }
    : target;
  var toll = this._tryShowStillbellImpact(attacker,target,result);
  this.scene.playAttackAnimation(attacker, destination, skillType, skillId, done, !!impact,
    {critical:!!result.crit && !result.miss, fireball:skillId === 'fireball' && !result.miss, toll});
};

// The bound bell reacts once in a battle when a hostile strike wounds its bearer.
Combat.prototype._tryShowStillbellImpact = function (attacker,target,result) {
  if (this._stillbellTolled || result.miss || !(result.damage > 0) ||
      this._impactSide(attacker) === this._impactSide(target) || !target.inventory?.includes('stillbell')) return false;
  this._stillbellTolled = true;
  return true;
};

Combat.prototype._applyMarketImpact = function (attacker, result) {
  if (!this.grid.market || !result.market) return '';
  if (!result.market.impact) return ' Fireball scattered off the board.';
  var side = this._impactSide(attacker);
  var impact = result.market.impact;
  var tile = this.grid.getTile(impact.row, impact.col);
  this.harmCivilian(tile?.unit, 12, side);
  this._ignite(tile, side);
  var change = this._damageTerrain(result.market, side);
  if (!change.affected.length) return ' Fireball scattered without damaging property.';
  return ' Property hit: ' + change.affected.join(', ') + '. ' + side +
    ' collateral penalty: ' + this.grid.market.losses[side] + ' points.';
};

Combat.prototype._impactSide = function (attacker) {
  return this.localPlayerIndices
    ? (this.units.indexOf(attacker) < this.units.length / 2 ? 'host' : 'guest')
    : (attacker.isEnemy ? 'enemy' : 'party');
};

Combat.prototype._applyDirectFireball = function (attacker, target, result) {
  var tile = this.grid.getTile(target.gridRow, target.gridCol);
  var side = this._impactSide(attacker);
  this._ignite(tile, side);
  if (tile && this.grid.market) {
    MARKET_DIRECTIONS.forEach(([dr, dc]) => {
      var nearby = this.grid.getTile(tile.row + dr, tile.col + dc);
      if (nearby?.unit?.civilian && this.grid.shotProfile(tile.row, tile.col, nearby.row, nearby.col, false).visible) {
        this.harmCivilian(nearby.unit, 6, side);
      }
    });
    this._damageTerrain(describeImpact(this.grid, tile, fireballImpactForce(result.damage)), side);
  }
};

Combat.prototype._ignite = function (tile, side) {
  if (!fireCanBurn(this.grid, tile) || tile.fire || tile.scorched) return;
  tile.fire = { rounds: 3, side: side };
  this.scene.renderTileHazard?.(tile);
};

Combat.prototype._damageTerrain = function (outcome, side) {
  var change = applyMarketImpact(this.grid, outcome, side);
  if (!change.affected.length) return change;
  this.scene.renderMarketFeatures(this.grid, change.affected);
  var falls = [];
  if (change.collapsed.length) this.scene.cameraRig?.shake?.(.32,380);
  change.collapsed.forEach(house => {
    removeMarketRoofDeck(this.grid, house).forEach(tile => {
      var unit = tile.unit;
      tile.unit = null;
      if (tile.fire) {
        tile.fire = null;
        this.scene.renderTileHazard?.(tile);
      }
      if (!unit?.isAlive()) return;
      var below = this.grid.getTileAtPosition(tile.x, tile.y, 0);
      var landing = [below].concat(this.grid.neighbours(below.row, below.col)).find(function (candidate) {
        return candidate.terrain.passable && !candidate.unit;
      });
      var damage = Math.min(unit.hp, landing ? 6 * tile.z : unit.hp);
      unit.takeDamage(damage);
      if (landing) {
        unit.gridRow = landing.row;
        unit.gridCol = landing.col;
        unit.hiddenInBrush = false;
        this.scene.snapUnit?.(unit);
      }
      if (unit.isAlive()) landing.unit = unit;
      else this.scene.removeUnit(unit);
      this.ui.updateUnitPanel(unit);
      falls.push(unit.name + ' fell for ' + damage + ' HP.');
    });
    this.scene.collapseMarketRoof?.(house);
  });
  this.ui.showCollateral(this.grid.market, !!this.localPlayerIndices, change.affected.length +
    (change.affected.length === 1 ? ' feature damaged' : ' features damaged') +
    (change.collapsed.length ? ' · Roof collapse' : '') + (falls.length ? ' · ' + falls.join(' ') : ''));
  return change;
};

// ─── Utility ─────────────────────────────────────────────────────────────────

Combat.prototype.unitAt = function (row, col) {
  return this.units.find(function (u) {
    return u.isAlive() && u.gridRow === row && u.gridCol === col;
  }) || null;
};

// ─── Multiplayer helpers ──────────────────────────────────────────────────────

/**
 * Apply an action that was received from the remote opponent.
 * Only executed while state === REMOTE_TURN.
 *
 * Supported action kinds:
 *   { kind:'move',   unitIdx, row, col }
 *   { kind:'attack', unitIdx, targetIdx, skillId, result }
 *   { kind:'wait',   unitIdx }
 *
 * @param {object} action
 */
Combat.prototype.receiveRemoteAction = function (action) {
  if (this.remoteMoving && this.units[action.unitIdx] === this.currentUnit()) {
    this.afterRemoteMove = action;
    return;
  }
  if (this.state !== COMBAT_STATE.REMOTE_TURN) return;

  var self   = this;
  var unit   = this.units[action.unitIdx];
  if (!unit || unit !== this.currentUnit() || !unit.isAlive()) return;
  if (action.kind !== 'move' && action.kind !== 'wait' && unit.hasActed) return;
  if (action.kind === 'move' && !unit.hasActed && unit.hasMoved) return;

  if (action.kind === 'move') {
    var oldTile = this.grid.getTile(unit.gridRow, unit.gridCol);
    var newTile = this.grid.getTile(action.row, action.col);
    var plan = this.movementPlan(unit, action.row, action.col);
    if (!plan || newTile.unit) { this.nextUnit(); return; }
    unit.hasMoved = true;
    if (plan.special === 'ford' && (!Number.isInteger(action.fordRoll) || action.fordRoll < 1 ||
        action.fordRoll > 20 || action.fordRoll + Math.floor(unit.spd / 2) < 12)) {
      if (unit.hasActed) this.nextUnit();
      return;
    }
    var ice = this._stressIce(unit, oldTile, plan.route);
    newTile = ice.route.at(-1);
    oldTile.unit  = null;
    unit.gridRow  = newTile.row;
    unit.gridCol  = newTile.col;
    newTile.unit  = unit;
    if (newTile.terrain !== TERRAIN.FOREST) unit.hiddenInBrush = false;
    this.scene.clearHighlights();
    this.state = COMBAT_STATE.EXECUTING;
    this.remoteMoving = true;
    this.scene.moveUnit(unit, function () {
      self.remoteMoving = false;
      self.state = COMBAT_STATE.REMOTE_TURN;
      if (self.afterRemoteMove) {
        var nextAction = self.afterRemoteMove;
        self.afterRemoteMove = null;
        self.receiveRemoteAction(nextAction);
      } else if (unit.hasActed) {
        self.nextUnit();
      }
    }, ice.route, plan.special);

  } else if (action.kind === 'attack') {
    var target = this.units[action.targetIdx];
    if (!target || !target.isAlive()) { this.nextUnit(); return; }
    var skill = this._findSkillById(unit, action.skillId);
    this.doAttack(unit, target, skill, action.result);

  } else if (action.kind === 'loot') {
    this.takeWorldItem(unit, true);
  } else if (action.kind === 'lock') {
    this.tryLock(unit, action.doorId, true, action.roll);
  } else if (action.kind === 'door-state') {
    this.setDoorClosed(unit,action.doorId,action.closed,true);
  } else if (action.kind === 'throw-potion') {
    this.throwPotion(unit, action.row, action.col, true);
  } else if (action.kind === 'freeze-water') {
    this.freezeWater(unit, action.row, action.col, true);
  } else if (action.kind === 'hide') {
    unit.hiddenInBrush = this.grid.getTile(unit.gridRow, unit.gridCol).terrain === TERRAIN.FOREST;
    unit.hasActed = true;
    this.nextUnit();
  } else if (action.kind === 'wait') {
    unit.hasActed = true;
    this.ui.showMessage(unit.name + ' skipped their turn.');
    this.nextUnit();
  }
};

/** Look up a skill on a unit by its id string.  Returns null if not found. */
Combat.prototype._findSkillById = function (unit, skillId) {
  if (!skillId || !unit.skills) return null;
  for (var i = 0; i < unit.skills.length; i++) {
    if (unit.skills[i].id === skillId) return unit.skills[i];
  }
  return null;
};
