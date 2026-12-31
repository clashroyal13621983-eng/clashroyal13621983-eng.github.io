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

  try {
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
  } catch {
    return null;
  }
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

let sharedAlarmCtx: AudioContext | null = null;
let alarmSuspendTimer: number | null = null;
const activeAlarmChannels = new Map<
  string,
  { timers: number[]; nodes: Set<OscillatorNode> }
>();

function getAlarmAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    if (!sharedAlarmCtx || sharedAlarmCtx.state === 'closed') {
      sharedAlarmCtx = new AudioCtx();
    }
    if (alarmSuspendTimer !== null) {
      window.clearTimeout(alarmSuspendTimer);
      alarmSuspendTimer = null;
    }
    if (sharedAlarmCtx.state === 'suspended') {
      void sharedAlarmCtx.resume().catch(() => {});
    }
    return sharedAlarmCtx;
  } catch {
    return null;
  }
}

function scheduleAlarmContextSuspendIfIdle(): void {
  if (activeAlarmChannels.size > 0 || !sharedAlarmCtx) return;
  if (alarmSuspendTimer !== null) {
    window.clearTimeout(alarmSuspendTimer);
  }
  alarmSuspendTimer = window.setTimeout(() => {
    alarmSuspendTimer = null;
    if (activeAlarmChannels.size === 0 && sharedAlarmCtx && sharedAlarmCtx.state === 'running') {
      void sharedAlarmCtx.suspend().catch(() => {});
    }
  }, 220);
}

export function stopStationAlarm(channelKey: string): void {
  const entry = activeAlarmChannels.get(channelKey);
  if (!entry) return;
  for (const timerId of entry.timers) {
    window.clearTimeout(timerId);
  }
  entry.timers = [];
  for (const osc of entry.nodes) {
    try {
      osc.onended = null;
      osc.stop();
    } catch {
      // Oscillator may already have finished
    }
    try {
      osc.disconnect();
    } catch {
      // Ignore
    }
  }
  entry.nodes.clear();
  activeAlarmChannels.delete(channelKey);
  scheduleAlarmContextSuspendIfIdle();
}

export function stopAllStationAlarms(): void {
  for (const key of Array.from(activeAlarmChannels.keys())) {
    stopStationAlarm(key);
  }
}

function getGentleAlarmToneProfile(type: AlarmSoundType): {
  freqs: [number, number, number];
  wave: OscillatorType;
  peak: number;
  dur: number;
} {
  switch (type) {
    case 'whistle':
      return { freqs: [880, 987.77, 1174.66], wave: 'sine', peak: 0.2, dur: 0.16 };
    case 'stadium':
      return { freqs: [523.25, 659.25, 783.99], wave: 'triangle', peak: 0.22, dur: 0.18 };
    case 'champions':
      return { freqs: [587.33, 739.99, 880], wave: 'triangle', peak: 0.22, dur: 0.18 };
    case 'goal':
      return { freqs: [659.25, 783.99, 1046.5], wave: 'triangle', peak: 0.22, dur: 0.18 };
    case 'bell':
      return { freqs: [1046.5, 1046.5, 1318.51], wave: 'sine', peak: 0.2, dur: 0.19 };
    case 'arcade':
      return { freqs: [659.25, 880, 1046.5], wave: 'triangle', peak: 0.19, dur: 0.15 };
    case 'gong':
      return { freqs: [440, 523.25, 659.25], wave: 'sine', peak: 0.24, dur: 0.2 };
    case 'siren':
      return { freqs: [783.99, 659.25, 783.99], wave: 'sine', peak: 0.2, dur: 0.17 };
    case 'sonar':
      return { freqs: [987.77, 987.77, 987.77], wave: 'sine', peak: 0.2, dur: 0.18 };
    case 'chime':
    default:
      return { freqs: [783.99, 987.77, 1174.66], wave: 'sine', peak: 0.21, dur: 0.18 };
  }
}

/**
 * Plays strictly 3 short, gentle beeps for a specific station channel,
 * disconnects all audio nodes immediately after completion, and releases
 * the alarm AudioContext when idle so music and Persian voice announcements
 * are never blocked, clipped, or overlapped.
 */
export function playShortEndAlarm(
  channelKey: string,
  type: AlarmSoundType = 'chime',
  staggerMs = 0,
): void {
  try {
    // Stop any previous burst on this exact channel only (never affects other stations)
    stopStationAlarm(channelKey);

    const ctx = getAlarmAudioContext();
    if (!ctx) return;

    const profile = getGentleAlarmToneProfile(type);
    const channel: { timers: number[]; nodes: Set<OscillatorNode> } = {
      timers: [],
      nodes: new Set(),
    };
    activeAlarmChannels.set(channelKey, channel);

    const spacingMs = 340;
    const baseDelay = Math.max(0, Math.min(400, staggerMs));

    const playSingleGentleBeep = (freq: number) => {
      try {
        if (!activeAlarmChannels.has(channelKey)) return;
        const activeCtx = getAlarmAudioContext();
        if (!activeCtx) return;
        const now = activeCtx.currentTime;
        const osc = activeCtx.createOscillator();
        const gain = activeCtx.createGain();
        osc.type = profile.wave;
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(profile.peak, now + 0.02);
        gain.gain.setValueAtTime(profile.peak * 0.85, now + Math.max(0.03, profile.dur * 0.6));
        gain.gain.exponentialRampToValueAtTime(0.0001, now + profile.dur);

        osc.connect(gain);
        gain.connect(activeCtx.destination);
        channel.nodes.add(osc);

        osc.onended = () => {
          channel.nodes.delete(osc);
          try {
            osc.disconnect();
          } catch {
            // Ignore
          }
          try {
            gain.disconnect();
          } catch {
            // Ignore
          }
        };

        osc.start(now);
        osc.stop(now + profile.dur + 0.02);
      } catch {
        // Never let audio playback errors disrupt timers or checkout
      }
    };

    // Exactly 3 short gentle beeps (index 0, 1, 2)
    for (let i = 0; i < 3; i++) {
      const delay = baseDelay + i * spacingMs;
      const freq = profile.freqs[i];
      if (delay === 0) {
        playSingleGentleBeep(freq);
      } else {
        const timerId = window.setTimeout(() => {
          channel.timers = channel.timers.filter((id) => id !== timerId);
          playSingleGentleBeep(freq);
        }, delay);
        channel.timers.push(timerId);
      }
    }

    // Final guaranteed cleanup after all 3 beeps complete
    const totalDoneMs = baseDelay + 2 * spacingMs + Math.ceil(profile.dur * 1000) + 120;
    const cleanupTimer = window.setTimeout(() => {
      stopStationAlarm(channelKey);
    }, totalDoneMs);
    channel.timers.push(cleanupTimer);
  } catch {
    // Never let audio playback errors disrupt timers or checkout
  }
}

export function playEndAlarm(type: AlarmSoundType = 'whistle'): void {
  playShortEndAlarm('preview', type, 0);
}

export function playActionChime(type: 'start' | 'checkout' | 'alert' = 'start'): void {
  try {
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
  } catch {
    // Never let audio playback errors disrupt checkout or station controls
  }
}

export function playWarningBeep(): void {
  try {
    const ctx = getAlarmAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [0, 0.26].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046.5, now + offset);

      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        try {
          osc.disconnect();
        } catch {
          // Ignore
        }
        try {
          gain.disconnect();
        } catch {
          // Ignore
        }
        scheduleAlarmContextSuspendIfIdle();
      };
      osc.start(now + offset);
      osc.stop(now + offset + 0.16);
    });
  } catch {
    // Never let audio playback errors disrupt timer warnings
  }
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
    // Start cleanly after the 3 short gentle end beeps (~1.05s) complete
    delayMs: 1250,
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
