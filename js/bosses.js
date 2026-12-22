'use strict';

// The five bosses and what makes each one different. Who they are, their numbers and their tips are in
// data/waves.json ("boss": the stage they close); this file is what each power does. Everything that hurts is shown
// on the ground first, so it can be dodged by walking out. A few late creeps use it too (mend, rally). No DOM here.

const DANGER_COLOR = '#ff4a3a';

function bossKeys() {
  return Object.keys(DB.waves.types).filter((key) => creepType(key).boss).sort((a, b) => creepType(a).boss - creepType(b).boss);
}

// One per stage, in order; past the last one they come round again.
function bossForRound(round) {
  const keys = bossKeys();
  return keys[(Math.floor(round / ROSHAN_EVERY) - 1) % keys.length];
}

function bossPrey(game, unit) {
  return nearestEnemy(game.sim, unit, Infinity);
}

// A circle on the ground that fills up and then hits whoever is still inside.
// rest: more fields for the zone (see addZone), such as channelOf.
function warnBlow(game, unit, point, power, rest) {
  const { sim } = game;
  pushEvent(sim, { type: 'warn', x: point.x, y: point.y });
  return addZone(sim, Object.assign({
    x: point.x,
    y: point.y,
    radius: power.radius,
    duration: power.delay,
    interval: power.delay,
    color: DANGER_COLOR,
    warn: true,
    danger: unit.team,
    run: (zone) => {
      if (!unit.dead) bossBlow(game, unit, zone, power);
    },
  }, rest));
}

function bossBlow(game, unit, point, power) {
  const c = { sim: game.sim, caster: unit, ability: { key: 'boss' } };
  fxRing(c, point, power.radius, DANGER_COLOR);
  pushEvent(game.sim, { type: 'boom', x: point.x, y: point.y });
  for (const enemy of enemiesNear(game.sim, unit.team, point, power.radius)) {
    applyDamage(game.sim, unit, enemy, power.damage * unit.growth, 'physical');
    if (power.stun) stun(c, enemy, power.stun);
  }
}

const BOSS_POWERS = {
  // Calls helpers, never more than `most` at once. They pay nothing and leave with it.
  summon(game, unit, power) {
    const helpers = game.sim.units.filter((other) => other.minion && !other.dead).length;
    for (let i = 0; i < Math.min(power.count, power.most - helpers); i++) {
      const helper = addCreep(game, power.kind, unit.x + (i % 2 ? 90 : -90), unit.y + 60);
      Object.assign(helper, { minion: true, bounty: 0 });
    }
    pushEvent(game.sim, { type: 'text', x: unit.x, y: unit.y, text: '¡Vengan!' });
  },
  // Heals the most hurt of its own around it.
  mend(game, unit, power) {
    if (unit.flags.stunned || unit.flags.silenced) return;
    const hurt = game.sim.units
      .filter((other) => !other.dead && other !== unit && other.team === unit.team && other.hp < other.stats.maxHp && distance(unit, other) <= power.radius)
      .sort((a, b) => a.hp / a.stats.maxHp - b.hp / b.stats.maxHp)[0];
    if (!hurt) return;
    const c = { sim: game.sim, caster: unit, ability: { key: 'boss_mend' } };
    healUnit(hurt, hurt.stats.maxHp * power.percent / 100);
    fxLine(c, unit, hurt, FX.heal);
    fxRing(c, hurt, 50, FX.heal);
  },
  // Its own around it hit harder and faster for a while.
  rally(game, unit, power) {
    if (unit.flags.stunned || unit.flags.silenced) return;
    const c = { sim: game.sim, caster: unit, ability: { key: 'boss_rally' } };
    fxRing(c, unit, power.radius, FX.fire);
    for (const other of game.sim.units) {
      if (other.dead || other === unit || other.team !== unit.team || distance(unit, other) > power.radius) continue;
      status(c, other, 'rally', power.lasts, { stats: { attackSpeed: power.attackSpeed, damagePct: power.damagePct } });
    }
  },
  // A sticky pool where its prey stands: it burns and slows while you stay.
  web(game, unit, power) {
    const prey = bossPrey(game, unit);
    if (!prey) return;
    const { x, y } = prey;
    const c = { sim: game.sim, caster: unit, ability: { key: 'boss_web' } };
    const tick = 0.5;
    warnBlow(game, unit, { x, y }, power, {
      run: () => {
        if (unit.dead) return;
        const pool = addZone(game.sim, {
          x, y, radius: power.radius, duration: power.lasts, interval: tick, color: FX.poison, danger: unit.team,
          run: () => {
            if (unit.dead) pool.duration = 0;
            for (const enemy of enemiesNear(game.sim, unit.team, pool, power.radius)) {
              applyDamage(game.sim, unit, enemy, power.damage * unit.growth * tick, 'magical');
              status(c, enemy, 'slow', tick + 0.1, slowStats(power.slow));
            }
          },
        });
      },
    });
  },
  // Raises its arms and hits the ground all around. A stun stops it.
  slam(game, unit, power) {
    if (unit.flags.stunned || unit.knock) return;
    cancelWindup(unit);
    unit.channel = warnBlow(game, unit, unit, power, { channelOf: unit.id, followId: unit.id });
  },
  // Marks where you are and jumps there.
  leap(game, unit, power) {
    const prey = bossPrey(game, unit);
    if (!prey) return;
    const { x, y } = prey;
    const flight = 0.35;
    const zone = warnBlow(game, unit, { x, y }, power, { duration: power.delay + flight, interval: power.delay + flight, run: () => {} });
    after(game.sim, power.delay, () => {
      if (unit.dead || unit.flags.stunned || unit.flags.rooted) zone.duration = 0;
      else knockUnit(unit, x, y, flight, () => bossBlow(game, unit, { x, y }, power));
    });
  },
  // Several circles at once: one on you, the rest around.
  rain(game, unit, power) {
    const prey = bossPrey(game, unit);
    if (!prey) return;
    warnBlow(game, unit, prey, power);
    for (let i = 1; i < power.count; i++) {
      const angle = game.sim.rng() * Math.PI * 2;
      const far = power.radius * (1.2 + game.sim.rng() * 1.4);
      warnBlow(game, unit, {
        x: Math.max(0, Math.min(ARENA.width, prey.x + Math.cos(angle) * far)),
        y: Math.max(0, Math.min(ARENA.height, prey.y + Math.sin(angle) * far)),
      }, power);
    }
  },
};

// Each power on its own clock, for as long as the boss lives.
function addPowers(game, unit, powers) {
  for (const [name, power] of Object.entries(powers)) {
    addMod(game.sim, unit, {
      id: `power:${name}`,
      sourceId: unit.id,
      duration: Infinity,
      passive: true,
      stats: {},
      tick: { interval: power.every, run: () => BOSS_POWERS[name](game, unit, power) },
    });
  }
}

// ---- Getting out of the way ----

// The circle on the ground that is about to hurt this unit, or already does. Null if it is safe.
function dangerAt(sim, unit) {
  return sim.zones.find((zone) => zone.danger !== undefined && zone.danger !== unit.team && distance(zone, unit) <= zone.radius) || null;
}

// The closest way out that is inside the arena and not inside another circle.
function wayOut(sim, unit, zone) {
  const directions = 16;
  let best = null;
  for (let i = 0; i < directions; i++) {
    const angle = Math.atan2(unit.y - zone.y, unit.x - zone.x) + (i * Math.PI * 2) / directions;
    const point = { x: zone.x + Math.cos(angle) * (zone.radius + 40), y: zone.y + Math.sin(angle) * (zone.radius + 40), team: unit.team };
    if (point.x < unit.radius || point.y < unit.radius || point.x > ARENA.width - unit.radius || point.y > ARENA.height - unit.radius) continue;
    const far = distance(unit, point) + (dangerAt(sim, point) ? 1000 : 0);
    if (!best || far < best.far) best = { x: point.x, y: point.y, far };
  }
  return best;
}
