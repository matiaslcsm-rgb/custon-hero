'use strict';

// The Expedition: a roguelike for one player, made of the same pieces as the match (draft, waves, bosses, shop, books,
// neutral items). 30 rounds in 5 stages, each closed by the boss. Wounds stay from one round to the next, there is
// no clock between rounds, and before each wave you choose one of 3 paths: what you face and what you get.
// No DOM here.

const RUN = {
  rounds: 30,
  slope: 0.76, // how steep the creeps' growth is, next to the match's (one player alone has nobody to outlast)
  lives: 1, // extra lives at the start; the bosses give more
  heal: 0.25, // share of the full health that comes back after a round
  options: 3,
  // Danger levels: each one makes the climb steeper. Winning at one opens the next.
  dangers: 5,
  dangerSlope: 0.08,
  // The match's average prize, plus what duels and bets bring there.
  gold: 330,
  goldGrowth: 0.08,
  // A fight that drags on: once enraged, the creeps get this much worse every few seconds, so nobody runs forever.
  frenzy: { every: 10, moveSpeedPct: 15, damagePct: 25 },
};

// from: the first round it can be offered. wave: 'light' or 'heavy' (see waveForRound). The rest is what each path changes or gives.
const RUN_PATHS = {
  calm: { name: 'Camino tranquilo', wave: 'light', risk: 'Una oleada común.', prize: 'Recuperás el 60% de la vida.', heal: 0.6 },
  horde: { name: 'La horda', wave: 'light', crowd: 1.6, risk: 'Una oleada con muchos más bichos.', prize: 'El doble de oro por la ronda.', gold: 2 },
  heavy: { name: 'Los pesados', from: 4, wave: 'heavy', risk: 'Pocos, pero enormes.', prize: 'Un libro para cambiar una habilidad.', book: true },
  fury: { name: 'Furia', from: 4, wave: 'light', fury: true, risk: 'Una oleada enfurecida desde el arranque.', prize: 'Elegís un objeto especial.', neutral: true },
  training: { name: 'Entrenamiento', wave: 'light', risk: 'Una oleada común, y la ronda no paga oro.', prize: 'Subís un nivel extra.', gold: 0, levels: 1 },
};

function createRun(heroData, seed, danger = 0) {
  const game = createGame(heroData, seed);
  game.slope = RUN.slope + RUN.dangerSlope * danger;
  game.hero.aegis = RUN.lives;
  game.run = { path: null, options: null, relicOffer: null, encounter: null, met: [], curse: false, danger, won: false };
  game.payRound = (current) => {
    const path = RUN_PATHS[current.run.path];
    const factor = path && path.gold !== undefined ? path.gold : 1;
    return RUN.gold * (1 + RUN.goldGrowth * (current.round - 1)) * factor * relicGold(current.hero);
  };
  return game;
}

// Something of the road waits for an answer: the shop stays closed until then.
function runWaits(game) {
  return Boolean(game.run && (game.run.options || game.run.relicOffer || game.run.encounter));
}

// The wave of the coming round, with the chosen path applied.
function runWave(game, round) {
  const path = RUN_PATHS[game.run.path];
  if (!path || isRoshanRound(round)) return waveForRound(round);
  return waveForRound(round, path.wave).map((entry) => ({ key: entry.key, count: Math.ceil(entry.count * (path.crowd || 1)) }));
}

function offerPaths(game) {
  const open = Object.keys(RUN_PATHS).filter((key) => (RUN_PATHS[key].from || 1) <= game.round + 1);
  game.run.options = shuffled(game.sim.rng, open).slice(0, RUN.options);
}

function pickPath(game, key) {
  const run = game.run;
  if (!run.options || !run.options.includes(key)) return false;
  run.path = key;
  run.options = null;
  return true;
}

// Ready to fight: between rounds, with nothing left to choose.
function canStartRunRound(game) {
  if (game.run.won || !shopOpen(game) || draftsDue(game) > 0) return false;
  return isRoshanRound(game.round + 1) || game.run.path !== null;
}

function startRunRound(game) {
  if (!canStartRunRound(game)) return false;
  startRound(game);
  const path = RUN_PATHS[game.run.path];
  if ((path && path.fury) || game.run.curse) enrageCreeps(game);
  game.run.curse = false;
  // The hero grew since the last round, and some relics go by its size.
  refreshPassives(game.hero);
  runHooks(game.sim, game.hero, 'onFight');
  return true;
}

// The prizes of the round just won. hp: the health it ended with.
function finishRunRound(game, hp) {
  const hero = game.hero;
  const boss = isRoshanRound(game.round);
  const path = RUN_PATHS[game.run.path] || {};
  game.run.path = null;
  if (path.levels) setHeroLevel(hero, hero.level + path.levels);
  if (path.book) giveBook(hero, 'retrain');
  // The boss heals everything.
  const heal = boss ? 1 : (path.heal || RUN.heal) + relicSum(hero, 'heal');
  hero.hp = Math.min(hero.stats.maxHp, hp + hero.stats.maxHp * heal);
  // Nothing of the fight is left behind, and the break counts for the cooldowns as in a match.
  Object.assign(game.sim, { zones: [], projectiles: [], timers: [] });
  hero.order = { type: 'idle' };
  hero.channel = null;
  hero.mods = hero.mods.filter((mod) => mod.passive);
  // It grew with the round, and some relics go by its size.
  refreshPassives(hero);
  hero.hp = Math.min(hero.hp, hero.stats.maxHp);
  stepAbilityTimers(hero, PREP_TIME);
  for (const item of equippedItems(hero)) item.cooldown = Math.max(0, item.cooldown - PREP_TIME);
  if (game.round >= RUN.rounds) {
    game.run.won = true;
    return;
  }
  if (boss) {
    offerRelics(game);
    offerNeutrals(game, game.round);
  }
  else if (path.neutral) offerNeutrals(game, ROSHAN_EVERY * Math.ceil(game.round / ROSHAN_EVERY));
  if (isEncounterRound(game.round)) openEncounter(game);
}

// One step. Between rounds nothing moves: first the pending choices (item, ability, path), then the shop, and the
// player says when to go on.
function stepRun(game, dt) {
  if (game.phase === 'lost' || game.run.won) return;
  if (game.phase === 'fight') {
    stepRunFight(game, dt);
    return;
  }
  if (game.neutralOffer || game.draft || runWaits(game)) return;
  if (draftsDue(game) > 0) openDraft(game);
  else if (!isRoshanRound(game.round + 1) && game.run.path === null) offerPaths(game);
}

function stepRunFight(game, dt) {
  // endRound fills the health up, so what matters is how the last fighting step began.
  const hp = game.hero.hp;
  game.time = (game.time || 0) + dt;
  stepArena(game, dt);
  const level = Math.floor((game.roundTime - ENRAGE.after) / RUN.frenzy.every);
  if (game.phase === 'fight' && level > 0) {
    for (const unit of game.sim.units) {
      if (unit.kind !== 'creep' || unit.dead || (findMod(unit, 'frenzy') || {}).level === level) continue;
      const stats = { moveSpeedPct: RUN.frenzy.moveSpeedPct * level, damagePct: RUN.frenzy.damagePct * level };
      addMod(game.sim, unit, { id: 'frenzy', sourceId: unit.id, duration: Infinity, level, stats });
    }
  }
  if (game.phase === 'prep') finishRunRound(game, hp);
}

// The highest danger each hero has finished it at, with this one added: { heroName: danger }.
function withFeat(feats, game) {
  const { name } = game.hero.data;
  const best = (feats || {})[name];
  if (!game.run.won || (best !== undefined && best >= game.run.danger)) return feats || {};
  return Object.assign({}, feats, { [name]: game.run.danger });
}

// A whole expedition played by the computer, for the tests and to measure the difficulty.
function playRunAlone(heroData, seed, maxRounds, danger) {
  const game = createRun(heroData, seed, danger);
  const brain = createBrain(game.sim.rng, heroData);
  const rng = makeRng(seed + 7);
  while (game.phase !== 'lost' && !game.run.won && game.round < (maxRounds || Infinity)) {
    aiStep(game, brain, MATCH_STEP);
    if (game.run.encounter) takeChoice(game, pickFrom(rng, ENCOUNTERS[game.run.encounter].choices.map((choice, i) => i).filter((i) => !encounterProblem(game, i))));
    if (game.run.relicOffer) pickRelic(game, pickFrom(rng, game.run.relicOffer));
    if (game.run.options) pickPath(game, pickFrom(rng, game.run.options));
    if (game.phase === 'prep' && brain.shoppedRound === game.round) startRunRound(game);
    stepRun(game, MATCH_STEP);
    game.sim.events.length = 0;
  }
  return game;
}
