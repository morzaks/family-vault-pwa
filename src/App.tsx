import { LockScreen } from './components/LockScreen'
import { VaultDashboard } from './components/VaultDashboard'
import { ThemeProvider } from './context/ThemeContext'
import { VaultProvider } from './context/VaultContext'
import { useVault } from './context/useVault'

function VaultApp() {
  const { status } = useVault()
  return status === 'unlocked' ? <VaultDashboard /> : <LockScreen />
}

function App() {
  return (
    <ThemeProvider>
      <VaultProvider>
        <VaultApp />
      </VaultProvider>
    </ThemeProvider>
  )
}

export default App
