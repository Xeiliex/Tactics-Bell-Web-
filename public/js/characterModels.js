// ═══════════════════════════════════════════════════════════════════════════════
// CHARACTER MODEL COMPOSER
// ═══════════════════════════════════════════════════════════════════════════════
// Loads, composes, and customizes character models from modular parts.
// Supports outfit variations (Peasant/Ranger), hairstyles, skin tones, and colors.

// ─── Outfit Registry ───────────────────────────────────────────────────────────
// Maps outfit IDs to model files and color slots. Each outfit can have a base body
// and optional accessories/pauldrons.

var CHARACTER_OUTFIT_REGISTRY = {
  peasant: {
    name: 'Peasant',
    description: 'Simple civilian clothing',
    baseModel: function(gender) {
      return gender === 'female' ? 'Female_Peasant.gltf' : 'Male_Peasant.gltf';
    },
    colorSlots: {
      skinTone: { default: { r: 0.95, g: 0.82, b: 0.69 } },  // Light flesh tone
      outfitColor: { default: { r: 0.4, g: 0.3, b: 0.2 } }    // Brown cloth
    },
    accessories: []
  },
  ranger: {
    name: 'Ranger',
    description: 'Leather armor with pauldrons',
    baseModel: function(gender) {
      return gender === 'female' ? 'Female_Ranger.gltf' : 'Male_Ranger.gltf';
    },
    colorSlots: {
      skinTone: { default: { r: 0.95, g: 0.82, b: 0.69 } },
      outfitColor: { default: { r: 0.6, g: 0.5, b: 0.35 } },  // Leather tan
      armorColor: { default: { r: 0.3, g: 0.3, b: 0.3 } }     // Dark metal
    },
    accessories: ['pauldrons']  // Additional armor pieces
  }
};

// ─── Hairstyle Registry ────────────────────────────────────────────────────────
// Maps hairstyle IDs to model files. Includes both male and female variants where
// they differ.

var CHARACTER_HAIRSTYLE_REGISTRY = {
  none: {
    model: null,
    female: null,
    male: null,
    attachToHeadBone: false
  },
  long: {
    model: 'Hair_Long.gltf',
    attachToHeadBone: true,  // Pre-rigged to head bone
    colorSlot: 'hairColor'
  },
  buns: {
    model: 'Hair_Buns.gltf',
    attachToHeadBone: true,
    colorSlot: 'hairColor'
  },
  parted: {
    model: 'Hair_SimpleParted.gltf',
    attachToHeadBone: true,
    colorSlot: 'hairColor'
  },
  buzzed: {
    model: 'Hair_Buzzed.gltf',
    attachToHeadBone: true,
    colorSlot: 'hairColor'
  },
  beard: {
    model: 'Hair_Beard.gltf',
    maleOnly: true,
    attachToHeadBone: true,
    colorSlot: 'hairColor'
  }
};

// ─── Weapon Model Registry ────────────────────────────────────────────────────
// Maps class IDs to weapon types. Since we don't have weapon models in assets yet,
// we'll use procedural shapes with weapon-appropriate colors.

var CHARACTER_WEAPON_REGISTRY = {
  warrior: { type: 'sword', color: { r: 0.8, g: 0.8, b: 0.7 }, scale: 1.0 },
  knight: { type: 'sword', color: { r: 0.7, g: 0.7, b: 0.6 }, scale: 1.1 },
  paladin: { type: 'sword', color: { r: 1, g: 0.9, b: 0.2 }, scale: 1.0 },
  berserker: { type: 'axe', color: { r: 0.9, g: 0.7, b: 0.2 }, scale: 1.2 },
  warlord: { type: 'axe', color: { r: 0.6, g: 0.6, b: 0.5 }, scale: 1.3 },
  mage: { type: 'staff', color: { r: 0.7, g: 0.3, b: 1 }, scale: 1.0 },
  sorcerer: { type: 'staff', color: { r: 0.5, g: 0.2, b: 0.8 }, scale: 1.1 },
  sage: { type: 'staff', color: { r: 0.8, g: 0.6, b: 1 }, scale: 1.0 },
  archmage: { type: 'staff', color: { r: 1, g: 0.8, b: 0 }, scale: 1.2 },
  healer: { type: 'staff', color: { r: 0.2, g: 0.8, b: 0.3 }, scale: 0.9 },
  cleric: { type: 'staff', color: { r: 0.9, g: 0.9, b: 0.2 }, scale: 1.0 },
  archbishop: { type: 'staff', color: { r: 1, g: 1, b: 0.8 }, scale: 1.2 },
  oracle: { type: 'staff', color: { r: 0.5, g: 0.8, b: 1 }, scale: 1.0 },
  archer: { type: 'bow', color: { r: 0.7, g: 0.5, b: 0.2 }, scale: 1.0 },
  ranger: { type: 'bow', color: { r: 0.6, g: 0.4, b: 0.1 }, scale: 1.1 },
  rogue: { type: 'bow', color: { r: 0.3, g: 0.3, b: 0.3 }, scale: 0.9 },
  exorcist: { type: 'wand', color: { r: 1, g: 0.2, b: 0.2 }, scale: 0.8 },
  inquisitor: { type: 'wand', color: { r: 0.8, g: 0.1, b: 0.1 }, scale: 0.9 }
};

// ─── Skin Tone Presets ─────────────────────────────────────────────────────────

var SKIN_TONE_PRESETS = {
  pale: { r: 0.98, g: 0.92, b: 0.85 },
  fair: { r: 0.95, g: 0.82, b: 0.69 },      // Default
  olive: { r: 0.90, g: 0.80, b: 0.65 },
  tan: { r: 0.85, g: 0.70, b: 0.55 },
  dark: { r: 0.65, g: 0.45, b: 0.30 }
};

// ─── Outfit Color Presets ──────────────────────────────────────────────────────

var OUTFIT_COLOR_PRESETS = {
  brown: { r: 0.4, g: 0.3, b: 0.2 },
  gray: { r: 0.5, g: 0.5, b: 0.5 },
  green: { r: 0.2, g: 0.5, b: 0.2 },
  red: { r: 0.6, g: 0.2, b: 0.2 },
  blue: { r: 0.2, g: 0.4, b: 0.6 },
  purple: { r: 0.5, g: 0.2, b: 0.5 },
  black: { r: 0.1, g: 0.1, b: 0.1 },
  white: { r: 0.8, g: 0.8, b: 0.8 }
};

// ─── Hair Color Presets ───────────────────────────────────────────────────────

var HAIR_COLOR_PRESETS = {
  black: { r: 0.1, g: 0.08, b: 0.08 },
  dark_brown: { r: 0.3, g: 0.2, b: 0.1 },
  brown: { r: 0.5, g: 0.3, b: 0.15 },
  light_brown: { r: 0.7, g: 0.5, b: 0.3 },
  blonde: { r: 0.9, g: 0.8, b: 0.3 },
  red: { r: 0.8, g: 0.2, b: 0.1 },
  white: { r: 0.95, g: 0.95, b: 0.95 },
  gray: { r: 0.6, g: 0.6, b: 0.6 }
};

// ═══════════════════════════════════════════════════════════════════════════════
// CHARACTER MODEL COMPOSER CLASS
// ═══════════════════════════════════════════════════════════════════════════════

function CharacterModelComposer(scene) {
  this.scene = scene;
  this.cache = {};  // Model cache by composition key
  this.loadedSkeletons = {};  // Cached skeletons for bone attachment
}

// ─── Main Composition Method ───────────────────────────────────────────────────

CharacterModelComposer.prototype.composeCharacter = function(config) {
  // config = {
  //   gender: 'male'|'female',
  //   classId: 'warrior'|'mage'|...,
  //   outfitId: 'peasant'|'ranger',
  //   hairStyle: 'none'|'long'|'buns'|...,
  //   skinTone: color object or preset name,
  //   outfitColor: color object or preset name,
  //   hairColor: color object or preset name,
  //   scale: 1.0
  // }

  var self = this;
  
  // Normalize color inputs (allow string preset names or color objects)
  var skinColor = this._normalizeColor(config.skinTone) || SKIN_TONE_PRESETS.fair;
  var outfitColor = this._normalizeColor(config.outfitColor) || OUTFIT_COLOR_PRESETS.brown;
  var hairColor = this._normalizeColor(config.hairColor) || HAIR_COLOR_PRESETS.dark_brown;

  // Load base outfit model
  var outfit = CHARACTER_OUTFIT_REGISTRY[config.outfitId || 'peasant'];
  if (!outfit) outfit = CHARACTER_OUTFIT_REGISTRY.peasant;

  var modelFile = outfit.baseModel(config.gender);
  var promise = this._loadOutfitModel(modelFile, outfit, skinColor, outfitColor)
    .then(function(root) {

      self._addHead(root, config, skinColor, hairColor);
      return root;
    })
    .then(function(root) {
      // Attach weapon
      if (config.classId && !config.hideWeapons) {
        return self._attachWeapon(root, config.classId);
      }
      return root;
    })
    .catch(function(err) {
      console.error('🎨 [MODEL COMPOSER] Error composing character:', err);
      return null;
    });

  return {
    root: null,  // Will be populated after promise resolves
    skeleton: null,
    promise: promise
  };
};

// ─── Outfit Model Loading ──────────────────────────────────────────────────────

CharacterModelComposer.prototype._loadOutfitModel = function(modelFile, outfit, skinColor, outfitColor) {
  var self = this;
  // Models are served from public/models/character/
  var rootUrl = 'models/character/';

  return new Promise(function(resolve, reject) {
    if (!BABYLON.SceneLoader || !BABYLON.SceneLoader.ImportMesh) {
      reject(new Error('BABYLON.SceneLoader not available'));
      return;
    }

    BABYLON.SceneLoader.ImportMesh(
      '',
      rootUrl,
      modelFile,
      self.scene,
      function(meshes) {
        if (!meshes || !meshes.length) {
          reject(new Error('No meshes loaded from ' + modelFile));
          return;
        }

        // Get root node or create one
        var root = new BABYLON.TransformNode('char_' + modelFile, self.scene);
        var skeleton = null;
        var finishes = new Map();
        root.onDisposeObservable.add(function () {
          finishes.forEach(function (material) { material.dispose(); });
        });

        // Reparent meshes and apply materials
        meshes.forEach(function(mesh, i) {
          if (mesh.skeleton) { skeleton = mesh.skeleton; }
          if (!mesh.parent) mesh.parent = root;

          // Apply outfit materials
          if (mesh.material && mesh.material.name) {
            var matName = mesh.material.name.toLowerCase();
            var color = /skin|regular_(?:fe)?male/.test(matName) ? skinColor : outfitColor;
            var source = mesh.material;
            if (finishes.has(source)) mesh.material = finishes.get(source);
            else finishes.set(source, self._applyMaterial(mesh, color));
          }
        });

        root.skeleton = skeleton;
        resolve(root);
      },
      null,
      function(scene, msg, exception) {
        reject(new Error('Failed to load outfit ' + modelFile + ': ' + msg));
      }
    );
  });
};

// ─── Hairstyle Attachment ─────────────────────────────────────────────────────

CharacterModelComposer.prototype._addHead = function (root, config, skinColor, hairColor) {
  var scene = this.scene;
  var hood = root.getChildMeshes().find(function (mesh) { return /head_hood/i.test(mesh.name); });
  var bone = root.skeleton?.bones.find(function (entry) { return /(^|[:._-])head$/i.test(entry.name); });
  if (!bone) return;
  var styled = config.hairStyle && config.hairStyle !== 'none';
  if (hood && (config.showHair || styled)) hood.setEnabled(false);
  var hooded = hood?.isEnabled();
  var head = new BABYLON.TransformNode('character-head', scene);
  head.parent = root;
  var headHeight = config.gender === 'female' ? 1.64 : 1.71;
  head.position.set(0, headHeight - (hooded ? 0 : .041), hooded ? .030 : .008);
  if (bone.getTransformNode()) head.setParent(bone.getTransformNode());

  var skin = new BABYLON.StandardMaterial('character-skin', scene);
  skin.diffuseColor.set(skinColor.r, skinColor.g, skinColor.b);
  skin.specularColor.set(.08, .07, .06);
  skin.emissiveColor.set(skinColor.r*.11, skinColor.g*.11, skinColor.b*.11);
  var skull = BABYLON.MeshBuilder.CreateSphere('character-skull', {
    diameterX: .174, diameterY: .229, diameterZ: .191, segments: 16
  }, scene);
  skull.parent = head;
  skull.material = skin;
  skull.metadata = { characterHead: true };
  if (!hooded) {
    var neck = BABYLON.MeshBuilder.CreateCylinder('character-neck', {
      diameterTop:.091, diameterBottom:.117, height:.112, tessellation:12
    }, scene);
    neck.parent = head;
    neck.position.set(0,-.132,-.019);
    neck.material = skin;
  }

  // The outfits ship without a face mesh. Map the painted features over the front
  // of the rounded head while keeping the back and sides on the plain skin material.
  var faceTexture = this._createFaceTexture(skinColor, {
    freckles: config.freckles,
    irisHex: config.irisHex,
    browHex: config.browHex,
    lipHex: config.lipHex
  });
  var faceMaterial = new BABYLON.StandardMaterial('character-face', scene);
  faceMaterial.diffuseTexture = faceTexture;
  faceMaterial.useAlphaFromDiffuseTexture = true;
  faceMaterial.specularColor.set(.05, .04, .04);
  faceMaterial.backFaceCulling = false;
  faceMaterial.emissiveColor.copyFrom(skin.emissiveColor);
  var face = new BABYLON.Mesh('character-face', scene);
  face.parent = head;
  face.material = faceMaterial;
  var surface = new BABYLON.VertexData();
  surface.positions = [];
  surface.uvs = [];
  surface.indices = [];
  surface.normals = [];
  var steps = 10;
  for (var row = 0; row <= steps; row++) {
    for (var col = 0; col <= steps; col++) {
      var u = col / steps, v = row / steps;
      var theta = (u - .5) * 2.12, phi = (v - .5) * 1.88 - .045;
      var x = Math.sin(theta) * Math.cos(phi), y = Math.sin(phi), z = Math.cos(theta) * Math.cos(phi);
      surface.positions.push(.090 * x, .117 * y, .100 * z);
      var normal = new BABYLON.Vector3(x / .090, y / .117, z / .100).normalize();
      surface.normals.push(normal.x, normal.y, normal.z);
      surface.uvs.push(u, v);
      if (row && col) {
        var index = row * (steps + 1) + col;
        surface.indices.push(index, index - steps - 1, index - 1,
          index - 1, index - steps - 1, index - steps - 2);
      }
    }
  }
  surface.applyToMesh(face);

  var hair;
  if (!hooded) {
    hair = new BABYLON.StandardMaterial('character-hair', scene);
    hair.diffuseColor.set(hairColor.r, hairColor.g, hairColor.b);
    hair.specularColor.set(.11, .08, .05);
    function lock(name, x, y, z, width, length, depth, tilt = 0) {
      var mesh = BABYLON.MeshBuilder.CreateSphere(name, {
        diameterX: width, diameterY: length, diameterZ: depth, segments: 12
      }, scene);
      mesh.parent = head;
      mesh.position.set(x, y, z);
      mesh.rotation.z = tilt;
      mesh.material = hair;
      return mesh;
    }
    var short = !styled || config.hairStyle === 'short';
    var cap = BABYLON.MeshBuilder.CreateSphere('character-hair-cap', {
      diameterX: .191, diameterY: .228, diameterZ: .212, slice: short ? .36 : .46, segments: 16
    }, scene);
    cap.parent = head;
    cap.position.set(0, .012, -.014);
    cap.rotation.x = .23;
    cap.material = hair;
    lock('swept fringe', -.039,.066,.072,.113,.054,.065,-.41);
    lock('left temple lock', -.079,.013,.041,.043,short ? .081 : .143,.062,-.23);
    lock('right temple lock', .079,.022,.035,.041,short ? .068 : .127,.061,.22);
    if (config.hairStyle === 'long' || config.hairStyle === 'tied') {
      var segments = config.hairStyle === 'long' ? 5 : 3;
      lock('gathered ponytail',0,-.027,-.094,.101,.131,.088);
      for (var strand = 0; strand < segments; strand++) {
        var width = .078 - strand * .009;
        lock('braided hair', (strand % 2 ? 1 : -1) * .012, -.082 - strand * .042,
          -.120 - strand * .013, width, .066, width, strand % 2 ? .37 : -.37);
      }
    } else if (config.hairStyle === 'medium') {
      lock('nape hair',0,-.045,-.066,.158,.169,.101);
    }
  }
  root.onDisposeObservable.add(function () {
    skin.dispose();
    faceMaterial.dispose(false, true);
    if (hair) hair.dispose();
  });
};

CharacterModelComposer.prototype._attachWeapon = function(characterRoot, classId) {
  var info = CHARACTER_WEAPON_REGISTRY[classId];
  if (!info) return characterRoot;
  var weapon = this._createProceduralWeapon(info.type, info.color, info.scale);
  if (!weapon) return characterRoot;
  weapon.parent = characterRoot;
  var bones = characterRoot.skeleton?.bones || [];
  var hand = bones.find(bone => /(^|[:._-])(hand_r|hand\.r|righthand|r_hand)$/i.test(bone.name))
    || bones.find(bone => /hand.*[_.]r$/i.test(bone.name));
  var handNode = hand?.getTransformNode();
  if (handNode) {
    // Place the grip at the joint while keeping the weapon's upright bind pose.
    // Parenting to the glTF joint makes it follow walk and attack animation.
    characterRoot.computeWorldMatrix(true);
    handNode.computeWorldMatrix(true);
    var handPosition = BABYLON.Vector3.TransformCoordinates(handNode.getAbsolutePosition(),
      characterRoot.getWorldMatrix().clone().invert());
    weapon.position.copyFrom(handPosition);
    weapon.computeWorldMatrix(true);
    weapon.setParent(handNode);
    weapon.metadata.attachedToJoint = true;
  } else if (hand) {
    var skinnedMesh = characterRoot.getChildMeshes().find(mesh => mesh.skeleton === characterRoot.skeleton);
    if (skinnedMesh) weapon.attachToBone(hand, skinnedMesh);
    else weapon.position.set(.28, .95, .08);
  } else {
    weapon.position.set(.28, .95, .08);
  }
  characterRoot.onDisposeObservable.addOnce(function () { weapon.material?.dispose(); });
  return characterRoot;
};

CharacterModelComposer.prototype._createProceduralWeapon = function(type, color, scale) {
  var scene = this.scene;
  var parts = [];
  function add(mesh, x, y, z) {
    mesh.position.set(x, y, z);
    parts.push(mesh);
    return mesh;
  }
  function box(name, width, height, depth, x, y) {
    return add(BABYLON.MeshBuilder.CreateBox(name,{width, height, depth},scene),x,y,0);
  }
  function shaft(name, diameter, height, y) {
    return add(BABYLON.MeshBuilder.CreateCylinder(name,{diameter, height, tessellation:10},scene),0,y,0);
  }
  switch (type) {
    case 'sword':
      box('blade',.045,.78,.015,0,.44);
      box('crossguard',.16,.025,.03,0,.05);
      shaft('grip',.028,.18,-.04);
      break;
    case 'axe':
      shaft('axe haft',.044,.84,.15);
      box('axe bit',.20,.19,.045,.078,.49).rotation.z = -.12;
      break;
    case 'staff':
      shaft('staff shaft',.032,1.45,0);
      add(BABYLON.MeshBuilder.CreateSphere('staff orb',{diameter:.13,segments:12},scene),0,.76,0);
      break;
    case 'bow':
      var limb = [-.60,-.43,-.21,0,.21,.43,.60].map(function (y) {
        return new BABYLON.Vector3(-.22*Math.pow(Math.abs(y)/.60,1.5),y,0);
      });
      parts.push(BABYLON.MeshBuilder.CreateTube('bow limbs',{path:limb,radius:.021,tessellation:8},scene));
      parts.push(BABYLON.MeshBuilder.CreateTube('bowstring',{
        path:[limb[0],limb[limb.length-1]],radius:.003,tessellation:5
      },scene));
      break;
    case 'wand':
      shaft('wand',.039,.37,.14);
      break;
    default:
      return null;
  }
  var weapon = parts.length > 1 ? BABYLON.Mesh.MergeMeshes(parts,true) : parts[0];
  if (parts.length === 1) weapon.bakeCurrentTransformIntoVertices();
  weapon.name = 'held-' + type;
  weapon.scaling.setAll(scale || 1);
  weapon.metadata = { heldWeapon: true };
  var material = new BABYLON.StandardMaterial('weaponMat_' + type,scene);
  material.diffuseColor.set(color.r,color.g,color.b);
  material.specularColor.set(.34,.32,.30);
  material.specularPower = 48;
  weapon.material = material;
  return weapon;
};

// Preserve imported surface textures while applying the outfit palette.
CharacterModelComposer.prototype._applyMaterial = function(mesh, color) {
  if (!mesh) return;

  var source = mesh.material;
  var tint = new BABYLON.Color3(color.r, color.g, color.b);
  var mat = source?.clone('charmat_' + mesh.name);
  if (mat?.albedoColor || mat?.diffuseColor) {
    var channel = mat.albedoColor ? 'albedoColor' : 'diffuseColor';
    var textured = mat.albedoTexture || mat.diffuseTexture;
    var tintFactor = textured ? BABYLON.Color3.Lerp(BABYLON.Color3.White(), tint, .70) : tint;
    mat[channel] = mat[channel].multiply(tintFactor);
  } else {
    if (mat) mat.dispose();
    mat = new BABYLON.PBRMaterial('charmat_' + mesh.name, this.scene);
    mat.albedoTexture = source?.albedoTexture || source?.diffuseTexture || null;
    mat.albedoColor = tint;
    mat.metallic = 0.1;
    mat.roughness = 0.7;
  }
  mesh.material = mat;
  return mat;
};

CharacterModelComposer.prototype._createFaceTexture = function (skinColor, opts) {
  opts = opts || {};
  var tex = new BABYLON.DynamicTexture('face_' + Date.now(), 256, this.scene, true);
  var ctx = tex.getContext();
  var r = Math.round((skinColor.r ?? 0.85) * 255);
  var g = Math.round((skinColor.g ?? 0.68) * 255);
  var b = Math.round((skinColor.b ?? 0.56) * 255);

  // Warm skin base + soft cheek/jaw shading
  ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
  ctx.fillRect(0, 0, 256, 256);
  var shade = ctx.createRadialGradient(128, 120, 24, 128, 130, 125);
  shade.addColorStop(0, 'rgba(255,235,220,0.16)');
  shade.addColorStop(1, 'rgba(60,30,20,0.34)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle nose bridge shadow
  ctx.fillStyle = 'rgba(85,48,32,0.22)';
  ctx.beginPath(); ctx.ellipse(128, 140, 8, 18, 0, 0, Math.PI * 2); ctx.fill();

  // Eyes (sclera, colored iris, pupil, catchlight, upper lash)
  var iris = opts.irisHex || '#4b6b3c';
  [86, 170].forEach(function (ex) {
    ctx.fillStyle = '#f2eee6';
    ctx.beginPath(); ctx.ellipse(ex, 113, 18, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = iris;
    ctx.beginPath(); ctx.arc(ex, 113, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#141210';
    ctx.beginPath(); ctx.arc(ex, 113, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ex - 2.5, 110.5, 2.2, 0, Math.PI * 2); ctx.fill();
    // Upper eyelid + expressive brow
    ctx.strokeStyle = '#2c1c14'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.arc(ex, 115, 18, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    ctx.strokeStyle = opts.browHex || '#5a2614'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(ex - 18, 93); ctx.quadraticCurveTo(ex, 86, ex + 18, 94); ctx.stroke();
  });

  // Natural freckles across nose & upper cheeks (Alina!)
  if (opts.freckles) {
    ctx.fillStyle = 'rgba(128, 66, 36, 0.42)';
    [[118,136],[126,133],[136,137],[104,138],[152,139],[96,143],[160,142],[112,144],[144,144],[129,141]]
      .forEach(function (pt) {
        ctx.beginPath(); ctx.arc(pt[0], pt[1], 2.2, 0, Math.PI * 2); ctx.fill();
      });
  }

  // Lips
  ctx.fillStyle = opts.lipHex || 'rgba(155, 76, 68, 0.72)';
  ctx.beginPath(); ctx.ellipse(128, 174, 21, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(75, 32, 28, 0.6)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(111, 174); ctx.lineTo(145, 174); ctx.stroke();

  // Feather the perimeter where the painted face joins the head.
  ctx.globalCompositeOperation = 'destination-in';
  var edge = ctx.createRadialGradient(128, 128, 83, 128, 128, 126);
  edge.addColorStop(0, '#fff');
  edge.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalCompositeOperation = 'source-over';
  tex.hasAlpha = true;
  tex.update();
  return tex;
};

// ─── Color Normalization ──────────────────────────────────────────────────────

CharacterModelComposer.prototype._normalizeColor = function(colorInput) {
  if (!colorInput) return null;

  // If it's a string, look up in presets
  if (typeof colorInput === 'string') {
    return SKIN_TONE_PRESETS[colorInput] ||
           OUTFIT_COLOR_PRESETS[colorInput] ||
           HAIR_COLOR_PRESETS[colorInput] ||
           null;
  }

  // If it's already a color object, return it
  if (typeof colorInput === 'object' && colorInput.r !== undefined) {
    return colorInput;
  }

  return null;
};

// ─── Utility: Color to Hex ────────────────────────────────────────────────────

CharacterModelComposer.prototype._colorToHex = function(color) {
  if (!color) return '000000';
  var r = Math.round(color.r * 255).toString(16).padStart(2, '0');
  var g = Math.round(color.g * 255).toString(16).padStart(2, '0');
  var b = Math.round(color.b * 255).toString(16).padStart(2, '0');
  return r + g + b;
};
