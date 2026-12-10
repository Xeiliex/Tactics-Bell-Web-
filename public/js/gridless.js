// ═══════════════════════════════════════════════════════════════════════════
//  EXPERIMENTAL — Gridless prologue (The Niche in the Rain)
//
//  Opt-in vertical slice. No DOM or Babylon here: positions are continuous
//  metres inside an area ({areaId, x, y}), navigation is radius-aware, and
//  passages between areas/floors are explicit.
//
//  Layers (each only talks downward):
//    Nav        – geometry, routes, line of sight, cover
//    Commands   – validate/apply move|attack|wait|interact. They know nothing
//                 about turn order; they only read unit.turn = {move, acted}.
//    Scheduler  – turn-based scheduler (order, rounds, budgets, AI stepping).
//                 A future real-time-with-pause scheduler can submit the same
//                 commands. Realtime is the exploration driver.
//    Director   – prologue beats. Lore text lives in story.js only.
//    Checkpoint – versioned experimental save; reconstructs state from facts.
//
//  Needs (browser globals / test context): data.js, character.js, story.js.
// ═══════════════════════════════════════════════════════════════════════════
var Gridless = (function () {
  'use strict';

  var TILE_M = 2;            // metres per legacy "tile" of range/move stats
  var EPS = 1e-6;
  var SHRINK = 1e-4;         // obstacle rects are shrunk so sliding along an edge is legal
  var MIN_MOVE = 0.25;       // leftover movement below this auto-ends a turn
  var CONTACT_M = 1.6;       // edge gap at which a hunter engages
  var REPLAN_S = 0.4;
  var NPC_RADIUS = 0.35;
  var NPC_SPEED = 2.4;
  var NPC_REPLAN_S = 2;
  var NPC_ARRIVED_M = 0.1;
  var TRADE_RANGE_M = 2.1;
  var TRADE_AT_MARKET_M = 1;
  var DISTRICT_START_GOLD = 15;
  var DISTURBANCE_REACH_M = 2 * TILE_M; // the legacy district's "near" test is two tiles
  var DISTURBANCE_REWARD_GOLD = 15;
  var DISTURBANCE_ENEMY_HP = 18;
  // Legacy civilians (combat.js spawnBattleCivilians/evacuateCivilians): 12 HP, 3 tiles a round, 2 when escorted.
  var CIVILIAN_HP = 12;
  var CIVILIAN_FLEE_M = 3 * TILE_M;
  var CIVILIAN_ESCORT_M = 2 * TILE_M;
  var CIVILIAN_LOSS = 5;           // collateral points per casualty, as recordCivilianCasualty
  var ESCORT_REACH_M = 2.2;        // same reach as escorting Tomas; also how close the escort must stay
  var CIVILIAN_CLEARANCE_M = 1;    // raiders never spawn on top of a civilian
  // Same pair as game.js beginDistrictFight: first open tile gets the brigand, the next the raider.
  var DISTURBANCE_ROSTER = [
    { id: 'market-brigand', name: 'Market brigand', classId: 'archer' },
    { id: 'market-raider', name: 'Market raider', classId: 'warrior' }
  ];
  var NPC_SLOTS = [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5]]; // keeps NPCs sharing an anchor apart inside its tile

  var IDS = {
    niche: 'stillbell-niche',
    breach: 'ruin-outer-wall-breach',
    stairs: 'ruin-gallery-stairs',
    hall: 'ruin-hall',
    gallery: 'ruin-gallery',
    forest: 'ruin-forest-outside-alderbrook',
    alderbrook: 'alderbrook-inn-lane',
    alderbrookRoad: 'road-to-alderbrook',
    tomas: 'survivor-tomas',
    raiders: ['alderbrook-raider', 'alderbrook-captain'],
    player: 'alina',
    marketRoad: 'market-road',
    luna: 'merchant-luna',
    hillsideHouse: 'hillside-house',
    royalKeep: 'royal-keep',
    bellmarch: 'bellmarch',
    rooftopDrill: 'rooftop-drill',
    roofGapDrill: 'roof-gap-drill',
    crawlers: ['ruin-crawler-1', 'ruin-crawler-2']
  };
  var SCHEMA = 'tactics-bell.gridless-prologue';
  var VERSION = 1;
  var BRANCH = 'experimental/gridless-traversal';
  var SAVE_KEY = 'tactics-bell.experimental.gridless-prologue.v1';
  var MARKET_SAVE_KEY = 'tactics-bell.experimental.gridless-market-road.v1';
  var ROOF_HEIGHT = TILE_M * 40 / 50; // Match the authored 40 mm roof on the 50 mm kit pitch.
  var ROOF_JUMP_COST = 2 * TILE_M;

  // ── small helpers ────────────────────────────────────────────────────────
  function hyp(ax, ay, bx, by) { return Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by)); }
  function copyPos(p) { return { areaId: p.areaId, x: p.x, y: p.y }; }
  function polyLength(pts) {
    var t = 0;
    for (var i = 1; i < pts.length; i++) { t += hyp(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y); }
    return t;
  }
  function finite(n) { return typeof n === 'number' && isFinite(n); }
  function unitById(s, id) {
    for (var i = 0; i < s.state.units.length; i++) { if (s.state.units[i].id === id) { return s.state.units[i]; } }
    return null;
  }
  function playerUnit(s) { return unitById(s, IDS.player); }
  function isAliveUnit(u) { return !!u && u.hp > 0 && u.state !== 'dead'; }

  // ═════════════════════════════════════════════════════════════════════════
  //  WORLD
  // ═════════════════════════════════════════════════════════════════════════
  function obstacle(id, kind, x, y, w, h, material, low) {
    var p = materialProperties(material);
    return {
      id: id, kind: kind, rect: { x: x, y: y, w: w, h: h }, material: material,
      low: !!low, blocksSight: !low && p.blocksSight, cover: p.cover
    };
  }

  /** Builds the static layout; the opened breach is derived purely from flags. */
  function buildWorld(flags) {
    var open = !!(flags && flags.breachOpen);
    var escaped = !!(flags && flags.escaped);
    var hallObstacles = [
      obstacle('hall-altar', 'altar', 5.5, 0.6, 3, 1, 'stone'),
      obstacle('hall-pillar-w', 'pillar', 4, 4, 0.9, 0.9, 'stone'),
      obstacle('hall-pillar-e', 'pillar', 9, 5.5, 0.9, 0.9, 'stone'),
      obstacle('hall-collapsed-wall', 'wall', 6.2, 6.5, 0.5, 3.3, 'stone'),
      obstacle('hall-bench-w', 'bench', 1.5, 3, 2.2, 0.6, 'timber', true),
      obstacle('hall-bench-s', 'bench', 7.6, 8, 2.4, 0.6, 'timber', true),
      obstacle('hall-rubble', 'rubble', 11, 2.2, 1.5, 1.2, 'rock', true)
    ];
    if (open) {
      hallObstacles.push(obstacle('breach-rubble-w', 'rubble', 8.9, 0, 0.8, 1.2, 'rock', true));
      hallObstacles.push(obstacle('breach-rubble-e', 'rubble', 11.4, 0, 0.8, 1.2, 'rock', true));
    }
    var areas = {};
    areas[IDS.hall] = { id: IDS.hall, name: 'Ruined hall', floor: 0, w: 14, h: 10, ground: 'stone', obstacles: hallObstacles };
    areas[IDS.gallery] = {
      id: IDS.gallery, name: 'Upper gallery', floor: 1, w: 8, h: 10, ground: 'stone',
      obstacles: [
        obstacle('gallery-pillar', 'pillar', 3.5, 4, 0.9, 0.9, 'stone'),
        obstacle('gallery-beam', 'beam', 5, 2, 2, 0.5, 'timber', true)
      ]
    };
    areas[IDS.forest] = {
      id: IDS.forest, name: 'Forest outside Alderbrook', floor: 0, w: 16, h: 12, ground: 'grass',
      obstacles: [
        obstacle('forest-tree-1', 'tree', 2.6, 2.6, 0.8, 0.8, 'foliage'),
        obstacle('forest-tree-2', 'tree', 11.6, 3.6, 0.8, 0.8, 'foliage'),
        obstacle('forest-tree-3', 'tree', 5.6, 5.6, 0.8, 0.8, 'foliage'),
        obstacle('forest-tree-4', 'tree', 9.6, 7.6, 0.8, 0.8, 'foliage')
      ]
    };
    areas[IDS.alderbrook] = {
      id: IDS.alderbrook, name: 'Alderbrook · Inn Lane', floor: 0, w: 16, h: 14, ground: 'road',
      obstacles: [
        obstacle('alderbrook-inn', 'building', 2, 2, 4, 4.5, 'timber'),
        obstacle('alderbrook-trough', 'trough', 7, 5, 2, 0.9, 'stone', true),
        obstacle('alderbrook-house', 'building', 11, 2, 3.5, 5, 'timber'),
        obstacle('alderbrook-gate', 'barricade', 4, 0.2, 8, 0.8, 'timber', true)
      ]
    };
    var passages = {};
    passages[IDS.stairs] = {
      id: IDS.stairs, kind: 'stairs', state: 'open', cost: 3,
      ends: (function () { var e = {}; e[IDS.hall] = { x: 2.5, y: 1.6 }; e[IDS.gallery] = { x: 2.0, y: 8.6 }; return e; })()
    };
    passages[IDS.breach] = {
      id: IDS.breach, kind: 'breach', state: open ? 'open' : 'sealed', cost: 2, fromAreaId: IDS.hall,
      ends: (function () { var e = {}; e[IDS.hall] = { x: 10.5, y: 0.8 }; e[IDS.forest] = { x: 8.0, y: 10.4 }; return e; })()
    };
    passages[IDS.alderbrookRoad] = {
      id: IDS.alderbrookRoad, kind: 'road', state: escaped ? 'open' : 'sealed', cost: 2,
      fromAreaId: IDS.forest,
      ends: (function () { var e = {}; e[IDS.forest] = { x: 8, y: 1.1 }; e[IDS.alderbrook] = { x: 8, y: 12 }; return e; })()
    };
    return {
      areas: areas,
      passages: passages,
      features: {
        niche: { id: IDS.niche, areaId: IDS.hall, x: 13.4, y: 4.6, interactRadius: 1.1 },
        breach: { id: IDS.breach, passageId: IDS.breach, areaId: IDS.hall, x: 10.5, y: 0.8, state: open ? 'open' : 'sealed' }
      }
    };
  }

  var SCENARIOS = {
    'market-road': { name: 'Market Road', createGrid: createMarketGrid, saveKey: MARKET_SAVE_KEY },
    'hillside-house': { name: 'Hillside House', createGrid: createHillsideGrid, interactions: true,
      saveKey: 'tactics-bell.experimental.gridless-hillside-house.v1' },
    'royal-keep': { name: 'Royal Keep', createGrid: createRoyalKeepGrid, interactions: true,
      saveKey: 'tactics-bell.experimental.gridless-royal-keep.v1' },
    'bellmarch': { name: 'Bellmarch', saveKey: 'tactics-bell.experimental.gridless-bellmarch.v1' },
    'rooftop-drill': { name: 'Rooftop Drill', createGrid: createRooftopGrid,
      saveKey: 'tactics-bell.experimental.gridless-rooftop-drill.v1' },
    'roof-gap-drill': { name: 'Roof Gap Drill', createGrid: function () { return createRooftopGrid(true); },
      saveKey: 'tactics-bell.experimental.gridless-roof-gap-drill.v1' }
  };

  function isRoofScenario(id) { return id === IDS.rooftopDrill || id === IDS.roofGapDrill; }
  function hasScenarioInteractions(id) { return Object.hasOwn(SCENARIOS, id) && !!SCENARIOS[id].interactions; }

  function scenarioAreaId(scenarioId, name) {
    return name ? scenarioId + ':' + name.toLowerCase().replace(/\s+/g, '-') : scenarioId;
  }

  function scenarioPosition(world, grid, scenarioId, row, col) {
    var area = world.areas[scenarioAreaId(scenarioId, grid.getTile(row, col).area)];
    return { areaId: area.id, x: (col - area.originCol + 0.5) * TILE_M,
      y: (row - area.originRow + 0.5) * TILE_M };
  }

  function buildScenarioWorld(grid, scenarioId) {
    var world = { areas: {}, passages: {}, features: {}, walls: Object.create(null),
      doors: Object.create(null), loot: Object.create(null) };
    var authoredAreas = grid.market.areas?.length ? grid.market.areas : [{}];
    authoredAreas.forEach(function (authored) {
      var rows = authored.cells?.map(function (cell) { return cell[0]; });
      var cols = authored.cells?.map(function (cell) { return cell[1]; });
      var firstRow = rows ? Math.min.apply(null, rows) : 0;
      var firstCol = cols ? Math.min.apply(null, cols) : 0;
      var lastRow = rows ? Math.max.apply(null, rows) : grid.size - 1;
      var lastCol = cols ? Math.max.apply(null, cols) : grid.size - 1;
      var id = scenarioAreaId(scenarioId, authored.name);
      var area = { id: id, name: authored.name || SCENARIOS[scenarioId].name, floor: authored.offset?.[2] || 0,
        originRow: firstRow, originCol: firstCol, w: (lastCol - firstCol + 1) * TILE_M,
        stageX: (firstCol + (authored.offset?.[0] || 0)) * TILE_M,
        stageY: (firstRow + (authored.offset?.[1] || 0)) * TILE_M,
        height: authored.surfaceHeightMm === undefined ? (authored.offset?.[2] || 0) * ROOF_HEIGHT
          : authored.surfaceHeightMm * TILE_M / 50,
        h: (lastRow - firstRow + 1) * TILE_M, ground: 'grass', obstacles: [], surfaces: [], openings: [] };
      world.areas[id] = area;
      for (var row = firstRow; row <= lastRow; row++) {
        for (var col = firstCol; col <= lastCol; col++) {
          var tile = grid.getTile(row, col);
          var belongs = tile.area === authored.name && tile.terrain !== TERRAIN.VOID;
          var rect = { x: (col - firstCol) * TILE_M, y: (row - firstRow) * TILE_M, w: TILE_M, h: TILE_M };
          if (!belongs || !tile.terrain.passable) {
            area.obstacles.push(obstacle('terrain-' + row + '-' + col, 'terrain', rect.x, rect.y, rect.w, rect.h, 'rock', true));
          }
          var color = belongs ? [tile.terrain.r, tile.terrain.g, tile.terrain.b] : [0.05, 0.07, 0.10];
          if (belongs || !isRoofScenario(scenarioId) || area.floor === 0) {
            area.surfaces.push({ rect: rect, color: color, roof: !!tile.roofBuildingId });
          }
        }
      }
    });
    grid.market.floors.forEach(function (floor) {
      var p = scenarioPosition(world, grid, scenarioId, floor.row, floor.col);
      var area = world.areas[p.areaId];
      area.surfaces.push({ rect: { x: p.x - TILE_M / 2, y: p.y - TILE_M / 2, w: TILE_M, h: TILE_M },
        color: [0.44, 0.33, 0.22], floor: true });
    });
    grid.market.features.forEach(function (feature) {
      var p = scenarioPosition(world, grid, scenarioId, feature.row, feature.col);
      var area = world.areas[p.areaId];
      var direction = MARKET_DIRECTIONS[feature.direction];
      if (!direction) {
        if (feature.hp > 0) {
          area.obstacles.push(obstacle(feature.id, feature.kind, p.x - 0.22, p.y - 0.8, 0.44, 0.44, feature.material || 'timber', true));
        }
        return;
      }
      p.x += direction[1] * TILE_M / 2;
      p.y += direction[0] * TILE_M / 2;
      var w = direction[0] ? TILE_M : 0.16;
      var h = direction[1] ? TILE_M : 0.16;
      var rect = { x: p.x - w / 2, y: p.y - h / 2, w: w, h: h };
      if (feature.kind === 'wall') { world.walls[feature.id] = { source: feature, pos: p }; }
      if (feature.kind === 'door') { world.doors[feature.id] = { source: feature, pos: p }; }
      if (!blocksGridEdge(feature)) {
        area.openings.push({ id: feature.id, rect: rect, breached: !feature.hp });
        return;
      }
      var edge = obstacle(feature.id, feature.kind, rect.x, rect.y, w, h, feature.material || 'brick');
      if (feature.egressOnly) { edge.egress = { x: direction[1], y: direction[0] }; }
      if (feature.kind === 'window') { edge.low = true; edge.blocksSight = false; }
      area.obstacles.push(edge);
    });
    if (hasScenarioInteractions(scenarioId)) {
      (grid.market.loot || []).forEach(function (entry) {
        world.loot[entry.id] = { source: entry, pos: scenarioPosition(world, grid, scenarioId, entry.row, entry.col) };
      });
    }
    (grid.market.links || []).forEach(function (link) {
      var tiles = link.ends.map(function (cell) { return grid.getTile(cell[0], cell[1]); });
      if (!grid.passages.get(tiles[0])?.includes(tiles[1])) { return; }
      var id = scenarioAreaId(scenarioId, link.name);
      var ends = {};
      link.ends.forEach(function (cell) {
        var p = scenarioPosition(world, grid, scenarioId, cell[0], cell[1]);
        ends[p.areaId] = { x: p.x, y: p.y };
      });
      world.passages[id] = { id: id, name: link.name, kind: link.kind, state: 'open', cost: TILE_M, ends: ends };
    });
    return world;
  }

  function rebuildWorld(s) {
    s.world = s.scenarioGrid ? buildScenarioWorld(s.scenarioGrid, s.scenarioId) : buildWorld(s.state.flags);
  }

  function scenarioTile(s, pos) {
    var area = s.world.areas[pos.areaId];
    return s.scenarioGrid.getTile(area.originRow + Math.floor(pos.y / TILE_M), area.originCol + Math.floor(pos.x / TILE_M));
  }

  function bellmarchObjective(s) {
    if (!s.district) { return null; }
    var node = s.district.district.quest.nodes.find(function (entry) { return entry.id === s.state.district.node; });
    var anchor = s.district.district.anchors[node.anchor];
    return { node: node, anchor: anchor, position: anchor && scenarioPosition(s.world, s.scenarioGrid, s.scenarioId, ...anchor.cell) };
  }

  function bellmarchAnchor(s, id) {
    var anchor = s.district?.district.anchors[id];
    return anchor && scenarioPosition(s.world, s.scenarioGrid, s.scenarioId, ...anchor.cell);
  }

  function setBellmarchMinute(s, minute) {
    var wasOpen = bellmarchAudienceOpen(s.district, s.state.district);
    s.state.district.minute = minute;
    var open = bellmarchAudienceOpen(s.district, s.state.district);
    if (open === wasOpen) { return; }
    var gate = s.scenarioGrid.market.features.find(function (feature) { return feature.id === 'bellmarch-audience-gate'; });
    if (gate?.hp) {
      gate.locked = !open;
      gate.egressOnly = !open;
      playerUnit(s).move = null;
      rebuildWorld(s);
    }
    emit(s, { type: 'bellmarch-gate', open: open });
  }

  // ── Bellmarch NPC routines + Luna's market ───────────────────────────────
  // NPCs live beside state.units (not obstacles, never in combat). Their schedule is the
  // authored one (bellmarchStop); they walk between anchors with the same gridless routes.
  function bellmarchNpcDef(s, id) {
    return s.district.district.npcs.find(function (npc) { return npc.id === id; });
  }

  function bellmarchNpcTarget(s, npc) {
    var def = bellmarchNpcDef(s, npc.id);
    var stop = bellmarchStop(def, s.state.district);
    var anchor = stop && bellmarchAnchor(s, stop);
    if (!anchor) { return null; }
    var slot = NPC_SLOTS[s.district.district.npcs.indexOf(def) % NPC_SLOTS.length];
    return { stop: stop, pos: { areaId: anchor.areaId, x: anchor.x + slot[0], y: anchor.y + slot[1] } };
  }

  function bellmarchNpcArrived(npc, target) {
    return npc.pos.areaId === target.pos.areaId && hyp(npc.pos.x, npc.pos.y, target.pos.x, target.pos.y) <= NPC_ARRIVED_M;
  }

  function placeBellmarchNpcs(s, savedPositions) {
    s.npcs = s.district.district.npcs.map(function (def) {
      var npc = { id: def.id, name: def.name, npc: true, radius: NPC_RADIUS, speed: NPC_SPEED, pos: null,
        move: null, replan: 0, stop: null };
      var target = bellmarchNpcTarget(s, npc);
      var saved = savedPositions && Object.hasOwn(savedPositions, def.id) ? savedPositions[def.id] : null;
      if (target && saved && Object.hasOwn(s.world.areas, saved.areaId) && finite(saved.x) && finite(saved.y)) {
        npc.pos = Nav.nearestFreePoint(s, saved.areaId, saved.x, saved.y, NPC_RADIUS, { ignoreUnitIds: [IDS.player] });
      }
      if (target) { npc.pos = npc.pos || copyPos(target.pos); npc.stop = target.stop; }
      return npc;
    });
  }

  /** Time skips (waiting) put everyone at the stop the schedule says they have reached. */
  function settleBellmarchNpcs(s) {
    s.npcs.forEach(function (npc) {
      var target = bellmarchNpcTarget(s, npc);
      npc.move = null;
      npc.pos = target ? copyPos(target.pos) : null;
      npc.stop = target ? target.stop : null;
    });
  }

  function stepBellmarchNpcs(s, dt) {
    s.npcs.forEach(function (npc) {
      var target = bellmarchNpcTarget(s, npc);
      if (!target) { npc.pos = null; npc.move = null; npc.stop = null; return; }
      if (!npc.pos) { npc.pos = copyPos(target.pos); npc.stop = target.stop; return; }
      if (npc.stop !== target.stop) { npc.stop = target.stop; npc.move = null; npc.replan = 0; }
      if (bellmarchNpcArrived(npc, target)) { npc.move = null; return; }
      if (!npc.move) {
        npc.replan -= dt;
        if (npc.replan > 0) { return; }
        npc.replan = NPC_REPLAN_S;
        var route = Nav.findRoute(s, npc.pos, target.pos, npc.radius, { ignoreUnitIds: [IDS.player] });
        npc.move = route ? { steps: route.steps, si: 0, pi: 1 } : null;
      }
      if (npc.move) { Realtime.advance(s, npc, npc.speed * dt); }
    });
  }

  function bellmarchNpcStatus(s, npc) {
    var target = bellmarchNpcTarget(s, npc);
    var outcome = s.state.district.npcs[npc.id];
    if (outcome?.dead) { return { present: false, text: npc.name + ' · lost in the disturbance' }; }
    if (!target || !npc.pos) { return { present: false, text: npc.name + ' · away' }; }
    var arrived = bellmarchNpcArrived(npc, target);
    var recovering = outcome?.recoverUntil > s.state.district.minute ? ' (recovering)' : '';
    return { present: true, stop: target.stop, arrived: arrived,
      text: npc.name + recovering + ' · ' + (arrived ? 'at ' : 'walking to ') + s.district.district.anchors[target.stop].name };
  }

  /** Luna trades only at the market during her authored shift, and only within reach of the player. */
  function bellmarchTrade(s, u) {
    var npc = s.npcs && s.npcs.find(function (entry) { return entry.id === IDS.luna; });
    if (!npc) { return { open: false, ok: false, reason: 'no-vendor', text: '', shift: '' }; }
    var schedule = bellmarchNpcDef(s, npc.id).schedule;
    var shiftIndex = schedule.findIndex(function (stop) { return stop.anchor === 'market'; });
    var shift = bellmarchTime(schedule[shiftIndex].minute) + '–' + bellmarchTime(schedule[(shiftIndex + 1) % schedule.length].minute);
    var status = bellmarchNpcStatus(s, npc);
    var open = status.present && status.stop === 'market' && status.arrived;
    var result = { open: open, ok: false, shift: shift,
      text: status.text + (open ? ' · trade open' : ' · trade closed (market shift ' + shift + ')') };
    if (!open) { result.reason = status.present && status.stop === 'market' ? 'not-at-market' : 'shop-closed'; return result; }
    if (!u || u.pos.areaId !== npc.pos.areaId ||
        hyp(u.pos.x, u.pos.y, npc.pos.x, npc.pos.y) > TRADE_RANGE_M) { result.reason = 'out-of-range'; return result; }
    if (!Nav.sight(s, u.pos.areaId, u.pos, npc.pos).clear) { result.reason = 'no-line-of-sight'; return result; }
    result.ok = true;
    return result;
  }

  function bellmarchNextStopMinute(s, def) {
    var state = s.state.district, current = bellmarchStop(def, state);
    for (var m = 1; m <= BELLMARCH_DAY; m++) {
      if (bellmarchStop(def, { npcs: state.npcs, minute: state.minute + m }) !== current) { return state.minute + m; }
    }
    return state.minute + 30;
  }

  // ── Market disturbance ───────────────────────────────────────────────────
  // The authored Bellmarch encounter, fought where the player stands. Its anchor, radius and roster come
  // from the legacy district (anchors.disturbance, bellmarchEncounter, game.js beginDistrictFight). Only the
  // player and the spawned raiders take part; NPCs are paused with the rest of exploration until it ends.
  function disturbanceEnemy(def, pos) {
    var u = toUnit(new Character({ name: def.name, classId: def.classId, isEnemy: true }), {
      id: def.id, name: def.name, side: 'enemy', radius: 0.45, speed: 3.2, state: 'active', pos: pos
    });
    u.hp = Math.min(u.hp, DISTURBANCE_ENEMY_HP);
    return u;
  }

  function disturbanceIds() { return DISTURBANCE_ROSTER.map(function (def) { return def.id; }); }

  /** Cheap gate shared by the HUD button and the command: explore mode, same area, two tiles, clear sight. */
  function disturbanceReach(s, u) {
    var anchor = bellmarchAnchor(s, 'disturbance');
    if (!anchor || s.state.mode !== 'explore' || u.move) { return { ok: false, reason: 'bad-target' }; }
    if (s.state.district.cleared.market) { return { ok: false, reason: 'already-cleared' }; }
    if (anchor.areaId !== u.pos.areaId || hyp(u.pos.x, u.pos.y, anchor.x, anchor.y) > DISTURBANCE_REACH_M) {
      return { ok: false, reason: 'out-of-range' };
    }
    if (!Nav.sight(s, u.pos.areaId, u.pos, anchor).clear) { return { ok: false, reason: 'no-line-of-sight' }; }
    return { ok: true };
  }

  function planDisturbance(s, u) {
    var reach = disturbanceReach(s, u);
    if (!reach.ok) { return reach; }
    var cell = s.district.district.anchors.disturbance.cell;
    var encounter = bellmarchEncounter(s.district, s.state.district, s.scenarioGrid, cell[0], cell[1]);
    var here = scenarioTile(s, u.pos);
    if (!encounter || !here || !encounter.include(here.row, here.col)) { return { ok: false, reason: 'out-of-range' }; }
    var ctx = Nav.context(s, u.pos.areaId, 0.45, {});
    var spots = [];
    encounter.grid.reachableTiles(cell[0], cell[1], 4).forEach(function (tile) {
      if (spots.length >= DISTURBANCE_ROSTER.length) { return; }
      var p = scenarioPosition(s.world, s.scenarioGrid, s.scenarioId, tile.row, tile.col);
      if (p.areaId === u.pos.areaId && Nav.pointFree(ctx, p.x, p.y)) { spots.push(p); }
    });
    return spots.length ? { ok: true, spots: spots } : { ok: false, reason: 'no-space' };
  }

  function cleanSupplyStock(stock) {
    var clean = {};
    if (stock && typeof stock === 'object' && !Array.isArray(stock)) {
      Object.keys(stock).forEach(function (item) {
        if (Number.isSafeInteger(stock[item]) && stock[item] >= 0) { clean[item] = stock[item]; }
      });
    }
    return clean;
  }

  function authoredRoofJumps(grid) {
    var decks = grid.market.buildings.flatMap(function (house) {
      return house.roofCells.map(function (cell) { return grid.getTile(cell[0], cell[1]); });
    });
    return new Map(decks.map(function (from) {
      return [from, decks.filter(function (to) {
        return grid.specialTraversal(from.row, from.col, to.row, to.col, 2) === 'jump';
      })];
    }));
  }

  function roofJumpOptions(s, u) {
    if (!s.roofJumps) { return []; }
    var grid = s.scenarioGrid;
    var from = scenarioTile(s, u.pos);
    return (s.roofJumps.get(from) || []).map(function (to) {
      var pos = scenarioPosition(s.world, grid, s.scenarioId, to.row, to.col);
      var context = Nav.context(s, pos.areaId, u.radius, { ignoreUnitIds: [u.id] });
      var reason = !to.terrain.passable ? 'collapsed-landing'
        : grid.specialTraversal(from.row, from.col, to.row, to.col, 2) !== 'jump' ||
          !Nav.pointFree(context, pos.x, pos.y) ? 'blocked-landing'
        : u.turn.move + EPS < ROOF_JUMP_COST ? 'over-budget' : null;
      return { id: to.row + ':' + to.col, pos: pos, reason: reason };
    });
  }

  function collapseRooftop(s, house) {
    var grid = s.scenarioGrid;
    var removed = new Set(removeMarketRoofDeck(grid, house));
    var falls = [];
    rebuildWorld(s);
    s.state.units.forEach(function (u) {
      var tile = scenarioTile(s, u.pos);
      if (!removed.has(tile)) { return; }
      var from = copyPos(u.pos);
      var below = grid.getTileAtPosition(tile.x, tile.y, 0);
      var landing = null;
      for (var candidate of [below].concat(grid.neighbours(below.row, below.col))) {
        if (!candidate.terrain.passable) { continue; }
        var pos = scenarioPosition(s.world, grid, s.scenarioId, candidate.row, candidate.col);
        if (candidate === below) {
          var upper = s.world.areas[from.areaId], lower = s.world.areas[pos.areaId];
          pos.x = from.x + upper.stageX - lower.stageX;
          pos.y = from.y + upper.stageY - lower.stageY;
        }
        var context = Nav.context(s, pos.areaId, u.radius, { ignoreUnitIds: [u.id] });
        if (Nav.pointFree(context, pos.x, pos.y)) { landing = pos; break; }
      }
      u.pos = landing || scenarioPosition(s.world, grid, s.scenarioId, below.row, below.col);
      u.move = null;
      if (!isAliveUnit(u)) { return; }
      var damage = Math.min(u.hp, landing ? 6 * tile.z : u.hp);
      u.hp -= damage;
      if (!u.hp) { u.state = 'dead'; }
      falls.push({ unitId: u.id, from: from, to: copyPos(u.pos), damage: damage, hp: u.hp });
    });
    emit(s, { type: 'roof-collapsed', houseId: house.id, falls: falls });
    falls.filter(function (fall) { return !fall.hp; }).forEach(function (fall) {
      emit(s, { type: 'defeated', unitId: fall.unitId, side: unitById(s, fall.unitId).side });
    });
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  NAVIGATION  (a "space" is any object with .world and .state.units)
  // ═════════════════════════════════════════════════════════════════════════
  var Nav = (function () {
    function strictlyInside(r, x, y) {
      return x > r.x + SHRINK && x < r.x + r.w - SHRINK && y > r.y + SHRINK && y < r.y + r.h - SHRINK;
    }

    /** Liang–Barsky interval along the segment inside a rectangle. */
    function segmentInterval(ax, ay, bx, by, r) {
      var x0 = r.x + SHRINK, y0 = r.y + SHRINK, x1 = r.x + r.w - SHRINK, y1 = r.y + r.h - SHRINK;
      if (x1 <= x0 || y1 <= y0) { return false; }
      var dx = bx - ax, dy = by - ay, t0 = 0, t1 = 1;
      var p = [-dx, dx, -dy, dy];
      var q = [ax - x0, x1 - ax, ay - y0, y1 - ay];
      for (var i = 0; i < 4; i++) {
        if (Math.abs(p[i]) < 1e-12) {
          if (q[i] <= 0) { return false; }
        } else {
          var t = q[i] / p[i];
          if (p[i] < 0) { if (t > t1) { return false; } if (t > t0) { t0 = t; } }
          else { if (t < t0) { return false; } if (t < t1) { t1 = t; } }
        }
      }
      return t0 < t1 ? [t0, t1] : null;
    }

    function segHitsRect(ax, ay, bx, by, r) { return !!segmentInterval(ax, ay, bx, by, r); }

    function inflate(r, d) { return { x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d }; }

    function context(space, areaId, radius, opts, start) {
      opts = opts || {};
      var area = space.world.areas[areaId];
      if (!area) { return null; }
      var ignore = opts.ignoreUnitIds || [];
      var rects = [];
      area.obstacles.forEach(function (o) {
        rects.push(Object.assign(inflate(o.rect, radius), { egress: o.egress }));
      });
      space.state.units.forEach(function (u) {
        if (!isAliveUnit(u) || u.state === 'safe' || u.pos.areaId !== areaId || ignore.indexOf(u.id) >= 0) { return; }
        rects.push(inflate({ x: u.pos.x - u.radius, y: u.pos.y - u.radius, w: 2 * u.radius, h: 2 * u.radius }, radius));
      });
      if (start) {
        rects = rects.filter(function (r) { return !strictlyInside(r, start.x, start.y); });
      }
      return { area: area, rects: rects, x0: radius, y0: radius, x1: area.w - radius, y1: area.h - radius };
    }

    function pointFree(ctx, x, y) {
      if (x < ctx.x0 - EPS || x > ctx.x1 + EPS || y < ctx.y0 - EPS || y > ctx.y1 + EPS) { return false; }
      for (var i = 0; i < ctx.rects.length; i++) { if (strictlyInside(ctx.rects[i], x, y)) { return false; } }
      return true;
    }

    function segmentClear(ctx, a, b) {
      for (var i = 0; i < ctx.rects.length; i++) {
        var r = ctx.rects[i];
        if (r.egress && ((b.x - a.x) * r.egress.x + (b.y - a.y) * r.egress.y) > EPS) { continue; }
        if (segHitsRect(a.x, a.y, b.x, b.y, r)) { return false; }
      }
      return true;
    }

    /** Shortest clear polyline inside one area (visibility graph + Dijkstra). */
    function planarPath(space, areaId, a, b, radius, opts) {
      var ctx = context(space, areaId, radius, opts, a);
      if (!ctx || !pointFree(ctx, b.x, b.y)) { return null; }
      var A = { x: a.x, y: a.y }, B = { x: b.x, y: b.y };
      if (segmentClear(ctx, A, B)) { return { points: [A, B], length: hyp(A.x, A.y, B.x, B.y) }; }
      if (space.district) { return bellmarchPath(space, areaId, A, B, ctx); }
      var nodes = [A, B];
      ctx.rects.forEach(function (r) {
        [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].forEach(function (c) {
          if (pointFree(ctx, c[0], c[1])) { nodes.push({ x: c[0], y: c[1] }); }
        });
      });
      var n = nodes.length, dist = [], prev = [], done = [];
      for (var i = 0; i < n; i++) { dist.push(Infinity); prev.push(-1); done.push(false); }
      dist[0] = 0;
      for (var iter = 0; iter < n; iter++) {
        var u = -1;
        for (var k = 0; k < n; k++) { if (!done[k] && (u < 0 || dist[k] < dist[u])) { u = k; } }
        if (u < 0 || dist[u] === Infinity) { break; }
        done[u] = true;
        if (u === 1) { break; }
        for (var v = 0; v < n; v++) {
          if (done[v]) { continue; }
          var d = dist[u] + hyp(nodes[u].x, nodes[u].y, nodes[v].x, nodes[v].y);
          if (d < dist[v] - EPS && segmentClear(ctx, nodes[u], nodes[v])) { dist[v] = d; prev[v] = u; }
        }
      }
      if (dist[1] === Infinity) { return null; }
      var pts = [], cur = 1;
      while (cur >= 0) { pts.unshift(nodes[cur]); cur = prev[cur]; }
      return { points: pts, length: dist[1] };
    }

    // Use the authored district cells to find a corridor, then cut corners only
    // where the continuous, radius-aware segment stays clear.
    function bellmarchPath(s, areaId, a, b, ctx) {
      var grid = s.scenarioGrid;
      var first = scenarioTile(s, { areaId: areaId, x: a.x, y: a.y });
      var last = scenarioTile(s, { areaId: areaId, x: b.x, y: b.y });
      if (!first?.terrain.passable || !last?.terrain.passable) { return null; }
      var center = function (tile) { return scenarioPosition(s.world, grid, s.scenarioId, tile.row, tile.col); };
      var cache = new Map();
      var cells = grid.findPath(first.row, first.col, last.row, last.col, Infinity, function (tile) {
        if (tile.area !== first.area) { return false; }
        var p = center(tile);
        cache.set(tile, p);
        return pointFree(ctx, p.x, p.y);
      });
      if (!cells) { return null; }
      var candidates = [a].concat(cells.map(function (tile) { return cache.get(tile) || center(tile); }), [b]);
      var points = [a];
      for (var i = 0; i < candidates.length - 1;) {
        var next = candidates.length - 1;
        while (next > i && !segmentClear(ctx, candidates[i], candidates[next])) { next--; }
        if (next === i) { return null; }
        points.push(candidates[next]);
        i = next;
      }
      return { points: points, length: polyLength(points) };
    }

    /**
     * Route between two positions, possibly across explicit open passages.
     * Returns {length, steps:[{kind:'walk',areaId,points,length}|{kind:'passage',passageId,from,to,length}]}
     */
    function findRoute(space, from, to, radius, opts) {
      var best = null;
      var passages = Object.keys(space.world.passages).map(function (k) { return space.world.passages[k]; })
        .filter(function (p) { return p.state === 'open'; });
      function rec(areaId, pos, visited, steps, len) {
        if (areaId === to.areaId) {
          var seg = planarPath(space, areaId, pos, to, radius, opts);
          if (seg) {
            var total = len + seg.length;
            if (!best || total < best.length) {
              best = { length: total, steps: steps.concat([{ kind: 'walk', areaId: areaId, points: seg.points, length: seg.length }]) };
            }
          }
          return;
        }
        passages.forEach(function (p) {
          if (!p.ends[areaId] || (p.fromAreaId && p.fromAreaId !== areaId)) { return; }
          Object.keys(p.ends).forEach(function (other) {
            if (other === areaId || visited.indexOf(other) >= 0) { return; }
            var entry = p.ends[areaId], exit = p.ends[other];
            var walk = planarPath(space, areaId, pos, entry, radius, opts);
            if (!walk) { return; }
            var next = steps.concat([
              { kind: 'walk', areaId: areaId, points: walk.points, length: walk.length },
              { kind: 'passage', passageId: p.id, from: { areaId: areaId, x: entry.x, y: entry.y },
                to: { areaId: other, x: exit.x, y: exit.y }, length: p.cost }
            ]);
            rec(other, { x: exit.x, y: exit.y }, visited.concat([other]), next, len + walk.length + p.cost);
          });
        });
      }
      if (!space.world.areas[from.areaId] || !space.world.areas[to.areaId]) { return null; }
      rec(from.areaId, { x: from.x, y: from.y }, [from.areaId], [], 0);
      return best;
    }

    /** Cuts a route to at most maxLen. Passages are never split. */
    function truncateRoute(route, maxLen) {
      var steps = [], used = 0, pos = null;
      for (var i = 0; i < route.steps.length; i++) {
        var st = route.steps[i];
        if (st.kind === 'passage') {
          if (used + st.length > maxLen + EPS) { break; }
          used += st.length; steps.push(st); pos = copyPos(st.to);
          continue;
        }
        var pts = [st.points[0]], remaining = maxLen - used, cut = false;
        for (var j = 1; j < st.points.length; j++) {
          var a = st.points[j - 1], b = st.points[j], d = hyp(a.x, a.y, b.x, b.y);
          if (d <= remaining + EPS) { pts.push(b); remaining -= d; used += d; }
          else {
            var t = Math.max(0, remaining) / d;
            pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
            used += Math.max(0, remaining); cut = true; break;
          }
        }
        steps.push({ kind: 'walk', areaId: st.areaId, points: pts, length: polyLength(pts) });
        var last = pts[pts.length - 1];
        pos = { areaId: st.areaId, x: last.x, y: last.y };
        if (cut) { break; }
      }
      return { steps: steps, length: used, pos: pos };
    }

    /** Nearest point to (x,y) where an agent of this radius fits. */
    function nearestFreePoint(space, areaId, x, y, radius, opts) {
      var ctx = context(space, areaId, radius, opts, null);
      if (!ctx) { return null; }
      if (pointFree(ctx, x, y)) { return { areaId: areaId, x: x, y: y }; }
      var best = null, bd = Infinity;
      for (var dx = -3; dx <= 3.0001; dx += 0.1) {
        for (var dy = -3; dy <= 3.0001; dy += 0.1) {
          var px = x + dx, py = y + dy, d = dx * dx + dy * dy;
          if (d < bd && pointFree(ctx, px, py)) { bd = d; best = { areaId: areaId, x: px, y: py }; }
        }
      }
      return best;
    }

    /** Line of sight + cover between two unit-like things in one area. */
    function sight(space, areaId, a, b) {
      var area = space.world.areas[areaId];
      var blocked = false, cover = 0;
      area.obstacles.forEach(function (o) {
        if (strictlyInside(o.rect, a.x, a.y) || strictlyInside(o.rect, b.x, b.y)) { return; }
        if (!segHitsRect(a.x, a.y, b.x, b.y, o.rect)) { return; }
        if (o.low) { cover = Math.max(cover, o.cover === undefined ? 2 : o.cover); }
        else if (o.blocksSight !== false) { blocked = true; }
      });
      return { clear: !blocked, cover: cover };
    }

    function rooftopShot(space, from, to, ranged) {
      var areas = space.world.areas;
      var origin = areas[from.areaId], destination = areas[to.areaId];
      var rise = destination.height - origin.height;
      var a = { x: from.x + origin.stageX, y: from.y + origin.stageY, z: origin.height + ROOF_HEIGHT * 0.6 };
      var b = { x: to.x + destination.stageX, y: to.y + destination.stageY, z: destination.height + ROOF_HEIGHT * 0.6 };
      var distance = Math.hypot(b.x - a.x, b.y - a.y, rise);
      var cover = 0;
      if (rise && !ranged) { return { clear: false, distance: distance, cover: 0, rise: rise }; }
      for (var area of Object.values(areas)) {
        if (rise) {
          var crossing = (area.height - a.z) / rise;
          if (crossing > 0 && crossing < 1 && area.surfaces.some(function (surface) {
            if (!surface.roof) { return false; }
            var r = surface.rect;
            var x = a.x + (b.x - a.x) * crossing - area.stageX;
            var y = a.y + (b.y - a.y) * crossing - area.stageY;
            return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
          })) { return { clear: false, distance: distance, cover: 0, rise: rise }; }
        }
        for (var o of area.obstacles) {
          if (o.kind === 'terrain') { continue; }
          var hit = segmentInterval(a.x - area.stageX, a.y - area.stageY, b.x - area.stageX, b.y - area.stageY, o.rect);
          if (!hit) { continue; }
          var height = Math.min(a.z + rise * hit[0], a.z + rise * hit[1]) - area.height;
          var top = o.kind === 'window' || !o.low ? ROOF_HEIGHT : ROOF_HEIGHT * 0.7;
          if (height < 0 || height >= top) { continue; }
          if (o.low && ranged) { cover = Math.max(cover, o.cover); }
          else if (o.blocksSight || o.kind === 'window') { return { clear: false, distance: distance, cover: 0, rise: rise }; }
        }
      }
      return { clear: true, distance: distance, cover: cover, rise: rise };
    }

    return {
      segHitsRect: segHitsRect, planarPath: planarPath, findRoute: findRoute, truncateRoute: truncateRoute,
      nearestFreePoint: nearestFreePoint, sight: sight, rooftopShot: rooftopShot, context: context, pointFree: pointFree
    };
  })();

  // ═════════════════════════════════════════════════════════════════════════
  //  UNITS + SESSION
  // ═════════════════════════════════════════════════════════════════════════
  function toUnit(ch, o) {
    var u = {
      id: o.id, name: o.name || ch.name, side: o.side, classId: ch.classId, raceId: ch.race, level: ch.level,
      hp: ch.maxHp, maxHp: ch.maxHp, atk: ch.atk, def: ch.def, mag: ch.mag, res: ch.res, spd: ch.spd,
      moveRange: ch.moveRange, attackRange: ch.attackRange,
      skills: ch.skills.filter(function (sk) { return (sk.type === 'physical' || sk.type === 'magic') && !sk.heal && !sk.ally; })
        .map(function (sk) { return { id: sk.id, name: sk.name, type: sk.type, power: sk.power, range: sk.range }; }),
      radius: o.radius, speed: o.speed, pos: o.pos, inventory: (ch.inventory || []).slice(),
      state: o.state, encounterUsed: false, lastStandUsed: false,
      turn: { move: 0, acted: true }, move: null, replan: 0, aiMoved: false
    };
    if (o.stats) {
      Object.keys(o.stats).forEach(function (k) { u[k] = o.stats[k]; });
      u.hp = u.maxHp;
    }
    return u;
  }

  function createUnits(playerName) {
    var alina = new Character({ name: playerName || DEFAULT_PLAYER_NAME, raceId: 'human', classId: 'archer', isPlayer: true });
    var units = [toUnit(alina, {
      id: IDS.player, side: 'player', radius: 0.4, speed: 4, state: 'active',
      pos: { areaId: IDS.hall, x: 1.2, y: 8.8 }
    })];
    var spots = [{ areaId: IDS.gallery, x: 4.8, y: 6.8 }, { areaId: IDS.gallery, x: 6.2, y: 8.0 }];
    IDS.crawlers.forEach(function (id, i) {
      var ch = new Character({ name: 'Ruin crawler', raceId: 'beastkin', classId: 'warrior', isEnemy: true });
      units.push(toUnit(ch, {
        id: id, name: 'Ruin crawler', side: 'enemy', radius: 0.5, speed: 3.2, state: 'dormant', pos: spots[i],
        stats: { maxHp: 24, atk: 9, def: 4, spd: 6 }
      }));
    });
    return units;
  }

  function createSession(opts) {
    opts = opts || {};
    var seed = (opts.seed === undefined ? 20260101 : opts.seed) >>> 0;
    var state = {
      version: VERSION, seed: seed, rng: seed, mode: 'explore', clock: 0, weather: 'rain',
      flags: { openingShown: false, nicheClaimed: false, bellFired: false, breachOpen: false, escaped: false, alderbrookEntered: false },
      lootClaimed: {}, units: createUnits(opts.playerName), combat: null, alderbrook: null
    };
    var s = { state: state, world: null, events: [], _pending: [], playerName: opts.playerName || DEFAULT_PLAYER_NAME, onEvent: null };
    if (Object.hasOwn(SCENARIOS, opts.scenarioId)) {
      s.scenarioId = opts.scenarioId;
      if (s.scenarioId === IDS.bellmarch) {
        s.district = createBellmarchScenario();
        state.district = createBellmarchState(s.district);
        s.scenarioGrid = buildBellmarchGrid(s.district, state.district);
        var entry = s.district.district.entry[0];
        s.scenarioGrid.playerSpawns = [{ row: entry[0], col: entry[1] }];
        s.districtSeconds = 0;
        s.encounter = null;
        state.district.gold = DISTRICT_START_GOLD;
        state.district.supplyStock = {};
      } else { s.scenarioGrid = SCENARIOS[s.scenarioId].createGrid(); }
      state.units.length = 1;
    }
    rebuildWorld(s);
    if (s.district) { placeBellmarchNpcs(s); }
    if (s.scenarioGrid) {
      var spawn = s.scenarioGrid.playerSpawns[0];
      playerUnit(s).pos = scenarioPosition(s.world, s.scenarioGrid, s.scenarioId, spawn.row, spawn.col);
      if (s.scenarioId === IDS.roofGapDrill) { s.roofJumps = authoredRoofJumps(s.scenarioGrid); }
      if (isRoofScenario(s.scenarioId)) {
        s.scenarioGrid.enemySpawns.forEach(function (entry, i) {
          state.units.push(toUnit(new Character({ name: 'Mage', raceId: 'human', classId: 'mage', isEnemy: true }), {
            id: 'roof-mage-' + i, side: 'enemy', radius: 0.4, speed: 3.2, state: 'active',
            pos: scenarioPosition(s.world, s.scenarioGrid, s.scenarioId, entry.row, entry.col)
          }));
        });
      }
    }
    grantExplore(s);
    return s;
  }

  function addAlderbrookRoster(s) {
    var pos = function (x, y) { return { areaId: IDS.alderbrook, x: x, y: y }; };
    var roster = [
      { id: IDS.tomas, name: 'Tomas', side: 'civilian', pos: pos(8.8, 9.8), stats: { maxHp: 9 } },
      { id: IDS.raiders[0], name: 'Raider', side: 'enemy', pos: pos(6.6, 8.1), stats: { maxHp: 12, atk: 5, def: 1, spd: 5 } },
      { id: IDS.raiders[1], name: 'Raider Captain', side: 'enemy', pos: pos(10.1, 6.7), stats: { maxHp: 18, atk: 6, def: 2, spd: 4 } }
    ];
    roster.forEach(function (entry) {
      s.state.units.push(toUnit(new Character({ name: entry.name, raceId: 'human', classId: 'warrior' }),
        Object.assign({ radius: 0.45, speed: 3.2, state: 'active' }, entry)));
    });
  }

  function emit(s, ev) {
    s.events.push(ev);
    s._pending.push(ev);
    if (s.onEvent) { s.onEvent(ev); }
  }
  function drainEvents(s) { var e = s.events; s.events = []; return e; }

  function grantExplore(s) {
    s.state.units.forEach(function (u) { u.turn = { move: Infinity, acted: false }; });
  }

  function rand(s) {
    var t = (s.state.rng = (s.state.rng + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function storyEvent(s, beat, lines) {
    emit(s, { type: 'story', beat: beat, lines: lines });
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  COMMANDS  (validation + resolution; scheduler-agnostic)
  // ═════════════════════════════════════════════════════════════════════════
  var Commands = (function () {
    function actor(s, cmd) {
      var u = unitById(s, cmd.unitId);
      return u && isAliveUnit(u) && u.state === 'active' ? u : null;
    }

    function pickSkill(u, id) {
      if (!u.skills.length) { return null; }
      if (!id) { return u.skills[0]; }
      for (var i = 0; i < u.skills.length; i++) { if (u.skills[i].id === id) { return u.skills[i]; } }
      return null;
    }

    function validate(s, cmd) {
      var u = actor(s, cmd || {});
      if (!u) { return { ok: false, reason: 'no-actor' }; }
      if (cmd.type === 'wait') { return { ok: true }; }
      if (cmd.type === 'district-wait') {
        var objective = s.district && bellmarchObjective(s);
        if (!objective || u.move) { return { ok: false, reason: 'bad-target' }; }
        var start = objective.node.start;
        var now = s.state.district.minute;
        if (cmd.untilNextWindow && !finite(start)) { return { ok: false, reason: 'bad-target' }; }
        var minute = cmd.untilNextWindow ? bellmarchNextWindow(now, start) : now + 30;
        if (cmd.untilNpcStop) {
          var waiting = bellmarchNpcDef(s, cmd.untilNpcStop);
          if (!waiting) { return { ok: false, reason: 'bad-target' }; }
          minute = bellmarchNextStopMinute(s, waiting);
        }
        return { ok: true, minute: minute };
      }
      if (cmd.type === 'district-buy') {
        if (!s.district || u.id !== IDS.player) { return { ok: false, reason: 'bad-target' }; }
        var trade = bellmarchTrade(s, u);
        if (!trade.ok) { return { ok: false, reason: trade.reason }; }
        var offer = Object.hasOwn(LUNA_STOCK, cmd.itemId) && LUNA_STOCK[cmd.itemId];
        if (!offer) { return { ok: false, reason: 'not-for-sale' }; }
        var stock = s.state.district.supplyStock[cmd.itemId] ?? offer.quantity;
        if (stock < 1) { return { ok: false, reason: 'sold-out' }; }
        if (s.state.district.gold < offer.price) { return { ok: false, reason: 'insufficient-gold' }; }
        return { ok: true, price: offer.price };
      }
      if (cmd.type === 'district-quest') {
        var quest = s.district && bellmarchObjective(s);
        if (!quest?.position || quest.node.id !== cmd.nodeId || u.move ||
            quest.position.areaId !== u.pos.areaId) { return { ok: false, reason: 'bad-target' }; }
        if (!bellmarchQuestReady(quest.node, s.state.district)) { return { ok: false, reason: 'closed-window' }; }
        if (hyp(u.pos.x, u.pos.y, quest.position.x, quest.position.y) > 2.1) { return { ok: false, reason: 'out-of-range' }; }
        if (!Nav.sight(s, u.pos.areaId, u.pos, quest.position).clear) { return { ok: false, reason: 'no-line-of-sight' }; }
        return { ok: true, quest: quest };
      }
      if (cmd.type === 'district-disturbance') {
        if (!s.district || u.id !== IDS.player) { return { ok: false, reason: 'bad-target' }; }
        return planDisturbance(s, u);
      }
      if (cmd.type === 'jump') {
        var landing = roofJumpOptions(s, u).find(function (option) { return option.id === cmd.targetId; });
        if (!landing || landing.reason) { return { ok: false, reason: landing?.reason || 'bad-target' }; }
        return { ok: true, to: landing.pos, cost: ROOF_JUMP_COST };
      }
      if (cmd.type === 'scenario-interact') {
        var target = s.world.loot?.[cmd.targetId] || s.world.doors?.[cmd.targetId];
        if (!hasScenarioInteractions(s.scenarioId) || !target || target.pos.areaId !== u.pos.areaId ||
            u.id !== IDS.player) { return { ok: false, reason: 'bad-target' }; }
        if (hyp(u.pos.x, u.pos.y, target.pos.x, target.pos.y) > 2.1) { return { ok: false, reason: 'out-of-range' }; }
        if (!Nav.sight(s, u.pos.areaId, u.pos, target.pos).clear) { return { ok: false, reason: 'no-line-of-sight' }; }
        if (target.source.item) {
          if (s.state.lootClaimed[cmd.targetId]) { return { ok: false, reason: 'already-claimed' }; }
          return { ok: true, loot: target.source };
        }
        var access = target.source.locked && marketLockAccess(u, target.source);
        if (!access) { return { ok: false, reason: 'locked' }; }
        return { ok: true, door: target.source, access: access };
      }
      if (cmd.type === 'breach') {
        var wall = s.world.walls?.[cmd.targetId];
        if (!wall || !wall.source.hp || wall.source.fixed || u.id !== IDS.player ||
            u.pos.areaId !== IDS.marketRoad) { return { ok: false, reason: 'bad-target' }; }
        if (hyp(u.pos.x, u.pos.y, wall.pos.x, wall.pos.y) > 5) { return { ok: false, reason: 'out-of-range' }; }
        if (!Nav.sight(s, IDS.marketRoad, u.pos, wall.pos).clear) { return { ok: false, reason: 'no-line-of-sight' }; }
        return { ok: true, wall: wall };
      }
      if (cmd.type === 'escort') {
        var tomas = unitById(s, IDS.tomas);
        if (!s.state.alderbrook || s.state.alderbrook.tomasOutcome !== 'at-risk' || !isAliveUnit(tomas) ||
            u.id !== IDS.player || u.pos.areaId !== IDS.alderbrook) { return { ok: false, reason: 'bad-target' }; }
        if (u.turn.acted) { return { ok: false, reason: 'already-acted' }; }
        if (hyp(u.pos.x, u.pos.y, tomas.pos.x, tomas.pos.y) > 2.2) { return { ok: false, reason: 'out-of-range' }; }
        if (!Nav.sight(s, IDS.alderbrook, u.pos, tomas.pos).clear) { return { ok: false, reason: 'no-line-of-sight' }; }
        return { ok: true };
      }

      if (cmd.type === 'move') {
        var to = cmd.to;
        if (!to || !finite(to.x) || !finite(to.y) || !s.world.areas[to.areaId]) { return { ok: false, reason: 'bad-target' }; }
        var opts = { ignoreUnitIds: [u.id].concat(cmd.ignoreUnitIds || []) };
        var route = Nav.findRoute(s, u.pos, to, u.radius, opts);
        if (!route) { return { ok: false, reason: 'no-route' }; }
        var budget = u.turn.move;
        if (route.length > budget + 1e-4) { return { ok: false, reason: 'over-budget', route: route, cost: route.length, budget: budget }; }
        return { ok: true, route: route, cost: route.length, budget: budget };
      }

      if (cmd.type === 'attack') {
        if (u.turn.acted) { return { ok: false, reason: 'already-acted' }; }
        var t = unitById(s, cmd.targetId);
        if (!t || !isAliveUnit(t) || t.id === u.id) { return { ok: false, reason: 'bad-target' }; }
        if (t.side === u.side || t.side === 'civilian') { return { ok: false, reason: 'not-hostile' }; }
        var rooftop = isRoofScenario(s.scenarioId);
        if (!rooftop && t.pos.areaId !== u.pos.areaId) { return { ok: false, reason: 'other-area' }; }
        var skill = pickSkill(u, cmd.skillId);
        if (!skill) { return { ok: false, reason: 'no-skill' }; }
        var los = rooftop ? Nav.rooftopShot(s, u.pos, t.pos, skill.range > 1) : Nav.sight(s, u.pos.areaId, u.pos, t.pos);
        var d = rooftop ? los.distance : hyp(u.pos.x, u.pos.y, t.pos.x, t.pos.y);
        var gap = d - u.radius - t.radius;
        if (gap > skill.range * TILE_M + EPS) { return { ok: false, reason: 'out-of-range', gap: gap, skill: skill }; }
        if (!los.clear) { return { ok: false, reason: 'no-line-of-sight', gap: gap, skill: skill }; }
        var cover = skill.range > 1 ? los.cover : 0; // cover only matters for ranged attacks
        return { ok: true, skill: skill, target: t, gap: gap, cover: cover, rise: los.rise || 0 };
      }

      if (cmd.type === 'interact') {
        var f = s.world.features.niche;
        if (cmd.targetId !== f.id) { return { ok: false, reason: 'bad-target' }; }
        if (s.state.lootClaimed[f.id]) { return { ok: false, reason: 'already-claimed' }; }
        if (u.id !== IDS.player || u.pos.areaId !== f.areaId) { return { ok: false, reason: 'out-of-range' }; }
        if (hyp(u.pos.x, u.pos.y, f.x, f.y) > u.radius + f.interactRadius + EPS) { return { ok: false, reason: 'out-of-range' }; }
        return { ok: true, feature: f };
      }
      return { ok: false, reason: 'unknown-command' };
    }

    function crossPassage(s, u, step) {
      u.pos = copyPos(step.to);
      if (u.npc) { return; }
      emit(s, { type: 'passage', unitId: u.id, passageId: step.passageId, from: step.from, to: copyPos(step.to) });
    }

    function applyDamage(s, a, t, skill, cover) {
      var phys = skill.type === 'physical';
      var off = phys ? a.atk : a.mag, defn = phys ? t.def : t.res;
      var hitMod = (WEATHER_TYPES[s.state.weather] || { hitMod: 0 }).hitMod;
      var roll = Math.floor(rand(s) * 20) + 1;
      var crit = roll === 20;
      var dc = 10 + Math.floor(defn / 2) + cover;
      var hit = roll !== 1 && (crit || roll + Math.floor(off / 2) + hitMod >= dc);
      var damage = 0;
      if (hit) {
        damage = Math.max(1, Math.round(off * skill.power - defn * 0.5 + (rand(s) * 3 - 1)));
        if (crit) { damage = Math.ceil(damage * 1.5); }
      }
      var lastStand = false;
      var alderbrookLastStand = false;
      if (hit) {
        var after = t.hp - damage;
        // Existing rule: the Stillbell answers when the player is near death.
        if (t.side === 'player' && !s.scenarioId && !t.lastStandUsed && !s.state.flags.bellFired && after <= t.maxHp * 0.25) {
          t.lastStandUsed = true;
          lastStand = true;
          after = Math.max(1, after);
        }
        if (t.side === 'player' && s.state.alderbrook?.status === 'fighting' && after <= 0) {
          alderbrookLastStand = true;
          after = 1;
        }
        t.hp = Math.max(0, after);
      }
      return { roll: roll, dc: dc, hit: hit, crit: crit, damage: damage, lastStand: lastStand, alderbrookLastStand: alderbrookLastStand };
    }

    function apply(s, cmd, v) {
      var u = unitById(s, cmd.unitId);
      if (cmd.type === 'district-wait') {
        setBellmarchMinute(s, v.minute);
        settleBellmarchNpcs(s);
        return {};
      }
      if (cmd.type === 'district-buy') {
        var district = s.state.district;
        var shop = { player: u, allies: [], gold: district.gold, supplyStock: district.supplyStock };
        buySupply(shop, u, cmd.itemId);
        district.gold = shop.gold;
        district.supplyStock = shop.supplyStock;
        emit(s, { type: 'bellmarch-buy', itemId: cmd.itemId, price: v.price, gold: district.gold });
        return { itemId: cmd.itemId, gold: district.gold, stock: district.supplyStock[cmd.itemId] };
      }
      if (cmd.type === 'district-disturbance') {
        var spawned = DISTURBANCE_ROSTER.map(function (def, index) {
          return v.spots[index] ? disturbanceEnemy(def, v.spots[index]) : null;
        }).filter(Boolean);
        var ids = disturbanceIds();
        for (var i = s.state.units.length - 1; i >= 0; i--) {
          if (ids.indexOf(s.state.units[i].id) >= 0) { s.state.units.splice(i, 1); } // a retreat leaves stale raiders
        }
        u.move = null;
        spawned.forEach(function (enemy) { s.state.units.push(enemy); });
        s.encounter = { ids: spawned.map(function (enemy) { return enemy.id; }) };
        emit(s, { type: 'district-encounter', ids: s.encounter.ids.slice() });
        Scheduler.enterCombat(s, 'Market disturbance');
        return { ids: s.encounter.ids.slice() };
      }
      if (cmd.type === 'district-quest') {
        var completed = advanceBellmarchQuest(s.district, s.state.district, cmd.choice);
        if (completed) { emit(s, { type: 'bellmarch-quest', node: s.state.district.node }); }
        return { advanced: completed };
      }
      if (cmd.type === 'jump') {
        var from = copyPos(u.pos);
        u.pos = copyPos(v.to);
        u.turn.move = Math.max(0, u.turn.move - v.cost);
        emit(s, { type: 'roof-jump', unitId: u.id, from: from, to: copyPos(u.pos), cost: v.cost });
        return { cost: v.cost };
      }
      if (cmd.type === 'scenario-interact') {
        if (v.loot) {
          u.move = null;
          u.inventory.push(v.loot.item);
          s.state.lootClaimed[v.loot.id] = true;
          emit(s, { type: 'scenario-loot', item: v.loot.item });
          return {};
        }
        var success = v.access.key || Math.floor(rand(s) * 20) + 1 + v.access.bonus >= (v.door.lockDC || 12);
        if (success) { v.door.locked = false; rebuildWorld(s); }
        emit(s, { type: 'scenario-lock', name: v.door.name || 'Door', success: !!success, usedKey: !!v.access.key });
        return { success: !!success };
      }
      if (cmd.type === 'breach') {
        var wall = v.wall.source;
        var hp = wall.hp - 1;
        applyMarketImpact(s.scenarioGrid, { changes: [{ id: wall.id, hp: hp }] }, 'player');
        rebuildWorld(s);
        emit(s, { type: 'market-wall-hit', id: wall.id, hp: wall.hp });
        return { hp: wall.hp };
      }
      if (cmd.type === 'escort') {
        u.turn.acted = true;
        emit(s, { type: 'tomas-escorted' });
        return {};
      }
      if (cmd.type === 'wait') {
        u.turn.acted = true; u.turn.move = 0;
        emit(s, { type: 'wait', unitId: u.id });
        return {};
      }
      if (cmd.type === 'move') {
        if (cmd.mode === 'realtime') {
          u.move = { steps: v.route.steps, si: 0, pi: 1 };
          emit(s, { type: 'move-started', unitId: u.id, cost: v.cost });
          return { cost: v.cost };
        }
        var from = copyPos(u.pos);
        v.route.steps.forEach(function (st) {
          if (st.kind === 'walk') {
            var last = st.points[st.points.length - 1];
            u.pos = { areaId: st.areaId, x: last.x, y: last.y };
          } else { crossPassage(s, u, st); }
        });
        if (isFinite(u.turn.move)) { u.turn.move = Math.max(0, u.turn.move - v.cost); }
        emit(s, { type: 'moved', unitId: u.id, from: from, to: copyPos(u.pos), route: v.route, cost: v.cost, remaining: u.turn.move });
        return { cost: v.cost };
      }
      if (cmd.type === 'attack') {
        var t = v.target;
        var r = applyDamage(s, u, t, v.skill, v.cover);
        u.turn.acted = true;
        emit(s, {
          type: 'attack', attackerId: u.id, targetId: t.id, skillId: v.skill.id, cover: v.cover, gap: v.gap,
          roll: r.roll, dc: r.dc, rise: v.rise, hit: r.hit, crit: r.crit, damage: r.damage, hp: t.hp
        });
        if (t.hp <= 0) {
          t.state = 'dead'; t.move = null;
          emit(s, { type: 'defeated', unitId: t.id, side: t.side });
        }
        if (isRoofScenario(s.scenarioId) && v.skill.id === 'fireball') {
          var grid = s.scenarioGrid;
          var tile = scenarioTile(s, t.pos);
          var impact = r.hit ? describeImpact(grid, tile, fireballImpactForce(r.damage))
            : resolveMarketMiss(grid, { gridRow: tile.row, gridCol: tile.col }, Math.floor(rand(s) * 4));
          var change = applyMarketImpact(grid, impact, u.side);
          change.collapsed.forEach(function (house) { collapseRooftop(s, house); });
          if (change.affected.length && !change.collapsed.length) {
            rebuildWorld(s);
            emit(s, { type: 'rooftop-terrain-hit', affected: change.affected });
          }
        }
        if (r.lastStand) { emit(s, { type: 'last-stand', unitId: t.id }); }
        if (r.alderbrookLastStand) { emit(s, { type: 'alderbrook-last-stand' }); }
        return r;
      }
      if (cmd.type === 'interact') {
        var f = v.feature;
        if (!s.state.lootClaimed[f.id]) {
          s.state.lootClaimed[f.id] = true;
          if (u.inventory.indexOf('stillbell') < 0) { u.inventory.push('stillbell'); }
          emit(s, { type: 'loot', unitId: u.id, featureId: f.id, item: 'stillbell' });
        }
        emit(s, { type: 'niche-claimed', unitId: u.id, featureId: f.id });
        return {};
      }
      return {};
    }

    return { validate: validate, apply: apply, crossPassage: crossPassage };
  })();

  // ═════════════════════════════════════════════════════════════════════════
  //  REALTIME DRIVER  (exploration; moves units along already-validated routes)
  // ═════════════════════════════════════════════════════════════════════════
  var Realtime = (function () {
    function advance(s, u, dist) {
      var m = u.move;
      while (m && dist > EPS) {
        var st = m.steps[m.si];
        if (!st) { u.move = null; return; }
        if (st.kind === 'walk') {
          var tgt = st.points[m.pi];
          if (!tgt) { m.si++; m.pi = 1; continue; }
          var d = hyp(u.pos.x, u.pos.y, tgt.x, tgt.y);
          if (d <= dist) { u.pos.x = tgt.x; u.pos.y = tgt.y; dist -= d; m.pi++; }
          else { u.pos.x += (tgt.x - u.pos.x) / d * dist; u.pos.y += (tgt.y - u.pos.y) / d * dist; dist = 0; }
        } else {
          Commands.crossPassage(s, u, st);
          m.si++; m.pi = 1; dist = 0;
        }
      }
      if (m && m.si >= m.steps.length) { u.move = null; }
    }

    function hunt(s, u, dt) {
      u.replan -= dt;
      if (u.replan > 0) { return; }
      u.replan = REPLAN_S;
      var p = playerUnit(s);
      var goal = Nav.nearestFreePoint(s, p.pos.areaId, p.pos.x, p.pos.y, u.radius, { ignoreUnitIds: [u.id] });
      if (!goal) { return; }
      var route = Nav.findRoute(s, u.pos, goal, u.radius, { ignoreUnitIds: [u.id] });
      u.move = route ? { steps: route.steps, si: 0, pi: 1 } : null;
    }

    function contact(s) {
      var p = playerUnit(s);
      return s.state.units.some(function (u) {
        if (u.side !== 'enemy' || !isAliveUnit(u) || u.state !== 'active' || u.pos.areaId !== p.pos.areaId) { return false; }
        var gap = hyp(u.pos.x, u.pos.y, p.pos.x, p.pos.y) - u.radius - p.radius;
        return gap <= CONTACT_M && Nav.sight(s, p.pos.areaId, u.pos, p.pos).clear;
      });
    }

    function tick(s, dt) {
      var st = s.state;
      if (st.mode !== 'explore' && st.mode !== 'escape') { return; }
      st.clock += dt;
      if (s.district) {
        s.districtSeconds += dt;
        if (s.districtSeconds >= BELLMARCH_MINUTE_MS / 1000) {
          s.districtSeconds -= BELLMARCH_MINUTE_MS / 1000;
          setBellmarchMinute(s, st.district.minute + 1);
        }
        stepBellmarchNpcs(s, dt);
      }
      var hunting = st.mode === 'explore' && st.flags.nicheClaimed && !st.flags.bellFired;
      st.units.forEach(function (u) {
        if (!isAliveUnit(u) || u.state !== 'active') { return; }
        if (u.side === 'enemy') { if (hunting) { hunt(s, u, dt); } else { u.move = null; } }
        if (u.move) { advance(s, u, u.speed * dt); }
      });
      Director.react(s);
      if (hunting && s.state.mode === 'explore' && contact(s)) { Scheduler.enterCombat(s, 'contact'); }
    }

    return { tick: tick, advance: advance, contact: contact };
  })();

  // ═════════════════════════════════════════════════════════════════════════
  //  TURN SCHEDULER  (order, rounds, budgets, AI) — no rules of its own
  // ═════════════════════════════════════════════════════════════════════════
  var Scheduler = (function () {
    function budget(s, u) {
      var w = WEATHER_TYPES[s.state.weather] || { spdMod: 0 };
      return Math.max(1, u.moveRange + w.spdMod) * TILE_M;
    }

    function buildOrder(s) {
      var areaId = playerUnit(s).pos.areaId;
      return s.state.units.map(function (u, i) { return { u: u, i: i }; })
        .filter(function (e) { return isAliveUnit(e.u) && e.u.state === 'active' && e.u.side !== 'civilian' &&
          (areaId !== IDS.alderbrook || e.u.pos.areaId === areaId); })
        .sort(function (a, b) { return (b.u.spd - a.u.spd) || (a.i - b.i); })
        .map(function (e) { return e.u.id; });
    }

    function activeUnit(s) {
      var c = s.state.combat;
      return c ? unitById(s, c.order[c.index]) : null;
    }

    function beginRound(s) {
      var c = s.state.combat;
      emit(s, { type: 'round-start', round: c.round });
      var inAlderbrook = playerUnit(s).pos.areaId === IDS.alderbrook;
      if (inAlderbrook && c.round > 1) { Director.alderbrookFire(s); }
      var lines = s.scenarioId ? [] : inAlderbrook ? alderbrookBattleLines(c.round, s.playerName) : prologueBattleLines(c.round, s.playerName);
      if (lines.length) { storyEvent(s, 'battle', lines); }
    }

    function startTurn(s) {
      var c = s.state.combat, u = activeUnit(s);
      u.turn = { move: budget(s, u), acted: false };
      u.aiMoved = false;
      emit(s, { type: 'turn-start', unitId: u.id, round: c.round, budget: u.turn.move });
    }

    function enterCombat(s, reason) {
      var st = s.state;
      if (st.mode !== 'explore') { return false; }
      var order = buildOrder(s);
      var p = playerUnit(s);
      var hostile = order.some(function (id) {
        var unit = unitById(s, id);
        return unit.side === 'enemy' && (isRoofScenario(s.scenarioId) || unit.pos.areaId === p.pos.areaId);
      });
      if (!hostile) { return false; }
      st.units.forEach(function (u) { u.move = null; u.turn = { move: 0, acted: true }; });
      st.mode = 'combat';
      st.combat = { round: 1, index: 0, order: order, reason: reason || 'contact' };
      emit(s, { type: 'combat-start', reason: st.combat.reason, order: order.slice(),
        positions: st.units.filter(isAliveUnit).map(function (u) { return { id: u.id, pos: copyPos(u.pos) }; }) });
      beginRound(s);
      startTurn(s);
      return true;
    }

    function advanceTurn(s) {
      var c = s.state.combat;
      for (var i = 0; i < c.order.length; i++) {
        c.index++;
        if (c.index >= c.order.length) { c.index = 0; c.round++; beginRound(s); }
        var u = unitById(s, c.order[c.index]);
        if (isAliveUnit(u) && u.state === 'active') { startTurn(s); return; }
      }
    }

    function endTurn(s) {
      var u = activeUnit(s);
      if (!u) { return; }
      u.turn = { move: 0, acted: true };
      emit(s, { type: 'turn-end', unitId: u.id });
      advanceTurn(s);
    }

    function gate(s, cmd) {
      var st = s.state;
      if (st.mode === 'complete') { return { ok: false, reason: 'complete' }; }
      if (st.mode === 'combat') {
        var a = activeUnit(s);
        if (!a || cmd.unitId !== a.id) { return { ok: false, reason: 'not-your-turn' }; }
        if (cmd.type === 'interact' || /^district-/.test(cmd.type)) { return { ok: false, reason: 'in-combat' }; }
      } else if (cmd.type === 'attack' || cmd.type === 'escort' || cmd.type === 'jump') {
        return { ok: false, reason: 'not-in-combat' };
      }
      return null;
    }

    function afterCommand(s) {
      if (s.state.mode !== 'combat') { return; }
      var u = activeUnit(s);
      if (u && u.turn.acted && u.turn.move < MIN_MOVE) { endTurn(s); }
    }

    function stepAI(s) {
      if (s.state.mode !== 'combat') { return null; }
      var u = activeUnit(s);
      if (!u || u.side !== 'enemy') { return null; }
      var target = playerUnit(s);
      var rooftop = isRoofScenario(s.scenarioId);
      if (!isAliveUnit(target) || (!rooftop && target.pos.areaId !== u.pos.areaId)) {
        return Session.submit(s, { type: 'wait', unitId: u.id });
      }
      if (!u.turn.acted) {
        var skill = u.skills.slice().sort(function (a, b) { return b.power - a.power; })[0];
        var cmd = { type: 'attack', unitId: u.id, targetId: target.id, skillId: skill && skill.id };
        if (Commands.validate(s, cmd).ok) { return Session.submit(s, cmd); }
      }
      if (!u.turn.acted && !u.aiMoved && u.turn.move >= MIN_MOVE) {
        u.aiMoved = true;
        var o = { ignoreUnitIds: [u.id] };
        var goal = Nav.nearestFreePoint(s, target.pos.areaId, target.pos.x, target.pos.y, u.radius, o);
        var route = goal && Nav.findRoute(s, u.pos, goal, u.radius, o);
        if (route) {
          var cut = Nav.truncateRoute(route, u.turn.move);
          if (cut.pos && cut.length > 0.05) {
            var r = Session.submit(s, { type: 'move', unitId: u.id, to: cut.pos });
            if (r.ok) { return r; }
          }
        }
      }
      return Session.submit(s, { type: 'wait', unitId: u.id });
    }

    return {
      budget: budget, buildOrder: buildOrder, activeUnit: activeUnit, enterCombat: enterCombat,
      endTurn: endTurn, gate: gate, afterCommand: afterCommand, stepAI: stepAI,
      beginRound: beginRound, startTurn: startTurn
    };
  })();

  // ═════════════════════════════════════════════════════════════════════════
  //  STORY DIRECTOR  (orchestration only; text comes from story.js)
  // ═════════════════════════════════════════════════════════════════════════
  var Director = (function () {
    function wakeCrawlers(s) {
      s.state.units.forEach(function (u) {
        if (u.side === 'enemy' && isAliveUnit(u) && u.state === 'dormant') { u.state = 'active'; u.replan = 0; }
      });
    }

    function fireBell(s, reason) {
      var st = s.state;
      if (st.flags.bellFired) { return; }
      st.flags.bellFired = true;
      st.flags.breachOpen = true;
      rebuildWorld(s);
      st.mode = 'escape';
      st.combat = null;
      st.units.forEach(function (u) {
        u.move = null;
        if (u.side === 'enemy' && isAliveUnit(u)) { u.state = 'stalled'; }
      });
      grantExplore(s);
      storyEvent(s, 'bell', prologueBeatLines('bell', s.playerName));
      emit(s, { type: 'stillbell-fired', reason: reason });
      emit(s, { type: 'breach-opened', id: IDS.breach });
    }

    function startAlderbrook(s) {
      if (s.state.alderbrook || playerUnit(s).pos.areaId !== IDS.alderbrook) { return false; }
      s.state.alderbrook = { status: 'fighting', tomasOutcome: 'at-risk', deathCause: null };
      addAlderbrookRoster(s);
      emit(s, { type: 'alderbrook-roster' });
      Scheduler.enterCombat(s, 'Alderbrook ambush');
      return true;
    }

    function saveTomas(s) {
      var tomas = unitById(s, IDS.tomas);
      if (s.state.alderbrook.tomasOutcome !== 'at-risk' || !isAliveUnit(tomas)) { return; }
      s.state.alderbrook.tomasOutcome = 'saved';
      tomas.state = 'safe';
      emit(s, { type: 'tomas-saved' });
    }

    function alderbrookFire(s) {
      var battle = s.state.alderbrook;
      if (battle?.status !== 'fighting' || battle.tomasOutcome !== 'at-risk') { return; }
      var tomas = unitById(s, IDS.tomas);
      tomas.hp = Math.max(0, tomas.hp - 3);
      if (tomas.hp > 0) { emit(s, { type: 'tomas-fire', hp: tomas.hp }); return; }
      tomas.state = 'dead';
      battle.tomasOutcome = 'dead';
      battle.deathCause = 'Alderbrook fire';
      emit(s, { type: 'tomas-died' });
    }

    function finishAlderbrook(s) {
      var st = s.state;
      if (st.alderbrook?.status !== 'fighting') { return; }
      saveTomas(s);
      st.alderbrook.status = 'resolved';
      st.mode = 'explore';
      st.combat = null;
      st.units.forEach(function (u) {
        u.move = null;
        if (u.side === 'enemy' && u.pos.areaId === IDS.alderbrook && isAliveUnit(u)) { u.state = 'stalled'; }
      });
      grantExplore(s);
      storyEvent(s, 'alderbrook-closing', alderbrookStoryLines('closing', s.playerName));
      emit(s, { type: 'alderbrook-resolved', tomasOutcome: st.alderbrook.tomasOutcome });
    }

    /** One resolution: victory clears the market for good; defeat retreats to the entry with 1 HP (legacy rule). */
    function resolveDisturbance(s) {
      var st = s.state, p = playerUnit(s), ids = s.encounter.ids;
      var foesAlive = st.units.some(function (u) { return ids.indexOf(u.id) >= 0 && isAliveUnit(u); });
      if (isAliveUnit(p) && foesAlive) { return; }
      var won = isAliveUnit(p);
      var district = st.district;
      s.encounter = null;
      st.mode = 'explore';
      st.combat = null;
      st.units.forEach(function (u) {
        u.move = null;
        if (ids.indexOf(u.id) >= 0) { u.state = 'dead'; }
      });
      if (won) {
        district.cleared.market = true;
        district.gold += DISTURBANCE_REWARD_GOLD;
      } else {
        var entry = s.district.district.entry[0];
        var home = scenarioPosition(s.world, s.scenarioGrid, s.scenarioId, entry[0], entry[1]);
        p.hp = 1;
        p.state = 'active';
        p.pos = Nav.nearestFreePoint(s, home.areaId, home.x, home.y, p.radius, { ignoreUnitIds: [p.id] }) || home;
      }
      grantExplore(s);
      emit(s, { type: 'bellmarch-encounter', won: won, gold: district.gold });
    }

    function handle(s, ev) {
      var st = s.state;
      if (ev.type === 'niche-claimed' && !st.flags.nicheClaimed) {
        st.flags.nicheClaimed = true;
        wakeCrawlers(s);
        storyEvent(s, 'niche', prologueBeatLines('niche', s.playerName));
      } else if (ev.type === 'last-stand') {
        fireBell(s, 'last-stand');
      } else if (ev.type === 'alderbrook-last-stand') {
        finishAlderbrook(s);
      } else if (ev.type === 'tomas-escorted') {
        saveTomas(s);
      } else if (ev.type === 'defeated' && s.encounter) {
        resolveDisturbance(s);
      } else if (ev.type === 'defeated' && isRoofScenario(s.scenarioId)) {
        if (ev.side === 'player' || !st.units.some(function (u) { return u.side === 'enemy' && isAliveUnit(u); })) {
          st.mode = 'complete';
          st.combat = null;
          emit(s, { type: 'rooftop-resolved', won: ev.side !== 'player' });
        }
      } else if (ev.type === 'defeated' && ev.side === 'enemy' && st.mode === 'combat') {
        var inAlderbrook = playerUnit(s).pos.areaId === IDS.alderbrook;
        var alive = st.units.some(function (u) { return u.side === 'enemy' && isAliveUnit(u) && u.state === 'active' &&
          (!inAlderbrook || u.pos.areaId === IDS.alderbrook); });
        if (!alive) {
          if (inAlderbrook) { finishAlderbrook(s); }
          else {
            storyEvent(s, 'horror', prologueBeatLines('horror', s.playerName));
            fireBell(s, 'horror-lunge');
          }
        }
      } else if (ev.type === 'passage' && ev.passageId === IDS.breach && ev.unitId === IDS.player &&
                 st.flags.breachOpen && !st.flags.escaped) {
        st.flags.escaped = true;
        st.mode = 'explore';
        st.units.forEach(function (u) { u.move = null; });
        rebuildWorld(s);
        storyEvent(s, 'forest', prologueBeatLines('forest', s.playerName));
        emit(s, { type: 'escaped' });
      } else if (ev.type === 'passage' && ev.passageId === IDS.alderbrookRoad && ev.unitId === IDS.player &&
                 st.flags.escaped && !st.flags.alderbrookEntered) {
        st.flags.alderbrookEntered = true;
        playerUnit(s).move = null;
        storyEvent(s, 'alderbrook-opening', alderbrookStoryLines('opening', s.playerName));
        emit(s, { type: 'chapter-start', chapterId: 1 });
        startAlderbrook(s);
      }
    }

    function react(s) {
      if (s._reacting) { return; }
      s._reacting = true;
      try {
        while (s._pending.length) { handle(s, s._pending.shift()); }
      } finally { s._reacting = false; }
    }

    function begin(s) {
      if (s.state.flags.openingShown) { return; }
      s.state.flags.openingShown = true;
      storyEvent(s, 'opening', prologueBeatLines('opening', s.playerName));
    }

    return { react: react, begin: begin, fireBell: fireBell, startAlderbrook: startAlderbrook, alderbrookFire: alderbrookFire };
  })();

  // ═════════════════════════════════════════════════════════════════════════
  //  SESSION FACADE
  // ═════════════════════════════════════════════════════════════════════════
  var Session = {
    create: createSession,
    begin: Director.begin,
    drain: drainEvents,
    /** Scheduler gate → command validation → resolution → story → scheduler bookkeeping. */
    submit: function (s, cmd) {
      cmd = Object.assign({}, cmd);
      var blocked = Scheduler.gate(s, cmd);
      if (blocked) { return blocked; }
      if (s.state.mode === 'combat') { cmd.mode = 'instant'; }
      var v = Commands.validate(s, cmd);
      if (!v.ok) { return v; }
      var result = Commands.apply(s, cmd, v);
      Director.react(s);
      Scheduler.afterCommand(s);
      return { ok: true, result: result };
    },
    /** Player-initiated engagement from exploration (same code path as contact). */
    engage: function (s) { return Scheduler.enterCombat(s, 'engage'); },
    snapshot: function (s) { return Checkpoint.serialize(s, 0); }
  };

  // ═════════════════════════════════════════════════════════════════════════
  //  CHECKPOINT  (experimental, versioned)
  // ═════════════════════════════════════════════════════════════════════════
  var Checkpoint = (function () {
    function serialize(s, savedAt) {
      var st = s.state, c = st.combat;
      if (s.scenarioGrid) {
        var checkpoint = { schema: SCHEMA, version: VERSION, branch: BRANCH, savedAt: savedAt,
          scenarioId: s.scenarioId, pos: copyPos(playerUnit(s).pos),
          rng: st.rng, claimed: Object.keys(st.lootClaimed),
          unlocked: Object.values(s.world.doors).filter(function (door) {
            return !door.source.locked && door.source.lockDC;
          }).map(function (door) { return door.source.id; }),
          features: s.scenarioGrid.market.features.filter(function (f) { return f.hp < f.maxHp; })
            .map(function (f) { return { id: f.id, hp: f.hp }; }) };
        if (isRoofScenario(s.scenarioId)) {
          checkpoint.collapsedRoofs = (s.scenarioGrid.market.buildings || []).filter(function (house) {
            return house.roofCollapsed;
          }).map(function (house) { return house.id; });
          checkpoint.units = st.units.map(function (u) {
            return { id: u.id, pos: copyPos(u.pos), hp: u.hp, turn: Object.assign({}, u.turn), aiMoved: u.aiMoved };
          });
          checkpoint.combat = c ? { round: c.round, index: c.index, order: c.order.slice() } : null;
        }
        if (s.district) {
          checkpoint.district = { minute: st.district.minute, node: st.district.node, gold: st.district.gold,
            supplyStock: Object.assign({}, st.district.supplyStock), inventory: playerUnit(s).inventory.slice(),
            npcPos: {}, hp: playerUnit(s).hp, cleared: Object.assign({}, st.district.cleared) };
          s.npcs.forEach(function (npc) { if (npc.pos) { checkpoint.district.npcPos[npc.id] = copyPos(npc.pos); } });
          if (s.encounter && c) {
            checkpoint.district.encounter = {
              units: st.units.filter(function (u) { return u.id === IDS.player || s.encounter.ids.indexOf(u.id) >= 0; })
                .map(function (u) {
                  return { id: u.id, pos: copyPos(u.pos), hp: u.hp, turn: Object.assign({}, u.turn), aiMoved: u.aiMoved };
                }),
              combat: { round: c.round, index: c.index, order: c.order.slice() }
            };
          }
        }
        return checkpoint;
      }
      return {
        schema: SCHEMA, version: VERSION, branch: BRANCH, savedAt: savedAt,
        ids: { niche: IDS.niche, breach: IDS.breach, stairs: IDS.stairs, areas: Object.keys(s.world.areas) },
        playerName: s.playerName, seed: st.seed, rng: st.rng, mode: st.mode, clock: st.clock, weather: st.weather,
        flags: Object.assign({}, st.flags), lootClaimed: Object.assign({}, st.lootClaimed),
        alderbrook: st.alderbrook ? Object.assign({}, st.alderbrook) : null,
        units: st.units.map(function (u) {
          return {
            id: u.id, name: u.name, side: u.side, classId: u.classId, raceId: u.raceId, level: u.level, hp: u.hp,
            pos: copyPos(u.pos), inventory: u.inventory.slice(), state: u.state,
            encounterUsed: u.encounterUsed, lastStandUsed: u.lastStandUsed, aiMoved: u.aiMoved
          };
        }),
        combat: c ? {
          round: c.round, index: c.index, order: c.order.slice(), reason: c.reason,
          turn: (function () { var a = activeUnit(); return a ? { move: a.turn.move, acted: a.turn.acted } : null; })()
        } : null
      };
      function activeUnit() { return Scheduler.activeUnit(s); }
    }

    function restore(data) {
      if (!data || data.schema !== SCHEMA) { return { ok: false, reason: 'bad-schema' }; }
      if (data.version !== VERSION) { return { ok: false, reason: 'unsupported-version' }; }
      if (Object.hasOwn(SCENARIOS, data.scenarioId)) { return restoreScenario(data); }
      if (!data.ids || data.ids.niche !== IDS.niche || data.ids.breach !== IDS.breach) { return { ok: false, reason: 'id-mismatch' }; }

      var s = createSession({ seed: finite(data.seed) ? data.seed : undefined, playerName: data.playerName });
      var st = s.state, f = data.flags || {};
      st.rng = (finite(data.rng) ? data.rng : st.seed) >>> 0;
      st.clock = finite(data.clock) ? data.clock : 0;
      st.weather = WEATHER_TYPES[data.weather] ? data.weather : 'rain';
      st.lootClaimed = {};
      if (data.lootClaimed && data.lootClaimed[IDS.niche]) { st.lootClaimed[IDS.niche] = true; }

      var saved = {};
      (data.units || []).forEach(function (su) { if (su && su.id) { saved[su.id] = su; } });
      var player = playerUnit(s);
      var sp = saved[IDS.player];
      var inForest = !!(sp && sp.pos && sp.pos.areaId === IDS.forest);
      var inAlderbrook = !!(sp && sp.pos && sp.pos.areaId === IDS.alderbrook);

      // Reconstruct the story facts from the strongest evidence, never rerunning effects.
      st.flags.openingShown = !!f.openingShown;
      st.flags.alderbrookEntered = !!f.alderbrookEntered || inAlderbrook;
      st.flags.escaped = !!f.escaped || inForest || st.flags.alderbrookEntered;
      st.flags.bellFired = !!f.bellFired || st.flags.escaped || !!f.breachOpen;
      st.flags.breachOpen = st.flags.bellFired;
      st.flags.nicheClaimed = !!f.nicheClaimed || !!st.lootClaimed[IDS.niche] || st.flags.bellFired;
      if (st.flags.nicheClaimed) { st.lootClaimed[IDS.niche] = true; }
      rebuildWorld(s);
      if (st.flags.alderbrookEntered && data.alderbrook &&
          ['fighting', 'resolved'].indexOf(data.alderbrook.status) >= 0) {
        var outcome = data.alderbrook.tomasOutcome;
        if (['at-risk', 'saved', 'dead'].indexOf(outcome) < 0 ||
            (data.alderbrook.status === 'resolved' && outcome === 'at-risk')) {
          return { ok: false, reason: 'invalid-alderbrook-outcome' };
        }
        st.alderbrook = { status: data.alderbrook.status, tomasOutcome: outcome,
          deathCause: outcome === 'dead' ? 'Alderbrook fire' : null };
        addAlderbrookRoster(s);
      }

      st.units.forEach(function (u) {
        var su = saved[u.id];
        if (su) {
          if (finite(su.hp)) { u.hp = Math.max(0, Math.min(u.maxHp, Math.round(su.hp))); }
          u.encounterUsed = !!su.encounterUsed;
          u.lastStandUsed = !!su.lastStandUsed;
          u.aiMoved = !!su.aiMoved;
          if (su.pos && finite(su.pos.x) && finite(su.pos.y) && s.world.areas[su.pos.areaId]) {
            var free = Nav.nearestFreePoint(s, su.pos.areaId, su.pos.x, su.pos.y, u.radius, { ignoreUnitIds: [u.id] });
            if (free) { u.pos = free; }
          }
        }
        if (u.side === 'player') {
          u.hp = Math.max(1, u.hp);
          u.state = 'active';
          u.inventory = (su && Array.isArray(su.inventory) ? su.inventory : u.inventory)
            .filter(function (i) { return typeof i === 'string' && i && i !== 'stillbell'; });
          if (st.lootClaimed[IDS.niche]) { u.inventory.push('stillbell'); }
          if (st.flags.bellFired) { u.lastStandUsed = true; }
        } else if (u.id === IDS.tomas) {
          if (st.alderbrook.tomasOutcome === 'dead') { u.hp = 0; u.state = 'dead'; }
          else { u.hp = Math.max(1, u.hp); u.state = st.alderbrook.tomasOutcome === 'saved' ? 'safe' : 'active'; }
        } else if (u.hp <= 0) { u.state = 'dead'; }
        else if (IDS.raiders.indexOf(u.id) >= 0) { u.state = st.alderbrook.status === 'resolved' ? 'stalled' : 'active'; }
        else if (st.flags.bellFired) { u.state = 'stalled'; }
        else if (st.flags.nicheClaimed) { u.state = 'active'; }
        else { u.state = 'dormant'; }
      });
      if (st.flags.alderbrookEntered && player.pos.areaId !== IDS.alderbrook) {
        var arrival = s.world.passages[IDS.alderbrookRoad].ends[IDS.alderbrook];
        player.pos = { areaId: IDS.alderbrook, x: arrival.x, y: arrival.y };
      } else if (st.flags.escaped && !st.flags.alderbrookEntered && player.pos.areaId !== IDS.forest) {
        var e = s.world.passages[IDS.breach].ends[IDS.forest];
        player.pos = { areaId: IDS.forest, x: e.x, y: e.y };
      }

      if (st.flags.escaped) { st.mode = 'explore'; }
      else if (st.flags.bellFired) { st.mode = 'escape'; }
      else { st.mode = 'explore'; }
      grantExplore(s);

      var c = data.combat;
      if (st.mode === 'explore' && c && data.mode === 'combat' &&
          (st.alderbrook?.status === 'fighting' || (!st.flags.escaped && st.flags.nicheClaimed))) {
        var order = Scheduler.buildOrder(s);
        var p = player;
        var foes = order.some(function (id) { var u = unitById(s, id); return u.side === 'enemy' && u.pos.areaId === p.pos.areaId; });
        if (foes) {
          var saveOrder = Array.isArray(c.order) ? c.order.filter(function (id) { return order.indexOf(id) >= 0; }) : [];
          order.forEach(function (id) { if (saveOrder.indexOf(id) < 0) { saveOrder.push(id); } });
          var savedActorId = Array.isArray(c.order) ? c.order[c.index] : null;
          st.mode = 'combat';
          st.combat = {
            round: finite(c.round) && c.round >= 1 ? Math.floor(c.round) : 1,
            index: Math.max(0, saveOrder.indexOf(savedActorId)),
            order: saveOrder, reason: c.reason || 'contact'
          };
          st.units.forEach(function (u) { u.turn = { move: 0, acted: true }; });
          var act = Scheduler.activeUnit(s);
          var t = c.turn;
          act.turn = t && finite(t.move) && t.move >= 0 ? { move: t.move, acted: !!t.acted } : { move: Scheduler.budget(s, act), acted: false };
        }
      }
      return { ok: true, session: s };
    }

    function restoreScenario(data) {
      var s = createSession({ scenarioId: data.scenarioId });
      var features = s.scenarioGrid.market.features;
      if (!Array.isArray(data.features) || !Object.hasOwn(s.world.areas, data.pos?.areaId) ||
          !finite(data.pos.x) || !finite(data.pos.y)) { return { ok: false, reason: 'invalid-scenario-checkpoint' }; }
      var seen = new Set();
      for (var change of data.features) {
        var feature = change && features.find(function (f) { return f.id === change.id; });
        if (!feature || feature.fixed || !Number.isInteger(change.hp) || change.hp < 0 ||
            change.hp > feature.maxHp || seen.has(feature.id)) { return { ok: false, reason: 'invalid-scenario-damage' }; }
        seen.add(feature.id);
        feature.hp = change.hp;
      }
      var p = playerUnit(s);
      var unlocked = data.unlocked ?? [];
      var claimed = data.claimed ?? [];
      if (!Array.isArray(unlocked) || !Array.isArray(claimed) ||
          unlocked.some(function (id) { return !s.world.doors[id]?.source.locked; }) ||
          claimed.some(function (id) { return !Object.hasOwn(s.world.loot, id); })) {
        return { ok: false, reason: 'invalid-scenario-interactions' };
      }
      new Set(unlocked).forEach(function (id) { s.world.doors[id].source.locked = false; });
      new Set(claimed).forEach(function (id) {
        s.state.lootClaimed[id] = true;
        p.inventory.push(s.world.loot[id].source.item);
      });
      if (finite(data.rng)) { s.state.rng = data.rng >>> 0; }
      if (s.district) {
        if (!Number.isSafeInteger(data.district?.minute) || data.district.minute < 0 ||
            !s.district.district.quest.nodes.some(function (node) { return node.id === data.district.node; })) {
          return { ok: false, reason: 'invalid-district-checkpoint' };
        }
        s.state.district = createBellmarchState(s.district, {
          minute: data.district.minute, node: data.district.node,
          gold: Number.isSafeInteger(data.district.gold) && data.district.gold >= 0 ? data.district.gold : DISTRICT_START_GOLD,
          supplyStock: cleanSupplyStock(data.district.supplyStock),
          cleared: data.district.cleared?.market === true ? { market: true } : {}
        });
        if (finite(data.district.hp)) { p.hp = Math.max(1, Math.min(p.maxHp, Math.round(data.district.hp))); }
        var savedInventory = data.district.inventory;
        if (Array.isArray(savedInventory) && savedInventory.every(function (item) { return typeof item === 'string'; })) {
          p.inventory = savedInventory.slice();
        }
        s.scenarioGrid = buildBellmarchGrid(s.district, s.state.district);
      }
      if (isRoofScenario(s.scenarioId)) {
        var collapsed = data.collapsedRoofs ?? [];
        var houses = s.scenarioGrid.market.buildings || [];
        if (!Array.isArray(collapsed) || collapsed.some(function (id) {
          return !houses.some(function (house) { return house.id === id && house.roofCells?.length; });
        })) { return { ok: false, reason: 'invalid-rooftop-structure' }; }
        houses.filter(function (house) { return collapsed.includes(house.id); }).forEach(function (house) {
          house.roofCollapsed = true;
          removeMarketRoofDeck(s.scenarioGrid, house);
        });
      }
      rebuildWorld(s);
      if (s.district) { placeBellmarchNpcs(s, data.district.npcPos); }
      if (isRoofScenario(s.scenarioId)) {
        return restoreRooftopCombat(s, data) ? { ok: true, session: s } : { ok: false, reason: 'invalid-rooftop-combat' };
      }
      var pos = Nav.nearestFreePoint(s, data.pos.areaId, data.pos.x, data.pos.y, p.radius, { ignoreUnitIds: [p.id] });
      if (!pos) { return { ok: false, reason: 'invalid-scenario-position' }; }
      p.pos = pos;
      if (s.district && data.district.encounter && !s.state.district.cleared.market) {
        return restoreDisturbance(s, data.district.encounter) ? { ok: true, session: s }
          : { ok: false, reason: 'invalid-district-encounter' };
      }
      return { ok: true, session: s };
    }

    function restoreDisturbance(s, saved) {
      var st = s.state, p = playerUnit(s), c = saved?.combat;
      if (!Array.isArray(saved?.units) || !c || !Array.isArray(c.order)) { return false; }
      var record = function (id) { return saved.units.find(function (entry) { return entry?.id === id; }); };
      var validTurn = function (entry) { return finite(entry?.turn?.move) && entry.turn.move >= 0; };
      var mine = record(IDS.player);
      if (!validTurn(mine)) { return false; }
      var enemies = [];
      for (var entry of saved.units) {
        if (entry?.id === IDS.player) { continue; }
        var def = DISTURBANCE_ROSTER.find(function (d) { return d.id === entry?.id; });
        if (!def || enemies.some(function (e) { return e.id === def.id; }) || !finite(entry.hp) || entry.hp < 0 ||
            !validTurn(entry) || !Object.hasOwn(s.world.areas, entry.pos?.areaId) || !finite(entry.pos.x) ||
            !finite(entry.pos.y)) { return false; }
        var enemy = disturbanceEnemy(def, copyPos(entry.pos));
        if (entry.hp > enemy.maxHp) { return false; }
        enemy.hp = Math.round(entry.hp);
        enemy.state = enemy.hp > 0 ? 'active' : 'dead';
        enemy.turn = { move: entry.turn.move, acted: !!entry.turn.acted };
        enemy.aiMoved = !!entry.aiMoved;
        var free = Nav.nearestFreePoint(s, enemy.pos.areaId, enemy.pos.x, enemy.pos.y, enemy.radius, { ignoreUnitIds: [enemy.id] });
        if (!free) { return false; }
        enemy.pos = free;
        st.units.push(enemy);
        enemies.push(enemy);
      }
      // The saved order may still list raiders already defeated, so validate against every participant.
      var members = [IDS.player].concat(enemies.map(function (e) { return e.id; }));
      if (!enemies.some(isAliveUnit) || !c.order.length || c.order.length > members.length || new Set(c.order).size !== c.order.length ||
          c.order.some(function (id) { return members.indexOf(id) < 0; }) || !Number.isInteger(c.index) ||
          c.index < 0 || c.index >= c.order.length || !Number.isInteger(c.round) || c.round < 1 ||
          !isAliveUnit(unitById(s, c.order[c.index]))) { return false; }
      st.units.forEach(function (u) { u.turn = { move: 0, acted: true }; });
      p.turn = { move: mine.turn.move, acted: !!mine.turn.acted };
      p.aiMoved = !!mine.aiMoved;
      enemies.forEach(function (e) {
        var turn = record(e.id).turn;
        e.turn = isAliveUnit(e) ? { move: turn.move, acted: !!turn.acted } : { move: 0, acted: true };
      });
      s.encounter = { ids: enemies.map(function (e) { return e.id; }) };
      st.mode = 'combat';
      st.combat = { round: c.round, index: c.index, order: c.order.slice(), reason: 'Market disturbance' };
      return true;
    }

    function restoreRooftopCombat(s, data) {
      if (!Array.isArray(data.units) || data.units.length !== s.state.units.length) { return false; }
      for (var u of s.state.units) {
        var saved = data.units.find(function (unit) { return unit?.id === u.id; });
        if (!saved || !Object.hasOwn(s.world.areas, saved.pos?.areaId) || !finite(saved.pos.x) ||
            !finite(saved.pos.y) || !finite(saved.hp) || saved.hp < 0 || saved.hp > u.maxHp ||
            !finite(saved.turn?.move) || saved.turn.move < 0) { return false; }
        u.pos = copyPos(saved.pos);
        u.hp = saved.hp;
        u.state = u.hp > 0 ? 'active' : 'dead';
        u.turn = { move: saved.turn.move, acted: !!saved.turn.acted };
        u.aiMoved = !!saved.aiMoved;
      }
      if (s.state.units.some(function (u) {
        var tile = scenarioTile(s, u.pos);
        return !tile || tile.terrain === TERRAIN.VOID;
      })) { return false; }
      var c = data.combat;
      if (!c) {
        if (s.state.units.every(isAliveUnit)) { return false; }
        s.state.mode = 'complete';
        return true;
      }
      if (!Array.isArray(c.order) || c.order.length !== s.state.units.length ||
          new Set(c.order).size !== c.order.length || c.order.some(function (id) { return !unitById(s, id); }) ||
          !Number.isInteger(c.index) || !isAliveUnit(unitById(s, c.order[c.index])) ||
          !Number.isInteger(c.round) || c.round < 1) { return false; }
      s.state.combat = { round: c.round, index: c.index, order: c.order.slice(), reason: 'Rooftop Drill' };
      s.state.mode = 'combat';
      return true;
    }

    function storageKey(scenarioId) {
      return Object.hasOwn(SCENARIOS, scenarioId) ? SCENARIOS[scenarioId].saveKey : SAVE_KEY;
    }

    function save(s, storage, savedAt) {
      storage.setItem(storageKey(s.scenarioId), JSON.stringify(serialize(s, savedAt), null, 2));
    }

    function load(storage, scenarioId) {
      var raw = storage.getItem(storageKey(scenarioId));
      if (!raw) { return { ok: false, reason: 'missing' }; }
      var data;
      try { data = JSON.parse(raw); } catch (e) { return { ok: false, reason: 'corrupt' }; }
      if ((data?.scenarioId || null) !== (scenarioId || null)) { return { ok: false, reason: 'wrong-scenario' }; }
      return restore(data);
    }

    function exists(storage, scenarioId) {
      try {
        var raw = storage.getItem(storageKey(scenarioId));
        if (!raw) { return false; }
        var d = JSON.parse(raw);
        return !!d && d.schema === SCHEMA && d.version === VERSION && (d.scenarioId || null) === (scenarioId || null);
      } catch (e) { return false; }
    }

    return { serialize: serialize, restore: restore, save: save, load: load, exists: exists };
  })();

  return {
    TILE_M: TILE_M, ROOF_HEIGHT: ROOF_HEIGHT, IDS: IDS, SAVE_KEY: SAVE_KEY, SCHEMA: SCHEMA, VERSION: VERSION, BRANCH: BRANCH,
    buildWorld: buildWorld, Nav: Nav, Commands: Commands, Realtime: Realtime, Scheduler: Scheduler,
    Director: Director, Session: Session, Checkpoint: Checkpoint,
    unitById: unitById, playerUnit: playerUnit, isAlive: isAliveUnit,
    isRoofScenario: isRoofScenario, hasScenarioInteractions: hasScenarioInteractions, roofJumpOptions: roofJumpOptions,
    bellmarchObjective: bellmarchObjective, bellmarchAnchor: bellmarchAnchor,
    bellmarchTrade: bellmarchTrade, bellmarchNpcStatus: bellmarchNpcStatus,
    bellmarchDisturbance: function (s) { return disturbanceReach(s, playerUnit(s)); }
  };
})();
