import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Command, State } from '../domain/types'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null

export class ConnectionError extends Error {
  constructor(message = 'The connection is unavailable. Try again when you are back online.') {
    super(message)
    this.name = 'ConnectionError'
  }
}

function client(): SupabaseClient {
  if (!supabase) throw new Error('Connect a Supabase project to create an online account.')
  return supabase
}

async function authorization(expectedUserId: string): Promise<string> {
  const { data, error } = await client().auth.getSession()
  if (!data.session || data.session.user.id !== expectedUserId) {
    throw new ConnectionError(error?.message || 'Sign back in to continue syncing this account.')
  }
  // A request must retain its original owner's token even during a sign-out or account switch.
  return `Bearer ${data.session.access_token}`
}

function response(data: unknown, error: { message: string } | null, status: number): State {
  if (error) {
    if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) throw new ConnectionError()
    throw new Error(error.message)
  }
  if (!data || typeof data !== 'object' || !('profile' in data) || !('transactions' in data) || !Array.isArray(data.transactions)) {
    throw new Error('This Supabase project does not have the Pocko database schema.')
  }
  return data as State
}

export async function cloudSnapshot(userId: string): Promise<State> {
  const bearer = await authorization(userId)
  const { data, error, status } = await client().rpc('pocko_snapshot').setHeader('Authorization', bearer)
  return response(data, error, status)
}

export async function cloudCommand(userId: string, command: Command): Promise<State> {
  const bearer = await authorization(userId)
  const { data, error, status } = await client().rpc('pocko_command', { p_command: command }).setHeader('Authorization', bearer)
  return response(data, error, status)
}
