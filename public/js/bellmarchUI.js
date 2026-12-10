'use strict';

function BellmarchSession(game, scenario, saved) {
  this.game = game;
  this.scenario = scenario;
  this.state = createBellmarchState(scenario,saved);
  this.resumeParty = Array.isArray(saved?.party);
  this.party = [game.player,...game.allies];
  this.selection = new Set(this.party.map((_,index) => index));
  this.people = new Map();
  this.routes = new Map();
  this.timer = null;
  this.events = [];
}

BellmarchSession.prototype.prepareGrid = function (grid = buildBellmarchGrid(this.scenario,this.state)) {
  this.grid = grid;
  this.people.clear();
  this.routes.clear();
  this.party.forEach((unit,index) => {
    var cell = this.state.party[index];
    var tile = cell && this.grid.getTile(...cell);
    if (!tile?.terrain.passable || tile.unit) {
      var home = this.grid.getTile(...this.state.party[0]) || this.grid.getTile(...this.scenario.district.entry[0]);
      tile = [home,...this.grid.reachableTiles(home.row,home.col,this.grid.size * this.grid.size)]
        .find(candidate => candidate.terrain.passable && !candidate.unit);
    }
    if (!tile) return;
    unit.gridRow = tile.row;
    unit.gridCol = tile.col;
    this.state.party[index] = [tile.row,tile.col];
    if (unit.isAlive()) tile.unit = unit;
  });
  this.scenario.district.npcs.forEach(npc => {
    var anchor = this.scenario.district.anchors[bellmarchStop(npc,this.state)];
    if (!anchor) return;
    var [row,col] = anchor.cell;
    var tile = this.grid.getTile(row,col);
    if (tile.unit) tile = this.grid.neighbours(row,col).find(cell => cell.terrain.passable && !cell.unit);
    if (!tile) return;
    var unit = new Character({name:npc.name, raceId:'human', classId:'warrior', emoji:'🕊️'});
    unit.civilian = {id:npc.id};
    unit.gridRow = tile.row;
    unit.gridCol = tile.col;
    tile.unit = unit;
    this.people.set(npc.id,unit);
  });
};

BellmarchSession.prototype.visibleUnits = function () {
  return this.party.filter(unit => unit.isAlive()).concat([...this.people.values()]);
};

BellmarchSession.prototype.openFromLiveScene = function (live) {
  this.open(live);
};

BellmarchSession.prototype.open = function (live) {
  this.game.ui.showScreen('screen-bellmarch',{immediate:!!live});
  if (live) this.adoptTitleTown(live);
  else {
    this.prepareGrid();
    this.scene = new GameScene();
    this.scene.init('bellmarch-canvas',{district:true});
    if (this.scene.engine) {
      this.scene.renderGrid(this.grid);
      this.scene.renderUnits(this.visibleUnits(),{hideWeapons:true});
      this.focus(this.resumeParty ? this.state.party[0] : this.grid.market.marketSquare?.focus || this.state.party[0]);
    }
  }
  if (this.scene.engine) this.scene.setClickHandler((row,col) => this.clickTile(row,col));
  this.gateOpen = bellmarchAudienceOpen(this.scenario,this.state);
  this.screen = document.getElementById('screen-bellmarch');
  this.clockRemainder = 0;
  this.lastTick = performance.now();
  this.bind();
  this.renderEvents();
  this.refresh();
  this.timer = setInterval(() => this.tick(),180);
};

BellmarchSession.prototype.adoptTitleTown = function ({scene,canvas,preview,orbit,saved}) {
  this.scene = scene;
  scene._isBackdrop = false;
  scene.scene.onBeforeRenderObservable.remove(orbit);
  var title = document.getElementById('screen-title');
  var bellmarchCanvas = document.getElementById('bellmarch-canvas');
  bellmarchCanvas.replaceWith(canvas);
  canvas.id = 'bellmarch-canvas';
  canvas.classList.remove('warming-town');
  canvas.removeAttribute('aria-hidden');
  canvas.setAttribute('aria-label','Bellmarch district map');
  title.classList.remove('has-live-town');
  this.restoreTitleCanvas = () => {
    canvas.replaceWith(bellmarchCanvas);
    canvas.id = 'title-bg-canvas';
    canvas.hidden = true;
    canvas.removeAttribute('aria-label');
    canvas.setAttribute('aria-hidden','true');
    title.prepend(canvas);
  };
  for (var unit of preview.visibleUnits()) {
    var tile = preview.grid.getTile(unit.gridRow,unit.gridCol);
    if (tile?.unit === unit) tile.unit = null;
    scene.removeUnit(unit,true);
  }
  this.prepareGrid(preview.grid);
  scene.renderUnits(this.visibleUnits(),{hideWeapons:true});
  scene.engine.resize();
  var camera = scene.camera;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var aim = saved ? this.state.party[0] : this.grid.market.marketSquare.focus;
  var target = scene.gridToWorld(...aim);
  if (reduced) {
    camera.setTarget(target);
    Object.assign(camera,{radius:12,beta:.72});
    camera.attachControl(canvas,true);
    return;
  }
  title.classList.add('title-glide');
  title.classList.remove('hidden');
  title.style.opacity = '1';
  title.inert = true;
  requestAnimationFrame(() => { if (title.classList.contains('title-glide')) title.style.opacity = '0'; });
  var endFade = () => {
    title.classList.add('hidden');
    title.classList.remove('title-glide');
    title.inert = false;
    title.style.opacity = '1';
  };
  var fadeTimer = setTimeout(endFade,350);
  var started = performance.now();
  var from = camera.target.clone(), radius = camera.radius, beta = camera.beta;
  var glide = scene.scene.onBeforeRenderObservable.add(() => {
    var progress = Math.min(1,(performance.now()-started)/900);
    var eased = 1-(1-progress)**3;
    BABYLON.Vector3.LerpToRef(from,target,eased,camera.target);
    camera.radius = radius+(12-radius)*eased;
    camera.beta = beta+(.72-beta)*eased;
    if (progress === 1) {
      scene.scene.onBeforeRenderObservable.remove(glide);
      camera.attachControl(canvas,true);
    }
  });
  scene.scene.onDisposeObservable.addOnce(() => {
    clearTimeout(fadeTimer);
    if (title.classList.contains('title-glide')) endFade();
  });
};

BellmarchSession.prototype.close = function () {
  clearInterval(this.timer);
  this.timer = null;
  this.scene?.dispose();
  this.restoreTitleCanvas?.();
  this.restoreTitleCanvas = null;
  this.scene = null;
  this.audio?.close().catch(() => {});
  this.audio = null;
};

BellmarchSession.prototype.focus = function ([row,col]) {
  if (!this.scene?.engine) return;
  focusMarketSquare(this.scene,[row,col]);
};

BellmarchSession.prototype.bind = function () {
  var find = id => document.getElementById(id);
  var anchors = this.scenario.district.anchors;
  find('bellmarch-destination').replaceChildren(new Option('Choose a destination',''), ...Object.entries(anchors)
    .filter(([key]) => !key.endsWith('-home')).map(([key,anchor]) => new Option(anchor.name,key)));
  find('bellmarch-travel').onclick = () => {
    var anchor = anchors[find('bellmarch-destination').value];
    if (anchor) this.order(...anchor.cell);
  };
  find('bellmarch-wait').onclick = () => {
    if (this.routes.size || this.paused) return;
    this.armBell();
    var target = find('bellmarch-wait-until').value;
    this.state.minute = target === '30' ? this.state.minute + 30 : bellmarchNextWindow(this.state.minute,Number(target));
    this.updateGate();
    this.refresh();
  };
  find('bellmarch-party-all').onclick = () => {
    this.selection = new Set(this.party.flatMap((unit,index) => unit.isAlive() ? [index] : []));
    this.renderParty();
  };
  find('bellmarch-camp').onclick = event => {
    var party = find('bellmarch-camp-party');
    party.hidden = !party.hidden;
    event.currentTarget.setAttribute('aria-expanded',String(!party.hidden));
  };
  find('bellmarch-camp-party').querySelectorAll('[data-camp-npc]').forEach(button => {
    button.onclick = () => this.talkAtCamp(button.dataset.campNpc);
  });
  find('bellmarch-save').onclick = () => {
    if (this.returnToEditor) this.message('Editor playtest progress stays in this session.');
    else { this.game.saveProgress(); this.message('Bellmarch progress saved.'); }
  };
  find('bellmarch-exit').onclick = () => {
    var returnToEditor = this.returnToEditor;
    this.game.onBackToTitle();
    returnToEditor?.();
  };
  find('bellmarch-interact').onclick = () => this.interact();
  find('bellmarch-operate-opening').onclick = () => {
    const id = find('bellmarch-opening').value;
    const opening = this.nearbyOpenings().find(feature => feature.id === id);
    if (!opening || this.paused || this.routes.size) return;
    const state = opening.kind === 'door' ? 'closed' : 'shuttered';
    opening[state] = !opening[state];
    (this.state.features[opening.id] ||= {})[state] = opening[state];
    this.scene.renderMarketFeatures?.(this.grid,[opening.id]);
    this.message((opening.kind === 'door' ? 'Door' : 'Shutters') + (opening[state] ? ' closed.' : ' opened.'));
    this.refresh();
  };
  find('bellmarch-shop').onclick = () => {
    if (!this.shopAvailable()) return;
    this.paused = true;
    this.game.visitSupplyShop(() => {
      this.game.ui.showScreen('screen-bellmarch');
      this.paused = false;
      this.lastTick = performance.now();
      this.refresh();
    });
  };
  find('bellmarch-camp-supplies').onclick = () => {
    this.paused = true;
    this.game.visitSupplyShop(() => {
      this.game.ui.showScreen('screen-bellmarch');
      this.paused = false;
      this.lastTick = performance.now();
      this.refresh();
    });
  };
  find('bellmarch-fight').onclick = () => this.game.beginDistrictFight(this);
  find('bellmarch-story').onclick = () => this.game.continueDistrictStory();
  find('bellmarch-roofs').onclick = () => {
    this.roofsHidden = !this.roofsHidden;
    Object.entries(this.scene?._marketNodes || {}).filter(([id]) => id.startsWith('roof-'))
      .forEach(([,node]) => node.setEnabled(!this.roofsHidden));
    find('bellmarch-roofs').textContent = this.roofsHidden ? 'Show roofs' : 'Hide roofs';
  };
  find('bellmarch-view').onclick = () => this.focus(this.grid.market.marketSquare?.focus || this.state.party[0]);
  this.renderParty();
};

BellmarchSession.prototype.renderParty = function () {
  var controls = document.getElementById('bellmarch-party');
  controls.replaceChildren(...this.party.map((unit,index) => {
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = unit.name;
    button.disabled = !unit.isAlive();
    button.setAttribute('aria-pressed',String(this.selection.has(index)));
    button.onclick = () => {
      this.selection = new Set([index]);
      this.focus(this.state.party[index]);
      this.renderParty();
    };
    return button;
  }));
};

BellmarchSession.prototype.talkAtCamp = function (npcId) {
  if (this.paused || !this.game.npc || !this.game.npc.getNPC(npcId)) return;
  this.paused = true;
  this.armBell();
  showNPCDialogue(this.game.ui,this.game.npc,npcId,() => {
    this.game.ui.showScreen('screen-bellmarch');
    this.paused = false;
    this.lastTick = performance.now();
    this.refresh();
  });
};

BellmarchSession.prototype.clickTile = function (row,col) {
  var unit = this.grid.getTile(row,col)?.unit;
  var member = this.party.indexOf(unit);
  if (member >= 0) {
    this.selection = new Set([member]);
    this.renderParty();
    return;
  }
  if (unit?.civilian && this.near([row,col],false)) {
    var npc = this.scenario.district.npcs.find(entry => entry.id === unit.civilian.id);
    if (this.questNode().kind === 'escort' && this.questNode().npc === npc.id) {
      this.state.escort = npc.id;
      this.message(npc.name + ' is following the protagonist.');
      return;
    }
    this.message(npc.name + ' · ' + this.scenario.district.anchors[bellmarchStop(npc,this.state)].name);
    if (npc.id === 'merchant-luna' && this.game.bellmarchStakesKnown) {
      var tomas = this.game.npc.getNPCState('survivor-tomas');
      this.message(tomas?.saved ? 'Luna · Tomas made it here. He told me what happened at Alderbrook.' :
        'Luna · We heard about the fire at Alderbrook. I am sorry.');
    } else if (npc.id === 'survivor-tomas') {
      this.message('Tomas · You got me out of Alderbrook. I will not forget it.');
    }
    if (this.questNode().npc === npc.id && this.near(this.scenario.district.anchors[this.questNode().anchor]?.cell)) {
      this.interact();
    } else if (!this.returnToEditor && typeof showNPCDialogue === 'function' && this.game.npc?.isNPCAlive(npc.id)) {
      const prior = new Set(this.game.rumors?.saveState() || []);
      this.paused = true;
      showNPCDialogue(this.game.ui,this.game.npc,npc.id,() => {
        this.game.ui.showScreen('screen-bellmarch');
        this.paused = false;
        this.lastTick = performance.now();
        for (const rumor of this.game.rumors?.getVisibleRumorsForLocation() || []) {
          if (!prior.has(rumor.id)) this.message(rumor.text);
        }
        this.refresh();
      });
    } else if (npc.habitLine && bellmarchStop(npc,this.state) === npc.schedule.at(-2)?.anchor) {
      this.message(npc.name + ' · ' + npc.habitLine);
    }
    return;
  }
  this.order(row,col);
};

BellmarchSession.prototype.order = function (row,col) {
  if (this.paused) return;
  this.armBell();
  var tile = this.grid.getTile(row,col);
  if (!tile?.terrain.passable) return;
  var adjacent = this.grid.neighbours(row,col);
  var secondRing = adjacent.flatMap(cell => this.grid.neighbours(cell.row,cell.col));
  var spots = [...new Set([tile,...adjacent,...secondRing])];
  var reserved = new Set();
  var ordered = 0;
  for (var index of this.selection) {
    var unit = this.party[index];
    if (!unit.isAlive()) continue;
    var destination = spots.find(cell => cell.terrain.passable && !reserved.has(cell) && (!cell.unit || cell.unit === unit) &&
      this.grid.findPath(unit.gridRow,unit.gridCol,cell.row,cell.col,Infinity,next => !next.unit));
    this.routes.delete(index);
    if (destination) {
      reserved.add(destination);
      this.routes.set(index,[destination.row,destination.col]);
      ordered++;
    }
  }
  this.message(ordered ? 'Party moving to the selected location.' : 'No selected party member can reach that location.');
};

BellmarchSession.prototype.step = function (unit, target) {
  if (unit.bellmarchMoving || bellmarchAt([unit.gridRow,unit.gridCol],target)) return false;
  var grid = this.grid;
  var route = grid.findPath(unit.gridRow,unit.gridCol,...target,Infinity,tile => !tile.unit);
  if (!route?.length) return false;
  var next = route[0];
  grid.getTile(unit.gridRow,unit.gridCol).unit = null;
  next.unit = unit;
  unit.gridRow = next.row;
  unit.gridCol = next.col;
  var index = this.party.indexOf(unit);
  if (index >= 0) this.state.party[index] = [next.row,next.col];
  if (this.scene.engine) {
    unit.bellmarchMoving = true;
    this.scene.moveUnit(unit,() => { unit.bellmarchMoving = false; },[next],'walk');
  }
  return true;
};

BellmarchSession.prototype.tick = function () {
  var now = performance.now();
  var elapsed = now - this.lastTick;
  this.lastTick = now;
  if (this.paused || document.hidden || !this.timer || !document.getElementById('editor-container').hidden) return;
  this.clockRemainder += elapsed;
  if (this.clockRemainder >= BELLMARCH_MINUTE_MS) {
    var minutes = Math.floor(this.clockRemainder / BELLMARCH_MINUTE_MS);
    this.state.minute += minutes;
    this.clockRemainder -= minutes * BELLMARCH_MINUTE_MS;
    this.updateGate();
  }
  for (var [index,cell] of this.routes) {
    var unit = this.party[index];
    if (unit.bellmarchMoving || this.step(unit,cell)) break;
    else {
      this.routes.delete(index);
      this.message(unit.name + (bellmarchAt(this.state.party[index],cell) ? ' arrived.' : ' cannot reach that destination.'));
    }
  }
  this.scenario.district.npcs.forEach(npc => {
    var unit = this.people.get(npc.id);
    if (!unit || unit.bellmarchMoving) return;
    if (this.state.escort === npc.id && this.party[0].isAlive()) {
      var hero = this.party[0];
      var nearby = this.grid.neighbours(hero.gridRow,hero.gridCol)
        .find(tile => tile.terrain.passable && !tile.unit);
      if (nearby && this.grid.targetDistance(this.grid.getTile(unit.gridRow,unit.gridCol),
          this.grid.getTile(hero.gridRow,hero.gridCol)) > 1) this.step(unit,[nearby.row,nearby.col]);
      return;
    }
    var target = this.scenario.district.anchors[bellmarchStop(npc,this.state)]?.cell;
    if (!target || this.grid.getTile(...target).unit && this.grid.getTile(...target).unit !== unit) return;
    this.step(unit,target);
  });
  var leader = this.party[this.selection.values().next().value];
  if (leader?.bellmarchMoving && this.scene?.engine) {
    var camera = this.scene.camera;
    BABYLON.Vector3.LerpToRef(camera.target,this.scene.gridToWorld(leader.gridRow,leader.gridCol),.45,camera.target);
  }
  this.refresh();
};

BellmarchSession.prototype.updateGate = function () {
  var open = bellmarchAudienceOpen(this.scenario,this.state);
  if (this.gateOpen === open) return;
  this.gateOpen = open;
  var gate = this.grid.market.features.find(entry => entry.id === 'bellmarch-audience-gate');
  if (gate?.hp) {
    gate.locked = !open;
    gate.egressOnly = !open;
    this.scene?.renderMarketFeatures(this.grid,[gate.id]);
  }
  if (this.audio?.state === 'running') {
    [220,331,528].forEach((frequency,index) => {
      var start = this.audio.currentTime + index * .04;
      var tone = this.audio.createOscillator();
      var gain = this.audio.createGain();
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(.045 / (index + 1),start);
      gain.gain.exponentialRampToValueAtTime(.0001,start + 1.6);
      tone.connect(gain).connect(this.audio.destination);
      tone.start(start);
      tone.stop(start + 1.6);
    });
  }
  this.message(open ? 'The estate bell rings. The audience gate opens.' : 'The estate bell signals the end of audience hours.');
};

BellmarchSession.prototype.armBell = function () {
  if (!this.audio && typeof AudioContext !== 'undefined') this.audio = new AudioContext();
  if (this.audio?.state === 'suspended') this.audio.resume().catch(() => {});
};

BellmarchSession.prototype.near = function (cell, protagonist = true) {
  var tile = cell && this.grid.getTile(...cell);
  return !!tile && this.party.some((unit,index) => (!protagonist || index === 0) && unit.isAlive() &&
    this.grid.targetDistance(this.grid.getTile(unit.gridRow,unit.gridCol),tile) <= 2 &&
    (bellmarchAt([unit.gridRow,unit.gridCol],cell) ||
      this.grid.shotProfile(unit.gridRow,unit.gridCol,...cell,false).visible));
};

BellmarchSession.prototype.questNode = function () {
  var quest = this.scenario.district.quest;
  return quest.nodes.find(node => node.id === this.state.node);
};

BellmarchSession.prototype.shopAvailable = function () {
  var luna = this.people.get('merchant-luna');
  var scheduled = this.scenario.district.npcs.find(npc => npc.id === 'merchant-luna');
  var market = this.scenario.district.anchors.market?.cell;
  return !!luna && scheduled && bellmarchStop(scheduled,this.state) === 'market' &&
    bellmarchAt([luna.gridRow,luna.gridCol],market) && this.near(market,false);
};

BellmarchSession.prototype.nearbyOpenings = function () {
  return this.grid.market.features.filter(feature => {
    if (feature.hp <= 0 || !(feature.kind === 'door' && !feature.locked && typeof feature.closed === 'boolean' ||
        feature.kind === 'window' && typeof feature.shuttered === 'boolean')) return false;
    const [dr,dc] = MARKET_DIRECTIONS[feature.direction];
    return this.party.some(unit => unit.isAlive() && (
      unit.gridRow === feature.row && unit.gridCol === feature.col ||
      unit.gridRow === feature.row + dr && unit.gridCol === feature.col + dc));
  });
};

BellmarchSession.prototype.message = function (message) {
  var line = bellmarchTime(this.state.minute) + ' · ' + message;
  if (this.events.at(-1) === line) return;
  this.events.push(line);
  if (this.events.length > 60) this.events.shift();
  this.renderEvents();
};

BellmarchSession.prototype.renderEvents = function () {
  var log = document.getElementById('bellmarch-message');
  var atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 12;
  log.replaceChildren(...this.events.map(line => {
    var item = document.createElement('li');
    item.textContent = line;
    return item;
  }));
  if (atEnd) log.scrollTop = log.scrollHeight;
};

BellmarchSession.prototype.refresh = function () {
  var find = id => document.getElementById(id);
  var minute = this.state.minute % BELLMARCH_DAY;
  lightMarketSquare(this.scene || {},minute);
  var time = 'Day ' + (Math.floor(this.state.minute / BELLMARCH_DAY) + 1) + ' · ' + bellmarchTime(this.state.minute);
  if (find('bellmarch-time').textContent !== time) find('bellmarch-time').textContent = time;
  var node = this.questNode();
  if (node.expires !== undefined && this.state.minute >= node.expires && node.expiredNext) {
    this.state.node = node.expiredNext;
    this.message('The previous appointment expired.');
    node = this.questNode();
  }
  var anchor = this.scenario.district.anchors[node.anchor];
  var ready = bellmarchQuestReady(node,this.state);
  var text = anchor ? 'A Dusk Audience · ' + anchor.name +
    (node.start !== undefined ? ' · ' + bellmarchTime(node.start) + '–' + bellmarchTime(node.end) : '') +
    (ready || node.start === undefined ? '' : ' · Next window ' + bellmarchTime(bellmarchNextWindow(this.state.minute,node.start))) +
    (node.expires === undefined ? '' : ' · Deadline day ' + (Math.floor(node.expires / BELLMARCH_DAY) + 1) +
      ' at ' + bellmarchTime(node.expires)) : node.text;
  if (find('bellmarch-journal').textContent !== text) find('bellmarch-journal').textContent = text;
  find('bellmarch-interact').disabled = this.paused || !(this.watchDeskFallback() ||
    anchor && ready && this.near(anchor.cell));
  const openings = this.nearbyOpenings();
  const picker = find('bellmarch-opening');
  const signature = openings.map(feature => feature.id + ':' + (feature.kind === 'door' ? feature.closed : feature.shuttered)).join('|');
  if (picker.dataset.openings !== signature) {
    const previous = picker.value;
    picker.replaceChildren(...openings.map(feature => new Option(
      ((feature.kind === 'door' ? feature.closed : feature.shuttered) ? 'Open ' : 'Close ') +
      (feature.kind === 'door' ? 'door' : 'shutters') + ' · ' + feature.row + ', ' + feature.col,feature.id)));
    if (openings.some(feature => feature.id === previous)) picker.value = previous;
    picker.dataset.openings = signature;
  }
  picker.hidden = find('bellmarch-operate-opening').hidden = !openings.length;
  find('bellmarch-operate-opening').disabled = this.paused || this.routes.size > 0;
  find('bellmarch-shop').hidden = !this.shopAvailable();
  find('bellmarch-wait').disabled = !!this.routes.size || this.paused;
  var disturbance = this.scenario.district.anchors.disturbance?.cell;
  find('bellmarch-fight').hidden = !!this.state.cleared.market || !this.near(disturbance,false);
  find('bellmarch-story').hidden = !this.game.story || node.id !== 'complete';
};

BellmarchSession.prototype.watchDeskFallback = function () {
  return this.game.npc?.getQuest('dusk-audience')?.fallbackActive &&
    ['market-lead','archive-record'].includes(this.state.node) &&
    this.scenario.district.quest.nodes.some(node => node.id === 'dusk-gate') &&
    this.near(this.scenario.district.anchors.watch?.cell);
};

BellmarchSession.prototype.interact = function () {
  if (this.watchDeskFallback()) {
    this.state.node = 'dusk-gate';
    this.message('The Watch Station desk holds a note. The estate audience gate opens from 18:00 to 20:00.');
    this.refresh();
    return;
  }
  var node = this.questNode(), anchor = this.scenario.district.anchors[node.anchor];
  if (!anchor || !this.near(anchor.cell) || !bellmarchQuestReady(node,this.state)) return;
  var speaker = this.people.get(node.npc);
  var present = speaker && this.near([speaker.gridRow,speaker.gridCol]);
  if (node.npc && !present && !this.state.npcs[node.npc]?.dead &&
      !(this.state.npcs[node.npc]?.recoverUntil > this.state.minute)) {
    this.message('The speaker is still on the way.'); return;
  }
  if (node.kind === 'escort') {
    if (!speaker || !present) { this.message('Bring the escort to ' + anchor.name + '.'); return; }
  }
  if (node.kind === 'trade') {
    if (!this.shopAvailable()) return;
    this.paused = true;
    this.game.visitSupplyShop(() => {
      advanceBellmarchQuest(this.scenario,this.state);
      this.game.ui.showScreen('screen-bellmarch');
      this.paused = false;
      this.refresh();
    });
    return;
  }
  var dialog = document.getElementById('bellmarch-dialog');
  var body = document.getElementById('bellmarch-dialog-text');
  var choices = document.getElementById('bellmarch-dialog-choices');
  var lines = node.kind === 'scene' ? node.cues : [present ? node.text : node.fallback || node.text];
  var step = 0;
  this.paused = true;
  dialog.onclose = () => { this.paused = false; this.lastTick = performance.now(); this.refresh(); };
  function button(label, action) {
    var entry = document.createElement('button');
    entry.textContent = label;
    entry.onclick = action;
    choices.append(entry);
  }
  var paint = () => {
    body.textContent = lines[step] || anchor.name;
    choices.replaceChildren();
    if (step < lines.length - 1) button('Continue',() => { step++; paint(); });
    else (node.choices?.length ? node.choices : [{label:'Continue'}]).forEach((choice,index) =>
      button(choice.label,() => {
        if (advanceBellmarchQuest(this.scenario,this.state,index) && node.kind === 'escort') delete this.state.escort;
        this.message(lines.at(-1) || anchor.name);
        dialog.close();
      }));
    button('Close',() => dialog.close());
  };
  paint();
  dialog.showModal();
};
