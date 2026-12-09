/* jshint esversion: 6 */
'use strict';

// ═══════════════════════════════════════
//  GRID & STAGE GENERATION
// ═══════════════════════════════════════

var GRID_SIZE = 10;

// ─── Perlin noise generator ───────────────────────────────────────────────────
// Classic 2D Perlin noise implementation for procedural terrain generation.
// Adapted from the public-domain Java implementation by Ken Perlin.

var PerlinNoise = (function () {
  var p = new Uint8Array(512);

  function _init() {
    var permutation = [];
    for (var i = 0; i < 256; i++) { permutation[i] = i; }
    // Shuffle permutation array
    for (var i = 255; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = permutation[i]; permutation[i] = permutation[j]; permutation[j] = tmp;
    }
    for (var i = 0; i < 256; i++) { p[i] = p[i + 256] = permutation[i]; }
  }

  function _fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  function _lerp(t, a, b) { return a + t * (b - a); }
  function _grad(hash, x, y) {
    var h = hash & 15;
    var u = h < 8 ? x : y;
    var v = h < 4 ? y : (h === 12 || h === 14 ? x : 0);
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }

  /** Generate a 2D Perlin noise value for coordinates (x, y). Returns [-1, 1]. */
  function noise(x, y) {
    var xi = Math.floor(x) & 255;
    var yi = Math.floor(y) & 255;
    var xf = x - Math.floor(x);
    var yf = y - Math.floor(y);

    var u = _fade(xf);
    var v = _fade(yf);

    var aa = p[p[xi] + yi];
    var ab = p[p[xi] + yi + 1];
    var ba = p[p[xi + 1] + yi];
    var bb = p[p[xi + 1] + yi + 1];

    var n1 = _grad(aa, xf, yf);
    var n2 = _grad(ba, xf - 1, yf);
    var n3 = _grad(ab, xf, yf - 1);
    var n4 = _grad(bb, xf - 1, yf - 1);

    var n_x1 = _lerp(u, n1, n2);
    var n_x2 = _lerp(u, n3, n4);
    return _lerp(v, n_x1, n_x2);
  }

  /** Octave-summed ("fractal") noise for more detail. Returns [-1, 1]. */
  function fractal(x, y, octaves, persistence) {
    var total = 0, frequency = 1, amplitude = 1, maxValue = 0;
    for (var i = 0; i < octaves; i++) {
      total += noise(x * frequency, y * frequency) * amplitude;
      maxValue += amplitude;
      amplitude *= persistence; frequency *= 2;
    }
    return total / maxValue;
  }

  _init();
  return { noise: noise, fractal: fractal, reseed: _init };
}());

/**
 * Represents a single tile on the battle grid.
 */
function Tile(row, col, terrain) {
  this.row     = row;
  this.col     = col;
  this.x       = col;
  this.y       = row;
  this.z       = 0;
  this.terrain = terrain;
  this.unit    = null;   // reference to occupying Unit
  this.mesh    = null;   // Babylon.js mesh
}

/**
 * Grid — holds all tile data and spawn positions.
 */
function Grid(size) {
  this.size   = size || GRID_SIZE;
  this.tiles  = [];          // 2-D array [row][col]
  this.playerSpawns = [];    // [{row,col}, ...]
  this.enemySpawns  = [];
  this.edgeFeatures = new Map();
  this.passages = new Map();
}

function blocksGridEdge(feature) {
  return feature.hp > 0 && (feature.kind !== 'door' || feature.locked || feature.closed === true);
}

function gridEdgeKey(row, col, otherRow, otherCol) {
  if (row > otherRow || (row === otherRow && col > otherCol)) {
    return gridEdgeKey(otherRow, otherCol, row, col);
  }
  return row + ',' + col + ':' + otherRow + ',' + otherCol;
}

Grid.prototype.addEdgeFeature = function (feature, otherRow, otherCol) {
  var key = gridEdgeKey(feature.row, feature.col, otherRow, otherCol);
  if (!this.edgeFeatures.has(key)) this.edgeFeatures.set(key, []);
  this.edgeFeatures.get(key).push(feature);
};

Grid.prototype.specialTraversal = function (row, col, endRow, endCol, range) {
  var tile = this.getTile(endRow, endCol);
  var start = this.getTile(row, col);
  if (!tile || !tile.terrain.passable || tile.unit || range < 2) return null;
  if (!start?.terrain.passable) return null;
  if (start.roofBuildingId && tile.roofBuildingId && start.z === tile.z) {
    var dx = tile.x - start.x, dy = tile.y - start.y;
    if ((!dx || !dy) && Math.abs(dx) + Math.abs(dy) === 2 &&
        !this.getTileAtPosition(start.x + dx / 2, start.y + dy / 2, start.z)) return 'jump';
  }
  if (tile.area !== start.area) return null;
  var dr = endRow - row, dc = endCol - col;
  if (dr && dc) return null;
  var distance = Math.abs(dr) + Math.abs(dc);
  var firstRow = row + Math.sign(dr), firstCol = col + Math.sign(dc);
  var first = this.edgeFeatures.get(gridEdgeKey(row, col, firstRow, firstCol)) || [];
  var barriers = first.filter(blocksGridEdge);
  if (distance === 1 && barriers.length && barriers.every(function (feature) { return feature.kind === 'fence'; })) {
    return 'vault';
  }
  if (distance === 2 && !barriers.length && [TERRAIN.WATER, TERRAIN.SHALLOW_WATER]
    .includes(this.getTile(firstRow, firstCol).terrain)) {
    var second = this.edgeFeatures.get(gridEdgeKey(firstRow, firstCol, endRow, endCol)) || [];
    if (!second.some(blocksGridEdge)) return 'ford';
  }
  return null;
};

Grid.prototype.getTile = function (row, col) {
  if (row < 0 || row >= this.size || col < 0 || col >= this.size) return null;
  return this.tiles[row][col];
};

// Stage coordinates can stack while the legacy board displays each floor separately.
Grid.prototype.getTileAtPosition = function (x, y, z) {
  if (![x, y, z].every(Number.isSafeInteger)) return null;
  var tile = this.positionTiles ? this.positionTiles.get([x, y, z].join(',')) :
    z === 0 ? this.getTile(y, x) : null;
  return tile && tile.terrain !== TERRAIN.VOID ? tile : null;
};

Grid.prototype.targetDistance = function (origin, destination) {
  if (!origin || !destination) return Infinity;
  if (origin.roofBuildingId || destination.roofBuildingId) {
    return Math.abs(origin.x - destination.x) + Math.abs(origin.y - destination.y) +
      Math.abs(origin.z - destination.z);
  }
  return Math.abs(origin.row - destination.row) + Math.abs(origin.col - destination.col);
};

Grid.prototype.isPassable = function (row, col) {
  var t = this.getTile(row, col);
  return t !== null && t.terrain.passable && t.unit === null;
};

Grid.prototype.isPassableIgnoreUnits = function (row, col) {
  var t = this.getTile(row, col);
  return t !== null && t.terrain.passable;
};

// Cardinal neighbours within the same area.
Grid.prototype.neighbours = function (row, col) {
  var dirs = [[-1,0],[1,0],[0,-1],[0,1]];
  var result = [];
  var origin = this.getTile(row, col);
  if (!origin) return result;
  for (var i = 0; i < dirs.length; i++) {
    var t = this.getTile(row + dirs[i][0], col + dirs[i][1]);
    if (!t || t.area !== origin.area) continue;
    var features = this.edgeFeatures.get(gridEdgeKey(row, col, t.row, t.col));
    if (!features || !features.some(feature => blocksGridEdge(feature) &&
        !(feature.egressOnly && row === feature.row && col === feature.col))) result.push(t);
  }
  return result;
};

// Trace from cell center to cell center. At a corner, inspect both sides of
// both crossings so a shot cannot slip through the vertex of a standing wall.
Grid.prototype.shotProfile = function (row, col, endRow, endCol, ranged) {
  var origin = this.getTile(row, col), destination = this.getTile(endRow, endCol);
  var blocked = { visible: false, cover: 0 };
  if (!origin || !destination || [origin, destination].some(function (tile) {
    return tile.terrain === TERRAIN.VOID;
  })) return blocked;
  var fromRoof = !!origin.roofBuildingId, toRoof = !!destination.roofBuildingId;
  var crossDeck = fromRoof && toRoof && origin.area !== destination.area;
  var elevated = fromRoof !== toRoof || crossDeck;
  if (elevated) {
    var lower = crossDeck ? this.getTileAtPosition(origin.x, origin.y, 0) : fromRoof ? destination : origin;
    if (!ranged || lower?.z !== 0 ||
        (!crossDeck && this.getTileAtPosition(lower.x, lower.y, 1)?.roofBuildingId)) return blocked;
    row = origin.y; col = origin.x;
    endRow = destination.y; endCol = destination.x;
  } else if (origin.area !== destination.area) return blocked;
  var cover = 0;
  var visible = true;
  var rowDistance = Math.abs(endRow - row);
  var colDistance = Math.abs(endCol - col);
  var rowStep = Math.sign(endRow - row);
  var colStep = Math.sign(endCol - col);
  var rows = 0;
  var cols = 0;
  var self = this;

  function check(r, c, nextR, nextC, progress) {
    var from = elevated ? self.getTileAtPosition(c, r, 0) : self.getTile(r, c);
    var tile = elevated ? self.getTileAtPosition(nextC, nextR, 0) : self.getTile(nextR, nextC);
    if (!from || !tile || tile.area !== (elevated ? lower.area : origin.area)) { visible = false; return; }
    // One rooftop level is the 40 mm masonry wall height in the kit.
    var height = elevated ? 40 * (origin.z + 0.6 + (destination.z - origin.z) * progress) : 24;
    var features = self.edgeFeatures.get(gridEdgeKey(from.row, from.col, tile.row, tile.col)) || [];
    features.forEach(function (feature) {
      if (feature.style === 'castle' && feature.hp > 0) {
        var keep = !!feature.buildingId;
        if (height >= (keep ? 128 : 120)) return;
        if (feature.kind === 'window' && feature.shuttered) { visible = false; return; }
        if (feature.kind === 'door' && !blocksGridEdge(feature) && height <= (keep ? 45 : 69)) return;
        if (feature.kind === 'window' && ranged && height >= 22 && height <= 46) {
          cover = Math.max(cover, feature.opening === 'arrow-slit' ? 4 : 2);
        } else if (feature.opening === 'noble' && ranged && height >= 75 && height <= 102) {
          cover = Math.max(cover, 2);
        }
        else visible = false;
        return;
      }
      if (elevated && height >= 40) return;
      if (!blocksGridEdge(feature)) return;
      if (feature.kind === 'window' && ranged && !feature.shuttered) {
        cover = Math.max(cover, feature.opening === 'arrow-slit' ? 4 : 2);
      } else if (feature.kind === 'fence' && ranged) cover = Math.max(cover,2);
      else visible = false;
    });
  }

  while (visible && (row !== endRow || col !== endCol)) {
    var nextRow = rows < rowDistance ? (2 * rows + 1) * colDistance : Infinity;
    var nextCol = cols < colDistance ? (2 * cols + 1) * rowDistance : Infinity;
    var progress = nextRow <= nextCol ? (rows + 0.5) / rowDistance : (cols + 0.5) / colDistance;
    if (nextRow === nextCol) {
      check(row, col, row + rowStep, col, progress);
      check(row, col, row, col + colStep, progress);
      check(row + rowStep, col, row + rowStep, col + colStep, progress);
      check(row, col + colStep, row + rowStep, col + colStep, progress);
    } else if (nextRow < nextCol) {
      check(row, col, row + rowStep, col, progress);
    } else {
      check(row, col, row, col + colStep, progress);
    }
    if (nextRow <= nextCol) { row += rowStep; rows++; }
    if (nextCol <= nextRow) { col += colStep; cols++; }
  }
  if (ranged && this.market && this.market.features.some(function (feature) {
    return (feature.kind === 'stall' || feature.kind === 'well') && feature.hp > 0 &&
      feature.row === destination.row && feature.col === destination.col;
  })) cover = 2;
  return { visible: visible, cover: cover };
};

// Both move previews and committed paths traverse the same passable edges.
Grid.prototype._walk = function (startRow, startCol, range, destination, canEnter) {
  var start = this.getTile(startRow, startCol);
  if (!start) return [];
  var visited = new Set([start]);
  var queue = [{ tile: start, previous: null, steps: 0 }];
  for (var cursor = 0; cursor < queue.length; cursor++) {
    var cur = queue[cursor];
    if (cur.tile === destination) return queue;
    if (cur.steps >= range) continue;
    var nbrs = this.neighbours(cur.tile.row, cur.tile.col);
    var linked = (this.passages.get(cur.tile) || []).filter(function (tile) {
      return !tile.unit;
    });
    nbrs = nbrs.concat(linked);
    for (var i = 0; i < nbrs.length; i++) {
      var tile = nbrs[i];
      if (visited.has(tile) || !tile.terrain.passable || (canEnter && !canEnter(tile))) continue;
      visited.add(tile);
      queue.push({ tile: tile, previous: cur, steps: cur.steps + 1 });
    }
  }
  return queue;
};

Grid.prototype.reachableTiles = function (startRow, startCol, range) {
  return this._walk(startRow, startCol, range).slice(1).map(function (step) { return step.tile; });
};

Grid.prototype.findPath = function (startRow, startCol, endRow, endCol, range, canEnter) {
  var destination = this.getTile(endRow, endCol);
  if (!destination) return null;
  var steps = this._walk(startRow, startCol, range === undefined ? Infinity : range, destination, canEnter);
  var step = steps.find(function (entry) { return entry.tile === destination; });
  if (!step) return null;
  var path = [];
  while (step.previous) {
    path.push(step.tile);
    step = step.previous;
  }
  return path.reverse();
};

// Tiles within attackRange (Manhattan distance, no terrain restriction)
Grid.prototype.tilesInRange = function (row, col, range) {
  var result = [];
  var origin = this.getTile(row, col);
  for (var r = 0; r < this.size; r++) {
    for (var c = 0; c < this.size; c++) {
      var dist = this.targetDistance(origin, this.tiles[r][c]);
      if (dist >= 1 && dist <= range) result.push(this.tiles[r][c]);
    }
  }
  return result;
};

// ─── PROCEDURAL STAGE GENERATION ────────────────────────────────────────────

/**
 * Return the grid size appropriate for the given stage number.
 * Stages 1–4: 10×10 (default)
 * Stages 5–8: 12×12
 * Stages 9+:  14×14
 * @param {number} stage
 * @returns {number}
 */
function gridSizeForStage(stage) {
  if (stage >= 9) return 14;
  if (stage >= 5) return 12;
  return 10;
}

/**
 * Generate a random battle stage from a randomly chosen known-good map config.
 * @param {number} stage  – stage number (used to filter eligible configs)
 * @returns {Grid}
 */
function generateStage(stage) {
  var size = gridSizeForStage(stage);
  var grid = new Grid(size);

  // 1. Pick a map config appropriate for this stage and grid size
  var config = selectMapConfig(stage, size);

  // 2. Generate terrain using Perlin noise
  PerlinNoise.reseed();
  var elevNoiseScale   = 6.5 / size;
  var featureNoiseScale = 9.0 / size;

  grid.tiles = [];
  for (var r = 0; r < size; r++) {
    grid.tiles[r] = [];
    for (var c = 0; c < size; c++) {
      var elev    = PerlinNoise.fractal(c * elevNoiseScale,    r * elevNoiseScale,    4, 0.5);
      var feature = PerlinNoise.fractal(c * featureNoiseScale, r * featureNoiseScale, 5, 0.6);

      var terrain = TERRAIN.GRASS;
      if (elev < -0.45) {
        terrain = TERRAIN.WATER;
      } else if (elev > 0.6) {
        terrain = TERRAIN.MOUNTAIN;
      } else if (elev > 0.5) {
        terrain = TERRAIN.BROKEN_ROAD;
      } else {
        // Grasslands: add features based on the second noise map
        if (feature > 0.55) {
          terrain = TERRAIN.FOREST;
        } else if (feature < -0.6) {
          // Place ruins in "drier" areas
          var isWall = PerlinNoise.noise(c * 2, r * 2) > 0.3;
          terrain = isWall ? TERRAIN.RUINS : TERRAIN.BROKEN_ROAD;
        } else if (Math.abs(feature) > 0.5 && elev > 0.3) {
          terrain = TERRAIN.CRYSTAL;
        }
      }

      grid.tiles[r][c] = new Tile(r, c, terrain);
    }
  }

/** Cellular-automata-style blob painter */
function paintCluster(grid, seedRow, seedCol, terrain, spreadChance) {
  var stack = [{ row: seedRow, col: seedCol, chance: spreadChance }];
  var visited = {};
  visited[seedRow + ',' + seedCol] = true;

  while (stack.length) {
    var cur = stack.pop();
    var tile = grid.tiles[cur.row][cur.col];

    // For mountains, leave some BROKEN_ROAD at the edges for a more rugged feel.
    if (terrain === TERRAIN.MOUNTAIN && Math.random() > 0.75) {
      tile.terrain = TERRAIN.BROKEN_ROAD;
    } else {
      tile.terrain = terrain;
    }

    var nbrs = grid.neighbours(cur.row, cur.col);
    for (var i = 0; i < nbrs.length; i++) {
      var key = nbrs[i].row + ',' + nbrs[i].col;
      // For forests, make them denser in the middle by reducing spread chance.
      var nextChance = (terrain === TERRAIN.FOREST) ? cur.chance * 0.85 : cur.chance;
      if (!visited[key] && Math.random() < nextChance) {
        visited[key] = true;
        stack.push({ row: nbrs[i].row, col: nbrs[i].col, chance: nextChance });
      }
    }
  }
}

/** Paints a rectangular building ruin with walls and a floor. */
function paintBuilding(grid, r, c, width, height) {
  for (var i = 0; i < width; i++) {
    for (var j = 0; j < height; j++) {
      var tile = grid.getTile(r + j, c + i);
      if (tile) {
        var isWall = (i === 0 || j === 0 || i === width - 1 || j === height - 1);
        tile.terrain = isWall ? TERRAIN.RUINS : TERRAIN.BROKEN_ROAD;
      }
    }
  }
}

  // 3. Add road tiles connecting the spawn zones
  var p0 = config.playerSpawns[0];
  var e0 = config.enemySpawns[0];
  addRoad(grid, p0.row, p0.col, e0.row, e0.col);

  // 4. Clear spawn zones so they are always accessible (must run after addRoad)
  clearSpawnArea(grid, config.playerSpawns);
  clearSpawnArea(grid, config.enemySpawns);

  // 5. Assign spawn positions from the config
  grid.playerSpawns = config.playerSpawns;
  grid.enemySpawns  = config.enemySpawns;

  return grid;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Return a random map config eligible for the given stage and grid size.
 * Falls back to all configs of the requested size if none match by stage.
 */
function selectMapConfig(stage, size) {
  var eligible = MAP_CONFIGS.filter(function (c) {
    return c.size === size && c.minStage <= stage;
  });
  if (!eligible.length) {
    eligible = MAP_CONFIGS.filter(function (c) { return c.size === size; });
  }
  if (!eligible.length) eligible = MAP_CONFIGS;
  return eligible[Math.floor(Math.random() * eligible.length)];
}

/**
 * Clear the tile at each spawn point and its cardinal neighbours to grass,
 * ensuring units can always be placed and can move on the first turn.
 * getTile() returns null for out-of-bounds coords, so the null guard on `t`
 * is intentional; grid.neighbours() already filters invalid tiles internally.
 */
function clearSpawnArea(grid, spawns) {
  spawns.forEach(function (sp) {
    var t = grid.getTile(sp.row, sp.col);
    if (t) t.terrain = TERRAIN.GRASS;
    grid.neighbours(sp.row, sp.col).forEach(function (n) { n.terrain = TERRAIN.GRASS; });
  });
}

/** Adds a loose road path connecting two points, with ~25% of tiles as broken road */
function addRoad(grid, r1, c1, r2, c2) {
  var r = r1, c = c1;
  var size = grid.size;
  var roadType = (Math.random() < 0.5) ? TERRAIN.COBBLESTONE_ROAD : TERRAIN.DIRT_PATH;

  while (r !== r2 || c !== c2) {
    if (grid.getTile(r, c)) {
      var t = grid.tiles[r][c];
      if (t.terrain === TERRAIN.GRASS || t.terrain === TERRAIN.CRYSTAL) {
        t.terrain = (Math.random() < 0.25) ? TERRAIN.BROKEN_ROAD : roadType;
      }
    }
    // Randomly step toward target
    if (r !== r2 && (c === c2 || Math.random() > 0.5)) {
      r += (r2 > r) ? 1 : -1;
    } else if (c !== c2) {
      c += (c2 > c) ? 1 : -1;
    }
    // safety clamp
    r = Math.max(0, Math.min(size - 1, r));
    c = Math.max(0, Math.min(size - 1, c));
  }
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
