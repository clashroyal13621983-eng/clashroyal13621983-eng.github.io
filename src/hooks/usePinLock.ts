import { useCallback, useEffect, useState } from 'react';

const PIN_HASH_KEY = 'daftar-hesab-pin-hash';
const PIN_SALT_KEY = 'daftar-hesab-pin-salt';
const BIO_CRED_KEY = 'daftar-hesab-bio-cred-id';

async function sha256Hex(text: string): Promise<string> {
  const enc = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64Url(bytes: ArrayBuffer): string {
  const arr = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBuffer(value: string): ArrayBuffer {
  const pad = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + pad).replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const buf = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    view[i] = binary.charCodeAt(i);
  }
  return buf;
}

function randomBuffer(length: number): ArrayBuffer {
  const buf = new ArrayBuffer(length);
  crypto.getRandomValues(new Uint8Array(buf));
  return buf;
}

function readStoredItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function mapBiometricError(err: unknown): string {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  if (name === 'SecurityError' || msg.includes('permissions policy') || msg.includes('iframe')) {
    return 'دسترسی به حسگر اثر انگشت در این پنجره محدود است. برنامه را مستقیماً در مرورگر اصلی (HTTPS) باز کنید یا از رمز عددی استفاده نمایید.';
  }
  if (name === 'NotAllowedError') {
    return 'تأیید اثر انگشت لغو شد یا در دسترس نبود. می‌توانید دوباره تلاش کنید یا رمز را وارد نمایید.';
  }
  if (name === 'NotSupportedError') {
    return 'این دستگاه یا مرورگر از اثر انگشت وب پشتیبانی نمی‌کند.';
  }
  return 'تأیید اثر انگشت انجام نشد. لطفاً از رمز عددی استفاده کنید.';
}

export function usePinLock() {
  const [hasPin, setHasPin] = useState<boolean>(() => Boolean(readStoredItem(PIN_HASH_KEY)));
  const [biometricEnabled, setBiometricEnabled] = useState<boolean>(() =>
    Boolean(readStoredItem(BIO_CRED_KEY) && readStoredItem(PIN_HASH_KEY))
  );
  const [biometricSupported, setBiometricSupported] = useState<boolean>(false);
  const [locked, setLocked] = useState<boolean>(() => Boolean(readStoredItem(PIN_HASH_KEY)));

  useEffect(() => {
    let active = true;
    const checkSupport = async () => {
      try {
        if (
          typeof window !== 'undefined' &&
          window.isSecureContext &&
          typeof window.PublicKeyCredential !== 'undefined' &&
          typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable ===
            'function'
        ) {
          const available =
            await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
          if (active) setBiometricSupported(Boolean(available));
        } else if (active) {
          setBiometricSupported(false);
        }
      } catch {
        if (active) setBiometricSupported(false);
      }
    };
    void checkSupport();
    return () => {
      active = false;
    };
  }, []);

  const setPin = useCallback(async (pin: string) => {
    const clean = pin.replace(/[^0-9]/g, '');
    if (clean.length < 4 || clean.length > 6) {
      throw new Error('رمز عبور باید بین ۴ تا ۶ رقم باشد.');
    }
    const salt = randomSalt();
    const hash = await sha256Hex(`${salt}:${clean}`);
    window.localStorage.setItem(PIN_SALT_KEY, salt);
    window.localStorage.setItem(PIN_HASH_KEY, hash);
    setHasPin(true);
    setLocked(false);
  }, []);

  const verifyPin = useCallback(async (pin: string): Promise<boolean> => {
    const storedHash = readStoredItem(PIN_HASH_KEY);
    const storedSalt = readStoredItem(PIN_SALT_KEY);
    if (!storedHash || !storedSalt) return true;
    const clean = pin.replace(/[^0-9]/g, '');
    const attempt = await sha256Hex(`${storedSalt}:${clean}`);
    const ok = attempt === storedHash;
    if (ok) setLocked(false);
    return ok;
  }, []);

  const enableBiometric = useCallback(async () => {
    if (!readStoredItem(PIN_HASH_KEY)) {
      throw new Error('ابتدا رمز ۴ تا ۶ رقمی را به‌عنوان روش پشتیبان فعال کنید.');
    }
    if (!window.isSecureContext || typeof window.PublicKeyCredential === 'undefined') {
      throw new Error('این مرورگر یا دستگاه از حسگر اثر انگشت وب پشتیبانی نمی‌کند.');
    }
    try {
      const credential = await navigator.credentials.create({
        publicKey: {
          challenge: randomBuffer(32),
          rp: {
            name: 'بدهکاران mrfifa',
          },
          user: {
            id: randomBuffer(16),
            name: 'owner-local',
            displayName: 'مدیر مغازه',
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
      });
      if (!credential || !(credential instanceof PublicKeyCredential)) {
        throw new Error('ثبت اثر انگشت تکمیل نشد.');
      }
      const credId = bytesToBase64Url(credential.rawId);
      window.localStorage.setItem(BIO_CRED_KEY, credId);
      setBiometricEnabled(true);
    } catch (err) {
      throw new Error(mapBiometricError(err));
    }
  }, []);

  const disableBiometric = useCallback(() => {
    window.localStorage.removeItem(BIO_CRED_KEY);
    setBiometricEnabled(false);
  }, []);

  const verifyBiometric = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const credId = readStoredItem(BIO_CRED_KEY);
    if (!credId) {
      return { ok: false, error: 'اثر انگشت هنوز فعال نشده است.' };
    }
    try {
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge: randomBuffer(32),
          allowCredentials: [
            {
              type: 'public-key',
              id: base64UrlToBuffer(credId),
              transports: ['internal'],
            },
          ],
          userVerification: 'required',
          timeout: 60000,
        },
      });
      if (assertion) {
        setLocked(false);
        return { ok: true };
      }
      return { ok: false, error: 'تأیید اثر انگشت ناموفق بود.' };
    } catch (err) {
      return { ok: false, error: mapBiometricError(err) };
    }
  }, []);

  const clearPin = useCallback(() => {
    window.localStorage.removeItem(PIN_HASH_KEY);
    window.localStorage.removeItem(PIN_SALT_KEY);
    window.localStorage.removeItem(BIO_CRED_KEY);
    setHasPin(false);
    setBiometricEnabled(false);
    setLocked(false);
  }, []);

  const lockNow = useCallback(() => {
    if (readStoredItem(PIN_HASH_KEY)) setLocked(true);
  }, []);

  return {
    hasPin,
    biometricEnabled,
    biometricSupported,
    locked,
    setPin,
    verifyPin,
    enableBiometric,
    disableBiometric,
    verifyBiometric,
    clearPin,
    lockNow,
  };
}
