/**
 * 16-Bit Retro Pixel Sprite & Battle Background Renderer
 * Hand-crafted original pixel art matrices for all 10 classic fantasy jobs,
 * 6 monster types, the 2-Form Demon King Boss, and 4 animated battle stages.
 */

// Shared skin/outline/highlight base palette
const BASE_COLORS = {
  '.': null,
  'k': '#111322', // Deep pixel outline
  'w': '#f8fbff', // Pure white
  's': '#ffd3ad', // Skin light
  'd': '#d99a6c', // Skin shade
  'e': '#ffe45e', // Glowing gold / eyes
  'g': '#a8b8d0', // Steel light
  'i': '#5e6d8a', // Steel dark
  'b': '#7a4b2a', // Wood / leather
  'r': '#e63946', // Red accent
  'c': '#4be3ff', // Crystal cyan
  'y': '#ffd952', // Gold trim
  'p': '#b45cff', // Arcane violet
  'n': '#38d973', // Emerald green
};

// Voice-driven palette swaps per job (primary '1', shadow '2', accent '3', plume/hair '4')
const JOB_PALETTES = {
  warrior: [
    { '1': '#d63344', '2': '#871825', '3': '#ffd952', '4': '#f0a22e' },
    { '1': '#2d6cdf', '2': '#183d8f', '3': '#e3edff', '4': '#ff5964' },
    { '1': '#2aa661', '2': '#155e36', '3': '#ffd952', '4': '#f28c28' },
    { '1': '#8c3fd6', '2': '#4d1a85', '3': '#ffda66', '4': '#ff5983' },
  ],
  monk: [
    { '1': '#f08726', '2': '#a8470d', '3': '#ffd952', '4': '#30231e' },
    { '1': '#d63344', '2': '#821422', '3': '#fff0a6', '4': '#4a2b18' },
    { '1': '#2e9e91', '2': '#155952', '3': '#ffd952', '4': '#262333' },
    { '1': '#e8d8b5', '2': '#9c865e', '3': '#e63946', '4': '#221c1a' },
  ],
  dark_knight: [
    { '1': '#3d2c5e', '2': '#1e1336', '3': '#c43bff', '4': '#b31935' },
    { '1': '#262b3b', '2': '#10131c', '3': '#ff3b5c', '4': '#7a1228' },
    { '1': '#2c3d4f', '2': '#131d29', '3': '#4be3ff', '4': '#4c2685' },
    { '1': '#4a232e', '2': '#240d14', '3': '#ff943b', '4': '#1a111a' },
  ],
  dragon_knight: [
    { '1': '#3b59d6', '2': '#1c2d80', '3': '#7adfff', '4': '#e63946' },
    { '1': '#6b3bd6', '2': '#381980', '3': '#d49eff', '4': '#ffd952' },
    { '1': '#1f8a8c', '2': '#0d4a4d', '3': '#8cffd9', '4': '#ff5c5c' },
    { '1': '#b82a44', '2': '#691224', '3': '#ffd952', '4': '#f0f4ff' },
  ],
  paladin: [
    { '1': '#dce8ff', '2': '#8ca3cc', '3': '#ffd952', '4': '#2e66e0' },
    { '1': '#fff3d6', '2': '#bda471', '3': '#4be3ff', '4': '#d63344' },
    { '1': '#d9f2ec', '2': '#7ba89e', '3': '#ffd952', '4': '#227a57' },
    { '1': '#e6dcff', '2': '#9887c7', '3': '#ffd952', '4': '#6838c9' },
  ],
  black_mage: [
    { '1': '#2344b8', '2': '#102063', '3': '#e6a82e', '4': '#ff4d2e' },
    { '1': '#5c23b8', '2': '#2e0d66', '3': '#4be3ff', '4': '#d65cff' },
    { '1': '#8f1b38', '2': '#4a0a1b', '3': '#ffd952', '4': '#ff7b29' },
    { '1': '#1a5e63', '2': '#0a3033', '3': '#7dffcb', '4': '#4be3ff' },
  ],
  white_mage: [
    { '1': '#f5f8ff', '2': '#b8c8e6', '3': '#e63946', '4': '#4be3ff' },
    { '1': '#fff9eb', '2': '#d1c2a3', '3': '#3898ff', '4': '#ffd952' },
    { '1': '#f0fff6', '2': '#a8cfb8', '3': '#e65c8a', '4': '#7affb8' },
    { '1': '#f9f0ff', '2': '#c4b0d9', '3': '#9a4dff', '4': '#ffd952' },
  ],
  thief: [
    { '1': '#2a3454', '2': '#14192e', '3': '#e63946', '4': '#6ce8ff' },
    { '1': '#3d294a', '2': '#1d1026', '3': '#ffd952', '4': '#ff6be6' },
    { '1': '#1f4238', '2': '#0e241e', '3': '#ff783b', '4': '#63ff9c' },
    { '1': '#4a262c', '2': '#240f13', '3': '#f0f4ff', '4': '#ff4d63' },
  ],
  bard: [
    { '1': '#2cb872', '2': '#156e41', '3': '#ffd952', '4': '#e63946' },
    { '1': '#e04f88', '2': '#8c1f4b', '3': '#ffe478', '4': '#4be3ff' },
    { '1': '#3b82e6', '2': '#1a428c', '3': '#ffd952', '4': '#ff8c3b' },
    { '1': '#9c4ce6', '2': '#551e8f', '3': '#78ffcf', '4': '#ffd952' },
  ],
  monster: [
    { '1': '#e85d2e', '2': '#942c11', '3': '#ffd952', '4': '#ffed8a' },
    { '1': '#34b86a', '2': '#176938', '3': '#ff5964', '4': '#c2ff78' },
    { '1': '#8b45e6', '2': '#471a8c', '3': '#4be3ff', '4': '#ff8ce6' },
    { '1': '#2e8de8', '2': '#134a8c', '3': '#ffd952', '4': '#9ef5ff' },
  ],
};

// 16x16 Pixel Art Templates (facing LEFT by default — classic FF player-on-right orientation)
const SPRITE_GRIDS = {
  warrior: [
    '......4444......',
    '.....k3333k.....',
    '....k111111k....',
    '....k1gkk11k....',
    '....ksskkssk....',
    '..g.kddssddk....',
    '.kg.k113311k....',
    '.kgk11133111k...',
    '.kgk12111121k...',
    '..yk12111121k...',
    '..bk22gggg22k...',
    '....k11kk11k....',
    '....k12kk21k....',
    '....kbbkkbbk....',
    '...kbbbkkbbbk...',
    '................',
  ],
  monk: [
    '................',
    '.....kkkkkk.....',
    '....k444444k....',
    '...k33333333k...',
    '....ksskkssk....',
    '....kddssddk....',
    '...k111ss111k...',
    '..ks11111111sk..',
    '.k33k113311k33k.',
    '.k33k223322k33k.',
    '....k111111k....',
    '....k12kk21k....',
    '....k12kk21k....',
    '....kwwkkwwk....',
    '...kbbbkkbbbk...',
    '................',
  ],
  dark_knight: [
    '...k........k...',
    '...k3k....k3k...',
    '....k11kk11k....',
    '....k111111k....',
    '....k1ekke1k....',
    '..i.k222222k4...',
    '.ki.k113311k44..',
    '.kikk113311k44k.',
    '.kipk211112k44k.',
    '..pk2211112k4k..',
    '..ik22333322k...',
    '....k11kk11k....',
    '....k22kk22k....',
    '....k22kk22k....',
    '...k111kk111k...',
    '................',
  ],
  dragon_knight: [
    '...44.....44....',
    '....k1k..k1k....',
    '....k113311k....',
    '....k1ckkc1k....',
    '.c..k221122k....',
    'kcc.k113311k....',
    '.kck11133111k...',
    '..bk21111112k...',
    '...bk213312k....',
    '....bk2222k.....',
    '....k11kk11k....',
    '....k12kk21k....',
    '....k22kk22k....',
    '....k33kk33k....',
    '...k111kk111k...',
    '................',
  ],
  paladin: [
    '.....k3333k.....',
    '....k113311k....',
    '....k111111k....',
    '....ksskkssk....',
    '....kddssddk4...',
    '.k3.k113311k44..',
    'k31k1113311k44k.',
    'k31k1211112k44k.',
    'k31k1233332k4k..',
    '.k3k22111122k...',
    '..k.k11kk11k....',
    '....k12kk21k....',
    '....k22kk22k....',
    '....k33kk33k....',
    '...k111kk111k...',
    '................',
  ],
  black_mage: [
    '.......kkk......',
    '......k333k.....',
    '.....k33333k....',
    '....k3333333k...',
    '..kk33333333kk..',
    '....kkekkekk....',
    '.4..kkkkkkkk....',
    'k44.k111111k....',
    '.kbk11133111k...',
    '..bk11111111k...',
    '..bk12111121k...',
    '..bk12211221k...',
    '..bk22222222k...',
    '....k22kk22k....',
    '....kbbkkbbk....',
    '................',
  ],
  white_mage: [
    '.....kkkkkk.....',
    '....k113311k....',
    '...k11111111k...',
    '...k1sskkss1k...',
    '...k1ddssdd1k...',
    '.4..k113311k....',
    'k44.k111111k....',
    '.kbk11311311k...',
    '..bk11111111k...',
    '..bk12133121k...',
    '..bk12111121k...',
    '..bk22333322k...',
    '....k111111k....',
    '....k22kk22k....',
    '....kbbkkbbk....',
    '................',
  ],
  thief: [
    '................',
    '.....kkkkkk.....',
    '....k111111k....',
    '....k1sssk1k33..',
    '....k1ekke1k333.',
    '....k333333k33..',
    '.g..k113311k....',
    'kgk.k111111k.g..',
    '.kbk1211112kkgk.',
    '...k22133122kbk.',
    '....k111111k....',
    '....k12kk21k....',
    '....k22kk22k....',
    '....k11kk11k....',
    '...k222kk222k...',
    '................',
  ],
  bard: [
    '.......44.......',
    '.....kk114k.....',
    '....k111111k....',
    '...k33333333k...',
    '....ksskkssk....',
    '....kddssddk....',
    '.33.k113311k....',
    'k3wk11111111k...',
    'k3wk12133121k...',
    '.33k22111122k...',
    '....k111111k....',
    '....k12kk21k....',
    '....kwwkkwwk....',
    '....kbbkkbbk....',
    '...kbbbkkbbbk...',
    '................',
  ],
  monster: [
    '...k........k...',
    '..k4k......k4k..',
    '...k41kkkk14k...',
    '...k11111111k...',
    '..k11ek11ke11k..',
    '..k1111111111k..',
    '..k12kwwwwk21k..',
    '.k111111111111k.',
    '.k131122221131k.',
    '.k111123321111k.',
    '..k1112222111k..',
    '...k12111121k...',
    '...k12k..k21k...',
    '...k22k..k22k...',
    '..k444k..k444k..',
    '................',
  ],

  // ---- ENEMIES (facing RIGHT by default, placed on left side) ----
  enemy_slime: [
    '................',
    '................',
    '................',
    '................',
    '......kkkk......',
    '....kkcccckk....',
    '...kccwwwwcck...',
    '..kccwccccscck..',
    '..kcckcccckcck..',
    '.kccckcccckccck.',
    '.kcccccccccccck.',
    '.kccbbccccbbcck.',
    '.kbbbbbbbbbbbbk.',
    '..kkkkkkkkkkkk..',
    '................',
    '................',
  ],
  enemy_goblin: [
    '................',
    '..kk........kk..',
    '..kknkkkkkknkk..',
    '...knnnnnnnnk...',
    '....knennenk....',
    '....knnnnnnk....',
    '....knkwwknk..g.',
    '...kbbbbbbbbk.gk',
    '..kbnbbbbbbnbkgk',
    '..kbbbrrrrbbbkbk',
    '...kbbbbbbbbk...',
    '....knnkkbbk....',
    '....knnkkbbk....',
    '....kbbkkbbk....',
    '...kbbbkkbbbk...',
    '................',
  ],
  enemy_skeleton: [
    '.....kkkkkk.....',
    '....kwwwwwwk....',
    '...kwwkwwkwwk...',
    '...kwwkwwkwwk...',
    '....kwwwwwwk....',
    '.....kwkwkw.....',
    '...kkwwkkwwkk.g.',
    '..kwkwwwwwwkwkgk',
    '..kwkwiwwiwkwkgk',
    '...k.kwwwwk..kyk',
    '.....kwkkwk..kbk',
    '....kwwkkwwk....',
    '....kwk..kwk....',
    '....kwk..kwk....',
    '...kwww..wwwk...',
    '................',
  ],
  enemy_imp: [
    '...k........k...',
    '..krk......krk..',
    '...krkkkkkkrk...',
    '.kk.krrrrrrk.kk.',
    'kppkkrerrerkkppk',
    'kppkkrrrrrrkkppk',
    '.kppkrrwwrrkppk.',
    '..kk.krrrrk.kk..',
    '....krrppprk....',
    '....krrrrrrk....',
    '....krrkkrrk....',
    '...krrk..krrk...',
    '...krk....krk...',
    '..krrk....krrk..',
    '................',
    '................',
  ],
  enemy_golem: [
    '....kkkkkkkk....',
    '...kggggggggk...',
    '..kggiiiiiiiggk.',
    '..kggieggieiggk.',
    '..kgggggggggggk.',
    '.kkiiiggggiiikk.',
    'kgggiigccgiigggk',
    'kgggiigccgiigggk',
    'kggiiiggggiiiggk',
    'kggiikggggkiiggk',
    '.kk..kggggk..kk.',
    '....kggiiggk....',
    '...kggikkgigk...',
    '...kggikkiggk...',
    '..kiiiikkiiiik..',
    '................',
  ],
  enemy_wyvern: [
    'kk...........kk.',
    'krkk.......kkrk.',
    'krrrkk...kkrrrk.',
    '.krrrrkkkrrrrk..',
    '..krrrrrrrrrk...',
    '...krrererrk....',
    '..krrrrrrrrrk...',
    '..krrryyyyrrk...',
    '...krrryyrrk....',
    '....krrrrrk.....',
    '...krrk.krrk....',
    '..krrk...krrk...',
    '..kyyk...kyyk...',
    '................',
    '................',
    '................',
  ],
  boss_demon_1: [
    '..kk................kk..',
    '..krkk............kkrk..',
    '...krrkk..kkkk..kkrrk...',
    '....krrkkkppppkkkrrk....',
    '.....kkppppppppppkk.....',
    '.....kpppeeppppeepk.....',
    '.....kppppppppppppk.....',
    '....kppkwwwwwwwwkppk....',
    '..kkrrkppyyyyyyppkrrkk..',
    '.krrrrkppppppppppkrrrrk.',
    '.krrrrkpppyyyypppkrrrrk.',
    'krrrrrkpppyyyypppkrrrrrk',
    'krrrrrkppppppppppkrrrrrk',
    '.krrrrkpppkkkkpppkrrrrk.',
    '.krrrkpppk....kpppkrrrk.',
    '..kk.kpppk....kpppk.kk..',
    '.....kpppk....kpppk.....',
    '....kppppk....kppppk....',
    '....krrrrk....krrrrk....',
    '...krrrrrk....krrrrrk...',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  boss_demon_2: [
    'kkk..................kkk',
    'kppkk..............kkppk',
    'kppppkk..k....k..kkppppk',
    'kppprppkkpk..kpkkpprpppk',
    '.kppprpppppppppppprpppk.',
    '.kpppprppeeppppeepprppk.',
    '..kppprppppppppppprppk..',
    '..kppprppkwwwwkppprppk..',
    '.kpppppppyyyyyypppppppk.',
    'kppprpppyyccccyyppprpppk',
    'kppprpppyyccccyyppprpppk',
    'kpppprpppyyyyyyppprppppk',
    '.kpppprppppppppppprpppk.',
    '..kppprppkppppkppprppk..',
    '...kk.kppkppppkppk.kk...',
    '......kppk....kppk......',
    '.....kpppk....kpppk.....',
    '....kppppk....kppppk....',
    '....krrrrk....krrrrk....',
    '...krrrrrk....krrrrrk...',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
};

// Cache compiled sprite canvases for speed
const spriteCache = new Map();

function buildSpriteCanvas(jobId, paletteVariant = 0, flipX = false, tintFlash = null) {
  const key = `${jobId}_${paletteVariant}_${flipX ? 1 : 0}_${tintFlash || ''}`;
  if (spriteCache.has(key)) return spriteCache.get(key);

  const grid = SPRITE_GRIDS[jobId] || SPRITE_GRIDS.warrior;
  const h = grid.length;
  const w = grid[0].length;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const jobPalList = JOB_PALETTES[jobId];
  const jobPal = jobPalList ? jobPalList[paletteVariant % jobPalList.length] : {};

  for (let y = 0; y < h; y++) {
    const row = grid[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      let color = jobPal[ch] || BASE_COLORS[ch];
      if (!color) continue;
      if (tintFlash === 'white') color = '#ffffff';
      else if (tintFlash === 'red') color = '#ff5263';
      else if (tintFlash === 'gold') color = '#ffe56b';

      ctx.fillStyle = color;
      const drawX = flipX ? w - 1 - x : x;
      ctx.fillRect(drawX, y, 1, 1);
    }
  }

  spriteCache.set(key, canvas);
  return canvas;
}

/**
 * Draw a fighter or monster onto a Canvas 2D context with crisp pixel-art pose transforms
 */
export function drawPixelSprite(ctx, {
  jobId,
  paletteVariant = 0,
  x,
  y,
  scale = 3,
  flipX = false,
  pose = 'idle',
  time = 0,
  flash = null,
}) {
  const sprite = buildSpriteCanvas(jobId, paletteVariant, flipX, flash);
  const w = sprite.width * scale;
  const h = sprite.height * scale;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Ground shadow
  if (pose !== 'sky') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, w * 0.36, scale * 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  let dx = 0;
  let dy = 0;
  let rot = 0;
  let alpha = 1;

  if (pose === 'idle') {
    // Classic 16-bit 2-frame breathing bob
    dy = Math.floor((time * 4) % 2) === 0 ? 0 : -scale * 0.4;
  } else if (pose === 'attack') {
    dx = flipX ? scale * 2.5 : -scale * 2.5;
    dy = -scale * 0.6;
  } else if (pose === 'cast') {
    dy = -scale * (1.0 + Math.sin(time * 18) * 0.5);
    // Glowing arcane circle behind caster
    ctx.strokeStyle = 'rgba(110, 232, 255, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y - h * 0.5, w * 0.48 + Math.sin(time * 16) * 3, 0, Math.PI * 2);
    ctx.stroke();
  } else if (pose === 'hurt') {
    dx = (Math.floor(time * 40) % 2 === 0 ? -1 : 1) * scale * 1.2;
  } else if (pose === 'victory') {
    dy = -Math.abs(Math.sin(time * 8.5)) * scale * 3.2;
  } else if (pose === 'ko') {
    rot = flipX ? -Math.PI / 2 : Math.PI / 2;
    dy = -scale * 1.8;
    alpha = 0.68;
  } else if (pose === 'sky') {
    alpha = 0.25;
    dy = -scale * 28;
  }

  ctx.globalAlpha = alpha;
  ctx.translate(Math.round(x + dx), Math.round(y + dy));
  if (rot !== 0) {
    ctx.rotate(rot);
    ctx.drawImage(sprite, Math.round(-w / 2), Math.round(-h / 2), w, h);
  } else {
    ctx.drawImage(sprite, Math.round(-w / 2), Math.round(-h), w, h);
  }

  ctx.restore();
}

/**
 * Draw crisp 16-bit retro pixel battle backgrounds
 */
export function drawBattleBackground(ctx, theme, w, h, time) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  if (theme === 'castle') {
    // Demon King's Sanctum
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#17061f');
    grad.addColorStop(0.58, '#3b0c2e');
    grad.addColorStop(1, '#1c0b1f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Blood Moon stained-glass window
    ctx.fillStyle = '#a81938';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.34, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff546b';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.34, 24, 0, Math.PI * 2);
    ctx.fill();

    // Gothic Pillars
    ctx.fillStyle = '#14081c';
    for (let px = 18; px < w; px += 76) {
      ctx.fillRect(px, 0, 18, h * 0.62);
      ctx.fillStyle = '#2d153d';
      ctx.fillRect(px + 2, 0, 4, h * 0.62);
      ctx.fillStyle = '#14081c';
    }

    // Stone floor
    ctx.fillStyle = '#23142e';
    ctx.fillRect(0, h * 0.6, w, h * 0.4);
    ctx.fillStyle = '#38214a';
    for (let fy = Math.floor(h * 0.62); fy < h; fy += 14) {
      ctx.fillRect(0, fy, w, 2);
    }

    // Floating embers
    for (let i = 0; i < 16; i++) {
      const ex = ((i * 37 + time * 14) % w);
      const ey = h - ((i * 29 + time * 26) % h);
      ctx.fillStyle = i % 2 === 0 ? '#ff6947' : '#ffd952';
      ctx.fillRect(Math.floor(ex), Math.floor(ey), 2, 2);
    }
  } else if (theme === 'arena') {
    // Colosseum Arena (Tag Match)
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1b2d6b');
    grad.addColorStop(0.55, '#3b589c');
    grad.addColorStop(1, '#262133');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Colosseum Wall & Arches
    ctx.fillStyle = '#6c6882';
    ctx.fillRect(0, h * 0.3, w, h * 0.3);
    ctx.fillStyle = '#48455c';
    for (let ax = 12; ax < w; ax += 42) {
      ctx.fillRect(ax, h * 0.36, 26, h * 0.24);
      // Red/Blue tournament banners
      ctx.fillStyle = (ax / 42) % 2 === 0 ? '#d63344' : '#2e66e0';
      ctx.fillRect(ax + 8, h * 0.32, 10, 18);
      ctx.fillStyle = '#48455c';
    }

    // Sandy stone battle floor
    ctx.fillStyle = '#bfa67a';
    ctx.fillRect(0, h * 0.6, w, h * 0.4);
    ctx.fillStyle = '#a3895d';
    ctx.fillRect(0, h * 0.6, w, 4);
    ctx.fillStyle = '#d4be96';
    for (let i = 0; i < 24; i++) {
      ctx.fillRect((i * 43) % w, Math.floor(h * 0.65 + (i * 19) % (h * 0.3)), 6, 2);
    }
  } else if (theme === 'spire') {
    // Starlight Spire (The Premium Mode)
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#070b24');
    grad.addColorStop(0.6, '#182466');
    grad.addColorStop(1, '#111638');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Twinkling stars
    for (let i = 0; i < 28; i++) {
      const sx = (i * 53 + 11) % w;
      const sy = (i * 23 + 7) % Math.floor(h * 0.56);
      const bright = Math.sin(time * 4 + i) > 0;
      ctx.fillStyle = bright ? '#ffffff' : '#6f8be6';
      ctx.fillRect(sx, sy, bright ? 2 : 1, bright ? 2 : 1);
    }

    // Crystal Horizon Floor
    ctx.fillStyle = '#1b2b6b';
    ctx.fillRect(0, h * 0.6, w, h * 0.4);
    ctx.fillStyle = '#4be3ff';
    ctx.fillRect(0, h * 0.6, w, 2);
    ctx.fillStyle = '#2a4299';
    for (let x = 0; x < w; x += 28) {
      ctx.fillRect(x, h * 0.62, 14, h * 0.38);
    }
  } else {
    // Classic Emerald Plains (Solo Match & Early Demon King Quest)
    const grad = ctx.createLinearGradient(0, 0, 0, h * 0.62);
    grad.addColorStop(0, '#2a6ce0');
    grad.addColorStop(1, '#78caff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h * 0.62);

    // Drifting pixel clouds
    ctx.fillStyle = '#eef8ff';
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 95 + time * 6) % (w + 50)) - 30;
      const cy = 18 + (i % 2) * 18;
      ctx.fillRect(Math.floor(cx), cy, 28, 8);
      ctx.fillRect(Math.floor(cx) + 6, cy - 5, 16, 6);
    }

    // Distant Castle Silhouette
    ctx.fillStyle = '#476ca8';
    ctx.fillRect(w * 0.42, h * 0.32, 44, 34);
    ctx.fillRect(w * 0.40, h * 0.25, 10, 40);
    ctx.fillRect(w * 0.54, h * 0.25, 10, 40);
    ctx.fillRect(w * 0.46, h * 0.2, 14, 46);

    // Distant Hills
    ctx.fillStyle = '#2a8f58';
    ctx.fillRect(0, h * 0.5, w, h * 0.12);
    ctx.fillStyle = '#3bb565';
    ctx.fillRect(0, h * 0.58, w, h * 0.42);

    // Grass tufts & dirt battle path
    ctx.fillStyle = '#2c9652';
    ctx.fillRect(0, h * 0.58, w, 4);
    ctx.fillStyle = '#52cf76';
    for (let i = 0; i < 20; i++) {
      const gx = (i * 37 + 9) % w;
      const gy = Math.floor(h * 0.64 + (i * 23) % (h * 0.3));
      ctx.fillRect(gx, gy, 4, 2);
    }
  }

  ctx.restore();
}
