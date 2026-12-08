// Convert an editor snapshot to a battle without mutating the editable scenario.
function buildEditorBattle(scenario) {
  if (!scenario || !Number.isInteger(scenario.width) || scenario.width < 2 ||
      scenario.width !== scenario.height || scenario.terrain.length !== scenario.height) {
    throw new Error('The battle needs a square terrain grid.');
  }
  var grid = new Grid(scenario.width);
  var terrainByName = new Map(Object.entries(TERRAIN).map(function (entry) {
    return [entry[0].toLowerCase(), entry[1]];
  }));
  grid.tiles = scenario.terrain.map(function (row, r) {
    if (row.length !== grid.size) throw new Error('The terrain grid has an incomplete row.');
    return row.map(function (type, c) {
      var terrain = terrainByName.get(type);
      if (!terrain) throw new Error('Unknown terrain: ' + type);
      return new Tile(r, c, terrain);
    });
  });
  if (scenario.market) attachMarketTerrain(grid, JSON.parse(JSON.stringify(scenario.market)));

  var party = [];
  var enemies = [];
  var speech = [];
  var playerIndex = scenario.units.findIndex(function (unit) { return unit.team === 1; });
  scenario.units.forEach(function (placement, index) {
    var row = placement.row ?? placement.gridRow, col = placement.col ?? placement.gridCol;
    var tile = Number.isInteger(row) && Number.isInteger(col) ? grid.getTile(row, col) : null;
    if (!tile || !tile.terrain.passable || tile.unit) {
      throw new Error('Invalid or occupied unit square (' + row + ', ' + col + ').');
    }
    if (![1, 2, 3].includes(placement.team)) {
      throw new Error('Choose a player, enemy, or AI ally team for each unit.');
    }
    if (!CLASSES[placement.classId] || !RACES[placement.race]) {
      throw new Error('A placed unit has an unknown class or race.');
    }
    var enemy = placement.team === 2;
    var unit = createPartyMember(Object.assign({}, placement, {
      name: placement.name || CLASSES[placement.classId].name,
      isPlayer: index === playerIndex,
      isAlly: !enemy && index !== playerIndex,
      isEnemy: enemy
    }));
    unit.gridRow = row;
    unit.gridCol = col;
    tile.unit = unit;
    if (typeof placement.openingSpeech === 'string' && placement.openingSpeech.trim()) {
      speech.push({ unit: unit, text: placement.openingSpeech.trim().slice(0, 160) });
    }
    if (unit.isPlayer) party.unshift(unit);
    else (enemy ? enemies : party).push(unit);
  });
  if (playerIndex < 0 || !enemies.length) throw new Error('Place at least one player and one enemy before testing.');
  return { grid: grid, party: party, enemies: enemies, speech: speech };
}

function createEditorTemplate(grid, name) {
  var units = [];
  [grid.playerSpawns[0], grid.enemySpawns[0]].forEach(function (tile, i) {
    units.push({ id: 'template-unit-' + i, row: tile.row, col: tile.col, team: i + 1,
      classId: i === 0 ? 'mage' : 'warrior', race: 'human', gender: 'male' });
  });
  return {
    name: name, width: grid.size, height: grid.size, units: units,
    terrain: grid.tiles.map(function (row) {
      return row.map(function (tile) {
        return Object.keys(TERRAIN).find(function (key) { return TERRAIN[key] === tile.terrain; }).toLowerCase();
      });
    }),
    market: grid.market,
    props: [], objectives: [], aiConfigs: {}, campaign: null
  };
}
