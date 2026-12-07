import { useCallback, useEffect, useState } from 'react'
import { Download, Fingerprint, Laptop, ShieldCheck, Smartphone, Trash2, X } from 'lucide-react'
import { useVault } from '../context/useVault'
import { PasswordInput } from './PasswordInput'

interface DeviceManagerProps {
  onClose: () => void
}

export function DeviceManager({ onClose }: DeviceManagerProps) {
  const { registerDeviceBiometric, rotatePin, listDevices, removeRegisteredDevice, exportEncryptedBackup } = useVault()
  const [devices, setDevices] = useState<Array<{ id: string; label: string; createdAt: number; local: boolean }>>([])
  const [label, setLabel] = useState('')
  const [master, setMaster] = useState('')
  const [newPin, setNewPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [backupBusy, setBackupBusy] = useState(false)
  const [platformAuthenticatorAvailable, setPlatformAuthenticatorAvailable] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setDevices(await listDevices())
  }, [listDevices])

  useEffect(() => {
    let active = true
    void listDevices()
      .then((registeredDevices) => {
        if (active) setDevices(registeredDevices)
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : 'Unable to read registered devices.')
      })
    return () => { active = false }
  }, [listDevices])

  useEffect(() => {
    let active = true
    void import('../crypto/webauthn')
      .then(({ isPlatformAuthenticatorAvailable }) => isPlatformAuthenticatorAvailable())
      .then((available) => {
        if (active) setPlatformAuthenticatorAvailable(available)
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : 'Unable to check biometric availability.')
      })
    return () => { active = false }
  }, [])

  async function addDevice() {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      await registerDeviceBiometric(label.trim() || `${navigator.platform} device`)
      setMessage('Biometric unlock is registered on this device.')
      await refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to register biometrics.')
    } finally {
      setBusy(false)
    }
  }

  async function exportBackup() {
    setBackupBusy(true)
    setMessage('')
    setError('')
    try {
      const backup = await exportEncryptedBackup()
      const url = URL.createObjectURL(backup)
      const link = document.createElement('a')
      link.href = url
      link.download = `family-vault-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage('Encrypted backup downloaded. Keep it somewhere private and remember your master password.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to export the encrypted backup.')
    } finally {
      setBackupBusy(false)
    }
  }

  async function changePin() {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      await rotatePin(master, newPin)
      setMaster('')
      setNewPin('')
      setMessage('Shared PIN updated. All signed-in devices can use the new PIN.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to rotate the PIN.')
    } finally {
      setBusy(false)
    }
  }

  async function removeDevice(id: string) {
    setError('')
    try {
      await removeRegisteredDevice(id)
      await refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to remove the device.')
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal-card device-modal" role="dialog" aria-modal="true" aria-labelledby="devices-heading">
        <header className="modal-header"><div><p className="eyebrow">ACCOUNT PROTECTION</p><h2 id="devices-heading">Devices & security</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button></header>
        <h3 className="section-title"><ShieldCheck size={17} /> Biometric devices</h3>
        <p className="muted small">Register each supported device separately. Removing a device revokes its biometric unlock in this app; its locally stored credential must also be removed from that device.</p>
        <div className="device-list">
          {devices.length === 0 && <p className="empty-state">No device biometrics registered.</p>}
          {devices.map((device) => (
            <div className="device-row" key={device.id}>
              {device.label.toLowerCase().includes('phone') || device.label.toLowerCase().includes('iphone') ? <Smartphone size={18} /> : <Laptop size={18} />}
              <div><strong>{device.label}</strong><small>Added {new Date(device.createdAt).toLocaleDateString()} · {device.local ? 'This device' : 'Other device'}</small></div>
              <button className="icon-button danger-icon" aria-label={`Remove ${device.label}`} onClick={() => void removeDevice(device.id)}><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        {platformAuthenticatorAvailable === true ? (
          <div className="biometric-registration">
            <label>Device label<input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. Ruth's iPhone" /></label>
            <button className="primary-button biometric-register-button" disabled={busy} onClick={() => void addDevice()}><Fingerprint size={17} /> Register Biometrics (Fingerprint / Face)</button>
            <p className="fine-print">Registering enables native biometric prompts on future unlocks. PIN and master-password fallbacks remain available.</p>
          </div>
        ) : (
          <p className="notice">{platformAuthenticatorAvailable === false ? 'A platform biometric authenticator is unavailable in this browser. PIN and master password unlock remain available.' : 'Checking for a platform biometric authenticator…'}</p>
        )}
        <hr className="divider" />
        <h3 className="section-title"><Download size={17} /> Encrypted backup</h3>
        <p className="muted small">Exports encrypted vault records, item history, and document ciphertext. The master-password wrapper is included; the low-entropy shared PIN wrapper is excluded.</p>
        <button className="secondary-button backup-button" disabled={backupBusy} onClick={() => void exportBackup()}><Download size={16} /> {backupBusy ? 'Preparing encrypted backup…' : 'Export Encrypted Backup (.json)'}</button>
        <hr className="divider" />
        <h3 className="section-title"><ShieldCheck size={17} /> Rotate shared PIN</h3>
        <div className="stack-form compact-form">
          <label>Confirm master password<PasswordInput label="master password" autoComplete="current-password" value={master} onChange={(event) => setMaster(event.target.value)} /></label>
          <label>New six-digit PIN<input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={newPin} onChange={(event) => setNewPin(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
          <button className="secondary-button" disabled={busy || master.length === 0 || newPin.length !== 6} onClick={() => void changePin()}>Update shared PIN</button>
        </div>
        {message && <p className="success-message">{message}</p>}
        {error && <p className="form-error">{error}</p>}
      </section>
    </div>
  )
}
