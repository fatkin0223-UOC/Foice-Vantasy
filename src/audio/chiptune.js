/**
 * 16-Bit Chiptune BGM & SFX Synthesizer (Web Audio API)
 * Zero external audio assets needed — pure retro JRPG audio.
 */

import { getAudioContext, getAudioOutputNode, setVoiceVolume } from './voiceAnalyzer.js';

const AUDIO_SETTINGS_KEY = 'foice_vantasy_audio_settings';

const NOTE_FREQ = {
  C3: 130.81, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185.0, G3: 196.0, Ab3: 207.65, A3: 220.0, Bb3: 233.08, B3: 246.94,
  C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.0, Ab4: 415.3, A4: 440.0, Bb4: 466.16, B4: 493.88,
  C5: 523.25, Cs5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, Ab5: 830.61, A5: 880.0, Bb5: 932.33, B5: 987.77,
  C6: 1046.5,
};

class ChiptuneEngine {
  constructor() {
    this.muted = false;
    this.sfxVolume = 1.2;   // 0.0 to 2.0 (120% default for punchy SFX)
    this.bgmVolume = 1.0;   // 0.0 to 2.0 (100% default)
    this.voiceVolume = 1.3; // 0.0 to 2.0 (130% default)
    this.bgmTimer = null;
    this.currentTrack = null;
    this.stepIndex = 0;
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
    };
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

  tone({ freq = 440, freqEnd = null, type = 'square', duration = 0.12, delay = 0, vol = 0.14, channel = 'sfx' }) {
    if (this.muted) return;
    const chVol = channel === 'bgm' ? this.bgmVolume : this.sfxVolume;
    if (chVol <= 0.001) return;

    const ctx = getAudioContext();
    const outNode = getAudioOutputNode();
    const now = ctx.currentTime + delay;

    // Boost base loudness ~2.4x and scale by user's SFX/BGM volume slider
    const scaledVol = Math.min(1.2, vol * 2.4 * chVol);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaledVol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(outNode);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  noise({ duration = 0.1, delay = 0, vol = 0.12, cutoff = 1800, channel = 'sfx' }) {
    if (this.muted) return;
    const chVol = channel === 'bgm' ? this.bgmVolume : this.sfxVolume;
    if (chVol <= 0.001) return;

    const ctx = getAudioContext();
    const outNode = getAudioOutputNode();
    const now = ctx.currentTime + delay;
    const len = Math.max(256, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoff, now);

    const scaledVol = Math.min(1.2, vol * 2.4 * chVol);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(scaledVol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(outNode);
    src.start(now);
  }

  // ---- UI & Summon SFX ----
  cursor() {
    this.tone({ freq: 720, type: 'square', duration: 0.045, vol: 0.08 });
  }

  confirm() {
    this.tone({ freq: 587.33, type: 'square', duration: 0.06, delay: 0, vol: 0.1 });
    this.tone({ freq: 880, type: 'square', duration: 0.1, delay: 0.05, vol: 0.11 });
  }

  cancel() {
    this.tone({ freq: 320, freqEnd: 180, type: 'square', duration: 0.12, vol: 0.09 });
  }

  summonStart() {
    this.tone({ freq: 330, freqEnd: 660, type: 'triangle', duration: 0.18, vol: 0.14 });
  }

  summonReveal(rank = 'B') {
    const notes =
      rank === 'S'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.tone({ freq: n, type: 'square', duration: 0.18, delay: idx * 0.065, vol: 0.11 });
      this.tone({ freq: n * 0.5, type: 'triangle', duration: 0.2, delay: idx * 0.065, vol: 0.09 });
    });
  }

  // ---- Battle SFX ----
  slash() {
    this.noise({ duration: 0.09, vol: 0.13, cutoff: 2600 });
    this.tone({ freq: 520, freqEnd: 140, type: 'sawtooth', duration: 0.11, vol: 0.1 });
  }

  crit() {
    this.noise({ duration: 0.14, vol: 0.18, cutoff: 3200 });
    this.tone({ freq: 920, freqEnd: 160, type: 'sawtooth', duration: 0.16, vol: 0.14 });
    this.tone({ freq: 1240, type: 'square', duration: 0.09, delay: 0.04, vol: 0.1 });
  }

  hit() {
    this.noise({ duration: 0.08, vol: 0.14, cutoff: 700 });
    this.tone({ freq: 170, freqEnd: 55, type: 'triangle', duration: 0.12, vol: 0.16 });
  }

  magicCast() {
    const freqs = [440, 587, 784, 1046];
    freqs.forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', duration: 0.1, delay: i * 0.04, vol: 0.1 });
    });
  }

  fireball() {
    this.noise({ duration: 0.24, vol: 0.17, cutoff: 950 });
    this.tone({ freq: 240, freqEnd: 70, type: 'sawtooth', duration: 0.24, vol: 0.13 });
  }

  heal() {
    const arp = [523.25, 659.25, 783.99, 1046.5, 1174.66];
    arp.forEach((f, i) => {
      this.tone({ freq: f, type: 'sine', duration: 0.18, delay: i * 0.055, vol: 0.12 });
    });
  }

  buff() {
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this.tone({ freq: f, type: 'square', duration: 0.11, delay: i * 0.05, vol: 0.09 });
    });
  }

  jump() {
    this.tone({ freq: 240, freqEnd: 880, type: 'square', duration: 0.18, vol: 0.11 });
  }

  ko() {
    this.tone({ freq: 310, freqEnd: 65, type: 'sawtooth', duration: 0.36, vol: 0.13 });
    this.noise({ duration: 0.22, delay: 0.06, vol: 0.1, cutoff: 500 });
  }

  monsterRoar(pitchHz = 140) {
    this.tone({ freq: pitchHz * 1.15, freqEnd: pitchHz * 0.65, type: 'sawtooth', duration: 0.24, vol: 0.11 });
    this.noise({ duration: 0.18, vol: 0.09, cutoff: pitchHz * 4 });
  }

  bossTransform() {
    for (let i = 0; i < 6; i++) {
      this.tone({ freq: 110 + i * 55, freqEnd: 80 + i * 80, type: 'sawtooth', duration: 0.18, delay: i * 0.11, vol: 0.13 });
    }
    this.noise({ duration: 0.5, delay: 0.2, vol: 0.16, cutoff: 650 });
  }

  victoryFanfare() {
    const fanfare = [
      { n: 'C5', d: 0.12, t: 0.0 },
      { n: 'C5', d: 0.12, t: 0.14 },
      { n: 'C5', d: 0.12, t: 0.28 },
      { n: 'C5', d: 0.34, t: 0.42 },
      { n: 'Ab4', d: 0.3, t: 0.78 },
      { n: 'Bb4', d: 0.3, t: 1.1 },
      { n: 'C5', d: 0.18, t: 1.42 },
      { n: 'Bb4', d: 0.15, t: 1.62 },
      { n: 'C5', d: 0.55, t: 1.8 },
    ];
    fanfare.forEach((ev) => {
      this.tone({ freq: NOTE_FREQ[ev.n], type: 'square', duration: ev.d, delay: ev.t, vol: 0.12 });
      this.tone({ freq: NOTE_FREQ[ev.n] * 0.5, type: 'triangle', duration: ev.d, delay: ev.t, vol: 0.1 });
    });
  }

  defeatJingle() {
    const notes = ['G4', 'Fs4', 'F4', 'E4', 'Eb4', 'C4'];
    notes.forEach((n, i) => {
      this.tone({ freq: NOTE_FREQ[n], type: 'triangle', duration: 0.26, delay: i * 0.22, vol: 0.12 });
    });
  }

  // ---- Loopable 16-Bit Chiptune BGM ----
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
      title: {
        tempoMs: 175,
        lead: [
          'C4', 'E4', 'G4', 'B4', 'C5', 'B4', 'G4', 'E4',
          'A3', 'C4', 'E4', 'G4', 'A4', 'G4', 'E4', 'C4',
          'F3', 'A3', 'C4', 'E4', 'F4', 'E4', 'C4', 'A3',
          'G3', 'B3', 'D4', 'F4', 'G4', 'F4', 'D4', 'B3',
        ],
        bass: [
          'C3', null, null, null, 'C3', null, null, null,
          'A3', null, null, null, 'A3', null, null, null,
          'F3', null, null, null, 'F3', null, null, null,
          'G3', null, null, null, 'G3', null, null, null,
        ],
        leadType: 'triangle',
        leadVol: 0.065,
        bassVol: 0.055,
      },
      battle: {
        tempoMs: 138,
        lead: [
          'E4', 'G4', 'A4', 'B4', 'C5', null, 'B4', 'A4',
          'G4', 'E4', 'D4', 'E4', 'G4', null, 'E4', null,
          'A4', 'B4', 'C5', 'D5', 'E5', null, 'D5', 'C5',
          'B4', 'A4', 'G4', 'A4', 'B4', null, 'G4', null,
        ],
        bass: [
          'E3', 'E3', 'G3', 'E3', 'A3', 'A3', 'G3', 'E3',
          'D3', 'D3', 'F3', 'D3', 'E3', 'E3', 'G3', 'B3',
          'A3', 'A3', 'C4', 'A3', 'G3', 'G3', 'B3', 'G3',
          'F3', 'F3', 'A3', 'F3', 'E3', 'G3', 'B3', 'D4',
        ],
        leadType: 'square',
        leadVol: 0.052,
        bassVol: 0.062,
      },
      boss: {
        tempoMs: 122,
        lead: [
          'E4', 'F4', 'E4', 'Eb4', 'E4', 'G4', 'Bb4', 'A4',
          'G4', 'F4', 'E4', 'D4', 'E4', null, 'B3', null,
          'C5', 'B4', 'A4', 'Ab4', 'A4', 'C5', 'Eb5', 'D5',
          'C5', 'B4', 'A4', 'G4', 'Fs4', 'G4', 'B4', null,
        ],
        bass: [
          'E3', 'E3', 'E3', 'F3', 'E3', 'E3', 'G3', 'F3',
          'E3', 'E3', 'D3', 'E3', 'B3', 'A3', 'G3', 'F3',
          'A3', 'A3', 'A3', 'Bb3', 'A3', 'A3', 'C4', 'Bb3',
          'B3', 'B3', 'A3', 'G3', 'Fs3', 'E3', 'Eb3', 'B3',
        ],
        leadType: 'sawtooth',
        leadVol: 0.048,
        bassVol: 0.068,
      },
    };

    const spec = tracks[trackName];
    if (!spec) return;

    this.bgmTimer = setInterval(() => {
      if (this.muted) return;
      const idx = this.stepIndex % spec.lead.length;
      const lNote = spec.lead[idx];
      const bNote = spec.bass[idx];
      if (lNote && NOTE_FREQ[lNote]) {
        this.tone({
          freq: NOTE_FREQ[lNote],
          type: spec.leadType,
          duration: (spec.tempoMs / 1000) * 0.85,
          vol: spec.leadVol,
          channel: 'bgm',
        });
      }
      if (bNote && NOTE_FREQ[bNote]) {
        this.tone({
          freq: NOTE_FREQ[bNote],
          type: 'triangle',
          duration: (spec.tempoMs / 1000) * 0.9,
          vol: spec.bassVol,
          channel: 'bgm',
        });
      }
      this.stepIndex++;
    }, spec.tempoMs);
  }
}

export const chiptune = new ChiptuneEngine();
