'use strict';

// Everything alive on screen that is not a rule: the bodies (js/motion.js), sparks, dust, slashes, light and shake.
// It reads the simulation and its events and never changes them, and it does not draw. Its own dice are Math.random,
// so what is on screen can never change how a match plays out.

// The camera shows the whole arena: nothing covers it, so it only slides a little when the hero is against an edge.
// More at the top: the creeps come in there, and a boss is tall.
// In world units: how close to each edge of the screen the hero may get, and how fast the camera follows.
const CAMERA = { left: 60, right: 60, top: 270, bottom: 60, follow: 5 };
const MAX_SPARKS = 420;
const GRAVITY = 900;
const DAMAGE_COLORS = { physical: '#fff1cf', magical: '#b7a2ff', pure: '#ffffff' };

function createStage() {
  return { sim: null, actors: new Map(), sparks: [], slashes: [], shake: 0, time: 0, camera: { x: 0, y: 0 } };
}

const rand = (from, to) => from + Math.random() * (to - from);

// Sparks fly in the world: x, y on the ground and z up.
function addSpark(stage, spec) {
  if (stage.sparks.length >= MAX_SPARKS) stage.sparks.shift();
  stage.sparks.push(Object.assign({ vx: 0, vy: 0, vz: 0, z: 0, age: 0, life: 0.5, size: 5, gravity: 0, shape: 'dot', color: '#ffffff' }, spec));
}

function burst(stage, count, at, spec, speed) {
  for (let i = 0; i < count; i++) {
    const angle = rand(0, Math.PI * 2);
    const push = rand(0.35, 1) * speed;
    addSpark(stage, Object.assign({
      x: at.x, y: at.y, z: at.z || 0, vx: Math.cos(angle) * push, vy: Math.sin(angle) * push, vz: rand(0.2, 1) * speed,
      life: rand(0.25, 0.6), size: rand(3, 8),
    }, spec));
  }
}

function dust(stage, at, count, speed) {
  burst(stage, count, at, { shape: 'puff', color: '#b9a98a', life: rand(0.35, 0.7), size: rand(8, 16), vz: rand(10, 60) }, speed);
}

function actorById(stage, id) {
  for (const actor of stage.actors.values()) if (actor.unit.id === id) return actor;
  return null;
}

function shakeStage(stage, amount) {
  stage.shake = Math.min(1, Math.max(stage.shake, amount));
}

const STAGE_EVENTS = {
  attack(stage, event) {
    const actor = actorById(stage, event.unitId);
    if (!actor) return;
    actor.swing = 0;
    actor.swings++;
    const { unit, look } = actor;
    const tip = { x: unit.x + Math.cos(unit.facing) * unit.radius * 2.4, y: unit.y + Math.sin(unit.facing) * unit.radius * 2.4, z: unit.radius * 1.9 };
    if (look.style === 'shoot') burst(stage, 6, tip, { color: '#ffd76a' }, 160);
    if (unit.stats.projectileSpeed > 0 || look.style === 'bite') return;
    stage.slashes.push({ unit, facing: unit.facing, side: actor.swings % 2 ? 1 : -1, stab: look.style === 'stab', color: look.metal || look.accent, age: 0 });
  },
  damage(stage, event) {
    const actor = actorById(stage, event.targetId);
    if (!actor || event.amount < 0.5) return;
    // Burns and poisons barely show; a big blow makes the whole body flash.
    const share = event.amount / Math.max(1, actor.unit.stats.maxHp);
    actor.hit = Math.max(actor.hit, Math.min(1, 0.3 + share * 6));
    const count = share < 0.01 ? 1 : event.damageType === 'physical' ? 4 : 6;
    burst(stage, count, { x: event.x, y: event.y, z: actor.radius * 1.8 }, { color: DAMAGE_COLORS[event.damageType] || '#ffffff', gravity: GRAVITY * 0.5 }, 200);
  },
  crit(stage, event) {
    burst(stage, 12, { x: event.x, y: event.y, z: 50 }, { color: '#ff6a4a', shape: 'shard', gravity: GRAVITY * 0.6, size: rand(6, 11) }, 330);
    shakeStage(stage, 0.35);
  },
  cast(stage, event) {
    const actor = actorById(stage, event.unitId);
    if (!actor) return;
    const { unit } = actor;
    const ability = unit.abilities.find((entry) => entry.key === event.key);
    actor.release = 0;
    actor.castUp = !ability || ability.def.cast === 'none' || ability.def.cast === 'ally';
    const color = magicColor(event.key, actor.look);
    stage.slashes.push({ unit, glyph: true, color, age: 0 });
    if (actor.castUp) burst(stage, 16, { x: unit.x, y: unit.y, z: 10 }, { color, shape: 'star', vz: rand(160, 320), life: rand(0.4, 0.9) }, 110);
    else burst(stage, 10, { x: unit.x + Math.cos(unit.facing) * 45, y: unit.y + Math.sin(unit.facing) * 45, z: 55 }, { color, shape: 'star' }, 170);
  },
  death(stage, event) {
    const actor = actorById(stage, event.unitId);
    if (!actor) return;
    actor.dead = 0;
    dust(stage, { x: event.x, y: event.y }, 7, 130);
    if (actor.unit.bounty) burst(stage, 3, { x: event.x, y: event.y, z: 30 }, { color: '#ffcf4a', shape: 'coin', gravity: GRAVITY, vz: rand(260, 380), life: 0.7, size: 7 }, 90);
    if (actor.unit.kind === 'hero' || actor.radius > 45) shakeStage(stage, 1);
  },
  boom(stage, event) {
    dust(stage, event, 14, 260);
    burst(stage, 10, { x: event.x, y: event.y, z: 10 }, { color: '#ffb07a', shape: 'shard', gravity: GRAVITY, vz: rand(200, 420), size: 9 }, 320);
    shakeStage(stage, 0.6);
  },
  fx(stage, event) {
    if (event.kind === 'ring') {
      burst(stage, Math.min(14, 5 + event.radius / 25), { x: event.x, y: event.y, z: 8 }, { color: event.color, gravity: GRAVITY * 0.4 }, 120 + event.radius * 0.8);
      if (event.radius >= 250) shakeStage(stage, 0.3);
    } else {
      burst(stage, 7, { x: event.x2, y: event.y2, z: 25 }, { color: event.color }, 190);
    }
  },
};

// Where the camera wants to be: how far the world moves on screen, in world units. Zero in the middle.
function cameraGoal(point) {
  const slide = (at, near, far) => (at < near ? near - at : at > far ? far - at : 0);
  return {
    x: slide(point.x, CAMERA.left, ARENA.width - CAMERA.right),
    y: slide(point.y, CAMERA.top, ARENA.height - CAMERA.bottom),
  };
}

function followWithCamera(stage, point, share) {
  const goal = cameraGoal(point);
  stage.camera = { x: mix(stage.camera.x, goal.x, share), y: mix(stage.camera.y, goal.y, share) };
}

// Before main.js empties the list.
function feedStage(stage, events) {
  for (const event of events) if (STAGE_EVENTS[event.type]) STAGE_EVENTS[event.type](stage, event);
}

// What rises from an area on the ground, by its colour.
const ZONE_SPARKS = {
  [FX.fire]: { shape: 'flame', vz: 150, life: 0.6, size: 14 },
  [FX.poison]: { shape: 'bubble', vz: 60, life: 0.9, size: 8 },
  [FX.ice]: { shape: 'flake', z: 260, vz: -420, life: 0.6, size: 8 },
  [FX.arcane]: { shape: 'star', vz: 330, life: 0.7, size: 9 },
};

function zoneSparks(stage, zone, dt) {
  const spec = ZONE_SPARKS[zone.color];
  if (!spec) return;
  const perSecond = Math.min(45, 10 + zone.radius / 10);
  if (Math.random() > perSecond * dt) return;
  const angle = rand(0, Math.PI * 2);
  const far = Math.sqrt(Math.random()) * zone.radius;
  addSpark(stage, Object.assign({ x: zone.x + Math.cos(angle) * far, y: zone.y + Math.sin(angle) * far, color: zone.color }, spec));
}

function stepSparks(stage, dt) {
  for (const spark of stage.sparks) {
    spark.age += dt;
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.z += spark.vz * dt;
    spark.vz -= spark.gravity * dt;
    if (spark.z < 0) {
      spark.z = 0;
      spark.vz *= -0.4;
      spark.vx *= 0.6;
      spark.vy *= 0.6;
    }
  }
  stage.sparks = stage.sparks.filter((spark) => spark.age < spark.life);
}

const isAngry = (unit) => Boolean(findMod(unit, 'enrage') || (findMod(unit, 'rage') || {}).level > 2);

// One frame. dt is in game seconds, so at ×2 everybody moves twice as fast too.
// hero: who the camera follows, if anybody.
function stepStage(stage, sim, dt, hero) {
  // Going to a duel, or back home, is another place: nobody walks there.
  const moved = stage.sim !== sim;
  if (moved) Object.assign(stage, { sim, actors: new Map(), sparks: [], slashes: [] });
  stage.time += dt;
  if (hero) followWithCamera(stage, hero, moved ? 1 : 1 - Math.exp(-CAMERA.follow * dt));
  stage.shake = Math.max(0, stage.shake - dt * 3);

  for (const unit of sim.units) {
    let actor = stage.actors.get(unit);
    if (!actor) {
      actor = createActor(unit, unitLook(unit), stage.time);
      stage.actors.set(unit, actor);
      if (unit.kind === 'creep') dust(stage, unit, 3, 60);
    }
    // An extra life: back on its feet.
    if (actor.dead !== null && !unit.dead) {
      actor.dead = null;
      actor.release = 0;
      actor.castUp = true;
      stage.slashes.push({ unit, glyph: true, color: '#ffe9a8', age: 0 });
      burst(stage, 26, { x: unit.x, y: unit.y, z: 10 }, { color: '#ffe9a8', shape: 'star', vz: rand(200, 420), life: 0.9 }, 170);
    }
  }
  const here = new Set(sim.units);
  for (const [unit, actor] of stage.actors) {
    if (actor.dead === null && (unit.dead || !here.has(unit))) actor.dead = 0;
    const step = Math.floor(actor.stride / Math.PI);
    stepActor(actor, dt);
    if (actor.jumped) {
      for (const place of [actor.jumped, unit]) burst(stage, 10, { x: place.x, y: place.y, z: 30 }, { color: actor.look.magic || '#ffffff', shape: 'star' }, 160);
    }
    if (actor.moving > 0.6 && Math.floor(actor.stride / Math.PI) !== step && !actor.look.fly && (unit.kind === 'hero' || actor.radius > 30)) {
      addSpark(stage, { x: unit.x, y: unit.y, z: 4, shape: 'puff', color: '#b9a98a', vz: 25, life: 0.45, size: actor.radius * 0.35 });
    }
    // A dead hero stays on the ground; a creep leaves.
    if (actor.dead !== null && actor.dead > MOTION.death && unit.kind !== 'hero') stage.actors.delete(unit);
  }
  for (const zone of sim.zones) if (zone.color) zoneSparks(stage, zone, dt);
  for (const slash of stage.slashes) slash.age += dt;
  stage.slashes = stage.slashes.filter((slash) => slash.age < (slash.glyph ? 0.6 : 0.2));
  stepSparks(stage, dt);
}
