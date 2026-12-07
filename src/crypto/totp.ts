const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const PERIOD_MILLISECONDS = 30_000

function decodeBase32(secret: string): Uint8Array<ArrayBuffer> {
  const normalized = secret
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/=+$/, '')
  if (!normalized || !/^[A-Z2-7]+$/.test(normalized)) {
    throw new Error('The saved TOTP secret is not valid Base32.')
  }

  const bytes = new Uint8Array(Math.floor((normalized.length * 5) / 8))
  let buffer = 0
  let bitsInBuffer = 0
  let byteIndex = 0
  for (const character of normalized) {
    buffer = (buffer << 5) | BASE32_ALPHABET.indexOf(character)
    bitsInBuffer += 5
    if (bitsInBuffer >= 8) {
      bitsInBuffer -= 8
      bytes[byteIndex] = (buffer >> bitsInBuffer) & 0xff
      byteIndex += 1
      buffer &= (1 << bitsInBuffer) - 1
    }
  }
  return bytes
}

export async function generateTotpCode(secret: string, time = Date.now()): Promise<string> {
  if (!Number.isFinite(time) || time < 0) throw new Error('Unable to generate a TOTP code for this time.')
  const key = await crypto.subtle.importKey(
    'raw',
    decodeBase32(secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  )

  const counter = BigInt(Math.floor(time / PERIOD_MILLISECONDS))
  const counterBytes = new Uint8Array(8)
  new DataView(counterBytes.buffer).setBigUint64(0, counter)
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, counterBytes))
  const offset = digest[digest.length - 1] & 0x0f
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)
  return String(binary % 1_000_000).padStart(6, '0')
}
