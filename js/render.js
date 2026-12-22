'use strict';

// Draws the screens and the HUD; the world itself is in js/paint.js. Reads the game state, never changes it.

const ATTR_COLORS = { str: '#c0392b', agi: '#27ae60', int: '#2980b9', all: '#8e44ad' };
const ATTR_LABELS = { str: 'Fuerza', agi: 'Agilidad', int: 'Inteligencia', all: 'Universal' };
const FLOATER_TIME = 0.8;
const MARKER_TIME = 0.5;
const FX_TIME = 0.45;
const MESSAGE_TIME = 1.8;
const ZONE_FADE_TIME = 0.5;
const CARD = { width: 220, height: 362, gap: 20, columns: 5, top: 112, figure: 110 };
const BAN = { columns: 9, width: 136, height: 45, gap: 4, top: 90 };
const DRAFT = { columns: 4, width: 296, height: 126, gap: 12, top: 88 };
// Everything you need while fighting goes in a strip under the arena, never over it.
const STRIP = { height: 84 };
const BAR = { size: 56, gap: 6, bottom: 8, plusHeight: 14, plusGap: 2 };
const INVENTORY = { size: 42, gap: 4, columns: 6, margin: 10 };
const SHOP = { columns: 6, width: 166, height: 150, gap: 8, left: 32, top: 84, icon: 36 };
const GIFT_COLOR = '#e8b04a';
const FONT = 'system-ui, sans-serif';

// What a unit cannot do right now, in the order it is shown over its head.
const STATUS_LABELS = [
  { flag: 'stunned', text: 'aturdido', color: '#f2e08a' },
  { flag: 'taunted', text: 'provocado', color: '#f28c38' },
  { flag: 'rooted', text: 'inmóvil', color: '#8fd3f4' },
  { flag: 'silenced', text: 'silenciado', color: '#c792ea' },
  { flag: 'disarmed', text: 'desarmado', color: '#d8dce6' },
];
const SLOW_LABEL = { text: 'lento', color: '#6aa8f0' };

const SLOT_STATE_TEXT = {
  unlearned: 'Sin aprender',
  passive: 'Pasiva: siempre activa',
  on: 'Prendida: se usa sola en cada ataque',
  off: 'Apagada',
  silenced: 'No podés lanzarla ahora',
  charges: 'Sin cargas',
  cooldown: 'Recargando',
  mana: 'No alcanza el maná',
  ready: 'Lista',
};
const SLOT_BORDERS = { ready: '#8a93a6', on: '#4cc35a', mana: '#4a8fe0', passive: '#5a6274' };
const ITEM_STAT_TEXT = {
  bonus_damage: '+{v} de daño',
  bonus_armor: '+{v} de armadura',
  bonus_attack_speed: '+{v} vel. de ataque',
  bonus_strength: '+{v} Fuerza',
  bonus_agility: '+{v} Agilidad',
  bonus_intellect: '+{v} Inteligencia',
  bonus_movement_speed: '+{v} de movimiento',
  lifesteal_percent: '{v}% de robo de vida',
  spell_amp: '+{v}% daño de habilidades',
  spell_lifesteal: '+{v}% de robo de vida con habilidades',
  bonus_cooldown: '{v}% menos de recarga en habilidades e ítems',
  manacost_reduction: '{v}% menos de costo de maná',
  bonus_health: '+{v} de vida',
  bonus_mana: '+{v} de maná',
  bonus_mana_regen: '+{v} de regeneración de maná',
  mana_regen_multiplier: '+{v}% regeneración de maná',
};
const CAST_LABELS = {
  passive: 'Pasiva',
  none: 'Sin objetivo',
  unit: 'A un enemigo',
  ally: 'Sobre vos',
  point: 'A un punto',
  toggle: 'Modificador de ataque',
};

// Where the arena ends and the strip begins.
function viewHeight(canvas) {
  return canvas.height - STRIP.height;
}

function worldScale(canvas) {
  return canvas.width / ARENA.width;
}

function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function inRect(point, rect) {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(longer).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ---- Layout shared with the click handling ----

// Hero cards of the selection screen (the offer of hero data), in canvas pixels.
function selectCards(canvas, heroes) {
  const columns = Math.min(CARD.columns, heroes.length);
  const rowWidth = columns * CARD.width + (columns - 1) * CARD.gap;
  const left = (canvas.width - rowWidth) / 2;
  return heroes.map((data, index) => ({
    data,
    x: left + (index % columns) * (CARD.width + CARD.gap),
    y: CARD.top + Math.floor(index / columns) * (CARD.height + CARD.gap),
    width: CARD.width,
    height: CARD.height,
  }));
}

function rerollButton(canvas) {
  return { x: canvas.width / 2 - 170, y: CARD.top + CARD.height + 24, width: 340, height: 38 };
}

// The ability cells of the ban screen, in the batch order (grouped by the hero they come from).
function banCells(canvas) {
  const rowWidth = BAN.columns * BAN.width + (BAN.columns - 1) * BAN.gap;
  const left = (canvas.width - rowWidth) / 2;
  return draftPool().map((key, index) => ({
    key,
    x: left + (index % BAN.columns) * (BAN.width + BAN.gap),
    y: BAN.top + Math.floor(index / BAN.columns) * (BAN.height + BAN.gap),
    width: BAN.width,
    height: BAN.height,
  }));
}

function banPassButton(canvas) {
  return { x: canvas.width / 2 - 130, y: canvas.height - 82, width: 260, height: 34 };
}

function heroPanelRect(canvas) {
  return { x: 10, y: viewHeight(canvas) + 4, width: 400, height: 76 };
}

// Your place in the match; it opens the table of players.
function tableButton(canvas) {
  const panel = heroPanelRect(canvas);
  return { x: panel.x, y: panel.y + 57, width: 220, height: 18 };
}

// One slot per ability, in the order of the hero's list, each with its "+" button above.
function abilityBarSlots(canvas, hero) {
  const keys = abilityHotkeys(hero.abilities);
  const order = hero.abilities.map((ability, index) => index);
  const width = order.length * BAR.size + (order.length - 1) * BAR.gap;
  const left = (canvas.width - width) / 2;
  const y = canvas.height - BAR.bottom - BAR.size;
  return order.map((index, position) => {
    const x = left + position * (BAR.size + BAR.gap);
    return {
      index,
      ability: hero.abilities[index],
      key: keys[index],
      x,
      y,
      width: BAR.size,
      height: BAR.size,
      plus: { x, y: y - BAR.plusGap - BAR.plusHeight, width: BAR.size, height: BAR.plusHeight },
    };
  });
}

// The six inventory slots, bottom right, in order.
function inventorySlots(canvas) {
  const rows = INVENTORY_SIZE / INVENTORY.columns;
  const step = INVENTORY.size + INVENTORY.gap;
  const left = canvas.width - INVENTORY.margin - INVENTORY.columns * step + INVENTORY.gap;
  const top = canvas.height - INVENTORY.margin - rows * step + INVENTORY.gap;
  return Array.from({ length: INVENTORY_SIZE }, (none, slot) => ({
    slot,
    key: keyLabel(`item${slot + 1}`),
    x: left + (slot % INVENTORY.columns) * step,
    y: top + Math.floor(slot / INVENTORY.columns) * step,
    width: INVENTORY.size,
    height: INVENTORY.size,
  }));
}

function shopButton(canvas) {
  return { x: canvas.width - INVENTORY.margin - 104, y: viewHeight(canvas) + 5, width: 104, height: 22 };
}

// Two tabs, so every card has room: what comes built (then the books and Aghanim), and the parts.
const SHOP_TABS = [
  { key: 'built', label: 'Armados y libros' },
  { key: 'counters', label: 'Contras' },
  { key: 'parts', label: 'Partes' },
];

function shopTabButtons(canvas) {
  const panel = shopPanelRect(canvas);
  return SHOP_TABS.map((tab, i) => ({ key: tab.key, label: tab.label, x: panel.x + 90 + i * 148, y: panel.y + 6, width: 140, height: 24 }));
}

function shopCards(canvas, tab) {
  const items = DB.batch.items.filter((key) => Boolean((DB.items[key].components || []).length) === (tab !== 'parts'))
    .map((key) => ({ key, book: null, aghanim: null }));
  const entries = tab === 'counters' ? DB.counters.map((key) => ({ key, book: null, aghanim: null })) : tab === 'parts' ? items : items.concat(BOOK_KINDS.map((kind) => ({ key: kind, book: kind, aghanim: null })))
    .concat([{ key: SCEPTER, book: null, aghanim: 'scepter' }, { key: SHARD, book: null, aghanim: 'shard' }]);
  return entries.map(({ key, book, aghanim }, index) => ({
    key,
    book,
    aghanim,
    x: SHOP.left + (index % SHOP.columns) * (SHOP.width + SHOP.gap),
    y: SHOP.top + Math.floor(index / SHOP.columns) * (SHOP.height + SHOP.gap),
    width: SHOP.width,
    height: SHOP.height,
  }));
}

// The neutral item's own slot, left of the inventory (G).
function neutralSlot(canvas) {
  const first = inventorySlots(canvas)[0];
  return { slot: NEUTRAL_SLOT, key: keyLabel('neutral'), x: first.x - 10 - INVENTORY.size, y: first.y, width: INVENTORY.size, height: INVENTORY.size };
}

// The books you own, over the inventory; only those you have.
const BOOK_BUTTON = { width: 72, height: 22, gap: 6 };

function bookButtons(canvas, hero) {
  const left = soundButton(canvas).x + soundButton(canvas).width + 6;
  const books = bookStash(hero);
  return ['retrain'].filter((kind) => books[kind] > 0).map((kind, row) => ({
    kind,
    x: left + row * (BOOK_BUTTON.width + BOOK_BUTTON.gap),
    y: shopButton(canvas).y,
    width: BOOK_BUTTON.width,
    height: BOOK_BUTTON.height,
  }));
}

function shopPanelRect(canvas) {
  // As tall as the longest tab, so it does not jump when switching.
  const last = SHOP_TABS.map((tab) => shopCards(canvas, tab.key).pop()).sort((a, b) => b.y - a.y)[0];
  const top = SHOP.top - 36;
  return {
    x: SHOP.left - 12,
    y: top,
    width: SHOP.columns * (SHOP.width + SHOP.gap) - SHOP.gap + 24,
    height: last.y + last.height + 12 - top,
  };
}

// What an item gives, in words: its plain stats, then what is special about it.
function itemSummary(key) {
  const stats = (DB.items[key].attrib || [])
    .filter((attrib) => ITEM_STAT_TEXT[attrib.key])
    .map((attrib) => ITEM_STAT_TEXT[attrib.key].replace('{v}', parseFloat(attrib.value)));
  const stops = stopsTraits(key).map((trait) => TRAITS[trait].prey);
  const special = `${stops.length ? `Contra ${stops.join(' y ')}. ` : ''}${(ITEM_DEFS[key] && ITEM_DEFS[key].text) || ''}`;
  if (!special) return stats.join(' · ') + '.';
  return stats.length ? stats.join(' · ') + '. ' + special : special;
}

// ---- What to say about a unit ----

function unitStatusLabels(unit) {
  const labels = STATUS_LABELS.filter((status) => unit.flags[status.flag]);
  if (unit.baseStats.moveSpeed > 0 && unit.stats.moveSpeed < unit.baseStats.moveSpeed) labels.push(SLOW_LABEL);
  return labels;
}

// Effects that come from the creeps, not from an ability or an item.
const EFFECT_NAMES = { creep_bash: 'Aturdido', boss: 'Aturdido', boss_web: 'Veneno del piso' };

// Timed effects on the hero: its own buffs, what enemies put on it, and a channel in progress.
function heroEffects(hero) {
  const effects = [];
  if (hero.channel) effects.push({ text: 'Canalizando', time: hero.channel.duration - hero.channel.age, good: true });
  for (const mod of hero.mods) {
    if (mod.passive) continue;
    const key = mod.id.split(':')[0];
    const icon = RELICS[key] ? `relic_${key}` : key;
    const source = DB.abilities[key] || DB.items[key];
    const name = key === 'gift' ? (mod.sourceId === hero.id ? giftOf(hero).name : 'Don del rival') : RELICS[key] ? RELICS[key].name : source ? source.dname : EFFECT_NAMES[key] || key;
    effects.push({
      text: mod.stacks > 1 ? `${name} x${mod.stacks}` : name,
      time: mod.duration,
      icon: DB.icons[icon] ? icon : null,
      good: mod.sourceId === hero.id,
    });
  }
  return effects;
}

function slotState(hero, ability) {
  if (ability.level === 0) return 'unlearned';
  if (ability.def.cast === 'passive') return 'passive';
  if (ability.def.cast === 'toggle') return ability.autocast ? 'on' : 'off';
  return castProblem(hero, ability) || 'ready';
}

// ---- Before the match: bans and hero ----

function drawButton(ctx, rect, text, hover, enabled) {
  ctx.fillStyle = !enabled ? '#1b2030' : hover ? '#3a4154' : '#262c3a';
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = enabled ? '#d8dce6' : '#5a6274';
  ctx.font = `15px ${FONT}`;
  ctx.fillText(text, rect.x + rect.width / 2, rect.y + rect.height / 2 + 5);
}

function abilityNames(keys) {
  return keys.map((key) => DB.abilities[key].dname).join(', ');
}

function drawBan(ctx, canvas, setup, mouse) {
  ctx.fillStyle = '#151922';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b04a';
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText('Baneá una habilidad', canvas.width / 2, 48);
  ctx.fillStyle = '#8a93a6';
  ctx.font = `14px ${FONT}`;
  ctx.fillText('Nadie va a poder elegirla en esta partida. Las tachadas ya las banearon los rivales. ★ es definitiva.', canvas.width / 2, 76);

  let hovered = null;
  for (const cell of banCells(canvas)) {
    const taken = setup.aiBans.includes(cell.key);
    const hover = !taken && inRect(mouse, cell);
    if (inRect(mouse, cell)) hovered = cell.key;
    const def = ABILITY_DEFS[cell.key];
    ctx.fillStyle = taken ? '#141720' : hover ? '#3a2a2a' : '#1b2030';
    ctx.fillRect(cell.x, cell.y, cell.width, cell.height);
    ctx.lineWidth = 2;
    ctx.strokeStyle = hover ? '#e65a46' : def.ult ? '#6b5a2e' : '#333a4c';
    ctx.strokeRect(cell.x, cell.y, cell.width, cell.height);
    drawIcon(ctx, cell.key, cell.x + 6, cell.y + 6, 40, taken);
    ctx.textAlign = 'left';
    ctx.fillStyle = taken ? '#5a6274' : '#e8ecf4';
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText(DB.abilities[cell.key].dname, cell.x + 54, cell.y + 22, cell.width - 60);
    ctx.fillStyle = taken ? '#4a5060' : '#8a93a6';
    ctx.font = `11px ${FONT}`;
    ctx.fillText(`${def.ult ? '★ ' : ''}de ${abilityOwnerName(cell.key)}`, cell.x + 54, cell.y + 38, cell.width - 60);
    if (taken) {
      ctx.strokeStyle = '#e65a46';
      ctx.beginPath();
      ctx.moveTo(cell.x + 6, cell.y + cell.height / 2);
      ctx.lineTo(cell.x + cell.width - 6, cell.y + cell.height / 2);
      ctx.stroke();
    }
  }

  const button = banPassButton(canvas);
  drawButton(ctx, button, 'No banear nada', inRect(mouse, button), true);
  ctx.textAlign = 'center';
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = '#b8c0d0';
  // What the ability under the mouse does (ours, from data/names.json).
  const text = hovered ? `${DB.abilities[hovered].dname}: ${DB.abilities[hovered].desc || ''}` : '';
  wrapText(ctx, text, canvas.width - 120).slice(0, 2).forEach((line, row) => {
    ctx.fillText(line, canvas.width / 2, canvas.height - 30 + row * 15);
  });
}

function drawSelect(ctx, canvas, setup, mouse, time) {
  ctx.fillStyle = '#151922';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b04a';
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillText('Elegí tu héroe', canvas.width / 2, 90);

  for (const card of selectCards(canvas, setup.offer)) {
    const { data } = card;
    const stats = heroStats(data, 1);
    ctx.fillStyle = inRect(mouse, card) ? '#262c3a' : '#1b2030';
    ctx.fillRect(card.x, card.y, card.width, card.height);
    ctx.fillStyle = ATTR_COLORS[data.primary_attr];
    ctx.fillRect(card.x, card.y, card.width, 6);

    // It turns to look at you and marches in place under the mouse.
    const over = inRect(mouse, card);
    drawFigure(ctx, DB.looks.heroes[data.name], card.x + card.width / 2, card.y + CARD.figure, 28, Math.PI / 2 + Math.sin(time * 0.8 + card.x) * 0.5, time + card.x, over ? 1 : 0);

    const feat = setup.feats && setup.feats[data.name];
    if (feat !== undefined) {
      drawIcon(ctx, 'feat', card.x + 10, card.y + 16, 30);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#e8b04a';
      ctx.font = `bold 12px ${FONT}`;
      outlined(ctx, `Peligro ${feat}`, card.x + 10, card.y + 62);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8ecf4';
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText(data.title || data.localized_name, card.x + 14, card.y + CARD.figure + 38);
    ctx.fillStyle = '#8a93a6';
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`${ATTR_LABELS[data.primary_attr]} · ${data.attack_type === 'Melee' ? `de cerca (−${MELEE_TOUGHNESS}% de daño)` : 'a distancia'}`, card.x + 14, card.y + CARD.figure + 60);
    ctx.fillStyle = '#b8c0d0';
    ctx.font = `13px ${FONT}`;
    // The hero is a base of attributes and a gift; the abilities come from the draft.
    const lines = [
      `Fuerza ${data.base_str} (+${data.str_gain}) · Agilidad ${data.base_agi} (+${data.agi_gain})`,
      `Inteligencia ${data.base_int} (+${data.int_gain} por nivel)`,
      `Vida ${Math.round(stats.maxHp)} · Maná ${Math.round(stats.maxMana)}`,
      `Daño ${Math.round(stats.damageMin)}-${Math.round(stats.damageMax)} · Alcance ${stats.attackRange}`,
      `Armadura ${stats.armor.toFixed(1)} · Movimiento ${stats.moveSpeed}`,
    ];
    lines.forEach((line, row) => {
      ctx.fillText(line, card.x + 14, card.y + CARD.figure + 83 + row * 18, card.width - 24);
    });
    const gift = GIFTS[data.name];
    ctx.fillStyle = GIFT_COLOR;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText(gift.name, card.x + 14, card.y + CARD.figure + 180);
    ctx.font = `12px ${FONT}`;
    wrapText(ctx, gift.text, card.width - 24).slice(0, 3).forEach((line, row) => {
      ctx.fillText(line, card.x + 14, card.y + CARD.figure + 197 + row * 15);
    });
    ctx.fillStyle = '#7edb8a';
    ctx.fillText(`Caza a ${TRAITS[PREY[data.name]].prey}`, card.x + 14, card.y + CARD.figure + 243, card.width - 24);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a93a6';
  ctx.font = `15px ${FONT}`;
  ctx.fillText('El héroe pone los atributos y su don. Las habilidades las vas eligiendo durante la partida, de cualquier héroe.', canvas.width / 2, 690);

  const reroll = rerollButton(canvas);
  const label = setup.rerolled ? 'Ya volviste a sortear' : 'Volver a sortear (una vez; el primero queda)';
  drawButton(ctx, reroll, label, inRect(mouse, reroll), canReroll(setup));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#b8c0d0';
  ctx.font = `14px ${FONT}`;
  const bans = setupBans(setup);
  const bansText = setup.mode === 'run' ? 'En la Expedición no hay baneos.' : bans.length ? `Habilidades baneadas: ${abilityNames(bans)}.` : 'No hay habilidades baneadas.';
  ctx.fillText(bansText, canvas.width / 2, reroll.y + 72, canvas.width - 80);
  ctx.fillStyle = '#8a93a6';
  if (setup.mode === 'run') drawDanger(ctx, canvas, setup, mouse);
  else drawRivals(ctx, canvas, setup, mouse);
}

// ---- Choosing the mode, and the Expedition's screens ----

const MODES = [
  { key: 'match', name: 'Partida de 8', color: '#e8b04a', lines: ['Vos contra 7 rivales, cada uno en su arena.', 'Oleadas, un jefe cada 6 rondas, duelos y apuestas.', 'Gana el último que queda en pie.'] },
  { key: 'run', name: 'La Expedición', color: '#5fd0c8', lines: ['Vos solo, sin reloj entre rondas.', 'Las heridas quedan: elegí bien cada camino.', '30 rondas y 5 jefes hasta el final.'] },
];

function modeCards(canvas) {
  const width = 420;
  const gap = 40;
  const left = (canvas.width - MODES.length * width - (MODES.length - 1) * gap) / 2;
  return MODES.map((mode, i) => Object.assign({ x: left + i * (width + gap), y: 250, width, height: 220 }, mode));
}

// Under the Expedition's card, when there is one waiting.
function keysButton(canvas) {
  return { x: canvas.width - 170, y: 20, width: 150, height: 34 };
}

function resumeButton(canvas) {
  const card = modeCards(canvas)[1];
  return { x: card.x, y: card.y + card.height + 10, width: card.width, height: 40 };
}

// A box with a coloured edge, a title (with its icon, if any) and lines of text that wrap.
function drawChoice(ctx, card, title, color, lines, mouse, icon) {
  ctx.fillStyle = inRect(mouse, card) ? '#262c3a' : '#1b2030';
  ctx.fillRect(card.x, card.y, card.width, card.height);
  ctx.fillStyle = color;
  ctx.fillRect(card.x, card.y, card.width, 6);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8ecf4';
  ctx.font = `bold 24px ${FONT}`;
  if (icon) drawIcon(ctx, icon, card.x + 18, card.y + 20, 48);
  ctx.fillText(title, card.x + (icon ? 78 : 18), card.y + (icon ? 52 : 46), card.width - (icon ? 94 : 36));
  ctx.font = `16px ${FONT}`;
  let y = card.y + (icon ? 98 : 84);
  for (const { text, tone } of lines) {
    ctx.fillStyle = tone || '#b8c0d0';
    for (const row of wrapText(ctx, text, card.width - 36)) {
      ctx.fillText(row, card.x + 18, y);
      y += 22;
    }
    y += 10;
  }
}

// record: { round, won } of the best expedition so far, or null.
function drawMenu(ctx, canvas, mouse, record, time, saved) {
  ctx.drawImage(groundImage('field', canvas.width, viewHeight(canvas)), -BORDER, -BORDER);
  ctx.fillStyle = 'rgba(16, 12, 28, 0.45)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const looks = batchHeroes().map((hero) => DB.looks.heroes[hero.data.name]);
  const step = (canvas.width - 120) / (looks.length - 1);
  looks.forEach((look, i) => drawFigure(ctx, look, 60 + i * step, 660, Math.min(24, step * 0.27), Math.PI / 2 + Math.sin(time * 0.6 + i) * 0.6, time + i, 0));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b04a';
  ctx.font = `bold 60px ${FONT}`;
  ctx.fillText('Custon Hero', canvas.width / 2, 130);
  ctx.fillStyle = '#b8c0d0';
  ctx.font = `18px ${FONT}`;
  ctx.fillText('Armá tu héroe con las habilidades de cualquiera.', canvas.width / 2, 170);
  drawButton(ctx, keysButton(canvas), 'Controles', inRect(mouse, keysButton(canvas)), true);
  for (const card of modeCards(canvas)) drawChoice(ctx, card, card.name, card.color, card.lines.map((text) => ({ text })), mouse);
  if (saved) {
    const name = DB.names.heroes[saved.name];
    drawButton(ctx, resumeButton(canvas), `Seguir la guardada: ${name}, ronda ${saved.round + 1} de ${RUN.rounds}`, inRect(mouse, resumeButton(canvas)), true);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8a93a6';
  ctx.font = `16px ${FONT}`;
  if (record) ctx.fillText(record.won ? 'Ya terminaste la Expedición. ¿Con otro héroe?' : `Tu mejor Expedición: ronda ${record.round} de ${RUN.rounds}.`, canvas.width / 2, 550);
}

function pathCards(canvas, game) {
  const width = 300;
  const gap = 24;
  const count = game.run.options.length;
  const left = (canvas.width - count * width - (count - 1) * gap) / 2;
  return game.run.options.map((key, i) => ({ key, x: left + i * (width + gap), y: 230, width, height: 230 }));
}

function drawPaths(ctx, canvas, game, mouse) {
  ctx.fillStyle = 'rgba(13, 15, 20, 0.88)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5fd0c8';
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText('Elegí tu camino', canvas.width / 2, 120);
  const hero = game.hero;
  const left = ROSHAN_EVERY - game.round % ROSHAN_EVERY;
  ctx.fillStyle = '#b8c0d0';
  ctx.font = `16px ${FONT}`;
  ctx.fillText(`Ronda ${game.round + 1} de ${RUN.rounds} · Vida ${Math.min(Math.ceil(hero.hp), Math.round(hero.stats.maxHp))} de ${Math.round(hero.stats.maxHp)} · ${livesText(hero.aegis)} · Jefe en ${left} rondas`, canvas.width / 2, 155);
  const but = game.run.options.includes('calm') ? ` (${RUN_PATHS.calm.heal * 100}% en el camino tranquilo)` : '';
  ctx.fillText(`Al terminar la ronda recuperás el ${RUN.heal * 100}% de la vida${but}. Después de elegir se abre la tienda.`, canvas.width / 2, 505);
  for (const card of pathCards(canvas, game)) {
    const path = RUN_PATHS[card.key];
    drawChoice(ctx, card, path.name, '#5fd0c8', [{ text: path.risk, tone: '#f0a58a' }, { text: path.prize, tone: '#7edb8a' }], mouse, `path_${card.key}`);
  }
}

// ---- Relics ----

const RELIC_COLOR = '#f0b45a';
const RELIC_ICON = { x: 10, y: 10, size: 24, gap: 4 };

function relicCards(canvas, game) {
  const width = 300;
  const gap = 24;
  const offer = game.run.relicOffer;
  const left = (canvas.width - offer.length * width - (offer.length - 1) * gap) / 2;
  return offer.map((key, i) => ({ key, x: left + i * (width + gap), y: 230, width, height: 200 }));
}

function drawRelicOffer(ctx, canvas, game, mouse) {
  ctx.fillStyle = 'rgba(13, 15, 20, 0.88)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = RELIC_COLOR;
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText('El jefe dejó una reliquia', canvas.width / 2, 120);
  ctx.fillStyle = '#b8c0d0';
  ctx.font = `16px ${FONT}`;
  ctx.fillText('Elegí una: te acompaña hasta el final de la Expedición y se suma a las que ya tenés.', canvas.width / 2, 155);
  for (const card of relicCards(canvas, game)) {
    drawChoice(ctx, card, RELICS[card.key].name, RELIC_COLOR, [{ text: RELICS[card.key].text }], mouse, `relic_${card.key}`);
  }
}

// ---- Encounters ----

const ENCOUNTER_COLOR = '#c9a0f0';

function encounterCards(canvas, game) {
  const { choices } = ENCOUNTERS[game.run.encounter];
  const width = 380;
  const gap = 30;
  const left = (canvas.width - choices.length * width - (choices.length - 1) * gap) / 2;
  return choices.map((choice, index) => ({ index, choice, x: left + index * (width + gap), y: 330, width, height: 170 }));
}

function drawEncounter(ctx, canvas, game, mouse) {
  const encounter = ENCOUNTERS[game.run.encounter];
  const { hero } = game;
  ctx.fillStyle = 'rgba(13, 15, 20, 0.88)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawIcon(ctx, `encounter_${game.run.encounter}`, canvas.width / 2 - 48, 70, 96);
  ctx.textAlign = 'center';
  ctx.fillStyle = ENCOUNTER_COLOR;
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(encounter.name, canvas.width / 2, 212);
  ctx.fillStyle = '#d8dce6';
  ctx.font = `italic 18px ${FONT}`;
  ctx.fillText(encounter.story, canvas.width / 2, 248);
  ctx.fillStyle = '#8a93a6';
  ctx.font = `15px ${FONT}`;
  ctx.fillText(`Vida ${Math.min(Math.ceil(hero.hp), Math.round(hero.stats.maxHp))} de ${Math.round(hero.stats.maxHp)} · Oro ${hero.gold} · ${livesText(hero.aegis)}`, canvas.width / 2, 290);
  for (const card of encounterCards(canvas, game)) {
    const problem = encounterProblem(game, card.index);
    ctx.globalAlpha = problem ? 0.55 : 1;
    const lines = [{ text: card.choice.text(game) }];
    if (problem) lines.push({ text: problem, tone: '#f0a58a' });
    drawChoice(ctx, card, card.choice.name, ENCOUNTER_COLOR, lines, problem ? { x: -1, y: -1 } : mouse);
    ctx.globalAlpha = 1;
  }
}

// The ones you own, in the corner where the match has its table.
function relicSlots(hero) {
  return (hero.relics || []).map((key, i) => ({ key, x: RELIC_ICON.x + i * (RELIC_ICON.size + RELIC_ICON.gap), y: RELIC_ICON.y, width: RELIC_ICON.size, height: RELIC_ICON.size }));
}

function drawRelics(ctx, hero, mouse) {
  for (const slot of relicSlots(hero)) drawIcon(ctx, `relic_${slot.key}`, slot.x, slot.y, slot.width);
  const over = relicSlots(hero).find((slot) => inRect(mouse, slot));
  if (!over) return;
  const relic = RELICS[over.key];
  ctx.font = `13px ${FONT}`;
  ctx.textAlign = 'left';
  const width = Math.max(ctx.measureText(relic.text).width, 180) + 24;
  const y = RELIC_ICON.y + RELIC_ICON.size + 8;
  ctx.fillStyle = 'rgba(13, 15, 20, 0.94)';
  ctx.fillRect(RELIC_ICON.x, y, width, 52);
  ctx.fillStyle = '#b8c0d0';
  ctx.fillText(relic.text, RELIC_ICON.x + 12, y + 41);
  ctx.fillStyle = RELIC_COLOR;
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText(relic.name, RELIC_ICON.x + 12, y + 21);
}

// ---- Danger ----

// The two buttons and the text of the danger level, under the heroes. open: the highest level already unlocked.
function dangerControls(canvas) {
  const y = 598;
  return { less: { x: canvas.width / 2 - 270, y, width: 40, height: 36 }, more: { x: canvas.width / 2 + 230, y, width: 40, height: 36 }, y };
}

function drawDanger(ctx, canvas, setup, mouse) {
  const { less, more, y } = dangerControls(canvas);
  drawButton(ctx, less, '−', inRect(mouse, less), setup.danger > 0);
  drawButton(ctx, more, '+', inRect(mouse, more), setup.danger < setup.dangerOpen);
  ctx.textAlign = 'center';
  ctx.fillStyle = setup.danger ? '#f0a58a' : '#e8ecf4';
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText(`Peligro ${setup.danger} de ${RUN.dangers}`, canvas.width / 2, y + 17);
  ctx.fillStyle = '#8a93a6';
  ctx.font = `13px ${FONT}`;
  const next = setup.dangerOpen < RUN.dangers ? `Terminala en ${setup.dangerOpen} para abrir el ${setup.dangerOpen + 1}` : 'Los abriste todos';
  ctx.fillText(`Más peligro, enemigos más fuertes. ${next}.`, canvas.width / 2, y + 36);
}

// The same two buttons, for how strong the rivals are.
function drawRivals(ctx, canvas, setup, mouse) {
  const { less, more, y } = dangerControls(canvas);
  const rivals = RIVALS[setup.rivals];
  drawButton(ctx, less, '−', inRect(mouse, less), setup.rivals > 0);
  drawButton(ctx, more, '+', inRect(mouse, more), setup.rivals < RIVALS.length - 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = ['#7edb8a', '#e8ecf4', '#f0a58a'][setup.rivals];
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText(`Rivales: ${rivals.name}`, canvas.width / 2, y + 17);
  ctx.fillStyle = '#8a93a6';
  ctx.font = `13px ${FONT}`;
  ctx.fillText(rivals.text, canvas.width / 2, y + 36);
}

// Just over the strip, clear of the open shop. Only between rounds.
function goButton(canvas) {
  return { x: canvas.width - INVENTORY.margin - 170, y: viewHeight(canvas) - 48, width: 170, height: 40 };
}

function drawGoButton(ctx, canvas, view) {
  const button = goButton(canvas);
  ctx.fillStyle = inRect(view.mouse, button) ? '#7edb8a' : '#4cc35a';
  ctx.fillRect(button.x, button.y, button.width, button.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#151922';
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText('¡A pelear! (Enter)', button.x + button.width / 2, button.y + 25);
}

// ---- Draft ----

function draftCards(canvas, game) {
  const rowWidth = DRAFT.columns * DRAFT.width + (DRAFT.columns - 1) * DRAFT.gap;
  const left = (canvas.width - rowWidth) / 2;
  return game.draft.options.map((key, index) => ({
    key,
    x: left + (index % DRAFT.columns) * (DRAFT.width + DRAFT.gap),
    y: DRAFT.top + Math.floor(index / DRAFT.columns) * (DRAFT.height + DRAFT.gap),
    width: DRAFT.width,
    height: DRAFT.height,
  }));
}

function draftSkipButton(canvas) {
  return { x: canvas.width / 2 - 170, y: canvas.height - 62, width: 340, height: 36 };
}

function abilityOwnerName(key) {
  const entry = DB.batch.heroes.find((hero) => hero.abilities.includes(key));
  return entry ? DB.heroes[entry.key].title || DB.heroes[entry.key].localized_name : '';
}

function perLevel(value) {
  return [].concat(value).join('/').replace(/\./g, ',');
}

// ---- Choosing a neutral item ----

function neutralCards(canvas, game) {
  const count = game.neutralOffer.options.length;
  const rowWidth = count * DRAFT.width + (count - 1) * DRAFT.gap;
  const left = (canvas.width - rowWidth) / 2;
  return game.neutralOffer.options.map((key, index) => ({
    key,
    x: left + index * (DRAFT.width + DRAFT.gap),
    y: 200,
    width: DRAFT.width,
    height: DRAFT.height + 20,
  }));
}

function drawNeutralOffer(ctx, canvas, game, mouse) {
  const offer = game.neutralOffer;
  ctx.fillStyle = 'rgba(13, 15, 20, 0.88)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = NEUTRAL_COLOR;
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText(`Ítem neutral de nivel ${offer.tier}: elegí uno`, canvas.width / 2, 120);
  ctx.fillStyle = '#8a93a6';
  ctx.font = `14px ${FONT}`;
  const current = game.hero.neutral;
  ctx.fillText(current
    ? `Reemplaza a tu ${DB.items[current.key].dname}, que se pierde.`
    : `Va en su propio casillero (${keyLabel('neutral')}), al lado del inventario. No se vende.`, canvas.width / 2, 148);

  for (const card of neutralCards(canvas, game)) {
    const info = DB.items[card.key];
    const def = NEUTRAL_DEFS[card.key];
    const hover = inRect(mouse, card);
    ctx.fillStyle = hover ? '#1f3335' : '#1b2030';
    ctx.fillRect(card.x, card.y, card.width, card.height);
    ctx.lineWidth = 2;
    ctx.strokeStyle = hover ? NEUTRAL_COLOR : '#333a4c';
    ctx.strokeRect(card.x, card.y, card.width, card.height);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8ecf4';
    drawIcon(ctx, card.key, card.x + 10, card.y + 10, 48);
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText(info.dname, card.x + 68, card.y + 30, card.width - 78);
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = def.active ? '#e8b04a' : '#8a93a6';
    const kind = def.active ? `Activo (${keyLabel('neutral')})` : 'Pasivo';
    const costs = [kind];
    if (info.mc) costs.push(`Maná ${info.mc}`);
    if (info.cd) costs.push(`Recarga ${info.cd} s`);
    ctx.fillText(costs.join(' · '), card.x + 68, card.y + 50, card.width - 78);
    ctx.fillStyle = '#b8c0d0';
    ctx.font = `13px ${FONT}`;
    wrapText(ctx, def.text, card.width - 24).slice(0, 5).forEach((line, row) => {
      ctx.fillText(line, card.x + 12, card.y + 78 + row * 17);
    });
  }

  const button = draftSkipButton(canvas);
  ctx.fillStyle = inRect(mouse, button) ? '#3a4154' : '#262c3a';
  ctx.fillRect(button.x, button.y, button.width, button.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d8dce6';
  ctx.font = `15px ${FONT}`;
  ctx.fillText('Cerrar: que me toque uno al azar', canvas.width / 2, button.y + 24);
}

// A draft pick, or a book: which ability goes, or the sixth one.
function draftTitle(game) {
  const draft = game.draft;
  if (draft.replace !== null) {
    const old = DB.abilities[game.hero.abilities[draft.replace].key].dname;
    return `${BOOKS[draft.book].name}: cambiás ${old}`;
  }
  if (draft.book === 'paragon') return `${BOOKS.paragon.name}: elegí tu sexta habilidad`;
  return `Elegí una habilidad (${draft.number} de ${DRAFT_ROUNDS.length})`;
}

function draftSubtitle(game) {
  const draft = game.draft;
  if (draft.replace !== null) return 'La nueva entra con el mismo nivel; si todavía no puede llegar a ese nivel, te devuelven los puntos.';
  const owned = game.hero.abilities.map((ability) => DB.abilities[ability.key].dname).join(', ');
  return owned ? `Ya tenés: ${owned}` : 'Todavía no tenés ninguna. La partida espera mientras elegís.';
}

function drawDraft(ctx, canvas, game, mouse) {
  ctx.fillStyle = 'rgba(13, 15, 20, 0.88)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b04a';
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText(draftTitle(game), canvas.width / 2, 44);
  ctx.fillStyle = '#8a93a6';
  ctx.font = `14px ${FONT}`;
  ctx.fillText(draftSubtitle(game), canvas.width / 2, 70, canvas.width - 80);

  for (const card of draftCards(canvas, game)) {
    const info = DB.abilities[card.key];
    const def = ABILITY_DEFS[card.key];
    const hover = inRect(mouse, card);
    ctx.fillStyle = hover ? '#2a3142' : '#1b2030';
    ctx.fillRect(card.x, card.y, card.width, card.height);
    ctx.lineWidth = 2;
    ctx.strokeStyle = hover ? '#e8b04a' : def.ult ? '#6b5a2e' : '#333a4c';
    ctx.strokeRect(card.x, card.y, card.width, card.height);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8ecf4';
    ctx.font = `bold 15px ${FONT}`;
    drawIcon(ctx, card.key, card.x + 8, card.y + 8, 54);
    ctx.fillText(info.dname, card.x + 72, card.y + 22, card.width - (def.ult ? 152 : 80));
    if (def.ult) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#e8b04a';
      ctx.font = `bold 11px ${FONT}`;
      ctx.fillText('DEFINITIVA', card.x + card.width - 10, card.y + 21);
      ctx.textAlign = 'left';
    }
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = '#8a93a6';
    ctx.fillText(`${CAST_LABELS[def.cast]} · de ${abilityOwnerName(card.key)}`, card.x + 72, card.y + 40, card.width - 80);
    const costs = [];
    if (info.mc !== undefined && parseFloat(perLevel(info.mc)) > 0) costs.push(`Maná ${perLevel(info.mc)}`);
    if (info.cd !== undefined && parseFloat(perLevel(info.cd)) > 0) costs.push(`Recarga ${perLevel(info.cd)} s`);
    ctx.fillStyle = '#6aa8f0';
    ctx.fillText(costs.join(' · ') || 'Sin costo', card.x + 72, card.y + 57, card.width - 80);
    ctx.fillStyle = '#b8c0d0';
    ctx.font = `12px ${FONT}`;
    const lines = wrapText(ctx, info.desc || '', card.width - 20).slice(0, 3);
    const pitch = lines.length > 2 ? 13 : 15;
    lines.forEach((line, row) => ctx.fillText(line, card.x + 10, card.y + 78 + row * pitch));
    ctx.fillStyle = '#ffe08a';
    const numbers = abilityFacts(card.key).filter((fact) => fact.label !== 'Recarga').slice(0, 2);
    ctx.fillText(numbers.map(factText).join(' · '), card.x + 10, card.y + 119, card.width - 20);
  }

  const banned = bannedAbilities(game);
  if (banned.length) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8a93a6';
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`Baneadas en esta partida: ${abilityNames(banned)}`, canvas.width / 2, canvas.height - 74, canvas.width - 80);
  }

  const button = draftSkipButton(canvas);
  ctx.fillStyle = inRect(mouse, button) ? '#3a4154' : '#262c3a';
  ctx.fillRect(button.x, button.y, button.width, button.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d8dce6';
  ctx.font = `15px ${FONT}`;
  ctx.fillText('Cerrar: que me toque una al azar', canvas.width / 2, button.y + 24);
}

// ---- The arena ----

function drawBar(ctx, x, y, width, height, fraction, color) {
  ctx.fillStyle = '#0d0f14';
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * Math.max(0, Math.min(1, fraction)), height);
}

function drawCircle(ctx, x, y, radius, stroke, fill, dash) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.setLineDash(dash || []);
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

// Health, mana and what is wrong with it, over its head.
function drawUnitBars(ctx, unit, scale) {
  const x = unit.x * scale;
  const isHero = unit.kind === 'hero';
  const boss = unit.creepKind && creepType(unit.creepKind).boss;
  const look = unitLook(unit);
  const radius = unit.radius * scale;
  const top = unit.y * scale - figureHeight(look, radius);

  const barWidth = isHero ? 56 : boss ? 90 : 34;
  // The bosses carry hats, horns and raised arms.
  const barTop = top - (isHero ? 14 : boss ? 30 : 8);
  if (boss) {
    // The boss shows its name and how angry it got.
    const rage = findMod(unit, 'rage');
    ctx.textAlign = 'center';
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillStyle = '#e8b04a';
    ctx.fillText(rage && rage.level ? `${unit.name} · furia ${rage.level}` : unit.name, x, Math.max(16, barTop - 6));
  }
  drawBar(ctx, x - barWidth / 2, barTop, barWidth, isHero || boss ? 6 : 4, unit.hp / unit.stats.maxHp, isHero && unit.team === HERO_TEAM ? '#4cc35a' : '#d9534f');
  if (isHero) drawBar(ctx, x - barWidth / 2, barTop + 7, barWidth, 3, unit.mana / unit.stats.maxMana, '#4a8fe0');

  const labels = unitStatusLabels(unit);
  if (labels.length) {
    ctx.textAlign = 'center';
    ctx.font = `bold 11px ${FONT}`;
    labels.forEach((label, row) => {
      ctx.fillStyle = label.color;
      ctx.fillText(label.text, x, barTop - 4 - row * 12 - (boss ? 18 : 0));
    });
  }
}

// Range ring and area preview: while aiming, or while the mouse rests on a slot of the bar.
function drawAim(ctx, canvas, game, view, scale) {
  const hero = game.hero;
  const hovered = abilityBarSlots(canvas, hero).find((slot) => inRect(view.mouse, slot));
  const ability = view.targeting ? hero.abilities[view.targeting.index] : hovered && hovered.ability;
  if (!ability) return;
  const cast = ability.def.cast;
  const aimed = cast === 'unit' || cast === 'point';
  const range = abilityCastRange(ability);
  const aoe = abilityAoe(ability);
  const heroX = hero.x * scale;
  const heroY = hero.y * scale;
  ctx.lineWidth = 1.5;

  if (aimed && range > 0) drawCircle(ctx, heroX, heroY, range * scale, 'rgba(255, 255, 255, 0.45)', null, [8, 6]);
  if (!aimed && aoe > 0) drawCircle(ctx, heroX, heroY, aoe * scale, 'rgba(232, 176, 74, 0.8)', 'rgba(232, 176, 74, 0.08)');
  if (!view.targeting) return;

  const enemy = cast === 'unit' ? view.hoverEnemy : null;
  // The mouse is on the screen, and this is drawn on the ground, which the camera slides.
  const mouse = { x: view.mouse.x - view.stage.camera.x * scale, y: view.mouse.y - view.stage.camera.y * scale };
  const x = enemy ? enemy.x * scale : mouse.x;
  const y = enemy ? enemy.y * scale : mouse.y;
  if (cast === 'point' || enemy) {
    if (aoe > 0) drawCircle(ctx, x, y, aoe * scale, 'rgba(232, 176, 74, 0.9)', 'rgba(232, 176, 74, 0.12)');
    if (enemy) drawCircle(ctx, x, y, enemy.radius * scale + 6, '#e8b04a');
  }
  // Crosshair.
  ctx.strokeStyle = enemy || cast === 'point' ? '#e8b04a' : 'rgba(255, 255, 255, 0.6)';
  ctx.beginPath();
  ctx.moveTo(mouse.x - 10, mouse.y);
  ctx.lineTo(mouse.x + 10, mouse.y);
  ctx.moveTo(mouse.x, mouse.y - 10);
  ctx.lineTo(mouse.x, mouse.y + 10);
  ctx.stroke();
}

// Short-lived hints of what an ability just did: an expanding ring or a bolt.
function drawEffects(ctx, view, scale) {
  for (const fx of view.effects) {
    const t = fx.age / FX_TIME;
    if (fx.kind === 'ring') {
      // Bursts out fast and slows down, with a second, thinner wave behind.
      const out = 1 - (1 - t) ** 3;
      ctx.lineWidth = 7 * (1 - t) + 1;
      drawCircle(ctx, fx.x * scale, fx.y * scale, fx.radius * scale * (0.25 + 0.75 * out), rgba(fx.color, 1 - t), rgba(fx.color, 0.28 * (1 - t)));
      ctx.lineWidth = 2;
      drawCircle(ctx, fx.x * scale, fx.y * scale, fx.radius * scale * 0.7 * out, rgba('#ffffff', 0.6 * (1 - t)));
    } else if (fx.kind === 'line') {
      drawBolt(ctx, fx.x1 * scale, (fx.y1 - 40 * TILT) * scale, fx.x2 * scale, (fx.y2 - 40 * TILT) * scale, fx.color, 1 - t, Math.floor(fx.x2 * 13 + fx.y2 * 7) + Math.floor(fx.age * 18));
    }
  }
}

function drawFloaters(ctx, view, scale) {
  ctx.textAlign = 'center';
  for (const floater of view.floaters) {
    const t = floater.age / FLOATER_TIME;
    const alpha = 1 - t;
    let color = `rgba(255, 255, 255, ${alpha})`;
    let size = 15;
    if (floater.kind === 'crit') {
      color = `rgba(240, 70, 60, ${alpha})`;
      size = 22;
    } else if (floater.kind === 'miss') {
      color = `rgba(170, 178, 194, ${alpha})`;
      size = 13;
    } else if (floater.kind === 'text') {
      color = `rgba(232, 176, 74, ${alpha})`;
      size = 22;
    } else if (floater.onHero) {
      color = `rgba(240, 110, 100, ${alpha})`;
    }
    // Pops in bigger than it stays.
    const pop = 1 + Math.max(0, 0.6 - floater.age * 5);
    const x = floater.x * scale;
    const y = floater.y * scale - 52 - t * 30;
    ctx.font = `bold ${Math.round(size * pop)}px ${FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(20, 14, 26, ${alpha})`;
    ctx.strokeText(floater.text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(floater.text, x, y);
  }
}

// ---- HUD ----

// Text with an ink edge, to read over anything.
function outlined(ctx, text, x, y) {
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(13, 10, 18, 0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
  ctx.lineJoin = 'miter';
}

// A short word on a dark tag against the top right corner (x: the right edge).
function drawCorner(ctx, x, y, text, color) {
  ctx.font = `10px ${FONT}`;
  ctx.textAlign = 'right';
  const width = ctx.measureText(text).width + 8;
  ctx.fillStyle = 'rgba(8, 10, 14, 0.62)';
  ctx.fillRect(x - width, y, width, 16);
  ctx.fillStyle = color;
  ctx.fillText(text, x - 4, y + 12);
}

function drawSlot(ctx, hero, slot, view) {
  const { ability, x, y, width, height } = slot;
  const info = DB.abilities[ability.key];
  const state = slotState(hero, ability);
  const learned = ability.level > 0;
  const aiming = view.targeting && view.targeting.index === slot.index;

  ctx.fillStyle = state === 'on' ? '#1c3324' : '#1b2030';
  ctx.fillRect(x, y, width, height);

  drawIcon(ctx, ability.key, x, y, width, !learned || state === 'off');
  // Dark strips so the numbers read over the icon.
  ctx.fillStyle = 'rgba(8, 10, 14, 0.62)';
  ctx.fillRect(x, y + height - 15, width, 15);
  if (slot.key) ctx.fillRect(x, y, 19, 19);
  ctx.globalAlpha = learned ? 1 : 0.55;

  // Level pips, bottom left.
  const max = maxAbilityLevel(ability);
  for (let i = 0; i < max; i++) {
    ctx.fillStyle = i < ability.level ? '#e8b04a' : '#3a4154';
    ctx.fillRect(x + 5 + i * 8, y + height - 10, 6, 5);
  }
  // Mana cost, bottom right.
  const cost = abilityManaCost(ability, hero);
  if (cost > 0) {
    ctx.textAlign = 'right';
    ctx.font = `bold 11px ${FONT}`;
    ctx.fillStyle = state === 'mana' ? '#e65a46' : '#6aa8f0';
    ctx.fillText(String(Math.round(cost)), x + width - 5, y + height - 5);
  }
  // Top right: charges, or what kind of ability it is.
  if (ability.def.charges && learned) {
    drawCorner(ctx, x + width, y, `×${ability.charges}`, ability.charges > 0 ? '#e8ecf4' : '#e65a46');
  } else if (ability.def.cast === 'passive') {
    drawCorner(ctx, x + width, y, 'pasiva', '#c8cede');
  } else if (ability.def.cast === 'toggle') {
    drawCorner(ctx, x + width, y, ability.autocast ? 'prendida' : 'apagada', ability.autocast ? '#7edb8a' : '#c8cede');
  }
  ctx.globalAlpha = 1;

  // Cooldown (or the wait for the next charge): a curtain that drains, with the seconds on top.
  const total = abilityCooldown(ability);
  const waitingCharge = ability.def.charges && learned && ability.charges <= 0;
  const wait = waitingCharge ? Math.max(ability.cooldown, ability.chargeTimer) : ability.cooldown;
  if (learned && wait > 0) {
    const fraction = waitingCharge ? 1 : Math.min(1, wait / total);
    ctx.fillStyle = 'rgba(8, 10, 14, 0.72)';
    ctx.fillRect(x, y + height * (1 - fraction), width, height * fraction);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4f6fa';
    ctx.font = `bold 22px ${FONT}`;
    outlined(ctx, wait >= 10 ? String(Math.ceil(wait)) : wait.toFixed(1), x + width / 2, y + height / 2 + 8);
  } else if (state === 'mana') {
    ctx.fillStyle = 'rgba(40, 80, 160, 0.35)';
    ctx.fillRect(x, y, width, height);
  } else if (state === 'silenced') {
    ctx.fillStyle = 'rgba(120, 60, 150, 0.35)';
    ctx.fillRect(x, y, width, height);
  }

  ctx.lineWidth = aiming ? 3 : 2;
  ctx.strokeStyle = aiming ? '#f4f6fa' : SLOT_BORDERS[state] || '#333a4c';
  ctx.strokeRect(x, y, width, height);

  // Hotkey, top left, always readable.
  if (slot.key) {
    ctx.textAlign = 'left';
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillStyle = '#e8b04a';
    ctx.fillText(slot.key.length > 1 ? keyLabel(`ability${slot.index + 1}`).slice(0, 3) : slot.key.toUpperCase(), x + 5, y + 15);
  }

  if (canLevelAbility(hero, ability)) {
    const plus = slot.plus;
    ctx.fillStyle = inRect(view.mouse, plus) ? '#f2c466' : '#e8b04a';
    ctx.fillRect(plus.x, plus.y, plus.width, plus.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#151922';
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText('+', plus.x + plus.width / 2, plus.y + plus.height - 2);
  }
}

// "Daño 80 / 160 / 240 / 320", with the level you have standing out.
function drawFact(ctx, fact, level, x, y) {
  const write = (text, color) => {
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    x += ctx.measureText(text).width;
  };
  write(`${fact.label}  `, '#8a93a6');
  fact.values.forEach((value, i) => {
    if (i) write(' / ', '#5b6478');
    write(value, fact.values.length === 1 || i === level - 1 ? '#ffe08a' : '#8a93a6');
  });
  write(fact.unit, '#8a93a6');
}

function drawTooltip(ctx, canvas, hero, slot) {
  const ability = slot.ability;
  const info = DB.abilities[ability.key];
  const width = 360;
  const x = Math.min(canvas.width - width - 8, Math.max(8, slot.x + slot.width / 2 - width / 2));

  const facts = [CAST_LABELS[ability.def.cast], `Nivel ${ability.level}/${maxAbilityLevel(ability)}`];
  if (ability.def.manaCost) facts.push(`Maná ${Math.round(abilityManaCost(ability, hero))} (35% del que tenés)`);
  else if (abilityManaCost(ability) > 0) facts.push(`Maná ${Math.round(abilityManaCost(ability, hero))}`);
  if (abilityCooldown(ability) > 0) facts.push(`Recarga ${+(abilityCooldown(ability) * cooldownFactor(hero)).toFixed(1)} s`);
  if (abilityCastRange(ability) > 0) facts.push(`Alcance ${abilityCastRange(ability)}`);

  let stateText = SLOT_STATE_TEXT[slotState(hero, ability)];
  const problem = levelProblem(hero, ability);
  if (problem === null) stateText += ` · Podés subirla: clic en + o Shift + ${slot.key ? slot.key.toUpperCase() : 'tecla'}`;
  else if (problem === 'heroLevel') stateText += ` · Sube de nivel cuando tu héroe llegue al ${heroLevelForNextLevel(ability)}`;

  ctx.font = `12px ${FONT}`;
  const factLines = wrapText(ctx, facts.join(' · '), width - 24);
  const stateLines = wrapText(ctx, stateText, width - 24);
  const descLines = wrapText(ctx, info.desc || '', width - 24).slice(0, 5);
  const upgrades = [];
  if (ability.def.scepter) upgrades.push(`${hasScepter(hero) ? '✔' : 'Con'} cetro: ${ability.def.scepter}`);
  if (ability.def.shard) upgrades.push(`${hasShard(hero) ? '✔' : 'Con'} fragmento: ${ability.def.shard}`);
  const upgradeLines = upgrades.flatMap((text) => wrapText(ctx, text, width - 24));
  const numbers = abilityFacts(ability.key);
  const height = 38 + (factLines.length + stateLines.length + descLines.length + numbers.length + upgradeLines.length) * 16 + 8;
  const y = slot.plus.y - 8 - height;

  ctx.fillStyle = 'rgba(13, 15, 20, 0.94)';
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = '#333a4c';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8ecf4';
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText(info.dname, x + 12, y + 24);
  ctx.font = `12px ${FONT}`;
  let row = y + 44;
  const print = (lines, color) => {
    ctx.fillStyle = color;
    for (const line of lines) {
      ctx.fillText(line, x + 12, row);
      row += 16;
    }
  };
  print(factLines, '#6aa8f0');
  print(stateLines, '#e8b04a');
  print(descLines, '#b8c0d0');
  for (const fact of numbers) {
    drawFact(ctx, fact, ability.level, x + 12, row);
    row += 16;
  }
  print(upgradeLines, AGHANIM_COLOR);
}

function drawAbilityBar(ctx, canvas, game, view) {
  const hero = game.hero;
  const slots = abilityBarSlots(canvas, hero);
  for (const slot of slots) drawSlot(ctx, hero, slot, view);
  const hovered = slots.find((slot) => inRect(view.mouse, slot));
  if (hovered && !view.targeting) drawTooltip(ctx, canvas, hero, hovered);
}

// Gold, the shop button and the six slots. Returns the slot under the mouse, if it holds an item.
function drawInventory(ctx, canvas, game, view) {
  const hero = game.hero;
  const open = shopOpen(game);
  const button = shopButton(canvas);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e8b04a';
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText(`${Math.floor(hero.gold)} de oro`, button.x - 8, button.y + 16, 88);
  ctx.fillStyle = !open ? '#1b2030' : view.shop || inRect(view.mouse, button) ? '#e8b04a' : '#8a6a2c';
  ctx.fillRect(button.x, button.y, button.width, button.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = open ? '#151922' : '#5a6274';
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText(open ? (view.shop ? `Cerrar (${keyLabel('shop')})` : `Tienda (${keyLabel('shop')})`) : 'Tienda cerrada', button.x + button.width / 2, button.y + 15, button.width - 8);

  let hovered = null;
  for (const slot of inventorySlots(canvas).concat(neutralSlot(canvas))) {
    const item = slot.slot === NEUTRAL_SLOT ? hero.neutral : itemAt(hero, slot.slot);
    if (item && inRect(view.mouse, slot)) hovered = slot;
    drawItemSlot(ctx, hero, item, slot);
  }
  return hovered;
}

const NEUTRAL_COLOR = '#5fd0c8';

function drawItemSlot(ctx, hero, item, slot) {
  const { x, y, width, height } = slot;
  const neutral = slot.slot === NEUTRAL_SLOT;
  ctx.fillStyle = item ? '#1b2030' : 'rgba(13, 15, 20, 0.7)';
  ctx.fillRect(x, y, width, height);
  if (item) {
    drawIcon(ctx, item.key, x, y, width, item.broken);
    ctx.fillStyle = 'rgba(8, 10, 14, 0.62)';
    ctx.fillRect(x, y, 15, 16);
    ctx.textAlign = 'center';
    if (item.cooldown > 0) {
      ctx.fillStyle = 'rgba(8, 10, 14, 0.72)';
      ctx.fillRect(x, y, width, height);
      ctx.fillStyle = '#f4f6fa';
      ctx.font = `bold 18px ${FONT}`;
      outlined(ctx, item.cooldown >= 10 ? String(Math.ceil(item.cooldown)) : item.cooldown.toFixed(1), x + width / 2, y + height / 2 + 7);
    }
  }
  const active = item && item.def.active;
  ctx.lineWidth = 2;
  ctx.strokeStyle = active ? (itemProblem(hero, item) ? '#5a6274' : '#e8b04a') : neutral ? rgba(NEUTRAL_COLOR, item ? 0.8 : 0.35) : '#333a4c';
  ctx.strokeRect(x, y, width, height);
  ctx.textAlign = 'left';
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = active ? '#e8b04a' : neutral ? NEUTRAL_COLOR : item ? '#c8cede' : '#5a6274';
  ctx.fillText(slot.key.toUpperCase(), x + 4, y + 12);
  if (neutral && !item) {
    ctx.textAlign = 'center';
    ctx.font = `9px ${FONT}`;
    ctx.fillText('neutral', x + width / 2, y + height / 2 + 8);
  }
}

function drawItemTooltip(ctx, canvas, game, slot) {
  const item = slot.slot === NEUTRAL_SLOT ? game.hero.neutral : itemAt(game.hero, slot.slot);
  const info = DB.items[item.key];
  const width = 320;
  ctx.font = `12px ${FONT}`;
  const lines = wrapText(ctx, item.neutral ? item.def.text : itemSummary(item.key), width - 24);
  const facts = [];
  if (item.def.active) {
    facts.push(`Se usa con ${slot.key.toUpperCase()} o con clic`);
    if (info.mc) facts.push(`Maná ${info.mc}`);
    if (info.cd) facts.push(`Recarga ${info.cd} s`);
  }
  if (item.neutral) facts.push(item.broken ? 'Apagado: moriste con él' : `Neutral de nivel ${neutralTier(item.key)} · no se vende`);
  else facts.push(shopOpen(game) ? `Clic derecho: vender por ${sellPrice(item.key)}` : 'Se vende entre rondas');
  const factLines = wrapText(ctx, facts.join(' · '), width - 24);
  const height = 38 + (lines.length + factLines.length) * 16 + 6;
  const x = canvas.width - INVENTORY.margin - width;
  const y = shopButton(canvas).y - 34 - height;
  ctx.fillStyle = 'rgba(13, 15, 20, 0.94)';
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = '#333a4c';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8ecf4';
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText(info.dname, x + 12, y + 24);
  ctx.font = `12px ${FONT}`;
  let row = y + 44;
  for (const [group, color] of [[lines, '#b8c0d0'], [factLines, '#e8b04a']]) {
    ctx.fillStyle = color;
    for (const line of group) {
      ctx.fillText(line, x + 12, row);
      row += 16;
    }
  }
}

function drawShop(ctx, canvas, game, view) {
  const hero = game.hero;
  const panel = shopPanelRect(canvas);
  ctx.fillStyle = 'rgba(13, 15, 20, 0.95)';
  ctx.fillRect(panel.x, panel.y, panel.width, panel.height);
  ctx.strokeStyle = '#8a6a2c';
  ctx.lineWidth = 2;
  ctx.strokeRect(panel.x, panel.y, panel.width, panel.height);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8b04a';
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText('Tienda', panel.x + 12, panel.y + 25);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8a93a6';
  ctx.font = `13px ${FONT}`;
  // The coming wave matters while shopping, and its usual place is under this panel.
  ctx.fillText(nextWaveText(game) || 'Clic para comprar. Tus partes se descuentan.', panel.x + panel.width - 12, panel.y + 24, panel.width - 570);

  for (const tab of shopTabButtons(canvas)) {
    const on = tab.key === view.shopTab;
    ctx.fillStyle = on ? '#e8b04a' : inRect(view.mouse, tab) ? '#2a3142' : '#1b2030';
    ctx.fillRect(tab.x, tab.y, tab.width, tab.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = on ? '#151922' : '#d8dce6';
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText(tab.label, tab.x + tab.width / 2, tab.y + 16);
  }

  const coming = comingUp(game);
  const threats = coming && coming.rival ? traitsOf(coming.rival.game.hero) : [];
  for (const card of shopCards(canvas, view.shopTab)) {
    if (card.book) {
      drawBookCard(ctx, game, card, view);
      continue;
    }
    if (card.aghanim) {
      drawAghanimCard(ctx, game, card, view);
      continue;
    }
    const info = DB.items[card.key];
    const plan = purchasePlan(hero, card.key);
    const problem = buyProblem(hero, card.key);
    const hover = inRect(view.mouse, card);
    ctx.fillStyle = hover ? '#2a3142' : '#1b2030';
    ctx.fillRect(card.x, card.y, card.width, card.height);
    // It stops the one you are about to face.
    const useful = stopsTraits(card.key).some((trait) => threats.includes(trait));
    ctx.lineWidth = useful ? 2 : 1;
    ctx.strokeStyle = useful ? '#7edb8a' : hover && !problem ? '#e8b04a' : '#333a4c';
    ctx.strokeRect(card.x, card.y, card.width, card.height);
    ctx.textAlign = 'left';
    if (useful) {
      ctx.fillStyle = '#7edb8a';
      ctx.font = `bold 11px ${FONT}`;
      ctx.fillText('Sirve contra tu rival', card.x + 8, card.y + card.height - 6);
    }
    ctx.fillStyle = problem ? '#8a93a6' : '#e8ecf4';
    drawCardTitle(ctx, card, info.dname, plan.cost, problem);
    let text = itemSummary(card.key);
    const parts = info.components || [];
    if (plan.used.length) text += ` Usa tu ${plan.used.map((part) => DB.items[part].dname).join(' y tu ')}.`;
    // The recipe goes only if it fits; what the item does comes first.
    else if (parts.length && !useful) {
      const withRecipe = `${text} Se arma con ${parts.map((part) => DB.items[part].dname).join(' + ')}.`;
      ctx.font = `11px ${FONT}`;
      if (wrapText(ctx, withRecipe, card.width - 16).length <= SHOP_CARD_LINES) text = withRecipe;
    }
    drawCardText(ctx, card, text);
  }
}

const SHOP_CARD_LINES = 7;

// The icon, and next to it the name over the price; a long name is squeezed.
function drawCardTitle(ctx, card, name, cost, problem) {
  drawIcon(ctx, card.key, card.x + 7, card.y + 7, SHOP.icon, Boolean(problem));
  const x = card.x + SHOP.icon + 15;
  ctx.textAlign = 'left';
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillStyle = problem ? '#a0a8b8' : '#e8ecf4';
  ctx.fillText(name, x, card.y + 21, card.x + card.width - 8 - x);
  ctx.fillStyle = problem === 'gold' ? '#e65a46' : '#e8b04a';
  ctx.fillText(String(cost), x, card.y + 38);
}

function drawCardText(ctx, card, text) {
  ctx.textAlign = 'left';
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = '#b8c0d0';
  wrapText(ctx, text, card.width - 16).slice(0, SHOP_CARD_LINES).forEach((line, row) => {
    ctx.fillText(line, card.x + 8, card.y + 60 + row * 13);
  });
}

const BOOK_COLOR = '#c792ea';
const AGHANIM_COLOR = '#4a8fe0';

// What the scepter or the shard would upgrade for you, by name.
function aghanimText(hero, kind) {
  const names = aghanimUpgrades(hero, kind).map((key) => DB.abilities[key].dname);
  const what = kind === 'scepter' ? 'cetro' : 'fragmento';
  if (!names.length) return `Ninguna de tus habilidades tiene mejora de ${what} todavía.`;
  return `Mejora: ${names.join(', ')}.`;
}

function drawAghanimCard(ctx, game, card, view) {
  const hero = game.hero;
  const scepter = card.aghanim === 'scepter';
  const problem = scepter ? buyProblem(hero, SCEPTER) : shardBuyProblem(game);
  const cost = scepter ? purchasePlan(hero, SCEPTER).cost : itemCost(SHARD);
  const hover = inRect(view.mouse, card);
  ctx.fillStyle = hover ? '#1f2a3d' : '#1b2030';
  ctx.fillRect(card.x, card.y, card.width, card.height);
  ctx.lineWidth = 1;
  ctx.strokeStyle = hover && !problem ? AGHANIM_COLOR : '#2c3a55';
  ctx.strokeRect(card.x, card.y, card.width, card.height);
  drawCardTitle(ctx, card, DB.items[card.key].dname, cost, problem);
  let text = aghanimText(hero, card.aghanim);
  if (scepter) text = `+10 a los atributos, +175 de vida y maná. ${text}`;
  else text += problem === 'owned' ? ' Ya lo tenés.' : ' Se usa al comprarlo.';
  drawCardText(ctx, card, text);
}

function drawBookCard(ctx, game, card, view) {
  const book = BOOKS[card.book];
  const problem = bookBuyProblem(game, card.book);
  const hover = inRect(view.mouse, card);
  ctx.fillStyle = hover ? '#2a2638' : '#1f1b2a';
  ctx.fillRect(card.x, card.y, card.width, card.height);
  ctx.lineWidth = 1;
  ctx.strokeStyle = hover && !problem ? BOOK_COLOR : '#3e3550';
  ctx.strokeRect(card.x, card.y, card.width, card.height);
  drawCardTitle(ctx, card, book.name, bookCost(game.hero, card.book), problem);
  let text = book.text;
  if (card.book === 'paragon' && game.hero.paragon) text += ' Ya lo usaste.';
  else if (card.book === 'paragon' && game.picks < DRAFT_ROUNDS.length) text += ' Se compra con las 5 habilidades elegidas.';
  else if (card.book === 'tonic') text += ` Cada uno sale ${book.step} más.${game.hero.tonics ? ` Tomaste ${game.hero.tonics}.` : ''}`;
  else if (card.book !== 'paragon') text += ' Se guarda hasta que lo uses, entre rondas.';
  drawCardText(ctx, card, text);
}

// The books waiting in the stash, as buttons. Returns nothing; clicks are read in main.js.
function drawBookButtons(ctx, canvas, game, view) {
  const books = bookStash(game.hero);
  const open = shopOpen(game);
  for (const button of bookButtons(canvas, game.hero)) {
    const active = view.retraining && button.kind === 'retrain';
    const hover = inRect(view.mouse, button);
    ctx.fillStyle = active ? BOOK_COLOR : open && hover ? '#3a3150' : '#1f1b2a';
    ctx.fillRect(button.x, button.y, button.width, button.height);
    ctx.lineWidth = 1;
    ctx.strokeStyle = open ? BOOK_COLOR : '#3e3550';
    ctx.strokeRect(button.x, button.y, button.width, button.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = active ? '#151922' : open ? '#e8ecf4' : '#5a6274';
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText(`Libro ×${books[button.kind]}`, button.x + button.width / 2, button.y + 15, button.width - 8);
  }
}

// All about your hero, over its corner of the strip: its numbers and what it was born with.
function drawGiftTip(ctx, canvas, hero) {
  const gift = giftOf(hero);
  const { stats } = hero;
  const panel = heroPanelRect(canvas);
  ctx.font = `13px ${FONT}`;
  const lines = gift ? wrapText(ctx, gift.text, panel.width - 24) : [];
  if (hero.giftCount) lines.push(`Llevás ${hero.giftCount}.`);
  if (preyOf(hero)) lines.push(`Caza a ${TRAITS[preyOf(hero)].prey}: ${PREY_BONUS}% más de daño en duelos.`);
  const traits = traitsOf(hero);
  if (traits.length) {
    const stops = [...new Set(traits.flatMap((trait) => TRAITS[trait].items))].map((key) => DB.items[key].dname);
    lines.push(...wrapText(ctx, `Tu juego: ${traits.map((trait) => TRAITS[trait].name.toLowerCase()).join(', ')}. Te frenan: ${stops.join(', ')}.`, panel.width - 24));
  }
  const numbers = [
    `Daño ${Math.round(stats.damageMin)}-${Math.round(stats.damageMax)} · Vel. ataque ${Math.round(stats.attackSpeed)} · Habilidades +${Math.round(stats.spellAmp)}%`,
    `Armadura ${stats.armor.toFixed(1).replace('.', ',')} · Movimiento ${Math.round(stats.moveSpeed)}`,
  ];
  const height = 74 + lines.length * 17;
  const y = panel.y - height - 10;
  ctx.fillStyle = '#0d0f14';
  ctx.fillRect(panel.x, y, panel.width, height);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#d8dce6';
  numbers.forEach((line, row) => ctx.fillText(line, panel.x + 12, y + 20 + row * 17));
  ctx.fillStyle = '#b8c0d0';
  lines.forEach((line, row) => ctx.fillText(line, panel.x + 12, y + 80 + row * 17));
  if (!gift) return;
  ctx.fillStyle = GIFT_COLOR;
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText(`Don: ${gift.name}`, panel.x + 12, y + 61);
}

function drawHeroPanel(ctx, canvas, game, view) {
  const hero = game.hero;
  const stats = hero.stats;
  const { x, y, width } = heroPanelRect(canvas);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8ecf4';
  ctx.font = `bold 14px ${FONT}`;
  const title = `${hero.name} · nivel ${hero.level} · ${livesText(hero.aegis)}`;
  ctx.fillText(title, x, y + 13);
  if (hero.skillPoints > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e8b04a';
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText(hero.skillPoints === 1 ? '1 punto' : `${hero.skillPoints} puntos`, x + width, y + 13);
  }
  drawBar(ctx, x, y + 19, width, 19, hero.hp / stats.maxHp, '#4cc35a');
  drawBar(ctx, x, y + 41, width, 12, hero.mana / stats.maxMana, '#4a8fe0');
  ctx.fillStyle = '#f4f6fa';
  ctx.textAlign = 'center';
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText(`${Math.min(Math.ceil(hero.hp), Math.round(stats.maxHp))} / ${Math.round(stats.maxHp)}`, x + width / 2, y + 33);
  ctx.font = `10px ${FONT}`;
  ctx.fillText(`${Math.floor(hero.mana)} / ${Math.round(stats.maxMana)}`, x + width / 2, y + 51);
  if (game.match) {
    const standing = playerStanding(game.match);
    ctx.textAlign = 'left';
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = inRect(view.mouse, tableButton(canvas)) || view.table ? '#e8b04a' : '#8a93a6';
    ctx.fillText(`Vas ${standing.findIndex((player) => player.human) + 1}.º · quedan ${playersAlive(game.match).length} · jugadores (${keyLabel('table')})`, x, y + 70);
  }
  // The round, here and not over the arena: the creeps come in from the top.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e8ecf4';
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText(roundTitle(game), x + width, y + 70);
  drawHeroEffects(ctx, canvas, hero);
}

// What is acting on you: small icons at the foot of the arena, with the seconds left. No boxes.
const EFFECT_ICON = { size: 24, gap: 8, most: 8 };

function drawHeroEffects(ctx, canvas, hero) {
  const y = viewHeight(canvas) - EFFECT_ICON.size - 6;
  heroEffects(hero).filter((effect) => effect.icon).slice(0, EFFECT_ICON.most).forEach((effect, i) => {
    const x = 10 + i * (EFFECT_ICON.size + EFFECT_ICON.gap);
    drawIcon(ctx, effect.icon, x, y, EFFECT_ICON.size);
    ctx.lineWidth = 2;
    ctx.strokeStyle = effect.good ? '#7edb8a' : '#f08a7c';
    ctx.strokeRect(x, y, EFFECT_ICON.size, EFFECT_ICON.size);
    if (effect.time > 99) return;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4f6fa';
    ctx.font = `bold 11px ${FONT}`;
    outlined(ctx, String(Math.ceil(effect.time)), x + EFFECT_ICON.size / 2, y - 3);
  });
}

// Over the inventory, with the other small buttons.
function speedButton(canvas) {
  return { x: neutralSlot(canvas).x - 24, y: shopButton(canvas).y, width: 36, height: 22 };
}

function drawSpeedButton(ctx, canvas, view) {
  const button = speedButton(canvas);
  const fast = view.speed > 1;
  ctx.fillStyle = fast ? '#e8b04a' : 'rgba(27, 32, 48, 0.9)';
  ctx.fillRect(button.x, button.y, button.width, button.height);
  ctx.lineWidth = 1;
  ctx.strokeStyle = fast || inRect(view.mouse, button) ? '#e8b04a' : '#333a4c';
  ctx.strokeRect(button.x, button.y, button.width, button.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = fast ? '#151922' : '#d8dce6';
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText(`×${view.speed}`, button.x + button.width / 2, button.y + 16);
  if (!inRect(view.mouse, button)) return;
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = '#e8ecf4';
  outlined(ctx, `Velocidad (${keyLabel('speed')})`, button.x + button.width / 2, button.y - 12);
}


function soundButton(canvas) {
  const speed = speedButton(canvas);
  return { x: speed.x + speed.width + 6, y: speed.y, width: speed.height, height: speed.height };
}

// How loud: full, low or off. The key goes in the tip, there is no room for it.
function drawSoundButton(ctx, canvas, view) {
  const button = soundButton(canvas);
  const hover = inRect(view.mouse, button);
  drawIcon(ctx, `sound_${view.volume}`, button.x, button.y, button.width);
  ctx.lineWidth = 1;
  ctx.strokeStyle = hover ? '#e8b04a' : '#333a4c';
  ctx.strokeRect(button.x, button.y, button.width, button.height);
  if (!hover) return;
  ctx.textAlign = 'center';
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = '#e8ecf4';
  outlined(ctx, `Sonido ${['fuerte', 'bajo', 'apagado'][view.volume]} (${keyLabel('sound')})`, button.x + button.width / 2, button.y - 12);
}

// One line at the foot of the arena, without a box.
function tipRect(canvas, width) {
  return { x: (canvas.width - width) / 2, y: viewHeight(canvas) - 28, width, height: 22 };
}

function drawTip(ctx, canvas, text) {
  ctx.textAlign = 'center';
  ctx.font = `bold 14px ${FONT}`;
  const rect = tipRect(canvas, ctx.measureText(text).width + 20);
  ctx.fillStyle = '#ffe08a';
  outlined(ctx, text, canvas.width / 2, rect.y + 16);
}

function keysOf(kind) {
  return [1, 2, 3, 4, 5, 6].map((n) => keyLabel(`${kind}${n}`)).join(' ');
}

function controlLines(game) {
  return [
    'Clic derecho: mover o atacar',
    `${keyLabel('attackMove')} + clic: avanzar atacando · ${keyLabel('stop')}: frenar`,
    `${keysOf('ability')}: habilidades · Shift + tecla: subir de nivel`,
    `${keysOf('item')}: ítems · ${keyLabel('neutral')}: neutral · ${keyLabel('shop')}: tienda`,
    `${game.match ? `${keyLabel('table')}: jugadores · ${keyLabel('duel')}: duelo y apuestas · ` : ''}Esc: cancelar o pausa`,
    `${keyLabel('speed')}: velocidad · ${keyLabel('sound')}: sonido · ${keyLabel('help')}: esta ayuda`,
    'Arrastrá habilidades o ítems para cambiarlos de lugar',
  ];
}

function drawHud(ctx, canvas, game, view) {
  ctx.textAlign = 'center';
  const top = viewHeight(canvas);
  ctx.fillStyle = '#12151d';
  ctx.fillRect(0, top, canvas.width, STRIP.height);
  ctx.fillStyle = '#2a3040';
  ctx.fillRect(0, top, canvas.width, 1);

  drawHeroPanel(ctx, canvas, game, view);
  if (game.run) drawRelics(ctx, game.hero, view.mouse);
  if (game.match) {
    if (view.table) drawPlayerTable(ctx, canvas, game.match, view);
    if (view.table && view.spy !== null) drawSpyPanel(ctx, canvas, game.match, view);
    drawDuelTab(ctx, canvas, game.match, view);
    if (view.duelOpen && !game.draft && !game.neutralOffer) drawDuelPanel(ctx, canvas, game.match, view);
  }

  const shopping = view.shop && shopOpen(game);
  // The controls, only when asked for (also in the pause).
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8a93a6';
  ctx.font = `12px ${FONT}`;
  const help = controlLines(game);
  if (!shopping && view.help) {
    ctx.fillStyle = 'rgba(13, 15, 20, 0.8)';
    ctx.fillRect(canvas.width - 376, 4, 370, help.length * 16 + 10);
    ctx.fillStyle = '#b8c0d0';
    help.forEach((line, row) => {
      ctx.fillText(line, canvas.width - 16, 22 + row * 16);
    });
  }

  drawSpeedButton(ctx, canvas, view);
  drawSoundButton(ctx, canvas, view);
  if (game.run && canStartRunRound(game)) drawGoButton(ctx, canvas, view);
  const hoveredItem = drawInventory(ctx, canvas, game, view);
  drawBookButtons(ctx, canvas, game, view);
  drawAbilityBar(ctx, canvas, game, view);
  if (shopping) drawShop(ctx, canvas, game, view);
  if (hoveredItem) drawItemTooltip(ctx, canvas, game, hoveredItem);
  if (inRect(view.mouse, heroPanelRect(canvas))) drawGiftTip(ctx, canvas, game.hero);

  let hint = null;
  if (view.retraining) {
    hint = 'Libro: tocá la habilidad que querés cambiar (Esc cancela)';
  } else if (view.targeting) {
    const ability = game.hero.abilities[view.targeting.index];
    const what = ability.def.cast === 'unit' ? 'elegí un enemigo' : 'elegí dónde';
    hint = `${DB.abilities[ability.key].dname}: ${what} (clic derecho o Esc para cancelar)`;
  } else if (view.attackMoveArmed) {
    hint = 'Atacar: elegí dónde';
  }
  if (hint) {
    ctx.textAlign = 'center';
    ctx.fillStyle = view.retraining ? BOOK_COLOR : view.targeting ? '#e8b04a' : '#e65a46';
    ctx.font = `bold 14px ${FONT}`;
    outlined(ctx, hint, canvas.width / 2, viewHeight(canvas) - 12);
  }
  if (!game.draft && !game.neutralOffer && !runWaits(game)) drawBanner(ctx, canvas, game, view, shopping);
  drawShout(ctx, canvas, game);

  if (view.tip && !view.message && !hint && view.mouse.y < viewHeight(canvas)) drawTip(ctx, canvas, view.tip.text);
}

// Over everything else, also over the screens where you choose.
function drawMessage(ctx, canvas, game, view) {
  const shopping = view.shop && shopOpen(game);
  if (view.message) {
    const alpha = Math.min(1, (MESSAGE_TIME - view.message.age) / 0.4);
    ctx.textAlign = 'center';
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillStyle = `rgba(13, 15, 20, ${(shopping ? 1 : 0.75) * alpha})`;
    const width = ctx.measureText(view.message.text).width + 28;
    // Over the shop's title strip while shopping, so it does not cover the cards.
    const top = shopping ? shopPanelRect(canvas).y + 3 : viewHeight(canvas) - 66;
    ctx.fillRect(canvas.width / 2 - width / 2, top, width, 30);
    // Problems in red; good news (a bet placed) in green.
    ctx.fillStyle = view.message.good ? `rgba(110, 210, 120, ${alpha})` : `rgba(240, 110, 100, ${alpha})`;
    ctx.fillText(view.message.text, canvas.width / 2, top + 21);
  }
}

function drawGame(ctx, canvas, game, view) {
  const scale = worldScale(canvas);
  const { stage } = view;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, viewHeight(canvas));
  ctx.clip();
  if (stage.shake > 0 && !calmScreen()) {
    const push = stage.shake * stage.shake * 9;
    ctx.translate(Math.sin(stage.time * 71) * push, Math.cos(stage.time * 83) * push);
  }
  ctx.translate(stage.camera.x * scale, stage.camera.y * scale);
  drawGround(ctx, canvas, game.phase === 'duel' ? 'ring' : groundOf(game));
  for (const zone of game.sim.zones) if (zone.color) drawZone(ctx, stage, zone, scale);

  if (view.marker) {
    const t = view.marker.age / MARKER_TIME;
    ctx.strokeStyle = view.marker.attack ? `rgba(230, 90, 70, ${1 - t})` : `rgba(120, 220, 130, ${1 - t})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(view.marker.x * scale, view.marker.y * scale, 14 * (1 - t) + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (game.phase !== 'lost') drawAim(ctx, canvas, game, view, scale);

  drawStage(ctx, stage, scale, game.hero.team);
  drawEffects(ctx, view, scale);
  for (const unit of game.sim.units) if (!unit.dead) drawUnitBars(ctx, unit, scale);
  drawFloaters(ctx, view, scale);
  ctx.restore();
  drawHud(ctx, canvas, game, view);
  if (game.draft) drawDraft(ctx, canvas, game, view.mouse);
  else if (game.neutralOffer) drawNeutralOffer(ctx, canvas, game, view.mouse);
  else if (game.run && game.run.encounter) drawEncounter(ctx, canvas, game, view.mouse);
  else if (game.run && game.run.relicOffer) drawRelicOffer(ctx, canvas, game, view.mouse);
  else if (game.run && game.run.options) drawPaths(ctx, canvas, game, view.mouse);
  drawDrag(ctx, view, game.hero);
  drawMessage(ctx, canvas, game, view);

  const ending = endingText(game);
  if (ending) {
    ctx.fillStyle = 'rgba(13, 15, 20, 0.75)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = ending.color;
    ctx.font = `bold 56px ${FONT}`;
    ctx.fillText(ending.title, canvas.width / 2, 120);
    ctx.fillStyle = '#d8dce6';
    ctx.font = `20px ${FONT}`;
    ctx.fillText(ending.line, canvas.width / 2, 160);
    if (game.match) drawPodium(ctx, canvas, game);
    else drawSummary(ctx, canvas, game);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8a93a6';
    ctx.font = `16px ${FONT}`;
    ctx.fillText('Clic para volver al menú.', canvas.width / 2, canvas.height - 40);
  } else if (view.paused) drawPause(ctx, canvas, game, view.mouse);
}

// ---- Pause ----


function pauseButtons(canvas) {
  const width = 320;
  const x = canvas.width / 2 - width / 2;
  return { resume: { x, y: 320, width, height: 46 }, leave: { x, y: 380, width, height: 46 }, keys: { x, y: 440, width, height: 46 } };
}

function drawPause(ctx, canvas, game, mouse) {
  ctx.fillStyle = 'rgba(13, 15, 20, 0.8)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b04a';
  ctx.font = `bold 48px ${FONT}`;
  ctx.fillText('Pausa', canvas.width / 2, 260);
  const { resume, leave, keys } = pauseButtons(canvas);
  drawButton(ctx, keys, 'Cambiar las teclas', inRect(mouse, keys), true);
  drawButton(ctx, resume, `Seguir (${keyLabel('pause')} o Esc)`, inRect(mouse, resume), true);
  drawButton(ctx, leave, game.run ? 'Guardar y volver al menú' : 'Abandonar la partida', inRect(mouse, leave), true);
  ctx.fillStyle = '#8a93a6';
  ctx.font = `15px ${FONT}`;
  const note = !game.run ? 'La Partida de 8 no se guarda: si salís, se pierde.'
    : game.phase === 'fight' ? 'Se guarda entre rondas: esta ronda la vas a empezar de nuevo.' : 'Queda guardada tal como está.';
  ctx.fillText(note, canvas.width / 2, 515);
  ctx.fillStyle = '#b8c0d0';
  ctx.font = `14px ${FONT}`;
  controlLines(game).forEach((line, row) => ctx.fillText(line, canvas.width / 2, 560 + row * 22));
}

// ---- The controls ----

const KEY_ROW = { width: 480, height: 42, gap: 6, top: 150, rows: 11, between: 40 };

function keyRows(canvas) {
  const left = (canvas.width - 2 * KEY_ROW.width - KEY_ROW.between) / 2;
  return ACTIONS.map((action, i) => ({
    id: action.id,
    name: action.name,
    x: left + Math.floor(i / KEY_ROW.rows) * (KEY_ROW.width + KEY_ROW.between),
    y: KEY_ROW.top + (i % KEY_ROW.rows) * (KEY_ROW.height + KEY_ROW.gap),
    width: KEY_ROW.width,
    height: KEY_ROW.height,
  }));
}

function keyScreenButtons(canvas) {
  const y = KEY_ROW.top + KEY_ROW.rows * (KEY_ROW.height + KEY_ROW.gap) + 24;
  return { reset: { x: canvas.width / 2 - 310, y, width: 300, height: 44 }, done: { x: canvas.width / 2 + 10, y, width: 300, height: 44 } };
}

// waiting: the action that takes the next key pressed, if any.
function drawKeys(ctx, canvas, waiting, mouse) {
  ctx.fillStyle = '#12151d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b04a';
  ctx.font = `bold 40px ${FONT}`;
  ctx.fillText('Controles', canvas.width / 2, 66);
  ctx.fillStyle = '#b8c0d0';
  ctx.font = `15px ${FONT}`;
  ctx.fillText('Tocá una fila y después la tecla que quieras. Si ya la usaba otra cosa, se intercambian.', canvas.width / 2, 98);
  ctx.fillText('El orden de las habilidades y los ítems se cambia en la partida: arrastralos en la franja de abajo.', canvas.width / 2, 122);
  for (const row of keyRows(canvas)) {
    const on = waiting === row.id;
    ctx.fillStyle = on ? '#3a3018' : inRect(mouse, row) ? '#2a3142' : '#1b2030';
    ctx.fillRect(row.x, row.y, row.width, row.height);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8ecf4';
    ctx.font = `16px ${FONT}`;
    ctx.fillText(row.name, row.x + 16, row.y + 27);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e8b04a';
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillText(on ? 'Apretá una tecla…' : keyLabel(row.id), row.x + row.width - 18, row.y + 27);
  }
  const { reset, done } = keyScreenButtons(canvas);
  drawButton(ctx, reset, 'Volver a las de siempre', inRect(mouse, reset), true);
  drawButton(ctx, done, 'Listo (Esc)', inRect(mouse, done), true);
}

// What is being dragged along the strip, under the mouse.
function drawDrag(ctx, view, hero) {
  if (!view.drag || !view.drag.moved) return;
  const thing = view.drag.kind === 'ability' ? hero.abilities[view.drag.from] : itemAt(hero, view.drag.from);
  if (!thing) return;
  ctx.globalAlpha = 0.85;
  drawIcon(ctx, thing.key, view.mouse.x - 22, view.mouse.y - 22, 44);
  ctx.globalAlpha = 1;
}

// ---- The summary of an Expedition ----

const SUMMARY = { x: 190, y: 215, width: 520, row: 38, rows: 8 };

// What did the damage, from most to least: [{ key, name, amount, share }]. The tail goes together.
function damageLines(hero) {
  const damage = (hero.tally && hero.tally.damage) || {};
  const total = Object.values(damage).reduce((sum, amount) => sum + amount, 0);
  const lines = Object.entries(damage).sort((a, b) => b[1] - a[1]).map(([key, amount]) => {
    const source = DB.abilities[key] || DB.items[key];
    return { key, name: key === 'attack' ? 'Tus golpes' : key === 'gift' ? giftOf(hero).name : source ? source.dname : 'Otros', amount, share: amount / total };
  });
  const shown = lines.slice(0, SUMMARY.rows - 1);
  const tail = lines.slice(SUMMARY.rows - 1).reduce((sum, line) => sum + line.amount, 0);
  if (tail > 0) shown.push({ key: null, name: 'El resto', amount: tail, share: tail / total });
  return shown;
}

function clockText(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function drawSummary(ctx, canvas, game) {
  const { hero } = game;
  const lines = damageLines(hero);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a93a6';
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText('Con qué hiciste daño', SUMMARY.x, SUMMARY.y);
  const right = SUMMARY.x + SUMMARY.width + 60;
  ctx.fillText('Con qué llegaste', right, SUMMARY.y);
  lines.forEach((line, i) => {
    const y = SUMMARY.y + 16 + i * SUMMARY.row;
    if (line.key) drawIcon(ctx, line.key === 'attack' ? 'broadsword' : line.key, SUMMARY.x, y, 30);
    ctx.fillStyle = 'rgba(232, 176, 74, 0.28)';
    ctx.fillRect(SUMMARY.x + 40, y, Math.max(2, (SUMMARY.width - 40) * line.amount / lines[0].amount), 30);
    ctx.fillStyle = '#e8ecf4';
    ctx.font = `15px ${FONT}`;
    ctx.fillText(line.name, SUMMARY.x + 50, y + 20);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(line.amount).toLocaleString('es-AR')} · ${Math.round(line.share * 100)}%`, SUMMARY.x + SUMMARY.width - 8, y + 20);
    ctx.textAlign = 'left';
  });
  const rows = [
    ['Reliquias', (hero.relics || []).map((key) => `relic_${key}`)],
    ['Habilidades', hero.abilities.map((ability) => ability.key)],
    ['Ítems', equippedItems(hero).map((item) => item.key)],
  ];
  rows.forEach(([title, keys], i) => {
    const y = SUMMARY.y + 34 + i * 72;
    ctx.fillStyle = '#b8c0d0';
    ctx.font = `14px ${FONT}`;
    ctx.fillText(keys.length ? title : `${title}: ninguna`.replace('Ítems: ninguna', 'Ítems: ninguno'), right, y);
    keys.forEach((key, n) => drawIcon(ctx, key, right + n * 42, y + 8, 38));
  });
  ctx.fillStyle = '#d8dce6';
  ctx.font = `16px ${FONT}`;
  const facts = [`Nivel ${hero.level}`, `${hero.tally ? hero.tally.kills : 0} enemigos vencidos`, `${clockText(game.time || 0)} minutos de pelea`];
  facts.forEach((fact, i) => ctx.fillText(fact, right, SUMMARY.y + 262 + i * 24));
}

// ---- The players' table (top left) ----

const TABLE = { x: 16, y: 16, width: 380, header: 22, row: 24 };
const PLAYER_STATE_TEXT = {
  fight: { text: 'peleando', color: '#e8b04a' },
  done: { text: 'listo', color: '#7edb8a' },
  prep: { text: '', color: '#8a93a6' },
  out: { text: 'afuera', color: '#e65a46' },
  duel: { text: 'en duelo', color: '#c792ea' },
  nextDuel: { text: 'a duelo', color: '#c792ea' },
};

// One clickable row per player, in the table's order (best first).
function playerTableRows(canvas, match) {
  return playerStanding(match).map((player, i) => ({
    player,
    x: TABLE.x,
    y: TABLE.y + TABLE.header + i * TABLE.row,
    width: TABLE.width,
    height: TABLE.row,
  }));
}

// Next to the table, below the round title, the aiming hint and the messages (they end at y = 104).
function spyPanelRect(canvas) {
  return { x: TABLE.x + TABLE.width + 8, y: 112, width: 280, height: 250 };
}

function drawPlayerTable(ctx, canvas, match, view) {
  const rows = playerTableRows(canvas, match);
  ctx.fillStyle = 'rgba(13, 15, 20, 0.8)';
  ctx.fillRect(TABLE.x, TABLE.y, TABLE.width, TABLE.header + rows.length * TABLE.row + 4);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a93a6';
  ctx.font = `11px ${FONT}`;
  ctx.fillText('Jugador · héroe', TABLE.x + 24, TABLE.y + 15);
  ctx.textAlign = 'right';
  ctx.fillText('nivel', TABLE.x + 210, TABLE.y + 15);
  ctx.fillText('valor', TABLE.x + 262, TABLE.y + 15);
  ctx.fillText('vidas', TABLE.x + 316, TABLE.y + 15);
  for (const row of rows) {
    const player = row.player;
    const hero = player.game.hero;
    const state = playerState(match, player);
    const out = state === 'out';
    if (view.spy === player.index || inRect(view.mouse, row)) {
      ctx.fillStyle = 'rgba(232, 236, 244, 0.08)';
      ctx.fillRect(row.x, row.y, row.width, row.height);
    }
    ctx.fillStyle = player.color;
    ctx.globalAlpha = out ? 0.4 : 1;
    ctx.fillRect(row.x + 8, row.y + 7, 10, 10);
    ctx.textAlign = 'left';
    ctx.fillStyle = player.human ? '#e8ecf4' : '#c8cede';
    ctx.font = `${player.human ? 'bold ' : ''}13px ${FONT}`;
    ctx.fillText(player.name, row.x + 24, row.y + 17);
    ctx.fillStyle = '#8a93a6';
    ctx.font = `12px ${FONT}`;
    ctx.fillText(hero.name, row.x + 84, row.y + 17);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c8cede';
    ctx.fillText(out ? `${player.place}º` : String(hero.level), row.x + 210, row.y + 17);
    ctx.fillStyle = '#e8c45a';
    ctx.fillText(out ? '—' : String(playerValue(player)), row.x + 262, row.y + 17);
    ctx.fillStyle = '#c8cede';
    ctx.fillText(out ? '' : String(hero.aegis), row.x + 316, row.y + 17);
    const label = PLAYER_STATE_TEXT[state];
    ctx.fillStyle = label.color;
    ctx.font = `11px ${FONT}`;
    ctx.fillText(label.text, row.x + row.width - 8, row.y + 17);
    ctx.globalAlpha = 1;
  }
}

// What a rival has: their abilities with level, and their items. Opens with a click on the table.
function drawSpyPanel(ctx, canvas, match, view) {
  const player = match.players[view.spy];
  if (!player) return;
  const hero = player.game.hero;
  const panel = spyPanelRect(canvas);
  ctx.fillStyle = 'rgba(13, 15, 20, 0.92)';
  ctx.fillRect(panel.x, panel.y, panel.width, panel.height);
  ctx.strokeStyle = player.color;
  ctx.lineWidth = 2;
  ctx.strokeRect(panel.x + 1, panel.y + 1, panel.width - 2, panel.height - 2);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8ecf4';
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText(`${player.name} · ${hero.name} · nivel ${hero.level}`, panel.x + 12, panel.y + 22);
  ctx.fillStyle = '#8a93a6';
  ctx.font = `12px ${FONT}`;
  const out = playerState(match, player) === 'out';
  ctx.fillText(out ? `Afuera en la ronda ${player.outRound}, puesto ${player.place}` : `Oro ${hero.gold} · valor ${playerValue(player)} · ${livesText(hero.aegis)}`, panel.x + 12, panel.y + 40);
  let y = panel.y + 62;
  ctx.fillStyle = '#b8c0d0';
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText('Habilidades', panel.x + 12, y);
  ctx.font = `12px ${FONT}`;
  for (const ability of hero.abilities) {
    y += 17;
    drawIcon(ctx, ability.key, panel.x + 12, y - 12, 16, ability.level === 0);
    ctx.fillStyle = ability.level > 0 ? '#d8dce6' : '#6a7284';
    ctx.fillText(`${DB.abilities[ability.key].dname}${ability.def.ult ? ' (definitiva)' : ''} · ${ability.level}`, panel.x + 34, y);
  }
  if (!hero.abilities.length) {
    y += 17;
    ctx.fillStyle = '#6a7284';
    ctx.fillText('Todavía ninguna', panel.x + 18, y);
  }
  y += 26;
  ctx.fillStyle = '#b8c0d0';
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText('Ítems', panel.x + 12, y);
  ctx.font = `12px ${FONT}`;
  equippedItems(hero).forEach((item, i) => drawIcon(ctx, item.key, panel.x + 12 + i * 37, y + 8, 34, item.broken));
  if (!equippedItems(hero).length) {
    ctx.fillStyle = '#6a7284';
    ctx.fillText('Ninguno', panel.x + 18, y + 17);
  }
  ctx.fillStyle = '#6a7284';
  ctx.font = `11px ${FONT}`;
  ctx.fillText('Clic de nuevo o Esc para cerrar', panel.x + 12, panel.y + panel.height - 10);
}

// The round title: the shared clock, your wave, or the wait for the others.
function roundTitle(game) {
  const match = game.match;
  if (game.run && game.run.won) return 'Expedición terminada';
  if (game.run) {
    const danger = game.run.danger ? ` · Peligro ${game.run.danger}` : '';
    const round = game.phase === 'prep' ? `Ronda ${game.round + 1} de ${RUN.rounds}` : `Ronda ${game.round} · quedan ${creepsAlive(game)}`;
    return `${GROUNDS[groundOf(game)].name} · ${round}${danger}`;
  }
  if (!match) {
    return game.phase === 'prep' ? `Ronda ${game.round + 1} en ${Math.ceil(game.timer)}` : `Ronda ${game.round} · quedan ${creepsAlive(game)}`;
  }
  if (match.phase === 'prep') return `Ronda ${match.round + 1} en ${Math.ceil(match.timer)}`;
  if (game.phase === 'duel') {
    const duel = match.duel;
    const rival = duel.a.game === game ? duel.b : duel.a;
    return `Duelo contra ${rival.name} · ${Math.max(0, Math.ceil(DUEL_TIME_LIMIT - duel.time))} s`;
  }
  if (game.phase === 'fight') return `Ronda ${match.round} · quedan ${creepsAlive(game)}`;
  const busy = match.players.filter((player) => playerState(match, player) === 'fight').length;
  return `Ronda ${match.round} · listo, ${busy === 1 ? 'falta 1 jugador' : `faltan ${busy} jugadores`}`;
}

// The closing screen: you fell (and in which place), or you are the last one standing. Null while playing.
function endingText(game) {
  const match = game.match;
  const player = match ? humanPlayer(match) : null;
  if (game.phase === 'lost') {
    const place = player && player.place ? `, puesto ${player.place} de ${match.players.length}` : '';
    return { title: 'Caíste', color: '#e65a46', line: `Llegaste a la ronda ${game.round} con ${game.hero.name}${place}.` };
  }
  if (game.run && game.run.won) {
    return { title: '¡Lo lograste!', color: '#7edb8a', line: `Terminaste la Expedición con ${game.hero.name}${game.run.danger ? ` en peligro ${game.run.danger}` : ''}.` };
  }
  if (match && match.over) {
    return { title: '¡Ganaste!', color: '#7edb8a', line: `Quedaste último en pie en la ronda ${match.round} con ${game.hero.name}.` };
  }
  return null;
}

// ---- Duels and bets (top right) ----

const BET_PANEL = { width: 460, height: 300, top: 112, margin: 10, buttons: 238, icon: 26 };
const BET_CHIPS = [
  { key: 'min', label: `${BET.min}` },
  { key: 'quarter', label: '¼ de tu oro' },
  { key: 'half', label: '½ de tu oro' },
];

function betPanelRect(canvas) {
  return { x: canvas.width - BET_PANEL.margin - BET_PANEL.width, y: BET_PANEL.top, width: BET_PANEL.width, height: BET_PANEL.height };
}

function betChipAmount(player, key) {
  if (key === 'min') return BET.min;
  return key === 'half' ? maxBet(player) : Math.floor(player.game.hero.gold / 4);
}

// The clickable parts of the betting panel: the three amounts and the two sides.
function betControls(canvas) {
  const panel = betPanelRect(canvas);
  const chipWidth = (panel.width - 24 - 2 * 8) / 3;
  const sideWidth = (panel.width - 24 - 8) / 2;
  return {
    chips: BET_CHIPS.map((chip, i) => ({ key: chip.key, label: chip.label, x: panel.x + 12 + i * (chipWidth + 8), y: panel.y + BET_PANEL.buttons, width: chipWidth, height: 22 })),
    sides: ['a', 'b'].map((side, i) => ({ side, x: panel.x + 12 + i * (sideWidth + 8), y: panel.y + BET_PANEL.buttons + 28, width: sideWidth, height: 26 })),
  };
}

// What the duel panel shows to the human right now, or null for nothing.
function duelPanelMode(match) {
  const human = humanPlayer(match);
  if (!human || human.game.phase === 'lost') return null;
  const duel = match.duel;
  if (match.phase === 'prep' && duel && duel.state === 'betting') {
    if (isDuelist(duel, human)) return 'yourDuel';
    return duel.bets.some((bet) => bet.player === human) ? 'betPlaced' : 'bet';
  }
  if (match.phase === 'fight' && duel && duel.state === 'fighting' && !isDuelist(duel, human)) return 'watching';
  if (match.phase === 'fight' && match.lastDuel && match.lastDuel === duel && duel.state === 'done') return 'result';
  return null;
}

function duelSide(duel, side) {
  return side === 'a' ? duel.a : duel.b;
}

function drawDuelist(ctx, duel, side, x, y, total) {
  const player = duelSide(duel, side);
  const hero = player.game.hero;
  ctx.textAlign = 'left';
  ctx.fillStyle = player.color;
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillText(`${player.name} · ${hero.name}`, x, y);
  ctx.fillStyle = '#b8c0d0';
  ctx.font = `12px ${FONT}`;
  ctx.fillText(`Nivel ${hero.level} · valor ${playerValue(player)}`, x, y + 18);
  ctx.fillText(`Duelos ganados: ${player.duelsWon || 0}`, x, y + 34);
  ctx.fillStyle = '#e8c45a';
  ctx.fillText(`Apostado: ${total}`, x, y + 50);
  // What it carries: the bet is about reading this.
  const step = BET_PANEL.icon + 4;
  hero.abilities.slice(0, 6).forEach((ability, i) => drawIcon(ctx, ability.key, x + i * step, y + 60, BET_PANEL.icon, ability.level === 0));
  hero.items.forEach((item, i) => drawIcon(ctx, item.key, x + i * step, y + 60 + step, BET_PANEL.icon));
  const width = BET_PANEL.width / 2 - 20;
  const traits = traitsOf(hero).map((trait) => TRAITS[trait].name);
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = '#9fd0f0';
  ctx.fillText(traits.length ? traits.join(' · ') : 'Todavía sin un fuerte', x, y + 138, width);
  const rival = duelSide(duel, side === 'a' ? 'b' : 'a').game.hero;
  const answers = answersTo(hero, rival);
  ctx.fillStyle = answers.length ? '#7edb8a' : '#6a7284';
  const why = answers.map(({ trait, by }) => (by === 'prey' ? `caza: ${TRAITS[trait].name.toLowerCase()}` : DB.items[by].dname));
  ctx.fillText(why.length ? `Lo frena con ${why.join(', ')}` : 'Nada contra el otro', x, y + 156, width);
}

function drawToggle(ctx, rect, label, active, hover) {
  ctx.fillStyle = active ? '#3a4a6a' : hover ? '#2a3348' : '#1c2230';
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.strokeStyle = active ? '#8fb4f0' : '#4a5468';
  ctx.lineWidth = 1;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, rect.height - 1);
  ctx.fillStyle = '#e8ecf4';
  ctx.textAlign = 'center';
  ctx.font = `12px ${FONT}`;
  ctx.fillText(label, rect.x + rect.width / 2, rect.y + rect.height / 2 + 4);
}

// The lines under the two duelists, for every mode but betting (which shows the buttons).
function duelPanelLines(match, mode, duel) {
  const human = humanPlayer(match);
  const bet = duel.bets.find((entry) => entry.player === human);
  if (mode === 'betPlaced') return [`Apostaste ${bet.amount} a ${duelSide(duel, bet.side).name}.`, 'Se cobra cuando termina el duelo.'];
  if (mode === 'yourDuel') {
    const rival = duel.a === human ? duel.b : duel.a;
    return [`Peleás contra ${rival.name} en vez de la oleada. Si ganás, cobrás ${duelPrize(duel.round)}`, 'más tu apuesta gratis. Los demás apuestan.'];
  }
  if (mode === 'watching') return [bet ? `Apostaste ${bet.amount} a ${duelSide(duel, bet.side).name}.` : 'No apostaste en este duelo.', ''];
  const mine = duel.result.payouts.find((entry) => entry.player === human);
  if (!mine) return ['No apostaste en este duelo.', ''];
  if (mine.free) return [mine.pays ? `Ganaste el duelo: ${duel.result.prize} de premio y ${mine.pays} de tu apuesta gratis.` : 'Perdiste el duelo.', ''];
  return [mine.pays ? `Acertaste: cobraste ${mine.pays} por tus ${mine.amount}.` : `Erraste: perdiste tus ${mine.amount}.`, ''];
}

function drawDuelPanel(ctx, canvas, match, view) {
  const mode = duelPanelMode(match);
  if (!mode) return;
  const human = humanPlayer(match);
  const duel = mode === 'result' ? match.lastDuel : match.duel;
  const panel = betPanelRect(canvas);
  const totals = betTotals(duel);
  const x = panel.x + 12;
  ctx.fillStyle = 'rgba(13, 15, 20, 0.9)';
  ctx.fillRect(panel.x, panel.y, panel.width, panel.height);
  ctx.strokeStyle = '#c792ea';
  ctx.lineWidth = 2;
  ctx.strokeRect(panel.x + 1, panel.y + 1, panel.width - 2, panel.height - 2);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8ecf4';
  ctx.font = `bold 15px ${FONT}`;
  const title = {
    bet: `Duelo de la ronda ${duel.round}: ¿quién gana?`,
    betPlaced: `Duelo de la ronda ${duel.round}`,
    yourDuel: `Duelo de la ronda ${duel.round}: te toca pelear`,
    watching: `Duelo en curso · ${Math.max(0, Math.ceil(DUEL_TIME_LIMIT - duel.time))} s`,
    result: `Duelo de la ronda ${duel.round}: ganó ${duel.result ? duel.result.winner.name : ''}`,
  }[mode];
  ctx.fillText(title, x, panel.y + 22);
  drawDuelist(ctx, duel, 'a', x, panel.y + 46, totals.a);
  drawDuelist(ctx, duel, 'b', x + panel.width / 2, panel.y + 46, totals.b);

  if (mode === 'bet') {
    const controls = betControls(canvas);
    for (const chip of controls.chips) {
      drawToggle(ctx, chip, `${chip.label} (${betChipAmount(human, chip.key)})`, view.betAmount === chip.key, inRect(view.mouse, chip));
    }
    for (const side of controls.sides) {
      drawToggle(ctx, side, `Apostar a ${duelSide(duel, side.side).name}`, false, inRect(view.mouse, side));
    }
    return;
  }
  if (mode === 'watching') {
    const width = panel.width / 2 - 24;
    drawBar(ctx, x, panel.y + 222, width, 10, healthShare(duel.a.game.hero), '#4cc35a');
    drawBar(ctx, x + panel.width / 2, panel.y + 222, width, 10, healthShare(duel.b.game.hero), '#4cc35a');
  }
  const lines = duelPanelLines(match, mode, duel);
  ctx.textAlign = 'left';
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = '#e8ecf4';
  ctx.fillText(lines[0], x, panel.y + 258, panel.width - 24);
  ctx.fillStyle = '#b8c0d0';
  ctx.fillText(lines[1], x, panel.y + 276, panel.width - 24);
}

// ---- Lives and the closing screen ----

function livesText(lives) {
  return lives === 1 ? '1 vida extra' : `${lives} vidas extra`;
}

const INCOME_LABELS = { creeps: 'bichos', rounds: 'rondas', duels: 'duelos', bets: 'apuestas' };

// One line per player for the closing screen.
function podiumLines(match) {
  return playerStanding(match).map((player) => {
    const hero = player.game.hero;
    let fate = 'sigue en juego';
    if (player.place === 1) fate = 'ganó';
    else if (player.place) fate = `cayó en la ronda ${player.outRound}`;
    const place = player.place ? `${player.place}º` : '·';
    return { player, text: `${place}  ${player.name} · ${hero.name} · ${fate}` };
  });
}

function incomeText(game) {
  return Object.keys(INCOME_LABELS).map((key) => `${INCOME_LABELS[key]} ${game.income[key]}`).join(' · ');
}

function drawPodium(ctx, canvas, game) {
  const lines = podiumLines(game.match);
  ctx.textAlign = 'left';
  const x = canvas.width / 2 - 200;
  lines.forEach((line, i) => {
    ctx.fillStyle = line.player.color;
    ctx.fillRect(x, 202 + i * 30, 12, 12);
    ctx.fillStyle = line.player.human ? '#e8ecf4' : '#b8c0d0';
    ctx.font = `${line.player.human ? 'bold ' : ''}17px ${FONT}`;
    ctx.fillText(line.text, x + 22, 213 + i * 30);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8c45a';
  ctx.font = `16px ${FONT}`;
  ctx.fillText(`De dónde salió tu oro: ${incomeText(game)}`, canvas.width / 2, 213 + lines.length * 30 + 20);
}

// Between rounds, what is coming (the mod announces the next wave). Null during a round, or if your next round
// is a duel.
function nextWaveText(game) {
  const match = game.match;
  const prep = match ? match.phase === 'prep' : game.phase === 'prep';
  if (!prep || game.phase === 'lost') return null;
  if (match && match.duel && match.duel.state === 'betting' && isDuelist(match.duel, humanPlayer(match))) return null;
  const round = (match ? match.round : game.round) + 1;
  if (game.run && !isRoshanRound(round) && !game.run.path) return null;
  if (game.run && !isRoshanRound(round)) return `${RUN_PATHS[game.run.path].name}: ${waveText(runWave(game, round))}`;
  if (isRoshanRound(round)) return `Jefe: ${waveText(waveForRound(round))}. ${creepType(bossForRound(round)).tip}`;
  const heavy = round % WAVE.heavyEvery === 0 ? ' pesada' : '';
  const wave = waveForRound(round);
  const tipped = wave.find((entry) => creepType(entry.key).tip);
  return `Próxima oleada${heavy}: ${waveText(wave)}${tipped ? `. ${creepType(tipped.key).tip}` : ''}`;
}
