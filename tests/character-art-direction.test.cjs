'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('character art direction provides shared palette and class silhouettes', () => {
  const file = path.join(__dirname, '..', 'public', 'js', 'characterArtDirection.js');
  const context = vm.createContext({ console, Date, Math });
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: 'characterArtDirection.js' });

  const direction = vm.runInContext('CHARACTER_ART_DIRECTION', context);
  assert.equal(direction.style, 'hand-painted-low-poly');
  assert.equal(direction.textureResolution, 512);
  assert.deepEqual(Array.from(direction.modelTriangles.range), [1200, 1600]);
  assert.ok(direction.palette.navy);
  const archer = vm.runInContext('getCharacterArtDirection("archer")', context);
  assert.equal(archer.armor, 'leather');
  assert.equal(archer.cloth, 'blueCloth');
  assert.equal(archer.weapon, 'bow');
  assert.equal(direction.namedCharacters.alina.freckles, true);
});
