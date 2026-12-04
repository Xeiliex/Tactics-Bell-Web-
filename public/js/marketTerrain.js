// Shared coordinates for Market Road: zero-based rows and columns, north is row - 1.
var MARKET_DIRECTIONS = [[-1, 0], [0, 1], [1, 0], [0, -1]];

function createMarketGrid(seed) {
  var grid = new Grid(Number.isInteger(seed) ? 16 : 10);
  var roads = [];
  var generated = Number.isInteger(seed);
  var state = generated ? seed >>> 0 : 0;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  var crossing = generated && random() >= 0.5 ? 8 : 6;
  var westEnd = generated && random() >= 0.5 ? 1 : 2;
  var eastEnd = generated && random() >= 0.5 ? 9 : 8;
  var river = [12,12,13,13,14,14,13,13,13,12,12,13,13,13,14,14];
  var floors = [{ row: 4, col: 5 }, { row: 3, col: 2 }, { row: 7, col: 6 }];
  for (var row = 0; row < grid.size; row++) {
    grid.tiles[row] = [];
    for (var col = 0; col < grid.size; col++) {
      var avenue = generated && row === 12;
      var endWest = avenue ? 2 : westEnd;
      var endEast = avenue ? 14 : eastEnd;
      var junction = avenue || row === crossing;
      var road = col === 4 || (junction && col >= endWest && col <= endEast);
      var grove = !road && (col < 2 || col === 9) &&
        (generated ? random() < 0.62 : (row % 2 === 0 || col === 0));
      var riverCell = generated && (col === river[row] || (row > 0 && col === river[row - 1]));
      var water = !road && (riverCell || (row <= 2 && col >= 7 && col <= 9 && (row !== 2 || col !== 7)));
      var ridge = !road && Math.min(
        Math.hypot((row - 8.8) / 2.1, (col - 0.7) / 2.0),
        generated ? Math.hypot((row - 13.3) / 2.7, (col - 0.6) / 1.65) : Infinity
      ) + 0.10 * Math.sin(row * 2.3 + col * 1.7) < 1;
      grid.tiles[row][col] = new Tile(row, col, road ? TERRAIN.COBBLESTONE_ROAD :
        water ? TERRAIN.WATER : ridge ? TERRAIN.MOUNTAIN :
        grove ? TERRAIN.FOREST : (row >= 3 && row <= 5 && col >= 5 && col <= 7)
          ? TERRAIN.DIRT_PATH : TERRAIN.GRASS);
      if (road) roads.push({ row: row, col: col,
        bridge: riverCell,
        layout: junction && col === 4 ? 'cross' :
          junction && (col === endWest || col === endEast) ? 'end' : 'straight',
        rotation: col === 4 ? 0 : col === endWest ? 3 : 1 });
    }
  }
  grid.playerSpawns = [{ row: 2, col: 4 }, { row: 2, col: 3 }, { row: 2, col: 5 }];
  grid.enemySpawns = [{ row: 4, col: 4 }, { row: 5, col: 6 }, { row: 6, col: 6 }];
  var market = {
    losses: {},
    wind: { direction: generated ? Math.floor(random() * 4) : 1, strength: 0.65 },
    roads: roads,
    floors: floors,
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
  if (generated) {
    [[3,11],[5,11],[9,11],[11,7],[13,9],[14,12]].forEach(function (lot) {
      stampTownBuilding(market, grid.size, lot[0], lot[1], null, function (row, col) {
        var tile = grid.getTile(row, col);
        return tile && tile.terrain.passable;
      }, { backDoor: true, fence: true });
    });
    grid.enemySpawns = [{ row: 5, col: 4 }, { row: 6, col: 6 }, { row: 7, col: 5 }];
  }
  attachMarketTerrain(grid, market);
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

function attachMarketTerrain(grid, market) {
  if (!market) return;
  grid.market = market;
  market.features.forEach(function (feature) {
    if (feature.direction === undefined) return;
    var offset = MARKET_DIRECTIONS[feature.direction];
    grid.addEdgeFeature(feature, feature.row + offset[0], feature.col + offset[1]);
  });
}

function marketImpactLocations(grid, target) {
  return MARKET_DIRECTIONS.map(function (offset) {
    return grid.getTile(target.gridRow + offset[0], target.gridCol + offset[1]);
  });
}

function resolveMarketMiss(grid, target, direction) {
  var impact = marketImpactLocations(grid, target)[direction];
  if (!impact) return { impact: null, changes: [] };
  var changes = grid.market.features.filter(function (feature) {
    if (!feature.hp) return false;
    if (feature.row === impact.row && feature.col === impact.col) return true;
    if (feature.direction === undefined) return false;
    var offset = MARKET_DIRECTIONS[feature.direction];
    return feature.row + offset[0] === impact.row && feature.col + offset[1] === impact.col;
  }).map(function (feature) {
    return { id: feature.id, hp: feature.hp - 1 };
  });
  return { impact: { row: impact.row, col: impact.col }, changes: changes };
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
  return { points: points, affected: affected };
}
