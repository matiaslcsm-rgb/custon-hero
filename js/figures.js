'use strict';

// Builds a body out of parts: a look (data/looks.json) and a pose (js/motion.js) in, a list of shapes in 3D out.
// No drawing here: js/paint.js draws the parts in 2D, and a 3D version would make a mesh out of each one.
//
// Parts, in the unit's own space (see motion.js):
//   ball   p, r             · limb  a, b, w (a rounded stick)     · sheet  points (cloth, wings)
//   disc   p, r (flat)      · blade a, b, w (pointed)             · axe / crescent  p, dir, r

const HIP = 1.2;
const SHOULDER = 2.1;

function bodyParts() {
  const parts = [];
  return {
    parts,
    ball: (p, r, color, extra) => parts.push(Object.assign({ kind: 'ball', p, r, color }, extra)),
    limb: (a, b, w, color, extra) => parts.push(Object.assign({ kind: 'limb', a, b, w, color }, extra)),
    sheet: (points, color, extra) => parts.push(Object.assign({ kind: 'sheet', points, color }, extra)),
    disc: (p, r, color) => parts.push({ kind: 'disc', p, r, color }),
    blade: (a, b, w, color) => parts.push({ kind: 'blade', a, b, w, color }),
    head: (kind, p, dir, r, color) => parts.push({ kind, p, dir, r, color }),
  };
}

const along = (from, dir, length) => from.map((value, i) => value + dir[i] * length);
const between = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

// Turns and tilts everything over the hips.
function upperBody(pose, hip) {
  const cos = Math.cos(pose.twist);
  const sin = Math.sin(pose.twist);
  return ([f, s, u]) => [
    f * cos - s * sin + Math.max(0, u - hip) * pose.lean + pose.lunge,
    f * sin + s * cos,
    u,
  ];
}

function weaponParts(b, look, hand, dir) {
  const wood = '#7a5334';
  switch (look.weapon) {
    case 'sword':
      b.limb(along(hand, dir, -0.35), along(hand, dir, 0.3), 0.16, '#5a3a2a');
      b.blade(along(hand, dir, 0.3), along(hand, dir, 2.5), 0.34, look.metal);
      b.ball(along(hand, dir, 0.3), 0.2, look.accent);
      break;
    case 'axe':
      b.limb(along(hand, dir, -0.6), along(hand, dir, 1.5), 0.17, wood);
      b.head('axe', along(hand, dir, 1.35), dir, 0.62, look.metal);
      break;
    case 'pick':
      b.limb(along(hand, dir, -0.3), along(hand, dir, 1.1), 0.15, wood);
      b.head('axe', along(hand, dir, 1.0), dir, 0.36, look.metal);
      break;
    case 'club':
      b.limb(along(hand, dir, -0.3), along(hand, dir, 0.7), 0.2, look.metal);
      b.limb(along(hand, dir, 0.7), along(hand, dir, 1.45), 0.5, look.metal);
      b.ball(along(hand, dir, 1.5), 0.32, look.accent);
      break;
    case 'rifle':
      b.limb(along(hand, dir, -0.55), along(hand, dir, 0.2), 0.32, wood);
      b.limb(along(hand, dir, 0.1), along(hand, dir, 2.1), 0.17, look.metal);
      b.ball(along(hand, dir, 0.5).map((v, i) => v + (i === 2 ? 0.22 : 0)), 0.13, look.accent);
      break;
    case 'bow': {
      const up = [0, 0, 1];
      const tips = [1, -1].map((end) => along(along(hand, up, 0.95 * end), dir, -0.3));
      b.limb(tips[0], along(hand, dir, 0.12), 0.13, wood);
      b.limb(along(hand, dir, 0.12), tips[1], 0.13, wood);
      b.limb(tips[0], tips[1], 0.04, look.metal);
      return;
    }
    case 'glaive':
      b.head('crescent', along(hand, dir, 0.45), dir, 0.75, look.metal);
      break;
    case 'staff':
      b.limb(along(hand, dir, -1.1), along(hand, dir, 1.35), 0.15, wood);
      b.ball(along(hand, dir, 1.55), 0.34, look.metal, { glow: true });
      break;
    default:
  }
}

function hatParts(b, look, at, r) {
  // at(f, s, u): a place around the head, in head sizes.
  const color = look.hatColor;
  switch (look.hat) {
    case 'helm':
      b.ball(at(-0.08, 0, 0.18), r * 1.06, color);
      b.limb(at(0.75, 0, 0.1), at(0.9, 0, -0.45), r * 0.22, color);
      b.sheet([at(0.6, 0, 1.0), at(-0.2, 0, 1.75), at(-1.3, 0, 1.1), at(-1.0, 0, 0.5)], look.accent);
      break;
    case 'beanie':
      b.ball(at(-0.1, 0, 0.42), r * 0.95, color);
      b.ball(at(-0.2, 0, 1.4), r * 0.3, look.accent);
      break;
    case 'brim':
      b.disc(at(0, 0, 0.5), r * 1.75, color);
      b.ball(at(0, 0, 0.85), r * 0.78, color);
      break;
    case 'hood':
      b.ball(at(-0.22, 0, 0.16), r * 1.12, color);
      b.sheet([at(-0.6, 0.6, 0.9), at(-1.6, 0, 0.7), at(-0.6, -0.6, 0.9)], color);
      break;
    case 'moon':
      b.head('crescent', at(0.1, 0, 1.35), [0, 0, 1], r * 0.75, color);
      break;
    case 'fur':
      b.ball(at(-0.1, 0, 0.5), r * 0.95, look.body);
      b.disc(at(0, 0, 0.4), r * 1.15, color);
      b.ball(at(-0.1, 0, 1.45), r * 0.3, color);
      break;
    case 'tuft':
      b.blade(at(0, 0, 0.7), at(-0.5, 0, 1.9), r * 0.7, color);
      b.blade(at(0, 0.4, 0.6), at(-0.4, 0.9, 1.5), r * 0.55, color);
      b.blade(at(0, -0.4, 0.6), at(-0.4, -0.9, 1.5), r * 0.55, color);
      break;
    case 'crest':
      b.blade(at(0.2, 0, 0.7), at(-0.9, 0, 1.8), r * 0.6, color);
      b.blade(at(-0.2, 0, 0.6), at(-1.3, 0, 1.2), r * 0.5, color);
      break;
    case 'ears':
      b.blade(at(0, 0.7, 0.2), at(-0.3, 1.9, 0.8), r * 0.6, color);
      b.blade(at(0, -0.7, 0.2), at(-0.3, -1.9, 0.8), r * 0.6, color);
      break;
    default:
  }
  if (look.hat === 'horns' || look.horned) {
    const horn = look.horned ? look.accent : color;
    b.blade(at(0, 0.7, 0.5), at(0.3, 1.6, 1.5), r * 0.5, horn);
    b.blade(at(0, -0.7, 0.5), at(0.3, -1.6, 1.5), r * 0.5, horn);
  }
}

// angry: red eyes.
function headParts(b, look, center, r, twist, angry) {
  const cos = Math.cos(twist);
  const sin = Math.sin(twist);
  const at = (f, s, u) => [center[0] + (f * cos - s * sin) * r, center[1] + (f * sin + s * cos) * r, center[2] + u * r];
  if (look.hair) {
    b.ball(at(-0.35, 0, 0.1), r * 1.02, look.hair);
    b.limb(at(-0.7, 0, 0), at(-1.1, 0, -1.5), r * 0.7, look.hair);
  }
  b.ball(center, r, look.skin);
  if (look.beard) b.sheet([at(0.8, 0.65, -0.1), at(0.95, 0, -1.6), at(0.8, -0.65, -0.1)], look.beard);
  if (look.veil) b.sheet([at(0.85, 0.7, 0), at(1.0, 0, -1.1), at(0.85, -0.7, 0)], look.veil);
  for (const side of [0.38, -0.38]) b.ball(at(0.9, side, 0.1), r * 0.22, angry ? '#ff4a3a' : '#1b1622', { eye: true });
  if (look.tusks) for (const side of [0.4, -0.4]) b.blade(at(0.9, side, -0.5), at(1.25, side * 1.3, 0.1), r * 0.25, '#f4ecd2');
  hatParts(b, look, at, r);
}

// Arms, chest, head and what it carries, standing on hips at this height.
function torsoParts(b, look, pose, hip, angry) {
  const wide = look.wide;
  const up = upperBody(pose, hip);
  const lift = hip - HIP;
  const chest = up([0, 0, hip + 0.55]);
  const neck = up([0, 0, SHOULDER + lift]);
  b.limb(up([0, 0, hip + 0.1]), up([0, 0, SHOULDER + lift - 0.15]), 0.95 * wide, look.body);
  if (look.rock) b.ball(chest, 0.3, look.accent, { glow: true });
  else b.limb(up([0.05, 0.42 * wide, hip + 0.08]), up([0.05, -0.42 * wide, hip + 0.08]), 0.2, look.accent);

  const reach = ([f, s, u]) => up([f, s * wide, u + lift]);
  for (const [side, hand, dir] of [[1, pose.hr, pose.wr], [-1, pose.hl, pose.wl]]) {
    const shoulder = up([0, 0.58 * wide * side, SHOULDER + lift - 0.05]);
    const palm = reach(hand);
    const elbow = between(shoulder, palm, 0.5);
    elbow[1] += 0.18 * side;
    elbow[2] -= 0.18;
    const thick = look.rock ? 0.52 : 0.32 * Math.max(0.9, wide);
    b.limb(shoulder, elbow, thick, look.rock ? look.body : look.body);
    b.limb(elbow, palm, thick * 0.9, look.skin);
    b.ball(palm, thick * (look.rock ? 0.85 : 0.65), look.skin);
    b.ball(shoulder, 0.3 * Math.max(0.9, wide), look.poncho || look.accent);
    if (side === 1 && look.weapon !== 'daggers') weaponParts(b, look, palm, dir);
    if (look.weapon === 'daggers') b.blade(palm, along(palm, dir, 1.15), 0.26, look.metal);
    if (look.style === 'spark') b.ball(palm, 0.2, look.metal, { glow: true });
  }
  if (look.poncho) {
    const hem = hip + 0.15;
    b.sheet([up([0.2, 0.75 * wide, SHOULDER + lift]), up([0.75, 0, hem - 0.1]), up([0.2, -0.75 * wide, SHOULDER + lift])], look.poncho, { trim: look.accent });
    b.sheet([up([-0.2, 0.75 * wide, SHOULDER + lift]), up([-0.75, 0, hem - 0.1]), up([-0.2, -0.75 * wide, SHOULDER + lift])], look.poncho, { trim: look.accent });
  }

  const r = look.rock ? 0.42 : 0.55;
  if (look.heads === 2) {
    headParts(b, look, up([0.1, 0.48, SHOULDER + lift + 0.6]), r * 0.85, pose.twist, angry);
    headParts(b, look, up([0.1, -0.48, SHOULDER + lift + 0.5]), r * 0.85, pose.twist, angry);
  } else {
    headParts(b, look, [neck[0] + 0.08, neck[1], neck[2] + 0.62], r, pose.twist * 0.4, angry);
  }
}

function legParts(b, look, state, hip) {
  for (const side of [1, -1]) {
    const phase = state.stride + (side === 1 ? 0 : Math.PI);
    const top = [0, 0.3 * look.wide * side, hip];
    const foot = [Math.sin(phase) * 0.65 * state.moving, 0.34 * look.wide * side, 0.14 + Math.max(0, Math.cos(phase)) * 0.45 * state.moving];
    if (look.fly) {
      foot[0] = -0.35;
      foot[2] = 0.45;
    }
    const knee = between(top, foot, 0.5);
    knee[0] += 0.12 + 0.2 * state.moving;
    const thick = (look.rock ? 0.5 : 0.36) * Math.max(0.9, look.wide);
    b.limb(top, knee, thick, look.legs);
    b.limb(knee, foot, thick * 0.9, look.legs);
    b.limb(foot, [foot[0] + 0.25, foot[1], foot[2]], thick * 0.85, look.rock ? look.legs : '#2a2028');
  }
}

function wingParts(b, look, state, base) {
  const flap = Math.sin(state.time * (look.fly ? 9 : 3 + state.moving * 6)) * (look.fly ? 0.7 : 0.35);
  for (const side of [1, -1]) {
    b.sheet([
      [-0.25, 0.2 * side, base],
      [-0.5, 1.3 * side, base + 0.75 + flap],
      [-0.7, 2.2 * side, base + 0.4 + flap * 1.3],
      [-0.8, 1.5 * side, base - 0.3 + flap * 0.6],
      [-0.7, 0.8 * side, base - 0.75 + flap * 0.2],
    ], look.wings);
  }
}

function bipedParts(look, pose, state) {
  const b = bodyParts();
  const bob = Math.abs(Math.cos(state.stride)) * 0.12 * state.moving;
  const hip = HIP + bob;
  if (look.cape) {
    // It trails behind the faster it goes.
    const trail = 0.45 + state.moving * 0.9;
    const wave = Math.sin(state.time * (3 + state.moving * 6)) * 0.12;
    b.sheet([[-0.2, 0.55 * look.wide, SHOULDER], [-0.2, -0.55 * look.wide, SHOULDER], [-trail, -0.7 * look.wide + wave, 0.45 + state.moving * 0.5], [-trail - 0.12, 0.7 * look.wide + wave, 0.35 + state.moving * 0.5]], look.cape);
  }
  if (look.wings) wingParts(b, look, state, SHOULDER - 0.1);
  if (look.flag) {
    const wave = Math.sin(state.time * 5) * 0.15;
    const top = SHOULDER + 2.4;
    b.limb([-0.45, 0, hip], [-0.45, 0, top], 0.14, '#6b4a30');
    b.sheet([[-0.45, 0, top], [-0.6, 1.5, top - 0.1 + wave], [-0.6, 1.4, top - 0.95 + wave], [-0.45, 0, top - 0.9]], look.flag);
  }
  if (look.robe) {
    const sway = Math.sin(state.stride) * 0.18 * state.moving;
    b.limb([0, 0, hip + 0.2], [sway * 0.5, 0, 0.75], 1.0 * look.wide, look.body);
    b.limb([sway * 0.5, 0.3 * look.wide, 0.38], [sway, -0.3 * look.wide, 0.38], 0.72, look.legs);
  } else {
    legParts(b, look, state, hip);
  }
  torsoParts(b, look, pose, hip, state.angry);
  return b.parts;
}

function fourLegs(b, look, state, high, length) {
  [[1, 1, 0], [1, -1, Math.PI], [-1, 1, Math.PI], [-1, -1, 0]].forEach(([front, side, offset]) => {
    const phase = state.stride + offset;
    const top = [length * front, 0.32 * side, high];
    const foot = [length * front + Math.sin(phase) * 0.5 * state.moving, 0.36 * side, 0.1 + Math.max(0, Math.cos(phase)) * 0.35 * state.moving];
    const knee = between(top, foot, 0.5);
    knee[0] -= 0.12;
    b.limb(top, knee, 0.3, look.legs);
    b.limb(knee, foot, 0.24, look.legs);
  });
}

function beastParts(look, pose, state) {
  const b = bodyParts();
  const go = pose.lunge;
  const bob = Math.sin(state.stride * 2) * 0.08 * state.moving;
  const high = 0.95 + bob;
  fourLegs(b, look, state, high, 0.75);
  b.limb([-0.85 + go * 0.5, 0, high + 0.1], [0.65 + go, 0, high + 0.25 - pose.lean * 0.2], 0.85, look.body);
  b.ball([0.5 + go, 0, high + 0.35], 0.52, look.skin);
  const wag = Math.sin(state.time * 6) * 0.25;
  b.limb([-1.1 + go * 0.5, 0, high + 0.25], [-1.8 + go * 0.5, wag, high + 0.65], 0.26, look.skin);
  if (look.wings) {
    const flap = Math.sin(state.time * 5) * 0.35;
    for (const side of [1, -1]) {
      const root = [0.2 + go, 0.35 * side, high + 0.5];
      const top = [-0.1 + go, 1.5 * side, high + 1.5 + flap];
      b.sheet([root, top, [-0.9 + go, 2 * side, high + 0.9 + flap], [-0.9 + go, 1.1 * side, high + 0.6 + flap * 0.5], [-0.7 + go, 0.35 * side, high + 0.4]], look.wings);
      b.limb(root, top, 0.16, look.skin);
    }
  }
  const head = [1.2 + go, 0, high + 0.75 - pose.lean * 0.6];
  const at = (f, s, u) => [head[0] + f, head[1] + s, head[2] + u];
  b.ball(head, 0.45, look.skin);
  b.limb(at(0.2, 0, -0.08), at(0.65, 0, -0.18), 0.32, look.accent);
  b.ball(at(0.78, 0, -0.1), 0.12, '#1b1622');
  for (const side of [1, -1]) {
    b.blade(at(-0.1, 0.25 * side, 0.25), at(look.horned ? -0.6 : -0.2, 0.42 * side, 0.85), 0.3, look.horned ? look.accent : look.skin);
    b.ball(at(0.36, 0.2 * side, 0.14), 0.09, state.angry ? '#ff4a3a' : '#ffd76a', { eye: true });
  }
  return b.parts;
}

function centaurParts(look, pose, state) {
  const b = bodyParts();
  const high = 1.05 + Math.sin(state.stride * 2) * 0.06 * state.moving;
  fourLegs(b, look, state, high, 0.8);
  b.limb([-0.9, 0, high + 0.1], [0.55, 0, high + 0.15], 0.95, look.body);
  b.limb([-1.3, 0, high + 0.2], [-1.75, Math.sin(state.time * 4) * 0.2, high - 0.5], 0.28, look.legs);
  torsoParts(b, Object.assign({}, look, { body: look.skin }), Object.assign({}, pose, { lunge: pose.lunge + 0.5 }), high + 0.35, state.angry);
  return b.parts;
}

function spiderParts(look, pose, state) {
  const b = bodyParts();
  const go = pose.lunge;
  for (const side of [1, -1]) {
    for (let i = 0; i < 4; i++) {
      const phase = state.stride * 1.3 + i * 1.7 + (side === 1 ? 0 : Math.PI);
      const spread = 0.9 - i * 0.6;
      const foot = [spread * 1.6 + Math.sin(phase) * 0.35 * state.moving, 1.55 * side, 0.05 + Math.max(0, Math.cos(phase)) * 0.35 * state.moving];
      const knee = [spread + go * 0.5, 1.0 * side, 1.35];
      b.limb([spread * 0.4 + go, 0.25 * side, 0.75], knee, 0.17, look.legs);
      b.limb(knee, foot, 0.13, look.legs);
    }
  }
  b.ball([-0.75 + go * 0.4, 0, 1.0 + Math.sin(state.time * 3) * 0.04], 0.75, look.body);
  b.ball([-0.9 + go * 0.4, 0, 1.45], 0.24, look.accent);
  b.ball([0.3 + go, 0, 0.85 - pose.lean * 0.3], 0.5, look.skin);
  for (const side of [0.32, 0.12, -0.12, -0.32]) b.ball([0.75 + go, side, 1.0 - pose.lean * 0.3], 0.09, look.accent, { eye: true });
  return b.parts;
}

function blobParts(look, pose, state) {
  const b = bodyParts();
  const pulse = 1 + Math.sin(state.time * 7) * 0.07;
  const hop = Math.abs(Math.sin(state.stride)) * 0.4 * state.moving;
  const go = pose.lunge * 0.6;
  for (const side of [1, -1]) b.limb([0, 0.45 * side, 0.4], [0.25, 0.5 * side, 0.12], 0.4, look.legs);
  b.ball([go, 0, 0.95 + hop], 0.95 * pulse, look.skin);
  for (const [f, s, u] of [[-0.3, 0.55, 1.5], [0.1, -0.6, 1.45], [-0.5, -0.2, 1.75]]) b.ball([f + go, s, u + hop], 0.2 * pulse, look.accent, { glow: true });
  for (const side of [1, -1]) b.ball([0.85 + go, 0.3 * side, 1.15 + hop], 0.17, '#1b1622', { eye: true });
  b.limb([0.9 + go, 0.25, 0.75 + hop], [0.9 + go, -0.25, 0.75 + hop], 0.12, '#3b2a22');
  return b.parts;
}

function serpentParts(look, pose, state) {
  const b = bodyParts();
  const joints = [];
  const count = 13;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const rise = Math.max(0, t - 0.5) * 2;
    const wave = Math.sin(state.time * 2 + state.stride - i * 0.85) * (1 - t) * (0.45 + 0.35 * state.moving);
    joints.push([-1.9 + t * 2.3 + rise * (pose.lunge * 1.1 + pose.lean * 0.5), wave, 0.3 + rise * rise * 1.75]);
  }
  for (let i = 1; i < count; i++) b.limb(joints[i - 1], joints[i], 0.22 + 0.5 * Math.min(1, i / 6), i % 2 ? look.body : look.skin);
  const neck = joints[count - 1];
  const flare = 0.75 + Math.sin(state.time * 2) * 0.05;
  b.sheet([[neck[0] - 0.05, 0, neck[2] + 0.45], [neck[0] - 0.15, flare, neck[2] - 0.1], [neck[0], 0, neck[2] - 1.0], [neck[0] - 0.15, -flare, neck[2] - 0.1]], look.body, { trim: look.accent });
  const head = [neck[0] + 0.3, neck[1], neck[2] + 0.35];
  b.ball(head, 0.46, look.skin);
  b.limb([head[0] + 0.2, head[1], head[2] - 0.05], [head[0] + 0.6, head[1], head[2] - 0.12], 0.42, look.skin);
  for (const side of [1, -1]) {
    b.ball([head[0] + 0.35, 0.26 * side, head[2] + 0.18], 0.12, look.accent, { eye: true });
    b.blade([head[0] + 0.7, 0.13 * side, head[2] - 0.2], [head[0] + 0.72, 0.13 * side, head[2] - 0.6], 0.12, '#fbf6e6');
  }
  return b.parts;
}

const SHAPES = { biped: bipedParts, beast: beastParts, centaur: centaurParts, spider: spiderParts, blob: blobParts, serpent: serpentParts };

// state: { stride, moving, time, angry }. fall: 0 standing, 1 flat on its back.
function figureParts(look, pose, state, fall) {
  const parts = SHAPES[look.shape](look, pose, state);
  const lift = pose.lift + (look.fly ? look.fly + Math.sin(state.time * 3) * 0.12 : 0) + (state.air || 0);
  const angle = (fall || 0) * Math.PI / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const place = ([f, s, u]) => [f * cos - u * sin, s, u * cos + f * sin * 0.3 + lift * (1 - (fall || 0)) + 0.2 * (fall || 0)];
  const turn = ([f, s, u]) => [f * cos - u * sin, s, u * cos + f * sin];
  for (const part of parts) {
    if (part.p) part.p = place(part.p);
    if (part.a) part.a = place(part.a);
    if (part.b) part.b = place(part.b);
    if (part.points) part.points = part.points.map(place);
    if (part.dir) part.dir = turn(part.dir);
  }
  return parts;
}
