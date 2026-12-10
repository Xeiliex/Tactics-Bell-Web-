// Shared coordinates for Market Road: zero-based rows and columns, north is row - 1.
var MARKET_DIRECTIONS = [[-1, 0], [0, 1], [1, 0], [0, -1]];
var MARKET_ROAD_PORTS = { straight: [0, 2], bend: [0, 1], tee: [0, 1, 3],
  cross: [0, 1, 2, 3], end: [0] };

function marketLockAccess(unit, door) {
  var inventory = unit.inventory || [];
  var training = CLASSES[unit.classId] && CLASSES[unit.classId].lockpickBonus;
  if (door.keyId && inventory.includes('key:' + door.keyId)) return { key: true };
  if (training || inventory.includes('lockpick-kit')) return { bonus: training || 0 };
  return null;
}

function createBattlefield(stage, options, defaultSeed) {
  stage = Math.max(1, Math.trunc(Number(stage)) || 1);
  if (stage === 1 && options.get('scenario') === 'market-road') return createMarketGrid();
  var requestedSeed = options.get('seed');
  var seed = requestedSeed && requestedSeed.trim() && Number(requestedSeed);
  var fallback = Number.isSafeInteger(defaultSeed) && stage === 1 ? defaultSeed : 23 + stage;
  return createSeededTown(Number.isSafeInteger(seed) && stage === 1 ? seed : fallback);
}

function createMarketGrid(seed) {
  if (Number.isSafeInteger(seed)) return createSeededTown(seed);
  var grid = new Grid(10);
  var roads = [];
  var floors = [{ row: 4, col: 5 }, { row: 3, col: 2 }, { row: 7, col: 6 }];
  for (var row = 0; row < grid.size; row++) {
    grid.tiles[row] = [];
    for (var col = 0; col < grid.size; col++) {
      var junction = row === 6;
      var road = col === 4 || (junction && col >= 2 && col <= 8);
      var grove = !road && (col < 2 || col === 9) && (row % 2 === 0 || col === 0);
      var water = !road && row <= 2 && col >= 7 && col <= 9 && (row !== 2 || col !== 7);
      var ridge = !road && Math.hypot((row - 8.8) / 2.1, (col - 0.7) / 2.0) +
        0.10 * Math.sin(row * 2.3 + col * 1.7) < 1;
      grid.tiles[row][col] = new Tile(row, col, road ? TERRAIN.COBBLESTONE_ROAD :
        water ? TERRAIN.WATER : ridge ? TERRAIN.MOUNTAIN :
        grove ? TERRAIN.FOREST : (row >= 3 && row <= 5 && col >= 5 && col <= 7)
          ? TERRAIN.DIRT_PATH : TERRAIN.GRASS);
      if (road) roads.push({ row: row, col: col,
        bridge: false,
        layout: junction && col === 4 ? 'cross' :
          junction && (col === 2 || col === 8) ? 'end' : 'straight',
        rotation: col === 4 ? 0 : col === 2 ? 3 : 1 });
    }
  }
  grid.playerSpawns = [{ row: 2, col: 4 }, { row: 2, col: 3 }, { row: 2, col: 5 }];
  grid.enemySpawns = [{ row: 4, col: 4 }, { row: 5, col: 6 }, { row: 6, col: 6 }];
  var market = {
    losses: {},
    wind: { direction: 1, strength: 0.65 },
    roads: roads,
    floors: floors,
    loot: [
      { id: 'market-potion', row: 4, col: 5, item: 'healing-potion' },
      { id: 'workshop-potion', row: 3, col: 2, item: 'healing-potion' }
    ],
    features: [
      { id: 'stall', row: 4, col: 5, kind: 'stall', marked: true, hp: 1 },
      { id: 'window', row: 4, col: 5, kind: 'window', direction: 0, marked: true, hp: 1 },
      { id: 'east-wall', row: 4, col: 5, kind: 'wall', direction: 1, marked: true, hp: 1 },
      { id: 'south-wall', row: 4, col: 5, kind: 'wall', direction: 2, hp: 2 },
      { id: 'market-entry', row: 4, col: 5, kind: 'door', direction: 3, hp: 1 },
      { id: 'market-stall-north', row: 3, col: 6, kind: 'stall', hp: 1 },
      { id: 'market-stall-east', row: 5, col: 7, kind: 'stall', hp: 1 },
      { id: 'workshop-north', row: 3, col: 2, kind: 'wall', direction: 0, hp: 2 },
      { id: 'workshop-west', row: 3, col: 2, kind: 'wall', direction: 3, hp: 2 },
      { id: 'workshop-south', row: 3, col: 2, kind: 'window', direction: 2, hp: 1 },
      { id: 'workshop-entry', row: 3, col: 2, kind: 'door', direction: 1, hp: 1 },
      { id: 'storehouse-north', row: 7, col: 6, kind: 'wall', direction: 0, hp: 2 },
      { id: 'storehouse-east', row: 7, col: 6, kind: 'wall', direction: 1, hp: 2 },
      { id: 'storehouse-south', row: 7, col: 6, kind: 'wall', direction: 2, hp: 2 },
      { id: 'storehouse-entry', row: 7, col: 6, kind: 'door', direction: 3, hp: 1 }
    ]
  };
  attachMarketTerrain(grid, market);
  return grid;
}

function createSeededTown(seed, biome, options = {}) {
  var size = 16, last = size - 1;
  var grid = new Grid(size);
  var state = (seed ^ Math.imul(Math.trunc(seed / 4294967296), 0x9E3779B1)) >>> 0;
  function sample(min, max) {
    state = (state + 0x6D2B79F5) | 0;
    var value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return min + Math.floor(((value ^ (value >>> 14)) >>> 0) / 4294967296 * (max - min + 1));
  }

  var bridgeRow = sample(6, 10);
  var marketRow = bridgeRow + (sample(0, 1) ? 1 : -1) * sample(1, 2);
  var junctionCol = sample(5, 7);
  var bridgeCol = sample(10, 12);
  var westRow = marketRow + (sample(0, 1) ? 1 : -1);
  var northCol = junctionCol + (sample(0, 1) ? 1 : -1);
  var southCol = junctionCol + (sample(0, 1) ? 1 : -1);
  var ridgePhase = sample(0, 60) / 10;
  var grovePhase = sample(0, 60) / 10;

  // Meander out from a straight reach so one kit bridge always fits the crossing.
  var river = Array(size).fill(bridgeCol);
  [-1, 1].forEach(function (step) {
    for (var row = bridgeRow + 3 * step; row >= 0 && row < size; row += step) {
      river[row] = Math.max(10, Math.min(12, river[row - step] + sample(-1, 1)));
    }
  });
  function wet(row, col) {
    return col === river[row] || (row > 0 && col === river[row - 1]);
  }

  for (var row = 0; row < size; row++) {
    grid.tiles[row] = [];
    for (var col = 0; col < size; col++) {
      var bankDistance = Math.min(Math.abs(col - river[row]), Math.abs(col - river[Math.max(0, row - 1)]));
      var ridgeAxis = 0.85 + 0.65 * Math.sin(row * 0.41 + ridgePhase);
      var ridgeWidth = 1.65 + 0.70 * Math.sin(row * 0.32 - ridgePhase);
      var ridge = col < ridgeAxis + ridgeWidth + 0.15 * Math.cos(row * 1.34 + col);
      var woods = Math.sin(row * 0.68 + col * 0.35 + grovePhase) +
        Math.cos(col * 0.81 - row * 0.39 + ridgePhase) > 0.9;
      var terrain = wet(row, col) ? TERRAIN.WATER : bankDistance === 1 ? TERRAIN.RIVERBANK :
        ridge ? TERRAIN.MOUNTAIN : woods ? TERRAIN.FOREST : TERRAIN.GRASS;
      grid.tiles[row][col] = new Tile(row, col, terrain);
    }
  }

  // Connect only the edges that were routed. Adjacent runs across a bend need
  // not connect unless the route actually crosses their shared edge.
  var roadCells = new Map();
  function addPort(row, col, direction) {
    var tile = grid.getTile(row, col);
    if (!roadCells.has(tile)) roadCells.set(tile, new Set());
    roadCells.get(tile).add(direction);
  }
  function route(points, entry, exit) {
    var [row, col] = points[0];
    addPort(row, col, entry);
    points.slice(1).forEach(function ([endRow, endCol]) {
      var dr = Math.sign(endRow - row), dc = Math.sign(endCol - col);
      var direction = MARKET_DIRECTIONS.findIndex(function ([r, c]) { return r === dr && c === dc; });
      while (row !== endRow || col !== endCol) {
        addPort(row, col, direction);
        row += dr;
        col += dc;
        addPort(row, col, (direction + 2) % 4);
      }
    });
    addPort(row, col, exit);
  }
  route([[westRow,0],[westRow,3],[marketRow,3],[marketRow,8],[bridgeRow,8],[bridgeRow,last]], 3, 1);
  route([[0,northCol],[2,northCol],[2,junctionCol],[last-2,junctionCol],
    [last-2,southCol],[last,southCol]], 0, 2);

  var market = { seed: seed, roads: [], floors: [], features: [], loot: [], losses: {},
    wind: { direction: sample(0, 3), strength: 0.65 } };
  market.riverPath = river.flatMap(function (col, row) {
    return row && col !== river[row - 1] ? [[row, river[row - 1]], [row, col]] : [[row, col]];
  });
  market.riverPath.forEach(function ([row, col]) {
    if (Math.abs(row - bridgeRow) > 1 && row % 3 === 0 && col === river[row] &&
        col === river[row - 1]) grid.getTile(row, col).terrain = TERRAIN.SHALLOW_WATER;
  });
  if (biome === 'badlands') {
    market.biome = biome;
    var lakeRow = bridgeRow + (bridgeRow < 8 ? 5 : -5);
    grid.tiles.flat().forEach(function (tile) {
      if (tile.terrain === TERRAIN.GRASS || tile.terrain === TERRAIN.FOREST) tile.terrain = TERRAIN.SAND;
      if (tile.terrain === TERRAIN.SAND && Math.hypot((tile.row - lakeRow) / 2, (tile.col - 8) / 1.6) < 1) {
        tile.terrain = Math.abs(tile.row - lakeRow) + Math.abs(tile.col - 8) <= 1 ? TERRAIN.LAKE : TERRAIN.SHALLOW_WATER;
      }
    });
  }
  roadCells.forEach(function (ports, tile) {
    var piece = marketRoadPiece(ports);
    var bridge = tile.terrain === TERRAIN.WATER || tile.terrain === TERRAIN.SHALLOW_WATER && wet(tile.row, tile.col);
    var gravel = !bridge && (biome === 'badlands' || tile.col < 4);
    market.roads.push({ row: tile.row, col: tile.col, layout: piece.layout, rotation: piece.rotation,
      bridge: bridge, surface: gravel ? 'gravel' : 'cobblestone' });
    tile.terrain = gravel ? TERRAIN.GRAVEL_ROAD : TERRAIN.COBBLESTONE_ROAD;
  });

  // Reserve riverbanks for the crossing and leave the bridge approaches clear.
  function buildable(row, col) {
    var tile = grid.getTile(row, col);
    return tile && tile.terrain.passable && tile.terrain !== TERRAIN.RIVERBANK;
  }
  // Reserve the junction's plaza before choosing lots.
  [[-1,-1],[-1,1],[1,-1],[1,1]].filter(function ([dr, dc]) {
    return buildable(marketRow + dr, junctionCol + dc);
  }).slice(0, 2).forEach(function ([dr, dc], i) {
    var r = marketRow + dr, c = junctionCol + dc;
    grid.getTile(r, c).terrain = TERRAIN.DIRT_PATH;
    market.features.push({ id: 'town-stall-' + i, row: r, col: c, kind: 'stall', hp: 1, marked: true });
  });
  var candidates = { west: [], east: [] };
  roadCells.forEach(function (_, road) {
    if (road.row === bridgeRow && Math.abs(road.col - bridgeCol) <= 1) return;
    MARKET_DIRECTIONS.forEach(function ([dr, dc], direction) {
      var row = road.row - dr, col = road.col - dc;
      var tile = grid.getTile(row, col);
      if (!buildable(row, col) || roadCells.has(tile)) return;
      var east = col > river[row];
      candidates[east ? 'east' : 'west'].push({ row: row, col: col, direction: direction,
        priority: sample(0, 70) + (east ? 0 : 9 * (Math.abs(row - marketRow) + Math.abs(col - junctionCol))) });
    });
  });

  candidates.west.sort(function (a, b) { return a.priority - b.priority; });
  candidates.east.sort(function (a, b) { return a.priority - b.priority; });
  var houseLots = candidates.west.concat(candidates.east);
  function placeHouse(lots,typeId) {
    return lots.some(function (lot) {
      var house = stampTownHouse(market, size, lot.row, lot.col, lot.direction, buildable,
        { typeId: typeId, backDoor: true, closedDoors: true });
      if (!house) return false;
      market.floors.filter(function (floor) { return floor.buildingId === house.id; })
        .forEach(function (floor) { grid.getTile(floor.row, floor.col).terrain = TERRAIN.DIRT_PATH; });
      return true;
    });
  }
  if (!placeHouse(houseLots,'two-room-cottage')) placeHouse(houseLots,'house');

  ['west', 'east'].forEach(function (bank) {
    var placed = 0;
    candidates[bank].sort(function (a, b) { return a.priority - b.priority; }).some(function (lot) {
      var [dr, dc] = MARKET_DIRECTIONS[lot.direction];
      var backTile = grid.getTile(lot.row - dr, lot.col - dc);
      var backDoor = backTile && buildable(backTile.row, backTile.col) && !roadCells.has(backTile) &&
        (placed === 0 || sample(0, 1) === 1);
      if (stampTownBuilding(market, size, lot.row, lot.col, lot.direction, buildable,
        { backDoor: backDoor, fence: placed % 2 === 0, closedDoors: true })) {
        grid.getTile(lot.row, lot.col).terrain = TERRAIN.DIRT_PATH;
        if (placed === 0) {
          market.loot.push({ id: 'town-' + bank + '-potion', row: lot.row, col: lot.col, item: 'healing-potion' });
        }
        placed++;
      }
      return placed >= (bank === 'west' ? 6 : 3);
    });
  });

  grid.playerSpawns = [2, 1, 0].map(function (col) { return { row: westRow, col: col }; });
  grid.enemySpawns = [last - 1, last - 2, last].map(function (col) { return { row: bridgeRow, col: col }; });
  market.civilians = market.features.filter(feature => feature.kind === 'stall').map((stall, index) => ({
    id: stall.id + '-vendor', name: index === 0 ? 'Luna' : 'Market vendor',
    row: stall.row, col: stall.col, refuge: [westRow, index === 0 ? 3 : 4],
  }));
  if (options.upperFloor && market.buildings?.length) {
    addHouseUpperFloor(grid,market,market.buildings[0]);
  }
  attachMarketTerrain(grid, market);
  return grid;
}

function marketRoadPiece(ports) {
  for (var [layout, exits] of Object.entries(MARKET_ROAD_PORTS)) {
    if (ports.size !== exits.length) continue;
    for (var rotation = 0; rotation < 4; rotation++) {
      if (exits.every(function (exit) { return ports.has((exit - rotation + 4) % 4); })) {
        return { layout: layout, rotation: rotation };
      }
    }
  }
  throw new Error('A road tile needs at least one connection.');
}

// The anchor is the center square of the road-facing row. The plan uses the
// same three-by-two footprint and partition as the tabletop house.
// Width and depth are in 50 mm tabletop cells. Heights are floor elevations in mm.
const BUILDING_TYPES = {
  cottage: { name: 'Brick cottage', width: 1, depth: 1, levels: [
    { id: 'ground', heightMm: 0, rooms: ['Main room'] },
  ] },
  house: { name: 'Masonry house', width: 3, depth: 2, levels: [
    { id: 'ground', heightMm: 0, rooms: ['Hall', 'Side room'] },
    { id: 'upper', heightMm: 50, access: 'stairs', rooms: ['Landing', 'Bedroom'] },
  ] },
  'two-room-cottage': { name: 'Two-room cottage', width: 5, depth: 4, cutaway: true, levels: [
    { id: 'ground', heightMm: 0, rooms: ['Hall', 'Side room'] },
    { id: 'upper', heightMm: 50, access: 'stairs', rooms: ['Bedroom'] },
  ] },
  keep: { name: 'Royal keep', width: 5, depth: 3, levels: [
    { id: 'ground', heightMm: 0, rooms: ['Great hall', 'Great chamber', 'Chapel', 'Kitchen', 'Pantry'] },
    { id: 'gallery', heightMm: 56, access: 'stairs', rooms: ['Raised gallery'] },
  ] },
};

function stampTownHouse(market, size, row, col, facing, isWalkable, options = {}) {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  var typeId = options.royalKeep ? 'keep' : options.typeId || 'house';
  var definition = BUILDING_TYPES[typeId];
  if (!definition || typeId === 'cottage') return null;
  var halfWidth = (definition.width - 1) / 2;
  var depthCount = definition.depth;
  var largeCottage = typeId === 'two-room-cottage';
  var roadSquares = new Set(market.roads.map(function (p) { return p.row + ',' + p.col; }));
  var occupied = new Set((market.floors || []).map(function (p) { return p.row + ',' + p.col; }));
  market.features.forEach(function (feature) {
    occupied.add(feature.row + ',' + feature.col);
    var side = MARKET_DIRECTIONS[feature.direction];
    if (side) occupied.add((feature.row + side[0]) + ',' + (feature.col + side[1]));
  });
  function walkable(r, c) { return r >= 0 && c >= 0 && r < size && c < size && isWalkable(r, c); }
  function clear(r, c) { return walkable(r, c) && !roadSquares.has(r + ',' + c) && !occupied.has(r + ',' + c); }
  var directions = facing === null ? [0, 1, 2, 3].sort(function (a, b) {
    function distance(direction) {
      var [dr, dc] = MARKET_DIRECTIONS[direction];
      return Math.min(...market.roads.map(function (road) {
        return Math.abs(row + dr - road.row) + Math.abs(col + dc - road.col);
      }));
    }
    return distance(a) - distance(b);
  }) : [facing];

  for (var direction of directions) {
    if (!MARKET_DIRECTIONS[direction]) continue;
    var [dr, dc] = MARKET_DIRECTIONS[direction];
    if (!walkable(row + dr, col + dc) || occupied.has((row + dr) + ',' + (col + dc))) continue;
    if (options.backDoor && (!walkable(row - depthCount * dr, col - depthCount * dc) ||
        occupied.has((row - depthCount * dr) + ',' + (col - depthCount * dc)))) continue;
    var cells = [];
    for (var depth = 0; depth < depthCount; depth++) {
      for (var across = -halfWidth; across <= halfWidth; across++) {
        cells.push({ row: row - depth * dr - across * dc, col: col - depth * dc + across * dr,
          depth: depth, across: across });
      }
    }
    if (!cells.every(function (p) {
      return clear(p.row, p.col) && (!options.isBuildable || options.isBuildable(p.row, p.col));
    })) continue;

    var id = 'house-' + row + '-' + col;
    var centerOffset = (depthCount - 1) / 2;
    var building = { id: id, typeId: typeId, row: row - dr * centerOffset, col: col - dc * centerOffset, direction: direction,
      entrance: { row: row, col: col, direction: direction } };
    if (largeCottage) Object.assign(building,{width:definition.width,depth:depthCount,cutaway:definition.cutaway});
    if (options.royalKeep) Object.assign(building, { style: 'royal-keep', width: halfWidth * 2 + 1, depth: depthCount });
    (market.buildings ||= []).push(building);
    var bySquare = new Map(cells.map(function (p) { return [p.row + ',' + p.col, p]; }));
    (market.floors ||= []).push(...cells.map(function (cell) {
      return { row: cell.row, col: cell.col, roof: false, buildingId: id,
        room: definition.levels[0].rooms[cell.across > 0 ? 1 : 0],
        furnished: (cell.across === -1 && cell.depth === 1) || (cell.across === 1 && cell.depth === 1),
        ...(cell.across === 0 && cell.depth === 0 ? { doorDirection: direction } : {}) };
    }));
    if (typeId === 'house' || largeCottage) {
      var sideRoom = cells.find(cell => cell.depth === 1 && cell.across === 1);
      (market.furnishings ||= []).push({
        asset: 'oak-sideboard', row: sideRoom.row, col: sideRoom.col, yMm: 14,
      });
    }
    if (largeCottage) {
      var chest = cells.find(cell => cell.depth === 2 && cell.across === 1);
      (market.loot ||= []).push({id:id + '-chest',name:'Supply chest',row:chest.row,col:chest.col,
        item:'healing-potion',chest:true,locked:true,lockDC:12,buildingId:id});
    }
    cells.forEach(function (cell) {
      MARKET_DIRECTIONS.forEach(function ([rr, cc], edge) {
        var other = bySquare.get((cell.row + rr) + ',' + (cell.col + cc));
        if (other && !(cell.across === 0 && other.across === 1)) return;
        var front = edge === direction && cell.depth === 0 && cell.across === 0;
        var rear = edge === (direction + 2) % 4 && cell.depth === depthCount - 1 && cell.across === 0 && options.backDoor;
        var partitionDoor = other && cell.depth === 0;
        var window = !other && cell.depth === depthCount - 1 && cell.across !== 0;
        var kind = front || rear || partitionDoor ? 'door' : window ? 'window' : 'wall';
        market.features.push({ id: id + '-' + cell.row + '-' + cell.col + '-' + edge,
          buildingId: id, row: cell.row, col: cell.col, direction: edge, kind: kind,
          material: options.royalKeep ? 'stone' : 'masonry',
          hp: (kind === 'wall' ? 2 : 1) * (options.royalKeep ? 2 : 1), marked: !other,
          ...((largeCottage || options.closedDoors) && kind === 'door' ? {closed:!!options.closedDoors,
            name:front ? 'Front door' : rear ? 'Rear door' : 'Interior door'} : {}),
          ...(largeCottage && kind === 'window' ? {shuttered:false} : {}),
          ...(options.royalKeep ? { style: 'castle' } : {}) });
      });
    });
    if (options.fence) {
      var fenceRow = row + dr + dc, fenceCol = col + dc - dr;
      if (clear(fenceRow, fenceCol) && clear(fenceRow + dc, fenceCol - dr)) {
        market.features.push({ id: 'fence-' + row + '-' + col, row: fenceRow, col: fenceCol,
          direction: (direction + 1) % 4, kind: 'fence', hp: 1 });
      }
    }
    return building;
  }
  return null;
}

function addHouseUpperFloor(grid,market,house) {
  const upper = BUILDING_TYPES[house.typeId]?.levels.find(level => level.id === 'upper');
  if (!upper) return;
  const [dr,dc] = MARKET_DIRECTIONS[house.direction];
  const ground = market.floors.filter(floor => floor.buildingId === house.id);
  const side = ground.filter(floor => floor.room === 'Side room');
  const hall = [house.entrance.row - dr,house.entrance.col - dc];
  const landing = [hall[0] - dc,hall[1] + dr];
  const groundSize = grid.size;
  const groundCells = grid.tiles.flat().filter(tile => tile.terrain !== TERRAIN.VOID).map(tile => [tile.row,tile.col]);
  const minRow = Math.min(...side.map(floor => floor.row));
  const maxRow = Math.max(...side.map(floor => floor.row));
  const storageOffset = groundSize + 1 - minRow;
  const size = maxRow + storageOffset + 1;
  grid.tiles = Array.from({length:size},(_,row) => Array.from({length:size},(_,col) =>
    grid.tiles[row]?.[col] || new Tile(row,col,TERRAIN.VOID)));
  grid.size = size;
  market.groundSize = groundSize;
  // These rows store an independent floor, while the area offset stacks it over the house.
  const upstairs = side.map(floor => [floor.row + storageOffset,floor.col]);
  const upstairsKeys = new Set(upstairs.map(cell => cell.join(',')));
  (market.areas ||= []).push({name:'Ground floor',cells:groundCells},
    {name:'Cottage upper floor',cells:upstairs,offset:[0,-storageOffset,1],surfaceHeightMm:upper.heightMm});
  (market.links ||= []).push({name:'Cottage stairs',kind:upper.access,
    ends:[hall,[landing[0] + storageOffset,landing[1]]]});
  house.cutaway = true;
  upstairs.forEach(([row,col]) => {
    grid.getTile(row,col).terrain = TERRAIN.STONE_FLOOR;
    market.floors.push({row,col,roof:false,furnished:false,buildingId:house.id,room:upper.rooms.at(-1)});
    MARKET_DIRECTIONS.forEach(([rr,cc],direction) => {
      if (upstairsKeys.has([row + rr,col + cc].join(','))) return;
      if (row === landing[0] + storageOffset && col === landing[1] && rr === dc && cc === -dr) return;
      const window = direction === (house.direction + 2) % 4;
      market.features.push({id:house.id + '-upper-' + row + '-' + col + '-' + direction,
        row,col,direction,kind:window ? 'window' : 'wall',
        material:'masonry',hp:window ? 1 : 2,marked:true});
    });
  });
}

function createCottageGrid(options = {}) {
  var size = 12;
  var grid = new Grid(size);
  grid.tiles = Array.from({length:size}, (_, row) => Array.from({length:size}, (_, col) =>
    new Tile(row,col,row === 3 ? TERRAIN.COBBLESTONE_ROAD : TERRAIN.GRASS)));
  var market = {roads:[],floors:[],features:[],buildings:[],furnishings:[],loot:[]};
  for (var col = 0; col < size; col++) market.roads.push({row:3,col,layout:'straight',rotation:1});
  const house = stampTownHouse(market,size,4,5,0,() => true,{typeId:'two-room-cottage',backDoor:true,closedDoors:true});
  market.floors.forEach(floor => { grid.getTile(floor.row,floor.col).terrain = TERRAIN.STONE_FLOOR; });
  grid.playerSpawns = [{row:3,col:5}];
  grid.enemySpawns = [{row:8,col:7}];
  if (options.upperFloor) addHouseUpperFloor(grid,market,house);
  attachMarketTerrain(grid,market);
  return grid;
}

function placeWindowEdge(scenario,row,col,direction,opening,shuttered) {
  const offset = MARKET_DIRECTIONS[direction];
  if (![row,col,direction].every(Number.isInteger) || !offset || !['ordinary','arrow-slit','noble'].includes(opening)) return null;
  const [dr,dc] = offset;
  const opposite = [row + dr,col + dc];
  const terrain = ([r,c]) => TERRAIN[scenario.terrain[r]?.[c]?.toUpperCase()];
  if (!terrain([row,col])?.passable || !terrain(opposite)?.passable) return null;
  const market = scenario.market ||= {roads:[],floors:[],features:[],loot:[]};
  const areaAt = (r,c) => (market.areas || []).find(area => area.cells.some(cell => cell[0] === r && cell[1] === c));
  if (areaAt(row,col) !== areaAt(...opposite)) return null;
  const features = market.features ||= [];
  const edge = features.find(feature => MARKET_DIRECTIONS[feature.direction] &&
    ((feature.row === row && feature.col === col && feature.direction === direction) ||
     (feature.row === opposite[0] && feature.col === opposite[1] && feature.direction === (direction + 2) % 4)));
  if (edge && !['wall','window'].includes(edge.kind)) return null;
  const window = edge || {id:'window-' + row + '-' + col + '-' + direction,row,col,direction,material:'masonry',marked:true};
  Object.assign(window,{kind:'window',opening,hp:1,maxHp:1});
  if (opening === 'arrow-slit') delete window.shuttered;
  else window.shuttered = Boolean(shuttered);
  if (!edge) features.push(window);
  return window;
}

function createWindowDrillGrid() {
  const grid = createCottageGrid();
  const examples = [[7,6,'ordinary'],[7,7,'arrow-slit'],[7,4,'noble']];
  for (const [row,col,opening] of examples) {
    const edge = grid.edgeFeatures.get(gridEdgeKey(row,col,row + 1,col)).find(feature => feature.kind === 'window');
    edge.opening = opening;
    if (opening === 'arrow-slit') delete edge.shuttered;
    else edge.shuttered = opening === 'noble';
  }
  grid.playerSpawns = [{row:8,col:6}];
  grid.enemySpawns = [{row:7,col:6}];
  return grid;
}

function stampTownBuilding(market, size, row, col, doorDirection=null, isWalkable=() => true, options={}) {
  if (!Number.isInteger(row) || !Number.isInteger(col) ||
      row < 1 || col < 1 || row >= size - 1 || col >= size - 1) return false;
  if (doorDirection === null) {
    var best = Infinity;
    MARKET_DIRECTIONS.forEach(function (offset, direction) {
      var rr = row + offset[0], cc = col + offset[1];
      if (!isWalkable(rr, cc) || (options.backDoor && !isWalkable(row - offset[0], col - offset[1]))) return;
      var distance = Math.min.apply(null, market.roads.map(function (road) {
        return Math.abs(road.row - rr) + Math.abs(road.col - cc);
      }));
      if (doorDirection === null || distance < best) { doorDirection = direction; best = distance; }
    });
  }
  var entrance = MARKET_DIRECTIONS[doorDirection];
  if (!entrance || !isWalkable(row, col) ||
      !isWalkable(row + entrance[0], col + entrance[1])) return false;
  if (options.backDoor && !isWalkable(row - entrance[0], col - entrance[1])) return false;
  function occupies(piece) { return piece.row === row && piece.col === col; }
  if ((market.floors || []).some(occupies) || market.roads.some(occupies) ||
      market.features.some(function (feature) {
        if (occupies(feature)) return true;
        var offset = MARKET_DIRECTIONS[feature.direction];
        return offset && feature.row + offset[0] === row && feature.col + offset[1] === col;
      })) return false;
  if (!market.floors) market.floors = [];
  market.floors.push({ row: row, col: col, typeId: 'cottage', material: 'brick', doorDirection: doorDirection });
  ['window', options.backDoor ? 'door' : 'wall', 'wall', 'door'].forEach(function (kind, index) {
    var direction = (doorDirection + index + 1) % 4;
    market.features.push({ id: 'brick-' + row + '-' + col + '-' + direction,
      row: row, col: col, direction: direction, kind: kind, material: 'brick',
      hp: kind === 'wall' ? 2 : 1,
      ...(options.closedDoors && kind === 'door' ? {closed:true} : {}),
      ...(options.closedDoors && kind === 'window' ? {shuttered:false} : {}) });
  });
  if (options.fence) {
    // Try the front yard, then either side yard. Keep road edges clear.
    var yard = [doorDirection, (doorDirection + 1) % 4, (doorDirection + 3) % 4]
      .map(function (direction) {
        var off = MARKET_DIRECTIONS[direction];
        return { row: row + off[0], col: col + off[1],
          direction: direction === doorDirection ? (direction + 1) % 4 : direction };
      }).find(function (candidate) {
        var side = MARKET_DIRECTIONS[candidate.direction];
        var nr = candidate.row + side[0], nc = candidate.col + side[1];
        if (!isWalkable(candidate.row, candidate.col) || !isWalkable(nr, nc)) return false;
        var key = gridEdgeKey(candidate.row, candidate.col, nr, nc);
        return !market.roads.some(function (road) {
          return (road.row === candidate.row && road.col === candidate.col) ||
            (road.row === nr && road.col === nc);
        }) && !market.features.some(function (feature) {
          var offset = MARKET_DIRECTIONS[feature.direction];
          return offset && gridEdgeKey(feature.row, feature.col, feature.row + offset[0],
            feature.col + offset[1]) === key;
        });
      });
    if (yard) market.features.push(Object.assign(yard, { id: 'fence-' + row + '-' + col,
      kind: 'fence', hp: 1 }));
  }
  return true;
}

// Offsets convert the side-by-side board layout to a shared stage position.
// Keep the old Hillside save layout valid by applying these when offsets are absent.
var HILLSIDE_AREA_OFFSETS = new Map([
  ['Cellar', [-4, 2, -1]],
  ['Upper floor', [-5, -2, 1]],
  ['Attic', [-3, -5, 2]],
  ['Cave', [0, 0, -1]]
]);

function createHillsideGrid(variant) {
  var grid = new Grid(12);
  var market = { roads: [], floors: [], features: [], loot: [], areas: [], links: [], losses: {} };
  market.variant = variant || 'default';
  var outdoor = [];
  for (var row = 1; row <= 6; row++) {
    for (var col = 1; col <= 6; col++) outdoor.push([row, col]);
  }
  [
    ['Hillside', outdoor, TERRAIN.GRASS],
    ['Cellar', [[1,8],[1,9],[2,8],[2,9],[2,10]], TERRAIN.STONE_FLOOR],
    ['Upper floor', [[4,8],[4,9],[4,10],[5,8],[5,9],[5,10]], TERRAIN.GRASS],
    ['Attic', [[7,8],[7,9],[8,9]], TERRAIN.GRASS],
    ['Cave', [[7,1],[8,1],[8,2],[8,3],[9,3],[9,4],[9,5],[10,4],[10,5]], TERRAIN.STONE_FLOOR]
  ].forEach(function ([name, cells, terrain]) {
    market.areas.push({ name: name, cells: cells,
      offset: (HILLSIDE_AREA_OFFSETS.get(name) || [0, 0, 0]).slice() });
    cells.forEach(function ([r, c]) {
      if (!grid.tiles[r]) grid.tiles[r] = [];
      grid.tiles[r][c] = new Tile(r, c, terrain);
    });
  });
  for (var r = 0; r < grid.size; r++) {
    if (!grid.tiles[r]) grid.tiles[r] = [];
    for (var c = 0; c < grid.size; c++) {
      if (!grid.tiles[r][c]) grid.tiles[r][c] = new Tile(r, c, TERRAIN.VOID);
    }
  }
  [[1,1],[2,6],[3,6]].forEach(function ([r, c]) { grid.tiles[r][c].terrain = TERRAIN.FOREST; });
  if (variant === 'prologue') {
    [[1,2],[2,1],[2,5],[3,1],[3,6],[4,1]].forEach(function ([r,c]) {
      grid.tiles[r][c].terrain = TERRAIN.FOREST;
    });
  }
  [[6,1],[6,3],[6,4],[6,5],[6,6]].forEach(function ([r, c]) {
    grid.tiles[r][c].terrain = TERRAIN.MOUNTAIN;
  });
  [1, 2, 3, 4, 5, 6].forEach(function (col) {
    grid.tiles[5][col].terrain = TERRAIN.COBBLESTONE_ROAD;
    market.roads.push({ row: 5, col: col, layout: 'straight', rotation: 1 });
  });

  function edge(row, col, direction, kind, details) {
    market.features.push(Object.assign({ id: 'hillside-' + row + '-' + col + '-' + direction,
      row: row, col: col, direction: direction, kind: kind, material: 'brick',
      hp: materialEdgeHp((details && details.material) || 'brick', kind) }, details));
  }
  function perimeter(cells, openings, material) {
    var footprint = new Set(cells.map(function (cell) { return cell.join(','); }));
    cells.forEach(function ([row, col]) {
      MARKET_DIRECTIONS.forEach(function ([dr, dc], direction) {
        if (footprint.has([row + dr, col + dc].join(','))) return;
        var kind = openings[[row, col, direction]] || 'wall';
        if (kind === 'mouth') return;
        edge(row, col, direction, kind, { material: material, fixed: material === 'rock' });
      });
    });
  }
  function timber(cells, furniture) {
    cells.forEach(function ([row, col]) {
      market.floors.push({ row: row, col: col, roof: false,
        furnished: furniture.some(function ([r, c]) { return r === row && c === col; }) });
    });
  }
  var ground = [[3,3],[3,4],[4,3],[4,4]];
  timber(ground, [[4,3]]);
  perimeter(ground, { '4,3,2': 'door', '3,4,0': 'door', '3,3,3': 'window', '4,4,1': 'window' }, 'brick');
  edge(4, 3, 1, 'door', { locked: true, lockDC: 12, marked: true, name: 'Pantry door' });
  edge(3, 4, 2, 'wall');

  var cellar = market.areas[1].cells;
  perimeter(cellar, {}, 'brick');
  var upstairs = market.areas[2].cells;
  timber(upstairs, [[5,10]]);
  perimeter(upstairs, { '4,10,0': 'window', '5,10,2': 'window' }, 'brick');
  edge(4, 9, 1, 'door');
  edge(5, 9, 1, 'wall');
  timber(market.areas[3].cells, []);
  perimeter(market.areas[3].cells, { '7,9,1': 'window' }, 'brick');
  perimeter(market.areas[4].cells, { '7,1,0': 'mouth' }, 'rock');
  edge(8, 3, 2, 'door', { locked: true, lockDC: 15, keyId: 'cave-gate',
    name: 'Cave gate', marked: true });

  market.links = [
    { name: 'Cellar stairs', kind: 'stairs', ends: [[4,4],[2,8]] },
    { name: 'Upper stairs', kind: 'stairs', ends: [[3,3],[5,8]] },
    { name: 'Attic ladder', kind: 'ladder', ends: [[4,10],[7,8]] },
    { name: 'Cave mouth', kind: 'mouth', ends: [[6,2],[7,1]] }
  ];
  market.loot = [
    { id: 'hillside-tools', row: 4, col: 3, item: 'lockpick-kit' },
    { id: 'hillside-key', row: 1, col: 9, item: 'key:cave-gate' },
    { id: 'hillside-potion', row: 8, col: 9, item: 'healing-potion' }
  ];
  grid.playerSpawns = [{ row: 5, col: 3 }];
  grid.enemySpawns = [{ row: 10, col: 5 }];
  attachMarketTerrain(grid, market);
  return grid;
}

function createPrologueRuinGrid() {
  var grid = createHillsideGrid('prologue');
  var niche = grid.market.features.find(feature => feature.name === 'Pantry door');
  niche.name = 'Stillbell niche';
  niche.hidden = true;
  grid.market.loot = [
    { id: 'ruin-tools', row: 4, col: 3, item: 'lockpick-kit' },
    { id: 'stillbell-niche', row: 4, col: 4, item: 'stillbell' }
  ];
  grid.enemySpawns = [{ row: 1, col: 4 }, { row: 2, col: 4 }];
  return grid;
}

function createAlderbrookGrid() {
  var grid = createSeededTown(86);
  var occupied = grid.playerSpawns.concat(grid.enemySpawns);
  var road = grid.market.roads.find(entry => !entry.bridge &&
    !occupied.some(spawn => spawn.row === entry.row && spawn.col === entry.col) &&
    grid.findPath(grid.playerSpawns[0].row, grid.playerSpawns[0].col, entry.row, entry.col));
  grid.market.civilians = [{ id: 'survivor-tomas', name: 'Tomas',
    row: road.row, col: road.col, refuge: [grid.playerSpawns[0].row, grid.playerSpawns[0].col], escort: true }];
  return grid;
}

function createRooftopGrid(includeGap = false) {
  var grid = new Grid(10);
  var ground = [], deck = [], farDeck = [];
  for (var row = 0; row < grid.size; row++) {
    grid.tiles[row] = [];
    for (var col = 0; col < grid.size; col++) {
      var onDeck = row >= 8 && col >= 3 && col <= 5;
      var onFarDeck = includeGap && row >= 8 && col >= 7;
      grid.tiles[row][col] = new Tile(row, col, onDeck || onFarDeck ? TERRAIN.STONE_FLOOR :
        row < 8 ? TERRAIN.GRASS : TERRAIN.VOID);
      if (onDeck) deck.push([row, col]);
      else if (onFarDeck) farDeck.push([row, col]);
      else if (row < 8) ground.push([row, col]);
    }
  }
  var market = { roads: [], floors: [], features: [], loot: [], losses: {},
    areas: [{ name: 'Street', cells: ground }, { name: 'Roof deck', cells: deck, offset: [0, -4, 1] }],
    links: [{ name: 'Street ladder', kind: 'ladder', ends: [[6,3],[9,3]] }] };
  for (var c = 0; c < grid.size; c++) {
    grid.getTile(6, c).terrain = TERRAIN.COBBLESTONE_ROAD;
    market.roads.push({ row: 6, col: c, layout: 'straight', rotation: 1 });
  }
  var house = stampTownHouse(market, grid.size, 5, 4, 2, function (r, c) {
    return grid.getTile(r, c).terrain.passable;
  });
  house.roofCells = deck;
  // The drill starts with a roof that is already close to its load limit.
  var supports = market.features.filter(function (feature) { return feature.buildingId === house.id; });
  house.roofLoad = supports.reduce(function (capacity, feature) {
    return capacity + feature.hp * (feature.kind === 'wall' ? 2 : 1);
  }, 0) - 1;
  if (includeGap) {
    market.areas.push({ name: 'East roof', cells: farDeck, offset: [0, -4, 1] });
    market.links.push({ name: 'East ladder', kind: 'ladder', ends: [[6,9],[9,9]] });
    stampTownHouse(market, grid.size, 5, 8, 2, function (r, c) {
      return grid.getTile(r, c).terrain.passable;
    }).roofCells = farDeck;
  }
  grid.playerSpawns = [includeGap ? { row: 9, col: 5 } : { row: 6, col: 3 }];
  grid.enemySpawns = [includeGap ? { row: 7, col: 7 } : { row: 7, col: 3 }];
  attachMarketTerrain(grid, market);
  return grid;
}

function createRoyalKeepGrid() {
  var grid = new Grid(15);
  var galleryLevel = BUILDING_TYPES.keep.levels[1];
  var gallery = [[14, 5], [14, 6]];
  var ground = [];
  var kit = { roads: [], floors: [], features: [], loot: [], losses: {},
    civilians: [
      { id: 'keep-gardener', name: 'Keep gardener', row: 8, col: 5, refuge: [12, 5] },
      { id: 'keep-cook', name: 'Keep cook', row: 9, col: 8, refuge: [11, 7], escort: true },
      { id: 'keep-attendant', name: 'Chapel attendant', row: 8, col: 9, refuge: [10, 9] },
    ],
    braziers: [[9, 7, 0.32], [4, 4, -0.28]],
    furnishings: [
      { asset: 'castle-fountain', row: 7, col: 4 },
      { asset: 'castle-fountain', row: 7, col: 9 },
      { asset: 'hall-tapestry', row: 3, col: 5, yMm: 17, heightMm: 27 },
      { asset: 'hall-tapestry', row: 3, col: 7, yMm: 17, heightMm: 27 },
      { asset: 'oak-sideboard', row: 3, col: 4, yMm: 12 },
      { asset: 'oak-sideboard', row: 3, col: 8, yMm: 12 },
      { asset: 'oak-chair', row: 4, col: 5, xMm: -13 },
      { asset: 'oak-chair', row: 4, col: 7, xMm: -13 },
    ],
    areas: [{ name: 'Keep grounds', cells: ground },
      { name: galleryLevel.rooms[0], cells: gallery, offset: [0, -11, 1], surfaceHeightMm: galleryLevel.heightMm }],
    links: [{ name: 'Gallery stair', kind: galleryLevel.access, ends: [[4, 5], [14, 5]] }] };
  for (var row = 0; row < grid.size; row++) {
    grid.tiles[row] = [];
    for (var col = 0; col < grid.size; col++) {
      var courtyard = row >= 3 && row <= 10 && col >= 3 && col <= 10;
      var forest = row < 2 && (col < 4 || col > 9) || col < 2 && row > 3 && row < 9;
      var lawn = row >= 5 && row <= 9 && (col === 3 || col === 10) ||
        (row === 6 || row === 8) && (col === 4 || col === 9);
      var onGround = row < 14 && col < 14;
      var onGallery = row === 14 && (col === 5 || col === 6);
      grid.tiles[row][col] = new Tile(row, col, !onGround && !onGallery ? TERRAIN.VOID :
        (courtyard && !lawn) || onGallery ? TERRAIN.STONE_FLOOR : forest ? TERRAIN.FOREST : TERRAIN.GRASS);
      if (onGround) ground.push([row, col]);
    }
  }
  var approach = [[9, 7], [9, 6], [10, 6], [11, 6], [12, 6], [13, 6]];
  approach.forEach(function ([row, col], index) {
    var connections = [approach[index - 1] || [8, 7], approach[index + 1] || [14, 6]];
    var ports = new Set(connections.map(([r, c]) =>
      MARKET_DIRECTIONS.findIndex(([dr, dc]) => row + dr === r && col + dc === c)));
    grid.getTile(row, col).terrain = TERRAIN.COBBLESTONE_ROAD;
    kit.roads.push({ row: row, col: col, ...marketRoadPiece(ports) });
  });
  var keep = stampTownHouse(kit, grid.size, 5, 6, 2, () => true, { royalKeep: true });
  // Separate service rooms from the hall and a chapel from the chamber.
  var rooms = [
    { name: 'Kitchen', cells: [[3, 4], [4, 4]], door: [4, 4, 1] },
    { name: 'Pantry', cells: [[5, 4]], door: [4, 4, 2] },
    { name: 'Chapel', cells: [[3, 7], [3, 8]], door: [4, 7, 0] },
  ];
  var floorByCell = new Map(kit.floors.map(floor => [[floor.row, floor.col].join(','), floor]));
  rooms.forEach(room => room.cells.forEach(cell => { floorByCell.get(cell.join(',')).room = room.name; }));
  rooms.forEach(room => {
    var doorKey = room.door.join(',');
    room.cells.forEach(([row, col]) => MARKET_DIRECTIONS.forEach(([dr, dc], direction) => {
      var adjacent = floorByCell.get([row + dr, col + dc].join(','));
      if (!adjacent || adjacent.room === room.name) return;
      var reverse = (direction + 2) % 4;
      var existing = kit.features.find(feature => feature.row === row && feature.col === col && feature.direction === direction ||
        feature.row === adjacent.row && feature.col === adjacent.col && feature.direction === reverse);
      var door = doorKey === [row, col, direction].join(',') || doorKey === [adjacent.row, adjacent.col, reverse].join(',');
      // A shared wall between service rooms can carry either room's door.
      if (existing && existing.partitionRoom) {
        if (door) Object.assign(existing, { kind: 'door', hp: 3 });
        return;
      }
      if (existing) {
        Object.assign(existing, { kind: door ? 'door' : 'wall', hp: door ? 3 : 4, partitionRoom: true });
      } else {
        kit.features.push({ id: 'keep-partition-' + row + '-' + col + '-' + direction, buildingId: keep.id,
          row, col, direction, kind: door ? 'door' : 'wall', hp: door ? 3 : 4,
          material: 'stone', style: 'castle', partitionRoom: true });
      }
    }));
  });
  kit.features.filter(feature => feature.buildingId === keep.id && feature.kind === 'window')
    .forEach(feature => { feature.opening = feature.col >= 7 ? 'noble' : 'arrow-slit'; });
  var screen = kit.features.find(function (feature) {
    return feature.buildingId === keep.id && feature.row === 5 && feature.col === 6 && feature.direction === 2;
  });
  Object.assign(screen, {
    name: 'Inner portcullis', gate: 'portcullis', locked: true, lockDC: 14, keyId: 'keep-screen', hp: 4
  });
  kit.loot.push({ id: 'keep-waiting-room-key', row: 7, col: 7, item: 'key:keep-screen' });
  kit.features.push({ id: 'keep-spine-well', row: 4, col: 6, kind: 'well',
    style: 'castle', material: 'stone', hp: 3, marked: true });

  // The outer arch turns into a waiting room before the visitor reaches the inner gate.
  var waitingRoom = [[8, 7], [7, 7], [7, 6], [6, 6]];
  var waitingSquares = new Set(waitingRoom.map(cell => cell.join(',')));
  for (var [r, c] of waitingRoom) {
    MARKET_DIRECTIONS.forEach(function ([dr, dc], direction) {
      if (waitingSquares.has([r + dr, c + dc].join(',')) || (r === 6 && direction === 0)) return;
      var entry = r === 8 && direction === 2;
      kit.features.push({ id: 'forebuilding-' + r + '-' + c + '-' + direction, row: r, col: c, direction: direction,
        kind: entry ? 'door' : 'wall', style: 'castle', material: 'stone', hp: entry ? 4 : 6, marked: true });
    });
  }

  function curtain(row, col, direction, gate = false) {
    var slit = !gate && ((direction % 2 ? row : col) % 3 === 1);
    kit.features.push({ id: 'curtain-' + row + '-' + col + '-' + direction, row, col, direction,
      kind: gate ? 'door' : slit ? 'window' : 'wall', style: 'castle', material: 'stone', hp: gate ? 4 : 6, marked: true,
      ...(slit ? { opening: 'arrow-slit' } : {}) });
  }
  for (var c = 3; c <= 10; c++) {
    curtain(2, c, 0);
    curtain(10, c, 2, c === 6 || c === 4);
  }
  for (var r = 2; r <= 10; r++) {
    curtain(r, 3, 3);
    curtain(r, 10, 1);
  }
  [[1, 2], [1, 11], [10, 2], [10, 11]].forEach(function ([row, col]) {
    grid.getTile(row, col).terrain = TERRAIN.RUINS;
    kit.features.push({ id: 'tower-' + row + '-' + col, row, col, kind: 'tower',
      style: 'castle', material: 'stone', hp: 8, fixed: true });
  });
  grid.playerSpawns = [{ row: 11, col: 6 }];
  grid.enemySpawns = [{ row: 4, col: 8 }];
  attachMarketTerrain(grid, kit);
  return grid;
}

function marketPassageAsset(link, end) {
  if (link.kind === 'mouth') return end === 0 ? 'cave-mouth' : 'stone-steps';
  return link.kind === 'ladder' ? 'attic-ladder' : 'stone-steps';
}

function marketItemAsset(item) {
  if (item === 'lockpick-kit') return 'lockpick-token';
  if (item && item.startsWith('key:')) return 'key-token';
  return 'potion-vial';
}

function attachMarketTerrain(grid, market) {
  if (!market) return;
  market.losses ||= {};
  grid.market = market;
  var collapsedDecks = new Set();
  (market.buildings || []).filter(function (house) { return house.roofCollapsed; })
    .forEach(function (house) {
      (house.roofCells || []).forEach(function ([row, col]) {
        var tile = grid.getTile(row, col);
        collapsedDecks.add(tile);
        if (tile && tile.terrain === TERRAIN.VOID) tile.terrain = TERRAIN.STONE_FLOOR;
      });
    });
  var areaNames = new Set();
  var legacyHillside = market.features.some(function (feature) {
    return feature.id === 'hillside-8-3-2' && feature.keyId === 'cave-gate';
  });
  (market.areas || []).forEach(function (area) {
    if (!area.name || areaNames.has(area.name)) throw new Error('Each area needs a unique name.');
    areaNames.add(area.name);
    var offset = area.offset;
    if (offset === undefined) offset = (legacyHillside && HILLSIDE_AREA_OFFSETS.get(area.name)) || [0, 0, 0];
    if (!Array.isArray(offset) || offset.length !== 3 ||
        !Array.from(offset).every(Number.isSafeInteger)) {
      throw new Error('Invalid coordinate offset for ' + area.name + '.');
    }
    var [dx, dy, z] = offset;
    var height = area.surfaceHeightMm;
    if (height !== undefined && (!Number.isSafeInteger(height) || height < 1 || z < 1)) {
      throw new Error('Invalid surface height for ' + area.name + '.');
    }
    area.cells.forEach(function ([row, col]) {
      var tile = Number.isSafeInteger(row) && Number.isSafeInteger(col) && grid.getTile(row, col);
      if (!tile || tile.terrain === TERRAIN.VOID) {
        throw new Error('Invalid area square for ' + area.name + '.');
      }
      if (tile.area) throw new Error('Area square (' + row + ', ' + col + ') is assigned twice.');
      tile.area = area.name;
      tile.x = col + dx;
      tile.y = row + dy;
      tile.z = z;
      tile.surfaceHeightMm = height;
    });
  });
  if (areaNames.size) {
    grid.positionTiles = new Map();
    grid.tiles.forEach(function (row) {
      row.forEach(function (tile) {
        if (tile.terrain === TERRAIN.VOID) return;
        var position = [tile.x, tile.y, tile.z];
        if (!position.every(Number.isSafeInteger)) throw new Error('Invalid stage position.');
        var key = position.join(',');
        if (grid.positionTiles.has(key)) throw new Error('Stage position (' + key + ') is assigned twice.');
        grid.positionTiles.set(key, tile);
      });
    });
  }
  (market.links || []).forEach(function (link) {
    var ends = link.ends.map(function ([row, col]) { return grid.getTile(row, col); });
    if (ends.some(function (tile) { return collapsedDecks.has(tile); })) return;
    if (ends.length !== 2 || ends.some(function (tile) {
      return !tile || !tile.area || !tile.terrain.passable || grid.passages.has(tile);
    }) ||
        ends[0].area === ends[1].area) throw new Error('Invalid passage for ' + link.name + '.');
    ends.forEach(function (tile, i) {
      var other = ends[1 - i];
      tile.passageName = link.name;
      if (!grid.passages.has(tile)) grid.passages.set(tile, []);
      grid.passages.get(tile).push(other);
    });
  });
  market.features.forEach(function (feature) {
    if (feature.maxHp === undefined) feature.maxHp = feature.hp;
    if (feature.direction === undefined) return;
    var offset = MARKET_DIRECTIONS[feature.direction];
    grid.addEdgeFeature(feature, feature.row + offset[0], feature.col + offset[1]);
  });
  (market.buildings || []).forEach(function (house) {
    (house.roofCells || []).forEach(function ([row, col]) {
      var tile = grid.getTile(row, col);
      if (!tile || tile.z !== 1 || tile.roofBuildingId ||
          (!house.roofCollapsed && !tile.terrain.passable) ||
          !grid.getTileAtPosition(tile.x, tile.y, 0)?.terrain.passable) {
        throw new Error('Invalid roof deck for ' + house.id + '.');
      }
      tile.roofBuildingId = house.id;
      if (house.roofCollapsed) tile.terrain = TERRAIN.VOID;
    });
  });
}

function marketImpactLocations(grid, target) {
  var origin = grid.getTile(target.gridRow, target.gridCol);
  return MARKET_DIRECTIONS.map(function (offset) {
    var tile = grid.getTile(target.gridRow + offset[0], target.gridCol + offset[1]);
    return tile && tile.terrain !== TERRAIN.VOID && tile.area === origin.area ? tile : null;
  });
}

function resolveMarketMiss(grid, target, direction) {
  var impact = marketImpactLocations(grid, target)[direction];
  if (!impact) return { impact: null, changes: [] };
  return describeImpact(grid, impact);
}

function describeImpact(grid, impact, force = 1) {
  var support = impact.roofBuildingId ? grid.getTileAtPosition(impact.x, impact.y, 0) : impact;
  var changes = grid.market.features.filter(function (feature) {
    if (!feature.hp || feature.fixed) return false;
    if (feature.row === support.row && feature.col === support.col) return true;
    if (feature.direction === undefined) return false;
    var offset = MARKET_DIRECTIONS[feature.direction];
    return feature.row + offset[0] === support.row && feature.col + offset[1] === support.col;
  }).map(function (feature) {
    return { id: feature.id, hp: Math.max(0, feature.hp - force) };
  });
  return { impact: { row: impact.row, col: impact.col }, changes: changes };
}

function fireballImpactForce(damage) {
  return Math.min(2, Math.max(1, Math.ceil(damage / 12)));
}

function removeMarketRoofDeck(grid, house) {
  return (house.roofCells || []).map(function ([row, col]) {
    var tile = grid.getTile(row, col);
    tile.terrain = TERRAIN.VOID;
    (grid.passages.get(tile) || []).forEach(function (linked) {
      grid.passages.delete(linked);
      delete linked.passageName;
    });
    grid.passages.delete(tile);
    delete tile.passageName;
    return tile;
  });
}

function fireCanBurn(grid, tile) {
  return tile && ([TERRAIN.GRASS, TERRAIN.FOREST].includes(tile.terrain) ||
    (grid.market?.floors || []).some(function (floor) {
      return floor.row === tile.row && floor.col === tile.col;
    }));
}

function iceRescueSquare(grid, tile) {
  var queue = [tile];
  var seen = new Set(queue);
  for (var i = 0; i < queue.length; i++) {
    for (var next of grid.neighbours(queue[i].row, queue[i].col)) {
      if (seen.has(next)) continue;
      seen.add(next);
      if (next.terrain.passable && next.terrain !== TERRAIN.ICE && !next.unit) return next;
      if ([TERRAIN.ICE, TERRAIN.WATER, TERRAIN.SHALLOW_WATER, TERRAIN.LAKE].includes(next.terrain)) queue.push(next);
    }
  }
  return null;
}

function freezeShallows(tile) {
  if (!tile || tile.terrain !== TERRAIN.SHALLOW_WATER || tile.unit) return false;
  tile.terrain = TERRAIN.ICE;
  tile.iceStrength = 2;
  tile.iceRounds = 3;
  return true;
}

function thawShallows(tile) {
  tile.terrain = TERRAIN.SHALLOW_WATER;
  delete tile.iceStrength;
  delete tile.iceRounds;
}

function applyMarketImpact(grid, outcome, side) {
  var points = 0;
  var affected = [];
  outcome.changes.forEach(function (change) {
    var feature = grid.market.features.find(function (entry) { return entry.id === change.id; });
    if (!feature || change.hp >= feature.hp) return;
    feature.hp = change.hp;
    affected.push(feature.id);
    if (feature.marked && feature.hp === 0) points++;
  });
  grid.market.losses[side] = (grid.market.losses[side] || 0) + points;
  var collapsed = [];
  [...(grid.market.floors || []), ...(grid.market.buildings || [])].forEach(function (floor) {
    if (floor.roof === false || floor.roofCollapsed) return;
    var supports = grid.market.features.filter(function (feature) {
      return (floor.id ? feature.buildingId === floor.id : feature.row === floor.row && feature.col === floor.col) &&
        ['wall', 'window', 'door'].includes(feature.kind);
    });
    if (!supports.some(function (feature) { return affected.includes(feature.id); })) return;
    var capacity = supports.reduce(function (sum, feature) {
      return sum + feature.hp * (feature.kind === 'wall' ? 2 : 1);
    }, 0);
    var designCapacity = supports.reduce(function (sum, feature) {
      return sum + (feature.maxHp ?? feature.hp) * (feature.kind === 'wall' ? 2 : 1);
    }, 0);
    var defaultLoad = Math.max(1, Math.ceil(designCapacity * (floor.id ? 0.68 : 0.5)));
    if (capacity >= (floor.roofLoad ?? defaultLoad)) return;
    floor.roofCollapsed = true;
    collapsed.push(floor);
    // The falling roof transfers its load into already damaged surviving supports.
    supports.forEach(function (feature) {
      if (!feature.hp || feature.fixed || feature.hp >= feature.maxHp) return;
      feature.hp--;
      if (!affected.includes(feature.id)) affected.push(feature.id);
      if (!feature.hp && feature.marked) { points++; grid.market.losses[side]++; }
    });
  });
  return { points: points, affected: affected, collapsed: collapsed };
}
