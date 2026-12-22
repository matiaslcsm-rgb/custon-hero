'use strict';

// Tips for the first match: one line at a time, only when it is useful, and never again once it was followed or
// read for long enough. main.js remembers which ones are over. No DOM here.

// Seconds on screen after which a tip counts as read.
const TIP_TIME = 14;

// when: it makes sense now. done: the player just did it.
const TIPS = [
  {
    key: 'danger',
    text: '¡Ojo! El círculo rojo avisa un golpe: salí antes de que se llene',
    when: (game) => game.sim.zones.some((zone) => zone.warn && zone.danger !== game.hero.team),
    time: 5,
  },
  {
    key: 'learn',
    text: 'Tenés un punto: tocá el + de una habilidad para aprenderla',
    when: (game) => game.hero.abilities.some((ability) => canLevelAbility(game.hero, ability)),
    done: (game) => game.hero.abilities.some((ability) => ability.level > 0),
  },
  {
    key: 'shop',
    get text() { return `Te alcanza para comprar: abrí la tienda con la ${keyLabel('shop')}`; },
    when: (game) => shopOpen(game) && game.hero.gold >= 500,
    done: (game, view) => view.shop,
  },
  {
    key: 'move',
    text: 'Clic derecho en el piso para caminar, y en un enemigo para atacarlo',
    when: (game) => game.phase === 'fight',
    done: (game, view) => view.marker !== null,
  },
  {
    key: 'cast',
    get text() { return `Usá tus habilidades con las teclas ${keysOf('ability')}`; },
    when: (game) => game.phase === 'fight' && game.hero.abilities.some((ability) => ability.level > 0 && isActive(ability)),
    done: (game) => game.hero.abilities.some((ability) => isActive(ability) && ability.cooldown > 0),
  },
  {
    key: 'attackMove',
    get text() { return `${keyLabel('attackMove')} y después clic: avanza y ataca lo que se cruce. Con la ${keyLabel('stop')} frenás`; },
    when: (game) => game.phase === 'fight' && game.round >= 2,
    done: (game, view) => view.attackMoveArmed,
  },
  {
    key: 'bet',
    get text() { return `Podés apostar a quién gana el duelo: abrí el cartel de arriba a la derecha (${keyLabel('duel')})`; },
    when: (game) => Boolean(game.match) && duelPanelMode(game.match) === 'bet',
    done: (game) => Boolean(game.match) && Boolean(game.match.duel) && game.match.duel.bets.some((bet) => bet.player.game === game),
  },
  {
    key: 'speed',
    get text() { return `Si se te hace largo, con la ${keyLabel('speed')} la partida va más rápido`; },
    when: (game) => game.phase === 'fight' && game.round >= 3,
    done: (game, view) => view.speed > 1,
  },
];

function isActive(ability) {
  return ability.def.cast !== 'passive' && ability.def.cast !== 'toggle';
}

// over: the keys of the tips that are finished.
function createTips(over) {
  return { over: new Set(over || []), current: null, shown: {} };
}

// Moves the tips on. Returns true when one has just finished (to save it).
function stepTips(tips, game, view, dt) {
  const before = tips.over.size;
  const busy = game.draft || game.neutralOffer || view.shop || runWaits(game) || game.hero.dead;
  for (const tip of TIPS) {
    if (tips.over.has(tip.key)) continue;
    if (tip.done && tip.done(game, view)) tips.over.add(tip.key);
  }
  tips.current = busy ? null : TIPS.find((tip) => !tips.over.has(tip.key) && tip.when(game)) || null;
  if (tips.current) {
    const { key, time } = tips.current;
    tips.shown[key] = (tips.shown[key] || 0) + dt;
    if (tips.shown[key] >= (time || TIP_TIME)) tips.over.add(key);
  }
  return tips.over.size > before;
}
