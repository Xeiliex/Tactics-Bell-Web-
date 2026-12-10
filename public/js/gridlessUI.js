// ═══════════════════════════════════════════════════════════════════════════
//  EXPERIMENTAL — Gridless prologue UI (Babylon scene, input, HUD)
//  No grid is drawn: the scene is continuous ground, obstacles and radius rings.
//  All rules live in gridless.js; this file renders state and submits commands.
// ═══════════════════════════════════════════════════════════════════════════
var GridlessUI = (function () {
  'use strict';

  var G = Gridless, Nav = G.Nav, IDS = G.IDS;
  var S = null, engine = null, scene = null, camera = null, canvas = null;
  var staticMeshes = [], viz = {}, nviz = {}, shownArea = null, previewMesh = null, rangeMesh = null;
  var tradeOpen = false, tradeButtons = {};
  var storyQueue = [], storyOpen = false, aiTimer = 0, pendingInteract = false, aimingBreach = false;
  var districtDialogue = null;
  var lastPreview = 0, freeView = null, mats = {}, wired = false, running = false;
  var ANIM_SPEED = 7;

  function el(id) { return document.getElementById(id); }
  function setText(id, t) { var e = el(id); if (e && e.textContent !== t) { e.textContent = t; } }
  function player() { return G.playerUnit(S); }
  function rooftop() { return G.isRoofScenario(S?.scenarioId); }

  function renderPoint(pos, height) {
    var area = S.world.areas[pos.areaId];
    return rooftop() ? new BABYLON.Vector3(pos.x + area.stageX, height + area.height, pos.y + area.stageY)
      : new BABYLON.Vector3(pos.x, height, pos.y);
  }

  function material(key, rgb, alpha, emissive) {
    if (!mats[key]) {
      var m = new BABYLON.StandardMaterial('gl-' + key, scene);
      m.diffuseColor = new BABYLON.Color3(rgb[0], rgb[1], rgb[2]);
      if (emissive) { m.emissiveColor = new BABYLON.Color3(rgb[0], rgb[1], rgb[2]); }
      if (alpha !== undefined) { m.alpha = alpha; }
      m.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
      mats[key] = m;
    }
    return mats[key];
  }

  var MATERIAL_COLOR = {
    stone: [0.46, 0.47, 0.5], rock: [0.38, 0.36, 0.34], timber: [0.45, 0.3, 0.17],
    brick: [0.55, 0.3, 0.24], foliage: [0.12, 0.35, 0.16]
  };

  // ── scene ────────────────────────────────────────────────────────────────
  function ensureEngine() {
    if (engine) { return; }
    canvas = el('gridless-canvas');
    engine = new BABYLON.Engine(canvas, true, { antialias: true }, true);
    scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0.05, 0.07, 0.1, 1);
    var light = new BABYLON.HemisphericLight('gl-light', new BABYLON.Vector3(0.2, 1, -0.3), scene);
    light.intensity = 0.95;
    camera = new BABYLON.ArcRotateCamera('gl-cam', -Math.PI / 2, 1.0, 16, new BABYLON.Vector3(1.2, 0.5, 8.8), scene);
    camera.lowerRadiusLimit = 6; camera.upperRadiusLimit = 30;
    camera.lowerBetaLimit = 0.35; camera.upperBetaLimit = 1.35;
    camera.attachControl(canvas, true);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    observeBattleTaps(canvas, function (event) {
      var rect = canvas.getBoundingClientRect();
      handleClick(pick(event.clientX - rect.left, event.clientY - rect.top));
    });
    scene.onPointerObservable.add(hover, BABYLON.PointerEventTypes.POINTERMOVE);
    window.addEventListener('resize', function () { if (engine) { engine.resize(); } });
  }

  function clearCameraInertia() {
    Object.assign(camera, { inertialAlphaOffset: 0, inertialBetaOffset: 0,
      inertialRadiusOffset: 0, inertialPanningX: 0, inertialPanningY: 0 });
  }

  function resetCamera() {
    var area = S.world.areas[rooftop() ? S.scenarioId + ':street' : shownArea];
    var aspect = engine.getAspectRatio(camera) || 1;
    var halfSpan = Math.max(area.h, area.w / aspect) / 2;
    var fit = 1.37 * halfSpan / Math.tan(camera.fov / 2);
    camera.upperRadiusLimit = Math.max(30, fit);
    camera.alpha = -Math.PI / 2;
    camera.beta = S.scenarioId === IDS.royalKeep && area.floor === 0 ? 0.48 : 0.85;
    camera.radius = fit;
    camera.target.set(area.w / 2, 0.5, area.h / 2);
    freeView = null;
    el('gridless-camera-mode').value = 'free';
    clearCameraInertia();
  }

  function setCameraMode(follow) {
    if (follow && !freeView) {
      freeView = { alpha: camera.alpha, beta: camera.beta, radius: camera.radius,
        target: camera.target.clone() };
      camera.radius = Math.min(camera.radius, 16);
    } else if (!follow && freeView) {
      camera.alpha = freeView.alpha;
      camera.beta = freeView.beta;
      camera.radius = freeView.radius;
      camera.target.copyFrom(freeView.target);
      freeView = null;
    }
    clearCameraInertia();
  }

  function clearStatic() {
    staticMeshes.forEach(function (m) { m.dispose(); });
    staticMeshes = [];
  }

  function track(mesh, areaId, meta) {
    mesh.metadata = Object.assign({ areaId: areaId }, meta || {});
    mesh.isPickable = !!(meta && meta.gl);
    mesh.position.copyFrom(renderPoint({ areaId: areaId, x: mesh.position.x, y: mesh.position.z }, mesh.position.y));
    staticMeshes.push(mesh);
    return mesh;
  }

  function buildStatic() {
    clearStatic();
    var world = S.world, B = BABYLON;
    Object.keys(world.areas).forEach(function (aid) {
      var a = world.areas[aid];
      if (!rooftop() || a.floor === 0) {
        var ground = B.MeshBuilder.CreateGround('gl-ground-' + aid, { width: a.w, height: a.h }, scene);
        ground.position = new B.Vector3(a.w / 2, 0, a.h / 2);
        var groundColor = a.ground === 'grass' ? [0.14, 0.26, 0.15]
          : a.ground === 'road' ? [0.29, 0.23, 0.19] : [0.22, 0.22, 0.25];
        ground.material = material('ground-' + a.ground, groundColor);
        track(ground, aid, { gl: true, kind: 'ground' });
      }
      var surfaceGroups = new Map();
      (a.surfaces || []).forEach(function (surface, i) {
        var rect = surface.rect;
        var tile = B.MeshBuilder.CreateGround('gl-surface-' + i, { width: rect.w, height: rect.h }, scene);
        tile.position.set(rect.x + rect.w / 2, surface.floor ? 0.02 : 0.01, rect.y + rect.h / 2);
        tile.material = material('surface-' + surface.color.join(','), surface.color);
        if (S.district) {
          if (!surfaceGroups.has(tile.material)) { surfaceGroups.set(tile.material, []); }
          surfaceGroups.get(tile.material).push(tile);
        } else { track(tile, aid, { gl: true, kind: 'ground' }); }
      });
      surfaceGroups.forEach(function (tiles) {
        var merged = B.Mesh.MergeMeshes(tiles, true, true);
        track(merged, aid, { gl: true, kind: 'ground' });
      });
      (a.openings || []).forEach(function (opening) {
        var rect = opening.rect;
        var mark = B.MeshBuilder.CreateGround('gl-opening-' + opening.id, { width: rect.w, height: rect.h }, scene);
        mark.position.set(rect.x + rect.w / 2, 0.03, rect.y + rect.h / 2);
        mark.material = opening.breached ? material('market-breach', [0.72, 0.48, 0.30]) : material('market-door', [0.34, 0.24, 0.12]);
        track(mark, aid, { gl: true, kind: 'ground' });
      });
      a.obstacles.forEach(function (o) {
        if (o.kind === 'terrain') { return; }
        var h = rooftop() ? G.ROOF_HEIGHT : o.low ? 0.5 : (o.kind === 'tree' ? 3 : 2.4);
        var window = rooftop() && o.kind === 'window';
        var boxHeight = window ? h * 0.38 : h;
        var box = B.MeshBuilder.CreateBox('gl-ob-' + o.id, { width: o.rect.w, height: boxHeight, depth: o.rect.h }, scene);
        box.position = new B.Vector3(o.rect.x + o.rect.w / 2, boxHeight / 2, o.rect.y + o.rect.h / 2);
        box.material = material('mat-' + o.material, MATERIAL_COLOR[o.material] || [0.5, 0.5, 0.5]);
        var wall = aid === IDS.marketRoad && o.kind === 'wall';
        var door = G.hasScenarioInteractions(S.scenarioId) && o.kind === 'door';
        if (door) { box.material = material('locked-door', [0.49, 0.29, 0.17]); }
        track(box, aid, { gl: wall || door, kind: wall ? 'wall' : door ? 'scenario-object' : 'obstacle', obstacleId: o.id });
        if (window) {
          var lintel = B.MeshBuilder.CreateBox('gl-lintel-' + o.id, { width: o.rect.w, height: h * 0.2, depth: o.rect.h }, scene);
          lintel.position.set(o.rect.x + o.rect.w / 2, h * 0.9, o.rect.y + o.rect.h / 2);
          lintel.material = box.material;
          track(lintel, aid, { kind: 'obstacle' });
        }
      });
      if (aid === IDS.alderbrook) {
        var bridge = B.MeshBuilder.CreateGround('gl-alderbrook-bridge', { width: 5, height: 2.4 }, scene);
        bridge.position.set(8, 0.025, 1.45);
        bridge.material = material('alderbrook-bridge', [0.39, 0.32, 0.23]);
        track(bridge, aid, { gl: true, kind: 'ground' });
        var fire = B.MeshBuilder.CreateGround('gl-alderbrook-fire', { width: 2.1, height: 2.3 }, scene);
        fire.position.set(9.6, 0.04, 9.3);
        fire.material = material('alderbrook-fire', [0.82, 0.26, 0.06], 0.65, true);
        track(fire, aid, { gl: true, kind: 'ground' });
      }
    });
    Object.values(world.loot || {}).forEach(function (entry) {
      if (S.state.lootClaimed[entry.source.id]) { return; }
      var box = B.MeshBuilder.CreateBox('gl-loot-' + entry.source.id, { width: 0.45, height: 0.35, depth: 0.45 }, scene);
      box.position.set(entry.pos.x, 0.18, entry.pos.y);
      box.material = material('scenario-loot', [0.91, 0.69, 0.26], 1, true);
      track(box, entry.pos.areaId, { gl: true, kind: 'scenario-object', obstacleId: entry.source.id });
    });
    var hall = world.features.niche;
    if (hall) {
      var claimed = !!S.state.lootClaimed[hall.id];
      var niche = B.MeshBuilder.CreateBox('gl-niche', { width: 0.5, height: 1.6, depth: 1.1 }, scene);
      niche.position = new B.Vector3(hall.x, 0.8, hall.y);
      niche.material = claimed ? material('niche-empty', [0.2, 0.2, 0.22]) : material('niche-glow', [1, 0.72, 0.25], 1, true);
      track(niche, hall.areaId, { gl: true, kind: 'niche', id: hall.id });
    }

    Object.keys(world.passages).forEach(function (pid) {
      var p = world.passages[pid];
      Object.keys(p.ends).forEach(function (aid) {
        if (p.fromAreaId && p.fromAreaId !== aid) { return; }
        var e = p.ends[aid];
        if (p.state !== 'open') {
          if (p.kind === 'breach') { // sealed section of wall
            var wall = B.MeshBuilder.CreateBox('gl-sealed-' + pid, { width: 1.4, height: 2.4, depth: 0.4 }, scene);
            wall.position = new B.Vector3(e.x, 1.2, 0.2);
            wall.material = material('mat-stone', MATERIAL_COLOR.stone);
            track(wall, aid, { kind: 'sealed' });
          }
          return;
        }
        var m = B.MeshBuilder.CreateBox('gl-passage-' + pid + '-' + aid, { width: p.kind === 'road' ? 2.4 : 1.2, height: p.kind === 'breach' ? 2.2 : 0.3, depth: p.kind === 'road' ? 1.2 : 0.5 }, scene);
        m.position = new B.Vector3(e.x, p.kind === 'breach' ? 1.1 : 0.15, e.y);
        m.material = p.kind === 'breach' ? material('breach', [0.8, 0.9, 1], 0.55, true)
          : p.kind === 'road' ? material('alderbrook-road', [0.84, 0.69, 0.36], 0.85, true) : material('stairs', [0.7, 0.55, 0.3]);
        track(m, aid, { gl: true, kind: 'passage', passageId: pid, id: pid });
      });
    });
    applyVisibility();
  }

  function ensureUnitViz() {
    (S.npcs || []).forEach(function (npc) {
      if (nviz[npc.id]) { return; }
      var body = BABYLON.MeshBuilder.CreateCapsule('gl-npc-' + npc.id, { radius: npc.radius * 0.8, height: 1.5 }, scene);
      body.metadata = { gl: true, kind: 'npc', npcId: npc.id };
      body.material = material('npc', [0.9, 0.55, 0.85]);
      var ring = BABYLON.MeshBuilder.CreateDisc('gl-npc-ring-' + npc.id, { radius: npc.radius, tessellation: 24 }, scene);
      ring.rotation.x = Math.PI / 2;
      ring.isPickable = false;
      ring.material = material('npc-ring', [0.9, 0.55, 0.85], 0.55, true);
      nviz[npc.id] = { body: body, ring: ring };
    });
    S.state.units.forEach(function (u) {
      if (viz[u.id]) { return; }
      var body = BABYLON.MeshBuilder.CreateCapsule('gl-unit-' + u.id, { radius: u.radius * 0.8, height: 1.7 }, scene);
      body.metadata = { gl: true, kind: 'unit', unitId: u.id };
      var ring = BABYLON.MeshBuilder.CreateDisc('gl-ring-' + u.id, { radius: u.radius, tessellation: 32 }, scene);
      ring.rotation.x = Math.PI / 2;
      ring.isPickable = false;
      viz[u.id] = { body: body, ring: ring, anim: null };
    });
  }

  function disposeUnitViz() {
    Object.keys(viz).forEach(function (id) { viz[id].body.dispose(); viz[id].ring.dispose(); });
    viz = {};
    Object.keys(nviz).forEach(function (id) { nviz[id].body.dispose(); nviz[id].ring.dispose(); });
    nviz = {};
  }

  function applyVisibility() {
    staticMeshes.forEach(function (m) { m.setEnabled(rooftop() || m.metadata.areaId === shownArea); });
    var controls = el('gridless-passages');
    controls.replaceChildren();
    controls.hidden = !S.district && !G.hasScenarioInteractions(S.scenarioId) && !rooftop();
    if (controls.hidden) { return; }
    Object.values(S.world.passages).filter(function (p) { return p.ends[shownArea]; }).forEach(function (p) {
      var destination = Object.keys(p.ends).find(function (id) { return id !== shownArea; });
      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = p.name + ' → ' + S.world.areas[destination].name;
      button.addEventListener('click', function () { travelPassage(p); });
      controls.appendChild(button);
    });
  }

  function unitColor(u, active) {
    if (u.side === 'player') { return [0.2, 0.75, 0.7]; }
    if (u.side === 'civilian') { return [0.95, 0.78, 0.25]; }
    if (u.state === 'dormant') { return [0.4, 0.3, 0.5]; }
    if (u.state === 'stalled') { return [0.45, 0.45, 0.45]; }
    return active ? [1, 0.45, 0.2] : [0.8, 0.2, 0.2];
  }

  function syncVisuals(dt) {
    var p = player();
    if (p.pos.areaId !== shownArea) {
      shownArea = p.pos.areaId;
      applyVisibility();
      el('gridless-area').textContent = '· ' + S.world.areas[shownArea].name;
      if (!rooftop()) {
        var following = !!freeView;
        resetCamera();
        if (following) {
          el('gridless-camera-mode').value = 'follow';
          setCameraMode(true);
          camera.target.copyFrom(renderPoint(p.pos, 0.5));
        }
      }
    }
    var active = S.state.mode === 'combat' ? G.Scheduler.activeUnit(S) : null;
    S.state.units.forEach(function (u) {
      var v = viz[u.id];
      if (v.airborne) {
        var f = v.airborne;
        f.progress = Math.min(1, f.progress + dt / 0.45);
        BABYLON.Vector3.LerpToRef(f.from, f.to, f.jump ? f.progress : f.progress * f.progress, v.body.position);
        if (f.jump) { v.body.position.y += 0.8 * Math.sin(Math.PI * f.progress); }
        if (f.progress === 1) { v.airborne = null; }
        v.ring.setEnabled(false);
        return;
      }
      var visible = G.isAlive(u) && u.state !== 'safe' && (rooftop() || u.pos.areaId === shownArea);
      v.body.setEnabled(visible); v.ring.setEnabled(visible);
      if (!visible) { v.anim = null; return; }
      if (v.anim) {
        var tgt = v.anim.pts[v.anim.i];
        if (!tgt) { v.anim = null; }
        else {
          var dx = tgt.x - v.body.position.x, dz = tgt.y - v.body.position.z, d = Math.sqrt(dx * dx + dz * dz);
          var step = ANIM_SPEED * dt;
          if (d <= step) { v.body.position.x = tgt.x; v.body.position.z = tgt.y; v.anim.i++; }
          else { v.body.position.x += dx / d * step; v.body.position.z += dz / d * step; }
        }
      }
      if (!v.anim) { v.body.position.copyFrom(renderPoint(u.pos, 0.85)); }
      v.ring.position.copyFrom(v.body.position);
      v.ring.position.y -= 0.82;
      var c = unitColor(u, active && active.id === u.id);
      v.body.material = material('u-' + c.join(','), c);
      var rc = (active && active.id === u.id) ? [1, 0.85, 0.2] : c;
      v.ring.material = material('r-' + rc.join(','), rc, 0.55, true);
    });
    var pv = viz[p.id];
    (S.npcs || []).forEach(function (npc) {
      var v = nviz[npc.id];
      if (!v) { return; }
      var visible = !!npc.pos && npc.pos.areaId === shownArea;
      v.body.setEnabled(visible); v.ring.setEnabled(visible);
      if (!visible) { return; }
      v.body.position.copyFrom(renderPoint(npc.pos, 0.75));
      v.ring.position.copyFrom(v.body.position);
      v.ring.position.y -= 0.72;
    });
    if (pv && freeView) {
      camera.target.x += (pv.body.position.x - camera.target.x) * Math.min(1, dt * 6);
      camera.target.z += (pv.body.position.z - camera.target.z) * Math.min(1, dt * 6);
      camera.target.y += (pv.body.position.y - 0.35 - camera.target.y) * Math.min(1, dt * 6);
    }
    updateRange(active);
  }

  function updateRange(active) {
    if (!rangeMesh) {
      rangeMesh = BABYLON.MeshBuilder.CreateDisc('gl-range', { radius: 1, tessellation: 48 }, scene);
      rangeMesh.rotation.x = Math.PI / 2; rangeMesh.isPickable = false;
      rangeMesh.material = material('range', [0.9, 0.8, 0.3], 0.12, true);
    }
    if (active && active.side === 'player' && !active.turn.acted) {
      var sk = selectedSkillFor(active);
      var r = (sk ? sk.range : 1) * G.TILE_M + active.radius;
      rangeMesh.setEnabled(true);
      rangeMesh.position.set(viz[active.id].body.position.x, 0.02, viz[active.id].body.position.z);
      rangeMesh.scaling.x = r; rangeMesh.scaling.y = r;
    } else { rangeMesh.setEnabled(false); }
  }

  // ── input ────────────────────────────────────────────────────────────────
  function pick(x, y) {
    var r = scene.pick(x ?? scene.pointerX, y ?? scene.pointerY, function (m) { return m.isPickable && m.isEnabled() && m.metadata && m.metadata.gl; });
    return r && r.hit ? r : null;
  }

  function pointOf(r) {
    var areaId = rooftop() ? r.pickedMesh.metadata.areaId : shownArea;
    var area = S.world.areas[areaId];
    return { areaId: areaId, x: r.pickedPoint.x - (rooftop() ? area.stageX : 0),
      y: r.pickedPoint.z - (rooftop() ? area.stageY : 0) };
  }

  function report(res, what) {
    if (res.ok) { return; }
    var msg = {
      'over-budget': 'Too far: ' + (res.cost !== undefined ? res.cost.toFixed(1) + ' m needed, ' + (res.budget || 0).toFixed(1) + ' m left.' : 'over budget.'),
      'no-route': 'No route there.', 'out-of-range': 'Out of range.', 'no-line-of-sight': 'No line of sight.',
      'already-acted': 'Already acted this turn.', 'not-your-turn': 'Not your turn.', 'not-in-combat': 'Not in combat.',
      'in-combat': 'Not during combat.', 'already-claimed': 'Already taken.',
      'locked': 'Locked. A matching key or lockpick kit can open it.',
      'closed-window': 'This appointment is closed. Check the district clock.',
      'shop-closed': 'Luna is not on her market shift.', 'not-at-market': 'Luna has not reached the market yet.',
      'sold-out': 'Sold out.', 'insufficient-gold': 'Not enough gold.',
      'collapsed-landing': 'Landing roof collapsed.', 'blocked-landing': 'Landing is blocked.',
      'already-cleared': 'The disturbance is already over.', 'no-space': 'There is no space for an encounter here.'
    }[res.reason] || ('Cannot ' + what + ' (' + res.reason + ').');
    log(msg);
  }

  function handleClick(r) {
    if (!r || storyOpen || busy() || !S || S.state.mode === 'complete') { return; }
    var p = player(), meta = r.pickedMesh.metadata, mode = S.state.mode;
    if (meta.kind === 'scenario-object') {
      report(G.Session.submit(S, { type: 'scenario-interact', unitId: p.id, targetId: meta.obstacleId }), 'interact');
      return;
    }
    if (aimingBreach) {
      if (meta.kind !== 'wall') { log('Choose a wall, or cancel breach targeting.'); return; }
      var breach = G.Session.submit(S, { type: 'breach', unitId: p.id, targetId: meta.obstacleId });
      report(breach, 'breach wall');
      if (breach.ok) { aimingBreach = false; }
      return;
    }
    if (mode === 'combat') {
      var act = G.Scheduler.activeUnit(S);
      if (!act || act.id !== p.id) { return; }
      if (meta.kind === 'unit' && meta.unitId === IDS.tomas) { escortTomas(); return; }
      if (meta.kind === 'unit' && G.unitById(S, meta.unitId).side === 'enemy') { attack(meta.unitId); return; }
      if (meta.kind === 'unit') {
        if (meta.unitId === p.id) { showCombatWheel(false); }
        return;
      }
      if (meta.kind === 'passage') { travelPassage(S.world.passages[meta.passageId]); return; }
      var ground = pointOf(r);
      var to = Nav.nearestFreePoint(S, ground.areaId, ground.x, ground.y, p.radius, { ignoreUnitIds: [p.id] });
      if (!to) { return; }
      var res = G.Session.submit(S, { type: 'move', unitId: p.id, to: to });
      report(res, 'move');
      return;
    }
    pendingInteract = false;
    var cmd = null;
    if (meta.kind === 'niche') {
      var f = S.world.features.niche;
      var res0 = G.Session.submit(S, { type: 'interact', unitId: p.id, targetId: f.id });
      if (res0.ok) { return; }
      if (res0.reason !== 'out-of-range') { report(res0, 'interact'); return; }
      pendingInteract = true;
      cmd = { to: { areaId: f.areaId, x: f.x - 1.0, y: f.y } };
    } else if (meta.kind === 'passage') {
      var pass = S.world.passages[meta.passageId];
      travelPassage(pass);
      return;
    } else if (meta.kind === 'npc') {
      var npc = S.npcs.find(function (entry) { return entry.id === meta.npcId; });
      log(G.bellmarchNpcStatus(S, npc).text);
      cmd = { to: { areaId: npc.pos.areaId, x: npc.pos.x, y: npc.pos.y } };
    } else if (meta.kind === 'unit') {
      var u = G.unitById(S, meta.unitId);
      cmd = { to: { areaId: u.pos.areaId, x: u.pos.x, y: u.pos.y } };
    } else { cmd = { to: pointOf(r) }; }
    var to2 = cmd.to.areaId === shownArea
      ? Nav.nearestFreePoint(S, cmd.to.areaId, cmd.to.x, cmd.to.y, p.radius, { ignoreUnitIds: [p.id] })
      : cmd.to;
    if (!to2) { return; }
    var res2 = G.Session.submit(S, { type: 'move', unitId: p.id, to: to2, mode: 'realtime' });
    if (!res2.ok) { pendingInteract = false; report(res2, 'move'); }
  }

  function travelPassage(passage) {
    if (busy() || storyOpen) { return; }
    var destination = Object.keys(passage.ends).find(function (id) { return id !== shownArea; });
    var end = passage.ends[destination];
    report(G.Session.submit(S, { type: 'move', unitId: player().id, mode: 'realtime',
      to: { areaId: destination, x: end.x, y: end.y } }), 'use passage');
  }

  function checkPendingInteract() {
    var p = player();
    if (!pendingInteract || p.move) { return; }
    pendingInteract = false;
    var res = G.Session.submit(S, { type: 'interact', unitId: p.id, targetId: IDS.niche });
    if (!res.ok) { report(res, 'interact'); }
  }

  function hover() {
    if (!S || !previewMesh && S.state.mode !== 'combat') { return; }
    var now = performance.now();
    if (now - lastPreview < 70) { return; }
    lastPreview = now;
    clearPreview();
    if (S.state.mode !== 'combat' || storyOpen || busy()) { return; }
    var p = player(), act = G.Scheduler.activeUnit(S);
    if (!act || act.id !== p.id) { return; }
    var r = pick();
    if (!r || r.pickedMesh.metadata.kind === 'unit') { return; }
    var ground = pointOf(r);
    var to = Nav.nearestFreePoint(S, ground.areaId, ground.x, ground.y, p.radius, { ignoreUnitIds: [p.id] });
    if (!to) { return; }
    var v = G.Commands.validate(S, { type: 'move', unitId: p.id, to: to });
    if (!v.route) { return; }
    var pts = [];
    v.route.steps.forEach(function (st) {
      if (st.kind === 'walk') { st.points.forEach(function (q) { pts.push(renderPoint({ areaId: st.areaId, x: q.x, y: q.y }, 0.08)); }); }
    });
    if (pts.length < 2) { return; }
    previewMesh = BABYLON.MeshBuilder.CreateLines('gl-preview', { points: pts }, scene);
    previewMesh.color = v.ok ? new BABYLON.Color3(0.3, 1, 0.4) : new BABYLON.Color3(1, 0.3, 0.3);
    previewMesh.isPickable = false;
    setText('gridless-budget', 'Path ' + v.cost.toFixed(1) + ' m / ' + v.budget.toFixed(1) + ' m' + (v.ok ? '' : ' — too far'));
    el('gridless-budget').className = v.ok ? '' : 'over';
  }

  function clearPreview() {
    if (previewMesh) { previewMesh.dispose(); previewMesh = null; }
  }

  // ── combat actions ───────────────────────────────────────────────────────
  function closeCombatWheel() {
    el('gridless-context-wheel').classList.add('hidden');
  }

  function showCombatWheel(skills) {
    if (!running || !S || S.state.mode !== 'combat' || storyOpen || busy()) { return; }
    var p = player();
    if (G.Scheduler.activeUnit(S) !== p || !viz[p.id]) { return; }
    var actions = skills ? p.skills.map(function (skill) {
      return { label: skill.name, run: function () {
        el('gridless-skill').value = skill.id;
        log('Choose an enemy for ' + skill.name + '.');
      } };
    }) : [
      { label: 'Move', disabled: p.turn.move <= 0, run: function () { log('Choose a destination.'); } },
      { label: 'Attack', disabled: p.turn.acted, run: function () { log('Choose an enemy to attack.'); } },
      { label: 'Skills', disabled: p.turn.acted || !p.skills.length, run: function () { showCombatWheel(true); } },
      { label: 'End Turn', run: endTurn }
    ];
    if (!skills && S.state.alderbrook?.tomasOutcome === 'at-risk') {
      actions.splice(actions.length - 1, 0, { label: 'Escort Tomas', disabled: p.turn.acted, run: escortTomas });
    }
    renderContextWheel('gridless-context-wheel', scene, viz[p.id].body, actions, skills, closeCombatWheel);
  }

  function selectedSkillFor(u) {
    var sel = el('gridless-skill');
    var id = sel && sel.value;
    return u.skills.filter(function (s) { return s.id === id; })[0] || u.skills[0];
  }

  function attack(targetId) {
    var p = player(), sk = selectedSkillFor(p);
    report(G.Session.submit(S, { type: 'attack', unitId: p.id, targetId: targetId, skillId: sk && sk.id }), 'attack');
  }

  function attackNearest() {
    if (!S || busy() || storyOpen || S.state.mode !== 'combat') { return; }
    var p = player();
    var foes = S.state.units.filter(function (u) { return u.side === 'enemy' && G.isAlive(u) && (rooftop() || u.pos.areaId === p.pos.areaId); })
      .sort(function (a, b) {
        if (rooftop()) { return Nav.rooftopShot(S, p.pos, a.pos, true).distance - Nav.rooftopShot(S, p.pos, b.pos, true).distance; }
        return Math.hypot(a.pos.x - p.pos.x, a.pos.y - p.pos.y) - Math.hypot(b.pos.x - p.pos.x, b.pos.y - p.pos.y);
      });
    if (foes.length) { attack(foes[0].id); }
  }

  function endTurn() {
    if (!S || busy() || storyOpen || S.state.mode !== 'combat') { return; }
    report(G.Session.submit(S, { type: 'wait', unitId: player().id }), 'end turn');
  }

  function escortTomas() {
    if (!S || busy() || storyOpen) { return; }
    report(G.Session.submit(S, { type: 'escort', unitId: player().id }), 'escort Tomas');
  }

  function busy() {
    return Object.keys(viz).some(function (id) { return !!(viz[id].anim || viz[id].airborne); });
  }

  // ── events, story, log ───────────────────────────────────────────────────
  function log(text) {
    var ol = el('gridless-log');
    if (!ol) { return; }
    var li = document.createElement('li');
    li.textContent = text;
    ol.appendChild(li);
    while (ol.children.length > 40) { ol.removeChild(ol.firstChild); }
    ol.scrollTop = ol.scrollHeight;
  }

  function nameOf(id) { var u = G.unitById(S, id); return u ? u.name : id; }

  function processEvents() {
    G.Session.drain(S).forEach(function (ev) {
      switch (ev.type) {
        case 'story':
          ev.lines.forEach(function (l) { storyQueue.push(l); });
          showStory();
          break;
        case 'moved':
          log(nameOf(ev.unitId) + ' moves ' + ev.cost.toFixed(1) + ' m (' + (isFinite(ev.remaining) ? ev.remaining.toFixed(1) + ' m left' : 'free') + ').');
          if (viz[ev.unitId] && ev.route.steps.every(function (s) { return s.kind === 'walk'; })) {
            var pts = [];
            ev.route.steps.forEach(function (s) { s.points.slice(1).forEach(function (q) {
              var point = renderPoint({ areaId: s.areaId, x: q.x, y: q.y }, 0.85);
              pts.push({ x: point.x, y: point.z });
            }); });
            viz[ev.unitId].body.position.copyFrom(renderPoint(ev.from, 0.85));
            viz[ev.unitId].anim = { pts: pts, i: 0 };
          }
          break;
        case 'attack':
          log(nameOf(ev.attackerId) + ' → ' + nameOf(ev.targetId) + ': d20 ' + ev.roll +
            (rooftop() ? ' vs DC ' + ev.dc + (ev.rise < 0 ? ' · downhill shot' : ev.rise > 0 ? ' · uphill shot' : '') : '') +
            (ev.cover ? ' (cover +' + ev.cover + ')' : '') +
            (ev.hit ? (ev.crit ? ' CRIT ' : ' hit ') + ev.damage + ' dmg (hp ' + ev.hp + ')' : ' miss'));
          break;
        case 'defeated': log(nameOf(ev.unitId) + ' is defeated.'); break;
        case 'combat-start': log('Combat begins where you stand (' + ev.reason + ').'); break;
        case 'round-start': log('— Round ' + ev.round + ' —'); break;
        case 'turn-start': log(nameOf(ev.unitId) + "'s turn (" + ev.budget.toFixed(1) + ' m of movement).'); aiTimer = 0.5; break;
        case 'loot': log('Claimed the ' + ev.item + ' from the niche.'); buildStatic(); break;
        case 'stillbell-fired': log('The Stillbell fires on its own (' + ev.reason + ').'); break;
        case 'breach-opened': log('The outer wall breach opens.'); buildStatic(); break;
        case 'passage': log(nameOf(ev.unitId) + ' crosses ' + ev.passageId + '.'); break;
        case 'escaped': log('Escaped to the forest outside Alderbrook.'); buildStatic(); break;
        case 'chapter-start': log('Chapter 1 · Smoke Over Alderbrook'); break;
        case 'alderbrook-roster': ensureUnitViz(); break;
        case 'tomas-fire': log('Smoke is closing in on Tomas (' + ev.hp + ' HP left).'); break;
        case 'tomas-saved': log('Tomas reaches safety.'); break;
        case 'tomas-died': log('Tomas dies in the Alderbrook fire.'); break;
        case 'alderbrook-resolved': log('Alderbrook ambush resolved. Tomas: ' + ev.tomasOutcome + '.'); break;
        case 'market-wall-hit':
          log(ev.hp ? 'Wall damaged (' + ev.hp + ' HP left).' : 'Wall breached. The route is open.');
          buildStatic();
          break;
        case 'rooftop-resolved': log(ev.won ? 'Rooftop Drill complete.' : 'Archer defeated. Restart to retry.'); break;
        case 'rooftop-terrain-hit': buildStatic(); break;
        case 'roof-collapsed':
          buildStatic();
          log('Roof collapsed. The ladder to the deck is gone.');
          ev.falls.forEach(function (fall) {
            var body = viz[fall.unitId];
            body.anim = null;
            body.airborne = { from: renderPoint(fall.from, 0.85), to: renderPoint(fall.to, 0.85), progress: 0 };
            log(nameOf(fall.unitId) + ' fell for ' + fall.damage + ' HP.');
          });
          break;
        case 'roof-jump':
          var jumper = viz[ev.unitId];
          jumper.anim = null;
          jumper.airborne = { from: renderPoint(ev.from, 0.85), to: renderPoint(ev.to, 0.85), progress: 0, jump: true };
          log(nameOf(ev.unitId) + ' jumps to ' + S.world.areas[ev.to.areaId].name + ' (' + ev.cost + ' m).');
          break;
        case 'scenario-loot':
          log('Picked up ' + ev.item.replace(/^key:/, 'key: ').replace(/-/g, ' ') + '.');
          buildStatic();
          break;
        case 'scenario-lock':
          log(ev.name + (ev.usedKey ? ' unlocked with the matching key.' : ev.success ? ' unlocked.' : ' stayed locked. Try again.'));
          if (ev.success) { buildStatic(); }
          break;
        case 'bellmarch-gate':
          buildStatic();
          log(ev.open ? 'The estate bell rings. The audience gate opens.' : 'The audience gate closes.');
          break;
        case 'bellmarch-buy':
          log('Bought ' + itemLabel(ev.itemId) + ' for ' + ev.price + ' gold (' + ev.gold + ' left).');
          break;
        case 'bellmarch-quest':
          if (ev.node === 'complete') { log('You attended the dusk audience.'); }
          break;
        case 'district-encounter':
          disposeUnitViz();
          ensureUnitViz();
          log('Raiders break into the market disturbance. Combat begins where you stand.');
          break;
        case 'bellmarch-encounter':
          log(ev.won ? 'The disturbance is over. The district remembers who made it to safety. (+15 gold, ' + ev.gold + ' total)'
            : 'You are driven back to the district entrance. The disturbance continues.');
          break;
        default: break;
      }
    });
  }

  function showStory() {
    el('gridless-story-close').hidden = !districtDialogue;
    setText('gridless-story-next', districtDialogue && storyQueue.length === 1 ? districtDialogue.label : 'Continue');
    if (!storyQueue.length) { storyOpen = false; el('gridless-story').hidden = true; return; }
    var l = storyQueue[0];
    storyOpen = true;
    el('gridless-story').hidden = false;
    el('gridless-story-speaker').textContent = l.speaker;
    el('gridless-story-text').textContent = l.text;
  }

  function nextStory() {
    storyQueue.shift();
    if (!storyQueue.length && districtDialogue) {
      var command = districtDialogue.command;
      districtDialogue = null;
      report(G.Session.submit(S, command), 'continue audience quest');
    }
    showStory();
  }

  function talkInDistrict() {
    var objective = G.bellmarchObjective(S);
    var node = objective.node;
    var command = { type: 'district-quest', unitId: player().id, nodeId: node.id, choice: 0 };
    var check = G.Commands.validate(S, command);
    if (!check.ok) { report(check, 'interact'); return; }
    var npc = S.district.district.npcs.find(function (entry) { return entry.id === node.npc; });
    districtDialogue = { label: node.choices?.[0]?.label || 'Continue', command: command };
    storyQueue = (node.cues || [node.text]).map(function (line) {
      return { speaker: npc?.name || objective.anchor.name, text: line };
    });
    showStory();
  }

  function itemLabel(item) { return typeof worldItemName === 'function' ? worldItemName(item) : item; }

  function closeTrade() {
    tradeOpen = false;
    el('gridless-trade').hidden = true;
  }

  function openTrade() {
    if (!S?.district || storyOpen) { return; }
    var trade = G.bellmarchTrade(S, player());
    if (!trade.ok) { report({ ok: false, reason: trade.reason }, 'trade'); return; }
    tradeOpen = true;
    tradeButtons = {};
    el('gridless-trade').hidden = false;
    el('gridless-trade-items').replaceChildren.apply(el('gridless-trade-items'), Object.keys(LUNA_STOCK).map(function (item) {
      var button = document.createElement('button');
      button.type = 'button';
      button.id = 'gridless-buy-' + item;
      button.addEventListener('click', function () {
        report(G.Session.submit(S, { type: 'district-buy', unitId: player().id, itemId: item }), 'buy');
      });
      tradeButtons[item] = button;
      return button;
    }));
  }

  function updateTrade(trade) {
    var d = S.state.district;
    el('gridless-trade-open').disabled = storyOpen || !trade.ok || S.state.mode !== 'explore';
    if (tradeOpen && !trade.ok) { closeTrade(); log('Trade closed: ' + trade.text); }
    if (!tradeOpen) { return; }
    setText('gridless-trade-summary', d.gold + ' gold · carrying ' + (player().inventory.join(', ') || 'nothing'));
    Object.keys(tradeButtons).forEach(function (item) {
      var offer = LUNA_STOCK[item], stock = d.supplyStock[item] ?? offer.quantity;
      var label = 'Buy ' + itemLabel(item) + ' · ' + offer.price + ' gold · ' + stock + ' left';
      if (tradeButtons[item].textContent !== label) { tradeButtons[item].textContent = label; }
      tradeButtons[item].disabled = stock < 1 || d.gold < offer.price;
    });
  }

  function updateDistrictHud() {
    el('gridless-district').hidden = !S.district;
    if (!S.district) { return; }
    var trade = G.bellmarchTrade(S, player());
    var list = el('gridless-npc-status');
    var lines = S.npcs.map(function (npc) { return G.bellmarchNpcStatus(S, npc).text; });
    if (list.textContent !== lines.join('')) {
      list.replaceChildren.apply(list, lines.map(function (line) {
        var item = document.createElement('li');
        item.textContent = line;
        return item;
      }));
    }
    setText('gridless-luna-status', trade.text + (trade.open && !trade.ok ? ' · move within 2 m of Luna' : ''));
    updateTrade(trade);
    var state = S.state.district, objective = G.bellmarchObjective(S);
    var node = objective.node;
    setText('gridless-district-clock', 'Day ' + (Math.floor(state.minute / BELLMARCH_DAY) + 1) + ' · ' + bellmarchTime(state.minute));
    var explore = S.state.mode === 'explore';
    var interact = el('gridless-district-interact');
    interact.disabled = storyOpen || !explore || !objective.position || !G.Commands.validate(S, {
      type: 'district-quest', nodeId: node.id, unitId: player().id
    }).ok;
    setText('gridless-district-interact', node.npc ? 'Talk to ' +
      S.district.district.npcs.find(function (entry) { return entry.id === node.npc; }).name
      : node.kind === 'scene' ? 'Attend audience' : 'Enter estate');
    interact.hidden = !objective.position;
    el('gridless-district-wait').disabled = !!player().move || storyOpen || !explore;
    el('gridless-district-luna-stop').disabled = !!player().move || storyOpen || !explore;
    var fight = el('gridless-district-disturbance');
    fight.hidden = !!state.cleared.market;
    fight.disabled = storyOpen || !G.bellmarchDisturbance(S).ok;
    var next = el('gridless-district-window');
    next.hidden = node.start === undefined || bellmarchQuestReady(node, state);
    next.disabled = !!player().move || storyOpen || !explore;
    if (!next.hidden) { setText('gridless-district-window', 'Wait until ' + bellmarchTime(node.start)); }
  }

  function updateRoofJumpControls(myTurn) {
    var panel = el('gridless-jumps');
    var options = G.roofJumpOptions(S, player());
    panel.hidden = !options.length;
    var signature = JSON.stringify([myTurn, options]);
    if (panel.dataset.options === signature) { return; }
    panel.dataset.options = signature;
    panel.replaceChildren();
    options.forEach(function (option) {
      var button = document.createElement('button');
      button.type = 'button';
      button.disabled = !myTurn || !!option.reason;
      var name = S.world.areas[option.pos.areaId].name;
      button.textContent = option.reason === 'collapsed-landing' ? name + ' collapsed'
        : option.reason === 'blocked-landing' ? name + ' landing blocked' : 'Jump to ' + name + ' (4 m)';
      button.addEventListener('click', function () {
        if (!busy() && !storyOpen) { report(G.Session.submit(S, {
          type: 'jump', unitId: player().id, targetId: option.id
        }), 'jump'); }
      });
      panel.appendChild(button);
    });
  }

  // ── HUD ──────────────────────────────────────────────────────────────────
  function updateHud() {
    var st = S.state, p = player(), mode = st.mode;
    var act = mode === 'combat' ? G.Scheduler.activeUnit(S) : null;
    setText('gridless-mode', 'Mode: ' + (mode === 'combat' ? 'turn-based combat · round ' + st.combat.round : mode === 'explore' ? 'real-time exploration' : mode));
    var inMarket = S.scenarioId === IDS.marketRoad;
    var inHillside = S.scenarioId === IDS.hillsideHouse;
    var inKeep = S.scenarioId === IDS.royalKeep;
    var inGap = S.scenarioId === IDS.roofGapDrill;
    setText('gridless-chapter', S.district ? 'Bellmarch' : inKeep ? 'Royal Keep' : inGap ? 'Roof Gap Drill' : rooftop() ? 'Rooftop Drill' : inHillside ? 'Hillside House' : inMarket ? 'Market Road'
      : st.flags.alderbrookEntered ? 'Smoke Over Alderbrook' : 'The Niche in the Rain');
    var battle = st.alderbrook;
    var districtObjective = S.district && G.bellmarchObjective(S);
    var obj = districtObjective && mode !== 'combat' ? (districtObjective.anchor
      ? 'Dusk audience · ' + districtObjective.anchor.name + ' (' + bellmarchTime(districtObjective.node.start) +
        '–' + bellmarchTime(districtObjective.node.end) + ')' : districtObjective.node.text)
      : rooftop() ? (mode === 'complete' ? 'Drill ended. Restart to try again.'
      : inGap ? 'Move to a facing deck edge and use the jump option. You need 4 m and a clear landing.'
        : 'Use the street ladder to reach the roof. Target the Mage and check the attack log for elevation and cover.')
      : inKeep ? (S.world.areas[shownArea].floor > 0 ? 'You reached the raised gallery. Use the stair to return to the hall.'
        : 'Follow the paved approach to the waiting room. Take the key, open the inner portcullis, then use the gallery stair.')
      : inHillside ? 'Choose a named route or click its marker. Pick up the tools in the hall to open the pantry and reach the cellar.'
      : inMarket ? (aimingBreach ? 'Choose a visible wall within 5 m.' : 'Walk through a doorway or use Breach wall to open a new route.')
      : battle?.status === 'resolved' ? 'The ambush is over. Tomas: ' + battle.tomasOutcome + '.'
      : battle ? (battle.tomasOutcome === 'at-risk' ? 'Defend the lane. Reach Tomas and escort him before the fire spreads.' : 'Defend the lane. Tomas: ' + battle.tomasOutcome + '.')
      : st.flags.alderbrookEntered ? 'The raiders are closing in. Start the ambush.'
      : st.flags.escaped ? 'Follow the marked road downhill to Alderbrook.'
      : mode === 'escape' ? 'The wall is open. Click the glowing breach to leave.'
      : mode === 'combat' ? (act && act.id === p.id ? 'Your turn: click to move, click an enemy or Attack, then End turn.' : 'Enemy turn…')
      : st.flags.nicheClaimed ? 'Something is hunting you. Fight where you stand, or Engage.'
      : 'Find the glowing niche in the east wall and click it.';
    setText('gridless-objective', 'Objective: ' + obj);
    if (!(previewMesh && mode === 'combat')) {
      var b = el('gridless-budget');
      b.className = '';
      setText('gridless-budget', mode === 'combat' && act && act.id === p.id
        ? 'Movement left: ' + act.turn.move.toFixed(1) + ' m · ' + (act.turn.acted ? 'action used' : 'action ready') : '');
    }
    var units = st.units.filter(function (u) { return (rooftop() || u.pos.areaId === shownArea) && u.state !== 'dormant'; })
      .map(function (u) { return u.name + ' ' + u.hp + '/' + u.maxHp + (u.state === 'safe' ? ' (safe)' : u.state === 'stalled' ? ' (stalled)' : u.state === 'dead' ? ' (down)' : ''); }).join(' · ');
    setText('gridless-units', units);
    var myTurn = !!act && act.id === p.id && !storyOpen && !busy();
    if (!myTurn) { closeCombatWheel(); }
    updateRoofJumpControls(myTurn);
    updateDistrictHud();
    el('gridless-combat-actions').hidden = mode !== 'combat';
    el('gridless-actions-wheel').disabled = !myTurn;
    el('gridless-attack').disabled = !myTurn || act.turn.acted;
    el('gridless-escort').hidden = battle?.tomasOutcome !== 'at-risk';
    el('gridless-escort').disabled = !myTurn || act.turn.acted;
    el('gridless-end').disabled = !myTurn;
    var canStartAlderbrook = st.flags.alderbrookEntered && !battle;
    el('gridless-explore-actions').hidden = !(mode === 'explore' && (canStartAlderbrook || (st.flags.nicheClaimed && !st.flags.escaped)));
    setText('gridless-engage', canStartAlderbrook ? 'Start ambush' : 'Engage');
    el('gridless-breach').hidden = !inMarket;
    el('gridless-breach').setAttribute('aria-pressed', String(aimingBreach));
    setText('gridless-breach', aimingBreach ? 'Cancel breach' : 'Breach wall');
    var sel = el('gridless-skill');
    if (sel && sel.options.length !== p.skills.length) {
      sel.textContent = '';
      p.skills.forEach(function (s) {
        var o = document.createElement('option'); o.value = s.id; o.textContent = s.name + ' (' + s.range + ')'; sel.appendChild(o);
      });
    }
  }

  // ── lifecycle ────────────────────────────────────────────────────────────
  function frame() {
    if (!S) { return; }
    var dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    if (!storyOpen) {
      var mode = S.state.mode;
      if (mode === 'explore' || mode === 'escape') { G.Realtime.tick(S, dt); checkPendingInteract(); }
      else if (mode === 'combat') {
        var a = G.Scheduler.activeUnit(S);
        if (a && a.side === 'enemy' && !busy()) {
          aiTimer -= dt;
          if (aiTimer <= 0) { aiTimer = 0.45; G.Scheduler.stepAI(S); }
        }
      }
    }
    processEvents();
    syncVisuals(dt);
    updateHud();
    scene.render();
  }

  function adopt(session) {
    closeCombatWheel();
    S = session;
    storyQueue = []; storyOpen = false; districtDialogue = null; pendingInteract = false; aimingBreach = false; aiTimer = 0.5;
    closeTrade();
    el('gridless-story').hidden = true;
    clearPreview();
    disposeUnitViz();
    shownArea = player().pos.areaId;
    buildStatic();
    ensureUnitViz();
    if (S.district) {
      el('gridless-district-destination').replaceChildren(new Option('Current objective', ''), ...Object.entries(S.district.district.anchors)
        .filter(function ([id]) { return !id.endsWith('-home'); })
        .map(function ([id, anchor]) { return new Option(anchor.name, id); }));
    }
    resetCamera();
    el('gridless-area').textContent = '· ' + S.world.areas[shownArea].name;
  }

  function show() {
    if (typeof game !== 'undefined' && game.ui) { game.ui.showScreen('screen-gridless'); }
    ensureEngine();
    engine.resize();
    if (!running) { engine.runRenderLoop(frame); running = true; }
  }

  function start(scenarioId) {
    show();
    el('gridless-log').textContent = '';
    adopt(G.Session.create({ scenarioId: scenarioId }));
    if (rooftop()) { G.Session.engage(S); }
    if (!S.scenarioId) { G.Session.begin(S); }
    log('Click to walk, drag to orbit, or right-drag to pan.');
  }

  function loadCheckpoint(fromTitle, scenarioId) {
    var res = G.Checkpoint.load(window.localStorage, scenarioId);
    if (!res.ok) { if (S) { log('No usable checkpoint (' + res.reason + ').'); } return false; }
    if (fromTitle) { show(); }
    adopt(res.session);
    el('gridless-log').textContent = '';
    log('Checkpoint loaded.');
    return true;
  }

  function saveCheckpoint() {
    G.Checkpoint.save(S, window.localStorage, new Date().toISOString());
    log('Checkpoint saved.');
    refreshResume();
  }

  function exit() {
    closeCombatWheel();
    if (running) { engine.stopRenderLoop(frame); running = false; }
    if (typeof game !== 'undefined' && game.ui) { game.ui.showScreen('screen-title'); }
    refreshResume();
  }

  function refreshResume() {
    var b = el('btn-gridless-resume');
    if (!b) { return; }
    var has = false;
    try { has = G.Checkpoint.exists(window.localStorage); } catch (e) { has = false; }
    b.classList.toggle('hidden', !has);
    el('btn-gridless-market-resume').classList.toggle('hidden', !G.Checkpoint.exists(window.localStorage, IDS.marketRoad));
    el('btn-gridless-hillside-resume').classList.toggle('hidden', !G.Checkpoint.exists(window.localStorage, IDS.hillsideHouse));
    el('btn-gridless-keep-resume').classList.toggle('hidden', !G.Checkpoint.exists(window.localStorage, IDS.royalKeep));
    el('btn-gridless-bellmarch-resume').classList.toggle('hidden', !G.Checkpoint.exists(window.localStorage, IDS.bellmarch));
    el('btn-gridless-rooftop-resume').classList.toggle('hidden', !G.Checkpoint.exists(window.localStorage, IDS.rooftopDrill));
    el('btn-gridless-roof-gap-resume').classList.toggle('hidden', !G.Checkpoint.exists(window.localStorage, IDS.roofGapDrill));
  }

  function wire() {
    if (wired) { return; }
    wired = true;
    var on = function (id, fn) { var e = el(id); if (e) { e.addEventListener('click', fn); } };
    on('btn-gridless', function () { start(); });
    on('btn-gridless-resume', function () { loadCheckpoint(true); });
    on('btn-gridless-market', function () { start(IDS.marketRoad); });
    on('btn-gridless-market-resume', function () { loadCheckpoint(true, IDS.marketRoad); });
    on('btn-gridless-hillside', function () { start(IDS.hillsideHouse); });
    on('btn-gridless-hillside-resume', function () { loadCheckpoint(true, IDS.hillsideHouse); });
    on('btn-gridless-keep', function () { start(IDS.royalKeep); });
    on('btn-gridless-keep-resume', function () { loadCheckpoint(true, IDS.royalKeep); });
    on('btn-gridless-bellmarch', function () { start(IDS.bellmarch); });
    on('btn-gridless-bellmarch-resume', function () { loadCheckpoint(true, IDS.bellmarch); });
    on('gridless-district-walk', function () {
      if (!S?.district || storyOpen || S.state.mode !== 'explore') { return; }
      var destination = el('gridless-district-destination').value;
      var to = destination ? G.bellmarchAnchor(S, destination) : G.bellmarchObjective(S).position;
      if (to) {
        var p = player();
        var goal = Nav.nearestFreePoint(S, to.areaId, to.x, to.y, p.radius, { ignoreUnitIds: [p.id] });
        report(G.Session.submit(S, { type: 'move', unitId: p.id, to: goal, mode: 'realtime' }), 'walk');
      }
    });
    on('gridless-district-interact', talkInDistrict);
    on('gridless-district-disturbance', function () {
      if (!S?.district || storyOpen || busy()) { return; }
      report(G.Session.submit(S, { type: 'district-disturbance', unitId: player().id }), 'confront the disturbance');
    });
    on('gridless-district-wait', function () {
      report(G.Session.submit(S, { type: 'district-wait', unitId: player().id }), 'wait');
    });
    on('gridless-district-window', function () {
      report(G.Session.submit(S, { type: 'district-wait', unitId: player().id, untilNextWindow: true }), 'wait');
    });
    on('gridless-district-luna-stop', function () {
      report(G.Session.submit(S, { type: 'district-wait', unitId: player().id, untilNpcStop: G.IDS.luna }), 'wait');
    });
    on('gridless-trade-open', openTrade);
    on('gridless-trade-close', closeTrade);
    on('btn-gridless-rooftop', function () { start(IDS.rooftopDrill); });
    on('btn-gridless-rooftop-resume', function () { loadCheckpoint(true, IDS.rooftopDrill); });
    on('btn-gridless-roof-gap', function () { start(IDS.roofGapDrill); });
    on('btn-gridless-roof-gap-resume', function () { loadCheckpoint(true, IDS.roofGapDrill); });
    on('gridless-save', saveCheckpoint);
    on('gridless-load', function () { loadCheckpoint(false, S.scenarioId); });
    on('gridless-restart', function () { start(S.scenarioId); });
    on('gridless-exit', exit);
    on('gridless-attack', attackNearest);
    on('gridless-escort', escortTomas);
    on('gridless-breach', function () { if (S?.scenarioId === IDS.marketRoad) { aimingBreach = !aimingBreach; } });
    on('gridless-end', endTurn);
    on('gridless-actions-wheel', function () { showCombatWheel(false); });
    on('gridless-context-wheel-close', closeCombatWheel);
    on('gridless-context-wheel-back', function () { showCombatWheel(false); });
    el('screen-gridless').addEventListener('pointerdown', function (event) {
      if (!el('gridless-context-wheel').contains(event.target)) { closeCombatWheel(); }
    });
    document.addEventListener('keydown', function (event) {
      if (!running) { return; }
      if (event.key === 'Escape') { closeCombatWheel(); }
      if (event.code === 'Space' && !event.repeat && S?.state.mode === 'combat' &&
          !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName)) {
        event.preventDefault();
        showCombatWheel(false);
      }
    });
    on('gridless-engage', function () {
      if (!S || storyOpen) { return; }
      if (S.state.flags.alderbrookEntered && !S.state.alderbrook) { G.Director.startAlderbrook(S); }
      else if (!G.Session.engage(S)) { log('No enemy in this area to engage.'); }
    });
    on('gridless-story-next', nextStory);
    on('gridless-story-close', function () { districtDialogue = null; storyQueue = []; showStory(); });
    on('gridless-camera-reset', resetCamera);
    el('gridless-camera-mode').addEventListener('change', function () {
      setCameraMode(this.value === 'follow');
    });
    refreshResume();
  }

  wire();

  return {
    start: start, loadCheckpoint: loadCheckpoint, saveCheckpoint: saveCheckpoint, exit: exit, refreshResume: refreshResume,
    debug: function () { return { session: S, shownArea: shownArea, storyOpen: storyOpen, busy: busy() }; }
  };
})();

window.__gridless = GridlessUI;
