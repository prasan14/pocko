import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import webpush from 'npm:web-push@3.6.7'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const publicKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const appOrigins = new Set((Deno.env.get('POCKO_APP_ORIGINS') ?? 'http://localhost:5173,http://localhost:4173').split(',').map(value => value.trim()))
const settings = { auth: { autoRefreshToken: false, persistSession: false } }
const allowedHosts = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
]

type Subscription = { endpoint: string; keys: { auth: string; p256dh: string } }
type Device = { endpoint: string; subscription: Subscription }
type DueDevice = Device & { delivery_day: string }

function endpoint(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Invalid push endpoint.')
  const parsed = new URL(value)
  const host = parsed.hostname
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port || parsed.hash
    || !allowedHosts.some(allowed => host === allowed || host.endsWith('.' + allowed))) {
    throw new Error('This browser’s push service is unsupported.')
  }
  return value
}

function readSubscription(value: unknown): Subscription {
  const candidate = value as Partial<Subscription> | null
  const keys = candidate?.keys
  if (typeof keys?.auth !== 'string' || typeof keys.p256dh !== 'string' || !/^[\w-]{22}$/.test(keys.auth) || !/^[\w-]{87}$/.test(keys.p256dh)) {
    throw new Error('Invalid push subscription.')
  }
  return { endpoint: endpoint(candidate?.endpoint), keys: { auth: keys.auth, p256dh: keys.p256dh } }
}

function validDispatchSecret(value: string, secret: string) {
  if (secret.length < 32 || value.length !== secret.length) return false
  let diff = 0
  for (let index = 0; index < secret.length; index++) diff |= value.charCodeAt(index) ^ secret.charCodeAt(index)
  return diff === 0
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  const cors = {
    'Access-Control-Allow-Origin': origin ?? '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  }
  const json = (body: object, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...cors, 'Content-Type': 'application/json' },
  })

  if (origin && !appOrigins.has(origin)) return new Response(null, { status: 403 })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)
  if (!url || !publicKey || !serviceKey) return json({ error: 'Web Push is not configured on this server.' }, 503)

  const reader = request.body?.getReader()
  let bytes = 0
  const decoder = new TextDecoder()
  let raw = ''
  try {
    if (reader) {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > 6000) {
          await reader.cancel()
          return json({ error: 'Request is too large.' }, 413)
        }
        raw += decoder.decode(value, { stream: true })
      }
      raw += decoder.decode()
    }
  } catch {
    return json({ error: 'Unable to read request.' }, 400)
  }
  const body = (() => { try { return JSON.parse(raw) } catch { return null } })()
  if (!body || typeof body !== 'object') return json({ error: 'Invalid request.' }, 400)

  const admin = createClient(url, serviceKey, settings)
  const credentials = {
    subject: Deno.env.get('POCKO_VAPID_SUBJECT') ?? '',
    publicKey: Deno.env.get('POCKO_VAPID_PUBLIC_KEY') ?? '',
    privateKey: Deno.env.get('POCKO_VAPID_PRIVATE_KEY') ?? '',
  }

  async function deliver(device: Device) {
    try {
      endpoint(device.endpoint)
      const pushRequest = webpush.generateRequestDetails(device.subscription, '{}', { TTL: 300, vapidDetails: credentials })
      const headers = new Headers()
      for (const [name, value] of Object.entries(pushRequest.headers)) {
        if (name.toLowerCase() !== 'content-length') headers.set(name, String(value))
      }
      const response = await fetch(device.endpoint, {
        method: 'POST',
        headers,
        body: new Uint8Array(pushRequest.body),
        redirect: 'error',
        signal: AbortSignal.timeout(9000),
      })
      void response.body?.cancel().catch(() => {})
      if (response.ok) return true
      if (response.status === 404 || response.status === 410) await admin.from('pocko_push_devices').delete().eq('endpoint', device.endpoint)
      return false
    } catch {
      return false
    }
  }

  if (body.action === 'dispatch') {
    const secret = Deno.env.get('POCKO_PUSH_DISPATCH_SECRET') ?? ''
    if (origin || !validDispatchSecret(request.headers.get('x-pocko-dispatch') ?? '', secret)) return json({ error: 'Not authorized.' }, 401)
    if (Object.values(credentials).some(value => !value)) return json({ error: 'VAPID keys are missing.' }, 503)
    const claim = await admin.rpc('pocko_claim_push_devices')
    if (claim.error) return json({ error: 'Could not retrieve reminders.' }, 500)
    const results = await Promise.all((claim.data as DueDevice[]).map(async (device) => {
      const delivered = await deliver(device)
      if (delivered) {
        await admin.from('pocko_push_devices').update({ last_sent_on: device.delivery_day }).eq('endpoint', device.endpoint)
      }
      return delivered
    }))
    return json({ attempted: results.length, delivered: results.filter(Boolean).length })
  }

  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return json({ error: 'Sign in to use Web Push.' }, 401)
  const auth = createClient(url, publicKey, settings)
  const { data: { user }, error: authError } = await auth.auth.getUser(token)
  if (authError || !user) return json({ error: 'Sign in to use Web Push.' }, 401)
  const devices = admin.from('pocko_push_devices')

  try {
    if (body.action === 'enable') {
      if (Object.values(credentials).some(value => !value)) return json({ error: 'VAPID keys are missing.' }, 503)
      const subscription = readSubscription(body.subscription)
      const result = await admin.rpc('pocko_register_push_device', { p_user: user.id, p_endpoint: subscription.endpoint, p_subscription: subscription })
      return result.error || !result.data ? json({ error: 'Could not register this device. Check your other devices and try again.' }, 409) : json({ enabled: true })
    }

    const target = endpoint(body.endpoint)
    if (body.action === 'status') {
      const result = await devices.select('endpoint').eq('user_id', user.id).eq('endpoint', target).maybeSingle()
      return result.error ? json({ error: 'Could not check device status.' }, 500) : json({ enabled: Boolean(result.data) })
    }
    if (body.action === 'disable') {
      const result = await devices.delete().eq('user_id', user.id).eq('endpoint', target)
      return result.error ? json({ error: 'Could not remove this device.' }, 500) : json({ enabled: false })
    }
    if (body.action === 'test') {
      if (Object.values(credentials).some(value => !value)) return json({ error: 'VAPID keys are missing.' }, 503)
      const result = await devices.update({ tested_at: new Date().toISOString() }).eq('user_id', user.id).eq('endpoint', target)
        .or('tested_at.is.null,tested_at.lt.' + new Date(Date.now() - 60_000).toISOString()).select('endpoint,subscription').maybeSingle()
      if (result.error) return json({ error: 'Could not look up this device.' }, 500)
      if (!result.data) return json({ error: 'Enable this device or wait one minute before retesting.' }, 429)
      return await deliver(result.data as Device) ? json({ delivered: true }) : json({ error: 'The push service rejected the message. Try enabling the device again.' }, 502)
    }
    return json({ error: 'Unknown action.' }, 400)
  } catch {
    return json({ error: 'Invalid push subscription.' }, 400)
  }
})
