import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import relief from '../public/js/terrainRelief.js';
import { ridgeTile } from './ridge-tile.mjs';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node export-board.mjs stage.json board.scad');
const scenario = JSON.parse(readFileSync(input, 'utf8'));
const kit = scenario.market;
if (!kit) throw new Error('Choose a scenario with town kit placements.');
const root = fileURLToPath(new URL('.', import.meta.url));
const include = relative(dirname(resolve(output)), resolve(root, 'KitAssets.scad')).replaceAll('\\', '/');
const directions = [[-1,0], [0,1], [1,0], [0,-1]];
const layouts = ['straight', 'bend', 'tee', 'cross', 'end'];
const parts = new Map();
const lines = ['// Assembled board from Stage Editor JSON. Print pieces separately.',
  'use <' + include + '>', ''];
const surfaces = new Map();
const roofDecks = new Map();
const raisedFloors = new Map();

function cell(row, col) {
  if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0 ||
      row >= scenario.height || col >= scenario.width) throw new Error('Invalid placement square.');
  return [col * 50, row * -50];
}

function place(part, x, y, z = 0, rotation = 0) {
  parts.set(part, (parts.get(part) || 0) + 1);
  lines.push(`translate([${x},${y},${z}]) rotate([0,0,${rotation}]) kit_part("${part}");`);
}

for (const area of kit.areas || []) {
  if (area.surfaceHeightMm === undefined) continue;
  const [dx, dy] = area.offset || [0, 0];
  if (!Number.isInteger(area.surfaceHeightMm) || area.surfaceHeightMm <= 0) {
    throw new Error('Invalid raised floor height.');
  }
  for (const [row, col] of area.cells) {
    cell(row, col);
    raisedFloors.set(`${row},${col}`, { position: cell(row + dy, col + dx), height: area.surfaceHeightMm });
  }
}

for (const house of kit.buildings || []) {
  for (const [row, col] of house.roofCells || []) {
    cell(row, col);
    const area = kit.areas?.find(entry => entry.cells.some(([r, c]) => r === row && c === col));
    if (area?.offset?.[2] !== 1) throw new Error('Roof deck needs a level-one area.');
    const [dx, dy] = area.offset;
    roofDecks.set(`${row},${col}`, { house, position: cell(row + dy, col + dx) });
  }
}

for (const floor of kit.floors || []) {
  const [x, y] = cell(floor.row, floor.col);
  surfaces.set(`${x},${y}`, { part: 'timber-floor', rotation: 0, floor });
}
for (const road of kit.roads || []) {
  if (!layouts.includes(road.layout) || !Number.isInteger(road.rotation)) {
    throw new Error('Invalid road layout or rotation.');
  }
  const [x, y] = cell(road.row, road.col);
  surfaces.set(`${x},${y}`, {
    part: road.bridge ? 'river-bridge' : 'road-' + road.layout, rotation: road.rotation * 90,
    street: road.bridge ? null : road.surface
  });
}
const colors = { grass: 'DarkSeaGreen', forest: 'ForestGreen', water: 'SteelBlue',
  shallow_water: 'CadetBlue', lake: 'MidnightBlue', ice: 'LightBlue', sand: 'BurlyWood',
  riverbank: 'DarkKhaki', dirt_path: 'Tan', mountain: 'SlateGray', lava: 'IndianRed', stone_floor: 'DimGray' };
const isRidge = (row, col) => scenario.terrain[row]?.[col] === 'mountain';
for (let row = 0; row < scenario.height; row++) {
  for (let col = 0; col < scenario.width; col++) {
    const [x, y] = cell(row, col);
    if (roofDecks.has(`${row},${col}`) || raisedFloors.has(`${row},${col}`)) continue;
    const surface = surfaces.get(`${x},${y}`);
    const terrain = scenario.terrain[row][col];
    if (terrain === 'void') continue;
    if (surface) {
      if (surface.street === 'gravel' || surface.street === 'cobblestone') {
        lines.push(`// Street surface at row ${row}, column ${col}: ${surface.street}`);
      }
      place(surface.part, x, y, 0, surface.rotation);
      if (surface.part === 'timber-floor') {
        if (surface.floor.roof !== false && !surface.floor.roofCollapsed) place('town-roof', x, y, 49);
        if (surface.floor.furnished !== false) {
          place('oak-table', x-13, y-13, 5);
          place('oak-bench', x+13, y-13, 5);
        }
      }
    }
    else if (terrain === 'mountain') lines.push(ridgeTile(row, col, x, y, isRidge, relief.ridgeHeight));
    else lines.push(`color("${colors[terrain] || 'DarkSeaGreen'}") translate([${x - 25},${y - 25},0]) cube([50,50,${['water','lake','shallow_water'].includes(terrain) ? 2 : 5}]);`);
  }
}

for (const furnishing of kit.furnishings || []) {
  const { asset, row, col, xMm = 0, yMm = 0, heightMm = 0 } = furnishing;
  if (!['castle-fountain', 'hall-tapestry', 'oak-chair', 'oak-sideboard'].includes(asset) ||
      ![xMm, yMm, heightMm].every(Number.isFinite)) throw new Error('Invalid furnishing placement.');
  const raised = raisedFloors.get(`${row},${col}`);
  const [x, y] = raised?.position ?? cell(row, col);
  place(asset, x + xMm, y + yMm, (raised ? raised.height + 5 : 5) + heightMm);
}

for (const house of kit.buildings || []) {
  if (!house.roofCollapsed && !house.roofCells) {
    // The center is between rows or columns, so cell() is for the doorway only.
    cell(house.entrance.row, house.entrance.col);
    const keep = house.style === 'royal-keep';
    const roofParts = keep ? (house.width === 5 ? ['keep-roof-left', 'keep-roof-right'] : ['keep-roof']) :
      ['house-roof'];
    for (const roof of roofParts) {
      place(roof, house.col * 50, house.row * -50, keep ? 133 : 45, (house.direction % 2) * 90);
    }
  }
}

for (const { house, position: [x, y] } of roofDecks.values()) {
  if (!house.roofCollapsed) place('timber-floor', x, y, 45);
}

for (const { position: [x, y], height } of raisedFloors.values()) {
  place('timber-floor', x, y, height);
}

for (const feature of kit.features || []) {
  const [x, y] = cell(feature.row, feature.col);
  if (feature.kind === 'well') {
    place(feature.hp ? 'castle-well' : 'rubble', x + 11, y, 5);
    continue;
  }
  if (feature.kind === 'tower' && feature.style === 'castle') {
    place(feature.hp ? 'castle-tower' : 'rubble', x, y, 5);
    if (feature.hp) place('castle-banner', x, y, 145, 36);
    continue;
  }
  if (feature.kind === 'stall') {
    place(feature.hp ? 'market-stall' : 'rubble', x, y, 5);
    continue;
  }
  const edge = directions[feature.direction];
  if (!edge || !['wall', 'window', 'door', 'fence'].includes(feature.kind)) throw new Error('Unknown edge feature.');
  const [dr, dc] = edge;
  const cx = x + dc * 25;
  const cy = y - dr * 25;
  const angle = dc ? 90 : 0;
  if (feature.kind === 'fence') {
    place(feature.hp ? 'yard-fence' : 'rubble', cx, cy, 5, angle);
    continue;
  }
  if (feature.material === 'rock') {
    place('rock-wall', cx, cy, 5, angle);
    continue;
  }
  if (feature.style === 'castle') {
    const prefix = feature.buildingId ? 'keep-' : 'castle-';
    const part = prefix + (feature.kind === 'door' ? 'gate' : feature.opening === 'noble' ? 'noble-window' : feature.kind);
    place(feature.hp ? part : 'rubble', cx, cy, 5, angle);
    if (feature.kind === 'door' && feature.hp && feature.locked) {
      place(feature.gate === 'portcullis' ? 'castle-portcullis' : 'lock-leaf', cx, cy, 5, angle);
    }
    continue;
  }
  for (const side of feature.material === 'masonry' ? [] : [-1, 1]) {
    const offset = side * 20.25;
    place('wall-post', cx + (dc ? 0 : offset), cy + (dc ? offset : 0),
      5, angle + (side === 1 ? 180 : 0));
  }
  const prefix = feature.material === 'masonry' ? 'masonry-' : feature.material === 'brick' ? 'brick-' : 'wall-';
  const panel = prefix + (feature.kind === 'wall' ? (feature.hp < (feature.maxHp ?? 2) ? 'damaged' : 'intact') : feature.kind);
  place(feature.hp ? panel : 'rubble', cx, cy, 5, angle);
  if (feature.hp && feature.kind === 'door' && feature.locked) place('lock-leaf', cx, cy, 5, angle);
  if (feature.hp && feature.kind === 'window' && feature.material !== 'masonry') place('window-frame', cx, cy, 20.125, angle);
}

for (const loot of kit.loot || []) {
  const [x, y] = cell(loot.row, loot.col);
  place('supply-chest', x+13, y+13, 5);
  const asset = loot.item === 'lockpick-kit' ? 'lockpick-token' :
    loot.item?.startsWith('key:') ? 'key-token' : 'potion-vial';
  if (!loot.taken) place(asset, x+13, y+13, 10.8);
}

for (const link of kit.links || []) {
  if (link.ends.some(([row, col]) => roofDecks.get(`${row},${col}`)?.house.roofCollapsed)) continue;
  lines.push('// ' + link.name.replace(/[\r\n]/g, ' '));
  link.ends.forEach(([row, col], end) => {
    const deck = roofDecks.get(`${row},${col}`);
    const floor = raisedFloors.get(`${row},${col}`);
    const [x, y] = deck?.position || floor?.position || cell(row, col);
    const asset = link.kind === 'mouth' && end === 0 ? 'cave-mouth' :
      link.kind === 'ladder' ? 'attic-ladder' : 'stone-steps';
    place(asset, x, y, deck ? 50 : (floor?.height || 0) + 5);
  });
}

writeFileSync(output, lines.join('\n') + '\n');
console.log([...parts].map(([part, count]) => `${count} × ${part}`).join('\n'));
