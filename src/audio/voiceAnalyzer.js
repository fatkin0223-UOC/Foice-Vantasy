/**
 * Voice Analyzer & Chopped Voice Cry Sampler
 * Captures real microphone PCM audio, extracts pitch / volume / brightness / vibrato,
 * and plays Voice Fantasy-style chopped & echoed vocal clips during auto-battles.
 */

let sharedAudioCtx = null;
let masterCompressor = null;
let voiceVolumeSetting = 1.3;

export function setVoiceVolume(val) {
  voiceVolumeSetting = Math.max(0, Math.min(2.0, Number(val) || 0));
}

export function getVoiceVolume() {
  return voiceVolumeSetting;
}

export function getAudioContext() {
  if (!sharedAudioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    sharedAudioCtx = new Ctx();
  }
  // iOS WebKit uses 'interrupted' as well as 'suspended' after mic sessions
  if (sharedAudioCtx.state !== 'running') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Shared master output bus with gentle DynamicsCompressor so boosted volumes
 * stay loud and punchy on mobile/desktop speakers without harsh clipping.
 */
export function getAudioOutputNode() {
  const ctx = getAudioContext();
  if (!masterCompressor) {
    if (typeof ctx.createDynamicsCompressor === 'function') {
      masterCompressor = ctx.createDynamicsCompressor();
      masterCompressor.threshold.setValueAtTime(-10, ctx.currentTime);
      masterCompressor.knee.setValueAtTime(12, ctx.currentTime);
      masterCompressor.ratio.setValueAtTime(4, ctx.currentTime);
      masterCompressor.attack.setValueAtTime(0.003, ctx.currentTime);
      masterCompressor.release.setValueAtTime(0.15, ctx.currentTime);
      masterCompressor.connect(ctx.destination);
    } else {
      masterCompressor = ctx.destination;
    }
  }
  return masterCompressor;
}

/**
 * Safari-safe decodeAudioData helper (supports both Promise and callback signatures)
 */
function decodeAudioBuffer(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    const res = ctx.decodeAudioData(
      arrayBuffer.slice(0),
      (decoded) => resolve(decoded),
      (err) => reject(err || new Error('Audio decode failed'))
    );
    if (res && typeof res.then === 'function') {
      res.then(resolve).catch(reject);
    }
  });
}

function pickSupportedMimeType() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
    return '';
  }
  const candidates = [
    'audio/mp4',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch (_) {
      // ignore
    }
  }
  return '';
}

/**
 * iOS & Desktop-proof Live Microphone Recorder
 * Uses native MediaRecorder (+ decodeAudioData) as primary capture for iPhone Safari/Chrome,
 * alongside a live AnalyserNode waveform and PCM ScriptProcessor fallback.
 */
export class VoiceRecorder {
  constructor() {
    this.stream = null;
    this.recordCtx = null;
    this.source = null;
    this.analyser = null;
    this.processor = null;
    this.silentGain = null;
    this.mediaRecorder = null;
    this.recordedBlobs = [];
    this.mimeType = '';
    this.pcmChunks = [];
    this.sampleRate = 44100;
    this.isRecording = false;
    this.timeData = new Uint8Array(256);
  }

  async start() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone requires HTTPS or localhost in this browser.');
    }

    // Unlock shared playback context while inside user gesture
    const playbackCtx = getAudioContext();
    if (playbackCtx.state !== 'running') {
      await playbackCtx.resume().catch(() => {});
    }

    // Simple { audio: true } is far more reliable on iOS Safari & iOS Chrome
    // than disabling echoCancellation/autoGainControl (which can mute iPhone mics).
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    this.recordedBlobs = [];
    this.pcmChunks = [];
    this.mimeType = pickSupportedMimeType();

    // 1. Start native MediaRecorder (most reliable audio capture on iPhone Safari/Chrome)
    if (typeof MediaRecorder !== 'undefined') {
      try {
        const options = this.mimeType ? { mimeType: this.mimeType } : undefined;
        this.mediaRecorder = new MediaRecorder(this.stream, options);
        this.mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            this.recordedBlobs.push(ev.data);
          }
        };
        this.mediaRecorder.start(100);
      } catch (_) {
        this.mediaRecorder = null;
      }
    }

    // 2. Create a fresh AudioContext AFTER getUserMedia resolves so iOS matches the
    //    hardware mic sample rate and never stays stuck in 'interrupted' state!
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.recordCtx = new Ctx();
      if (this.recordCtx.state !== 'running') {
        await this.recordCtx.resume().catch(() => {});
      }
      this.sampleRate = this.recordCtx.sampleRate || 44100;

      this.source = this.recordCtx.createMediaStreamSource(this.stream);
      this.analyser = this.recordCtx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.72;
      this.timeData = new Uint8Array(this.analyser.frequencyBinCount);

      this.source.connect(this.analyser);

      // Fallback raw PCM collector (use tiny non-zero gain so WebKit does not prune graph)
      if (typeof this.recordCtx.createScriptProcessor === 'function') {
        this.processor = this.recordCtx.createScriptProcessor(2048, 1, 1);
        this.silentGain = this.recordCtx.createGain();
        this.silentGain.gain.value = 0.00001;

        this.processor.onaudioprocess = (event) => {
          if (!this.isRecording) return;
          const input = event.inputBuffer.getChannelData(0);
          this.pcmChunks.push(new Float32Array(input));
        };

        this.analyser.connect(this.processor);
        this.processor.connect(this.silentGain);
        this.silentGain.connect(this.recordCtx.destination);
      }
    } catch (_) {
      // Even if live visualizer graph fails on a restricted device, MediaRecorder still captures!
    }

    this.isRecording = true;
  }

  getWaveformBytes() {
    if (!this.analyser) return null;
    this.analyser.getByteTimeDomainData(this.timeData);
    return this.timeData;
  }

  getLiveVolume() {
    if (!this.analyser) return 0;
    this.analyser.getByteTimeDomainData(this.timeData);
    let sum = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / this.timeData.length) * 3.5);
  }

  cleanupNodes() {
    try {
      if (this.processor) {
        this.processor.disconnect();
        this.processor.onaudioprocess = null;
      }
      if (this.analyser) this.analyser.disconnect();
      if (this.source) this.source.disconnect();
      if (this.silentGain) this.silentGain.disconnect();
      if (this.recordCtx && this.recordCtx.state !== 'closed') {
        this.recordCtx.close().catch(() => {});
      }
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
      }
    } catch (_) {
      // Ignore cleanup errors
    }

    this.processor = null;
    this.analyser = null;
    this.source = null;
    this.silentGain = null;
    this.recordCtx = null;
    this.stream = null;
  }

  cancel() {
    this.isRecording = false;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch (_) {}
    }
    this.mediaRecorder = null;
    this.recordedBlobs = [];
    this.pcmChunks = [];
    this.cleanupNodes();
  }

  async stop() {
    this.isRecording = false;

    // Wait for MediaRecorder to flush final audio chunk
    const recorder = this.mediaRecorder;
    this.mediaRecorder = null;

    if (recorder && recorder.state !== 'inactive') {
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        recorder.onstop = finish;
        recorder.onerror = finish;
        setTimeout(finish, 700);
        try {
          recorder.stop();
        } catch (_) {
          finish();
        }
      });
    }

    const blobs = this.recordedBlobs.slice();
    const mime = this.mimeType || (blobs[0] && blobs[0].type) || 'audio/mp4';
    const rawChunks = this.pcmChunks.slice();
    const fallbackSampleRate = this.sampleRate;

    this.recordedBlobs = [];
    this.pcmChunks = [];
    this.cleanupNodes();

    // Resume playback AudioContext now that the mic session is released (critical on iOS!)
    const playbackCtx = getAudioContext();
    if (playbackCtx.state !== 'running') {
      await playbackCtx.resume().catch(() => {});
    }

    // 1. Primary path: decode MediaRecorder blob into crisp PCM AudioBuffer
    if (blobs.length > 0) {
      try {
        const blob = new Blob(blobs, { type: mime });
        if (blob.size > 0) {
          const arrayBuf = await blob.arrayBuffer();
          const decoded = await decodeAudioBuffer(playbackCtx, arrayBuf);
          const channelData = decoded.getChannelData(0);
          let peak = 0;
          for (let i = 0; i < channelData.length; i++) {
            const a = Math.abs(channelData[i]);
            if (a > peak) peak = a;
          }
          if (peak >= 0.0015) {
            return analyzeVoicePCM(channelData, decoded.sampleRate);
          }
        }
      } catch (_) {
        // Fall through to raw PCM fallback
      }
    }

    // 2. Fallback path: concatenated ScriptProcessor PCM chunks
    const totalLength = rawChunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(Math.max(totalLength, 1));
    let offset = 0;
    for (const chunk of rawChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    return analyzeVoicePCM(merged, fallbackSampleRate);
  }
}

/**
 * Trim silence around the active voice burst and normalize amplitude
 */
function trimAndNormalize(pcm, sampleRate) {
  let maxAbs = 0;
  for (let i = 0; i < pcm.length; i++) {
    const a = Math.abs(pcm[i]);
    if (a > maxAbs) maxAbs = a;
  }

  // Detect too-quiet capture (calibrated gently for mobile & iPhone microphones)
  const rawPeak = maxAbs;
  if (maxAbs < 0.0025) {
    return {
      trimmed: pcm.slice(0, Math.min(pcm.length, Math.floor(sampleRate * 0.6))),
      rawPeak,
      activeRms: 0.01,
      tooQuiet: true,
    };
  }

  const threshold = Math.max(0.004, maxAbs * 0.1);
  let start = 0;
  while (start < pcm.length && Math.abs(pcm[start]) < threshold) start++;
  let end = pcm.length - 1;
  while (end > start && Math.abs(pcm[end]) < threshold) end--;

  const pad = Math.floor(sampleRate * 0.06);
  start = Math.max(0, start - pad);
  end = Math.min(pcm.length - 1, end + pad);

  const minLen = Math.floor(sampleRate * 0.25);
  if (end - start < minLen) {
    end = Math.min(pcm.length - 1, start + minLen);
  }

  const slice = pcm.slice(start, end + 1);

  // Measure active RMS before normalization
  let sumSq = 0;
  for (let i = 0; i < slice.length; i++) {
    sumSq += slice[i] * slice[i];
  }
  const activeRms = Math.sqrt(sumSq / Math.max(1, slice.length));

  // Normalize buffer to ~0.88 peak for crisp battle playback (up to 12x for quiet mobile mics)
  const gain = Math.min(12.0, 0.88 / maxAbs);
  const normalized = new Float32Array(slice.length);
  for (let i = 0; i < slice.length; i++) {
    normalized[i] = Math.max(-1, Math.min(1, slice[i] * gain));
  }

  // Smooth fade-in and fade-out to avoid clicks
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.015), Math.floor(normalized.length / 4));
  for (let i = 0; i < fadeSamples; i++) {
    const f = i / fadeSamples;
    normalized[i] *= f;
    normalized[normalized.length - 1 - i] *= f;
  }

  return {
    trimmed: normalized,
    rawPeak,
    activeRms,
    tooQuiet: false,
  };
}

/**
 * Autocorrelation Pitch Estimator on a single frame
 */
function detectFramePitch(frame, sampleRate) {
  const n = frame.length;
  let rms = 0;
  for (let i = 0; i < n; i++) rms += frame[i] * frame[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.03) return null;

  const minLag = Math.floor(sampleRate / 900); // ~900 Hz upper bound
  const maxLag = Math.min(Math.floor(sampleRate / 70), Math.floor(n / 2)); // ~70 Hz lower bound

  let bestLag = -1;
  let bestCorr = 0;

  // Compute lag 0 energy for normalization
  let energy0 = 0;
  for (let i = 0; i < n - maxLag; i++) {
    energy0 += frame[i] * frame[i];
  }
  if (energy0 < 1e-6) return null;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let energyLag = 0;
    const len = n - maxLag;
    for (let i = 0; i < len; i++) {
      const a = frame[i];
      const b = frame[i + lag];
      corr += a * b;
      energyLag += b * b;
    }
    const denom = Math.sqrt(energy0 * energyLag) + 1e-8;
    const normCorr = corr / denom;
    if (normCorr > bestCorr) {
      bestCorr = normCorr;
      bestLag = lag;
    }
  }

  if (bestCorr < 0.42 || bestLag <= 0) return null;
  return sampleRate / bestLag;
}

/**
 * Full acoustic feature extraction from raw PCM -> VoiceProfile + AudioBuffer
 */
export function analyzeVoicePCM(rawPcm, sampleRate) {
  const ctx = getAudioContext();
  const { trimmed, rawPeak, activeRms, tooQuiet } = trimAndNormalize(rawPcm, sampleRate);

  // Build AudioBuffer for playback & chopping
  const audioBuffer = ctx.createBuffer(1, Math.max(trimmed.length, 1024), sampleRate);
  audioBuffer.getChannelData(0).set(trimmed);

  // Frame-by-frame pitch, ZCR (brightness/grit), and energy contour
  const frameSize = Math.min(2048, trimmed.length);
  const hopSize = Math.floor(frameSize / 2);
  const pitches = [];
  const energies = [];
  let totalZcr = 0;
  let frameCount = 0;

  for (let pos = 0; pos + frameSize <= trimmed.length; pos += hopSize) {
    const frame = trimmed.subarray(pos, pos + frameSize);
    frameCount++;

    let zcr = 0;
    let e = 0;
    for (let i = 1; i < frame.length; i++) {
      e += frame[i] * frame[i];
      if ((frame[i - 1] >= 0 && frame[i] < 0) || (frame[i - 1] < 0 && frame[i] >= 0)) {
        zcr++;
      }
    }
    totalZcr += zcr / frame.length;
    energies.push(Math.sqrt(e / frame.length));

    const pitch = detectFramePitch(frame, sampleRate);
    if (pitch) pitches.push(pitch);
  }

  // Median pitch & vibrato/variance (in semitones)
  let pitchHz = 210;
  let pitchVariance = 0.25;
  let voicedRatio = 0;

  if (pitches.length > 0) {
    const sorted = [...pitches].sort((a, b) => a - b);
    pitchHz = sorted[Math.floor(sorted.length / 2)];
    voicedRatio = pitches.length / Math.max(1, frameCount);

    // Semitone standard deviation
    const semis = pitches.map((p) => 12 * Math.log2(p / pitchHz));
    const mean = semis.reduce((a, b) => a + b, 0) / semis.length;
    const varSum = semis.reduce((a, s) => a + (s - mean) * (s - mean), 0) / semis.length;
    pitchVariance = Math.min(1, Math.sqrt(varSum) / 6.5);
  } else {
    // Unvoiced sound (whisper, cough, clap, growl)
    const avgZcr = frameCount > 0 ? totalZcr / frameCount : 0.1;
    pitchHz = Math.round(90 + Math.min(1, avgZcr * 3.5) * 480);
    pitchVariance = 0.15;
  }

  // Brightness / Grit from ZCR & unvoiced ratio
  const avgZcr = frameCount > 0 ? totalZcr / frameCount : 0.08;
  const brightness = Math.min(1, avgZcr * 4.5);
  const noisiness = Math.min(1, (1 - voicedRatio) * 0.75 + brightness * 0.35);

  // Loudness normalized to intuitive 0..1 scale (calibrated for laptop & mobile mics)
  const volume = Math.min(1, Math.pow(activeRms * 5.2, 0.72));
  const peak = Math.min(1, rawPeak * 1.4);

  // Attack sharpness & peak energy index (for chopping the punchiest battle cry slice!)
  let peakFrameIdx = 0;
  let maxFrameEnergy = 0;
  let maxDelta = 0;
  for (let i = 0; i < energies.length; i++) {
    if (energies[i] > maxFrameEnergy) {
      maxFrameEnergy = energies[i];
      peakFrameIdx = i;
    }
    if (i > 0) {
      const d = Math.abs(energies[i] - energies[i - 1]);
      if (d > maxDelta) maxDelta = d;
    }
  }
  const sharpness = Math.min(1, maxDelta * 4.2);
  const peakTimeRatio = energies.length > 1 ? peakFrameIdx / energies.length : 0.35;

  // Deterministic 32-bit hash from waveform fingerprint
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(trimmed.length / 96));
  for (let i = 0; i < trimmed.length; i += step) {
    const quantized = Math.round((trimmed[i] + 1) * 127) & 0xff;
    hash ^= quantized;
    hash = Math.imul(hash, 16777619) >>> 0;
  }

  const durationSec = trimmed.length / sampleRate;

  // Descriptive tone tag for the UI readout
  let toneLabel = 'CLEAR';
  if (noisiness > 0.68) toneLabel = 'WILD / GRITTY';
  else if (pitchVariance > 0.34) toneLabel = 'MELODIC';
  else if (brightness > 0.55) toneLabel = 'SHARP';
  else if (pitchHz < 165) toneLabel = 'DEEP';
  else if (pitchHz > 340) toneLabel = 'BRIGHT';

  return {
    audioBuffer,
    pitchHz: Math.round(pitchHz),
    volume: Number(volume.toFixed(2)),
    peak: Number(peak.toFixed(2)),
    brightness: Number(brightness.toFixed(2)),
    noisiness: Number(noisiness.toFixed(2)),
    pitchVariance: Number(pitchVariance.toFixed(2)),
    sharpness: Number(sharpness.toFixed(2)),
    durationSec: Number(durationSec.toFixed(2)),
    peakTimeRatio,
    toneLabel,
    tooQuiet,
    seed: hash,
  };
}

/**
 * Generates an audible synthetic vocal burst (for mic-less testing or quick presets)
 * and feeds it through the exact same real PCM analyzer + voice chopper!
 */
export function createSyntheticVoiceSample(preset = 'random') {
  const ctx = getAudioContext();
  const sampleRate = ctx.sampleRate;

  const presets = {
    deep_shout: { baseHz: 118, dur: 0.95, amp: 0.72, vibrato: 0.03, noise: 0.12, attack: 0.02 },
    high_whisper: { baseHz: 460, dur: 0.85, amp: 0.14, vibrato: 0.05, noise: 0.18, attack: 0.15 },
    hero_chant: { baseHz: 235, dur: 1.05, amp: 0.48, vibrato: 0.06, noise: 0.05, attack: 0.06 },
    singer_trill: { baseHz: 330, dur: 1.25, amp: 0.36, vibrato: 0.24, noise: 0.03, attack: 0.09 },
    wild_roar: { baseHz: 145, dur: 0.75, amp: 0.82, vibrato: 0.14, noise: 0.62, attack: 0.01 },
    quick_ninja: { baseHz: 370, dur: 0.45, amp: 0.52, vibrato: 0.04, noise: 0.14, attack: 0.015 },
    gentle_hum: { baseHz: 395, dur: 1.1, amp: 0.11, vibrato: 0.08, noise: 0.04, attack: 0.2 },
  };

  const keys = Object.keys(presets);
  const chosenKey = preset === 'random' ? keys[Math.floor(Math.random() * keys.length)] : preset;
  const p = presets[chosenKey] || presets.hero_chant;

  // Add slight natural variation so every press creates a distinct fighter
  const baseHz = p.baseHz * (0.88 + Math.random() * 0.24);
  const dur = p.dur * (0.9 + Math.random() * 0.22);
  const amp = Math.min(0.92, p.amp * (0.85 + Math.random() * 0.3));

  const length = Math.floor(sampleRate * dur);
  const pcm = new Float32Array(length);
  let phase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const progress = i / length;

    // Vocal envelope with syllable modulation
    let env = 1;
    if (t < p.attack) env = t / p.attack;
    else if (progress > 0.78) env = (1 - progress) / 0.22;
    const syllable = 0.72 + 0.28 * Math.sin(t * 14);
    env *= syllable;

    // Vibrato + pitch contour
    const pitchMod = 1 + p.vibrato * Math.sin(2 * Math.PI * 5.8 * t) - 0.06 * progress;
    const freq = baseHz * pitchMod;
    phase += (2 * Math.PI * freq) / sampleRate;

    // Rich vocal-like harmonics (fundamental + 2nd + 3rd formants)
    const harmonic =
      0.58 * Math.sin(phase) +
      0.26 * Math.sin(phase * 2.0) +
      0.14 * Math.sin(phase * 3.0) +
      0.08 * Math.sin(phase * 4.0);

    const noise = (Math.random() * 2 - 1) * p.noise;
    pcm[i] = Math.max(-1, Math.min(1, (harmonic * (1 - p.noise * 0.6) + noise) * env * amp));
  }

  return analyzeVoicePCM(pcm, sampleRate);
}

/**
 * Plays chopped-up & echoed vocal battle cries from a fighter's recorded AudioBuffer!
 * type: 'summon' | 'attack' | 'skill' | 'hurt' | 'ko' | 'victory'
 */
export function playVoiceCry(voiceProfile, type = 'attack', muted = false) {
  if (muted || voiceVolumeSetting <= 0.001 || !voiceProfile || !voiceProfile.audioBuffer) return;

  const ctx = getAudioContext();
  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {});
  }
  const outNode = getAudioOutputNode();

  const buf = voiceProfile.audioBuffer;
  const dur = buf.duration;
  const now = ctx.currentTime;
  const peakOffset = Math.max(0, Math.min(dur * 0.65, dur * (voiceProfile.peakTimeRatio || 0.25) - 0.08));

  // Helper to schedule one chopped slice with crisp highpass & optional echo
  const triggerSlice = ({
    delaySec = 0,
    offset = 0,
    sliceDur = 0.3,
    rateStart = 1.0,
    rateEnd = null,
    gainVal = 0.65,
    withEcho = false,
  }) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const startTime = now + delaySec;
    const safeOffset = Math.max(0, Math.min(Math.max(0, dur - 0.08), offset));
    const safeDur = Math.max(0.08, Math.min(dur - safeOffset, sliceDur));

    src.playbackRate.setValueAtTime(rateStart, startTime);
    if (rateEnd !== null) {
      src.playbackRate.exponentialRampToValueAtTime(
        Math.max(0.25, rateEnd),
        startTime + safeDur / Math.max(0.5, rateStart)
      );
    }

    // Gentle highpass keeps full loudness while removing low mic rumble
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(140, startTime);

    const effectiveGain = Math.min(3.0, gainVal * 1.45 * voiceVolumeSetting);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, startTime);
    env.gain.linearRampToValueAtTime(effectiveGain, startTime + 0.015);
    const playLen = safeDur / Math.max(0.4, rateStart);
    env.gain.setValueAtTime(effectiveGain, startTime + Math.max(0.02, playLen - 0.04));
    env.gain.linearRampToValueAtTime(0.001, startTime + playLen + 0.02);

    src.connect(filter);
    filter.connect(env);
    env.connect(outNode);

    if (withEcho) {
      const delay = ctx.createDelay(0.5);
      delay.delayTime.setValueAtTime(0.14, startTime);
      const fb = ctx.createGain();
      fb.gain.setValueAtTime(0.36, startTime);
      const wet = ctx.createGain();
      wet.gain.setValueAtTime(0.48, startTime);

      env.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(outNode);
    }

    src.start(startTime, safeOffset, safeDur);
  };

  switch (type) {
    case 'summon':
      triggerSlice({
        offset: 0,
        sliceDur: Math.min(dur, 1.15),
        rateStart: 1.0,
        gainVal: 0.72,
        withEcho: true,
      });
      break;

    case 'attack':
      triggerSlice({
        offset: peakOffset,
        sliceDur: Math.min(0.34, dur * 0.55),
        rateStart: 1.08 + Math.random() * 0.08,
        gainVal: 0.62,
        withEcho: false,
      });
      break;

    case 'skill':
      // Classic double-chopped echo battle shout!
      triggerSlice({
        delaySec: 0,
        offset: peakOffset,
        sliceDur: Math.min(0.18, dur * 0.35),
        rateStart: 1.18,
        gainVal: 0.58,
      });
      triggerSlice({
        delaySec: 0.14,
        offset: 0,
        sliceDur: Math.min(0.55, dur * 0.8),
        rateStart: 1.02,
        rateEnd: 1.14,
        gainVal: 0.7,
        withEcho: true,
      });
      break;

    case 'hurt':
      triggerSlice({
        offset: peakOffset,
        sliceDur: Math.min(0.18, dur * 0.3),
        rateStart: 1.38,
        rateEnd: 1.12,
        gainVal: 0.5,
      });
      break;

    case 'ko':
      triggerSlice({
        offset: 0,
        sliceDur: Math.min(0.65, dur * 0.9),
        rateStart: 0.86,
        rateEnd: 0.42,
        gainVal: 0.65,
        withEcho: true,
      });
      break;

    case 'victory':
      triggerSlice({
        delaySec: 0,
        offset: peakOffset,
        sliceDur: Math.min(0.16, dur * 0.3),
        rateStart: 1.12,
        gainVal: 0.55,
      });
      triggerSlice({
        delaySec: 0.17,
        offset: peakOffset,
        sliceDur: Math.min(0.18, dur * 0.32),
        rateStart: 1.24,
        gainVal: 0.6,
      });
      triggerSlice({
        delaySec: 0.35,
        offset: 0,
        sliceDur: Math.min(0.52, dur * 0.8),
        rateStart: 1.32,
        gainVal: 0.68,
        withEcho: true,
      });
      break;

    default:
      triggerSlice({ offset: peakOffset, sliceDur: 0.3, rateStart: 1.0, gainVal: 0.55 });
  }
}
