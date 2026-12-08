/**
 * FOICE VANTASY — Hyper 5-Channel 16-Bit Chiptune & FM Synth Engine
 * Features:
 *  - Lead synth with vibrato LFO, detuned twin-chorus & FM metallic modulation
 *  - Rapid 32nd/64th-note NES/C64 arpeggiator
 *  - Full 8-bit Drum Machine (Kick, Snare, Hi-Hat, Open Hat, Tom Fills)
 *  - 64-step multi-section JRPG soundtracks (Title, Battle, Demon King Boss)
 *  - ⚡ CRAZY MODE (Turbo 1.28x tempo, breakbeat fills, FM shreds, glitch dives!)
 */

import { getAudioContext, getAudioOutputNode, setVoiceVolume } from './voiceAnalyzer.js';

const AUDIO_SETTINGS_KEY = 'foice_vantasy_audio_settings';

const NOTE_FREQ = {
  E2: 82.41, F2: 87.31, Fs2: 92.5, G2: 98.0, Ab2: 103.83, A2: 110.0, Bb2: 116.54, B2: 123.47,
  C3: 130.81, Cs3: 138.59, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185.0, G3: 196.0, Ab3: 207.65, A3: 220.0, Bb3: 233.08, B3: 246.94,
  C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.0, Ab4: 415.3, A4: 440.0, Bb4: 466.16, B4: 493.88,
  C5: 523.25, Cs5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, Ab5: 830.61, A5: 880.0, Bb5: 932.33, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98,
};

class ChiptuneEngine {
  constructor() {
    this.muted = false;
    this.sfxVolume = 1.2;    // 0.0 to 2.0
    this.bgmVolume = 1.0;    // 0.0 to 2.0
    this.voiceVolume = 1.3;  // 0.0 to 2.0
    this.crazyMode = false;  // User-togglable HYPER OVERDRIVE mode!
    this.tempOverdrive = false; // Automatic hype boost (e.g. Demon King Form 2)

    this.bgmTimer = null;
    this.currentTrack = null;
    this.stepIndex = 0;
    this.noiseBuffer = null;
    this.loadSettings();
  }

  loadSettings() {
    try {
      const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (typeof saved.muted === 'boolean') this.muted = saved.muted;
        if (typeof saved.sfxVolume === 'number') this.sfxVolume = Math.max(0, Math.min(2, saved.sfxVolume));
        if (typeof saved.bgmVolume === 'number') this.bgmVolume = Math.max(0, Math.min(2, saved.bgmVolume));
        if (typeof saved.voiceVolume === 'number') this.voiceVolume = Math.max(0, Math.min(2, saved.voiceVolume));
        if (typeof saved.crazyMode === 'boolean') this.crazyMode = saved.crazyMode;
      }
    } catch (_) {
      // ignore storage errors
    }
    setVoiceVolume(this.voiceVolume);
  }

  saveSettings() {
    try {
      localStorage.setItem(
        AUDIO_SETTINGS_KEY,
        JSON.stringify({
          muted: this.muted,
          sfxVolume: this.sfxVolume,
          bgmVolume: this.bgmVolume,
          voiceVolume: this.voiceVolume,
          crazyMode: this.crazyMode,
        })
      );
    } catch (_) {
      // ignore
    }
  }

  getSettings() {
    return {
      muted: this.muted,
      sfxVolume: this.sfxVolume,
      bgmVolume: this.bgmVolume,
      voiceVolume: this.voiceVolume,
      crazyMode: this.crazyMode,
    };
  }

  isOverdrive() {
    return this.crazyMode || this.tempOverdrive;
  }

  setCrazyMode(val) {
    this.crazyMode = !!val;
    this.saveSettings();
    this.restartCurrentBgm();
  }

  toggleCrazyMode() {
    this.setCrazyMode(!this.crazyMode);
    return this.crazyMode;
  }

  setTempOverdrive(val) {
    const next = !!val;
    if (this.tempOverdrive === next) return;
    this.tempOverdrive = next;
    this.restartCurrentBgm();
  }

  restartCurrentBgm() {
    if (this.currentTrack && this.bgmTimer) {
      const track = this.currentTrack;
      const savedStep = this.stepIndex;
      this.stopBgm();
      this.currentTrack = null;
      this.playBgm(track);
      this.stepIndex = savedStep;
    }
  }

  setSfxVolume(val) {
    this.sfxVolume = Math.max(0, Math.min(2, Number(val) || 0));
    this.saveSettings();
  }

  setBgmVolume(val) {
    this.bgmVolume = Math.max(0, Math.min(2, Number(val) || 0));
    this.saveSettings();
  }

  setVoiceVolume(val) {
    this.voiceVolume = Math.max(0, Math.min(2, Number(val) || 0));
    setVoiceVolume(this.voiceVolume);
    this.saveSettings();
  }

  setMuted(val) {
    this.muted = !!val;
    this.saveSettings();
    if (this.muted) {
      this.stopBgm();
    } else if (this.currentTrack) {
      const track = this.currentTrack;
      this.currentTrack = null;
      this.playBgm(track);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  getChannelScale(channel) {
    if (this.muted) return 0;
    const chVol = channel === 'bgm' ? this.bgmVolume : this.sfxVolume;
    return chVol <= 0.001 ? 0 : chVol;
  }

  getSharedNoiseBuffer(ctx) {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Slight LFSR-like stepped retro 8-bit noise texture!
    let hold = 0;
    for (let i = 0; i < len; i++) {
      if (i % 3 === 0) hold = Math.random() * 2 - 1;
      data[i] = hold;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /**
   * Core Retro Oscillator with optional Vibrato LFO, Pitch Glide, Detuned Chorus & FM Synthesis
   */
  tone({
    freq = 440,
    freqEnd = null,
    type = 'square',
    duration = 0.12,
    delay = 0,
    vol = 0.14,
    channel = 'sfx',
    vibratoHz = 0,
    vibratoDepth = 0,
    detuneCents = 0,
    fmRatio = 0,
    fmIndex = 0,
  }) {
    const chScale = this.getChannelScale(channel);
    if (!chScale) return;

    const ctx = getAudioContext();
    const outNode = getAudioOutputNode();
    const now = ctx.currentTime + delay;
    const scaledVol = Math.min(1.15, vol * 2.35 * chScale);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (detuneCents) {
      osc.detune.setValueAtTime(detuneCents, now);
    }
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);
    }

    // Optional Vibrato LFO for expressive 16-bit SNES leads!
    let lfo = null;
    if (vibratoHz > 0 && vibratoDepth > 0) {
      lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(vibratoHz, now);
      lfoGain.gain.setValueAtTime(vibratoDepth, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(now);
      lfo.stop(now + duration + 0.03);
    }

    // Optional FM Modulator (Sega Genesis / YM2612 metallic brass & bell punch!)
    let fmOsc = null;
    if (fmRatio > 0 && fmIndex > 0) {
      fmOsc = ctx.createOscillator();
      const fmGain = ctx.createGain();
      fmOsc.type = 'sine';
      fmOsc.frequency.setValueAtTime(freq * fmRatio, now);
      fmGain.gain.setValueAtTime(fmIndex, now);
      fmGain.gain.exponentialRampToValueAtTime(Math.max(1, fmIndex * 0.12), now + duration);
      fmOsc.connect(fmGain);
      fmGain.connect(osc.frequency);
      fmOsc.start(now);
      fmOsc.stop(now + duration + 0.03);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaledVol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(outNode);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  /**
   * Retro Stepped 8-Bit Noise Channel
   */
  noise({ duration = 0.1, delay = 0, vol = 0.12, cutoff = 1800, filterType = 'bandpass', channel = 'sfx' }) {
    const chScale = this.getChannelScale(channel);
    if (!chScale) return;

    const ctx = getAudioContext();
    const outNode = getAudioOutputNode();
    const now = ctx.currentTime + delay;

    const src = ctx.createBufferSource();
    src.buffer = this.getSharedNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(cutoff, now);

    const scaledVol = Math.min(1.15, vol * 2.35 * chScale);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(scaledVol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(outNode);
    src.start(now, Math.random() * 0.15, duration + 0.02);
  }

  /**
   * Blistering NES/C64 Chiptune Arpeggio Burst
   */
  arpBurst({ notes, stepSec = 0.032, type = 'square', vol = 0.06, delay = 0, channel = 'bgm', fmIndex = 0 }) {
    notes.forEach((n, idx) => {
      const f = typeof n === 'number' ? n : NOTE_FREQ[n];
      if (!f) return;
      this.tone({
        freq: f,
        type,
        duration: stepSec * 1.15,
        delay: delay + idx * stepSec,
        vol,
        channel,
        fmRatio: fmIndex ? 2 : 0,
        fmIndex,
      });
    });
  }

  // ---- 8-Bit Drum Machine ----
  drumKick(delay = 0, vol = 0.12, channel = 'bgm') {
    this.tone({ freq: 165, freqEnd: 38, type: 'triangle', duration: 0.11, delay, vol: vol * 1.35, channel });
    this.tone({ freq: 95, freqEnd: 32, type: 'sine', duration: 0.12, delay, vol, channel });
    this.noise({ duration: 0.018, delay, vol: vol * 0.45, cutoff: 1400, channel });
  }

  drumSnare(delay = 0, vol = 0.095, channel = 'bgm') {
    this.noise({ duration: 0.11, delay, vol: vol * 1.15, cutoff: 2900, filterType: 'highpass', channel });
    this.tone({ freq: 230, freqEnd: 115, type: 'triangle', duration: 0.065, delay, vol: vol * 0.9, channel });
  }

  drumHat(delay = 0, open = false, vol = 0.045, channel = 'bgm') {
    this.noise({
      duration: open ? 0.13 : 0.032,
      delay,
      vol: open ? vol * 1.25 : vol,
      cutoff: 7200,
      filterType: 'highpass',
      channel,
    });
  }

  drumTom(pitchHz = 180, delay = 0, vol = 0.09, channel = 'bgm') {
    this.tone({ freq: pitchHz * 1.35, freqEnd: pitchHz * 0.55, type: 'triangle', duration: 0.11, delay, vol: vol * 1.1, channel });
    this.tone({ freq: pitchHz, freqEnd: pitchHz * 0.5, type: 'square', duration: 0.07, delay, vol: vol * 0.35, channel });
  }

  // =========================================================================
  // WILDLY UPGRADED UI, SUMMON & BATTLE SFX
  // =========================================================================
  cursor() {
    this.tone({ freq: 780, freqEnd: 980, type: 'square', duration: 0.04, vol: 0.075 });
  }

  confirm() {
    this.arpBurst({ notes: ['D5', 'F5', 'A5', 'D6'], stepSec: 0.035, type: 'square', vol: 0.09, channel: 'sfx' });
  }

  cancel() {
    this.tone({ freq: 380, freqEnd: 150, type: 'sawtooth', duration: 0.13, vol: 0.09 });
    this.tone({ freq: 260, freqEnd: 110, type: 'square', duration: 0.13, delay: 0.03, vol: 0.07 });
  }

  summonStart() {
    this.arpBurst({ notes: ['C4', 'E4', 'G4', 'B4', 'C5', 'E5'], stepSec: 0.028, type: 'triangle', vol: 0.11, channel: 'sfx' });
  }

  summonReveal(rank = 'B') {
    if (rank === 'S') {
      // LEGENDARY S-RANK JACKPOT EXPLOSION!
      this.drumSnare(0.0, 0.11, 'sfx');
      this.drumSnare(0.07, 0.11, 'sfx');
      this.drumSnare(0.14, 0.13, 'sfx');
      this.drumKick(0.22, 0.16, 'sfx');
      this.arpBurst({
        notes: ['C5', 'E5', 'G5', 'B5', 'C6', 'D6', 'E6', 'G6'],
        stepSec: 0.038,
        type: 'square',
        vol: 0.11,
        delay: 0.2,
        channel: 'sfx',
        fmIndex: 180,
      });
      this.tone({ freq: NOTE_FREQ.C5, type: 'sawtooth', duration: 0.55, delay: 0.22, vol: 0.1, vibratoHz: 7, vibratoDepth: 8 });
      this.tone({ freq: NOTE_FREQ.G5, type: 'square', duration: 0.55, delay: 0.22, vol: 0.09, detuneCents: 9 });
      this.tone({ freq: NOTE_FREQ.C4, type: 'triangle', duration: 0.55, delay: 0.22, vol: 0.12 });
    } else if (rank === 'A') {
      this.drumKick(0, 0.13, 'sfx');
      this.arpBurst({
        notes: ['A4', 'Cs5', 'E5', 'A5', 'Cs5', 'E5', 'A5'],
        stepSec: 0.042,
        type: 'square',
        vol: 0.1,
        channel: 'sfx',
        fmIndex: 90,
      });
    } else {
      const notes = ['G4', 'B4', 'D5', 'G5'];
      notes.forEach((n, idx) => {
        this.tone({ freq: NOTE_FREQ[n], type: 'square', duration: 0.16, delay: idx * 0.055, vol: 0.1 });
        this.tone({ freq: NOTE_FREQ[n] * 0.5, type: 'triangle', duration: 0.18, delay: idx * 0.055, vol: 0.09 });
      });
    }
  }

  slash() {
    this.noise({ duration: 0.09, vol: 0.14, cutoff: 3400, filterType: 'highpass' });
    this.tone({ freq: 880, freqEnd: 130, type: 'sawtooth', duration: 0.11, vol: 0.11, fmRatio: 2.5, fmIndex: 140 });
    this.tone({ freq: 620, freqEnd: 110, type: 'square', duration: 0.09, delay: 0.025, vol: 0.08 });
  }

  crit() {
    // HYPER ANIME CRITICAL SHRED!
    this.drumKick(0, 0.18, 'sfx');
    this.noise({ duration: 0.18, vol: 0.18, cutoff: 3800, filterType: 'bandpass' });
    this.tone({ freq: 1480, freqEnd: 140, type: 'sawtooth', duration: 0.17, vol: 0.13, fmRatio: 3, fmIndex: 280 });
    this.arpBurst({
      notes: ['E5', 'G5', 'B5', 'E6'],
      stepSec: 0.026,
      type: 'square',
      vol: 0.11,
      delay: 0.04,
      channel: 'sfx',
    });
  }

  hit() {
    this.drumKick(0, 0.14, 'sfx');
    this.noise({ duration: 0.09, vol: 0.14, cutoff: 820 });
    this.tone({ freq: 195, freqEnd: 48, type: 'sawtooth', duration: 0.12, vol: 0.13 });
  }

  magicCast() {
    // Swirling crystal vortex arpeggio
    const notes = ['C5', 'Eb5', 'G5', 'B5', 'C6', 'G5', 'Eb5', 'C6'];
    this.arpBurst({ notes, stepSec: 0.03, type: 'triangle', vol: 0.11, channel: 'sfx', fmIndex: 120 });
    this.arpBurst({ notes, stepSec: 0.03, type: 'square', vol: 0.06, delay: 0.015, channel: 'sfx' });
  }

  fireball() {
    this.drumKick(0, 0.16, 'sfx');
    this.noise({ duration: 0.3, vol: 0.18, cutoff: 850 });
    this.tone({ freq: 340, freqEnd: 52, type: 'sawtooth', duration: 0.28, vol: 0.14, fmRatio: 1.5, fmIndex: 220 });
    // Crackling ember pops
    [0.06, 0.13, 0.19].forEach((d, i) => {
      this.tone({ freq: 720 + i * 240, freqEnd: 220, type: 'square', duration: 0.045, delay: d, vol: 0.07 });
    });
  }

  heal() {
    const arp = ['C5', 'E5', 'G5', 'B5', 'C6', 'E6', 'G6'];
    this.arpBurst({ notes: arp, stepSec: 0.042, type: 'sine', vol: 0.13, channel: 'sfx' });
    this.arpBurst({ notes: arp, stepSec: 0.042, type: 'triangle', vol: 0.08, delay: 0.02, channel: 'sfx' });
  }

  buff() {
    this.arpBurst({
      notes: ['G4', 'B4', 'D5', 'G5', 'B5', 'D6'],
      stepSec: 0.038,
      type: 'square',
      vol: 0.1,
      channel: 'sfx',
      fmIndex: 90,
    });
  }

  jump() {
    // Soaring Dragoon whistle-whoosh!
    this.tone({ freq: 210, freqEnd: 1380, type: 'square', duration: 0.22, vol: 0.12, vibratoHz: 18, vibratoDepth: 20 });
    this.noise({ duration: 0.16, vol: 0.09, cutoff: 2600, filterType: 'highpass' });
  }

  ko() {
    this.tone({ freq: 380, freqEnd: 46, type: 'sawtooth', duration: 0.42, vol: 0.14, fmRatio: 2.2, fmIndex: 180 });
    this.tone({ freq: 290, freqEnd: 38, type: 'square', duration: 0.42, delay: 0.04, vol: 0.1 });
    this.noise({ duration: 0.28, delay: 0.06, vol: 0.13, cutoff: 520 });
  }

  monsterRoar(pitchHz = 140) {
    this.tone({
      freq: pitchHz * 1.25,
      freqEnd: pitchHz * 0.55,
      type: 'sawtooth',
      duration: 0.28,
      vol: 0.12,
      fmRatio: 1.41,
      fmIndex: 210,
    });
    this.noise({ duration: 0.22, vol: 0.1, cutoff: pitchHz * 4 });
  }

  bossTransform() {
    // APOCALYPTIC 8-BIT BOSS SIREN + FM THUNDER!
    for (let i = 0; i < 6; i++) {
      this.tone({
        freq: i % 2 === 0 ? 185 : 260,
        freqEnd: i % 2 === 0 ? 310 : 140,
        type: 'sawtooth',
        duration: 0.15,
        delay: i * 0.12,
        vol: 0.13,
        fmRatio: 2.7,
        fmIndex: 320,
      });
      this.drumTom(220 - i * 18, i * 0.12, 0.12, 'sfx');
    }
    this.drumKick(0.72, 0.2, 'sfx');
    this.noise({ duration: 0.55, delay: 0.68, vol: 0.18, cutoff: 750 });
  }

  victoryFanfare() {
    // Full multi-voice 16-bit orchestrated JRPG Victory Fanfare!
    this.drumSnare(0.0, 0.1, 'sfx');
    this.drumSnare(0.14, 0.1, 'sfx');
    this.drumSnare(0.28, 0.11, 'sfx');
    this.drumKick(0.42, 0.16, 'sfx');
    this.drumKick(1.78, 0.18, 'sfx');

    const fanfare = [
      { n: 'C5', h: 'G4', b: 'C3', d: 0.11, t: 0.0 },
      { n: 'C5', h: 'G4', b: 'C3', d: 0.11, t: 0.14 },
      { n: 'C5', h: 'G4', b: 'C3', d: 0.11, t: 0.28 },
      { n: 'C5', h: 'E4', b: 'C3', d: 0.34, t: 0.42 },
      { n: 'Ab4', h: 'Eb4', b: 'Ab2', d: 0.3, t: 0.78 },
      { n: 'Bb4', h: 'F4', b: 'Bb2', d: 0.3, t: 1.1 },
      { n: 'C5', h: 'G4', b: 'C3', d: 0.18, t: 1.42 },
      { n: 'Bb4', h: 'F4', b: 'Bb2', d: 0.14, t: 1.62 },
      { n: 'C5', h: 'E5', b: 'C3', d: 0.65, t: 1.78, vib: true },
    ];

    fanfare.forEach((ev) => {
      this.tone({
        freq: NOTE_FREQ[ev.n],
        type: 'square',
        duration: ev.d,
        delay: ev.t,
        vol: 0.12,
        vibratoHz: ev.vib ? 6.5 : 0,
        vibratoDepth: ev.vib ? 9 : 0,
      });
      this.tone({
        freq: NOTE_FREQ[ev.h],
        type: 'sawtooth',
        duration: ev.d,
        delay: ev.t,
        vol: 0.08,
        detuneCents: 7,
      });
      this.tone({
        freq: NOTE_FREQ[ev.b],
        type: 'triangle',
        duration: ev.d * 1.05,
        delay: ev.t,
        vol: 0.12,
      });
    });

    // Sparkling finale arpeggio!
    this.arpBurst({
      notes: ['C5', 'E5', 'G5', 'C6', 'E6', 'G6'],
      stepSec: 0.04,
      type: 'triangle',
      vol: 0.1,
      delay: 1.82,
      channel: 'sfx',
    });
  }

  defeatJingle() {
    const notes = ['G4', 'Fs4', 'F4', 'E4', 'Eb4', 'C4'];
    notes.forEach((n, i) => {
      this.tone({
        freq: NOTE_FREQ[n],
        type: 'triangle',
        duration: 0.28,
        delay: i * 0.22,
        vol: 0.12,
        vibratoHz: 5,
        vibratoDepth: 6,
      });
      this.tone({
        freq: NOTE_FREQ[n] * 0.5,
        type: 'sawtooth',
        duration: 0.26,
        delay: i * 0.22,
        vol: 0.06,
      });
    });
  }

  /**
   * Surprise Sound Test Button! Fires a wild random 16-bit synth stunt every click!
   */
  playRandomCrazySfx() {
    const stunts = [
      // 1. Hyper Laser Shred
      () => {
        this.arpBurst({
          notes: ['E5', 'G5', 'B5', 'E6', 'D6', 'B5', 'G5', 'E6'],
          stepSec: 0.028,
          type: 'sawtooth',
          vol: 0.12,
          channel: 'sfx',
          fmIndex: 240,
        });
        this.drumKick(0, 0.18, 'sfx');
      },
      // 2. 8-Bit Breakbeat Drum Solo!
      () => {
        this.drumKick(0.0, 0.16, 'sfx');
        this.drumSnare(0.09, 0.13, 'sfx');
        this.drumKick(0.18, 0.16, 'sfx');
        this.drumTom(280, 0.26, 0.13, 'sfx');
        this.drumTom(210, 0.34, 0.13, 'sfx');
        this.drumTom(145, 0.42, 0.14, 'sfx');
        this.drumSnare(0.5, 0.15, 'sfx');
        this.drumHat(0.5, true, 0.12, 'sfx');
      },
      // 3. S-Rank Jackpot Rainbow!
      () => this.summonReveal('S'),
      // 4. Demon King Siren Blast!
      () => this.bossTransform(),
      // 5. Warp-Speed Coin Power-Up
      () => {
        this.arpBurst({
          notes: ['C5', 'G5', 'C6', 'E6', 'G6', 'E6', 'G6'],
          stepSec: 0.032,
          type: 'square',
          vol: 0.12,
          channel: 'sfx',
          fmIndex: 140,
        });
      },
      // 6. Glitch Pitch-Dive Cannon
      () => {
        this.tone({ freq: 1600, freqEnd: 65, type: 'sawtooth', duration: 0.34, vol: 0.13, fmRatio: 3.5, fmIndex: 420 });
        this.tone({ freq: 1200, freqEnd: 95, type: 'square', duration: 0.34, delay: 0.04, vol: 0.1 });
        this.drumKick(0.3, 0.18, 'sfx');
      },
    ];
    const fn = stunts[Math.floor(Math.random() * stunts.length)];
    fn();
  }

  // =========================================================================
  // 5-CHANNEL 64-STEP MULTI-SECTION CHIPTUNE BGM SEQUENCER
  // =========================================================================
  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  playBgm(trackName) {
    if (this.currentTrack === trackName && this.bgmTimer) return;
    this.stopBgm();
    this.currentTrack = trackName;
    this.stepIndex = 0;

    if (this.muted) return;

    const tracks = {
      // ---- 1. TITLE: Shimmering Crystal Prelude -> Heroic Anthem (64 steps) ----
      title: {
        tempoMs: 145,
        leadType: 'triangle',
        leadVol: 0.085,
        bassVol: 0.075,
        arpVol: 0.045,
        lead: [
          'C5', 'E5', 'G5', 'B5', 'C6', 'B5', 'G5', 'E5',
          'A4', 'C5', 'E5', 'G5', 'A5', 'G5', 'E5', 'C5',
          'F4', 'A4', 'C5', 'E5', 'F5', 'E5', 'C5', 'A4',
          'G4', 'B4', 'D5', 'F5', 'G5', 'F5', 'D5', 'B4',
          // Section B: Soaring Crystal Theme!
          'E5', null, 'G5', 'C6', 'B5', null, 'G5', null,
          'A5', null, 'G5', 'E5', 'D5', null, 'C5', null,
          'F5', null, 'A5', 'G5', 'E5', null, 'C5', 'E5',
          'D5', 'E5', 'F5', 'G5', 'B5', null, 'G5', null,
        ],
        harmony: [
          null, null, null, null, 'G4', null, null, null,
          null, null, null, null, 'E4', null, null, null,
          null, null, null, null, 'C4', null, null, null,
          null, null, null, null, 'D4', null, null, null,
          'C5', null, 'E5', 'G5', 'G5', null, 'D5', null,
          'F5', null, 'E5', 'C5', 'B4', null, 'G4', null,
          'C5', null, 'F5', 'D5', 'C5', null, 'G4', 'C5',
          'B4', 'C5', 'D5', 'D5', 'G5', null, 'D5', null,
        ],
        bass: [
          'C3', null, 'G3', null, 'C3', null, 'G3', null,
          'A2', null, 'E3', null, 'A2', null, 'E3', null,
          'F2', null, 'C3', null, 'F2', null, 'C3', null,
          'G2', null, 'D3', null, 'G2', null, 'D3', 'G3',
          'C3', 'C3', 'G3', 'C3', 'G2', 'G2', 'D3', 'G2',
          'A2', 'A2', 'E3', 'A2', 'E2', 'E2', 'B2', 'E2',
          'F2', 'F2', 'C3', 'F2', 'C3', 'C3', 'G3', 'C3',
          'G2', 'A2', 'B2', 'C3', 'D3', 'G2', 'B2', 'D3',
        ],
        chords: [
          ['C4', 'E4', 'G4'], ['A3', 'C4', 'E4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4'],
          ['C4', 'E4', 'G4'], ['A3', 'C4', 'E4'], ['F3', 'A3', 'C4'], ['G3', 'B3', 'D4'],
        ],
        // K = kick, S = snare, H = hat, O = open hat
        drums: 'H.H.H.H.H.H.H.O.H.H.H.H.H.H.H.O.K.H.S.H.K.H.S.O.K.H.S.H.K.K.S.O.',
      },

      // ---- 2. BATTLE: Hyper JRPG Heroic Anthem (64 steps, A/B Sections!) ----
      battle: {
        tempoMs: 120,
        leadType: 'square',
        leadVol: 0.082,
        bassVol: 0.095,
        arpVol: 0.048,
        lead: [
          // Section A: Driving Riff
          'E5', 'G5', 'A5', 'B5', 'C6', null, 'B5', 'A5',
          'G5', 'E5', 'D5', 'E5', 'G5', null, 'E5', null,
          'A5', 'B5', 'C6', 'D6', 'E6', null, 'D6', 'C6',
          'B5', 'A5', 'G5', 'A5', 'B5', null, 'G5', 'Fs5',
          // Section B: Heroic Climactic Chorus!
          'E5', null, 'B5', null, 'A5', 'G5', 'Fs5', 'G5',
          'A5', null, 'C6', null, 'B5', 'A5', 'G5', 'Fs5',
          'G5', 'A5', 'B5', 'C6', 'D6', 'C6', 'B5', 'A5',
          'B5', null, 'E6', null, 'D6', 'B5', 'A5', 'G5',
        ],
        harmony: [
          'B4', 'D5', 'E5', 'G5', 'A5', null, 'G5', 'E5',
          'D5', 'B4', 'A4', 'B4', 'D5', null, 'B4', null,
          'E5', 'G5', 'A5', 'B5', 'C6', null, 'B5', 'A5',
          'G5', 'Fs5', 'E5', 'Fs5', 'G5', null, 'E5', 'D5',
          'B4', null, 'G5', null, 'Fs5', 'E5', 'D5', 'E5',
          'E5', null, 'A5', null, 'G5', 'Fs5', 'E5', 'D5',
          'D5', 'E5', 'G5', 'A5', 'B5', 'A5', 'G5', 'Fs5',
          'G5', null, 'B5', null, 'B5', 'G5', 'Fs5', 'E5',
        ],
        bass: [
          'E3', 'E3', 'E4', 'E3', 'A3', 'A3', 'G3', 'E3',
          'D3', 'D3', 'D4', 'D3', 'E3', 'E3', 'G3', 'B3',
          'A3', 'A3', 'A4', 'A3', 'G3', 'G3', 'B3', 'G3',
          'F3', 'F3', 'A3', 'F3', 'E3', 'G3', 'B3', 'D4',
          'E3', 'E3', 'B3', 'E3', 'C3', 'C3', 'G3', 'C3',
          'A2', 'A2', 'E3', 'A2', 'B2', 'B2', 'Fs3', 'B2',
          'G2', 'G2', 'D3', 'G2', 'A2', 'A2', 'E3', 'A2',
          'B2', 'B2', 'Fs3', 'B2', 'E3', 'G3', 'B3', 'D4',
        ],
        chords: [
          ['E4', 'G4', 'B4'], ['D4', 'Fs4', 'A4'], ['A4', 'C5', 'E5'], ['B4', 'D5', 'Fs5'],
          ['E4', 'G4', 'B4'], ['A4', 'C5', 'E5'], ['G4', 'B4', 'D5'], ['B4', 'Eb5', 'Fs5'],
        ],
        drums: 'K.H.S.H.K.K.S.O.K.H.S.H.K.K.S.T.K.H.S.H.K.K.S.O.K.H.S.K.K.S.T.T.',
      },

      // ---- 3. BOSS: Demon Lord's Shred Cataclysm (64 steps!) ----
      boss: {
        tempoMs: 108,
        leadType: 'sawtooth',
        leadVol: 0.082,
        bassVol: 0.1,
        arpVol: 0.052,
        lead: [
          // Section A: Menacing Chromatic Shred
          'E5', 'F5', 'E5', 'Eb5', 'E5', 'G5', 'Bb5', 'A5',
          'G5', 'F5', 'E5', 'D5', 'E5', null, 'B4', null,
          'C6', 'B5', 'A5', 'Ab5', 'A5', 'C6', 'Eb6', 'D6',
          'C6', 'B5', 'A5', 'G5', 'Fs5', 'G5', 'B5', null,
          // Section B: Apocalyptic Organ / Shred Solo!
          'E6', 'D6', 'C6', 'B5', 'A5', 'G5', 'Fs5', 'E5',
          'F5', 'G5', 'Ab5', 'B5', 'D6', 'B5', 'Ab5', 'F5',
          'E5', 'G5', 'B5', 'E6', 'Eb6', 'B5', 'G5', 'Eb5',
          'E5', 'Fs5', 'G5', 'A5', 'Bb5', 'B5', 'D6', 'E6',
        ],
        harmony: [
          'B4', 'C5', 'B4', 'Bb4', 'B4', 'E5', 'G5', 'Fs5',
          'E5', 'D5', 'C5', 'B4', 'B4', null, 'G4', null,
          'A5', 'G5', 'F5', 'E5', 'F5', 'A5', 'C6', 'B5',
          'A5', 'G5', 'F5', 'E5', 'Eb5', 'E5', 'G5', null,
          'B5', 'A5', 'G5', 'Fs5', 'E5', 'D5', 'C5', 'B4',
          'D5', 'E5', 'F5', 'Ab5', 'B5', 'Ab5', 'F5', 'D5',
          'B4', 'E5', 'G5', 'B5', 'B5', 'G5', 'Eb5', 'B4',
          'B4', 'D5', 'E5', 'Fs5', 'G5', 'Ab5', 'B5', 'B5',
        ],
        bass: [
          'E2', 'E3', 'E2', 'F2', 'E2', 'E3', 'G2', 'F2',
          'E2', 'E3', 'D2', 'E2', 'B2', 'A2', 'G2', 'F2',
          'A2', 'A3', 'A2', 'Bb2', 'A2', 'A3', 'C3', 'Bb2',
          'B2', 'B3', 'A2', 'G2', 'Fs2', 'E2', 'Eb2', 'B2',
          'E2', 'E2', 'E3', 'E2', 'G2', 'G2', 'G3', 'G2',
          'F2', 'F2', 'F3', 'F2', 'Ab2', 'Ab2', 'B2', 'Ab2',
          'E2', 'E2', 'B2', 'E2', 'Eb2', 'Eb2', 'B2', 'Eb2',
          'E2', 'Fs2', 'G2', 'A2', 'Bb2', 'B2', 'C3', 'B2',
        ],
        chords: [
          ['E4', 'G4', 'Bb4'], ['E4', 'F4', 'B4'], ['A4', 'C5', 'Eb5'], ['B4', 'Eb5', 'Fs5'],
          ['E4', 'G4', 'B4'], ['F4', 'Ab4', 'B4'], ['E4', 'G4', 'B4'], ['B4', 'D5', 'F5'],
        ],
        drums: 'KKSKKHSOKKSKKHSTKKHKSKHOKKSKTSTT',
      },
    };

    const spec = tracks[trackName];
    if (!spec) return;

    const overdrive = this.isOverdrive();
    const effectiveTempo = Math.max(72, Math.round(spec.tempoMs / (overdrive ? 1.28 : 1.0)));
    const stepSec = effectiveTempo / 1000;

    this.bgmTimer = setInterval(() => {
      if (this.muted) return;
      const idx = this.stepIndex % spec.lead.length;
      const isCrazy = this.isOverdrive();
      const lNote = spec.lead[idx];
      const hNote = spec.harmony ? spec.harmony[idx] : null;
      const bNote = spec.bass[idx];
      const drumChar = spec.drums ? spec.drums[idx % spec.drums.length] : '.';

      // 1. Lead Channel (with Vibrato + Crazy Mode FM bite & octave screams!)
      if (lNote && NOTE_FREQ[lNote]) {
        const crazyOctaveJump = isCrazy && idx % 16 === 15 ? 2 : 1;
        this.tone({
          freq: NOTE_FREQ[lNote] * crazyOctaveJump,
          type: isCrazy && trackName === 'title' ? 'square' : spec.leadType,
          duration: stepSec * (isCrazy ? 0.78 : 0.92),
          vol: spec.leadVol,
          channel: 'bgm',
          vibratoHz: isCrazy ? 9.5 : 6.0,
          vibratoDepth: isCrazy ? 10 : 5,
          fmRatio: isCrazy ? 2 : 0,
          fmIndex: isCrazy ? 110 : 0,
        });
      }

      // 2. Detuned Harmony / Counter-Melody Channel
      if (hNote && NOTE_FREQ[hNote]) {
        this.tone({
          freq: NOTE_FREQ[hNote],
          type: 'square',
          duration: stepSec * 0.85,
          vol: spec.leadVol * 0.48,
          channel: 'bgm',
          detuneCents: isCrazy ? 14 : 6,
        });
      }

      // 3. Punchy Bass Channel (with Crazy Mode octave slap!)
      if (bNote && NOTE_FREQ[bNote]) {
        this.tone({
          freq: NOTE_FREQ[bNote],
          type: isCrazy ? 'sawtooth' : 'triangle',
          duration: stepSec * 0.88,
          vol: spec.bassVol * (isCrazy ? 0.85 : 1.0),
          channel: 'bgm',
        });
      }

      // 4. Rapid 32nd-note Chiptune Chord Arpeggiator (fires every 4 steps — or every 2 steps in CRAZY MODE!)
      const arpInterval = isCrazy ? 2 : 4;
      if (spec.chords && idx % arpInterval === 0) {
        const chordIdx = Math.floor(idx / 8) % spec.chords.length;
        const triad = spec.chords[chordIdx];
        const arpNotes = isCrazy ? [...triad, triad[0]] : triad;
        this.arpBurst({
          notes: arpNotes,
          stepSec: stepSec / (isCrazy ? 4 : 3),
          type: 'square',
          vol: spec.arpVol * (isCrazy ? 1.15 : 0.9),
          channel: 'bgm',
          fmIndex: isCrazy ? 70 : 0,
        });
      }

      // 5. 8-Bit Drum Machine Channel (Kick, Snare, Hi-Hat, Open Hat, Tom Fills!)
      if (drumChar === 'K') {
        this.drumKick(0, isCrazy ? 0.12 : 0.095, 'bgm');
      } else if (drumChar === 'S') {
        this.drumSnare(0, isCrazy ? 0.095 : 0.075, 'bgm');
      } else if (drumChar === 'H') {
        this.drumHat(0, false, 0.04, 'bgm');
      } else if (drumChar === 'O') {
        this.drumHat(0, true, 0.055, 'bgm');
      } else if (drumChar === 'T') {
        // Descending 8-bit tom fill at end of phrases!
        const tomPitch = 250 - (idx % 4) * 38;
        this.drumTom(tomPitch, 0, 0.085, 'bgm');
      }

      // Extra CRAZY MODE breakbeat ghost snare & wild glitch fill at end of every 32 steps!
      if (isCrazy) {
        if (idx % 4 === 2 && drumChar === '.') {
          this.drumHat(stepSec * 0.5, false, 0.042, 'bgm');
        }
        if (idx === 31 || idx === 63) {
          this.drumSnare(stepSec * 0.5, 0.08, 'bgm');
          this.tone({
            freq: 1200,
            freqEnd: 240,
            type: 'square',
            duration: stepSec * 0.8,
            vol: 0.055,
            channel: 'bgm',
          });
        }
      }

      this.stepIndex++;
    }, effectiveTempo);
  }
}

export const chiptune = new ChiptuneEngine();
