import { createContext } from 'react'
import type { User } from 'firebase/auth'
import type { HistoryEntry, VaultItem } from '../types'

export type VaultStatus =
  | 'config'
  | 'signedOut'
  | 'checking'
  | 'setup'
  | 'locked'
  | 'unlocked'

export interface VaultContextValue {
  status: VaultStatus
  user: User | null
  items: VaultItem[]
  error: string | null
  busy: boolean
  pinAttemptsRemaining: number
  masterPasswordRequired: boolean
  signIn: (email: string, password: string, createAccount: boolean) => Promise<void>
  signOutUser: () => Promise<void>
  createVault: (masterPassword: string, pin: string) => Promise<void>
  unlockWithPin: (pin: string) => Promise<boolean>
  unlockWithMasterPassword: (password: string) => Promise<void>
  unlockWithBiometric: () => Promise<boolean>
  lock: () => void
  saveItem: (item: VaultItem, files?: File[], changeNote?: string) => Promise<void>
  setFavorite: (id: string, isFavorite: boolean) => Promise<VaultItem>
  removeItem: (id: string) => Promise<void>
  getHistory: (id: string) => Promise<HistoryEntry[]>
  downloadAttachment: (itemId: string, attachmentId: string) => Promise<Blob>
  exportEncryptedBackup: () => Promise<Blob>
  rotatePin: (masterPassword: string, newPin: string) => Promise<void>
  registerDeviceBiometric: (label: string) => Promise<void>
  listDevices: () => Promise<Array<{ id: string; label: string; createdAt: number; local: boolean }>>
  removeRegisteredDevice: (id: string) => Promise<void>
}

export const VaultContext = createContext<VaultContextValue | null>(null)
