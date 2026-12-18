import { toEnglishDigits } from './jalali';

export const DEFAULT_STATS_PIN = '1234';

const STORAGE_KEYS = {
  PIN_HASH: 'mrfifa_stats_pin_hash_v1',
  WEBAUTHN_CRED_ID: 'mrfifa_webauthn_cred_id_v1',
} as const;

export function isValidPinFormat(pin: string): boolean {
  const normalized = toEnglishDigits(pin).trim();
  return /^\d{4,6}$/.test(normalized);
}

export async function hashPinCode(rawPin: string): Promise<string> {
  const normalized = toEnglishDigits(rawPin).trim();
  const payload = `mrfifa-stats-lock:${normalized}`;

  if (
    typeof window !== 'undefined' &&
    window.crypto &&
    window.crypto.subtle &&
    typeof TextEncoder !== 'undefined'
  ) {
    try {
      const encoded = new TextEncoder().encode(payload);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below when SubtleCrypto is unavailable
    }
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i += 1) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fb_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function getLocalPinHash(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(STORAGE_KEYS.PIN_HASH) || '';
}

export function setLocalPinHash(hash: string): void {
  if (typeof window === 'undefined') return;
  if (hash) {
    localStorage.setItem(STORAGE_KEYS.PIN_HASH, hash);
  } else {
    localStorage.removeItem(STORAGE_KEYS.PIN_HASH);
  }
}

export async function verifyPinCode(
  inputPin: string,
  syncedHash?: string,
): Promise<boolean> {
  const clean = toEnglishDigits(inputPin).trim();
  if (!isValidPinFormat(clean)) return false;

  const activeHash = (syncedHash || getLocalPinHash()).trim();
  const expectedHash = activeHash || (await hashPinCode(DEFAULT_STATS_PIN));
  const candidateHash = await hashPinCode(clean);
  return candidateHash === expectedHash;
}

export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const uaMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent,
    );
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return uaMobile || (coarsePointer && window.innerWidth < 1024);
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !==
      'function'
  ) {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function hasRegisteredBiometric(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(localStorage.getItem(STORAGE_KEYS.WEBAUTHN_CRED_ID));
}

export function clearRegisteredBiometric(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(STORAGE_KEYS.WEBAUTHN_CRED_ID);
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function createRandomChallenge(): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(32);
  const challenge = new Uint8Array(buffer);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(challenge);
  } else {
    for (let i = 0; i < challenge.length; i += 1) {
      challenge[i] = Math.floor(Math.random() * 256);
    }
  }
  return challenge;
}

export async function registerBiometricCredential(
  userDisplayName = 'مدیر گیم‌نت mrfifa',
): Promise<{ ok: boolean; error?: string }> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    !navigator.credentials?.create
  ) {
    return {
      ok: false,
      error: 'مرورگر این دستگاه از احراز هویت اثر انگشت پشتیبانی نمی‌کند.',
    };
  }

  try {
    const userId = new Uint8Array(new ArrayBuffer(16));
    window.crypto.getRandomValues(userId);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: createRandomChallenge(),
        rp: {
          name: 'mrfifa — مدیریت گیم نت',
          id: window.location.hostname,
        },
        user: {
          id: userId,
          name: 'mrfifa-owner',
          displayName: userDisplayName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential || !credential.rawId) {
      return {
        ok: false,
        error: 'ثبت اثر انگشت تکمیل نشد. لطفاً دوباره تلاش کنید.',
      };
    }

    localStorage.setItem(
      STORAGE_KEYS.WEBAUTHN_CRED_ID,
      bufferToBase64Url(credential.rawId),
    );
    return { ok: true };
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'SecurityError') {
      return {
        ok: false,
        error:
          'در حالت پیش‌نمایش محدود مرورگر، اثر انگشت مسدود است (پس از باز کردن مستقیم یا نصب اپلیکیشن کار می‌کند). فعلاً از رمز عددی استفاده کنید.',
      };
    }
    if (name === 'NotAllowedError') {
      return {
        ok: false,
        error: 'اسکن اثر انگشت لغو شد یا در این پنجره مجاز نبود. از رمز عددی استفاده کنید.',
      };
    }
    return {
      ok: false,
      error: 'امکان فعال‌سازی حسگر اثر انگشت در این مرورگر وجود نداشت. از رمز عددی استفاده کنید.',
    };
  }
}

export async function authenticateBiometricCredential(): Promise<{
  ok: boolean;
  needsRegistration?: boolean;
  error?: string;
}> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    !navigator.credentials?.get
  ) {
    return {
      ok: false,
      error: 'مرورگر این دستگاه از اثر انگشت (WebAuthn) پشتیبانی نمی‌کند.',
    };
  }

  const storedCredId = localStorage.getItem(STORAGE_KEYS.WEBAUTHN_CRED_ID);
  if (!storedCredId) {
    return { ok: false, needsRegistration: true };
  }

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: createRandomChallenge(),
        rpId: window.location.hostname,
        allowCredentials: [
          {
            type: 'public-key',
            id: base64UrlToBuffer(storedCredId),
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return { ok: false, error: 'احراز هویت اثر انگشت تایید نشد.' };
    }
    return { ok: true };
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'InvalidStateError') {
      clearRegisteredBiometric();
      return {
        ok: false,
        needsRegistration: true,
        error: 'شناسه اثر انگشت قبلی منقضی شده است؛ لطفاً دوباره اثر انگشت را ثبت کنید.',
      };
    }
    if (name === 'SecurityError') {
      return {
        ok: false,
        error:
          'مرورگر در حالت پیش‌نمایش اجازه دسترسی به حسگر را نداد. لطفاً با رمز عددی وارد شوید.',
      };
    }
    if (name === 'NotAllowedError') {
      return {
        ok: false,
        error: 'اسکن اثر انگشت لغو شد. می‌توانید دوباره تلاش کنید یا از رمز عددی استفاده کنید.',
      };
    }
    return {
      ok: false,
      error: 'تایید اثر انگشت انجام نشد. لطفاً از رمز عددی استفاده کنید.',
    };
  }
}
