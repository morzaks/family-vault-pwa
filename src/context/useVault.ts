import { useContext } from 'react'
import { VaultContext } from './contextTypes'

export function useVault() {
  const value = useContext(VaultContext)
  if (!value) throw new Error('useVault must be used within VaultProvider.')
  return value
}
