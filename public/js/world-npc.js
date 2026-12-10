/* jshint esversion: 6 */
'use strict';

// ═══════════════════════════════════════
//  WORLD NPCs — Branching Dialogue System
// ═══════════════════════════════════════
//
// Defines NPC characters encountered in towns and hubs.
// Each NPC has a dialogue tree with branching choices that can
// unlock new dialogue nodes and trigger world events.
//
// Structure:
//   {
//     id: unique identifier
//     name: display name
//     title: role/title (Merchant, Guard, etc.)
//     location: where they appear (Town, Guild, etc.)
//     firstMeet: dialogue shown on first encounter
//     dialogue: dialogue tree { nodeId: { text, speaker, choices: [...] } }
//     state: { visited, choices: { nodeId: chosen_choice_idx } }
//     onChoice: { choiceId: callback function for side effects }
//   }

var WORLD_NPCS = {
  // ═══════════════════════════════════════
  //  BELLMARCH TOWN — Main Hub
  // ═══════════════════════════════════════

  'merchant-luna': {
    id: 'merchant-luna',
    name: 'Luna',
    title: 'Proprietor of the Wayfare Market',
    location: 'Bellmarch - Market Square',
    firstMeet: 'greeting',
    emoji: '🏪',
    dialogue: {
      'greeting': {
        speaker: 'Luna',
        text: 'Welcome to the Wayfare Market! You look like you\'ve been through quite the ordeal. Can I interest you in supplies, or do you have questions about what\'s been happening in town?',
        choices: [
          { text: 'Tell me about the cult threat', next: 'cult-threat' },
          { text: 'What supplies do you have?', next: 'supplies' },
          { text: 'Have you heard anything unusual?', next: 'rumors' },
          { text: 'Never mind', next: null }
        ]
      },
      'cult-threat': {
        speaker: 'Luna',
        text: 'Dark robes, strange symbols, talk of "awakening" something. They came to town three weeks ago, paying handsomely for rare components. Alchemist ingredients, ancient texts, things that don\'t sit right. The city guard captain didn\'t want to stir trouble, but I know trouble when I see it.',
        choices: [
          { text: 'Do you know who leads them?', next: 'cult-leader' },
          { text: 'What components did they buy?', next: 'cult-components' },
          { text: 'That\'s all I needed to know', next: null }
        ]
      },
      'cult-leader': {
        speaker: 'Luna',
        text: 'No face I recognized, but their leader—a woman in obsidian robes—came only once. The others call her the "Keeper." She went straight to the archive tower. That\'s the last anyone saw of her.',
        choices: [
          { text: 'Where is the archive tower?', next: 'tower-location' },
          { text: 'That\'s concerning. What else?', next: 'cult-threat' },
          { text: 'I\'ve heard enough', next: null }
        ]
      },
      'tower-location': {
        speaker: 'Luna',
        text: 'East side of town, past the guard station. You can\'t miss it—it\'s the tallest stone building, all ivy and dust. The city guard has it sealed now, after three people went in and never came out.',
        choices: [
          { text: 'Three people disappeared?', next: 'disappeared' },
          { text: 'Thank you for your help', next: null }
        ]
      },
      'disappeared': {
        speaker: 'Luna',
        text: 'Scholars, mostly. Came to study the old texts. Now the archive is off-limits. The guard captain said it\'s "structural damage," but everyone in town knows better. Something unholy happened in that tower.',
        choices: [
          { text: 'We\'ll investigate', next: null },
          { text: 'I need more time to think', next: null }
        ]
      },
      'cult-components': {
        speaker: 'Luna',
        text: 'Luminous crystals, moon sage, copper wire—the ingredients of ritual magic. What worries me most is they asked for black iron chains and something called "bell-resonance ash." They wanted everything by the new moon.',
        choices: [
          { text: 'Bell-resonance ash? That\'s alchemical, isn\'t it?', next: 'bell-ash' },
          { text: 'The new moon has already passed', next: 'new-moon' },
          { text: 'Interesting. Anything else?', next: null }
        ]
      },
      'bell-ash': {
        speaker: 'Luna',
        text: 'You\'d have to ask the alchemist, but as I understand it, it comes from burning something old. Something sacred. The fact that they\'re looking for it now...',
        choices: [
          { text: 'I need to find this alchemist', next: null },
          { text: 'What do you think they\'re planning?', next: null }
        ]
      },
      'new-moon': {
        speaker: 'Luna',
        text: 'Three days ago, yes. If their ritual needed to be completed by then, then it either already happened, or they\'re buying time. Either way, you need to move fast. The city guard is useless in this—they\'re either too scared or too bought.',
        choices: [
          { text: 'We\'ll handle it', next: null },
          { text: 'Is there anywhere I should start?', next: 'tower-location' }
        ]
      },
      'supplies': {
        speaker: 'Luna',
        text: 'I have potions, herbs, rope, and tools. Prices are fair, and I offer a 10% discount to those fighting the darkness. What do you need?',
        choices: [
          { text: 'What\'s your best healing potion?', next: 'potions' },
          { text: 'Never mind shopping', next: null }
        ]
      },
      'potions': {
        speaker: 'Luna',
        text: 'The Vitality Elixir is my pride—restores half max HP in one gulp. Pricey, but worth every coin in a tight spot. I also stock Restorative Salts for smaller wounds.',
        choices: [
          { text: 'I\'ll take what you have', next: null },
          { text: 'Too expensive for now', next: null }
        ]
      },
      'rumors': {
        speaker: 'Luna',
        text: 'The usual market chatter—bandits on the roads, monsters in the forest. But lately? Whispers of something stirring in the old places. People say the Tactics Bell itself is resonating at night, though no one\'s rung it. That\'s the kind of thing that makes an old merchant nervous.',
        choices: [
          { text: 'The Bell is resonating on its own?', next: 'bell-resonance' },
          { text: 'What do people say is causing it?', next: 'bell-cause' },
          { text: 'I\'ve heard enough', next: null }
        ]
      },
      'bell-resonance': {
        speaker: 'Luna',
        text: 'Haven\'t heard it myself—it\'s said to happen only after moonrise, in the Archive Tower square. A low hum, like the Bell is singing to something. Or something is singing to it.',
        choices: [
          { text: 'I need to visit that tower', next: 'tower-location' },
          { text: 'That\'s disturbing', next: null }
        ]
      },
      'bell-cause': {
        speaker: 'Luna',
        text: 'The old scholars say it\'s reacting to dark magic. That the cult isn\'t just studying the Bell—they\'re trying to corrupt it. If that happens, the Bell\'s ancient protective magic could be twisted into something terrible.',
        choices: [
          { text: 'We need to stop them', next: null },
          { text: 'Is there anything else I should know?', next: 'rumors' }
        ]
      },
      'tomas-saved': {
        speaker: 'Luna',
        text: 'Tomas made it here alive. I will find him a safe room and a hot meal; nobody who escaped Alderbrook should have to face the night alone.',
        choices: [{ text: 'Thank you, Luna.', next: 'greeting' }]
      },
      'tomas-dead': {
        speaker: 'Luna',
        text: 'I heard Tomas was lost in the Alderbrook fire. I will keep a place for him in the refuge all the same. The living need somewhere to grieve.',
        choices: [{ text: 'We will remember him.', next: 'greeting' }]
      }
    },
    state: { visited: false, choices: {} },
    onChoice: {
      // No special side effects yet; dialogue is purely informational
    }
  },

  'captain-reis': {
    id: 'captain-reis',
    name: 'Captain Reis',
    title: 'Commander of the City Guard',
    location: 'Bellmarch - Guard Station',
    firstMeet: 'greeting',
    emoji: '🛡️',
    dialogue: {
      'greeting': {
        speaker: 'Captain Reis',
        text: 'State your business. If you\'re here about the archive tower, that\'s council business now, not mine. The guard can\'t help with... that sort of thing.',
        choices: [
          { text: 'What happened at the archive tower?', next: 'archive-locked' },
          { text: 'We\'re here to help. What do you need?', next: 'help-offer' },
          { text: 'Never mind', next: null }
        ]
      },
      'archive-locked': {
        speaker: 'Captain Reis',
        text: 'Locked by order of the city council. Structural damage—that\'s all I\'m at liberty to say. And before you ask, no, the guard won\'t be investigating further. We have orders.',
        choices: [
          { text: 'Orders from whom?', next: 'orders-from' },
          { text: 'Three people disappeared. That\'s not just structural damage', next: 'accusations' },
          { text: 'I understand. Thank you', next: null }
        ]
      },
      'orders-from': {
        speaker: 'Captain Reis',
        text: '...(He shifts uncomfortably) The council. They\'re... concerned about panic. About the city being thrown into chaos. So for now, that tower stays sealed, and we maintain order.',
        choices: [
          { text: 'Even if people are in danger?', next: 'accusations' },
          { text: 'I see', next: null }
        ]
      },
      'accusations': {
        speaker: 'Captain Reis',
        text: '(He lowers his voice) I know what you\'re thinking. And you\'re not wrong. But I can\'t send my people into that tower—not without understanding what\'s inside. If you\'re willing to investigate, I won\'t stop you. But it\'s not official, understand? For your protection and mine.',
        choices: [
          { text: 'What can you tell me about what happened?', next: 'tower-incident' },
          { text: 'We\'ll investigate without official backing', next: null }
        ]
      },
      'tower-incident': {
        speaker: 'Captain Reis',
        text: 'The first person to go in was Sage Elara—a scholar. Never came back. Two days later, two alchemist apprentices went to look for her. Same result. When we tried to send a search team, the door sealed shut—not by locks, but by what looked like solid stone. By morning, it opened again, but no one was inside.',
        choices: [
          { text: 'They vanished into thin air?', next: 'vanished' },
          { text: 'I\'ve heard enough to know we need to act', next: null }
        ]
      },
      'vanished': {
        speaker: 'Captain Reis',
        text: 'That\'s the working theory. Some of the younger guards swear they heard screaming from inside the tower that night, but by the time we got the doors open, silence. If you go in there, go prepared. Something in that tower is powerful, and it doesn\'t want to be disturbed.',
        choices: [
          { text: 'We\'ll be careful', next: null }
        ]
      },
      'help-offer': {
        speaker: 'Captain Reis',
        text: '(He studies you carefully) If you\'re serious, there are some supplies I can provide—a city guard insignia that might help you move around town freely, and a map of the archive tower\'s layout from the old town records. But I can\'t offer soldiers or official support. Not yet.',
        choices: [
          { text: 'The map would be useful', next: 'map-received' },
          { text: 'What about soldiers?', next: 'orders-from' },
          { text: 'The insignia is enough', next: 'insignia-received' }
        ]
      },
      'map-received': {
        speaker: 'Captain Reis',
        text: '(He hands you a rolled parchment) The tower has three levels above ground and one below. The archive is on the second floor. Watch yourselves down there.',
        choices: [
          { text: 'Thank you, Captain', next: null }
        ]
      },
      'insignia-received': {
        speaker: 'Captain Reis',
        text: '(He pins a small badge to your clothes) This will help you move through town without questions. Bring back what you find, and perhaps the council will reconsider its position.',
        choices: [
          { text: 'We will. Thank you', next: null }
        ]
      }
    },
    state: { visited: false, choices: {} },
    onChoice: {
      // Could trigger insignia or map rewards
    }
  },

  'keeper-vex': {
    id: 'keeper-vex',
    name: 'Keeper Vex',
    title: 'High Priestess of the Archive',
    location: 'Bellmarch - Archive Tower',
    firstMeet: 'confrontation',
    emoji: '📚',
    dialogue: {
      'confrontation': {
        speaker: 'Keeper Vex',
        text: 'Fools. You dare enter this sacred place? The ritual is nearly complete. The Bell\'s power flows through us now. You cannot stop what has already begun.',
        choices: [
          { text: 'What have you done with the scholars?', next: 'scholars' },
          { text: 'We\'re here to stop you', next: 'battle-ready' },
          { text: '(Back away)', next: null }
        ]
      },
      'scholars': {
        speaker: 'Keeper Vex',
        text: 'They are where they should be—part of the awakening. Their knowledge feeds the ritual now. Their bodies are merely vessels.',
        choices: [
          { text: 'You\'ve turned them into... sacrifices?', next: 'sacrifice' },
          { text: 'That\'s monstrous', next: 'battle-ready' }
        ]
      },
      'sacrifice': {
        speaker: 'Keeper Vex',
        text: 'Sacrifice? No, elevation. They understand now what we do—the Bells of this world are chains, binding humanity to weakness. We will break those chains, and from the darkness, something new will rise.',
        choices: [
          { text: 'Never. We\'ll save them', next: 'battle-ready' },
          { text: 'Tell me more about these Bells', next: 'bells-lore' }
        ]
      },
      'bells-lore': {
        speaker: 'Keeper Vex',
        text: 'The Bells were placed by the ancients—seven across Aressia. Each one contains a reservoir of power, locked away. For centuries, they\'ve been silent. But we have found the key. When this Bell rings with our will, it will unlock the others. And with them unlocked...',
        choices: [
          { text: 'The world will change', next: 'consequences' },
          { text: 'Enough! We\'re stopping you now', next: 'battle-ready' }
        ]
      },
      'consequences': {
        speaker: 'Keeper Vex',
        text: 'Chaos. Power. The death of the old order. Everything built on lies will crumble. We will offer those who survive a choice—join us, or be swept away by the tide of history.',
        choices: [
          { text: 'We refuse. Prepare to fight', next: 'battle-ready' }
        ]
      },
      'battle-ready': {
        speaker: 'Keeper Vex',
        text: 'Then you will join the scholars. Guards, seize them!',
        choices: [
          { text: '(Enter battle)', next: null }
        ]
      }
    },
    state: { visited: false, choices: {} },
    onChoice: {
      // Could trigger battle start or story events
    }
  },

  // ═══════════════════════════════════════
  //  STORY COMPANIONS — Party Members
  // ═══════════════════════════════════════

  'ally-sareth': {
    id: 'ally-sareth',
    name: 'Sareth',
    title: 'Ranger and Trusted Companion',
    location: 'Party Camp',
    firstMeet: 'campfire',
    emoji: '🏹',
    dialogue: {
      'campfire': {
        speaker: 'Sareth',
        text: 'You handled that battle well back there. I haven\'t seen tactics like that in a long while. Where did you learn to fight like that?',
        choices: [
          { text: 'I had a good teacher', next: 'mentor' },
          { text: 'Trial and error, mostly', next: 'survival' },
          { text: 'I\'d rather not say', next: null }
        ]
      },
      'mentor': {
        speaker: 'Sareth',
        text: 'Must have been someone exceptional. The way you positioned your units, used the terrain... that\'s the sign of real experience. We\'ll need that if we\'re going to face what\'s coming.',
        choices: [
          { text: 'What do you think we\'re facing?', next: 'dark-force' },
          { text: 'I had a good teacher', next: null }
        ]
      },
      'survival': {
        speaker: 'Sareth',
        text: 'The best lessons often come from staying alive. I respect that. It means you\'ll adapt to what\'s ahead, whatever it may be.',
        choices: [
          { text: 'What do you think we\'re facing?', next: 'dark-force' }
        ]
      },
      'dark-force': {
        speaker: 'Sareth',
        text: 'The goblins spoke of a "Great Dark" and whispered prayers in a language I didn\'t recognize. Add that to what Luna told us in town—this cult isn\'t just random bandits. They\'re organized. They have a goal.',
        choices: [
          { text: 'The Tactics Bell', next: 'bell-purpose' },
          { text: 'What if we\'re in over our heads?', next: 'doubt' }
        ]
      },
      'bell-purpose': {
        speaker: 'Sareth',
        text: 'The Bell is said to be the source of tactics themselves—some ancient magic that lets strategists see possibilities beyond normal sight. If the cult could harness that, twist it to their will...',
        choices: [
          { text: 'We have to protect it', next: null },
          { text: 'What gives you that history?', next: null }
        ]
      },
      'doubt': {
        speaker: 'Sareth',
        text: 'Maybe. But I\'ve fought worse odds. And I\'ve never seen someone lead a group the way you do. I think we have a real chance if we trust each other. That\'s where true power comes from—not from artifacts or magic, but from standing together.',
        choices: [
          { text: 'Then let\'s make sure no one falls', next: null }
        ]
      },
      'origin-reveal': {
        speaker: 'Sareth',
        text: 'The Bell called to you because it remembers your bloodline, Alina. I knew the old songs as a child, but I hid what they meant. I should have told you before Alderbrook.',
        choices: [
          { text: 'Tell me everything', next: 'origin-truth' },
          { text: 'You can tell me when you are ready', next: null }
        ]
      },
      'origin-truth': {
        speaker: 'Sareth',
        text: 'Your mother was the last keeper of the first Bell. The origin songs say its bearer can hear every other Bell—but the power answers only when it chooses. I stayed beside you to keep that truth from becoming a target.',
        choices: [
          { text: 'We face it together', next: null }
        ]
      }
    },
    state: { visited: false, choices: {} },
    onChoice: {
      'Tell me everything': function (game) {
        game.npc.getNPCState('ally-sareth').originRevealed = true;
      }
    }
  },

  'ally-vespera': {
    id: 'ally-vespera',
    name: 'Vespera',
    title: 'Runaway witch',
    location: 'Party Camp',
    firstMeet: 'campfire',
    emoji: '🔥',
    dialogue: {
      campfire: {
        speaker: 'Vespera',
        text: 'Come to inspect the cracks in my armor, darling? The fire did a rather thorough job of making me look vulnerable.',
        choices: [
          { text: 'You pulled people out of the fire. I saw you.', next: 'wicked-charm' },
          { text: 'I still do not trust you.', next: 'cracked-armor' }
        ]
      },
      'wicked-charm': {
        speaker: 'Vespera',
        text: 'How inconveniently observant. Keep that between us and I may let you believe I have a heart.',
        choices: [
          { text: 'Your secret is safe with me.', next: null },
          { text: 'You are more than your act.', next: 'cracked-armor' }
        ]
      },
      'cracked-armor': {
        speaker: 'Vespera',
        text: 'Trust is an expensive thing. I learned to wear a smile like armor; it is harder to notice when the real armor is cracked.',
        choices: [
          { text: 'You do not have to face this alone.', next: null },
          { text: 'Keep your wicked charm. I will keep my guard up.', next: null }
        ]
      },
      'tomas-saved': {
        speaker: 'Vespera',
        text: 'Tomas made it out. Perhaps there is room in this little band for one more miracle.',
        choices: [{ text: 'You helped save him.', next: 'cracked-armor' }]
      },
      'tomas-dead': {
        speaker: 'Vespera',
        text: 'Tomas did not make it. I know what it is to be left behind in a fire. Do not mistake my silence for indifference.',
        choices: [{ text: 'You do not have to face this alone.', next: 'cracked-armor' }]
      }
    },
    state: { visited: false, choices: {} },
    onChoice: {
      'Your secret is safe with me.': function (game) {
        game.npc.getNPCState('ally-vespera').trust = true;
      },
      'You do not have to face this alone.': function (game) {
        game.npc.getNPCState('ally-vespera').trust = true;
      }
    }
  },

  'ally-garren': {
    id: 'ally-garren',
    name: 'Ser Garren',
    title: 'Oath-sworn knight',
    location: 'Party Camp',
    firstMeet: 'campfire',
    emoji: '🛡️',
    dialogue: {
      campfire: {
        speaker: 'Ser Garren',
        text: 'I have stood watch through worse nights, but not with so many unanswered questions. Ask what you need, Alina.',
        choices: [
          { text: 'Why do you stay with us?', next: 'oath' },
          { text: 'You should rest, Ser Garren.', next: null }
        ]
      },
      oath: {
        speaker: 'Ser Garren',
        text: 'My oath was meant to protect people, not a seal or a council. Alderbrook reminded me which side of that line I belong on.',
        choices: [
          { text: 'Then stand with us.', next: null }
        ]
      },
      'tomas-saved': {
        speaker: 'Ser Garren',
        text: 'Tomas is alive. Alderbrook has already taken enough from us; I will see that he reaches safer ground.',
        choices: [{ text: 'Your oath still matters.', next: 'oath' }]
      },
      'tomas-dead': {
        speaker: 'Ser Garren',
        text: 'I failed to bring Tomas out of the fire. I will carry that failure, and do better by the people who still need us.',
        choices: [{ text: 'Your oath still matters.', next: 'oath' }]
      }
    },
    state: { visited: false, choices: {} }
  },

  'survivor-tomas': {
    id: 'survivor-tomas',
    name: 'Tomas',
    title: 'Alderbrook survivor',
    location: 'Bellmarch - Refuge',
    firstMeet: 'greeting',
    emoji: '🧑‍🌾',
    dialogue: {
      greeting: {
        speaker: 'Tomas',
        text: 'I would not have made it out of Alderbrook without you. Bellmarch feels safe enough to breathe again.',
        choices: [{ text: 'You are safe here, Tomas.', next: null }]
      }
    },
    state: { visited: false, choices: {} }
  }
};

// ═══════════════════════════════════════
//  NPC MANAGER — State & Dialogue Flow
// ═══════════════════════════════════════

/**
 * Manages NPC dialogue trees, choices, and persistent state.
 * @param {object} game - The global game object
 */
var BACKGROUND_TO_ORIGIN = {
  soldier:'deserter', scholar:'archivist', wanderer:'courier',
  noble:'heir', outcast:'courier', mystic:'archivist'
};

function addWorldContact(id,name,title,location,text,choices = []) {
  WORLD_NPCS[id] = {id,name,title,location,firstMeet:'greeting',
    dialogue:{greeting:{speaker:name,text,choices}}};
  return WORLD_NPCS[id].dialogue;
}

var brennanDialogue = addWorldContact('tavern-brennan','Brennan','Innkeeper','Bellmarch - Tavern',
  'Drink if you want to. I have a few things to tell you if you have time to listen.',[
    {text:'Have you heard anything from the north ridge?',next:'ruin-rumor',requiresFlag:'bellmarchStakesKnown'},
    {text:'I should be going',next:null}
  ]);
brennanDialogue['ruin-rumor'] = {speaker:'Brennan',
  text:'Someone has been coming and going from the hillside ruin. I can show you the old trail on your map.',
  choices:[{text:'Mark the ruin on my map',next:'ruin-marked',grantRumor:'rumor-unquiet-ruin'}]};
brennanDialogue['ruin-marked'] = {speaker:'Brennan',text:'Follow the north ridge. Take care near the broken gallery.'};
addWorldContact('survivor-tomas','Tomas','Alderbrook survivor','Bellmarch - Market Square',
  'I saw crates stashed beneath the south bridge before the riders set the town on fire.',[
    {text:'Where exactly?',next:null,grantRumor:'rumor-south-bridge-crates'}]);
addWorldContact('factor-halden','Halden','Market factor','Bellmarch - Market Square',
  'The Alderbrook freight ledger never arrived. If you find it, bring it here.');
addWorldContact('kin-mina','Mina','Alderbrook resident','Bellmarch - Market Square',
  'Kess promised to send word if the road turned bad. Have you heard anything?');
addWorldContact('fence-fenn','Fenn','Secondhand dealer','Bellmarch - Market Square',
  'I trade in odds and ends. Families have first claim on anything I recognize.');
addWorldContact('kin-hilda','Hilda','Alderbrook resident','Bellmarch - Market Square',
  'Dorn kept his harness plate polished even when the rest of his kit was falling apart.');

var lunaDialogue = WORLD_NPCS['merchant-luna'].dialogue;
lunaDialogue.greeting.choices.push(
  {text:'How is Tomas?',next:'tomas-saved',requiresLife:['survivor-tomas','alive']},
  {text:'Did Tomas make it out?',next:'tomas-dead',requiresLife:['survivor-tomas','dead']});
lunaDialogue['tomas-saved'] = {speaker:'Luna',text:'He is here in the square. Give him time, then ask what he saw in Alderbrook.'};
lunaDialogue['tomas-dead'] = {speaker:'Luna',text:'I heard what happened. I will let his family know when I find them.'};

var originReveals = {
  deserter:'I deserted. There was no honor in the order I was given.',
  archivist:'I kept the old records. Someone wanted those records destroyed.',
  courier:'I carried messages between people who could not meet in public.',
  heir:'My family taught me what to say in a court and what to keep to myself.'
};
for (const [origin,line] of Object.entries(originReveals)) {
  const sareth = WORLD_NPCS['ally-sareth'].dialogue;
  sareth.campfire.choices.unshift({text:'Tell Sareth about your past',next:'reveal-' + origin,origin});
  sareth['reveal-' + origin] = {speaker:'{playerName}',text:line,origin,setFlag:'originRevealed'};
  const reis = WORLD_NPCS['captain-reis'].dialogue;
  reis.greeting.choices.unshift({text:'Tell Reis about your past',next:'origin-' + origin + '-reis',
    origin,requiresFlag:'originRevealed'});
  reis['origin-' + origin + '-reis'] = {speaker:'Captain Reis',text:'That explains why you noticed what the others missed.'};
}

function NPCManager(game) {
  this.game = game;
  this.npcState = {}; // Keyed by NPC ID: { current dialogue node, choices made, etc. }
  this.flags = {};
  this.quests = {
    'alderbrook-ledger': {status:'available',npc:'survivor-tomas'},
    'dusk-audience': {status:'active',npc:'captain-reis',description:'Speak to Captain Reis.',
      fallbackRoute:'Read the note on the Watch Station desk.'}
  };
  this._initializeNPCState();
}

NPCManager.prototype._resolveNpcId = function (npcId) {
  return npcId === 'sage-keeper' ? 'keeper-vex' : npcId;
};

NPCManager.prototype._getPlayerOrigin = function () {
  const raw = this.game?.playerOrigin || this.game?.player?.backgroundId;
  if (!raw) return null;
  const key = String(raw).toLowerCase();
  return BACKGROUND_TO_ORIGIN[key] || key;
};

NPCManager.prototype.setFlag = function (id,value = true) { this.flags[id] = value; };
NPCManager.prototype.hasFlag = function (id) { return this.flags[id] === true; };
NPCManager.prototype.getQuest = function (id) { return this.quests[id] || null; };
NPCManager.prototype.isNPCAlive = function (id) { return this.getNPCState(id)?.life === 'alive'; };
NPCManager.prototype.isNPCDead = function (id) { return this.getNPCState(id)?.life === 'dead'; };

NPCManager.prototype.markNPCSaved = function (id) {
  const state = this.getNPCState(id);
  if (!state || state.life === 'dead') return false;
  state.life = 'alive';
  state.saved = true;
  return true;
};

NPCManager.prototype.markNPCDead = function (id,reason) {
  const state = this.getNPCState(id);
  if (!state || state.life === 'dead') return false;
  state.life = 'dead';
  state.deathReason = reason;
  state.saved = false;
  state.dead = true;
  state.deathCause = reason || 'unknown';
  state.cause = reason;
  for (const quest of Object.values(this.quests)) {
    if (quest.npc !== this._resolveNpcId(id) || ['complete','skipped'].includes(quest.status)) continue;
    if (quest.fallbackRoute) {
      quest.fallbackActive = true;
      quest.description = quest.fallbackRoute;
    } else {
      quest.status = 'skipped';
      quest.skippedReason = 'npc_dead';
    }
  }
  this.game?.rumors?.syncWithNPCDeaths();
  return true;
};

NPCManager.prototype._initializeNPCState = function () {
  for (var npcId in WORLD_NPCS) {
    if (WORLD_NPCS.hasOwnProperty(npcId)) {
      var npc = WORLD_NPCS[npcId];
      this.npcState[npcId] = {
        visited: false,
        life: npcId === 'survivor-tomas' ? 'at_risk' : 'alive',
        currentNode: npc.firstMeet,
        choices: {},
        saved: false,
        dead: false
      };
    }
  }
};

/**
 * Start a dialogue with an NPC from a given node.
 * @param {string} npcId - NPC identifier
 * @param {string} nodeId - Dialogue node ID (defaults to NPC's firstMeet)
 * @returns {object} Dialogue node or null
 */
NPCManager.prototype.getDialogueNode = function (npcId, nodeId) {
  npcId = this._resolveNpcId(npcId);
  var npc = this.getNPC(npcId);
  if (!npc || !this.isNPCAlive(npcId)) { return null; }

  nodeId = nodeId || npc.firstMeet;
  var node = npc.dialogue[nodeId];

  if (node && (!node.origin || node.origin === this._getPlayerOrigin())) {
    this.npcState[npcId].currentNode = nodeId;
    this.npcState[npcId].visited = true;
    if (node.setFlag) this.setFlag(node.setFlag);
    const resolve = text => String(text || '').replace(/\{playerName\}/g,() => this.game?.player?.name || 'Alina');
    return {...node,speaker:resolve(node.speaker),text:resolve(node.text),choices:this._visibleChoices(node)};
  }
  return null;
};

NPCManager.prototype._visibleChoices = function (node) {
  return (node.choices || []).filter(choice => (!choice.origin || choice.origin === this._getPlayerOrigin()) &&
    (!choice.requiresFlag || this.hasFlag(choice.requiresFlag)) &&
    (!choice.requiresLife || this.getNPCState(choice.requiresLife[0])?.life === choice.requiresLife[1]));
};

NPCManager.prototype.getOpeningNode = function (npcId) {
  var state = this.getNPCState(npcId);
  if (npcId === 'ally-sareth' && this.game.bellmarchStakesKnown &&
      state && !state.originRevealed) {
    return 'origin-reveal';
  }
  var tomas = this.getNPCState('survivor-tomas');
  if (state && !state.visited && tomas?.saved && !tomas.dead && npcId === 'merchant-luna') {
    return 'tomas-saved';
  }
  if (state && !state.visited && tomas?.dead && npcId === 'merchant-luna') return 'tomas-dead';
  if (state && !state.visited && tomas?.saved && !tomas.dead &&
      ['ally-garren', 'ally-vespera'].includes(npcId)) return 'tomas-saved';
  if (state && !state.visited && tomas?.dead &&
      ['ally-garren', 'ally-vespera'].includes(npcId)) return 'tomas-dead';
  return this.getNPC(npcId)?.firstMeet || null;
};

/**
 * Record a choice made by the player in dialogue.
 * @param {string} npcId - NPC identifier
 * @param {number} choiceIdx - Index of the choice in the choices array
 * @returns {string} Next node ID or null
 */
NPCManager.prototype.recordChoice = function (npcId, choiceIdx) {
  npcId = this._resolveNpcId(npcId);
  const npc = this.getNPC(npcId);
  if (!npc || !this.isNPCAlive(npcId)) return null;
  const currentNodeId = this.npcState[npcId].currentNode;
  const currentNode = npc.dialogue[currentNodeId];
  const choice = currentNode && this._visibleChoices(currentNode)[choiceIdx];
  if (!choice) return null;

  // Record the choice
  this.npcState[npcId].choices[currentNodeId] = currentNode.choices.indexOf(choice);
  if (choice.grantRumor) this.game?.rumors?.hearRumor(choice.grantRumor);

  // Trigger any side effects (e.g., quest flags, rewards)
  if (npc.onChoice && npc.onChoice[choice.text]) {
    npc.onChoice[choice.text](this.game);
  }

  // Return the next node ID
  return choice.next;
};

/**
 * Get the current state of an NPC.
 * @param {string} npcId
 * @returns {object}
 */
NPCManager.prototype.getNPCState = function (npcId) {
  return this.npcState[this._resolveNpcId(npcId)] || null;
};

/**
 * Get NPC by ID.
 * @param {string} npcId
 * @returns {object}
 */
NPCManager.prototype.getNPC = function (npcId) {
  const id = this._resolveNpcId(npcId);
  return Object.hasOwn(WORLD_NPCS,id) ? WORLD_NPCS[id] : null;
};

/**
 * Get all NPCs in a location.
 * @param {string} location
 * @returns {array}
 */
NPCManager.prototype.getNPCsByLocation = function (location) {
  var result = [];
  for (var npcId in WORLD_NPCS) {
    if (WORLD_NPCS.hasOwnProperty(npcId)) {
      var npc = WORLD_NPCS[npcId];
      if (npc.location === location && this.isNPCAlive(npcId)) {
        result.push(npc);
      }
    }
  }
  return result;
};

/**
 * Save NPC state to localStorage or game save file.
 * @returns {object}
 */
NPCManager.prototype.saveState = function () {
  return JSON.parse(JSON.stringify({npcState:this.npcState,flags:this.flags,quests:this.quests}));
};

/**
 * Load NPC state from saved data.
 * @param {object} savedState
 */
NPCManager.prototype.loadState = function (savedState) {
  if (!savedState) return;
  for (const [id,state] of Object.entries(savedState.npcState || {})) {
    const resolved = this._resolveNpcId(id);
    if (!Object.hasOwn(this.npcState,resolved)) continue;
    Object.assign(this.npcState[resolved],state);
    if (state.dead) this.npcState[resolved].life = 'dead';
    else if (state.saved && !state.life) this.npcState[resolved].life = 'alive';
  }
  Object.assign(this.flags,savedState.flags || {});
  for (const [id,quest] of Object.entries(savedState.quests || {})) {
    if (Object.hasOwn(this.quests,id)) Object.assign(this.quests[id],quest);
  }
};
