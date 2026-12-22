'use strict';

// Tests run in the browser at tests.html. Every mechanic gets one.

const TEST_STEP = 1 / 60;
const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'assertion failed');
}

function assertNear(actual, expected, tolerance, message) {
  assert(Math.abs(actual - expected) <= tolerance, `${message || 'value'}: expected ${expected}, got ${actual}`);
}

function runFor(sim, seconds) {
  for (let t = 0; t < seconds; t += TEST_STEP) stepSim(sim, TEST_STEP);
}

// Steps a match, taking a random ability whenever the draft opens.
function stepPlaying(game) {
  if (game.draft) skipDraft(game);
  stepGame(game, TEST_STEP);
}

function addTestCreep(sim, x, y, overrides) {
  return addUnit(sim, {
    kind: 'creep',
    team: CREEP_TEAM,
    x,
    y,
    stats: Object.assign(creepStats(creepType('melee'), 1), overrides),
  });
}

test('the batch loads with 24 heroes and their abilities', () => {
  const heroes = batchHeroes();
  assert(heroes.length === 24, `heroes: ${heroes.length}`);
  for (const hero of heroes) {
    assert(hero.data, 'hero data missing');
    assert(hero.abilities.length >= 4, `${hero.data.localized_name} has ${hero.abilities.length} abilities`);
    assert(hero.abilities.every((ability) => ability.dname), `${hero.data.localized_name} has an unknown ability`);
  }
});

test('every batch item exists and its recipe closes inside the batch', () => {
  for (const key of DB.batch.items) {
    const item = DB.items[key];
    assert(item && item.cost > 0, `item ${key}`);
    for (const part of item.components || []) assert(DB.batch.items.includes(part), `${key} needs ${part}`);
  }
});

test('hero stats follow the Dota formulas', () => {
  const sven = heroByName('Sven');
  const level1 = heroStats(sven, 1);
  assertNear(level1.maxHp, sven.base_health + sven.base_str * HP_PER_STR, 0.001, 'max hp');
  assertNear(level1.maxMana, sven.base_mana + sven.base_int * 12, 0.001, 'max mana');
  assertNear(level1.armor, sven.base_armor + sven.base_agi / 6, 0.001, 'armor');
  assertNear(level1.damageMin, sven.base_attack_min + sven.base_str, 0.001, 'damage');
  assertNear(level1.attackInterval, sven.attack_rate / ((sven.base_attack_time + sven.base_agi) / 100), 0.001, 'attack interval');
  const level5 = heroStats(sven, 5);
  assertNear(level5.str, sven.base_str + sven.str_gain * 4, 0.001, 'strength at level 5');
  assert(level5.maxHp > level1.maxHp, 'hp grows with level');
});

test('armor reduces physical damage', () => {
  assertNear(armorMultiplier(0), 1, 1e-9, 'no armor');
  assertNear(armorMultiplier(10), 0.625, 1e-9, '10 armor');
  assert(armorMultiplier(-5) > 1, 'negative armor amplifies');
});

test('a melee hero walks to a creep and kills it', () => {
  const sim = createSim(1);
  const hero = addHero(sim, heroByName('Sven'), 1, HERO_TEAM, 500, 500);
  const creep = addTestCreep(sim, 900, 500, { moveSpeed: 0, damageMin: 0, damageMax: 0 });
  orderAttack(hero, creep);
  runFor(sim, 20);
  assert(creep.dead, 'creep should be dead');
  assert(!hero.dead && hero.hp === hero.stats.maxHp, 'hero took no damage');
  assert(hero.x > 700, 'hero walked toward the creep');
});

test('a ranged attack travels as a projectile before it hurts', () => {
  const sim = createSim(1);
  const hero = addHero(sim, heroByName('Sniper'), 1, HERO_TEAM, 500, 500);
  const creep = addTestCreep(sim, 900, 500, { moveSpeed: 0, damageMin: 0, damageMax: 0, attackRange: 0 });
  orderAttack(hero, creep);
  let sawProjectile = false;
  for (let t = 0; t < 3 && creep.hp === creep.stats.maxHp; t += TEST_STEP) {
    stepSim(sim, TEST_STEP);
    if (sim.projectiles.length) {
      sawProjectile = true;
      assert(creep.hp === creep.stats.maxHp || sim.projectiles.length === 0, 'no damage while in flight');
    }
  }
  assert(sawProjectile, 'a projectile was launched');
  assert(creep.hp < creep.stats.maxHp, 'the projectile landed');
  assertNear(hero.x, 500, 0.001, 'sniper did not need to walk');
});

test('moving cancels an attack that has not landed', () => {
  const sim = createSim(1);
  const hero = addHero(sim, heroByName('Sven'), 1, HERO_TEAM, 500, 500);
  const creep = addTestCreep(sim, 560, 500, { moveSpeed: 0, damageMin: 0, damageMax: 0 });
  orderAttack(hero, creep);
  stepSim(sim, TEST_STEP);
  assert(hero.windup !== null, 'attack wind-up started');
  orderMove(hero, 100, 500);
  runFor(sim, 1);
  assert(creep.hp === creep.stats.maxHp, 'the cancelled attack did no damage');
  assert(hero.attackCooldown === 0, 'a cancelled attack does not use the cooldown');
});

test('an idle hero defends itself', () => {
  const sim = createSim(1);
  const hero = addHero(sim, heroByName('Luna'), 1, HERO_TEAM, 500, 500);
  const creep = addTestCreep(sim, 800, 500, {});
  runFor(sim, 20);
  assert(creep.dead, 'creep should be dead');
  assert(!hero.dead, 'hero survived one creep');
});

test('units do not stand on top of each other', () => {
  const sim = createSim(1);
  const a = addTestCreep(sim, 500, 500, { moveSpeed: 0 });
  const b = addTestCreep(sim, 500, 500, { moveSpeed: 0 });
  runFor(sim, 0.5);
  assert(distance(a, b) >= a.radius + b.radius - 0.001, 'units were pushed apart');
});

test('clearing a wave starts the next round one level higher', () => {
  const game = createGame(heroByName('Sven'), 7);
  for (let t = 0; t < 120 && game.round < 2; t += TEST_STEP) stepPlaying(game);
  assert(game.round === 2, `reached round ${game.round}, phase ${game.phase}`);
  assert(game.hero.level === 2, `hero level ${game.hero.level}`);
});

test('the match ends when the hero dies', () => {
  const game = createGame(heroByName('Crystal Maiden'), 7);
  game.hero.baseStats = Object.assign({}, game.hero.baseStats, { maxHp: 1, hpRegen: 0 });
  game.hero.hp = 1;
  for (let t = 0; t < 60 && game.phase !== 'lost'; t += TEST_STEP) stepPlaying(game);
  assert(game.phase === 'lost', `phase ${game.phase}`);
});

test('the same seed plays the same match', () => {
  const play = () => {
    const game = createGame(heroByName('Viper'), 42);
    for (let t = 0; t < 30; t += TEST_STEP) stepPlaying(game);
    return `${game.round} ${game.hero.hp} ${game.hero.x} ${game.sim.units.length} ${game.hero.abilities.map((ability) => ability.key)}`;
  };
  assert(play() === play(), 'two runs with one seed differ');
});

// ---- Abilities ----

function batchAbilities(heroData) {
  return DB.batch.heroes.find((entry) => entry.key === heroData.name).abilities;
}

// A hero with its batch abilities that only does what the test orders.
function addTestHero(sim, name, level, x, y, team) {
  const data = heroByName(name);
  const hero = addHero(sim, data, level, team === undefined ? HERO_TEAM : team, x, y);
  giveAbilities(hero, batchAbilities(data));
  // Without the damage intelligence adds to spells, so the tests can expect the numbers of the data.
  hero.baseStats.spellAmp = 0;
  recomputeStats(hero);
  hero.acquireRange = 0;
  return hero;
}

// Sets an ability's level directly, skipping the levelling rules. Returns its index.
function teach(hero, key, level) {
  const index = hero.abilities.findIndex((ability) => ability.key === key);
  assert(index !== -1, `${hero.name} does not have ${key}`);
  const ability = hero.abilities[index];
  ability.level = level || 1;
  if (ability.def.charges) ability.charges = abilityValue(ability, ability.def.charges.count);
  refreshPassives(hero);
  return index;
}

function fillMana(hero) {
  hero.baseStats.maxMana = 99999;
  recomputeStats(hero);
  hero.mana = 99999;
}

// A creep that stands still and never attacks unless the overrides say otherwise.
function addDummy(sim, x, y, overrides) {
  const creep = addTestCreep(sim, x, y, Object.assign({ maxHp: 5000, moveSpeed: 0, damageMin: 0, damageMax: 0 }, overrides));
  creep.acquireRange = 0;
  return creep;
}

function hitsOn(sim, unit) {
  return sim.events.filter((event) => event.type === 'damage' && event.targetId === unit.id).length;
}

// Steps until `done()` is true; fails if it takes longer than `seconds`. Returns the time it took.
function runUntil(sim, seconds, done, what) {
  for (let t = 0; t < seconds; t += TEST_STEP) {
    if (done()) return t;
    stepSim(sim, TEST_STEP);
  }
  assert(done(), `timed out waiting for ${what}`);
  return seconds;
}

test('hotkeys: Q W E R T Y in the order of the abilities', () => {
  const keysOf = (name) => {
    const hero = addTestHero(createSim(1), name, 1, 500, 500);
    return abilityHotkeys(hero.abilities).join('');
  };
  assert(keysOf('Sven') === 'qwer', `Sven: ${keysOf('Sven')}`);
  assert(keysOf('Sniper') === 'qwert', `Sniper: ${keysOf('Sniper')}`);
  assert(keysOf('Zeus') === 'qwert', `Zeus: ${keysOf('Zeus')}`);
  const drafted = ['luna_eclipse', 'sven_warcry', 'zuus_arc_lightning', 'sven_gods_strength', 'axe_counter_helix']
    .map((key) => ({ key, def: ABILITY_DEFS[key] }));
  assert(abilityHotkeys(drafted).join('') === 'qwert', `drafted: ${abilityHotkeys(drafted).join('')}`);
});

test('levelling: basics one level every two hero levels, ultimate at 6/12/18', () => {
  const sim = createSim(1);
  const sven = addTestHero(sim, 'Sven', 1, 500, 500);
  const [bolt, , warcry, ult] = sven.abilities;
  assert(sven.skillPoints === 1, 'one point at level 1');
  assert(levelProblem(sven, ult) === 'heroLevel', 'no ultimate at level 1');
  assert(levelUpAbility(sven, 0) && bolt.level === 1 && sven.skillPoints === 0, 'spent the point on Storm Hammer');
  assert(levelProblem(sven, warcry) === 'points', 'no points left');
  setHeroLevel(sven, 2);
  assert(levelProblem(sven, bolt) === 'heroLevel', 'Storm Hammer 2 needs hero level 3');
  assert(levelUpAbility(sven, 2), 'Warcry at level 2');
  setHeroLevel(sven, 3);
  assert(levelUpAbility(sven, 0) && bolt.level === 2, 'Storm Hammer 2 at level 3');
  setHeroLevel(sven, 5);
  assert(!levelUpAbility(sven, 3), 'ultimate still locked at level 5');
  setHeroLevel(sven, 6);
  assert(levelUpAbility(sven, 3) && ult.level === 1, 'ultimate at level 6');
  assert(levelProblem(sven, ult) === 'heroLevel' && heroLevelForNextLevel(ult) === 12, 'ultimate 2 waits for level 12');
  setHeroLevel(sven, 18);
  assert(levelUpAbility(sven, 3) && levelUpAbility(sven, 3) && ult.level === 3, 'ultimate maxed at 18');
  assert(levelProblem(sven, ult) === 'max', 'ultimate stops at 3');
  while (levelUpAbility(sven, 0));
  assert(bolt.level === 4 && levelProblem(sven, bolt) === 'max', 'basics stop at 4');
  const sniper = addTestHero(sim, 'Sniper', 10, 600, 500);
  const grenade = sniper.abilities.findIndex((ability) => ability.key === 'sniper_concussive_grenade');
  assert(levelUpAbility(sniper, grenade) && !levelUpAbility(sniper, grenade), 'one-level abilities stop at 1');
});

test('casting spends mana and starts the cooldown', () => {
  const sim = createSim(1);
  const sven = addTestHero(sim, 'Sven', 1, 500, 500);
  const index = teach(sven, 'sven_storm_bolt');
  const ability = sven.abilities[index];
  const creep = addDummy(sim, 800, 500);
  const manaBefore = sven.mana;
  assert(orderCast(sven, index, creep) === null, 'the order was accepted');
  runUntil(sim, 3, () => ability.cooldown > 0, 'the cast');
  assertNear(sven.mana, manaBefore - abilityManaCost(ability), 1, 'mana');
  assertNear(ability.cooldown, abilityCooldown(ability), 0.05, 'cooldown');
  assert(castProblem(sven, ability) === 'cooldown', 'cannot cast again yet');
  runFor(sim, abilityCooldown(ability) + 0.1);
  assert(ability.cooldown === 0, 'the cooldown ran out');
});

test('castProblem names what stops a cast', () => {
  const sim = createSim(1);
  const sven = addTestHero(sim, 'Sven', 1, 500, 500);
  const [bolt, cleave] = sven.abilities;
  assert(castProblem(sven, bolt) === 'unlearned', 'unlearned');
  teach(sven, 'sven_storm_bolt');
  teach(sven, 'sven_great_cleave');
  assert(castProblem(sven, bolt) === null, 'ready');
  assert(castProblem(sven, cleave) === 'passive', 'passive');
  sven.mana = 0;
  assert(castProblem(sven, bolt) === 'mana', 'mana');
  sven.mana = sven.stats.maxMana;
  bolt.cooldown = 5;
  assert(castProblem(sven, bolt) === 'cooldown', 'cooldown');
  bolt.cooldown = 0;
  addMod(sim, sven, { id: 'test:silence', sourceId: 0, duration: 5, flags: ['silenced'] });
  assert(castProblem(sven, bolt) === 'silenced', 'silenced');
  removeMod(sven, 'test:silence');
  addMod(sim, sven, { id: 'test:stun', sourceId: 0, duration: 5, flags: ['stunned'] });
  assert(castProblem(sven, bolt) === 'silenced', 'stunned');
  assert(orderCast(sven, 0, sven) === 'silenced' && sven.order.type === 'idle', 'a refused order changes nothing');

  const viper = addTestHero(sim, 'Viper', 1, 700, 500);
  assert(castProblem(viper, viper.abilities[teach(viper, 'viper_poison_attack')]) === 'passive', 'toggles are not cast');
  const sniper = addTestHero(sim, 'Sniper', 1, 900, 500);
  const shrapnel = sniper.abilities[teach(sniper, 'sniper_shrapnel')];
  shrapnel.charges = 0;
  assert(castProblem(sniper, shrapnel) === 'charges', 'charges');
});

test('the caster walks into range before casting', () => {
  const sim = createSim(1);
  const sven = addTestHero(sim, 'Sven', 1, 200, 500);
  const index = teach(sven, 'sven_storm_bolt');
  const ability = sven.abilities[index];
  const creep = addDummy(sim, 1500, 500);
  orderCast(sven, index, creep);
  runFor(sim, 0.5);
  assert(sven.x > 200 && ability.cooldown === 0, 'walking, not cast yet');
  runUntil(sim, 10, () => ability.cooldown > 0, 'the cast');
  const reach = abilityCastRange(ability) + sven.radius + creep.radius;
  assert(distance(sven, creep) <= reach + 0.001, `cast from ${distance(sven, creep)}, reach ${reach}`);
  assert(distance(sven, creep) > reach - 10, 'stopped as soon as it was in range');
});

test('a spell projectile delays the hit', () => {
  const sim = createSim(1);
  const sven = addTestHero(sim, 'Sven', 1, 500, 500);
  const index = teach(sven, 'sven_storm_bolt');
  const creep = addDummy(sim, 1100, 500);
  orderCast(sven, index, creep);
  runUntil(sim, 3, () => sven.abilities[index].cooldown > 0, 'the cast');
  assert(sim.projectiles.length === 1 && creep.hp === 5000, 'the hammer is in flight and nothing was hit yet');
  const flight = runUntil(sim, 3, () => creep.hp < 5000, 'the hit');
  assertNear(flight, 600 / abilityValue(sven.abilities[index], 'bolt_speed'), 0.1, 'flight time');
});

test('stun: the target cannot act until it wears off', () => {
  const sim = createSim(1);
  const sven = addTestHero(sim, 'Sven', 1, 500, 500);
  fillMana(sven);
  const index = teach(sven, 'sven_storm_bolt');
  const creep = addTestCreep(sim, 800, 500, { maxHp: 5000, moveSpeed: 0, damageMin: 10, damageMax: 10, attackRange: 2000 });
  runFor(sim, 2);
  assert(hitsOn(sim, sven) > 0, 'the creep attacks while it can');
  orderCast(sven, index, creep);
  runUntil(sim, 3, () => creep.flags.stunned, 'the stun');
  sim.events.length = 0;
  const duration = abilityValue(sven.abilities[index], 'bolt_stun_duration');
  runFor(sim, duration - 0.1);
  assert(hitsOn(sim, sven) === 0, 'no attacks while stunned');
  runFor(sim, 3);
  assert(!creep.flags.stunned && hitsOn(sim, sven) > 0, 'it attacks again afterwards');
});

test('slow: the target moves slower until it wears off', () => {
  const sim = createSim(1);
  const maiden = addTestHero(sim, 'Crystal Maiden', 1, 500, 500);
  const index = teach(maiden, 'crystal_maiden_crystal_nova');
  const ability = maiden.abilities[index];
  const creep = addDummy(sim, 900, 500, { moveSpeed: 300 });
  orderCast(maiden, index, { x: 900, y: 500 });
  runUntil(sim, 3, () => creep.stats.moveSpeed < 300, 'the slow');
  const slow = Math.abs(abilityValue(ability, 'movespeed_slow'));
  assertNear(creep.stats.moveSpeed, 300 * (1 - slow / 100), 0.001, 'slowed speed');
  assert(creep.hp < 5000, 'the nova also hurt');
  assert(unitStatusLabels(creep).some((label) => label.text === 'lento'), 'shown as slowed');
  runFor(sim, abilityValue(ability, 'duration') + 0.5);
  assert(creep.stats.moveSpeed === 300, 'back to normal');
});

test('root: the target cannot move or attack, and takes damage over time', () => {
  const sim = createSim(1);
  const maiden = addTestHero(sim, 'Crystal Maiden', 1, 500, 500);
  const index = teach(maiden, 'crystal_maiden_frostbite');
  const creep = addDummy(sim, 900, 500, { moveSpeed: 300 });
  orderCast(maiden, index, creep);
  runUntil(sim, 3, () => creep.flags.rooted, 'the root');
  assert(creep.flags.disarmed, 'Frostbite also disarms');
  orderMove(creep, 1500, 500);
  const x = creep.x;
  runFor(sim, 1);
  assertNear(creep.x, x, 0.001, 'rooted in place');
  assert(creep.hp < 5000, 'damage over time');
  runFor(sim, abilityValue(maiden.abilities[index], 'duration') + 1);
  assert(!creep.flags.rooted && creep.x > x + 100, 'walks again afterwards');
});

test('silence: the target cannot cast', () => {
  const sim = createSim(1);
  const skywrath = addTestHero(sim, 'Skywrath Mage', 1, 500, 500);
  const index = teach(skywrath, 'skywrath_mage_ancient_seal');
  const enemy = addTestHero(sim, 'Sven', 1, 900, 500, CREEP_TEAM);
  const bolt = enemy.abilities[teach(enemy, 'sven_storm_bolt')];
  orderCast(skywrath, index, enemy);
  runUntil(sim, 3, () => enemy.flags.silenced, 'the silence');
  assert(castProblem(enemy, bolt) === 'silenced', 'silenced heroes cannot cast');
  assert(orderCast(enemy, 0, skywrath) === 'silenced', 'the order is refused');
  runFor(sim, abilityValue(skywrath.abilities[index], 'seal_duration') + 0.5);
  assert(castProblem(enemy, bolt) === null, 'can cast again afterwards');
});

test('disarm and knockback: the grenade pushes away and stops attacks', () => {
  const sim = createSim(1);
  const sniper = addTestHero(sim, 'Sniper', 1, 300, 500);
  const index = teach(sniper, 'sniper_concussive_grenade');
  const ability = sniper.abilities[index];
  const creep = addTestCreep(sim, 800, 500, { maxHp: 5000, moveSpeed: 0, damageMin: 10, damageMax: 10, attackRange: 2000 });
  orderCast(sniper, index, { x: 750, y: 500 });
  runUntil(sim, 3, () => creep.flags.disarmed, 'the grenade');
  sim.events.length = 0;
  runFor(sim, abilityValue(ability, 'debuff_duration') - 0.2);
  assert(hitsOn(sim, sniper) === 0, 'no attacks while disarmed');
  assertNear(creep.x, 800 + abilityValue(ability, 'knockback_distance'), 1, 'pushed away from the blast');
  runFor(sim, 3);
  assert(!creep.flags.disarmed && hitsOn(sim, sniper) > 0, 'it attacks again afterwards');
});

test('taunt: enemies are forced to attack the caster', () => {
  const sim = createSim(1);
  const axe = addTestHero(sim, 'Axe', 1, 500, 500);
  const index = teach(axe, 'axe_berserkers_call');
  const creep = addDummy(sim, 640, 500, { damageMin: 10, damageMax: 10 });
  runFor(sim, 1.5);
  assert(hitsOn(sim, axe) === 0, 'the dummy does not attack on its own');
  orderCast(axe, index, null);
  runUntil(sim, 2, () => creep.flags.taunted, 'the taunt');
  assert(findMod(axe, 'axe_berserkers_call:armor'), 'Axe gets his armor');
  runFor(sim, abilityValue(axe.abilities[index], 'duration') + 0.5);
  assert(hitsOn(sim, axe) > 0, 'the taunted creep attacked Axe');
  assert(!creep.flags.taunted, 'the taunt wore off');
});

test('damage over time ticks once per second', () => {
  const sim = createSim(1);
  const axe = addTestHero(sim, 'Axe', 1, 500, 500);
  const index = teach(axe, 'axe_battle_hunger');
  const creep = addDummy(sim, 800, 500);
  orderCast(axe, index, creep);
  runUntil(sim, 3, () => findMod(creep, 'axe_battle_hunger:hunger'), 'Battle Hunger');
  runFor(sim, 3.5);
  assertNear(5000 - creep.hp, 3 * abilityValue(axe.abilities[index], 'damage_per_second'), 0.001, 'three ticks of pure damage');
});

test('a zone ticks on whoever is inside and then expires', () => {
  const sim = createSim(1);
  const sniper = addTestHero(sim, 'Sniper', 1, 300, 500);
  const index = teach(sniper, 'sniper_shrapnel');
  const ability = sniper.abilities[index];
  const inside = addDummy(sim, 900, 500);
  const outside = addDummy(sim, 900, 500 + abilityValue(ability, 'radius') + 100);
  orderCast(sniper, index, { x: 900, y: 500 });
  runUntil(sim, 5, () => sim.zones.length === 1, 'the zone');
  assert(sim.zones[0].radius === abilityValue(ability, 'radius') && sim.zones[0].color, 'the zone can be drawn');
  runFor(sim, 2.5);
  assertNear(5000 - inside.hp, 2 * abilityValue(ability, 'shrapnel_damage'), 0.001, 'two ticks');
  assert(inside.stats.moveSpeed === 0 && findMod(inside, 'sniper_shrapnel:slow'), 'slowed inside');
  assert(outside.hp === 5000, 'nothing outside the area');
  runFor(sim, abilityValue(ability, 'duration'));
  assert(sim.zones.length === 0, 'the zone expired');
  const hp = inside.hp;
  runFor(sim, 2);
  assert(inside.hp === hp, 'no damage after it expires');
});

test('a chain never hits the same unit twice', () => {
  const sim = createSim(1);
  const zeus = addTestHero(sim, 'Zeus', 1, 400, 500);
  const index = teach(zeus, 'zuus_arc_lightning');
  const ability = zeus.abilities[index];
  assert(abilityValue(ability, 'jump_count') >= 2, 'the chain could come back if it were allowed to');
  const near = [addDummy(sim, 800, 500), addDummy(sim, 900, 500)];
  const far = addDummy(sim, 900, 500 + abilityValue(ability, 'radius') + 200);
  orderCast(zeus, index, near[0]);
  runFor(sim, 4);
  for (const creep of near) assert(hitsOn(sim, creep) === 1, `hit ${hitsOn(sim, creep)} times`);
  assert(hitsOn(sim, far) === 0, 'out of jump range');
  assert(sim.events.some((event) => event.type === 'fx' && event.kind === 'line'), 'the bolt can be drawn');
});

test('charges are spent per cast and come back with time', () => {
  const sim = createSim(1);
  const sniper = addTestHero(sim, 'Sniper', 1, 300, 500);
  fillMana(sniper);
  const index = teach(sniper, 'sniper_shrapnel');
  const ability = sniper.abilities[index];
  const count = abilityValue(ability, 'abilitycharges');
  assert(ability.charges === count && count > 1, `starts with ${count} charges`);
  for (let i = 1; i <= count; i++) {
    assert(orderCast(sniper, index, { x: 600, y: 500 }) === null, `cast ${i}`);
    runUntil(sim, 2, () => ability.charges === count - i, `charge ${i} to be spent`);
  }
  assert(orderCast(sniper, index, { x: 600, y: 500 }) === 'charges', 'no charges left');
  runFor(sim, abilityValue(ability, 'abilitychargerestoretime') + 0.5);
  assert(ability.charges >= 1, 'one charge came back');
  runFor(sim, abilityValue(ability, 'abilitychargerestoretime') * count);
  assert(ability.charges === count, 'never more than the maximum');
});

test('a toggled attack modifier spends mana only while it is on', () => {
  const sim = createSim(1);
  const viper = addTestHero(sim, 'Viper', 1, 500, 500);
  const index = teach(viper, 'viper_poison_attack');
  const creep = addDummy(sim, 800, 500);
  orderAttack(viper, creep);
  runFor(sim, 5);
  assert(viper.mana < viper.stats.maxMana - 20, 'each attack cost mana');
  assert(findMod(creep, 'viper_poison_attack:poison'), 'the creep is poisoned');
  toggleAutocast(viper, index);
  runFor(sim, abilityValue(viper.abilities[index], 'duration') + 2);
  const mana = viper.mana;
  runFor(sim, 5);
  assert(viper.mana >= mana, 'no mana spent while off');
  assert(!findMod(creep, 'viper_poison_attack:poison'), 'no more poison');
});

test('passives change stats as soon as they are learned', () => {
  const sim = createSim(1);
  const pa = addTestHero(sim, 'Phantom Assassin', 1, 300, 500);
  const immaterial = pa.abilities[teach(pa, 'phantom_assassin_immaterial')];
  assertNear(pa.stats.evasion, abilityValue(immaterial, 'evasion') / 100, 1e-9, 'evasion');

  const sniper = addTestHero(sim, 'Sniper', 1, 500, 500);
  const range = sniper.stats.attackRange;
  assert(levelUpAbility(sniper, sniper.abilities.findIndex((ability) => ability.key === 'sniper_take_aim')), 'learned Take Aim');
  const aim = sniper.abilities.find((ability) => ability.key === 'sniper_take_aim');
  assertNear(sniper.stats.attackRange, range + abilityValue(aim, 'passive_attack_range_bonus'), 1e-9, 'attack range');

  const maiden = addTestHero(sim, 'Crystal Maiden', 1, 700, 500);
  const regen = maiden.stats.manaRegen;
  teach(maiden, 'crystal_maiden_brilliance_aura', 4);
  assert(maiden.stats.manaRegen > regen, 'mana regeneration');

  const zeus = addTestHero(sim, 'Zeus', 1, 900, 500);
  const speed = zeus.stats.attackSpeed;
  const hands = teach(zeus, 'zuus_lightning_hands');
  assertNear(zeus.stats.attackSpeed, speed + abilityValue(zeus.abilities[hands], 'attack_speed_bonus'), 1e-9, 'attack speed while on');
  toggleAutocast(zeus, hands);
  assertNear(zeus.stats.attackSpeed, speed, 1e-9, 'attack speed while off');
});

test('a channel ends as soon as the caster gets another order', () => {
  const sim = createSim(1);
  const maiden = addTestHero(sim, 'Crystal Maiden', 6, 500, 500);
  fillMana(maiden);
  const index = teach(maiden, 'crystal_maiden_freezing_field');
  const creep = addDummy(sim, 700, 500);
  orderCast(maiden, index, null);
  runUntil(sim, 2, () => maiden.channel, 'the channel');
  assert(sim.zones.length === 1, 'the field is up');
  assert(heroEffects(maiden).some((effect) => effect.text === 'Canalizando'), 'shown as channeling');
  runFor(sim, 3);
  assert(maiden.channel && creep.hp < 5000, 'still channeling and hurting');
  orderMove(maiden, 100, 500);
  assert(maiden.channel === null, 'the order cut the channel');
  runFor(sim, 0.1);
  assert(sim.zones.length === 0, 'the field is gone');
  const hp = creep.hp;
  runFor(sim, 3);
  assert(creep.hp === hp, 'no more damage');
});

test('a stun also cuts a channel', () => {
  const sim = createSim(1);
  const maiden = addTestHero(sim, 'Crystal Maiden', 6, 500, 500);
  fillMana(maiden);
  orderCast(maiden, teach(maiden, 'crystal_maiden_freezing_field'), null);
  runUntil(sim, 2, () => maiden.channel, 'the channel');
  addMod(sim, maiden, { id: 'test:stun', sourceId: 0, duration: 1, flags: ['stunned'] });
  runFor(sim, 0.1);
  assert(maiden.channel === null && sim.zones.length === 0, 'the stun ended the field');
});

test('evasion makes attacks miss and a critical hit is announced', () => {
  const sim = createSim(1);
  const pa = addTestHero(sim, 'Phantom Assassin', 6, 500, 500);
  teach(pa, 'phantom_assassin_coup_de_grace');
  const creep = addDummy(sim, 560, 500);
  sim.rng = () => 0; // every roll succeeds
  orderAttack(pa, creep);
  runFor(sim, 2);
  const crit = sim.events.find((event) => event.type === 'crit');
  assert(crit && crit.amount > pa.stats.damageMax, 'a crit with more than normal damage');

  const dodger = addDummy(sim, 440, 500);
  addMod(sim, dodger, { id: 'test:evasion', sourceId: 0, duration: 60, stats: { evasion: 1 } });
  sim.events.length = 0;
  orderAttack(pa, dodger);
  runFor(sim, 3);
  assert(sim.events.some((event) => event.type === 'miss'), 'the attack missed');
  assert(dodger.hp === 5000, 'a miss does no damage');
});

test('Multicast repeats the spell and says how many times', () => {
  const sim = createSim(1);
  const ogre = addTestHero(sim, 'Ogre Magi', 18, 500, 500);
  const index = teach(ogre, 'ogre_magi_fireblast');
  teach(ogre, 'ogre_magi_multicast', 3);
  const creep = addDummy(sim, 800, 500, { maxHp: 50000 });
  sim.rng = () => 0;
  const mana = ogre.mana;
  orderCast(ogre, index, creep);
  runFor(sim, 4);
  assert(hitsOn(sim, creep) === 4, `hit ${hitsOn(sim, creep)} times`);
  assert(sim.events.some((event) => event.type === 'text' && event.text === 'x4'), 'announced x4');
  assert(mana - ogre.mana <= abilityManaCost(ogre.abilities[index]), 'paid for it only once');
});

test('status labels name what a unit cannot do', () => {
  const sim = createSim(1);
  const creep = addDummy(sim, 500, 500, { moveSpeed: 300 });
  assert(unitStatusLabels(creep).length === 0, 'nothing at first');
  for (const flag of ['stunned', 'rooted', 'silenced', 'disarmed', 'taunted']) {
    addMod(sim, creep, { id: `test:${flag}`, sourceId: 0, duration: 5, flags: [flag] });
  }
  const texts = unitStatusLabels(creep).map((label) => label.text).join(' ');
  assert(texts === 'aturdido provocado inmóvil silenciado desarmado', texts);
});

test('the hero panel lists active effects with their time left', () => {
  const sim = createSim(1);
  const sven = addTestHero(sim, 'Sven', 1, 500, 500);
  teach(sven, 'sven_great_cleave');
  orderCast(sven, teach(sven, 'sven_warcry'), null);
  runUntil(sim, 2, () => findMod(sven, 'sven_warcry:buff'), 'Warcry');
  const effects = heroEffects(sven);
  assert(effects.length === 1 && effects[0].text === DB.names.abilities.sven_warcry[0] && effects[0].good, 'only the timed buff, not the passive');
  assert(effects[0].time > 0 && effects[0].time <= abilityValue(sven.abilities[2], 'duration'), 'with its time left');
});

test('the ability bar has one slot per ability and stays off the hero panel', () => {
  const canvas = { width: 1280, height: 804 };
  const panel = heroPanelRect(canvas);
  for (const { data } of batchHeroes()) {
    const hero = addTestHero(createSim(1), data.localized_name, 1, 500, 500);
    const slots = abilityBarSlots(canvas, hero);
    assert(slots.length === hero.abilities.length, 'one slot per ability');
    assert(slots.map((slot) => slot.key).join('') === 'qwerty'.slice(0, slots.length), 'in hotkey order');
    for (const slot of slots) {
      assert(slot.x > panel.x + panel.width && slot.plus.x > panel.x + panel.width, `${data.localized_name}: a slot covers the hero panel`);
      assert(slot.y + slot.height <= canvas.height && slot.plus.y + slot.plus.height <= slot.y, 'the + sits above its slot');
    }
  }
});

test('every aimed ability of the batch has a cast range', () => {
  for (const { abilities } of batchHeroes()) {
    for (const { key } of abilities) {
      const ability = { key, def: ABILITY_DEFS[key], level: 1 };
      const aimed = ability.def.cast === 'unit' || ability.def.cast === 'point';
      if (aimed) assert(abilityCastRange(ability) > 0, `${key} has no cast range`);
      if (ability.def.aoe) assert(abilityAoe(ability) > 0, `${key} has no area`);
    }
  }
});

// Casts everything a hero has, then lets it fight for a while. aghanim: with the scepter and the shard.
function exerciseHero(name, maxed, aghanim) {
  const sim = createSim(3);
  const hero = addTestHero(sim, name, 25, 1000, 600);
  if (aghanim) {
    hero.gold = 1e5;
    assert(buyItem(hero, SCEPTER) === null, 'could not buy the scepter');
    hero.shard = true;
  }
  fillMana(hero);
  const enemyHero = addTestHero(sim, 'Axe', 25, 1200, 600, CREEP_TEAM);
  enemyHero.acquireRange = HERO_ACQUIRE_RANGE;
  const creeps = [addTestCreep(sim, 1150, 500, { maxHp: 3000 }), addTestCreep(sim, 1100, 700, { maxHp: 3000 }), addDummy(sim, 1300, 650)];
  for (const ability of hero.abilities) teach(hero, ability.key, maxed ? maxAbilityLevel(ability) : 1);

  hero.abilities.forEach((ability, index) => {
    try {
      const target = [enemyHero].concat(creeps).find((unit) => !unit.dead);
      if (ability.def.cast === 'toggle') {
        toggleAutocast(hero, index);
        toggleAutocast(hero, index);
      } else if (ability.def.cast !== 'passive' && target) {
        const problem = orderCast(hero, index, target);
        assert(problem === null, `could not cast: ${problem}`);
        runUntil(sim, 6, () => ability.cooldown > 0 || hero.order.type !== 'cast', 'the cast');
        runFor(sim, 2);
      }
    } catch (error) {
      throw new Error(`${ability.key} at level ${ability.level}: ${error.message}`);
    }
  });
  hero.acquireRange = HERO_ACQUIRE_RANGE;
  try {
    runFor(sim, 30);
  } catch (error) {
    throw new Error(`${name} fighting (${maxed ? 'max level' : 'level 1'}): ${error.message}`);
  }
  for (const unit of sim.units) {
    assert(Number.isFinite(unit.hp) && Number.isFinite(unit.x) && Number.isFinite(unit.y) && Number.isFinite(unit.mana), `${name}: a unit ended with a broken number`);
  }
}

test('all the abilities of the batch work at level 1', () => {
  let count = 0;
  for (const { data, abilities } of batchHeroes()) {
    exerciseHero(data.localized_name, false);
    count += abilities.length;
  }
  assert(count === 99, `the batch has ${count} abilities`);
});

test('all the abilities of the batch work at their maximum level', () => {
  for (const { data } of batchHeroes()) exerciseHero(data.localized_name, true);
});

test('all the abilities work with the Aghanim scepter and shard, at level 1 and at their maximum', () => {
  for (const { data } of batchHeroes()) {
    exerciseHero(data.localized_name, false, true);
    exerciseHero(data.localized_name, true, true);
  }
});

test('zones: a channel whose last blow takes its owner away does not break anything', () => {
  const sim = createSim(1);
  const hero = addTestHero(sim, 'Lich', 5, 500, 500);
  hero.channel = addZone(sim, {
    x: 500, y: 500, radius: 10, duration: 0.5, interval: 0.5, followId: hero.id, channelOf: hero.id,
    run: () => { sim.units = []; },
  });
  runFor(sim, 1);
  assert(!sim.zones.length, 'over');
});

test('facts: every ability shows numbers, all of them real, and the level ones change', () => {
  for (const key of draftPool()) {
    const facts = abilityFacts(key);
    assert(facts.length > 0, `${key} shows nothing`);
    for (const fact of facts) assert(fact.label && fact.values.every((value) => value !== 'NaN'), `${key}: ${factText(fact)}`);
    if (maxAbilityLevel(newAbility(key)) > 1) assert(facts.some((fact) => fact.values.length > 1), `${key} never improves`);
  }
  assert(factText(abilityFacts('sven_storm_bolt')[0]) === 'Daño 80/160/240/320', factText(abilityFacts('sven_storm_bolt')[0]));
  assert(abilityFacts('necrolyte_reapers_scythe')[0].values[0] === '70', 'a share as a percentage');
});

test('names: no two abilities, heroes or relics share one', () => {
  const names = draftPool().map((key) => DB.abilities[key].dname).concat(Object.values(DB.names.heroes), Object.values(RELICS).map((relic) => relic.name));
  const twice = names.filter((name, i) => names.indexOf(name) !== i);
  assert(!twice.length, twice.join());
});

test('rivals: how strong they are changes their gold and never yours', () => {
  const setup = createSetup(4);
  setupBan(setup, null);
  setup.rivals = 0;
  const match = matchFromSetup(setup, setup.offer[0]);
  const [you, rival] = match.players.map((player) => player.game);
  for (const source of ['rounds', 'bets']) {
    const before = [you.hero.gold, rival.hero.gold];
    earn(you, 100, source);
    earn(rival, 100, source);
    assert(you.hero.gold === before[0] + 100, 'yours is whole');
    assert(rival.hero.gold === before[1] + (source === 'rounds' ? 70 : 100), `${source}: ${rival.hero.gold - before[1]}`);
  }
  assert(RIVALS[EVEN_RIVALS].gold === 1, 'the even ones play by the same rules');
});

test('screen: what you use while fighting is in the strip, never over the arena, and nothing overlaps', () => {
  const canvas = { width: 1280, height: 804 };
  const game = createGame(heroByName('Sven'), 3);
  for (const key of draftPool().slice(0, 6)) addAbility(game.hero, key);
  giveBook(game.hero, 'retrain');
  const slots = abilityBarSlots(canvas, game.hero);
  const boxes = [heroPanelRect(canvas), ...slots, ...slots.map((slot) => slot.plus), ...inventorySlots(canvas), neutralSlot(canvas),
    shopButton(canvas), speedButton(canvas), soundButton(canvas), ...bookButtons(canvas, game.hero)];
  boxes.forEach((box, i) => {
    assert(box.y >= viewHeight(canvas) && box.y + box.height <= canvas.height, `box ${i} leaves the strip`);
    assert(box.x >= 0 && box.x + box.width <= canvas.width, `box ${i} leaves the screen`);
    boxes.slice(i + 1).forEach((other, j) => {
      const apart = box.x + box.width <= other.x || other.x + other.width <= box.x || box.y + box.height <= other.y || other.y + other.height <= box.y;
      assert(apart, `boxes ${i} and ${i + 1 + j} overlap`);
    });
  });
});

test('controls: any key can change, two actions never share one, and what was saved comes back', () => {
  try {
    assert(new Set(Object.values(KEYS)).size === ACTIONS.length, 'the ones it comes with are all different');
    assert(keysOf('ability') === 'Q W E R T Y' && keysOf('item') === '1 2 3 4 5 6', 'the ones it comes with');
    assert(setKey('ability1', '1') && KEYS.ability1 === '1' && KEYS.item1 === 'q', 'they trade');
    assert(!setKey('ability1', 'escape') && !setKey('ability1', 'f5') && KEYS.ability1 === '1', 'some are not for changing');
    assert(keyName({ code: 'Digit1', key: '!' }) === '1' && keyName({ code: 'KeyQ', key: 'Q' }) === 'q', 'Shift does not hide the key');
    const saved = JSON.parse(JSON.stringify(KEYS));
    resetKeys();
    loadKeys(saved);
    assert(actionOf('q') === 'item1', 'saved');
    loadKeys({ ability1: 'w', item1: 5 });
    assert(actionOf('w') === 'ability2' && KEYS.item1 === '1', 'a broken one is ignored');
  } finally {
    resetKeys();
  }
  const canvas = { width: 1280, height: 804 };
  for (const box of keyRows(canvas).concat(Object.values(keyScreenButtons(canvas)))) assert(box.x >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 804, 'fits');
});

test('strip: abilities and items change places, and an item keeps its place when others come and go', () => {
  const sim = createSim(1);
  const sven = addTestHero(sim, 'Sven', 10, 500, 500);
  sven.gold = 100000;
  const [first, second] = sven.abilities;
  sven.order = { type: 'cast', index: 0 };
  assert(swapAbilities(sven, 0, 1) && sven.abilities[0] === second && sven.abilities[1] === first && sven.order.index === 1, 'trade');
  assert(!swapAbilities(sven, 0, 9), 'nothing there');
  for (const key of ['chainmail', 'broadsword', 'boots']) buyItem(sven, key);
  assert(moveItem(sven, 2, 5) && itemAt(sven, 5).key === 'boots' && !itemAt(sven, 2), 'to an empty place');
  assert(moveItem(sven, 5, 0) && itemAt(sven, 0).key === 'boots' && itemAt(sven, 5).key === 'chainmail', 'they trade');
  sellItem(sven, 0);
  assert(itemAt(sven, 1).key === 'broadsword' && itemAt(sven, 5).key === 'chainmail', 'the rest stay');
  buyItem(sven, 'own_thorns');
  assert(sven.items.length === 1 && itemAt(sven, 5).key === 'own_thorns', 'in the place of a part it used');
  buyItem(sven, 'gloves');
  assert(itemAt(sven, 0).key === 'gloves', 'the first free place');
});

test('counters: every trait has an answer and three hunters, every hero hunts one', () => {
  for (const { data } of batchHeroes()) assert(TRAITS[PREY[data.name]], data.name);
  for (const trait of TRAIT_KEYS) {
    assert(TRAITS[trait].items.length && TRAITS[trait].items.every((key) => DB.counters.includes(key)), trait);
    assert(Object.values(PREY).filter((prey) => prey === trait).length === 3, `${trait}: hunters`);
  }
  for (const key of DB.counters) {
    assert(stopsTraits(key).length && ITEM_DEFS[key].text && DB.icons[key], key);
    assert(DB.items[key].components.reduce((sum, part) => sum + itemCost(part), 0) < itemCost(key), `${key}: the recipe costs something`);
  }
});

test('counters: each item does what it says', () => {
  const pair = (item) => {
    const sim = createSim(5);
    const me = addTestHero(sim, 'Sven', 15, 500, 500);
    const other = addTestHero(sim, 'Sniper', 15, 600, 500);
    other.team = 1;
    me.gold = 100000;
    assert(buyItem(me, item) === null, item);
    return { sim, me, other };
  };
  const hit = (sim, from, to) => landAttack(sim, from, to, { damage: 100 });
  let { sim, me, other } = pair('own_thorns');
  let hp = other.hp;
  hit(sim, other, me);
  assert(hp - other.hp > 15, 'thorns give it back');
  ({ sim, me, other } = pair('own_salt'));
  hit(sim, me, other);
  hp = other.hp;
  healUnit(other, 100);
  assert(Math.abs(other.hp - hp - 35) < 0.01, 'heals 65% less');
  ({ sim, me, other } = pair('own_eye'));
  other.stats.evasion = 1;
  hp = other.hp;
  hit(sim, me, other);
  assert(other.hp < hp, 'nothing dodges it');
  ({ sim, me, other } = pair('own_file'));
  const armor = other.stats.armor;
  for (let i = 0; i < 6; i++) hit(sim, me, other);
  assert(Math.abs(other.stats.armor - (armor - 10)) < 0.01, 'up to 10 of armor');
  ({ sim, me, other } = pair('own_anchor'));
  addMod(sim, me, { id: 'x', sourceId: other.id, duration: 2, flags: ['stunned'] });
  assert(Math.abs(findMod(me, 'x').duration - 0.7) < 0.01, 'a shorter stun');
  ({ sim, me, other } = pair('own_muzzle'));
  assert(useItem(sim, me, 0) === null && other.flags.silenced && !me.flags.silenced, 'silence');
  ({ sim, me, other } = pair('own_bolas'));
  assert(useItem(sim, me, 0) === null && other.flags.rooted, 'rooted');
  ({ sim, me, other } = pair('own_poncho'));
  assert(me.stats.magicResist > other.stats.magicResist + 20, 'less from spells');
  const plain = pair('own_eye');
  ({ sim, me, other } = pair('own_bones'));
  other.hp = other.stats.maxHp;
  hp = other.hp;
  hit(sim, me, other);
  assert(hp - other.hp > hp * 0.015, 'a share of its health');
  // The hunter: more damage in a duel to whoever has the trait.
  ({ me, other, sim } = plain);
  me.gift = 'npc_dota_hero_sven';
  const without = applyDamage(sim, me, other, 100, 'pure');
  other.duelTraits = ['ranged'];
  assert(Math.abs(applyDamage(sim, me, other, 100, 'pure') / without - 1.15) < 0.001, 'the hunter hits harder');
});

test('counters: a computer player buys what stops its rival, and makes room later', () => {
  const match = createMatch(null, 12);
  const [a, b] = match.players;
  match.duel = { round: 2, a, b, bets: [], state: 'betting', time: 0 };
  match.round = 1;
  const { hero } = a.game;
  hero.gold = 5000;
  b.game.hero.baseStats = Object.assign({}, b.game.hero.baseStats, { attackSpeed: 600 });
  refreshPassives(b.game.hero);
  a.game.picks = 5;
  const key = aiCounter(a.game);
  assert(key && stopsTraits(key).some((trait) => traitsOf(b.game.hero).includes(trait)), String(key));
  assert(aiCounter(a.game) === null, 'one at a time');
  assert(answersTo(hero, b.game.hero).some((answer) => answer.by === key), 'and it counts for the odds');
  while (hero.items.length < INVENTORY_SIZE) buyItem(Object.assign(hero, { gold: 9999 }), 'chainmail');
  aiMakeRoom(a.game, a.brain);
  assert(!hero.items.some((item) => item.key === key), 'out when the bag is full');
});

test('what is coming: the wave with its creeps, the boss, or your own duel', () => {
  const setup = createSetup(4);
  setupBan(setup, null);
  const match = matchFromSetup(setup, setup.offer[0]);
  const { game } = match.players[0];
  let coming = comingUp(game);
  assert(coming.kind === 'wave' && coming.wave.length && coming.seconds === PREP_TIME, 'the first wave');
  for (const { key } of coming.wave) assert(DB.looks.creeps[key], key);
  match.round = ROSHAN_EVERY - 1;
  assert(comingUp(game).kind === 'boss', 'the boss');
  match.round = 1;
  match.duel = { round: 2, a: match.players[3], b: match.players[0], bets: [], state: 'betting', time: 0 };
  coming = comingUp(game);
  assert(coming.kind === 'duel' && coming.rival === match.players[3], 'your duel');
  match.phase = 'fight';
  assert(comingUp(game) === null, 'nothing while fighting');
  const ear = createEar();
  match.phase = 'prep';
  game.timer = 3.4;
  listenGame(ear, game, []);
  game.timer = 2.9;
  assert(listenGame(ear, game, []).some((cue) => cue.name === 'tick'), 'the last seconds are heard');
  assert(!listenGame(ear, game, []).some((cue) => cue.name === 'tick'), 'once each');
});

test('grounds: each stage has its own, it changes after the boss, and past the last one they come round', () => {
  const at = (round, phase) => groundOf({ round, phase });
  assert(at(0, 'prep') === 'field' && at(6, 'fight') === 'field' && at(6, 'prep') === 'autumn', 'after the boss');
  assert(new Set([1, 7, 13, 19, 25].map((round) => at(round, 'fight'))).size === STAGE_GROUNDS.length, 'five different ones');
  assert(at(31, 'fight') === 'field', 'round again');
  for (const kind of STAGE_GROUNDS) assert(GROUNDS[kind].name && GROUNDS[kind].trees.length === 3, kind);
});

// ---- Gifts ----

// A hero of a real game, with its gift, and an enemy next to it.
function gifted(name, level = 5) {
  const game = createGame(heroByName(name), 21);
  const { sim, hero } = game;
  game.phase = 'fight';
  setHeroLevel(hero, level);
  refreshPassives(hero);
  hero.hp = hero.stats.maxHp;
  return { game, sim, hero, enemy: addDummy(sim, hero.x + 80, hero.y) };
}
const giftHit = (sim, hero, enemy) => {
  const attack = { damage: 100 };
  runHooks(sim, hero, 'onAttackStart', enemy, attack);
  return attack.damage;
};

test('gifts: every hero has its own, with a name, a text that fits and something that it does', () => {
  const heroes = batchHeroes().map(({ data }) => data.name);
  assert(heroes.length === Object.keys(GIFTS).length && heroes.every((name) => GIFTS[name]), 'one each');
  const hooks = ['onAttackStart', 'onAttackLanded', 'onAttacked', 'onDamaged', 'onKill', 'onCast', 'onStep'];
  for (const [name, gift] of Object.entries(GIFTS)) {
    assert(gift.name && gift.text && gift.text.length < 105, name);
    assert(Object.keys(gift).every((key) => ['name', 'text', 'stats'].includes(key) || hooks.includes(key)), `${name}: unknown field`);
    assert(Object.keys(gift).length > 2, `${name} does nothing`);
  }
  assert(new Set(Object.values(GIFTS).map((gift) => gift.name)).size === heroes.length, 'no repeated name');
  const plain = addTestHero(createSim(1), 'Sven', 5, 0, 0);
  assert(giftOf(plain) === null, 'only in a real game');
});

test('gifts: the ones that change a blow', () => {
  const viper = gifted('Viper');
  assertNear(giftHit(viper.sim, viper.hero, viper.enemy), 100, 0.01, 'healthy');
  viper.enemy.hp = viper.enemy.stats.maxHp * 0.4;
  assertNear(giftHit(viper.sim, viper.hero, viper.enemy), 135, 0.01, 'wounded');
  const luna = gifted('Luna');
  const blows = [1, 2, 3, 4, 5].map(() => giftHit(luna.sim, luna.hero, luna.enemy));
  assertNear(blows[3], 160, 0.01, 'the fourth');
  assert(blows.filter((damage) => damage === 100).length === 4, 'and only the fourth');
  const drow = gifted('Drow Ranger');
  assertNear(giftHit(drow.sim, drow.hero, drow.enemy), 100, 0.01, 'too close');
  drow.enemy.x += 600;
  assertNear(giftHit(drow.sim, drow.hero, drow.enemy), 130, 0.01, 'from afar');
  const sven = gifted('Sven');
  const beside = addDummy(sven.sim, sven.enemy.x + 60, sven.enemy.y);
  runHooks(sven.sim, sven.hero, 'onAttackLanded', sven.enemy, { damage: 100 }, 100);
  assert(beside.hp < beside.stats.maxHp && sven.enemy.hp === sven.enemy.stats.maxHp, 'only the one beside');
});

test('gifts: the ones that answer, and two hedgehogs do not hang the game', () => {
  const axe = gifted('Axe');
  const armor = axe.hero.stats.armor;
  addDummy(axe.sim, axe.hero.x - 90, axe.hero.y);
  runHooks(axe.sim, axe.hero, 'onStep', 0.1);
  assertNear(axe.hero.stats.armor, armor + 4, 0.01, 'two enemies');
  axe.sim.units = [axe.hero];
  runHooks(axe.sim, axe.hero, 'onStep', 0.1);
  assertNear(axe.hero.stats.armor, armor, 0.01, 'alone again');

  const shaker = gifted('Earthshaker');
  shaker.hero.hp = shaker.hero.stats.maxHp * 0.3;
  applyDamage(shaker.sim, shaker.enemy, shaker.hero, 1, 'pure');
  assert(shaker.hero.hp > shaker.hero.stats.maxHp * 0.45, 'got up');
  shaker.hero.hp = shaker.hero.stats.maxHp * 0.3;
  applyDamage(shaker.sim, shaker.enemy, shaker.hero, 1, 'pure');
  assert(shaker.hero.hp < shaker.hero.stats.maxHp * 0.31, 'only once');

  const one = gifted('Bristleback');
  const two = addHero(one.sim, heroByName('Bristleback'), 5, CREEP_TEAM, one.hero.x + 80, one.hero.y);
  giveGift(two);
  const hp = one.hero.hp;
  applyDamage(one.sim, two, one.hero, 200, 'pure');
  assert(two.hp < two.stats.maxHp && one.hero.hp < hp, 'both hurt');
});

test('gifts: the ones that add up last the whole game, and the Expedition keeps them', () => {
  const run = createRun(heroByName('Pudge'), 9);
  const { sim, hero } = run;
  const maxHp = hero.stats.maxHp;
  for (let i = 0; i < 10; i++) applyDamage(sim, hero, addDummy(sim, hero.x + 80, hero.y), 1e9, 'pure');
  assertNear(hero.stats.maxHp, maxHp + 30, 0.01, 'ten kills');
  assertNear(loadRun(saveRun(run)).hero.stats.maxHp, maxHp + 30, 0.01, 'after loading');
});

// ---- The fourth batch ----

test('fissure hits everybody on the line and nobody beside it', () => {
  const { sim, hero, index } = caster('Earthshaker', 'earthshaker_fissure', 1);
  const near = addDummy(sim, 600, 500);
  const far = addDummy(sim, 1150, 520);
  const beside = addDummy(sim, 700, 800);
  orderCast(hero, index, { x: 700, y: 500 });
  runUntil(sim, 2, () => near.flags.stunned && far.flags.stunned, 'both stunned');
  assert(beside.hp === 5000, 'not the one beside');
});

test('the totem is for one blow; aftershock shakes with every spell; the echo grows with the crowd', () => {
  const totem = caster('Earthshaker', 'earthshaker_enchant_totem', 2);
  const plain = totem.hero.stats.damageMax;
  const enemy = addDummy(totem.sim, 540, 500);
  orderCast(totem.hero, totem.index, null);
  runUntil(totem.sim, 2, () => totem.hero.stats.damageMax > plain * 2, 'the big blow');
  orderAttack(totem.hero, enemy);
  runUntil(totem.sim, 4, () => !findMod(totem.hero, 'earthshaker_enchant_totem:totem'), 'used up');
  assert(totem.hero.stats.damageMax === plain, 'back to normal');
  const slam = (count) => {
    const { sim, hero, index } = caster('Earthshaker', 'earthshaker_echo_slam', 1);
    hero.acquireRange = 0;
    const crowd = Array.from({ length: count }, (none, i) => addDummy(sim, 650 + 60 * i, 500));
    orderCast(hero, index, null);
    runFor(sim, 1);
    return 5000 - crowd[0].hp;
  };
  assert(slam(5) > slam(1) * 2, 'more enemies, more echo');
  const shake = caster('Earthshaker', 'earthshaker_aftershock', 1);
  const close = addDummy(shake.sim, 600, 500);
  runHooks(shake.sim, shake.hero, 'onCast', shake.ability, () => {});
  assert(close.hp < 5000 && findMod(close, 'earthshaker_aftershock:stun'), 'shaken');
});

test('quills hurt more each time; the hard back takes less and answers by itself; goo piles up', () => {
  const { sim, hero, index, ability } = caster('Bristleback', 'bristleback_quill_spray', 1);
  hero.acquireRange = 0;
  const enemy = addDummy(sim, 800, 500);
  const spray = () => {
    const before = enemy.hp;
    ability.cooldown = 0;
    orderCast(hero, index, null);
    runFor(sim, 0.5);
    return before - enemy.hp;
  };
  const first = spray();
  assert(first > 0 && spray() > first && findMod(enemy, 'bristleback_quill_spray:quills').stacks === 2, 'more each time');
  const back = caster('Bristleback', 'bristleback_bristleback', 1);
  const bully = addDummy(back.sim, 700, 500);
  assertNear(applyDamage(back.sim, bully, back.hero, 100, 'pure'), 100 * (1 - (MELEE_TOUGHNESS + abilityValue(back.ability, 'side_damage_reduction')) / 100), 0.5, 'less damage');
  for (let i = 0; i < 8; i++) applyDamage(back.sim, bully, back.hero, 100, 'pure');
  assert(bully.hp < 5000, 'its own quills');
  const goo = caster('Bristleback', 'bristleback_viscous_nasal_goo', 1);
  const target = addDummy(goo.sim, 700, 500);
  const armor = target.stats.armor;
  orderCast(goo.hero, goo.index, target);
  runUntil(goo.sim, 3, () => target.stats.armor < armor, 'softer');
});

test('the arrow stuns longer from afar; starfall reaches who is around; the leap lands where you aim', () => {
  const shoot = (x) => {
    const { sim, hero, index } = caster('Mirana', 'mirana_arrow', 1);
    hero.acquireRange = 0;
    const enemy = addDummy(sim, x, 500);
    orderCast(hero, index, { x, y: 500 });
    runUntil(sim, 4, () => enemy.flags.stunned, 'the arrow');
    return findMod(enemy, 'mirana_arrow:stun').duration;
  };
  assert(shoot(1300) > shoot(700) + 0.5, 'the further, the longer');
  const stars = caster('Mirana', 'mirana_starfall', 1);
  stars.hero.acquireRange = 0;
  const near = addDummy(stars.sim, 600, 500);
  const next = addDummy(stars.sim, 900, 500);
  orderCast(stars.hero, stars.index, null);
  runFor(stars.sim, 1.2);
  assert(next.hp < 5000 && near.hp < next.hp, 'one more star on the closest');
  const leap = caster('Mirana', 'mirana_leap', 1);
  orderCast(leap.hero, leap.index, { x: 900, y: 500 });
  runFor(leap.sim, 1.5);
  assertNear(leap.hero.x, 900, 30, 'there');
});

test('the pulse hurts and heals; heavy air takes a share, less from a boss; the last shovel counts what is missing', () => {
  const pulse = caster('Necrophos', 'necrolyte_death_pulse', 1);
  pulse.hero.hp = 100;
  const enemy = addDummy(pulse.sim, 600, 500);
  pulse.hero.acquireRange = 0;
  orderCast(pulse.hero, pulse.index, null);
  runFor(pulse.sim, 0.5);
  assert(enemy.hp < 5000 && pulse.hero.hp > 160, 'both');
  const air = caster('Necrophos', 'necrolyte_heartstopper_aura', 1);
  air.hero.acquireRange = 0;
  const small = addDummy(air.sim, 700, 500);
  const boss = addDummy(air.sim, 700, 700);
  boss.creepKind = bossKeys()[0];
  runFor(air.sim, 5);
  assertNear((5000 - boss.hp) / (5000 - small.hp), AURA_BOSS_SHARE, 0.01, 'bosses lose less');
  const shovel = (hp) => {
    const { sim, hero, index } = caster('Necrophos', 'necrolyte_reapers_scythe', 1);
    hero.acquireRange = 0;
    const target = addDummy(sim, 700, 500);
    target.hp = hp;
    orderCast(hero, index, target);
    runFor(sim, 3);
    return hp - target.hp;
  };
  assert(shovel(4000) > 0 && shovel(3000) > shovel(4000) * 1.8, 'the more that is missing');
});

// ---- The third batch ----

test('toss: the closest enemy flies onto the other one and hurts everybody there', () => {
  const { sim, hero, index, ability } = caster('Tiny', 'tiny_toss', 2);
  const near = addDummy(sim, 520, 500, { magicResist: 0 });
  const far = addDummy(sim, 1000, 500, { magicResist: 0 });
  orderCast(hero, index, far);
  runFor(sim, 2.5);
  assertNear(5000 - near.hp, abilityValue(ability, 'toss_damage'), 1, 'the one thrown');
  assertNear(5000 - far.hp, abilityValue(ability, 'toss_damage'), 1, 'the one below');
  assert(distance(near, far) < 200, 'it landed there');
});

test('the log: longer and wider blows, and it breaks after a few', () => {
  const { sim, hero, index, ability } = caster('Tiny', 'tiny_tree_grab', 1);
  const reach = hero.stats.attackRange;
  const target = addDummy(sim, 600, 500);
  const beside = addDummy(sim, 700, 560);
  hero.hp = hero.stats.maxHp;
  orderCast(hero, index, null);
  runUntil(sim, 2, () => findMod(hero, 'tiny_tree_grab:log'), 'the log');
  assert(hero.stats.attackRange === reach + TREE_REACH, 'longer');
  orderAttack(hero, target);
  runUntil(sim, 60, () => !findMod(hero, 'tiny_tree_grab:log'), 'it breaks');
  assert(beside.hp < 5000 && ability.level === 1, 'the one beside gets it too');
});

test('dragon form: another body, blows from afar that burn several, and back to normal at the end', () => {
  const { sim, hero, index } = caster('Dragon Knight', 'dragon_knight_elder_dragon_form', 1);
  const target = addDummy(sim, 750, 500);
  const beside = addDummy(sim, 850, 560);
  orderCast(hero, index, null);
  runUntil(sim, 2, () => findMod(hero, 'dragon_knight_elder_dragon_form:dragon'), 'the change');
  assert(unitLook(hero) === DB.looks.forms.dragon && hero.stats.projectileSpeed > 0 && hero.stats.attackRange > 400, 'a dragon');
  orderAttack(hero, target);
  runUntil(sim, 6, () => beside.hp < 5000, 'the fireball');
  assert(findMod(beside, 'dragon_knight_elder_dragon_form:burn') && distance(hero, target) > 300, 'from afar, and it burns');
  runFor(sim, 40);
  assert(unitLook(hero) === DB.looks.heroes[hero.data.name] && hero.stats.projectileSpeed === 0, 'back to normal');
});

test('multishot: several waves in front, each arrow stops at the first one, and moving cuts it', () => {
  const shoot = (cut) => {
    const { sim, hero, index } = caster('Drow Ranger', 'drow_ranger_multishot', 1);
    const front = addDummy(sim, 800, 500);
    const behind = addDummy(sim, 1000, 500);
    const back = addDummy(sim, 100, 500);
    orderCast(hero, index, { x: 800, y: 500 });
    runUntil(sim, 2, () => hero.channel, 'aiming');
    hero.acquireRange = 0;
    if (cut) orderMove(hero, 400, 900);
    runFor(sim, 4);
    assert(back.hp === 5000, 'nothing behind her back');
    return { front: 5000 - front.hp, behind: 5000 - behind.hp };
  };
  const whole = shoot(false);
  assert(whole.front > 0 && whole.front > whole.behind, `${whole.front} and ${whole.behind}`);
  assert(shoot(true).front === 0, 'cut before the first wave');
});

test('gust pushes and silences; marksmanship adds damage no armor stops', () => {
  const gust = caster('Drow Ranger', 'drow_ranger_wave_of_silence', 1);
  const enemy = addDummy(gust.sim, 600, 500);
  orderCast(gust.hero, gust.index, { x: 700, y: 500 });
  runUntil(gust.sim, 2, () => enemy.flags.silenced, 'silenced');
  runFor(gust.sim, 1);
  assert(enemy.x > 750, `pushed to ${enemy.x}`);
  const shot = caster('Drow Ranger', 'drow_ranger_marksmanship', 1);
  const target = addDummy(shot.sim, 700, 500);
  const c = { sim: shot.sim, caster: shot.hero, ability: shot.ability };
  const before = target.hp;
  runHooks(shot.sim, shot.hero, 'onAttackLanded', target, { damage: 0, pierce: true });
  assertNear(before - target.hp, abilityValue(c.ability, 'bonus_damage'), 0.01, 'in full');
});

test('blink never goes past its range; the scream reaches everybody around; the wave is pure', () => {
  const blink = caster('Queen of Pain', 'queenofpain_blink', 1);
  orderCast(blink.hero, blink.index, { x: 900, y: 500 });
  runUntil(blink.sim, 2, () => blink.hero.x > 850, 'there at once');
  const scream = caster('Queen of Pain', 'queenofpain_scream_of_pain', 1);
  const around = [addDummy(scream.sim, 600, 500, { magicResist: 0 }), addDummy(scream.sim, 400, 800, { magicResist: 0 }), addDummy(scream.sim, 1200, 500)];
  scream.hero.baseStats.spellAmp = -scream.hero.stats.spellAmp;
  recomputeStats(scream.hero);
  orderCast(scream.hero, scream.index, null);
  runFor(scream.sim, 1.2);
  assertNear(5000 - around[0].hp, abilityValue(scream.ability, 'damage'), 0.5, 'close');
  assert(around[1].hp < 5000 && around[2].hp === 5000, 'only the ones in reach');
  const wave = caster('Queen of Pain', 'queenofpain_sonic_wave', 1);
  const tough = addDummy(wave.sim, 700, 500, { magicResist: 90 });
  orderCast(wave.hero, wave.index, { x: 700, y: 500 });
  runFor(wave.sim, 2);
  assert(5000 - tough.hp > 300, `${5000 - tough.hp}`);
});

test('the computer blinks away only when it is hurt and has somebody on top', () => {
  const game = createGame(heroByName('Queen of Pain'), 8);
  const { hero } = game;
  hero.abilities = [];
  addAbility(hero, 'queenofpain_blink');
  hero.abilities[0].level = 1;
  addTestCreep(game.sim, hero.x + 120, hero.y, { maxHp: 900 });
  assert(castDecision(game, hero.abilities[0]) === null, 'healthy: it stays');
  hero.hp = hero.stats.maxHp * 0.3;
  const { target } = castDecision(game, hero.abilities[0]);
  assert(distance(target, hero) > 600, 'far away');
});

// ---- The second batch: what is new in each hero ----

// A hero that stands still, with one ability at this level and all the mana it needs.
function caster(name, key, level, x = 400, y = 500) {
  const sim = createSim(7);
  const hero = addTestHero(sim, name, 10, x, y, HERO_TEAM);
  hero.acquireRange = 0;
  const index = teach(hero, key, level);
  fillMana(hero);
  return { sim, hero, index, ability: hero.abilities[index] };
}

test('the hook flies past where you aim, catches only the first one, and drags it next to you', () => {
  const { sim, hero, index, ability } = caster('Pudge', 'pudge_meat_hook', 2);
  const near = addDummy(sim, 1100, 500);
  const far = addDummy(sim, 1400, 500);
  orderCast(hero, index, { x: 700, y: 500 });
  runFor(sim, 2.5);
  assertNear(5000 - near.hp, abilityValue(ability, 'damage'), 0.01, 'pure damage');
  assert(distance(hero, near) < hero.radius + near.radius + 40, `dragged to ${distance(hero, near)}`);
  assert(far.hp === 5000 && far.x > 1300, 'the one behind is untouched');
});

test('rot hurts and slows who is close, costs you life, but never kills you nor works alone', () => {
  const { sim, hero } = caster('Pudge', 'pudge_rot', 4);
  hero.baseStats.hpRegen = 0;
  recomputeStats(hero);
  const full = hero.hp;
  runFor(sim, 1);
  assert(hero.hp === full, 'nothing with nobody around');
  const enemy = addDummy(sim, 550, 500, { magicResist: 0 });
  runFor(sim, 1);
  assert(enemy.hp < 5000 && findMod(enemy, 'pudge_rot:slow') && hero.hp < full, 'it hurts both');
  hero.hp = 3;
  runFor(sim, 2);
  assert(!hero.dead && hero.hp >= 1, 'it does not kill');
});

test('dismember holds the enemy and heals you with the damage; a stun cuts it', () => {
  const { sim, hero, index } = caster('Pudge', 'pudge_dismember', 1);
  const enemy = addDummy(sim, 520, 500, { magicResist: 0 });
  hero.hp = 100;
  orderCast(hero, index, enemy);
  runUntil(sim, 2, () => hero.channel, 'the grab');
  runFor(sim, 1);
  assert(enemy.flags.stunned && hero.hp > 180 && enemy.hp < 5000, 'held and eaten');
  const other = addTestHero(sim, 'Sven', 1, 900, 900, CREEP_TEAM);
  other.acquireRange = 0;
  stun({ sim, caster: other, ability: { key: 'test' } }, hero, 0.5);
  runFor(sim, 0.6);
  assert(!hero.channel && !enemy.flags.stunned, 'let go');
});

test("the shell blocks part of each attack, half against creeps, and a fifth always gets in", () => {
  const { hero, index } = caster('Tidehunter', 'tidehunter_kraken_shell', 4);
  const block = abilityValue(hero.abilities[index], 'damage_reduction');
  assert(hero.stats.damageBlock === block, 'it is always on');
  assert(blockedDamage({ kind: 'hero' }, hero, 200) === 200 - block, 'in full against heroes');
  assert(blockedDamage({ kind: 'creep' }, hero, 200) === 200 - block / 2, 'half against creeps');
  assertNear(blockedDamage({ kind: 'hero' }, hero, 10), 2, 1e-9, 'a fifth gets in');
  assert(blockedDamage({ kind: 'hero' }, { stats: {} }, 10) === 10, 'nobody else blocks');
});

test('ravage reaches the near ones first and stuns them all', () => {
  const { sim, hero, index } = caster('Tidehunter', 'tidehunter_ravage', 1);
  const near = addDummy(sim, 600, 500);
  const far = addDummy(sim, 1500, 500);
  orderCast(hero, index, null);
  runUntil(sim, 3, () => near.flags.stunned, 'the near one');
  assert(!far.flags.stunned, 'the far one, later');
  runUntil(sim, 3, () => far.flags.stunned, 'the far one');
});

test('the blade spin cannot be stunned; the bonfire heals only close to it', () => {
  const spin = caster('Juggernaut', 'juggernaut_blade_fury', 1);
  const enemy = addDummy(spin.sim, 520, 500, { magicResist: 0 });
  orderCast(spin.hero, spin.index, null);
  runFor(spin.sim, 1.05);
  assertNear(5000 - enemy.hp, 85, 18, 'its damage per second');
  assert(stun({ sim: spin.sim, caster: enemy, ability: { key: 'test' } }, spin.hero, 1) === null, 'immune');
  const fire = caster('Juggernaut', 'juggernaut_healing_ward', 4);
  fire.hero.baseStats.hpRegen = 0;
  recomputeStats(fire.hero);
  fire.hero.hp = 100;
  orderCast(fire.hero, fire.index, null);
  runFor(fire.sim, 2.5);
  const warm = fire.hero.hp;
  assert(warm > 100 + fire.hero.stats.maxHp * 0.07, 'healed');
  fire.hero.x += 900;
  runFor(fire.sim, 1);
  assert(fire.hero.hp === warm, 'not from afar');
});

test('the thousand cuts jump around untouchable, and stop when nobody is left', () => {
  const { sim, hero, index } = caster('Juggernaut', 'juggernaut_omni_slash', 1);
  const one = addDummy(sim, 700, 500);
  const two = addDummy(sim, 900, 500);
  orderCast(hero, index, one);
  runUntil(sim, 2, () => findMod(hero, 'juggernaut_omni_slash:slashes'), 'the first cut');
  const before = hero.hp;
  applyDamage(sim, one, hero, 500, 'pure');
  assert(hero.hp >= before, 'nothing hurts');
  runFor(sim, 2);
  assert(one.hp < 5000 && two.hp < 5000, 'both were cut');
  applyDamage(sim, hero, one, 1e9, 'pure');
  applyDamage(sim, hero, two, 1e9, 'pure');
  runFor(sim, 1);
  assert(!findMod(hero, 'juggernaut_omni_slash:slashes'), 'it ends alone');
});

test('overpower lasts a number of blows, and fury swipes hurt more each time, up to a limit', () => {
  const claws = caster('Ursa', 'ursa_overpower', 1);
  const enemy = addDummy(claws.sim, 520, 500);
  orderCast(claws.hero, claws.index, null);
  runUntil(claws.sim, 2, () => findMod(claws.hero, 'ursa_overpower:claws'), 'the claws');
  orderAttack(claws.hero, enemy);
  let blows = 0;
  for (let t = 0; t < 4 && findMod(claws.hero, 'ursa_overpower:claws'); t += TEST_STEP) {
    const before = enemy.hp;
    stepSim(claws.sim, TEST_STEP);
    if (enemy.hp < before) blows++;
  }
  assert(blows === abilityValue(claws.ability, 'max_attacks'), `${blows} quick blows`);
  const fury = caster('Ursa', 'ursa_fury_swipes', 4);
  const bag = addDummy(fury.sim, 520, 500, { maxHp: 1e6 });
  orderAttack(fury.hero, bag);
  runFor(fury.sim, 40);
  assert(findMod(bag, 'ursa_fury_swipes:wounds').stacks === FURY_SWIPES_MAX, 'up to the limit');
});

test('the dragon fire burns everyone on its line once, and the soul speeds up with each spell', () => {
  const { sim, hero, index, ability } = caster('Lina', 'lina_dragon_slave', 1);
  teach(hero, 'lina_fiery_soul', 1);
  const line = [addDummy(sim, 700, 500), addDummy(sim, 1200, 500)];
  const aside = addDummy(sim, 900, 900);
  const speed = hero.stats.attackSpeed;
  orderCast(hero, index, { x: 600, y: 500 });
  runFor(sim, 2);
  const damage = 5000 - line[0].hp;
  assert(damage > 0 && Math.abs(5000 - line[1].hp - damage) < 0.01, 'the same to each, once');
  assert(damage < abilityValue(ability, 'dragon_slave_damage') * 1.5 && aside.hp === 5000, 'not twice, not the one aside');
  assert(hero.stats.attackSpeed > speed, 'faster');
});

test('the snowball bounces back and forth between two, stronger each time', () => {
  const { sim, hero, index, ability } = caster('Lich', 'lich_chain_frost', 1);
  const one = addDummy(sim, 700, 500, { maxHp: 1e6 });
  const two = addDummy(sim, 900, 500, { maxHp: 1e6 });
  orderCast(hero, index, one);
  runFor(sim, 10);
  assert(1e6 - one.hp > abilityValue(ability, 'damage') * 2 && 1e6 - two.hp > abilityValue(ability, 'damage') * 2, 'each was hit several times');
  assert(!sim.projectiles.length, 'and it ends');
});

test('the evil eye pulls the enemy towards you and gives you mana', () => {
  const { sim, hero, index } = caster('Lich', 'lich_sinister_gaze', 4);
  const enemy = addDummy(sim, 900, 500);
  hero.mana = 1000;
  orderCast(hero, index, enemy);
  runUntil(sim, 2, () => hero.channel, 'the gaze');
  const mana = hero.mana;
  runFor(sim, 1.5);
  assert(enemy.flags.stunned && enemy.x < 800, `at ${enemy.x}`);
  assert(hero.mana > mana + 1000, 'mana back');
});

// ---- Draft ----

test('the draft: the match waits while 8 different abilities are on offer (16 from 150 abilities on)', () => {
  assert(draftOptionCount(43) === 8 && draftOptionCount(149) === 8 && draftOptionCount(150) === 16, 'decision D2');
  const game = createGame(heroByName('Sven'), 5);
  assert(game.hero.abilities.length === 0, 'the hero starts with no abilities');
  stepGame(game, TEST_STEP);
  assert(game.draft && game.draft.number === 1, 'the first pick opens before round 1');
  const options = game.draft.options;
  assert(options.length === DRAFT_OPTIONS_FEW && new Set(options).size === DRAFT_OPTIONS_FEW, 'different options');
  assert(options.every((key) => ABILITY_DEFS[key] && draftPool().includes(key)), 'all from the batch');
  for (let t = 0; t < 10; t += TEST_STEP) stepGame(game, TEST_STEP);
  assert(game.round === 0 && game.timer === PREP_TIME && game.draft.options === options, 'nothing moves until you choose');

  assert(!pickDraft(game, 'not_an_ability') && game.draft, 'only what is on offer can be picked');
  const first = options.find((key) => !ABILITY_DEFS[key].ult);
  assert(pickDraft(game, first), 'picked');
  assert(game.hero.abilities.length === 1 && game.hero.abilities[0].key === first && game.hero.abilities[0].level === 0, 'it arrives unlearned');
  stepGame(game, TEST_STEP);
  assert(game.draft && game.draft.number === 2, 'the second pick follows right away');
  assert(!game.draft.options.includes(first), 'what you already have is not offered again');
  const offered = game.draft.options;
  assert(skipDraft(game), 'closing the window');
  assert(game.hero.abilities.length === 2 && offered.includes(game.hero.abilities[1].key), 'gives a random one of those offered');
  for (let t = 0; t < PREP_TIME + 1; t += TEST_STEP) stepGame(game, TEST_STEP);
  assert(game.round === 1 && !game.draft, 'then round 1 starts');
  assert(levelUpAbility(game.hero, 0) && abilityHotkeys(game.hero.abilities).every(Boolean), 'drafted abilities can be levelled and have keys');
});

test('the draft: five picks, before rounds 1, 1, 2, 4 and 6', () => {
  const game = createGame(heroByName('Luna'), 5);
  const pickedBefore = [];
  for (let round = 0; round < 15; round++) {
    Object.assign(game, { round, phase: 'prep', timer: PREP_TIME });
    stepGame(game, TEST_STEP);
    while (game.draft) {
      pickedBefore.push(round + 1);
      skipDraft(game);
      stepGame(game, TEST_STEP);
    }
  }
  assert(pickedBefore.join(',') === '1,1,2,4,6', `picked before rounds ${pickedBefore}`);
  assert(new Set(game.hero.abilities.map((ability) => ability.key)).size === 5, 'five different abilities');
});

test('the draft: the same seed offers the same abilities', () => {
  const offer = (seed) => {
    const game = createGame(heroByName('Axe'), seed);
    stepGame(game, TEST_STEP);
    return game.draft.options.join(',');
  };
  assert(offer(11) === offer(11), 'same seed, same offer');
  assert(offer(11) !== offer(12), 'another seed, another offer');
});

test('the draft screen: one card per option, none overlapping', () => {
  const canvas = { width: 1280, height: 804 };
  const game = createGame(heroByName('Sven'), 5);
  stepGame(game, TEST_STEP);
  const cards = draftCards(canvas, game);
  const button = draftSkipButton(canvas);
  assert(cards.length === DRAFT_OPTIONS_FEW, 'one card per option');
  for (const card of cards) {
    assert(card.x >= 0 && card.x + card.width <= canvas.width && card.y + card.height <= button.y, 'cards fit above the button');
    assert(abilityOwnerName(card.key), 'each card can say whose ability it was');
  }
  assert(button.y + button.height <= canvas.height, 'the button fits');
});

// ---- Gold, shop and items ----

function richHero(sim, name, x, y) {
  const hero = addTestHero(sim, name, 10, x, y);
  hero.gold = 100000;
  return hero;
}

test('items: plain stats come straight from the data', () => {
  const sim = createSim(1);
  const sven = richHero(sim, 'Sven', 500, 500);
  const before = Object.assign({}, sven.stats);
  for (const key of ['blades_of_attack', 'chainmail', 'gloves', 'belt_of_strength', 'robe', 'boots']) {
    assert(buyItem(sven, key) === null, `bought ${key}`);
  }
  // Sven's main attribute is strength, so the belt also adds damage.
  assertNear(sven.stats.damageMin, before.damageMin + 9 + 6, 1e-6, 'damage');
  assertNear(sven.stats.armor, before.armor + 4, 1e-6, 'armor');
  assertNear(sven.stats.attackSpeed, before.attackSpeed + 20, 1e-6, 'attack speed');
  assertNear(sven.stats.maxHp, before.maxHp + 6 * HP_PER_STR, 1e-6, 'health from strength');
  assertNear(sven.stats.maxMana, before.maxMana + 6 * MANA_PER_INT, 1e-6, 'mana from intelligence');
  assertNear(sven.stats.moveSpeed, before.moveSpeed + 45, 1e-6, 'move speed');
  sellItem(sven, 0);
  buyItem(sven, 'boots');
  assertNear(sven.stats.moveSpeed, before.moveSpeed + 45, 1e-6, 'a second pair of boots adds nothing');
  assertNear(sven.stats.damageMin, before.damageMin + 6, 1e-6, 'selling took the damage away');
});

test('items: buying keeps health and mana at the same fraction', () => {
  const sim = createSim(1);
  const sven = richHero(sim, 'Sven', 500, 500);
  sven.hp = sven.stats.maxHp / 2;
  buyItem(sven, 'reaver');
  assertNear(sven.hp / sven.stats.maxHp, 0.5, 1e-9, 'still at half health');
});

test('shop: a built item costs only what you are missing', () => {
  const sim = createSim(1);
  const sven = richHero(sim, 'Sven', 500, 500);
  assert(purchasePlan(sven, 'phase_boots').cost === 1450, 'from scratch');
  buyItem(sven, 'boots');
  const plan = purchasePlan(sven, 'phase_boots');
  assert(plan.cost === 950 && plan.used.join() === 'boots', `with boots: ${plan.cost}`);
  const gold = sven.gold;
  assert(buyItem(sven, 'phase_boots') === null, 'bought');
  assert(sven.gold === gold - 950 && sven.items.length === 1 && sven.items[0].key === 'phase_boots', 'the boots were used up');

  buyItem(sven, 'mithril_hammer');
  buyItem(sven, 'belt_of_strength');
  const recipe = itemCost('basher') - itemCost('mithril_hammer') - itemCost('belt_of_strength');
  assert(recipe > 0 && purchasePlan(sven, 'basher').cost === recipe, 'only the recipe is left to pay');

  // Parts of a part count too: Daedalus needs Crystalys, which needs a Claymore and Blades.
  buyItem(sven, 'claymore');
  buyItem(sven, 'blades_of_attack');
  const daedalus = purchasePlan(sven, 'greater_crit');
  assert(daedalus.cost === itemCost('greater_crit') - itemCost('claymore') - itemCost('blades_of_attack'), `Daedalus: ${daedalus.cost}`);
  assert(daedalus.used.length === 2, 'uses both parts');
});

test('shop: no gold or no room stops a purchase, and selling pays half', () => {
  const sim = createSim(1);
  const sven = addTestHero(sim, 'Sven', 10, 500, 500);
  sven.gold = 400;
  assert(buyItem(sven, 'blades_of_attack') === 'gold' && sven.items.length === 0 && sven.gold === 400, 'not enough gold');
  sven.gold = 100000;
  buyItem(sven, 'claymore');
  for (let i = 0; i < 5; i++) assert(buyItem(sven, 'blades_of_attack') === null, 'filling the inventory');
  assert(sven.items.length === INVENTORY_SIZE, 'six items');
  assert(buyItem(sven, 'chainmail') === 'full' && sven.items.length === INVENTORY_SIZE, 'no room for a seventh');
  assert(buyItem(sven, 'lesser_crit') === null && sven.items.length === 5, 'a recipe that frees slots still fits');
  const gold = sven.gold;
  assert(sellItem(sven, sven.items.find((item) => item.key === 'blades_of_attack').slot) && sven.gold === gold + Math.floor(itemCost('blades_of_attack') / 2), 'half price back');
  assert(!sellItem(sven, 9), 'nothing to sell in an empty slot');
});

test('items: lifesteal heals with every hit', () => {
  const sim = createSim(1);
  const sven = richHero(sim, 'Sven', 500, 500);
  buyItem(sven, 'lifesteal');
  sven.baseStats.hpRegen = 0;
  recomputeStats(sven);
  sven.hp = 100;
  const creep = addDummy(sim, 560, 500);
  orderAttack(sven, creep);
  runFor(sim, 3);
  const dealt = 5000 - creep.hp;
  assert(dealt > 0, 'it attacked');
  assertNear(sven.hp, 100 + dealt * 0.18, 0.01, 'healed 18% of the damage');
});

test('items: Crystalys crits and Skull Basher stuns', () => {
  const sim = createSim(1);
  const sven = richHero(sim, 'Sven', 500, 500);
  buyItem(sven, 'lesser_crit');
  buyItem(sven, 'basher');
  const creep = addDummy(sim, 560, 500, { maxHp: 50000 });
  sim.rng = () => 0; // every roll succeeds
  orderAttack(sven, creep);
  runUntil(sim, 3, () => creep.flags.stunned, 'the bash');
  const crit = sim.events.find((event) => event.type === 'crit');
  assert(crit && crit.amount > sven.stats.damageMax, 'a critical hit');
  assert(hitsOn(sim, creep) === 2, 'the hit and the bash damage');
  assert(sven.items[1].cooldown > 0, 'the bash has its own cooldown');
});

test('items: Kaya makes abilities hit harder', () => {
  const sim = createSim(1);
  const zeus = richHero(sim, 'Zeus', 500, 500);
  buyItem(zeus, 'kaya');
  const index = teach(zeus, 'zuus_lightning_bolt');
  const creep = addDummy(sim, 800, 500);
  orderCast(zeus, index, creep);
  runUntil(sim, 3, () => creep.hp < 5000, 'the bolt');
  assertNear(5000 - creep.hp, abilityValue(zeus.abilities[index], 'damage') * (1.1 + 16 * SPELL_AMP_PER_INT / 100), 0.01, '10% more damage, plus its 16 intelligence');
});

test('items: actives cost mana, have a cooldown and do their thing', () => {
  const sim = createSim(1);
  const sven = richHero(sim, 'Sven', 500, 500);
  for (const key of ['black_king_bar', 'mask_of_madness', 'phase_boots', 'satanic', 'blades_of_attack']) buyItem(sven, key);
  const bolt = sven.abilities[teach(sven, 'sven_storm_bolt')];
  assert(useItem(sim, sven, 4) === 'passive' && useItem(sim, sven, 5) === 'empty', 'nothing to use there');

  const mana = sven.mana;
  const resist = sven.stats.magicResist;
  assert(useItem(sim, sven, 0) === null, 'Black King Bar');
  assert(sven.mana === mana - 50 && sven.items[0].cooldown === 95, 'paid and on cooldown');
  assert(useItem(sim, sven, 0) === 'cooldown', 'not again yet');
  assert(sven.flags.immune && sven.stats.magicResist === resist + 60, 'immune and resistant');
  assert(addMod(sim, sven, { id: 'test:stun', sourceId: 0, duration: 5, flags: ['stunned'] }) === null && !sven.flags.stunned, 'enemy statuses bounce off');

  const speed = sven.stats.attackSpeed;
  const move = sven.stats.moveSpeed;
  assert(useItem(sim, sven, 1) === null, 'Mask of Madness');
  assert(sven.stats.attackSpeed === speed + 100 && castProblem(sven, bolt) === 'silenced', 'faster but silenced');
  assert(useItem(sim, sven, 2) === null && sven.stats.moveSpeed > move, 'Phase Boots speed up');
  const lifesteal = sven.stats.lifesteal;
  assert(lifesteal === 25 + 22, 'lifesteal from two items adds up');
  assert(useItem(sim, sven, 3) === null && sven.stats.lifesteal === lifesteal + 145, 'Satanic raises lifesteal');
  assert(heroEffects(sven).some((effect) => effect.text === DB.names.items.black_king_bar), 'effects are listed by item name');
  runFor(sim, 10);
  assert(!sven.flags.immune && castProblem(sven, bolt) === null && sven.stats.lifesteal === lifesteal, 'everything wears off');
  sven.mana = 0;
  sven.items[1].cooldown = 0;
  assert(useItem(sim, sven, 1) === 'mana', 'no mana, no mask');
});

test('items: Power Treads feed the main attribute', () => {
  const sim = createSim(1);
  const sven = richHero(sim, 'Sven', 500, 500);
  const sniper = richHero(sim, 'Sniper', 700, 500);
  const before = [sven.stats.str, sven.stats.moveSpeed, sniper.stats.agi, sniper.stats.moveSpeed];
  buyItem(sven, 'power_treads');
  buyItem(sniper, 'power_treads');
  assertNear(sven.stats.str, before[0] + 10, 1e-9, 'strength for Sven');
  assertNear(sven.stats.moveSpeed, before[1] + 55, 1e-9, 'melee speed');
  assertNear(sniper.stats.agi, before[2] + 10, 1e-9, 'agility for Sniper');
  assertNear(sniper.stats.moveSpeed, before[3] + 45, 1e-9, 'ranged speed');
});

test('all 28 items of the batch can be bought, used and fought with', () => {
  assert(DB.batch.items.length === 28, `the batch has ${DB.batch.items.length} items`);
  for (const name of ['Sven', 'Sniper']) {
    for (const key of DB.batch.items) {
      try {
        const sim = createSim(2);
        const hero = richHero(sim, name, 500, 500);
        assert(buyItem(hero, key) === null, 'could not buy');
        assert(itemSummary(key).length > 3, 'the shop has nothing to say about it');
        if (hero.items[0].def.active) assert(useItem(sim, hero, 0) === null, 'could not use');
        hero.acquireRange = HERO_ACQUIRE_RANGE;
        addTestCreep(sim, 650, 500, { maxHp: 2000 });
        runFor(sim, 8);
        assert(Number.isFinite(hero.hp) && Number.isFinite(hero.stats.damageMin) && Number.isFinite(hero.stats.moveSpeed), 'a broken number');
      } catch (error) {
        throw new Error(`${key} on ${name}: ${error.message}`);
      }
    }
  }
});

test('gold: creeps and rounds pay, and a faster clear pays more', () => {
  assert(roundGold(3, 10) > roundGold(3, 30) && roundGold(3, 30) > roundGold(3, 60), 'faster is better');
  assert(roundGold(3, 60) === roundGold(3, 500) && roundGold(4, 60) > roundGold(3, 60), 'a floor that grows with the round');
  const game = createGame(heroByName('Sven'), 7);
  assert(game.hero.gold === GOLD.start, 'starting gold');
  for (let t = 0; t < 120 && !(game.round === 1 && game.phase === 'prep'); t += TEST_STEP) stepPlaying(game);
  assert(game.round === 1 && game.phase === 'prep', 'round 1 cleared');
  const wave = waveForRound(1);
  const bounties = wave.reduce((sum, entry) => sum + entry.count * creepBounty(creepType(entry.key), 1), 0);
  assert(game.hero.gold === GOLD.start + bounties + roundGold(1, game.roundTime), `gold ${game.hero.gold}`);
});

test('the shop only opens between rounds', () => {
  const game = createGame(heroByName('Sven'), 7);
  stepGame(game, TEST_STEP);
  assert(game.draft && buyFromShop(game, 'blades_of_attack') === 'closed', 'not while drafting');
  while (game.draft) stepPlaying(game);
  assert(shopOpen(game) && buyFromShop(game, 'blades_of_attack') === null, 'open before the round');
  assert(game.hero.gold === GOLD.start - itemCost('blades_of_attack') && game.hero.items.length === 1, 'paid for it');
  for (let t = 0; t < PREP_TIME + 1 && game.phase === 'prep'; t += TEST_STEP) stepPlaying(game);
  assert(game.phase === 'fight', 'the round started');
  assert(buyFromShop(game, 'chainmail') === 'closed' && !sellFromInventory(game, 0), 'closed during the fight');
  assert(game.hero.items.length === 1, 'nothing changed');
});

test('the shop and the inventory fit on screen without covering the rest', () => {
  const canvas = { width: 1280, height: 804 };
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const hero = addTestHero(createSim(1), 'Sniper', 1, 500, 500);
  addAbility(hero, 'sven_warcry');
  const bar = abilityBarSlots(canvas, hero);
  assert(bar.length === 6, 'a full bar of six');
  const slots = inventorySlots(canvas);
  const button = shopButton(canvas);
  const panel = shopPanelRect(canvas);
  const cards = shopCards(canvas, 'built').concat(shopCards(canvas, 'parts'));
  assert(slots.length === INVENTORY_SIZE && cards.length === 28 + BOOK_KINDS.length + 2, 'six slots, 28 items, the books and Aghanim');
  assert(new Set(cards.map((card) => card.key)).size === cards.length, 'every card in one tab only');
  for (const tab of shopTabButtons(canvas)) assert(!cards.some((card) => overlap(tab, card)), 'the tabs clear of the cards');
  for (const slot of slots) {
    assert(slot.x + slot.width <= canvas.width && slot.y + slot.height <= canvas.height, 'inventory on screen');
    assert(!bar.some((other) => overlap(slot, other) || overlap(slot, other.plus)), 'inventory clear of the ability bar');
    assert(!overlap(slot, panel), 'the shop leaves the inventory visible');
  }
  assert(!overlap(button, panel) && !slots.some((slot) => overlap(slot, button)), 'the shop button stays visible');
  assert(!overlap(panel, heroPanelRect(canvas)) && !bar.some((slot) => overlap(panel, slot)), 'the shop leaves the hero panel and the bar visible');
  for (const card of cards) assert(card.x >= panel.x && card.x + card.width <= panel.x + panel.width && card.y + card.height <= panel.y + panel.height, 'cards inside the panel');
});

// ---- Computer rivals and the match of 8 ----

// Steps a match; if the human is drafting, takes a random ability.
function stepMatchPlaying(match) {
  const human = humanPlayer(match);
  if (human && human.game.draft) skipDraft(human.game);
  if (human && human.game.neutralOffer) skipNeutral(human.game);
  stepMatch(match, TEST_STEP);
}

function runMatchUntil(match, done, maxSeconds) {
  for (let t = 0; t < maxSeconds && !done(); t += TEST_STEP) stepMatchPlaying(match);
  assert(done(), `still waiting after ${maxSeconds} s`);
}

// A lone arena driven by a computer brain, already fighting.
function aiArena(heroName, seed) {
  const game = createGame(heroByName(heroName), seed);
  game.phase = 'fight';
  return { game, brain: createBrain(game.sim.rng, game.hero.data) };
}

function stepAiArena(arena, seconds) {
  for (let t = 0; t < seconds; t += TEST_STEP) {
    aiStep(arena.game, arena.brain, TEST_STEP);
    stepArena(arena.game, TEST_STEP);
  }
}

const STILL_CREEP = { moveSpeed: 0, damageMin: 0, damageMax: 0 };

test('match: 8 players, you first, each with a different hero and an arena of their own', () => {
  const sven = heroByName('Sven');
  const match = createMatch(sven, 3);
  assert(match.players.length === 8, `players: ${match.players.length}`);
  const human = match.players[0];
  assert(human.human && human.name === 'Vos' && human.game.hero.data === sven && !human.brain, 'you are the first player');
  assert(match.players.slice(1).every((player) => !player.human && player.brain), 'the other 7 are the computer');
  assert(new Set(match.players.map((player) => player.game.hero.data)).size === 8, 'eight different heroes');
  assert(new Set(match.players.map((player) => player.game.sim)).size === 8, 'eight arenas');
  assert(new Set(match.players.map((player) => player.name)).size === 8, 'eight names');
  assert(match.players.every((player) => player.game.hero.gold === GOLD.start), 'everyone starts with the same gold');
  assert(match.players.slice(1).every((player) => AI_STYLES.includes(player.brain.style) && AI_MONEY.includes(player.brain.money)), 'each rival has a personality');
});

test('every ability of the batch tells the computer what it is good for', () => {
  for (const key of draftPool()) {
    const info = AI_ABILITY_INFO[key];
    assert(info && info.tags.length, `${key} has no tags`);
    assert(info.tags.every((tag) => tag in AI_STYLE_WEIGHTS.mixed), `${key} has an unknown tag`);
  }
  for (const style of AI_STYLES) {
    for (const key of AI_SHOPPING[style]) assert(DB.batch.items.includes(key), `${style} wants ${key}, not in the batch`);
  }
});

test('match: the computer drafts, levels up and shops on its own, keeping its reserve', () => {
  const match = createMatch(null, 4);
  runMatchUntil(match, () => match.phase === 'fight', PREP_TIME + 1);
  for (const player of match.players) {
    const hero = player.game.hero;
    assert(hero.abilities.length === 2, `${player.name} has ${hero.abilities.length} abilities`);
    assert(hero.skillPoints === 0 && hero.abilities.some((ability) => ability.level === 1), `${player.name} spent the point`);
    const spent = GOLD.start - hero.gold;
    assert(spent <= GOLD.start * (1 - AI_RESERVE[player.brain.money]), `${player.name} (${player.brain.money}) spent ${spent}`);
    if (player.brain.money === 'spender') assert(hero.items.length > 0, `${player.name} spends its gold`);
  }
});

test('match: one clock for everyone; the next round waits for the last arena', () => {
  const match = createMatch(heroByName('Axe'), 5);
  let sawWaiting = false;
  let sawPrep = false;
  for (let t = 0; t < 400 && match.round < 4; t += TEST_STEP) {
    stepMatchPlaying(match);
    const alive = playersAlive(match);
    if (match.phase === 'fight') {
      assert(alive.every((player) => player.game.round === match.round), 'every arena is on the same round');
      if (alive.some((player) => player.game.phase === 'prep') && alive.some((player) => player.game.phase === 'fight')) sawWaiting = true;
    } else {
      sawPrep = true;
      assert(alive.every((player) => player.game.phase === 'prep'), 'nobody fights between rounds');
      assert(alive.every((player) => player.game.timer === match.timer), 'every arena shows the same clock');
    }
  }
  assert(match.round === 4, `reached round ${match.round}`);
  assert(sawWaiting && sawPrep, 'some arenas finished first and waited');
});

test('match: everything waits while you choose an ability', () => {
  const match = createMatch(heroByName('Luna'), 6);
  stepMatch(match, TEST_STEP);
  const human = humanPlayer(match);
  assert(human.game.draft, 'your first pick is open');
  const timer = match.timer;
  const rivalTime = match.players[1].game.sim.time;
  for (let t = 0; t < 5; t += TEST_STEP) stepMatch(match, TEST_STEP);
  assert(match.timer === timer && match.players[1].game.sim.time === rivalTime, 'the clock and the rivals stand still');
  skipDraft(human.game);
  stepMatch(match, TEST_STEP);
  assert(human.game.draft && human.game.draft.number === 2, 'second pick');
  skipDraft(human.game);
  stepMatch(match, TEST_STEP);
  assert(!human.game.draft && match.timer < timer, 'then the clock runs again');
});

test('match: a wave past the time limit ends anyway, as the slowest clear', () => {
  const match = createMatch(null, 7);
  runMatchUntil(match, () => match.phase === 'fight', PREP_TIME + 1);
  match.roundTime = ROUND_LIMIT - TEST_STEP / 2;
  const goldBefore = match.players.map((player) => player.game.hero.gold);
  stepMatch(match, TEST_STEP);
  assert(match.phase === 'prep' && match.players.every((player) => player.game.phase === 'prep'), 'everyone is between rounds');
  assert(match.players.every((player, i) => player.game.hero.gold > goldBefore[i]), 'the round still pays');
});

test('match: whoever falls takes the last place free and loses the gold; the last one standing wins', () => {
  const match = createMatch(heroByName('Sniper'), 8);
  runMatchUntil(match, () => match.phase === 'fight', PREP_TIME + 1);
  const first = match.players[3];
  Object.assign(first.game.hero, { aegis: 0, dead: true });
  stepMatch(match, TEST_STEP);
  assert(first.game.phase === 'lost' && first.place === 8 && first.outRound === 1, `place ${first.place}`);
  assert(first.game.hero.gold === 0, 'the gold is gone, as in the mod');
  assert(playerState(match, first) === 'out' && playerStanding(match)[7] === first, 'last in the table');
  for (const player of match.players.slice(1)) Object.assign(player.game.hero, { aegis: 0, dead: true });
  stepMatch(match, TEST_STEP);
  assert(match.over && match.players[0].place === 1, 'you win when everyone else fell');
  assert(match.players.slice(1).filter((player) => player !== first).every((player) => player.place === 7), 'falling together shares the place');
});

test('computer: an area ability waits for a group; a single target is enough for a nuke', () => {
  const arena = aiArena('Crystal Maiden', 1);
  const hero = arena.game.hero;
  addAbility(hero, 'crystal_maiden_crystal_nova');
  teach(hero, 'crystal_maiden_crystal_nova', 1);
  const nova = hero.abilities[0];
  // Two creeps far apart: the nova would only catch one of them.
  addTestCreep(arena.game.sim, hero.x - 450, hero.y, STILL_CREEP);
  addTestCreep(arena.game.sim, hero.x + 450, hero.y, STILL_CREEP);
  stepAiArena(arena, 1);
  assert(nova.cooldown === 0, 'no nova on lone creeps');
  addTestCreep(arena.game.sim, hero.x + 500, hero.y + 40, STILL_CREEP);
  stepAiArena(arena, 1.5);
  assert(nova.cooldown > 0, 'nova once two are together');

  const zeus = aiArena('Zeus', 2);
  addAbility(zeus.game.hero, 'zuus_lightning_bolt');
  teach(zeus.game.hero, 'zuus_lightning_bolt', 1);
  addTestCreep(zeus.game.sim, zeus.game.hero.x + 400, zeus.game.hero.y, STILL_CREEP);
  stepAiArena(zeus, 1.5);
  assert(zeus.game.hero.abilities[0].cooldown > 0, 'the bolt goes on the only creep');
});

test('computer: walks to the wave and clears round 1 by itself', () => {
  const game = createGame(heroByName('Phantom Assassin'), 9);
  const brain = createBrain(game.sim.rng, game.hero.data);
  for (let t = 0; t < 120 && game.round < 2; t += TEST_STEP) {
    if (game.phase === 'prep' && !game.draft && draftsDue(game) > 0) openDraft(game);
    aiStep(game, brain, TEST_STEP);
    stepGame(game, TEST_STEP);
  }
  assert(game.round === 2 && game.phase !== 'lost', `round ${game.round}, ${game.phase}`);
  assert(game.hero.abilities.length === 3, 'it drafted');
});

test('computer: shops along its list, builds items from their parts and keeps its reserve', () => {
  const { game, brain } = aiArena('Sven', 3);
  game.phase = 'prep';
  Object.assign(brain, { style: 'fighter', money: 'spender' });
  game.hero.gold = 3000;
  aiShop(game, brain);
  const owned = () => game.hero.items.map((item) => item.key).sort().join(',');
  assert(owned() === 'claymore,power_treads', `bought ${owned()}`);
  assert(game.hero.gold === 3000 - DB.items.power_treads.cost - DB.items.claymore.cost, `gold left ${game.hero.gold}`);
  game.hero.gold = 1000;
  aiShop(game, brain);
  assert(owned() === 'lesser_crit,power_treads', `then ${owned()}: the claymore went into the crit`);

  const saver = aiArena('Sven', 3);
  Object.assign(saver.brain, { style: 'fighter', money: 'saver' });
  saver.game.phase = 'prep';
  saver.game.hero.gold = 3000;
  aiShop(saver.game, saver.brain);
  assert(saver.game.hero.gold >= 1500, `the saver keeps half: ${saver.game.hero.gold}`);

  game.phase = 'fight';
  game.hero.gold = 10000;
  assert(aiShop(game, brain).length === 0, 'nothing is bought during a round');
});

test('computer: buffs and items come out when they help', () => {
  const arena = aiArena('Ogre Magi', 4);
  const hero = arena.game.hero;
  addAbility(hero, 'ogre_magi_bloodlust');
  teach(hero, 'ogre_magi_bloodlust', 1);
  hero.gold = 10000;
  buyItem(hero, 'satanic');
  // A creep far away keeps the round going without being close enough for a buff.
  addTestCreep(arena.game.sim, hero.x - 1700, hero.y, STILL_CREEP);
  stepAiArena(arena, 0.5);
  assert(hero.abilities[0].cooldown === 0, 'no buff with nobody around');
  addTestCreep(arena.game.sim, hero.x + 300, hero.y, STILL_CREEP);
  hero.hp = hero.stats.maxHp * 0.3;
  stepAiArena(arena, 1);
  assert(hero.abilities[0].cooldown > 0, 'bloodlust before the fight');
  assert(hero.items[0].cooldown > 0, 'Satanic when low on health');
});

test('match: the same seed plays the same match', () => {
  const play = () => {
    const match = createMatch(null, 21);
    runMatchUntil(match, () => match.round >= 3 && match.phase === 'prep', 300);
    return match.players.map((player) => {
      const hero = player.game.hero;
      return `${hero.gold}:${hero.abilities.map((a) => a.key + a.level).join('/')}:${hero.items.map((i) => i.key)}`;
    }).join('|');
  };
  assert(play() === play(), 'two runs differ');
});

test('the players table and the rival panel fit on screen without covering the rest', () => {
  const canvas = { width: 1280, height: 804 };
  const match = createMatch(heroByName('Zeus'), 10);
  const rows = playerTableRows(canvas, match);
  assert(rows.length === 8 && rows[0].player.place === null, 'one row per player');
  const last = rows[rows.length - 1];
  const panel = heroPanelRect(canvas);
  // The hero panel's active effects stack up to 8 rows of 22 px above it.
  assert(last.y + last.height < panel.y - 10 - 8 * 22, 'the table ends above the hero panel and its effects');
  const spy = spyPanelRect(canvas);
  assert(spy.x >= last.x + last.width && spy.x + spy.width < canvas.width / 2 + 200, 'the rival panel sits next to the table');
  assert(spy.y + spy.height < panel.y - 10 - 8 * 22, 'and above the hero panel');
  assert(spy.y > 104, 'it does not cover the round title, the aiming hint or the messages');
  assert(spy.x + spy.width < canvas.width - 300, 'nor the controls reminder');
});

test('the round title follows the shared clock and says who is still fighting', () => {
  const match = createMatch(heroByName('Axe'), 11);
  const game = humanPlayer(match).game;
  assert(roundTitle(game) === 'Ronda 1 en 15', roundTitle(game));
  runMatchUntil(match, () => match.phase === 'fight', PREP_TIME + 1);
  assert(roundTitle(game).startsWith('Ronda 1 · quedan '), roundTitle(game));
  for (const unit of game.sim.units) if (unit.kind === 'creep') unit.dead = true;
  stepMatch(match, TEST_STEP);
  if (match.phase === 'fight') assert(/^Ronda 1 · listo, falta/.test(roundTitle(game)), roundTitle(game));
  assert(endingText(game) === null, 'still playing');
  const other = createMatch(heroByName('Axe'), 12);
  const fallen = humanPlayer(other).game;
  runMatchUntil(other, () => other.phase === 'fight', PREP_TIME + 1);
  Object.assign(fallen.hero, { aegis: 0, dead: true });
  runMatchUntil(other, () => fallen.phase === 'lost', 1);
  assert(endingText(fallen).title === 'Caíste' && endingText(fallen).line.includes('puesto 8 de 8'), endingText(fallen).line);
});

// ---- Duels and bets ----

function runUntilDuel(match, state) {
  runMatchUntil(match, () => match.duel && match.duel.state === state, 400);
  return match.duel;
}

test('duels: none in round 1; from round 2 one per round, never the same player two rounds in a row', () => {
  const match = createMatch(null, 31);
  let seen = null;
  const pairs = [];
  assert(match.timer === PREP_TIME && !match.duel, 'round 1 has a plain break');
  for (let t = 0; t < 900 && pairs.length < 6; t += TEST_STEP) {
    stepMatchPlaying(match);
    if (match.duel && match.duel !== seen) {
      seen = match.duel;
      assert(match.phase === 'prep' && match.timer > PREP_TIME, 'a duel round has a longer break');
      assert(match.duel.round === match.round + 1 && match.duel.round >= DUEL_FIRST_ROUND, `duel for round ${match.duel.round}`);
      assert(match.duel.a !== match.duel.b, 'two different players');
      assert(match.duel.a.game.phase !== 'lost' && match.duel.b.game.phase !== 'lost', 'both alive');
      pairs.push([match.duel.a, match.duel.b]);
    }
  }
  assert(pairs.length === 6, `duels seen: ${pairs.length}`);
  for (let i = 1; i < pairs.length; i++) {
    assert(!pairs[i].some((player) => pairs[i - 1].includes(player)), `round ${i + 2}: someone fought twice in a row`);
  }
});

test('duels: the duelists skip their wave, fight each other in a shared arena, then go home', () => {
  const match = createMatch(null, 32);
  const duel = runUntilDuel(match, 'betting');
  const { a, b } = duel;
  const homes = [a, b].map((player) => ({ sim: player.game.sim, id: player.game.hero.id, team: player.game.hero.team, level: player.game.hero.level }));
  runUntilDuel(match, 'fighting');
  assert(a.game.phase === 'duel' && b.game.phase === 'duel', 'both are in the duel');
  assert(a.game.sim === duel.sim && b.game.sim === duel.sim, 'they share the duel arena');
  assert(duel.sim.units.length === 2 && duel.sim.units.every((unit) => unit.kind === 'hero'), 'only the two heroes');
  assert(a.game.hero.team !== b.game.hero.team && a.game.hero.id !== b.game.hero.id, 'enemies with different ids');
  assert(a.game.hero.hp === a.game.hero.stats.maxHp && b.game.hero.mana === b.game.hero.stats.maxMana, 'full health and mana');
  assert(homes.every((home) => !home.sim.units.some((unit) => unit.kind === 'creep')), 'no wave at home');
  assert(a.game.round === match.round, 'their round counts too');
  assert(duel.oddsA > 0 && duel.oddsA < 1, 'the odds when it started are kept for the bench');
  assert(playerState(match, a) === 'duel', 'the table says they are in a duel');
  const goldBefore = [a, b].map((player) => player.game.hero.gold);
  // Its own state: the next duel can be announced in the very same step.
  runMatchUntil(match, () => duel.state === 'done', 400);
  const result = duel.result;
  assert(result && [a, b].includes(result.winner) && result.loser !== result.winner, 'one wins');
  [a, b].forEach((player, i) => {
    const hero = player.game.hero;
    assert(player.game.sim === homes[i].sim && homes[i].sim.units.includes(hero), 'back home');
    assert(hero.id === homes[i].id && hero.team === homes[i].team && !hero.dead, 'with its own id and team, alive');
    assert(hero.level === homes[i].level + 1 && hero.hp === hero.stats.maxHp, 'levelled up and healed like after a wave');
    assert(player.game.phase !== 'lost', 'losing a duel does not knock you out');
  });
  const winnerIndex = result.winner === a ? 0 : 1;
  const roundPay = Math.round(ROUND_PRIZE.ladder[ROUND_PRIZE.duelPlace] * (1 + ROUND_PRIZE.growth * (duel.round - 1)));
  const free = result.payouts.find((entry) => entry.free && entry.player === result.winner).pays;
  assert(result.winner.game.hero.gold === goldBefore[winnerIndex] + roundPay + result.prize + free, 'the winner cashes the round, the prize and the free bet');
  assert(result.prize === duelPrize(duel.round) && result.winner.duelsWon === 1, 'prize and record');
  assert(result.loser.game.hero.gold === goldBefore[1 - winnerIndex] + roundPay, 'the loser only cashes the round');
});

test('duels: after 60 seconds the higher share of health wins (D7)', () => {
  const match = createMatch(null, 33);
  const duel = runUntilDuel(match, 'fighting');
  duel.a.game.hero.hp = duel.a.game.hero.stats.maxHp * 0.3;
  duel.b.game.hero.hp = duel.b.game.hero.stats.maxHp * 0.9;
  duel.time = DUEL_TIME_LIMIT - TEST_STEP / 2;
  stepMatch(match, TEST_STEP);
  assert(duel.state === 'done' && duel.result.winner === duel.b, 'the healthier one wins');
});

test('bets: up to half your gold, at least 50, once per duel, only for those watching, only before the round', () => {
  const match = createMatch(heroByName('Sven'), 34);
  const duel = runUntilDuel(match, 'betting');
  const bystanders = playersAlive(match).filter((player) => !isDuelist(duel, player));
  const human = humanPlayer(match);
  const bettor = bystanders.find((player) => !duel.bets.some((bet) => bet.player === player)) || human;
  duel.bets = duel.bets.filter((bet) => bet.player !== bettor);
  bettor.game.hero.gold = 1000;
  assert(placeBet(match, duel.a, 'b', 100) === 'duelist', 'duelists do not bet');
  assert(placeBet(match, bettor, 'a', 49) === 'min', 'minimum');
  assert(placeBet(match, bettor, 'a', 501) === 'max', 'at most half');
  assert(placeBet(match, bettor, 'a', 500) === null && bettor.game.hero.gold === 500, 'the gold leaves');
  assert(placeBet(match, bettor, 'b', 50) === 'already', 'once');
  assert(betTotals(duel).a >= 500, 'the side shows it');
  match.phase = 'fight';
  const other = bystanders.find((player) => player !== bettor);
  duel.bets = duel.bets.filter((bet) => bet.player !== other);
  other.game.hero.gold = 1000;
  assert(placeBet(match, other, 'a', 100) === 'closed', 'closed once the round starts');
});

test('bets: the pot pays the winners in proportion, at least double, never more than 5 times', () => {
  const p = (name) => ({ name, game: { hero: { gold: 0 } } });
  const [a, b, x, y, z] = ['a', 'b', 'x', 'y', 'z'].map(p);
  const pays = (bets, winner, round) => {
    const result = settleBets({ round, a, b, bets }, winner);
    return Object.fromEntries(result.map((entry) => [entry.player.name + (entry.free ? '*' : ''), entry.pays]));
  };
  // 500 bet, free bets of 50 each, extra max(30% of 500, 50 x 4) = 200: a pot of 800.
  let r = pays([{ player: x, side: 'a', amount: 100 }, { player: y, side: 'b', amount: 300 }, { player: z, side: 'a', amount: 100 }], 'a', 4);
  assert(r.x === 320 && r.z === 320 && r['a*'] === 160 && r.y === 0 && r['b*'] === 0, JSON.stringify(r));
  // Almost everything on the favourite: no minimum double.
  r = pays([{ player: x, side: 'a', amount: 1000 }, { player: y, side: 'b', amount: 50 }], 'a', 4);
  assert(r.x > 1000 && r.x < 2000, `favourite pays ${r.x}`);
  // A small bet on the surprise is capped at 5 times.
  r = pays([{ player: x, side: 'a', amount: 50 }, { player: y, side: 'b', amount: 2000 }], 'a', 4);
  assert(r.x === 250, `surprise pays ${r.x}`);
  // A balanced duel pays at least double.
  r = pays([{ player: x, side: 'a', amount: 1000 }, { player: y, side: 'b', amount: 1000 }], 'a', 2);
  assert(r.x >= 2000, `balanced pays ${r.x}`);
});

test('computer bettors: only those watching, once, between 50 and half their gold', () => {
  const match = createMatch(null, 35);
  const duel = runUntilDuel(match, 'betting');
  const gold = new Map(match.players.map((player) => [player, player.game.hero.gold]));
  for (const player of match.players) {
    const before = player.game.hero.gold;
    const bet = duel.bets.find((entry) => entry.player === player);
    if (bet) gold.set(player, before + bet.amount);
  }
  runMatchUntil(match, () => match.phase === 'fight', 30);
  assert(duel.bets.length > 0, 'somebody bets');
  assert(new Set(duel.bets.map((bet) => bet.player)).size === duel.bets.length, 'once each');
  for (const bet of duel.bets) {
    assert(!isDuelist(duel, bet.player), 'not the duelists');
    assert(bet.amount >= BET.min && bet.amount <= gold.get(bet.player) / 2 + 1, `${bet.player.name} bet ${bet.amount} of ${gold.get(bet.player)}`);
  }
});

test('duels on screen: you fight your own duel, and the betting panel fits without covering the rest', () => {
  const canvas = { width: 1280, height: 804 };
  const match = createMatch(heroByName('Axe'), 36);
  const duel = runUntilDuel(match, 'betting');
  const human = humanPlayer(match);
  if (!isDuelist(duel, human)) {
    assert(duelPanelMode(match) === 'bet', 'a bystander gets the betting panel');
    duel.a = human;
  }
  assert(duelPanelMode(match) === 'yourDuel' && playerState(match, human) === 'nextDuel', 'you are told it is your duel');
  runUntilDuel(match, 'fighting');
  assert(human.game.sim === duel.sim && human.game.phase === 'duel', 'your screen is the duel arena');
  assert(roundTitle(human.game).startsWith('Duelo contra '), roundTitle(human.game));
  assert(duelPanelMode(match) === null, 'no panel while you fight');

  const panel = betPanelRect(canvas);
  assert(panel.x >= 0 && panel.x + panel.width <= canvas.width && panel.y > 22 + 5 * 16, 'below the controls reminder');
  const table = playerTableRows(canvas, match);
  const spy = spyPanelRect(canvas);
  assert(panel.x > spy.x + spy.width && panel.x > table[0].x + table[0].width, 'clear of the table and the rival panel');
  const inventoryTop = Math.min(...inventorySlots(canvas).map((slot) => slot.y));
  assert(panel.y + panel.height < Math.min(inventoryTop, shopButton(canvas).y), 'above the inventory');
  const controls = betControls(canvas);
  for (const rect of controls.chips.concat(controls.sides)) {
    assert(rect.x >= panel.x && rect.x + rect.width <= panel.x + panel.width && rect.y + rect.height <= panel.y + panel.height, 'buttons inside the panel');
  }
});

// ---- Aegis, curse marks and the end of the match ----

function killHero(game) {
  applyDamage(game.sim, null, game.hero, 1e9, 'pure');
  stepArena(game, TEST_STEP);
}

test('Aegis: dying to the wave spends one and you come back with an advantage; with none left you are out', () => {
  const game = createGame(heroByName('Sven'), 41);
  game.phase = 'fight';
  addTestCreep(game.sim, 100, 100, STILL_CREEP);
  assert(game.hero.aegis === AEGIS_START && AEGIS_START === 2, 'two Aegis to start (D3)');
  killHero(game);
  const hero = game.hero;
  assert(game.phase === 'fight' && !hero.dead && hero.aegis === 1, 'back in the fight with one less');
  assert(hero.hp === hero.stats.maxHp && hero.mana === hero.stats.maxMana, 'full health and mana');
  assert(hero.stats.damageTakenPct === hero.baseStats.damageTakenPct + AEGIS_ADVANTAGE.damageTakenPct && hero.stats.damageDealtPct === AEGIS_ADVANTAGE.damageDealtPct, 'the advantage');
  const hp = hero.hp;
  applyDamage(game.sim, null, hero, 100, 'pure');
  assertNear(hp - hero.hp, 100 * (1 + hero.stats.damageTakenPct / 100), 0.01, 'takes less damage');
  for (let t = 0; t < AEGIS_ADVANTAGE.duration + 0.1; t += TEST_STEP) stepArena(game, TEST_STEP);
  assert(!findMod(hero, 'aegis') && hero.stats.damageTakenPct === hero.baseStats.damageTakenPct, 'the advantage wears off');
  killHero(game);
  assert(hero.aegis === 0 && game.phase === 'fight', 'the second one');
  killHero(game);
  assert(game.phase === 'lost', 'then you are out');
});

test('final stretch: losing a duel costs an Aegis, and without one you are out', () => {
  const hero = addTestHero(createSim(42), 'Axe', 5, 500, 500);
  hero.aegis = 1;
  assert(punishLoser(hero) === 'aegis' && hero.aegis === 0, 'the Aegis goes first');
  assert(punishLoser(hero) === 'out', 'then the match');
});

test('final stretch: losing a duel costs nothing with more than 3 alive; with 3 it costs an Aegis', () => {
  const crowd = createMatch(null, 44);
  const duel = runUntilDuel(crowd, 'fighting');
  finishDuel(crowd, 'a');
  assert(duel.result.penalty === null && duel.b.game.hero.aegis === AEGIS_START, 'no penalty with 8 alive');

  const few = createMatch(null, 45);
  const late = runUntilDuel(few, 'fighting');
  const others = few.players.filter((player) => !isDuelist(late, player));
  for (const player of others.slice(0, 5)) player.game.phase = 'lost';
  finishDuel(few, 'b');
  assert(late.result.penalty === 'aegis' && late.a.game.hero.aegis === AEGIS_START - 1, 'the loser pays an Aegis');
  assert(late.b.game.hero.aegis === AEGIS_START, 'the winner does not');
});

test('the end: falling together shares the place; the win goes to the last one standing', () => {
  const match = createMatch(heroByName('Luna'), 46);
  runMatchUntil(match, () => match.phase === 'fight', PREP_TIME + 1);
  for (const player of match.players) Object.assign(player.game.hero, { aegis: 0, dead: true });
  stepMatch(match, TEST_STEP);
  assert(match.over && match.players.every((player) => player.place === 1), 'all fell at once: all first');
  assert(endingText(humanPlayer(match).game).title === 'Caíste', 'still, you fell');
});

test('the closing screen: everyone in order, and your gold adds up by where it came from', () => {
  const match = createMatch(heroByName('Zeus'), 47);
  const human = humanPlayer(match);
  human.game.hero.aegis = 99;
  runMatchUntil(match, () => match.round >= 4 && match.phase === 'prep', 900);
  const income = human.game.income;
  const total = income.creeps + income.rounds + income.duels + income.bets;
  assert(human.game.hero.gold === GOLD.start + total, `gold ${human.game.hero.gold} vs ${GOLD.start} + ${total}`);
  assert(income.creeps > 0 && income.rounds > 0, 'creeps and rounds paid');
  const lines = podiumLines(match);
  assert(lines.length === 8 && lines.every((line) => line.text.includes(line.player.name)), 'one line per player');
  assert(incomeText(human.game).startsWith('bichos '), incomeText(human.game));
  const canvas = { width: 1280, height: 804 };
  assert(213 + lines.length * 30 + 20 < canvas.height - 60, 'the podium fits above the last line');
});

// ---- Waves (decision D5) ----

test('waves: the same for everyone each round, 1 to 3 kinds, heavy every 5 rounds, each kind from its round on', () => {
  for (let round = 1; round <= 90; round++) {
    const wave = waveForRound(round);
    assert(JSON.stringify(wave) === JSON.stringify(waveForRound(round)), `round ${round} changes`);
    if (isRoshanRound(round)) {
      assert(wave.length === 1 && creepType(wave[0].key).boss && wave[0].count === 1, `round ${round}: the boss alone`);
      continue;
    }
    assert(wave.every((entry) => !creepType(entry.key).boss), `round ${round}: a boss in a normal wave`);
    assert(wave.length >= 1 && wave.length <= 3, `round ${round}: ${wave.length} kinds`);
    const total = wave.reduce((sum, entry) => sum + entry.count, 0);
    assert(total >= 4 && total <= WAVE.maxCount, `round ${round}: ${total} creeps`);
    for (const entry of wave) assert(creepType(entry.key).from <= round, `round ${round}: ${entry.key} too early`);
    const heavy = wave.some((entry) => creepType(entry.key).heavy);
    assert(heavy === (round % WAVE.heavyEvery === 0), `round ${round}: heavy ${heavy}`);
  }
  assert(waveText([{ key: 'melee', count: 6 }, { key: 'ranged', count: 1 }]) === '6 Kóbolds y 1 Arpía', 'the announcement');
  for (const key of Object.keys(DB.waves.types)) assert(creepType(key).name && creepType(key).plural, key + ' needs a name and a plural');
});

test('waves: creeps grow every round, without a ceiling, and only some resist magic', () => {
  assert(creepGrowth(1) === 1, 'round 1 is the base');
  for (let round = 1; round < 60; round++) assert(creepGrowth(round + 1) > creepGrowth(round), `stronger after round ${round}`);
  assert(creepGrowth(40) > creepGrowth(30) * 2, 'no ceiling');
  const type = creepType('melee');
  assert(creepStats(type, 60).magicResist === 0, 'magic never stops working');
  assert(creepStats(creepType('spider'), 20).magicResist === 50, 'the spider always resists');
  assert(creepBounty(type, 1) === type.bounty && creepBounty(type, 30) > type.bounty, 'bounties grow');
});

test('waves: centaurs stun on hit sometimes, and the exploding bug hurts whoever is close when it dies', () => {
  const game = createGame(heroByName('Axe'), 61);
  game.round = 12;
  const hero = game.hero;
  const centaur = addCreep(game, 'centaur', hero.x + 80, hero.y);
  let stunned = false;
  for (let t = 0; t < 30 && !stunned; t += TEST_STEP) {
    stepSim(game.sim, TEST_STEP);
    hero.hp = hero.stats.maxHp;
    stunned = Boolean(hero.flags.stunned);
  }
  assert(stunned, 'the centaur stunned');
  centaur.dead = true;
  const bug = addCreep(game, 'baneling', hero.x + 100, hero.y);
  const far = addCreep(game, 'melee', hero.x + 900, hero.y);
  far.team = HERO_TEAM;
  const hp = hero.hp;
  applyDamage(game.sim, hero, bug, 1e9, 'pure');
  const expected = creepType('baneling').explode.damage * creepGrowth(12) * (1 - hero.stats.magicResist / 100) * (1 + hero.baseStats.damageTakenPct / 100);
  assertNear(hp - hero.hp, expected, 0.01, 'explosion damage');
});

test('waves: late creeps: one heals the rest, one splits in two, one fires them up', () => {
  const game = createGame(heroByName('Sven'), 63);
  game.phase = 'fight';
  game.round = 16;
  const { sim, hero } = game;
  hero.stats.maxHp = hero.hp = 1e6;
  const healer = addCreep(game, 'healer', 300, 300);
  const hurt = addCreep(game, 'golem', 400, 300);
  hurt.hp = hurt.stats.maxHp / 2;
  BOSS_POWERS.mend(game, healer, creepType('healer').powers.mend);
  assertNear(hurt.hp / hurt.stats.maxHp, 0.5 + creepType('healer').powers.mend.percent / 100, 0.001, 'healed');
  stun({ sim, caster: hero, ability: { key: 'test' } }, healer, 5);
  const before = hurt.hp;
  BOSS_POWERS.mend(game, healer, creepType('healer').powers.mend);
  assert(hurt.hp === before, 'not while stunned');

  const plain = hurt.stats.damageMax;
  const leader = addCreep(game, 'bannerman', 350, 350);
  BOSS_POWERS.rally(game, leader, creepType('bannerman').powers.rally);
  assert(hurt.stats.damageMax > plain, 'hits harder');

  const alive = creepsAlive(game);
  const mourner = addCreep(game, 'mourner', 900, 300);
  applyDamage(sim, hero, mourner, 1e9, 'pure');
  assert(creepsAlive(game) === alive + 2, `${creepsAlive(game) - alive} left`);
  assert(sim.units.filter((unit) => unit.creepKind === 'wisp' && unit.bounty === 0).length === 2, 'two, and they pay nothing');
  for (let round = 1; round <= 90; round++) assert(waveForRound(round).every((entry) => !creepType(entry.key).called), 'never in a wave by itself');
});

test('waves: after 50 seconds the creeps enrage: faster, harder, and no more stuns or slows', () => {
  const game = createGame(heroByName('Sven'), 62);
  game.phase = 'fight';
  game.round = 1;
  const creep = addCreep(game, 'melee', 200, 200);
  creep.stats.moveSpeed = 0;
  const speed = creep.stats.moveSpeed;
  game.roundTime = ENRAGE.after - TEST_STEP / 2;
  stepArena(game, TEST_STEP);
  assert(findMod(creep, 'enrage') && creep.flags.immune, 'enraged');
  assert(creep.stats.attackSpeed === 100 + ENRAGE.attackSpeed, 'attacks faster');
  const c = abilityContext(game.sim, game.hero, newAbility('sven_storm_bolt'), creep, null);
  stun(c, creep, 2);
  assert(!creep.flags.stunned, 'cannot be stunned');
});

test('round prize: by finishing place, the duelists as in the middle, a wave ended by time as the last', () => {
  const match = createMatch(null, 63);
  runMatchUntil(match, () => match.phase === 'fight', PREP_TIME + 1);
  const pay = (place) => Math.round(ROUND_PRIZE.ladder[place] * (1 + ROUND_PRIZE.growth * (match.round - 1)));
  const [a, b, c] = match.players.map((player) => player.game);
  assert(roundPrize(match, a) === pay(0) && roundPrize(match, b) === pay(1), 'first and second');
  c.forcedEnd = true;
  assert(roundPrize(match, c) === pay(ROUND_PRIZE.ladder.length - 1), 'too slow: last');
  c.forcedEnd = false;
  c.phase = 'duel';
  assert(roundPrize(match, c) === pay(ROUND_PRIZE.duelPlace), 'duelist');
  assert(pay(0) === 500 && pay(7) === 50, 'round 1 goes from 500 to 50');
});

test('final two: losing a duel with no Aegis knocks you out', () => {
  const match = createMatch(null, 64);
  const duel = runUntilDuel(match, 'fighting');
  for (const player of match.players) {
    if (!isDuelist(duel, player)) player.game.phase = 'lost';
  }
  Object.assign(duel.b.game.hero, { aegis: 0 });
  finishDuel(match, 'a');
  assert(duel.result.penalty === 'out' && duel.b.game.phase === 'lost', 'out');
  stepMatch(match, TEST_STEP);
  assert(match.over && duel.a.place === 1 && duel.b.place > 1, 'the winner of the last duel wins the match');
});

// ---- The bench ----

test('the bench plays a match alone and counts heroes, abilities, gold and duels', () => {
  const tally = createBenchTally();
  const played = playBenchMatch(51, 4);
  tallyBenchMatch(tally, played);
  assert(tally.matches === 1 && tally.unfinished + tally.endRounds.length === 1, 'one match');
  const heroGames = [...tally.heroes.values()].reduce((sum, entry) => sum + entry.seen, 0);
  const heroWins = [...tally.heroes.values()].reduce((sum, entry) => sum + entry.won, 0);
  assert(heroGames === 8 && heroWins === 1, `${heroGames} heroes, ${heroWins} winners`);
  assert(tally.duels === 2 && tally.favouriteWins <= 2, `duels ${tally.duels}`);
  assert(tally.income.rounds > 0 && tally.income.creeps > 0, 'gold counted');
  const lines = benchReport(tally, 4);
  assert(lines[0] === '1 partidas, hasta la ronda 4.' && lines.some((line) => line.startsWith('Sin alarmas')), lines[0]);
  assert(lines.some((line) => line.startsWith('Eliminados')), 'where players fall');
});

test('bans: each rival bans a different ability, you ban one more or pass, and the hero bans wait for 40 heroes', () => {
  const setup = createSetup(31);
  assert(setup.step === 'ban' && setup.aiBans.length === 7, `rival bans: ${setup.aiBans.length}`);
  assert(new Set(setup.aiBans).size === 7, 'no ability banned twice');
  assert(setup.aiBans.every((key) => draftPool().includes(key)), 'bans come from the batch');
  // The strongest fall more often, but not always: every ability gets its matches.
  const times = new Map(draftPool().map((key) => [key, 0]));
  for (let seed = 0; seed < 200; seed++) for (const key of createSetup(seed).aiBans) times.set(key, times.get(key) + 1);
  const average = (keys) => keys.reduce((sum, key) => sum + times.get(key), 0) / keys.length;
  const strong = average(AI_BAN_TARGETS);
  assert(strong > 1.7 * average(draftPool().filter((key) => !AI_BAN_TARGETS.includes(key))), 'the strongest are banned more');
  assert(strong < 120, `and are still played: banned in ${strong} of 200`);
  assert(!setupBan(setup, setup.aiBans[0]), 'one already banned cannot be chosen');
  const mine = draftPool().find((key) => !setup.aiBans.includes(key));
  assert(setupBan(setup, mine) && setup.step === 'hero', 'your ban moves on to the hero');
  assert(!setupBan(setup, mine), 'only one ban');
  assert(setupBans(setup).length === 8 && setupBans(setup).includes(mine), 'eight bans in all');
  const passed = createSetup(32);
  assert(setupBan(passed, null) && setupBans(passed).length === 7, 'you can pass');
  assert(!heroBansActive(), 'decision D10: no hero bans with 24 heroes');
  // A match of 8 computer players bans 8.
  assert(createMatch(null, 33).bannedAbilities.length === 8, 'eight bans without a human');
});

test('bans: nobody is offered a banned ability, not even in many drafts', () => {
  const setup = createSetup(34);
  setupBan(setup, draftPool().find((key) => !setup.aiBans.includes(key)));
  const match = matchFromSetup(setup, setup.offer[0]);
  const banned = new Set(match.bannedAbilities);
  assert(banned.size === 8, `banned: ${banned.size}`);
  for (const player of match.players) {
    for (let i = 0; i < 5; i++) {
      openDraft(player.game);
      assert(player.game.draft.options.length === DRAFT_OPTIONS_FEW, 'still a full offer');
      assert(player.game.draft.options.every((key) => !banned.has(key)), `${player.name} was offered a banned one`);
      skipDraft(player.game);
    }
    assert(player.game.hero.abilities.every((ability) => !banned.has(ability.key)), 'no banned ability in a kit');
  }
});

test('hero offer: 4 heroes, one reroll that keeps the first and brings 3 new ones, and only those can be chosen', () => {
  const setup = createSetup(35);
  assert(setup.offer.length === HERO_OFFER && new Set(setup.offer).size === HERO_OFFER, 'four different heroes');
  assert(!canReroll(setup) && !rerollHeroes(setup), 'no reroll before banning');
  assert(matchFromSetup(setup, setup.offer[0]) === null, 'no match before banning');
  setupBan(setup, null);
  const first = setup.offer.slice();
  assert(rerollHeroes(setup), 'reroll');
  assert(setup.offer.length === HERO_OFFER && setup.offer[0] === first[0], 'the first stays');
  assert(setup.offer.slice(1).every((data) => !first.includes(data)), 'three new ones');
  assert(new Set(first.concat(setup.offer)).size === 7, 'seven heroes seen in all');
  assert(!rerollHeroes(setup) && setup.rerolled, 'only once');
  const outside = batchHeroes().map((hero) => hero.data).find((data) => !setup.offer.includes(data));
  assert(matchFromSetup(setup, outside) === null, 'a hero outside the offer cannot be chosen');
  const match = matchFromSetup(setup, setup.offer[2]);
  assert(match && humanPlayer(match).game.hero.data === setup.offer[2], 'you play the hero you chose');
  assert(new Set(match.players.map((player) => player.game.hero.data)).size === 8, 'the rivals take other heroes');
});

test('Viper Strike: the slow fades as the poison wears off, and the damage over time is the same', () => {
  const sim = createSim(1);
  const viper = addTestHero(sim, 'Viper', 18, 500, 500);
  fillMana(viper);
  const index = teach(viper, 'viper_viper_strike', 1);
  const target = addDummy(sim, 700, 500, { moveSpeed: 300 });
  assert(!orderCast(viper, index, target), 'cast');
  runUntil(sim, 3, () => findMod(target, 'viper_viper_strike:strike'), 'the strike lands');
  const mod = findMod(target, 'viper_viper_strike:strike');
  const total = abilityValue(viper.abilities[index], 'duration');
  const fullSlow = -abilityValue(viper.abilities[index], 'bonus_movement_speed');
  assert(mod.stats.moveSpeedPct === fullSlow, `full slow at the start: ${mod.stats.moveSpeedPct}`);
  const hp = target.hp;
  runFor(sim, total / 2);
  assert(mod.stats.moveSpeedPct > fullSlow * 0.65 && mod.stats.moveSpeedPct < fullSlow * 0.35, `about half way: ${mod.stats.moveSpeedPct}`);
  runFor(sim, total / 2 + 0.2);
  assert(!findMod(target, 'viper_viper_strike:strike'), 'gone at the end');
  const dealt = (hp - target.hp) / (1 - target.stats.magicResist / 100);
  assertNear(dealt, abilityValue(viper.abilities[index], 'damage') * total, abilityValue(viper.abilities[index], 'damage') * 0.6, 'damage over the whole poison');
});

test('Battle Hunger: slows only while the target has its back to Axe', () => {
  const sim = createSim(1);
  const axe = addTestHero(sim, 'Axe', 10, 500, 500);
  fillMana(axe);
  const index = teach(axe, 'axe_battle_hunger', 1);
  const target = addDummy(sim, 700, 500, { moveSpeed: 300 });
  target.facing = Math.PI; // looking at Axe
  assert(!orderCast(axe, index, target), 'cast');
  runUntil(sim, 3, () => findMod(target, 'axe_battle_hunger:hunger'), 'the hunger lands');
  const mod = findMod(target, 'axe_battle_hunger:hunger');
  assert(!mod.stats.moveSpeedPct, 'no slow while facing Axe');
  target.facing = 0; // its back to Axe
  runFor(sim, 0.3);
  assert(mod.stats.moveSpeedPct === -abilityValue(axe.abilities[index], 'slow'), `slowed: ${mod.stats.moveSpeedPct}`);
  assert(target.stats.moveSpeed < 300, 'slower');
  target.facing = Math.PI;
  runFor(sim, 0.3);
  assert(!mod.stats.moveSpeedPct && target.stats.moveSpeed === 300, 'free again when it turns around');
});

// ---- Roshan (decision D9) ----

test('the boss: alone every 6 rounds, stronger each time, announced, and no duel that round', () => {
  for (const round of [6, 12, 18, 30]) assert(isRoshanRound(round), `round ${round}`);
  for (const round of [1, 5, 9, 15, 25, 10]) assert(!isRoshanRound(round), `round ${round}`);
  const type = creepType('roshan');
  assert(creepStats(type, 12).maxHp > creepStats(type, 6).maxHp, 'stronger each time');
  assert(creepStats(type, 30, RUN.slope).maxHp < creepStats(type, 30).maxHp, 'the Expedition climbs a gentler slope');
  assert(waveText(waveForRound(30)) === creepType('roshan').name, waveText(waveForRound(30)));
  const match = createMatch(null, 41);
  match.round = 5;
  assert(!duelRoundFor(match), 'round 6 has no duel');
  match.round = 6;
  assert(duelRoundFor(match), 'round 7 has one again');
  // Played: the break before round 6 announces no duel.
  const other = createMatch(null, 42);
  other.round = 5;
  startBreak(other);
  assert(!other.duel || other.duel.state !== 'betting', 'nobody announced for the duel');
  assert(other.timer === PREP_TIME, 'a normal break');
});

test('the boss: resists magic, grows angrier every 10 seconds, and killing it gives an Aegis to who has fewer than 2', () => {
  const game = createGame(heroByName('Sven'), 43);
  game.round = 5;
  startRound(game);
  const roshan = game.sim.units.find((unit) => unit.kind === 'creep' && !unit.dead);
  assert(roshan.creepKind === bossForRound(6) && creepsAlive(game) === 1, 'the boss alone');
  assert(roshan.stats.magicResist === creepType(roshan.creepKind).magicResist && roshan.stats.magicResist > 0, `magic resist ${roshan.stats.magicResist}`);
  // Keep it still and harmless to watch it grow.
  roshan.baseStats.moveSpeed = 0;
  recomputeStats(roshan);
  game.hero.x = 100;
  game.hero.y = ARENA.height - 60;
  const damage = roshan.stats.damageMin;
  const attackSpeed = roshan.stats.attackSpeed;
  for (let t = 0; t < 21; t += TEST_STEP) stepSim(game.sim, TEST_STEP);
  const rage = creepType(roshan.creepKind).rage;
  assertNear(roshan.stats.damageMin, damage * (1 + 2 * rage.damagePct / 100), 0.01, 'two rages of damage');
  assertNear(roshan.stats.attackSpeed, attackSpeed + 2 * rage.attackSpeed, 0.01, 'two rages of attack speed');
  game.hero.aegis = 1;
  const gold = game.hero.gold;
  assert(game.sim.units.some((unit) => unit.minion && !unit.dead), 'the first boss calls helpers');
  applyDamage(game.sim, game.hero, roshan, 1e9, 'pure');
  stepArena(game, TEST_STEP);
  assert(game.hero.aegis === 2, `aegis ${game.hero.aegis}`);
  assert(game.hero.gold > gold, 'its bounty and the round pay');
  assert(game.phase === 'prep', 'the round is over');
  // With the 2 of the start, no Aegis but a retraining book (decision D9).
  const full = createGame(heroByName('Sven'), 44);
  full.round = 5;
  startRound(full);
  applyDamage(full.sim, full.hero, full.sim.units.find((unit) => unit.creepKind === bossForRound(6)), 1e9, 'pure');
  stepArena(full, TEST_STEP);
  assert(full.hero.aegis === AEGIS_START, `aegis ${full.hero.aegis}`);
  assert(full.hero.books.retrain === 1, 'a book instead');
});

// ---- The five bosses (js/bosses.js) ----

// The hero of a fresh boss round, far from the boss, which stands still and does not bite.
function bossFight(round) {
  const game = createGame(heroByName('Sven'), 50 + round);
  game.round = round - 1;
  startRound(game);
  const boss = game.sim.units.find((unit) => unit.creepKind === bossForRound(round));
  boss.baseStats.moveSpeed = 0;
  boss.baseStats.attackRange = 0;
  recomputeStats(boss);
  Object.assign(boss, { x: 1200, y: 600 });
  // Nor does the hero walk off to attack on its own.
  Object.assign(game.hero, { x: 700, y: 600, acquireRange: 0 });
  return { game, sim: game.sim, boss, hero: game.hero };
}

test('bosses: one per stage, all different, each with a look, a tip and powers that exist', () => {
  const keys = [6, 12, 18, 24, 30].map(bossForRound);
  assert(new Set(keys).size === 5 && keys[4] === 'roshan', keys.join(' '));
  assert(bossForRound(36) === keys[0], 'past the last one they come round again');
  for (const key of keys) {
    const type = creepType(key);
    assert(type.tip && DB.looks.creeps[key] && type.aegis && type.rage, key);
    assert(Object.keys(type.powers).length > 0 && Object.keys(type.powers).every((name) => BOSS_POWERS[name]), key);
  }
});

test('bosses: helpers pay nothing, never pile up, and leave with the boss', () => {
  const { game, sim, boss } = bossFight(6);
  game.hero.baseStats.maxHp = 1e7;
  recomputeStats(game.hero);
  game.hero.hp = 1e7;
  const { most, every } = creepType(boss.creepKind).powers.summon;
  const helpers = () => sim.units.filter((unit) => unit.minion && !unit.dead);
  for (let i = 0; i < 4; i++) {
    BOSS_POWERS.summon(game, boss, creepType(boss.creepKind).powers.summon);
    assert(helpers().length <= most, `${helpers().length} helpers`);
  }
  assert(every > 0 && helpers().length === most && helpers().every((unit) => unit.bounty === 0), 'full, and worth nothing');
  applyDamage(sim, game.hero, boss, 1e9, 'pure');
  stepArena(game, TEST_STEP);
  assert(helpers().length === 0 && game.phase === 'prep', 'they leave and the round ends');
});

test('bosses: a blow warns first, hits who stays and misses who walks out', () => {
  for (const [round, name] of [[18, 'slam'], [24, 'leap'], [30, 'rain']]) {
    for (const stays of [true, false]) {
      const { game, sim, boss, hero } = bossFight(round);
      const power = Object.assign({}, creepType(boss.creepKind).powers[name], { count: 1 });
      if (name === 'slam') hero.x = boss.x - 200;
      const start = hero.hp;
      BOSS_POWERS[name](game, boss, power);
      assert(dangerAt(sim, hero), `${name}: the circle is on the hero`);
      stepSim(sim, TEST_STEP);
      assert(hero.hp >= start, `${name}: nothing yet`);
      if (!stays) hero.x -= power.radius + 200;
      const before = hero.hp;
      for (let t = 0; t < power.delay + 0.6; t += TEST_STEP) stepSim(sim, TEST_STEP);
      assert(stays ? hero.hp < before - 20 : hero.hp >= before, `${name}: stays ${stays}, ${before} -> ${hero.hp}`);
    }
  }
});

test('bosses: a stun cuts the slam, and the web burns and slows only while you stand in it', () => {
  const slam = bossFight(18);
  slam.hero.x = slam.boss.x - 200;
  BOSS_POWERS.slam(slam.game, slam.boss, creepType('hill').powers.slam);
  const before = slam.hero.hp;
  stun({ sim: slam.sim, caster: slam.hero, ability: { key: 'test' } }, slam.boss, 0.5);
  for (let t = 0; t < 2; t += TEST_STEP) stepSim(slam.sim, TEST_STEP);
  assert(slam.hero.hp >= before, 'no slam');
  const web = bossFight(12);
  BOSS_POWERS.web(web.game, web.boss, creepType('weaver').powers.web);
  const speed = web.hero.stats.moveSpeed;
  const full = web.hero.hp;
  for (let t = 0; t < 2.5; t += TEST_STEP) stepSim(web.sim, TEST_STEP);
  assert(web.hero.hp < full && web.hero.stats.moveSpeed < speed, 'burnt and slowed');
  stun({ sim: web.sim, caster: web.boss, ability: { key: 'boss' } }, web.hero, 1);
  assert(heroEffects(web.hero).length === 2 && heroEffects(web.hero).every((effect) => /^[A-ZÁÉÍÓÚ]/.test(effect.text)), 'with names the player can read');
  web.hero.x -= 500;
  for (let t = 0; t < 1; t += TEST_STEP) stepSim(web.sim, TEST_STEP);
  assert(web.hero.stats.moveSpeed === speed, 'free outside');
});

test('bosses: the computer walks out of the circles, to a safe place inside the arena', () => {
  const { game, sim, boss, hero } = bossFight(30);
  Object.assign(hero, { x: 60, y: 60 });
  warnBlow(game, boss, hero, creepType('roshan').powers.rain);
  const point = wayOut(sim, hero, dangerAt(sim, hero));
  assert(point && !dangerAt(sim, { x: point.x, y: point.y, team: hero.team }), 'a safe place');
  assert(point.x > 0 && point.y > 0 && point.x < ARENA.width && point.y < ARENA.height, 'inside');
  const brain = createBrain(sim.rng, hero.data);
  brain.danger = dangerAt(sim, hero);
  brain.dodges = true;
  assert(aiDodge(game, brain) && hero.order.type === 'move', 'it walks');
  for (let t = 0; t < 1.1; t += TEST_STEP) stepSim(sim, TEST_STEP);
  assert(!dangerAt(sim, hero), 'and gets out in time');
});

// ---- Books (user's decisions of 2026-11-17) ----

// A game between rounds with these abilities at these levels and the hero at this level.
function bookGame(keys, levels, heroLevel) {
  const game = createGame(heroByName('Sven'), 51);
  for (const key of keys) addAbility(game.hero, key);
  game.picks = keys.length;
  setHeroLevel(game.hero, heroLevel);
  game.hero.abilities.forEach((ability, index) => { ability.level = levels[index]; });
  game.hero.skillPoints = 0;
  refreshPassives(game.hero);
  return game;
}

test('books: a retraining book swaps the ability you choose and the new one keeps its level', () => {
  const game = bookGame(['sven_storm_bolt', 'axe_counter_helix', 'luna_lunar_orbit'], [2, 3, 1], 7);
  game.hero.gold = 3000;
  assert(buyBook(game, 'retrain') === null, 'bought');
  assert(game.hero.gold === 3000 - BOOKS.retrain.cost && game.hero.books.retrain === 1, 'paid and stashed');
  assert(useBook(game, 'retrain', 1) === null, 'used');
  assert(game.hero.books.retrain === 0 && game.draft && game.draft.replace === 1, 'a draft to replace the second');
  assert(!game.draft.options.some((key) => game.hero.abilities.some((ability) => ability.key === key)), 'nothing you have');
  const key = game.draft.options.find((option) => !ABILITY_DEFS[option].ult);
  assert(pickDraft(game, key), 'picked');
  const swapped = game.hero.abilities[1];
  assert(swapped.key === key && swapped.level === 3, `${swapped.key} at level ${swapped.level}`);
  assert(game.hero.abilities[0].key === 'sven_storm_bolt' && game.hero.abilities[2].key === 'luna_lunar_orbit', 'the rest stay');
  assert(game.picks === 3 && game.hero.skillPoints === 0, 'no pick spent, no points moved');
  assert(!findMod(game.hero, 'passive:axe_counter_helix'), 'the old passive is gone');
});

test('books: a pending cast is dropped when a book swaps its ability', () => {
  // Warcry needs no target and Frostbite does: the old order must not fire the new ability.
  const game = bookGame(['sven_warcry', 'axe_counter_helix'], [1, 1], 5);
  const hero = game.hero;
  hero.mana = hero.stats.maxMana;
  assert(orderCast(hero, 0, null) === null, 'ordered');
  swapAbility(hero, 0, 'crystal_maiden_frostbite');
  stepSim(game.sim, TEST_STEP);
  assert(hero.order.type === 'idle', `order ${hero.order.type}`);
  assert(hero.abilities[0].cooldown === 0, 'the new ability was not spent');
});

test('books: an ability that cannot go that high yet gives the points back', () => {
  const game = bookGame(['sven_storm_bolt', 'axe_counter_helix'], [3, 1], 5);
  giveBook(game.hero, 'retrain');
  useBook(game, 'retrain', 0);
  game.draft.options = ['luna_eclipse'];
  pickDraft(game, 'luna_eclipse');
  assert(game.hero.abilities[0].level === 0 && game.hero.skillPoints === 3, 'an ultimate before level 6 starts unlearned');
  const later = bookGame(['sven_storm_bolt'], [4], 12);
  giveBook(later.hero, 'retrain');
  useBook(later, 'retrain', 0);
  later.draft.options = ['luna_eclipse'];
  pickDraft(later, 'luna_eclipse');
  assert(later.hero.abilities[0].level === 2 && later.hero.skillPoints === 2, 'at level 12 an ultimate fits 2 levels');
});

test('books: used and bought only between rounds, and no pick is spent', () => {
  const game = bookGame(['sven_storm_bolt', 'axe_counter_helix', 'luna_lunar_orbit'], [1, 1, 1], 5);
  assert(useBook(game, 'retrain', 1) === 'none', 'no book, no draft');
  giveBook(game.hero, 'retrain');
  assert(useBook(game, 'retrain', 1) === null && game.draft.replace === 1, 'used');
  skipDraft(game);
  assert(game.hero.abilities.length === 3 && game.picks === 3, 'still three, no pick spent');
  giveBook(game.hero, 'retrain');
  game.phase = 'fight';
  assert(useBook(game, 'retrain', 1) === 'closed', 'not during a round');
  game.hero.gold = 1e6;
  assert(buyBook(game, 'retrain') === 'closed', 'the shop is closed');
});

test('books: the Paragon Book adds a sixth ability once, after the five picks, and it gets a key', () => {
  const keys = ['sven_storm_bolt', 'axe_counter_helix', 'luna_lunar_orbit', 'viper_poison_attack'];
  const game = bookGame(keys, [1, 1, 1, 1], 9);
  game.hero.gold = 20000;
  assert(buyBook(game, 'paragon') === 'paragon', 'not before the fifth pick');
  addAbility(game.hero, 'zuus_arc_lightning');
  game.picks = 5;
  game.hero.gold = 5000;
  assert(buyBook(game, 'paragon') === 'gold', 'it costs 13.000');
  game.hero.gold = 20000;
  assert(buyBook(game, 'paragon') === null && game.draft && game.draft.replace === null, 'a draft for one more');
  const key = game.draft.options.find((option) => !ABILITY_DEFS[option].ult);
  pickDraft(game, key);
  assert(game.hero.abilities.length === 6 && game.picks === 5, 'six abilities, picks unchanged');
  assert(abilityHotkeys(game.hero.abilities).join('') === 'qwerty', `keys ${abilityHotkeys(game.hero.abilities)}`);
  assert(buyBook(game, 'paragon') === 'paragon', 'only once');
});

test('the tonic: +6 to every attribute for good, takes no slot, each one costs more, and the computer drinks them last', () => {
  const game = bookGame(['sven_storm_bolt'], [1], 9);
  const { hero } = game;
  const before = Object.assign({}, hero.stats);
  hero.gold = BOOKS.tonic.cost - 1;
  assert(buyBook(game, 'tonic') === 'gold', 'not enough gold');
  hero.gold = 2 * BOOKS.tonic.cost + BOOKS.tonic.step;
  assert(buyBook(game, 'tonic') === null && buyBook(game, 'tonic') === null && hero.gold === 0, 'the second one costs a step more');
  assertNear(hero.stats.str, before.str + 12, 1e-9, 'strength');
  assertNear(hero.stats.maxHp, before.maxHp + 12 * HP_PER_STR, 0.001, 'and what it brings');
  assert(hero.items.length === 0, 'no slot');
  setHeroLevel(hero, hero.level + 1);
  assert(hero.stats.str > before.str + 12, 'it stays when levelling');
  hero.gold = 5000;
  const brain = Object.assign(createBrain(game.sim.rng, hero.data), { money: 'spender' });
  aiShop(game, brain);
  assert(hero.tonics === 2, 'items come first');
});

test('free books: after a boss the last two get a book, never the leader', () => {
  const match = createMatch(null, 61);
  match.players.forEach((player, i) => { player.game.hero.gold = 1000 * (i + 1); });
  match.round = 5;
  assert(giveFreeBooks(match).length === 0, 'nothing after a normal round');
  match.round = 6;
  assert(giveFreeBooks(match).length === 2, 'two players');
  assert(match.players.every((player, i) => player.game.hero.books.retrain === (i < 2 ? 1 : 0)), 'the last two and nobody else');
  for (const player of match.players.slice(2)) player.game.phase = 'lost';
  match.round = 12;
  assert(giveFreeBooks(match).length === 1 && match.players[0].game.hero.books.retrain === 2, 'with two left, only the one behind');
});

test('computer: uses its books between rounds on the ability it wanted least', () => {
  const arena = aiArena('Sven', 71);
  const game = arena.game;
  for (const key of ['sven_storm_bolt', 'axe_counter_helix', 'luna_lunar_orbit']) addAbility(game.hero, key);
  game.picks = 3;
  game.phase = 'prep';
  arena.brain.scores = { sven_storm_bolt: 5, axe_counter_helix: 1, luna_lunar_orbit: 4 };
  giveBook(game.hero, 'retrain');
  aiStep(game, arena.brain, TEST_STEP);
  assert(game.draft && game.draft.replace === 1, 'it drops the one it wanted least');
  aiStep(game, arena.brain, TEST_STEP);
  assert(!game.draft && !game.hero.abilities.some((ability) => ability.key === 'axe_counter_helix'), 'and picks another');
  assert(game.hero.books.retrain === 0, 'the book is spent');
});

// ---- Neutral items (user's decision of 2026-11-17) ----

function giveNeutral(game, key) {
  game.neutralOffer = { tier: neutralTier(key), options: [key] };
  assert(pickNeutral(game, key), `could not take ${key}`);
  return game.hero.neutral;
}

test('neutral items: 4 of each tier, each with its tier from the data and something to say', () => {
  for (let tier = 1; tier <= 5; tier++) assert(neutralsOfTier(tier).length === 4, `tier ${tier}: ${neutralsOfTier(tier).length}`);
  for (const key of Object.keys(NEUTRAL_DEFS)) {
    assert(DB.items[key] && DB.items[key].tier >= 1, `${key} is a neutral of the data`);
    assert(NEUTRAL_DEFS[key].text.length > 10, `${key} has no text`);
  }
});

test('neutral items: after each boss everyone still in chooses one of the next tier; a new one replaces the old', () => {
  const match = createMatch(heroByName('Sven'), 81);
  const human = humanPlayer(match);
  match.players[3].game.phase = 'lost';
  match.round = 5;
  startBreak(match);
  assert(!human.game.neutralOffer, 'nothing after round 5');
  match.round = 6;
  startBreak(match);
  assert(human.game.neutralOffer && human.game.neutralOffer.tier === 1, 'tier 1 after round 6');
  assert(human.game.neutralOffer.options.length === NEUTRAL_OPTIONS, 'three to choose from');
  assert(!match.players[3].game.neutralOffer, 'not for whoever is out');
  assert(!shopOpen(human.game), 'the shop waits while you choose');
  const timer = match.timer;
  stepMatch(match, TEST_STEP);
  assert(match.timer === timer, 'the match waits for you');
  const first = human.game.neutralOffer.options[0];
  pickNeutral(human.game, first);
  assert(human.game.hero.neutral.key === first && !human.game.neutralOffer, 'taken');
  // The draft of the start comes first; then the computer players choose theirs.
  runMatchUntil(match, () => match.players.filter((p) => p.game.phase !== 'lost').every((p) => p.game.hero.neutral), 1);
  match.round = 30;
  startBreak(match);
  skipNeutral(human.game);
  assert(neutralTier(human.game.hero.neutral.key) === 5, 'tier 5 after round 30, replacing the old one');
  assert(human.game.hero.items.length === 0, 'it does not take an inventory slot');
  assert(sellFromInventory(human.game, NEUTRAL_SLOT) === false, 'it cannot be sold');
});

test('neutral items: numbers and passives (Weighted Dice, Chipped Vest, Desolator 2, Divine Regalia)', () => {
  const game = createGame(heroByName('Sven'), 82);
  const max = game.hero.stats.damageMax;
  giveNeutral(game, 'weighted_dice');
  assertNear(game.hero.stats.damageMax, max + 6, 1e-9, 'damage max');
  giveNeutral(game, 'chipped_vest');
  assertNear(game.hero.stats.damageMax, max, 1e-9, 'the old one is gone');
  const creep = addTestCreep(game.sim, game.hero.x + 60, game.hero.y, {});
  landAttack(game.sim, creep, game.hero, { damage: 1 });
  assert(creep.hp < creep.stats.maxHp, 'the vest hit back');
  giveNeutral(game, 'desolator_2');
  const armor = creep.stats.armor;
  landAttack(game.sim, game.hero, creep, { damage: 1 });
  assertNear(creep.stats.armor, armor - 13, 1e-9, 'armor down 13');
  giveNeutral(game, 'divine_regalia');
  assert(game.hero.stats.damageDealtPct === 20, 'damage up 20%');
  game.phase = 'fight';
  killHero(game);
  assert(!game.hero.dead && game.hero.stats.damageDealtPct === AEGIS_ADVANTAGE.damageDealtPct, 'dying turns it off for good');
});

test('neutral items: actives work from their own slot with G (Essence Ring)', () => {
  const game = createGame(heroByName('Sven'), 83);
  const hero = giveNeutral(game, 'essence_ring') && game.hero;
  const maxHp = hero.stats.maxHp;
  assert(useItem(game.sim, hero, NEUTRAL_SLOT) === null, 'used');
  assertNear(hero.stats.maxHp, maxHp + 240, 1e-9, '+240 max health');
  assert(hero.neutral.cooldown === DB.items.essence_ring.cd, 'cooldown');
  assert(useItem(game.sim, hero, NEUTRAL_SLOT) === 'cooldown', 'not twice');
  runFor(game.sim, 10.1);
  assertNear(hero.stats.maxHp, maxHp, 1e-9, 'gone after 10 s');
});

test('the neutral slot and the book buttons fit next to the inventory without covering the bar', () => {
  const canvas = { width: 1280, height: 804 };
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const hero = addTestHero(createSim(1), 'Sniper', 1, 500, 500);
  addAbility(hero, 'sven_warcry');
  giveBook(hero, 'retrain');
  const bar = abilityBarSlots(canvas, hero).flatMap((slot) => [slot, slot.plus]);
  const neutral = neutralSlot(canvas);
  const books = bookButtons(canvas, hero);
  assert(books.length === 1, 'the book shows');
  for (const box of [neutral].concat(books)) {
    assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= canvas.width && box.y + box.height <= canvas.height, 'on screen');
    assert(!bar.some((other) => overlap(box, other)), 'clear of the ability bar');
    assert(!inventorySlots(canvas).some((slot) => overlap(box, slot)), 'clear of the inventory');
    assert(!overlap(box, heroPanelRect(canvas)), 'clear of the hero panel');
  }
  assert(!books.some((book) => overlap(book, neutral)), 'clear of each other');
});

test('all 20 neutral items can be taken, used and fought with', () => {
  for (const name of ['Sven', 'Sniper']) {
    for (const key of Object.keys(NEUTRAL_DEFS)) {
      try {
        const game = createGame(heroByName(name), 84);
        const hero = game.hero;
        setHeroLevel(hero, 15);
        hero.mana = hero.stats.maxMana;
        giveNeutral(game, key);
        addTestCreep(game.sim, hero.x + 150, hero.y, { maxHp: 3000 });
        addTestCreep(game.sim, hero.x - 150, hero.y, { maxHp: 3000 });
        if (NEUTRAL_DEFS[key].active) assert(useItem(game.sim, hero, NEUTRAL_SLOT) === null, 'could not use');
        hero.acquireRange = HERO_ACQUIRE_RANGE;
        runFor(game.sim, 8);
        assert(Number.isFinite(hero.hp) && Number.isFinite(hero.stats.damageMin) && Number.isFinite(hero.x), 'a broken number');
      } catch (error) {
        throw new Error(`${key} on ${name}: ${error.message}`);
      }
    }
  }
});

// ---- Aghanim (user's decision of 2026-11-17) ----

// A hero of the batch with the abilities it brings, all at level 1, enough mana, and an enemy in front.
function aghanimHero(name) {
  const sim = createSim(9);
  const hero = addTestHero(sim, name, 25, 1000, 600);
  for (const ability of hero.abilities) teach(hero, ability.key, 1);
  fillMana(hero);
  return { sim, hero };
}

function castAt(sim, hero, key, target) {
  const index = hero.abilities.findIndex((ability) => ability.key === key);
  assert(orderCast(hero, index, target) === null, `could not cast ${key}`);
  runUntil(sim, 3, () => hero.abilities[index].cooldown > 0, `${key} cast`);
}

test('Aghanim: the scepter costs 4.200 in one go and gives its stats; the shard costs 1.400, once, and takes no slot', () => {
  const game = createGame(heroByName('Sven'), 91);
  game.hero.gold = 10000;
  const stats = Object.assign({}, game.hero.stats);
  assert(purchasePlan(game.hero, SCEPTER).cost === 4200, `scepter ${purchasePlan(game.hero, SCEPTER).cost}`);
  assert(buyFromShop(game, SCEPTER) === null, 'scepter bought');
  assert(game.hero.items.length === 1 && hasScepter(game.hero), 'it takes a slot');
  assertNear(game.hero.stats.str, stats.str + 10, 1e-9, 'strength');
  assertNear(game.hero.stats.maxMana, stats.maxMana + 175 + 10 * 12, 1e-6, 'mana: 175 plus 10 intelligence');
  assert(buyShard(game) === null && hasShard(game.hero), 'shard bought');
  assert(game.hero.gold === 10000 - 4200 - 1400, `gold ${game.hero.gold}`);
  assert(game.hero.items.length === 1, 'the shard takes no slot');
  assert(buyShard(game) === 'owned', 'only once');
});

test('Aghanim: Storm Hammer hits 180 harder with the scepter', () => {
  const hit = (scepter) => {
    const { sim, hero } = aghanimHero('Sven');
    if (scepter) {
      hero.gold = 1e5;
      buyItem(hero, SCEPTER);
    }
    // The scepter's own intelligence would blur the comparison.
    hero.baseStats.spellAmp = -hero.stats.spellAmp;
    recomputeStats(hero);
    const dummy = addDummy(sim, 1200, 600, { magicResist: 0 });
    castAt(sim, hero, 'sven_storm_bolt', dummy);
    runUntil(sim, 3, () => dummy.hp < dummy.stats.maxHp, 'the bolt');
    return dummy.stats.maxHp - dummy.hp;
  };
  assertNear(hit(true) - hit(false), 180, 1, 'scepter bonus damage');
});

test('Aghanim: the scepter gives Unrefined Fireblast to whoever has Fireblast; it costs 35% of the mana and books cannot swap it', () => {
  const { sim, hero } = aghanimHero('Ogre Magi');
  hero.gold = 1e5;
  const count = hero.abilities.length;
  buyItem(hero, SCEPTER);
  const index = hero.abilities.findIndex((ability) => ability.key === 'ogre_magi_unrefined_fireblast');
  assert(index === count && hero.abilities[index].level === 1, 'added at the end, learned');
  assert(abilityHotkeys(hero.abilities)[index], 'it has a key');
  const dummy = addDummy(sim, 1200, 600, { magicResist: 0 });
  hero.mana = 1000;
  castAt(sim, hero, 'ogre_magi_unrefined_fireblast', dummy);
  assertNear(1000 - hero.mana, 350, 5, '35% of the mana');
  const expected = 150 + 1.5 * hero.stats.str;
  assert(dummy.stats.maxHp - dummy.hp >= expected * 0.99, `damage ${dummy.stats.maxHp - dummy.hp}, expected ${expected}`);
  assert(findMod(dummy, 'ogre_magi_unrefined_fireblast:stun'), 'it stuns');
  sellItem(hero, 0);
  assert(!hero.abilities.some((ability) => ability.key === 'ogre_magi_unrefined_fireblast'), 'gone with the scepter');

  const game = bookGame(['ogre_magi_fireblast', 'sven_storm_bolt'], [1, 1], 5);
  game.hero.gold = 1e5;
  buyFromShop(game, SCEPTER);
  giveBook(game.hero, 'retrain');
  assert(useBook(game, 'retrain', 2) === 'granted', 'a book cannot take it');
});

test('Aghanim: a pending Unrefined Fireblast is dropped when the scepter is sold', () => {
  const { sim, hero } = aghanimHero('Ogre Magi');
  hero.gold = 1e5;
  buyItem(hero, SCEPTER);
  const dummy = addDummy(sim, 1200, 600);
  const index = hero.abilities.findIndex((ability) => ability.key === 'ogre_magi_unrefined_fireblast');
  assert(orderCast(hero, index, dummy) === null, 'ordered');
  sellItem(hero, 0);
  stepSim(sim, TEST_STEP);
  assert(hero.order.type === 'idle' && dummy.hp === dummy.stats.maxHp, 'nothing fires');
});

test('Aghanim: with the shard Battle Hunger stacks and Arcane Bolt fires three', () => {
  const axe = aghanimHero('Axe');
  axe.hero.shard = true;
  const target = addDummy(axe.sim, 1200, 600);
  castAt(axe.sim, axe.hero, 'axe_battle_hunger', target);
  axe.hero.abilities.find((ability) => ability.key === 'axe_battle_hunger').cooldown = 0;
  castAt(axe.sim, axe.hero, 'axe_battle_hunger', target);
  assert(target.mods.filter((mod) => mod.id.startsWith('axe_battle_hunger:hunger')).length === 2, 'two at once');

  const sky = aghanimHero('Skywrath Mage');
  sky.hero.shard = true;
  const first = addDummy(sky.sim, 1300, 600);
  addDummy(sky.sim, 1400, 650);
  addDummy(sky.sim, 1400, 550);
  const index = sky.hero.abilities.findIndex((ability) => ability.key === 'skywrath_mage_arcane_bolt');
  orderCast(sky.hero, index, first);
  runUntil(sky.sim, 3, () => sky.sim.projectiles.length > 0, 'the bolts');
  assert(sky.sim.projectiles.length === 3, `${sky.sim.projectiles.length} bolts`);
});

// Casts one ability with or without its upgrade next to three enemies in a row, and says how everyone ended.
function upgraded(name, key, upgrade, seconds = 3) {
  const run = (on) => {
    const { sim, hero } = aghanimHero(name);
    hero.shard = on && upgrade === 'shard';
    if (on && upgrade === 'scepter') {
      hero.gold = 10000;
      assert(buyItem(hero, SCEPTER) === null, 'scepter bought');
    }
    const row = [addDummy(sim, hero.x + 150, hero.y, { moveSpeed: 300 }), addDummy(sim, hero.x + 290, hero.y), addDummy(sim, hero.x + 420, hero.y)];
    for (const unit of row) {
      unit.maxHp = unit.stats.maxHp = 1e6;
      unit.hp = 1e6;
    }
    hero.hp = hero.stats.maxHp / 3;
    const seen = { slow: Infinity, speed: 0, stunned: false, lifesteal: 0, healed: 0, casts: 0 };
    const before = hero.hp;
    castAt(sim, hero, key, ABILITY_DEFS[key].cast === 'none' || ABILITY_DEFS[key].cast === 'ally' ? null : row[key === 'lina_laguna_blade' ? 2 : 0]);
    for (let t = 0; t < seconds; t += 1 / 60) {
      stepSim(sim, 1 / 60);
      seen.slow = Math.min(seen.slow, row[0].stats.moveSpeed);
      seen.speed = Math.max(seen.speed, hero.stats.moveSpeed);
      seen.stunned = seen.stunned || Boolean(row[0].flags.stunned);
      seen.lifesteal = Math.max(seen.lifesteal, hero.stats.lifesteal);
    }
    return Object.assign(seen, { lost: row.map((unit) => 1e6 - unit.hp), healed: hero.hp - before, near: row.filter((unit) => distance(unit, hero) < 190).length });
  };
  return { off: run(false), on: run(true) };
}

test('zones and effects: none loses its last blow to the rounding of the steps', () => {
  for (const interval of [0.1, 0.2, 0.25, 0.3, 0.5, 1]) {
    for (const times of [1, 2, 3, 5, 10]) {
      const sim = createSim(1);
      let blows = 0;
      addZone(sim, { x: 0, y: 0, radius: 10, duration: interval * times, interval, run: () => blows++ });
      for (let i = 0; i < 60 * 12; i++) stepSim(sim, 1 / 60);
      assert(blows === times, `${times} blows every ${interval}: ${blows}`);
      const unit = addDummy(sim, 500, 500);
      let ticks = 0;
      addMod(sim, unit, { id: 'test:poison', sourceId: unit.id, duration: interval * times, tick: { interval, run: () => ticks++ } });
      for (let i = 0; i < 60 * 12; i++) stepSim(sim, 1 / 60);
      assert(ticks === times, `${times} ticks every ${interval}: ${ticks}`);
    }
  }
});

test('the computer: whoever starts undecided takes a side with its second ability', () => {
  const game = createGame(heroByName('Sven'), 4);
  game.hero.abilities = [];
  addAbility(game.hero, 'sniper_headshot');
  addAbility(game.hero, 'phantom_assassin_coup_de_grace');
  assert(leaningOf(game.hero) === 'fighter', 'blows');
  game.hero.abilities = [];
  addAbility(game.hero, 'lina_dragon_slave');
  addAbility(game.hero, 'crystal_maiden_freezing_field');
  assert(leaningOf(game.hero) === 'mage', 'spells');
});

test('Aghanim: every upgrade of the second batch does what its text says', () => {
  const hurt = (result) => result.lost.filter((lost) => lost > 0).length;
  const hook = upgraded('Pudge', 'pudge_meat_hook', 'shard');
  assert(hurt(hook.off) === 1 && hurt(hook.on) === 3 && hook.on.near > hook.off.near, 'the hook brings them all');
  const meal = upgraded('Pudge', 'pudge_dismember', 'scepter');
  assert(meal.on.healed > meal.off.healed * 1.5, `heals more: ${meal.off.healed} and ${meal.on.healed}`);
  const gush = upgraded('Tidehunter', 'tidehunter_gush', 'scepter');
  assert(hurt(gush.off) === 1 && hurt(gush.on) === 3, 'it splashes');
  const smash = upgraded('Tidehunter', 'tidehunter_anchor_smash', 'shard', 1);
  assert(smash.on.slow < smash.off.slow, 'it slows');
  const fury = upgraded('Juggernaut', 'juggernaut_blade_fury', 'shard', 1);
  assertNear(fury.on.speed, fury.off.speed * 1.25, 2, 'spins faster');
  const omni = upgraded('Juggernaut', 'juggernaut_omni_slash', 'scepter', 8);
  const total = (result) => result.lost.reduce((sum, lost) => sum + lost, 0);
  assert(total(omni.on) > total(omni.off), 'more slashes');
  const shock = upgraded('Ursa', 'ursa_earthshock', 'shard', 1.5);
  assert(!shock.off.stunned && shock.on.stunned, 'it stuns');
  const rage = upgraded('Ursa', 'ursa_enrage', 'scepter', 1);
  assertNear(rage.on.lifesteal - rage.off.lifesteal, RAGE_SCEPTER_LIFESTEAL, 0.01, 'it heals with each blow');
  const strike = upgraded('Lina', 'lina_light_strike_array', 'shard');
  assert(strike.on.lost[0] > strike.off.lost[0] + 40, 'it falls twice');
  const laguna = upgraded('Lina', 'lina_laguna_blade', 'scepter', 1);
  assert(laguna.off.lost[1] === 0 && laguna.on.lost.every((lost) => lost > 0), 'it goes through');
  const shield = upgraded('Lich', 'lich_frost_shield', 'shard');
  assert(shield.on.healed > shield.off.healed + 10, 'the pulses heal');
  const frost = upgraded('Lich', 'lich_chain_frost', 'scepter', 12);
  assert(total(frost.on) > total(frost.off) + 200, `more bounces: ${total(frost.off)} and ${total(frost.on)}`);
});

test('Aghanim: with the scepter Mystic Flare falls twice, the second on another enemy close by', () => {
  const { sim, hero } = aghanimHero('Skywrath Mage');
  hero.gold = 1e5;
  buyItem(hero, SCEPTER);
  const first = addDummy(sim, 1300, 600);
  addDummy(sim, 1600, 600);
  castAt(sim, hero, 'skywrath_mage_mystic_flare', { x: first.x, y: first.y });
  assert(sim.zones.length === 2, `${sim.zones.length} flares`);
});

test('stun guard: a hero cannot be stunned again for 1 second after a stun ends', () => {
  const sim = createSim(1);
  const hero = addTestHero(sim, 'Sven', 1, 500, 500);
  const stunBy = (sourceId, duration) => addMod(sim, hero, { id: 'test:stun', sourceId, duration, flags: ['stunned'] });
  assert(stunBy(90, 0.5), 'the first stun lands');
  runUntil(sim, 1, () => !hero.flags.stunned, 'the end of the stun');
  assert(stunBy(91, 0.5) === null && !hero.flags.stunned, 'another source bounces off right away');
  assert(addMod(sim, hero, { id: 'test:slow', sourceId: 91, duration: 0.2, stats: { moveSpeedPct: -20 } }), 'other statuses still land');
  runFor(sim, 0.9);
  assert(stunBy(91, 0.5) === null, 'still guarded at 0.9 s');
  runFor(sim, 0.15);
  assert(stunBy(91, 0.5) && hero.flags.stunned, 'after 1 s it can be stunned');
});

test('stun guard: a stun cut short guards too, and creeps have no guard', () => {
  const sim = createSim(1);
  const hero = addTestHero(sim, 'Sven', 1, 500, 500);
  const creep = addDummy(sim, 900, 500);
  for (const unit of [hero, creep]) {
    addMod(sim, unit, { id: 'test:stun', sourceId: 90, duration: 5, flags: ['stunned'] });
    removeMod(unit, 'test:stun');
  }
  const again = { id: 'test:stun', sourceId: 91, duration: 1, flags: ['stunned'] };
  assert(addMod(sim, hero, again) === null, 'the hero is guarded');
  assert(addMod(sim, creep, again), 'the creep is not');
});

test('speed x2: the whole match runs twice as fast and nothing else changes', () => {
  const play = (speed, seconds) => {
    const match = createMatch(null, 7);
    const clock = createClock();
    if (speed === 2) nextSpeed(clock);
    assert(clock.speed === speed, `speed ${clock.speed}`);
    for (let i = 0; i < seconds * 32; i++) advanceMatch(match, clock, 1 / 32);
    return match;
  };
  const slow = play(1, 40);
  const fast = play(2, 20);
  assert(slow.round > 0 && slow.round === fast.round, 'same round');
  assertNear(fast.players[0].game.sim.time, slow.players[0].game.sim.time, 0.02, 'same game time in half the real time');
  assert(slow.players.every((player, i) => player.game.hero.gold === fast.players[i].game.hero.gold), 'same gold for everyone');
  const clock = createClock();
  nextSpeed(clock);
  nextSpeed(clock);
  assert(clock.speed === 1, 'a second click goes back to normal');
});

test('mage items: Bloodstone heals from spells and weakens whoever is close; pure damage does not heal', () => {
  const sim = createSim(3);
  const zeus = richHero(sim, 'Zeus', 500, 500);
  const near = addDummy(sim, 900, 500);
  const far = addDummy(sim, 1900, 500);
  const c = { sim, caster: zeus, ability: { key: 'test' } };
  const raw = 100 * (1 - near.stats.magicResist / 100);
  const amp = () => 1 + zeus.stats.spellAmp / 100;
  zeus.hp = 100;
  spellDamage(c, near, 100);
  assert(zeus.hp === 100, 'no healing without the item');
  buyItem(zeus, 'bloodstone');
  zeus.hp = 100;
  const dealt = spellDamage(c, near, 100);
  assertNear(dealt, raw * amp() * 1.1, 1e-6, '10% more close by');
  assertNear(zeus.hp, 100 + dealt * 0.2, 1e-6, '20% of it comes back');
  assertNear(spellDamage(c, far, 100), raw * amp(), 1e-6, 'nothing extra beyond 1200');
  zeus.hp = 100;
  spellDamage(c, near, 100, 'pure');
  assert(zeus.hp === 100, 'pure damage does not heal');
  assert(useItem(sim, zeus, 0) === null, 'Bloodpact');
  assertNear(zeus.stats.spellLifesteal, 60, 1e-9, 'lifesteal while active');
});

test('mage items: Octarine Core shortens cooldowns (once) and Kaya and Sange makes spells cheaper', () => {
  const sim = createSim(3);
  const zeus = richHero(sim, 'Zeus', 500, 500);
  const index = teach(zeus, 'zuus_lightning_bolt');
  const ability = zeus.abilities[index];
  const cost = abilityManaCost(ability, zeus);
  buyItem(zeus, 'kaya_and_sange');
  assertNear(abilityManaCost(ability, zeus), cost * 0.75, 1e-9, '25% cheaper');
  buyItem(zeus, 'octarine_core');
  buyItem(zeus, 'octarine_core');
  zeus.mana = zeus.stats.maxMana;
  castAt(sim, zeus, 'zuus_lightning_bolt', addDummy(sim, 700, 500));
  assertNear(ability.cooldown, abilityCooldown(ability) * 0.75, 0.001, '25% shorter, not 50%');
});

test('fighting up close takes less damage than fighting from afar (our rule)', () => {
  const taken = (name) => {
    const hero = addTestHero(createSim(9), name, 5, 500, 500);
    return dealtTo(hero);
  };
  const dealtTo = (hero) => {
    const sim = createSim(9);
    const before = hero.hp;
    applyDamage(sim, hero, hero, 100, 'pure');
    return before - hero.hp;
  };
  assertNear(taken('Sniper'), 100, 1e-9, 'ranged: all of it');
  assertNear(taken('Axe'), 100 - MELEE_TOUGHNESS, 1e-9, 'melee: less');
});

test('intelligence makes spells stronger, for every hero (our rule)', () => {
  const zeus = heroStats(heroByName('Zeus'), 20);
  assertNear(zeus.spellAmp, zeus.int * SPELL_AMP_PER_INT, 1e-9, 'from the hero');
  const sven = heroStats(heroByName('Sven'), 20);
  assert(sven.spellAmp > 0 && sven.spellAmp < zeus.spellAmp, 'less for a fighter');
});

test('every hero, ability and item on sale has our own name and text', () => {
  for (const { data, abilities } of batchHeroes()) {
    assert(data.title && data.title !== data.localized_name, data.localized_name);
    for (const ability of abilities) assert(DB.names.abilities[ability.key] && ability.desc, ability.key);
  }
  for (const key of DB.batch.items.concat(SCEPTER, SHARD, Object.keys(NEUTRAL_DEFS))) assert(DB.names.items[key] === DB.items[key].dname, key);
});

test("AI: Thundergod's Wrath waits for a duel, because it does nothing to creeps", () => {
  const game = createGame(heroByName('Zeus'), 5);
  addAbility(game.hero, 'zuus_thundergods_wrath');
  const ability = game.hero.abilities.find((entry) => entry.key === 'zuus_thundergods_wrath');
  ability.level = 1;
  for (let i = 0; i < 4; i++) addDummy(game.sim, 700 + i * 60, 500);
  assert(castDecision(game, ability) === null, 'not on a wave');
  addTestHero(game.sim, 'Sven', 1, 900, 700, CREEP_TEAM);
  assert(castDecision(game, ability), 'on a rival hero');
});

test('AI: a ranged mage steps away from a melee enemy while its spells recharge; a fighter stays', () => {
  const play = (style) => {
    const game = createGame(heroByName('Zeus'), 5);
    const hero = game.hero;
    const creep = addDummy(game.sim, hero.x + 120, hero.y, { attackRange: 100 });
    const brain = Object.assign(createBrain(makeRng(1), hero.data), { style });
    const start = distance(hero, creep);
    for (let t = 0; t < 1.5; t += TEST_STEP) {
      if (Math.round(t / TEST_STEP) % 12 === 0) aiFight(game, brain);
      stepSim(game.sim, TEST_STEP);
    }
    return distance(hero, creep) - start;
  };
  assert(play('mage') > 200, 'the mage backed off');
  assertNear(play('fighter'), 0, 5, 'the fighter held its ground');
});

// ---- The Expedition (js/run.js) ----

// An expedition waiting with the shop open, on this path.
function runOnPath(path, round) {
  const game = createRun(heroByName('Sven'), 5);
  game.picks = DRAFT_ROUNDS.length;
  game.round = round || 0;
  game.run.path = path;
  return game;
}

function winRunRound(game) {
  assert(startRunRound(game), 'the round starts');
  for (const unit of game.sim.units) if (unit.kind === 'creep') unit.dead = true;
  stepRun(game, TEST_STEP);
}

test('Expedition: first the abilities, then a path, then the shop without a clock, until you say go', () => {
  const game = createRun(heroByName('Sven'), 3);
  assert(!startRunRound(game), 'not before choosing');
  while (!game.run.options) {
    stepRun(game, TEST_STEP);
    if (game.draft) skipDraft(game);
  }
  assert(game.picks === 2 && game.run.options.length === RUN.options && new Set(game.run.options).size === RUN.options, 'three different paths');
  assert(!shopOpen(game) && !pickPath(game, 'nothing'), 'the shop waits, only the offered ones');
  assert(pickPath(game, game.run.options[0]) && shopOpen(game), 'then it opens');
  for (let t = 0; t < 40; t += TEST_STEP) stepRun(game, TEST_STEP);
  assert(game.phase === 'prep' && game.round === 0, 'no hurry');
  assert(startRunRound(game) && game.round === 1 && creepsAlive(game) > 0, 'and it fights');
});

test('Expedition: wounds stay between rounds, a calm path heals more and the boss heals everything', () => {
  const after = (path, round) => {
    const game = runOnPath(path, round);
    game.hero.hp = 10;
    winRunRound(game);
    return game.hero.hp / game.hero.stats.maxHp;
  };
  assertNear(after('horde'), RUN.heal, 0.05, 'a quarter');
  assertNear(after('calm'), RUN_PATHS.calm.heal, 0.05, 'more');
  assertNear(after(null, ROSHAN_EVERY - 1), 1, 1e-9, 'all of it');
});

test('Expedition: every path brings its risk and its prize', () => {
  const count = (game) => runWave(game, 7).reduce((sum, entry) => sum + entry.count, 0);
  assert(count(runOnPath('horde')) > count(runOnPath('calm')), 'the horde is bigger');
  assert(runWave(runOnPath('heavy'), 7).some((entry) => creepType(entry.key).heavy), 'heavy ones');
  assert(runWave(runOnPath('heavy'), 1).some((entry) => creepType(entry.key).heavy), 'from the first round');
  const played = (path) => {
    const game = runOnPath(path, 6);
    const before = game.hero.level;
    winRunRound(game);
    return { game, income: game.income.rounds, levels: game.hero.level - before };
  };
  const calm = played('calm');
  assertNear(played('horde').income, calm.income * 2, 1, 'double gold');
  assert(played('training').income === 0 && played('training').levels === calm.levels + 1, 'a level instead of gold');
  assert(played('heavy').game.hero.books.retrain === 1, 'a book');
  assert(played('fury').game.neutralOffer.tier === 2, 'an item of the stage');
  const fury = runOnPath('fury', 6);
  startRunRound(fury);
  assert(fury.sim.units.filter((unit) => unit.kind === 'creep').every((unit) => findMod(unit, 'enrage')), 'angry from the start');
});

test('Expedition: beating the last boss wins it, and falling without lives ends it', () => {
  const game = runOnPath(null, RUN.rounds - 1);
  winRunRound(game);
  assert(game.run.won && endingText(game).title === '¡Lo lograste!', 'won');
  assert(!startRunRound(game), 'nothing after the end');
  const other = runOnPath('calm');
  startRunRound(other);
  for (let life = RUN.lives; life >= 0; life--) {
    assert(other.phase === 'fight', `still in with ${life}`);
    other.hero.dead = true;
    stepRun(other, TEST_STEP);
  }
  assert(other.phase === 'lost', 'lost');
});

test('Expedition: a fight that drags on gets worse and worse', () => {
  const game = runOnPath('calm');
  startRunRound(game);
  game.hero.baseStats.maxHp = 1e7;
  recomputeStats(game.hero);
  game.hero.hp = 1e7;
  game.hero.baseStats.damageMin = 0;
  game.hero.baseStats.damageMax = 0;
  const creep = game.sim.units.find((unit) => unit.kind === 'creep');
  creep.baseStats.maxHp = 1e7;
  recomputeStats(creep);
  creep.hp = 1e7;
  const damageAt = (time) => {
    while (game.roundTime < time) stepRun(game, TEST_STEP);
    return creep.stats.damageMin;
  };
  const first = damageAt(ENRAGE.after + 1);
  const second = damageAt(ENRAGE.after + RUN.frenzy.every + 1);
  assert(second > first && damageAt(ENRAGE.after + 3 * RUN.frenzy.every + 1) > second, 'stronger each time');
});

test('relics: after each boss you keep one of three, they pile up, and none comes twice', () => {
  const game = createRun(heroByName('Sven'), 77);
  const rng = makeRng(3);
  for (let n = 1; n <= 4; n++) {
    offerRelics(game);
    assert(game.run.relicOffer.length === RELIC_OPTIONS && !game.run.relicOffer.some((key) => hasRelic(game.hero, key)), 'three new ones');
    assert(!canStartRunRound(game) && !shopOpen(game), 'first you choose');
    assert(!pickRelic(game, 'nothing'), 'only what is on offer');
    assert(pickRelic(game, pickFrom(rng, game.run.relicOffer)) && game.hero.relics.length === n && !game.run.relicOffer, 'kept');
  }
});

test('relics: each one does what it says', () => {
  const own = (key) => {
    const game = runOnPath('calm');
    const before = { stats: game.hero.stats, lives: game.hero.aegis };
    game.run.relicOffer = [key];
    pickRelic(game, key);
    return { game, hero: game.hero, before };
  };
  const ox = own('ox');
  assertNear(ox.hero.stats.maxHp, ox.before.stats.maxHp + ox.hero.baseStats.maxHp * 0.25, 1, 'more health');
  assert(own('jaguar').hero.stats.lifesteal === 15 && own('prayer').hero.stats.cooldownPct === 0 && own('hourglass').hero.stats.cooldownPct === 20, 'plain numbers');
  const coin = own('coin');
  assert(coin.hero.aegis === coin.before.lives + 1, 'a life');
  const plain = runOnPath('calm');
  assertNear(own('horseshoe').game.payRound(plain), plain.payRound(plain), 1e-9, 'the prize looks at the hero that is paid');
  const lucky = own('horseshoe').game;
  assertNear(lucky.payRound(lucky), plain.payRound(plain) * 1.4, 1e-6, 'more gold');
  const drum = own('drum');
  startRunRound(drum.game);
  assert(findMod(drum.hero, 'drum:beat'), 'the drum beats at the start');
  const candle = own('candle');
  startRunRound(candle.game);
  runHooks(candle.game.sim, candle.hero, 'onStep', 0.1);
  assert(!findMod(candle.hero, 'candle:light'), 'not with full health');
  candle.hero.hp = 10;
  runHooks(candle.game.sim, candle.hero, 'onStep', 0.1);
  assert(candle.hero.stats.damageTakenPct <= -35, 'the candle burns when you are low');
  const { game, hero } = own('powder');
  const creeps = [addDummy(game.sim, 800, 500), addDummy(game.sim, 900, 500), addDummy(game.sim, 1000, 500)];
  creeps[1].hp = 1;
  creeps[2].hp = 100;
  applyDamage(game.sim, hero, creeps[0], 1e9, 'pure');
  assert(creeps[1].dead && creeps[2].dead, 'the first one takes the others');
  for (const [key, relic] of Object.entries(RELICS)) {
    assert(relic.name && relic.text && iconOf(`relic_${key}`), key);
    assert(relic.stats || relic.heal || relic.gold || relic.lives || relic.onStep || relic.onKill || relic.onFight, `${key} does nothing`);
  }
});

test('save: an Expedition comes back the same', () => {
  for (const [name, seed] of [['Sven', 21], ['Lina', 22], ['Tiny', 23]]) {
    const game = createRun(heroByName(name), seed, 2);
    const brain = createBrain(game.sim.rng, heroByName(name));
    const rng = makeRng(seed);
    const play = (current, rounds) => {
      const end = current.round + rounds;
      while (current.round < end && current.phase !== 'lost') {
        aiStep(current, brain, MATCH_STEP);
        if (current.run.encounter) takeChoice(current, encounterProblem(current, 0) ? 1 : 0);
        if (current.run.relicOffer) pickRelic(current, current.run.relicOffer[0]);
        if (current.run.options) pickPath(current, pickFrom(rng, current.run.options));
        if (current.phase === 'prep' && brain.shoppedRound === current.round) startRunRound(current);
        stepRun(current, MATCH_STEP);
        current.sim.events.length = 0;
      }
    };
    play(game, 8);
    while (game.phase === 'fight') {
      aiStep(game, brain, MATCH_STEP);
      stepRun(game, MATCH_STEP);
    }
    if (game.phase === 'lost') continue;
    const saved = JSON.parse(JSON.stringify(saveRun(game)));
    const back = loadRun(saved);
    assert(back, `${name} could not be read`);
    assert(JSON.stringify(saveRun(back)) === JSON.stringify(saved), `${name}: saving it again gives something else`);
    for (const key of Object.keys(game.hero.stats)) {
      if (typeof game.hero.stats[key] === 'number') assertNear(back.hero.stats[key], game.hero.stats[key], 1e-6, `${name} ${key}`);
    }
    assert(growthNow(back) === growthNow(game), 'the same danger');
  }
});

test('save: nothing in the middle of a fight, and what cannot be read is dropped', () => {
  const game = runOnPath('calm');
  const saved = saveRun(game);
  assert(saved && loadRun(saved), 'between rounds');
  startRunRound(game);
  assert(saveRun(game) === null, 'not in a fight');
  assert(loadRun(null) === null && loadRun({}) === null && loadRun(Object.assign({}, saved, { format: 0 })) === null, 'nonsense');
  saved.hero.abilities = [{ key: 'nobody_knows', level: 1 }];
  assert(loadRun(saved) === null, 'an ability that is gone');
});

test('summary: what each thing did adds up to the health the enemies lost', () => {
  const { sim, hero, index } = caster('Lina', 'lina_dragon_slave', 1);
  const enemy = addDummy(sim, 700, 500);
  orderCast(hero, index, { x: 700, y: 500 });
  runFor(sim, 2);
  orderAttack(hero, enemy);
  runFor(sim, 5);
  const { damage, kills } = hero.tally;
  assert(damage.lina_dragon_slave > 0 && damage.attack > 0 && kills === 0, JSON.stringify(damage));
  assertNear(Object.values(damage).reduce((sum, value) => sum + value, 0), 5000 - enemy.hp, 0.01, 'the sum');
  const lines = damageLines(hero);
  assertNear(lines.reduce((sum, line) => sum + line.share, 0), 1, 1e-9, 'the shares');
  applyDamage(sim, hero, enemy, 1e9, 'pure', 'attack');
  assert(hero.tally.kills === 1 && hero.tally.damage.attack <= 5000, 'only the health that was left counts');
});

test('pause: its buttons do not touch, nor does the one that brings the saved Expedition back', () => {
  const canvas = { width: 1280, height: 804 };
  const { resume, leave } = pauseButtons(canvas);
  assert(leave.y > resume.y + resume.height, 'apart');
  const button = resumeButton(canvas);
  assert(modeCards(canvas).every((card) => button.y > card.y + card.height) && button.y + button.height < 530, 'between the cards and the record');
});

// An expedition in front of this encounter.
function facing(key) {
  const game = runOnPath('calm');
  game.run.encounter = key;
  game.hero.gold = 5000;
  game.round = 9;
  return game;
}

test('encounters: one halfway to each boss, never twice the same, and the road waits for your answer', () => {
  const game = runOnPath('calm');
  const seen = [];
  for (let round = 1; round <= RUN.rounds; round++) {
    if (!isEncounterRound(round)) continue;
    assert(!isRoshanRound(round), 'never with a boss');
    openEncounter(game);
    seen.push(game.run.encounter);
    assert(!shopOpen(game) && !canStartRunRound(game), 'first you answer');
    game.run.encounter = null;
  }
  assert(seen.length === 5 && new Set(seen).size === 5, seen.join());
});

test('encounters: every choice does something, none kills you, and what you cannot pay stays closed', () => {
  for (const [key, encounter] of Object.entries(ENCOUNTERS)) {
    assert(encounter.name && encounter.story && iconOf(`encounter_${key}`), key);
    encounter.choices.forEach((choice, index) => {
      const game = facing(key);
      game.hero.hp = game.hero.stats.maxHp * 0.5;
      const before = JSON.stringify(saveRun(game));
      const text = takeChoice(game, index);
      assert(text && choice.text(game).length > 10, `${key} ${index}`);
      assert(game.run.encounter === null && JSON.stringify(saveRun(game)) !== before && game.hero.hp > 0 && game.hero.gold >= 0, `${key} ${index}`);
      const poor = facing(key);
      poor.hero.gold = 0;
      poor.hero.aegis = 0;
      poor.hero.hp = 1;
      if (encounterProblem(poor, index)) assert(takeChoice(poor, index) === null && poor.run.encounter === key, 'closed');
      else {
        takeChoice(poor, index);
        assert(poor.hero.hp >= 1 && poor.hero.gold >= 0, `${key} ${index} leaves you alive`);
      }
    });
    const broke = facing(key);
    broke.hero.gold = 0;
    broke.hero.aegis = 0;
    assert(encounter.choices.some((choice, i) => !encounterProblem(broke, i)), `${key}: there is always a way out`);
  }
});

test('encounters: a curse makes the next wave come enraged, once', () => {
  const game = facing('cart');
  takeChoice(game, 1);
  game.run.path = 'calm';
  assert(startRunRound(game), 'the round starts');
  assert(game.sim.units.some((unit) => unit.kind === 'creep' && findMod(unit, 'enrage')), 'enraged');
  assert(!game.run.curse, 'only once');
});

test('feats: each hero keeps the highest danger it won at', () => {
  const game = createRun(heroByName('Sven'), 5, 1);
  const { name } = game.hero.data;
  assert(!(name in withFeat(null, game)), 'not before winning');
  game.run.won = true;
  assert(withFeat({}, game)[name] === 1 && withFeat({ [name]: 3 }, game)[name] === 3 && withFeat({ [name]: 0, other: 2 }, game)[name] === 1, 'the best one');
  assert(withFeat({ other: 2 }, game).other === 2 && iconOf('feat'), 'the others stay');
});

test('danger: each level makes the climb steeper, and its buttons do not cover anything', () => {
  let last = 0;
  for (let danger = 0; danger <= RUN.dangers; danger++) {
    const game = createRun(heroByName('Sven'), 5, danger);
    game.round = 20;
    assert(growthNow(game) > last, `danger ${danger}`);
    last = growthNow(game);
  }
  const canvas = { width: 1280, height: 804 };
  const { less, more, y } = dangerControls(canvas);
  const reroll = rerollButton(canvas);
  assert(less.y > reroll.y + 80 && y + 40 < 675 && more.x > less.x + 200, 'between the texts');
});

test('Expedition: the computer can play one by itself', () => {
  const game = playRunAlone(heroByName('Sniper'), 11, 4);
  assert(game.round >= 1 && game.hero.abilities.length >= 2, `round ${game.round}`);
});

test('Expedition: its cards and its button fit on screen, clear of the shop', () => {
  const canvas = { width: 1280, height: 804 };
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const game = runOnPath(null);
  offerPaths(game);
  const cards = pathCards(canvas, game).concat(modeCards(canvas));
  for (const card of cards) assert(card.x >= 0 && card.x + card.width <= canvas.width && card.y + card.height <= canvas.height, 'on screen');
  assert(!overlap(goButton(canvas), shopPanelRect(canvas)) && !overlap(goButton(canvas), shopButton(canvas)), 'the button stays clear');
});

// ---- Bodies and animation (js/motion.js, js/figures.js, js/stage.js) ----

function stageFor(sim) {
  const stage = createStage();
  const step = (seconds) => {
    for (let t = 0; t < seconds; t += TEST_STEP) {
      stepSim(sim, TEST_STEP);
      stepStage(stage, sim, TEST_STEP);
      feedStage(stage, sim.events);
      sim.events.length = 0;
    }
  };
  return { stage, step, actor: (unit) => stage.actors.get(unit) };
}

test('icons: every ability, item, book, path and button has one, made of shapes that exist', () => {
  const keys = draftPool().concat('ogre_magi_unrefined_fireblast', DB.batch.items, SCEPTER, SHARD, Object.keys(NEUTRAL_DEFS), BOOK_KINDS,
    Object.keys(RUN_PATHS).map((key) => `path_${key}`), SOUND.volumes.map((volume, i) => `sound_${i}`));
  for (const key of keys) assert(iconOf(key), `${key} has no icon`);
  for (const [key, icon] of Object.entries(DB.icons)) {
    assert(icon.pieces.length > 0, key);
    for (const [shape] of icon.pieces) assert(ICON_SHAPES[shape], `${key}: no shape "${shape}"`);
  }
});

test('tips: one at a time, only when it helps, and never again once followed or read', () => {
  const game = createGame(heroByName('Sven'), 3);
  const view = { shop: false, help: true, marker: null, attackMoveArmed: false, speed: 1 };
  const tips = createTips();
  const now = (dt) => {
    const finished = stepTips(tips, game, view, dt || 0.1);
    return [tips.current && tips.current.key, finished];
  };
  if (!game.draft) openDraft(game);
  assert(now()[0] === null, 'quiet while choosing');
  game.draft = null;
  game.picks = 5;
  addAbility(game.hero, 'sven_storm_bolt');
  game.hero.skillPoints = 1;
  game.hero.gold = 1000;
  assert(now()[0] === 'learn', 'first learn');
  levelUpAbility(game.hero, 0);
  const [next, finished] = now();
  assert(next === 'shop' && finished, 'then the shop, and the first one is over');
  view.shop = true;
  now();
  view.shop = false;
  startRound(game);
  assert(now()[0] === 'move', 'how to walk');
  assert(now(TIP_TIME)[1] && now()[0] === 'cast', 'read for long enough: the next one');
  const again = createTips([...tips.over]);
  stepTips(again, game, view, 0.1);
  assert(again.current.key === 'cast', 'what is over stays over in the next match');
  for (const tip of TIPS) assert(tip.text && tip.when && (tip.done || tip.time), tip.key);
});

test('sound: every blow and spell has one, and what happens in a match is heard once', () => {
  for (const look of Object.values(DB.looks.heroes).concat(Object.values(DB.looks.creeps))) assert(SOUNDS[look.style], look.style);
  for (const key of draftPool()) assert(SOUNDS[spellSound(key)] && spellSound(key) !== 'item', key);
  assert(spellSound('black_king_bar') === 'item', 'an item sounds like an item');
  const game = createGame(heroByName('Sven'), 3);
  game.picks = 5;
  const ear = createEar();
  const heard = (events = []) => listenGame(ear, game, events).map((cue) => cue.name).join(' ');
  assert(heard() === '', 'silence at the start');
  game.hero.gold = 1000;
  assert(heard() === '', 'getting gold is not a purchase');
  buyFromShop(game, 'boots');
  assert(heard() === 'coins' && heard() === '', 'a purchase, once');
  startRound(game);
  assert(heard() === 'roundStart', 'the round starts');
  const creep = game.sim.units.find((unit) => unit.kind === 'creep');
  const cues = listenGame(ear, game, [
    { type: 'attack', unitId: game.hero.id }, { type: 'attack', unitId: creep.id },
    { type: 'damage', targetId: game.hero.id, amount: 50 }, { type: 'damage', targetId: creep.id, amount: 50 },
    { type: 'death', unitId: creep.id },
  ]);
  assert(cues.map((cue) => cue.name).join(' ').startsWith('swing ') && cues[0].gain > cues[1].gain, 'yours louder than theirs');
  assert(cues.slice(2).map((cue) => cue.name).join(' ') === 'hurt hit creepDown', 'being hurt is not the same as hurting');
  game.hero.aegis--;
  assert(heard() === 'revive', 'an extra life');
  game.phase = 'lost';
  assert(heard() === 'defeat' && heard() === '', 'the end, once');
});

test('looks: every hero and creep has one, and its body is made of real numbers in every pose', () => {
  const looks = batchHeroes().map(({ data }) => DB.looks.heroes[data.name]).concat(Object.keys(DB.waves.types).map((key) => DB.looks.creeps[key]));
  const state = { stride: 1, moving: 1, time: 2, angry: true };
  for (const look of looks) {
    assert(look && ATTACK_POSES[look.style] && SHAPES[look.shape], JSON.stringify(look));
    for (const pose of Object.values(ATTACK_POSES[look.style]).concat(Object.values(CAST_POSES))) {
      for (const fall of [0, 1]) {
        const numbers = JSON.stringify(figureParts(look, pose, state, fall));
        assert(!numbers.includes('null') && !numbers.includes('undefined'), `${look.shape} ${numbers.slice(0, 200)}`);
      }
    }
  }
});

test('animation: legs move when it walks, the arm goes back and then hits, and spells raise the arms', () => {
  const sim = createSim(3);
  const hero = addTestHero(sim, 'Sven', 5, 500, 500);
  const { step, actor } = stageFor(sim);
  step(0.1);
  assert(actor(hero).moving < 0.1, 'still');
  orderMove(hero, 900, 500);
  step(0.4);
  assert(actor(hero).moving > 0.8 && actor(hero).stride > 1, 'running');
  const creep = addTestCreep(sim, hero.x + 100, 500, { maxHp: 1e6, moveSpeed: 0 });
  orderAttack(hero, creep);
  let back = Infinity;
  let front = -Infinity;
  for (let i = 0; i < 120; i++) {
    step(TEST_STEP);
    back = Math.min(back, actor(hero).pose.hr[0]);
    front = Math.max(front, actor(hero).pose.hr[0]);
  }
  assert(back < 0 && front > 0.7, `the hand went from ${back} to ${front}`);
  assert(actor(creep).hit > 0 || actor(hero).swings > 0, 'and it hit');
  hero.order = { type: 'idle' };
  creep.dead = true;
  hero.abilities = [newAbility('sven_warcry')];
  hero.abilities[0].level = 1;
  assert(orderCast(hero, 0) === null, 'casts');
  let hands = 0;
  for (let i = 0; i < 40; i++) {
    step(TEST_STEP);
    hands = Math.max(hands, Math.min(actor(hero).pose.hr[2], actor(hero).pose.hl[2]));
  }
  assert(hands > 2.4, `both arms up: ${hands}`);
});

test('animation: the dead fall for a moment and leave, and a dead hero stays on the ground', () => {
  const sim = createSim(4);
  const hero = addTestHero(sim, 'Axe', 1, 500, 500);
  const creep = addTestCreep(sim, 900, 500);
  const { step, stage, actor } = stageFor(sim);
  step(0.1);
  applyDamage(sim, hero, creep, 1e6, 'pure');
  step(0.2);
  assert(actor(creep) && actor(creep).dead > 0, 'falling');
  step(MOTION.death);
  assert(!actor(creep), 'gone');
  hero.dead = true;
  step(2);
  assert(stage.actors.has(hero) && actor(hero).dead > 1, 'the hero stays');
  hero.dead = false;
  hero.hp = 1;
  step(0.1);
  assert(actor(hero).dead === null, 'back on its feet');
});

test('animation never changes the fight: with and without a stage it ends the same', () => {
  const play = (watched) => {
    const game = createGame(heroByName('Zeus'), 21);
    const brain = createBrain(game.sim.rng, heroByName('Zeus'));
    const stage = createStage();
    for (let i = 0; i < 3000; i++) {
      aiStep(game, brain, TEST_STEP);
      stepPlaying(game);
      if (watched) {
        stepStage(stage, game.sim, TEST_STEP, game.hero);
        feedStage(stage, game.sim.events);
      }
      game.sim.events.length = 0;
    }
    return JSON.stringify([game.round, game.hero.hp, game.hero.x, game.hero.gold, game.sim.units.map((unit) => [unit.x, unit.y, unit.hp])]);
  };
  assert(play(true) === play(false), 'the same fight');
});

test('camera: still in the middle, and slides so the hero is never cut by an edge', () => {
  const middle = cameraGoal({ x: ARENA.width / 2, y: ARENA.height / 2 });
  assert(middle.x === 0 && middle.y === 0, 'still');
  const corner = cameraGoal({ x: 0, y: 0 });
  assert(corner.x === CAMERA.left && corner.y === CAMERA.top, 'slides in the corner');
  // The painted forest covers all it can show.
  const scale = worldScale({ width: 1280 });
  for (const edge of [CAMERA.left, CAMERA.right, CAMERA.top, CAMERA.bottom]) assert(edge * scale + 9 <= BORDER, `${edge} fits`);
});

test('clicking anywhere on a body picks it, and the one in front wins', () => {
  const sim = createSim(5);
  const back = addTestCreep(sim, 500, 500);
  const front = addTestCreep(sim, 500, 540);
  assert(unitUnder(sim.units, { x: 500, y: 500 - 50 }, 10) === back, 'the head');
  assert(unitUnder(sim.units, { x: 500, y: 520 }, 10) === front, 'the nearest one');
  assert(unitUnder(sim.units, { x: 700, y: 500 }, 10) === null, 'nobody');
});

async function runTests() {
  const summary = document.getElementById('summary');
  const list = document.getElementById('results');
  try {
    await loadDB();
  } catch (error) {
    summary.textContent = `❌ No se pudieron cargar los datos (${error.message})`;
    return;
  }
  let passed = 0;
  // The console runner shares the tests out among threads; the page runs them all.
  const shard = globalThis.testShard || { index: 0, count: 1 };
  const mine = tests.filter((entry, i) => i % shard.count === shard.index);
  for (const { name, fn } of mine) {
    const row = document.createElement('li');
    try {
      fn();
      passed++;
      row.textContent = `✅ ${name}`;
    } catch (error) {
      row.textContent = `❌ ${name}: ${error.message}`;
      row.className = 'fail';
    }
    list.append(row);
  }
  summary.textContent = `${passed === mine.length ? '✅' : '❌'} ${passed}/${mine.length} pruebas`;
  document.title = summary.textContent;
}

// Kept so tools/run-tests.js can wait for the run to finish.
const testRun = runTests();
