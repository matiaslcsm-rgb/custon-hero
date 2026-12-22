'use strict';

// The keys: what each one does, the ones the game comes with, and changing them. No DOM here; main.js remembers them.

const ABILITY_KEYS = 6;
const ACTIONS = [
  ...'qwerty'.split('').map((key, i) => ({ id: `ability${i + 1}`, name: `Habilidad ${i + 1}`, key })),
  ...'123456'.split('').map((key, i) => ({ id: `item${i + 1}`, name: `Ítem ${i + 1}`, key })),
  { id: 'neutral', name: 'Ítem neutral', key: 'g' },
  { id: 'shop', name: 'Tienda', key: 'b' },
  { id: 'attackMove', name: 'Avanzar atacando', key: 'a' },
  { id: 'stop', name: 'Frenar', key: 's' },
  { id: 'table', name: 'Jugadores', key: 'tab' },
  { id: 'duel', name: 'Duelo y apuestas', key: 'x' },
  { id: 'speed', name: 'Velocidad', key: 'm' },
  { id: 'sound', name: 'Sonido', key: 'l' },
  { id: 'help', name: 'Ayuda', key: 'h' },
  { id: 'pause', name: 'Pausa', key: 'p' },
];
// These always do the same, so nobody gets locked out of a menu.
const FIXED_KEYS = ['escape', 'enter', 'shift', 'control', 'alt', 'altgraph', 'meta', 'capslock', 'dead', 'unidentified', 'process'];
const KEY_LABELS = { tab: 'Tab', ' ': 'Espacio', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→' };

const KEYS = {};
resetKeys();

function resetKeys() {
  for (const action of ACTIONS) KEYS[action.id] = action.key;
}

// What was saved before, ignoring what no longer makes sense.
function loadKeys(saved) {
  resetKeys();
  if (!saved || typeof saved !== 'object') return;
  const wanted = Object.assign({}, KEYS);
  for (const { id } of ACTIONS) if (typeof saved[id] === 'string' && !FIXED_KEYS.includes(saved[id])) wanted[id] = saved[id];
  // Two actions on one key would leave one out of reach.
  if (new Set(Object.values(wanted)).size === ACTIONS.length) Object.assign(KEYS, wanted);
}

// The key of a keyboard event. The digits go by their place, since Shift turns them into signs.
function keyName(event) {
  const digit = /^Digit(\d)$/.exec(event.code || '');
  return digit ? digit[1] : String(event.key || '').toLowerCase();
}

function actionOf(key) {
  return Object.keys(KEYS).find((id) => KEYS[id] === key) || null;
}

function keyLabel(id) {
  return KEY_LABELS[KEYS[id]] || KEYS[id].toUpperCase();
}

// Gives a key to an action. If another one had it, they swap, so none is left without a key.
function setKey(id, key) {
  if (FIXED_KEYS.includes(key) || /^f\d+$/.test(key)) return false;
  const other = actionOf(key);
  if (other) KEYS[other] = KEYS[id];
  KEYS[id] = key;
  return true;
}

// ---- The order of the strip ----

// Two abilities trade places (and keys). Whatever was already ordered still goes to the same ability.
function swapAbilities(hero, a, b) {
  const list = hero.abilities;
  if (a === b || !list[a] || !list[b]) return false;
  [list[a], list[b]] = [list[b], list[a]];
  const order = hero.order;
  if (order && order.index === a) order.index = b;
  else if (order && order.index === b) order.index = a;
  return true;
}
