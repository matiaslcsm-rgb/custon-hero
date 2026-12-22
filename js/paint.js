'use strict';

// Draws the stage in 2D: ground, bodies and effects. The style: ink-outlined toy figures with flat two-tone light, on a
// dusky field. This is the only file a 3D version has to replace: poses, parts and effects come in 3D already.
//
// The ground is seen from straight above, so a click lands where it looks; what stands on it leans up the screen.

const TILT = 0.82; // screen height of one unit of real height
const FIGURE_SIZE = 1.12;
const INK = '#17121d';
const BORDER = 230; // pixels of forest painted around the arena, for when the camera slides
const LIGHT = { x: -0.24, y: -0.3 }; // where the light comes from, in ball sizes

// ---- Colours ----

const shadeCache = new Map();

// amount from -1 (black) to 1 (white).
function shade(hex, amount) {
  const key = `${hex}${amount}`;
  if (!shadeCache.has(key)) {
    const n = parseInt(hex.slice(1), 16);
    const goal = amount > 0 ? 255 : 0;
    const part = (value) => Math.round(value + (goal - value) * Math.abs(amount));
    shadeCache.set(key, `rgb(${part(n >> 16)}, ${part((n >> 8) & 255)}, ${part(n & 255)})`);
  }
  return shadeCache.get(key);
}

// ---- Bodies ----

// How far up the screen a body reaches from its feet; the ones on all fours are lower.
function figureHeight(look, radius) {
  const tall = look.shape === 'biped' ? 3.35 : look.shape === 'centaur' ? 4 : 2.4;
  return radius * FIGURE_SIZE * TILT * (tall + (look.fly || 0));
}

// Which unit is at a point of the ground plane: anywhere on the body counts, not only the feet. The nearest one in front.
function unitUnder(units, point, slack) {
  const under = units.filter((unit) => {
    const up = unit.y - point.y;
    const reach = unit.radius + slack;
    return distance(unit, point) <= reach
      || (Math.abs(unit.x - point.x) <= reach && up >= 0 && up <= figureHeight(unitLook(unit), unit.radius));
  });
  return under.sort((a, b) => b.y - a.y)[0] || null;
}

// Turns parts from the unit's space into the screen. `size`: pixels per radius.
function projectParts(parts, x, y, facing, size) {
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  const spot = ([f, s, u]) => {
    const wy = f * sin + s * cos;
    return { x: x + (f * cos - s * sin) * size, y: y + (wy - u * TILT) * size, depth: wy + u * 0.55 };
  };
  const shapes = parts.map((part) => {
    const shape = { part, size };
    if (part.p) shape.p = spot(part.p);
    if (part.a) {
      shape.a = spot(part.a);
      shape.b = spot(part.b);
    }
    if (part.points) shape.points = part.points.map(spot);
    if (part.dir) {
      const tip = spot(part.p.map((value, i) => value + part.dir[i]));
      shape.angle = Math.atan2(tip.y - shape.p.y, tip.x - shape.p.x);
    }
    const depths = shape.points || (shape.a ? [shape.a, shape.b] : [shape.p]);
    shape.depth = depths.reduce((sum, point) => sum + point.depth, 0) / depths.length + (part.kind === 'ball' ? part.r * 0.3 : 0);
    // Eyes only show on the side we see.
    if (part.eye) shape.depth += 0.25;
    return shape;
  });
  return shapes.sort((a, b) => a.depth - b.depth);
}

function tracePart(ctx, shape) {
  const { part, size } = shape;
  ctx.beginPath();
  if (part.kind === 'ball') {
    ctx.arc(shape.p.x, shape.p.y, part.r * size, 0, Math.PI * 2);
  } else if (part.kind === 'disc') {
    ctx.ellipse(shape.p.x, shape.p.y, part.r * size, part.r * size * 0.45, 0, 0, Math.PI * 2);
  } else if (part.kind === 'sheet') {
    shape.points.forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
    ctx.closePath();
  } else if (part.kind === 'blade') {
    // Wide at the bottom, a point at the end.
    const dx = shape.b.x - shape.a.x;
    const dy = shape.b.y - shape.a.y;
    const long = Math.max(1, Math.hypot(dx, dy));
    const nx = (-dy / long) * part.w * size * 0.5;
    const ny = (dx / long) * part.w * size * 0.5;
    ctx.moveTo(shape.a.x + nx, shape.a.y + ny);
    ctx.lineTo(shape.a.x + dx * 0.72 + nx, shape.a.y + dy * 0.72 + ny);
    ctx.lineTo(shape.b.x, shape.b.y);
    ctx.lineTo(shape.a.x + dx * 0.72 - nx, shape.a.y + dy * 0.72 - ny);
    ctx.lineTo(shape.a.x - nx, shape.a.y - ny);
    ctx.closePath();
  } else {
    const r = part.r * size;
    const { angle } = shape;
    const { x, y } = shape.p;
    if (part.kind === 'crescent') {
      ctx.arc(x, y, r, angle - 1.9, angle + 1.9);
      ctx.arc(x - Math.cos(angle) * r * 0.45, y - Math.sin(angle) * r * 0.45, r * 0.85, angle + 1.45, angle - 1.45, true);
    } else {
      // Two edges, one to each side of the handle.
      ctx.arc(x, y, r, angle + 0.75, angle + 2.4);
      ctx.lineTo(x, y);
      ctx.arc(x, y, r, angle - 2.4, angle - 0.75);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
}

function strokeLimb(ctx, shape, width, color, dx, dy) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(0.5, width);
  ctx.beginPath();
  ctx.moveTo(shape.a.x + dx, shape.a.y + dy);
  ctx.lineTo(shape.b.x + dx, shape.b.y + dy);
  ctx.stroke();
}

function fillPart(ctx, shape, flash) {
  const { part, size } = shape;
  const tone = (amount) => shade(part.color, flash ? Math.max(amount, flash) : amount);
  if (part.kind === 'limb') {
    const width = part.w * size;
    strokeLimb(ctx, shape, width, tone(-0.32), 0, 0);
    strokeLimb(ctx, shape, width * 0.62, tone(0), width * LIGHT.x * 0.6, width * LIGHT.y * 0.6);
    return;
  }
  tracePart(ctx, shape);
  if (part.kind === 'ball' && !part.eye) {
    ctx.fillStyle = tone(part.glow ? 0 : -0.3);
    ctx.fill();
    const r = part.r * size;
    ctx.beginPath();
    ctx.arc(shape.p.x + r * LIGHT.x, shape.p.y + r * LIGHT.y, r * 0.68, 0, Math.PI * 2);
    ctx.fillStyle = tone(part.glow ? 0.65 : 0.04);
    ctx.fill();
    return;
  }
  ctx.fillStyle = tone(part.kind === 'sheet' ? -0.08 : 0.05);
  ctx.fill();
  ctx.strokeStyle = part.trim ? tone(0) && shade(part.trim, 0) : tone(-0.35);
  ctx.lineWidth = Math.max(1, size * 0.07);
  if (part.kind !== 'ball') ctx.stroke();
}

// flash: 0 to 1, how white the body goes when it is hurt.
function drawParts(ctx, shapes, size, flash) {
  const ink = Math.max(2.4, size * 0.2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // The outline first, all of it, so the ink goes around the whole body and not around each piece.
  for (const shape of shapes) {
    if (shape.part.kind === 'limb') {
      strokeLimb(ctx, shape, shape.part.w * size + ink, INK, 0, 0);
    } else if (!shape.part.eye) {
      tracePart(ctx, shape);
      ctx.strokeStyle = INK;
      ctx.lineWidth = ink;
      ctx.stroke();
    }
  }
  // Four steps are enough, and keep the colours few.
  const step = Math.round((flash || 0) * 4) / 4 * 0.75;
  for (const shape of shapes) fillPart(ctx, shape, step);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}

function drawShadow(ctx, x, y, radius, alpha) {
  ctx.fillStyle = `rgba(8, 8, 18, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x + radius * 0.2, y + radius * 0.12, radius * 1.15, radius * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
}

function bodySize(actor, stage, scale) {
  const grow = Math.min(1, 0.3 + 0.7 * (stage.time - actor.born) / MOTION.spawn);
  // Once down, it shrinks into its dust. Heroes stay.
  const leave = actor.dead !== null && actor.unit.kind !== 'hero' ? Math.max(0, 1 - Math.max(0, actor.dead - 0.5) / (MOTION.death - 0.5)) : 1;
  return actor.radius * scale * FIGURE_SIZE * grow * leave;
}

function drawBody(ctx, stage, actor, scale, mine) {
  const { unit } = actor;
  const x = actor.x * scale;
  const y = actor.y * scale;
  const size = bodySize(actor, stage, scale);
  if (size < 1) return;
  const air = (actor.air || 0) + (actor.look.fly || 0);
  drawShadow(ctx, x, y, size * (1 - Math.min(0.4, air * 0.2)), 0.42);
  if (unit.kind === 'hero' && actor.dead === null) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = mine ? 'rgba(126, 219, 138, 0.85)' : 'rgba(230, 90, 70, 0.85)';
    ctx.beginPath();
    ctx.ellipse(x, y, size * 1.25, size * 0.95, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const fall = actor.dead === null ? 0 : Math.min(1, (actor.dead / 0.35) ** 2);
  const state = { stride: actor.stride, moving: actor.moving, time: actor.time, air: actor.air, angry: isAngry(unit) };
  const parts = figureParts(actor.look, actor.pose, state, fall);
  drawParts(ctx, projectParts(parts, x, y, actor.facing, size), size, actor.hit);
  if (actor.dead === null) drawAuras(ctx, actor, x, y, size);
}

// What it is under, drawn on the body itself.
function drawAuras(ctx, actor, x, y, size) {
  const { flags } = actor.unit;
  if (flags.stunned) {
    for (let i = 0; i < 3; i++) {
      const angle = actor.time * 5 + (i * Math.PI * 2) / 3;
      drawStar(ctx, x + Math.cos(angle) * size * 0.9, y - size * 3.3 * TILT + Math.sin(angle) * size * 0.3, size * 0.28, '#ffe37a');
    }
  }
  if (flags.rooted) {
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3 + 0.3;
      const bx = x + Math.cos(angle) * size;
      const by = y + Math.sin(angle) * size * 0.7;
      ctx.fillStyle = i % 2 ? 'rgba(200, 240, 255, 0.8)' : 'rgba(143, 211, 244, 0.8)';
      ctx.beginPath();
      ctx.moveTo(bx - size * 0.25, by);
      ctx.lineTo(bx + Math.cos(angle) * size * 0.2, by - size * 1.2);
      ctx.lineTo(bx + size * 0.25, by);
      ctx.fill();
    }
  }
  if (actor.unit.kind === 'hero' && (flags.immune || findMod(actor.unit, 'aegis'))) {
    ctx.strokeStyle = `rgba(255, 226, 130, ${0.55 + Math.sin(actor.time * 8) * 0.2})`;
    ctx.fillStyle = 'rgba(255, 226, 130, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y - size * 1.4, size * 1.5, size * 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

// A figure on its own, for the menus. Any look, no unit.
function drawFigure(ctx, look, x, y, size, facing, time, moving) {
  const actor = { look, unit: { flags: {}, windup: null, castTime: null, channel: null }, time, stride: time * 7, moving: moving || 0, swing: Infinity, swings: 0, release: Infinity };
  drawShadow(ctx, x, y, size, 0.4);
  drawParts(ctx, projectParts(figureParts(look, targetPose(actor), actor, 0), x, y, facing, size), size, 0);
}

// ---- Effects ----

function drawStar(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const far = i % 2 ? r * 0.38 : r;
    ctx.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
  }
  ctx.fill();
}

function drawSparks(ctx, stage, scale) {
  for (const spark of stage.sparks) {
    const t = spark.age / spark.life;
    const x = spark.x * scale;
    const y = (spark.y - spark.z * TILT) * scale;
    const r = Math.max(0.5, spark.size * scale * (spark.shape === 'puff' ? 0.6 + t : 1 - t * 0.7));
    ctx.globalAlpha = spark.shape === 'puff' ? 0.45 * (1 - t) : Math.min(1, 2 * (1 - t));
    if (spark.shape === 'star' || spark.shape === 'flake') {
      drawStar(ctx, x, y, r * 1.3, spark.color);
    } else if (spark.shape === 'shard') {
      const angle = Math.atan2(spark.vy - spark.vz * TILT, spark.vx);
      ctx.strokeStyle = spark.color;
      ctx.lineWidth = r * 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(angle) * r * 2.6, y - Math.sin(angle) * r * 2.6);
      ctx.stroke();
    } else if (spark.shape === 'bubble') {
      ctx.strokeStyle = spark.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (spark.shape === 'flame') {
      ctx.fillStyle = t < 0.35 ? '#ffe08a' : spark.color;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.7, y);
      ctx.quadraticCurveTo(x - r * 0.3, y - r, x, y - r * 2.2);
      ctx.quadraticCurveTo(x + r * 0.3, y - r, x + r * 0.7, y);
      ctx.fill();
    } else {
      ctx.fillStyle = spark.color;
      ctx.beginPath();
      if (spark.shape === 'coin') ctx.ellipse(x, y, r * Math.abs(Math.cos(spark.age * 14)) + 1, r, 0, 0, Math.PI * 2);
      else ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// The sweep a weapon leaves behind, and the ring under whoever casts.
function drawSlashes(ctx, stage, scale, ground) {
  for (const slash of stage.slashes) {
    if (Boolean(slash.glyph) !== ground) continue;
    const { unit } = slash;
    const x = unit.x * scale;
    const y = unit.y * scale;
    const r = unit.radius * scale;
    if (slash.glyph) {
      const t = slash.age / 0.6;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = slash.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r * (1.3 + t * 1.4), 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i <= 3; i++) {
        const angle = t * 3 + (i * Math.PI * 2) / 3;
        ctx.lineTo(x + Math.cos(angle) * r * (1.3 + t * 1.4), y + Math.sin(angle) * r * (1.3 + t * 1.4));
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      continue;
    }
    const t = slash.age / 0.2;
    const high = y - r * 1.5 * TILT;
    ctx.fillStyle = slash.color;
    ctx.globalAlpha = 0.75 * (1 - t);
    ctx.beginPath();
    if (slash.stab) {
      const cos = Math.cos(slash.facing);
      const sin = Math.sin(slash.facing);
      ctx.moveTo(x + cos * r - sin * r * 0.25, high + sin * r + cos * r * 0.25);
      ctx.lineTo(x + cos * r * (3 + t), high + sin * r * (3 + t));
      ctx.lineTo(x + cos * r + sin * r * 0.25, high + sin * r - cos * r * 0.25);
    } else {
      const reach = r * 2.7;
      const from = slash.facing - 1.15 * slash.side;
      const to = slash.facing + (0.2 + t) * slash.side;
      ctx.arc(x, high, reach, from, to, slash.side < 0);
      ctx.arc(x + Math.cos(slash.facing) * r * 0.45, high + Math.sin(slash.facing) * r * 0.45, reach * 0.72, to, from, slash.side > 0);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawProjectile(ctx, stage, projectile, scale) {
  const shooter = projectile.fromId ? actorById(stage, projectile.fromId) : null;
  const look = shooter ? shooter.look : null;
  const target = projectile.targetId ? findUnit(stage.sim, projectile.targetId) : null;
  const goal = target || { x: projectile.toX || projectile.x + 1, y: projectile.toY || projectile.y };
  const angle = Math.atan2(goal.y - projectile.y, goal.x - projectile.x);
  const x = projectile.x * scale;
  const y = (projectile.y - 42 * TILT) * scale;
  drawShadow(ctx, x, projectile.y * scale, 5, 0.3);
  ctx.save();
  ctx.translate(x, y);
  if (projectile.spell || !look || look.style === 'staff' || look.style === 'spark' || look.style === 'bite') {
    const color = projectile.spell ? magicColor(projectile.spell, look) : (look && look.magic) || '#f2e08a';
    const r = projectile.spell ? 9 : 5.5;
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.2);
    ctx.lineTo(-r * 5, 0);
    ctx.lineTo(0, r * 1.2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-r * 0.2, -r * 0.25, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (look.style === 'throw') {
    ctx.rotate(stage.time * 22);
    const size = shooter.radius * scale;
    const kind = look.weapon === 'glaive' ? 'crescent' : 'axe';
    drawParts(ctx, [{ part: { kind, r: 0.6, color: look.metal }, size, p: { x: 0, y: 0 }, angle: 0 }], size, 0);
  } else {
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(255, 226, 140, 0.45)';
    ctx.fillRect(-30, -1.5, 30, 3);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(-7, -2.5, 11, 5);
  }
  ctx.restore();
}

// A crooked line, new every few moments, like a bolt.
function drawBolt(ctx, x1, y1, x2, y2, color, alpha, seed) {
  const long = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(2, Math.round(long / 26));
  const rng = makeRng(seed);
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const off = i === 0 || i === steps ? 0 : (rng() - 0.5) * 24;
    points.push([x1 + (x2 - x1) * t - ((y2 - y1) / Math.max(1, long)) * off, y1 + (y2 - y1) * t + ((x2 - x1) / Math.max(1, long)) * off]);
  }
  ctx.lineJoin = 'round';
  for (const [width, paint, fade] of [[9, color, 0.3], [4, color, 0.9], [1.6, '#ffffff', 1]]) {
    ctx.globalAlpha = alpha * fade;
    ctx.strokeStyle = paint;
    ctx.lineWidth = width;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.lineJoin = 'miter';
}

// ---- The ground ----

const grounds = {};

// Where each stage is fought, in order, and past the last one they come round again. 'ring' is where duels are.
// soil: [base, dark, light, worn path]. grass: [light, dark], null for bare ground. stone: [base, light].
// trees: three tones; bare: burnt trunks without leaves; rocks: no trees at all. pools: water, or ash (never red: that is the colour of what hurts).
const GROUNDS = {
  field: { name: 'El Potrero', seed: 41, soil: ['#33513f', '#2b4637', '#3d5e47', '#6a6047'], grass: ['#527a57', '#274033'], stone: ['#7d8078', '#a3a69b'], flowers: ['#f0c95a', '#e58aa8'], trees: ['#264a3c', '#2f5a45', '#213f3b'] },
  autumn: { name: 'El Monte', seed: 52, soil: ['#5a4a34', '#4b3d2e', '#69573a', '#7d6748'], grass: ['#9a7a3e', '#40352a'], stone: ['#857b6c', '#aba08c'], flowers: ['#d9743a', '#e0b04a'], trees: ['#8a4a2a', '#a8662c', '#6e3b2a'] },
  marsh: { name: 'El Bañado', seed: 63, soil: ['#2c4a4c', '#243d42', '#35585a', '#4d5a50'], grass: ['#5f9080', '#1f3638'], stone: ['#66787a', '#8fa3a3'], flowers: ['#b9a3e8', '#dfe8f0'], trees: ['#1f4448', '#2a5553', '#1b383f'], pools: ['#1f4f66', '#3f86a0'] },
  sierra: { name: 'La Sierra', seed: 74, soil: ['#54535f', '#474652', '#62616d', '#766c66'], grass: ['#7a7f6a', '#3c3b47'], stone: ['#8b8a94', '#b6b5bd'], flowers: ['#e8e4f0', '#c9b0e0'], trees: ['#5d5b68', '#6d6b78', '#4f4d5b'], rocks: true },
  burnt: { name: 'El Quemado', seed: 85, soil: ['#43333a', '#372a31', '#503c40', '#5e4640'], grass: ['#6b4a44', '#2b2027'], stone: ['#6a5c60', '#8d7c7c'], flowers: ['#ff8a3a', '#ffc04a'], trees: ['#3a2c33', '#46353a', '#30242b'], bare: true, pools: ['#1f161c', '#6a5a60'] },
  ring: { seed: 77, soil: ['#4a3b46', '#3f323d', '#554552', '#6b5650'], grass: null, stone: ['#7d8078', '#a3a69b'], flowers: null, trees: ['#4c4152', '#5a4d60', '#40364a'], rocks: true },
};
const STAGE_GROUNDS = ['field', 'autumn', 'marsh', 'sierra', 'burnt'];

// The ground of the round being fought or coming next.
function groundOf(game) {
  const round = Math.max(1, game.phase === 'prep' ? game.round + 1 : game.round);
  return STAGE_GROUNDS[(Math.ceil(round / ROSHAN_EVERY) - 1) % STAGE_GROUNDS.length];
}

// The edge of the arena: trees in the field, rocks around the duels. Back to front, so the near ones cover the far ones.
function drawForest(ctx, rng, width, height, ground) {
  const spots = [];
  for (let x = -BORDER; x < width + BORDER; x += 34) {
    for (let y = -BORDER; y < height + BORDER; y += 34) {
      const spot = { x: x + rng() * 26, y: y + rng() * 26, r: 20 + rng() * 14, tone: rng() };
      const inside = spot.x > -spot.r - 8 && spot.x < width + spot.r + 8 && spot.y > -spot.r - 2 && spot.y < height + spot.r * 2.4;
      if (!inside) spots.push(spot);
    }
  }
  for (const { x, y, r, tone } of spots.sort((a, b) => a.y - b.y)) {
    const color = ground.trees[Math.floor(tone * 3)];
    if (ground.bare) {
      drawBurntTree(ctx, x, y, r, tone, color);
      continue;
    }
    const puffs = [[0, -r * 1.1, r], [-r * 0.62, -r * 0.5, r * 0.72], [r * 0.62, -r * 0.5, r * 0.72]];
    const round = (dx, dy, size, paint) => {
      ctx.fillStyle = paint;
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, size, 0, Math.PI * 2);
      ctx.fill();
    };
    if (!ground.rocks) {
      ctx.fillStyle = INK;
      ctx.fillRect(x - 5, y - r * 0.4, 10, r * 0.7);
      ctx.fillStyle = '#4e382c';
      ctx.fillRect(x - 3, y - r * 0.4, 6, r * 0.6);
    }
    for (const [dx, dy, size] of puffs) round(dx, dy, size + 2.5, INK);
    for (const [dx, dy, size] of puffs) round(dx, dy, size, shade(color, -0.18));
    for (const [dx, dy, size] of puffs) round(dx + size * LIGHT.x, dy + size * LIGHT.y, size * 0.66, color);
  }
}

// A trunk with a few branches and nothing on them.
function drawBurntTree(ctx, x, y, r, tone, color) {
  const lean = (tone - 0.5) * r * 0.6;
  const branches = [[0, 0, lean, -r * 2.1], [lean * 0.5, -r, lean - r * 0.7, -r * 1.7], [lean * 0.7, -r * 1.3, lean + r * 0.7, -r * 2]];
  ctx.lineCap = 'round';
  for (const [extra, paint] of [[5, INK], [0, color]]) {
    branches.forEach(([x1, y1, x2, y2], i) => {
      ctx.strokeStyle = paint;
      ctx.lineWidth = (i ? 5 : 10) + extra;
      ctx.beginPath();
      ctx.moveTo(x + x1, y + y1);
      ctx.lineTo(x + x2, y + y2);
      ctx.stroke();
    });
  }
  ctx.lineCap = 'butt';
}

// Puddles, or ash. Flat and dim: nothing to do with the circles that hurt.
function drawPools(ctx, rng, width, height, [deep, shine]) {
  for (let i = 0; i < 9; i++) {
    // Around the middle, where the fight is, there are none.
    const angle = (i / 9) * Math.PI * 2 + rng() * 0.5;
    const x = width / 2 + Math.cos(angle) * width * (0.36 + rng() * 0.1);
    const y = height / 2 + Math.sin(angle) * height * (0.34 + rng() * 0.1);
    const r = 22 + rng() * 34;
    for (const [size, paint, alpha] of [[1, deep, 0.55], [0.72, shine, 0.16]]) {
      ctx.fillStyle = paint;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.5 * size, r * 0.7 * size, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// Painted once, on its own canvas. `kind`: one of GROUNDS.
function groundImage(kind, width, height) {
  if (grounds[kind]) return grounds[kind];
  const wide = width + BORDER * 2;
  const high = height + BORDER * 2;
  const image = document.createElement('canvas');
  image.width = wide;
  image.height = high;
  const ctx = image.getContext('2d');
  const ground = GROUNDS[kind];
  const rng = makeRng(ground.seed);
  const duel = kind === 'ring';
  const [base, dark, light, path] = ground.soil;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, wide, high);
  ctx.translate(BORDER, BORDER);
  // Broad brush marks.
  for (let i = 0; i < 380; i++) {
    ctx.fillStyle = i % 2 ? dark : light;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.ellipse(rng() * wide - BORDER, rng() * high - BORDER, 30 + rng() * 90, 12 + rng() * 26, (rng() - 0.5) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // The worn earth where everybody fights.
  for (let i = 0; i < 70; i++) {
    const angle = rng() * Math.PI * 2;
    const far = Math.sqrt(rng());
    ctx.fillStyle = path;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.ellipse(width / 2 + Math.cos(angle) * far * width * 0.26, height / 2 + Math.sin(angle) * far * height * 0.27, 40 + rng() * 80, 20 + rng() * 34, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (ground.pools) drawPools(ctx, rng, width, height, ground.pools);
  // Grass, stones and flowers.
  for (let i = 0; i < (duel ? 60 : 230); i++) {
    const x = rng() * width;
    const y = rng() * height;
    const pick = rng();
    if (pick < 0.78 && ground.grass) {
      ctx.strokeStyle = ground.grass[pick < 0.4 ? 0 : 1];
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const lean of [-4, 0, 4]) {
        ctx.moveTo(x + lean * 0.4, y);
        ctx.lineTo(x + lean, y - 6 - rng() * 4);
      }
      ctx.stroke();
    } else if (pick < 0.93) {
      const r = 3 + rng() * 6;
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(x, y, r + 1.5, r * 0.7 + 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ground.stone[0];
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ground.stone[1];
      ctx.beginPath();
      ctx.ellipse(x - r * 0.25, y - r * 0.2, r * 0.55, r * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (ground.flowers) {
      ctx.fillStyle = ground.flowers[pick < 0.97 ? 0 : 1];
      for (let petal = 0; petal < 4; petal++) ctx.fillRect(x + [0, 3, 0, -3][petal], y + [-3, 0, 3, 0][petal], 3, 3);
    }
  }
  if (duel) {
    ctx.strokeStyle = '#d9a94f';
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(width / 2, height / 2, width * 0.33, height * 0.36, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Dusk closes in at the edges.
  const night = ctx.createRadialGradient(width / 2, height / 2, height * 0.35, width / 2, height / 2, width * 0.62);
  night.addColorStop(0, 'rgba(18, 14, 34, 0)');
  night.addColorStop(1, 'rgba(18, 14, 34, 0.62)');
  ctx.fillStyle = night;
  ctx.fillRect(-BORDER, -BORDER, wide, high);
  drawForest(ctx, rng, width, height, ground);
  grounds[kind] = image;
  return image;
}

// A blow about to fall: the circle fills up, and when it is full it hits.
function drawWarning(ctx, zone, scale) {
  const x = zone.x * scale;
  const y = zone.y * scale;
  const r = zone.radius * scale;
  const full = Math.min(1, zone.age / zone.duration);
  for (const [radius, alpha] of [[r, 0.16], [r * full, 0.3]]) {
    ctx.fillStyle = rgba(zone.color, alpha);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = rgba(zone.color, 0.95);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

// Something flying in a straight line (straightShot): a hook on its chain, or a wave of tongues.
function drawShot(ctx, stage, zone, scale) {
  const { angle, owner, kind } = zone.shot;
  const lift = 26 * scale;
  const x = zone.x * scale;
  const y = zone.y * scale - lift;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'arrow') {
    ctx.translate(x, y);
    ctx.rotate(angle);
    for (const [width, color] of [[8 * scale, '#1b1622'], [4 * scale, zone.color]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(-34 * scale, 0);
      ctx.lineTo(16 * scale, 0);
      ctx.moveTo(4 * scale, -9 * scale);
      ctx.lineTo(16 * scale, 0);
      ctx.lineTo(4 * scale, 9 * scale);
      ctx.stroke();
    }
  } else if (kind === 'rope') {
    for (const [width, color, dash] of [[9 * scale, '#1b1622', []], [5 * scale, zone.color, [7 * scale, 7 * scale]]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(owner.x * scale, owner.y * scale - lift);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.translate(x, y);
    ctx.rotate(angle);
    for (const [width, color] of [[17 * scale, '#1b1622'], [9 * scale, zone.color]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(-6 * scale, 0);
      ctx.lineTo(18 * scale, 0);
      ctx.arc(18 * scale, 17 * scale, 17 * scale, -Math.PI / 2, Math.PI * 0.75);
      ctx.stroke();
    }
  } else {
    ctx.translate(x, y + lift * 0.6);
    ctx.rotate(angle);
    const wide = zone.radius * scale;
    // From the back to the front: each row of tongues is shorter, narrower and brighter.
    for (const [reach, width, color] of [[1.5, 1, rgba(zone.color, 0.35)], [1.15, 0.8, rgba(zone.color, 0.75)], [0.75, 0.55, zone.color === FX.fire ? '#ffe08a' : 'rgba(255, 255, 255, 0.55)']]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(wide * 0.45, 0);
      ctx.quadraticCurveTo(wide * 0.35, wide * width * 0.8, 0, wide * width * 0.8);
      const tongues = 5;
      for (let i = 0; i <= tongues; i++) {
        const side = wide * width * 0.8 * (1 - (2 * i) / tongues);
        const flick = 0.8 + 0.2 * Math.sin(stage.time * 30 + i * 2.3);
        ctx.lineTo(-wide * reach * 0.35, side);
        if (i < tongues) ctx.lineTo(-wide * reach * flick, side - (wide * width * 0.8) / tongues);
      }
      ctx.quadraticCurveTo(wide * 0.35, -wide * width * 0.8, wide * 0.45, 0);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawZone(ctx, stage, zone, scale) {
  if (zone.shot) {
    drawShot(ctx, stage, zone, scale);
    return;
  }
  if (zone.warn) {
    drawWarning(ctx, zone, scale);
    return;
  }
  const fade = Math.max(0, Math.min(1, (zone.duration - zone.age) / ZONE_FADE_TIME, zone.age / 0.15 + 0.3));
  const x = zone.x * scale;
  const y = zone.y * scale;
  const r = zone.radius * scale;
  const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
  glow.addColorStop(0, rgba(zone.color, 0.04 * fade));
  glow.addColorStop(1, rgba(zone.color, 0.2 * fade));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = rgba(zone.color, 0.8 * fade);
  ctx.setLineDash([16, 10]);
  ctx.lineDashOffset = -stage.time * 30;
  ctx.stroke();
  ctx.setLineDash([]);
}

// ---- All of it, back to front ----

const calmScreen = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function drawGround(ctx, canvas, kind) {
  ctx.drawImage(groundImage(kind, canvas.width, viewHeight(canvas)), -BORDER, -BORDER);
}

// Everything standing, sorted so what is nearer covers what is behind.
function drawStage(ctx, stage, scale, team) {
  drawSlashes(ctx, stage, scale, true);
  const actors = [...stage.actors.values()].sort((a, b) => (a.dead === null) - (b.dead === null) || a.y - b.y);
  for (const actor of actors) drawBody(ctx, stage, actor, scale, actor.unit.team === team);
  for (const projectile of stage.sim.projectiles) drawProjectile(ctx, stage, projectile, scale);
  drawSlashes(ctx, stage, scale, false);
  drawSparks(ctx, stage, scale);
}
