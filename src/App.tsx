import { LockScreen } from './components/LockScreen'
import { VaultDashboard } from './components/VaultDashboard'
import { VaultProvider } from './context/VaultContext'
import { useVault } from './context/useVault'

function VaultApp() {
  const { status } = useVault()
  return status === 'unlocked' ? <VaultDashboard /> : <LockScreen />
}

function App() {
  return (
    <VaultProvider>
      <VaultApp />
    </VaultProvider>
  )
}

export default App
