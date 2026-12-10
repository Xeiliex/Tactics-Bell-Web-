const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const BABYLON = require('../public/vendor/babylon.js');

const source = ['terrainRelief', 'scene'].map(name =>
  fs.readFileSync(path.join(__dirname, '../public/js', name + '.js'), 'utf8')).join('\n');

test('terrain materials blend verges, textured ridges, and readable tree canopies', () => {
  const engine = new BABYLON.NullEngine();
  const scene = new BABYLON.Scene(engine);
  const stone = { diffuse: new BABYLON.Texture(null, scene), normal: new BABYLON.Texture(null, scene) };
  const roadTop = new BABYLON.StandardMaterial('road-top-test', scene);
  const vertexData = [];
  const applyToMesh = BABYLON.VertexData.prototype.applyToMesh;
  BABYLON.VertexData.prototype.applyToMesh = function (mesh, ...args) {
    vertexData.push({ mesh, uvs: Array.from(this.uvs || []) });
    return applyToMesh.call(this, mesh, ...args);
  };
  const context = vm.createContext({ BABYLON, scene, stone, roadTop, roadSurfaceMaterial: () => roadTop, stageFluid: () => false, vertexData, assert });
  try {
    vm.runInContext(source + `
      castleStoneMaterialTextures = () => stone;
      roomWoodTexture = () => null;

      const materials = new Map();
      const verge = marketModelMaterial(scene, materials, 'road-straight', 'road-verge');
      assert.equal(verge.diffuseColor.toHexString(), '#465239');
      assert.equal(marketModelMaterial(scene, materials, 'road-straight', 'road-verge'), verge);
      assert.equal(marketModelMaterial(scene, materials, 'road-straight', 'road-top'), roadTop);

      const base = new BABYLON.TransformNode('base', scene);
      addStageRelief(scene, base, 1, 'mountain', 2, 3, () => true);
      addStageRelief(scene, base, 1, 'mountain', 2, 4, () => true);
      const ridges = scene.meshes.filter(mesh => mesh.name === 'ridge-surface');
      assert.equal(ridges.length, 2);
      assert.equal(ridges[0].material, ridges[1].material);
      assert.equal(ridges[0].material.diffuseTexture, stone.diffuse);
      assert.equal(ridges[0].material.bumpTexture, stone.normal);
      const uv = ridges.map(mesh => vertexData.find(data => data.mesh === mesh).uvs);
      assert.equal(uv[0].length, 7 * 7 * 2);
      for (let z = 0; z < 7; z++) {
        assert.equal(uv[0][(z * 7 + 6) * 2], uv[1][z * 7 * 2]);
        assert.equal(uv[0][(z * 7 + 6) * 2 + 1], uv[1][z * 7 * 2 + 1]);
      }

      const tree = buildStageTrees(scene, new BABYLON.Vector3(0, 0, 0), 1);
      const canopy = tree.filter(mesh => mesh.name === 'tree-canopy');
      assert.equal(canopy.length, 5);
      const palette = new Set(canopy.map(mesh => mesh.material));
      assert.equal(palette.size, 3);
      for (const leaves of palette) {
        const {r, g, b} = leaves.emissiveColor;
        assert.deepEqual([r, g, b], [0.035, 0.065, 0.025]);
      }
      const nextTree = buildStageTrees(scene, new BABYLON.Vector3(1, 0, 0), 1);
      assert.ok(nextTree.filter(mesh => mesh.name === 'tree-canopy').every(mesh => palette.has(mesh.material)));
    `, context);
  } finally {
    BABYLON.VertexData.prototype.applyToMesh = applyToMesh;
    scene.dispose();
    engine.dispose();
  }
});
