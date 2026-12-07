import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  FileKey2,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  LogOut,
  Moon,
  Monitor,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Star,
  Sun,
  UserRound,
} from 'lucide-react'
import { useTheme } from '../context/useTheme'
import { useVault } from '../context/useVault'
import type { ItemCategory, ItemOwner, VaultItem } from '../types'
import { DeviceManager } from './DeviceManager'
import { ItemDetail } from './ItemDetail'
import { ItemFormModal } from './ItemFormModal'

const ownerFilters: Array<{ value: ItemOwner | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'salman', label: 'Salman' },
  { value: 'ruth', label: 'Ruth' },
  { value: 'shared', label: 'Shared' },
]

const categoryFilters: Array<{ value: ItemCategory | 'all'; label: string }> = [
  { value: 'all', label: 'All items' },
  { value: 'logins', label: 'Logins' },
  { value: 'gov-id', label: 'Gov ID' },
  { value: 'finance', label: 'PINs & finance' },
  { value: 'secure-notes', label: 'Secure notes' },
]

const categoryIcon: Record<ItemCategory, typeof KeyRound> = {
  logins: KeyRound,
  'gov-id': UserRound,
  finance: Shield,
  'secure-notes': FileKey2,
}

export function VaultDashboard() {
  const { user, items, saveItem, setFavorite, removeItem, lock, signOutUser, busy } = useVault()
  const { theme, setTheme } = useTheme()
  const [owner, setOwner] = useState<ItemOwner | 'all'>('all')
  const [category, setCategory] = useState<ItemCategory | 'all'>('all')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<VaultItem | null>(null)
  const [focusField, setFocusField] = useState<'password' | 'pin' | undefined>()
  const [showForm, setShowForm] = useState(false)
  const [selected, setSelected] = useState<VaultItem | null>(null)
  const [showDevices, setShowDevices] = useState(false)
  const [error, setError] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)

  const filteredItems = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase()
    return items
      .filter((item) => owner === 'all' || item.owner === owner)
      .filter((item) => category === 'all' || item.category === category)
      .filter((item) => !needle || JSON.stringify(item).toLocaleLowerCase().includes(needle))
      .sort((left, right) => Number(Boolean(right.isFavorite)) - Number(Boolean(left.isFavorite)) || left.title.localeCompare(right.title))
  }, [items, owner, category, search])

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInput.current?.focus()
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  async function save(item: VaultItem, files: File[], changeNote: string) {
    setError('')
    try {
      await saveItem(item, files, changeNote)
      setShowForm(false)
      setEditing(null)
      setFocusField(undefined)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to save this item.')
      throw failure
    }
  }

  function editItem(item: VaultItem, field?: 'password' | 'pin') {
    setSelected(null)
    setEditing(item)
    setFocusField(field)
    setShowForm(true)
  }

  async function toggleFavorite(item: VaultItem) {
    setError('')
    try {
      const updatedItem = await setFavorite(item.id, !item.isFavorite)
      setSelected((current) => current?.id === item.id ? updatedItem : current)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to update this favorite.')
    }
  }

  async function deleteItem(item: VaultItem) {
    if (!window.confirm(`Permanently delete "${item.title}" and its encrypted history and files?`)) return
    setError('')
    try {
      await removeItem(item.id)
      setSelected(null)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to delete this item.')
    }
  }

  function renderItemCard(item: VaultItem) {
    const Icon = categoryIcon[item.category]
    return (
      <article className={`vault-item-card${item.isFavorite ? ' is-favorite' : ''}`} key={item.id}>
        <button className="item-card-open" onClick={() => setSelected(item)}>
          <div className={`item-icon item-icon-${item.category}`}><Icon size={18} /></div>
          <div className="item-card-copy">
            <div className="item-title-row"><strong>{item.title}</strong><ArrowUpRight size={15} /></div>
            <small>{categoryFilters.find((filter) => filter.value === item.category)?.label}{item.username || item.email ? ` · ${item.username || item.email}` : ''}</small>
            <div className="item-badges">
              <span className={`owner-badge owner-${item.owner}`}>{item.owner === 'shared' ? 'Shared' : item.owner[0].toUpperCase() + item.owner.slice(1)}</span>
              {(item.attachments?.length ?? 0) > 0 && <span className="attachment-count"><FileKey2 size={12} /> {item.attachments?.length}</span>}
            </div>
          </div>
        </button>
        <button
          type="button"
          className={`favorite-toggle${item.isFavorite ? ' is-favorite' : ''}`}
          aria-label={item.isFavorite ? `Unpin ${item.title}` : `Pin ${item.title}`}
          aria-pressed={Boolean(item.isFavorite)}
          disabled={busy}
          onClick={() => void toggleFavorite(item)}
        >
          <Star size={17} fill={item.isFavorite ? 'currentColor' : 'none'} />
        </button>
      </article>
    )
  }

  const pinnedItems = filteredItems.filter((item) => item.isFavorite)
  const unpinnedItems = filteredItems.filter((item) => !item.isFavorite)

  return (
    <div className="vault-shell">
      <header className="topbar">
        <a href="/" className="brand-lockup" aria-label="Family Vault home"><span className="brand-mark small-mark"><ShieldCheck size={19} /></span><span>family<span className="brand-light">vault</span><small>Private by design</small></span></a>
        <div className="topbar-actions">
          <span className="account-pill"><span className="online-dot" /> {user?.email}</span>
          <div className="theme-switcher" role="group" aria-label="Theme preference">
            {([
              ['dark', 'Dark', Moon],
              ['light', 'Light', Sun],
              ['system', 'System', Monitor],
            ] as const).map(([value, label, Icon]) => (
              <button
                type="button"
                key={value}
                className={theme === value ? 'active' : ''}
                aria-label={`${label} theme`}
                aria-pressed={theme === value}
                title={`${label} theme`}
                onClick={() => setTheme(value)}
              >
                <Icon size={15} />
              </button>
            ))}
          </div>
          <button className="topbar-button desktop-only" onClick={() => setShowDevices(true)}><Fingerprint size={16} /><span>Security</span></button>
          <button className="topbar-button desktop-only" onClick={() => void signOutUser()}><LogOut size={16} /><span>Sign out</span></button>
          <button className="topbar-button mobile-security-button" onClick={() => setShowDevices(true)} aria-label="Devices & security"><Fingerprint size={18} /></button>
          <button className="lock-now" onClick={lock}><LockKeyhole size={15} /><span>Lock now</span></button>
        </div>
      </header>

      <main className="dashboard-main">
        <section className="welcome-row">
          <div><p className="eyebrow">YOUR FAMILY, ALL IN ONE PLACE</p><h1>Good to see you.</h1><p className="muted">A private home for the things your family needs to keep safe.</p></div>
          <div className="security-indicator"><span className="security-icon"><ShieldCheck size={18} /></span><div><strong>End-to-end encrypted</strong><small>Keys stay on your device</small></div></div>
        </section>

        <section className="vault-summary">
          <div><span className="summary-icon"><KeyRound size={20} /></span><strong>{items.length}</strong><small>vault items</small></div>
          <div><span className="summary-icon"><UserRound size={20} /></span><strong>2</strong><small>family members</small></div>
          <div><span className="summary-icon"><Shield size={20} /></span><strong>AES-256</strong><small>encrypted locally</small></div>
        </section>

        <section className="vault-content">
          <div className="content-heading"><div><p className="eyebrow">THE FAMILY VAULT</p><h2>Your saved items <span className="item-count">{filteredItems.length}</span></h2></div><button className="primary-button add-button" onClick={() => { setEditing(null); setShowForm(true) }}><Plus size={17} /> Add item</button></div>

          <div className="owner-tabs" role="tablist" aria-label="Filter by owner">
            {ownerFilters.map((filter) => <button key={filter.value} role="tab" aria-selected={owner === filter.value} className={owner === filter.value ? 'active' : ''} onClick={() => setOwner(filter.value)}>{filter.label}{filter.value !== 'all' && <span className={`tab-dot owner-${filter.value}`} />}</button>)}
          </div>

          <div className="toolbar">
            <label className="search-box"><Search size={17} /><input ref={searchInput} type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search your vault…" aria-label="Search vault items" /><kbd>⌘ K</kbd></label>
            <label className="category-select"><span className="sr-only">Filter by category</span><select value={category} onChange={(event) => setCategory(event.target.value as ItemCategory | 'all')}>{categoryFilters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}</select></label>
          </div>

          {error && <p className="form-error">{error}</p>}
          {busy && <div className="sync-status"><span className="spinner small-spinner" /> Encrypting and syncing securely…</div>}
          {filteredItems.length === 0 ? (
            <div className="empty-vault"><span className="empty-icon"><FileKey2 size={26} /></span><h3>{items.length ? 'No matching items' : 'Your vault is ready'}</h3><p>{items.length ? 'Try another owner, category, or search.' : 'Add a login, important ID, or secure note to get started.'}</p>{!items.length && <button className="secondary-button" onClick={() => setShowForm(true)}><Plus size={16} /> Add your first item</button>}</div>
          ) : (
            <div className="item-sections">
              {pinnedItems.length > 0 && <section className="item-section"><h3>Pinned <span>{pinnedItems.length}</span></h3><div className="item-grid">{pinnedItems.map(renderItemCard)}</div></section>}
              {unpinnedItems.length > 0 && <section className="item-section"><h3>All Items <span>{unpinnedItems.length}</span></h3><div className="item-grid">{unpinnedItems.map(renderItemCard)}</div></section>}
            </div>
          )}
        </section>
        <footer className="dashboard-footer"><span><ShieldCheck size={14} /> Your vault is encrypted before it syncs.</span><button onClick={() => setShowDevices(true)}>Devices & security <ArrowUpRight size={13} /></button></footer>
      </main>

      {showForm && <ItemFormModal item={editing ?? undefined} focusField={focusField} onClose={() => { setShowForm(false); setEditing(null); setFocusField(undefined) }} onSave={save} />}
      {selected && <ItemDetail item={selected} onClose={() => setSelected(null)} onEdit={() => editItem(selected)} onRotate={(field) => editItem(selected, field)} onFavoriteChange={(item) => setSelected(item)} onDelete={() => void deleteItem(selected)} />}
      {showDevices && <DeviceManager onClose={() => setShowDevices(false)} />}
    </div>
  )
}
