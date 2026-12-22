'use strict';

// The icons of abilities and items, in the style of the figures: ink outline and flat two-tone light.
// data/icons.json says what each one is made of: a background and a few shapes of the library below. No images.

const ICON_SIZE = 64; // the space the shapes are drawn in, whatever the size on screen

const disc = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

// Each shape is a list of layers [path, tone], back to front, centred on 32,32 and looking up or right.
// Tones: a, the shape's colour · b, its second colour (gold unless said) · wood · white · ink.
const ICON_SHAPES = {
  // ---- Weapons ----
  sword: [['M30 44h4v12h-4Z', 'wood'], [disc(32, 58, 3), 'b'], ['M27 8L32 1L37 8V41H27Z', 'a'], ['M19 40h26v5h-26Z', 'b']],
  greatsword: [['M30 46h4v11h-4Z', 'wood'], [disc(32, 59, 3.5), 'b'], ['M24 10L32 0L40 10V43H24Z', 'a'], ['M31 12h2v28h-2Z', 'white'], ['M15 42h34v6h-34Z', 'b']],
  dagger: [['M29.5 42h5v14h-5Z', 'wood'], ['M26 16Q28 6 34 3Q39 16 37 40H27Z', 'a'], ['M22 39h20v5h-20Z', 'b']],
  axe: [['M29.5 8h5v52h-5Z', 'wood'], ['M34 10Q52 4 56 22Q52 40 34 34Q38 22 34 10Z', 'a'], ['M30 14Q20 14 18 22Q20 30 30 30Z', 'a']],
  hammer: [['M29.5 24h5v36h-5Z', 'wood'], ['M12 8h40v20h-40Z', 'a'], ['M12 8h7v20h-7ZM45 8h7v20h-7Z', 'b']],
  mace: [['M29.5 28h5v32h-5Z', 'wood'], ['M32 1L37 8L46 7L45 16L52 20L45 25L46 34L37 32L32 38L27 32L18 34L19 25L12 20L19 16L18 7L27 8Z', 'a'], [disc(32, 20, 6), 'b']],
  scythe: [['M36 6h5v54h-5Z', 'wood'], ['M41 6Q18 0 5 26Q22 14 41 18Z', 'a']],
  staff: [['M29.5 20h5v41h-5Z', 'wood'], ['M20 24Q18 8 32 26Q46 8 44 24Q40 32 32 31Q24 32 20 24Z', 'b'], [disc(32, 12, 9), 'a'], [disc(29, 9, 2.5), 'white']],
  bullet: [['M24 30h16v26h-16Z', 'b'], ['M24 30Q24 12 32 4Q40 12 40 30Z', 'a'], ['M23 48h18v4h-18Z', 'ink']],
  bomb: [[disc(31, 38, 19), 'a'], ['M27 15h10v8h-10Z', 'b'], ['M36 16Q40 6 50 9L49 12Q42 10 39 17Z', 'wood'], ['M50 2L52 8L58 8L53 12L55 18L50 14L45 17L47 11L43 7L49 7Z', 'b'], [disc(24, 31, 4), 'white']],
  arrows: [['M10 32h20v-9L46 34L30 45v-9h-20Z', 'a'], ['M26 16h14v-7L54 19L40 29v-7h-14Z', 'b']],
  claws: [['M10 8Q26 26 22 58Q12 34 10 8Z', 'a'], ['M26 4Q42 26 38 60Q28 34 26 4Z', 'a'], ['M42 8Q58 28 53 56Q44 34 42 8Z', 'a']],
  slash: [['M6 50Q14 14 58 8Q28 24 22 54Q14 56 6 50Z', 'a']],
  cleave: [['M4 42Q10 8 60 14Q30 18 26 44Q16 50 4 42Z', 'a'], ['M22 56Q28 30 60 30Q40 38 38 58Q30 60 22 56Z', 'b']],
  target: [[disc(32, 32, 24), 'a'], [disc(32, 32, 16), 'white'], [disc(32, 32, 8), 'a'], ['M30 2h4v14h-4ZM30 48h4v14h-4ZM2 30h14v4h-14ZM48 30h14v4h-14Z', 'ink']],
  // ---- Worn ----
  boot: [['M20 6h20v26Q42 38 54 40Q60 43 58 52H18Q16 30 20 6Z', 'a'], ['M16 52h44v6h-44Z', 'b'], ['M19 12h21v6h-21Z', 'b']],
  glove: [['M18 34L12 24Q10 18 16 18L22 26V10Q22 5 26.500 5Q31 5 31 10V8Q31 3 35.500 3Q40 3 40 8V11Q41 7 44.500 7Q49 8 49 13V36Q48 44 44 46H22Z', 'a'], ['M20 45h26v13h-26Z', 'b']],
  fist: [['M14 22Q14 14 21 14Q24 10 30 12Q35 8 40 12Q48 11 50 19V36Q50 44 42 46H20Q12 44 12 34Z', 'a'], ['M27 16v13h2v-13ZM37 16v13h2v-13ZM14 30h20v3h-20Z', 'ink'], ['M18 45h28v13h-28Z', 'b']],
  belt: [['M4 24Q32 34 60 24V40Q32 50 4 40Z', 'a'], ['M21 24h22v24h-22Z', 'b'], ['M27 30h10v12h-10Z', 'ink']],
  robe: [['M22 6h20L58 22L50 32L45 27V58H19V27L14 32L6 22Z', 'a'], ['M25 6L32 20L39 6ZM29 22h6v36h-6Z', 'b']],
  vest: [['M16 8L25 6Q32 14 39 6L48 8Q46 22 52 28V52Q32 62 12 52V28Q18 22 16 8Z', 'a'], ['M12 34h40v5h-40ZM12 46h40v4h-40Z', 'b']],
  spikes: [['M16 26L4 18L18 18ZM48 26L60 18L46 18ZM15 44L2 42L14 34ZM49 44L62 42L50 34Z', 'a']],
  cloak: [['M24 6Q32 12 40 6L56 56Q46 50 40 58Q32 50 24 58Q18 50 8 56Z', 'a'], [disc(32, 13, 5), 'b']],
  helmet: [['M12 36Q10 8 32 6Q54 8 52 36V54H38V38H26V54H12Z', 'a'], ['M29 4h6v28h-6Z', 'b']],
  mask: [['M8 14Q32 6 56 14Q58 42 32 60Q6 42 8 14Z', 'a'], ['M14 26Q22 20 29 30Q20 34 14 26ZM50 26Q42 20 35 30Q44 34 50 26ZM22 44Q32 50 42 44Q32 56 22 44Z', 'ink']],
  shield: [['M32 3L56 11Q58 44 32 61Q6 44 8 11Z', 'a'], ['M32 11L48 16Q48 40 32 51Z', 'b']],
  shell: [['M6 44Q6 12 32 10Q58 12 58 44Z', 'a'], ['M24 14L20 42h24L40 14Z', 'b'], ['M4 43h56v8h-56Z', 'b']],
  ring: [['M8 40a24 22 0 1 0 48 0a24 22 0 1 0 -48 0ZM17 40a15 13 0 1 1 30 0a15 13 0 1 1 -30 0Z', 'b', 'evenodd'], ['M32 2L43 12L32 24L21 12Z', 'a']],
  bracelet: [['M4 32a28 20 0 1 0 56 0a28 20 0 1 0 -56 0ZM14 30a18 11 0 1 1 36 0a18 11 0 1 1 -36 0Z', 'b', 'evenodd'], [disc(32, 47, 6), 'a'], [disc(14, 42, 4), 'a'], [disc(50, 42, 4), 'a']],
  crown: [['M6 18L20 32L32 8L44 32L58 18L52 52H12Z', 'a'], ['M12 46h40v8h-40Z', 'b'], [disc(6, 17, 4), 'b'], [disc(32, 8, 4), 'b'], [disc(58, 17, 4), 'b']],
  amulet: [['M12 2Q14 30 32 32Q50 30 52 2L47 2Q44 26 32 27Q20 26 17 2Z', 'b'], ['M32 26L46 42L32 62L18 42Z', 'a'], [disc(32, 43, 5), 'white']],
  // ---- Magic ----
  bolt: [['M36 1L10 36H28L22 63L54 24H34Z', 'a']],
  flame: [['M32 1Q36 16 48 26Q58 44 44 56Q32 66 20 56Q6 44 16 28Q20 34 24 32Q22 14 32 1Z', 'a'], ['M33 28Q44 38 41 50Q32 62 23 50Q20 42 27 38Q32 38 33 28Z', 'b']],
  flake: [['M30 2h4v60h-4ZM2 30h60v4h-60Z', 'a'], ['M10 13L13 10L54 51L51 54ZM51 10L54 13L13 54L10 51Z', 'a'], ['M32 14L24 6h5l3 3l3 -3h5ZM32 50L24 58h5l3 -3l3 3h5ZM14 32L6 24v5l3 3l-3 3v5ZM50 32L58 24v5l-3 3l3 3v5Z', 'a']],
  crystal: [['M32 2L44 18V50L32 62L20 50V18Z', 'a'], ['M32 2L44 18L36 22V56L32 62L30 24Z', 'b'], ['M14 30L20 38V54L14 58L6 52V38ZM50 30L58 38V52L50 58L44 54V38Z', 'a']],
  hail: [['M14 4L22 16L16 30L8 18ZM36 8L44 20L38 36L30 22ZM54 2L60 14L55 26L48 14ZM22 34L30 46L24 60L16 48ZM48 32L56 44L50 60L42 46Z', 'a']],
  moon: [['M42 4A28 28 0 1 0 60 42A24 24 0 0 1 42 4Z', 'a']],
  fullmoon: [[disc(32, 32, 26), 'a'], [disc(24, 24, 6), 'b'], [disc(42, 34, 8), 'b'], [disc(26, 44, 4), 'b']],
  glaive: [['M32 2Q60 6 60 36Q52 22 36 22Q42 32 34 44Q26 62 6 56Q22 52 24 38Q12 40 4 28Q6 14 20 8Q18 20 28 22Q26 10 32 2Z', 'a'], [disc(32, 30, 5), 'b']],
  beam: [['M22 0h20L46 46H18Z', 'a'], ['M28 0h8L38 46H26Z', 'white'], ['M4 50a28 10 0 1 0 56 0a28 10 0 1 0 -56 0Z', 'b']],
  star: [['M32 2L40 24L62 32L40 40L32 62L24 40L2 32L24 24Z', 'a']],
  burst: [['M32 1L38 17L52 7L48 24L63 28L50 37L58 52L41 48L36 63L28 49L13 58L16 41L1 36L15 27L7 12L24 17Z', 'a'], [disc(32, 33, 10), 'b']],
  orb: [[disc(32, 32, 20), 'a'], [disc(25, 24, 6), 'white']],
  dart: [['M2 52L30 26L24 20L60 4L44 40L38 34L12 62Z', 'a'], ['M60 4L44 40L38 34Z', 'b']],
  waves: [['M6 32A26 26 0 0 1 58 32H50A18 18 0 0 0 14 32Z', 'a'], ['M18 38A14 14 0 0 1 46 38H38A6 6 0 0 0 26 38Z', 'b'], [disc(32, 50, 7), 'a']],
  rings: [['M2 32a30 30 0 1 0 60 0a30 30 0 1 0 -60 0ZM9 32a23 23 0 1 1 46 0a23 23 0 1 1 -46 0Z', 'a', 'evenodd'], ['M16 32a16 16 0 1 0 32 0a16 16 0 1 0 -32 0ZM22 32a10 10 0 1 1 20 0a10 10 0 1 1 -20 0Z', 'b', 'evenodd']],
  spin: [['M32 4Q56 4 60 28L50 26Q46 14 32 14ZM60 36Q56 60 32 60L36 50Q48 46 50 36ZM32 60Q6 58 4 34L14 36Q18 50 32 50ZM4 28Q8 4 32 4L28 14Q16 18 14 28Z', 'a']],
  seal: [[disc(32, 32, 27), 'a'], [disc(32, 32, 20), 'ink'], ['M32 12L49 42H15ZM32 24L25 37H39Z', 'b', 'evenodd']],
  gem: [['M16 8H48L62 26L32 61L2 26Z', 'a'], ['M16 8L22 26H2ZM48 8L42 26H62ZM22 26H42L32 61Z', 'b']],
  shard: [['M38 1L54 26L34 63L14 40Z', 'a'], ['M38 1L36 34L34 63L14 40Z', 'b']],
  book: [['M8 10Q20 4 32 12Q44 4 56 10V52Q44 46 32 54Q20 46 8 52Z', 'white'], ['M4 12h5v42Q20 49 32 57Q44 49 55 54V12h5v48Q44 54 32 62Q20 54 4 60Z', 'a'], ['M14 18Q22 15 28 19v3Q22 18 14 21ZM36 19Q42 15 50 18v3Q42 18 36 22ZM14 28Q22 25 28 29v3Q22 28 14 31ZM36 29Q42 25 50 28v3Q42 28 36 32Z', 'ink']],
  clock: [[disc(32, 34, 26), 'b'], [disc(32, 34, 19), 'white'], ['M30 20h4v13h10v4h-14Z', 'ink'], ['M26 2h12v7h-12Z', 'a']],
  // ---- Creatures and the rest ----
  skull: [['M32 4Q56 4 56 28Q56 40 47 44V56H17V44Q8 40 8 28Q8 4 32 4Z', 'a'], [disc(22, 28, 7), 'ink'], [disc(42, 28, 7), 'ink'], ['M32 34L36 42H28ZM25 48h3v8h-3ZM31 48h3v8h-3ZM37 48h3v8h-3Z', 'ink']],
  eye: [['M2 32Q32 0 62 32Q32 64 2 32Z', 'white'], [disc(32, 32, 14), 'a'], [disc(32, 32, 6.5), 'ink'], [disc(28, 27, 3), 'white']],
  mouth: [['M4 24Q32 4 60 24Q56 56 32 60Q8 56 4 24Z', 'a'], ['M10 26Q32 14 54 26Q48 50 32 52Q16 50 10 26Z', 'ink'], ['M14 24L20 34L26 21ZM38 21L44 34L50 24ZM24 50L29 40L33 51Z', 'white']],
  gag: [['M4 24Q32 4 60 24Q56 56 32 60Q8 56 4 24Z', 'a'], ['M8 8L16 2L58 52L50 60Z', 'b']],
  fangs: [['M8 10Q32 0 56 10V22Q32 12 8 22Z', 'b'], ['M12 18Q22 14 26 16Q26 42 20 56Q12 40 12 18ZM52 18Q42 14 38 16Q38 42 44 56Q52 40 52 18Z', 'a']],
  drop: [['M32 2Q54 32 50 44Q46 61 32 61Q18 61 14 44Q10 32 32 2Z', 'a'], ['M22 40Q22 52 32 55Q18 58 18 42Z', 'white']],
  drops: [['M20 4Q34 24 31 32Q28 42 20 42Q12 42 9 32Q6 24 20 4ZM46 18Q60 38 57 46Q54 56 46 56Q38 56 35 46Q32 38 46 18Z', 'a']],
  puddle: [['M4 44Q2 32 16 32Q24 22 36 30Q52 24 58 36Q66 50 48 54Q36 62 22 56Q8 58 4 44Z', 'a'], [disc(20, 44, 4), 'b'], [disc(38, 42, 6), 'b'], [disc(28, 18, 5), 'a'], [disc(44, 12, 7), 'a'], [disc(16, 12, 3), 'a']],
  scales: [['M32 4L54 14V38Q48 56 32 61Q16 56 10 38V14Z', 'a'], ['M12 22Q22 32 32 22Q42 32 52 22V28Q42 38 32 28Q22 38 12 28ZM13 38Q22 48 32 38Q42 48 51 38V43Q42 53 32 44Q22 53 13 43Z', 'b']],
  dive: [['M50 4Q58 20 42 34L48 42L20 58L24 28L31 32Q42 22 36 8Z', 'a'], ['M20 58L24 28L31 32L48 42Z', 'b']],
  ghost: [['M32 4Q54 4 54 30V60L45 52L38 60L32 52L26 60L19 52L10 60V30Q10 4 32 4Z', 'a'], [disc(24, 26, 5), 'ink'], [disc(40, 26, 5), 'ink']],
  wing: [['M4 10Q34 4 58 28Q50 30 46 28Q50 38 44 42Q38 40 36 37Q38 48 30 52Q8 44 4 10Z', 'a']],
  heart: [['M32 60Q2 36 6 18Q14 2 32 16Q50 2 58 18Q62 36 32 60Z', 'a'], ['M14 18Q18 10 25 14Q17 18 16 28Q12 24 14 18Z', 'white']],
  arm: [['M8 40Q6 20 20 6L32 12L28 22L22 24Q24 30 34 26Q54 24 58 42Q54 58 32 58Q12 56 8 40Z', 'a'], ['M20 6L32 12L28 22L18 18Z', 'b']],
  leap: [['M8 56Q10 20 40 16L36 4L60 22L42 42L40 29Q22 30 18 58Z', 'a']],
  echo: [['M6 10h22v30h-22Z', 'b'], ['M20 17h22v30h-22Z', 'white'], ['M34 24h24v32h-24Z', 'a']],
  swirl: [['M32 6Q58 8 58 34Q54 58 30 56Q10 52 12 32Q18 16 34 20Q46 26 42 38Q34 46 27 37Q34 36 33 30Q26 26 22 34Q22 46 32 47Q48 46 49 32Q46 16 32 6Z', 'a']],
  dice: [['M8 20L32 8L56 20V46L32 60L8 46Z', 'a'], ['M32 32L56 20V46L32 60Z', 'b'], [disc(32, 20, 4), 'ink'], [disc(16, 32, 3), 'ink'], [disc(24, 46, 3), 'ink'], [disc(44, 40, 3), 'ink']],
  bottle: [['M26 4h12v14Q52 26 50 44Q48 60 32 60Q16 60 14 44Q12 26 26 18Z', 'white'], ['M17 36Q32 30 47 36Q50 57 32 57Q14 57 17 36Z', 'a'], ['M24 2h16v7h-16Z', 'wood']],
  spring: [['M12 4h40v8h-40Z', 'b'], ['M14 16L50 22V28L14 22ZM14 28L50 34V40L14 34ZM14 40L50 46V52L14 46Z', 'a'], ['M10 53h44v8h-44Z', 'b']],
  cloud: [['M14 34Q2 32 6 22Q10 14 18 16Q24 2 38 8Q48 10 48 18Q62 18 60 28Q58 36 48 35Z', 'a'], ['M36 36L24 50H33L28 63L44 45H35L41 36Z', 'b']],
  cage: [['M10 18Q32 -4 54 18V22H10ZM8 54h48v7h-48Z', 'b'], ['M12 22h5v32h-5ZM24 22h5v32h-5ZM36 22h5v32h-5ZM48 22h5v32h-5Z', 'a']],
  meteor: [['M62 2L34 16L48 4L22 14Q30 22 38 28Z', 'b'], [disc(24, 40, 19), 'a'], [disc(18, 36, 4), 'ink'], [disc(30, 47, 5), 'ink']],
  horn: [['M6 10Q4 46 32 50Q50 50 60 36Q58 60 34 62Q2 60 2 14Z', 'a'], ['M52 40L60 36Q59 46 54 52Z', 'b']],
  wineskin: [['M36 4h10v12h-10Z', 'wood'], ['M34 14h14Q60 32 48 48Q34 64 16 54Q4 42 18 32Q32 28 34 14Z', 'a'], ['M20 44Q32 48 42 36L44 40Q34 53 20 49Z', 'b']],
  brokenheart: [['M32 60Q2 36 6 18Q14 2 30 14L24 26L36 32L28 42Z', 'a'], ['M36 58L34 42L44 30L31 24L36 13Q52 4 58 18Q62 36 36 58Z', 'b']],
  speaker: [['M4 22h12L34 6V58L16 42H4Z', 'a'], ['M40 22Q48 32 40 42L44 46Q56 32 44 18ZM48 14Q62 32 48 50L52 54Q70 32 52 10Z', 'b']],
  speakerlow: [['M4 22h12L34 6V58L16 42H4Z', 'a'], ['M40 22Q48 32 40 42L44 46Q56 32 44 18Z', 'b']],
  speakeroff: [['M4 22h12L34 6V58L16 42H4Z', 'a'], ['M40 24L44 20L51 28L58 20L62 24L55 32L62 40L58 44L51 36L44 44L40 40L47 32Z', 'b']],
  chain: [['M4 24Q4 12 16 12H28Q40 12 40 24Q40 36 28 36H16Q4 36 4 24ZM12 24Q12 29 17 29H27Q32 29 32 24Q32 19 27 19H17Q12 19 12 24Z', 'a', 'evenodd'], ['M24 40Q24 28 36 28H48Q60 28 60 40Q60 52 48 52H36Q24 52 24 40ZM32 40Q32 45 37 45H47Q52 45 52 40Q52 35 47 35H37Q32 35 32 40Z', 'b', 'evenodd']],
};

const ICON_TONES = { b: '#e3b04b', wood: '#7a5336', white: '#f6f4ea', ink: '#17121d' };
const iconCache = new Map();
const iconPaths = new Map();

function iconPath(text) {
  if (!iconPaths.has(text)) iconPaths.set(text, new Path2D(text));
  return iconPaths.get(text);
}

// A colour in two flat tones, light from the upper left like the figures.
function twoTone(ctx, color) {
  const paint = ctx.createLinearGradient(12, 8, 52, 56);
  paint.addColorStop(0.5, shade(color, 0.12));
  paint.addColorStop(0.5, shade(color, -0.16));
  return paint;
}

// piece: [shape, colour, { size, x, y, turn, second }]. The outline goes first and around the whole shape.
function drawIconPiece(ctx, [name, color, place]) {
  const { size = 1, x = 32, y = 32, turn = 0, second = ICON_TONES.b } = place || {};
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn * Math.PI / 180);
  ctx.scale(size, size);
  ctx.translate(-32, -32);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 6 / size;
  ctx.strokeStyle = ICON_TONES.ink;
  for (const [path] of ICON_SHAPES[name]) ctx.stroke(iconPath(path));
  for (const [path, tone, rule] of ICON_SHAPES[name]) {
    const paint = tone === 'a' ? color : tone === 'b' ? second : ICON_TONES[tone];
    ctx.fillStyle = tone === 'ink' ? paint : twoTone(ctx, paint);
    ctx.fill(iconPath(path), rule || 'nonzero');
    if (tone === 'ink') continue;
    ctx.lineWidth = 1.4 / size;
    ctx.stroke(iconPath(path));
  }
  ctx.restore();
}

function paintIcon(ctx, icon) {
  const glow = ctx.createRadialGradient(24, 20, 4, 32, 32, 46);
  glow.addColorStop(0, shade(icon.back, 0.22));
  glow.addColorStop(1, shade(icon.back, -0.35));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, ICON_SIZE, ICON_SIZE);
  // A little air around the shapes.
  ctx.translate(32, 32);
  ctx.scale(0.88, 0.88);
  ctx.translate(-32, -32);
  for (const piece of icon.pieces) drawIconPiece(ctx, piece);
}

function iconOf(key) {
  return DB.icons[key] || null;
}

// Painted once per icon at twice the size on screen, then copied. grey: for what cannot be used.
function drawIcon(ctx, key, x, y, size, grey) {
  const icon = iconOf(key);
  if (!icon) return;
  const id = `${key} ${size} ${Boolean(grey)}`;
  if (!iconCache.has(id)) {
    const image = document.createElement('canvas');
    image.width = image.height = Math.round(size * 2);
    const paint = image.getContext('2d');
    if (grey) paint.filter = 'grayscale(0.85) brightness(0.6)';
    paint.scale(image.width / ICON_SIZE, image.width / ICON_SIZE);
    paintIcon(paint, icon);
    iconCache.set(id, image);
  }
  ctx.drawImage(iconCache.get(id), x, y, size, size);
}
