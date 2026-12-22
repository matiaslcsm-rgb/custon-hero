'use strict';

// An Expedition written down between rounds and brought back later. Only what cannot be worked out again is kept: the
// stats, the passives and the creeps come from the rest. No DOM here, and no storage: main.js decides where it goes.

// Goes up when a change makes the old ones unreadable: those are dropped.
const SAVE_FORMAT = 1;
const HERO_SAVED = ['level', 'skillPoints', 'gold', 'aegis', 'books', 'paragon', 'shard', 'tonics', 'relics', 'giftCount', 'hp', 'mana', 'tally'];
const GAME_SAVED = ['round', 'picks', 'income', 'draft', 'neutralOffer', 'time'];

function withoutDef(thing) {
  const { def, ...rest } = thing;
  return rest;
}

// Null in the middle of a fight or once it is over.
function saveRun(game) {
  if (!game.run || game.run.won || game.phase !== 'prep') return null;
  const hero = {};
  for (const key of HERO_SAVED) hero[key] = game.hero[key];
  const saved = { format: SAVE_FORMAT, hero, name: game.hero.data.name, luck: game.sim.rng.state(), run: game.run };
  for (const key of GAME_SAVED) saved[key] = game[key];
  hero.abilities = game.hero.abilities.map(withoutDef);
  hero.items = game.hero.items.map(withoutDef);
  hero.neutral = game.hero.neutral ? withoutDef(game.hero.neutral) : null;
  // A copy: the game goes on and this must not.
  return JSON.parse(JSON.stringify(saved));
}

// The game as it was, or null if it cannot be read (another version, an ability that no longer exists).
function loadRun(saved) {
  try {
    if (!saved || saved.format !== SAVE_FORMAT) return null;
    const data = batchHeroes().map((hero) => hero.data).find((hero) => hero.name === saved.name);
    if (!data) return null;
    const { abilities, items, neutral, hp, mana, level, skillPoints, ...rest } = JSON.parse(JSON.stringify(saved.hero));
    const game = createRun(data, saved.luck, saved.run.danger);
    const { hero } = game;
    setHeroLevel(hero, level);
    for (const key in rest) if (rest[key] === undefined || rest[key] === null) delete rest[key];
    Object.assign(hero, rest, { skillPoints });
    hero.abilities = abilities.map((ability) => Object.assign(newAbility(ability.key), ability));
    hero.items = items.map((item) => Object.assign({ def: ITEM_DEFS[item.key] || {} }, item));
    if (neutral) hero.neutral = Object.assign(newNeutral(neutral.key), neutral);
    if ((hero.relics || []).some((key) => !RELICS[key]) || hero.items.some((item) => !DB.items[item.key])) return null;
    Object.assign(game.run, JSON.parse(JSON.stringify(saved.run)));
    for (const key of GAME_SAVED) game[key] = JSON.parse(JSON.stringify(saved[key] === undefined ? null : saved[key]));
    refreshInventory(hero);
    hero.hp = Math.min(hp, hero.stats.maxHp);
    hero.mana = Math.min(mana, hero.stats.maxMana);
    return game;
  } catch (error) {
    return null;
  }
}
