import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { decryptBytes, decryptJson, encryptBytes, encryptJson, generateDek, unwrapDek, wrapDek } from '../crypto/aes'
import { deriveWrappingKey, fromBase64, randomBytes, toBase64 } from '../crypto/kdf'
import { auth, firebaseReady, firestore } from '../lib/firebase'
import type { HistoryEntry, VaultItem, VaultRecord } from '../types'
import { VaultContext, type VaultContextValue, type VaultStatus } from './contextTypes'
const ATTACHMENT_CHUNK_SIZE = 280_000
const PIN_ATTEMPTS = 5

function userVaultRef(uid: string) {
  if (!firestore) throw new Error('Firebase is not configured.')
  return doc(firestore, 'users', uid, 'vault', 'main')
}

function userItemsRef(uid: string) {
  if (!firestore) throw new Error('Firebase is not configured.')
  return collection(firestore, 'users', uid, 'items')
}

function userDevicesRef(uid: string) {
  if (!firestore) throw new Error('Firebase is not configured.')
  return collection(firestore, 'users', uid, 'devices')
}

function deviceDocumentId(credentialId: string): string {
  return credentialId.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function VaultProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<VaultStatus>(
    firebaseReady ? 'signedOut' : 'config',
  )
  const [items, setItems] = useState<VaultItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pinAttemptsRemaining, setPinAttemptsRemaining] = useState(PIN_ATTEMPTS)
  const [masterPasswordRequired, setMasterPasswordRequired] = useState(false)
  const [dek, setDek] = useState<CryptoKey | null>(null)
  const vaultRecord = useRef<VaultRecord | null>(null)
  const inactivityTimer = useRef<number | null>(null)
  const sessionGeneration = useRef(0)
  const currentUser = useRef<User | null>(null)

  const lock = useCallback(() => {
    sessionGeneration.current += 1
    setDek(null)
    setItems([])
    if (user) setStatus('locked')
  }, [user])

  const clearInactivityTimer = useCallback(() => {
    if (inactivityTimer.current !== null) {
      window.clearTimeout(inactivityTimer.current)
      inactivityTimer.current = null
    }
  }, [])

  const loadItems = useCallback(
    async (key: CryptoKey, account: User) => {
      const snapshot = await getDocs(userItemsRef(account.uid))
      const nextItems = await Promise.all(
        snapshot.docs.map(async (itemDoc) => {
          const value = itemDoc.data()
          return decryptJson<VaultItem>(key, {
            iv: value.iv as string,
            data: value.data as string,
          })
        }),
      )
      return nextItems
    },
    [],
  )

  const unlock = useCallback(
    async (key: CryptoKey, account: User, generation: number) => {
      if (generation !== sessionGeneration.current || currentUser.current?.uid !== account.uid) {
        throw new Error('Unlock cancelled because the account session changed.')
      }
      const loadedItems = await loadItems(key, account)
      if (generation !== sessionGeneration.current || currentUser.current?.uid !== account.uid) {
        throw new Error('Unlock cancelled because the account session changed.')
      }
      setItems(loadedItems)
      setDek(key)
      setStatus('unlocked')
      setError(null)
      setPinAttemptsRemaining(PIN_ATTEMPTS)
      setMasterPasswordRequired(false)
    },
    [loadItems],
  )

  useEffect(() => {
    if (!auth) return
    return onAuthStateChanged(auth, async (account) => {
      const generation = ++sessionGeneration.current
      currentUser.current = account
      setUser(account)
      vaultRecord.current = null
      setDek(null)
      setItems([])
      if (!account) {
        setStatus('signedOut')
        return
      }
      setStatus('checking')
      try {
        const snapshot = await getDoc(userVaultRef(account.uid))
        if (generation !== sessionGeneration.current) return
        if (!snapshot.exists()) {
          setStatus('setup')
          return
        }
        vaultRecord.current = snapshot.data() as VaultRecord
        setStatus('locked')
      } catch (loadError) {
        if (generation !== sessionGeneration.current) return
        setError(loadError instanceof Error ? loadError.message : 'Unable to load vault.')
        setStatus('locked')
      }
    })
  }, [])

  useEffect(() => {
    if (status !== 'unlocked' || !dek) {
      clearInactivityTimer()
      return
    }
    const resetTimer = () => {
      clearInactivityTimer()
      inactivityTimer.current = window.setTimeout(lock, 2 * 60 * 1000)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') lock()
    }
    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'pointermove',
      'keydown',
      'touchstart',
      'wheel',
    ]
    activityEvents.forEach((event) => window.addEventListener(event, resetTimer))
    document.addEventListener('visibilitychange', onVisibilityChange)
    resetTimer()
    return () => {
      clearInactivityTimer()
      activityEvents.forEach((event) => window.removeEventListener(event, resetTimer))
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [status, dek, lock, clearInactivityTimer])

  useEffect(() => {
    if (!firestore || !user || !dek || status !== 'unlocked') return
    let active = true
    const unsubscribe = onSnapshot(
      userItemsRef(user.uid),
      (snapshot) => {
        void Promise.all(
          snapshot.docs.map(async (itemDoc) => {
            const value = itemDoc.data()
            return decryptJson<VaultItem>(dek, {
              iv: value.iv as string,
              data: value.data as string,
            })
          }),
        )
          .then((syncedItems) => {
            if (active) setItems(syncedItems)
          })
          .catch((syncError: unknown) => {
            if (active) {
              setError(syncError instanceof Error ? syncError.message : 'Unable to decrypt synced vault data.')
            }
          })
      },
      (syncError) => {
        if (active) {
          setError(syncError.message || 'Unable to synchronize the vault.')
        }
      },
    )
    return () => {
      active = false
      unsubscribe()
    }
  }, [status, user, dek])

  const signIn = useCallback(
    async (email: string, password: string, createAccount: boolean) => {
      if (!auth) throw new Error('Firebase is not configured.')
      setBusy(true)
      setError(null)
      try {
        const normalizedEmail = email.trim()
        if (createAccount) {
          await createUserWithEmailAndPassword(auth, normalizedEmail, password)
        } else {
          await signInWithEmailAndPassword(auth, normalizedEmail, password)
        }
      } catch (authError) {
        const message =
          authError instanceof Error ? authError.message : 'Authentication failed.'
        setError(message)
        throw authError
      } finally {
        setBusy(false)
      }
    },
    [],
  )

  const signOutUser = useCallback(async () => {
    if (!auth) return
    lock()
    currentUser.current = null
    await signOut(auth)
  }, [lock])

  const createVault = useCallback(
    async (masterPassword: string, pin: string) => {
      if (!user) throw new Error('Sign in before creating a vault.')
      const generation = sessionGeneration.current
      if (!/^\d{6}$/.test(pin)) throw new Error('The shared PIN must be exactly 6 digits.')
      if (masterPassword.length < 12) throw new Error('Use a master password with at least 12 characters.')
      setBusy(true)
      try {
        const masterSalt = randomBytes(16)
        const pinSalt = randomBytes(16)
        const key = await generateDek()
        const masterKey = await deriveWrappingKey(masterPassword, masterSalt)
        const pinKey = await deriveWrappingKey(pin, pinSalt)
        const record: VaultRecord = {
          masterSalt: toBase64(masterSalt),
          pinSalt: toBase64(pinSalt),
          masterWrappedDek: await wrapDek(masterKey, key),
          pinWrappedDek: await wrapDek(pinKey, key),
        }
        if (generation !== sessionGeneration.current || currentUser.current?.uid !== user.uid) {
          throw new Error('Vault setup cancelled because the account session changed.')
        }
        await setDoc(userVaultRef(user.uid), {
          ...record,
          updatedAt: serverTimestamp(),
        })
        vaultRecord.current = record
        await unlock(key, user, generation)
      } catch (createError) {
        setError(createError instanceof Error ? createError.message : 'Unable to create vault.')
        throw createError
      } finally {
        setBusy(false)
      }
    },
    [user, unlock],
  )

  const unlockWithPin = useCallback(
    async (pin: string): Promise<boolean> => {
      const record = vaultRecord.current
      if (!user || !record) throw new Error('Vault encryption settings are unavailable.')
      const generation = sessionGeneration.current
      if (!/^\d{6}$/.test(pin)) throw new Error('Enter your 6-digit shared PIN.')
      setBusy(true)
      setError(null)
      let key: CryptoKey
      try {
        const wrappingKey = await deriveWrappingKey(pin, fromBase64(record.pinSalt))
        key = await unwrapDek(wrappingKey, record.pinWrappedDek)
      } catch (unlockError) {
        if (unlockError instanceof DOMException && unlockError.name === 'OperationError') {
          const remaining = Math.max(0, pinAttemptsRemaining - 1)
          setPinAttemptsRemaining(remaining)
          if (remaining === 0) {
            setMasterPasswordRequired(true)
            setDek(null)
            setItems([])
          }
          setError(remaining === 0 ? 'Too many incorrect PIN attempts. Unlock with the master password.' : 'Incorrect PIN.')
          setBusy(false)
          return false
        }
        setBusy(false)
        setError(unlockError instanceof Error ? unlockError.message : 'Unable to verify the PIN.')
        throw unlockError
      }
      try {
        await unlock(key, user, generation)
        return true
      } finally {
        setBusy(false)
      }
    },
    [user, unlock, pinAttemptsRemaining],
  )

  const unlockWithMasterPassword = useCallback(
    async (password: string) => {
      const record = vaultRecord.current
      if (!user || !record) throw new Error('Vault encryption settings are unavailable.')
      const generation = sessionGeneration.current
      setBusy(true)
      let key: CryptoKey
      try {
        const wrappingKey = await deriveWrappingKey(password, fromBase64(record.masterSalt))
        key = await unwrapDek(wrappingKey, record.masterWrappedDek)
      } catch (unlockError) {
        if (unlockError instanceof DOMException && unlockError.name === 'OperationError') {
          setError('Incorrect master password.')
          setBusy(false)
          throw new Error('Incorrect master password.')
        }
        setBusy(false)
        setError(unlockError instanceof Error ? unlockError.message : 'Unable to verify the master password.')
        throw unlockError
      }
      try {
        await unlock(key, user, generation)
      } finally {
        setBusy(false)
      }
    },
    [user, unlock],
  )

  const unlockWithBiometric = useCallback(async () => {
    if (!user) return false
    const generation = sessionGeneration.current
    const { unlockWithBiometric: getDeviceKey } = await import('../crypto/webauthn')
    const result = await getDeviceKey()
    if (!result) return false
    const registered = await getDoc(
      doc(userDevicesRef(user.uid), deviceDocumentId(result.credentialId)),
    )
    if (!registered.exists()) {
      setError('This device biometric is no longer registered. Use your PIN or master password.')
      return false
    }
    await unlock(result.key, user, generation)
    return true
  }, [user, unlock])

  const saveItem = useCallback(
    async (item: VaultItem, files: File[] = [], changeNote?: string) => {
      if (!user || !dek) throw new Error('Unlock the vault before saving items.')
      setBusy(true)
      try {
        const existing = items.find((entry) => entry.id === item.id)
        const itemRef = existing
          ? doc(userItemsRef(user.uid), item.id)
          : doc(userItemsRef(user.uid))
        const itemId = itemRef.id
        if (existing) {
          const historyRef = collection(
            userItemsRef(user.uid),
            item.id,
            'history',
          )
          const previous = await encryptJson(dek, {
            snapshot: existing,
            changeNote: changeNote ?? '',
          })
          await addDoc(historyRef, {
            ...previous,
            createdAt: serverTimestamp(),
          })
        }

        const newAttachments = await Promise.all(
          files.map(async (file) => {
            const attachmentRef = await addDoc(
              collection(userItemsRef(user.uid), itemId, 'attachments'),
              { createdAt: serverTimestamp() },
            )
            const bytes = new Uint8Array(await file.arrayBuffer())
            const chunks: Uint8Array[] = []
            for (let offset = 0; offset < bytes.length; offset += ATTACHMENT_CHUNK_SIZE) {
              chunks.push(bytes.subarray(offset, offset + ATTACHMENT_CHUNK_SIZE))
            }
            await Promise.all(
              chunks.map(async (chunk, index) => {
                const ciphertext = await encryptBytes(dek, chunk)
                await setDoc(
                  doc(
                    userItemsRef(user.uid),
                    itemId,
                    'attachments',
                    attachmentRef.id,
                    'chunks',
                    String(index).padStart(6, '0'),
                  ),
                  ciphertext,
                )
              }),
            )
            return {
              id: attachmentRef.id,
              name: file.name,
              type: file.type || 'application/octet-stream',
              size: file.size,
            }
          }),
        )
        const savedItem: VaultItem = {
          ...item,
          id: itemId,
          attachments: [...(item.attachments ?? []), ...newAttachments],
          updatedAt: Date.now(),
        }
        const ciphertext = await encryptJson(dek, savedItem)
        if (existing) {
          await updateDoc(itemRef, {
            ...ciphertext,
            updatedAt: serverTimestamp(),
          })
        } else {
          await setDoc(itemRef, {
            ...ciphertext,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        }
        setItems((current) => [
          ...current.filter((entry) => entry.id !== itemId),
          savedItem,
        ])
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : 'Unable to save item.')
        throw saveError
      } finally {
        setBusy(false)
      }
    },
    [user, dek, items],
  )

  const setFavorite = useCallback(
    async (id: string, isFavorite: boolean): Promise<VaultItem> => {
      if (!user || !dek) throw new Error('Unlock the vault before pinning items.')
      const currentItem = items.find((item) => item.id === id)
      if (!currentItem) throw new Error('This vault item is no longer available.')
      if (Boolean(currentItem.isFavorite) === isFavorite) return currentItem

      setBusy(true)
      setError(null)
      try {
        const historyRef = collection(userItemsRef(user.uid), id, 'history')
        const previous = await encryptJson(dek, {
          snapshot: currentItem,
          changeNote: isFavorite ? 'Pinned item' : 'Unpinned item',
        })
        await addDoc(historyRef, {
          ...previous,
          createdAt: serverTimestamp(),
        })

        const updatedItem = { ...currentItem, isFavorite }
        const ciphertext = await encryptJson(dek, updatedItem)
        await updateDoc(doc(userItemsRef(user.uid), id), {
          ...ciphertext,
          updatedAt: serverTimestamp(),
        })
        setItems((current) => current.map((item) => item.id === id ? updatedItem : item))
        return updatedItem
      } catch (favoriteError) {
        setError(favoriteError instanceof Error ? favoriteError.message : 'Unable to update this favorite.')
        throw favoriteError
      } finally {
        setBusy(false)
      }
    },
    [user, dek, items],
  )

  const removeItem = useCallback(
    async (id: string) => {
      if (!user || !dek) throw new Error('Unlock the vault before deleting items.')
      const item = items.find((entry) => entry.id === id)
      for (const attachment of item?.attachments ?? []) {
        const chunks = await getDocs(
          collection(userItemsRef(user.uid), id, 'attachments', attachment.id, 'chunks'),
        )
        await Promise.all(chunks.docs.map((chunk) => deleteDoc(chunk.ref)))
        await deleteDoc(
          doc(userItemsRef(user.uid), id, 'attachments', attachment.id),
        )
      }
      const history = await getDocs(
        collection(userItemsRef(user.uid), id, 'history'),
      )
      await Promise.all(history.docs.map((entry) => deleteDoc(entry.ref)))
      await deleteDoc(doc(userItemsRef(user.uid), id))
      setItems((current) => current.filter((entry) => entry.id !== id))
    },
    [user, dek, items],
  )

  const getHistory = useCallback(
    async (id: string): Promise<HistoryEntry[]> => {
      if (!user || !dek) throw new Error('Unlock the vault to view history.')
      const history = await getDocs(
        query(
          collection(userItemsRef(user.uid), id, 'history'),
          orderBy('createdAt', 'desc'),
        ),
      )
      return Promise.all(
        history.docs.map(async (entry) => {
          const value = await decryptJson<{
            snapshot: VaultItem
            changeNote: string
          }>(dek, {
            iv: entry.get('iv') as string,
            data: entry.get('data') as string,
          })
          const createdAt = entry.get('createdAt')?.toMillis?.() ?? Date.now()
          return {
            id: entry.id,
            createdAt,
            snapshot: value.snapshot,
            changeNote: value.changeNote,
          }
        }),
      )
    },
    [user, dek],
  )

  const downloadAttachment = useCallback(
    async (itemId: string, attachmentId: string): Promise<Blob> => {
      if (!user || !dek) throw new Error('Unlock the vault to download documents.')
      const chunks = await getDocs(
        query(
          collection(
            userItemsRef(user.uid),
            itemId,
            'attachments',
            attachmentId,
            'chunks',
          ),
          orderBy(documentId()),
        ),
      )
      const plaintext = await Promise.all(
        chunks.docs.map((chunk) =>
          decryptBytes(dek, {
            iv: chunk.get('iv') as string,
            data: chunk.get('data') as string,
          }),
        ),
      )
      const result = new Uint8Array(
        plaintext.reduce((total, chunk) => total + chunk.length, 0),
      )
      let offset = 0
      plaintext.forEach((chunk) => {
        result.set(chunk, offset)
        offset += chunk.length
      })
      const attachment = items
        .find((entry) => entry.id === itemId)
        ?.attachments?.find((entry) => entry.id === attachmentId)
      return new Blob([result], {
        type: attachment?.type ?? 'application/octet-stream',
      })
    },
    [user, dek, items],
  )

  const exportEncryptedBackup = useCallback(async (): Promise<Blob> => {
    if (!user) throw new Error('Sign in before exporting an encrypted backup.')
    const [vaultSnapshot, itemSnapshot] = await Promise.all([
      getDoc(userVaultRef(user.uid)),
      getDocs(userItemsRef(user.uid)),
    ])
    if (!vaultSnapshot.exists()) throw new Error('No encrypted vault is available to export.')
    const storedVault = vaultSnapshot.data() as VaultRecord

    const items = await Promise.all(itemSnapshot.docs.map(async (itemDoc) => {
      const itemId = itemDoc.id
      const [attachmentSnapshot, historySnapshot] = await Promise.all([
        getDocs(collection(userItemsRef(user.uid), itemId, 'attachments')),
        getDocs(collection(userItemsRef(user.uid), itemId, 'history')),
      ])
      const attachments = await Promise.all(attachmentSnapshot.docs.map(async (attachmentDoc) => {
        const chunks = await getDocs(
          collection(userItemsRef(user.uid), itemId, 'attachments', attachmentDoc.id, 'chunks'),
        )
        return {
          id: attachmentDoc.id,
          data: attachmentDoc.data(),
          chunks: chunks.docs.map((chunk) => ({ id: chunk.id, data: chunk.data() })),
        }
      }))
      return {
        id: itemId,
        data: itemDoc.data(),
        attachments,
        history: historySnapshot.docs.map((entry) => ({ id: entry.id, data: entry.data() })),
      }
    }))

    const backup = {
      format: 'family-vault-encrypted-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      vault: {
        masterSalt: storedVault.masterSalt,
        masterWrappedDek: storedVault.masterWrappedDek,
      },
      items: items.sort((left, right) => left.id.localeCompare(right.id)),
    }
    return new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  }, [user])

  const rotatePin = useCallback(
    async (masterPassword: string, newPin: string) => {
      if (!user || !dek || !vaultRecord.current) {
        throw new Error('Unlock the vault before rotating the PIN.')
      }
      if (!/^\d{6}$/.test(newPin)) throw new Error('The shared PIN must be exactly 6 digits.')
      const record = vaultRecord.current
      const masterKey = await deriveWrappingKey(
        masterPassword,
        fromBase64(record.masterSalt),
      )
      await unwrapDek(masterKey, record.masterWrappedDek)
      const pinSalt = randomBytes(16)
      const pinKey = await deriveWrappingKey(newPin, pinSalt)
      const updated: VaultRecord = {
        ...record,
        pinSalt: toBase64(pinSalt),
        pinWrappedDek: await wrapDek(pinKey, dek),
      }
      await updateDoc(userVaultRef(user.uid), {
        pinSalt: updated.pinSalt,
        pinWrappedDek: updated.pinWrappedDek,
        updatedAt: serverTimestamp(),
      })
      vaultRecord.current = updated
      setPinAttemptsRemaining(PIN_ATTEMPTS)
      setMasterPasswordRequired(false)
    },
    [user, dek],
  )

  const registerDeviceBiometric = useCallback(
    async (label: string) => {
      if (!dek) throw new Error('Unlock the vault before registering a biometric.')
      if (!user) throw new Error('Sign in before registering a device.')
      const { registerBiometric } = await import('../crypto/webauthn')
      const credentialId = await registerBiometric(dek, label)
      if (!credentialId) {
        throw new Error('This passkey did not provide the WebAuthn PRF secret required to protect the vault key. Use the shared PIN or master password instead.')
      }
      await setDoc(
        doc(userDevicesRef(user.uid), deviceDocumentId(credentialId)),
        {
          credentialId,
          label,
          createdAt: serverTimestamp(),
        },
      )
    },
    [dek, user],
  )

  const listDevices = useCallback(async () => {
    if (!user) throw new Error('Sign in to inspect registered devices.')
    const [{ getRegisteredDevices }, remoteSnapshot] = await Promise.all([
      import('../crypto/webauthn'),
      getDocs(userDevicesRef(user.uid)),
    ])
    const localDevices = await getRegisteredDevices()
    const localIds = new Set(localDevices.map((device) => deviceDocumentId(device.id)))
    const devices = remoteSnapshot.docs.map((entry) => ({
      id: entry.id,
      label: entry.get('label') as string,
      createdAt: entry.get('createdAt')?.toMillis?.() ?? Date.now(),
      local: localIds.has(entry.id),
    }))
    const listedIds = new Set(devices.map((device) => device.id))
    for (const local of localDevices) {
      const id = deviceDocumentId(local.id)
      if (!listedIds.has(id)) {
        devices.push({ id, label: local.label, createdAt: local.createdAt, local: true })
      }
    }
    return devices
  }, [user])

  const removeRegisteredDevice = useCallback(
    async (id: string) => {
      if (!user) throw new Error('Sign in to manage registered devices.')
      const { getRegisteredDevices, removeBiometric } = await import('../crypto/webauthn')
      const localDevices = await getRegisteredDevices()
      const local = localDevices.find((device) => deviceDocumentId(device.id) === id)
      if (local) await removeBiometric(local.id)
      await deleteDoc(doc(userDevicesRef(user.uid), id))
    },
    [user],
  )

  const value = useMemo<VaultContextValue>(
    () => ({
      status,
      user,
      items,
      error,
      busy,
      pinAttemptsRemaining,
      masterPasswordRequired,
      signIn,
      signOutUser,
      createVault,
      unlockWithPin,
      unlockWithMasterPassword,
      unlockWithBiometric,
      lock,
      saveItem,
      setFavorite,
      removeItem,
      getHistory,
      downloadAttachment,
      exportEncryptedBackup,
      rotatePin,
      registerDeviceBiometric,
      listDevices,
      removeRegisteredDevice,
    }),
    [
      status,
      user,
      items,
      error,
      busy,
      pinAttemptsRemaining,
      masterPasswordRequired,
      signIn,
      signOutUser,
      createVault,
      unlockWithPin,
      unlockWithMasterPassword,
      unlockWithBiometric,
      lock,
      saveItem,
      setFavorite,
      removeItem,
      getHistory,
      downloadAttachment,
      exportEncryptedBackup,
      rotatePin,
      registerDeviceBiometric,
      listDevices,
      removeRegisteredDevice,
    ],
  )

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>
}
