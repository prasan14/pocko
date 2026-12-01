import { useEffect, useState } from 'react'

interface InstallEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type NavigatorWithStandalone = Navigator & { standalone?: boolean }

function installed() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as NavigatorWithStandalone).standalone === true
}

let capturedPrompt: InstallEvent | null = null
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  capturedPrompt = event as InstallEvent
})

export function useInstall() {
  const [prompt, setPrompt] = useState(capturedPrompt)
  const [isInstalled, setInstalled] = useState(installed)
  useEffect(() => {
    const displayMode = window.matchMedia('(display-mode: standalone)')
    const onPrompt = (event: Event) => setPrompt(event as InstallEvent)
    const onInstalled = () => {
      setInstalled(true)
      capturedPrompt = null
      setPrompt(null)
    }
    const onDisplayChange = () => setInstalled(installed())
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    displayMode.addEventListener('change', onDisplayChange)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
      displayMode.removeEventListener('change', onDisplayChange)
    }
  }, [])

  async function trigger() {
    if (!prompt) return
    setPrompt(null)
    capturedPrompt = null
    await prompt.prompt()
    if ((await prompt.userChoice).outcome === 'accepted') setInstalled(true)
  }

  return { isInstalled, canInstall: Boolean(prompt), trigger }
}
