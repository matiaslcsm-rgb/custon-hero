'use strict';

// What everyone's body is doing: watches the simulation and turns it into poses. It only reads the simulation and it
// never draws, so the same poses can move 2D figures today and 3D models later.
//
// A pose lives in the unit's own space, in times its radius: f = forwards, s = to its right, u = up.
//   hr, hl: the hands [f, s, u] · wr, wl: where what they hold points [f, s, u]
//   lean: body tilt forwards · twist: turn of the shoulders · lunge: step forwards · lift: height over the ground

const MOTION = {
  follow: 26, // how fast a body goes after its pose (per second)
  turn: 16,
  strike: 0.15, // seconds a blow stays at its end
  release: 0.28, // and a spell
  hit: 0.22,
  death: 0.9,
  spawn: 0.45,
  stride: 2.1, // world distance of a full step, in radiuses
  blink: 160, // moving more than this in one frame is a jump, not a run
};

const POSE = (hr, hl, wr, wl, extra) => Object.assign({ hr, hl, wr, wl, lean: 0, twist: 0, lunge: 0, lift: 0 }, extra);

// Per way of fighting: waiting, about to hit, hitting.
const ATTACK_POSES = {
  swing: {
    idle: POSE([0.45, 0.8, 1.2], [0.3, -0.75, 1.2], [0.6, 0.35, 0.75], [1, 0, 0]),
    windup: POSE([-0.4, 0.95, 2.65], [0.5, -0.6, 1.7], [-0.6, 0.35, 0.75], [1, 0, 0], { lean: -0.18, twist: 0.6, lunge: -0.15 }),
    strike: POSE([1.2, -0.3, 1.0], [-0.4, -0.8, 1.3], [0.85, -0.5, -0.2], [1, 0, 0], { lean: 0.35, twist: -0.7, lunge: 0.45 }),
  },
  throw: {
    idle: POSE([0.45, 0.8, 1.3], [0.3, -0.7, 1.25], [0.7, 0.3, 0.6], [1, 0, 0]),
    windup: POSE([-0.6, 1.0, 2.4], [0.9, -0.5, 1.8], [-0.7, 0.4, 0.6], [1, 0, 0], { lean: -0.2, twist: 0.7 }),
    strike: POSE([1.35, 0.0, 1.7], [-0.4, -0.8, 1.3], [1, -0.2, 0.1], [1, 0, 0], { lean: 0.3, twist: -0.6, lunge: 0.2 }),
  },
  stab: {
    idle: POSE([0.65, 0.7, 1.35], [0.65, -0.7, 1.35], [0.85, 0.1, 0.45], [0.85, -0.1, 0.45], { lean: 0.12 }),
    windup: POSE([-0.45, 0.8, 1.7], [0.8, -0.5, 1.6], [0.9, 0.3, 0.3], [0.7, 0.5, 0.4], { lean: 0.1, twist: 0.6, lunge: -0.2 }),
    strike: POSE([1.55, 0.05, 1.55], [-0.3, -0.8, 1.4], [1, -0.1, 0], [0.8, 0, 0.5], { lean: 0.38, twist: -0.6, lunge: 0.6 }),
  },
  shoot: {
    idle: POSE([0.45, 0.45, 1.5], [0.95, -0.1, 1.6], [0.95, -0.25, 0.3], [1, 0, 0]),
    windup: POSE([0.45, 0.35, 1.85], [1.1, -0.05, 1.9], [1, -0.05, 0], [1, 0, 0], { lean: 0.08, twist: 0.25 }),
    strike: POSE([0.15, 0.4, 1.95], [0.8, 0.0, 2.1], [0.95, -0.05, 0.35], [1, 0, 0], { lean: -0.2, twist: 0.3, lunge: -0.3 }),
  },
  staff: {
    idle: POSE([0.6, 0.8, 1.35], [0.3, -0.7, 1.25], [0.12, 0.05, 1], [1, 0, 0]),
    windup: POSE([0.0, 0.95, 2.2], [0.6, -0.6, 1.8], [-0.35, 0.1, 0.9], [1, 0, 0], { lean: -0.12, twist: 0.4 }),
    strike: POSE([1.25, 0.2, 1.75], [-0.3, -0.8, 1.4], [0.75, -0.05, 0.6], [1, 0, 0], { lean: 0.22, twist: -0.4, lunge: 0.15 }),
  },
  spark: {
    idle: POSE([0.5, 0.75, 1.4], [0.5, -0.75, 1.4], [1, 0, 0], [1, 0, 0]),
    windup: POSE([-0.2, 0.9, 2.6], [0.8, -0.5, 1.8], [1, 0, 0], [1, 0, 0], { lean: -0.15, twist: 0.5 }),
    strike: POSE([1.45, 0.1, 1.9], [-0.2, -0.8, 1.4], [1, 0, 0], [1, 0, 0], { lean: 0.28, twist: -0.5, lunge: 0.15 }),
  },
  bite: {
    idle: POSE([0.6, 0.6, 1], [0.6, -0.6, 1], [1, 0, 0], [1, 0, 0]),
    windup: POSE([0.3, 0.6, 1.2], [0.3, -0.6, 1.2], [1, 0, 0], [1, 0, 0], { lean: -0.35, lunge: -0.35 }),
    strike: POSE([1, 0.5, 1], [1, -0.5, 1], [1, 0, 0], [1, 0, 0], { lean: 0.4, lunge: 0.75 }),
  },
};

const CAST_POSES = {
  // Around itself, or on itself: both arms to the sky.
  up: POSE([0.25, 0.95, 3.0], [0.25, -0.95, 3.0], [0.1, 0.15, 1], [0.1, -0.15, 1], { lean: -0.16, lift: 0.12 }),
  gather: POSE([-0.2, 0.85, 2.3], [-0.1, -0.85, 2.0], [-0.4, 0.2, 0.9], [0.2, 0, 1], { lean: -0.16, twist: 0.35 }),
  push: POSE([1.4, 0.3, 1.95], [1.35, -0.35, 1.95], [0.9, 0, 0.45], [0.9, 0, 0.45], { lean: 0.3, lunge: 0.25 }),
};

function mix(a, b, t) {
  return a + (b - a) * t;
}

function mixPose(a, b, t) {
  const point = (key) => a[key].map((value, i) => mix(value, b[key][i], t));
  const pose = { hr: point('hr'), hl: point('hl'), wr: point('wr'), wl: point('wl') };
  for (const key of ['lean', 'twist', 'lunge', 'lift']) pose[key] = mix(a[key], b[key], t);
  return pose;
}

// The same blow with the other hand.
function mirrorPose(pose) {
  const flip = ([f, s, u]) => [f, -s, u];
  return Object.assign({}, pose, { hr: flip(pose.hl), hl: flip(pose.hr), wr: flip(pose.wl), wl: flip(pose.wr), twist: -pose.twist });
}

function unitLook(unit) {
  const changed = unit.mods.find((mod) => mod.form);
  if (changed) return DB.looks.forms[changed.form];
  return unit.kind === 'hero' ? DB.looks.heroes[unit.data.name] : DB.looks.creeps[unit.creepKind] || DB.looks.creeps.melee;
}

// The colour of a spell: that of the hero it comes from, whoever casts it.
function magicColor(abilityKey, look) {
  const owner = DB.batch.heroes.find((hero) => hero.abilities.includes(abilityKey));
  return (owner && DB.looks.heroes[owner.key].magic) || (look && look.magic) || '#f2e08a';
}

// One body on stage. It outlives its unit for a moment, to fall.
function createActor(unit, look, time) {
  return {
    unit,
    look,
    x: unit.x,
    y: unit.y,
    radius: unit.radius,
    facing: unit.facing,
    pose: ATTACK_POSES[look.style].idle,
    moving: 0, // 0 still, 1 running
    stride: 0, // angle of the legs
    time: (unit.id * 0.7) % 5, // so they do not all breathe at once
    born: time,
    swing: Infinity, // seconds since the last blow, spell, wound
    swings: 0,
    release: Infinity,
    castUp: false,
    hit: 0,
    hop: 0, // seconds a forced jump lasts in all
    dead: null, // seconds since it fell
  };
}

// 0 to 1 while the arm goes back before a blow.
function windupShare(unit) {
  return unit.windup === null ? 0 : Math.max(0, Math.min(1, 1 - unit.windup / Math.max(0.01, unit.stats.attackPoint)));
}

function targetPose(actor) {
  const { unit } = actor;
  const poses = ATTACK_POSES[actor.look.style];
  const other = actor.look.weapon === 'daggers' && actor.swings % 2 === 1;
  const hand = (pose) => (other ? mirrorPose(pose) : pose);
  if (unit.flags.stunned) {
    const sway = Math.sin(actor.time * 5) * 0.16;
    return POSE([0.25, 0.8, 0.85], [0.25, -0.8, 0.85], [0.5, 0.3, -0.8], [0.5, -0.3, -0.8], { lean: 0.2 + sway, twist: sway * 2 });
  }
  if (unit.channel) return Object.assign({}, CAST_POSES.up, { lift: 0.35 + Math.sin(actor.time * 4) * 0.1 });
  if (actor.release < MOTION.release) return actor.castUp ? CAST_POSES.up : CAST_POSES.push;
  if (unit.castTime !== null) return CAST_POSES.gather;
  if (actor.swing < MOTION.strike) {
    // The blow already counted, so the hand that hit is the one before.
    return actor.look.weapon === 'daggers' && !other ? mirrorPose(poses.strike) : poses.strike;
  }
  if (unit.windup !== null) return mixPose(hand(poses.idle), hand(poses.windup), Math.min(1, windupShare(unit) * 1.6));
  // Waiting: it breathes, and the arms swing with the legs while it walks.
  const breath = Math.sin(actor.time * 2.2) * 0.05;
  const arm = Math.sin(actor.stride) * 0.4 * actor.moving;
  const idle = poses.idle;
  return Object.assign({}, idle, {
    hr: [idle.hr[0] - arm, idle.hr[1], idle.hr[2] + breath],
    hl: [idle.hl[0] + arm, idle.hl[1], idle.hl[2] + breath],
    lean: idle.lean + 0.14 * actor.moving,
    twist: Math.sin(actor.stride) * 0.15 * actor.moving,
  });
}

function turnTowards(from, to, share) {
  const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + diff * share;
}

function stepActor(actor, dt) {
  const { unit } = actor;
  actor.time += dt;
  actor.swing += dt;
  actor.release += dt;
  actor.hit = Math.max(0, actor.hit - dt / MOTION.hit);
  if (actor.dead !== null) {
    actor.dead += dt;
    return;
  }
  const moved = Math.hypot(unit.x - actor.x, unit.y - actor.y);
  actor.jumped = moved > MOTION.blink && !unit.knock ? { x: actor.x, y: actor.y } : null;
  actor.x = unit.x;
  actor.y = unit.y;
  const share = (rate) => 1 - Math.exp(-rate * dt);
  if (dt > 0) {
    const running = !unit.knock && !actor.jumped && !unit.flags.stunned && unit.windup === null
      ? Math.min(1, moved / dt / Math.max(1, unit.stats.moveSpeed * 0.7)) : 0;
    actor.moving = mix(actor.moving, running, share(14));
    if (running > 0.15) actor.stride += (moved / (actor.radius * MOTION.stride)) * Math.PI * 2;
  }
  actor.facing = turnTowards(actor.facing, unit.facing, share(MOTION.turn));
  actor.pose = mixPose(actor.pose, targetPose(actor), share(MOTION.follow));
  // A forced move goes through the air.
  if (unit.knock) {
    actor.hop = Math.max(actor.hop, unit.knock.timeLeft);
    actor.air = Math.sin(Math.PI * Math.min(1, unit.knock.timeLeft / actor.hop)) * Math.min(1.6, actor.hop * 4);
  } else {
    actor.hop = 0;
    actor.air = 0;
  }
}
