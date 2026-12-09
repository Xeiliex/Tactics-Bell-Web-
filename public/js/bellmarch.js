'use strict';

const BELLMARCH_DAY = 1440;
const BELLMARCH_MINUTE_MS = 2000;
const BELLMARCH_SIZE = 48;
const bellmarchCopy = value => JSON.parse(JSON.stringify(value));
const bellmarchKey = (row, col) => row + ',' + col;
const bellmarchAt = (left, right) => left[0] === right[0] && left[1] === right[1];

function bellmarchMarketTile(theme, row, col) {
  if (!theme) return false;
  var [north, west, south, east] = theme.bounds;
  return row >= north && row <= south && col >= west && col <= east;
}

function bellmarchTime(minute) {
  var time = minute % BELLMARCH_DAY;
  return [Math.floor(time / 60), time % 60].map(value => String(value).padStart(2, '0')).join(':');
}

function bellmarchWindow(minute, start, end) {
  var time = minute % BELLMARCH_DAY;
  return start < end ? time >= start && time < end : time >= start || time < end;
}

function bellmarchNextWindow(minute, start) {
  var difference = (start - minute % BELLMARCH_DAY + BELLMARCH_DAY) % BELLMARCH_DAY;
  return minute + (difference || BELLMARCH_DAY);
}

function createBellmarchScenario() {
  var size = BELLMARCH_SIZE;
  var terrain = Array.from({length: size}, (_, row) => Array.from({length: size}, (_, col) =>
    row === 0 || col === 0 || row === size - 1 || col === size - 1 ? 'void' :
      (row < 6 && col < 12 || row > 37 && col > 32) ? 'forest' : 'grass'));
  var market = { roads: [], floors: [], buildings: [], features: [], furnishings: [],
    braziers: [], areas: [], links: [], loot: [], losses: {} };
  market.marketSquare = {
    focus: [29,15], bounds: [25,10,34,21],
    planters: [[28,13],[27,17],[30,18],[33,14]],
    lanterns: [[30,15],[29,18],[31,13],[31,17]]
  };
  [[25,11],[25,14],[26,18],[27,20],[31,11],[33,11],[34,17],[34,21],[36,14],[37,17]]
    .forEach(([row,col]) => { terrain[row][col] = 'forest'; });

  market.riverPath = [];
  var riverCol = 23;
  for (var row = 1; row < size - 1; row++) {
    var bend = new Map([[7,24],[12,25],[19,26],[23,27],[26,25],[34,24],[40,22]]).get(row) ?? riverCol;
    market.riverPath.push([row,riverCol]);
    while (riverCol !== bend) {
      riverCol += Math.sign(bend - riverCol);
      market.riverPath.push([row,riverCol]);
    }
  }
  market.riverPath.forEach(([row,col]) => { terrain[row][col] = 'water'; });
  var streets = new Set();
  function street(start, end) {
    var [row, col] = start;
    for (;;) {
      streets.add(bellmarchKey(row, col));
      if (row === end[0] && col === end[1]) break;
      row += Math.sign(end[0] - row);
      col += Math.sign(end[1] - col);
    }
  }
  street([31,5],[31,9]);
  street([31,9],[29,9]);
  street([29,9],[29,40]);
  street([29,40],[32,40]);
  street([32,40],[32,43]);
  street([18,8],[18,12]);
  street([18,12],[16,12]);
  street([16,12],[16,34]);
  street([16, 12], [39, 12]);
  street([16, 20], [29, 20]);
  street([28, 36], [29, 36]);
  streets.forEach(key => {
    var [row, col] = key.split(',').map(Number);
    var ports = new Set(MARKET_DIRECTIONS.flatMap(([dr, dc], index) =>
      streets.has(bellmarchKey(row + dr, col + dc)) ? [index] : []));
    var bridge = terrain[row][col] === 'water';
    terrain[row][col] = bridge ? 'stone_floor' : 'cobblestone_road';
    market.roads.push({row, col, ...marketRoadPiece(ports), ...(bridge ? { bridge: true } : {})});
  });

  var anchors = {
    market: { name: 'Market square', cell: [30, 14] },
    'luna-home': { name: 'Luna’s house', cell: [32, 10] },
    garden: { name: 'Fountain garden', cell: [26, 15] },
    watch: { name: 'Watch station', cell: [28, 19] },
    'watch-home': { name: 'Watch quarters', cell: [24, 19] },
    crossing: { name: 'South crossing', cell: [29, 23] },
    archive: { name: 'Archive', cell: [32, 19] },
    'archive-home': { name: 'Keeper’s lodging', cell: [35, 19] },
    'estate-gate': { name: 'Estate gate', cell: [23, 36] },
    'estate-home': { name: 'Estate lodging', cell: [25, 31] },
    gallery: { name: 'Estate gallery', cell: [26, 34] },
    terrace: { name: 'Raised estate terrace', cell: [45, 32] },
    audience: { name: 'Audience hall', cell: [19, 36] },
    refuge: { name: 'Market shelter', cell: [33, 13] },
    disturbance: { name: 'Market disturbance', cell: [28, 16] },
  };

  [
    [32, 10, 1], [33, 13, 3], [24, 19, 1], [32, 19, 0],
    [35, 19, 0], [25, 31, 2], [35, 10, 1], [37, 14, 3], [27, 21, 3], [28, 19, 2],
    [30,6,2], [32,7,0], [34,8,1], [36,8,1], [38,10,1], [38,16,3], [34,38,0], [33,42,0],
  ].forEach(([row, col, direction]) => {
    stampTownBuilding(market, size, row, col, direction,
      (r, c) => terrain[r]?.[c] === 'grass' || terrain[r]?.[c] === 'cobblestone_road', {backDoor: false});
  });
  market.features.push({ id: 'bellmarch-market-stall', row: 30, col: 15, kind: 'stall', hp: 1, marked: true });
  market.features.push({ id: 'bellmarch-dyer-stall', row: 28, col: 17, kind: 'stall', hp: 1, marked: true });
  for (var row = 28; row <= 31; row++) {
    for (var col = 13; col <= 17; col++) if (terrain[row][col] === 'grass') terrain[row][col] = 'stone_floor';
  }
  var shop = stampTownHouse(market,size,32,16,0,
    (r,c) => ['grass','stone_floor','cobblestone_road'].includes(terrain[r]?.[c]),{closedDoors:true});
  if (shop) {
    market.features.filter(feature => feature.buildingId === shop.id && feature.row === 32 && feature.direction === 0)
      .forEach(feature => {
        if (feature.kind !== 'wall') return;
        feature.kind = 'window';
        feature.hp = 2;
        feature.shuttered = false;
      });
    market.furnishings.push({asset:'oak-sideboard',row:33,col:15,yMm:-12},
      {asset:'hall-tapestry',row:33,col:16,yMm:-19,heightMm:13});
  }
  market.furnishings.push({asset:'castle-fountain',row:28,col:14});
  market.furnishings.push({asset: 'castle-fountain', row: 26, col: 16}, {asset: 'castle-fountain', row: 24, col: 32});
  for (var row = 24; row <= 27; row++) {
    for (var col = 13; col <= 17; col++) if (row % 2 === 0 || col === 15) terrain[row][col] = 'stone_floor';
  }

  // Preserve the Royal Keep's physical scale and move its gallery to a reserved row.
  var keep = createRoyalKeepGrid();
  var dr = 14, dc = 30, galleryRow = 46;
  function estateCell(row, col) {
    return [row === 14 ? galleryRow : row + dr, col + dc];
  }
  var names = new Map(Object.entries(TERRAIN).map(([name, value]) => [value, name.toLowerCase()]));
  keep.tiles.flat().forEach(tile => {
    if (tile.terrain === TERRAIN.VOID) return;
    var [row, col] = estateCell(tile.row, tile.col);
    terrain[row][col] = names.get(tile.terrain);
  });
  ['roads', 'floors', 'features', 'furnishings', 'loot'].forEach(list => {
    keep.market[list].forEach(entry => {
      var [row, col] = estateCell(entry.row, entry.col);
      market[list].push({...entry, row, col});
    });
  });
  keep.market.buildings.forEach(entry => {
    var [row, col] = estateCell(entry.row, entry.col);
    var [r, c] = estateCell(entry.entrance.row, entry.entrance.col);
    market.buildings.push({...entry, row, col, entrance: {...entry.entrance, row: r, col: c}});
  });
  market.braziers.push(...keep.market.braziers.map(([r, c, shift]) => [...estateCell(r, c), shift]));
  var gallery = keep.market.areas[1];
  var upperCells = gallery.cells.map(cell => estateCell(...cell));
  var terrace = [[45,31],[45,32],[45,33]];
  terrace.forEach(([r,c]) => { terrain[r][c] = 'stone_floor'; terrain[23][c] = 'stone_floor'; });
  var raised = upperCells.concat(terrace);
  market.areas.push({name:'Bellmarch streets',cells:terrain.flatMap((line,row) => line.flatMap((type,col) =>
    type !== 'void' && !raised.some(cell => bellmarchAt(cell,[row,col])) ? [[row,col]] : []))},
  { ...gallery, cells: upperCells,
    offset: [0, 17 - galleryRow, 1] },
  {name:'Estate terrace',cells:terrace,offset:[0,-22,1],surfaceHeightMm:14});
  market.links = keep.market.links.map(link => ({...link, ends: link.ends.map(cell => estateCell(...cell))}));
  market.links.push({name:'Terrace steps',kind:'stairs',ends:[[24,31],[45,31]]});
  anchors.gallery.cell = [46, 35];
  market.estate = { towers:[[15,32,4.2],[15,41,3.4],[24,41,3.15]], bell:[15,32] };
  // This version of the keep uses a ceremonial gate controlled by the bell.
  var screen = market.features.find(feature => feature.gate === 'portcullis');
  screen.id = 'bellmarch-audience-gate';
  delete screen.keyId;
  market.loot = market.loot.filter(entry => entry.item !== 'key:keep-screen');
  market.loot.push({id:'bellmarch-spare-potion', row:30, col:16, item:'healing-potion'});
  terrain[28][36] = 'cobblestone_road';
  anchors['estate-gate'].cell = [20,36];

  function named(id, name, home, job, habit, start = 480, finish = 1020) {
    return { id, name, refuge: id === 'estate-steward' ? 'estate-home' : 'refuge',
      schedule: [{ minute: 0, anchor: home }, { minute: start, anchor: job },
        { minute: finish, anchor: habit }, { minute: 1260, anchor: home }] };
  }
  var npcs = [
    named('merchant-luna','Luna','luna-home','market','garden'),
    named('captain-reis','Captain Reis','watch-home','watch','crossing'),
    named('keeper-vex','Keeper Vex','archive-home','archive','garden',540,1080),
    named('estate-steward','Estate steward','estate-home','estate-gate','gallery',1020,1200),
  ];
  Object.assign(npcs[0],{habitLine:'I come out here after market close. The fountain makes the square sound a little like rain.'});
  Object.assign(npcs[1],{habitLine:'The south crossing is quiet at this hour. Keep the main road clear if there’s trouble.'});
  Object.assign(npcs[2],{habitLine:'The old waterworks have their own archive. A stone channel can tell you where a town used to stand.'});
  Object.assign(npcs[3],{habitLine:'The gallery is quiet once the audience gate closes. You can still leave by the stair.'});
  var quest = { id: 'dusk-audience', start: 'market-lead', nodes: [
    { id:'market-lead', kind:'dialogue', anchor:'market', npc:'merchant-luna', start:480, end:1020,
      text:'Luna has heard the estate bell from the market. Keeper Vex can tell you when its gate opens.', fallback:'Luna’s market ledger points you to the archive.',
      choices:[{label:'Visit the archive', next:'archive-record'}, {label:'Return later', next:'market-lead'}], x:32, y:36 },
    { id:'archive-record', kind:'dialogue', anchor:'archive', npc:'keeper-vex', start:540, end:1080,
      text:'Vex shows you the court register. At dusk the bell opens the audience passage. It stays open until 20:00.',
      fallback:'The court register records the 18:00–20:00 audience window.',
      choices:[{label:'Go to the estate at dusk', next:'dusk-gate'}], x:276, y:36 },
    { id:'dusk-gate', kind:'window', anchor:'estate-gate', start:1080, end:1200,
      text:'The bell opens the audience gate. Meet the steward in the hall.', next:'audience-scene', x:520, y:36 },
    { id:'audience-scene', kind:'scene', anchor:'audience', start:1080, end:1200,
      cues:['The bell echoes through the gallery.', 'The steward studies the Bell you carry. “The court has been waiting for someone who can hear that note.”'],
      next:'complete', x:764, y:36 },
    { id:'complete', kind:'objective', text:'You attended the dusk audience.', x:1008, y:36 },
  ] };
  return { name:'Bellmarch', width:size, height:size, terrain, market, units:[], props:[], objectives:[], aiConfigs:{},
    district:{ id:'bellmarch', anchors, npcs, quest, entry:[[29,12],[30,12],[29,11]] } };
}

function buildBellmarchGrid(scenario, state, include) {
  var grid = new Grid(scenario.width);
  var market = bellmarchCopy(scenario.market);
  var types = Object.fromEntries(Object.entries(TERRAIN).map(([name, type]) => [name.toLowerCase(),type]));
  grid.tiles = scenario.terrain.map((row, r) => row.map((type, c) =>
    new Tile(r, c, !include || include(r,c) ? types[type] : TERRAIN.VOID)));
  if (include) {
    market.areas.forEach(area => { area.cells = area.cells.filter(cell => include(...cell)); });
    market.links = market.links.filter(link => link.ends.every(cell => include(...cell)));
    ['roads','floors','features','furnishings','loot'].forEach(list => {
      market[list] = market[list].filter(entry => include(entry.row,entry.col));
    });
    market.buildings = market.buildings.filter(entry => include(entry.entrance.row,entry.entrance.col));
    market.braziers = market.braziers.filter(([r,c]) => include(r,c));
    if (market.estate) market.estate.towers = market.estate.towers.filter(([r,c]) => include(r,c));
    if (market.marketSquare) {
      ['planters','lanterns'].forEach(key => {
        market.marketSquare[key] = market.marketSquare[key].filter(cell => include(...cell));
      });
    }
    delete market.riverPath;
  }
  market.features.forEach(feature => {
    Object.assign(feature, state.features[feature.id]);
    if (feature.id === 'bellmarch-audience-gate' && feature.hp > 0) {
      feature.locked = !bellmarchAudienceOpen(scenario, state);
      feature.egressOnly = feature.locked;
    }
  });
  [...market.floors, ...market.buildings].forEach(floor => {
    if (state.collapsed[floor.id || bellmarchKey(floor.row,floor.col)]) floor.roofCollapsed = true;
  });
  market.loot = market.loot.filter(item => !state.loot[item.id]);
  market.loot.forEach(item => { if (state.openedChests?.[item.id]) item.locked = false; });
  market.losses = {...state.losses};
  attachMarketTerrain(grid, market);
  return grid;
}

function bellmarchAudienceOpen(scenario, state) {
  var gate = scenario.district.quest.nodes.find(node => node.id === 'dusk-gate');
  return bellmarchWindow(state.minute, gate?.start ?? 1080, gate?.end ?? 1200);
}

function createBellmarchState(scenario, saved = {}) {
  var state = { version:1, id:scenario.district.id, minute:540,
    party:bellmarchCopy(scenario.district.entry), npcs:{}, features:{}, loot:{}, openedChests:{}, collapsed:{},
    losses:{}, node:scenario.district.quest.start, flags:{}, cleared:{} };
  Object.assign(state, bellmarchCopy(saved));
  if (!scenario.district.quest.nodes.some(node => node.id === state.node)) state.node = scenario.district.quest.start;
  return state;
}

function bellmarchStop(npc, state) {
  var status = state.npcs[npc.id];
  if (status?.dead) return null;
  if (status?.recoverUntil > state.minute) return npc.schedule[0].anchor;
  return npc.schedule.findLast(stop => stop.minute <= state.minute % BELLMARCH_DAY)?.anchor ||
    npc.schedule.at(-1).anchor;
}

function bellmarchEncounter(scenario, state, world, row, col) {
  var origin = world.getTile(row,col);
  if (!origin?.terrain.passable) return null;
  var pending = [origin], seen = new Set([origin]);
  for (var index = 0; index < pending.length; index++) {
    var tile = pending[index];
    var neighbours = world.neighbours(tile.row,tile.col).concat(world.passages.get(tile) || []);
    neighbours.forEach(next => {
      if (!seen.has(next) && next.terrain !== TERRAIN.VOID &&
          Math.abs(next.x - origin.x) <= 6 && Math.abs(next.y - origin.y) <= 6) {
        // Include the nearby terrain; movement and line of sight still use its edges.
        seen.add(next);
        pending.push(next);
      }
    });
  }
  var include = (r,c) => seen.has(world.getTile(r,c));
  var grid = buildBellmarchGrid(scenario,state,include);
  return {grid, include, origin:[row,col]};
}

function mergeBellmarchBattle(state, grid, members, civilians) {
  members.forEach(({member, index}) => {
    var candidate = grid.getTile(member.gridRow, member.gridCol);
    if (member.isAlive() && candidate?.terrain.passable) state.party[index] = [candidate.row,candidate.col];
  });
  civilians.forEach(unit => {
    if (!unit.isAlive()) state.npcs[unit.civilian.id] = {dead:true};
    else if (unit.hp < unit.maxHp) state.npcs[unit.civilian.id] = {recoverUntil:state.minute + BELLMARCH_DAY};
  });
  grid.market.features.forEach(feature => {
    var update = {hp:feature.hp};
    if (feature.id !== 'bellmarch-audience-gate' && feature.locked !== undefined) update.locked = feature.locked;
    if (typeof feature.closed === 'boolean') update.closed = feature.closed;
    if (typeof feature.shuttered === 'boolean') update.shuttered = feature.shuttered;
    state.features[feature.id] = update;
  });
  grid.market.loot.forEach(item => {
    if (item.taken) state.loot[item.id] = true;
    else if (item.chest && !item.locked) (state.openedChests ||= {})[item.id] = true;
  });
  [...grid.market.floors,...grid.market.buildings].forEach(floor => {
    if (floor.roofCollapsed) state.collapsed[floor.id || bellmarchKey(floor.row,floor.col)] = true;
  });
  state.losses = {...grid.market.losses};
}

const BELLMARCH_NODE_TYPES = ['dialogue','window','scene','objective','trade','escort','reveal','branch'];

function bellmarchNodeLinks(node) {
  return [node.next,node.otherwise,node.expiredNext,...(node.choices || []).map(choice => choice.next)].filter(Boolean);
}

function validateBellmarch(scenario) {
  var {anchors,npcs,quest,entry} = scenario.district;
  var errors = [];
  var passable = cell => Array.isArray(cell) && cell.length === 2 && cell.every(Number.isInteger) &&
    Object.entries(TERRAIN).some(([name,type]) =>
      type.passable && name.toLowerCase() === scenario.terrain[cell[0]]?.[cell[1]]);
  Object.entries(anchors).forEach(([id,anchor]) => { if (!passable(anchor.cell)) errors.push('Invalid location ' + id); });
  if (entry.length < 3 || !entry.every(passable)) errors.push('Place three party entry tiles.');
  if (new Set(npcs.map(npc => npc.id)).size !== npcs.length) errors.push('NPC IDs must be unique.');
  npcs.forEach(npc => {
    if (!anchors[npc.refuge] || !npc.schedule.length || npc.schedule[0].minute !== 0 ||
        npc.schedule.some((stop,index) => !anchors[stop.anchor] || !Number.isInteger(stop.minute) ||
          stop.minute < 0 || stop.minute >= BELLMARCH_DAY || (index && stop.minute <= npc.schedule[index - 1].minute))) {
      errors.push('Invalid schedule or refuge for ' + npc.name);
    }
  });
  var nodes = new Map(quest.nodes.map(node => [node.id,node]));
  if (nodes.size !== quest.nodes.length || !nodes.has(quest.start)) errors.push('Use unique node IDs and choose a start node.');
  quest.nodes.forEach(node => {
    if (!BELLMARCH_NODE_TYPES.includes(node.kind)) errors.push('Unknown node type for ' + node.id);
    if ((node.kind !== 'objective' || node.anchor) && !anchors[node.anchor]) errors.push('Choose a location for ' + node.id);
    if (node.npc && !npcs.some(npc => npc.id === node.npc)) errors.push('Unknown NPC for ' + node.id);
    if (node.start !== undefined || node.end !== undefined) {
      if (![node.start,node.end].every(value => Number.isInteger(value) && value >= 0 && value < BELLMARCH_DAY) ||
          node.start === node.end) errors.push('Invalid time window for ' + node.id);
    } else if (node.kind === 'window') errors.push('Set a time window for ' + node.id);
    if (node.kind === 'scene' && !node.cues?.some(Boolean)) errors.push('Add a cue to ' + node.id);
    if (node.kind === 'branch' && (!node.flag || !node.next || !node.otherwise)) errors.push('Set a flag and both branches for ' + node.id);
    if (node.expires !== undefined && (!Number.isInteger(node.expires) || node.expires < 0 || !node.expiredNext)) {
      errors.push('Set a valid deadline and missed-event branch for ' + node.id);
    }
    if (bellmarchNodeLinks(node).some(id => !nodes.has(id))) errors.push('Unresolved branch from ' + node.id);
  });
  var pending = [quest.start], seen = new Set();
  while (pending.length) {
    var id = pending.pop();
    if (seen.has(id) || !nodes.has(id)) continue;
    seen.add(id);
    pending.push(...bellmarchNodeLinks(nodes.get(id)));
  }
  quest.nodes.forEach(node => { if (!seen.has(node.id)) errors.push('Unreachable quest node ' + node.id); });
  return errors;
}

function bellmarchQuestReady(node, state) {
  return (node.expires === undefined || state.minute < node.expires) &&
    (node.start === undefined || bellmarchWindow(state.minute, node.start, node.end));
}

function advanceBellmarchQuest(scenario, state, choice) {
  var node = scenario.district.quest.nodes.find(entry => entry.id === state.node);
  if (!node || !bellmarchQuestReady(node,state)) return false;
  var next = node.kind === 'branch' && !state.flags[node.flag] ? node.otherwise :
    node.choices?.length ? node.choices[choice]?.next : node.next;
  if (!next) return false;
  if (node.kind === 'reveal') state.flags[node.flag || node.id] = true;
  state.node = next;
  return true;
}
