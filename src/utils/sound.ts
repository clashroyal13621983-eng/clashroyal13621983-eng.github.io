import type {
  AlarmSoundType,
  VoiceGender,
  VoiceRepeatMode,
} from '../types/gamenet';

let sharedAudioCtx: AudioContext | null = null;
let masterBus: GainNode | null = null;

function makeSoftClipCurve(amount = 3.2): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

function getAudioBus(): { ctx: AudioContext; out: AudioNode } | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();

    // Broadcast loudness chain: Pre-drive -> Soft Saturator -> Presence Boost -> Brickwall Limiter
    const preGain = sharedAudioCtx.createGain();
    preGain.gain.setValueAtTime(1.85, sharedAudioCtx.currentTime);

    const saturator = sharedAudioCtx.createWaveShaper();
    saturator.curve = makeSoftClipCurve(2.8);
    saturator.oversample = '2x';

    const presenceBoost = sharedAudioCtx.createBiquadFilter();
    presenceBoost.type = 'peaking';
    presenceBoost.frequency.setValueAtTime(2200, sharedAudioCtx.currentTime);
    presenceBoost.Q.setValueAtTime(0.9, sharedAudioCtx.currentTime);
    presenceBoost.gain.setValueAtTime(5.5, sharedAudioCtx.currentTime);

    const lowCut = sharedAudioCtx.createBiquadFilter();
    lowCut.type = 'highpass';
    lowCut.frequency.setValueAtTime(160, sharedAudioCtx.currentTime);

    const compressor = sharedAudioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-22, sharedAudioCtx.currentTime);
    compressor.knee.setValueAtTime(6, sharedAudioCtx.currentTime);
    compressor.ratio.setValueAtTime(14, sharedAudioCtx.currentTime);
    compressor.attack.setValueAtTime(0.001, sharedAudioCtx.currentTime);
    compressor.release.setValueAtTime(0.12, sharedAudioCtx.currentTime);

    const postGain = sharedAudioCtx.createGain();
    postGain.gain.setValueAtTime(1.0, sharedAudioCtx.currentTime);

    preGain.connect(lowCut);
    lowCut.connect(presenceBoost);
    presenceBoost.connect(saturator);
    saturator.connect(compressor);
    compressor.connect(postGain);
    postGain.connect(sharedAudioCtx.destination);

    masterBus = preGain;
  }

  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }

  return masterBus ? { ctx: sharedAudioCtx, out: masterBus } : null;
}

function playTone(
  ctx: AudioContext,
  out: AudioNode,
  opts: {
    freq: number;
    endFreq?: number;
    start: number;
    dur: number;
    type?: OscillatorType;
    gainPeak?: number;
  },
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type || 'triangle';
  osc.frequency.setValueAtTime(opts.freq, opts.start);
  if (opts.endFreq) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.endFreq),
      opts.start + opts.dur,
    );
  }

  const peak = opts.gainPeak ?? 0.85;
  gain.gain.setValueAtTime(0.001, opts.start);
  gain.gain.exponentialRampToValueAtTime(peak, opts.start + 0.012);
  gain.gain.setValueAtTime(peak * 0.92, opts.start + Math.max(0.02, opts.dur * 0.72));
  gain.gain.exponentialRampToValueAtTime(0.001, opts.start + opts.dur);

  osc.connect(gain);
  gain.connect(out);
  osc.start(opts.start);
  osc.stop(opts.start + opts.dur + 0.03);
}

function playFilteredNoiseBurst(
  ctx: AudioContext,
  out: AudioNode,
  opts: {
    start: number;
    dur: number;
    centerFreq: number;
    q?: number;
    gainPeak?: number;
  },
) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * opts.dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(opts.centerFreq, opts.start);
  filter.Q.setValueAtTime(opts.q ?? 4, opts.start);

  const gain = ctx.createGain();
  const peak = opts.gainPeak ?? 0.35;
  gain.gain.setValueAtTime(0.001, opts.start);
  gain.gain.exponentialRampToValueAtTime(peak, opts.start + 0.015);
  gain.gain.setValueAtTime(peak * 0.8, opts.start + opts.dur * 0.75);
  gain.gain.exponentialRampToValueAtTime(0.001, opts.start + opts.dur);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(opts.start);
  src.stop(opts.start + opts.dur + 0.02);
}

export function playEndAlarm(type: AlarmSoundType = 'whistle'): void {
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;

  if (type === 'whistle') {
    // High-power stadium referee whistle: crisp dual-pea trill + breath hiss across 3 blasts
    [
      { offset: 0, dur: 0.28 },
      { offset: 0.36, dur: 0.28 },
      { offset: 0.74, dur: 0.85 },
    ].forEach(({ offset, dur }) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(2820, now + offset);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(3160, now + offset);

      lfo.frequency.setValueAtTime(46, now + offset);
      lfoGain.gain.setValueAtTime(220, now + offset);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);
      lfoGain.connect(osc2.frequency);

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.95, now + offset + 0.015);
      gain.gain.setValueAtTime(0.9, now + offset + dur * 0.78);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(out);

      osc1.start(now + offset);
      osc2.start(now + offset);
      lfo.start(now + offset);
      osc1.stop(now + offset + dur + 0.02);
      osc2.stop(now + offset + dur + 0.02);
      lfo.stop(now + offset + dur + 0.02);

      playFilteredNoiseBurst(ctx, out, {
        start: now + offset,
        dur,
        centerFreq: 3100,
        q: 3.2,
        gainPeak: 0.38,
      });
    });
    return;
  }

  if (type === 'stadium') {
    // Roaring triple stadium airhorn with bright upper brass harmonics (cuts through room noise)
    [
      { offset: 0, dur: 0.34 },
      { offset: 0.42, dur: 0.34 },
      { offset: 0.84, dur: 0.92 },
    ].forEach(({ offset, dur }) => {
      [466.16, 587.33, 932.33, 1174.66, 1396.91].forEach((freq, idx) => {
        playTone(ctx, out, {
          freq,
          start: now + offset,
          dur,
          type: 'sawtooth',
          gainPeak: idx < 3 ? 0.5 : 0.35,
        });
      });
    });
    return;
  }

  if (type === 'champions') {
    // Bold stadium trumpet victory fanfare with octave doubling
    const melody = [
      { freq: 523.25, offset: 0, dur: 0.18 },
      { freq: 659.25, offset: 0.19, dur: 0.18 },
      { freq: 783.99, offset: 0.38, dur: 0.18 },
      { freq: 1046.5, offset: 0.58, dur: 0.36 },
      { freq: 1318.51, offset: 0.98, dur: 0.72 },
    ];
    melody.forEach((n) => {
      playTone(ctx, out, {
        freq: n.freq,
        start: now + n.offset,
        dur: n.dur,
        type: 'sawtooth',
        gainPeak: 0.58,
      });
      playTone(ctx, out, {
        freq: n.freq * 2,
        start: now + n.offset,
        dur: n.dur,
        type: 'triangle',
        gainPeak: 0.44,
      });
    });
    return;
  }

  if (type === 'goal') {
    // Goal celebration brass blast + final referee double-whistle
    [392, 493.88, 587.33, 783.99, 1174.66].forEach((freq) => {
      playTone(ctx, out, {
        freq,
        start: now,
        dur: 0.85,
        type: 'sawtooth',
        gainPeak: 0.48,
      });
    });
    [0.92, 1.24].forEach((offset, idx) => {
      playTone(ctx, out, {
        freq: 2780,
        start: now + offset,
        dur: idx === 1 ? 0.55 : 0.24,
        type: 'sine',
        gainPeak: 0.95,
      });
      playFilteredNoiseBurst(ctx, out, {
        start: now + offset,
        dur: idx === 1 ? 0.55 : 0.24,
        centerFreq: 2950,
        q: 3.5,
        gainPeak: 0.34,
      });
    });
    return;
  }

  if (type === 'bell') {
    // Loud boxing-ring / reception brass bell (4 piercing metallic strikes)
    [0, 0.26, 0.52, 0.78].forEach((offset, strikeIdx) => {
      const dur = strikeIdx === 3 ? 0.95 : 0.45;
      [1244.5, 2489, 3322, 4186].forEach((freq, i) => {
        playTone(ctx, out, {
          freq,
          start: now + offset,
          dur,
          type: i % 2 === 0 ? 'triangle' : 'sine',
          gainPeak: i === 0 ? 0.95 : 0.55,
        });
      });
    });
    return;
  }

  if (type === 'arcade') {
    // Loud crisp retro arcade fanfare arpeggio + octave sustain
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
    notes.forEach((freq, idx) => {
      const isLast = idx === notes.length - 1;
      playTone(ctx, out, {
        freq,
        start: now + idx * 0.1,
        dur: isLast ? 0.75 : 0.11,
        type: 'square',
        gainPeak: 0.54,
      });
      playTone(ctx, out, {
        freq: freq * 0.5,
        start: now + idx * 0.1,
        dur: isLast ? 0.75 : 0.11,
        type: 'sawtooth',
        gainPeak: 0.32,
      });
    });
    return;
  }

  if (type === 'gong') {
    // Heavy match-end gong with bright shimmering bronze partials for small speakers
    [261.63, 392, 523.25, 783.99, 1046.5, 1567.98, 2217.46].forEach((freq, idx) => {
      playTone(ctx, out, {
        freq,
        endFreq: freq * 0.97,
        start: now,
        dur: 1.65,
        type: idx % 2 === 0 ? 'sawtooth' : 'triangle',
        gainPeak: idx < 3 ? 0.65 : 0.42,
      });
    });
    return;
  }

  if (type === 'siren') {
    // High-visibility dual-tone alert siren (loud across any shop floor)
    const pattern = [1480, 960, 1480, 960, 1480, 960, 1480, 960];
    pattern.forEach((freq, idx) => {
      playTone(ctx, out, {
        freq,
        start: now + idx * 0.16,
        dur: 0.15,
        type: 'sawtooth',
        gainPeak: 0.72,
      });
      playTone(ctx, out, {
        freq: freq * 1.5,
        start: now + idx * 0.16,
        dur: 0.15,
        type: 'square',
        gainPeak: 0.34,
      });
    });
    return;
  }

  if (type === 'sonar') {
    // High-clarity 4-ping resonant radar alert
    [0, 0.34, 0.68, 1.02].forEach((offset) => {
      playTone(ctx, out, {
        freq: 1567.98,
        start: now + offset,
        dur: 0.34,
        type: 'sine',
        gainPeak: 0.98,
      });
      playTone(ctx, out, {
        freq: 3135.96,
        start: now + offset,
        dur: 0.24,
        type: 'triangle',
        gainPeak: 0.56,
      });
    });
    return;
  }

  // 'chime': loud crystal announcement chime
  [783.99, 987.77, 1174.66, 1567.98, 2349.32].forEach((freq, idx) => {
    playTone(ctx, out, {
      freq,
      start: now + idx * 0.15,
      dur: idx === 4 ? 0.75 : 0.36,
      type: 'triangle',
      gainPeak: 0.88,
    });
    playTone(ctx, out, {
      freq: freq * 2,
      start: now + idx * 0.15,
      dur: idx === 4 ? 0.6 : 0.24,
      type: 'sine',
      gainPeak: 0.42,
    });
  });
}

export function playActionChime(type: 'start' | 'checkout' | 'alert' = 'start'): void {
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;

  if (type === 'alert') {
    const notes = [
      { freq: 1567.98, offset: 0, dur: 0.14 },
      { freq: 2093.0, offset: 0.13, dur: 0.14 },
      { freq: 2637.02, offset: 0.27, dur: 0.28 },
    ];
    notes.forEach(({ freq, offset, dur }) => {
      playTone(ctx, out, {
        freq,
        start: now + offset,
        dur,
        type: 'triangle',
        gainPeak: 0.85,
      });
      playTone(ctx, out, {
        freq: freq * 1.5,
        start: now + offset,
        dur: dur * 0.75,
        type: 'sine',
        gainPeak: 0.42,
      });
    });
    return;
  }

  const freqs = type === 'start' ? [659.25, 987.77] : [783.99, 1318.51];
  freqs.forEach((freq, idx) => {
    playTone(ctx, out, {
      freq,
      start: now + idx * 0.08,
      dur: 0.14,
      type: 'triangle',
      gainPeak: 0.52,
    });
  });
}

export function playWarningBeep(): void {
  const bus = getAudioBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const now = ctx.currentTime;

  [0, 0.24, 0.48].forEach((offset) => {
    playTone(ctx, out, {
      freq: 1760,
      start: now + offset,
      dur: 0.16,
      type: 'square',
      gainPeak: 0.72,
    });
    playTone(ctx, out, {
      freq: 2640,
      start: now + offset,
      dur: 0.14,
      type: 'triangle',
      gainPeak: 0.45,
    });
  });
}

// --- Persian Voice Announcements (Web Speech API / fa-IR, male/female/custom voice + repeat mode) ---

export interface VoiceAnnouncementPrefs {
  gender?: VoiceGender;
  voiceName?: string;
  repeatMode?: VoiceRepeatMode;
}

export interface AvailableVoiceOption {
  name: string;
  lang: string;
  isPersian: boolean;
  isMale: boolean;
  isFemale: boolean;
}

const PERSIAN_NUMBER_WORDS: Record<number, string> = {
  1: 'یک',
  2: 'دو',
  3: 'سه',
  4: 'چهار',
};

const MALE_VOICE_HINT_RE =
  /farid|dariush|arman|kaveh|sina|reza|amir|ali|mohammad|mehdi|nima|parsa|mehrad|arash|behnam|male|\bman\b|\bboy\b|مرد|آقا/i;
const FEMALE_VOICE_HINT_RE =
  /dilara|sara|mina|nazanin|maryam|fatemeh|zahra|female|woman|girl|زن|خانم/i;

let speechUnlocked = false;
let voicesListenerBound = false;
let cachedVoices: SpeechSynthesisVoice[] = [];
let pendingRepeatTimers: number[] = [];

function canUseSpeechSynthesis(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

function isPersianVoiceObj(v: SpeechSynthesisVoice): boolean {
  const lang = (v.lang || '').toLowerCase();
  const name = (v.name || '').toLowerCase();
  return (
    lang.startsWith('fa') ||
    name.includes('persian') ||
    name.includes('farsi') ||
    name.includes('فارسی')
  );
}

function refreshCachedVoices(): SpeechSynthesisVoice[] {
  if (!canUseSpeechSynthesis()) return [];
  try {
    const list = window.speechSynthesis.getVoices();
    if (Array.isArray(list) && list.length > 0) {
      cachedVoices = list;
    }
  } catch {
    // Ignore restricted speech API errors
  }
  return cachedVoices;
}

function ensureVoicesListener(): void {
  if (!canUseSpeechSynthesis() || voicesListenerBound) return;
  voicesListenerBound = true;
  refreshCachedVoices();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshCachedVoices);
  } catch {
    try {
      const prev = window.speechSynthesis.onvoiceschanged;
      window.speechSynthesis.onvoiceschanged = function (ev) {
        refreshCachedVoices();
        if (typeof prev === 'function') prev.call(this, ev);
      };
    } catch {
      // Ignore
    }
  }
}

export function isAudioAndSpeechUnlocked(): boolean {
  return speechUnlocked;
}

export function cancelPendingVoiceRepeats(): void {
  for (const id of pendingRepeatTimers) {
    window.clearTimeout(id);
  }
  pendingRepeatTimers = [];
  if (canUseSpeechSynthesis()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}

/**
 * Unlocks Web Audio & primes Web Speech synthesis on the first user gesture
 * (required by mobile and desktop browser autoplay policies).
 */
export function unlockAudioAndSpeech(): void {
  speechUnlocked = true;
  try {
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
  } catch {
    // Ignore
  }
  if (!canUseSpeechSynthesis()) return;
  ensureVoicesListener();
  refreshCachedVoices();
  try {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  } catch {
    // Ignore
  }
}

export function getAvailableSystemVoices(): {
  supported: boolean;
  persian: AvailableVoiceOption[];
  other: AvailableVoiceOption[];
} {
  if (!canUseSpeechSynthesis()) {
    return { supported: false, persian: [], other: [] };
  }
  ensureVoicesListener();
  const voices = refreshCachedVoices();
  const persian: AvailableVoiceOption[] = [];
  const other: AvailableVoiceOption[] = [];
  const seen = new Set<string>();

  for (const v of voices) {
    if (!v.name || seen.has(v.name)) continue;
    seen.add(v.name);
    const haystack = `${v.name || ''} ${v.voiceURI || ''}`;
    const opt: AvailableVoiceOption = {
      name: v.name,
      lang: v.lang || '',
      isPersian: isPersianVoiceObj(v),
      isMale: MALE_VOICE_HINT_RE.test(haystack),
      isFemale: FEMALE_VOICE_HINT_RE.test(haystack),
    };
    if (opt.isPersian) {
      persian.push(opt);
    } else {
      other.push(opt);
    }
  }

  return { supported: true, persian, other };
}

function selectBestPersianVoice(
  gender: VoiceGender = 'male',
  preferredVoiceName?: string,
): {
  voice: SpeechSynthesisVoice | null;
  genderMatched: boolean;
  isPersian: boolean;
  isCustomSelected: boolean;
} {
  ensureVoicesListener();
  const voices = refreshCachedVoices();
  if (voices.length === 0) {
    return {
      voice: null,
      genderMatched: false,
      isPersian: false,
      isCustomSelected: false,
    };
  }

  const trimmedName = (preferredVoiceName || '').trim();
  if (trimmedName) {
    const exact = voices.find((v) => v.name === trimmedName);
    if (exact) {
      const haystack = `${exact.name || ''} ${exact.voiceURI || ''}`;
      const matched =
        gender === 'male'
          ? MALE_VOICE_HINT_RE.test(haystack)
          : FEMALE_VOICE_HINT_RE.test(haystack);
      return {
        voice: exact,
        genderMatched: matched,
        isPersian: isPersianVoiceObj(exact),
        isCustomSelected: true,
      };
    }
  }

  const persianVoices = voices.filter(isPersianVoiceObj);
  if (persianVoices.length === 0) {
    return {
      voice: null,
      genderMatched: false,
      isPersian: false,
      isCustomSelected: false,
    };
  }

  let best: SpeechSynthesisVoice = persianVoices[0];
  let bestScore = -999;
  let bestMatched = false;

  for (const v of persianVoices) {
    const haystack = `${v.name || ''} ${v.voiceURI || ''}`;
    const isMale = MALE_VOICE_HINT_RE.test(haystack);
    const isFemale = FEMALE_VOICE_HINT_RE.test(haystack);
    let score = 0;
    if (gender === 'male') {
      if (isMale) score += 100;
      if (isFemale) score -= 40;
    } else {
      if (isFemale) score += 100;
      if (isMale) score -= 40;
    }
    if ((v.lang || '').toLowerCase() === 'fa-ir') score += 15;
    if (v.localService) score += 5;
    if (v.default) score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = v;
      bestMatched = gender === 'male' ? isMale : isFemale;
    }
  }

  return {
    voice: best,
    genderMatched: bestMatched,
    isPersian: true,
    isCustomSelected: false,
  };
}

export function getPersianVoiceInfo(prefs?: VoiceAnnouncementPrefs): {
  supported: boolean;
  voiceName: string | null;
  isMaleMatched: boolean;
  genderMatched: boolean;
  isPersian: boolean;
  isCustomSelected: boolean;
  hasAnyPersianVoice: boolean;
} {
  if (!canUseSpeechSynthesis()) {
    return {
      supported: false,
      voiceName: null,
      isMaleMatched: false,
      genderMatched: false,
      isPersian: false,
      isCustomSelected: false,
      hasAnyPersianVoice: false,
    };
  }
  const available = getAvailableSystemVoices();
  const gender: VoiceGender = prefs?.gender === 'female' ? 'female' : 'male';
  const picked = selectBestPersianVoice(gender, prefs?.voiceName);
  return {
    supported: true,
    voiceName: picked.voice?.name || null,
    isMaleMatched: gender === 'male' && picked.genderMatched,
    genderMatched: picked.genderMatched,
    isPersian: picked.isPersian,
    isCustomSelected: picked.isCustomSelected,
    hasAnyPersianVoice: available.persian.length > 0,
  };
}

export function speakPersianAnnouncement(
  text: string,
  options?: {
    delayMs?: number;
    gender?: VoiceGender;
    voiceName?: string;
    repeatCount?: number;
    repeatIntervalMs?: number;
  },
): boolean {
  if (!canUseSpeechSynthesis()) return false;
  const cleanText = String(text || '').trim();
  if (!cleanText) return false;

  const gender: VoiceGender = options?.gender === 'female' ? 'female' : 'male';
  const totalRepeats = Math.max(1, Math.min(5, Math.floor(options?.repeatCount ?? 1)));
  const intervalMs = Math.max(2000, options?.repeatIntervalMs ?? 4200);
  const initialDelay = Math.max(0, options?.delayMs ?? 0);

  const speakOnce = () => {
    try {
      const synth = window.speechSynthesis;
      // Always cancel any prior utterance before speaking as requested
      synth.cancel();
      if (synth.paused) {
        synth.resume();
      }

      const utterance = new window.SpeechSynthesisUtterance(cleanText);
      const picked = selectBestPersianVoice(gender, options?.voiceName);
      utterance.lang = 'fa-IR';
      if (picked.voice) {
        utterance.voice = picked.voice;
      }

      if (gender === 'female') {
        utterance.pitch = picked.genderMatched ? 1.06 : 1.18;
        utterance.rate = 0.97;
      } else {
        utterance.pitch = picked.genderMatched ? 0.88 : 0.82;
        utterance.rate = 0.95;
      }
      utterance.volume = 1;
      synth.speak(utterance);
    } catch {
      // Never let speech synthesis errors disrupt app operation
    }
  };

  if (totalRepeats > 1) {
    // Cancel previous repeat queue only when scheduling a fresh multi-repeat announcement
    for (const id of pendingRepeatTimers) {
      window.clearTimeout(id);
    }
    pendingRepeatTimers = [];
  }

  for (let i = 0; i < totalRepeats; i++) {
    const delay = initialDelay + i * intervalMs;
    if (delay > 0) {
      const timerId = window.setTimeout(() => {
        pendingRepeatTimers = pendingRepeatTimers.filter((id) => id !== timerId);
        speakOnce();
      }, delay);
      pendingRepeatTimers.push(timerId);
    } else {
      speakOnce();
    }
  }
  return true;
}

export function announceFiveMinutesLeft(
  stationNumber: 1 | 2 | 3 | 4,
  isCoPlayer = false,
  prefs?: VoiceAnnouncementPrefs,
): boolean {
  const numWord = PERSIAN_NUMBER_WORDS[stationNumber] || String(stationNumber);
  const text = isCoPlayer
    ? `پنج دقیقه به پایان وقت نفر دوم میز ${numWord} باقی مانده است.`
    : `پنج دقیقه به پایان میز ${numWord} باقی مانده است.`;
  return speakPersianAnnouncement(text, {
    delayMs: 380,
    gender: prefs?.gender,
    voiceName: prefs?.voiceName,
    repeatCount: 1,
  });
}

export function announceTimeEnded(
  stationNumber: 1 | 2 | 3 | 4,
  isCoPlayer = false,
  prefs?: VoiceAnnouncementPrefs,
): boolean {
  const numWord = PERSIAN_NUMBER_WORDS[stationNumber] || String(stationNumber);
  const text = isCoPlayer
    ? `تایم وقت نفر دوم میز ${numWord} تمام شده است.`
    : `تایم میز ${numWord} تمام شده است.`;
  const isAlarmRepeat = prefs?.repeatMode === 'alarm';
  return speakPersianAnnouncement(text, {
    delayMs: 480,
    gender: prefs?.gender,
    voiceName: prefs?.voiceName,
    repeatCount: isAlarmRepeat ? 3 : 1,
    repeatIntervalMs: 4200,
  });
}

export function announceVoiceTest(prefs?: VoiceAnnouncementPrefs): boolean {
  unlockAudioAndSpeech();
  return speakPersianAnnouncement(
    'اعلام صوتی فارسی مستر فیفا گیم فعال است.',
    {
      gender: prefs?.gender,
      voiceName: prefs?.voiceName,
      repeatCount: 1,
    },
  );
}
