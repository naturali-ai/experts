const encoder = new TextEncoder();
const decoder = new TextDecoder();

const IV_BYTES = 12;
export const MIN_SECRET_LENGTH = 32;

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> | null => {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) return null;
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
};

export const deriveKey = async (args: { secret: string }): Promise<CryptoKey> => {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(args.secret),
    'HKDF',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: encoder.encode('@naturali/experts-ui'),
      info: encoder.encode('session cookie v1'),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
};

// The cookie name is the additional data, so a sealed value is only valid
// under the cookie it was issued for.
export const seal = async (args: {
  key: CryptoKey;
  value: unknown;
  context: string;
}): Promise<string> => {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(args.context) },
    args.key,
    encoder.encode(JSON.stringify(args.value)),
  );
  const sealed = new Uint8Array(IV_BYTES + ciphertext.byteLength);
  sealed.set(iv);
  sealed.set(new Uint8Array(ciphertext), IV_BYTES);
  return toBase64Url(sealed);
};

export const unseal = async (args: {
  key: CryptoKey;
  sealed: string;
  context: string;
}): Promise<unknown> => {
  const bytes = fromBase64Url(args.sealed);
  if (!bytes || bytes.length <= IV_BYTES) return null;
  try {
    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: bytes.slice(0, IV_BYTES),
        additionalData: encoder.encode(args.context),
      },
      args.key,
      bytes.slice(IV_BYTES),
    );
    return JSON.parse(decoder.decode(plaintext)) as unknown;
  } catch {
    return null;
  }
};
