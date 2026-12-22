'use strict';

// The computer players. They play by the same rules as the human: same gold, same prices, same draft
// options, and they only look at what a player could see. They just decide instantly (docs/DISENO.md, section 7).

const AI_THINK_INTERVAL = 0.2;
const AI_STYLES = ['fighter', 'mage', 'mixed'];
const AI_MONEY = ['spender', 'saver', 'balanced'];
// Share of the gold each money personality keeps for betting instead of shopping.
const AI_RESERVE = { spender: 0, balanced: 0.25, saver: 0.5 };

// What each ability is good for, so the computer can judge a draft option and when to cast it.
// area: hits several (creeps) · stun: control (duels) · nuke: single-target damage · attack: makes attacks
// better · buff: casts on itself · defense: keeps it alive · magic: helps other spells.
// single: aimed at a point, but worth it for one enemy.
// heroesOnly: does nothing to creeps, so it waits for a duel.
// reach (optional): how close the enemies must be for a no-target ability without an area to be worth casting.
const AI_ABILITY_INFO = {
  sven_storm_bolt: { tags: ['stun', 'area', 'nuke'] },
  sven_great_cleave: { tags: ['attack', 'area'] },
  sven_warcry: { tags: ['buff', 'defense'] },
  sven_gods_strength: { tags: ['attack', 'buff'] },
  ogre_magi_fireblast: { tags: ['stun', 'nuke'] },
  ogre_magi_unrefined_fireblast: { tags: ['stun', 'nuke'] },
  ogre_magi_ignite: { tags: ['nuke'] },
  ogre_magi_bloodlust: { tags: ['attack', 'buff'] },
  ogre_magi_multicast: { tags: ['magic'] },
  axe_berserkers_call: { tags: ['stun', 'defense'] },
  axe_battle_hunger: { tags: ['nuke'] },
  axe_counter_helix: { tags: ['area', 'defense'] },
  axe_culling_blade: { tags: ['nuke'] },
  sniper_shrapnel: { tags: ['area'] },
  sniper_headshot: { tags: ['attack'] },
  sniper_take_aim: { tags: ['attack', 'buff'] },
  sniper_concussive_grenade: { tags: ['area', 'defense'] },
  sniper_assassinate: { tags: ['nuke'] },
  viper_poison_attack: { tags: ['attack'] },
  viper_nethertoxin: { tags: ['area'] },
  viper_corrosive_skin: { tags: ['defense'] },
  viper_nose_dive: { tags: ['area'] },
  viper_viper_strike: { tags: ['nuke'] },
  luna_lucent_beam: { tags: ['stun', 'nuke'] },
  luna_lunar_orbit: { tags: ['area'], reach: 330 },
  luna_moon_glaive: { tags: ['attack', 'area'] },
  luna_eclipse: { tags: ['area', 'nuke'] },
  phantom_assassin_stifling_dagger: { tags: ['nuke'] },
  phantom_assassin_phantom_strike: { tags: ['attack'] },
  phantom_assassin_immaterial: { tags: ['defense'] },
  phantom_assassin_coup_de_grace: { tags: ['attack'] },
  crystal_maiden_crystal_nova: { tags: ['area'] },
  crystal_maiden_frostbite: { tags: ['stun', 'nuke'] },
  crystal_maiden_brilliance_aura: { tags: ['magic'] },
  crystal_maiden_freezing_field: { tags: ['area'] },
  zuus_arc_lightning: { tags: ['area', 'nuke'] },
  zuus_lightning_bolt: { tags: ['stun', 'nuke'] },
  zuus_heavenly_jump: { tags: ['area'] },
  zuus_lightning_hands: { tags: ['attack'] },
  zuus_thundergods_wrath: { tags: ['nuke'], reach: Infinity, heroesOnly: true },
  skywrath_mage_arcane_bolt: { tags: ['nuke'] },
  skywrath_mage_concussive_shot: { tags: ['area', 'nuke'] },
  skywrath_mage_ancient_seal: { tags: ['stun'] },
  skywrath_mage_mystic_flare: { tags: ['area', 'nuke'] },
  pudge_meat_hook: { tags: ['nuke'], single: true },
  pudge_rot: { tags: ['area'] },
  pudge_flesh_heap: { tags: ['defense', 'buff'] },
  pudge_dismember: { tags: ['stun', 'nuke'] },
  tidehunter_gush: { tags: ['nuke'] },
  tidehunter_kraken_shell: { tags: ['defense', 'buff'] },
  tidehunter_anchor_smash: { tags: ['area', 'attack'] },
  tidehunter_ravage: { tags: ['stun', 'area'] },
  juggernaut_blade_fury: { tags: ['area', 'defense'] },
  juggernaut_healing_ward: { tags: ['defense', 'buff'] },
  juggernaut_blade_dance: { tags: ['attack'] },
  juggernaut_omni_slash: { tags: ['attack', 'nuke'] },
  ursa_earthshock: { tags: ['area'] },
  ursa_overpower: { tags: ['attack', 'buff'] },
  ursa_fury_swipes: { tags: ['attack'] },
  ursa_enrage: { tags: ['defense', 'buff'] },
  lina_dragon_slave: { tags: ['area', 'nuke'] },
  lina_light_strike_array: { tags: ['stun', 'area'] },
  lina_fiery_soul: { tags: ['attack', 'magic'] },
  lina_laguna_blade: { tags: ['nuke'] },
  lich_frost_nova: { tags: ['area', 'nuke'] },
  lich_frost_shield: { tags: ['defense', 'area'] },
  lich_sinister_gaze: { tags: ['stun'] },
  lich_chain_frost: { tags: ['area', 'nuke'] },
  tiny_avalanche: { tags: ['stun', 'area'] },
  tiny_toss: { tags: ['nuke', 'area'] },
  tiny_tree_grab: { tags: ['attack', 'area', 'buff'] },
  tiny_grow: { tags: ['attack', 'defense'] },
  dragon_knight_breathe_fire: { tags: ['area', 'nuke'] },
  dragon_knight_dragon_tail: { tags: ['stun'] },
  dragon_knight_dragon_blood: { tags: ['defense'] },
  dragon_knight_elder_dragon_form: { tags: ['attack', 'area', 'buff'] },
  drow_ranger_frost_arrows: { tags: ['attack'] },
  drow_ranger_multishot: { tags: ['attack', 'area'] },
  drow_ranger_wave_of_silence: { tags: ['stun', 'defense'] },
  drow_ranger_marksmanship: { tags: ['attack'] },
  queenofpain_shadow_strike: { tags: ['nuke'] },
  queenofpain_blink: { tags: ['defense'], escape: true },
  queenofpain_scream_of_pain: { tags: ['area', 'nuke'] },
  queenofpain_sonic_wave: { tags: ['area', 'nuke'] },
  earthshaker_fissure: { tags: ['stun', 'area'] },
  earthshaker_enchant_totem: { tags: ['attack', 'buff'] },
  earthshaker_aftershock: { tags: ['stun', 'area'] },
  earthshaker_echo_slam: { tags: ['area', 'nuke'] },
  bristleback_viscous_nasal_goo: { tags: ['attack'] },
  bristleback_quill_spray: { tags: ['area', 'attack'] },
  bristleback_bristleback: { tags: ['defense', 'area'] },
  bristleback_warpath: { tags: ['attack'] },
  mirana_starfall: { tags: ['area', 'nuke'] },
  mirana_arrow: { tags: ['stun', 'nuke'], single: true },
  mirana_leap: { tags: ['defense'], escape: true },
  mirana_invis: { tags: ['defense', 'attack', 'buff'] },
  necrolyte_death_pulse: { tags: ['area', 'defense'] },
  necrolyte_ghost_shroud: { tags: ['defense', 'buff'] },
  necrolyte_heartstopper_aura: { tags: ['area'] },
  necrolyte_reapers_scythe: { tags: ['nuke', 'stun'] },
};

// How much each style likes each kind of ability.
const AI_STYLE_WEIGHTS = {
  fighter: { attack: 3, defense: 1.5, area: 1.5, stun: 1, nuke: 0.5, buff: 1, magic: 0 },
  mage: { attack: 0, defense: 1, area: 3, stun: 1.5, nuke: 1.5, buff: 0.5, magic: 2 },
  mixed: { attack: 1.5, defense: 1.2, area: 1.8, stun: 1.2, nuke: 1.5, buff: 1, magic: 1 },
};

// Shopping lists: the finished items each style works towards, in order. Components are bought on the way.
const AI_SHOPPING = {
  fighter: ['power_treads', 'lesser_crit', 'black_king_bar', 'satanic', 'basher', 'greater_crit', 'moon_shard'],
  mage: ['phase_boots', 'kaya', 'black_king_bar', 'kaya_and_sange', 'bloodstone', 'octarine_core', 'satanic'],
  mixed: ['phase_boots', 'kaya_and_sange', 'black_king_bar', 'bloodstone', 'satanic', 'greater_crit'],
};
// Items that come from upgrading another one of the list: owning them also counts as owning the base.
const AI_UPGRADES = { greater_crit: 'lesser_crit', satanic: 'reaver', kaya_and_sange: 'kaya' };

function pickFrom(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

// A personality drawn at the start. The hero leans the style: intelligence heroes tend to be mages.
function createBrain(rng, heroData) {
  const roll = rng();
  const order = heroData && heroData.primary_attr === 'int' ? ['mage', 'mixed', 'fighter'] : ['fighter', 'mixed', 'mage'];
  const style = roll < 0.6 ? order[0] : roll < 0.9 ? order[1] : order[2];
  return { style, money: pickFrom(rng, AI_MONEY), scores: {}, thinkTimer: 0, shoppedRound: -1 };
}

function abilityTags(key) {
  return (AI_ABILITY_INFO[key] || { tags: [] }).tags;
}

// ---- Bans ----

// The abilities the bench marks as the strongest (their owners finish the highest; bench of 88 matches with 16 heroes, 2026-12-22).
// To be updated by hand after each bench.
const AI_BAN_TARGETS = [
  'tiny_grow', 'bristleback_bristleback', 'tiny_tree_grab', 'lich_frost_shield',
  'luna_moon_glaive', 'earthshaker_aftershock', 'dragon_knight_elder_dragon_form', 'sven_great_cleave',
];
// How much more likely one of those is to be banned. Not always the same eight, or nobody would ever play them.
const AI_BAN_LEAN = 3;

function aiBanAbilities(rng, count, taken) {
  const bans = [];
  for (let i = 0; i < count; i++) {
    const open = draftPool().filter((key) => !taken.includes(key) && !bans.includes(key));
    if (!open.length) break;
    bans.push(pickFrom(rng, open.flatMap((key) => Array(AI_BAN_TARGETS.includes(key) ? AI_BAN_LEAN : 1).fill(key))));
  }
  return bans;
}

// ---- Draft ----

// How much this computer player wants a draft option: its style, what its kit is missing, and some luck.
function draftScore(brain, hero, key, rng) {
  const weights = AI_STYLE_WEIGHTS[brain.style];
  const tags = abilityTags(key);
  const owned = hero.abilities.flatMap((ability) => abilityTags(ability.key));
  // The best thing it does counts in full; the rest counts less, so doing many things is not everything.
  const values = tags.map((tag) => weights[tag] || 0).sort((a, b) => b - a);
  let score = values.reduce((sum, value, i) => sum + (i === 0 ? value : value * 0.4), 0);
  // Something to clear waves with comes first, then control for the duels, then something to survive.
  if (tags.includes('area') && !owned.includes('area')) score += 3;
  if (tags.includes('stun') && !owned.includes('stun')) score += 1.5;
  if (tags.includes('defense') && !owned.includes('defense') && hero.abilities.length >= 2) score += 1;
  // A second ultimate competes with the first one for points.
  if (ABILITY_DEFS[key].ult && hero.abilities.some((ability) => ability.def.ult)) score -= 3;
  // Useless against the waves, which are most of the match.
  if (AI_ABILITY_INFO[key].heroesOnly) score -= 2;
  return score + rng() * 1.5;
}

// Whoever starts undecided takes a side once its kit shows one: half a fighter and half a mage loses to both.
const AI_DECIDES_AT = 2;

function leaningOf(hero) {
  const fit = (style) => hero.abilities.reduce((sum, ability) => sum + abilityTags(ability.key).reduce((total, tag) => total + (AI_STYLE_WEIGHTS[style][tag] || 0), 0), 0);
  const gap = fit('fighter') - fit('mage');
  if (gap === 0) return hero.data.primary_attr === 'int' ? 'mage' : 'fighter';
  return gap > 0 ? 'fighter' : 'mage';
}

function aiPickDraft(game, brain) {
  const rng = game.sim.rng;
  let best = null;
  let bestScore = -Infinity;
  for (const key of game.draft.options) {
    const score = draftScore(brain, game.hero, key, rng);
    if (score > bestScore) {
      best = key;
      bestScore = score;
    }
  }
  brain.scores[best] = bestScore;
  const picked = pickDraft(game, best);
  if (brain.style === 'mixed' && game.hero.abilities.length >= AI_DECIDES_AT) brain.style = leaningOf(game.hero);
  return picked;
}

// ---- Levelling ----

// Spends every skill point: the ultimate whenever it can, then the abilities it wanted the most.
function aiSpendPoints(hero, brain) {
  while (hero.skillPoints > 0) {
    let best = -1;
    let bestValue = -Infinity;
    hero.abilities.forEach((ability, index) => {
      if (!canLevelAbility(hero, ability)) return;
      const value = (ability.def.ult ? 100 : 0) + (brain.scores[ability.key] || 0) + (ability.level === 0 ? 5 : 0);
      if (value > bestValue) {
        best = index;
        bestValue = value;
      }
    });
    if (best === -1) return;
    levelUpAbility(hero, best);
  }
}

// ---- Shopping ----

function ownsItem(hero, key) {
  return hero.items.some((item) => item.key === key)
    || Object.keys(AI_UPGRADES).some((upgrade) => AI_UPGRADES[upgrade] === key && ownsItem(hero, upgrade));
}

// The direct parts of an item that the hero does not have yet (an owned part is used up only once).
function missingParts(hero, key) {
  const left = hero.items.map((item) => item.key);
  const missing = [];
  for (const part of DB.items[key].components || []) {
    const owned = left.indexOf(part);
    if (owned === -1) missing.push(part);
    else left.splice(owned, 1);
  }
  return missing;
}

// The purchase that gets closest to `key` with this much gold: the item itself, or its priciest
// missing part that fits (going down the recipe). Null if nothing fits.
function nextPurchase(hero, key, budget) {
  if (buyProblem(hero, key) === null && purchasePlan(hero, key).cost <= budget) return key;
  const parts = missingParts(hero, key).sort((a, b) => itemCost(b) - itemCost(a));
  for (const part of parts) {
    const buy = nextPurchase(hero, part, budget);
    if (buy) return buy;
  }
  return null;
}

// The style's list, with Aghanim's Scepter as the fourth item when it would upgrade something.
function shoppingList(hero, brain) {
  const list = AI_SHOPPING[brain.style].slice();
  if (aghanimUpgrades(hero, 'scepter').length) list.splice(3, 0, SCEPTER);
  return list;
}

// Before its own duel, the item that stops what the rival relies on, if the gold is enough to have it whole.
// One at a time: the rest of the bag is for the waves.
function aiCounter(game) {
  const hero = game.hero;
  const match = game.match;
  if (!match || !match.duel || match.duel.state !== 'betting') return null;
  const me = [match.duel.a, match.duel.b].find((player) => player.game === game);
  if (!me || hero.items.some((item) => DB.counters.includes(item.key))) return null;
  const rival = me === match.duel.a ? match.duel.b : match.duel.a;
  const useful = traitsOf(rival.game.hero).flatMap((trait) => TRAITS[trait].items)
    .filter((key) => buyProblem(hero, key) === null);
  if (!useful.length) return null;
  const key = pickFrom(game.sim.rng, useful);
  return buyFromShop(game, key) === null ? key : null;
}

// A full bag with something of the list still missing: the counter makes room for it.
function aiMakeRoom(game, brain) {
  const hero = game.hero;
  if (hero.items.length < INVENTORY_SIZE || shoppingList(hero, brain).every((key) => ownsItem(hero, key))) return;
  const spare = hero.items.find((item) => DB.counters.includes(item.key));
  placeItems(hero);
  if (spare) sellFromInventory(game, spare.slot);
}

// Buys along the shopping list while the gold it is willing to spend allows.
function aiShop(game, brain) {
  const hero = game.hero;
  aiMakeRoom(game, brain);
  const counter = aiCounter(game);
  const budgetStart = hero.gold * (1 - AI_RESERVE[brain.money]);
  let spent = 0;
  const bought = counter ? [counter] : [];
  // The shard is cheap: as soon as it upgrades something.
  if (aghanimUpgrades(hero, 'shard').length && itemCost(SHARD) <= budgetStart && buyShard(game) === null) {
    spent += itemCost(SHARD);
    bought.push(SHARD);
  }
  for (let guard = 0; guard < 20; guard++) {
    const goal = shoppingList(hero, brain).find((key) => !ownsItem(hero, key));
    if (!goal) break;
    // The scepter is bought whole (its parts are not in the shop).
    const whole = goal === SCEPTER && buyProblem(hero, SCEPTER) === null && purchasePlan(hero, SCEPTER).cost <= budgetStart - spent;
    const key = goal === SCEPTER ? (whole ? SCEPTER : null) : nextPurchase(hero, goal, budgetStart - spent);
    if (!key) break;
    const before = hero.gold;
    if (buyFromShop(game, key)) break;
    spent += before - hero.gold;
    bought.push(key);
  }
  // With the list done, a sixth ability.
  const listDone = shoppingList(hero, brain).every((key) => ownsItem(hero, key));
  if (listDone && BOOKS.paragon.cost <= budgetStart - spent && buyBook(game, 'paragon') === null) bought.push('paragon');
  // And then tonics, for as long as the gold lasts.
  if (listDone && hero.paragon && !game.draft) {
    for (let gold = hero.gold; bookCost(hero, 'tonic') <= budgetStart - spent && buyBook(game, 'tonic') === null; gold = hero.gold) {
      spent += gold - hero.gold;
      bought.push('tonic');
    }
  }
  return bought;
}

// ---- Books ----

// A retraining book on the ability it wanted the least.
function aiUseBooks(game, brain) {
  if (!bookStash(game.hero).retrain) return 'none';
  let worst = 0;
  game.hero.abilities.forEach((ability, index) => {
    if ((brain.scores[ability.key] || 0) < (brain.scores[game.hero.abilities[worst].key] || 0)) worst = index;
  });
  return useBook(game, 'retrain', worst);
}

// ---- Fighting ----

function enemiesAround(game, point, radius) {
  return enemiesNear(game.sim, game.hero.team, point, radius);
}

// The enemy whose surroundings hold the most enemies, within reach of a point-target area ability.
function bestCluster(game, reach, radius) {
  let best = null;
  let bestCount = 0;
  for (const enemy of enemiesAround(game, game.hero, reach)) {
    const count = enemiesAround(game, enemy, radius).length;
    if (count > bestCount) {
      best = enemy;
      bestCount = count;
    }
  }
  return { target: best, count: bestCount };
}

// Whether to cast this ability now, and on what. Returns { target } (null for no target) or null to wait.
function castDecision(game, ability) {
  const hero = game.hero;
  const info = AI_ABILITY_INFO[ability.key] || { tags: [] };
  if (info.heroesOnly && !enemiesAround(game, hero, Infinity).some((enemy) => enemy.kind === 'hero')) return null;
  // A way out is kept for when it is needed: hurt and with somebody on top.
  if (info.escape) {
    const point = hero.hp < hero.stats.maxHp * AI_ESCAPE.health ? kitePoint(game, AI_ESCAPE.step) : null;
    return point ? { target: { x: point.x, y: point.y } } : null;
  }
  const alive = creepsAlive(game) || enemiesAround(game, hero, Infinity).length;
  // Areas wait for a group: two enemies, or three for an ultimate (fewer if that is all there is).
  const crowd = info.single ? 1 : Math.min(ability.def.ult ? 3 : 2, alive);
  const range = abilityCastRange(ability);
  const cast = ability.def.cast;
  if (cast === 'unit') {
    const target = nearestEnemy(game.sim, hero, range + 200);
    return target ? { target } : null;
  }
  if (cast === 'point') {
    const radius = abilityAoe(ability) || 200;
    const cluster = bestCluster(game, range + 200, radius);
    return cluster.target && cluster.count >= crowd ? { target: { x: cluster.target.x, y: cluster.target.y } } : null;
  }
  if (cast === 'ally' || (cast === 'none' && info.tags.includes('buff'))) {
    return nearestEnemy(game.sim, hero, 600) ? { target: null } : null;
  }
  if (cast === 'none') {
    const reach = abilityAoe(ability) || info.reach || 350;
    return enemiesAround(game, hero, reach).length >= Math.max(1, crowd) ? { target: null } : null;
  }
  return null;
}

function aiUseItems(game) {
  const hero = game.hero;
  const hp = hero.hp / hero.stats.maxHp;
  const near = enemiesAround(game, hero, 500).length;
  const nearest = nearestEnemy(game.sim, hero, Infinity);
  const fighting = nearest && inAttackRange(hero, nearest);
  placeItems(hero);
  equippedItems(hero).forEach((item) => {
    if (itemProblem(hero, item)) return;
    const use = {
      black_king_bar: hp < 0.5 && near >= 3,
      satanic: hp < 0.4 && near >= 1,
      bloodstone: hp < 0.5 && near >= 1,
      mask_of_madness: hp > 0.5 && fighting,
      phase_boots: nearest && distance(hero, nearest) > 500,
      essence_ring: hp < 0.5 && near >= 1,
      mana_draught: hero.mana < hero.stats.maxMana * 0.4,
      pogo_stick: nearest && distance(hero, nearest) > 600,
      idol_of_screeauk: hp < 0.6 && near >= 2,
      flayers_bota: fighting,
      fallen_sky: near >= 2 || (nearest && distance(hero, nearest) > 500 && distance(hero, nearest) < FALLEN_SKY_RANGE),
      minotaur_horn: hp < 0.5 && near >= 1,
      own_muzzle: near >= (game.phase === 'duel' ? 1 : 3),
      own_bolas: near >= 1,
    }[item.key];
    if (use) useItem(game.sim, hero, item.neutral ? NEUTRAL_SLOT : item.slot);
  });
}

// ---- Neutral items ----

// What each neutral item is good for, with the same tags as the abilities.
const AI_NEUTRAL_TAGS = {
  chipped_vest: ['defense'], possessed_mask: ['attack'], occult_bracelet: ['magic'], weighted_dice: ['attack'],
  essence_ring: ['defense'], defiant_shell: ['attack', 'defense'], mana_draught: ['magic'], pogo_stick: ['buff'],
  cloak_of_flames: ['area'], stormcrafter: ['area', 'magic'], gunpowder_gauntlets: ['attack', 'area'], serrated_shiv: ['attack'],
  giant_maul: ['attack'], idol_of_screeauk: ['defense'], flayers_bota: ['attack', 'buff'], rattlecage: ['defense', 'area'],
  desolator_2: ['attack'], divine_regalia: ['attack', 'magic'], fallen_sky: ['stun', 'area'], minotaur_horn: ['defense'],
};

function aiPickNeutral(game, brain) {
  const weights = AI_STYLE_WEIGHTS[brain.style];
  const rng = game.sim.rng;
  let best = null;
  let bestScore = -Infinity;
  for (const key of game.neutralOffer.options) {
    const score = (AI_NEUTRAL_TAGS[key] || []).reduce((sum, tag) => sum + (weights[tag] || 0), 0) + rng();
    if (score > bestScore) {
      best = key;
      bestScore = score;
    }
  }
  return pickNeutral(game, best);
}

// A ranged mage does not stand next to what hits it: while its spells recharge it steps away from melee enemies.
const AI_ESCAPE = { health: 0.5, step: 800 };
const AI_KITE = { danger: 380, step: 300, directions: 16 };

// Where to step: of the points around it, the one that ends up farthest from the closest melee enemy. Null if safe.
function kitePoint(game, step = AI_KITE.step) {
  const hero = game.hero;
  const threats = enemiesAround(game, hero, 1200).filter((enemy) => !isRanged(enemy));
  const gap = (point) => Math.min(...threats.map((enemy) => distance(point, enemy)));
  if (!threats.length || gap(hero) > AI_KITE.danger) return null;
  let best = null;
  for (let i = 0; i < AI_KITE.directions; i++) {
    const angle = i * Math.PI * 2 / AI_KITE.directions;
    const x = hero.x + Math.cos(angle) * step;
    const y = hero.y + Math.sin(angle) * step;
    // A point past the wall would leave it pushing against it.
    if (x < hero.radius || y < hero.radius || x > ARENA.width - hero.radius || y > ARENA.height - hero.radius) continue;
    const room = gap({ x, y });
    if (!best || room > best.room) best = { x, y, room };
  }
  return best;
}

// How often it notices a circle on the ground in time: like a decent player, not like a machine.
const AI_DODGE = 0.75;

// Walks out of what is about to fall on it. True while it is busy with that.
function aiDodge(game, brain) {
  const hero = game.hero;
  const zone = dangerAt(game.sim, hero);
  if (zone && brain.danger !== zone) {
    brain.danger = zone;
    brain.dodges = game.sim.rng() < AI_DODGE;
  }
  if (zone && brain.dodges && !hero.flags.rooted) {
    const point = wayOut(game.sim, hero, zone);
    if (point) {
      orderMove(hero, point.x, point.y);
      brain.leaving = true;
      return true;
    }
  }
  if (brain.leaving && hero.order.type === 'move') orderStop(hero);
  brain.leaving = false;
  return false;
}

// One decision of the fight: walk to the wave, cast what is worth casting, use items.
function aiFight(game, brain) {
  const hero = game.hero;
  if (hero.dead || hero.order.type === 'cast' || hero.channel) return;
  aiUseItems(game);
  if (aiDodge(game, brain)) return;
  for (let index = 0; index < hero.abilities.length; index++) {
    const ability = hero.abilities[index];
    if (castProblem(hero, ability)) continue;
    const decision = castDecision(game, ability);
    if (decision && !orderCast(hero, index, decision.target)) return;
  }
  // Whoever lives off spells keeps its distance between shots.
  // With its attack ready (or on its way) it hits first and steps back after, so it never runs forever.
  if (brain.style !== 'fighter' && isRanged(hero) && !hero.flags.rooted && !hero.windup && hero.attackCooldown > 0) {
    const point = kitePoint(game);
    if (point) {
      orderMove(hero, point.x, point.y);
      return;
    }
  }
  if (brain.style !== 'fighter' && hero.order.type === 'move' && !hero.windup) orderStop(hero);
  // Idle heroes only see enemies close by: walk towards the wave.
  if (hero.order.type === 'idle' && !nearestEnemy(game.sim, hero, hero.acquireRange)) {
    const target = nearestEnemy(game.sim, hero, Infinity);
    if (target) orderAttackMove(hero, target.x, target.y);
  }
}

// ---- Betting ----

// How strong a duelist looks from outside: what a player can see in the table and the betting panel.
function duelStrength(player) {
  return playerValue(player) + player.game.hero.level * 300 + (player.duelsWon || 0) * 200;
}

// What each answer to the other one's build is worth.
const ANSWER_WEIGHT = 0.12;

// Chance that side 'a' wins, as a computer player estimates it.
function duelOdds(duel) {
  const heroes = [duel.a.game.hero, duel.b.game.hero];
  const a = duelStrength(duel.a) * (1 + ANSWER_WEIGHT * answersTo(heroes[0], heroes[1]).length);
  const b = duelStrength(duel.b) * (1 + ANSWER_WEIGHT * answersTo(heroes[1], heroes[0]).length);
  return a / (a + b);
}

// How much of the most it may bet each personality risks: the saver kept its gold for this.
const AI_BET_APPETITE = { saver: 0.8, balanced: 0.4, spender: 0.1 };

// Bets once per duel: usually on the favourite, sometimes on the surprise, more when it is surer.
function aiBet(match, player) {
  const duel = match.duel;
  if (player.brain.betRound === duel.round || isDuelist(duel, player)) return null;
  player.brain.betRound = duel.round;
  const rng = player.game.sim.rng;
  const oddsA = duelOdds(duel);
  // Squaring leans the pick towards the favourite without making it certain.
  const leanA = oddsA * oddsA / (oddsA * oddsA + (1 - oddsA) * (1 - oddsA));
  const side = rng() < leanA ? 'a' : 'b';
  const sure = Math.abs((side === 'a' ? oddsA : 1 - oddsA) * 2 - 1);
  const amount = Math.floor(maxBet(player) * AI_BET_APPETITE[player.brain.money] * (0.3 + 0.7 * sure));
  if (amount < BET.min) return null;
  return placeBet(match, player, side, amount) ? null : { side, amount };
}

// Everything a computer player does, called every simulation step.
function aiStep(game, brain, dt) {
  if (game.phase === 'lost') return;
  if (game.neutralOffer) aiPickNeutral(game, brain);
  if (game.draft) aiPickDraft(game, brain);
  else if (shopOpen(game) && draftsDue(game) <= 0) aiUseBooks(game, brain);
  aiSpendPoints(game.hero, brain);
  if (game.phase === 'prep' && brain.shoppedRound !== game.round && shopOpen(game)) {
    brain.shoppedRound = game.round;
    aiShop(game, brain);
  }
  if (game.phase !== 'fight' && game.phase !== 'duel') return;
  brain.thinkTimer -= dt;
  if (brain.thinkTimer > 0) return;
  brain.thinkTimer = AI_THINK_INTERVAL;
  aiFight(game, brain);
}
