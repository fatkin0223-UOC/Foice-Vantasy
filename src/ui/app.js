/**
 * FOICE VANTASY — Main Application Controller & Retro 2010 UI State Machine
 */

import {
  VoiceRecorder,
  createSyntheticVoiceSample,
  getAudioContext,
  getClassVoiceTuning,
  playVoiceCry,
} from '../audio/voiceAnalyzer.js';
import { chiptune } from '../audio/chiptune.js';
import { generateFighterFromVoice } from '../game/fighterGenerator.js';
import { drawBattleBackground, drawPixelSprite } from '../graphics/pixelSprites.js';
import { AutoBattleEngine } from '../game/battleEngine.js';

export const APP_VERSION = '1.11';
const HIGH_SCORE_KEY = 'voice_fantasy_premium_highscore';

const MODE_META = {
  solo: {
    label: 'SOLO MATCH',
    badge: 'FIGHT TOGETHER · 1 VS 1',
    slots: [
      { side: 'left', title: 'PLAYER 1', sub: 'Speak into mic to summon Fighter 1', defaultName: 'Player 1' },
      { side: 'right', title: 'PLAYER 2', sub: 'Speak into mic to summon Fighter 2', defaultName: 'Player 2' },
    ],
  },
  tag: {
    label: 'TAG MATCH',
    badge: 'FIGHT TOGETHER · 2 VS 2',
    slots: [
      { side: 'left', title: 'TEAM 1 — UNIT A', sub: 'Team Red Leader', defaultName: 'Red 1' },
      { side: 'left', title: 'TEAM 1 — UNIT B', sub: 'Team Red Partner', defaultName: 'Red 2' },
      { side: 'right', title: 'TEAM 2 — UNIT A', sub: 'Team Blue Leader', defaultName: 'Blue 1' },
      { side: 'right', title: 'TEAM 2 — UNIT B', sub: 'Team Blue Partner', defaultName: 'Blue 2' },
    ],
  },
  demon_king: {
    label: 'DEMON KING',
    badge: 'VS. COM · QUEST MODE',
    optionalSecond: true,
    slots: [
      { side: 'right', title: 'HERO 1', sub: 'Speak to summon your Quest Hero', defaultName: 'Hero 1' },
      { side: 'right', title: 'HERO 2 (PARTNER)', sub: 'Speak to summon your Partner', defaultName: 'Hero 2' },
    ],
  },
  premium: {
    label: 'THE PREMIUM MODE',
    badge: 'VS. COM · SCORE ATTACK',
    optionalSecond: true,
    slots: [
      { side: 'right', title: 'HERO 1', sub: 'Speak to enter Endless Score Attack', defaultName: 'Hero 1' },
      { side: 'right', title: 'HERO 2 (PARTNER)', sub: 'Speak to summon your Partner', defaultName: 'Hero 2' },
    ],
  },
};

class VoiceFantasyApp {
  constructor() {
    this.root = document.getElementById('screen-root');
    this.btnHome = document.getElementById('btn-home');
    this.btnMute = document.getElementById('btn-mute');
    this.btnSoundMenu = document.getElementById('btn-sound-menu');
    this.modeBadge = document.getElementById('mode-badge');
    this.versionBadge = document.getElementById('version-badge');
    this.soundModal = document.getElementById('sound-modal');
    if (this.versionBadge) {
      this.versionBadge.textContent = `v${APP_VERSION}`;
    }

    this.state = {
      screen: 'title', // title | menu | summon | battle | result
      mode: null,
      slotIndex: 0,
      leftTeam: [],
      rightTeam: [],
      pendingFighter: null,
      lastResult: null,
    };

    this.recorder = new VoiceRecorder();
    this.recordStopTimeout = null;
    this.animRaf = null;
    this.battleEngine = null;

    this.highScore = Number(localStorage.getItem(HIGH_SCORE_KEY) || 0);

    this.bindChrome();
    this.renderTitleScreen();
  }

  bindChrome() {
    const sliderSfx = document.getElementById('slider-sfx');
    const sliderVoice = document.getElementById('slider-voice');
    const sliderBgm = document.getElementById('slider-bgm');
    const valSfx = document.getElementById('val-sfx-vol');
    const valVoice = document.getElementById('val-voice-vol');
    const valBgm = document.getElementById('val-bgm-vol');
    const valCrazy = document.getElementById('val-crazy-mode');
    const btnCrazyMode = document.getElementById('btn-crazy-mode');
    const btnModalMute = document.getElementById('btn-modal-mute');
    const btnTestSfx = document.getElementById('btn-test-sfx');
    const btnCloseSound = document.getElementById('btn-close-sound');
    const btnSoundDone = document.getElementById('btn-sound-done');

    const syncSoundUI = () => {
      const s = chiptune.getSettings();
      const sfxPct = Math.round(s.sfxVolume * 100);
      const voicePct = Math.round(s.voiceVolume * 100);
      const bgmPct = Math.round(s.bgmVolume * 100);

      sliderSfx.value = String(sfxPct);
      sliderVoice.value = String(voicePct);
      sliderBgm.value = String(bgmPct);
      valSfx.textContent = `${sfxPct}%`;
      valVoice.textContent = `${voicePct}%`;
      valBgm.textContent = `${bgmPct}%`;

      this.btnMute.textContent = s.muted ? 'SFX: OFF' : 'SFX: ON';
      btnModalMute.textContent = s.muted ? 'UNMUTE ALL' : 'MUTE ALL';
      valCrazy.textContent = s.crazyMode ? 'TURBO 1.28X!' : 'NORMAL';
      btnCrazyMode.textContent = s.crazyMode ? '⚡ CRAZY MODE: ON!' : '⚡ CRAZY MODE: OFF';
      btnCrazyMode.classList.toggle('active', s.crazyMode);
    };

    syncSoundUI();

    const openSoundModal = () => {
      getAudioContext();
      syncSoundUI();
      this.soundModal.classList.remove('hidden');
      chiptune.cursor();
    };

    const closeSoundModal = () => {
      this.soundModal.classList.add('hidden');
      chiptune.cursor();
    };

    this.btnSoundMenu.addEventListener('click', openSoundModal);
    btnCloseSound.addEventListener('click', closeSoundModal);
    btnSoundDone.addEventListener('click', closeSoundModal);
    this.soundModal.addEventListener('click', (e) => {
      if (e.target === this.soundModal) closeSoundModal();
    });

    sliderSfx.addEventListener('input', () => {
      const pct = Number(sliderSfx.value);
      chiptune.setSfxVolume(pct / 100);
      valSfx.textContent = `${pct}%`;
    });
    sliderSfx.addEventListener('change', () => {
      getAudioContext();
      chiptune.confirm();
    });

    sliderVoice.addEventListener('input', () => {
      const pct = Number(sliderVoice.value);
      chiptune.setVoiceVolume(pct / 100);
      valVoice.textContent = `${pct}%`;
    });

    sliderBgm.addEventListener('input', () => {
      const pct = Number(sliderBgm.value);
      chiptune.setBgmVolume(pct / 100);
      valBgm.textContent = `${pct}%`;
    });

    btnCrazyMode.addEventListener('click', () => {
      getAudioContext();
      if (chiptune.muted) {
        chiptune.setMuted(false);
      }
      const on = chiptune.toggleCrazyMode();
      syncSoundUI();
      if (on) {
        chiptune.summonReveal('S');
      } else {
        chiptune.cursor();
      }
    });

    btnTestSfx.addEventListener('click', () => {
      getAudioContext();
      if (chiptune.muted) {
        chiptune.setMuted(false);
        syncSoundUI();
      }
      chiptune.playRandomCrazySfx();
    });

    btnModalMute.addEventListener('click', () => {
      getAudioContext();
      chiptune.toggleMute();
      syncSoundUI();
      if (!chiptune.muted) chiptune.cursor();
    });

    this.btnMute.addEventListener('click', () => {
      getAudioContext();
      chiptune.toggleMute();
      syncSoundUI();
      if (!chiptune.muted) chiptune.cursor();
    });

    this.btnHome.addEventListener('click', () => {
      chiptune.cancel();
      this.cleanupActiveLoops();
      this.renderMenuScreen();
    });
  }

  cleanupActiveLoops() {
    if (this.animRaf) {
      cancelAnimationFrame(this.animRaf);
      this.animRaf = null;
    }
    if (this.recordStopTimeout) {
      clearTimeout(this.recordStopTimeout);
      this.recordStopTimeout = null;
    }
    if (this.recorder.isRecording) {
      this.recorder.cancel();
    }
    if (this.battleEngine) {
      this.battleEngine.stop();
      this.battleEngine = null;
    }
  }

  // =========================================================================
  // 1. TITLE SCREEN
  // =========================================================================
  renderTitleScreen() {
    this.cleanupActiveLoops();
    this.state.screen = 'title';
    this.btnHome.classList.add('hidden');
    this.modeBadge.textContent = 'FOICE VANTASY';

    this.root.innerHTML = `
      <section class="title-screen">
        <div class="logo-block">
          <div class="logo-sub">16-BIT AUDIO SUMMONING RPG</div>
          <h1 class="logo-main">FOICE <span class="logo-accent">VANTASY</span></h1>
          <p class="logo-tagline">
            Speak, shout, whisper, or sing into your microphone to forge retro RPG warriors —
            then watch them auto-battle using echoes of your own voice!
          </p>
        </div>

        <canvas id="title-canvas" class="title-canvas" width="320" height="92"></canvas>

        <div>
          <button id="btn-start" class="rpg-btn rpg-btn-gold">
            <span class="blink-prompt">▶ TAP TO START</span>
          </button>
          <div class="title-version">VERSION ${APP_VERSION}</div>
        </div>
      </section>
    `;

    // Animate a joyful 16-bit pixel parade on the title canvas
    const canvas = document.getElementById('title-canvas');
    const ctx = canvas.getContext('2d');
    const heroes = [
      { jobId: 'warrior', pal: 0, x: 56 },
      { jobId: 'black_mage', pal: 0, x: 110 },
      { jobId: 'dragon_knight', pal: 0, x: 162 },
      { jobId: 'white_mage', pal: 0, x: 214 },
      { jobId: 'monster', pal: 0, x: 266 },
    ];
    const startTs = performance.now();

    const drawTitle = (now) => {
      if (this.state.screen !== 'title') return;
      const t = (now - startTs) / 1000;
      drawBattleBackground(ctx, 'plains', 320, 92, t);
      heroes.forEach((h, i) => {
        const bounce = Math.abs(Math.sin(t * 4.5 + i * 0.9)) * 4;
        drawPixelSprite(ctx, {
          jobId: h.jobId,
          paletteVariant: h.pal,
          x: h.x,
          y: 78 - bounce,
          scale: 2.3,
          flipX: i < 2,
          pose: 'idle',
          time: t + i * 0.3,
        });
      });
      this.animRaf = requestAnimationFrame(drawTitle);
    };
    this.animRaf = requestAnimationFrame(drawTitle);

    document.getElementById('btn-start').addEventListener('click', () => {
      getAudioContext();
      chiptune.confirm();
      chiptune.playBgm('title');
      this.renderMenuScreen();
    });
  }

  // =========================================================================
  // 2. MAIN MENU (CLASSIC 2010 2-CATEGORY LAYOUT)
  // =========================================================================
  renderMenuScreen() {
    this.cleanupActiveLoops();
    this.state.screen = 'menu';
    this.btnHome.classList.add('hidden');
    this.modeBadge.textContent = 'SELECT MODE';
    chiptune.playBgm('title');

    this.root.innerHTML = `
      <section class="menu-screen">
        <div class="menu-header">
          <h2 class="menu-title">CHOOSE YOUR BATTLE</h2>
          <div class="highscore-pill">PREMIUM BEST: ${this.highScore.toLocaleString()} PTS</div>
        </div>

        <div class="menu-columns">
          <!-- FIGHT TOGETHER -->
          <div class="rpg-box menu-group">
            <div class="menu-group-label">
              <span>FIGHT TOGETHER</span>
              <span>LOCAL PVP</span>
            </div>

            <button class="rpg-btn mode-card" data-mode="solo">
              <div class="mode-card-title">⚔ SOLO MATCH</div>
              <div class="mode-card-desc">1-on-1 head-to-head duel! Two friends record voices and watch their heroes clash.</div>
              <span class="mode-card-tag">1 VS 1 · AUTO-BATTLE</span>
            </button>

            <button class="rpg-btn mode-card" data-mode="tag">
              <div class="mode-card-title">🛡 TAG MATCH</div>
              <div class="mode-card-desc">2-on-2 team showdown! Combine Warriors, Mages &amp; Healers for classic synergy.</div>
              <span class="mode-card-tag">2 VS 2 · AUTO-BATTLE</span>
            </button>
          </div>

          <!-- VS. COM -->
          <div class="rpg-box menu-group">
            <div class="menu-group-label">
              <span>VS. COM</span>
              <span>SINGLE PLAYER</span>
            </div>

            <button class="rpg-btn rpg-btn-red mode-card" data-mode="demon_king">
              <div class="mode-card-title">👑 DEMON KING</div>
              <div class="mode-card-desc">Send 1 or 2 voice heroes through 3 monster waves to face the 2-Form Demon King!</div>
              <span class="mode-card-tag">1–2 UNITS · BOSS QUEST</span>
            </button>

            <button class="rpg-btn rpg-btn-gold mode-card" data-mode="premium">
              <div class="mode-card-title">★ THE PREMIUM MODE</div>
              <div class="mode-card-desc">Endless score attack! Survive escalating monster waves to set a new High Score.</div>
              <span class="mode-card-tag">1–2 UNITS · ENDLESS</span>
            </button>
          </div>
        </div>

        <div class="menu-footer-tip">
          VOICE TIP: Deep &amp; loud → Warrior / Dark Knight · Soft &amp; high → Black / White Mage · Singing → Bard · Growl / Cough → Echo Beast!
        </div>
      </section>
    `;

    this.root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chiptune.confirm();
        this.startMode(btn.dataset.mode);
      });
    });
  }

  startMode(mode) {
    this.state.mode = mode;
    this.state.slotIndex = 0;
    this.state.leftTeam = [];
    this.state.rightTeam = [];
    this.state.pendingFighter = null;
    this.renderSummonScreen();
  }

  // =========================================================================
  // 3. VOICE SUMMONING SCREEN (RECORD + REVEAL)
  // =========================================================================
  renderSummonScreen() {
    this.cleanupActiveLoops();
    this.state.screen = 'summon';
    this.btnHome.classList.remove('hidden');

    const meta = MODE_META[this.state.mode];
    const slot = meta.slots[this.state.slotIndex];
    this.modeBadge.textContent = meta.badge;

    const totalSlots = meta.optionalSecond ? '1–2' : meta.slots.length;
    const stepText = `SUMMON ${this.state.slotIndex + 1} / ${totalSlots}`;

    this.root.innerHTML = `
      <section class="summon-screen">
        <div class="rpg-box summon-banner">
          <div>
            <div class="summon-slot-title">${slot.title}</div>
            <div class="summon-slot-sub">${slot.sub}</div>
          </div>
          <div class="highscore-pill">${stepText}</div>
        </div>

        <div id="summon-stage" class="summon-stage"></div>
      </section>
    `;

    if (this.state.pendingFighter) {
      this.renderSummonReveal(this.state.pendingFighter);
    } else {
      this.renderMicCaptureUI(slot);
    }
  }

  renderMicCaptureUI(slot) {
    const stage = document.getElementById('summon-stage');
    stage.innerHTML = `
      <div class="rpg-box mic-panel">
        <canvas id="wave-canvas" class="waveform-canvas" width="320" height="72"></canvas>

        <button id="btn-record" class="mic-orb-btn">
          <span id="mic-icon" style="font-size:20px;">🎙</span>
          <span id="mic-label">TAP TO<br/>SPEAK</span>
        </button>

        <div id="mic-status" class="mic-hint">
          Tap the Crystal Mic and say a word or full battle cry (up to 3.8s — tap again to stop early)!
        </div>

        <div id="mic-error" class="mic-error-box hidden"></div>

        <div class="fallback-row">
          <button id="btn-test-random" class="rpg-btn rpg-btn-sm">🎲 TEST VOICE</button>
          <button id="btn-test-shout" class="rpg-btn rpg-btn-sm rpg-btn-red">SHOUT</button>
          <button id="btn-test-whisper" class="rpg-btn rpg-btn-sm">WHISPER</button>
          <button id="btn-test-sing" class="rpg-btn rpg-btn-sm rpg-btn-green">SING</button>
          <button id="btn-test-roar" class="rpg-btn rpg-btn-sm rpg-btn-gold">ROAR</button>
        </div>
      </div>
    `;

    const waveCanvas = document.getElementById('wave-canvas');
    const wCtx = waveCanvas.getContext('2d');
    const btnRecord = document.getElementById('btn-record');
    const micLabel = document.getElementById('mic-label');
    const micStatus = document.getElementById('mic-status');
    const micError = document.getElementById('mic-error');

    let recordStartTs = 0;
    const MAX_RECORD_MS = 3800;

    // Idle & Active retro oscilloscope animation
    const drawWave = (now) => {
      if (this.state.screen !== 'summon' || this.state.pendingFighter) return;
      wCtx.fillStyle = '#060a1c';
      wCtx.fillRect(0, 0, waveCanvas.width, waveCanvas.height);

      // Grid lines
      wCtx.strokeStyle = 'rgba(75, 130, 255, 0.2)';
      wCtx.lineWidth = 1;
      wCtx.beginPath();
      wCtx.moveTo(0, 36);
      wCtx.lineTo(320, 36);
      wCtx.stroke();

      if (this.recorder.isRecording) {
        const bytes = this.recorder.getWaveformBytes();
        const elapsed = now - recordStartTs;
        const pct = Math.min(1, elapsed / MAX_RECORD_MS);

        // Progress bar along top
        wCtx.fillStyle = '#ff4d63';
        wCtx.fillRect(0, 0, Math.round(320 * pct), 4);

        if (bytes) {
          wCtx.strokeStyle = '#6ce8ff';
          wCtx.lineWidth = 2;
          wCtx.beginPath();
          const sliceW = waveCanvas.width / bytes.length;
          for (let i = 0; i < bytes.length; i++) {
            const v = (bytes[i] - 128) / 128;
            const y = 36 + v * 30;
            if (i === 0) wCtx.moveTo(0, y);
            else wCtx.lineTo(i * sliceW, y);
          }
          wCtx.stroke();
        }
      } else {
        // Shimmering idle crystal wave
        const t = now / 1000;
        wCtx.strokeStyle = '#3b66d9';
        wCtx.lineWidth = 2;
        wCtx.beginPath();
        for (let x = 0; x < 320; x += 4) {
          const y = 36 + Math.sin(x * 0.04 + t * 3.5) * 6 * Math.sin(x / 320 * Math.PI);
          if (x === 0) wCtx.moveTo(x, y);
          else wCtx.lineTo(x, y);
        }
        wCtx.stroke();
      }

      this.animRaf = requestAnimationFrame(drawWave);
    };
    this.animRaf = requestAnimationFrame(drawWave);

    const finalizeVoice = (voiceProfile) => {
      if (this.recordStopTimeout) {
        clearTimeout(this.recordStopTimeout);
        this.recordStopTimeout = null;
      }
      const fighter = generateFighterFromVoice(voiceProfile, slot.defaultName);
      this.state.pendingFighter = fighter;
      chiptune.summonReveal(fighter.rank);
      setTimeout(() => {
        playVoiceCry(fighter.voice, 'summon', chiptune.muted);
      }, 180);
      this.renderSummonReveal(fighter);
    };

    let isStopping = false;
    const stopAndSummon = async () => {
      if (!this.recorder.isRecording || isStopping) return;
      isStopping = true;
      if (this.recordStopTimeout) {
        clearTimeout(this.recordStopTimeout);
        this.recordStopTimeout = null;
      }
      btnRecord.classList.remove('recording');
      micLabel.innerHTML = 'ANALYZING<br/>VOICE...';
      micStatus.textContent = 'Decoding your voice sample...';

      const profile = await this.recorder.stop();
      isStopping = false;

      if (this.state.screen !== 'summon') return;
      if (profile.tooQuiet) {
        micLabel.innerHTML = 'TAP TO<br/>SPEAK';
        micStatus.textContent = 'No voice detected! Check iPhone silent/mic settings and speak closer to the mic.';
        chiptune.cancel();
        return;
      }
      finalizeVoice(profile);
    };

    btnRecord.addEventListener('click', async () => {
      micError.classList.add('hidden');

      if (this.recorder.isRecording) {
        stopAndSummon();
        return;
      }
      if (isStopping) return;

      try {
        // Stop BGM cleanly without playing a Web Audio tone right before getUserMedia,
        // avoiding iOS AVAudioSession playback-vs-record conflicts.
        chiptune.stopBgm();
        micLabel.innerHTML = 'STARTING<br/>MIC...';
        await this.recorder.start();
        recordStartTs = performance.now();
        btnRecord.classList.add('recording');
        micLabel.innerHTML = 'LISTENING<br/>(TAP STOP)';
        micStatus.textContent = 'SPEAK NOW! Analyzing pitch, volume & tone...';

        this.recordStopTimeout = setTimeout(() => {
          stopAndSummon();
        }, MAX_RECORD_MS);
      } catch (err) {
        micLabel.innerHTML = 'TAP TO<br/>SPEAK';
        chiptune.cancel();
        micError.textContent = `Mic unavailable (${err.message}). Make sure you open the site over HTTPS and allow mic access, or use a Test Voice button below!`;
        micError.classList.remove('hidden');
      }
    });

    // Mic-less synthetic voice test buttons (runs through exact same PCM analyzer & voice chopper!)
    const triggerSynth = (preset) => {
      getAudioContext();
      chiptune.stopBgm();
      chiptune.summonStart();
      const profile = createSyntheticVoiceSample(preset);
      finalizeVoice(profile);
    };

    document.getElementById('btn-test-random').addEventListener('click', () => triggerSynth('random'));
    document.getElementById('btn-test-shout').addEventListener('click', () => triggerSynth('deep_shout'));
    document.getElementById('btn-test-whisper').addEventListener('click', () => triggerSynth('high_whisper'));
    document.getElementById('btn-test-sing').addEventListener('click', () => triggerSynth('singer_trill'));
    document.getElementById('btn-test-roar').addEventListener('click', () => triggerSynth('wild_roar'));
  }

  renderSummonReveal(fighter) {
    if (this.animRaf) {
      cancelAnimationFrame(this.animRaf);
      this.animRaf = null;
    }

    const meta = MODE_META[this.state.mode];
    const isOptionalFirst = meta.optionalSecond && this.state.slotIndex === 0;
    const isLastSlot = this.state.slotIndex >= meta.slots.length - 1;

    const s = fighter.stats;
    const statBars = [
      { label: 'HP', val: s.maxHp, max: 230 },
      { label: 'ATK', val: s.atk, max: 60 },
      { label: 'DEF', val: s.def, max: 50 },
      { label: 'MAG', val: s.mag, max: 60 },
      { label: 'SPD', val: s.spd, max: 50 },
      { label: 'LCK', val: s.lck, max: 45 },
    ];

    const stage = document.getElementById('summon-stage');
    stage.innerHTML = `
      <div class="rpg-box result-card">
        <div class="sprite-pedestal">
          <canvas id="preview-canvas" class="preview-canvas" width="96" height="96"></canvas>
          <span class="rank-badge rank-${fighter.rank}">RANK ${fighter.rank}</span>
          <button id="btn-hear-cry" class="rpg-btn rpg-btn-sm">🔊 HEAR CRY</button>
        </div>

        <div class="fighter-details">
          <div class="name-edit-row">
            <input id="fighter-name-input" class="pixel-input" type="text" maxlength="14" value="${this.escapeHtml(fighter.name)}" aria-label="Fighter Name" />
          </div>

          <div class="class-line">
            <span class="class-name">${fighter.job.name.toUpperCase()}</span>
            <span class="level-tag">LV.${fighter.level}</span>
            <span class="personality-tag">${fighter.personality.name}</span>
          </div>

          <div class="skill-line">✦ SKILL: ${fighter.job.skillName} — ${fighter.job.skillDesc}</div>

          <div class="stats-grid">
            ${statBars
              .map(
                (st) => `
              <div class="stat-row">
                <span class="stat-label">${st.label}</span>
                <div class="stat-bar-track">
                  <div class="stat-bar-fill" style="width:${Math.min(100, Math.round((st.val / st.max) * 100))}%"></div>
                </div>
                <span class="stat-val">${st.val}</span>
              </div>
            `
              )
              .join('')}
          </div>

          <div class="voice-metrics">
            <span class="voice-pill">PITCH: ${fighter.voice.pitchHz} Hz</span>
            <span class="voice-pill">VOL: ${Math.round(fighter.voice.volume * 100)}%</span>
            <span class="voice-pill">TONE: ${fighter.voice.toneLabel}</span>
            <span class="voice-pill" style="color:#ffd952;border-color:#ffd952;">FX: ${getClassVoiceTuning(fighter.jobId).label}</span>
          </div>
        </div>
      </div>

      <div class="summon-actions">
        <button id="btn-rerecord" class="rpg-btn rpg-btn-sm">↺ RE-RECORD</button>
        ${
          isOptionalFirst
            ? `
              <button id="btn-add-partner" class="rpg-btn rpg-btn-green">＋ ADD PARTNER (2 UNITS)</button>
              <button id="btn-go-solo" class="rpg-btn rpg-btn-gold">▶ START SOLO (1 UNIT)</button>
            `
            : `
              <button id="btn-confirm-fighter" class="rpg-btn rpg-btn-gold">
                ${isLastSlot ? '⚔ START BATTLE!' : '▶ NEXT FIGHTER'}
              </button>
            `
        }
      </div>
    `;

    // Live animated sprite pedestal
    const pCanvas = document.getElementById('preview-canvas');
    const pCtx = pCanvas.getContext('2d');
    const t0 = performance.now();
    const animatePreview = (now) => {
      if (this.state.screen !== 'summon' || !this.state.pendingFighter) return;
      const t = (now - t0) / 1000;
      pCtx.clearRect(0, 0, 96, 96);

      // Glowing summoning ring
      pCtx.strokeStyle = 'rgba(108, 232, 255, 0.5)';
      pCtx.lineWidth = 2;
      pCtx.beginPath();
      pCtx.ellipse(48, 76, 30 + Math.sin(t * 4) * 2, 9, 0, 0, Math.PI * 2);
      pCtx.stroke();

      drawPixelSprite(pCtx, {
        jobId: fighter.jobId,
        paletteVariant: fighter.paletteVariant,
        x: 48,
        y: 78,
        scale: 3.5,
        flipX: false,
        pose: 'idle',
        time: t,
      });
      this.animRaf = requestAnimationFrame(animatePreview);
    };
    this.animRaf = requestAnimationFrame(animatePreview);

    const nameInput = document.getElementById('fighter-name-input');
    const commitName = () => {
      const cleaned = nameInput.value.trim();
      if (cleaned) fighter.name = cleaned;
    };

    document.getElementById('btn-hear-cry').addEventListener('click', () => {
      playVoiceCry(fighter.voice, 'skill', chiptune.muted);
    });

    document.getElementById('btn-rerecord').addEventListener('click', () => {
      chiptune.cancel();
      this.state.pendingFighter = null;
      this.renderSummonScreen();
    });

    const commitCurrentFighter = () => {
      commitName();
      const slot = meta.slots[this.state.slotIndex];
      if (slot.side === 'left') this.state.leftTeam.push(fighter);
      else this.state.rightTeam.push(fighter);
      this.state.pendingFighter = null;
    };

    if (isOptionalFirst) {
      document.getElementById('btn-add-partner').addEventListener('click', () => {
        chiptune.confirm();
        commitCurrentFighter();
        this.state.slotIndex = 1;
        this.renderSummonScreen();
      });

      document.getElementById('btn-go-solo').addEventListener('click', () => {
        chiptune.confirm();
        commitCurrentFighter();
        this.startBattle();
      });
    } else {
      document.getElementById('btn-confirm-fighter').addEventListener('click', () => {
        chiptune.confirm();
        commitCurrentFighter();
        if (isLastSlot) {
          this.startBattle();
        } else {
          this.state.slotIndex++;
          this.renderSummonScreen();
        }
      });
    }
  }

  // =========================================================================
  // 4. AUTO-BATTLE SCREEN (STRICT CLASSIC HANDS-OFF SPECTATOR MODE)
  // =========================================================================
  startBattle() {
    this.cleanupActiveLoops();
    this.state.screen = 'battle';
    this.btnHome.classList.remove('hidden');

    const meta = MODE_META[this.state.mode];
    this.modeBadge.textContent = meta.label;

    const isPvp = this.state.mode === 'solo' || this.state.mode === 'tag';
    const leftLabel = isPvp ? (this.state.mode === 'solo' ? 'PLAYER 1' : 'TEAM 1 (RED)') : 'ENEMIES';
    const rightLabel = isPvp ? (this.state.mode === 'solo' ? 'PLAYER 2' : 'TEAM 2 (BLUE)') : 'YOUR PARTY';

    this.root.innerHTML = `
      <section class="battle-screen">
        <div class="battle-stage-wrap">
          <canvas id="battle-canvas" class="battle-canvas"></canvas>
          <div id="wave-banner" class="wave-banner ${isPvp ? 'hidden' : ''}">WAVE 1</div>
          <div id="score-banner" class="score-banner ${this.state.mode === 'premium' ? '' : 'hidden'}">SCORE: 0</div>
          <div id="skill-banner" class="skill-banner"></div>
        </div>

        <div class="battle-hud">
          <div class="rpg-box hud-side">
            <div class="hud-side-label"><span>${leftLabel}</span><span>HP / ATB</span></div>
            <div id="hud-left"></div>
          </div>

          <div class="rpg-box hud-side">
            <div class="hud-side-label"><span>${rightLabel}</span><span>HP / ATB</span></div>
            <div id="hud-right"></div>
          </div>
        </div>

        <div id="battle-ticker" class="battle-ticker">AUTO-BATTLE IN PROGRESS — WATCH YOUR VOICE FIGHTERS!</div>
      </section>
    `;

    const canvas = document.getElementById('battle-canvas');
    const hudLeft = document.getElementById('hud-left');
    const hudRight = document.getElementById('hud-right');
    const skillBanner = document.getElementById('skill-banner');
    const waveBanner = document.getElementById('wave-banner');
    const scoreBanner = document.getElementById('score-banner');
    const ticker = document.getElementById('battle-ticker');

    const renderTeamHud = (container, units) => {
      container.innerHTML = units
        .map((u) => {
          const pct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
          const hpClass = pct <= 25 ? 'crit' : pct <= 52 ? 'warn' : '';
          return `
            <div class="hud-unit ${u.alive ? '' : 'ko'}">
              <div class="hud-unit-top">
                <span class="hud-unit-name">${this.escapeHtml(u.name)} <span style="color:#8da6e8">Lv${u.fighter.level}</span></span>
                <span class="hud-unit-hp-num">${u.hp}/${u.maxHp}</span>
              </div>
              <div class="hud-bars">
                <div class="hp-track"><div class="hp-fill ${hpClass}" style="width:${pct}%"></div></div>
                <div class="atb-track"><div class="atb-fill" style="width:${Math.round(u.atb)}%"></div></div>
              </div>
            </div>
          `;
        })
        .join('');
    };

    this.battleEngine = new AutoBattleEngine({
      canvas,
      mode: this.state.mode,
      leftTeam: this.state.leftTeam,
      rightTeam: this.state.rightTeam,
      onHudUpdate: ({ leftUnits, rightUnits, wave, maxWaves, score }) => {
        renderTeamHud(hudLeft, leftUnits);
        renderTeamHud(hudRight, rightUnits);
        if (!isPvp) {
          waveBanner.textContent = maxWaves ? `WAVE ${wave} / ${maxWaves}` : `WAVE ${wave}`;
        }
        if (this.state.mode === 'premium') {
          scoreBanner.textContent = `SCORE: ${score.toLocaleString()}`;
        }
      },
      onSkillBanner: (text) => {
        if (text) {
          skillBanner.textContent = text;
          skillBanner.classList.add('visible');
        } else {
          skillBanner.classList.remove('visible');
        }
      },
      onTicker: (msg) => {
        ticker.textContent = msg;
      },
      onBattleEnd: (result) => {
        this.state.lastResult = result;
        this.renderResultScreen(result);
      },
    });

    this.battleEngine.start();
  }

  // =========================================================================
  // 5. RESULT SCREEN
  // =========================================================================
  renderResultScreen(result) {
    this.cleanupActiveLoops();
    this.state.screen = 'result';
    this.btnHome.classList.remove('hidden');

    const isPvp = result.mode === 'solo' || result.mode === 'tag';
    let isNewRecord = false;
    if (result.mode === 'premium' && result.score > this.highScore) {
      this.highScore = result.score;
      localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      isNewRecord = true;
    }

    let headline = 'VICTORY!';
    let subtitle = '';
    let isDefeatStyle = false;

    if (isPvp) {
      headline = result.winnerSide === 'left'
        ? (result.mode === 'solo' ? 'PLAYER 1 WINS!' : 'TEAM 1 WINS!')
        : (result.mode === 'solo' ? 'PLAYER 2 WINS!' : 'TEAM 2 WINS!');
      subtitle = `${result.winners.map((w) => `${w.name} (${w.job.name})`).join(' & ')} claimed victory!`;
    } else if (result.mode === 'demon_king') {
      if (result.victory) {
        headline = 'DEMON KING SLAIN!';
        subtitle = 'Your voice heroes conquered all 4 waves and vanquished the True Demon Lord!';
      } else {
        headline = 'QUEST FAILED';
        subtitle = `Fell on Wave ${result.waveReached} / 4. Try summoning a stronger or balanced duo!`;
        isDefeatStyle = true;
      }
    } else {
      headline = 'PREMIUM RUN OVER';
      subtitle = `Survived until Wave ${result.waveReached}!`;
    }

    const displayFighters = isPvp ? result.winners : this.state.rightTeam;

    this.root.innerHTML = `
      <section class="result-screen">
        <h2 class="result-title ${isDefeatStyle ? 'defeat' : ''}">${headline}</h2>
        <p class="result-subtitle">${this.escapeHtml(subtitle)}</p>

        <div class="result-sprites" id="result-sprites">
          ${displayFighters
            .map((_, idx) => `<canvas id="res-canvas-${idx}" width="72" height="72" style="width:72px;height:72px;image-rendering:pixelated;"></canvas>`)
            .join('')}
        </div>

        <div class="rpg-box result-stats-box">
          ${
            result.mode === 'premium'
              ? `
                <div class="result-stat-line">
                  <span>FINAL SCORE</span>
                  <span style="color:var(--gold)">${result.score.toLocaleString()} PTS ${isNewRecord ? '<span class="new-record">NEW BEST!</span>' : ''}</span>
                </div>
                <div class="result-stat-line">
                  <span>BEST RECORD</span>
                  <span>${this.highScore.toLocaleString()} PTS</span>
                </div>
                <div class="result-stat-line">
                  <span>WAVE REACHED</span>
                  <span>WAVE ${result.waveReached}</span>
                </div>
              `
              : ''
          }
          ${
            result.mode === 'demon_king'
              ? `
                <div class="result-stat-line">
                  <span>QUEST PROGRESS</span>
                  <span>WAVE ${result.waveReached} / 4</span>
                </div>
              `
              : ''
          }
          <div class="result-stat-line">
            <span>TOTAL DAMAGE</span>
            <span>${result.totalDamageDealt.toLocaleString()}</span>
          </div>
          <div class="result-stat-line">
            <span>CRITICAL HITS</span>
            <span>${result.totalCrits}</span>
          </div>
        </div>

        <div class="summon-actions">
          <button id="btn-rematch" class="rpg-btn rpg-btn-gold">⚔ REMATCH (SAME VOICES)</button>
          <button id="btn-new-voices" class="rpg-btn rpg-btn-green">🎙 NEW VOICES</button>
          <button id="btn-back-menu" class="rpg-btn">MAIN MENU</button>
        </div>
      </section>
    `;

    // Animate winning / surviving sprites
    const t0 = performance.now();
    const drawRes = (now) => {
      if (this.state.screen !== 'result') return;
      const t = (now - t0) / 1000;
      displayFighters.forEach((f, idx) => {
        const c = document.getElementById(`res-canvas-${idx}`);
        if (!c) return;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 72, 72);
        drawPixelSprite(ctx, {
          jobId: f.jobId,
          paletteVariant: f.paletteVariant,
          x: 36,
          y: 62,
          scale: 3,
          flipX: false,
          pose: isDefeatStyle ? 'ko' : 'victory',
          time: t + idx * 0.25,
        });
      });
      this.animRaf = requestAnimationFrame(drawRes);
    };
    this.animRaf = requestAnimationFrame(drawRes);

    document.getElementById('btn-rematch').addEventListener('click', () => {
      chiptune.confirm();
      this.startBattle();
    });

    document.getElementById('btn-new-voices').addEventListener('click', () => {
      chiptune.confirm();
      this.startMode(this.state.mode);
    });

    document.getElementById('btn-back-menu').addEventListener('click', () => {
      chiptune.confirm();
      this.renderMenuScreen();
    });
  }

  escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new VoiceFantasyApp();
});
