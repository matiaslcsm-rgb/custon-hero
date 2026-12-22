'use strict';

// What a build relies on, and what stops it. Every way of being strong (a trait) has an item that answers it and three
// heroes that hunt it, so no combination is safe once the others have seen it. No DOM here.

// has(hero): whether the build relies on it. It looks at what the hero is right now, so items and abilities both count.
const TRAITS = {
  magic: { name: 'Magia', prey: 'los que pelean con magia', items: ['own_poncho', 'own_muzzle'], has: (hero) => learnedWith(hero, ['nuke', 'magic']) >= 3 || hero.stats.spellAmp >= 45 + 2 * hero.level },
  fast: { name: 'Golpes rápidos', prey: 'los que pegan muy rápido', items: ['own_thorns'], has: (hero) => hero.stats.attackSpeed >= 170 + 3 * hero.level },
  heal: { name: 'Robo de vida', prey: 'los que se curan peleando', items: ['own_salt'], has: (hero) => hero.stats.lifesteal + hero.stats.spellLifesteal >= 22 },
  dodge: { name: 'Esquiva', prey: 'los que esquivan golpes', items: ['own_eye'], has: (hero) => hero.stats.evasion >= 0.1 },
  health: { name: 'Mucha vida', prey: 'los que tienen mucha vida', items: ['own_bones'], has: (hero) => hero.stats.maxHp >= 1000 + 170 * hero.level },
  armor: { name: 'Mucha armadura', prey: 'los que tienen mucha armadura', items: ['own_file'], has: (hero) => hero.stats.armor >= 6 + 0.55 * hero.level },
  stun: { name: 'Aturde', prey: 'los que aturden', items: ['own_anchor'], has: (hero) => learnedWith(hero, ['stun']) >= 2 || hero.items.some((item) => item.key === 'basher') },
  ranged: { name: 'De lejos', prey: 'los que pelean de lejos', items: ['own_bolas'], has: (hero) => isRanged(hero) },
};
const TRAIT_KEYS = Object.keys(TRAITS);

// The trait each hero hunts: more damage in a duel to whoever has it.
const PREY_BONUS = 15; // percent
const PREY = {
  npc_dota_hero_phantom_assassin: 'magic', npc_dota_hero_tidehunter: 'magic', npc_dota_hero_viper: 'magic',
  npc_dota_hero_axe: 'fast', npc_dota_hero_tiny: 'fast', npc_dota_hero_crystal_maiden: 'fast',
  npc_dota_hero_necrolyte: 'heal', npc_dota_hero_lich: 'heal', npc_dota_hero_lina: 'heal',
  npc_dota_hero_zuus: 'dodge', npc_dota_hero_skywrath_mage: 'dodge', npc_dota_hero_sniper: 'dodge',
  npc_dota_hero_ursa: 'health', npc_dota_hero_drow_ranger: 'health', npc_dota_hero_queenofpain: 'health',
  npc_dota_hero_ogre_magi: 'armor', npc_dota_hero_dragon_knight: 'armor', npc_dota_hero_luna: 'armor',
  npc_dota_hero_juggernaut: 'stun', npc_dota_hero_mirana: 'stun', npc_dota_hero_bristleback: 'stun',
  npc_dota_hero_pudge: 'ranged', npc_dota_hero_sven: 'ranged', npc_dota_hero_earthshaker: 'ranged',
};

function learnedWith(hero, tags) {
  return hero.abilities.filter((ability) => ability.level > 0 && abilityTags(ability.key).some((tag) => tags.includes(tag))).length;
}

function traitsOf(hero) {
  return TRAIT_KEYS.filter((key) => TRAITS[key].has(hero));
}

function preyOf(hero) {
  return hero.gift ? PREY[hero.gift] : null;
}

// Damage between two heroes. duelTraits is what each one was when the duel started (see enterDuel).
function preyFactor(source, target) {
  return target.duelTraits && target.duelTraits.includes(preyOf(source)) ? 1 + PREY_BONUS / 100 : 1;
}

// The traits an item stops.
function stopsTraits(key) {
  return TRAIT_KEYS.filter((trait) => TRAITS[trait].items.includes(key));
}

// What a hero has against another one: [{ trait, by: 'prey' | item key }].
function answersTo(hero, rival) {
  const answers = [];
  for (const trait of traitsOf(rival)) {
    if (preyOf(hero) === trait) answers.push({ trait, by: 'prey' });
    for (const key of TRAITS[trait].items) if (hero.items.some((item) => item.key === key)) answers.push({ trait, by: key });
  }
  return answers;
}

// ---- What the items do ----

Object.assign(ITEM_DEFS, {
  own_thorns: {
    text: 'Cada golpe que te pegan devuelve 25% del daño y 15 más.',
    onAttacked(c, attacker, dealt) {
      applyDamage(c.sim, c.caster, attacker, dealt * c.v('back') / 100 + c.v('back_flat'), 'pure', c.item.key);
    },
  },
  own_salt: {
    text: 'Al que lastimás se cura 65% menos por 3 s.',
    onHurt(c, target) {
      const mod = findMod(target, 'own_salt:salt');
      if (!mod || mod.duration < c.v('duration') - 0.5) status(c, target, 'salt', c.v('duration'), { stats: { healCutPct: c.v('cut') } });
    },
  },
  own_eye: {
    text: 'Tus golpes no se pueden esquivar y hacen 20 más de daño mágico.',
    stats: () => ({ accuracy: 100 }),
    onAttackLanded: (c, target) => applyDamage(c.sim, c.caster, target, c.v('extra'), 'magical', c.item.key),
  },
  own_bones: {
    text: 'Tus golpes hacen además 2,5% de la vida que le queda al otro (0,6% a los jefes).',
    onAttackLanded(c, target) {
      const boss = target.creepKind && creepType(target.creepKind).boss;
      applyDamage(c.sim, c.caster, target, target.hp * c.v(boss ? 'share_boss' : 'share') / 100, 'physical', c.item.key);
    },
  },
  own_file: {
    text: 'Cada golpe saca 2,5 de armadura por 5 s, hasta 10.',
    onAttackLanded: (c, target) => status(c, target, 'file', c.v('duration'), { maxStacks: c.v('stacks'), stats: { armor: neg(c.v('armor_cut')) } }),
  },
  own_muzzle: {
    text: 'Activa: los enemigos cerca no pueden usar habilidades por 3,5 s.',
    active(c) {
      for (const enemy of enemiesOf(c, c.caster, c.v('radius'))) status(c, enemy, 'muzzle', c.v('duration'), { flags: ['silenced'] });
      fxRing(c, c.caster, c.v('radius'), '#b08ae0');
    },
  },
  own_poncho: {
    text: '28% menos de daño de habilidades.',
    stats: (c) => ({ magicResist: c.v('resist') }),
  },
  own_anchor: {
    text: 'Los aturdimientos te duran 65% menos.',
    stats: (c) => ({ stunResist: c.v('steady') }),
  },
  own_bolas: {
    text: 'Activa: los 2 enemigos más cercanos no se pueden mover por 2,2 s.',
    active(c) {
      const near = enemiesOf(c, c.caster, c.v('radius')).sort((a, b) => distance(c.caster, a) - distance(c.caster, b));
      for (const enemy of near.slice(0, c.v('targets'))) {
        status(c, enemy, 'bolas', c.v('duration'), { flags: ['rooted'] });
        fxRing(c, enemy, 60, '#d9b36a');
      }
    },
  },
});
