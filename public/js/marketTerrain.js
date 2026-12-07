// Shared coordinates for Market Road: zero-based rows and columns, north is row - 1.
var MARKET_DIRECTIONS = [[-1, 0], [0, 1], [1, 0], [0, -1]];
var MARKET_ROAD_PORTS = { straight: [0, 2], bend: [0, 1], tee: [0, 1, 3],
  cross: [0, 1, 2, 3], end: [0] };

function createBattlefield(stage, options) {
  stage = Math.max(1, Math.trunc(Number(stage)) || 1);
  if (stage === 1 && options.get('scenario') === 'market-road') return createMarketGrid();
  var requestedSeed = options.get('seed');
  var seed = requestedSeed && requestedSeed.trim() && Number(requestedSeed);
  return createSeededTown(Number.isSafeInteger(seed) && stage === 1 ? seed : 23 + stage);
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

function createSeededTown(seed, biome) {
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

  ['west', 'east'].forEach(function (bank) {
    var placed = 0;
    candidates[bank].sort(function (a, b) { return a.priority - b.priority; }).some(function (lot) {
      var [dr, dc] = MARKET_DIRECTIONS[lot.direction];
      var backTile = grid.getTile(lot.row - dr, lot.col - dc);
      var backDoor = backTile && buildable(backTile.row, backTile.col) && !roadCells.has(backTile) &&
        (placed === 0 || sample(0, 1) === 1);
      if (stampTownBuilding(market, size, lot.row, lot.col, lot.direction, buildable,
        { backDoor: backDoor, fence: placed % 2 === 0 })) {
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
  market.floors.push({ row: row, col: col, material: 'brick', doorDirection: doorDirection });
  ['window', options.backDoor ? 'door' : 'wall', 'wall', 'door'].forEach(function (kind, index) {
    var direction = (doorDirection + index + 1) % 4;
    market.features.push({ id: 'brick-' + row + '-' + col + '-' + direction,
      row: row, col: col, direction: direction, kind: kind, material: 'brick',
      hp: kind === 'wall' ? 2 : 1 });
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

function createHillsideGrid() {
  var grid = new Grid(12);
  var market = { roads: [], floors: [], features: [], loot: [], areas: [], links: [], losses: {} };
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
    market.areas.push({ name: name, cells: cells });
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
      hp: kind === 'wall' ? 2 : 1 }, details));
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
  grid.market = market;
  var areaNames = new Set();
  (market.areas || []).forEach(function (area) {
    if (!area.name || areaNames.has(area.name)) throw new Error('Each area needs a unique name.');
    areaNames.add(area.name);
    area.cells.forEach(function ([row, col]) {
      var tile = grid.getTile(row, col);
      if (!tile || tile.terrain === TERRAIN.VOID) {
        throw new Error('Invalid area square for ' + area.name + '.');
      }
      if (tile.area) throw new Error('Area square (' + row + ', ' + col + ') is assigned twice.');
      tile.area = area.name;
    });
  });
  (market.links || []).forEach(function (link) {
    var ends = link.ends.map(function ([row, col]) { return grid.getTile(row, col); });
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
  var changes = grid.market.features.filter(function (feature) {
    if (!feature.hp || feature.fixed) return false;
    if (feature.row === impact.row && feature.col === impact.col) return true;
    if (feature.direction === undefined) return false;
    var offset = MARKET_DIRECTIONS[feature.direction];
    return feature.row + offset[0] === impact.row && feature.col + offset[1] === impact.col;
  }).map(function (feature) {
    return { id: feature.id, hp: Math.max(0, feature.hp - force) };
  });
  return { impact: { row: impact.row, col: impact.col }, changes: changes };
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
  (grid.market.floors || []).forEach(function (floor) {
    if (floor.roof === false || floor.roofCollapsed) return;
    var supports = grid.market.features.filter(function (feature) {
      return feature.row === floor.row && feature.col === floor.col &&
        ['wall', 'window', 'door'].includes(feature.kind);
    });
    if (!supports.some(function (feature) { return affected.includes(feature.id); })) return;
    var capacity = supports.reduce(function (sum, feature) {
      return sum + feature.hp * (feature.kind === 'wall' ? 2 : 1);
    }, 0);
    var designCapacity = supports.reduce(function (sum, feature) {
      return sum + (feature.maxHp ?? feature.hp) * (feature.kind === 'wall' ? 2 : 1);
    }, 0);
    if (capacity >= (floor.roofLoad ?? Math.max(1, Math.ceil(designCapacity / 2)))) return;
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
