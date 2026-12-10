function setDialoguePortrait(screen,id) {
  var image = screen?.querySelector('[data-npc-portrait]');
  if (!image) return;
  var frame = image.parentElement;
  frame.classList.add('hidden');
  image.onload = image.onerror = null;
  image.removeAttribute('src');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id || '')) return;
  image.onload = () => frame.classList.remove('hidden');
  image.onerror = () => frame.classList.add('hidden');
  image.src = 'portraits/'+id+'.png';
}

/* jshint esversion: 6 */
'use strict';

const LUNA_STOCK = {
  'healing-potion': { price: 6, quantity: 5 },
  'lockpick-kit': { price: 10, quantity: 2 },
};

function buySupply(game, unit, item) {
  var offer = Object.hasOwn(LUNA_STOCK, item) && LUNA_STOCK[item];
  if (!offer || ![game.player].concat(game.allies).includes(unit)) return false;
  var stock = game.supplyStock?.[item] ?? offer.quantity;
  if (!Number.isSafeInteger(stock) || stock < 1 || game.gold < offer.price) return false;
  (game.supplyStock ||= {})[item] = stock - 1;
  game.gold -= offer.price;
  unit.inventory.push(item);
  return true;
}

function transferSupply(from, to, item, loot) {
  if (item === 'stillbell' || loot?.isBound(item)) return false;
  var index = from.indexOf(item);
  if (index < 0 || from === to) return false;
  to.push(from.splice(index, 1)[0]);
  return true;
}

function sellSupply(game,unit,item) {
  if (![game.player].concat(game.allies).includes(unit) || !game.loot) return false;
  const sale = game.loot.sellItem(game.gold,unit.inventory,item);
  if (!sale.ok) return false;
  game.gold = sale.gold;
  if (Object.hasOwn(LUNA_STOCK,item)) {
    (game.supplyStock ||= {})[item] = (game.supplyStock[item] ?? LUNA_STOCK[item].quantity) + 1;
  }
  return true;
}

function equipInventoryItem(game, unit, itemId) {
  var item = game.loot && game.loot.getItem(itemId);
  var index = unit.inventory.indexOf(itemId);
  if (!item || !item.slot || index < 0) return false;
  if (unit.equipped[item.slot]) unit.inventory.push(unit.equipped[item.slot]);
  unit.inventory.splice(index, 1);
  unit.equipped[item.slot] = itemId;
  unit.loot = game.loot;
  unit._buildStats();
  return true;
}

function unequipInventoryItem(game, unit, slot) {
  if (!unit.equipped[slot]) return false;
  unit.inventory.push(unit.equipped[slot]);
  delete unit.equipped[slot];
  unit._buildStats();
  return true;
}

function showSupplyShop(game, onClose) {
  var screen = document.getElementById('screen-npc-dialogue');
  var choices = screen.querySelector('[data-npc-choices]');
  var description = screen.querySelector('[data-npc-text]');
  var merchant = game.npc.getNPC('merchant-luna');
  var members = [game.player].concat(game.allies);
  var unit = members[0];
  var member = document.createElement('select');
  member.setAttribute('aria-label', 'Inventory owner');
  members.forEach((character, index) => member.add(new Option(character.name, index)));
  member.onchange = function () { unit = members[Number(member.value)]; render(); };
  screen.querySelector('[data-npc-name]').textContent = merchant.name;
  screen.querySelector('[data-npc-title]').textContent = merchant.title;
  description.style.opacity = '1';
  setDialoguePortrait(screen,'merchant-luna');
  game.ui.showScreen('screen-npc-dialogue');

  function button(label, action, disabled = false) {
    var entry = document.createElement('button');
    entry.className = 'npc-choice-btn';
    entry.textContent = label;
    entry.disabled = disabled;
    entry.onclick = action;
    choices.appendChild(entry);
  }

  function render() {
    description.textContent = game.gold + ' gold · ' + unit.inventory.length +
      ' carried items · ' + game.stash.length + ' items in the party stash';
    choices.replaceChildren(member);
    Object.entries(LUNA_STOCK).forEach(([item, offer]) => {
      var stock = game.supplyStock?.[item] ?? offer.quantity;
      button('Buy ' + worldItemName(item) + ' · ' + offer.price + ' gold · ' + stock + ' left',
        () => { buySupply(game, unit, item); render(); }, stock < 1 || game.gold < offer.price);
    });
    for (const item of new Set(unit.inventory)) {
      const name = game.loot?.getItem(item)?.name || worldItemName(item);
      if (!game.loot?.isBound(item)) button('Stash ' + name, () => { transferSupply(unit.inventory, game.stash, item,game.loot); render(); });
      if (game.loot?.canSell(item)) button('Sell ' + name + ' · ' + game.loot.getItem(item).sellPrice + ' gold',
        () => { sellSupply(game,unit,item); render(); });
      var gear = game.loot && game.loot.getItem(item);
      if (gear && gear.slot) {
        button('Equip ' + gear.name, () => { equipInventoryItem(game, unit, item); render(); });
      }
    }
    Object.keys(unit.equipped).forEach(slot => {
      var gear = game.loot && game.loot.getItem(unit.equipped[slot]);
      button('Unequip ' + (gear ? gear.name : unit.equipped[slot]),
        () => { unequipInventoryItem(game, unit, slot); render(); });
    });
    for (const item of new Set(game.stash)) {
      button('Withdraw ' + worldItemName(item), () => { transferSupply(game.stash, unit.inventory, item,game.loot); render(); });
    }
    button('Leave shop', onClose);
  }
  render();
}

// ═══════════════════════════════════════
//  NPC DIALOGUE UI — Rendering & Interaction
// ═══════════════════════════════════════
//
// Renders NPC dialogue trees with player choice options.
// Integrates with the existing GameUI system.

/**
 * Render NPC dialogue screen.
 * Called by GameUI.showScreen('screen-npc-dialogue')
 *
 * @param {GameUI} gameUI - The global GameUI instance
 * @param {NPCManager} npcManager - NPC dialogue manager
 * @param {string} npcId - Which NPC to talk to
 * @param {Function} onComplete - Callback when dialogue ends
 */
function showNPCDialogue(gameUI, npcManager, npcId, onComplete) {
  var npc = npcManager.getNPC(npcId);
  if (!npc) {
    if (onComplete) { onComplete(); }
    return;
  }

  var dialogueScreen = document.getElementById('screen-npc-dialogue');
  if (!dialogueScreen) {
    if (onComplete) { onComplete(); }
    return;
  }

  var npcNameEl = dialogueScreen.querySelector('[data-npc-name]');
  var npcTitleEl = dialogueScreen.querySelector('[data-npc-title]');
  var npcTextEl = dialogueScreen.querySelector('[data-npc-text]');
  var choicesContainer = dialogueScreen.querySelector('[data-npc-choices]');

  if (!npcNameEl || !npcTitleEl || !npcTextEl || !choicesContainer) {
    if (onComplete) { onComplete(); }
    return;
  }

  setDialoguePortrait(dialogueScreen,npcId);
  // Show screen
  gameUI.showScreen('screen-npc-dialogue');

  var currentNodeId = npc.firstMeet;
  var dialogueFinished = false;

  var renderDialogueNode = function (nodeId) {
    if (!nodeId) {
      dialogueFinished = true;
      if (onComplete) { onComplete(); }
      return;
    }

    var node = npcManager.getDialogueNode(npcId, nodeId);
    if (!node) {
      dialogueFinished = true;
      if (onComplete) { onComplete(); }
      return;
    }

    currentNodeId = nodeId;

    // Update NPC info
    npcNameEl.textContent = npc.name + (npc.emoji ? ' ' + npc.emoji : '');
    npcTitleEl.textContent = npc.title || '';

    // Fade in dialogue text
    npcTextEl.textContent = node.text || '';
    npcTextEl.style.opacity = '0';
    npcTextEl.style.transition = 'opacity 0.3s ease-out';
    setTimeout(function () {
      npcTextEl.style.opacity = '1';
    }, 10);

    // Render choice buttons
    choicesContainer.innerHTML = ''; // Clear previous choices
    if (node.choices && node.choices.length > 0) {
      node.choices.forEach(function (choice, idx) {
        var choiceBtn = document.createElement('button');
        choiceBtn.className = 'npc-choice-btn';
        choiceBtn.textContent = choice.text;
        choiceBtn.onclick = function (e) {
          e.preventDefault();
          var nextNodeId = npcManager.recordChoice(npcId, idx);
          renderDialogueNode(nextNodeId);
        };
        choicesContainer.appendChild(choiceBtn);
      });
    } else {
      // No more choices—dialogue ends
      var endBtn = document.createElement('button');
      endBtn.className = 'npc-choice-btn npc-choice-end';
      endBtn.textContent = 'End Conversation';
      endBtn.onclick = function (e) {
        e.preventDefault();
        dialogueFinished = true;
        if (onComplete) { onComplete(); }
      };
      choicesContainer.appendChild(endBtn);
    }
  };

  // Start dialogue from NPC's first meet point or current node
  renderDialogueNode(npcManager.getOpeningNode ? npcManager.getOpeningNode(npcId) : npc.firstMeet);
}

/**
 * Quick dialogue helper for displaying single-line NPC greetings.
 * Used when clicking on an NPC in the world.
 */
function showNPCGreeting(gameUI, npc) {
  var msg = npc.name + ' (' + npc.title + ')\n\n"Hello there!"';
  gameUI.showSimpleDialog(msg, function () {
    // User can click to start full dialogue
  });
}
