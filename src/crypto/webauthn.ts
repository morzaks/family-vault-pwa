import { decryptBytes, encryptBytes } from './aes'
import { fromBase64, randomBytes, toBase64 } from './kdf'

interface DeviceKeyRecord {
  id: string
  salt: string
  iv: string
  data: string
  label: string
  createdAt: number
}

export interface BiometricUnlock {
  credentialId: string
  key: CryptoKey
}

const databaseName = 'family-vault-device-keys'
const storeName = 'credentials'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Unable to open device key storage'))
  })
}

async function saveRecord(record: DeviceKeyRecord): Promise<void> {
  const database = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite')
    transaction.objectStore(storeName).put(record)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Unable to save device key'))
  })
  database.close()
}

async function listRecords(): Promise<DeviceKeyRecord[]> {
  const database = await openDatabase()
  const records = await new Promise<DeviceKeyRecord[]>((resolve, reject) => {
    const request = database.transaction(storeName).objectStore(storeName).getAll()
    request.onsuccess = () => resolve(request.result as DeviceKeyRecord[])
    request.onerror = () => reject(request.error ?? new Error('Unable to read device keys'))
  })
  database.close()
  return records
}

function supportsPlatformAuthenticator(): boolean {
  return (
    window.isSecureContext &&
    'PublicKeyCredential' in window &&
    'credentials' in navigator &&
    typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable ===
      'function'
  )
}

export async function isPlatformAuthenticatorAvailable(): Promise<boolean> {
  if (!supportsPlatformAuthenticator()) return false
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
}

async function getPrfKey(
  credentialId: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey | null> {
  if (!supportsPlatformAuthenticator()) return null

  const credential = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32),
      userVerification: 'required',
      allowCredentials: [
        { id: fromBase64(credentialId), type: 'public-key' },
      ],
      extensions: { prf: { eval: { first: salt } } },
    },
  })
  if (!(credential instanceof PublicKeyCredential)) return null
  if (toBase64(new Uint8Array(credential.rawId)) !== credentialId) return null
  const output = credential.getClientExtensionResults().prf?.results?.first
  if (!output) return null
  return crypto.subtle.importKey('raw', output, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
}

export async function registerBiometric(
  dek: CryptoKey,
  label: string,
): Promise<string | null> {
  if (!(await isPlatformAuthenticatorAvailable())) return null

  const userId = randomBytes(32)
  const salt = randomBytes(32)
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: 'Family Vault' },
      user: {
        id: userId,
        name: `family-vault-${toBase64(userId).slice(0, 12)}`,
        displayName: label,
      },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        userVerification: 'required',
      },
      timeout: 60_000,
      attestation: 'none',
      extensions: { prf: { eval: { first: salt } } },
    },
  })
  if (!(credential instanceof PublicKeyCredential)) return null
  if (!credential.getClientExtensionResults().prf?.enabled) return null

  const id = toBase64(new Uint8Array(credential.rawId))
  const key = await getPrfKey(id, salt)
  if (!key) return null

  const rawDek = await crypto.subtle.exportKey('raw', dek)
  const wrapped = await encryptBytes(key, rawDek)
  await saveRecord({
    id,
    salt: toBase64(salt),
    iv: wrapped.iv,
    data: wrapped.data,
    label,
    createdAt: Date.now(),
  })
  return id
}

export async function unlockWithBiometric(): Promise<BiometricUnlock | null> {
  const records = await listRecords()
  for (const record of records) {
    const key = await getPrfKey(record.id, fromBase64(record.salt))
    if (!key) continue
    try {
      const rawDek = await decryptBytes(key, {
        iv: record.iv,
        data: record.data,
      })
      return {
        credentialId: record.id,
        key: await crypto.subtle.importKey(
          'raw',
          rawDek,
          { name: 'AES-GCM', length: 256 },
          true,
          ['encrypt', 'decrypt'],
        ),
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        throw error
      }
    }
  }
  return null
}

export async function getRegisteredDevices(): Promise<
  Array<Pick<DeviceKeyRecord, 'id' | 'label' | 'createdAt'>>
> {
  return (await listRecords()).map(({ id, label, createdAt }) => ({
    id,
    label,
    createdAt,
  }))
}

export async function removeBiometric(id: string): Promise<void> {
  const database = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite')
    transaction.objectStore(storeName).delete(id)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Unable to remove device key'))
  })
  database.close()
}
