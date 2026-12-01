import type { SupabaseClient } from '@supabase/supabase-js'

export const pushConfigured = Boolean(import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim())

export function canUsePush() {
  return window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

async function registration() {
  const found = await navigator.serviceWorker.getRegistration()
  if (!found?.active) throw new Error('The app is still preparing this device. Reopen Pocko and try again.')
  return found
}

async function invoke<T>(client: SupabaseClient, ownerId: string, body: object) {
  const { data: { session } } = await client.auth.getSession()
  if (!session || session.user.id !== ownerId) throw new Error('Sign in again to manage this device’s notifications.')
  return client.functions.invoke<T>('pocko-push', {
    body,
    headers: { Authorization: 'Bearer ' + session.access_token },
  })
}

async function send(client: SupabaseClient, ownerId: string, body: object) {
  const { error } = await invoke(client, ownerId, body)
  if (error) {
    const details = (error as { context?: Response }).context
    const response = details ? await details.json().catch(() => null) : null
    throw new Error(response?.error ?? 'Could not update this device’s notifications.')
  }
}

function applicationServerKey() {
  const base64 = import.meta.env.VITE_VAPID_PUBLIC_KEY.trim().replaceAll('-', '+').replaceAll('_', '/')
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), value => value.charCodeAt(0))
}

export async function pushEnabled(client: SupabaseClient, ownerId: string) {
  const active = await navigator.serviceWorker.getRegistration()
  const subscription = await active?.pushManager.getSubscription()
  if (!subscription) return false
  const { data, error } = await invoke<{ enabled: boolean }>(client, ownerId, { action: 'status', endpoint: subscription.endpoint })
  if (error) throw error
  return Boolean(data?.enabled)
}

export async function enablePush(client: SupabaseClient, ownerId: string) {
  if (!canUsePush() || !pushConfigured) throw new Error('Web Push is unavailable on this device.')
  // Permission starts directly from the user's button interaction.
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Allow notifications in your browser settings, then try again.')
  const worker = await registration()
  const existing = await worker.pushManager.getSubscription()
  const subscription = existing ?? await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey() })
  try {
    await send(client, ownerId, { action: 'enable', subscription: subscription.toJSON() })
  } catch (error) {
    if (!existing) await subscription.unsubscribe().catch(() => {})
    throw error
  }
}

export async function disablePush(client: SupabaseClient, ownerId: string) {
  if (!canUsePush()) return
  const active = await navigator.serviceWorker.getRegistration()
  const subscription = await active?.pushManager.getSubscription()
  if (!subscription) return
  try {
    await subscription.unsubscribe()
  } finally {
    await send(client, ownerId, { action: 'disable', endpoint: subscription.endpoint })
  }
}

export async function testPush(client: SupabaseClient, ownerId: string) {
  const worker = await registration()
  const subscription = await worker.pushManager.getSubscription()
  if (!subscription) throw new Error('Enable reminders on this device first.')
  await send(client, ownerId, { action: 'test', endpoint: subscription.endpoint })
}
