'use strict';

// What is coming: the big countdown with a miniature of each kind of creep, the boss or the rival, the shout when it
// starts, and the panel of the duel, which folds.

const BANNER = { top: 8, height: 98, small: 38, dial: 34, thumb: 76, most: 4 };
const DUEL_COLOR = '#c792ea';
const BOSS_COLOR = '#f0705a';
const WAVE_COLOR = '#e8b04a';

// { kind: 'wave' | 'boss' | 'duel', title, note, seconds (null without a clock), wave, rival }, or null while fighting.
function comingUp(game) {
  const match = game.match;
  const prep = match ? match.phase === 'prep' : game.phase === 'prep';
  if (!prep || game.phase === 'lost' || (game.run && game.run.won)) return null;
  const seconds = game.run ? null : Math.max(0, Math.ceil(match ? match.timer : game.timer));
  const round = (match ? match.round : game.round) + 1;
  const duel = match && match.duel && match.duel.state === 'betting' ? match.duel : null;
  if (duel && isDuelist(duel, humanPlayer(match))) {
    const rival = duel.a.human ? duel.b : duel.a;
    const traits = traitsOf(rival.game.hero).map((trait) => TRAITS[trait].name.toLowerCase());
    return { kind: 'duel', title: `¡Te toca duelo contra ${rival.name}!`, note: traits.length ? `Se apoya en: ${traits.join(', ')}` : 'Todavía no muestra su juego', seconds, wave: null, rival };
  }
  if (game.run && !isRoshanRound(round) && !game.run.path) return null;
  const wave = game.run ? runWave(game, round) : waveForRound(round);
  if (isRoshanRound(round)) return { kind: 'boss', title: `Ronda ${round}: ¡viene el jefe!`, note: creepType(wave[0].key).tip, seconds, wave, rival: null };
  const tipped = wave.find((entry) => creepType(entry.key).tip);
  const heavy = game.run ? RUN_PATHS[game.run.path].name : round % WAVE.heavyEvery === 0 ? 'oleada pesada' : 'oleada';
  return { kind: 'wave', title: `Ronda ${round}: ${heavy}`, note: tipped ? creepType(tipped.key).tip : waveText(wave), seconds, wave, rival: null };
}

function bannerColor(coming) {
  return { duel: DUEL_COLOR, boss: BOSS_COLOR, wave: WAVE_COLOR }[coming.kind];
}

function drawThumb(ctx, look, x, y, size, facing, time, color, tag) {
  ctx.save();
  ctx.fillStyle = '#232a3b';
  ctx.fillRect(x, y, size, size);
  ctx.beginPath();
  ctx.rect(x, y, size, size);
  ctx.clip();
  drawFigure(ctx, look, x + size / 2, y + size * 0.82, size * 0.24, facing, time, 0);
  ctx.restore();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.strokeRect(x, y, size, size);
  if (!tag) return;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f4f6fa';
  ctx.font = `bold ${size > 40 ? 16 : 11}px ${FONT}`;
  outlined(ctx, tag, x + size - 3, y + size - 4);
}

// The dial: it empties, and in the last seconds it turns red and beats.
function drawDial(ctx, x, y, radius, coming, color) {
  const { seconds } = coming;
  const hurry = seconds !== null && seconds <= 5;
  ctx.fillStyle = '#12151d';
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = radius > 20 ? 6 : 3;
  ctx.strokeStyle = hurry ? '#ff5a46' : color;
  ctx.beginPath();
  ctx.arc(x, y, radius - 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (seconds === null ? 1 : Math.min(1, seconds / PREP_TIME)));
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = hurry ? '#ff8a76' : '#f4f6fa';
  const size = Math.round(radius * (hurry ? 1.15 : 0.95));
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.fillText(seconds === null ? '!' : String(seconds), x, y + size * 0.36);
}

function drawBanner(ctx, canvas, game, view, shopping) {
  const coming = comingUp(game);
  if (!coming) return;
  const color = bannerColor(coming);
  const time = view.stage.time;
  const height = shopping ? BANNER.small : BANNER.height;
  const top = shopping ? 4 : BANNER.top;
  const dial = shopping ? 16 : BANNER.dial;
  const thumb = shopping ? 30 : BANNER.thumb;
  const cards = coming.kind === 'duel'
    ? [{ look: DB.looks.heroes[coming.rival.game.hero.data.name], tag: '' }]
    : coming.wave.slice(0, BANNER.most).map((entry) => ({ look: DB.looks.creeps[entry.key], tag: coming.kind === 'boss' ? '' : `×${entry.count}` }));
  ctx.font = `bold ${shopping ? 14 : 19}px ${FONT}`;
  const words = Math.max(shopping ? 0 : 220, ctx.measureText(coming.title).width);
  const width = dial * 2 + 34 + words + cards.length * (thumb + 6);
  const left = (canvas.width - width) / 2;
  ctx.fillStyle = 'rgba(13, 15, 20, 0.88)';
  ctx.fillRect(left, top, width, height);
  ctx.fillStyle = color;
  ctx.fillRect(left, top + height - 3, width, 3);
  drawDial(ctx, left + dial + 8, top + height / 2 - 1, dial, coming, color);
  const textX = left + dial * 2 + 20;
  ctx.textAlign = 'left';
  ctx.fillStyle = color;
  ctx.font = `bold ${shopping ? 14 : 19}px ${FONT}`;
  ctx.fillText(coming.title, textX, top + (shopping ? 23 : 28));
  if (!shopping) {
    ctx.fillStyle = '#d8dce6';
    ctx.font = `13px ${FONT}`;
    wrapText(ctx, coming.note, words).slice(0, 3).forEach((line, row) => ctx.fillText(line, textX, top + 49 + row * 17));
  }
  cards.forEach((card, i) => {
    drawThumb(ctx, card.look, left + width - (cards.length - i) * (thumb + 6), top + (height - 3 - thumb) / 2, thumb, Math.PI / 2 + Math.sin(time + i) * 0.4, time + i, color, card.tag);
  });
}

// A shout across the arena for a moment, when the round starts.
const SHOUT_TIME = 1.3;

function drawShout(ctx, canvas, game) {
  if (game.phase !== 'fight' && game.phase !== 'duel') return;
  const duel = game.phase === 'duel' ? game.match.duel : null;
  const age = duel ? duel.time : game.roundTime;
  if (age >= SHOUT_TIME) return;
  const boss = isRoshanRound(game.round);
  const text = duel ? '¡Duelo!' : boss ? `¡${creepType(bossForRound(game.round)).name}!` : `Ronda ${game.round}`;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (SHOUT_TIME - age) / 0.5);
  ctx.textAlign = 'center';
  ctx.fillStyle = duel ? DUEL_COLOR : boss ? BOSS_COLOR : WAVE_COLOR;
  ctx.font = `bold ${Math.round(58 + 30 * Math.max(0, 0.25 - age) * 4)}px ${FONT}`;
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(13, 15, 20, 0.85)';
  ctx.strokeText(text, canvas.width / 2, 250);
  ctx.fillText(text, canvas.width / 2, 250);
  ctx.restore();
}

// ---- The duel, folded: a label in the corner. A click (or its key) opens the panel under it. ----

function duelTab(canvas) {
  return { x: canvas.width - 10 - 330, y: 8, width: 330, height: 30 };
}

function duelTabText(match) {
  const mode = duelPanelMode(match);
  const duel = mode === 'result' ? match.lastDuel : match.duel;
  const share = (player) => `${player.name} ${Math.round(healthShare(player.game.hero) * 100)}%`;
  if (mode === 'result') return `Duelo: ganó ${duel.result.winner.name}`;
  if (mode === 'watching') return `Duelo: ${share(duel.a)} · ${share(duel.b)}`;
  if (mode === 'yourDuel') return 'Tu duelo';
  return `${mode === 'bet' ? '¡Apostá! ' : 'Apostaste · '}${duel.a.name} contra ${duel.b.name}`;
}

function drawDuelTab(ctx, canvas, match, view) {
  const mode = duelPanelMode(match);
  if (!mode) return;
  const tab = duelTab(canvas);
  const calls = mode === 'bet' && !view.duelOpen;
  const hover = inRect(view.mouse, tab);
  ctx.globalAlpha = mode === 'watching' || mode === 'result' ? 0.75 : 1;
  ctx.fillStyle = calls ? (hover ? '#d9aef5' : DUEL_COLOR) : hover ? '#2a3142' : '#12151d';
  ctx.fillRect(tab.x, tab.y, tab.width, tab.height);
  ctx.textAlign = 'left';
  ctx.fillStyle = calls ? '#151922' : DUEL_COLOR;
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText(duelTabText(match), tab.x + 10, tab.y + 20, tab.width - 60);
  ctx.textAlign = 'right';
  ctx.fillText(`${keyLabel('duel')} ${view.duelOpen ? '▲' : '▼'}`, tab.x + tab.width - 10, tab.y + 20);
  ctx.globalAlpha = 1;
}
