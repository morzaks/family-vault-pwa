import { useEffect, useState } from 'react'
import { ArrowDownToLine, Clock3, Copy, Eye, EyeOff, FileText, Pencil, RotateCcw, ShieldCheck, Star, X } from 'lucide-react'
import { copySensitiveValue } from '../lib/clipboard'
import { generateTotpCode } from '../crypto/totp'
import type { HistoryEntry, VaultItem } from '../types'
import { useVault } from '../context/useVault'

interface ItemDetailProps {
  item: VaultItem
  onEdit: () => void
  onRotate: (field: 'password' | 'pin') => void
  onFavoriteChange: (item: VaultItem) => void
  onDelete: () => void
  onClose: () => void
}

export function ItemDetail({ item, onEdit, onRotate, onFavoriteChange, onDelete, onClose }: ItemDetailProps) {
  const { getHistory, downloadAttachment, setFavorite } = useVault()
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [expandedHistory, setExpandedHistory] = useState<string | null>(null)
  const [visible, setVisible] = useState<Record<string, boolean>>({})
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [favoriteBusy, setFavoriteBusy] = useState(false)
  const [totpTime, setTotpTime] = useState(() => Date.now())
  const [totpCode, setTotpCode] = useState('')
  const [totpError, setTotpError] = useState('')
  const hasTotpSecret = item.category === 'logins' && Boolean(item.totpSecret)
  const totpStepTime = Math.floor(totpTime / 30_000) * 30_000
  const totpSecondsRemaining = 30 - Math.floor((totpTime % 30_000) / 1000)
  const rotationField = item.category === 'logins' && item.password
    ? 'password'
    : item.category === 'finance' && item.pin
      ? 'pin'
      : undefined
  const ageDays = Math.max(0, Math.floor((totpTime - item.updatedAt) / 86_400_000))
  const ageLabel = ageDays === 0 ? 'Updated today' : `Updated ${ageDays}d ago`

  useEffect(() => {
    if (!historyOpen) return
    void getHistory(item.id).then(setHistory).catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'Unable to load version history.'))
  }, [getHistory, historyOpen, item.id])

  useEffect(() => {
    if (!hasTotpSecret) return
    const timer = window.setInterval(() => setTotpTime(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasTotpSecret])

  useEffect(() => {
    if (!item.totpSecret || !hasTotpSecret) return
    let active = true
    void generateTotpCode(item.totpSecret, totpStepTime)
      .then((code) => {
        if (!active) return
        setTotpCode(code)
        setTotpError('')
      })
      .catch((failure: unknown) => {
        if (!active) return
        setTotpCode('')
        setTotpError(failure instanceof Error ? failure.message : 'Unable to generate a TOTP code.')
      })
    return () => { active = false }
  }, [hasTotpSecret, item.totpSecret, totpStepTime])

  async function copy(value: string) {
    try {
      await copySensitiveValue(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to copy to clipboard.')
    }
  }

  async function toggleFavorite() {
    setFavoriteBusy(true)
    setError('')
    try {
      onFavoriteChange(await setFavorite(item.id, !item.isFavorite))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to update this favorite.')
    } finally {
      setFavoriteBusy(false)
    }
  }

  async function exportAttachment(attachmentId: string, name: string) {
    setError('')
    try {
      const blob = await downloadAttachment(item.id, attachmentId)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = name
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to decrypt this document.')
    }
  }

  const fields: Array<{ label: string; key: keyof VaultItem }> = item.category === 'logins'
    ? [{ label: 'Website', key: 'website' }, { label: 'Email', key: 'email' }, { label: 'Username', key: 'username' }, { label: 'Password', key: 'password' }, { label: '2FA Secret Key', key: 'totpSecret' }]
    : item.category === 'gov-id'
      ? [{ label: 'NIK', key: 'nik' }, { label: 'No. KK', key: 'familyCard' }, { label: 'NPWP', key: 'npwp' }, { label: 'Passport', key: 'passport' }, { label: 'BPJS', key: 'bpjs' }, { label: 'Expiry date', key: 'expiryDate' }]
      : item.category === 'finance'
        ? [{ label: 'Bank / card', key: 'bankName' }, { label: 'Account / card number', key: 'accountNumber' }, { label: 'PIN', key: 'pin' }, { label: 'CVV', key: 'cvv' }]
        : []

  function renderSecret(label: string, value: string, key: string) {
    const secret = ['Password', '2FA Secret Key', 'PIN', 'CVV', 'Account / card number', 'NIK', 'No. KK', 'NPWP', 'Passport', 'BPJS'].includes(label)
    const show = visible[key] || !secret
    return (
      <div className="detail-field" key={key}>
        <div><small>{label}</small><strong className={secret && !show ? 'masked-value' : ''}>{show ? value : '••••••••••••'}</strong></div>
        <div className="field-actions">
          {secret && <button className="icon-button" aria-label={show ? `Hide ${label}` : `Show ${label}`} onClick={() => setVisible((current) => ({ ...current, [key]: !current[key] }))}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
          <button className="icon-button" aria-label={`Copy ${label}`} onClick={() => void copy(value)}><Copy size={15} /></button>
        </div>
      </div>
    )
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal-card detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-heading">
        <header className="modal-header"><div><p className="eyebrow">ENCRYPTED ITEM</p><h2 id="detail-heading">{item.title}</h2></div><div className="modal-header-actions"><button className={`icon-button favorite-detail${item.isFavorite ? ' is-favorite' : ''}`} onClick={() => void toggleFavorite()} aria-label={item.isFavorite ? 'Unpin item' : 'Pin item'} aria-pressed={Boolean(item.isFavorite)} disabled={favoriteBusy}><Star size={16} fill={item.isFavorite ? 'currentColor' : 'none'} /></button><button className="icon-button danger-icon" onClick={onDelete} aria-label="Delete item"><span className="sr-only">Delete</span>×</button><button className="icon-button" onClick={onEdit} aria-label="Edit item"><Pencil size={17} /></button><button className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button></div></header>
        <div className="detail-tags"><span className={`owner-badge owner-${item.owner}`}>{item.owner === 'shared' ? 'Shared' : item.owner[0].toUpperCase() + item.owner.slice(1)}</span><span className="category-badge">{item.category.replace('-', ' ')}</span><span className="age-badge">{ageLabel}</span></div>
        {rotationField && ageDays >= 90 && <div className="rotation-reminder"><div><strong>Rotate recommended (90d+)</strong><small>This {rotationField === 'password' ? 'password' : 'PIN'} was last updated {ageDays} days ago.</small></div><button className="secondary-button" onClick={() => onRotate(rotationField)}><RotateCcw size={14} /> Rotate {rotationField === 'password' ? 'Password' : 'PIN'}</button></div>}
        <div className="detail-fields">
          {fields.map(({ label, key }) => {
            const value = item[key]
            return typeof value === 'string' && value ? renderSecret(label, value, key) : null
          })}
          {(item.questions ?? []).map((question, index) => <div className="question-detail" key={index}>{renderSecret('Security question', question.question, `question-${index}`)}{renderSecret('Security answer', question.answer, `answer-${index}`)}</div>)}
          {item.notes && <div className="detail-note"><small>Secure notes</small><p>{item.notes}</p><button className="small-button" onClick={() => void copy(item.notes ?? '')}><Copy size={14} /> Copy note</button></div>}
        </div>
        {hasTotpSecret && <section className="totp-panel" aria-label="Two-factor authentication code">
          <div className="totp-panel-heading"><div><strong>2FA code</strong><small>Refreshes every 30 seconds</small></div><span>{totpSecondsRemaining}s</span></div>
          {totpError ? <p className="form-error">{totpError}</p> : <div className="totp-code-row"><code>{totpCode || '------'}</code><button className="small-button" onClick={() => void copy(totpCode)} disabled={!totpCode}><Copy size={14} /> Copy code</button></div>}
          <div className="totp-countdown" role="progressbar" aria-label="TOTP code time remaining" aria-valuemin={0} aria-valuemax={30} aria-valuenow={totpSecondsRemaining}><span style={{ width: `${(totpSecondsRemaining / 30) * 100}%` }} /></div>
        </section>}
        {(item.attachments ?? []).length > 0 && <div className="attachment-list"><h3 className="section-title"><FileText size={16} /> Encrypted documents</h3>{item.attachments?.map((attachment) => <div className="attachment-row" key={attachment.id}><FileText size={18} /><div><strong>{attachment.name}</strong><small>{(attachment.size / 1024).toFixed(0)} KB · decrypts on download</small></div><button className="icon-button" aria-label={`Download ${attachment.name}`} onClick={() => void exportAttachment(attachment.id, attachment.name)}><ArrowDownToLine size={17} /></button></div>)}</div>}
        <button className="history-toggle" onClick={() => setHistoryOpen((current) => !current)}><Clock3 size={16} /> {historyOpen ? 'Hide version history' : 'Version history'} <span>{history.length || ''}</span></button>
        {historyOpen && <div className="history-list">{history.length === 0 ? <p className="empty-state">No earlier versions yet.</p> : history.map((entry) => {
          const revisionFields = Object.entries(entry.snapshot).filter(([key, value]) => typeof value === 'string' && value.length > 0 && !['id', 'category', 'owner', 'title', 'updatedAt', 'totpSecret'].includes(key))
          return <div className="history-entry-wrap" key={entry.id}>
            <div className="history-entry">
              <button className="history-version" onClick={() => setExpandedHistory((current) => current === entry.id ? null : entry.id)}><strong>{new Date(entry.createdAt).toLocaleString()} · {entry.snapshot.title}</strong><small>{entry.changeNote || 'Updated version snapshot'} · {expandedHistory === entry.id ? 'Hide revision' : 'View revision'}</small></button>
              {entry.snapshot.password && <button className="small-button" onClick={() => void copy(entry.snapshot.password ?? '')}><Copy size={13} /> Copy password</button>}
            </div>
            {expandedHistory === entry.id && <div className="history-revision">
              {revisionFields.map(([key, value]) => <div className="revision-field" key={key}><span>{key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`).replace(/^./, (letter) => letter.toUpperCase())}</span><strong>{value}</strong><button className="icon-button" aria-label={`Copy previous ${key}`} onClick={() => void copy(value)}><Copy size={14} /></button></div>)}
              {(entry.snapshot.questions ?? []).map((question, index) => <div className="revision-question" key={index}><div><span>Security question</span><strong>{question.question}</strong></div><div><span>Security answer</span><strong>{question.answer}</strong></div></div>)}
              {(entry.snapshot.attachments ?? []).length > 0 && <p className="fine-print">Previous document references: {entry.snapshot.attachments?.map((attachment) => attachment.name).join(', ')}</p>}
            </div>}
          </div>
        })}</div>}
        {copied && <p className="success-message"><ShieldCheck size={14} /> Copied. Clipboard clears in 30 seconds.</p>}
        {error && <p className="form-error">{error}</p>}
      </section>
    </div>
  )
}
