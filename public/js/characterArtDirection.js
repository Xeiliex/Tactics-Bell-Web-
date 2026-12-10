/* jshint esversion: 6 */
'use strict';

// Shared visual-direction contract for characters, portraits, and character UI.
// Keep renderer code and content definitions on this vocabulary so future
// costumes remain consistent with the hand-painted low-poly style guide.
var CHARACTER_ART_DIRECTION = {
  style: 'hand-painted-low-poly',
  textureResolution: 512,
  modelTriangles: { target: 1500, range: [1200, 1600] },
  palette: {
    navy: '#1d2d46',
    slate: '#3c4d68',
    steel: '#aeb4bb',
    leather: '#6d4b32',
    brown: '#493f39',
    blueCloth: '#3c5e86',
    teal: '#74a8a0',
    gold: '#d9ce83',
    burgundy: '#722b37',
    magic: '#5c82d6',
    fire: '#d67832'
  },
  surface: {
    leather: { r: 0.43, g: 0.29, b: 0.20, roughness: 0.72, metallic: 0.04 },
    cloth: { r: 0.24, g: 0.37, b: 0.53, roughness: 0.84, metallic: 0.00 },
    silver: { r: 0.68, g: 0.71, b: 0.73, roughness: 0.36, metallic: 0.62 },
    burgundy: { r: 0.45, g: 0.16, b: 0.20, roughness: 0.68, metallic: 0.04 },
    wood: { r: 0.42, g: 0.26, b: 0.14, roughness: 0.80, metallic: 0.00 }
  },
  classSilhouette: {
    warrior: { armor: 'silver', cloth: 'burgundy', weapon: 'sword' },
    knight: { armor: 'silver', cloth: 'burgundy', weapon: 'sword' },
    paladin: { armor: 'silver', cloth: 'gold', weapon: 'sword' },
    berserker: { armor: 'leather', cloth: 'burgundy', weapon: 'axe' },
    warlord: { armor: 'silver', cloth: 'burgundy', weapon: 'axe' },
    mage: { armor: 'cloth', cloth: 'blueCloth', weapon: 'staff' },
    sorcerer: { armor: 'cloth', cloth: 'burgundy', weapon: 'staff' },
    sage: { armor: 'cloth', cloth: 'gold', weapon: 'staff' },
    archmage: { armor: 'cloth', cloth: 'magic', weapon: 'staff' },
    healer: { armor: 'cloth', cloth: 'teal', weapon: 'staff' },
    cleric: { armor: 'cloth', cloth: 'gold', weapon: 'staff' },
    oracle: { armor: 'cloth', cloth: 'magic', weapon: 'staff' },
    archer: { armor: 'leather', cloth: 'blueCloth', weapon: 'bow' },
    ranger: { armor: 'leather', cloth: 'teal', weapon: 'bow' },
    rogue: { armor: 'leather', cloth: 'burgundy', weapon: 'bow' },
    exorcist: { armor: 'cloth', cloth: 'burgundy', weapon: 'wand' },
    inquisitor: { armor: 'cloth', cloth: 'burgundy', weapon: 'wand' }
  },
  namedCharacters: {
    alina: { hair: '#8f341e', outfit: '#555e8e', iris: '#4b6b3c', freckles: true },
    sareth: { hair: '#3a322b', outfit: '#59665e', iris: '#4f6b59', freckles: false },
    garren: { hair: '#b7b3a8', outfit: '#4b505c', iris: '#6e8091', freckles: false },
    vespera: { hair: '#151418', outfit: '#4a355c', iris: '#754d86', freckles: false }
  }
};

function getCharacterArtDirection(classId) {
  return CHARACTER_ART_DIRECTION.classSilhouette[classId] || {
    armor: 'cloth',
    cloth: 'blueCloth',
    weapon: 'sword'
  };
}
