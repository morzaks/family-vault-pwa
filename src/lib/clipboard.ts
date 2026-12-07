let copyGeneration = 0

export async function copySensitiveValue(value: string): Promise<void> {
  await navigator.clipboard.writeText(value)
  const generation = ++copyGeneration
  window.setTimeout(async () => {
    if (generation !== copyGeneration) return
    try {
      const currentValue = await navigator.clipboard.readText()
      if (currentValue !== value) return
    } catch (readError) {
      console.warn('Could not verify the clipboard before its scheduled cleanup.', readError)
    }
    if (generation !== copyGeneration) return
    try {
      await navigator.clipboard.writeText('')
    } catch (writeError) {
      console.error('Unable to clear the sensitive clipboard value.', writeError)
    }
  }, 30_000)
}
