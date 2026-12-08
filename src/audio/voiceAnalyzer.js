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

  // RMS-windowed onset/offset detection (10ms blocks) eliminates ALL leading silence
  // and stray mic-open clicks so voices hit instantly in sync with battle animations!
  const winSize = Math.max(64, Math.floor(sampleRate * 0.01));
  const numBlocks = Math.max(1, Math.floor(pcm.length / winSize));
  const blockRms = new Float32Array(numBlocks);
  let maxBlockRms = 0;

  for (let b = 0; b < numBlocks; b++) {
    const bStart = b * winSize;
    const bEnd = Math.min(pcm.length, bStart + winSize);
    let sum = 0;
    for (let i = bStart; i < bEnd; i++) {
      sum += pcm[i] * pcm[i];
    }
    const r = Math.sqrt(sum / Math.max(1, bEnd - bStart));
    blockRms[b] = r;
    if (r > maxBlockRms) maxBlockRms = r;
  }

  const startThreshold = Math.max(0.008, maxBlockRms * 0.14);
  const endThreshold = Math.max(0.005, maxBlockRms * 0.07);

  let startBlock = 0;
  while (startBlock < numBlocks - 1 && blockRms[startBlock] < startThreshold) {
    startBlock++;
  }
  let endBlock = numBlocks - 1;
  while (endBlock > startBlock && blockRms[endBlock] < endThreshold) {
    endBlock--;
  }

  // Tight 12ms lead-in (zero noticeable dead air!) + smooth 70ms tail for natural endings
  const leadPad = Math.floor(sampleRate * 0.012);
  const tailPad = Math.floor(sampleRate * 0.07);
  let start = Math.max(0, startBlock * winSize - leadPad);
  let end = Math.min(pcm.length - 1, (endBlock + 1) * winSize + tailPad);

  const minLen = Math.floor(sampleRate * 0.22);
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
 * Per-Class Signature Voice DSP Tuning Profiles
 * Transforms every recorded human voice into each job's distinct fantasy vocal identity!
 */
export const CLASS_VOICE_TUNINGS = {
  warrior: {
    label: 'DEEP & CLEAR',
    rateMult: 0.84,
    gainMult: 1.28,
    lowShelfDb: 5,
    lowShelfHz: 220,
    presenceDb: 4.5,
    presenceHz: 2400,
    reverbMix: 0.08,
    echoMix: 0.0,
    drive: 0,
  },
  monk: {
    label: 'DOJO KIAI PUNCH',
    rateMult: 0.94,
    gainMult: 1.26,
    lowShelfDb: 3,
    lowShelfHz: 260,
    presenceDb: 5,
    presenceHz: 1900,
    drive: 12,
    echoMix: 0.45,
    echoTime: 0.068,
    echoFeedback: 0.3,
    doubleChop: true,
  },
  dark_knight: {
    label: 'ABYSSAL DUAL-VOICE',
    rateMult: 0.72,
    gainMult: 1.22,
    lowShelfDb: 6,
    lowShelfHz: 190,
    lowPassHz: 2600,
    drive: 22,
    reverbMix: 0.55,
    reverbDecay: 3.2,
    echoMix: 0.35,
    echoTime: 0.17,
    echoFeedback: 0.42,
    harmonyRate: 0.56, // Eerie sub-octave shadow demon layer!
    harmonyGain: 0.65,
  },
  dragon_knight: {
    label: 'SKY-WIND SOAR',
    rateMult: 0.98,
    gainMult: 1.18,
    presenceDb: 4,
    presenceHz: 2800,
    soarSweep: 1.16, // Upward wind-diving pitch glide!
    reverbMix: 0.36,
    reverbDecay: 2.2,
    echoMix: 0.42,
    echoTime: 0.13,
    echoFeedback: 0.4,
    vibratoHz: 9,
    vibratoDepth: 0.035,
  },
  paladin: {
    label: 'HOLY CATHEDRAL CHOIR',
    rateMult: 0.90,
    gainMult: 1.18,
    lowShelfDb: 3,
    lowShelfHz: 240,
    highShelfDb: 4,
    highShelfHz: 4000,
    reverbMix: 0.62,
    reverbDecay: 2.8,
    harmonyRate: 1.498, // Golden angelic perfect-fifth choir twin!
    harmonyGain: 0.45,
  },
  black_mage: {
    label: 'ARCANE REVERB & ECHO',
    rateMult: 1.08,
    gainMult: 1.12,
    highShelfDb: 3,
    highShelfHz: 3200,
    reverbMix: 0.78,
    reverbDecay: 3.6,
    echoMix: 0.68,
    echoTime: 0.165,
    echoFeedback: 0.56,
    vibratoHz: 6.5,
    vibratoDepth: 0.045,
  },
  white_mage: {
    label: 'ANGELIC BELL HALO',
    rateMult: 1.18,
    gainMult: 1.08,
    highShelfDb: 6,
    highShelfHz: 4200,
    reverbMix: 0.72,
    reverbDecay: 3.0,
    echoMix: 0.32,
    echoTime: 0.15,
    echoFeedback: 0.36,
    harmonyRate: 1.5, // Sparkling high-fifth celestial halo!
    harmonyGain: 0.35,
  },
  thief: {
    label: 'SHADOW-CLONE ZIP',
    rateMult: 1.34,
    gainMult: 1.15,
    presenceDb: 5,
    presenceHz: 3400,
    echoMix: 0.62,
    echoTime: 0.048, // Ultra-fast ninja clone triple-tap!
    echoFeedback: 0.52,
  },
  bard: {
    label: 'HIGH AUTOTUNE POP',
    rateMult: 1.28,
    gainMult: 1.15,
    highShelfDb: 4.5,
    highShelfHz: 3600,
    presenceDb: 5.5,
    presenceHz: 2300,
    autotune: true, // Hard-stepped musical pentatonic pitch quantization!
    reverbMix: 0.38,
    reverbDecay: 1.8,
    echoMix: 0.3,
    echoTime: 0.12,
    echoFeedback: 0.34,
    harmonyRate: 1.26, // Pop major-third vocal shimmer!
    harmonyGain: 0.32,
  },
  monster: {
    label: 'SAVAGE DISTORTION ROAR',
    rateMult: 0.66,
    gainMult: 1.38,
    lowShelfDb: 8,
    lowShelfHz: 180,
    lowPassHz: 3200,
    drive: 72, // Heavy monster fuzz distortion!
    ringModHz: 44, // Growling beast vocal-cord modulation!
    reverbMix: 0.32,
    reverbDecay: 2.0,
  },
};

export function getClassVoiceTuning(jobId) {
  return CLASS_VOICE_TUNINGS[jobId] || {
    label: 'CLASSIC RETRO',
    rateMult: 1.0,
    gainMult: 1.1,
    reverbMix: 0.15,
  };
}

// Cached synthesized Convolver Reverb impulses & WaveShaper distortion curves
const reverbImpulseCache = new Map();
const distortionCurveCache = new Map();

function getReverbImpulse(ctx, decaySec = 2.4) {
  const key = `${ctx.sampleRate}_${decaySec.toFixed(1)}`;
  if (reverbImpulseCache.has(key)) return reverbImpulseCache.get(key);

  const length = Math.floor(ctx.sampleRate * Math.min(4.0, Math.max(0.8, decaySec)));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, 2.35);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  reverbImpulseCache.set(key, impulse);
  return impulse;
}

function getDistortionCurve(amount = 40) {
  const key = Math.round(amount);
  if (distortionCurveCache.has(key)) return distortionCurveCache.get(key);

  const samples = 2048;
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + key) * x * 20 * deg) / (Math.PI + key * Math.abs(x));
  }
  distortionCurveCache.set(key, curve);
  return curve;
}

/**
 * Plays chopped-up & class-tuned vocal battle cries from a fighter's recorded AudioBuffer!
 * type: 'summon' | 'attack' | 'skill' | 'hurt' | 'ko' | 'victory'
 */
export function playVoiceCry(voiceProfile, type = 'attack', muted = false, explicitJobId = null) {
  if (muted || voiceVolumeSetting <= 0.001 || !voiceProfile || !voiceProfile.audioBuffer) return;

  const ctx = getAudioContext();
  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {});
  }
  const outNode = getAudioOutputNode();

  const jobId = explicitJobId || voiceProfile.jobId || null;
  const fx = getClassVoiceTuning(jobId);

  const buf = voiceProfile.audioBuffer;
  const dur = buf.duration;
  const now = ctx.currentTime;
  const peakOffset = Math.max(0, Math.min(dur * 0.65, dur * (voiceProfile.peakTimeRatio || 0.25) - 0.08));

  // Helper to schedule full phrase routed through the class's bespoke DSP FX chain
  // Automatically speeds up longer sentences to stay tightly synced with battle timing!
  const triggerSlice = ({
    delaySec = 0,
    offset = 0,
    sliceDur = 0.3,
    rateStart = 1.0,
    rateEnd = null,
    gainVal = 0.65,
    withEcho = false,
    maxPlaySec = null,
  }) => {
    const startTime = now + delaySec;
    const safeOffset = Math.max(0, Math.min(Math.max(0, dur - 0.08), offset));
    const safeDur = Math.max(0.08, Math.min(dur - safeOffset, sliceDur));

    let tunedRateStart = Math.max(0.38, Math.min(2.4, rateStart * (fx.rateMult || 1.0)));
    let tunedRateEnd = rateEnd !== null ? Math.max(0.28, Math.min(2.6, rateEnd * (fx.rateMult || 1.0))) : null;
    if (fx.soarSweep && (type === 'attack' || type === 'skill' || type === 'summon')) {
      tunedRateEnd = Math.min(2.5, tunedRateStart * fx.soarSweep);
    }

    // Dynamic Battle-Sync Speedup: if the full sentence would outrun the action window,
    // speed it up smoothly so the whole sentence finishes right in sync with the fight!
    const baseAvgRate = tunedRateEnd !== null ? (tunedRateStart + tunedRateEnd) / 2 : tunedRateStart;
    const naturalPlaySec = safeDur / Math.max(0.32, baseAvgRate);
    if (maxPlaySec && naturalPlaySec > maxPlaySec) {
      const fitMult = Math.min(2.45, naturalPlaySec / maxPlaySec);
      tunedRateStart = Math.min(2.85, tunedRateStart * fitMult);
      if (tunedRateEnd !== null) {
        tunedRateEnd = Math.min(2.85, tunedRateEnd * fitMult);
      }
    }

    const avgRate = tunedRateEnd !== null ? (tunedRateStart + tunedRateEnd) / 2 : tunedRateStart;
    const playLen = safeDur / Math.max(0.32, avgRate);

    // Build primary vocal source
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(tunedRateStart, startTime);

    if (fx.autotune && type !== 'ko') {
      // Iconic T-Pain / Vocaloid hard-stepped musical pentatonic autotune jumps!
      const scaleSteps = [1.0, 1.1225, 1.2599, 1.4983, 1.2599, 1.1225, 1.4983, 1.6818];
      const stepLen = 0.068;
      const numSteps = Math.max(2, Math.floor(playLen / stepLen));
      for (let s = 0; s < numSteps; s++) {
        const tStep = startTime + s * stepLen;
        const mult = scaleSteps[(s + (type === 'skill' ? 2 : 0)) % scaleSteps.length];
        const targetRate = Math.min(2.5, tunedRateStart * mult);
        // Ultra-fast 8ms snap creates authentic robotic autotune pitch quantization!
        src.playbackRate.setValueAtTime(targetRate, tStep);
      }
    } else if (tunedRateEnd !== null) {
      src.playbackRate.exponentialRampToValueAtTime(tunedRateEnd, startTime + playLen);
    }

    // Optional vibrato LFO on playbackRate (Black Mage shimmer / Dragon Knight wind)
    if (fx.vibratoHz && fx.vibratoDepth && !fx.autotune) {
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      vib.frequency.setValueAtTime(fx.vibratoHz, startTime);
      vibGain.gain.setValueAtTime(tunedRateStart * fx.vibratoDepth, startTime);
      vib.connect(vibGain);
      vibGain.connect(src.playbackRate);
      vib.start(startTime);
      vib.stop(startTime + playLen + 0.08);
    }

    // Mix bus for primary voice + optional harmony twin (Paladin choir, Dark Knight demon, White Mage halo, Bard pop)
    const preFxMix = ctx.createGain();
    preFxMix.gain.setValueAtTime(1.0, startTime);
    src.connect(preFxMix);

    if (fx.harmonyRate && fx.harmonyGain) {
      const harm = ctx.createBufferSource();
      harm.buffer = buf;
      const hRate = Math.max(0.32, Math.min(2.6, tunedRateStart * fx.harmonyRate));
      harm.playbackRate.setValueAtTime(hRate, startTime);
      if (tunedRateEnd !== null && !fx.autotune) {
        harm.playbackRate.exponentialRampToValueAtTime(
          Math.max(0.28, Math.min(2.6, tunedRateEnd * fx.harmonyRate)),
          startTime + playLen
        );
      }
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(fx.harmonyGain, startTime);
      harm.connect(hGain);
      hGain.connect(preFxMix);
      harm.start(startTime, safeOffset, safeDur);
    }

    // Chain: Highpass -> Optional EQ shelves -> Optional Distortion -> Optional RingMod -> Envelope
    let node = preFxMix;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(fx.lowShelfDb ? 85 : 140, startTime);
    node.connect(hp);
    node = hp;

    if (fx.lowShelfDb) {
      const ls = ctx.createBiquadFilter();
      ls.type = 'lowshelf';
      ls.frequency.setValueAtTime(fx.lowShelfHz || 220, startTime);
      ls.gain.setValueAtTime(fx.lowShelfDb, startTime);
      node.connect(ls);
      node = ls;
    }

    if (fx.presenceDb) {
      const pk = ctx.createBiquadFilter();
      pk.type = 'peaking';
      pk.frequency.setValueAtTime(fx.presenceHz || 2400, startTime);
      pk.Q.setValueAtTime(1.1, startTime);
      pk.gain.setValueAtTime(fx.presenceDb, startTime);
      node.connect(pk);
      node = pk;
    }

    if (fx.highShelfDb) {
      const hs = ctx.createBiquadFilter();
      hs.type = 'highshelf';
      hs.frequency.setValueAtTime(fx.highShelfHz || 3800, startTime);
      hs.gain.setValueAtTime(fx.highShelfDb, startTime);
      node.connect(hs);
      node = hs;
    }

    if (fx.lowPassHz) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(fx.lowPassHz, startTime);
      node.connect(lp);
      node = lp;
    }

    // WaveShaper Distortion (Echo Beast savage roar / Dark Knight grit / Monk punch!)
    if (fx.drive && fx.drive > 0 && typeof ctx.createWaveShaper === 'function') {
      const shaper = ctx.createWaveShaper();
      shaper.curve = getDistortionCurve(fx.drive);
      shaper.oversample = '2x';
      node.connect(shaper);
      node = shaper;
    }

    // Ring-Modulation Growl for Echo Beast!
    if (fx.ringModHz) {
      const ringGain = ctx.createGain();
      ringGain.gain.setValueAtTime(0.65, startTime);
      const modOsc = ctx.createOscillator();
      const modDepth = ctx.createGain();
      modOsc.type = 'sawtooth';
      modOsc.frequency.setValueAtTime(fx.ringModHz, startTime);
      modDepth.gain.setValueAtTime(0.45, startTime);
      modOsc.connect(modDepth);
      modDepth.connect(ringGain.gain);
      modOsc.start(startTime);
      modOsc.stop(startTime + playLen + 0.08);
      node.connect(ringGain);
      node = ringGain;
    }

    // Master Envelope Gain (keeps full recording audible through the very last syllable)
    const effectiveGain = Math.min(3.2, gainVal * 1.4 * (fx.gainMult || 1.0) * voiceVolumeSetting);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, startTime);
    env.gain.linearRampToValueAtTime(effectiveGain, startTime + 0.015);
    env.gain.setValueAtTime(effectiveGain, startTime + Math.max(0.03, playLen - 0.02));
    env.gain.linearRampToValueAtTime(0.001, startTime + playLen + 0.06);

    node.connect(env);
    env.connect(outNode);

    // Class Convolution Reverb Send (Black Mage cavern, White Mage halo, Paladin cathedral, Dark Knight abyss!)
    const reverbAmount = fx.reverbMix || 0;
    if (reverbAmount > 0.02 && typeof ctx.createConvolver === 'function') {
      const convolver = ctx.createConvolver();
      convolver.buffer = getReverbImpulse(ctx, fx.reverbDecay || 2.2);
      const revWet = ctx.createGain();
      revWet.gain.setValueAtTime(reverbAmount, startTime);
      env.connect(convolver);
      convolver.connect(revWet);
      revWet.connect(outNode);
    }

    // Class Echo / Feedback Delay Send (Ninja shadow-clone, Black Mage arcane echo, Monk dojo slap, or skill echo)
    const classEchoMix = fx.echoMix || 0;
    const useEcho = withEcho || classEchoMix > 0.02;
    if (useEcho) {
      const delay = ctx.createDelay(0.6);
      delay.delayTime.setValueAtTime(fx.echoTime || 0.14, startTime);
      const fb = ctx.createGain();
      fb.gain.setValueAtTime(fx.echoFeedback || 0.36, startTime);
      const wet = ctx.createGain();
      wet.gain.setValueAtTime(Math.max(withEcho ? 0.45 : 0, classEchoMix), startTime);

      env.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(outNode);
    }

    src.start(startTime, safeOffset, safeDur);
  };

  // Play the FULL recorded sentence from start to finish, auto-sped up if long to match battle timing!
  switch (type) {
    case 'summon':
      triggerSlice({
        offset: 0,
        sliceDur: dur,
        rateStart: 1.0,
        gainVal: 0.76,
        withEcho: true,
        maxPlaySec: 2.4,
      });
      break;

    case 'attack':
      triggerSlice({
        offset: 0,
        sliceDur: dur,
        rateStart: 1.02 + Math.random() * 0.06,
        gainVal: 0.72,
        withEcho: false,
        maxPlaySec: 0.85,
      });
      break;

    case 'skill':
      triggerSlice({
        offset: 0,
        sliceDur: dur,
        rateStart: 1.04,
        rateEnd: 1.12,
        gainVal: 0.8,
        withEcho: true,
        maxPlaySec: 1.15,
      });
      break;

    case 'hurt':
      triggerSlice({
        offset: 0,
        sliceDur: dur,
        rateStart: 1.24,
        rateEnd: 1.08,
        gainVal: 0.62,
        maxPlaySec: 0.55,
      });
      break;

    case 'ko':
      triggerSlice({
        offset: 0,
        sliceDur: dur,
        rateStart: 0.9,
        rateEnd: 0.48,
        gainVal: 0.74,
        withEcho: true,
        maxPlaySec: 1.35,
      });
      break;

    case 'victory':
      triggerSlice({
        offset: 0,
        sliceDur: dur,
        rateStart: 1.12,
        rateEnd: 1.2,
        gainVal: 0.78,
        withEcho: true,
        maxPlaySec: 1.85,
      });
      break;

    default:
      triggerSlice({ offset: 0, sliceDur: dur, rateStart: 1.0, gainVal: 0.7, maxPlaySec: 1.0 });
  }
}
