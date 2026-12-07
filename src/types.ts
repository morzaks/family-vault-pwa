import type { Ciphertext } from './crypto/aes'

export type ItemCategory =
  | 'logins'
  | 'gov-id'
  | 'finance'
  | 'secure-notes'

export type ItemOwner = 'salman' | 'ruth' | 'shared'

export interface SecurityQuestion {
  question: string
  answer: string
}

export interface AttachmentMeta {
  id: string
  name: string
  type: string
  size: number
}

export interface VaultItem {
  id: string
  title: string
  category: ItemCategory
  owner: ItemOwner
  website?: string
  email?: string
  username?: string
  password?: string
  totpSecret?: string
  isFavorite?: boolean
  questions?: SecurityQuestion[]
  nik?: string
  familyCard?: string
  npwp?: string
  passport?: string
  bpjs?: string
  expiryDate?: string
  bankName?: string
  accountNumber?: string
  pin?: string
  cvv?: string
  notes?: string
  attachments?: AttachmentMeta[]
  updatedAt: number
}

export interface VaultRecord {
  masterSalt: string
  pinSalt: string
  masterWrappedDek: Ciphertext
  pinWrappedDek: Ciphertext
}

export interface HistoryEntry {
  id: string
  createdAt: number
  snapshot: VaultItem
  changeNote?: string
}
