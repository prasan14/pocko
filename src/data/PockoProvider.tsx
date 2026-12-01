import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { validatedCommand } from '../domain/commands'
import type { Command, CommandInput, Mode, State } from '../domain/types'
import { cloudCommand, ConnectionError, cloudSnapshot, supabase } from './supabase'
import { demoCommand, demoSnapshot, discardExpense, enqueueExpense, flushExpenses, queuedExpenses, retryFailedExpenses, type QueuedExpense } from './storage'

type Session = { id: string; email: string }
type DemoChoice = 'sample' | 'fresh'
type Result = 'saved' | 'queued'

interface PockoContextValue {
  state: State | undefined
  mode: Mode
  configured: boolean
  session: Session | null
  loading: boolean
  pending: boolean
  error: string | null
  online: boolean
  queued: number
  failedQueue: number
  queue: QueuedExpense[]
  run: (input: CommandInput) => Promise<Result>
  startDemo: () => Promise<void>
  startFresh: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<boolean>
  signOut: () => Promise<void>
  refresh: () => Promise<void>
  retryQueue: () => Promise<void>
  discardQueued: (id: string) => Promise<void>
}

const PockoContext = createContext<PockoContextValue | null>(null)
const demoChoiceKey = 'pocko:local-workspace'
const emptyQueue: QueuedExpense[] = []

function savedDemoChoice(): DemoChoice | null {
  const saved = localStorage.getItem(demoChoiceKey)
  return saved === 'sample' || saved === 'fresh' ? saved : null
}

const snapshotKey = (mode: Mode, ownerId: string | null) => ['pocko', mode, ownerId] as const
const queueKey = (ownerId: string | null) => ['pocko-expenses', ownerId] as const

function requireSupabase() {
  if (!supabase) throw new Error('Pocko is running locally. Connect a Supabase project to use email sign-in.')
  return supabase
}

export function PockoProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [demo, setDemo] = useState<DemoChoice | null>(savedDemoChoice)
  const [authenticated, setAuthenticated] = useState<Session | null>(null)
  const [initializing, setInitializing] = useState(Boolean(supabase))
  const [online, setOnline] = useState(navigator.onLine)
  const mode = demo || !supabase ? 'demo' : 'supabase'
  const session = demo ? { id: demo, email: '' } : authenticated
  const ownerId = session?.id ?? null
  const scopedCloudId = mode === 'supabase' ? ownerId : null
  const activeScope = useRef({ ownerId, mode })
  activeScope.current = { ownerId, mode }

  useEffect(() => {
    const subscription = supabase?.auth.onAuthStateChange((_event, next) => {
      setAuthenticated(next ? { id: next.user.id, email: next.user.email ?? '' } : null)
      setInitializing(false)
    })
    return () => subscription?.data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  const snapshot = useQuery({
    queryKey: snapshotKey(mode, ownerId), enabled: Boolean(ownerId),
    queryFn: () => demo ? demoSnapshot(demo) : cloudSnapshot(ownerId!),
    networkMode: demo ? 'always' : 'online', retry: false,
  })
  const expenseQueue = useQuery({
    queryKey: queueKey(scopedCloudId), enabled: Boolean(scopedCloudId),
    queryFn: () => queuedExpenses(scopedCloudId!), networkMode: 'always', retry: false,
  })
  const queue = expenseQueue.data ?? emptyQueue

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: snapshotKey(mode, ownerId) })
  }, [queryClient, mode, ownerId])

  const replay = useCallback(async (id: string) => {
    if (!navigator.onLine) return
    await flushExpenses(id, async command => { await cloudCommand(id, command) }, error => error instanceof ConnectionError)
    await queryClient.invalidateQueries({ queryKey: queueKey(id) })
    if (activeScope.current.ownerId === id && activeScope.current.mode === 'supabase') {
      await queryClient.invalidateQueries({ queryKey: snapshotKey('supabase', id) })
    }
  }, [queryClient])

  useEffect(() => {
    if (!scopedCloudId || !online) return
    const id = scopedCloudId
    const sync = () => { void replay(id).catch(() => undefined) }
    sync()
    const timer = window.setInterval(sync, 30_000)
    return () => window.clearInterval(timer)
  }, [scopedCloudId, online, replay])

  const mutation = useMutation({
    networkMode: 'always', scope: { id: 'pocko-command' },
    mutationFn: async ({ command, id, demoChoice }: { command: Command; id: string; demoChoice: DemoChoice | null }): Promise<Result> => {
      const commandMode = demoChoice ? 'demo' : 'supabase'
      const key = snapshotKey(commandMode, id)
      if (command.type === 'review' && !demoChoice && (await queuedExpenses(id)).length) {
        throw new Error('Sync or discard queued expenses before completing your daily review.')
      }
      if (!demoChoice && command.type === 'expense' && !navigator.onLine) {
        await enqueueExpense(id, command)
        await queryClient.invalidateQueries({ queryKey: queueKey(id) })
        return 'queued'
      }
      await queryClient.cancelQueries({ queryKey: key })
      try {
        const state = demoChoice ? await demoCommand(demoChoice, command) : await cloudCommand(id, command)
        if (activeScope.current.ownerId === id && activeScope.current.mode === commandMode) queryClient.setQueryData(key, state)
        return 'saved'
      } catch (error) {
        if (!demoChoice && command.type === 'expense' && error instanceof ConnectionError) {
          await enqueueExpense(id, command)
          await queryClient.invalidateQueries({ queryKey: queueKey(id) })
          return 'queued'
        }
        throw error
      }
    },
  })

  async function run(input: CommandInput): Promise<Result> {
    if (!ownerId) throw new Error('Open your workspace first.')
    const command = validatedCommand({ ...input, id: crypto.randomUUID() })
    return mutation.mutateAsync({ command, id: ownerId, demoChoice: demo })
  }

  async function chooseDemo(next: DemoChoice) {
    const state = await demoSnapshot(next)
    queryClient.setQueryData(snapshotKey('demo', next), state)
    localStorage.setItem(demoChoiceKey, next)
    setDemo(next)
  }

  function clearDemo() {
    localStorage.removeItem(demoChoiceKey)
    setDemo(null)
  }

  async function signIn(email: string, password: string) {
    const { error } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw error
    clearDemo()
  }

  async function signUp(email: string, password: string) {
    const { data, error } = await requireSupabase().auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: `${location.origin}/` } })
    if (error) throw error
    if (data.session) clearDemo()
    return Boolean(data.session)
  }

  async function signOut() {
    try {
      if (supabase && authenticated) {
        const { error } = await supabase.auth.signOut({ scope: 'local' })
        if (error) throw error
      }
    } finally {
      if (demo) clearDemo()
      queryClient.removeQueries({ queryKey: snapshotKey(mode, ownerId) })
      if (scopedCloudId) queryClient.removeQueries({ queryKey: queueKey(scopedCloudId) })
    }
  }

  async function retryQueue() {
    if (!scopedCloudId) return
    await retryFailedExpenses(scopedCloudId)
    await queryClient.invalidateQueries({ queryKey: queueKey(scopedCloudId) })
    await replay(scopedCloudId)
  }

  async function discardQueued(id: string) {
    if (!scopedCloudId) return
    await discardExpense(scopedCloudId, id)
    await queryClient.invalidateQueries({ queryKey: queueKey(scopedCloudId) })
  }

  const loading = !demo && initializing || snapshot.isLoading
  const missingOnlineData = Boolean(ownerId && !snapshot.data && mode === 'supabase' && !online && !snapshot.error)
  return <PockoContext.Provider value={{
    state: snapshot.data, mode, configured: Boolean(supabase), session, loading, pending: mutation.isPending,
    error: snapshot.error?.message ?? (missingOnlineData ? 'Connect to load your account. Saved draft expenses stay on this device.' : null),
    online, queued: queue.length, failedQueue: queue.filter(row => row.status === 'failed').length, queue, run,
    startDemo: () => chooseDemo('sample'), startFresh: () => chooseDemo('fresh'), signIn, signUp, signOut, refresh, retryQueue, discardQueued,
  }}>{children}</PockoContext.Provider>
}

export function usePocko(): PockoContextValue {
  const value = useContext(PockoContext)
  if (!value) throw new Error('PockoProvider is missing.')
  return value
}
