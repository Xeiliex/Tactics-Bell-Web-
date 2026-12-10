'use strict';

const WORLD_RUMORS = {
  'rumor-unquiet-ruin': {
    id:'rumor-unquiet-ruin',source:'tavern-brennan',location:'hillside-ruin',
    requiresFlag:'bellmarchStakesKnown',text:'Brennan marked a trail back to the hillside ruin.'
  },
  'rumor-south-bridge-crates': {
    id:'rumor-south-bridge-crates',source:'survivor-tomas',location:'south-bridge',
    text:'Tomas saw crates hidden beneath the south bridge.'
  }
};

function RumorManager(game) {
  this.game = game;
  this.heard = new Set();
}

RumorManager.prototype.isAvailable = function (rumor) {
  return !!rumor && this.game.npc.isNPCAlive(rumor.source) &&
    (!rumor.requiresFlag || this.game.npc.hasFlag(rumor.requiresFlag));
};

RumorManager.prototype.hearRumor = function (id) {
  if (!Object.hasOwn(WORLD_RUMORS,id) || !this.isAvailable(WORLD_RUMORS[id])) return false;
  this.heard.add(id);
  return true;
};

RumorManager.prototype.getVisibleRumorsForLocation = function (location) {
  return [...this.heard].map(id => WORLD_RUMORS[id]).filter(rumor =>
    this.isAvailable(rumor) && (location === undefined || rumor.location === location));
};

RumorManager.prototype.syncWithNPCDeaths = function () {
  for (const id of this.heard) {
    if (this.game.npc.isNPCDead(WORLD_RUMORS[id].source)) this.heard.delete(id);
  }
};

RumorManager.prototype.saveState = function () { return [...this.heard]; };
RumorManager.prototype.loadState = function (saved) {
  this.heard = new Set(Array.isArray(saved) ? saved.filter(id => Object.hasOwn(WORLD_RUMORS,id)) : []);
  this.syncWithNPCDeaths();
};
