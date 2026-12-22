'use strict';

// The sounds, made on the spot with the browser's synthesizer: no files. Two halves that do not know each other:
// listenGame says what should sound (no audio, so the tests can check it) and playCues makes it sound.

// A sound is a list of layers. wave: a note going from `from` to `to` hertz. noise: a hiss through a filter
// ('lowpass', 'highpass' or 'bandpass') that moves from `from` to `to`. at: when it starts, in seconds.
const SOUNDS = {
  // ---- Blows, by how each one fights ----
  swing: [{ noise: 'bandpass', from: 500, to: 1800, time: 0.12, gain: 0.35 }],
  stab: [{ noise: 'highpass', from: 2500, to: 5000, time: 0.07, gain: 0.25 }],
  throw: [{ noise: 'bandpass', from: 900, to: 2600, time: 0.16, gain: 0.25 }, { wave: 'triangle', from: 700, to: 1100, time: 0.12, gain: 0.08 }],
  shoot: [{ noise: 'lowpass', from: 3500, to: 300, time: 0.14, gain: 0.5 }, { wave: 'square', from: 220, to: 50, time: 0.08, gain: 0.18 }],
  staff: [{ wave: 'sine', from: 620, to: 980, time: 0.12, gain: 0.16 }],
  spark: [{ wave: 'sawtooth', from: 1500, to: 300, time: 0.08, gain: 0.09 }, { noise: 'highpass', from: 4000, to: 2500, time: 0.08, gain: 0.14 }],
  bite: [{ noise: 'bandpass', from: 1300, to: 500, time: 0.09, gain: 0.3 }],
  hit: [{ wave: 'triangle', from: 170, to: 70, time: 0.09, gain: 0.32 }, { noise: 'lowpass', from: 1500, to: 300, time: 0.06, gain: 0.22 }],
  hurt: [{ wave: 'sine', from: 130, to: 55, time: 0.16, gain: 0.5 }, { noise: 'lowpass', from: 700, to: 200, time: 0.1, gain: 0.25 }],
  crit: [{ wave: 'square', from: 320, to: 80, time: 0.16, gain: 0.2 }, { noise: 'highpass', from: 5000, to: 1800, time: 0.14, gain: 0.3 }],
  // ---- Spells, by their kind ----
  steel: [{ noise: 'bandpass', from: 700, to: 2600, time: 0.25, gain: 0.3 }, { wave: 'triangle', from: 880, to: 660, time: 0.3, gain: 0.14 }],
  fire: [{ noise: 'lowpass', from: 300, to: 2200, time: 0.18, gain: 0.45 }, { noise: 'lowpass', from: 1500, to: 150, time: 0.4, gain: 0.4, at: 0.12 }],
  ice: [{ wave: 'sine', from: 1800, to: 2600, time: 0.18, gain: 0.12 }, { wave: 'sine', from: 2700, to: 3500, time: 0.22, gain: 0.08, at: 0.06 }, { noise: 'highpass', from: 6000, to: 3000, time: 0.3, gain: 0.14 }],
  bolt: [{ noise: 'highpass', from: 1200, to: 6000, time: 0.08, gain: 0.45 }, { wave: 'sawtooth', from: 1200, to: 90, time: 0.2, gain: 0.16 }, { noise: 'lowpass', from: 500, to: 90, time: 0.45, gain: 0.4, at: 0.05 }],
  poison: [{ wave: 'sine', from: 260, to: 520, time: 0.1, gain: 0.2 }, { wave: 'sine', from: 200, to: 430, time: 0.1, gain: 0.2, at: 0.09 }, { noise: 'bandpass', from: 900, to: 400, time: 0.3, gain: 0.18 }],
  moon: [{ wave: 'sine', from: 1050, to: 1050, time: 0.35, gain: 0.13 }, { wave: 'sine', from: 1575, to: 1575, time: 0.45, gain: 0.09, at: 0.05 }],
  arcane: [{ wave: 'triangle', from: 440, to: 1320, time: 0.22, gain: 0.16 }, { wave: 'sine', from: 660, to: 1760, time: 0.28, gain: 0.1, at: 0.05 }],
  item: [{ wave: 'triangle', from: 520, to: 780, time: 0.12, gain: 0.16 }, { wave: 'triangle', from: 780, to: 1040, time: 0.16, gain: 0.14, at: 0.08 }],
  // ---- What happens in a match ----
  creepDown: [{ noise: 'lowpass', from: 900, to: 120, time: 0.16, gain: 0.3 }, { wave: 'sine', from: 1320, to: 1320, time: 0.06, gain: 0.08, at: 0.06 }, { wave: 'sine', from: 1760, to: 1760, time: 0.12, gain: 0.08, at: 0.11 }],
  bossDown: [{ noise: 'lowpass', from: 700, to: 60, time: 1.1, gain: 0.55 }, { wave: 'sawtooth', from: 150, to: 35, time: 0.9, gain: 0.25 }],
  warn: [{ wave: 'square', from: 330, to: 440, time: 0.16, gain: 0.07 }, { wave: 'square', from: 330, to: 440, time: 0.16, gain: 0.07, at: 0.2 }],
  boom: [{ noise: 'lowpass', from: 900, to: 60, time: 0.5, gain: 0.6 }, { wave: 'sine', from: 110, to: 38, time: 0.45, gain: 0.5 }],
  roundStart: [{ wave: 'sawtooth', from: 196, to: 196, time: 0.22, gain: 0.13 }, { wave: 'sawtooth', from: 294, to: 294, time: 0.5, gain: 0.13, at: 0.2 }],
  bossStart: [{ wave: 'sawtooth', from: 70, to: 48, time: 1.2, gain: 0.35 }, { noise: 'lowpass', from: 200, to: 600, time: 1, gain: 0.35 }],
  duelStart: [{ wave: 'square', from: 392, to: 392, time: 0.12, gain: 0.09 }, { wave: 'square', from: 392, to: 392, time: 0.12, gain: 0.09, at: 0.16 }, { wave: 'square', from: 587, to: 587, time: 0.4, gain: 0.1, at: 0.32 }],
  roundWon: [{ wave: 'triangle', from: 523, to: 523, time: 0.14, gain: 0.18 }, { wave: 'triangle', from: 659, to: 659, time: 0.14, gain: 0.18, at: 0.11 }, { wave: 'triangle', from: 784, to: 784, time: 0.35, gain: 0.18, at: 0.22 }],
  revive: [{ wave: 'sine', from: 330, to: 990, time: 0.6, gain: 0.22 }, { wave: 'triangle', from: 660, to: 1320, time: 0.6, gain: 0.12, at: 0.12 }],
  victory: [{ wave: 'triangle', from: 523, to: 523, time: 0.2, gain: 0.2 }, { wave: 'triangle', from: 659, to: 659, time: 0.2, gain: 0.2, at: 0.18 }, { wave: 'triangle', from: 784, to: 784, time: 0.2, gain: 0.2, at: 0.36 }, { wave: 'triangle', from: 1047, to: 1047, time: 0.8, gain: 0.22, at: 0.54 }],
  defeat: [{ wave: 'triangle', from: 392, to: 392, time: 0.3, gain: 0.2 }, { wave: 'triangle', from: 311, to: 311, time: 0.3, gain: 0.2, at: 0.28 }, { wave: 'triangle', from: 196, to: 170, time: 0.9, gain: 0.24, at: 0.56 }],
  // ---- Buttons ----
  learn: [{ wave: 'sine', from: 660, to: 990, time: 0.14, gain: 0.18 }],
  coins: [{ wave: 'sine', from: 1320, to: 1320, time: 0.06, gain: 0.14 }, { wave: 'sine', from: 1760, to: 1760, time: 0.16, gain: 0.14, at: 0.06 }],
  no: [{ wave: 'square', from: 180, to: 140, time: 0.14, gain: 0.09 }],
  tick: [{ wave: 'square', from: 880, to: 880, time: 0.07, gain: 0.1 }],
  click: [{ wave: 'triangle', from: 900, to: 600, time: 0.04, gain: 0.12 }],
};

// How each hero's spells sound, whoever casts them.
const SPELL_SOUNDS = {
  sven: 'steel', ogre_magi: 'fire', axe: 'steel', sniper: 'shoot', viper: 'poison', luna: 'moon',
  phantom_assassin: 'steel', crystal_maiden: 'ice', zuus: 'bolt', skywrath_mage: 'arcane',
  pudge: 'steel', tidehunter: 'arcane', juggernaut: 'steel', ursa: 'steel', lina: 'fire', lich: 'ice',
  tiny: 'steel', dragon_knight: 'fire', drow_ranger: 'shoot', queenofpain: 'arcane',
  earthshaker: 'steel', bristleback: 'steel', mirana: 'moon', necrolyte: 'poison',
};

function spellSound(key) {
  const hero = Object.keys(SPELL_SOUNDS).find((name) => key.startsWith(`${name}_`));
  return hero ? SPELL_SOUNDS[hero] : 'item';
}

// ---- What should sound ----

// Remembers how things were, to notice what changed.
function createEar() {
  return { game: null, phase: null, gold: 0, points: 0, lives: 0, kit: 0, left: null, over: false };
}

// The cues of a frame: [{ name, gain }]. Your own things sound in full, the others' in the background.
function listenGame(ear, game, events) {
  const cues = [];
  const cue = (name, gain = 1) => cues.push({ name, gain });
  const hero = game.hero;
  const kit = hero.items.length + hero.abilities.length + (hero.neutral ? 1 : 0);
  const points = hero.skillPoints;
  // The last three seconds before the round, one by one.
  const left = game.match && game.phase === 'prep' ? Math.ceil(game.timer) : null;
  if (ear.game === game && left !== null && left !== ear.left && left > 0 && left <= 3) cue('tick');
  const over = game.phase === 'lost' || Boolean(game.run && game.run.won) || Boolean(game.match && game.match.over);
  if (ear.game === game) {
    if (over && !ear.over) {
      const won = game.phase !== 'lost';
      cue(won ? 'victory' : 'defeat');
    } else if (game.phase !== ear.phase) {
      if (game.phase === 'duel') cue('duelStart');
      else if (game.phase === 'fight') cue(isRoshanRound(game.round) ? 'bossStart' : 'roundStart');
      else if (game.phase === 'prep') cue('roundWon');
    } else if (game.phase === 'prep') {
      if (hero.gold < ear.gold || kit > ear.kit) cue('coins');
      else if (points < ear.points) cue('learn');
    } else if (points < ear.points) {
      cue('learn');
    }
    if (hero.aegis < ear.lives && !over && game.phase === 'fight') cue('revive');
  }
  Object.assign(ear, { game, phase: game.phase, gold: hero.gold, points, lives: hero.aegis, kit, left, over });

  for (const event of events) {
    const mine = event.unitId === hero.id;
    if (event.type === 'attack') {
      const unit = findUnit(game.sim, event.unitId);
      if (unit) cue(unitLook(unit).style, mine ? 0.8 : 0.25);
    } else if (event.type === 'cast') {
      cue(spellSound(event.key), mine ? 1 : 0.6);
    } else if (event.type === 'warn' || event.type === 'boom') {
      cue(event.type);
    } else if (event.type === 'crit') {
      cue('crit', 0.8);
    } else if (event.type === 'damage') {
      if (event.amount >= 1) cue(event.targetId === hero.id ? 'hurt' : 'hit', Math.min(1, 0.35 + event.amount / 400));
    } else if (event.type === 'death' && !mine) {
      const alone = isRoshanRound(game.round) && game.phase !== 'duel' && creepsAlive(game) === 0;
      cue(alone ? 'bossDown' : 'creepDown');
    }
  }
  return cues;
}

// ---- Making it sound ----

const SOUND = {
  volumes: [1.5, 0.5, 0], // the button goes round these
  gap: 0.07, // the same sound does not start again before this, or a crowd would be one long roar
  voices: 24, // layers at once
  hiss: 2, // a filtered noise is much quieter than a note of the same gain
};

// Browsers only let a page sound after a click or a key, so the mixer starts empty.
function createMixer(level) {
  return { context: null, out: null, noise: null, level: level || 0, last: new Map(), playing: 0 };
}

function startMixer(mixer) {
  const Context = globalThis.AudioContext;
  if (!Context) return;
  if (!mixer.context) wireMixer(mixer, new Context());
  if (mixer.context.state === 'suspended') mixer.context.resume();
}

function wireMixer(mixer, context) {
  mixer.context = context;
  mixer.out = context.createGain();
  mixer.out.gain.value = SOUND.volumes[mixer.level];
  // Keeps a crowded moment from clipping.
  const limit = context.createDynamicsCompressor();
  mixer.out.connect(limit);
  limit.connect(context.destination);
  mixer.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = mixer.noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
}

function nextVolume(mixer) {
  mixer.level = (mixer.level + 1) % SOUND.volumes.length;
  if (mixer.out) mixer.out.gain.value = SOUND.volumes[mixer.level];
}

function playLayer(mixer, layer, gain, start) {
  const { context } = mixer;
  const end = start + layer.time;
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, layer.gain * gain * (layer.noise ? SOUND.hiss : 1)), start + Math.min(0.012, layer.time / 4));
  envelope.gain.exponentialRampToValueAtTime(0.0001, end);
  envelope.connect(mixer.out);
  let source;
  if (layer.wave) {
    source = context.createOscillator();
    source.type = layer.wave;
    source.frequency.setValueAtTime(layer.from, start);
    source.frequency.exponentialRampToValueAtTime(layer.to, end);
    source.connect(envelope);
  } else {
    source = context.createBufferSource();
    source.buffer = mixer.noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = layer.noise;
    filter.frequency.setValueAtTime(layer.from, start);
    filter.frequency.exponentialRampToValueAtTime(layer.to, end);
    source.connect(filter);
    filter.connect(envelope);
  }
  mixer.playing++;
  source.onended = () => {
    mixer.playing--;
    envelope.disconnect();
  };
  source.start(start);
  source.stop(end + 0.02);
}

function playSound(mixer, name, gain = 1) {
  if (!mixer.context || mixer.context.state !== 'running' || SOUND.volumes[mixer.level] === 0) return;
  const now = mixer.context.currentTime;
  if (now - (mixer.last.has(name) ? mixer.last.get(name) : -1) < SOUND.gap || mixer.playing >= SOUND.voices) return;
  mixer.last.set(name, now);
  // Never twice exactly the same.
  const pitch = 0.94 + Math.random() * 0.12;
  for (const layer of SOUNDS[name]) {
    playLayer(mixer, Object.assign({}, layer, { from: layer.from * pitch, to: layer.to * pitch }), gain, now + (layer.at || 0));
  }
}

function playCues(mixer, cues) {
  // The loudest first, in case there is no room for all.
  for (const { name, gain } of cues.slice().sort((a, b) => b.gain - a.gain)) playSound(mixer, name, gain);
}
