import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const executable = process.env.OPENSCAD_EXE || (process.platform === 'win32'
  ? 'C:/Program Files/OpenSCAD/openscad.com' : 'openscad');
const printDir = resolve(root, process.argv[2] || 'exports/print');
const gameDir = resolve(root, process.argv[3] || '../public/models/market');
const parts = ['road-straight', 'road-bend', 'road-tee', 'road-cross', 'road-end',
  'wall-intact', 'wall-window', 'wall-door', 'wall-damaged', 'wall-post', 'rubble', 'window-frame',
  'market-stall', 'timber-floor', 'mini-base', 'town-roof',
  'brick-intact', 'brick-window', 'brick-door', 'brick-damaged', 'river-bridge', 'yard-fence',
  'oak-table', 'oak-bench', 'oak-chair', 'oak-sideboard', 'supply-chest', 'potion-vial', 'stone-steps', 'attic-ladder',
  'cave-mouth', 'rock-wall', 'lock-leaf', 'key-token', 'lockpick-token',
  'masonry-intact', 'masonry-window', 'masonry-door', 'masonry-damaged', 'house-roof',
  'castle-wall', 'castle-gate', 'castle-window', 'castle-tower', 'castle-banner', 'castle-well', 'castle-portcullis', 'castle-fountain', 'hall-tapestry',
  'keep-wall', 'keep-gate', 'keep-window', 'keep-noble-window', 'keep-roof', 'keep-roof-wide', 'keep-roof-left', 'keep-roof-right'];
const selectedParts = process.env.KIT_PART ? parts.filter(part => part === process.env.KIT_PART) : parts;
if (!selectedParts.length) throw new Error('Unknown KIT_PART: ' + process.env.KIT_PART);
const scratch = mkdtempSync(join(tmpdir(), 'terrain-kit-'));

function render(part, output, printOrientation) {
  const result = spawnSync(executable, ['--hardwarnings', '-D', 'part="' + part + '"',
    '-D', 'print_orientation=' + printOrientation, '-o', output, join(root, 'KitAssets.scad')],
  { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(part + ': ' + (result.error?.message || result.stderr || result.stdout));
  }
}

function offToObj(source, part) {
  const tokens = source.replace(/#[^\n]*/g, '').trim().split(/\s+/);
  if (tokens[0] !== 'OFF') throw new Error('Expected OFF geometry for ' + part);
  const vertices = Number(tokens[1]);
  const faces = Number(tokens[2]);
  if (!vertices || !faces) throw new Error('Empty mesh for ' + part);
  const lines = ['# 50 mm per tile; Y-up, ground pivot'];
  const heights = [];
  const baseFaces = [];
  const roadFaces = [];
  const waterFaces = [];
  const mortarFaces = [];
  const trimFaces = [];
  const wood = ['oak-table', 'oak-bench', 'oak-chair', 'oak-sideboard', 'supply-chest'].includes(part);
  const stone = part.startsWith('keep-') ||
    (part.startsWith('castle-') && !['castle-banner', 'castle-portcullis'].includes(part));
  const texturePitch = wood ? 10 : stone ? 64 : 0;
  // The wall core sits 1 mm behind the face of the stone courses.
  const mortarDepth = /^(castle|keep)-(wall|gate|window|noble-window)$/.test(part)
    ? (part.startsWith('keep-') ? 5.5 : 8) : 0;
  const uv = [];
  const coords = [];
  let index = 4;
  for (let v = 0; v < vertices; v++) {
    const [x, y, z] = tokens.slice(index, index + 3).map(Number);
    index += 3;
    heights.push(z);
    coords.push([x, z, -y]);
    lines.push('v ' + [x / 50, z / 50, -y / 50].join(' '));
  }
  for (let f = 0; f < faces; f++) {
    const count = Number(tokens[index++]);
    const corners = tokens.slice(index, index + count).map(value => Number(value) + 1);
    index += count;
    const paved = part.startsWith('road-') && corners.every(v => heights[v - 1] >= 5) &&
      corners.some(v => heights[v - 1] > 5);
    const water = part === 'river-bridge' && corners.every(v => heights[v - 1] <= 2.01);
    const depth = coords[corners[0] - 1][2];
    const mortar = mortarDepth && Math.abs(Math.abs(depth) - mortarDepth) < 0.001 &&
      corners.every(v => Math.abs(coords[v - 1][2] - depth) < 0.001);
    const trim = part === 'hall-tapestry' && corners.every(v => coords[v - 1][2] > 0.81);
    const outputFaces = trim ? trimFaces : paved ? roadFaces : water ? waterFaces : mortar ? mortarFaces : baseFaces;
    for (let i = 1; i < count - 1; i++) {
      const triangle = [corners[0], corners[i], corners[i + 1]];
      if (texturePitch) {
        const [a,b,c] = triangle.map(corner => coords[corner - 1]);
        const u = b.map((value, axis) => value - a[axis]);
        const v = c.map((value, axis) => value - a[axis]);
        const normal = u.map((_, axis) => Math.abs(
          u[(axis + 1) % 3] * v[(axis + 2) % 3] - u[(axis + 2) % 3] * v[(axis + 1) % 3]));
        const plane = [0,1,2].filter(axis => axis !== normal.indexOf(Math.max(...normal)));
        outputFaces.push('f ' + triangle.map(corner => {
          uv.push('vt ' + plane.map(axis => coords[corner - 1][axis] / texturePitch).join(' '));
          return corner + '/' + uv.length;
        }).join(' '));
      } else outputFaces.push('f ' + triangle.join(' '));
    }
  }
  lines.push(...uv, 'o ' + part, ...baseFaces);
  if (roadFaces.length) lines.push('o road-top', ...roadFaces);
  if (waterFaces.length) lines.push('o bridge-water', ...waterFaces);
  if (trimFaces.length) lines.push('o tapestry-trim', ...trimFaces);
  if (mortarFaces.length) lines.push('o stone-mortar', ...mortarFaces);
  return lines.join('\n') + '\n';
}

try {
  mkdirSync(printDir, { recursive: true });
  mkdirSync(gameDir, { recursive: true });
  for (const part of selectedParts) {
    render(part, join(printDir, part + '.stl'), true);
    const off = join(scratch, part + '.off');
    render(part, off, false);
    writeFileSync(join(gameDir, part + '.obj'), offToObj(readFileSync(off, 'utf8'), part));
  }
  console.log('Exported ' + selectedParts.length + ' STL/OBJ pairs.');
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
