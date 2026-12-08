/**
 * Voice Fantasy Fighter Generator
 * Deterministic acoustic-to-RPG job, stats, personality, and skill mapping
 * inspired directly by Square Enix's 2010 Voice Fantasy.
 */

export const JOB_DEFINITIONS = {
  warrior: {
    id: 'warrior',
    name: 'Warrior',
    role: 'Vanguard',
    attackType: 'melee',
    skillName: 'Cross Slash',
    skillDesc: 'Heavy twin-strike cleave',
    skillType: 'heavy_phys',
    base: { hp: 145, atk: 34, def: 26, mag: 12, spd: 20, lck: 16 },
    titles: ['Iron', 'Crimson', 'Valiant', 'Steel'],
  },
  monk: {
    id: 'monk',
    name: 'Monk',
    role: 'Brawler',
    attackType: 'melee',
    skillName: 'Raging Flurry',
    skillDesc: '3-hit martial arts combo',
    skillType: 'multi_hit',
    base: { hp: 162, atk: 36, def: 20, mag: 14, spd: 24, lck: 18 },
    titles: ['Fierce', 'Thunder', 'Golden', 'Wild'],
  },
  dark_knight: {
    id: 'dark_knight',
    name: 'Dark Knight',
    role: 'Destroyer',
    attackType: 'melee',
    skillName: 'Abyssal Blade',
    skillDesc: 'Dark wave sacrificing 10% HP',
    skillType: 'dark_wave',
    base: { hp: 148, atk: 42, def: 24, mag: 22, spd: 18, lck: 14 },
    titles: ['Shadow', 'Dread', 'Obsidian', 'Vengeful'],
  },
  dragon_knight: {
    id: 'dragon_knight',
    name: 'Dragon Knight',
    role: 'Lancer',
    attackType: 'melee',
    skillName: 'Sky Jump',
    skillDesc: 'Leaps high and dives with piercing lance',
    skillType: 'sky_jump',
    base: { hp: 140, atk: 37, def: 23, mag: 18, spd: 26, lck: 18 },
    titles: ['Azure', 'Sky', 'Wyvern', 'Gale'],
  },
  paladin: {
    id: 'paladin',
    name: 'Paladin',
    role: 'Guardian',
    attackType: 'melee',
    skillName: 'Aegis Smite',
    skillDesc: 'Holy slash + self/ally shield barrier',
    skillType: 'holy_guard',
    base: { hp: 168, atk: 29, def: 34, mag: 22, spd: 17, lck: 18 },
    titles: ['Radiant', 'Silver', 'Noble', 'Dawn'],
  },
  black_mage: {
    id: 'black_mage',
    name: 'Black Mage',
    role: 'Spellcaster',
    attackType: 'magic',
    skillName: 'Flare Storm',
    skillDesc: 'Devastating elemental blast to all foes',
    skillType: 'aoe_magic',
    base: { hp: 104, atk: 14, def: 15, mag: 44, spd: 23, lck: 20 },
    titles: ['Arcane', 'Ember', 'Astral', 'Void'],
  },
  white_mage: {
    id: 'white_mage',
    name: 'White Mage',
    role: 'Healer',
    attackType: 'heal',
    skillName: 'Holy Mend',
    skillDesc: 'Restores party HP & calls light beam',
    skillType: 'party_heal',
    base: { hp: 118, atk: 14, def: 20, mag: 39, spd: 22, lck: 22 },
    titles: ['Pure', 'Serene', 'Crystal', 'Luminous'],
  },
  thief: {
    id: 'thief',
    name: 'Ninja',
    role: 'Assassin',
    attackType: 'melee',
    skillName: 'Shadow Twin',
    skillDesc: 'Lightning-fast critical double strike',
    skillType: 'crit_strike',
    base: { hp: 116, atk: 32, def: 17, mag: 18, spd: 36, lck: 30 },
    titles: ['Swift', 'Phantom', 'Silent', 'Mirage'],
  },
  bard: {
    id: 'bard',
    name: 'Voice Bard',
    role: 'Support',
    attackType: 'magic',
    skillName: 'Resonance Hymn',
    skillDesc: 'Boosts allies ATK/SPD & sonic wave',
    skillType: 'buff_wave',
    base: { hp: 122, atk: 20, def: 19, mag: 34, spd: 27, lck: 26 },
    titles: ['Melodic', 'Echo', 'Lyric', 'Harmonic'],
  },
  monster: {
    id: 'monster',
    name: 'Echo Beast',
    role: 'Wildcard',
    attackType: 'melee',
    skillName: 'Wild Rampage',
    skillDesc: 'Chaotic heavy fangs & sonic shock',
    skillType: 'wild_rampage',
    base: { hp: 156, atk: 39, def: 22, mag: 24, spd: 25, lck: 24 },
    titles: ['Feral', 'Chaos', 'Roaring', 'Mythic'],
  },
};

export const PERSONALITIES = [
  { id: 'brave', name: 'Brave', desc: 'Charges skills faster (+20% skill chance)' },
  { id: 'reckless', name: 'Reckless', desc: 'Higher critical rate, wild offense' },
  { id: 'cautious', name: 'Cautious', desc: 'Reduces incoming damage slightly' },
  { id: 'loyal', name: 'Loyal', desc: 'Prioritizes aiding or guarding partners' },
  { id: 'calm', name: 'Calm', desc: 'High accuracy & steady critical control' },
  { id: 'fierce', name: 'Fierce', desc: 'Deals +25% damage when HP is low' },
];

/**
 * Simple deterministic PRNG from voice hash seed
 */
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Determine fantasy class purely from acoustic traits (just like 2010 Voice Fantasy!)
 */
function pickJobFromVoice(voice) {
  const { pitchHz, volume, brightness, noisiness, pitchVariance, sharpness, durationSec } = voice;

  // 1. Harsh noise / cough / wild roar -> Monster / Beast!
  if (noisiness > 0.66 && volume > 0.35) {
    return 'monster';
  }

  // 2. Expressive singing / strong pitch vibrato -> Voice Bard!
  if (pitchVariance > 0.34 && noisiness < 0.5) {
    return 'bard';
  }

  // 3. Soft & high-pitched -> White Mage (smooth) or Black Mage (sharper/brighter)
  if (pitchHz >= 310) {
    if (volume < 0.32) {
      return brightness < 0.32 ? 'white_mage' : 'black_mage';
    }
    if (durationSec < 0.62 && sharpness > 0.32) {
      return 'thief';
    }
    return volume > 0.56 ? 'dragon_knight' : 'black_mage';
  }

  // 4. Very deep pitch -> Dark Knight (gritty/loud) or Warrior / Monk
  if (pitchHz <= 158) {
    if (noisiness > 0.38 || brightness > 0.34) {
      return 'dark_knight';
    }
    if (volume > 0.62 && sharpness > 0.35) {
      return 'monk';
    }
    return 'warrior';
  }

  // 5. Balanced mid-range voice (159 - 309 Hz)
  if (volume < 0.28) {
    return pitchHz > 235 ? 'white_mage' : 'paladin';
  }
  if (volume > 0.66) {
    return sharpness > 0.38 ? 'monk' : 'warrior';
  }
  if (durationSec < 0.58) {
    return 'thief';
  }
  if (pitchHz >= 220 && brightness < 0.42) {
    return 'dragon_knight';
  }
  if (brightness < 0.3) {
    return 'paladin';
  }
  return 'warrior';
}

/**
 * Generate a complete Fighter object from a VoiceProfile
 */
export function generateFighterFromVoice(voice, defaultName = 'Voice Hero') {
  const rng = seededRandom(voice.seed || Math.floor(Math.random() * 999999));
  const jobId = pickJobFromVoice(voice);
  const job = JOB_DEFINITIONS[jobId];

  // Expressive vocal energy + harmonic clarity determine Level (Lv. 12 - Lv. 50) & Rank
  const expressionScore =
    voice.volume * 0.34 +
    (1 - Math.abs(voice.pitchHz - 260) / 500) * 0.14 +
    voice.pitchVariance * 0.24 +
    voice.sharpness * 0.18 +
    rng() * 0.25;

  const normalizedPower = Math.max(0.15, Math.min(1.0, expressionScore));
  const level = Math.max(10, Math.min(50, Math.round(14 + normalizedPower * 34)));

  // Rank badge
  let rank = 'C';
  if (level >= 42) rank = 'S';
  else if (level >= 32) rank = 'A';
  else if (level >= 22) rank = 'B';

  // Scale stats gently with level so matches remain exciting even across rank gaps
  const lvScale = 0.84 + (level / 50) * 0.42;
  const jitter = () => 0.92 + rng() * 0.16;

  const maxHp = Math.round(job.base.hp * lvScale * jitter());
  const atk = Math.round(job.base.atk * lvScale * jitter());
  const def = Math.round(job.base.def * lvScale * jitter());
  const mag = Math.round(job.base.mag * lvScale * jitter());
  const spd = Math.round(job.base.spd * (0.9 + (level / 50) * 0.25) * jitter());
  const lck = Math.round(job.base.lck * lvScale * jitter());

  // Personality selection influenced by voice traits
  let personalityIndex = Math.floor(rng() * PERSONALITIES.length);
  if (voice.volume > 0.72) personalityIndex = rng() < 0.55 ? 0 : 1; // Brave or Reckless
  else if (voice.volume < 0.25) personalityIndex = rng() < 0.55 ? 2 : 4; // Cautious or Calm
  else if (jobId === 'white_mage' || jobId === 'paladin') personalityIndex = 3; // Loyal
  else if (jobId === 'dark_knight' || jobId === 'monster') personalityIndex = 5; // Fierce
  const personality = PERSONALITIES[personalityIndex];

  const paletteVariant = (voice.seed >>> 3) % 4;
  const titlePrefix = job.titles[(voice.seed >>> 7) % job.titles.length];

  // Tag the voice profile with this job so playVoiceCry automatically applies class-specific DSP tuning!
  const tunedVoice = { ...voice, jobId };

  return {
    id: `f_${Date.now()}_${Math.floor(rng() * 10000)}`,
    name: defaultName,
    title: `${titlePrefix} ${job.name}`,
    jobId,
    job,
    level,
    rank,
    personality,
    paletteVariant,
    stats: { maxHp, atk, def, mag, spd, lck },
    voice: tunedVoice,
    isEnemy: false,
  };
}

/**
 * Create Monster / Boss Enemy definitions for Demon King & The Premium Mode
 */
export function createEnemyUnit(enemyKey, levelScale = 1.0, customName = null) {
  const templates = {
    slime: {
      name: 'Echo Slime',
      spriteKey: 'enemy_slime',
      attackType: 'melee',
      skillName: 'Acid Bounce',
      skillType: 'heavy_phys',
      base: { hp: 92, atk: 22, def: 14, mag: 14, spd: 18, lck: 10 },
      score: 120,
      voicePitch: 360,
    },
    goblin: {
      name: 'Goblin Scout',
      spriteKey: 'enemy_goblin',
      attackType: 'melee',
      skillName: 'Sneak Stab',
      skillType: 'crit_strike',
      base: { hp: 105, atk: 26, def: 16, mag: 10, spd: 23, lck: 16 },
      score: 160,
      voicePitch: 290,
    },
    skeleton: {
      name: 'Bone Knight',
      spriteKey: 'enemy_skeleton',
      attackType: 'melee',
      skillName: 'Rattle Cleave',
      skillType: 'heavy_phys',
      base: { hp: 128, atk: 30, def: 22, mag: 12, spd: 19, lck: 14 },
      score: 220,
      voicePitch: 195,
    },
    imp: {
      name: 'Flame Imp',
      spriteKey: 'enemy_imp',
      attackType: 'magic',
      skillName: 'Ember Rain',
      skillType: 'aoe_magic',
      base: { hp: 96, atk: 16, def: 15, mag: 33, spd: 25, lck: 18 },
      score: 240,
      voicePitch: 440,
    },
    golem: {
      name: 'Iron Golem',
      spriteKey: 'enemy_golem',
      attackType: 'melee',
      skillName: 'Quake Slam',
      skillType: 'aoe_phys',
      base: { hp: 180, atk: 35, def: 30, mag: 12, spd: 13, lck: 10 },
      score: 320,
      voicePitch: 105,
    },
    wyvern: {
      name: 'Crimson Wyvern',
      spriteKey: 'enemy_wyvern',
      attackType: 'magic',
      skillName: 'Dragon Breath',
      skillType: 'aoe_magic',
      base: { hp: 165, atk: 34, def: 24, mag: 36, spd: 25, lck: 18 },
      score: 400,
      voicePitch: 155,
    },
    demon_king_1: {
      name: 'DEMON KING',
      spriteKey: 'boss_demon_1',
      attackType: 'melee',
      skillName: 'Hellfire Sword',
      skillType: 'aoe_phys',
      base: { hp: 270, atk: 39, def: 25, mag: 34, spd: 21, lck: 18 },
      score: 1000,
      isBoss: true,
      hasPhase2: true,
      voicePitch: 95,
    },
    demon_king_2: {
      name: 'TRUE DEMON LORD',
      spriteKey: 'boss_demon_2',
      attackType: 'magic',
      skillName: 'Abyssal Cataclysm',
      skillType: 'aoe_magic',
      base: { hp: 340, atk: 44, def: 27, mag: 45, spd: 24, lck: 22 },
      score: 2500,
      isBoss: true,
      hasPhase2: false,
      voicePitch: 80,
    },
  };

  const t = templates[enemyKey] || templates.slime;
  const lv = Math.max(8, Math.round(16 * levelScale));

  return {
    id: `e_${enemyKey}_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
    name: customName || t.name,
    title: t.name,
    jobId: t.spriteKey,
    job: {
      id: t.spriteKey,
      name: t.isBoss ? 'Boss' : 'Monster',
      attackType: t.attackType,
      skillName: t.skillName,
      skillType: t.skillType,
    },
    level: lv,
    rank: t.isBoss ? 'S' : 'B',
    personality: PERSONALITIES[0],
    paletteVariant: 0,
    stats: {
      maxHp: Math.round(t.base.hp * levelScale),
      atk: Math.round(t.base.atk * levelScale),
      def: Math.round(t.base.def * levelScale),
      mag: Math.round(t.base.mag * levelScale),
      spd: Math.round(t.base.spd * (0.92 + levelScale * 0.08)),
      lck: Math.round(t.base.lck * levelScale),
    },
    scoreValue: Math.round(t.score * levelScale),
    isEnemy: true,
    isBoss: !!t.isBoss,
    hasPhase2: !!t.hasPhase2,
    enemyPitch: t.voicePitch,
    voice: null,
  };
}
