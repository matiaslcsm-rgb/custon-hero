'use strict';

// Relics: the Expedition's own prize. After each boss but the last you keep one of three, for the rest of the run, and
// they pile up: two expeditions with the same hero should not play the same. No DOM here.
//
// stats(hero): added for good. The other fields are hooks (see runHooks) or numbers run.js reads:
// heal (extra share after a round), gold (times the round's prize), lives (at once).

const RELIC_OPTIONS = 3;

const RELICS = {
  ox: { name: 'Corazón de Buey', text: '25% más de vida.', stats: (hero) => ({ maxHp: Math.round(hero.baseStats.maxHp * 0.25) }) },
  jaguar: { name: 'Colmillo de Yaguareté', text: 'Tus golpes te curan un 15% del daño que hacen.', stats: () => ({ lifesteal: 15 }) },
  obsidian: { name: 'Punta de Obsidiana', text: '25% más de daño de ataque.', stats: () => ({ damagePct: 25 }) },
  prayer: { name: 'Libro de Rezos', text: 'Tus habilidades hacen 20% más de daño.', stats: () => ({ spellAmp: 20 }) },
  hourglass: { name: 'Reloj de Arena', text: 'Todo se recarga un 20% más rápido.', stats: () => ({ cooldownPct: 20 }) },
  spur: { name: 'Espuela de Plata', text: 'Caminás 15% más rápido y esquivás 1 de cada 8 golpes.', stats: () => ({ moveSpeedPct: 15, evasion: 0.12 }) },
  mate: { name: 'Mate Eterno', text: 'Después de cada ronda recuperás otro 25% de la vida.', heal: 0.25 },
  horseshoe: { name: 'Herradura de la Suerte', text: 'Las rondas pagan 40% más de oro.', gold: 1.4 },
  coin: { name: 'Moneda del Barquero', text: 'Una vida extra, ahora mismo.', lives: 1 },
  candle: {
    name: 'Vela Encendida',
    text: 'Con menos de un tercio de la vida, recibís 35% menos de daño.',
    onStep(c) {
      const low = c.caster.hp < c.caster.stats.maxHp / 3;
      if (low && !findMod(c.caster, 'candle:light')) status(c, c.caster, 'light', 1, { stats: { damageTakenPct: -35 } });
    },
  },
  powder: {
    name: 'Pólvora Mojada',
    text: 'Los enemigos que matás explotan y lastiman a los que tienen cerca.',
    onKill(c, target) {
      const radius = 220;
      fxRing(c, target, radius, FX.fire);
      // From nobody, so an explosion does not set off another one.
      for (const enemy of enemiesOf(c, target, radius)) applyDamage(c.sim, null, enemy, target.stats.maxHp * 0.2, 'magical');
    },
  },
  drum: {
    name: 'Bombo Legüero',
    text: 'Los primeros 10 segundos de cada ronda atacás y caminás mucho más rápido.',
    onFight: (c) => status(c, c.caster, 'beat', 10, { stats: { attackSpeed: 80, moveSpeedPct: 20 } }),
  },
};

function relicContext(sim, unit, key) {
  return { sim, caster: unit, ability: { key } };
}

function hasRelic(hero, key) {
  return Boolean(hero.relics) && hero.relics.includes(key);
}

// What the relics add up to in one of the numbers run.js reads.
function relicSum(hero, field) {
  return (hero.relics || []).reduce((sum, key) => sum + (RELICS[key][field] || 0), 0);
}

function relicGold(hero) {
  return (hero.relics || []).reduce((times, key) => times * (RELICS[key].gold || 1), 1);
}

function offerRelics(game) {
  const open = Object.keys(RELICS).filter((key) => !hasRelic(game.hero, key));
  game.run.relicOffer = shuffled(game.sim.rng, open).slice(0, RELIC_OPTIONS);
}

function pickRelic(game, key) {
  const { run, hero } = game;
  if (!run.relicOffer || !run.relicOffer.includes(key)) return false;
  run.relicOffer = null;
  const before = hero.stats.maxHp;
  hero.relics = (hero.relics || []).concat(key);
  hero.aegis += RELICS[key].lives || 0;
  refreshPassives(hero);
  hero.hp = Math.min(hero.stats.maxHp, hero.hp + Math.max(0, hero.stats.maxHp - before));
  return true;
}
