'use strict';

// Encounters of the Expedition: halfway to each boss somebody crosses your path, with two or three ways out, and
// each one costs or risks something. No DOM here.
//
// needs(game): why a choice cannot be taken (a short text), or null. take(game): does it and says what happened.

const ENCOUNTER_AT = 3; // of each stage's rounds

const encounterGold = (game, base) => Math.round(base * (1 + 0.06 * game.round) / 10) * 10;
const cannotPay = (game, amount) => (game.hero.gold < amount ? `Te faltan ${amount - game.hero.gold} de oro` : null);
const healShare = (game, share) => healUnit(game.hero, game.hero.stats.maxHp * share);
// It never kills you: at worst it leaves you with a tenth.
const hurtShare = (game, share) => {
  const { hero } = game;
  hero.hp = Math.max(Math.min(hero.hp, hero.stats.maxHp * 0.1), hero.hp - hero.stats.maxHp * share);
};
const levelsUp = (game, levels) => {
  setHeroLevel(game.hero, game.hero.level + levels);
  refreshPassives(game.hero);
};
const addTonic = (game) => {
  game.hero.tonics = (game.hero.tonics || 0) + 1;
  refreshPassives(game.hero);
};

const ENCOUNTERS = {
  tavern: {
    name: 'La Pulpería',
    story: 'Un viejo mezcla el mazo sin mirarlo. «¿Se anima, forastero?»',
    choices: [
      {
        name: 'Jugarle una mano',
        text: (game) => `Apostás ${encounterGold(game, 500)} de oro: la mitad de las veces te llevás el triple.`,
        needs: (game) => cannotPay(game, encounterGold(game, 500)),
        take(game) {
          const bet = encounterGold(game, 500);
          game.hero.gold -= bet;
          if (game.sim.rng() < 0.5) return 'El viejo se guardó la mejor carta. Perdiste.';
          game.hero.gold += bet * 3;
          return `¡Falta envido y truco! Ganaste ${bet * 2} de oro.`;
        },
      },
      { name: 'Comer algo', text: () => 'Recuperás un 35% de la vida.', take(game) { healShare(game, 0.35); return 'Un guiso como la gente. Recuperaste vida.'; } },
    ],
  },
  healer: {
    name: 'La Curandera',
    story: 'Te mira las heridas y pone la pava. «Algo se puede hacer.»',
    choices: [
      {
        name: 'Pedirle que te cure',
        text: (game) => `Te cura del todo por ${encounterGold(game, 300)} de oro.`,
        needs: (game) => cannotPay(game, encounterGold(game, 300)),
        take(game) { game.hero.gold -= encounterGold(game, 300); healShare(game, 1); return 'Quedaste como nuevo.'; },
      },
      { name: 'Pedirle que te enseñe', text: () => 'Subís un nivel, pero el remedio de prueba te saca un 20% de la vida.', take(game) { hurtShare(game, 0.2); levelsUp(game, 1); return 'Amargo, pero aprendiste. Subiste un nivel.'; } },
    ],
  },
  light: {
    name: 'La Luz Mala',
    story: 'Una lucecita flota sobre el pasto y se aleja despacio, como esperándote.',
    choices: [
      { name: 'Seguirla', text: () => 'Perdés un 40% de la vida y encontrás una reliquia.', take(game) { hurtShare(game, 0.4); offerRelics(game); return 'Debajo de la luz había algo enterrado.'; } },
      { name: 'Mirar para otro lado', text: (game) => `Encontrás ${encounterGold(game, 200)} de oro en el camino.`, take(game) { const gold = encounterGold(game, 200); game.hero.gold += gold; return `Te ahorraste un susto y juntaste ${gold} de oro.`; } },
    ],
  },
  smith: {
    name: 'El Herrero',
    story: 'La fragua está prendida y no hay nadie más en leguas.',
    choices: [
      {
        name: 'Encargarle un trabajo',
        text: (game) => `Un tónico por ${encounterGold(game, 600)} de oro: +${BOOKS.tonic.attrs} a todos tus atributos.`,
        needs: (game) => cannotPay(game, encounterGold(game, 600)),
        take(game) { game.hero.gold -= encounterGold(game, 600); addTonic(game); return `+${BOOKS.tonic.attrs} a todos tus atributos.`; },
      },
      { name: 'Trabajar con él', text: (game) => `Ganás ${encounterGold(game, 450)} de oro, pero te quema un 25% de la vida.`, take(game) { const gold = encounterGold(game, 450); hurtShare(game, 0.25); game.hero.gold += gold; return `Un día largo. Ganaste ${gold} de oro.`; } },
    ],
  },
  hound: {
    name: 'El Familiar',
    story: 'Un perro negro, enorme, te corta el paso. No ladra: propone.',
    choices: [
      {
        name: 'Aceptar el trato',
        text: (game) => `Le das una vida extra. Te deja una reliquia y ${encounterGold(game, 900)} de oro.`,
        needs: (game) => (game.hero.aegis > 0 ? null : 'No te quedan vidas extra'),
        take(game) { game.hero.aegis--; game.hero.gold += encounterGold(game, 900); offerRelics(game); return 'El perro se va con algo tuyo.'; },
      },
      { name: 'Pasar igual', text: () => 'Te muerde: perdés un 15% de la vida, y la próxima oleada viene enfurecida. Subís dos niveles.', take(game) { hurtShare(game, 0.15); levelsUp(game, 2); game.run.curse = true; return 'Pasaste. Pero avisó que venías.'; } },
    ],
  },
  cart: {
    name: 'La Carreta Volcada',
    story: 'Una carreta patas para arriba, cajones por todos lados y alguien pidiendo ayuda.',
    choices: [
      { name: 'Ayudar al dueño', text: () => 'Te regala un libro para cambiar una habilidad.', take(game) { giveBook(game.hero, 'retrain'); return 'Te dio un libro: se usa abajo, junto al inventario.'; } },
      { name: 'Llevarte los cajones', text: (game) => `Te llevás ${encounterGold(game, 700)} de oro, y la próxima oleada viene enfurecida.`, take(game) { const gold = encounterGold(game, 700); game.hero.gold += gold; game.run.curse = true; return `${gold} de oro. Alguien va a venir a buscarlos.`; } },
    ],
  },
};

function isEncounterRound(round) {
  return round % ROSHAN_EVERY === ENCOUNTER_AT;
}

// Somebody you have not met yet in this expedition.
function openEncounter(game) {
  const { run } = game;
  const open = Object.keys(ENCOUNTERS).filter((key) => !run.met.includes(key));
  run.encounter = pickFrom(game.sim.rng, open);
  run.met.push(run.encounter);
}

function encounterProblem(game, index) {
  const choice = game.run.encounter && ENCOUNTERS[game.run.encounter].choices[index];
  if (!choice) return 'No está';
  return choice.needs ? choice.needs(game) : null;
}

// What happened, as a text; null if it could not be.
function takeChoice(game, index) {
  if (encounterProblem(game, index)) return null;
  const choice = ENCOUNTERS[game.run.encounter].choices[index];
  game.run.encounter = null;
  return choice.take(game);
}
