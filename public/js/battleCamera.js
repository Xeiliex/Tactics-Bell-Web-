// The battle view tracks rendered positions and never changes combat state.
function BattleCameraRig(scene, camera) {
  this.scene = scene;
  this.camera = camera;
  this.followed = null;
  this.freeView = null;
  this.units = [];
  this.modeControl = document.getElementById('battle-camera-mode');
  this.resetControl = document.getElementById('battle-camera-reset');
  this.actionControl = document.getElementById('battle-action-camera');
  this.skipControl = document.getElementById('battle-action-skip');
  this.actionEnabled = localStorage.getItem('tactics-bell-action-camera') === 'on';
  this.actionControl.setAttribute('aria-pressed', String(this.actionEnabled));
  this.actionControl.onclick = () => {
    this.actionEnabled = !this.actionEnabled;
    localStorage.setItem('tactics-bell-action-camera', this.actionEnabled ? 'on' : 'off');
    this.actionControl.setAttribute('aria-pressed', String(this.actionEnabled));
    if (!this.actionEnabled) this.endAction();
  };
  this.skipControl.hidden = true;
  this.skipControl.onclick = () => this.endAction();
  this.cancelOnInput = () => this.endAction();
  this.canvas = scene.engine.getRenderingCanvas();
  this.canvas.addEventListener('pointerdown', this.cancelOnInput);
  this.canvas.addEventListener('wheel', this.cancelOnInput);
  this.modeControl.onchange = () => this.follow(this.units.find(unit =>
    String(unit.id) === this.modeControl.value));
  this.resetControl.onclick = () => this.reset();
}

BattleCameraRig.prototype.setBoard = function (size, pitch, town, fortified) {
  this.size = size;
  this.pitch = pitch;
  this.town = town;
  this.boardBeta = fortified ? 0.48 : town ? 0.73 : Math.PI / 3.5;
  this.setUnits([]);
  this.reset();
};

BattleCameraRig.prototype.setUnits = function (units) {
  this.units = units.slice();
  this.refreshModes();
};

BattleCameraRig.prototype.refreshModes = function () {
  this.modeControl.replaceChildren(new Option('Free Cam', ''));
  this.units.filter(unit => unit.isAlive() && !unit.civilian).forEach(unit => {
    this.modeControl.add(new Option('Follow ' + unit.name, String(unit.id)));
  });
  this.modeControl.value = this.followed ? String(this.followed.id) : '';
};

BattleCameraRig.prototype.clearInertia = function () {
  Object.assign(this.camera, { inertialAlphaOffset: 0, inertialBetaOffset: 0,
    inertialRadiusOffset: 0, inertialPanningX: 0, inertialPanningY: 0 });
};

BattleCameraRig.prototype.reset = function () {
  this.endAction();
  var camera = this.camera;
  var aspect = this.scene.engine.getAspectRatio(camera) || 1;
  var visibleHalf = this.size * this.pitch / 2;
  var verticalTangent = Math.tan(camera.fov / 2);
  camera.lowerRadiusLimit = 3 * this.pitch;
  camera.upperRadiusLimit = this.size * this.pitch * Math.max(3, 2 / aspect);
  camera.alpha = -Math.PI / 2 + (this.town ? 0.30 : 0);
  camera.beta = this.boardBeta;
  camera.radius = Math.min(camera.upperRadiusLimit,
    visibleHalf * 1.37 / (verticalTangent * Math.min(1, aspect)));
  camera.target.set(0, 0, 0);
  this.fittedRadius = camera.radius;
  this.clearInertia();
  this.followed = null;
  this.freeView = null;
  this.modeControl.value = '';
};

BattleCameraRig.prototype.refitAfterResize = function () {
  if (!this.size || this.followed || this.action) return;
  var camera = this.camera;
  // Preserve a view the player has already panned, orbited, or zoomed.
  if (camera.target.lengthSquared() < 0.001 && Math.abs(camera.radius - this.fittedRadius) < 0.01 &&
      Math.abs(camera.alpha - (-Math.PI / 2 + (this.town ? 0.30 : 0))) < 0.01 &&
      Math.abs(camera.beta - this.boardBeta) < 0.01) this.reset();
};

BattleCameraRig.prototype.follow = function (unit) {
  if (unit?.civilian) return;
  this.endAction();
  var camera = this.camera;
  if (unit && !this.followed) {
    this.freeView = { alpha: camera.alpha, beta: camera.beta, radius: camera.radius,
      target: camera.target.clone() };
    camera.radius = Math.min(camera.radius, 8 * this.pitch);
    if (this.boardBeta < 0.55) camera.beta = Math.min(camera.beta, 0.38);
  }
  if (!unit && this.freeView) {
    camera.alpha = this.freeView.alpha;
    camera.beta = this.freeView.beta;
    camera.radius = this.freeView.radius;
    camera.target.copyFrom(this.freeView.target);
    this.freeView = null;
  }
  this.clearInertia();
  this.followed = unit || null;
  this.modeControl.value = unit ? String(unit.id) : '';
};


BattleCameraRig.prototype.shake = function (intensity, durationMs) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !this.camera.targetScreenOffset) return;
  if (this.tremor && this.tremor.intensity > intensity) return;
  this.tremor = {intensity, durationMs, elapsed:0};
};

BattleCameraRig.prototype.updateShake = function (deltaMs) {
  var tremor = this.tremor;
  if (!tremor) return;
  var offset = this.camera.targetScreenOffset;
  tremor.elapsed = Math.min(tremor.durationMs,tremor.elapsed+deltaMs);
  var decay = (1 - tremor.elapsed/tremor.durationMs)**2;
  offset.set(Math.sin(tremor.elapsed*.103)*tremor.intensity*decay,
    Math.sin(tremor.elapsed*.149)*tremor.intensity*decay*.65);
  if (decay === 0) this.tremor = null;
};

BattleCameraRig.prototype.focusForMenu = function (unit) {
  if (!unit || this.size == null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  this.endAction();
  var camera = this.camera;
  var target = this.scene.gridToWorld(unit.gridRow,unit.gridCol);
  target.y += .39*this.pitch;
  var menuShot = {
    previous:{target:camera.target.clone(),beta:camera.beta,radius:camera.radius},
    target, radius:2.85*this.pitch, beta:1.18, until:Infinity, roofs:[],
    radiusLimit:camera.lowerRadiusLimit
  };
  camera.lowerRadiusLimit = menuShot.radius;
  this.action = menuShot;
  this.clearInertia();
  return () => { if (this.action === menuShot) this.endAction(); };
};

BattleCameraRig.prototype.update = function (deltaMs) {
  this.updateShake(deltaMs);
  var camera = this.camera;
  var maxHeight = this.pitch;
  if (this.action && this.action.until <= performance.now()) this.endAction();
  if (this.action) {
    var shot = this.action;
    var blend = 1 - Math.exp(-Math.min(deltaMs, 100) / 90);
    BABYLON.Vector3.LerpToRef(camera.target, shot.target, blend, camera.target);
    camera.radius += (shot.radius - camera.radius) * blend;
    camera.beta += (shot.beta - camera.beta) * blend;
    return;
  }
  if (this.followed) {
    var node = this.scene._unitNodes[this.followed.id];
    if (!node || !this.followed.isAlive()) {
      this.follow(null);
      this.refreshModes();
    } else {
      var goal = (node.model || node.body).position;
      maxHeight = Math.max(maxHeight, goal.y);
      var amount = 1 - Math.exp(-Math.min(deltaMs, 100) / 145);
      BABYLON.Vector3.LerpToRef(camera.target, goal, amount, camera.target);
    }
  }
  var half = this.size * this.pitch / 2;
  camera.target.x = Math.max(-half, Math.min(half, camera.target.x));
  camera.target.z = Math.max(-half, Math.min(half, camera.target.z));
  camera.target.y = Math.max(0, Math.min(maxHeight, camera.target.y));
};

BattleCameraRig.prototype.frameAction = function (attacker, destination, showImpact) {
  if (!this.actionEnabled || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  this.endAction();
  var camera = this.camera;
  var from = this.scene.gridToWorld(attacker.gridRow, attacker.gridCol);
  var to = this.scene.gridToWorld(destination.gridRow, destination.gridCol);
  var roofs = this.scene._marketNodes || {};
  var hiddenRoofs = [attacker, destination].map(function (unit) {
    var floor = (this.scene._terrainGrid?.market?.floors || []).find(function (tile) {
      return tile.row === unit.gridRow && tile.col === unit.gridCol;
    });
    return roofs['roof-' + (floor?.buildingId || unit.gridRow + '-' + unit.gridCol)];
  }, this).filter(function (roof, index, list) {
    return roof && !roof.isDisposed() && roof.isEnabled() && list.indexOf(roof) === index;
  });
  hiddenRoofs.forEach(function (roof) { roof.setEnabled(false); });
  var aspect = this.scene.engine.getAspectRatio(camera) || 1;
  var tangent = Math.tan(camera.fov / 2) * Math.min(1, aspect);
  var shot = {
    previous: { target: camera.target.clone(), beta: camera.beta, radius: camera.radius },
    target: BABYLON.Vector3.Lerp(from, to, showImpact ? 0.65 : 0.5),
    beta: this.town ? 0.57 : 0.75,
    radius: Math.min(camera.upperRadiusLimit, Math.max(4.2 * this.pitch,
      (BABYLON.Vector3.Distance(from, to) * (showImpact ? 0.67 : 0.53) + this.pitch) / tangent)),
    roofs: hiddenRoofs,
    until: performance.now() + 2500
  };
  shot.target.y += 0.29 * this.pitch;
  this.action = shot;
  this.clearInertia();
  this.skipControl.hidden = false;
  return () => {
    if (this.action !== shot) return;
    // Give settled rubble a short beat on screen without holding up turns.
    if (showImpact) shot.until = performance.now() + 520;
    else this.endAction();
  };
};

BattleCameraRig.prototype.endAction = function () {
  if (!this.action) return;
  var shot = this.action;
  this.action = null;
  this.camera.target.copyFrom(shot.previous.target);
  this.camera.beta = shot.previous.beta;
  this.camera.radius = shot.previous.radius;
  if (shot.radiusLimit !== undefined) this.camera.lowerRadiusLimit = shot.radiusLimit;
  shot.roofs.forEach(function (roof) { if (!roof.isDisposed()) roof.setEnabled(true); });
  this.clearInertia();
  this.skipControl.hidden = true;
};

BattleCameraRig.prototype.dispose = function () {
  this.endAction();
  this.canvas.removeEventListener('pointerdown', this.cancelOnInput);
  this.canvas.removeEventListener('wheel', this.cancelOnInput);
  this.modeControl.onchange = null;
  this.resetControl.onclick = null;
  this.actionControl.onclick = null;
  this.skipControl.onclick = null;
};

// Dispatch a board pick only after a primary pointer releases without dragging.
function observeBattleTaps(canvas, onTap) {
  var points = new Map();
  var threshold = 6;
  var events = {
    pointerdown: function (event) {
      if (event.button !== 0) return;
      points.set(event.pointerId, { x: event.clientX, y: event.clientY, moved: false });
      if (points.size > 1) points.forEach(point => { point.moved = true; });
    },
    pointermove: function (event) {
      var point = points.get(event.pointerId);
      if (point && Math.hypot(event.clientX - point.x, event.clientY - point.y) > threshold) {
        point.moved = true;
      }
    },
    pointerup: function (event) {
      var point = points.get(event.pointerId);
      points.delete(event.pointerId);
      if (point && !point.moved &&
          Math.hypot(event.clientX - point.x, event.clientY - point.y) <= threshold) onTap(event);
    },
    pointercancel: function (event) { points.delete(event.pointerId); },
    pointerleave: function (event) { points.delete(event.pointerId); }
  };
  Object.entries(events).forEach(([name, fn]) => canvas.addEventListener(name, fn));
  return () => Object.entries(events).forEach(([name, fn]) => canvas.removeEventListener(name, fn));
}
