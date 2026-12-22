'use strict';

// Books: swap an ability for another one, or add a sixth. They are not inventory items: the books you own wait in
// their own stash until you use them, between rounds. No DOM here.

// The mod's books and prices (docs/REFERENCIA-CHC.md, "Libros"). Omniscient Book, Book of Summoner and the
// attribute tomes are left out: their price was not found (our tonic takes the tomes' place).
const BOOKS = {
  // Choose one of your abilities; it goes and you choose another one from a new list.
  retrain: { name: 'Reentrenamiento', cost: 2900, text: 'Elegís una de tus habilidades y la cambiás por otra de una lista nueva.' },
  // A sixth ability, once per match.
  paragon: { name: 'Libro Mayor', cost: 9000, text: 'Suma una sexta habilidad. Una sola vez por partida.' },
  // Our rule: something to spend on once the items are done, for good and without a limit (the bench ended its
  // matches with 10.900 unspent). It is the mod's attribute tomes made one, with a price that climbs.
  tonic: { name: 'Tónico', cost: 1200, step: 300, attrs: 6, text: '+6 a la Fuerza, la Agilidad y la Inteligencia, para siempre. No ocupa lugar.' },
};
const BOOK_KINDS = Object.keys(BOOKS);

// Our rule: after each boss, the last two by value (gold plus items) get a free book, to rebuild their kit.
const FREE_BOOK_PLAYERS = 2;

function bookStash(hero) {
  if (!hero.books) hero.books = { retrain: 0 };
  return hero.books;
}

function giveBook(hero, kind) {
  bookStash(hero)[kind]++;
}

function bookCost(hero, kind) {
  const book = BOOKS[kind];
  return book.cost + (book.step || 0) * (hero.tonics || 0);
}

// What the tonics drunk so far give (see refreshPassives).
function tonicStats(hero) {
  const points = BOOKS.tonic.attrs * (hero.tonics || 0);
  return { str: points, agi: points, int: points };
}

// Why a book cannot be bought right now ('closed' | 'gold' | 'paragon'), or null if it can.
function bookBuyProblem(game, kind) {
  if (!shopOpen(game)) return 'closed';
  if (kind === 'paragon' && (game.hero.paragon || game.picks < DRAFT_ROUNDS.length)) return 'paragon';
  if (game.hero.gold < bookCost(game.hero, kind)) return 'gold';
  return null;
}

// The Paragon Book is read and the tonic drunk on the spot; the retraining book goes to the stash.
function buyBook(game, kind) {
  const problem = bookBuyProblem(game, kind);
  if (problem) return problem;
  game.hero.gold -= bookCost(game.hero, kind);
  if (kind === 'paragon') {
    game.hero.paragon = true;
    openDraft(game, { book: 'paragon' });
  } else if (kind === 'tonic') {
    game.hero.tonics = (game.hero.tonics || 0) + 1;
    refreshInventory(game.hero);
  } else {
    giveBook(game.hero, kind);
  }
  return null;
}

// Why a book from the stash cannot be used now ('closed' | 'none' | 'empty'), or null if it can.
function bookUseProblem(game, kind) {
  if (!shopOpen(game)) return 'closed';
  if (!bookStash(game.hero)[kind]) return 'none';
  if (!game.hero.abilities.length) return 'empty';
  return null;
}

// index: the ability to swap.
function useBook(game, kind, index) {
  const problem = bookUseProblem(game, kind);
  if (problem) return problem;
  const abilities = game.hero.abilities;
  const replace = index;
  if (!abilities[replace]) return 'empty';
  // An ability an upgrade gives (the scepter's) comes with the item, not from the draft.
  if (abilities[replace].def.granted) return 'granted';
  bookStash(game.hero)[kind]--;
  openDraft(game, { book: kind, replace });
  return null;
}

// The highest level an ability can have at this hero level (Dota's rule, as in levelProblem).
function levelCap(hero, ability) {
  const byHero = ability.def.ult
    ? ULT_HERO_LEVELS.filter((level) => level <= hero.level).length
    : Math.floor((hero.level + 1) / 2);
  return Math.min(maxAbilityLevel(ability), byHero);
}

// The new ability takes the old one's place and its level (user's decision 2026-11-17: the book does not punish
// having levelled it). If the new one cannot go that high yet (an ultimate before hero level 6, say), the points
// that do not fit come back to spend.
function swapAbility(hero, index, key) {
  const old = hero.abilities[index];
  const fresh = newAbility(key);
  fresh.level = Math.min(old.level, levelCap(hero, fresh));
  hero.skillPoints += old.level - fresh.level;
  if (fresh.def.charges && fresh.level > 0) fresh.charges = abilityValue(fresh, fresh.def.charges.count);
  hero.abilities[index] = fresh;
  refreshPassives(hero);
}

// After a boss the players at the bottom get a free book. Returns who.
function giveFreeBooks(match) {
  if (!isRoshanRound(match.round)) return [];
  const bottom = playersAlive(match).sort((a, b) => playerValue(a) - playerValue(b));
  // Never the leader.
  const helped = bottom.slice(0, Math.min(FREE_BOOK_PLAYERS, bottom.length - 1));
  for (const player of helped) giveBook(player.game.hero, 'retrain');
  return helped;
}
