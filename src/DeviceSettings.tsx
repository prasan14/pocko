import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Download, Bell } from 'lucide-react'
import { Button } from './ui/components'
import { useInstall } from './support/pwa'
import { canUsePush, disablePush, enablePush, pushConfigured, pushEnabled, testPush } from './support/push'

export function DeviceSettings({ client, ownerId }: { client: SupabaseClient | null; ownerId: string }) {
  const install = useInstall()
  const supported = canUsePush()
  const canConfigure = supported && pushConfigured && Boolean(client)
  const [enabled, setEnabled] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!client || !canConfigure) return
    let current = true
    async function load() {
      try {
        const result = await pushEnabled(client!, ownerId)
        if (current) setEnabled(result)
      } catch {
        if (current) {
          setError(true)
          setNotice('Could not check this device’s notification settings.')
        }
      }
    }
    void load()
    return () => { current = false }
  }, [canConfigure, client, ownerId])

  async function change(action: 'enable' | 'disable' | 'test') {
    if (!client) return
    setError(false)
    setNotice('')
    setBusy(true)
    try {
      if (action === 'test') {
        await testPush(client, ownerId)
        setNotice('Sent a test notification.')
      } else {
        await (action === 'enable' ? enablePush(client, ownerId) : disablePush(client, ownerId))
        setEnabled(action === 'enable')
        setNotice(action === 'enable' ? 'Web Push is enabled for this device.' : 'Web Push is disabled for this device.')
      }
    } catch (problem) {
      setError(true)
      setNotice(problem instanceof Error ? problem.message : 'Could not update this device.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <div className="device-row">
      <div><strong>Install Pocko</strong><p>{install.isInstalled ? 'Pocko is installed on this device.' : install.canInstall ? 'Open Pocko from your home screen or desktop.' : 'On iPhone, open Pocko in Safari and choose Share → Add to Home Screen. On desktop, check your browser’s install menu.'}</p></div>
      {install.canInstall && !install.isInstalled && <Button type="button" variant="secondary" onClick={() => void install.trigger().catch(() => {})}><Download size={17} /> Install</Button>}
    </div>
    <div className="device-row">
      <div><strong>Web Push reminders</strong><p>{!client || !pushConfigured ? 'Available when Web Push is configured with Supabase.' : !supported ? 'This browser cannot receive Web Push here. In-app reminders stay available.' : 'Show a private reminder notification on this device, even when Pocko is closed.'}</p></div>
      {canConfigure && <div className="device-actions">
        <Button type="button" variant="secondary" onClick={() => void change(enabled ? 'disable' : 'enable')} disabled={busy}><Bell size={16} />{enabled ? 'Disable on this device' : 'Enable on this device'}</Button>
        {enabled && <Button type="button" variant="ghost" onClick={() => void change('test')} disabled={busy}>Send test</Button>}
      </div>}
      {notice && <p role={error ? 'alert' : 'status'}>{notice}</p>}
    </div>
  </>
}
