'use strict';

var DEFAULT_LOOT_CATALOG = {
  items: {
    "raider-blade": {"name":"Raider blade","slot":"weapon_r","statMods":{"atk":2}},
    "raider-armor": {"name":"Raider armor","slot":"armor","statMods":{"def":2,"spd":-1}},
    'healing-potion': {id:'healing-potion', name:'Healing potion', weightKg:.25, buyPrice:6, sellPrice:3},
    'lockpick-kit': {id:'lockpick-kit', name:'Lockpick kit', weightKg:.5, buyPrice:10, sellPrice:5},
    stillbell: {id:'stillbell', name:'Stillbell', weightKg:1, bound:true},
    'bram-dice-chit': {id:'bram-dice-chit', name:'Bram’s dice chit', weightKg:.05, unsellable:true},
    'kess-ring': {id:'kess-ring', name:'Kess’s ring', weightKg:.05, unsellable:true},
    'dorn-harness-plate': {id:'dorn-harness-plate', name:'Dorn’s harness plate', weightKg:.4, unsellable:true},
    'key:keep-screen': {id:'key:keep-screen',name:'Keep gate key',weightKg:.1,unsellable:true},
    'key:cave-gate': {id:'key:cave-gate',name:'Cave gate key',weightKg:.1,unsellable:true}
  },
  lootTables: {
    "enemy_valen_raider": {"gold":{"min":2,"max":5},"rolls":1,"pool":[{"itemId":"raider-blade","weight":1},{"itemId":"raider-armor","weight":1},{"weight":2}]},
    chest_market_supply: {gold:{min:10,max:25},guaranteed:[{itemId:'healing-potion'}],
      rolls:1,pool:[{itemId:'lockpick-kit',weight:1},{weight:3}]},
    ruin_fallen_crew: {gold:{min:25,max:25},
      guaranteed:[{itemId:'bram-dice-chit'},{itemId:'kess-ring'},{itemId:'dorn-harness-plate'}]}
  },
  loadBands: [
    {id:'light',maxKg:12,movePenalty:0,noiseBonus:0,iceBreakRisk:false},
    {id:'medium',maxKg:25,movePenalty:0,noiseBonus:1,iceBreakRisk:false},
    {id:'heavy',maxKg:null,movePenalty:1,noiseBonus:2,iceBreakRisk:true}
  ]
};

function LootManager(catalog) {
  this.catalog = DEFAULT_LOOT_CATALOG;
  if (catalog) this.loadCatalog(catalog);
}

LootManager.prototype.loadCatalog = function (catalog) {
  if (!catalog || !catalog.items || !Array.isArray(catalog.loadBands)) return false;
  this.catalog = catalog;
  return true;
};

LootManager.prototype.getItem = function (id) {
  return Object.hasOwn(this.catalog.items,id) ? this.catalog.items[id] : null;
};

LootManager.prototype.isBound = function (id) {
  return this.getItem(id)?.bound === true || DEFAULT_LOOT_CATALOG.items[id]?.bound === true;
};

LootManager.prototype.canSell = function (id) {
  const item = this.getItem(id);
  return !!item && !item.unsellable && !this.isBound(id) && item.sellPrice > 0;
};

LootManager.prototype.addItem = function (inventory,id,quantity = 1) {
  if (!this.getItem(id) || !Array.isArray(inventory) || !Number.isSafeInteger(quantity) || quantity < 1) return false;
  for (let n = 0; n < quantity; n++) inventory.push(id);
  return true;
};

LootManager.prototype.removeItem = function (inventory,id,quantity = 1) {
  if (!Array.isArray(inventory) || this.isBound(id) || !Number.isSafeInteger(quantity) || quantity < 1 ||
      inventory.filter(item => item === id).length < quantity) return false;
  for (let n = 0; n < quantity; n++) inventory.splice(inventory.indexOf(id),1);
  return true;
};

LootManager.prototype.transferItem = function (source,target,id,quantity = 1) {
  if (source === target || !Array.isArray(target) || !this.getItem(id) || !this.removeItem(source,id,quantity)) return false;
  return this.addItem(target,id,quantity);
};

LootManager.prototype.buyItem = function (gold,inventory,id,quantity = 1) {
  const price = this.getItem(id)?.buyPrice;
  const cost = price * quantity;
  if (!(price > 0) || !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isFinite(gold) ||
      gold < cost || !this.addItem(inventory,id,quantity)) return {ok:false,gold};
  return {ok:true,gold:gold - cost};
};

LootManager.prototype.sellItem = function (gold,inventory,id,quantity = 1) {
  if (!this.canSell(id) || !Number.isFinite(gold) || !this.removeItem(inventory,id,quantity)) return {ok:false,gold};
  return {ok:true,gold:gold + this.getItem(id).sellPrice * quantity};
};

LootManager.prototype.rollLootTable = function (id,rng = Math.random) {
  const table = this.catalog.lootTables?.[id];
  if (!table) return {gold:0,items:[]};
  const min = table.gold?.min ?? 0;
  const max = table.gold?.max ?? min;
  const gold = min + Math.floor(rng() * (max - min + 1));
  const items = [];
  for (const entry of table.guaranteed || []) this.addItem(items,entry.itemId,entry.qty ?? 1);
  const pool = table.pool || [];
  const total = pool.reduce((sum,entry) => sum + entry.weight,0);
  for (let count = 0; count < (table.rolls || 0) && total > 0; count++) {
    let pick = rng() * total;
    for (const entry of pool) {
      pick -= entry.weight;
      if (pick < 0) {
        if (entry.itemId) this.addItem(items,entry.itemId,entry.qty ?? 1);
        break;
      }
    }
  }
  return {gold,items};
};

LootManager.prototype.calculateLoad = function (inventory,equipped) {
  const weight = (inventory || []).concat(Object.values(equipped || {})).reduce((total,id) =>
    total + (this.getItem(id)?.weightKg ?? 0),0);
  const bands = this.catalog.loadBands;
  const band = bands.find(entry => entry.maxKg === null || weight <= entry.maxKg) || bands.at(-1) || DEFAULT_LOOT_CATALOG.loadBands[0];
  return {carriedKg:Math.round(weight * 100) / 100,band:band.id,movePenalty:band.movePenalty,
    noiseBonus:band.noiseBonus,iceBreakRisk:band.iceBreakRisk};
};
