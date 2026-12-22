'use strict';

// What each ability of the batch does, written with the parts from abilities.js.
// cast: passive | none (no target) | unit (an enemy) | ally (yourself for now) | point | toggle (attack modifier).
// aoe (optional): the value that holds the radius, drawn while aiming.
// c.v('key') reads the ability's number for its current level from the Dota data.

const FX = { fire: '#f28c38', ice: '#8fd3f4', bolt: '#f2e08a', poison: '#8bc34a', arcane: '#c792ea', steel: '#d8dce6', water: '#4fb3d9', earth: '#c79a5b', heal: '#6fdc7a' };

// Whether a unit has its back to another one: the other is more than 90° away from where it looks.
function facesAway(unit, other) {
  const toOther = Math.atan2(other.y - unit.y, other.x - unit.x);
  const diff = Math.abs(Math.atan2(Math.sin(toOther - unit.facing), Math.cos(toOther - unit.facing)));
  return diff > Math.PI / 2;
}

function slowStats(move, attack) {
  return { stats: { moveSpeedPct: neg(move), attackSpeed: neg(attack || 0) } };
}

// Viper's corrosion and pool are shared by several of his abilities.
function corrode(c, target, duration) {
  status(c, target, 'corrode', duration, {
    stats: { attackSpeed: neg(c.v('bonus_attack_speed')) },
    tick: dot(c, c.v('damage')),
  });
}

function netherPool(c, point) {
  const timeInside = new Map();
  const tick = 0.5;
  addZone(c.sim, {
    x: point.x,
    y: point.y,
    radius: c.v('radius'),
    duration: c.v('duration'),
    interval: tick,
    color: FX.poison,
    run: () => {
      for (const enemy of enemiesOf(c, point, c.v('radius'))) {
        const time = Math.min(c.v('max_duration'), (timeInside.get(enemy.id) || 0) + tick);
        timeInside.set(enemy.id, time);
        const perSecond = c.v('min_damage') + (c.v('max_damage') - c.v('min_damage')) * time / c.v('max_duration');
        spellDamage(c, enemy, perSecond * tick);
        status(c, enemy, 'slow', tick + 0.1, { stats: { attackSpeed: neg(c.v('attack_slow')) } });
      }
    },
  });
}

// What the scepter and the shard do to the second batch: our own numbers (up here because the texts use them).
const GUSH_SCEPTER_RADIUS = 300;
const SMASH_SHARD_SLOW = 40;
const FURY_SHARD_SPEED = 25;
const OMNI_SCEPTER_TIME = 1;
const SHOCK_SHARD_STUN = 0.6;
const RAGE_SCEPTER_LIFESTEAL = 25;
const LAGUNA_SCEPTER_WIDTH = 90;
const SHIELD_SHARD_HEAL = 3;
const FROST_SCEPTER_JUMPS = 5;
const TOSS_SCEPTER_STUN = 1;
const TREE_SHARD_BLOWS = 4;
const BREATH_SHARD_BURN = 40; // % of its damage, over BREATH_BURN_TIME seconds
const BREATH_BURN_TIME = 4;
const DRAGON_SCEPTER_TIME = 15;
const MULTISHOT_SCEPTER_WAVES = 2;
const GUST_SHARD_DAMAGE = 200;
const SCREAM_SHARD_HEAL = 3;
const SONIC_SCEPTER_BONUS = 30;
const TREE_REACH = 130;
const FISSURE_SHARD_DELAY = 1;
const ECHO_LIMIT = 10; // enemies that count for the echo
const ECHO_SCEPTER_BONUS = 50;
const GOO_SCEPTER_RADIUS = 500;
const QUILL_SHARD_HEAL = 1;
const STARFALL_SCEPTER_DELAY = 0.8;
const LEAP_SHARD = { damage: 200, radius: 260 };
const PULSE_SHARD_HEAL = 2;
const SHROUD = { taken: 50, regen: 5, slow: 25 };
const AURA_BOSS_SHARE = 0.4; // a share of a boss's health would melt it

const ABILITY_DEFS = {
  // ---- Sven ----
  sven_storm_bolt: {
    cast: 'unit',
    aoe: 'bolt_aoe',
    projectile: 'bolt_speed',
    scepter: '+180 de daño.',
    hit(c) {
      fxRing(c, c.target, c.v('bolt_aoe'), FX.steel);
      const damage = c.dmg() + (hasScepter(c.caster) ? c.v('scepter_bonus_damage') : 0);
      for (const enemy of enemiesOf(c, c.target, c.v('bolt_aoe'))) {
        spellDamage(c, enemy, damage);
        stun(c, enemy, c.v('bolt_stun_duration'));
      }
    },
  },
  sven_great_cleave: {
    cast: 'passive',
    onAttackLanded(c, target, attack) {
      const reach = c.v('cleave_distance') + c.caster.radius;
      for (const enemy of enemiesOf(c, c.caster, reach)) {
        if (enemy !== target && isFacing(c.caster, enemy, Math.PI / 3)) {
          spellDamage(c, enemy, attack.damage * c.v('great_cleave_damage') / 100, 'pure');
        }
      }
    },
  },
  sven_warcry: {
    cast: 'none',
    aoe: 'radius',
    hit(c) {
      fxRing(c, c.caster, c.v('radius'), FX.steel);
      status(c, c.caster, 'buff', c.v('duration'), { stats: { armor: c.v('bonus_armor'), moveSpeedPct: c.v('movespeed') } });
    },
  },
  sven_gods_strength: {
    cast: 'none',
    ult: true,
    hit(c) {
      status(c, c.caster, 'buff', c.v('abilityduration'), { stats: { damagePct: c.v('gods_strength_damage') } });
    },
  },

  // ---- Ogre Magi ----
  ogre_magi_fireblast: {
    cast: 'unit',
    scepter: 'Suma Fogonazo Crudo: 150 + 1,5 × tu fuerza de daño, aturde 1,2 s y cuesta el 35% de tu maná.',
    hit(c) {
      fxRing(c, c.target, 60, FX.fire);
      spellDamage(c, c.target, c.v('fireblast_damage'));
      stun(c, c.target, c.v('stun_duration'));
    },
  },
  ogre_magi_ignite: {
    cast: 'unit',
    projectile: 'projectile_speed',
    hit(c) {
      // The main target and one more random enemy near it.
      const others = enemiesOf(c, c.target, 700).filter((enemy) => enemy !== c.target);
      const extra = others[Math.floor(c.sim.rng() * others.length)];
      for (const enemy of extra ? [c.target, extra] : [c.target]) {
        status(c, enemy, 'burn', c.v('duration'), {
          stats: { moveSpeedPct: neg(c.v('slow_movement_speed_pct')) },
          tick: dot(c, c.v('burn_damage')),
        });
      }
    },
  },
  ogre_magi_bloodlust: {
    cast: 'ally',
    hit(c) {
      const target = c.target || c.caster;
      const attackSpeed = target === c.caster ? c.v('self_bonus') : c.v('bonus_attack_speed');
      status(c, target, 'buff', c.v('duration'), { stats: { attackSpeed, moveSpeedPct: c.v('bonus_movement_speed') } });
    },
  },
  ogre_magi_multicast: {
    cast: 'passive',
    ult: true,
    onCast(c, castAbility, release) {
      const roll = c.sim.rng() * 100;
      const four = c.v('multicast_4_times');
      const three = four + c.v('multicast_3_times');
      const two = three + c.v('multicast_2_times');
      const times = roll < four ? 4 : roll < three ? 3 : roll < two ? 2 : 1;
      for (let i = 1; i < times; i++) after(c.sim, MULTICAST_DELAY * i, release);
      if (times > 1) pushEvent(c.sim, { type: 'text', x: c.caster.x, y: c.caster.y, text: `x${times}` });
    },
  },

  // ---- Axe ----
  axe_berserkers_call: {
    cast: 'none',
    aoe: 'radius',
    hit(c) {
      fxRing(c, c.caster, c.v('radius'), FX.fire);
      for (const enemy of enemiesOf(c, c.caster, c.v('radius'))) {
        status(c, enemy, 'taunt', c.v('duration'), { flags: ['taunted'] });
      }
      status(c, c.caster, 'armor', c.v('duration'), { stats: { armor: c.v('bonus_armor') } });
    },
  },
  axe_battle_hunger: {
    cast: 'unit',
    shard: 'Se apila: varias a la vez sobre el mismo enemigo.',
    // As in Dota, the slow only holds while the target faces away from Axe.
    hit(c) {
      // Damage once per second; where the target looks is checked four times as often.
      const damage = dot(c, c.v('damage_per_second'), 'pure');
      const slow = { moveSpeedPct: neg(c.v('slow')) };
      const facingAway = (unit) => !c.caster.dead && facesAway(unit, c.caster);
      // Each cast is a status of its own with the shard, so they stack instead of refreshing.
      c.ability.casts = (c.ability.casts || 0) + 1;
      const name = hasShard(c.caster) ? `hunger:${c.ability.casts}` : 'hunger';
      status(c, c.target, name, c.v('duration'), {
        stats: facingAway(c.target) ? slow : {},
        checks: 0,
        tick: {
          interval: damage.interval / 4,
          run(mod, unit) {
            if (++mod.checks % 4 === 0) damage.run(mod, unit);
            const next = facingAway(unit) ? slow : {};
            if (next === mod.stats) return;
            mod.stats = next;
            recomputeStats(unit);
          },
        },
      });
    },
  },
  axe_counter_helix: {
    cast: 'passive',
    aoe: 'radius',
    onAttacked(c) {
      c.ability.counter = (c.ability.counter || 0) + 1;
      if (c.ability.counter < c.v('trigger_attacks')) return;
      c.ability.counter = 0;
      fxRing(c, c.caster, c.v('radius'), FX.steel);
      for (const enemy of enemiesOf(c, c.caster, c.v('radius'))) spellDamage(c, enemy, c.v('damage'), 'pure');
    },
  },
  axe_culling_blade: {
    cast: 'unit',
    ult: true,
    hit(c) {
      spellDamage(c, c.target, c.v('damage'), 'pure');
      if (c.target.dead) {
        status(c, c.caster, 'rush', c.v('speed_duration'), { stats: { moveSpeedPct: c.v('speed_bonus'), armor: c.v('armor_bonus') } });
      }
    },
  },

  // ---- Sniper ----
  sniper_shrapnel: {
    cast: 'point',
    aoe: 'radius',
    charges: { count: 'abilitycharges', restore: 'abilitychargerestoretime' },
    hit(c) {
      const point = c.point;
      after(c.sim, c.v('damage_delay'), () => addZone(c.sim, {
        x: point.x,
        y: point.y,
        radius: c.v('radius'),
        duration: c.v('duration'),
        interval: 1,
        color: FX.fire,
        run: () => {
          for (const enemy of enemiesOf(c, point, c.v('radius'))) {
            spellDamage(c, enemy, c.v('shrapnel_damage'));
            status(c, enemy, 'slow', c.v('slow_duration'), slowStats(c.v('slow_movement_speed')));
          }
        },
      }));
    },
  },
  sniper_headshot: {
    cast: 'passive',
    onAttackStart(c, target, attack) {
      const chance = findMod(c.caster, 'sniper_take_aim:aim') ? 100 : c.v('proc_chance');
      if (c.sim.rng() * 100 >= chance) return;
      attack.damage += c.v('damage');
      attack.headshot = true;
    },
    onAttackLanded(c, target, attack) {
      if (!attack.headshot || target.dead) return;
      status(c, target, 'slow', c.v('slow_duration'), slowStats(100, 100));
      knockAway(target, c.caster, c.v('knockback_distance'), 0.1);
    },
  },
  sniper_take_aim: {
    cast: 'none',
    stats: (c) => ({ attackRange: c.v('passive_attack_range_bonus') }),
    hit(c) {
      status(c, c.caster, 'aim', c.v('duration'), {
        stats: { attackRange: c.v('active_attack_range_bonus'), moveSpeedPct: neg(c.v('slow')) },
      });
    },
  },
  sniper_concussive_grenade: {
    cast: 'point',
    aoe: 'radius',
    maxLevel: 1,
    hit(c) {
      const point = c.point;
      after(c.sim, 0.3, () => {
        fxRing(c, point, c.v('radius'), FX.fire);
        for (const enemy of enemiesOf(c, point, c.v('radius'))) {
          spellDamage(c, enemy, c.v('damage'));
          knockAway(enemy, point, c.v('knockback_distance'), c.v('knockback_duration'));
          status(c, enemy, 'daze', c.v('debuff_duration'), { flags: ['disarmed'], stats: { moveSpeedPct: neg(c.v('slow')) } });
        }
        if (!c.caster.dead && distance(c.caster, point) <= c.v('radius')) {
          knockAway(c.caster, point, c.v('knockback_distance'), c.v('knockback_duration'));
        }
      });
    },
  },
  sniper_assassinate: {
    cast: 'unit',
    ult: true,
    projectile: 'projectile_speed',
    hit(c) {
      spellDamage(c, c.target, c.v('damage'));
      landAttack(c.sim, c.caster, c.target, { damage: attackDamageOf(c.caster) });
    },
  },

  // ---- Viper ----
  viper_poison_attack: {
    cast: 'toggle',
    onAttackStart(c, target, attack) {
      const cost = abilityManaCost(c.ability, c.caster);
      if (!c.ability.autocast || c.caster.mana < cost) return;
      c.caster.mana -= cost;
      attack.poison = true;
    },
    onAttackLanded(c, target, attack) {
      if (!attack.poison || target.dead) return;
      status(c, target, 'poison', c.v('duration'), {
        maxStacks: c.v('max_stacks'),
        stats: { moveSpeedPct: neg(c.v('movement_speed')), magicResist: neg(c.v('magic_resistance')) },
        tick: dot(c, (mod) => c.v('damage') * mod.stacks),
      });
    },
  },
  viper_nethertoxin: {
    cast: 'point',
    aoe: 'radius',
    projectile: 'projectile_speed',
    hit(c) {
      netherPool(c, c.point);
    },
  },
  viper_corrosive_skin: {
    cast: 'passive',
    stats: (c) => ({ magicResist: c.v('bonus_magic_resistance') }),
    onDamaged(c, source) {
      if (distance(c.caster, source) <= c.v('max_range')) corrode(c, source, c.v('duration'));
    },
  },
  viper_nose_dive: {
    cast: 'point',
    aoe: 'corrosive_radius',
    maxLevel: 1,
    hit(c) {
      const time = Math.max(0.1, distance(c.caster, c.point) / c.v('dive_speed'));
      knockUnit(c.caster, c.point.x, c.point.y, time, () => {
        const skin = borrowAbility(c, 'viper_corrosive_skin');
        for (const enemy of enemiesOf(c, c.caster, c.v('corrosive_radius'))) corrode(skin, enemy, c.v('effect_duration'));
        netherPool(borrowAbility(c, 'viper_nethertoxin'), { x: c.caster.x, y: c.caster.y });
      });
    },
  },
  viper_viper_strike: {
    cast: 'unit',
    ult: true,
    projectile: 'projectile_speed',
    // The slow fades as the poison wears off, as in Dota: full at the start, nothing at the end.
    hit(c) {
      const total = c.v('duration');
      const full = slowStats(c.v('bonus_movement_speed'), c.v('bonus_attack_speed')).stats;
      const damage = dot(c, c.v('damage'), undefined, 0.5);
      status(c, c.target, 'strike', total, {
        stats: Object.assign({}, full),
        tick: {
          interval: damage.interval,
          run(mod, unit) {
            damage.run(mod, unit);
            const left = Math.max(0, mod.duration / total);
            mod.stats = { moveSpeedPct: full.moveSpeedPct * left, attackSpeed: full.attackSpeed * left };
            recomputeStats(unit);
          },
        },
      });
    },
  },

  // ---- Luna ----
  luna_lucent_beam: {
    cast: 'unit',
    hit(c) {
      fxLine(c, { x: c.target.x, y: c.target.y - 400 }, c.target, FX.ice);
      spellDamage(c, c.target, c.v('beam_damage'));
      stun(c, c.target, c.v('stun_duration'));
    },
  },
  luna_lunar_orbit: {
    cast: 'none',
    shard: '20% más de velocidad de movimiento mientras dura.',
    hit(c) {
      if (hasShard(c.caster)) status(c, c.caster, 'orbit_speed', c.v('rotating_glaives_duration'), { stats: { moveSpeedPct: LUNAR_ORBIT_SHARD_SPEED } });
      const radius = c.v('rotating_glaives_movement_radius') + 60;
      const tick = 0.5;
      addZone(c.sim, {
        x: c.caster.x,
        y: c.caster.y,
        followId: c.caster.id,
        radius,
        duration: c.v('rotating_glaives_duration'),
        interval: tick,
        color: FX.ice,
        run: (zone) => {
          const damage = attackDamageOf(c.caster) * c.v('rotating_glaives_collision_damage') / 100;
          for (const enemy of enemiesOf(c, zone, radius)) applyDamage(c.sim, c.caster, enemy, damage, 'physical', c.ability.key);
        },
      });
    },
  },
  luna_moon_glaive: {
    cast: 'passive',
    onAttackLanded(c, target, attack) {
      let damage = attack.damage;
      chain(c, target, c.v('bounces') + 1, c.v('range'), 0.15, FX.ice, (enemy, n) => {
        if (n === 0) return;
        damage *= 1 - c.v('damage_reduction_percent') / 100;
        applyDamage(c.sim, c.caster, enemy, damage, 'physical', c.ability.key);
      });
    },
  },
  luna_eclipse: {
    cast: 'none',
    aoe: 'radius',
    ult: true,
    scepter: 'Los rayos caen el doble de rápido y no hay límite de rayos por enemigo.',
    hit(c) {
      const beam = borrowAbility(c, 'luna_lucent_beam');
      const hits = new Map();
      const scepter = hasScepter(c.caster);
      const interval = c.v(scepter ? 'beam_interval_scepter' : 'beam_interval');
      const limit = scepter ? Infinity : c.v('hit_count');
      for (let i = 0; i < c.v('beams'); i++) {
        after(c.sim, i * interval, () => {
          if (c.caster.dead) return;
          const pool = enemiesOf(c, c.caster, c.v('radius')).filter((enemy) => (hits.get(enemy.id) || 0) < limit);
          if (!pool.length) return;
          const enemy = pool[Math.floor(c.sim.rng() * pool.length)];
          hits.set(enemy.id, (hits.get(enemy.id) || 0) + 1);
          fxLine(c, { x: enemy.x, y: enemy.y - 400 }, enemy, FX.ice);
          spellDamage(beam, enemy, beam.v('beam_damage'));
        });
      }
    },
  },

  // ---- Phantom Assassin ----
  phantom_assassin_stifling_dagger: {
    cast: 'unit',
    projectile: 'dagger_speed',
    hit(c) {
      status(c, c.target, 'slow', c.v('duration'), slowStats(c.v('move_slow')));
      const damage = c.v('base_damage') + attackDamageOf(c.caster) * c.v('attack_factor_tooltip') / 100;
      const attack = { damage, dagger: true };
      // The dagger counts as an attack: it can crit and applies attack effects.
      runHooks(c.sim, c.caster, 'onAttackStart', c.target, attack);
      landAttack(c.sim, c.caster, c.target, attack);
    },
  },
  phantom_assassin_phantom_strike: {
    cast: 'unit',
    charges: { count: 'max_charges', restore: 'charge_restore_time' },
    hit(c) {
      teleportNextTo(c.caster, c.target);
      status(c, c.caster, 'frenzy', c.v('duration'), { stats: { attackSpeed: c.v('bonus_attack_speed') } });
      c.caster.order = { type: 'attack', targetId: c.target.id };
    },
  },
  phantom_assassin_immaterial: {
    cast: 'passive',
    stats: (c) => ({ evasion: c.v('evasion') / 100 }),
  },
  phantom_assassin_coup_de_grace: {
    cast: 'passive',
    ult: true,
    onAttackStart(c, target, attack) {
      const chance = attack.dagger ? c.v('dagger_crit_chance') : c.v('crit_chance');
      if (c.sim.rng() * 100 >= chance) return;
      attack.damage *= c.v('crit_bonus') / 100;
      attack.crit = true;
    },
  },

  // ---- Crystal Maiden ----
  crystal_maiden_crystal_nova: {
    cast: 'point',
    aoe: 'radius',
    hit(c) {
      fxRing(c, c.point, c.v('radius'), FX.ice);
      for (const enemy of enemiesOf(c, c.point, c.v('radius'))) {
        spellDamage(c, enemy, c.v('nova_damage'));
        status(c, enemy, 'slow', c.v('duration'), slowStats(c.v('movespeed_slow'), c.v('attackspeed_slow')));
      }
    },
  },
  crystal_maiden_frostbite: {
    cast: 'unit',
    hit(c) {
      const perSecond = c.v('damage_per_second') * (c.target.kind === 'creep' ? c.v('creep_multiplier') : 1);
      status(c, c.target, 'frozen', c.v('duration'), {
        flags: ['rooted', 'disarmed'],
        tick: dot(c, perSecond, 'magical', c.v('tick_interval')),
      });
    },
  },
  crystal_maiden_brilliance_aura: {
    cast: 'passive',
    stats: (c) => ({ manaRegen: c.v('proximity_mana_regen_tooltip'), manaRegenPct: c.v('mana_regen_amp') }),
  },
  crystal_maiden_freezing_field: {
    cast: 'none',
    aoe: 'radius',
    ult: true,
    scepter: '20% más de explosiones.',
    hit(c) {
      // Channeled: the zone ends as soon as she gets a new order or is stunned.
      c.caster.channel = addZone(c.sim, {
        x: c.caster.x,
        y: c.caster.y,
        followId: c.caster.id,
        channelOf: c.caster.id,
        radius: c.v('radius'),
        duration: c.v('abilitychanneltime'),
        interval: c.v('explosion_interval') / (hasScepter(c.caster) ? 1 + FREEZING_FIELD_SCEPTER_EXPLOSIONS : 1),
        color: FX.ice,
        run: (zone) => {
          const angle = c.sim.rng() * Math.PI * 2;
          const reach = c.v('explosion_min_dist') + c.sim.rng() * (c.v('explosion_max_dist') - c.v('explosion_min_dist'));
          const point = { x: zone.x + Math.cos(angle) * reach, y: zone.y + Math.sin(angle) * reach };
          fxRing(c, point, c.v('explosion_radius'), FX.ice);
          for (const enemy of enemiesOf(c, point, c.v('explosion_radius'))) {
            spellDamage(c, enemy, c.v('damage'));
            status(c, enemy, 'slow', c.v('slow_duration'), slowStats(c.v('movespeed_slow'), c.v('attack_slow')));
          }
        },
      });
    },
  },

  // ---- Zeus ----
  zuus_arc_lightning: {
    cast: 'unit',
    hit(c) {
      chain(c, c.target, c.v('jump_count') + 1, c.v('radius'), c.v('jump_delay'), FX.bolt, (enemy) => {
        spellDamage(c, enemy, c.v('arc_damage'));
      });
    },
  },
  zuus_lightning_bolt: {
    cast: 'unit',
    hit(c) {
      fxLine(c, { x: c.target.x, y: c.target.y - 400 }, c.target, FX.bolt);
      spellDamage(c, c.target, c.v('damage'));
      stun(c, c.target, c.v('ministun_duration'));
    },
  },
  zuus_heavenly_jump: {
    cast: 'none',
    aoe: 'range',
    hit(c) {
      const enemy = nearestEnemy(c.sim, c.caster, c.v('range'));
      if (enemy) {
        fxLine(c, c.caster, enemy, FX.bolt);
        spellDamage(c, enemy, c.v('damage'));
        status(c, enemy, 'slow', c.v('duration'), slowStats(c.v('move_slow'), c.v('aspd_slow')));
      }
      const hop = c.v('hop_distance');
      knockUnit(c.caster, c.caster.x + Math.cos(c.caster.facing) * hop, c.caster.y + Math.sin(c.caster.facing) * hop, c.v('hop_duration'));
    },
  },
  zuus_lightning_hands: {
    cast: 'toggle',
    maxLevel: 1,
    stats: (c) => (c.ability.autocast ? { attackSpeed: c.v('attack_speed_bonus') } : {}),
    onAttackLanded(c, target) {
      if (!c.ability.autocast) return;
      const arc = borrowAbility(c, 'zuus_arc_lightning');
      const damage = arc.v('arc_damage') * c.v('arc_lightning_damage_pct') / 100;
      chain(arc, target, arc.v('jump_count') + 1, arc.v('radius'), arc.v('jump_delay'), FX.bolt, (enemy) => {
        spellDamage(arc, enemy, damage);
      });
    },
  },
  zuus_thundergods_wrath: {
    cast: 'none',
    ult: true,
    hit(c) {
      // Enemy heroes only, wherever they are.
      for (const enemy of enemiesOf(c, c.caster, Infinity)) {
        if (enemy.kind !== 'hero') continue;
        fxLine(c, { x: enemy.x, y: enemy.y - 400 }, enemy, FX.bolt);
        spellDamage(c, enemy, c.v('damage'));
      }
    },
  },

  // ---- Skywrath Mage ----
  skywrath_mage_arcane_bolt: {
    cast: 'unit',
    projectile: 'bolt_speed',
    shard: 'Salen 3 rayos: el tuyo y dos más a enemigos cerca del objetivo.',
    extraTargets(c) {
      if (!hasShard(c.caster)) return [];
      return enemiesOf(c, c.target, c.v('extra_bolt_search_radius')).filter((enemy) => enemy !== c.target)
        .sort((a, b) => (b.kind === 'hero') - (a.kind === 'hero')).slice(0, ARCANE_BOLT_SHARD_EXTRA);
    },
    hit(c) {
      spellDamage(c, c.target, c.v('bolt_damage') + c.v('int_multiplier') * (c.caster.baseStats.int || 0));
    },
  },
  skywrath_mage_concussive_shot: {
    cast: 'none',
    aoe: 'launch_radius',
    hit(c) {
      // Flies to the closest enemy, heroes first.
      const pool = enemiesOf(c, c.caster, c.v('launch_radius')).sort((a, b) => distance(c.caster, a) - distance(c.caster, b));
      const target = pool.find((enemy) => enemy.kind === 'hero') || pool[0];
      if (!target) return;
      c.sim.projectiles.push({
        x: c.caster.x,
        y: c.caster.y,
        fromId: c.caster.id,
        spell: c.ability.key,
        targetId: target.id,
        speed: c.v('speed'),
        onHit: (hitTarget) => {
          fxRing(c, hitTarget, c.v('slow_radius'), FX.arcane);
          for (const enemy of enemiesOf(c, hitTarget, c.v('slow_radius'))) {
            spellDamage(c, enemy, c.v('damage'));
            status(c, enemy, 'slow', c.v('slow_duration'), slowStats(c.v('movement_speed_pct')));
          }
        },
      });
    },
  },
  skywrath_mage_ancient_seal: {
    cast: 'unit',
    hit(c) {
      status(c, c.target, 'seal', c.v('seal_duration'), { flags: ['silenced'], stats: { magicResist: neg(c.v('resist_debuff')) } });
    },
  },
  skywrath_mage_mystic_flare: {
    cast: 'point',
    aoe: 'radius',
    ult: true,
    scepter: 'Cae una segunda columna sobre otro enemigo a 500 o menos del primero.',
    hit(c) {
      mysticFlareAt(c, c.point);
      if (!hasScepter(c.caster)) return;
      // Heroes first, as in Dota.
      const others = enemiesOf(c, c.point, MYSTIC_FLARE_SCEPTER_RADIUS).filter((enemy) => distance(enemy, c.point) > c.v('radius'));
      const heroes = others.filter((enemy) => enemy.kind === 'hero');
      const pool = heroes.length ? heroes : others;
      if (!pool.length) return;
      const second = pool[Math.floor(c.sim.rng() * pool.length)];
      mysticFlareAt(c, { x: second.x, y: second.y });
    },
  },

  // ---- Pudge ----
  pudge_meat_hook: {
    cast: 'point',
    shard: 'No se frena en el primero: engancha y trae a todos los que toca.',
    // Flies straight to the end of its range and drags back the first one it catches.
    hit(c) {
      straightShot(c, c.point, { speed: c.v('hook_speed'), radius: c.v('hook_width'), range: c.v('abilitycastrange'), color: FX.steel, kind: 'rope' }, (enemy) => {
        spellDamage(c, enemy, c.v('damage'), 'pure');
        const stops = !hasShard(c.caster);
        if (enemy.dead) return stops;
        const time = distance(c.caster, enemy) / c.v('hook_speed');
        pullTo(c.caster, enemy, time);
        // The chain stays on while it drags.
        const angle = Math.atan2(enemy.y - c.caster.y, enemy.x - c.caster.x);
        addZone(c.sim, { x: enemy.x, y: enemy.y, followId: enemy.id, radius: 0, duration: time, interval: Infinity, color: FX.steel, shot: { angle, owner: c.caster, kind: 'rope' } });
        return stops;
      });
    },
  },
  pudge_rot: {
    cast: 'toggle',
    // Our rule: it only works with somebody close, takes from you half of what it does, and never kills you.
    onStep(c, dt) {
      const { ability, caster } = c;
      if (!ability.autocast || caster.flags.stunned) return;
      const tick = c.v('rot_tick');
      ability.rotTimer = (ability.rotTimer || 0) + dt;
      if (ability.rotTimer < tick) return;
      ability.rotTimer = 0;
      const enemies = enemiesOf(c, caster, c.v('rot_radius'));
      if (!enemies.length) return;
      ability.rotRing = ((ability.rotRing || 0) + 1) % 4;
      if (ability.rotRing === 1) fxRing(c, caster, c.v('rot_radius'), FX.poison);
      for (const enemy of enemies) {
        spellDamage(c, enemy, c.v('rot_damage') * tick);
        status(c, enemy, 'slow', 0.5, slowStats(c.v('rot_slow')));
      }
      const own = c.v('rot_damage') * tick * ROT_SELF_DAMAGE * (1 - caster.stats.magicResist / 100);
      caster.hp = Math.max(Math.min(caster.hp, 1), caster.hp - own);
    },
  },
  pudge_flesh_heap: {
    cast: 'none',
    // Our version: strength for good, and a tougher skin for a while when used.
    stats: (c) => ({ str: c.v('damage_block') }),
    hit(c) {
      status(c, c.caster, 'hide', c.v('duration'), { stats: { damageTakenPct: neg(c.v('damage_block')) } });
    },
  },
  pudge_dismember: {
    cast: 'unit',
    ult: true,
    scepter: 'Te cura el doble de lo que lastima.',
    hit(c) {
      const { target, caster } = c;
      const tick = c.v('abilitychanneltime') / c.v('ticks');
      stun(c, target, tick + 0.1);
      caster.channel = addZone(c.sim, {
        x: caster.x,
        y: caster.y,
        followId: caster.id,
        channelOf: caster.id,
        radius: 60,
        duration: c.v('abilitychanneltime'),
        interval: tick,
        run: (zone) => {
          if (target.dead) {
            zone.duration = 0;
            return;
          }
          stun(c, target, tick + 0.1);
          const amount = c.v('dismember_damage') + c.v('strength_damage') * (caster.stats.str || 0);
          healUnit(caster, spellDamage(c, target, amount) * (hasScepter(caster) ? 2 : 1));
        },
      });
    },
  },

  // ---- Tidehunter ----
  tidehunter_gush: {
    cast: 'unit',
    projectile: 'projectile_speed',
    scepter: `Salpica: también les pega a los enemigos a ${GUSH_SCEPTER_RADIUS} o menos del objetivo.`,
    hit(c) {
      const stats = Object.assign({ armor: neg(c.v('negative_armor')) }, slowStats(c.v('movement_speed')).stats);
      const wet = hasScepter(c.caster) ? enemiesOf(c, c.target, GUSH_SCEPTER_RADIUS) : [c.target];
      if (wet.length > 1) fxRing(c, c.target, GUSH_SCEPTER_RADIUS, FX.water);
      for (const enemy of wet) {
        spellDamage(c, enemy, c.v('gush_damage'));
        status(c, enemy, 'wet', c.v('abilityduration'), { stats });
      }
    },
  },
  tidehunter_kraken_shell: {
    cast: 'none',
    stats: (c) => ({ damageBlock: c.v('damage_reduction') }),
    hit(c) {
      status(c, c.caster, 'shell', c.v('active_duration'), { stats: { damageBlock: c.v('damage_reduction') } });
    },
  },
  tidehunter_anchor_smash: {
    cast: 'none',
    aoe: 'additional_range',
    shard: `También los frena un ${SMASH_SHARD_SLOW}%.`,
    hit(c) {
      const reach = c.v('additional_range') + c.caster.radius;
      fxRing(c, c.caster, reach, FX.steel);
      for (const enemy of enemiesOf(c, c.caster, reach)) {
        const slow = hasShard(c.caster) ? slowStats(SMASH_SHARD_SLOW).stats : {};
        status(c, enemy, 'weak', c.v('reduction_duration'), { stats: Object.assign({ damagePct: neg(c.v('damage_reduction')) }, slow) });
        landAttack(c.sim, c.caster, enemy, { damage: attackDamageOf(c.caster) + c.v('attack_damage') });
      }
    },
  },
  tidehunter_ravage: {
    cast: 'none',
    aoe: 'radius',
    ult: true,
    // The wave grows from the caster: the further away, the later it hits.
    hit(c) {
      const center = { x: c.caster.x, y: c.caster.y };
      const rings = 5;
      for (let i = 1; i <= rings; i++) {
        const radius = c.v('radius') * i / rings;
        after(c.sim, radius / c.v('speed') * 0.5, () => fxRing(c, center, radius, FX.water));
      }
      for (const enemy of enemiesOf(c, center, c.v('radius'))) {
        after(c.sim, distance(center, enemy) / c.v('speed'), () => {
          if (enemy.dead) return;
          spellDamage(c, enemy, c.dmg());
          stun(c, enemy, c.v('duration'));
        });
      }
    },
  },

  // ---- Juggernaut ----
  juggernaut_blade_fury: {
    cast: 'none',
    aoe: 'blade_fury_radius',
    shard: `Mientras girás caminás ${FURY_SHARD_SPEED}% más rápido.`,
    hit(c) {
      const tick = c.v('blade_fury_damage_tick');
      const stats = hasShard(c.caster) ? { moveSpeedPct: FURY_SHARD_SPEED } : {};
      status(c, c.caster, 'spin', c.v('duration'), { flags: ['immune'], stats });
      addZone(c.sim, {
        x: c.caster.x,
        y: c.caster.y,
        followId: c.caster.id,
        radius: c.v('blade_fury_radius'),
        duration: c.v('duration'),
        interval: tick,
        color: FX.fire,
        run: (zone) => {
          for (const enemy of enemiesOf(c, zone, c.v('blade_fury_radius'))) spellDamage(c, enemy, c.v('blade_fury_damage') * tick);
        },
      });
    },
  },
  juggernaut_healing_ward: {
    cast: 'none',
    // Our version: a bonfire that stays where you light it.
    hit(c) {
      const tick = 0.5;
      const radius = c.v('healing_ward_aura_radius');
      addZone(c.sim, {
        x: c.caster.x,
        y: c.caster.y,
        radius,
        duration: c.v('abilityduration'),
        interval: tick,
        color: FX.heal,
        run: (zone) => {
          if (!c.caster.dead && distance(zone, c.caster) <= radius) {
            healUnit(c.caster, c.caster.stats.maxHp * c.v('healing_ward_heal_amount') / 100 * tick);
          }
        },
      });
    },
  },
  juggernaut_blade_dance: {
    cast: 'passive',
    onAttackStart(c, target, attack) {
      if (c.sim.rng() * 100 >= c.v('blade_dance_crit_chance')) return;
      attack.damage *= c.v('blade_dance_crit_mult') / 100;
      attack.crit = true;
    },
  },
  juggernaut_omni_slash: {
    cast: 'unit',
    ult: true,
    scepter: `Dura ${OMNI_SCEPTER_TIME} segundo más.`,
    // Jumps from one enemy to another, hitting each time; nothing hurts it meanwhile.
    hit(c) {
      const { caster, sim } = c;
      const slash = (enemy) => {
        const from = { x: caster.x, y: caster.y };
        teleportNextTo(caster, enemy);
        fxLine(c, from, enemy, FX.steel);
        const attack = { damage: attackDamageOf(caster) + c.v('bonus_damage') };
        runHooks(sim, caster, 'onAttackStart', enemy, attack);
        landAttack(sim, caster, enemy, attack);
      };
      const interval = Math.max(0.1, caster.stats.attackInterval / c.v('attack_rate_multiplier'));
      slash(c.target);
      status(c, caster, 'slashes', c.v('duration') + (hasScepter(caster) ? OMNI_SCEPTER_TIME : 0), {
        flags: ['immune'],
        stats: { damageTakenPct: -100 },
        tick: {
          interval,
          run(mod) {
            const near = enemiesOf(c, caster, c.v('omni_slash_radius'));
            if (near.length) slash(near[Math.floor(sim.rng() * near.length)]);
            else mod.duration = 0;
          },
        },
      });
    },
  },

  // ---- Ursa ----
  ursa_earthshock: {
    cast: 'none',
    aoe: 'shock_radius',
    shard: `También aturde ${String(SHOCK_SHARD_STUN).replace('.', ',')} s.`,
    hit(c) {
      const { caster } = c;
      const hop = c.v('hop_distance') / 2;
      knockUnit(caster, caster.x + Math.cos(caster.facing) * hop, caster.y + Math.sin(caster.facing) * hop, c.v('hop_duration'), () => {
        fxRing(c, caster, c.v('shock_radius'), FX.earth);
        for (const enemy of enemiesOf(c, caster, c.v('shock_radius'))) {
          spellDamage(c, enemy, c.dmg());
          status(c, enemy, 'slow', c.v('abilityduration'), slowStats(c.v('movement_slow')));
          if (hasShard(caster)) stun(c, enemy, SHOCK_SHARD_STUN);
        }
      });
    },
  },
  ursa_overpower: {
    cast: 'none',
    hit(c) {
      const mod = status(c, c.caster, 'claws', c.v('abilityduration'), { stats: { attackSpeed: c.v('attack_speed_bonus_pct') } });
      if (mod) mod.left = c.v('max_attacks');
    },
    onAttackLanded(c) {
      const mod = findMod(c.caster, 'ursa_overpower:claws');
      if (mod && --mod.left <= 0) removeMod(c.caster, mod.id);
    },
  },
  ursa_fury_swipes: {
    cast: 'passive',
    onAttackStart(c, target, attack) {
      const wounds = findMod(target, 'ursa_fury_swipes:wounds');
      if (wounds) attack.damage += wounds.stacks * c.v('damage_per_stack');
    },
    onAttackLanded(c, target) {
      if (!target.dead) status(c, target, 'wounds', c.v('bonus_reset_time'), { maxStacks: FURY_SWIPES_MAX, stats: {} });
    },
  },
  ursa_enrage: {
    cast: 'none',
    ult: true,
    scepter: `Mientras dura, tus golpes te curan un ${RAGE_SCEPTER_LIFESTEAL}% del daño que hacen.`,
    hit(c) {
      const stats = { damageTakenPct: neg(c.v('damage_reduction')) };
      if (hasScepter(c.caster)) stats.lifesteal = RAGE_SCEPTER_LIFESTEAL;
      status(c, c.caster, 'rage', c.v('duration'), { stats });
    },
  },

  // ---- Lina ----
  lina_dragon_slave: {
    cast: 'point',
    hit(c) {
      straightShot(c, c.point, { speed: c.v('dragon_slave_speed'), radius: c.v('dragon_slave_width_end'), range: c.v('dragon_slave_distance'), color: FX.fire }, (enemy) => {
        spellDamage(c, enemy, c.v('dragon_slave_damage'));
      });
    },
  },
  lina_light_strike_array: {
    cast: 'point',
    aoe: 'light_strike_array_aoe',
    shard: 'Cae dos veces en el mismo lugar.',
    hit(c) {
      const radius = c.v('light_strike_array_aoe');
      const delay = c.v('light_strike_array_delay_time');
      const falls = hasShard(c.caster) ? 2 : 1;
      addZone(c.sim, {
        x: c.point.x,
        y: c.point.y,
        radius,
        duration: delay * falls,
        interval: delay,
        color: FX.fire,
        run: (zone) => {
          fxRing(c, zone, radius, FX.fire);
          for (const enemy of enemiesOf(c, zone, radius)) {
            spellDamage(c, enemy, c.v('light_strike_array_damage'));
            stun(c, enemy, c.v('light_strike_array_stun_duration'));
          }
        },
      });
    },
  },
  lina_fiery_soul: {
    cast: 'passive',
    onCast(c) {
      status(c, c.caster, 'soul', c.v('fiery_soul_stack_duration'), {
        maxStacks: c.v('fiery_soul_max_stacks'),
        stats: { attackSpeed: c.v('fiery_soul_attack_speed_bonus'), moveSpeedPct: c.v('fiery_soul_move_speed_bonus') },
      });
    },
  },
  lina_laguna_blade: {
    cast: 'unit',
    ult: true,
    scepter: 'Atraviesa: también les pega a los enemigos que están en el camino.',
    hit(c) {
      fxLine(c, c.caster, c.target, FX.fire);
      const from = { x: c.caster.x, y: c.caster.y };
      const crossed = hasScepter(c.caster) ? enemiesOf(c, from, distance(from, c.target)).filter((enemy) => enemy !== c.target && lineDistance(from, c.target, enemy) <= LAGUNA_SCEPTER_WIDTH + enemy.radius) : [];
      after(c.sim, c.v('damage_delay'), () => {
        for (const enemy of [c.target, ...crossed]) if (!enemy.dead) spellDamage(c, enemy, c.v('damage'));
      });
    },
  },

  // ---- Lich ----
  lich_frost_nova: {
    cast: 'unit',
    aoe: 'radius',
    hit(c) {
      fxRing(c, c.target, c.v('radius'), FX.ice);
      const center = { x: c.target.x, y: c.target.y };
      spellDamage(c, c.target, c.v('damage'));
      for (const enemy of enemiesOf(c, center, c.v('radius'))) {
        spellDamage(c, enemy, c.v('aoe_damage'));
        status(c, enemy, 'slow', c.v('abilityduration'), slowStats(c.v('slow_movement_speed'), c.v('slow_attack_speed_primary')));
      }
    },
  },
  lich_frost_shield: {
    cast: 'ally',
    shard: `Cada pulso te cura un ${SHIELD_SHARD_HEAL}% de la vida.`,
    hit(c) {
      const { caster } = c;
      status(c, caster, 'shield', c.v('duration'), {
        stats: { damageTakenPct: neg(c.v('damage_reduction')) },
        tick: {
          interval: c.v('interval'),
          run() {
            if (hasShard(caster)) healUnit(caster, caster.stats.maxHp * SHIELD_SHARD_HEAL / 100);
            fxRing(c, caster, c.v('radius'), FX.ice);
            for (const enemy of enemiesOf(c, caster, c.v('radius'))) {
              spellDamage(c, enemy, c.v('damage'));
              status(c, enemy, 'slow', c.v('slow_duration'), slowStats(c.v('movement_slow')));
            }
          },
        },
      });
    },
  },
  lich_sinister_gaze: {
    cast: 'unit',
    // Channeled: the target cannot look away and walks up; meanwhile you get mana back.
    hit(c) {
      const { caster, target } = c;
      const tick = 0.1;
      const total = c.v('abilitychanneltime');
      const share = tick / total;
      const step = { x: (caster.x - target.x) * c.v('destination') / 100 * share, y: (caster.y - target.y) * c.v('destination') / 100 * share };
      stun(c, target, tick * 2);
      caster.channel = addZone(c.sim, {
        x: caster.x,
        y: caster.y,
        followId: caster.id,
        channelOf: caster.id,
        radius: 60,
        duration: total,
        interval: tick,
        run: (zone) => {
          if (target.dead) {
            zone.duration = 0;
            return;
          }
          if (stun(c, target, tick * 2)) {
            target.x += step.x;
            target.y += step.y;
          }
          caster.mana = Math.min(caster.stats.maxMana, caster.mana + caster.stats.maxMana * c.v('mana_drain') / 100 * share);
        },
      });
    },
  },
  lich_chain_frost: {
    cast: 'unit',
    ult: true,
    scepter: `Rebota ${FROST_SCEPTER_JUMPS} veces más.`,
    // Unlike the other chains, it can come back to someone it already hit.
    hit(c) {
      const roll = (from, target, n) => {
        c.sim.projectiles.push({
          x: from.x,
          y: from.y,
          fromId: c.caster.id,
          spell: c.ability.key,
          targetId: target.id,
          speed: c.v(n === 0 ? 'initial_projectile_speed' : 'projectile_speed'),
          onHit: (enemy) => {
            spellDamage(c, enemy, c.v('damage') + c.v('bonus_jump_damage') * n);
            status(c, enemy, 'slow', c.v('slow_duration'), slowStats(c.v('slow_movement_speed'), c.v('slow_attack_speed')));
            if (n >= c.v('jumps') + (hasScepter(c.caster) ? FROST_SCEPTER_JUMPS : 0)) return;
            const next = nearestEnemy(c.sim, { x: enemy.x, y: enemy.y, team: c.caster.team }, c.v('jump_range'), new Set([enemy.id]));
            if (next) roll(enemy, next, n + 1);
          },
        });
      };
      roll(c.caster, c.target, 0);
    },
  },

  // ---- Tiny ----
  tiny_avalanche: {
    cast: 'point',
    aoe: 'radius',
    hit(c) {
      const radius = c.v('radius');
      const ticks = c.v('tick_count');
      addZone(c.sim, {
        x: c.point.x,
        y: c.point.y,
        radius,
        duration: c.v('total_duration'),
        interval: c.v('tick_interval'),
        color: FX.earth,
        run: (zone) => {
          fxRing(c, zone, radius * 0.7, FX.earth);
          for (const enemy of enemiesOf(c, zone, radius)) {
            spellDamage(c, enemy, c.v('avalanche_damage') / ticks);
            stun(c, enemy, c.v('stun_duration'));
          }
        },
      });
    },
  },
  tiny_toss: {
    cast: 'unit',
    scepter: `El que cae y los de alrededor quedan aturdidos ${TOSS_SCEPTER_STUN} s.`,
    // Our version: with nobody else at hand, the target itself goes up and comes down.
    hit(c) {
      const { caster, target } = c;
      const thrown = enemiesOf(c, caster, c.v('grab_radius')).filter((enemy) => enemy !== target)
        .sort((a, b) => distance(caster, a) - distance(caster, b))[0] || target;
      const time = c.v('duration');
      const land = () => {
        fxRing(c, thrown, c.v('radius'), FX.earth);
        for (const enemy of enemiesOf(c, thrown, c.v('radius'))) {
          spellDamage(c, enemy, c.v('toss_damage'));
          if (hasScepter(caster)) stun(c, enemy, TOSS_SCEPTER_STUN);
        }
      };
      stun(c, thrown, time);
      knockUnit(thrown, target.x, target.y, time, land);
    },
  },
  tiny_tree_grab: {
    cast: 'none',
    shard: `Te dura ${TREE_SHARD_BLOWS} golpes más.`,
    // Our version: the log comes from nowhere, so it does not depend on a tree close by.
    hit(c) {
      const mod = status(c, c.caster, 'log', 30, { stats: { damage: c.v('bonus_damage'), attackRange: TREE_REACH } });
      if (mod) mod.left = c.v('attack_count') + (hasShard(c.caster) ? TREE_SHARD_BLOWS : 0);
    },
    onAttackLanded(c, target, attack) {
      const mod = findMod(c.caster, 'tiny_tree_grab:log');
      if (!mod) return;
      fxRing(c, target, c.v('splash_width'), FX.earth);
      for (const enemy of enemiesOf(c, target, c.v('splash_width'))) {
        if (enemy !== target) applyDamage(c.sim, c.caster, enemy, attack.damage * c.v('splash_pct') / 100, 'physical', c.ability.key);
      }
      if (--mod.left <= 0) removeMod(c.caster, mod.id);
    },
  },
  tiny_grow: {
    cast: 'passive',
    ult: true,
    stats: (c) => ({ damage: c.v('bonus_damage'), armor: c.v('bonus_armor'), attackSpeed: neg(c.v('attack_speed_reduction')), moveSpeed: c.v('move_speed') }),
  },

  // ---- Dragon Knight ----
  dragon_knight_breathe_fire: {
    cast: 'point',
    shard: `Los deja quemándose: otro ${BREATH_SHARD_BURN}% del daño en ${BREATH_BURN_TIME} segundos.`,
    hit(c) {
      const damage = c.v('damage');
      straightShot(c, c.point, { speed: c.v('speed'), radius: c.v('end_radius') * 0.7, range: c.v('range'), color: FX.fire }, (enemy) => {
        spellDamage(c, enemy, damage);
        status(c, enemy, 'scorched', c.v('duration'), { stats: { damagePct: neg(c.v('reduction')) } });
        if (hasShard(c.caster)) status(c, enemy, 'burn', BREATH_BURN_TIME, { stats: {}, tick: dot(c, damage * BREATH_SHARD_BURN / 100 / BREATH_BURN_TIME) });
      });
    },
  },
  dragon_knight_dragon_tail: {
    cast: 'unit',
    hit(c) {
      fxRing(c, c.target, 90, FX.steel);
      spellDamage(c, c.target, c.v('damage'));
      stun(c, c.target, c.v('stun_duration'));
    },
  },
  dragon_knight_dragon_blood: {
    cast: 'passive',
    stats: (c) => ({ hpRegen: c.v('health_regen'), armor: c.v('armor') }),
  },
  dragon_knight_elder_dragon_form: {
    cast: 'none',
    ult: true,
    scepter: `Dura ${DRAGON_SCEPTER_TIME} segundos más.`,
    // form: the body it is drawn with meanwhile (data/looks.json).
    hit(c) {
      fxRing(c, c.caster, 260, FX.fire);
      status(c, c.caster, 'dragon', c.v('duration') + (hasScepter(c.caster) ? DRAGON_SCEPTER_TIME : 0), {
        form: 'dragon',
        stats: { damage: c.v('bonus_attack_damage'), attackRange: c.v('bonus_attack_range'), projectileSpeed: DRAGON_FIREBALL_SPEED, moveSpeed: c.v('bonus_movement_speed') },
      });
    },
    onAttackLanded(c, target, attack) {
      if (!findMod(c.caster, 'dragon_knight_elder_dragon_form:dragon')) return;
      const radius = c.v('ranged_splash_radius');
      fxRing(c, target, radius, FX.fire);
      for (const enemy of enemiesOf(c, target, radius)) {
        if (enemy !== target) applyDamage(c.sim, c.caster, enemy, attack.damage * c.v('ranged_splash_damage_pct') / 100, 'physical', c.ability.key);
        if (!enemy.dead) status(c, enemy, 'burn', c.v('corrosive_duration'), { stats: {}, tick: dot(c, c.v('corrosive_damage_per_second')) });
      }
    },
  },

  // ---- Drow Ranger ----
  drow_ranger_frost_arrows: {
    cast: 'toggle',
    onAttackStart(c, target, attack) {
      const cost = abilityManaCost(c.ability, c.caster);
      if (!c.ability.autocast || c.caster.mana < cost) return;
      c.caster.mana -= cost;
      attack.damage += c.v('damage');
      attack.frost = true;
    },
    onAttackLanded(c, target, attack) {
      if (attack.frost && !target.dead) status(c, target, 'frost', c.v('abilityduration'), slowStats(c.v('frost_arrows_movement_speed')));
    },
  },
  drow_ranger_multishot: {
    cast: 'point',
    scepter: `${MULTISHOT_SCEPTER_WAVES} tandas de flechas más en el mismo tiempo.`,
    // Channeled. Each arrow stops at the first enemy it meets.
    hit(c) {
      const { caster } = c;
      const waves = c.v('wave_count') + (hasScepter(caster) ? MULTISHOT_SCEPTER_WAVES : 0);
      const arrows = c.v('arrow_count_per_wave');
      const middle = Math.atan2(c.point.y - caster.y, c.point.x - caster.x);
      const spread = c.v('arrow_angle') * Math.PI / 180;
      const total = c.v('abilitychanneltime');
      caster.channel = addZone(c.sim, {
        x: caster.x,
        y: caster.y,
        followId: caster.id,
        channelOf: caster.id,
        radius: 60,
        duration: total,
        interval: total / waves,
        run: () => {
          for (let i = 0; i < arrows; i++) {
            const angle = middle - spread / 2 + spread * i / (arrows - 1);
            const aim = { x: caster.x + Math.cos(angle) * 100, y: caster.y + Math.sin(angle) * 100 };
            straightShot(c, aim, { speed: c.v('arrow_speed'), radius: c.v('arrow_width') / 2, range: caster.stats.attackRange + c.v('arrow_range_base'), color: FX.ice, kind: 'arrow' }, (enemy) => {
              applyDamage(c.sim, caster, enemy, attackDamageOf(caster) * c.v('arrow_damage_pct') / 100, 'physical', c.ability.key);
              return true;
            });
          }
        },
      });
    },
  },
  drow_ranger_wave_of_silence: {
    cast: 'point',
    shard: `También los lastima: ${GUST_SHARD_DAMAGE} de daño.`,
    hit(c) {
      const from = { x: c.caster.x, y: c.caster.y };
      const reach = c.v('wave_length');
      straightShot(c, c.point, { speed: c.v('wave_speed'), radius: c.v('wave_width') / 2, range: reach, color: FX.ice }, (enemy) => {
        // The closer it was, the further it flies.
        const push = c.v('knockback_distance_max') * Math.max(0, 1 - distance(from, enemy) / (reach + 200));
        if (hasShard(c.caster)) spellDamage(c, enemy, GUST_SHARD_DAMAGE);
        if (enemy.dead) return;
        knockAway(enemy, from, push, c.v('knockback_duration'));
        status(c, enemy, 'hush', c.v('silence_duration'), { flags: ['silenced'], stats: {} });
      });
    },
  },
  drow_ranger_marksmanship: {
    cast: 'passive',
    ult: true,
    onAttackStart(c, target, attack) {
      if (c.sim.rng() * 100 < c.v('chance')) attack.pierce = true;
    },
    onAttackLanded(c, target, attack) {
      if (!attack.pierce || target.dead) return;
      fxRing(c, target, 60, FX.ice);
      applyDamage(c.sim, c.caster, target, c.v('bonus_damage'), 'pure', c.ability.key);
    },
  },

  // ---- Queen of Pain ----
  queenofpain_shadow_strike: {
    cast: 'unit',
    projectile: 'projectile_speed',
    hit(c) {
      const every = c.v('damage_interval');
      spellDamage(c, c.target, c.v('strike_damage'));
      status(c, c.target, 'venom', c.v('duration'), {
        stats: { moveSpeedPct: neg(c.v('movement_slow')) },
        tick: dot(c, c.v('duration_damage') / every, 'magical', every),
      });
    },
  },
  queenofpain_blink: {
    cast: 'point',
    hit(c) {
      const { caster } = c;
      const gap = distance(caster, c.point);
      const share = Math.min(1, abilityCastRange(c.ability) / Math.max(1, gap));
      fxRing(c, caster, 70, FX.arcane);
      caster.x += (c.point.x - caster.x) * share;
      caster.y += (c.point.y - caster.y) * share;
      fxRing(c, caster, 70, FX.arcane);
    },
  },
  queenofpain_scream_of_pain: {
    cast: 'none',
    aoe: 'area_of_effect',
    shard: `Te cura un ${SCREAM_SHARD_HEAL}% de la vida por cada enemigo que alcanza.`,
    hit(c) {
      const center = { x: c.caster.x, y: c.caster.y };
      const reach = c.v('area_of_effect');
      for (const share of [0.35, 0.7, 1]) after(c.sim, reach * share / c.v('projectile_speed') * 0.5, () => fxRing(c, center, reach * share, FX.arcane));
      for (const enemy of enemiesOf(c, center, reach)) {
        after(c.sim, distance(center, enemy) / c.v('projectile_speed'), () => {
          if (enemy.dead) return;
          spellDamage(c, enemy, c.v('damage'));
          if (hasShard(c.caster)) healUnit(c.caster, c.caster.stats.maxHp * SCREAM_SHARD_HEAL / 100);
        });
      }
    },
  },
  queenofpain_sonic_wave: {
    cast: 'point',
    ult: true,
    scepter: `Hace ${SONIC_SCEPTER_BONUS}% más de daño.`,
    hit(c) {
      const from = { x: c.caster.x, y: c.caster.y };
      const damage = c.v('damage') * (hasScepter(c.caster) ? 1 + SONIC_SCEPTER_BONUS / 100 : 1);
      straightShot(c, c.point, { speed: c.v('speed'), radius: c.v('final_aoe'), range: c.v('distance'), color: FX.arcane }, (enemy) => {
        spellDamage(c, enemy, damage, 'pure');
        if (!enemy.dead) knockAway(enemy, from, c.v('knockback_distance') / 2, c.v('knockback_duration') / 2);
      });
    },
  },

  // ---- Earthshaker ----
  earthshaker_fissure: {
    cast: 'point',
    shard: `Vuelve a temblar ${FISSURE_SHARD_DELAY} segundo después.`,
    hit(c) {
      const from = { x: c.caster.x, y: c.caster.y };
      const angle = Math.atan2(c.point.y - from.y, c.point.x - from.x);
      const reach = abilityCastRange(c.ability);
      const to = { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach };
      const width = c.v('fissure_radius') / 2;
      const crack = () => {
        for (let i = 1; i <= 7; i++) fxRing(c, { x: from.x + (to.x - from.x) * i / 7, y: from.y + (to.y - from.y) * i / 7 }, width, FX.earth);
        for (const enemy of enemiesOf(c, from, reach + width)) {
          if (lineDistance(from, to, enemy) > width + enemy.radius) continue;
          spellDamage(c, enemy, c.v('fissure_damage'));
          stun(c, enemy, c.v('stun_duration'));
        }
      };
      crack();
      if (hasShard(c.caster)) after(c.sim, FISSURE_SHARD_DELAY, crack);
    },
  },
  earthshaker_enchant_totem: {
    cast: 'none',
    hit(c) {
      status(c, c.caster, 'totem', c.v('abilityduration'), { stats: { damagePct: c.v('totem_damage_percentage'), attackRange: c.v('bonus_attack_range') } });
    },
    onAttackLanded(c, target) {
      if (!findMod(c.caster, 'earthshaker_enchant_totem:totem')) return;
      fxRing(c, target, 110, FX.earth);
      removeMod(c.caster, 'earthshaker_enchant_totem:totem');
    },
  },
  earthshaker_aftershock: {
    cast: 'passive',
    onCast(c) {
      const radius = c.v('aftershock_range');
      fxRing(c, c.caster, radius, FX.earth);
      for (const enemy of enemiesOf(c, c.caster, radius)) {
        spellDamage(c, enemy, c.v('aftershock_damage'));
        stun(c, enemy, c.v('abilityduration'));
      }
    },
  },
  earthshaker_echo_slam: {
    cast: 'none',
    aoe: 'echo_slam_damage_range',
    ult: true,
    scepter: `Los ecos hacen ${ECHO_SCEPTER_BONUS}% más de daño.`,
    hit(c) {
      const radius = c.v('echo_slam_damage_range');
      const enemies = enemiesOf(c, c.caster, radius);
      const echoes = Math.min(ECHO_LIMIT, enemies.length) * (hasScepter(c.caster) ? 1 + ECHO_SCEPTER_BONUS / 100 : 1);
      fxRing(c, c.caster, radius, FX.earth);
      for (const enemy of enemies) {
        fxRing(c, enemy, 90, FX.earth);
        spellDamage(c, enemy, c.v('echo_slam_initial_damage') + c.v('echo_slam_echo_damage') * echoes);
      }
    },
  },

  // ---- Bristleback ----
  bristleback_viscous_nasal_goo: {
    cast: 'unit',
    projectile: 'goo_speed',
    scepter: `Salpica a todos los enemigos a ${GOO_SCEPTER_RADIUS} o menos del objetivo.`,
    hit(c) {
      const targets = hasScepter(c.caster) ? enemiesOf(c, c.target, GOO_SCEPTER_RADIUS) : [c.target];
      for (const enemy of targets) {
        status(c, enemy, 'goo', c.v('goo_duration'), { maxStacks: c.v('stack_limit'), stats: { armor: neg(c.v('armor_per_stack')), moveSpeedPct: neg(c.v('move_slow_per_stack')) } });
      }
    },
  },
  bristleback_quill_spray: {
    cast: 'none',
    aoe: 'radius',
    shard: `Te cura un ${QUILL_SHARD_HEAL}% de la vida por cada enemigo que alcanza.`,
    hit(c) {
      const radius = c.v('radius');
      fxRing(c, c.caster, radius, FX.steel);
      fxRing(c, c.caster, radius / 2, FX.steel);
      for (const enemy of enemiesOf(c, c.caster, radius)) {
        const quills = findMod(enemy, 'bristleback_quill_spray:quills');
        applyDamage(c.sim, c.caster, enemy, Math.min(c.v('max_damage'), c.v('quill_base_damage') + c.v('quill_stack_damage') * (quills ? quills.stacks : 0)), 'physical', c.ability.key);
        if (!enemy.dead) status(c, enemy, 'quills', c.v('quill_stack_duration'), { maxStacks: 20, stats: {} });
        if (hasShard(c.caster)) healUnit(c.caster, c.caster.stats.maxHp * QUILL_SHARD_HEAL / 100);
      }
    },
  },
  bristleback_bristleback: {
    cast: 'passive',
    // Our version: the same from every side (nobody aims at your back here), and it carries its own quills.
    stats: (c) => ({ damageTakenPct: neg(c.v('side_damage_reduction')) }),
    onDamaged(c, source, dealt) {
      const { ability } = c;
      ability.taken = (ability.taken || 0) + dealt;
      if (ability.taken < c.v('quill_release_threshold')) return;
      ability.taken = 0;
      ABILITY_DEFS.bristleback_quill_spray.hit(borrowAbility(c, 'bristleback_quill_spray'));
    },
  },
  bristleback_warpath: {
    cast: 'passive',
    ult: true,
    onCast(c) {
      status(c, c.caster, 'warm', c.v('stack_duration'), { maxStacks: c.v('max_stacks'), stats: { damage: c.v('damage_per_stack'), moveSpeedPct: c.v('move_speed_per_stack') } });
    },
  },

  // ---- Mirana ----
  mirana_starfall: {
    cast: 'none',
    aoe: 'starfall_radius',
    scepter: 'Caen dos veces.',
    hit(c) {
      const fall = () => {
        if (c.caster.dead) return;
        const enemies = enemiesOf(c, c.caster, c.v('starfall_radius'));
        const nearest = nearestEnemy(c.sim, c.caster, c.v('starfall_radius'));
        const star = (enemy, damage) => {
          if (enemy.dead) return;
          fxRing(c, enemy, 60, FX.bolt);
          fxLine(c, { x: enemy.x - 60, y: enemy.y - 320 }, enemy, FX.bolt);
          spellDamage(c, enemy, damage);
        };
        for (const enemy of enemies) star(enemy, c.v('damage'));
        if (nearest) after(c.sim, 0.3, () => star(nearest, c.v('damage') * c.v('secondary_starfall_damage_percent') / 100));
      };
      fall();
      if (hasScepter(c.caster)) after(c.sim, STARFALL_SCEPTER_DELAY, fall);
    },
  },
  mirana_arrow: {
    cast: 'point',
    hit(c) {
      const from = { x: c.caster.x, y: c.caster.y };
      straightShot(c, c.point, { speed: c.v('arrow_speed'), radius: c.v('arrow_width') / 2, range: c.v('arrow_range'), color: FX.bolt, kind: 'arrow' }, (enemy) => {
        const share = Math.min(1, distance(from, enemy) / c.v('arrow_max_stunrange'));
        spellDamage(c, enemy, c.v('arrow_bonus_damage'));
        stun(c, enemy, Math.max(0.3, c.v('arrow_max_stun') * share));
        return true;
      });
    },
  },
  mirana_leap: {
    cast: 'point',
    charges: { count: 'max_charges', restore: 'charge_restore_time' },
    shard: `Al caer lastima a los que están cerca: ${LEAP_SHARD.damage} de daño.`,
    hit(c) {
      const { caster } = c;
      const reach = Math.min(c.v('leap_distance'), distance(caster, c.point));
      const angle = Math.atan2(c.point.y - caster.y, c.point.x - caster.x);
      knockUnit(caster, caster.x + Math.cos(angle) * reach, caster.y + Math.sin(angle) * reach, Math.max(0.1, reach / c.v('leap_speed')), () => {
        if (!hasShard(caster)) return;
        fxRing(c, caster, LEAP_SHARD.radius, FX.bolt);
        for (const enemy of enemiesOf(c, caster, LEAP_SHARD.radius)) spellDamage(c, enemy, LEAP_SHARD.damage);
      });
      status(c, caster, 'wind', c.v('leap_bonus_duration'), { stats: { moveSpeedPct: c.v('leap_speedbonus'), attackSpeed: c.v('leap_speedbonus_as') } });
    },
  },
  mirana_invis: {
    cast: 'none',
    ult: true,
    // Our version: nobody is invisible here, but blows miss you.
    hit(c) {
      fxRing(c, c.caster, 160, FX.bolt);
      status(c, c.caster, 'moon', c.v('duration'), { stats: { evasion: c.v('evasion') / 100, damagePct: c.v('bonus_outgoing_damage_pct'), moveSpeedPct: c.v('bonus_movement_speed') } });
    },
  },

  // ---- Necrophos ----
  necrolyte_death_pulse: {
    cast: 'none',
    aoe: 'area_of_effect',
    shard: 'Te cura el doble.',
    hit(c) {
      fxRing(c, c.caster, c.v('area_of_effect'), FX.poison);
      for (const enemy of enemiesOf(c, c.caster, c.v('area_of_effect'))) spellDamage(c, enemy, c.dmg());
      healUnit(c.caster, c.v('heal') * (hasShard(c.caster) ? PULSE_SHARD_HEAL : 1));
    },
  },
  necrolyte_ghost_shroud: {
    cast: 'none',
    // Our version: it does not take your blows away.
    hit(c) {
      const { caster } = c;
      status(c, caster, 'shroud', c.v('duration'), {
        stats: { damageTakenPct: -SHROUD.taken, hpRegen: caster.stats.maxHp * SHROUD.regen / 100 },
        tick: {
          interval: 0.5,
          run() {
            for (const enemy of enemiesOf(c, caster, c.v('slow_aoe') / 2)) status(c, enemy, 'chill', 0.8, slowStats(SHROUD.slow));
          },
        },
      });
    },
  },
  necrolyte_heartstopper_aura: {
    cast: 'passive',
    onStep(c, dt) {
      const { ability, caster } = c;
      const tick = 0.5;
      ability.auraTimer = (ability.auraTimer || 0) + dt;
      if (ability.auraTimer < tick) return;
      ability.auraTimer = 0;
      for (const enemy of enemiesOf(c, caster, c.v('aura_radius'))) {
        const share = enemy.kind === 'hero' ? 0.5 : enemy.creepKind && creepType(enemy.creepKind).boss ? AURA_BOSS_SHARE : 1; // heroes: the house rule for shares of health
        applyDamage(c.sim, caster, enemy, enemy.stats.maxHp * c.v('aura_damage') / 100 * tick * share, 'pure', ability.key);
      }
    },
  },
  necrolyte_reapers_scythe: {
    cast: 'unit',
    ult: true,
    scepter: 'Si lo mata, se recarga en la mitad del tiempo.',
    hit(c) {
      const { target } = c;
      stun(c, target, c.v('stun_duration'));
      fxRing(c, target, 120, FX.poison);
      after(c.sim, c.v('stun_duration') / 2, () => {
        if (target.dead) return;
        spellDamage(c, target, (target.stats.maxHp - target.hp) * c.v('damage_per_health'));
        if (target.dead && hasScepter(c.caster)) c.ability.cooldown /= 2;
      });
    },
  },
};

const DRAGON_FIREBALL_SPEED = 900;

// Our own numbers for the second batch.
const ROT_SELF_DAMAGE = 0.5;
const FURY_SWIPES_MAX = 12;

// Numbers of the Aghanim upgrades that the data gives only in words (js/aghanim.js).
const LUNAR_ORBIT_SHARD_SPEED = 20;
const FREEZING_FIELD_SCEPTER_EXPLOSIONS = 0.2;
const ARCANE_BOLT_SHARD_EXTRA = 2;
const MYSTIC_FLARE_SCEPTER_RADIUS = 500;

function mysticFlareAt(c, point) {
  const perTick = c.v('damage') * c.v('damage_interval') / c.v('duration');
  addZone(c.sim, {
    x: point.x,
    y: point.y,
    radius: c.v('radius'),
    duration: c.v('duration'),
    interval: c.v('damage_interval'),
    color: FX.arcane,
    run: () => {
      // Split evenly among heroes in the area; with no heroes there, among whoever is.
      const inside = enemiesOf(c, point, c.v('radius'));
      const heroes = inside.filter((enemy) => enemy.kind === 'hero');
      const pool = heroes.length ? heroes : inside;
      for (const enemy of pool) spellDamage(c, enemy, perTick / pool.length);
    },
  });
}
