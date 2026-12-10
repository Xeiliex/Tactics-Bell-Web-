/* jshint esversion: 6 */
'use strict';

var STORY_LOOT_CATALOG = {
  items: {
    'raider-blade': { name: 'Raider blade', slot: 'weapon_r', statMods: { atk: 2 } },
    'raider-armor': { name: 'Raider armor', slot: 'armor', statMods: { def: 2, spd: -1 } }
  },
  lootTables: {
    enemy_valen_raider: { gold: { min: 2, max: 5 }, rolls: 1,
      pool: [{ itemId: 'raider-blade', weight: 1 }, { itemId: 'raider-armor', weight: 1 }, { weight: 2 }] }
  }
};

// ═══════════════════════════════════════
//  LOOT, INVENTORY, WEIGHT BANDS & SHOP
// ═══════════════════════════════════════

function LootManager(catalog) {
  this.catalog = catalog || { items: {}, lootTables: {}, loadBands: [] };
}

LootManager.prototype.getItem = function (itemId) {
  return (this.catalog.items && this.catalog.items[itemId]) || null;
};

/**
 * Deterministic loot roll.
 * @param {string} tableId
 * @param {function} [rng] - returns [0, 1); pass seeded RNG for replay/Godot parity
 */
LootManager.prototype.rollLootTable = function (tableId, rng) {
  var table = this.catalog.lootTables && this.catalog.lootTables[tableId];
  if (!table) { return { gold: 0, items: [] }; }

  var rand = (typeof rng === 'function') ? rng : Math.random;
  var minG = (table.gold && table.gold.min) || 0;
  var maxG = (table.gold && table.gold.max) || minG;
  var gold = minG + Math.floor(rand() * (maxG - minG + 1));

  var dropped = [];
  (table.guaranteed || []).forEach(function (entry) {
    dropped.push({ itemId: entry.itemId, qty: entry.qty || 1 });
  });

  var pool = table.pool || [];
  var totalWeight = pool.reduce(function (acc, p) { return acc + (p.weight || 0); }, 0);
  var numRolls = table.rolls || 0;

  for (var i = 0; i < numRolls && totalWeight > 0; i++) {
    var pick = rand() * totalWeight;
    var cursor = 0;
    for (var j = 0; j < pool.length; j++) {
      cursor += pool[j].weight || 0;
      if (pick <= cursor) {
        if (pool[j].itemId) {
          dropped.push({ itemId: pool[j].itemId, qty: pool[j].qty || 1 });
        }
        break;
      }
    }
  }
  return { gold: gold, items: dropped };
};

/** Add an item to an inventory array [{ itemId, qty }]. */
LootManager.prototype.addItem = function (inventory, itemId, qty) {
  var def = this.getItem(itemId);
  if (!def || !inventory) { return false; }
  qty = qty || 1;

  if (def.stackable) {
    for (var i = 0; i < inventory.length; i++) {
      if (inventory[i].itemId === itemId) {
        inventory[i].qty += qty;
        return true;
      }
    }
  }
  for (var n = 0; n < (def.stackable ? 1 : qty); n++) {
    inventory.push({ itemId: itemId, qty: def.stackable ? qty : 1 });
  }
  return true;
};

/** Remove an item (blocks removal of bound story items like the Stillbell). */
LootManager.prototype.removeItem = function (inventory, itemId, qty, allowBound) {
  var def = this.getItem(itemId);
  if (!def || !inventory) { return false; }
  if (def.bound && !allowBound) { return false; }
  qty = qty || 1;

  for (var i = 0; i < inventory.length; i++) {
    if (inventory[i].itemId === itemId) {
      if (inventory[i].qty > qty) {
        inventory[i].qty -= qty;
      } else {
        inventory.splice(i, 1);
      }
      return true;
    }
  }
  return false;
};

/** Transfer between character inventory and shared party stash. */
LootManager.prototype.transferItem = function (fromInv, toInv, itemId, qty) {
  if (!this.removeItem(fromInv, itemId, qty, false)) { return false; }
  return this.addItem(toInv, itemId, qty);
};

/** Buy / Sell helpers for Luna's Wayfare Market. */
LootManager.prototype.buyItem = function (partyGold, targetInv, itemId, qty) {
  var def = this.getItem(itemId);
  qty = qty || 1;
  if (!def || !def.buyPrice) { return { ok: false, gold: partyGold, reason: 'not_for_sale' }; }
  var cost = def.buyPrice * qty;
  if (partyGold < cost) { return { ok: false, gold: partyGold, reason: 'insufficient_gold' }; }
  this.addItem(targetInv, itemId, qty);
  return { ok: true, gold: partyGold - cost };
};

LootManager.prototype.sellItem = function (partyGold, sourceInv, itemId, qty) {
  var def = this.getItem(itemId);
  qty = qty || 1;
  if (!def || def.unsellable || def.bound) { return { ok: false, gold: partyGold, reason: 'unsellable' }; }
  if (!this.removeItem(sourceInv, itemId, qty, false)) { return { ok: false, gold: partyGold, reason: 'not_owned' }; }
  return { ok: true, gold: partyGold + ((def.sellPrice || 0) * qty) };
};

/**
 * Compute carried weight and Workstream 4 load band (movement, noise, weak ice).
 * @param {Array} inventory - [{ itemId, qty }]
 * @param {Object} equipped - { weapon_r: 'iron-arming-sword', armor: '...', ... }
 */
LootManager.prototype.calculateLoad = function (inventory, equipped) {
  var totalKg = 0;
  var self = this;

  (inventory || []).forEach(function (slot) {
    var def = self.getItem(slot.itemId);
    if (def) { totalKg += (def.weightKg || 0) * (slot.qty || 1); }
  });

  if (equipped) {
    for (var slotKey in equipped) {
      if (equipped.hasOwnProperty(slotKey) && equipped[slotKey]) {
        var eqDef = self.getItem(equipped[slotKey]);
        if (eqDef) { totalKg += (eqDef.weightKg || 0); }
      }
    }
  }

  var bands = this.catalog.loadBands || [];
  var activeBand = bands[bands.length - 1] || { id: 'light', movePenalty: 0, noiseBonus: 0, iceBreakRisk: false };
  for (var i = 0; i < bands.length; i++) {
    if (totalKg <= bands[i].maxKg) {
      activeBand = bands[i];
      break;
    }
  }

  return {
    carriedKg: Math.round(totalKg * 100) / 100,
    band: activeBand.id,
    movePenalty: activeBand.movePenalty,
    noiseBonus: activeBand.noiseBonus,
    iceBreakRisk: activeBand.iceBreakRisk
  };
};