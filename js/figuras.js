'use strict';

// The gallery of figuras.html: one row per figure, one column per action, all moving.

const ACTIONS = [
  { name: 'quieto' },
  { name: 'camina', moving: 1, facing: 0.5 },
  { name: 'de espaldas', facing: -Math.PI / 2 },
  { name: 'golpea', attack: true, facing: 0.4 },
  { name: 'lanza', cast: 'push', facing: 0.8 },
  { name: 'invoca', cast: 'up' },
  { name: 'aturdido', stunned: true },
  { name: 'cae', falls: true, facing: 0.6 },
];
const GALLERY = { left: 190, top: 90, column: 135, row: 78 };

// A pretend unit going through the action over and over.
function galleryActor(look, action, time) {
  const loop = time % 1.2;
  const unit = { flags: { stunned: action.stunned }, windup: null, castTime: null, channel: null, stats: { attackPoint: 0.45 } };
  const actor = { look, unit, time, stride: time * 8, moving: action.moving || 0, swing: Infinity, swings: Math.floor(time / 1.2), release: Infinity, castUp: action.cast === 'up' };
  if (action.attack && loop < 0.45) unit.windup = 0.45 - loop;
  if (action.attack && loop >= 0.45) actor.swing = (loop - 0.45) * 0.4;
  if (action.cast && loop < 0.4) unit.castTime = 0.1;
  if (action.cast && loop >= 0.4) actor.release = (loop - 0.4) * 0.5;
  return actor;
}

const galleryPoses = new Map();

function drawGallery(ctx, canvas, time, dt) {
  ctx.fillStyle = '#33513f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = '#e8ecf4';
  ctx.textAlign = 'center';
  ACTIONS.forEach((action, i) => ctx.fillText(action.name, GALLERY.left + i * GALLERY.column, 24));
  const rows = [
    ...DB.batch.heroes.map(({ key }) => [DB.heroes[key].title, DB.looks.heroes[key], 20]),
    ...Object.entries(DB.waves.types).map(([key, type]) => [type.name, DB.looks.creeps[key], Math.min(26, type.radius * 0.85)]),
  ];
  rows.forEach(([name, look, size], row) => {
    const y = GALLERY.top + row * GALLERY.row - (row > 9 ? 4 : 0);
    ctx.fillStyle = '#e8ecf4';
    ctx.textAlign = 'left';
    ctx.fillText(name, 12, y - 20);
    ACTIONS.forEach((action, i) => {
      const x = GALLERY.left + i * GALLERY.column;
      const actor = galleryActor(look, action, time + row * 0.13);
      const id = `${row}:${i}`;
      const goal = targetPose(actor);
      const pose = mixPose(galleryPoses.get(id) || goal, goal, 1 - Math.exp(-MOTION.follow * dt));
      galleryPoses.set(id, pose);
      const fall = action.falls ? Math.min(1, ((time % 1.6) / 0.35) ** 2) : 0;
      drawShadow(ctx, x, y, size, 0.4);
      drawParts(ctx, projectParts(figureParts(look, pose, actor, fall), x, y, action.facing === undefined ? Math.PI / 2 : action.facing, size), size, 0);
    });
  });
}

// Every icon with its name, big.
function drawIconSheet(canvas) {
  const keys = Object.keys(DB.icons);
  const columns = 12;
  const cell = { width: 104, height: 112 };
  canvas.height = Math.ceil(keys.length / columns) * cell.height + 20;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#151922';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  keys.forEach((key, i) => {
    const x = 20 + (i % columns) * cell.width;
    const y = 14 + Math.floor(i / columns) * cell.height;
    drawIcon(ctx, key, x + 14, y, 76);
    ctx.fillStyle = '#d8dce6';
    const source = DB.abilities[key] || DB.items[key];
    ctx.fillText(source ? source.dname : 'Libro', x + 52, y + 92, 98);
  });
}

loadDB().then(() => {
  drawIconSheet(document.getElementById('icons'));
  const canvas = document.getElementById('figures');
  canvas.height = GALLERY.top + (DB.batch.heroes.length + Object.keys(DB.waves.types).length) * GALLERY.row;
  const ctx = canvas.getContext('2d');
  let last = 0;
  const frame = (now) => {
    drawGallery(ctx, canvas, now / 1000, Math.min(0.1, (now - last) / 1000));
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});
