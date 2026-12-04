import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

function cell(row, col) {
  if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0 ||
      row >= scenario.height || col >= scenario.width) throw new Error('Invalid placement square.');
  return [col * 50, row * -50];
}

function place(part, x, y, z = 0, rotation = 0) {
  parts.set(part, (parts.get(part) || 0) + 1);
  lines.push(`translate([${x},${y},${z}]) rotate([0,0,${rotation}]) kit_part("${part}");`);
}

for (const floor of kit.floors || []) {
  const [x, y] = cell(floor.row, floor.col);
  surfaces.set(`${x},${y}`, { part: 'timber-floor', rotation: 0 });
}
for (const road of kit.roads || []) {
  if (!layouts.includes(road.layout) || !Number.isInteger(road.rotation)) {
    throw new Error('Invalid road layout or rotation.');
  }
  const [x, y] = cell(road.row, road.col);
  surfaces.set(`${x},${y}`, {
    part: road.bridge ? 'river-bridge' : 'road-' + road.layout, rotation: road.rotation * 90
  });
}
const colors = { grass: 'DarkSeaGreen', forest: 'ForestGreen', water: 'SteelBlue',
  dirt_path: 'Tan', mountain: 'SlateGray', lava: 'IndianRed' };
for (let row = 0; row < scenario.height; row++) {
  for (let col = 0; col < scenario.width; col++) {
    const [x, y] = cell(row, col);
    const surface = surfaces.get(`${x},${y}`);
    const terrain = scenario.terrain[row][col];
    if (surface) {
      place(surface.part, x, y, 0, surface.rotation);
      if (surface.part === 'timber-floor') place('town-roof', x, y, 49);
    }
    else lines.push(`color("${colors[terrain] || 'DarkSeaGreen'}") translate([${x - 25},${y - 25},0]) cube([50,50,5]);`);
  }
}

for (const feature of kit.features || []) {
  const [x, y] = cell(feature.row, feature.col);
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
  for (const side of [-1, 1]) {
    const offset = side * 20.25;
    place('wall-post', cx + (dc ? 0 : offset), cy + (dc ? offset : 0),
      5, angle + (side === 1 ? 180 : 0));
  }
  const prefix = feature.material === 'brick' ? 'brick-' : 'wall-';
  const panel = prefix + (feature.kind === 'wall' ? (feature.hp === 1 ? 'damaged' : 'intact') : feature.kind);
  place(feature.hp ? panel : 'rubble', cx, cy, 5, angle);
  if (feature.hp && feature.kind === 'window') place('window-frame', cx, cy, 20.125, angle);
}

writeFileSync(output, lines.join('\n') + '\n');
console.log([...parts].map(([part, count]) => `${count} × ${part}`).join('\n'));
