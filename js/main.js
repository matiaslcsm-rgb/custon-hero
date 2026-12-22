'use strict';

// Boot, input and the frame loop. The only file that knows about real time and the mouse.

const GAME_VERSION = '0.20.0 · Contras y controles';
document.getElementById('game-version').textContent = `Versión ${GAME_VERSION}`;

// ---- What the browser remembers ----

const RECORD_KEY = 'custon-hero.expedition';
const VOLUME_KEY = 'custon-hero.volume';
const HELP_KEY = 'custon-hero.help';
const TIPS_KEY = 'custon-hero.tips';
const DANGER_KEY = 'custon-hero.danger';
const RIVALS_KEY = 'custon-hero.rivals';
const KEYS_KEY = 'custon-hero.keys';
const DUEL_KEY = 'custon-hero.duel';
const RUN_KEY = 'custon-hero.run';
const FEATS_KEY = 'custon-hero.feats';

function readSaved(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (error) {
    return null;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    // Private windows can refuse to store: the game goes on without remembering.
  }
}

const screenCanvas = document.getElementById('screen');
const ctx = screenCanvas.getContext('2d');
// Everything is laid out on 1280 x 804, however big the window is; fitScreen paints it with the pixels it really has.
const canvas = { width: 1280, height: 804 };
const SHARPEST = 2;

function fitScreen() {
  const shown = screenCanvas.getBoundingClientRect().width * (window.devicePixelRatio || 1);
  const sharp = Math.max(1, Math.min(SHARPEST, shown / canvas.width));
  const width = Math.round(canvas.width * sharp);
  if (screenCanvas.width !== width) {
    screenCanvas.width = width;
    screenCanvas.height = Math.round(canvas.height * sharp);
  }
  ctx.setTransform(width / canvas.width, 0, 0, width / canvas.width, 0, 0);
}

const MAX_FRAME_TIME = 0.1;
const CLICK_SLACK = 10;

const CAST_MESSAGES = {
  unlearned: 'Todavía no la aprendiste',
  stunned: 'Estás aturdido',
  silenced: 'Estás silenciado',
  charges: 'No le quedan cargas',
  cooldown: 'Todavía se está recargando',
  mana: 'No alcanza el maná',
};
const BET_MESSAGES = {
  min: `La apuesta mínima es ${BET.min}`,
  max: 'Podés apostar hasta la mitad de tu oro',
  already: 'Ya apostaste en este duelo',
  closed: 'Las apuestas cierran cuando empieza la ronda',
};
const SHOP_MESSAGES = {
  gold: 'No te alcanza el oro',
  full: 'El inventario está lleno',
  closed: 'La tienda abre entre rondas',
  paragon: 'El Libro Mayor se compra una vez, con las 5 habilidades elegidas',
  none: 'No tenés ese libro',
  empty: 'Todavía no tenés habilidades para cambiar',
  owned: 'Ya tenés el fragmento',
  granted: 'Esa viene con el cetro: no se cambia con libros',
};

// The bans and the hero offer before a match. Null in the menu.
let setup = null;
// The match of 8 (null in the Expedition), and the human's own arena (what is drawn and controlled).
let match = null;
let game = null;
// The speed stays as the player left it from one match to the next.
const clock = createClock();
const view = {
  stage: createStage(),
  floaters: [],
  effects: [],
  marker: null,
  message: null,
  attackMoveArmed: false,
  targeting: null,
  shop: false,
  shopTab: 'built',
  hoverEnemy: null,
  spy: null,
  betAmount: 'quarter',
  mouse: { x: 0, y: 0 },
  speed: 1,
  volume: 0,
  help: false,
  table: false, // the players of the match, with Tab
  tip: null,
  paused: false,
  duelOpen: readSaved(DUEL_KEY) === true, // the panel of the duel and its bets, folded or not
  drag: null, // an ability or an item on its way to another place of the strip
};
// The screen of the controls: null, or { waiting: the action that takes the next key }.
let keysScreen = null;
loadKeys(readSaved(KEYS_KEY));
const tips = createTips(readSaved(TIPS_KEY));
const ear = createEar();
const mixer = createMixer(Number(readSaved(VOLUME_KEY)) || 0);

function canvasPoint(event) {
  const rect = screenCanvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * canvas.width / rect.width,
    y: (event.clientY - rect.top) * canvas.height / rect.height,
  };
}

function worldPoint(point) {
  const scale = worldScale(canvas);
  const { camera } = view.stage;
  return { x: point.x / scale - camera.x, y: point.y / scale - camera.y };
}

function enemyAt(point) {
  return unitUnder(game.sim.units.filter((unit) => !unit.dead && unit.team !== game.hero.team), point, CLICK_SLACK);
}

function say(text, good) {
  playSound(mixer, good ? 'coins' : 'no');
  view.message = { text, age: 0, good: Boolean(good) };
}

// The steps before playing: bans (only in a match), then hero.
function chooseMode(mode) {
  setup = createSetup(Date.now());
  setup.mode = mode;
  // The rivals you played against last time.
  const rivals = readSaved(RIVALS_KEY);
  if (RIVALS[rivals]) setup.rivals = rivals;
  if (mode === 'run') {
    // It starts at the hardest one you opened.
    setup.dangerOpen = Math.min(RUN.dangers, Number(readSaved(DANGER_KEY)) || 0);
    setup.danger = setup.dangerOpen;
    setup.feats = readSaved(FEATS_KEY) || {};
    setup.aiBans = [];
    setupBan(setup, null);
  }
}

// The best expedition so far, and with whom you finished it.
function saveRecord() {
  save(FEATS_KEY, withFeat(readSaved(FEATS_KEY), game));
  if (game.run.won && game.run.danger >= (Number(readSaved(DANGER_KEY)) || 0)) save(DANGER_KEY, Math.min(RUN.dangers, game.run.danger + 1));
  const best = readSaved(RECORD_KEY);
  const mine = { round: game.round, won: game.run.won };
  if (best && (best.won || (!mine.won && best.round >= mine.round))) return;
  save(RECORD_KEY, mine);
}

let record = readSaved(RECORD_KEY);

// ---- The Expedition that waits for you ----

// What is stored now, as text, to write only when something changed.
let stored = null;
let savedRun = null;

function keepRun() {
  const saved = saveRun(game);
  const text = saved && JSON.stringify(saved);
  if (!text || text === stored) return;
  stored = text;
  save(RUN_KEY, saved);
}

function dropRun() {
  stored = null;
  savedRun = null;
  save(RUN_KEY, null);
}

// The saved one, if it can still be read.
function findRun() {
  const saved = readSaved(RUN_KEY);
  savedRun = loadRun(saved) ? saved : null;
}

function resumeRun() {
  game = loadRun(savedRun);
  match = null;
  resetView();
}

function backToMenu() {
  game = null;
  match = null;
  view.paused = false;
  record = readSaved(RECORD_KEY);
  findRun();
}

function onPauseClick(point) {
  const { resume, leave, keys } = pauseButtons(canvas);
  if (inRect(point, keys)) keysScreen = { waiting: null };
  if (inRect(point, resume)) view.paused = false;
  else if (inRect(point, leave)) {
    if (game.run) keepRun();
    backToMenu();
  }
}

function onKeysClick(point) {
  const { reset, done } = keyScreenButtons(canvas);
  const row = keyRows(canvas).find((r) => inRect(point, r));
  if (inRect(point, done)) keysScreen = null;
  else if (inRect(point, reset)) {
    resetKeys();
    save(KEYS_KEY, KEYS);
    keysScreen.waiting = null;
  } else keysScreen.waiting = row ? row.id : null;
}

function onKeysKey(event) {
  event.preventDefault();
  const key = keyName(event);
  if (key === 'escape') {
    if (keysScreen.waiting) keysScreen.waiting = null;
    else keysScreen = null;
  } else if (keysScreen.waiting && setKey(keysScreen.waiting, key)) {
    save(KEYS_KEY, KEYS);
    keysScreen.waiting = null;
  }
}

function toggleDuel() {
  view.duelOpen = !view.duelOpen;
  save(DUEL_KEY, view.duelOpen);
}

function changeVolume() {
  nextVolume(mixer);
  save(VOLUME_KEY, mixer.level);
  playSound(mixer, 'click');
}

function toggleHelp() {
  view.help = !view.help;
  save(HELP_KEY, view.help);
}

function goFight() {
  if (canStartRunRound(game)) keepRun();
  if (!startRunRound(game)) return;
  view.shop = false;
  view.retraining = false;
}

function resetView() {
  Object.assign(view, { stage: createStage(), floaters: [], effects: [], marker: null, message: null, attackMoveArmed: false, targeting: null, retraining: false, shop: false, hoverEnemy: null, spy: null, paused: false });
}

function startGame(heroData) {
  if (setup.mode === 'run') {
    match = null;
    game = createRun(heroData, setup.seed, setup.danger);
  } else {
    match = matchFromSetup(setup, heroData);
    if (!match) return;
    game = humanPlayer(match).game;
  }
  setup = null;
  resetView();
}

function onBanClick(point) {
  const cell = banCells(canvas).find((c) => inRect(point, c));
  if (cell) setupBan(setup, cell.key);
  else if (inRect(point, banPassButton(canvas))) setupBan(setup, null);
}

function onSelectClick(point) {
  const card = selectCards(canvas, setup.offer).find((c) => inRect(point, c));
  if (card) startGame(card.data);
  else if (inRect(point, rerollButton(canvas))) rerollHeroes(setup);
  else if (setup.mode === 'run') {
    const { less, more } = dangerControls(canvas);
    if (inRect(point, less)) setup.danger = Math.max(0, setup.danger - 1);
    if (inRect(point, more)) setup.danger = Math.min(setup.dangerOpen, setup.danger + 1);
  } else {
    const { less, more } = dangerControls(canvas);
    if (inRect(point, less)) setup.rivals = Math.max(0, setup.rivals - 1);
    if (inRect(point, more)) setup.rivals = Math.min(RIVALS.length - 1, setup.rivals + 1);
    save(RIVALS_KEY, setup.rivals);
  }
}

function onDraftClick(point) {
  const card = draftCards(canvas, game).find((c) => inRect(point, c));
  if (card) pickDraft(game, card.key);
  else if (inRect(point, draftSkipButton(canvas))) skipDraft(game);
}

function onNeutralOfferClick(point) {
  const card = neutralCards(canvas, game).find((c) => inRect(point, c));
  if (card) pickNeutral(game, card.key);
  else if (inRect(point, draftSkipButton(canvas))) skipNeutral(game);
}

// ---- Abilities ----

function sayCastProblem(problem) {
  say(CAST_MESSAGES[problem === 'silenced' && game.hero.flags.stunned ? 'stunned' : problem]);
}

// A hotkey or a click on the bar: cast right away, start aiming, or flip a toggle.
function useAbility(index) {
  const hero = game.hero;
  const ability = hero.abilities[index];
  const cast = ability.def.cast;
  view.attackMoveArmed = false;
  view.targeting = null;
  if (ability.level === 0) {
    sayCastProblem('unlearned');
    return;
  }
  if (cast === 'passive') return;
  if (cast === 'toggle') {
    toggleAutocast(hero, index);
    return;
  }
  const problem = castProblem(hero, ability);
  if (problem) {
    sayCastProblem(problem);
    return;
  }
  if (cast === 'unit' || cast === 'point') view.targeting = { index };
  else orderCast(hero, index, null);
}

// Left click while aiming. A unit-target ability keeps aiming until the click lands on an enemy.
function confirmTarget(world) {
  const hero = game.hero;
  const index = view.targeting.index;
  let target = world;
  if (hero.abilities[index].def.cast === 'unit') {
    target = enemyAt(world);
    if (!target) {
      say('Elegí un enemigo');
      return;
    }
  }
  view.targeting = null;
  const problem = orderCast(hero, index, target);
  if (problem) sayCastProblem(problem);
}

function tryLevelUp(index) {
  const hero = game.hero;
  const ability = hero.abilities[index];
  const problem = levelProblem(hero, ability);
  if (problem === 'max') say('Ya está al máximo');
  else if (problem === 'points') say('No tenés puntos para repartir');
  else if (problem === 'heroLevel') say(`Sube cuando tu héroe llegue al nivel ${heroLevelForNextLevel(ability)}`);
  else levelUpAbility(hero, index);
}

// Pressing on a slot either uses it or starts moving it to another place: it is known on letting go.
const DRAG_FROM = 8; // pixels

function startDrag(kind, from, point) {
  view.drag = { kind, from, start: point, moved: false };
}

function endDrag(point) {
  const { kind, from, moved } = view.drag;
  view.drag = null;
  if (!moved) {
    if (kind === 'ability') useAbility(from);
    else tryUseItem(from);
    return;
  }
  const slots = kind === 'ability' ? abilityBarSlots(canvas, game.hero) : inventorySlots(canvas);
  const to = slots.find((slot) => inRect(point, slot));
  if (!to) return;
  if (kind === 'item') moveItem(game.hero, from, to.slot);
  else if (swapAbilities(game.hero, from, to.index)) view.targeting = null;
}

// Returns true if the click was on the ability bar (a slot or its "+").
function onBarClick(point) {
  for (const slot of abilityBarSlots(canvas, game.hero)) {
    if (view.retraining && inRect(point, slot)) {
      retrainAbility(slot.index);
      return true;
    }
    if (inRect(point, slot.plus) && canLevelAbility(game.hero, slot.ability)) {
      tryLevelUp(slot.index);
      return true;
    }
    if (inRect(point, slot)) {
      startDrag('ability', slot.index, point);
      return true;
    }
  }
  return false;
}

// ---- Items and the shop ----

function toggleShop() {
  if (shopOpen(game)) view.shop = !view.shop;
  else say(SHOP_MESSAGES.closed);
}

function tryUseItem(slot) {
  const problem = useItem(game.sim, game.hero, slot);
  if (problem && CAST_MESSAGES[problem]) say(CAST_MESSAGES[problem]);
}

function trySellItem(slot) {
  const item = itemAt(game.hero, slot);
  if (!item) return;
  if (!sellFromInventory(game, slot)) {
    say('Los ítems se venden entre rondas');
    return;
  }
  // Selling the scepter can take away the ability being aimed.
  view.targeting = null;
  say(`Vendiste ${DB.items[item.key].dname} por ${sellPrice(item.key)} de oro`);
}

// ---- Books ----

function retrainAbility(index) {
  view.retraining = false;
  const problem = useBook(game, 'retrain', index);
  if (problem) say(SHOP_MESSAGES[problem]);
}

// The book waits for you to choose the ability.
function onBookButton(kind) {
  const problem = bookUseProblem(game, kind);
  if (problem) {
    say(SHOP_MESSAGES[problem]);
    return;
  }
  view.targeting = null;
  view.attackMoveArmed = false;
  view.retraining = !view.retraining;
  view.shop = false;
}

function buyCard(card) {
  const problem = card.book ? buyBook(game, card.book) : card.aghanim === 'shard' ? buyShard(game) : buyFromShop(game, card.key);
  if (problem) say(SHOP_MESSAGES[problem]);
  else if (card.book === 'tonic') say(`+${BOOKS.tonic.attrs} a todos los atributos`, true);
  else if (card.book === 'retrain') say(`Compraste ${BOOKS[card.book].name}: se usa abajo, junto al inventario`, true);
}

// Returns true if the click was on the shop, its button, the books or the inventory.
function onShopClick(point, button) {
  const shopping = view.shop && shopOpen(game);
  if (shopping && inRect(point, shopPanelRect(canvas))) {
    const tab = shopTabButtons(canvas).find((t) => inRect(point, t));
    if (tab && button === 0) view.shopTab = tab.key;
    const card = shopCards(canvas, view.shopTab).find((c) => inRect(point, c));
    if (card && button === 0) buyCard(card);
    return true;
  }
  const book = bookButtons(canvas, game.hero).find((b) => inRect(point, b));
  if (book) {
    if (button === 0) onBookButton(book.kind);
    return true;
  }
  if (inRect(point, shopButton(canvas))) {
    if (button === 0) toggleShop();
    return true;
  }
  const slot = inventorySlots(canvas).concat(neutralSlot(canvas)).find((s) => inRect(point, s));
  if (!slot) return false;
  if (button === 0 && slot.slot !== NEUTRAL_SLOT && itemAt(game.hero, slot.slot)) startDrag('item', slot.slot, point);
  else if (button === 0) tryUseItem(slot.slot);
  else if (button === 2) trySellItem(slot.slot);
  return true;
}

// ---- The players' table ----

// A click on a row opens what that player has; a second click (or Esc) closes it.
function toggleTable() {
  view.table = !view.table;
  if (!view.table) view.spy = null;
}

function onTableClick(point) {
  const row = playerTableRows(canvas, match).find((r) => inRect(point, r));
  if (row) {
    view.spy = view.spy === row.player.index ? null : row.player.index;
    return true;
  }
  if (view.spy !== null && inRect(point, spyPanelRect(canvas))) {
    view.spy = null;
    return true;
  }
  return false;
}

// ---- Bets ----

// Returns true if the click was on the betting panel.
function onBetClick(point) {
  if (!duelPanelMode(match)) return false;
  if (inRect(point, duelTab(canvas))) {
    toggleDuel();
    return true;
  }
  if (!view.duelOpen || !inRect(point, betPanelRect(canvas))) return false;
  if (duelPanelMode(match) !== 'bet') return true;
  const controls = betControls(canvas);
  const chip = controls.chips.find((c) => inRect(point, c));
  if (chip) view.betAmount = chip.key;
  const side = controls.sides.find((c) => inRect(point, c));
  if (side) {
    const human = humanPlayer(match);
    const amount = betChipAmount(human, view.betAmount);
    const problem = placeBet(match, human, side.side, amount);
    if (problem) say(BET_MESSAGES[problem] || 'No se puede apostar ahora');
    else say(`Apostaste ${amount} a ${duelSide(match.duel, side.side).name}`, true);
  }
  return true;
}

// ---- Input ----

screenCanvas.addEventListener('mousemove', (event) => {
  view.mouse = canvasPoint(event);
  if (view.drag && Math.hypot(view.mouse.x - view.drag.start.x, view.mouse.y - view.drag.start.y) > DRAG_FROM) view.drag.moved = true;
});

window.addEventListener('mouseup', (event) => {
  if (event.button !== 0 || !view.drag) return;
  if (!game || view.paused || endingText(game) || game.draft || game.neutralOffer || runWaits(game)) view.drag = null;
  else endDrag(canvasPoint(event));
});

screenCanvas.addEventListener('contextmenu', (event) => event.preventDefault());

screenCanvas.addEventListener('mousedown', (event) => {
  const point = canvasPoint(event);
  view.mouse = point;
  startMixer(mixer);
  if (keysScreen) {
    if (event.button === 0) onKeysClick(point);
    return;
  }
  if (!game) {
    if (event.button !== 0) return;
    playSound(mixer, 'click');
    if (!setup) {
      const mode = modeCards(canvas).find((card) => inRect(point, card));
      if (inRect(point, keysButton(canvas))) keysScreen = { waiting: null };
      else if (mode) chooseMode(mode.key);
      else if (savedRun && inRect(point, resumeButton(canvas))) resumeRun();
    } else if (setup.step === 'ban') onBanClick(point);
    else onSelectClick(point);
    return;
  }
  if (endingText(game)) {
    if (game.run) saveRecord();
    backToMenu();
    return;
  }
  if (view.paused) {
    if (event.button === 0) onPauseClick(point);
    return;
  }
  if (game.draft) {
    if (event.button === 0) onDraftClick(point);
    return;
  }
  if (game.neutralOffer) {
    if (event.button === 0) onNeutralOfferClick(point);
    return;
  }
  if (game.run && game.run.encounter) {
    const card = event.button === 0 && encounterCards(canvas, game).find((c) => inRect(point, c));
    if (card) say(takeChoice(game, card.index) || encounterProblem(game, card.index), game.run.encounter === null);
    return;
  }
  if (game.run && game.run.relicOffer) {
    const relic = relicCards(canvas, game).find((card) => inRect(point, card));
    if (relic && event.button === 0) pickRelic(game, relic.key);
    return;
  }
  if (game.run && game.run.options) {
    const path = pathCards(canvas, game).find((card) => inRect(point, card));
    if (path && event.button === 0) pickPath(game, path.key);
    return;
  }
  if (game.run && inRect(point, goButton(canvas)) && canStartRunRound(game)) {
    if (event.button === 0) goFight();
    return;
  }
  if (onShopClick(point, event.button)) return;
  if (inRect(point, speedButton(canvas))) {
    if (event.button === 0) nextSpeed(clock);
    return;
  }
  if (inRect(point, soundButton(canvas))) {
    if (event.button === 0) changeVolume();
    return;
  }
  if (event.button === 0 && match && inRect(point, tableButton(canvas))) {
    toggleTable();
    return;
  }
  if (event.button === 0 && match && view.table && onTableClick(point)) return;
  if (event.button === 0 && match && onBetClick(point)) return;
  // The strip is not the arena: a click that misses a button there never moves the hero.
  if (point.y >= viewHeight(canvas)) {
    if (event.button === 0) onBarClick(point);
    return;
  }
  const world = worldPoint(point);
  // The forest is only a view: walking there means walking to the edge.
  world.x = Math.max(0, Math.min(ARENA.width, world.x));
  world.y = Math.max(0, Math.min(ARENA.height, world.y));
  if (event.button === 2) {
    if (view.targeting) {
      view.targeting = null;
      return;
    }
    // Right click: attack the enemy under the cursor, otherwise walk there.
    const enemy = enemyAt(world);
    if (enemy) orderAttack(game.hero, enemy);
    else orderMove(game.hero, world.x, world.y);
    view.marker = { x: world.x, y: world.y, age: 0, attack: Boolean(enemy) };
    view.attackMoveArmed = false;
  } else if (event.button === 0) {
    if (view.targeting) {
      confirmTarget(world);
    } else if (view.attackMoveArmed) {
      const enemy = enemyAt(world);
      if (enemy) orderAttack(game.hero, enemy);
      else orderAttackMove(game.hero, world.x, world.y);
      view.marker = { x: world.x, y: world.y, age: 0, attack: true };
      view.attackMoveArmed = false;
    }
  }
});

function nothingToCancel() {
  return !view.retraining && !view.shop && !view.table && view.spy === null && !view.attackMoveArmed && !view.targeting;
}

// Going to another tab does not cost you the fight.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && !endingText(game)) view.paused = true;
});

window.addEventListener('keydown', (event) => {
  startMixer(mixer);
  if (keysScreen) {
    onKeysKey(event);
    return;
  }
  if (!game || endingText(game)) return;
  const key = keyName(event);
  const action = actionOf(key);
  const pauses = action === 'pause' || (event.key === 'Escape' && (view.paused || nothingToCancel()));
  if (pauses && !event.repeat) {
    view.paused = !view.paused;
    return;
  }
  if (view.paused || game.draft || game.neutralOffer || runWaits(game)) return;
  const index = abilityHotkeys(game.hero.abilities).indexOf(key);
  const levelling = event.shiftKey || event.ctrlKey;

  if (index !== -1) {
    // Ctrl + key is Dota's way to level up, but the browser keeps some (Ctrl+W closes the tab), so Shift works too.
    event.preventDefault();
    if (event.repeat) return;
    if (view.retraining) retrainAbility(index);
    else if (levelling) tryLevelUp(index);
    else if (!event.altKey && !event.metaKey) useAbility(index);
    return;
  }
  if (levelling) return;
  if (action && !event.altKey && !event.metaKey) event.preventDefault();
  const once = (id) => action === id && !event.repeat;
  for (let slot = 0; slot < INVENTORY_SIZE; slot++) if (once(`item${slot + 1}`)) tryUseItem(slot);
  if (once('neutral')) tryUseItem(NEUTRAL_SLOT);
  if (once('table') && match) toggleTable();
  if (once('duel') && match) toggleDuel();
  if (once('shop')) toggleShop();
  if (key === 'enter' && game.run && !event.repeat) goFight();
  if (once('speed')) nextSpeed(clock);
  if (once('sound')) changeVolume();
  if (once('help')) toggleHelp();
  if (action === 'attackMove') {
    view.attackMoveArmed = true;
    view.targeting = null;
  }
  if (action === 'stop') {
    orderStop(game.hero);
    view.attackMoveArmed = false;
    view.targeting = null;
  }
  if (key === 'escape') {
    view.retraining = false;
    view.shop = false;
    view.spy = null;
    view.table = false;
    view.attackMoveArmed = false;
    view.targeting = null;
  }
});

// ---- Frame loop ----

// Turns what happened in the simulation into things to draw.
function consumeEvents() {
  feedStage(view.stage, game.sim.events);
  playCues(mixer, listenGame(ear, game, game.sim.events));
  for (const event of game.sim.events) {
    if (event.type === 'damage') {
      if (event.amount < 0.5) continue;
      view.floaters.push({
        x: event.x,
        y: event.y,
        text: String(Math.round(event.amount)),
        age: 0,
        kind: 'damage',
        onHero: event.targetId === game.hero.id,
      });
    } else if (event.type === 'crit') {
      // The hit already left its number: turn that one into the big red one.
      const hit = view.floaters.find((floater) => floater.age === 0 && floater.kind === 'damage'
        && floater.x === event.x && floater.y === event.y);
      if (hit) Object.assign(hit, { kind: 'crit', text: `${Math.round(event.amount)}!` });
    } else if (event.type === 'miss') {
      view.floaters.push({ x: event.x, y: event.y, text: 'falló', age: 0, kind: 'miss' });
    } else if (event.type === 'text') {
      view.floaters.push({ x: event.x, y: event.y - 30, text: event.text, age: 0, kind: 'text' });
    } else if (event.type === 'fx') {
      view.effects.push(Object.assign({ age: 0 }, event));
    }
  }
  game.sim.events.length = 0;
}

function ageView(dt) {
  for (const floater of view.floaters) floater.age += dt;
  view.floaters = view.floaters.filter((floater) => floater.age < FLOATER_TIME);
  for (const fx of view.effects) fx.age += dt;
  view.effects = view.effects.filter((fx) => fx.age < FX_TIME);
  if (view.marker) {
    view.marker.age += dt;
    if (view.marker.age >= MARKER_TIME) view.marker = null;
  }
  if (view.message) {
    view.message.age += dt;
    if (view.message.age >= MESSAGE_TIME) view.message = null;
  }
}

view.help = readSaved(HELP_KEY) === true;

let lastTime = null;
const KEEP_EVERY = 1000;
let lastKept = 0;

function frame(now) {
  const elapsed = lastTime === null ? 0 : Math.min(MAX_FRAME_TIME, (now - lastTime) / 1000);
  lastTime = now;
  fitScreen();
  document.getElementById('game-version').hidden = Boolean(game);

  if (game && view.paused) {
    // Nothing moves, but whoever is there has to be on stage (paused before the first frame, say).
    stepStage(view.stage, game.sim, 0, game.hero);
    drawGame(ctx, canvas, game, view);
  } else if (game) {
    if (game.run) advanceMatch(game, clock, elapsed, stepRun);
    else advanceMatch(match, clock, elapsed);
    view.speed = clock.speed;
    view.volume = mixer.level;
    ageView(elapsed);
    // First who is there, then what happened to them.
    stepStage(view.stage, game.sim, elapsed * clock.speed, game.hero);
    consumeEvents();
    if (endingText(game) || game.draft || game.neutralOffer) view.targeting = null;
    if (!shopOpen(game)) view.retraining = false;
    if (game.run && endingText(game)) {
      if (stored) dropRun();
    } else if (game.run && now - lastKept > KEEP_EVERY) {
      lastKept = now;
      keepRun();
    }
    if (stepTips(tips, game, view, elapsed)) save(TIPS_KEY, [...tips.over]);
    view.tip = tips.current;
    view.hoverEnemy = enemyAt(worldPoint(view.mouse));
    drawGame(ctx, canvas, game, view);
  } else if (!setup) {
    drawMenu(ctx, canvas, view.mouse, record, now / 1000, savedRun);
  } else if (setup.step === 'ban') {
    drawBan(ctx, canvas, setup, view.mouse);
  } else {
    drawSelect(ctx, canvas, setup, view.mouse, now / 1000);
  }
  if (keysScreen) drawKeys(ctx, canvas, keysScreen.waiting, view.mouse);
  requestAnimationFrame(frame);
}

async function boot() {
  fitScreen();
  try {
    await loadDB();
  } catch (error) {
    ctx.fillStyle = '#d8dce6';
    ctx.font = '20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`No se pudieron cargar los datos (${error.message}).`, canvas.width / 2, canvas.height / 2);
    ctx.fillText('Abrí el juego desde el servidor local, no con doble clic.', canvas.width / 2, canvas.height / 2 + 30);
    return;
  }
  findRun();
  requestAnimationFrame(frame);
}

boot();
