import { validateBiometricDeviceUniqueness } from './attendanceLogic';
import { Capacitor, registerPlugin } from '@capacitor/core';

interface LektiomHardwarePlugin {
  verifyBiometric(): Promise<{ verified: boolean }>;
}

const nativeHardware = registerPlugin<LektiomHardwarePlugin>('LektiomHardware');

const WEBAUTHN_CREDS_STORAGE_KEY = 'smartattend_webauthn_credentials_v1';
const BIOMETRIC_SESSION_LOCKS_KEY = 'smartattend_biometric_session_locks_v1';

export interface BiometricAuthResult {
  ok: boolean;
  authenticatorType: 'WEBAUTHN_PASSKEY';
  credentialId?: string;
  iframeBlocked?: boolean;
  error?: string;
}

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function loadStoredCredentials(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(WEBAUTHN_CREDS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveStoredCredential(usn: string, credentialIdBase64: string): void {
  try {
    const map = loadStoredCredentials();
    map[usn.toUpperCase()] = credentialIdBase64;
    window.localStorage.setItem(WEBAUTHN_CREDS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadBiometricSessionLocks(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(BIOMETRIC_SESSION_LOCKS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function recordBiometricSessionLock(sessionKey: string, usn: string): void {
  try {
    const locks = loadBiometricSessionLocks();
    locks[sessionKey] = usn.trim().toUpperCase();
    window.localStorage.setItem(BIOMETRIC_SESSION_LOCKS_KEY, JSON.stringify(locks));
  } catch {
    // Ignore storage quota errors
  }
}

function buildChallengeBytes(sessionCode: string, usn: string): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(32);
  const challenge = new Uint8Array(buffer);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(challenge);
  }
  const tag = new TextEncoder().encode(`${sessionCode}:${usn}:${Date.now()}`);
  for (let i = 0; i < Math.min(tag.length, 24); i++) {
    challenge[i] ^= tag[i];
  }
  return challenge;
}

function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function isIframePermissionsPolicyError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    (err.name === 'SecurityError' && isEmbeddedIframe()) ||
    msg.includes('not enabled in this document') ||
    msg.includes('permissions policy') ||
    msg.includes('feature policy') ||
    msg.includes('publickey-credentials') ||
    msg.includes('ancestors')
  );
}

/**
 * Triggers real-time OS hardware biometric verification (Touch ID, Face ID, Windows Hello,
 * Android Biometric Fingerprint / Face Unlock / Screen Lock) via navigator.credentials
 * with userVerification: 'required'. Never auto-passes or simulates biometrics.
 */
export async function authenticateWithWebAuthn(params: {
  usn: string;
  studentName: string;
  sessionCode: string;
  subjectCode: string;
  forceReEnroll?: boolean;
}): Promise<BiometricAuthResult> {
  const cleanUsn = params.usn.trim().toUpperCase();
  const sessionKey = `${params.subjectCode.trim().toUpperCase()}-${params.sessionCode.trim()}`;

  // 1. Check anti-proxy device lock so a single phone/laptop cannot verify two different USNs in the same session
  const existingLocks = loadBiometricSessionLocks();
  const lockError = validateBiometricDeviceUniqueness({
    sessionKey,
    studentUsn: cleanUsn,
    deviceSessionLocks: existingLocks,
  });
  if (lockError) {
    return {
      ok: false,
      authenticatorType: 'WEBAUTHN_PASSKEY',
      error: lockError,
    };
  }

  // Capacitor's Android WebView cannot reliably use browser passkeys. Use the
  // operating system prompt instead, which verifies the enrolled fingerprint
  // or face biometric and never receives the biometric image in the app.
  if (Capacitor.isNativePlatform()) {
    try {
      const result = await nativeHardware.verifyBiometric();
      if (!result.verified) {
        return { ok: false, authenticatorType: 'WEBAUTHN_PASSKEY', error: 'Android biometric verification was not completed.' };
      }
      recordBiometricSessionLock(sessionKey, cleanUsn);
      return { ok: true, authenticatorType: 'WEBAUTHN_PASSKEY' };
    } catch (error) {
      return {
        ok: false,
        authenticatorType: 'WEBAUTHN_PASSKEY',
        error: error instanceof Error ? error.message : 'Android biometric verification failed or was cancelled.',
      };
    }
  }

  // 2. Require genuine browser hardware credential API support (no simulated fallback)
  if (
    typeof window === 'undefined' ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials
  ) {
    return {
      ok: false,
      authenticatorType: 'WEBAUTHN_PASSKEY',
      error:
        'Real-time biometric hardware verification is not supported in this browser. Open Lektiom in Chrome, Safari, or Edge on a device with Fingerprint, Face ID, or Screen Lock enabled.',
    };
  }

  if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
    try {
      const platformAvailable =
        await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (!platformAvailable) {
        return {
          ok: false,
          authenticatorType: 'WEBAUTHN_PASSKEY',
          error:
            'No active Fingerprint, Face ID, Windows Hello, or Screen Lock biometric sensor was detected on this device. Enable device biometrics in your system settings and try again.',
        };
      }
    } catch (err) {
      if (isIframePermissionsPolicyError(err)) {
        return {
          ok: false,
          authenticatorType: 'WEBAUTHN_PASSKEY',
          iframeBlocked: true,
          error:
            'Direct hardware biometric access is restricted inside an embedded preview frame. Open Lektiom in a direct browser tab to use your real Fingerprint or Face ID sensor.',
        };
      }
    }
  }

  const challenge = buildChallengeBytes(params.sessionCode, cleanUsn);
  const credsMap = loadStoredCredentials();
  const existingCredId = params.forceReEnroll ? undefined : credsMap[cleanUsn];

  try {
    if (existingCredId) {
      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [
            {
              id: fromBase64Url(existingCredId),
              type: 'public-key',
              transports: ['internal'],
            },
          ],
          userVerification: 'required',
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!assertion) {
        return {
          ok: false,
          authenticatorType: 'WEBAUTHN_PASSKEY',
          error: 'Real-time biometric verification did not return a hardware assertion.',
        };
      }

      const credId = toBase64Url(assertion.rawId);
      recordBiometricSessionLock(sessionKey, cleanUsn);
      return {
        ok: true,
        authenticatorType: 'WEBAUTHN_PASSKEY',
        credentialId: credId,
      };
    }

    const rawUserBytes = new TextEncoder().encode(`smartattend:${cleanUsn}`);
    const userIdBuffer = new ArrayBuffer(rawUserBytes.byteLength);
    new Uint8Array(userIdBuffer).set(rawUserBytes);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'Lektiom Campus Portal',
          id: window.location.hostname || 'localhost',
        },
        user: {
          id: new Uint8Array(userIdBuffer),
          name: cleanUsn,
          displayName: `${params.studentName.trim()} (${cleanUsn})`,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return {
        ok: false,
        authenticatorType: 'WEBAUTHN_PASSKEY',
        error: 'Device biometric verification was not completed.',
      };
    }

    const credId = toBase64Url(credential.rawId);
    saveStoredCredential(cleanUsn, credId);
    recordBiometricSessionLock(sessionKey, cleanUsn);
    return {
      ok: true,
      authenticatorType: 'WEBAUTHN_PASSKEY',
      credentialId: credId,
    };
  } catch (err) {
    if (isIframePermissionsPolicyError(err)) {
      return {
        ok: false,
        authenticatorType: 'WEBAUTHN_PASSKEY',
        iframeBlocked: true,
        error:
          'Direct hardware biometric access is restricted inside an embedded preview frame. Open Lektiom in a direct browser tab to verify with your real Fingerprint, Face ID, or Windows Hello.',
      };
    }

    return {
      ok: false,
      authenticatorType: 'WEBAUTHN_PASSKEY',
      error: existingCredId
        ? 'Biometric prompt was cancelled or could not match your enrolled device credential. Try again with your Fingerprint, Face ID, or Screen Lock, or tap Re-enroll Device Biometrics.'
        : 'Biometric prompt was cancelled or failed verification. Authenticate using your real device Fingerprint, Face ID, Windows Hello, or Screen Lock.',
    };
  }
}

export function hasRegisteredAccountPasskey(accountKey: string): boolean {
  if (typeof window === 'undefined') return false;
  const credsMap = loadStoredCredentials();
  return Boolean(credsMap[accountKey.trim().toUpperCase()]);
}

export async function enrollAccountSecurityPasskey(params: {
  accountKey: string;
  displayName: string;
}): Promise<{ ok: boolean; iframeBlocked?: boolean; error?: string }> {
  const cleanKey = params.accountKey.trim().toUpperCase();
  if (Capacitor.isNativePlatform()) {
    try {
      const result = await nativeHardware.verifyBiometric();
      if (!result.verified) return { ok: false, error: 'Android biometric enrollment was not completed.' };
      // Android keeps the biometric template in its secure system store. The
      // local marker only records that this account opted in on this device.
      saveStoredCredential(cleanKey, 'ANDROID_NATIVE_BIOMETRIC');
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Android biometric enrollment was cancelled.' };
    }
  }
  if (
    typeof window === 'undefined' ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials
  ) {
    return {
      ok: false,
      error: 'Device biometric passkeys are not supported in this browser.',
    };
  }

  try {
    const challenge = buildChallengeBytes('PASSKEY-ENROLL', cleanKey);
    const rawUserBytes = new TextEncoder().encode(`smartattend-sec:${cleanKey}`);
    const userIdBuffer = new ArrayBuffer(rawUserBytes.byteLength);
    new Uint8Array(userIdBuffer).set(rawUserBytes);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'Lektiom Campus Portal',
          id: window.location.hostname || 'localhost',
        },
        user: {
          id: new Uint8Array(userIdBuffer),
          name: cleanKey,
          displayName: params.displayName.trim(),
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: 'Device biometric passkey enrollment was not completed.' };
    }
    saveStoredCredential(cleanKey, toBase64Url(credential.rawId));
    return { ok: true };
  } catch (err) {
    if (isIframePermissionsPolicyError(err)) {
      return {
        ok: false,
        iframeBlocked: true,
        error:
          'Hardware passkey enrollment is restricted inside an embedded preview frame. Open Lektiom in a direct browser tab to enroll your device Fingerprint or Face ID.',
      };
    }
    return {
      ok: false,
      error:
        'Device biometric passkey enrollment was cancelled or failed. Verify that Fingerprint, Face ID, or Screen Lock is enabled on your device.',
    };
  }
}

export async function verifyAccountSecurityPasskey(
  accountKey: string,
): Promise<{ ok: boolean; iframeBlocked?: boolean; error?: string }> {
  const cleanKey = accountKey.trim().toUpperCase();
  const credsMap = loadStoredCredentials();
  const existingCredId = credsMap[cleanKey];
  if (!existingCredId) {
    return {
      ok: false,
      error:
        'No device passkey is enrolled on this device for this account. Use your Private Recovery Key.',
    };
  }
  if (Capacitor.isNativePlatform()) {
    try {
      const result = await nativeHardware.verifyBiometric();
      return result.verified ? { ok: true } : { ok: false, error: 'Android biometric verification failed.' };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Android biometric verification was cancelled.' };
    }
  }
  if (
    typeof window === 'undefined' ||
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials
  ) {
    return {
      ok: false,
      error: 'Device passkey verification is not available in this browser.',
    };
  }

  try {
    const challenge = buildChallengeBytes('PASSKEY-RECOVER', cleanKey);
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: fromBase64Url(existingCredId),
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return { ok: false, error: 'Biometric passkey verification failed.' };
    }
    return { ok: true };
  } catch (err) {
    if (isIframePermissionsPolicyError(err)) {
      return {
        ok: false,
        iframeBlocked: true,
        error:
          'Hardware biometric verification is restricted inside an embedded preview frame. Open Lektiom in a direct browser tab to verify with your device biometrics.',
      };
    }
    return {
      ok: false,
      error: 'Biometric passkey verification was cancelled or failed.',
    };
  }
}
