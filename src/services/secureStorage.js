import {profileStore as localStorage} from '../services/profiles.js'
// NeXTube Secure Storage Engine
// Uses native Web Crypto API (AES-GCM 256-bit) to encrypt all user data stored on the device

const memoryCache = new Map();
const pendingWrites = new Map();
let cryptoKeyPromise = null;

// Generate or retrieve a device-unique secret salt
function getDeviceSalt() {
  try {
    let salt = localStorage.getItem('tubeyoux_device_entropy');
    if (!salt) {
      const randomBytes = new Uint8Array(32);
      if (globalThis.crypto && globalThis.crypto.getRandomValues) {
        globalThis.crypto.getRandomValues(randomBytes);
      }
      salt = Array.from(randomBytes, b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('tubeyoux_device_entropy', salt);
    }
    return salt;
  } catch {
    throw Error('Secure storage unavailable');
  }
}

// Derive a 256-bit AES-GCM key bound to this device
async function getCryptoKey() {
  if (cryptoKeyPromise) return cryptoKeyPromise;

  cryptoKeyPromise = (async () => {
    try {
      const salt = getDeviceSalt();
      const enc = new TextEncoder();
      const rawData = enc.encode(`nextube_vault_seed:${salt}`);
      const keyHash = await crypto.subtle.digest('SHA-256', rawData);
      return await crypto.subtle.importKey(
        'raw',
        keyHash,
        { name: 'AES-GCM' },
        false,
        ['encrypt', 'decrypt']
      );
    } catch (err) {
      console.warn('WebCrypto AES key generation error:', err);
      return null;
    }
  })();

  return cryptoKeyPromise;
}

// Encrypt string with AES-GCM
async function encryptData(plainText) {
  try {
    const key = await getCryptoKey();
    if (!key || !globalThis.crypto?.subtle) return null;

    const enc = new TextEncoder();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = enc.encode(plainText);
    const cipherBuffer = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoded
    );

    const ivB64 = btoa(String.fromCharCode(...iv));
    let binary = '';
    const bytes = new Uint8Array(cipherBuffer);
    for(let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
    const cipherB64 = btoa(binary);
    return `enc_v1:${ivB64}:${cipherB64}`;
  } catch (err) {
    console.warn('Encryption failed:', err);
    return null;
  }
}

// Decrypt string with AES-GCM
async function decryptData(cipherPayload) {
  try {
    if (!cipherPayload.startsWith('enc_v1:')) return cipherPayload;

    const parts = cipherPayload.split(':');
    if (parts.length !== 3) return cipherPayload;

    const key = await getCryptoKey();
    if (!key || !globalThis.crypto?.subtle) return cipherPayload;

    const ivStr = atob(parts[1]);
    const iv = new Uint8Array(ivStr.split('').map(c => c.charCodeAt(0)));

    const cipherStr = atob(parts[2]);
    const cipherBytes = new Uint8Array(cipherStr.split('').map(c => c.charCodeAt(0)));

    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipherBytes
    );

    const dec = new TextDecoder();
    return dec.decode(decryptedBuffer);
  } catch (err) {
    console.warn('Decryption error:', err);
    return null;
  }
}

/**
 * Synchronous get from cache or local storage, with background async migration to AES-GCM
 */
export function secureGetSync(key, fallback) {
  if (memoryCache.has(key)) {
    return memoryCache.get(key);
  }

  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      memoryCache.set(key, fallback);
      return fallback;
    }

    if (raw.startsWith('enc_v1:')) {
      // Async decryption in background; schedule decryption
      decryptData(raw).then((decrypted) => {
        if (decrypted) {
          try {
            const parsed = JSON.parse(decrypted);
            memoryCache.set(key, parsed);
          } catch {}
        }
      });
      return fallback;
    }

    // Unencrypted legacy format - parse and auto-encrypt in background
    const parsed = JSON.parse(raw);
    memoryCache.set(key, parsed);

    // Auto-migrate to encrypted format
    encryptData(raw).then((encrypted) => {
      try {
        if (encrypted) localStorage.setItem(key, encrypted);
      } catch {}
    });

    return parsed;
  } catch {
    memoryCache.set(key, fallback);
    return fallback;
  }
}

/**
 * Synchronous set into memory with background AES-GCM encryption to disk
 */
export function secureSetSync(key, value) {
  memoryCache.set(key, value);

  const jsonStr = JSON.stringify(value);
  const token = encryptData(jsonStr);
  pendingWrites.set(key, token);
  token.then((encrypted) => {
    if (pendingWrites.get(key) !== token) return;
    pendingWrites.delete(key);
    try {
      if (encrypted) localStorage.setItem(key, encrypted);
    } catch (err) {
      console.warn(`SecureStorage error saving ${key}:`, err);
    }
  });
}

/**
 * Pre-hydrates all app storage keys from disk on startup
 */
export async function initializeSecureStorage(keys = []) {
  for (const k of keys) {
    try {
      const raw = localStorage.getItem(k);
      if (raw && raw.startsWith('enc_v1:')) {
        const decrypted = await decryptData(raw);
        if (decrypted) {
          memoryCache.set(k, JSON.parse(decrypted));
        }
      } else if (raw) {
        const parsed = JSON.parse(raw);
        memoryCache.set(k, parsed);
        // Encrypt legacy
        const encrypted = await encryptData(raw);
        if (encrypted) localStorage.setItem(k, encrypted);
      }
    } catch (err) {
      console.warn(`Error hydrating ${k}:`, err);
    }
  }
}


export async function flushWrites(){await Promise.all([...pendingWrites.values()])}
