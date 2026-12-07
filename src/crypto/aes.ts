import { fromBase64, randomBytes, toBase64 } from './kdf'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export interface Ciphertext {
  iv: string
  data: string
}

export async function generateDek(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptBytes(
  key: CryptoKey,
  plaintext: ArrayBuffer | Uint8Array,
): Promise<Ciphertext> {
  const iv = randomBytes(12)
  const bytes =
    plaintext instanceof Uint8Array
      ? Uint8Array.from(plaintext)
      : new Uint8Array(plaintext)
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    bytes,
  )
  return {
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(encrypted)),
  }
}

export async function decryptBytes(
  key: CryptoKey,
  ciphertext: Ciphertext,
): Promise<Uint8Array<ArrayBuffer>> {
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(ciphertext.iv) },
    key,
    fromBase64(ciphertext.data),
  )
  return new Uint8Array(decrypted)
}

export async function encryptJson(
  key: CryptoKey,
  value: unknown,
): Promise<Ciphertext> {
  return encryptBytes(key, encoder.encode(JSON.stringify(value)))
}

export async function decryptJson<T>(
  key: CryptoKey,
  ciphertext: Ciphertext,
): Promise<T> {
  return JSON.parse(decoder.decode(await decryptBytes(key, ciphertext))) as T
}

export async function wrapDek(
  wrappingKey: CryptoKey,
  dek: CryptoKey,
): Promise<Ciphertext> {
  const raw = await crypto.subtle.exportKey('raw', dek)
  return encryptBytes(wrappingKey, raw)
}

export async function unwrapDek(
  wrappingKey: CryptoKey,
  wrapped: Ciphertext,
): Promise<CryptoKey> {
  const raw = await decryptBytes(wrappingKey, wrapped)
  return crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  )
}
