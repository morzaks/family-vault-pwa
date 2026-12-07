import { useEffect, useState, type FormEvent } from 'react'
import { Fingerprint, KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useVault } from '../context/useVault'
import { PasswordInput } from './PasswordInput'

function SetupGuide() {
  return (
    <main className="setup-guide">
      <div className="brand-mark"><ShieldCheck size={26} /></div>
      <p className="eyebrow">PRIVATE BY DESIGN</p>
      <h1>Connect your family vault</h1>
      <p className="muted">Add your Firebase web app settings to get started. Your vault data is encrypted on this device before it reaches Firebase.</p>
      <ol className="setup-steps">
        <li>Create a Firebase project and register a Web app.</li>
        <li>Enable Email/Password sign-in and create a Cloud Firestore database.</li>
        <li>Copy <code>.env.example</code> to <code>.env</code>, then fill in the Firebase values.</li>
        <li>Publish <code>firestore.rules</code> from this project to your Firebase project.</li>
        <li>Restart the development server or rebuild the app.</li>
      </ol>
      <p className="fine-print">Never add a service-account key or other server secret to a <code>VITE_*</code> variable.</p>
    </main>
  )
}

export function LockScreen() {
  const {
    status,
    user,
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
  } = useVault()
  const [email, setEmail] = useState('')
  const [accountPassword, setAccountPassword] = useState('')
  const [creatingAccount, setCreatingAccount] = useState(false)
  const [masterPassword, setMasterPassword] = useState('')
  const [confirmMasterPassword, setConfirmMasterPassword] = useState('')
  const [sharedPin, setSharedPin] = useState('')
  const [pin, setPin] = useState('')
  const [useMaster, setUseMaster] = useState(false)
  const isMobile =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const [biometricAvailable, setBiometricAvailable] = useState(false)
  const [message, setMessage] = useState('')
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    if (status !== 'locked' || !isMobile) return
    let active = true
    void import('../crypto/webauthn').then(({ getRegisteredDevices }) => getRegisteredDevices()).then(async (devices) => {
      if (!active || devices.length === 0) return
      setBiometricAvailable(true)
      try {
        await unlockWithBiometric()
      } catch {
        if (active) setMessage('Biometric unlock was not completed. Use your PIN or master password.')
      }
    }).catch((failure: unknown) => {
      if (active) setLocalError(failure instanceof Error ? failure.message : 'Unable to read this device.')
    })
    return () => { active = false }
  }, [status, isMobile, unlockWithBiometric])

  useEffect(() => {
    if (status !== 'locked' || useMaster || masterPasswordRequired) return
    const handleKey = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) {
        event.preventDefault()
        setPin((current) => current.length < 6 ? `${current}${event.key}` : current)
      } else if (event.key === 'Backspace') {
        setPin((current) => current.slice(0, -1))
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [status, useMaster, masterPasswordRequired])

  async function handlePinUnlock() {
    setLocalError('')
    try {
      await unlockWithPin(pin)
      setPin('')
    } catch (failure) {
      setLocalError(failure instanceof Error ? failure.message : 'Unable to unlock the vault.')
    }
  }

  async function handleBiometricUnlock() {
    setLocalError('')
    try {
      const unlocked = await unlockWithBiometric()
      if (!unlocked) setMessage('No compatible biometric credential is registered on this device.')
    } catch (failure) {
      setLocalError(failure instanceof Error ? failure.message : 'Biometric unlock failed.')
    }
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocalError('')
    try {
      await signIn(email, accountPassword, creatingAccount)
    } catch (failure) {
      setLocalError(failure instanceof Error ? failure.message : 'Unable to sign in.')
    }
  }

  async function handleCreateVault(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocalError('')
    if (masterPassword !== confirmMasterPassword) {
      setLocalError('Master passwords do not match.')
      return
    }
    try {
      await createVault(masterPassword, sharedPin)
    } catch (failure) {
      setLocalError(failure instanceof Error ? failure.message : 'Unable to create the vault.')
    }
  }

  async function handleMasterUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocalError('')
    try {
      await unlockWithMasterPassword(masterPassword)
      setMasterPassword('')
    } catch (failure) {
      setLocalError(failure instanceof Error ? failure.message : 'Unable to unlock the vault.')
    }
  }

  if (status === 'config') return <SetupGuide />
  if (status === 'checking') {
    return <main className="lock-card"><div className="spinner" /><p className="muted">Checking your encrypted vault…</p></main>
  }

  if (status === 'signedOut') {
    return (
      <main className="lock-card">
        <div className="brand-mark"><ShieldCheck size={26} /></div>
        <p className="eyebrow">A PRIVATE PLACE FOR YOUR FAMILY</p>
        <h1>Family Vault</h1>
        <p className="muted">Your passwords, identity, and important documents—together and encrypted.</p>
        <form className="stack-form" onSubmit={handleLogin}>
          <label>Email address<input autoComplete="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label>Account password<PasswordInput label="account password" autoComplete={creatingAccount ? 'new-password' : 'current-password'} value={accountPassword} onChange={(event) => setAccountPassword(event.target.value)} required /></label>
          {(localError || error) && <p className="form-error">{localError || error}</p>}
          <button className="primary-button wide" disabled={busy}>{busy ? 'Please wait…' : creatingAccount ? 'Create family account' : 'Sign in securely'}</button>
        </form>
        <button className="text-button" onClick={() => setCreatingAccount((current) => !current)}>
          {creatingAccount ? 'Already have an account? Sign in' : 'Create a shared family account'}
        </button>
        <p className="fine-print">Use one shared Firebase account for Salman and Ruth. Enable multi-factor authentication on your account for additional protection.</p>
      </main>
    )
  }

  if (status === 'setup') {
    return (
      <main className="lock-card">
        <div className="brand-mark"><KeyRound size={25} /></div>
        <p className="eyebrow">ONE-TIME SETUP</p>
        <h1>Create your vault keys</h1>
        <p className="muted">Choose a unique master password and a six-digit family PIN. These keys are never sent to Firebase.</p>
        <form className="stack-form" onSubmit={handleCreateVault}>
          <label>Master password<PasswordInput label="master password" autoComplete="new-password" minLength={12} value={masterPassword} onChange={(event) => setMasterPassword(event.target.value)} required /><small>At least 12 characters. There is no password reset.</small></label>
          <label>Confirm master password<PasswordInput label="password confirmation" autoComplete="new-password" value={confirmMasterPassword} onChange={(event) => setConfirmMasterPassword(event.target.value)} required /></label>
          <label>Shared 6-digit PIN<input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={sharedPin} onChange={(event) => setSharedPin(event.target.value.replace(/\D/g, '').slice(0, 6))} required /><small>Used for convenient unlock on your trusted devices.</small></label>
          {(localError || error) && <p className="form-error">{localError || error}</p>}
          <button className="primary-button wide" disabled={busy}>{busy ? 'Encrypting vault…' : 'Create encrypted vault'}</button>
        </form>
        <button className="text-button" onClick={() => void signOutUser()}>Sign out</button>
      </main>
    )
  }

  return (
    <main className="lock-card">
      <div className="brand-mark"><LockKeyhole size={25} /></div>
      <p className="eyebrow">{isMobile ? 'WELCOME BACK' : 'DEVICE LOCKED'}</p>
      <h1>Unlock your vault</h1>
      <p className="muted">Signed in as <strong>{user?.email}</strong></p>
      {isMobile && biometricAvailable && !masterPasswordRequired && !useMaster && (
        <button className="biometric-button" onClick={() => void handleBiometricUnlock()} disabled={busy}>
          <Fingerprint size={22} /> Unlock with biometrics
        </button>
      )}
      {!useMaster && !masterPasswordRequired ? (
        <>
          <div className="pin-dots" aria-label={`${pin.length} of 6 digits entered`}>
            {Array.from({ length: 6 }, (_, index) => <span className={index < pin.length ? 'filled' : ''} key={index} />)}
          </div>
          <div className="pin-pad">
            {['1','2','3','4','5','6','7','8','9','clear','0','delete'].map((key) => (
              <button
                type="button"
                key={key}
                aria-label={key === 'delete' ? 'Delete digit' : key === 'clear' ? 'Clear PIN' : `Digit ${key}`}
                className={key === 'clear' || key === 'delete' ? 'pin-action' : ''}
                onClick={() => key === 'clear' ? setPin('') : key === 'delete' ? setPin((current) => current.slice(0, -1)) : setPin((current) => current.length < 6 ? current + key : current)}
              >
                {key === 'delete' ? '⌫' : key === 'clear' ? 'Clear' : key}
              </button>
            ))}
          </div>
          <button className="primary-button wide" onClick={() => void handlePinUnlock()} disabled={busy || pin.length !== 6}>{busy ? 'Unlocking…' : 'Unlock with PIN'}</button>
          <p className="fine-print">{pinAttemptsRemaining} attempts remaining{pinAttemptsRemaining < 5 ? ' · master password required after five failed attempts' : ''}</p>
        </>
      ) : (
        <form className="stack-form" onSubmit={handleMasterUnlock}>
          <label>Master password<PasswordInput label="master password" autoComplete="current-password" autoFocus value={masterPassword} onChange={(event) => setMasterPassword(event.target.value)} required /></label>
          <button className="primary-button wide" disabled={busy}>{busy ? 'Unlocking…' : 'Unlock with master password'}</button>
        </form>
      )}
      {masterPasswordRequired && <p className="notice">PIN attempts are exhausted. The master password is required for this session.</p>}
      {!masterPasswordRequired && <button className="text-button" onClick={() => { setUseMaster((current) => !current); setLocalError('') }}>{useMaster ? 'Use shared PIN' : 'Use master password instead'}</button>}
      {message && <p className="notice">{message}</p>}
      {(localError || error) && <p className="form-error">{localError || error}</p>}
      <button className="text-button" onClick={() => void signOutUser()}>Sign out</button>
    </main>
  )
}
