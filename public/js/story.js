/* jshint esversion: 6 */
'use strict';

// ═══════════════════════════════════════
//  STORY MODE — Prologue & Act I: The Ruin → Alderbrook → Bellmarch
// ═══════════════════════════════════════
//
// Tokens:
//   {playerName} — automatically replaced with game.player.name (default: 'Alina')
//
// Narrative Flow:
//   Prologue (Hillside Ruin, tutorial): Dark, rainy horror; crew slaughtered;
//         {playerName} hides, finds the Bell calling from a niche, escapes as
//         the Bell fires to save her, then wakes ALONE in a quiet forest.
//   Ch 1 (Alderbrook): Stumbles into town; unmarked riders torch the square
//         under a silent shadowed figure; grave danger triggers the Bell again.
//   Ch 2 (Burning Alderbrook): Escape collapsing roofs, fire & panic; recruit
//         Vespera in the smoke; flee with zero answers.
//   Ch 3 (Bellmarch): Refugees hunted at the gates; Estate betrayal at dusk
//         (delayed Origin reveal fires in camp).
//   Ch 4 (Bellmarch Archive): Keeper Vex's vault, fractured loyalties, and the
//         awakening of the other Bells across Aressia.

var DEFAULT_PLAYER_NAME = 'Alina';

var STORY_CHAPTERS = [
  {
    id: 0,
    title: 'Prologue: The Niche in the Rain',
    stageId: 1,
    skipShopAfter: true, // Keep the eerie transition straight from waking alone in the forest
    opening: [
      { speaker: 'Narrator',     text: 'Cold rain hammers the broken roof of a hillside ruin above Alderbrook. Four road-mates—Bram, Kess, Dorn, and {playerName}—ducked inside for dry stone and whatever bronze salvage lay beneath the floor.' },
      { speaker: 'Kess',         text: '(whispering over a guttering tallow stub) Told you the cellar flagstone wasn\'t mortared. Give me two minutes with the pry-bar and we\'ll buy warm beds in Alderbrook.' },
      { speaker: 'Narrator',     text: 'The candle dies—not blown out by wind, snuffed flat as if the air itself went thin. Above the rafters, wet stone scrapes softly in the pitch dark.' },
      { speaker: 'Dorn',         text: 'What was that—? Bram, get the lantern up—!' },
      { speaker: 'Narrator',     text: 'Something drops from the gallery without a sound. Steel snaps like dry kindling. Dorn never finishes his shout; Bram goes down hard across the flagstones in a spray of rain and blood.' },
      { speaker: 'Kess',         text: '(screaming as she vaults a broken bench) Don\'t fight it, {playerName}! Get behind the wall—run for the side alcove!' }
    ],
    closing: [
      { speaker: 'Narrator',     text: 'Kess\'s footsteps stop abruptly in the dark hall behind her. {playerName} presses flat inside the collapsed chapel niche, soaked and shivering, listening to slow, dragging claws scrape closer through the puddles.' },
      { speaker: 'Narrator',     text: 'Inches from her shoulder, tucked inside a hollow in the wet stone, something answers her racing pulse with a faint, warm hum—almost as if it were calling her name.' },
      { speaker: '{playerName}', text: '(fingers closing blindly around cold, heavy bronze wrapped in rotted cloth) ...What is this?' },
      { speaker: 'Narrator',     text: 'Pale, wrong-jointed fingers grip the doorway stone, sealing the only exit. Nowhere left to run. As the shadow lunges, the bronze Bell tears loose in her grip and strikes a single, deafening note.' },
      { speaker: 'Narrator',     text: 'Every raindrop in the broken roof hangs frozen like glass. The horror stalls mid-leap—then the delayed shockwave blows a jagged gap straight through the outer masonry wall. {playerName} throws herself through the breach into the black pines—and the world goes white.' },
      { speaker: 'Narrator',     text: 'Silence. Wet pine needles. Cold mist curling off dark bark. The storm has eased to a slow drip from the canopy. {playerName} wakes up alone in a quiet forest outside town—boots caked in mud, ears ringing, Bram, Kess, and Dorn gone in the dark... and the heavy bronze Bell resting warm beside her open palm.' },
      { speaker: '{playerName}', text: '(wrapping the Bell tightly in damp linen with shaking hands, staring down through the trees at distant yellow lanterns) ...Alderbrook. I have to get off this hill.' }
    ],
    battleEvents: [
      {
        trigger: { type: 'turn', turn: 1 },
        lines: [
          { speaker: '{playerName}', text: '(heart hammering) Stay behind solid stone—don\'t let it catch me in the open!' }
        ]
      },
      {
        trigger: { type: 'turn', turn: 2 },
        lines: [
          { speaker: 'Kess',         text: 'The main door\'s blocked! Break past that crawler and hide in the far alcove—NOW!' }
        ]
      }
    ]
  },

  {
    id: 1,
    title: 'Chapter 1: Smoke Over Alderbrook',
    stageId: 2,
    opening: [
      { speaker: 'Narrator',     text: 'Before {playerName} even reaches the inn door, pitch-soaked arrows rain onto the thatch of Alderbrook. Nobody sounded a war horn. Nobody offered terms. Unmarked riders simply sealed the river bridge and began putting homes to the torch.' },
      { speaker: '{playerName}', text: '(pressing the damp linen bundle tight against her ribs) They\'re not looting. They\'re herding everyone into the square!' },
      { speaker: 'Narrator',     text: 'Through the drifting smoke on the upper ridge, a lone pale figure in an ash-grey riding coat watches without drawing steel—head tilted, waiting, before stepping back into the ash.' },
      { speaker: 'Sareth',       text: '(dropping off a low wall, bow already nocked) Keep your head down, girl! Those aren\'t bandits—look at the boot-irons. Get behind the stone trough before they pin us!' },
      { speaker: 'Ser Garren',   text: '(dragging a wounded townsman clear of a burning porch) Hold the lane! If they take the bridge, nobody leaves Alderbrook alive!' }
    ],
    closing: [
      { speaker: 'Raider Captain', text: 'There she is! The red-haired one—she\'s got the sack! Cut her down, leave the rest to burn!' },
      { speaker: 'Narrator',       text: 'Steel flashes inches from {playerName}\'s throat. Her fingers never reach the bronze beneath the cloth—yet the Bell tears free of her satchel and tolls ON ITS OWN.' },
      { speaker: 'Narrator',       text: 'It is not a sound. It is a hammer blow against the sky. The raider captain is hurled backward through a timber wall. Beams snap. Three rooftops cave in at once, and fire roars outward down every street.' },
      { speaker: 'Sareth',         text: '(coughing through black smoke, staring at {playerName} in horror) ...Gods above. What the hell is in your bag?!' },
      { speaker: '{playerName}',   text: '(hands trembling, ears bleeding) I didn\'t ring it! I swear I didn\'t touch it—it went off by itself!' },
      { speaker: 'Ser Garren',     text: 'Save the swearing! The whole north quarter is coming down around us—MOVE!' }
    ],
    battleEvents: [
      {
        trigger: { type: 'turn', turn: 2 },
        lines: [
          { speaker: 'Raider',     text: 'Orders from the ridge! Burn every house on the east bank—don\'t let the carrier slip into the trees!' },
          { speaker: 'Sareth',     text: '"The carrier"? {playerName}, what did you drag down off that hill?!' }
        ]
      },
      {
        trigger: { type: 'enemy_low_hp', threshold: 0.45 },
        lines: [
          { speaker: 'Ser Garren', text: 'Watch the eaves! That fire\'s eating through the roof supports—don\'t get caught underneath!' }
        ]
      }
    ]
  },

  {
    id: 2,
    title: 'Chapter 2: Out of the Fire',
    stageId: 4,
    opening: [
      { speaker: 'Narrator',     text: 'Alderbrook is dying. Roofs groan and collapse into glowing splinters, the river wall has cracked open across the lower street, and panicked survivors swing pitchforks at anyone still standing.' },
      { speaker: 'Ser Garren',   text: 'That bridge won\'t hold another minute. And half the watchmen left alive think WE brought this fire down on their heads.' },
      { speaker: 'Vespera',      text: '(stepping calmly out of a burning doorway, amber embers reflecting in dark eyes, a wicked smile curving her lips) My, my. Whoever rang that little toy has exquisite taste in ruin.' },
      { speaker: 'Sareth',       text: '(whipping an arrow toward her throat) Stay back, witch! You\'re with the riders!' },
      { speaker: 'Vespera',      text: 'Darling, if I were with those dull mercenaries, you\'d already be ash. I know the cellar bolt-hole out past the mill—and you have something humming at your hip that interests me. Shall we negotiate while the ceiling falls, {playerName}?' },
      { speaker: '{playerName}', text: '(meeting Vespera\'s eyes) Show us the way out. Try a trick and I won\'t stop Sareth from loosing.' }
    ],
    closing: [
      { speaker: 'Narrator',     text: 'Two miles past the treeline, the night sky behind them glows dull red. Alderbrook is gone. Nobody knows who stood on that ridge, why the riders burned a quiet crossing town, or when the Bell will wake again.' },
      { speaker: 'Ser Garren',   text: '(staring back at the smoke, jaw tight) Thirty families lived on that square. We left them in the dark.' },
      { speaker: 'Vespera',      text: '(wiping soot from her bare collarbone, voice silky and cold) Cry for them later, knight. Right now our little red-haired disaster just painted a target on all four of us. The nearest walls strong enough to hide behind are in Bellmarch.' },
      { speaker: 'Sareth',       text: 'I don\'t trust her as far as I can throw a burning beam, {playerName}. She smiled while that town burned.' },
      { speaker: '{playerName}', text: 'I saw her pull a child off the cellar steps when she thought nobody was looking. Keep your bow ready—we head for Bellmarch.' }
    ],
    battleEvents: [
      {
        trigger: { type: 'turn', turn: 2 },
        lines: [
          { speaker: 'Vespera',    text: '(laughing softly as flames lick the cobbles) Oh, let the Bell ring again, sweet thing. Why fight them one by one when you can drop the whole street on their necks?' },
          { speaker: 'Ser Garren', text: 'Shut your mouth, witch! Keep the fire off the civilians!' }
        ]
      },
      {
        trigger: { type: 'enemy_low_hp', threshold: 0.4 },
        lines: [
          { speaker: 'Sareth',     text: 'The south gate is cracking open! Push through before the raiders regroup from the ridge!' }
        ]
      }
    ]
  },

  {
    id: 3,
    title: 'Chapter 3: The Price of Shelter',
    stageId: 6,
    opening: [
      { speaker: 'Narrator',     text: 'Bellmarch looks peaceful by lantern-light—timber storefronts, clean stone bridges, guards in neat slate coats. Yet the moment {playerName} crosses the market cobbles, the wrapped Bell begins to throb like a bruised heartbeat.' },
      { speaker: 'Sareth',       text: 'The merchant Luna wasn\'t lying. Something under Bellmarch\'s Archive Tower is answering your Bell—and Captain Reis\'s watchmen have been eyeing us since noon.' },
      { speaker: 'Vespera',      text: '(leaning close, voice a low purr) Notice how fast the council granted your "dusk audience," {playerName}? Noblemen never invite dirty refugees through an estate gate unless they\'ve already sold them.' },
      { speaker: 'Ser Garren',   text: 'Reis gave his word as a watch captain. Not everyone in Aressia is a snake, Vespera.' },
      { speaker: 'Vespera',      text: 'How adorable. Stand by the iron gate when it slams shut and tell me that again.' }
    ],
    closing: [
      { speaker: 'Narrator',     text: 'The Estate gate grates shut too late—only after Captain Reis\'s men stepped aside to let hired blades flood the courtyard, and a royal envoy offered Garren a full pardon for {playerName}\'s head.' },
      { speaker: 'Ser Garren',   text: '(breathing hard, blood on his gauntlet) ...He knew my real name. The council sold us before we even walked through the arch.' },
      { speaker: 'Vespera',      text: '(eyes gleaming darkly, wiping crimson from her sleeve) Look how clean your precious oaths are now, knight. Give me ten minutes with that envoy and he\'ll beg to tell us who paid to burn Alderbrook.' },
      { speaker: 'Sareth',       text: 'Enough! Twice now men have tried to bury us without asking questions. Tonight, behind closed doors, no more secrets—not Garren, not the witch, and damn sure not you, {playerName}.' }
    ],
    battleEvents: [
      {
        trigger: { type: 'turn', turn: 2 },
        lines: [
          { speaker: 'Crown Envoy', text: 'Stand down, Garren! Hand over the girl and the bronze, and Caelum wipes the siege gate off your name!' },
          { speaker: 'Ser Garren',  text: '(gripping his hilt until his knuckles whiten) ...Once was enough. Go to hell.' }
        ]
      },
      {
        trigger: { type: 'enemy_low_hp', threshold: 0.4 },
        lines: [
          { speaker: 'Vespera',     text: 'Careful, {playerName}—your pocket\'s humming again. One more blade at your ribs and Bellmarch goes the way of Alderbrook.' }
        ]
      }
    ]
  },

  {
    id: 4,
    title: 'Chapter 4: Beneath the Archive',
    stageId: 7,
    opening: [
      { speaker: 'Narrator',     text: 'Beneath Bellmarch\'s sealed Archive Tower, copper wire snakes across ancient flagstones toward a massive, buried Bell—half-cracked, humming in the dark like an awakened beast.' },
      { speaker: 'Keeper Vex',   text: '(turning calmly from the resonance circle) So the survivor of Alderbrook walks right into my cellar. And she brought an oath-breaker, a Valen hound, and a runaway witch to hold her cloak.' },
      { speaker: 'Sareth',       text: '(flinching at the words "Valen hound") ...You sent the riders to Alderbrook.' },
      { speaker: 'Keeper Vex',   text: 'No. If my people had reached Alderbrook first, that town would still be standing. Whoever watched from that ridge wants the Bells silenced—or hoarded for a war that will starve this continent. Hand me yours, {playerName}, before the wrong hand rings it.' },
      { speaker: 'Vespera',      text: '(softly, her usual venom dropping into something raw and cold) Don\'t listen to her, {playerName}. People who talk about "saving the continent" always start by locking the rest of us in iron.' },
      { speaker: '{playerName}', text: 'I didn\'t ask for this Bell, and I\'m done letting anyone decide who burns for it. Break her circle!' }
    ],
    closing: [
      { speaker: 'Narrator',     text: 'As Vex\'s copper circle shatters, the buried Archive Bell lets out a single dying chime—not shattering Bellmarch, but rolling out past the river valleys into the dark beyond.' },
      { speaker: 'Keeper Vex',   text: '(bleeding against the cold stone, smiling faintly) Too late... you heard the answer on the horizon. More across Aressia just woke up. And whoever burned Alderbrook is already riding for them.' },
      { speaker: 'Vespera',      text: '(staring at {playerName} with an unreadable flicker of respect—almost vulnerability) You actually kept Bellmarch standing. Careful, red—keep dragging me out of the fire and I might start getting soft.' },
      { speaker: 'Sareth',       text: 'Bellmarch won\'t forgive what happened at the Estate, and the empires are moving. Whatever we were before Alderbrook is finished.' },
      { speaker: '{playerName}', text: 'Then we move first. Whoever stood on that ridge is going to answer for Alderbrook—and we find the other Bells before they do.' }
    ],
    battleEvents: [
      {
        trigger: { type: 'turn', turn: 3 },
        lines: [
          { speaker: 'Keeper Vex', text: 'Feel the stone shaking, {playerName}? Your Bell doesn\'t protect you—it\'s feeding. Let them corner you and watch Bellmarch fall too!' }
        ]
      },
      {
        trigger: { type: 'enemy_low_hp', threshold: 0.3 },
        lines: [
          { speaker: 'Vespera',    text: 'Now, {playerName}! Hit her while the circle\'s fractured—burn the whole altar down!' }
        ]
      }
    ]
  }
];

// ═══════════════════════════════════════
//  STORY MANAGER
// ═══════════════════════════════════════

/**
 * Manages story-mode progression.
 * @param {object} game  – the global `game` object (exposed by game.js)
 */
function StoryManager(game) {
  this.game              = game;
  this._chapterIdx       = 0;
  this._battleEventsUsed = {};  // keyed by "<chapterIdx>_<eventIdx>"
}

StoryManager.prototype._getPlayerName = function () {
  if (this.game && this.game.player && this.game.player.name) {
    return this.game.player.name;
  }
  return this.game?.partyConfig?.[0]?.name || DEFAULT_PLAYER_NAME;
};

StoryManager.prototype._resolveLines = function (lines) {
  var name = this._getPlayerName();
  return (lines || []).map(function (line) {
    return {
      portraitId: line.portraitId || (line.speaker === '{playerName}' && name === DEFAULT_PLAYER_NAME ? 'alina' : undefined),
      speaker: String(line.speaker || '').replace(/\{playerName\}/g, () => name),
      text:    String(line.text || '').replace(/\{playerName\}/g, () => name)
    };
  });
};

/** Begin the story (or resume from a saved chapter index). */
StoryManager.prototype.startStory = function (chapterIdx) {
  this._chapterIdx       = chapterIdx || 0;
  this._battleEventsUsed = {};
  this._playOpeningCutscene();
};

StoryManager.prototype._currentChapter = function () {
  return STORY_CHAPTERS[this._chapterIdx] || null;
};

StoryManager.prototype.saveState = function () { return {chapter:this._chapterIdx}; };
StoryManager.prototype.loadState = function (saved) {
  if (Number.isInteger(saved?.chapter) && STORY_CHAPTERS[saved.chapter]) this._chapterIdx = saved.chapter;
};

StoryManager.prototype.getChapterIndex = function () {
  return this._chapterIdx;
};

StoryManager.prototype.getCurrentChapter = function () {
  return this._currentChapter();
};

StoryManager.prototype.restoreChapter = function (chapterIdx) {
  this._chapterIdx = Math.max(0, Math.min(STORY_CHAPTERS.length - 1, chapterIdx | 0));
  this._battleEventsUsed = {};
};

StoryManager.prototype._resolveTomasOutcome = function () {
  if (this._currentChapter()?.id !== 1) return false;
  var tomas = this.game.combat?.units.find(function (unit) {
    return unit.civilian?.id === 'survivor-tomas';
  });
  if (!tomas) return false;
  if (tomas.isAlive()) this.game.npc.markNPCSaved('survivor-tomas');
  else this.game.npc.markNPCDead('survivor-tomas', 'Alderbrook fire');
  return true;
};

StoryManager.prototype._playOpeningCutscene = function () {
  var chapter = this._currentChapter();
  if (!chapter) { return; }
  var self = this;
  this.game.ui.playCutscene(chapter.title, this._resolveLines(chapter.opening), function () {
    self.game.startBattle(self._chapterIdx === 0);
  });
};

/**
 * Called instead of the regular onVictory when story mode is active.
 * @param {number} expGained
 */
StoryManager.prototype.onBattleVictory = function (expGained, loot) {
  var self    = this;
  var game    = this.game;
  var chapter = this._currentChapter();
  this._resolveTomasOutcome();

  var gains = game.distributeExp(expGained);
  game.awardBattleGold();
  if (chapter?.id === 0 && game.loot && !game.player.inventory.includes('stillbell')) {
    var salvage = game.loot.rollLootTable('ruin_fallen_crew');
    game.loot.addItem(game.player.inventory,'stillbell');
    game.player.inventory.push(...salvage.items);
    game.gold += salvage.gold;
  }

  var doLevelUp = function (callback) {
    if (gains) {
      game.ui.showLevelUpScreen(game.player, gains, callback);
    } else {
      callback();
    }
  };

  var doClosingCutscene = function (callback) {
    if (chapter && chapter.closing && chapter.closing.length > 0) {
      game.ui.playCutscene('', self._resolveLines(chapter.closing), callback);
    } else {
      callback();
    }
  };

  doLevelUp(function () {
    game.ui.showVictoryScreen(game.stage, expGained, 0, function () {
      doClosingCutscene(function () {
      var skipShop = !!(chapter && chapter.skipShopAfter);
      self._chapterIdx++;
      var nextChapter = STORY_CHAPTERS[self._chapterIdx];

      if (self._chapterIdx === 3) {
        self._battleEventsUsed = {};
        game.bellmarchStakesKnown = true;
        game.stage++;
        game.enterStoryBellmarch();
        game.saveProgress();
        return;
      }
      if (nextChapter) {
        self._battleEventsUsed = {};
        var launchNext = function () {
          game.stage = nextChapter.stageId;
          game.saveProgress();
          game.ui.playCutscene(nextChapter.title, self._resolveLines(nextChapter.opening), function () {
            if (nextChapter.id === 3 && game.enterStoryBellmarch) {
              game.npc?.setFlag('bellmarchStakesKnown',true);
              game.enterStoryBellmarch();
            } else {
              game.startBattle(false);
            }
          });
        };

        if (skipShop) {
          launchNext();
        } else {
          game.visitSupplyShop(launchNext);
        }
      } else {
        game.ui.showVictoryScreen(game.stage, expGained, 0, function () {
          game.story = null;
          game.onBackToTitle();
        }, null, function () {
          game.story = null;
          game.onBackToTitle();
        });
      }
      });
    }, null, game.onBackToTitle, null, loot);
  });
};

/**
 * Prologue beats for the experimental gridless slice. The horror beat bridges
 * a successful fight against the crawlers into the existing Stillbell scene.
 * @param {'opening'|'niche'|'horror'|'bell'|'forest'} beat
 */
function prologueBeatLines(beat, playerName) {
  var ch = STORY_CHAPTERS[0];
  var name = playerName || DEFAULT_PLAYER_NAME;
  var slices = {
    opening: ch.opening,
    niche:   ch.closing.slice(0, 3),
    horror:  [{ speaker: 'Narrator', text: 'The last crawler falls. Behind it, the same shadow that dropped from the gallery comes for {playerName}.' }],
    bell:    ch.closing.slice(3, 5),
    forest:  ch.closing.slice(5, 7)
  };
  var src = slices[beat] || [];
  return src.map(function (l) {
    return {
      speaker: l.speaker.replace(/\{playerName\}/g, name),
      text: l.text.replace(/\{playerName\}/g, name)
    };
  });
}

/** Reuse the existing Chapter 1 story in the gridless encounter. */
function alderbrookStoryLines(beat, playerName) {
  var name = playerName || DEFAULT_PLAYER_NAME;
  return STORY_CHAPTERS[1][beat].map(function (line) {
    return {
      speaker: line.speaker.replace(/\{playerName\}/g, function () { return name; }),
      text: line.text.replace(/\{playerName\}/g, function () { return name; })
    };
  });
}

function alderbrookBattleLines(round, playerName) {
  var name = playerName || DEFAULT_PLAYER_NAME;
  return STORY_CHAPTERS[1].battleEvents.filter(function (event) {
    return event.trigger.type === 'turn' && event.trigger.turn === round;
  }).flatMap(function (event) {
    return event.lines.map(function (line) {
      return { speaker: line.speaker, text: line.text.replace(/\{playerName\}/g, function () { return name; }) };
    });
  });
}

/** Existing prologue battleEvents for a round number (stateless). */
function prologueBattleLines(turn, playerName) {
  var name = playerName || DEFAULT_PLAYER_NAME;
  var out = [];
  STORY_CHAPTERS[0].battleEvents.forEach(function (ev) {
    if (ev.trigger.type === 'turn' && ev.trigger.turn === turn) {
      ev.lines.forEach(function (l) {
        out.push({
          speaker: l.speaker.replace(/\{playerName\}/g, name),
          text: l.text.replace(/\{playerName\}/g, name)
        });
      });
    }
  });
  return out;
}

/**
 * Called at the start of each new combat round.
 * @param {number}      turnNumber  – current round number
 * @param {Character[]} enemies     – live enemy units
 * @returns {Array|null}
 */
StoryManager.prototype.checkBattleEvents = function (turnNumber, enemies) {
  var chapter = this._currentChapter();
  if (!chapter || !chapter.battleEvents) { return null; }

  for (var i = 0; i < chapter.battleEvents.length; i++) {
    var ev  = chapter.battleEvents[i];
    var key = this._chapterIdx + '_' + i;
    if (this._battleEventsUsed[key]) { continue; }

    var triggered = false;
    if (ev.trigger.type === 'turn' && turnNumber === ev.trigger.turn) {
      triggered = true;
    } else if (ev.trigger.type === 'enemy_low_hp') {
      var threshold = ev.trigger.threshold || 0.3;
      triggered = enemies.some(function (u) {
        return u.isAlive() && u.hpRatio() <= threshold;
      });
    }

    if (triggered) {
      this._battleEventsUsed[key] = true;
      return this._resolveLines(ev.lines);
    }
  }
  return null;
};
