'use strict';

// Gifts: what each hero is born with, since its abilities can be anybody's. One small passive each, never picked,
// never levelled, and different from the other 23, so choosing a hero is more than choosing numbers. No DOM here.
//
// stats(hero): added all the time. The other fields are hooks (see runHooks). hero.giftCount is for the ones that
// add up over the whole game; it is saved with the Expedition.

const giftStatus = (c, name, duration, spec) => status(c, c.caster, name, duration, spec);
// Extra damage of a blow: a share of it, from the gift.
const giftBlow = (c, target, amount, type) => applyDamage(c.sim, c.caster, target, amount, type || 'physical', 'gift');

const GIFTS = {
  npc_dota_hero_sven: {
    name: 'Brazo Largo', text: 'Tus golpes también lastiman un 20% a los que están al lado.',
    onAttackLanded(c, target, attack) {
      for (const enemy of enemiesOf(c, target, 180)) if (enemy !== target) giftBlow(c, enemy, attack.damage * 0.2);
    },
  },
  npc_dota_hero_ogre_magi: {
    name: 'Dos Cabezas', text: 'Tus habilidades gastan la mitad de maná y hacen 1,5% más por nivel. 1 de cada 5 se recarga al instante.',
    stats: (hero) => ({ spellAmp: 1.5 * hero.level, manaCostPct: 50 }), // it has no intelligence at all
    onCast(c, ability) {
      if (c.sim.rng() < 1 / 5) after(c.sim, 0.05, () => { ability.cooldown = 0; });
    },
  },
  npc_dota_hero_axe: {
    name: 'Entre Varios', text: '+2 de armadura por cada enemigo cerca, hasta 12.',
    onStep(c) {
      const count = Math.min(6, enemiesOf(c, c.caster, 350).length);
      const mod = findMod(c.caster, 'gift:crowd');
      if (mod && mod.count === count) mod.duration = 1;
      else if (mod) removeMod(c.caster, 'gift:crowd');
      if (count && (!mod || mod.count !== count)) giftStatus(c, 'crowd', 1, { count, stats: { armor: 2 * count } });
    },
  },
  npc_dota_hero_sniper: { name: 'Ojo de Lince', text: 'Llegás más lejos y pegás más fuerte: +100 de alcance y 8% de daño.', stats: () => ({ attackRange: 100, damagePct: 8 }) },
  npc_dota_hero_viper: {
    name: 'Sangre Fría', text: 'Tus golpes hacen 35% más de daño a los que tienen menos de la mitad de la vida.',
    onAttackStart(c, target, attack) {
      if (target.hp < target.stats.maxHp / 2) attack.damage *= 1.35;
    },
  },
  npc_dota_hero_luna: {
    name: 'Luna Llena', text: 'Cada cuarto golpe pega un 60% más.',
    onAttackStart(c, target, attack) {
      c.caster.giftBlows = (c.caster.giftBlows || 0) + 1;
      if (c.caster.giftBlows % 4) return;
      attack.damage *= 1.6;
      attack.crit = true;
    },
  },
  npc_dota_hero_phantom_assassin: { name: 'Pie Liviano', text: 'Esquivás 1 de cada 6 golpes.', stats: () => ({ evasion: 1 / 6 }) },
  npc_dota_hero_crystal_maiden: {
    name: 'Aire Helado', text: 'El que te pega queda más lento por 2 segundos.',
    onAttacked(c, attacker) {
      status(c, attacker, 'cold', 2, slowStats(20, 30));
    },
  },
  npc_dota_hero_zuus: { name: 'Tormenta Adentro', text: 'Tus habilidades se recargan un 10% más rápido.', stats: () => ({ cooldownPct: 10 }) },
  npc_dota_hero_skywrath_mage: { name: 'Voz de Trueno', text: 'Tus habilidades hacen más daño: +15%.', stats: () => ({ spellAmp: 15 }) },
  npc_dota_hero_pudge: {
    name: 'Buen Diente', text: 'Cada enemigo que matás te da 3 de vida para siempre, hasta 600.',
    stats: (hero) => ({ maxHp: Math.min(600, 3 * (hero.giftCount || 0)) }),
    onKill: (c) => countGift(c),
  },
  npc_dota_hero_tidehunter: { name: 'Cuero Mojado', text: 'Recibís 8% menos de daño de habilidades, y 4% menos de todo.', stats: () => ({ magicResist: 8, damageTakenPct: -4 }) },
  npc_dota_hero_juggernaut: {
    name: 'Buen Filo', text: '1 de cada 7 golpes pega el doble.',
    onAttackStart(c, target, attack) {
      if (c.sim.rng() >= 1 / 7) return;
      attack.damage *= 2;
      attack.crit = true;
    },
  },
  npc_dota_hero_ursa: { name: 'Hambre', text: 'Tus golpes te curan un 8% del daño que hacen.', stats: () => ({ lifesteal: 8 }) },
  npc_dota_hero_lina: {
    name: 'Mecha Corta', text: 'Después de usar una habilidad atacás y caminás más rápido por 4 segundos.',
    onCast: (c) => giftStatus(c, 'fuse', 4, { stats: { attackSpeed: 35, moveSpeedPct: 10 } }),
  },
  npc_dota_hero_lich: {
    name: 'Cosecha', text: 'Cada enemigo que cae por tu mano te devuelve 2% de vida y 4% de maná.',
    onKill(c) {
      const { caster } = c;
      healUnit(caster, caster.stats.maxHp * 0.02);
      caster.mana = Math.min(caster.stats.maxMana, caster.mana + caster.stats.maxMana * 0.04);
    },
  },
  npc_dota_hero_tiny: { name: 'Pura Piedra', text: 'Parás una parte de cada golpe: 6, y 1 más por nivel.', stats: (hero) => ({ damageBlock: 6 + hero.level }) },
  npc_dota_hero_dragon_knight: { name: 'Brasa Interna', text: 'Te curás solo: 1 de vida por segundo por cada nivel.', stats: (hero) => ({ hpRegen: hero.level }) },
  npc_dota_hero_drow_ranger: {
    name: 'A Distancia', text: 'Si no hay enemigos cerca, tus golpes hacen 30% más de daño.',
    onAttackStart(c, target, attack) {
      if (!enemiesOf(c, c.caster, 250).length) attack.damage *= 1.3;
    },
  },
  npc_dota_hero_queenofpain: { name: 'Beso Amargo', text: 'Tus habilidades te curan un 6% del daño que hacen.', stats: () => ({ spellLifesteal: 6 }) },
  npc_dota_hero_earthshaker: {
    name: 'Suelo Firme', text: 'La primera vez que quedás con menos de un tercio de la vida en cada pelea, recuperás un 20%.',
    onDamaged(c) {
      const { caster } = c;
      if (caster.giftUsed || caster.hp >= caster.stats.maxHp / 3) return;
      caster.giftUsed = true; // until the next fight (startRound, enterDuel)
      healUnit(caster, caster.stats.maxHp * 0.2);
      fxRing(c, caster, 120, FX.earth);
    },
  },
  npc_dota_hero_bristleback: {
    name: 'Espinas', text: 'El que te lastima recibe de vuelta un 12% del daño.',
    // Not for scratches: two of them face to face would send the same blow back and forth.
    onDamaged(c, source, dealt) {
      if (dealt >= 10) giftBlow(c, source, dealt * 0.12, 'pure');
    },
  },
  npc_dota_hero_mirana: { name: 'Pata de Gato', text: 'Caminás 10% más rápido, esquivás 1 de cada 10 golpes y pegás 10% más fuerte.', stats: () => ({ moveSpeedPct: 10, evasion: 0.1, damagePct: 10 }) },
  npc_dota_hero_necrolyte: {
    name: 'Cuentas Claras', text: 'Cada 3 enemigos que matás, tus habilidades hacen 1% más de daño, hasta 60%.',
    stats: (hero) => ({ spellAmp: Math.min(60, Math.floor((hero.giftCount || 0) / 3)) }),
    onKill: (c) => countGift(c),
  },
};

function countGift(c) {
  c.caster.giftCount = (c.caster.giftCount || 0) + 1;
  refreshPassives(c.caster);
}

function giftOf(hero) {
  return hero.gift ? GIFTS[hero.gift] : null;
}

// Only the heroes of a real game have it (see createGame): the bench and the tests measure pieces one by one.
function giveGift(hero) {
  hero.gift = hero.data.name;
  refreshPassives(hero);
}

function giftContext(sim, unit) {
  return { sim, caster: unit, ability: { key: 'gift' } };
}
