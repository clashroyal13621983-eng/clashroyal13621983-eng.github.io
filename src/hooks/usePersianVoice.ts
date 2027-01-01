import { useCallback, useEffect, useRef, useState } from 'react';
import { authenticatedFetch } from '../utils/authFetch';

const MAX_RECORD_MS = 45_000;

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      if (comma === -1) {
        reject(new Error('خواندن فایل صوتی ناموفق بود.'));
        return;
      }
      resolve(result.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error('خواندن فایل صوتی ناموفق بود.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToWavUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

export const SPEECH_RATES = [0.8, 1, 1.25, 1.5] as const;
export type SpeechRate = (typeof SPEECH_RATES)[number];

/**
 * Browser-agnostic Persian (fa-IR) voice hook:
 * - Recording: single-press MediaRecorder -> /api/assistant/transcribe (gemini-3.5-transcribe)
 *   Does NOT depend on phone/OS Web Speech API language packs.
 * - Playback: /api/assistant/tts (gemini-3.8-flash-lite-tts) returning WAV with
 *   client-side caching, stop/mute, replay, and adjustable speed.
 */
export function usePersianVoice() {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<SpeechRate>(1);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const maxTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const onTranscribedRef = useRef<((text: string) => void) | null>(null);

  const clearTimers = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (maxTimerRef.current !== null) {
      window.clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
  };

  const releaseMic = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setSpeakingMessageId(null);
  }, []);

  const stopRecording = useCallback(() => {
    clearTimers();
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      releaseMic();
      setRecording(false);
    }
  }, []);

  const startRecording = useCallback(
    async (onText: (text: string) => void) => {
      setVoiceError(null);
      stopAudio();
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setVoiceError(
          'ضبط صدا فقط روی اتصال امن (HTTPS) در دسترس است. لطفاً نسخه منتشرشده یا مرورگر امن را باز کنید.'
        );
        return;
      }
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === 'undefined'
      ) {
        setVoiceError(
          'مرورگر یا محیط فعلی از ضبط صدای میکروفون پشتیبانی نمی‌کند. می‌توانید سؤال خود را تایپ کنید.'
        );
        return;
      }

      onTranscribedRef.current = onText;
      chunksRef.current = [];
      setRecordingSeconds(0);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;

        const preferredMime = pickSupportedAudioMime();
        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);

        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
        };

        recorder.onstop = async () => {
          clearTimers();
          releaseMic();
          setRecording(false);

          const blobMime = recorder.mimeType || preferredMime || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: blobMime });
          chunksRef.current = [];

          if (blob.size < 400) {
            setVoiceError('صدای ضبط‌شده خیلی کوتاه بود. لطفاً دوباره صحبت کنید.');
            return;
          }

          setTranscribing(true);
          try {
            const audioBase64 = await blobToBase64(blob);
            const response = await authenticatedFetch('/api/assistant/transcribe', {
              method: 'POST',
              body: JSON.stringify({
                audioBase64,
                mimeType: blobMime.split(';')[0] || 'audio/webm',
                language: 'fa-IR',
              }),
            });
            const data = (await response.json()) as { text?: string; error?: string };
            if (!response.ok || !data.text) {
              setVoiceError(data.error || 'تبدیل گفتار به متن ناموفق بود.');
              return;
            }
            onTranscribedRef.current?.(data.text);
          } catch (err) {
            setVoiceError(
              err instanceof Error && err.message
                ? err.message
                : 'خطا در ارسال صدا به سرویس تشخیص گفتار فارسی.'
            );
          } finally {
            setTranscribing(false);
          }
        };

        recorder.start();
        setRecording(true);
        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((s) => s + 1);
        }, 1000);
        maxTimerRef.current = window.setTimeout(() => {
          stopRecording();
        }, MAX_RECORD_MS);
      } catch (err) {
        releaseMic();
        setRecording(false);
        const name = err instanceof DOMException || err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setVoiceError(
            'دسترسی به میکروفون داده نشد. لطفاً اجازه میکروفون را در تنظیمات مرورگر یا گوشی فعال کنید.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setVoiceError('میکروفونی روی این دستگاه شناسایی نشد. می‌توانید سؤال را تایپ کنید.');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setVoiceError('میکروفون توسط برنامه دیگری مشغول است یا قابل استفاده نیست.');
        } else if (name === 'SecurityError') {
          setVoiceError(
            'محیط فعلی دسترسی به میکروفون را محدود کرده است. لطفاً برنامه را در مرورگر اصلی (HTTPS) باز کنید.'
          );
        } else {
          setVoiceError('میکروفون روی این دستگاه در دسترس نیست. می‌توانید سؤال خود را تایپ کنید.');
        }
      }
    },
    [stopAudio, stopRecording]
  );

  const playSpeech = useCallback(
    async (messageId: string, text: string) => {
      setVoiceError(null);
      if (speakingMessageId === messageId) {
        stopAudio();
        return;
      }
      stopAudio();

      try {
        let objectUrl = audioCacheRef.current.get(messageId);
        if (!objectUrl) {
          setLoadingAudioId(messageId);
          const response = await authenticatedFetch('/api/assistant/tts', {
            method: 'POST',
            body: JSON.stringify({ text }),
          });
          const data = (await response.json()) as {
            audioBase64?: string;
            mimeType?: string;
            error?: string;
          };
          if (!response.ok || !data.audioBase64) {
            setVoiceError(data.error || 'پخش صوتی پاسخ ناموفق بود.');
            return;
          }
          objectUrl = base64ToWavUrl(data.audioBase64, data.mimeType || 'audio/wav');
          audioCacheRef.current.set(messageId, objectUrl);
        }

        const audio = new Audio(objectUrl);
        audio.playbackRate = playbackRate;
        audioRef.current = audio;
        setSpeakingMessageId(messageId);
        audio.onended = () => setSpeakingMessageId(null);
        audio.onerror = () => {
          setSpeakingMessageId(null);
          setVoiceError('مرورگر قادر به پخش فایل صوتی پاسخ نیست.');
        };
        await audio.play();
      } catch {
        setSpeakingMessageId(null);
        setVoiceError('خطا در پخش صوتی پاسخ.');
      } finally {
        setLoadingAudioId(null);
      }
    },
    [playbackRate, speakingMessageId, stopAudio]
  );

  const cyclePlaybackRate = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = SPEECH_RATES.indexOf(prev);
      const next = SPEECH_RATES[(idx + 1) % SPEECH_RATES.length];
      if (audioRef.current) {
        audioRef.current.playbackRate = next;
      }
      return next;
    });
  }, []);

  // Cleanup mic, audio, and cached Blob URLs when drawer unmounts
  useEffect(() => {
    const cache = audioCacheRef.current;
    return () => {
      clearTimers();
      releaseMic();
      if (audioRef.current) {
        audioRef.current.pause();
      }
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  return {
    recording,
    transcribing,
    recordingSeconds,
    voiceError,
    setVoiceError,
    startRecording,
    stopRecording,
    speakingMessageId,
    loadingAudioId,
    playbackRate,
    playSpeech,
    stopAudio,
    cyclePlaybackRate,
  };
}
