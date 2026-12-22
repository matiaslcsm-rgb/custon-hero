'use strict';

// The combat simulation: units, orders, attacks, statuses, projectiles, zones and damage.
// No DOM and no real time in here, so tests and simulated matches can run it headless.
// Distances are Dota units, time is seconds. Abilities plug in through hooks (see abilities.js).

const ARENA = { width: 2000, height: 1125 };
const HERO_RADIUS = 28;
const HERO_ACQUIRE_RANGE = 800;
const MAX_EVENTS = 500;
const MIN_MOVE_SPEED = 100;
// Decision D4: once a hero's stun ends, nothing can stun it again for this long.
const STUN_GUARD = 1;
// Stats that only statuses and items give; every unit starts without them.
const NO_EXTRAS = { evasion: 0, lifesteal: 0, spellAmp: 0, spellLifesteal: 0, spellAuraPct: 0, cooldownPct: 0, manaCostPct: 0, damageBlock: 0, healCutPct: 0, accuracy: 0, stunResist: 0 };

// mulberry32: small seeded generator so a match can be replayed exactly.
// state(): where it is, to go on from there with makeRng(state).
function makeRng(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.state = () => state;
  return next;
}

function createSim(seed) {
  return { time: 0, units: [], projectiles: [], zones: [], timers: [], events: [], rng: makeRng(seed), nextId: 1 };
}

// ---- Stats and statuses ----

// A status (modifier) is { id, sourceId, duration, stacks, stats, flags, tick, passive }.
// stats: armor, magicResist, attackSpeed, attackRange, damage, damagePct, moveSpeedPct, evasion,
//        hpRegen, manaRegen, manaRegenPct, lifesteal, spellAmp, str, agi, int, moveSpeed (flat),
//        spellLifesteal, spellAuraPct (enemies close by take more from its spells),
//        cooldownPct and manaCostPct (how much shorter and cheaper),
//        boots (flat move speed that does not stack: only the best pair counts).
// damageTakenPct, damageDealtPct (Aegis advantage).
// flags: stunned, rooted, disarmed, silenced, taunted, immune (enemies cannot put statuses on it).
const ADDED_STATS = new Set(['armor', 'magicResist', 'attackSpeed', 'attackRange', 'hpRegen', 'manaRegen', 'damageMax', 'maxHp', 'maxMana',
  'lifesteal', 'spellAmp', 'spellLifesteal', 'spellAuraPct', 'cooldownPct', 'manaCostPct', 'damageBlock', 'projectileSpeed',
  'healCutPct', 'accuracy', 'stunResist']);

// This runs very often, so it only looks at the fields each status really has.
// How much of a healing gets through (js/counters.js).
function healFactor(stats) {
  return 1 - Math.min(100, stats.healCutPct || 0) / 100;
}

// Every healing goes through here, except the slow one of each second (see recomputeStats).
function gainHealth(unit, amount) {
  if (!unit.dead) unit.hp = Math.min(unit.stats.maxHp, unit.hp + amount * healFactor(unit.stats));
}

function recomputeStats(unit) {
  const stats = Object.assign({}, unit.baseStats);
  const flags = {};
  const percent = { damagePct: 0, damageTakenPct: unit.baseStats.damageTakenPct || 0, damageDealtPct: 0, moveSpeedPct: 0, manaRegenPct: 0, moveSpeed: 0 };
  const attrs = { str: 0, agi: 0, int: 0 };
  let dodge = 1;
  let boots = 0;
  for (const mod of unit.mods) {
    const n = mod.stacks || 1;
    const s = mod.stats;
    mod.counted = s;
    for (const key in s) {
      const value = s[key];
      if (!value) continue;
      if (key === 'damage') {
        stats.damageMin += value * n;
        stats.damageMax += value * n;
      } else if (key === 'evasion') dodge *= 1 - value;
      else if (key === 'boots') boots = Math.max(boots, value);
      else if (percent[key] !== undefined) percent[key] += value * n;
      else if (attrs[key] !== undefined) attrs[key] += value * n;
      else if (ADDED_STATS.has(key)) stats[key] += value * n;
    }
    if (mod.flags) for (const flag of mod.flags) flags[flag] = mod;
  }
  if (unit.data && (attrs.str || attrs.agi || attrs.int)) {
    const bonus = attributeStats(unit.data.primary_attr, attrs.str, attrs.agi, attrs.int);
    for (const attr of Object.keys(attrs)) stats[attr] += attrs[attr];
    for (const key of ['maxHp', 'hpRegen', 'maxMana', 'manaRegen', 'magicResist', 'spellAmp', 'armor', 'attackSpeed']) stats[key] += bonus[key];
    stats.damageMin += bonus.damage;
    stats.damageMax += bonus.damage;
  }
  // Percentage damage is based on the unit's own damage, like in Dota.
  stats.damageMin += unit.baseStats.damageMin * percent.damagePct / 100;
  stats.damageMax += unit.baseStats.damageMax * percent.damagePct / 100;
  stats.manaRegen *= 1 + percent.manaRegenPct / 100;
  stats.evasion = 1 - dodge;
  stats.hpRegen *= healFactor(stats);
  stats.damageTakenPct = percent.damageTakenPct;
  stats.damageDealtPct = percent.damageDealtPct;
  if (unit.baseStats.moveSpeed > 0) {
    stats.moveSpeed = Math.max(MIN_MOVE_SPEED, (unit.baseStats.moveSpeed + percent.moveSpeed + boots) * (1 + percent.moveSpeedPct / 100));
  }
  Object.assign(stats, attackTiming(stats.baseAttackTime, stats.baseAttackPoint, stats.attackSpeed));
  unit.stats = stats;
  unit.counted = { base: unit.baseStats, mods: unit.mods, count: unit.mods.length };
  // Every way a stun can end (time, a dispel) goes through here.
  if (unit.kind === 'hero' && unit.flags && unit.flags.stunned && !flags.stunned) unit.stunGuard = STUN_GUARD;
  unit.flags = flags;
}

// Whether something changed since the last count. Statuses that vary with time put a new `stats` object in place of
// the old one; whoever edits an object in place has to call recomputeStats.
function statsChanged(unit) {
  const { counted, mods } = unit;
  if (!counted || counted.base !== unit.baseStats || counted.mods !== mods || counted.count !== mods.length) return true;
  for (const mod of mods) if (mod.stats !== mod.counted) return true;
  return false;
}

function findMod(unit, id) {
  return unit.mods.find((mod) => mod.id === id) || null;
}

// Adds a status, or refreshes it (and adds a stack) if the same source already applied it.
function addMod(sim, target, spec) {
  if (target.dead) return null;
  if (target.flags.immune && spec.sourceId !== target.id) return null;
  if (target.stunGuard > 0 && (spec.flags || []).includes('stunned')) return null;
  if (target.stats.stunResist > 0 && spec.sourceId !== target.id && (spec.flags || []).includes('stunned')) {
    spec = Object.assign({}, spec, { duration: spec.duration * (1 - Math.min(100, target.stats.stunResist) / 100) });
  }
  let mod = target.mods.find((m) => m.id === spec.id && m.sourceId === spec.sourceId);
  if (mod) {
    Object.assign(mod, spec, { stacks: spec.maxStacks ? Math.min(spec.maxStacks, mod.stacks + 1) : 1 });
  } else {
    mod = Object.assign({ stacks: 1, tickTimer: 0 }, spec);
    target.mods.push(mod);
  }
  recomputeStats(target);
  return mod;
}

function removeMod(unit, id) {
  unit.mods = unit.mods.filter((mod) => mod.id !== id);
  recomputeStats(unit);
}

// For the rounding of the steps: without it an effect or a zone could end just short of its last tick.
const TICK_MARGIN = 1e-6;

function stepMods(sim, unit, dt) {
  let expired = false;
  for (const mod of unit.mods) {
    if (mod.tick) {
      mod.tickTimer += dt;
      while (mod.tickTimer >= mod.tick.interval - TICK_MARGIN && !unit.dead) {
        mod.tickTimer -= mod.tick.interval;
        mod.tick.run(mod, unit);
      }
    }
    mod.duration -= dt;
    if (mod.duration <= 0) expired = true;
  }
  if (expired) {
    unit.mods = unit.mods.filter((mod) => mod.duration > 0);
    recomputeStats(unit);
  }
}

// ---- Units ----

function addUnit(sim, props) {
  const unit = Object.assign({
    id: sim.nextId++,
    team: 0,
    kind: 'creep',
    name: '',
    x: 0,
    y: 0,
    radius: 24,
    facing: -Math.PI / 2,
    acquireRange: Infinity,
    order: { type: 'idle' },
    windup: null,
    windupTargetId: null,
    castTime: null,
    channel: null,
    knock: null,
    stunGuard: 0,
    attackCooldown: 0,
    mods: [],
    abilities: [],
    items: [],
    dead: false,
  }, props);
  unit.baseStats = Object.assign({}, NO_EXTRAS, props.stats);
  recomputeStats(unit);
  unit.hp = unit.stats.maxHp;
  unit.mana = unit.stats.maxMana;
  sim.units.push(unit);
  return unit;
}

function addHero(sim, heroData, level, team, x, y) {
  return addUnit(sim, {
    kind: 'hero',
    name: heroData.title || heroData.localized_name,
    data: heroData,
    level,
    skillPoints: level,
    gold: 0,
    team,
    x,
    y,
    radius: HERO_RADIUS,
    acquireRange: HERO_ACQUIRE_RANGE,
    stats: heroStats(heroData, level),
  });
}

function setHeroLevel(hero, level) {
  hero.skillPoints += level - hero.level;
  hero.level = level;
  hero.baseStats = Object.assign({}, NO_EXTRAS, heroStats(hero.data, level));
  recomputeStats(hero);
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function findUnit(sim, id) {
  return sim.units.find((unit) => unit.id === id && !unit.dead) || null;
}

function enemiesNear(sim, team, point, radius) {
  return sim.units.filter((unit) => !unit.dead && unit.team !== team && distance(unit, point) <= radius);
}

function nearestEnemy(sim, unit, maxRange, skip) {
  let best = null;
  let bestDistance = maxRange;
  for (const other of sim.units) {
    if (other.dead || other.team === unit.team || (skip && skip.has(other.id))) continue;
    const d = distance(unit, other);
    if (d <= bestDistance) {
      best = other;
      bestDistance = d;
    }
  }
  return best;
}

function inAttackRange(unit, target) {
  return distance(unit, target) - unit.radius - target.radius <= unit.stats.attackRange;
}

// ---- Orders ----

// A new order always interrupts an attack or a cast that has not gone off yet, and any channel.
function cancelWindup(unit) {
  if (unit.windup !== null) {
    unit.windup = null;
    unit.attackCooldown = 0;
  }
  unit.castTime = null;
}

function giveOrder(unit, order) {
  cancelWindup(unit);
  unit.channel = null;
  unit.order = order;
}

function orderMove(unit, x, y) {
  giveOrder(unit, { type: 'move', x, y });
}

function orderAttack(unit, target) {
  giveOrder(unit, { type: 'attack', targetId: target.id });
}

function orderAttackMove(unit, x, y) {
  giveOrder(unit, { type: 'attackMove', x, y });
}

function orderStop(unit) {
  giveOrder(unit, { type: 'idle' });
}

// ---- Events, timers, zones ----

function pushEvent(sim, event) {
  if (sim.events.length >= MAX_EVENTS) sim.events.shift();
  sim.events.push(event);
}

function after(sim, delay, run) {
  sim.timers.push({ time: sim.time + delay, run });
}

// A zone is an area that does something every `interval` for `duration`. It can follow a unit,
// and it ends early if that unit was channeling it and stopped.
function addZone(sim, spec) {
  const zone = Object.assign({ timer: 0, age: 0, followId: null, channelOf: null }, spec);
  sim.zones.push(zone);
  return zone;
}

function stepZones(sim, dt) {
  const zones = sim.zones;
  const count = zones.length;
  const kept = zones.filter((zone) => {
    if (zone.followId !== null) {
      const owner = findUnit(sim, zone.followId);
      if (!owner) return false;
      zone.x = owner.x;
      zone.y = owner.y;
    }
    if (zone.channelOf !== null) {
      const owner = findUnit(sim, zone.channelOf);
      if (!owner || owner.channel !== zone) return false;
    }
    zone.age += dt;
    zone.timer += dt;
    while (zone.timer >= zone.interval - TICK_MARGIN) {
      zone.timer -= zone.interval;
      zone.run(zone);
    }
    if (zone.age < zone.duration) return true;
    // What it just did can have taken its owner away (the last blow of a duel).
    const owner = zone.channelOf === null ? null : findUnit(sim, zone.channelOf);
    if (owner && owner.channel === zone) owner.channel = null;
    return false;
  });
  // A zone can leave another one behind as it ends (the filter does not see those).
  sim.zones = kept.concat(zones.slice(count));
}

function stepTimers(sim) {
  const due = sim.timers.filter((timer) => timer.time <= sim.time);
  if (!due.length) return;
  sim.timers = sim.timers.filter((timer) => timer.time > sim.time);
  for (const timer of due) timer.run();
}

// ---- Damage and attacks ----

// Runs a hook on every learned ability and every item of a unit (see abilities.js and items.js).
function runHooks(sim, unit, hook, ...args) {
  for (const ability of unit.abilities) {
    if (ability.level > 0 && ability.def[hook]) ability.def[hook](abilityContext(sim, unit, ability), ...args);
  }
  for (const item of equippedItems(unit)) {
    if (item.def[hook]) item.def[hook](itemContext(sim, unit, item), ...args);
  }
  for (const key of unit.relics || []) {
    if (RELICS[key][hook]) RELICS[key][hook](relicContext(sim, unit, key), ...args);
  }
  const gift = giftOf(unit);
  if (gift && gift[hook]) gift[hook](giftContext(sim, unit), ...args);
}

// by: what it was done with (an ability, an item, 'attack'), for the hero's tally.
function applyDamage(sim, source, target, amount, type, by) {
  if (target.dead) return 0;
  let dealt = amount;
  if (type === 'physical') dealt *= armorMultiplier(target.stats.armor);
  if (type === 'magical') dealt *= 1 - target.stats.magicResist / 100;
  dealt *= Math.max(0, 1 + (target.stats.damageTakenPct || 0) / 100);
  if (source && source.stats) dealt *= Math.max(0, 1 + (source.stats.damageDealtPct || 0) / 100);
  if (source && source.kind === 'hero' && target.kind === 'hero') dealt *= preyFactor(source, target);
  if (source && source.kind === 'hero' && source.team !== target.team) {
    if (!source.tally) source.tally = { damage: {}, kills: 0 };
    source.tally.damage[by || 'other'] = (source.tally.damage[by || 'other'] || 0) + Math.min(dealt, target.hp);
    if (dealt >= target.hp) source.tally.kills++;
  }
  target.hp -= dealt;
  pushEvent(sim, { type: 'damage', targetId: target.id, x: target.x, y: target.y, amount: dealt, damageType: type });
  if (target.hp <= 0) {
    target.hp = 0;
    target.dead = true;
    target.channel = null;
    pushEvent(sim, { type: 'death', unitId: target.id, killerId: source ? source.id : null, x: target.x, y: target.y });
    runHooks(sim, target, 'onDeath', source);
    if (source && source.kind === 'hero' && !source.dead) runHooks(sim, source, 'onKill', target);
  } else if (source && source.team !== target.team) {
    runHooks(sim, target, 'onDamaged', source, dealt);
    if (source.kind === 'hero' && !source.dead) runHooks(sim, source, 'onHurt', target);
  }
  return dealt;
}

// What is left of an attack after the target's block: creeps' blows are blocked by half, and a fifth always gets in.
const BLOCK = { creeps: 0.5, least: 0.2 };
function blockedDamage(attacker, target, damage) {
  const block = (target.stats.damageBlock || 0) * (attacker.kind === 'creep' ? BLOCK.creeps : 1);
  return block > 0 ? Math.max(damage * BLOCK.least, damage - block) : damage;
}

// An attack that reaches its target: it can miss, then hurts, then triggers attack effects.
function landAttack(sim, attacker, target, attack) {
  if (target.dead) return;
  if (sim.rng() < target.stats.evasion * (1 - Math.min(100, attacker.stats.accuracy || 0) / 100)) {
    pushEvent(sim, { type: 'miss', x: target.x, y: target.y });
    return;
  }
  const dealt = applyDamage(sim, attacker, target, blockedDamage(attacker, target, attack.damage), 'physical', 'attack');
  if (attack.crit) pushEvent(sim, { type: 'crit', x: target.x, y: target.y, amount: dealt });
  if (attacker.stats.lifesteal > 0 && !attacker.dead) {
    gainHealth(attacker, dealt * attacker.stats.lifesteal / 100);
  }
  if (!attacker.dead) runHooks(sim, attacker, 'onAttackLanded', target, attack, dealt);
  if (!target.dead) runHooks(sim, target, 'onAttacked', attacker, dealt);
}

function rollAttackDamage(sim, unit) {
  const { damageMin, damageMax } = unit.stats;
  return Math.round(damageMin + sim.rng() * (damageMax - damageMin));
}

function launchAttack(sim, unit, target) {
  const attack = { damage: rollAttackDamage(sim, unit) };
  runHooks(sim, unit, 'onAttackStart', target, attack);
  pushEvent(sim, { type: 'attack', unitId: unit.id });
  if (unit.stats.projectileSpeed > 0) {
    sim.projectiles.push({
      x: unit.x,
      y: unit.y,
      fromId: unit.id,
      targetId: target.id,
      speed: unit.stats.projectileSpeed,
      onHit: (hitTarget) => landAttack(sim, unit, hitTarget, attack),
    });
  } else {
    landAttack(sim, unit, target, attack);
  }
}

// ---- Movement ----

// Returns true once the unit reaches the point.
function moveToward(unit, x, y, dt) {
  if (unit.flags.rooted) return false;
  const dx = x - unit.x;
  const dy = y - unit.y;
  const d = Math.hypot(dx, dy);
  const step = unit.stats.moveSpeed * dt;
  if (d <= step) {
    unit.x = x;
    unit.y = y;
    return true;
  }
  unit.x += (dx / d) * step;
  unit.y += (dy / d) * step;
  unit.facing = Math.atan2(dy, dx);
  return false;
}

// Forced movement (knockbacks, leaps). The unit cannot act until it ends.
function knockUnit(unit, toX, toY, duration, onEnd) {
  cancelWindup(unit);
  unit.channel = null;
  unit.knock = { vx: (toX - unit.x) / duration, vy: (toY - unit.y) / duration, timeLeft: duration, onEnd: onEnd || null };
}

function knockAway(unit, from, dist, duration) {
  const angle = distance(unit, from) > 0 ? Math.atan2(unit.y - from.y, unit.x - from.x) : 0;
  knockUnit(unit, unit.x + Math.cos(angle) * dist, unit.y + Math.sin(angle) * dist, duration);
}

function stepKnock(unit, dt) {
  const knock = unit.knock;
  const step = Math.min(dt, knock.timeLeft);
  unit.x += knock.vx * step;
  unit.y += knock.vy * step;
  knock.timeLeft -= dt;
  if (knock.timeLeft <= 0) {
    unit.knock = null;
    if (knock.onEnd) knock.onEnd();
  }
}

// ---- Unit step ----

function stepAttack(sim, unit, target, dt) {
  unit.facing = Math.atan2(target.y - unit.y, target.x - unit.x);
  if (unit.flags.disarmed) {
    cancelWindup(unit);
    return;
  }
  if (unit.windup !== null && unit.windupTargetId !== target.id) cancelWindup(unit);
  if (unit.windup === null) {
    if (unit.attackCooldown > 0) return;
    unit.windup = unit.stats.attackPoint;
    unit.windupTargetId = target.id;
    unit.attackCooldown = unit.stats.attackInterval;
  }
  unit.windup -= dt;
  if (unit.windup <= 0) {
    unit.windup = null;
    launchAttack(sim, unit, target);
  }
}

function stepUnit(sim, unit, dt) {
  if (statsChanged(unit)) recomputeStats(unit);
  unit.stunGuard = Math.max(0, unit.stunGuard - dt);
  unit.hp = Math.min(unit.stats.maxHp, unit.hp + unit.stats.hpRegen * dt);
  unit.mana = Math.min(unit.stats.maxMana, unit.mana + unit.stats.manaRegen * dt);
  unit.attackCooldown = Math.max(0, unit.attackCooldown - dt);
  stepAbilityTimers(unit, dt);
  for (const item of equippedItems(unit)) item.cooldown = Math.max(0, item.cooldown - dt);
  stepMods(sim, unit, dt);
  if (unit.dead) return;
  // Effects that run all the time (some neutral items); only heroes carry them.
  if (unit.kind === 'hero') runHooks(sim, unit, 'onStep', dt);
  if (unit.dead) return;

  if (unit.knock) {
    stepKnock(unit, dt);
    return;
  }
  if (unit.flags.stunned) {
    cancelWindup(unit);
    unit.channel = null;
    return;
  }
  if (unit.channel) return;

  if (unit.order.type === 'cast') {
    stepCastOrder(sim, unit, dt);
    return;
  }

  let target = null;
  if (unit.flags.taunted) {
    target = findUnit(sim, unit.flags.taunted.sourceId);
  } else if (unit.order.type === 'attack') {
    target = findUnit(sim, unit.order.targetId);
    if (!target) unit.order = { type: 'idle' };
  }
  // Idle and attack-moving units pick the closest enemy on their own.
  if (!target && (unit.order.type === 'idle' || unit.order.type === 'attackMove')) {
    target = nearestEnemy(sim, unit, unit.acquireRange);
  }

  if (target) {
    if (inAttackRange(unit, target)) {
      stepAttack(sim, unit, target, dt);
    } else {
      cancelWindup(unit);
      moveToward(unit, target.x, target.y, dt);
    }
    return;
  }

  cancelWindup(unit);
  if (unit.order.type === 'move' || unit.order.type === 'attackMove') {
    if (moveToward(unit, unit.order.x, unit.order.y, dt)) unit.order = { type: 'idle' };
  }
}

// Projectiles either home on a unit (and fizzle if it dies) or fly to a point.
function stepProjectiles(sim, dt) {
  const flying = sim.projectiles;
  sim.projectiles = [];
  for (const projectile of flying) {
    const target = projectile.targetId ? findUnit(sim, projectile.targetId) : null;
    if (projectile.targetId && !target) continue;
    const goal = target || projectile;
    const dx = (target ? goal.x : goal.toX) - projectile.x;
    const dy = (target ? goal.y : goal.toY) - projectile.y;
    const d = Math.hypot(dx, dy);
    const step = projectile.speed * dt;
    if (d <= step) {
      projectile.onHit(target);
      continue;
    }
    projectile.x += (dx / d) * step;
    projectile.y += (dy / d) * step;
    sim.projectiles.push(projectile);
  }
}

// Units cannot stand on top of each other: overlapping pairs push apart.
function separateUnits(sim) {
  const units = sim.units;
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const a = units[i];
      const b = units[j];
      const overlap = a.radius + b.radius - distance(a, b);
      if (overlap <= 0) continue;
      const angle = distance(a, b) > 0 ? Math.atan2(b.y - a.y, b.x - a.x) : sim.rng() * Math.PI * 2;
      a.x -= Math.cos(angle) * overlap / 2;
      a.y -= Math.sin(angle) * overlap / 2;
      b.x += Math.cos(angle) * overlap / 2;
      b.y += Math.sin(angle) * overlap / 2;
    }
  }
  for (const unit of units) {
    unit.x = Math.min(ARENA.width - unit.radius, Math.max(unit.radius, unit.x));
    unit.y = Math.min(ARENA.height - unit.radius, Math.max(unit.radius, unit.y));
  }
}

function stepSim(sim, dt) {
  sim.time += dt;
  for (const unit of sim.units) {
    if (!unit.dead) stepUnit(sim, unit, dt);
  }
  stepProjectiles(sim, dt);
  stepZones(sim, dt);
  stepTimers(sim);
  // Dead creeps leave the arena; a dead hero stays so the match can read its state.
  sim.units = sim.units.filter((unit) => !unit.dead || unit.kind === 'hero');
  separateUnits(sim);
}
