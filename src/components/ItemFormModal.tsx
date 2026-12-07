import { useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { FilePlus2, KeyRound, Plus, Trash2, X } from 'lucide-react'
import type { ItemCategory, ItemOwner, SecurityQuestion, VaultItem } from '../types'
import { PasswordInput } from './PasswordInput'

interface ItemFormModalProps {
  item?: VaultItem
  focusField?: 'password' | 'pin'
  onClose: () => void
  onSave: (item: VaultItem, files: File[], changeNote: string) => Promise<void>
}

const categories: Array<{ value: ItemCategory; label: string }> = [
  { value: 'logins', label: 'Login' },
  { value: 'gov-id', label: 'Gov ID' },
  { value: 'finance', label: 'PINs & finance' },
  { value: 'secure-notes', label: 'Secure note' },
]

function randomPassword(length = 20): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*+-_'
  const ceiling = Math.floor(0x1_0000_0000 / alphabet.length) * alphabet.length
  let result = ''
  while (result.length < length) {
    const values = crypto.getRandomValues(new Uint32Array(length - result.length))
    for (const value of values) {
      if (value < ceiling) result += alphabet[value % alphabet.length]
      if (result.length === length) break
    }
  }
  return result
}

function getPasswordStrength(password: string): 'weak' | 'fair' | 'strong' {
  const characterClasses = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /\d/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length
  if (password.length < 8 || characterClasses <= 1) return 'weak'
  if (password.length >= 12 && characterClasses >= 3) return 'strong'
  return 'fair'
}

function toJpeg(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const url = URL.createObjectURL(file)
    image.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('Your browser could not prepare this image for encrypted storage.'))
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Your browser could not compress this image.'))
          return
        }
        resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }))
      }, 'image/jpeg', 0.72)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`Unable to read image: ${file.name}`))
    }
    image.src = url
  })
}

export function ItemFormModal({ item, focusField, onClose, onSave }: ItemFormModalProps) {
  const [draft, setDraft] = useState<VaultItem>(() => item ?? {
      id: '',
      title: '',
      category: 'logins',
      owner: 'shared',
      updatedAt: Date.now(),
      questions: [],
      attachments: [],
  })
  const [files, setFiles] = useState<File[]>([])
  const [changeNote, setChangeNote] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const passwordStrength = draft.password ? getPasswordStrength(draft.password) : null

  function setField<Key extends keyof VaultItem>(key: Key, value: VaultItem[Key]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function field(
    label: string,
    key: keyof VaultItem,
    type = 'text',
    options: { placeholder?: string; autoComplete?: string; autoFocus?: boolean } = {},
  ): ReactNode {
    const value = draft[key]
    const onChange = (event: ChangeEvent<HTMLInputElement>) => setField(key, event.target.value)
    const input = type === 'password'
      ? <PasswordInput label={label.toLowerCase()} required={key === 'title'} value={typeof value === 'string' ? value : ''} placeholder={options.placeholder} autoComplete={options.autoComplete} autoFocus={options.autoFocus} onChange={onChange} />
      : <input type={type} required={key === 'title'} value={typeof value === 'string' ? value : ''} placeholder={options.placeholder} autoComplete={options.autoComplete} autoFocus={options.autoFocus} onChange={onChange} />
    return (
      <label className="form-field" key={key}>
        {label}
        {input}
      </label>
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!draft.title.trim()) {
      setError('Give this item a title.')
      return
    }
    setSaving(true)
    try {
      const acceptedFiles: File[] = []
      for (const file of files) {
        if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
          throw new Error(`${file.name}: choose a PDF, JPG, or PNG file.`)
        }
        if (file.size > 20 * 1024 * 1024) {
          throw new Error(`${file.name}: documents must be 20 MB or smaller.`)
        }
        acceptedFiles.push(file.type.startsWith('image/') && file.size > 500_000 ? await toJpeg(file) : file)
      }
      await onSave({ ...draft, title: draft.title.trim() }, acceptedFiles, changeNote.trim())
      onClose()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to save this item.')
    } finally {
      setSaving(false)
    }
  }

  const addQuestion = () => setField('questions', [...(draft.questions ?? []), { question: '', answer: '' }])
  const editQuestion = (index: number, key: keyof SecurityQuestion, value: string) => {
    setField('questions', (draft.questions ?? []).map((entry, currentIndex) => currentIndex === index ? { ...entry, [key]: value } : entry))
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal-card item-form-modal" role="dialog" aria-modal="true" aria-labelledby="item-form-heading">
        <header className="modal-header"><div><p className="eyebrow">{item ? 'UPDATE YOUR VAULT' : 'ADD TO YOUR VAULT'}</p><h2 id="item-form-heading">{item ? 'Edit item' : 'New vault item'}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button></header>
        <form className="stack-form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="form-field">Category<select value={draft.category} onChange={(event) => setField('category', event.target.value as ItemCategory)}>{categories.map((category) => <option value={category.value} key={category.value}>{category.label}</option>)}</select></label>
          <div className="form-field"><span>Belongs to</span><div className="owner-select">{(['shared', 'salman', 'ruth'] as ItemOwner[]).map((owner) => <button type="button" className={`owner-choice ${draft.owner === owner ? 'selected' : ''} owner-${owner}`} key={owner} onClick={() => setField('owner', owner)}>{owner === 'shared' ? 'Shared' : owner[0].toUpperCase() + owner.slice(1)}</button>)}</div></div>
          {field('Title', 'title', 'text', { placeholder: 'e.g. Family email' })}
          {draft.category === 'logins' && (
            <>
              {field('Website URL', 'website', 'url', { placeholder: 'https://example.com' })}
              <div className="form-grid">{field('Email', 'email', 'email', { autoComplete: 'email' })}{field('Username', 'username', 'text', { autoComplete: 'username' })}</div>
              <label className="form-field">Password<div className="input-with-button"><PasswordInput label="item password" autoComplete="new-password" autoFocus={focusField === 'password'} value={draft.password ?? ''} onChange={(event) => setField('password', event.target.value)} /><button type="button" className="small-button" onClick={() => setField('password', randomPassword())}><KeyRound size={14} /> Generate</button></div></label>
              {passwordStrength && <div className={`password-strength strength-${passwordStrength}`} aria-live="polite"><span className="password-strength-track"><span /></span><small>{passwordStrength[0].toUpperCase() + passwordStrength.slice(1)}</small></div>}
              <label className="form-field">2FA Secret Key (TOTP)<PasswordInput label="TOTP secret key" autoComplete="off" value={draft.totpSecret ?? ''} placeholder="Base32 secret" onChange={(event) => setField('totpSecret', event.target.value)} /><small>Stored encrypted with this login. The code appears in item details.</small></label>
              <div className="subsection-title">Security questions <button type="button" className="small-button" onClick={addQuestion}><Plus size={14} /> Add Q&A</button></div>
              {(draft.questions ?? []).map((question, index) => <div className="question-row" key={index}><input aria-label="Security question" placeholder="Question" value={question.question} onChange={(event) => editQuestion(index, 'question', event.target.value)} /><input aria-label="Security answer" placeholder="Answer" value={question.answer} onChange={(event) => editQuestion(index, 'answer', event.target.value)} /><button type="button" className="icon-button danger-icon" aria-label="Remove question" onClick={() => setField('questions', (draft.questions ?? []).filter((_, current) => current !== index))}><Trash2 size={15} /></button></div>)}
            </>
          )}
          {draft.category === 'gov-id' && (
            <>
              <div className="form-grid">{field('NIK', 'nik')}{field('No. KK', 'familyCard')}</div>
              <div className="form-grid">{field('NPWP', 'npwp')}{field('Passport', 'passport')}</div>
              <div className="form-grid">{field('BPJS', 'bpjs')}{field('Expiry date', 'expiryDate', 'date')}</div>
              <label className="form-field upload-field"><span><FilePlus2 size={17} /> Encrypted scans</span><input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []))} /><small>{files.length ? files.map((file) => file.name).join(', ') : 'PDF, JPG, PNG · images over 500 KB are compressed before encryption'}</small></label>
              {(draft.attachments ?? []).length > 0 && <p className="fine-print">Existing documents: {(draft.attachments ?? []).map((attachment) => attachment.name).join(', ')}</p>}
            </>
          )}
          {draft.category === 'finance' && (
            <>
              {field('Bank / card name', 'bankName')}
              <div className="form-grid">{field('Account / card number', 'accountNumber')}{field('6-digit PIN', 'pin', 'password', { autoFocus: focusField === 'pin' })}</div>
              {field('CVV', 'cvv', 'password')}
            </>
          )}
          {draft.category === 'secure-notes' && <p className="muted small">Keep recovery codes, family instructions, or other sensitive notes encrypted.</p>}
          <label className="form-field">Secure notes<textarea rows={4} value={draft.notes ?? ''} onChange={(event) => setField('notes', event.target.value)} placeholder="Only encrypted content is saved." /></label>
          {item && <label className="form-field">Change note (optional)<input value={changeNote} onChange={(event) => setChangeNote(event.target.value)} placeholder="Why was this changed?" /></label>}
          {error && <p className="form-error">{error}</p>}
          <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Encrypting & saving…' : item ? 'Save changes' : 'Save encrypted item'}</button></div>
        </form>
      </section>
    </div>
  )
}
